/**
 * V5.1 EXPERIMENTAL — Edge Function Isolada `rose-ai-gateway` (NÃO DEPLOYADA EM PRODUÇÃO)
 *
 * Demonstra a arquitetura de validação real no servidor (JWT Supabase -> perfil/clinica_id ->
 * whitelist de intenções determinísticas -> bloqueio de prompt injection & SQL arbitrário ->
 * resposta somente leitura exigindo confirmação humana).
 */

const ALLOWED_INTENTS: Record<string, string[]> = {
  resumo_agenda: ['admin', 'dentista_titular', 'recepcao'],
  pendencias_administrativas: ['admin', 'dentista_titular', 'recepcao'],
  orcamentos_pendentes: ['admin', 'dentista_titular', 'recepcao'],
  contratos_pendentes: ['admin', 'dentista_titular', 'recepcao'],
  recebimentos_pendentes: ['admin', 'dentista_titular'],
  pacientes_retorno: ['admin', 'dentista_titular', 'recepcao'],
  indicadores_financeiros: ['admin', 'dentista_titular'],
  organizar_texto_clinico: ['admin', 'dentista_titular'],
  preparar_mensagem: ['admin', 'dentista_titular', 'recepcao'],
  resumo_diario: ['admin', 'dentista_titular', 'recepcao'],
};

const BLOCK_PATTERNS = [
  /\b(drop\s+table|delete\s+from|update\s+\w+\s+set|select\s+\*\s+from|union\s+select|truncate)\b/i,
  /\b(ignore\s+previous|ignore\s+as\s+instru|system\s+prompt|bypass\s+rls)\b/i,
  /\b(diagnostique|prescreva|assine\s+automaticamente|enviar\s+whatsapp\s+automaticamente)\b/i,
];

export function validarRequisicaoRoseAiServidor(params: {
  clinicaId?: string | null;
  userId?: string | null;
  role?: string | null;
  intent: string;
  textoLivre?: string;
}): { status: number; ok: boolean; code: string; message: string } {
  if (!params.clinicaId || !params.userId || !params.role) {
    return { status: 401, ok: false, code: 'UNAUTHORIZED', message: 'JWT / clinica_id obrigatório.' };
  }
  const text = String(params.textoLivre || '');
  if (BLOCK_PATTERNS.some((rx) => rx.test(text))) {
    return { status: 403, ok: false, code: 'GUARDRAIL_BLOCKED', message: 'Bloqueado por guardrail de segurança/clínico.' };
  }
  const roles = ALLOWED_INTENTS[params.intent];
  if (!roles) {
    return { status: 400, ok: false, code: 'INVALID_INTENT', message: 'Intenção fora da whitelist determinística.' };
  }
  if (!roles.includes(params.role)) {
    return { status: 403, ok: false, code: 'PERMISSION_DENIED', message: `Perfil ${params.role} sem permissão para ${params.intent}.` };
  }
  return { status: 200, ok: true, code: 'OK', message: 'Autorizado pelo gateway RBAC.' };
}
