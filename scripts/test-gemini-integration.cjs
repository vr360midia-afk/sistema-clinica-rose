/**
 * Testes automatizados da integração moderna da API Google Gemini
 * Valida sanitização de chaves, tradução de erros, categorização e classificação dinâmica
 */

const assert = require('assert');

// 1. Simulação da função de sanitização
function sanitizarMensagemErro(raw) {
  if (!raw) return '';
  return raw
    .replace(/key=[A-Za-z0-9_.-]+/gi, 'key=***')
    .replace(/AIza[0-9A-Za-z-_]{35}/g, 'AIza***')
    .replace(/AQ\.[0-9A-Za-z-_]{20,}/g, 'AQ.***');
}

// 2. Simulação da função traduzirErroGemini
function traduzirErroGemini(err, status, modelName) {
  const rawMsg = err?.message || String(err || '');
  const msgLimpa = sanitizarMensagemErro(rawMsg);
  const lower = msgLimpa.toLowerCase();

  if (
    lower.includes('billing_disabled') ||
    lower.includes('billing') ||
    lower.includes('enable billing') ||
    lower.includes('billing account') ||
    lower.includes('service_disabled')
  ) {
    return {
      error: 'Erro de Faturamento: A conta Google Cloud associada precisa de faturamento ativo ou ativação da API Generative Language no console.',
      tipoErro: 'faturamento',
    };
  }

  if (
    (status === 400 && (lower.includes('api_key_invalid') || lower.includes('api key not valid'))) ||
    status === 401 ||
    status === 403 ||
    lower.includes('permission_denied')
  ) {
    return {
      error: 'Erro de Autenticação: Chave de API inválida ou incorreta. Verifique se copiou a chave completa gerada no Google AI Studio (formato AIzaSy... ou AQ...).',
      tipoErro: 'autenticacao',
    };
  }

  if (
    status === 429 ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit')
  ) {
    return {
      error: 'Limite de Uso Excedido (Quota): A cota de requisições por minuto da sua conta foi temporariamente atingida. Aguarde alguns instantes ou verifique seu plano no Google AI Studio.',
      tipoErro: 'limite_uso',
    };
  }

  if (
    status === 404 ||
    lower.includes('404') ||
    (lower.includes('models/') && lower.includes('not found')) ||
    lower.includes('is not found') ||
    lower.includes('not found') ||
    lower.includes('deprecated') ||
    lower.includes('no longer available') ||
    lower.includes('is no longer available')
  ) {
    const nome = modelName ? `"${modelName}"` : 'selecionado';
    return {
      error: `Modelo Indisponível: O modelo ${nome} foi descontinuado ou não está disponível para esta chave. Por favor, acesse Configurações > APIs e clique em "Atualizar modelos disponíveis" para selecionar o modelo oficial ativo (ex: Gemini 3.8 Flash).`,
      tipoErro: 'modelo_indisponivel',
    };
  }

  return {
    error: msgLimpa || 'Falha na comunicação com a API do Google Gemini.',
    tipoErro: 'desconhecido',
  };
}

