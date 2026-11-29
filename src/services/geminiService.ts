import { GoogleGenerativeAI } from '@google/generative-ai';

export interface GeminiModelInfo {
  id: string; // Ex: "gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-2.5-flash", "gemini-2.5-pro"
  displayName: string;
  description: string;
  inputTokenLimit?: number;
  outputTokenLimit?: number;
  supportedGenerationMethods: string[];
  categoria: 'economico' | 'equilibrado' | 'alta_capacidade' | 'geral';
  badge: string;
}

export interface ListarModelosResult {
  success: boolean;
  models: GeminiModelInfo[];
  error?: string;
  tipoErro?: 'autenticacao' | 'faturamento' | 'limite_uso' | 'modelo_indisponivel' | 'desconhecido';
}

export interface TestarGeminiResult {
  success: boolean;
  message?: string;
  error?: string;
  tipoErro?: 'autenticacao' | 'faturamento' | 'limite_uso' | 'modelo_indisponivel' | 'desconhecido';
  model?: string;
}

export interface ExecutarGeminiParams {
  apiKey: string;
  modelName?: string;
  prompt: string;
  arquivos?: Array<{
    base64: string;
    mimeType: string;
  }>;
  systemInstruction?: string;
  maxOutputTokens?: number;
  temperature?: number;
}

/**
 * Sanitiza mensagens de erro removendo qualquer chave da URL ou dados sensíveis antes de exibir.
 */
function sanitizarMensagemErro(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/key=[A-Za-z0-9_.-]+/gi, 'key=***')
    .replace(/AIza[0-9A-Za-z-_]{35}/g, 'AIza***')
    .replace(/AQ\.[0-9A-Za-z-_]{20,}/g, 'AQ.***');
}

/**
 * Traduz erros do Google Gemini em diagnósticos em português com tipagem precisa.
 */
