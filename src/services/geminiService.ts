import { GoogleGenerativeAI } from '@google/generative-ai';

export interface TestarGeminiResult {
  success: boolean;
  message?: string;
  error?: string;
  model?: string;
}

/**
 * Traduz erros comuns do Google Gemini em mensagens em português
 */
function traduzirErroGemini(err: any): string {
  const msg = err?.message || String(err || '');
  if (msg.includes('API_KEY_INVALID') || msg.includes('401') || msg.includes('API key not valid')) {
    return 'Chave de API inválida ou revogada. Verifique se copiou a chave AIzaSy... completa do Google AI Studio.';
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429') || msg.includes('quota')) {
    return 'Limite de requisições ou cota do Google Gemini atingido. Aguarde alguns segundos ou verifique sua cota no Google AI Studio.';
  }
  if (msg.includes('models/') && msg.includes('not found')) {
    return 'O modelo Gemini selecionado não foi encontrado ou não está disponível para esta chave.';
  }
  return msg || 'Falha na comunicação com a API do Google Gemini.';
}

/**
 * Testa a validade de uma chave de API do Google Gemini executando uma chamada leve.
 */
export async function testarGeminiKey(
  apiKey: string,
  modelName = 'gemini-1.5-pro'
): Promise<TestarGeminiResult> {
  const trimmed = (apiKey || '').trim();
  if (!trimmed) {
    return { success: false, error: 'Chave de API do Gemini não informada.' };
  }

  try {
    const genAI = new GoogleGenerativeAI(trimmed);
    const model = genAI.getGenerativeModel({ model: modelName });

    const result = await model.generateContent({
      contents: [{ role: 'user', parts: [{ text: 'Responda apenas a palavra OK' }] }],
      generationConfig: { maxOutputTokens: 10, temperature: 0.1 },
    });

    const response = await result.response;
    const text = response.text() || '';

    if (text.length > 0) {
      return {
        success: true,
        model: modelName,
        message: `Conexão bem-sucedida com Google Gemini (${modelName})!`,
      };
    }

    return {
      success: true,
      model: modelName,
      message: `Conexão bem-sucedida com Google Gemini!`,
    };
  } catch (err: any) {
    // Se falhar no Pro (por cota ou indisponibilidade), tenta o Flash como alternativa
    if (modelName === 'gemini-1.5-pro') {
      try {
        const genAI = new GoogleGenerativeAI(trimmed);
        const modelFlash = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });
        const resultFlash = await modelFlash.generateContent({
          contents: [{ role: 'user', parts: [{ text: 'Responda apenas OK' }] }],
          generationConfig: { maxOutputTokens: 10, temperature: 0.1 },
        });
        const respFlash = await resultFlash.response;
        if ((respFlash.text() || '').length > 0) {
          return {
            success: true,
            model: 'gemini-1.5-flash',
            message: `Conexão validada com sucesso com Gemini 1.5 Flash!`,
          };
        }
      } catch (errFlash) {
        // Reporta o erro original do Pro
      }
    }

    const traducao = traduzirErroGemini(err);
    return {
      success: false,
      error: traducao,
      model: modelName,
    };
  }
}