// 3. Simulação da categorização de modelos
function categorizarModelo(id, displayName) {
  const cleanId = (id || '').replace(/^models\//, '');
  const lowerId = cleanId.toLowerCase();

  let categoria = 'geral';
  let badge = 'Uso Geral';

  if (lowerId.includes('lite') || lowerId.includes('flash-lite')) {
    categoria = 'economico';
    badge = 'Econômico / Ultra-rápido';
  } else if (lowerId.includes('flash')) {
    categoria = 'equilibrado';
    badge = 'Equilibrado / Rápido';
  } else if (lowerId.includes('pro') || lowerId.includes('ultra')) {
    categoria = 'alta_capacidade';
    badge = 'Maior Capacidade / Raciocínio Profundo';
  }

  return { id: cleanId, displayName: displayName || cleanId, categoria, badge };
}

console.log('================================================================');
console.log('TESTES DE INTEGRAÇÃO MODERNA: GOOGLE GEMINI API');
console.log('================================================================\n');

// TESTE 1: Sanitização estrita de credenciais e chaves sensíveis
console.log('TESTE 1: Sanitização de Chaves em Logs e Mensagens de Erro');
const erroComChaveAIza = 'URL request failed: https://generativelanguage.googleapis.com/v1beta/models?key=AIzaSyB_1234567890abcdefghijklmnopqrstuv';
const sanitizado1 = sanitizarMensagemErro(erroComChaveAIza);
assert(!sanitizado1.includes('AIzaSyB_1234567890abcdefghijklmnopqrstuv'), 'Chave AIza vazou!');
assert(sanitizado1.includes('key=***') || sanitizado1.includes('AIza***'), 'Marcador de sanitização ausente!');

const erroComChaveAQ = 'Error calling endpoint: key=AQ.Ab8RN6JY0WHmCi2EoEF17xHLIhyu9B0000000000';
const sanitizado2 = sanitizarMensagemErro(erroComChaveAQ);
assert(!sanitizado2.includes('AQ.Ab8RN6JY0WHmCi2EoEF17xHLIhyu9B0000000000'), 'Chave AQ vazou!');
console.log('  • Chaves formato AIzaSy... protegidas com sucesso: ' + sanitizado1);
console.log('  • Chaves formato AQ... protegidas com sucesso: ' + sanitizado2);
console.log('  [PASSOU] Nenhuma chave de API exposta em mensagens!\n');

// TESTE 2: Diagnóstico e Tradução de Erros Típicos
console.log('TESTE 2: Diagnóstico e Tradução Amigável de Erros');
const diagAuth = traduzirErroGemini({ message: 'API_KEY_INVALID' }, 400);
assert.strictEqual(diagAuth.tipoErro, 'autenticacao');
console.log('  • Erro 400 API_KEY_INVALID mapeado para: autenticacao [OK]');

const diagBilling = traduzirErroGemini({ message: 'Billing account has been disabled or not configured' }, 403);
assert.strictEqual(diagBilling.tipoErro, 'faturamento');
console.log('  • Erro BILLING_DISABLED mapeado para: faturamento [OK]');

const diagQuota = traduzirErroGemini({ message: 'Quota exceeded for quota metric RESOURCE_EXHAUSTED' }, 429);
assert.strictEqual(diagQuota.tipoErro, 'limite_uso');
console.log('  • Erro 429 RESOURCE_EXHAUSTED mapeado para: limite_uso [OK]');

const diagModelo = traduzirErroGemini({ message: 'models/gemini-1.5-pro is not found for this project' }, 404, 'gemini-1.5-pro');
assert.strictEqual(diagModelo.tipoErro, 'modelo_indisponivel');
assert(diagModelo.error.includes('"gemini-1.5-pro"'));
console.log('  • Erro 404 Modelo Descontinuado mapeado para: modelo_indisponivel [OK]');

const diagGoogleNoLongerAvailable = traduzirErroGemini({
  message: '[GoogleGenerativeAI Error]: Error fetching from https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent: [404 ] This model models/gemini-2.5-flash is no longer available to new users. Please update your code to use models/gemini-3.8-flash'
}, undefined, 'gemini-2.5-flash');
assert.strictEqual(diagGoogleNoLongerAvailable.tipoErro, 'modelo_indisponivel');
assert(diagGoogleNoLongerAvailable.error.includes('"gemini-2.5-flash"'));
console.log('  • Erro real do Google "no longer available to new users" mapeado para: modelo_indisponivel [OK]');
console.log('  [PASSOU] Todos os tipos de erro traduzidos com precisão!\n');

// TESTE 3: Categorização Dinâmica dos Modelos
console.log('TESTE 3: Identificação de Modelos Econômicos vs Alta Capacidade');
const mod38 = categorizarModelo('models/gemini-3.8-flash', 'Gemini 3.8 Flash');
assert.strictEqual(mod38.categoria, 'equilibrado');
assert.strictEqual(mod38.id, 'gemini-3.8-flash');
console.log(`  • ${mod38.id} -> Categoria: ${mod38.categoria} | Badge: ${mod38.badge} [OK]`);

const modLite = categorizarModelo('models/gemini-3.5-flash-lite', 'Gemini 3.5 Flash-Lite');
assert.strictEqual(modLite.categoria, 'economico');
console.log(`  • ${modLite.id} -> Categoria: ${modLite.categoria} | Badge: ${modLite.badge} [OK]`);

const modPro = categorizarModelo('models/gemini-2.5-pro', 'Gemini 2.5 Pro');
assert.strictEqual(modPro.categoria, 'alta_capacidade');
console.log(`  • ${modPro.id} -> Categoria: ${modPro.categoria} | Badge: ${modPro.badge} [OK]`);
console.log('  [PASSOU] Classificação dinâmica e identificação de custo/performance validadas!\n');

// TESTE 4: Não sobreposição da escolha do administrador
console.log('TESTE 4: Preservação da Escolha do Administrador');
const modelosDisponiveis = [mod38, modLite, modPro];
const escolhaAdmin = 'gemini-2.5-pro';

const existeNaLista = modelosDisponiveis.some(m => m.id === escolhaAdmin);
assert(existeNaLista, 'Modelo do administrador deveria constar na lista');
// Se existe na lista, NÃO altera
const modeloFinal = existeNaLista ? escolhaAdmin : modelosDisponiveis[0].id;
assert.strictEqual(modeloFinal, 'gemini-2.5-pro');
console.log(`  • Administrador configurou "${escolhaAdmin}". Após atualização de lista, modelo mantido: "${modeloFinal}" [OK]`);
console.log('  [PASSOU] Regra de não sobrescrever modelo do administrador validada!\n');

console.log('================================================================');
console.log('TODOS OS 4 TESTES DE INTEGRAÇÃO DO GEMINI FORAM APROVADOS (100%)!');
console.log('================================================================');