export function traduzirErroGemini(
  err: any,
  status?: number,
  modelName?: string
): { error: string; tipoErro: TestarGeminiResult['tipoErro'] } {
  const rawMsg = err?.message || String(err || '');
  const msgLimpa = sanitizarMensagemErro(rawMsg);
  const lower = msgLimpa.toLowerCase();

  // 1. Erro de Faturamento / Conta de Cobrança / Ativação de Serviço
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

  // 2. Erro de Autenticação / Chave Inválida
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

  // 3. Erro de Limite de Uso / Quota Excedida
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

  // 4. Erro de Modelo Indisponível / Descontinuado / 404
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

/**
 * Consulta dinamicamente a lista oficial de modelos disponíveis para a chave informada.
 * Endpoint: GET https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}
 */
export async function listarModelosGemini(apiKey: string): Promise<ListarModelosResult> {
  const trimmed = (apiKey || '').trim();
  if (!trimmed) {
    return {
      success: false,
      models: [],
      error: 'Chave de API do Gemini não informada.',
      tipoErro: 'autenticacao',
    };
  }

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(trimmed)}`;
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
    });

    if (!res.ok) {
      const errText = await res.text();
      let parsedErr: any = {};
      try {
        parsedErr = JSON.parse(errText);
      } catch {
        parsedErr = { message: errText };
      }
      const diag = traduzirErroGemini(parsedErr?.error || parsedErr, res.status);
      return {
        success: false,
        models: [],
        error: diag.error,
        tipoErro: diag.tipoErro,
      };
    }

    const data = await res.json();
    const rawList: any[] = Array.isArray(data?.models) ? data.models : [];

    // Filtra modelos compatíveis com geração de conteúdo (generateContent)
    // e exclui modelos exclusivamente de embeddings ou imagem pura
    const validos = rawList.filter((m: any) => {
      const methods: string[] = m.supportedGenerationMethods || [];
      const isGenerate = methods.includes('generateContent');
      const name = (m.name || '').toLowerCase();
      const isEmbedding = name.includes('embedding') || name.includes('aqa');
      return isGenerate && !isEmbedding;
    });

    const mapeados: GeminiModelInfo[] = validos.map((m: any) => {
      const cleanId = (m.name || '').replace(/^models\//, '');
      const lowerId = cleanId.toLowerCase();

      let categoria: GeminiModelInfo['categoria'] = 'geral';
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

      return {
        id: cleanId,
        displayName: m.displayName || cleanId,
        description: m.description || '',
        inputTokenLimit: m.inputTokenLimit,
        outputTokenLimit: m.outputTokenLimit,
        supportedGenerationMethods: m.supportedGenerationMethods || ['generateContent'],
        categoria,
        badge,
      };
    });

    // Ordenação inteligente:
    // Prioriza modelos recentes (versões 3.x, 2.x, etc.) e coloca modelos Flash/Pro em destaque
    mapeados.sort((a, b) => {
      const score = (id: string) => {
        let pts = 0;
        if (id.includes('3.8')) pts += 50;
        if (id.includes('3.5')) pts += 45;
        if (id.includes('3.')) pts += 40;
        if (id.includes('2.5')) pts += 35;
        if (id.includes('2.0') || id.includes('2.')) pts += 30;
        if (id.includes('flash')) pts += 10;
        if (id.includes('pro')) pts += 8;
        return pts;
      };
      return score(b.id) - score(a.id);
    });

    return {
      success: true,
      models: mapeados,
    };
  } catch (err: any) {
    const diag = traduzirErroGemini(err);
    return {
      success: false,
      models: [],
      error: diag.error,
      tipoErro: diag.tipoErro,
    };
  }
}

/**
 * Testa a chave de API e a disponibilidade real do modelo com uma requisição de generateContent.
 */
export async function testarGeminiKey(
  apiKey: string,
  modelName?: string
): Promise<TestarGeminiResult> {
  const trimmedKey = (apiKey || '').trim();
  const trimmedModel = (modelName || '').trim();

  if (!trimmedKey) {
    return {
      success: false,
      error: 'Chave de API do Gemini não informada.',
      tipoErro: 'autenticacao',
    };
  }

  if (!trimmedModel) {
    return {
      success: false,
      error: 'Nenhum modelo Gemini selecionado. Clique em "Atualizar modelos disponíveis" para selecionar um modelo ativo.',
      tipoErro: 'modelo_indisponivel',
    };
  }

  const cleanModelId = trimmedModel.replace(/^models\//, '');

  try {
    // Chamada HTTP direta com payload mínimo para validação real e rápida
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cleanModelId)}:generateContent?key=${encodeURIComponent(trimmedKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [{ text: 'Responda apenas OK' }],
          },
        ],
        generationConfig: {
          maxOutputTokens: 10,
          temperature: 0.1,
        },
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      let parsedErr: any = {};
      try {
        parsedErr = JSON.parse(errText);
      } catch {
        parsedErr = { message: errText };
      }
      const diag = traduzirErroGemini(parsedErr?.error || parsedErr, res.status, cleanModelId);
      return {
        success: false,
        error: diag.error,
        tipoErro: diag.tipoErro,
        model: cleanModelId,
      };
    }

    const data = await res.json();
    const texto = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';

    return {
      success: true,
      model: cleanModelId,
      message: `Conexão validada com sucesso! O modelo "${cleanModelId}" respondeu perfeitamente e está ativo para uso no sistema.`,
    };
  } catch (err: any) {
    const diag = traduzirErroGemini(err, undefined, cleanModelId);
    return {
      success: false,
      error: diag.error,
      tipoErro: diag.tipoErro,
      model: cleanModelId,
    };
  }
}

/**
 * Função global unificada para executar prompts multimodais (textos, imagens, boletos, fichas e PDFs)
 * utilizando o modelo configurado no sistema.
 */
export async function executarGeminiPrompt(
  params: ExecutarGeminiParams
): Promise<{ text: string; raw?: any }> {
  const {
    apiKey,
    modelName = 'gemini-3.8-flash',
    prompt,
    arquivos = [],
    systemInstruction,
    maxOutputTokens = 4096,
    temperature = 0.2,
  } = params;

  const trimmedKey = (apiKey || '').trim();
  if (!trimmedKey) {
    throw new Error('Chave de API do Gemini não configurada. Acesse Configurações > APIs.');
  }

  const cleanModel = modelName.replace(/^models\//, '');
  const genAI = new GoogleGenerativeAI(trimmedKey);

  const modelOptions: any = {
    model: cleanModel,
    generationConfig: {
      maxOutputTokens,
      temperature,
    },
  };

  if (systemInstruction) {
    modelOptions.systemInstruction = systemInstruction;
  }

  const model = genAI.getGenerativeModel(modelOptions);

  const parts: any[] = [{ text: prompt }];

  for (const arq of arquivos) {
    if (arq.base64) {
      parts.push({
        inlineData: {
          data: arq.base64,
          mimeType: arq.mimeType || 'image/jpeg',
        },
      });
    }
  }

  const result = await model.generateContent(parts);
  const response = await result.response;
  const text = response.text() || '';

  return { text, raw: response };
}

export interface AnaliseDocumentoResult {
  resumo: string;
  dados: {
    resumo?: string;
    tipo_detectado?: string;
    achados?: string[];
    dentes_mencionados?: string[];
    recomendacoes?: string[];
    texto_extraido?: string;
    queixa_principal?: string;
    historia_doenca?: string;
    exame_clinico?: string;
    diagnostico?: string;
    plano_tratamento?: string;
    observacoes?: string;
  };
}

/**
 * Analisa documentos clínicos, raio-x, fotos intraorais e exames diretamente via Google Gemini
 * com tolerância a falhas caso a Edge Function do Supabase não esteja deployada.
 */
export async function analisarDocumentoClinicoComGemini(params: {
  fileUrl?: string;
  file?: File | Blob;
  nome: string;
  tipo: string;
  apiKey: string;
  modelName?: string;
}): Promise<AnaliseDocumentoResult> {
  const { fileUrl, file, nome, tipo, apiKey, modelName = 'gemini-3.8-flash' } = params;

  const trimmedKey = (apiKey || '').trim();
  if (!trimmedKey) {
    throw new Error('Chave de API do Gemini não configurada em Configurações > APIs.');
  }

  let base64 = '';
  let mimeType = 'image/jpeg';

  if (file) {
    base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const res = reader.result as string;
        resolve(res.split(',')[1] || '');
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    mimeType = file.type || (nome.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg');
  } else if (fileUrl) {
    const res = await fetch(fileUrl);
    if (!res.ok) {
      throw new Error(`Falha ao carregar arquivo da URL para análise (${res.status})`);
    }
    const blob = await res.blob();
    base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const r = reader.result as string;
        resolve(r.split(',')[1] || '');
      };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
    mimeType = blob.type || (nome.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg');
  } else {
    throw new Error('Nenhum arquivo ou URL fornecido para análise.');
  }

  const rawModel = (modelName || '').replace(/^models\//, '');
  const activeModel = !rawModel || /1\.5|2\.0|2\.5-flash/i.test(rawModel) ? 'gemini-3.8-flash' : rawModel;

  const genAI = new GoogleGenerativeAI(trimmedKey);

  const prompt = `Você é assistente de uma clínica odontológica. Analise o arquivo enviado (arquivo: "${nome}", tipo informado: "${tipo}").
Responda SOMENTE com um JSON válido, sem formatação markdown ou código adicional, no formato:
{
  "resumo": "resumo clínico objetivo em português (2 a 4 frases)",
  "tipo_detectado": "raio-x | foto intraoral | foto extraoral | exame laboratorial | receita | atestado | documento | outro",
  "achados": ["achado relevante 1", "achado relevante 2"],
  "dentes_mencionados": ["11", "36"],
  "recomendacoes": ["sugestão de conduta 1"],
  "texto_extraido": "texto legível encontrado, se houver",
  "queixa_principal": "queixa/resumo em linguagem de prontuário",
  "historia_doenca": "história da doença relevante, se identificável",
  "exame_clinico": "descrição dos achados do exame/imagem",
  "diagnostico": "diagnóstico clínico ou hipótese",
  "plano_tratamento": "plano/recomendações de tratamento",
  "observacoes": "observações adicionais"
}
Não invente diagnóstico definitivo; descreva apenas o que é observável e sinalize incertezas.`;

  const imageParts = [
    {
      inlineData: {
        data: base64,
        mimeType,
      },
    },
  ];

  let response;
  try {
    const modelInstance = genAI.getGenerativeModel({ model: activeModel });
    const result = await modelInstance.generateContent([prompt, ...imageParts]);
    response = await result.response;
  } catch (errPrimario) {
    console.warn(`Falha no modelo principal (${activeModel}), tentando fallback resiliente...`, errPrimario);
    const fallbackModel = activeModel !== 'gemini-3.8-flash' ? 'gemini-3.8-flash' : 'gemini-3.5-flash-lite';
    const modelFallback = genAI.getGenerativeModel({ model: fallbackModel });
    const resultFallback = await modelFallback.generateContent([prompt, ...imageParts]);
    response = await resultFallback.response;
  }

  let text = response.text() || '{}';
  text = text.replace(/```json|```/g, '').trim();

  let dados: any = {};
  try {
    dados = JSON.parse(text);
  } catch {
    dados = { resumo: text };
  }

  return {
    resumo: dados.resumo || text,
    dados,
  };
}

export interface ItemNotaFiscalExtraido {
  descricao: string;
  quantidade: number;
  valorUnitario?: number;
  valorTotal: number;
}

export interface DadosNotaFiscalExtraida {
  fornecedorNome: string;
  cnpj?: string;
  numeroNota?: string;
  chaveAcesso?: string;
  dataEmissao?: string; // YYYY-MM-DD
  dataVencimento?: string; // YYYY-MM-DD
  valorTotal: number;
  metodoPagamentoSugerido?: 'boleto' | 'pix' | 'cartao' | 'dinheiro' | 'transferencia';
  categoriaSugerida: string;
  itens: ItemNotaFiscalExtraido[];
  observacoes?: string;
}

/**
 * Analisa e extrai dados de Notas Fiscais (DANFE/NFe/NFCe), Cupons Fiscais e Recibos (Dental, Motoboy, Prótese)
 * utilizando o modelo Gemini 3.8 Flash com visão computacional multimodal.
 */
export async function extrairDadosNotaFiscalComGemini(params: {
  file?: File | Blob;
  fileUrl?: string;
  apiKey: string;
  modelName?: string;
}): Promise<DadosNotaFiscalExtraida> {
  const { file, fileUrl, apiKey, modelName = 'gemini-3.8-flash' } = params;

  const trimmedKey = (apiKey || '').trim();
  if (!trimmedKey) {
    throw new Error('Chave de API do Gemini não configurada em Configurações > APIs.');
  }

  let base64 = '';
  let mimeType = 'image/jpeg';

  if (file) {
    base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const res = reader.result as string;
        resolve(res.split(',')[1] || '');
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    mimeType = file.type || 'image/jpeg';
  } else if (fileUrl) {
    const res = await fetch(fileUrl);
    if (!res.ok) {
      throw new Error(`Falha ao baixar imagem do comprovante (${res.status})`);
    }
    const blob = await res.blob();
    base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const r = reader.result as string;
        resolve(r.split(',')[1] || '');
      };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
    mimeType = blob.type || 'image/jpeg';
  } else {
    throw new Error('Nenhum arquivo ou URL fornecido para leitura.');
  }

  const rawModel = (modelName || '').replace(/^models\//, '');
  const activeModel = !rawModel || /1\.5|2\.0|2\.5-flash/i.test(rawModel) ? 'gemini-3.8-flash' : rawModel;

  const genAI = new GoogleGenerativeAI(trimmedKey);

  const prompt = `Você é um assistente financeiro contábil especialista em clínicas odontológicas e médicas.
Analise a imagem em anexo, que é uma Nota Fiscal (NF-e, NFC-e, DANFE), Cupom Fiscal, Recibo de Motoboy, Fatura de Dental ou Recibo de Laboratório de Prótese.

Extraia as informações com máxima precisão e responda EXCLUSIVAMENTE com um JSON válido (sem blocos markdown adicionais ou texto fora do JSON) no seguinte formato:
{
  "fornecedorNome": "Razão social ou Nome Fantasia do fornecedor ou prestador (ex: Dental Cremer, Laboratório Art Dental, Motoboy Express, Dental Speed)",
  "cnpj": "CNPJ do emitente formatado (00.000.000/0000-00) ou null se não houver",
  "numeroNota": "Número da nota fiscal, DANFE ou cupom (ex: NF-e 12458) ou null",
  "chaveAcesso": "Chave de acesso da NFe com 44 dígitos se visível, senão null",
  "dataEmissao": "Data de emissão no formato YYYY-MM-DD ou data atual se não legível",
  "dataVencimento": "Data de vencimento da fatura/boleto no formato YYYY-MM-DD (se houver parcelas ou prazo explícito, senão use a data de emissão ou null)",
  "valorTotal": 0.00,
  "metodoPagamentoSugerido": "boleto | pix | cartao | dinheiro | transferencia",
  "categoriaSugerida": "Dental / Materiais | Laboratório de Prótese | Motoboy / Logística | Equipamentos / Manutenção | Limpeza / Copa / Descartáveis | Serviços Terceiros | Outros",
  "itens": [
    {
      "descricao": "Nome do produto ou serviço (ex: Resina Composta Z350 XT, Luva de Procedimento, Entrega de Motoboy, Coroa em Zircônia)",
      "quantidade": 1,
      "valorUnitario": 0.00,
      "valorTotal": 0.00
    }
  ],
  "observacoes": "Resumo descritivo dos itens comprados e detalhes importantes"
}

Regras:
1. "valorTotal" DEVE ser um número decimal puro (ex: 249.90), nunca string com "R$".
2. Se for material de dentística (resinas, brocas, anestésicos, sugadores, luvas), defina categoriaSugerida como "Dental / Materiais".
3. Se for serviço de prótese, facetas ou modelos, defina categoriaSugerida como "Laboratório de Prótese".
4. Se for recibo de entregador ou motoboy, defina categoriaSugerida como "Motoboy / Logística".
5. Extraia o máximo de itens legíveis na lista "itens".
6. Se não houver data de vencimento expressa, deixe "dataVencimento" como null.`;

  const imageParts = [
    {
      inlineData: {
        data: base64,
        mimeType,
      },
    },
  ];

  let response;
  try {
    const modelInstance = genAI.getGenerativeModel({ model: activeModel });
    const result = await modelInstance.generateContent([prompt, ...imageParts]);
    response = await result.response;
  } catch (errPrimario) {
    console.warn(`Falha no modelo principal (${activeModel}), tentando fallback resiliente...`, errPrimario);
    const fallbackModel = activeModel !== 'gemini-3.8-flash' ? 'gemini-3.8-flash' : 'gemini-3.5-flash-lite';
    const modelFallback = genAI.getGenerativeModel({ model: fallbackModel });
    const resultFallback = await modelFallback.generateContent([prompt, ...imageParts]);
    response = await resultFallback.response;
  }

  let text = response.text() || '{}';
  text = text.replace(/```json|```/g, '').trim();

  let dados: any = {};
  try {
    dados = JSON.parse(text);
  } catch {
    dados = {
      fornecedorNome: 'Despesa Não Identificada',
      valorTotal: 0,
      categoriaSugerida: 'Outros',
      itens: [],
      observacoes: text,
    };
  }

  return {
    fornecedorNome: dados.fornecedorNome || 'Fornecedor Desconhecido',
    cnpj: dados.cnpj || undefined,
    numeroNota: dados.numeroNota || undefined,
    chaveAcesso: dados.chaveAcesso || undefined,
    dataEmissao: dados.dataEmissao || undefined,
    dataVencimento: dados.dataVencimento || undefined,
    valorTotal: typeof dados.valorTotal === 'number' ? dados.valorTotal : parseFloat(String(dados.valorTotal || '0').replace(',', '.')) || 0,
    metodoPagamentoSugerido: dados.metodoPagamentoSugerido || 'boleto',
    categoriaSugerida: dados.categoriaSugerida || 'Dental / Materiais',
    itens: Array.isArray(dados.itens) ? dados.itens : [],
    observacoes: dados.observacoes || '',
  };
}
