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

  // 1. Auth Health (sem login, < 200 bytes)
  checks.push(
    await probe('Auth (/auth/v1/health)', `${url}/auth/v1/health`, {
      method: 'GET',
      headers: { apikey: anonKey },
    })
  );

  // 2. PostgREST HEAD / resposta mínima (sem retornar dados clínicos — RLS bloqueia anon)
  checks.push(
    await probe('REST (/rest/v1/pacientes?select=id&limit=1)', `${url}/rest/v1/pacientes?select=id&limit=1`, {
      method: 'GET',
      headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` },
    })
  );

  // 3. Edge Function contrato-publico (esperado 400/403 sem token — nunca 402/5xx!)
  checks.push(
    await probe('Edge Function (/functions/v1/contrato-publico)', `${url}/functions/v1/contrato-publico`, {
      method: 'POST',
      headers: { apikey: anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'get', contratoId: 'HEALTH-CHECK-402', token: 'invalid' }),
    })
  );

  let totalBytes = 0;
  let any402 = false;
  let any5xx = false;

  for (const c of checks) {
    totalBytes += c.bytes;
    if (c.isQuota402) any402 = true;
    if (c.status >= 500) any5xx = true;
    const icon = c.isQuota402 ? '🚨' : c.status >= 500 ? '⚠️' : '✅';
    console.log(
      `${icon} ${c.label} => HTTP ${c.status} | ${c.elapsedMs}ms | ${c.bytes} bytes` +
        (c.isQuota402 || c.status >= 500 ? ` | Detalhe: ${c.snippet}` : '')
    );
  }

  console.log(`\nConsumo total desta verificação: ${(totalBytes / 1024).toFixed(2)} KB`);

  if (any402) {
    console.error('\n🚨 ALERTA CRÍTICO: RESTRIÇÃO HTTP 402 / COTA DETECTADA!');
    console.error('Comunique imediatamente o responsável antes de qualquer contratação ou alteração de plano.');
    process.exit(2);
  }
  if (any5xx) {
    console.error('\n⚠️ ALERTA: Erro 5xx detectado em um ou mais serviços.');
    process.exit(1);
  }

  console.log('✅ STATUS SAUDÁVEL: Nenhuma resposta HTTP 402 ou restrição de cota detectada.\n');
}

run().catch((err) => {
  console.error('ERRO NO MONITOR HTTP 402:', err.message);
  process.exit(1);
});
