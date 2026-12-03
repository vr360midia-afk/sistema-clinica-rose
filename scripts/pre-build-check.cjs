const { loadEnv } = require('vite');

/**
 * SCRIPT DE VERIFICAÇÃO PRÉ-BUILD DE SEGURANÇA (PRODUÇÃO vs HOMOLOGAÇÃO)
 *
 * Regras Obrigatórias:
 * 1. Em modo PRODUÇÃO (branch 'main' ou padrão): EXIGE 'skonxcdojbkbfnfemayz' e BLOQUEIA homologação.
 * 2. Em modo HOMOLOGAÇÃO / PREVIEW (branch !== 'main' no Cloudflare Pages, VITE_APP_ENV='homologacao',
 *    ou flag --homolog): EXIGE 'fsroaymkuopapwlnknhl' e BLOQUEIA produção ('skonxcdojbkbfnfemayz').
 */

const PROD_REF = 'skonxcdojbkbfnfemayz';
const HOMOLOG_REF = 'fsroaymkuopapwlnknhl';

const cfBranch = (process.env.CF_PAGES_BRANCH || '').trim();
const isCliHomolog = process.argv.includes('--homolog') || process.env.npm_lifecycle_event === 'build:homolog';
const isEnvHomolog = (process.env.VITE_APP_ENV || '').toLowerCase() === 'homologacao';
const isPreviewBranch = Boolean(cfBranch && cfBranch !== 'main');

const isHomologTarget = isCliHomolog || isEnvHomolog || isPreviewBranch;

if (isHomologTarget) {
  const envHomolog = loadEnv('homologacao', process.cwd(), '');
  const targetUrl =
    (process.env.VITE_SUPABASE_URL && process.env.VITE_SUPABASE_URL.includes(HOMOLOG_REF)
      ? process.env.VITE_SUPABASE_URL
      : envHomolog.VITE_SUPABASE_URL) || '';
  const targetKey =
    (process.env.VITE_SUPABASE_URL && process.env.VITE_SUPABASE_URL.includes(HOMOLOG_REF)
      ? process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_ANON_KEY
      : envHomolog.VITE_SUPABASE_PUBLISHABLE_KEY || envHomolog.VITE_SUPABASE_ANON_KEY) || '';

  console.log('\n================================================================================');
  console.log('🧪 VERIFICAÇÃO PRÉ-BUILD DE SEGURANÇA — AMBIENTE ISOLADO DE HOMOLOGAÇÃO');
  console.log('================================================================================');

  if (!targetUrl || !targetKey) {
    console.error('\n❌ [FALHA CRÍTICA PRÉ-BUILD] Variáveis de homologação não configuradas!');
    process.exit(1);
  }

  if (targetUrl.includes(PROD_REF)) {
    console.error(`\n❌ [BLOQUEIO DE SEGURANÇA] Build de HOMOLOGAÇÃO tentou usar produção (${PROD_REF})!`);
    process.exit(1);
  }

  if (!targetUrl.includes(HOMOLOG_REF)) {
    console.error(`\n❌ [FALHA CRÍTICA DE DESTINO] Build de homologação exige '${HOMOLOG_REF}'!`);
    console.error(`URL detectada: ${targetUrl}`);
    process.exit(1);
  }

  console.log(`✓ Projeto Supabase Confirmado: ${HOMOLOG_REF} (HOMOLOGAÇÃO ISOLADA)`);
  console.log(`✓ Endpoint Validado:          ${targetUrl}`);
  console.log(`✓ Chave Pública (anon):       ${targetKey.slice(0, 16)}...`);
  if (cfBranch) console.log(`✓ Branch Cloudflare Pages:    ${cfBranch} (Preview Isolado)`);
  console.log('✓ Proteção Produção:          ATIVO — ZERO credenciais de produção no bundle');
  console.log('================================================================================\n');
  process.exit(0);
}

// ==============================================================================
// MODO PRODUÇÃO OFICIAL (main)
// ==============================================================================
const env = loadEnv('production', process.cwd(), '');
const targetUrl = env.VITE_SUPABASE_URL || '';
const targetKey = env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY || '';

console.log('\n================================================================================');
console.log('🔒 VERIFICAÇÃO PRÉ-BUILD DE SEGURANÇA (CLOUDFLARE PAGES / PRODUÇÃO)');
console.log('================================================================================');

if (!targetUrl) {
  console.error('\n❌ [FALHA CRÍTICA PRÉ-BUILD] VITE_SUPABASE_URL não configurada no ambiente de produção!');
  process.exit(1);
}

if (!targetKey) {
  console.error('\n❌ [FALHA CRÍTICA PRÉ-BUILD] Chave pública do Supabase não configurada no ambiente de produção!');
  process.exit(1);
}

if (!targetUrl.includes(PROD_REF)) {
  console.error(`\n❌ [FALHA CRÍTICA DE DESTINO] O build de produção exige o projeto '${PROD_REF}'!`);
  console.error(`URL detectada: ${targetUrl}`);
  console.error('Operação abortada para impedir publicação acidental de banco de teste/homologação em produção.\n');
  process.exit(1);
}

console.log(`✓ Projeto Supabase Confirmado: ${PROD_REF} (Produção Oficial)`);
console.log(`✓ Endpoint Validado:          ${targetUrl}`);
console.log(`✓ Chave Pública:               ${targetKey.slice(0, 16)}...`);
console.log('✓ Destino de Produção:         Cloudflare Pages (app.lentesemresinamaceio.com.br)');
console.log('================================================================================\n');

process.exit(0);
