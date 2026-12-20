/**
 * ORQUESTRADOR DE CERTIFICAÇÃO FINAL DEFINITIVA — V5.2 CLÍNICA ROSE (28 SUÍTES)
 *
 * Executa TODAS as 28 suítes aplicáveis sobre o MESMO commit consolidado de
 * `release/v5.2-definitiva-homolog` exclusivamente contra Homologação (`fsroaymkuopapwlnknhl`):
 *  - 24 suítes oficiais V5.0.2 Final (443 casos)
 *  - 3 suítes oficiais V5.2 Central de Documentos (35 casos)
 *  - 1 suíte Portão de Encerramento V5.2 Definitiva (10 casos)
 */

const fs = require('fs');
const path = require('path');
const { spawnSync, execSync } = require('child_process');

const HOMOLOG_REF = 'fsroaymkuopapwlnknhl';
const PREVIEW_URL =
  process.env.PREVIEW_URL || 'https://release-v5-2-definitiva-homolog.sistema-clinica-rose.pages.dev';
const ARTIFACT_OUT =
  process.env.ARTIFACT_OUT ||
  'C:/Users/Jhonatha/.gemini/antigravity/brain/5f3a0ed5-19e6-4de8-abf2-4a12824de11a/resultado_certificacao_v52_definitiva_28_suites.json';

