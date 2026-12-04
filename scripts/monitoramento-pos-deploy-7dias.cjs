#!/usr/bin/env node
/**
 * Monitoramento Pós-Publicação V3 (Janela de 7 Dias) — Sistema Clínica Rose
 *
 * Execução:
 *   node scripts/monitoramento-pos-deploy-7dias.cjs
 *
 * Variáveis opcionais:
 *   PROD_APP_URL         (padrão: https://app.lentesemresinamaceio.com.br)
 *   SUPABASE_PROJECT_REF (padrão: skonxcdojbkbfnfemayz)
 *   BASELINE_MANIFEST    (padrão: ~/Backups/sistema-clinica-rose/pre-deploy-v3-20261204/manifest_integridade_pre_deploy.json)
 *   MONITOR_REPORT_DIR   (padrão: ~/Backups/sistema-clinica-rose/monitoramento-v3)
 *
 * Garantias de segurança e privacidade:
 *   - 100% SOMENTE LEITURA na produção (não cria, altera ou remove nenhum registro).
 *   - ZERO dados pessoais ou clínicos nos logs ou relatórios JSON (apenas contagens, latência, HTTP status e integridade).
 *   - Relatórios salvos estritamente fora do repositório Git.
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const REPO_ROOT = path.resolve(__dirname, '..');
const PROD_APP_URL = (process.env.PROD_APP_URL || 'https://app.lentesemresinamaceio.com.br').replace(/\/+$/, '');
const PROJECT_REF = process.env.SUPABASE_PROJECT_REF || 'skonxcdojbkbfnfemayz';
const SUPABASE_URL = `https://${PROJECT_REF}.supabase.co`;
const BASELINE_MANIFEST_PATH =
  process.env.BASELINE_MANIFEST ||
  path.join(
    os.homedir(),
    'Backups',
    'sistema-clinica-rose',
    'pre-deploy-v3-20261204',
    'manifest_integridade_pre_deploy.json'
  );
const MONITOR_REPORT_DIR = path.resolve(
  process.env.MONITOR_REPORT_DIR ||
    path.join(os.homedir(), 'Backups', 'sistema-clinica-rose', 'monitoramento-v3')
);

const DEPLOY_DATE_ISO = '2026-12-04';

function isInsidePath(targetPath, parentPath) {
  const rel = path.relative(path.resolve(parentPath), path.resolve(targetPath));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function readPublicAnonKeyFromEnvFile() {
  if (process.env.VITE_SUPABASE_ANON_KEY) return process.env.VITE_SUPABASE_ANON_KEY;
  if (process.env.VITE_SUPABASE_PUBLISHABLE_KEY) return process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  const envPath = path.join(REPO_ROOT, '.env');
  if (!fs.existsSync(envPath)) return null;
  const content = fs.readFileSync(envPath, 'utf8');
  let publishableFallback = null;
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (key === 'VITE_SUPABASE_ANON_KEY' && val) return val;
    if (key === 'VITE_SUPABASE_PUBLISHABLE_KEY' && val) publishableFallback = val;
  }
  return publishableFallback;
}

function runSupabaseCli(args) {
  const isWin = process.platform === 'win32';
  const res = isWin
    ? spawnSync('cmd.exe', ['/d', '/s', '/c', 'npx', 'supabase', ...args], {
        cwd: REPO_ROOT,
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024,
      })
    : spawnSync('npx', ['supabase', ...args], {
        cwd: REPO_ROOT,
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024,
      });
  if (res.error) throw new Error(`Supabase CLI falhou: ${res.error.message}`);
  if (res.status !== 0) {
    const combined = `${res.stderr || ''}\n${res.stdout || ''}`.trim().slice(0, 1000);
    throw new Error(`Supabase CLI status ${res.status}: ${combined}`);
  }
  return res.stdout;
}

function queryReadOnly(sql) {
  const tmpFile = path.join(os.tmpdir(), `crmon_${crypto.randomBytes(6).toString('hex')}.sql`);
  try {
    fs.writeFileSync(tmpFile, sql, 'utf8');
    const out = runSupabaseCli([
      'db',
      'query',
      `--remote=${PROJECT_REF}`,
      '--read-only',
      '--output-format',
      'json',
      '--file',
      tmpFile,
    ]);
    const start = out.indexOf('{');
    const end = out.lastIndexOf('}');
    if (start < 0 || end < start) return [];
    const parsed = JSON.parse(out.slice(start, end + 1));
    if (Array.isArray(parsed)) return parsed;
    if (parsed && Array.isArray(parsed.rows)) return parsed.rows;
    return [];
  } finally {
    if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
  }
}

function getServiceKeyInMemory() {
  const out = runSupabaseCli([
    'projects',
    'api-keys',
    `--remote=${PROJECT_REF}`,
    '--reveal',
    '--output',
    'json',
  ]);
  const arrStart = out.indexOf('[');
  const arrEnd = out.lastIndexOf(']');
  const keys = JSON.parse(arrStart >= 0 && arrEnd >= arrStart ? out.slice(arrStart, arrEnd + 1) : out.trim());
  const serviceKey = keys.find(
    (k) =>
      k.name === 'service_role' ||
      k.id === 'service_role' ||
      (typeof k.api_key === 'string' && k.api_key.startsWith('sb_secret_'))
  );
  return serviceKey ? serviceKey.api_key : null;
}

async function timedFetch(url, options = {}) {
  const t0 = Date.now();
  const resp = await fetch(url, options);
  const latencyMs = Date.now() - t0;
  return { resp, latencyMs };
}

async function checkFrontendAndPwa(alerts) {
  const { resp: htmlResp, latencyMs: htmlMs } = await timedFetch(`${PROD_APP_URL}/`, {
    headers: { 'Cache-Control': 'no-cache' },
  });
  const html = await htmlResp.text();

  const bundleMatch = html.match(/\/assets\/index-[A-Za-z0-9_-]+\.js/);
  const bundlePath = bundleMatch ? bundleMatch[0] : null;
  let bundleStatus = null;
  let bundleMs = null;
  let leakHits = 0;

  if (bundlePath) {
    const { resp: jsResp, latencyMs } = await timedFetch(`${PROD_APP_URL}${bundlePath}`);
    bundleStatus = jsResp.status;
    bundleMs = latencyMs;
    const jsText = await jsResp.text();
    const forbiddenPatterns = [
      /fsroaymkuopapwlnknhl/i,
      /homologacao\.v3@/i,
      /AMBIENTE DE HOMOLOGA[CÇ][AÃ]O/i,
      /sb_secret_[A-Za-z0-9_-]{12,}/,
      /service_role\s*[:=]\s*["']eyJ/,
    ];
    for (const rx of forbiddenPatterns) {
      if (rx.test(jsText)) leakHits += 1;
    }
  } else {
    alerts.push('Frontend nao expôs o script principal /assets/index-*.js.');
  }

  const { resp: swResp, latencyMs: swMs } = await timedFetch(`${PROD_APP_URL}/sw.js`, {
    headers: { 'Cache-Control': 'no-cache' },
  });
  const swText = await swResp.text();
  const swReferencesBundle = bundlePath ? swText.includes(path.basename(bundlePath)) : false;

  if (htmlResp.status !== 200) alerts.push(`Frontend retornou HTTP ${htmlResp.status}.`);
  if (bundleStatus !== 200) alerts.push(`Bundle JS retornou HTTP ${bundleStatus}.`);
  if (swResp.status !== 200) alerts.push(`Service Worker sw.js retornou HTTP ${swResp.status}.`);
  if (leakHits > 0) alerts.push(`Detectadas ${leakHits} ocorrencias proibidas no bundle de producao.`);

  return {
    httpStatus: htmlResp.status,
    htmlLatencyMs: htmlMs,
    bundleFile: bundlePath ? path.basename(bundlePath) : null,
    bundleHttpStatus: bundleStatus,
    bundleLatencyMs: bundleMs,
    swHttpStatus: swResp.status,
    swLatencyMs: swMs,
    swReferencesActiveBundle: swReferencesBundle,
    homologationOrSecretLeaks: leakHits,
  };
}

async function checkEdgeFunctions(alerts) {
  const endpoints = [
    {
      name: 'orcamento-publico',
      url: `${SUPABASE_URL}/functions/v1/orcamento-publico?token=monitor-health-invalido-000`,
    },
    {
      name: 'contrato-publico',
      url: `${SUPABASE_URL}/functions/v1/contrato-publico?token=monitor-health-invalido-000`,
    },
  ];

  const results = {};
  for (const ep of endpoints) {
    const { resp, latencyMs } = await timedFetch(ep.url, { method: 'GET' });
    const controlledRejection = [400, 401, 403, 404].includes(resp.status);
    results[ep.name] = {
      httpStatus: resp.status,
      latencyMs,
      healthyControlledRejection: controlledRejection,
    };
    if (resp.status >= 500 || !controlledRejection) {
      alerts.push(`Edge Function ${ep.name} respondeu status inesperado HTTP ${resp.status}.`);
    }
  }
  return results;
}

async function checkAuthAndRlsSafety(alerts) {
  const anonKey = readPublicAnonKeyFromEnvFile();
  const sensitiveTables = [
    'pacientes',
    'prontuarios',
    'anamneses',
    'orcamentos',
    'documentos_clinicos',
    'transacoes',
    'orcamento_descontos_confirmacoes',
  ];

  const anonProbes = {};
  if (!anonKey) {
    alerts.push('Chave publica anon nao encontrada no ambiente/.env para sonda RLS.');
  } else {
    const anonHeaders = { apikey: anonKey };
    if (anonKey.startsWith('eyJ')) {
      anonHeaders.Authorization = `Bearer ${anonKey}`;
    }
    for (const tbl of sensitiveTables) {
      const { resp, latencyMs } = await timedFetch(
        `${SUPABASE_URL}/rest/v1/${tbl}?select=id&limit=1`,
        { headers: anonHeaders }
      );
      let exposedRows = 0;
      if (resp.status === 200) {
        const body = await resp.json();
        exposedRows = Array.isArray(body) ? body.length : 0;
      }
      anonProbes[tbl] = {
        httpStatus: resp.status,
        latencyMs,
        exposedRows,
      };
      if (exposedRows > 0) {
        alerts.push(`ALERTA RLS: tabela ${tbl} expos ${exposedRows} linha(s) para acesso anonimo.`);
      }
    }
  }

  const authSummary = queryReadOnly(
    `SELECT
       COUNT(*)::int AS total_users,
       COUNT(*) FILTER (WHERE banned_until IS NOT NULL AND banned_until > now())::int AS banned_users
     FROM auth.users;`
  )[0] || { total_users: 0, banned_users: 0 };

  if (Number(authSummary.total_users) < 1) {
    alerts.push('Tabela auth.users retornou 0 usuarios.');
  }

  return {
    authUsersTotal: Number(authSummary.total_users),
    authUsersBanned: Number(authSummary.banned_users),
    anonymousRlsProbes: anonProbes,
  };
}

async function checkContractsFinanceAndStorage(alerts) {
  const baseline = fs.existsSync(BASELINE_MANIFEST_PATH)
    ? JSON.parse(fs.readFileSync(BASELINE_MANIFEST_PATH, 'utf8'))
    : null;

  // 1. Contagens agregadas de módulos críticos
  const countsRow = queryReadOnly(
    `SELECT
       (SELECT COUNT(*)::int FROM public.pacientes) AS pacientes,
       (SELECT COUNT(*)::int FROM public.prontuarios) AS prontuarios,
       (SELECT COUNT(*)::int FROM public.anamneses) AS anamneses,
       (SELECT COUNT(*)::int FROM public.orcamentos) AS orcamentos,
       (SELECT COUNT(*)::int FROM public.documentos_clinicos) AS documentos_clinicos,
       (SELECT COUNT(*)::int FROM public.transacoes) AS transacoes,
       (SELECT COUNT(*)::int FROM storage.objects) AS storage_objects;`
  )[0] || {};

  // 2. Integridade dos contratos assinados (SHA-256 comparado ao baseline, ZERO PII no log)
  const signedRawRows = queryReadOnly(
    `SELECT
       id,
       conteudo,
       itens,
       assinado_em,
       (assinatura_data IS NULL AND assinado_em IS NULL AND COALESCE(itens->>'assinaturaPaciente', '') = '' AND COALESCE(itens->>'assinatura', '') = '') AS sem_assinatura_registrada
     FROM public.documentos_clinicos
     WHERE tipo = 'contrato'
       AND (assinado_em IS NOT NULL OR lower(COALESCE(itens->>'status', '')) IN ('assinado', 'formalizado'));`
  );
  const signedRows = signedRawRows.map((r) => ({
    id: r.id,
    sem_imagem_assinatura: Boolean(r.sem_assinatura_registrada),
    sha256: crypto
      .createHash('sha256')
      .update(`${r.conteudo || ''}|${JSON.stringify(r.itens || {})}|${r.assinado_em || ''}`, 'utf8')
      .digest('hex'),
  }));

  const currentMap = new Map(signedRows.map((r) => [String(r.id), r]));
  let baselineTotal = 0;
  let baselineMatched = 0;
  let baselineMissing = 0;
  let baselineDivergent = 0;

  if (baseline && Array.isArray(baseline.contratosAssinadosHashes)) {
    baselineTotal = baseline.contratosAssinadosHashes.length;
    for (const item of baseline.contratosAssinadosHashes) {
      const cur = currentMap.get(String(item.id));
      if (!cur) {
        baselineMissing += 1;
      } else if (cur.sha256 === item.sha256) {
        baselineMatched += 1;
      } else {
        baselineDivergent += 1;
      }
    }
    if (baselineMissing > 0 || baselineDivergent > 0) {
      alerts.push(
        `CRITICO CONTRATOS: ${baselineMissing} ausente(s) e ${baselineDivergent} com hash SHA-256 divergente do baseline.`
      );
    }
  }

  const signedWithoutImage = signedRows.filter((r) => r.sem_imagem_assinatura === true).length;
  if (signedWithoutImage > 0) {
    alerts.push(`Detectados ${signedWithoutImage} contrato(s) assinado(s) sem imagem de assinatura.`);
  }

  // 3. Saúde financeira & anti-duplicidade
  const finHealth = queryReadOnly(
    `SELECT
       COUNT(*)::int AS total_transacoes,
       COALESCE(SUM(CASE WHEN tipo = 'receita' THEN ROUND(valor * 100)::bigint ELSE 0 END), 0)::bigint AS soma_receitas_centavos,
       COALESCE(SUM(CASE WHEN tipo = 'despesa' THEN ROUND(valor * 100)::bigint ELSE 0 END), 0)::bigint AS soma_despesas_centavos,
       COUNT(*) FILTER (WHERE valor < 0)::int AS transacoes_valor_negativo
     FROM public.transacoes;`
  )[0] || {};

  const dupObrigacoes = queryReadOnly(
    `SELECT COUNT(*)::int AS grupos_duplicados
     FROM (
       SELECT obrigacao_id
       FROM public.transacoes
       WHERE obrigacao_id IS NOT NULL
       GROUP BY obrigacao_id
       HAVING COUNT(*) > 1
     ) sub;`
  )[0] || { grupos_duplicados: 0 };

  const negOrcamentos = queryReadOnly(
    `SELECT COUNT(*)::int AS orcamentos_valor_negativo
     FROM public.orcamentos
     WHERE COALESCE(total, 0) < 0;`
  )[0] || { orcamentos_valor_negativo: 0 };

  if (Number(dupObrigacoes.grupos_duplicados) > 0) {
    alerts.push(`DUPLICIDADE FINANCEIRA: ${dupObrigacoes.grupos_duplicados} obrigacao_id duplicado(s) em transacoes.`);
  }
  if (Number(finHealth.transacoes_valor_negativo) > 0) {
    alerts.push(`Detectadas ${finHealth.transacoes_valor_negativo} transacoes com valor negativo.`);
  }
  if (Number(negOrcamentos.orcamentos_valor_negativo) > 0) {
    alerts.push(`Detectados ${negOrcamentos.orcamentos_valor_negativo} orcamentos com valor_total negativo.`);
  }

  // 4. Fila de PDF e amostragem de leitura de 1 PDF no Storage (sem logar nome de arquivo)
  const pdfQueue = queryReadOnly(
    `SELECT
       COUNT(*)::int AS total_fila,
       COUNT(*) FILTER (WHERE status = 'erro')::int AS fila_com_erro,
       COUNT(*) FILTER (WHERE status = 'pendente')::int AS fila_pendente
     FROM public.fila_arquivamento_pdf;`
  )[0] || { total_fila: 0, fila_com_erro: 0, fila_pendente: 0 };

  let storageSamplePdfOk = false;
  let storageSampleHttpStatus = null;
  const sampleObj = queryReadOnly(
    `SELECT bucket_id, name
     FROM storage.objects
     WHERE lower(name) LIKE '%.pdf'
     ORDER BY created_at DESC
     LIMIT 1;`
  )[0];

  if (sampleObj) {
    const serviceKey = getServiceKeyInMemory();
    if (serviceKey) {
      const encoded = sampleObj.name
        .split('/')
        .map((s) => encodeURIComponent(s))
        .join('/');
      const pdfUrl = `${SUPABASE_URL}/storage/v1/object/${encodeURIComponent(sampleObj.bucket_id)}/${encoded}`;
      const { resp } = await timedFetch(pdfUrl, {
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
          Range: 'bytes=0-7',
        },
      });
      storageSampleHttpStatus = resp.status;
      const headBytes = Buffer.from(await resp.arrayBuffer()).toString('ascii');
      storageSamplePdfOk = (resp.status === 200 || resp.status === 206) && headBytes.startsWith('%PDF-');
      if (!storageSamplePdfOk) {
        alerts.push(`Leitura de amostra PDF no Storage falhou (HTTP ${resp.status}).`);
      }
    }
  }

  if (baseline && Number(countsRow.storage_objects) < Number(baseline.storageTotalArquivos || 0)) {
    alerts.push(
      `Reducao inesperada em storage.objects (${countsRow.storage_objects} < baseline ${baseline.storageTotalArquivos}).`
    );
  }

  // 5. Auditoria e confirmações de descontos elevados (agregado, sem PII)
  const audit24h = queryReadOnly(
    `SELECT COUNT(*)::int AS total_ultimas_24h
     FROM public.audit_logs
     WHERE criado_em >= now() - interval '24 hours';`
  )[0] || { total_ultimas_24h: 0 };

  const descontosAudit = queryReadOnly(
    `SELECT
       COUNT(*)::int AS total,
       COUNT(*) FILTER (WHERE invalidado_em IS NULL)::int AS ativos,
       COUNT(*) FILTER (WHERE invalidado_em IS NOT NULL)::int AS invalidados
     FROM public.orcamento_descontos_confirmacoes;`
  )[0] || { total: 0, ativos: 0, invalidados: 0 };

  return {
    contagensModulos: {
      pacientes: Number(countsRow.pacientes || 0),
      prontuarios: Number(countsRow.prontuarios || 0),
      anamneses: Number(countsRow.anamneses || 0),
      orcamentos: Number(countsRow.orcamentos || 0),
      documentosClinicos: Number(countsRow.documentos_clinicos || 0),
      transacoes: Number(countsRow.transacoes || 0),
      storageObjects: Number(countsRow.storage_objects || 0),
    },
    contratosAssinados: {
      totalAtual: signedRows.length,
      novosPosBaseline: Math.max(0, signedRows.length - baselineTotal),
      baselineTotal,
      baselineMatchedSha256: baselineMatched,
      baselineMissing,
      baselineDivergentSha256: baselineDivergent,
      assinadosSemImagem: signedWithoutImage,
    },
    financeiro: {
      totalTransacoes: Number(finHealth.total_transacoes || 0),
      somaReceitasCentavos: Number(finHealth.soma_receitas_centavos || 0),
      somaDespesasCentavos: Number(finHealth.soma_despesas_centavos || 0),
      obrigacoesDuplicadas: Number(dupObrigacoes.grupos_duplicados || 0),
      transacoesNegativas: Number(finHealth.transacoes_valor_negativo || 0),
      orcamentosNegativos: Number(negOrcamentos.orcamentos_valor_negativo || 0),
    },
    pdfsStorage: {
      filaTotal: Number(pdfQueue.total_fila || 0),
      filaPendente: Number(pdfQueue.fila_pendente || 0),
      filaComErro: Number(pdfQueue.fila_com_erro || 0),
      amostraPdfHttpStatus: storageSampleHttpStatus,
      amostraPdfValida: storageSamplePdfOk,
    },
    auditoria: {
      auditLogsUltimas24h: Number(audit24h.total_ultimas_24h || 0),
      descontosElevadosTotal: Number(descontosAudit.total || 0),
      descontosElevadosAtivos: Number(descontosAudit.ativos || 0),
      descontosElevadosInvalidados: Number(descontosAudit.invalidados || 0),
    },
  };
}

function computeMonitoringDay(now) {
  const deployStart = new Date(`${DEPLOY_DATE_ISO}T00:00:00Z`);
  const diffDays = Math.floor((now.getTime() - deployStart.getTime()) / (24 * 60 * 60 * 1000));
  return Math.max(0, diffDays);
}

(async () => {
  try {
    if (isInsidePath(MONITOR_REPORT_DIR, REPO_ROOT)) {
      throw new Error(
        `BLOQUEIO DE SEGURANCA: MONITOR_REPORT_DIR ("${MONITOR_REPORT_DIR}") esta dentro do repositorio Git.`
      );
    }

    const now = new Date();
    const alerts = [];

    const frontendPwa = await checkFrontendAndPwa(alerts);
    const edgeFunctions = await checkEdgeFunctions(alerts);
    const authRls = await checkAuthAndRlsSafety(alerts);
    const dadosIntegridade = await checkContractsFinanceAndStorage(alerts);

    const report = {
      checkedAt: now.toISOString(),
      janelaPosDeployDia: computeMonitoringDay(now),
      janelaAlvoDias: 7,
      status: alerts.length === 0 ? 'SAUDAVEL' : 'ALERTA',
      alertas: alerts,
      privacidadeConfirmada: 'ZERO_PII_OU_DADOS_CLINICOS',
      frontendPwa,
      edgeFunctions,
      authRls,
      dadosIntegridade,
    };

    fs.mkdirSync(MONITOR_REPORT_DIR, { recursive: true });
    const dayStr = now.toISOString().slice(0, 10);
    const reportPath = path.join(MONITOR_REPORT_DIR, `monitor-${dayStr}.json`);
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), 'utf8');

    console.log(`[MONITOR V3] Relatorio salvo fora do Git: ${reportPath}`);
    console.log(JSON.stringify(report, null, 2));

    if (alerts.length > 0) {
      process.exit(2);
    }
  } catch (err) {
    console.error(`[MONITOR ERRO] ${err.message}`);
    process.exit(1);
  }
})();
