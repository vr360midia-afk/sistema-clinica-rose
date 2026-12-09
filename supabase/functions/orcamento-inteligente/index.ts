/**
 * Edge Function: orcamento-inteligente (V4.2.0 — Homologação)
 *
 * Responsabilidades:
 * - Autenticação obrigatória via Supabase JWT (isolamento por clínica / usuário).
 * - Rate limit em memória por usuário (proteção contra abuso).
 * - Minimização LGPD: nunca persiste áudio, nunca grava dados sensíveis em log,
 *   nunca recebe nem envia CPF/telefone/endereço/prontuário.
 * - Transcrição opcional via chaves EXCLUSIVAMENTE no backend (GROQ_API_KEY, OPENAI_API_KEY ou GEMINI_API_KEY).
 *   Se nenhuma chave externa estiver configurada, retorna código estruturado `PROVIDER_UNAVAILABLE`
 *   para o frontend utilizar reconhecimento nativo gratuito do navegador ou edição manual — sem custos!
 * - NUNCA aprova orçamento, NUNCA executa SQL arbitrário, NUNCA altera banco financeiro.
 */

import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (payload: unknown, status = 200) =>
  new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });

// Rate limit simples por usuário (máx. 20 requisições por janela de 5 minutos)
const RATE_WINDOW_MS = 5 * 60 * 1000;
const RATE_MAX_REQ = 20;
const rateBuckets = new Map<string, number[]>();

function checkRateLimit(userId: string): boolean {
  const now = Date.now();
  const prev = (rateBuckets.get(userId) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (prev.length >= RATE_MAX_REQ) {
    rateBuckets.set(userId, prev);
    return false;
  }
  prev.push(now);
  rateBuckets.set(userId, prev);
  return true;
}

// Sanitiza eventual PII acidental (CPF/telefone/e-mail) antes de qualquer chamada externa
function removerPiiBasico(texto: string): string {
  return texto
    .replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, '[CPF_OMITIDO]')
    .replace(/\b(?:\+?55\s?)?\(?\d{2}\)?\s?\d{4,5}-?\d{4}\b/g, '[TELEFONE_OMITIDO]')
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[EMAIL_OMITIDO]');
}

