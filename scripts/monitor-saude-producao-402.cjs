/**
 * MONITOR PREVENTIVO ULTRALEVE DE SAÚDE E HTTP 402 (RESTRIÇÃO DE COTA SUPABASE)
 * Sistema Clínica Rose — V3.0.2
 *
 * Objetivo:
 * - Verificar após o encerramento do período de carência (06/12/2026) se há qualquer
 *   resposta HTTP 402 (Payment Required / quota restriction) em REST, Auth, Storage ou Edge Function.
 * - Consumo ultraleve (< 2 KB totais por execução, somente leitura, ZERO PII, ZERO escrita).
 * - Por padrão aponta para HOMOLOGAÇÃO; para verificar Produção use explicitamente `--prod`.
 *
 * Uso:
 *   node scripts/monitor-saude-producao-402.cjs           (testa Homologação)
 *   node scripts/monitor-saude-producao-402.cjs --prod    (sonda ultraleve somente leitura em Produção)
 */

const fs = require('fs');
const path = require('path');

function readEnvFile(fileName) {
  const fullPath = path.resolve(process.cwd(), fileName);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Arquivo ${fileName} não encontrado.`);
  }
  const raw = fs.readFileSync(fullPath, 'utf8');
  const get = (k) => {
    const m = raw.match(new RegExp(`^${k}\\s*=\\s*(.+)$`, 'm'));
    return m ? m[1].trim().replace(/^['"]|['"]$/g, '') : '';
  };
  const url = get('VITE_SUPABASE_URL');
  const anonKey = get('VITE_SUPABASE_ANON_KEY') || get('VITE_SUPABASE_PUBLISHABLE_KEY');
  if (!url || !anonKey) {
    throw new Error(`VITE_SUPABASE_URL ou chave pública ausente em ${fileName}.`);
  }
  return { url, anonKey };
}

async function probe(label, url, options = {}) {
  const t0 = Date.now();
  const res = await fetch(url, options);
  const text = await res.text();
  const elapsedMs = Date.now() - t0;
  const bytes = Buffer.byteLength(text, 'utf8');
  const isQuota402 =
    res.status === 402 ||
    /payment required|quota|exceeded|restricted|egress/i.test(text);

  return {
    label,
    status: res.status,
    elapsedMs,
    bytes,
    isQuota402,
    snippet: isQuota402 || res.status >= 500 ? text.slice(0, 200) : 'OK',
  };
}

async function run() {
  const isProd = process.argv.includes('--prod');
  const envFile = isProd ? '.env' : '.env.homologacao';
  const envLabel = isProd ? 'PRODUÇÃO (skonxcdojbkbfnfemayz)' : 'HOMOLOGAÇÃO (fsroaymkuopapwlnknhl)';
  const { url, anonKey } = readEnvFile(envFile);

  console.log('\n========================================================================');
  console.log(`🩺 MONITOR PREVENTIVO HTTP 402 (ULTRALEVE / SOMENTE LEITURA) — ${envLabel}`);
  console.log(`Data/Hora: ${new Date().toISOString()}`);
  console.log('========================================================================');

  const checks = [];
  const restHeaders = anonKey.startsWith('eyJ')
    ? { apikey: anonKey, Authorization: `Bearer ${anonKey}` }
    : { apikey: anonKey };

  // 1. Auth Health funcional (esperado HTTP 200, < 200 bytes)
  checks.push({
    ...(await probe('Auth Funcional (/auth/v1/health)', `${url}/auth/v1/health`, {
      method: 'GET',
      headers: { apikey: anonKey },
    })),
    expectedStatuses: [200],
  });

  // 2. Storage Gateway funcional (esperado HTTP 200, ~7 bytes)
  checks.push({
    ...(await probe('Storage Funcional (/storage/v1/version)', `${url}/storage/v1/version`, {
      method: 'GET',
      headers: { apikey: anonKey },
    })),
    expectedStatuses: [200],
  });

  // 3. PostgREST + RLS Guard funcional (esperado HTTP 200 [] vazio ou 401 sem dados clínicos; nunca 402/5xx)
  const restCheck = await probe(
    'REST + RLS Guard (/rest/v1/pacientes?select=id&limit=1)',
    `${url}/rest/v1/pacientes?select=id&limit=1`,
    {
      method: 'GET',
      headers: restHeaders,
    }
  );
  if (restCheck.status === 200 && restCheck.bytes > 5) {
    throw new Error('ALERTA DE SEGURANÇA RLS: consulta anon em pacientes retornou dados!');
  }
  checks.push({
    ...restCheck,
    expectedStatuses: [200, 401, 403],
  });

  // 4. Edge Function funcional (invocação real contrato-publico sem token válido: esperado 400/403/404, nunca 402/5xx)
  checks.push({
    ...(await probe('Edge Function Funcional (/functions/v1/contrato-publico)', `${url}/functions/v1/contrato-publico`, {
      method: 'POST',
      headers: { apikey: anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'get', contratoId: 'HEALTH-CHECK-402', token: 'invalid' }),
    })),
    expectedStatuses: [400, 403, 404],
  });

  let totalBytes = 0;
  let any402 = false;
  let anyUnexpected = false;

  for (const c of checks) {
    totalBytes += c.bytes;
    const statusOk = c.expectedStatuses.includes(c.status);
    if (c.isQuota402) any402 = true;
    if (!statusOk || c.status >= 500) anyUnexpected = true;
    const icon = c.isQuota402 ? '🚨' : !statusOk || c.status >= 500 ? '⚠️' : '✅';
    console.log(
      `${icon} ${c.label} => HTTP ${c.status} (esperado: ${c.expectedStatuses.join('/')}) | ${c.elapsedMs}ms | ${c.bytes} bytes` +
        (c.isQuota402 || !statusOk || c.status >= 500 ? ` | Detalhe: ${c.snippet}` : '')
    );
  }

  console.log(`\nConsumo total desta verificação: ${(totalBytes / 1024).toFixed(2)} KB`);

  if (any402) {
    console.error('\n🚨 ALERTA CRÍTICO: RESTRIÇÃO HTTP 402 / COTA DETECTADA!');
    console.error('Comunique imediatamente o responsável antes de qualquer contratação ou alteração de plano.');
    process.exit(2);
  }
  if (anyUnexpected) {
    console.error('\n⚠️ ALERTA: Um ou mais endpoints funcionais retornaram status inesperado ou 5xx.');
    process.exit(1);
  }

  console.log('✅ STATUS SAUDÁVEL: Todos os endpoints funcionais responderam conforme esperado (0 HTTP 402).\n');
}

run().catch((err) => {
  console.error('ERRO NO MONITOR HTTP 402:', err.message);
  process.exit(1);
});