function loadEnvHomolog() {
  const txt = fs.readFileSync('.env.homologacao', 'utf8');
  const env = {};
  for (const line of txt.split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) env[m[1]] = m[2].replace(/^['"]|['"]$/g, '').trim();
  }
  if (!env.VITE_SUPABASE_URL?.includes(HOMOLOG_REF)) {
    throw new Error('TRAVA DE SEGURANÇA: .env.homologacao inválido!');
  }
  return env;
}

function getHomologServiceKey() {
  if (process.env.HOMOLOG_SERVICE_KEY) return process.env.HOMOLOG_SERVICE_KEY;
  if (process.env.HOMOLOG_SUPABASE_SERVICE_ROLE_KEY) return process.env.HOMOLOG_SUPABASE_SERVICE_ROLE_KEY;
  try {
    const out = execSync(`npx --yes supabase projects api-keys --project-ref ${HOMOLOG_REF} -o json`, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const idx = out.indexOf('[');
    if (idx >= 0) {
      const arr = JSON.parse(out.slice(idx));
      return arr.find((k) => k.name === 'service_role')?.api_key || '';
    }
  } catch {}
  return '';
}

const SUITES = [
  // === 24 SUÍTES OFICIAIS V5.0.2 FINAL (443 CASOS) ===
  'scripts/test-v410-composicao-financeira-cronograma.cjs',
  'scripts/test-v410-usabilidade-monetaria-percentuais.cjs',
  'scripts/test-v411-aprovacao-atomica-mobile-parceria.cjs',
  'scripts/test-v420-orcamento-inteligente.cjs',
  'scripts/test-v421-interpretacao-texto-livre-25.cjs',
  'scripts/test-v431-hotfix-aprovacao-publica-presencial.cjs',
  'scripts/test-v432-central-integridade-auditoria.cjs',
  'scripts/test-v440-orientacoes-pos-procedimento.cjs',
  'scripts/test-v440-central-documentos-clinicos.cjs',
  'scripts/test-v440-preenchimento-clinico-inteligente.cjs',
  'scripts/test-v450-auditoria-privacidade-voz-modelos.cjs',
  'scripts/test-v450-ficha-clinica-estados-unit.cjs',
  'scripts/test-v450-transacoes-financeiras-simplificadas.cjs',
  'scripts/test-v450-integracao-clinica-completa.cjs',
  'scripts/test-v500-engines-unit.cjs',
  'scripts/test-v500-auditoria-360-completa.cjs',
  'scripts/test-v501-pglite-migrations-rollback.cjs',
  'scripts/test-v501-seguranca-rls-crossdevice-financeiro.cjs',
  'scripts/test-v501-e2e-visual-logout-financeiro.cjs',
  'scripts/test-v502-storage-url-direta-multitenant-sessao.cjs',
  'scripts/test-v402-hotfix-isolado-pglite.cjs',
  'scripts/test-v502-contrato-assinado-pdf-storage-real.cjs',
  'scripts/test-v502-auditoria-financeira-profunda.cjs',
  'scripts/test-v502-frente-a-ajustes-finais.cjs',
  // === 3 SUÍTES V5.2 CENTRAL DE DOCUMENTOS PERSONALIZÁVEIS (35 CASOS) ===
  'scripts/test-v520-central-documentos-personalizaveis.cjs',
  'scripts/test-v520-supabase-real-homolog.cjs',
  'scripts/test-v520-e2e-navegador-isolado.cjs',
  // === 1 SUÍTE PORTÃO DE ENCERRAMENTO V5.2 DEFINITIVA (10 CASOS) ===
  'scripts/test-v52-encerramento-gate.cjs',
];

function parseCounts(stdout) {
  const lines = stdout.split(/\r?\n/).filter(Boolean);
  const summaryLine =
    [...lines]
      .reverse()
      .find((l) => /RESUMO|RESULTADO FINAL|UNITÁRIOS|AUDITORIA|PASS \[PGlite/i.test(l)) ||
    lines[lines.length - 1] ||
    '';

  let m = summaryLine.match(/(\d+)\s*\/\s*(\d+)/);
  if (m) {
    return { passed: Number(m[1]), total: Number(m[2]), line: summaryLine.trim() };
  }
  m = summaryLine.match(/(\d+)\s+PASS\s*\/\s*(\d+)\s+FAIL/i);
  if (m) {
    const p = Number(m[1]);
    const f = Number(m[2]);
    return { passed: p, total: p + f, line: summaryLine.trim() };
  }
  return { passed: 0, total: 0, line: summaryLine.trim() };
}

(async () => {
  const envH = loadEnvHomolog();
  const srvKey = getHomologServiceKey();
  const commit = execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim();
  const branch = execSync('git rev-parse --abbrev-ref HEAD', { encoding: 'utf8' }).trim();

  const childEnv = {
    ...process.env,
    PREVIEW_URL,
    PREVIEW_V5_URL: PREVIEW_URL,
    PREVIEW_ORIGIN: PREVIEW_URL,
    HOMOLOG_ANON_KEY: envH.VITE_SUPABASE_ANON_KEY,
    HOMOLOG_SERVICE_KEY: srvKey,
    HOMOLOG_SUPABASE_SERVICE_ROLE_KEY: srvKey,
  };

  console.log(`\n====================================================================`);
  console.log(`CERTIFICAÇÃO DEFINITIVA V5.2: ${SUITES.length} SUÍTES (${branch} @ ${commit.slice(0, 7)})`);
  console.log(`PREVIEW: ${PREVIEW_URL}`);
  console.log(`====================================================================\n`);

  const results = [];
  let suitesPassed = 0;
  let suitesFailed = 0;
  let casesTotal = 0;
  let casesPassed = 0;

  for (let i = 0; i < SUITES.length; i++) {
    const suite = SUITES[i];
    const start = Date.now();
    let run = spawnSync(process.execPath, [suite], {
      env: childEnv,
      encoding: 'utf8',
      maxBuffer: 20 * 1024 * 1024,
      timeout: 240000,
    });
    let retried = false;
    if (run.status !== 0) {
      retried = true;
      run = spawnSync(process.execPath, [suite], {
        env: childEnv,
        encoding: 'utf8',
        maxBuffer: 20 * 1024 * 1024,
        timeout: 240000,
      });
    }
    const ms = Date.now() - start;
    const out = (run.stdout || '') + '\n' + (run.stderr || '');
    const parsed = parseCounts(out);
    const ok = run.status === 0;
    if (ok) suitesPassed++;
    else suitesFailed++;
    casesTotal += parsed.total;
    casesPassed += parsed.passed;

    const entry = {
      index: i + 1,
      suite,
      ok,
      retried,
      ms,
      passed: parsed.passed,
      total: parsed.total,
      failed: Math.max(0, parsed.total - parsed.passed),
      line: parsed.line,
      errorTail: ok ? undefined : out.slice(-500),
    };
    results.push(entry);
    console.log(
      `[${String(i + 1).padStart(2, '0')}/${SUITES.length}] ${ok ? 'PASS' : 'FAIL'} ${suite} (${parsed.passed}/${parsed.total}, ${(ms / 1000).toFixed(1)}s${retried ? ', retry' : ''})`
    );
  }

  const report = {
    branch,
    commit,
    previewUrl: PREVIEW_URL,
    executedAt: new Date().toISOString(),
    suitesTotal: SUITES.length,
    suitesPassed,
    suitesFailed,
    casesTotal,
    casesPassed,
    casesFailed: Math.max(0, casesTotal - casesPassed),
    results,
  };

  fs.mkdirSync(path.dirname(ARTIFACT_OUT), { recursive: true });
  fs.writeFileSync(ARTIFACT_OUT, JSON.stringify(report, null, 2), 'utf8');

  console.log(`\n====================================================================`);
  console.log(`TOTAL: ${suitesPassed}/${SUITES.length} SUÍTES APROVADAS | ${casesPassed}/${casesTotal} CASOS PASS | ${suitesFailed} FALHA(S)`);
  console.log(`Relatório salvo em: ${ARTIFACT_OUT}`);
  console.log(`====================================================================`);

  if (suitesFailed > 0) process.exit(1);
})();