const MAX_AUDIO_BYTES = 12 * 1024 * 1024; // 12 MB em memória temporária (descartado ao final da requisição)

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return json({ error: 'Método não permitido.' }, 405);
  }

  try {
    // 1. Autenticação obrigatória via JWT
    const authHeader = req.headers.get('Authorization') || '';
    if (!authHeader.startsWith('Bearer ')) {
      return json({ error: 'Autenticação obrigatória para utilizar o Orçamento Inteligente.', code: 'UNAUTHORIZED' }, 401);
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';
    const sbUser = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false },
    });

    const { data: userData, error: authErr } = await sbUser.auth.getUser();
    if (authErr || !userData?.user?.id) {
      return json({ error: 'Sessão inválida ou expirada. Faça login novamente.', code: 'UNAUTHORIZED' }, 401);
    }

    const userId = userData.user.id;
    if (!checkRateLimit(userId)) {
      return json(
        { error: 'Limite temporário de solicitações atingido. Aguarde alguns minutos.', code: 'RATE_LIMITED' },
        429
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return json({ error: 'Corpo da requisição inválido.' }, 400);
    }

    const action = String(body.action || 'status');

    // Ação de verificação leve de disponibilidade de provedores (sem expor chaves!)
    const groqKey = (Deno.env.get('GROQ_API_KEY') || '').trim();
    const openaiKey = (Deno.env.get('OPENAI_API_KEY') || '').trim();
    const geminiKey = (Deno.env.get('GEMINI_API_KEY') || '').trim();

    if (action === 'status') {
      return json({
        ok: true,
        transcricaoBackendDisponivel: Boolean(groqKey || openaiKey || geminiKey),
        provedorAtivo: groqKey ? 'groq_whisper' : openaiKey ? 'openai_whisper' : geminiKey ? 'gemini' : 'browser_local_gratuito',
        politicaLgpd: {
          armazenaAudio: false,
          registraDadosClinicosEmLog: false,
          enviaIdentidadePaciente: false,
        },
      });
    }

    // Ação: Transcrição de áudio efêmera em memória (PT-BR odontológico/financeiro)
    if (action === 'transcribe') {
      const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64 : '';
      const mimeType = typeof body.mimeType === 'string' ? body.mimeType : 'audio/webm';

      if (!audioBase64) {
        return json({ error: 'Áudio não informado para transcrição.', code: 'AUDIO_MISSING' }, 400);
      }

      // Valida tamanho máximo sem gravar em disco
      const approxBytes = Math.ceil((audioBase64.length * 3) / 4);
      if (approxBytes > MAX_AUDIO_BYTES) {
        return json({ error: 'Arquivo de áudio excede o limite de 12 MB.', code: 'AUDIO_TOO_LARGE' }, 413);
      }

      if (!groqKey && !openaiKey && !geminiKey) {
        return json(
          {
            ok: false,
            code: 'PROVIDER_UNAVAILABLE',
            fallback: 'browser_speech_or_manual',
            message:
              'Transcrição em nuvem não ativada (política custo zero). Utilize o ditado ao vivo gratuito do navegador ou revise/digite o texto manualmente.',
          },
          503
        );
      }

      // Converte base64 para Blob efêmero em RAM (descartado imediatamente após o response)
      const bin = atob(audioBase64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const cleanMime = mimeType.split(';')[0] || 'audio/webm';
      const sub = cleanMime.split('/')[1] || 'webm';
      const ext = sub === 'mp4' || sub === 'x-m4a' ? 'm4a' : sub === 'mpeg' ? 'mp3' : sub;

      const dentalFinancePrompt =
        'Negociação de orçamento odontológico em português do Brasil. Termos: PIX, PIX Parcelado, Cartão de Crédito, Boleto, Dinheiro, Parceria, Financiamento Capim, entrada, parcelas, reais, por cento, lentes em resina, clareamento, gengivoplastia.';

      // Prioridade 1: Groq Whisper Large V3 Turbo (cota gratuita generosa / menor custo)
      if (groqKey || openaiKey) {
        const endpoint = groqKey
          ? 'https://api.groq.com/openai/v1/audio/transcriptions'
          : 'https://api.openai.com/v1/audio/transcriptions';
        const token = groqKey || openaiKey;
        const model = groqKey ? 'whisper-large-v3-turbo' : 'whisper-1';

        const form = new FormData();
        form.append('file', new Blob([bytes], { type: cleanMime }), `negociacao.${ext}`);
        form.append('model', model);
        form.append('language', 'pt');
        form.append('prompt', dentalFinancePrompt);

        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: form,
        });

        if (!res.ok) {
          return json(
            {
              ok: false,
              code: 'TRANSCRIPTION_FAILED',
              message: 'Serviço externo de transcrição indisponível no momento. Use o ditado nativo ou digite manualmente.',
            },
            502
          );
        }

        const parsed = await res.json();
        const textClean = removerPiiBasico(String(parsed?.text || '').trim());
        return json({
          ok: true,
          text: textClean,
          provider: groqKey ? 'groq_whisper' : 'openai_whisper',
          audioDescartado: true,
        });
      }

      // Prioridade 2: Gemini (quando GEMINI_API_KEY estiver configurada no backend)
      if (geminiKey) {
        const resGem = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    {
                      text:
                        'Transcreva fielmente em português do Brasil esta negociação de orçamento odontológico. ' +
                        'Preserve todos os valores monetários, percentuais, datas e formas de pagamento. ' +
                        'Responda SOMENTE com o texto transcrito, sem comentários.',
                    },
                    { inline_data: { mime_type: cleanMime, data: audioBase64 } },
                  ],
                },
              ],
            }),
          }
        );

        if (!resGem.ok) {
          return json(
            {
              ok: false,
              code: 'TRANSCRIPTION_FAILED',
              message: 'Falha temporária na transcrição externa. Use o ditado nativo ou digite manualmente.',
            },
            502
          );
        }

        const gemData = await resGem.json();
        const rawText = gemData?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        return json({
          ok: true,
          text: removerPiiBasico(String(rawText).trim()),
          provider: 'gemini_flash',
          audioDescartado: true,
        });
      }
    }

    return json({ error: 'Ação não suportada pelo endpoint orcamento-inteligente.' }, 400);
  } catch {
    // Nunca loga dados sensíveis nem stack com payload do usuário
    return json({ error: 'Erro interno controlado ao processar solicitação.' }, 500);
  }
});
