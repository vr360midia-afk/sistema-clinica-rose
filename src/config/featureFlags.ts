/**
 * Feature Flags — Isolamento seguro de funcionalidades em homologação/rollout gradual.
 *
 * Permite habilitar ou desabilitar instantaneamente a camada de Orçamento Inteligente
 * sem afetar o motor financeiro tradicional nem exigir rollback de código.
 */

const STORAGE_PREFIX = 'clinica_ff_';

export function isOrcamentoInteligenteEnabled(): boolean {
  try {
    // 1. Override explícito por variável de ambiente (build/Cloudflare Pages)
    const envVal =
      typeof import.meta !== 'undefined' && import.meta.env
        ? String(import.meta.env.VITE_FEATURE_ORCAMENTO_INTELIGENTE ?? '').trim().toLowerCase()
        : '';

    if (envVal === 'false' || envVal === '0' || envVal === 'off') {
      return false;
    }

    // 2. Override local para QA/homologação (permite desativar para testar fallback manual)
    if (typeof window !== 'undefined' && window.localStorage) {
      const localVal = window.localStorage.getItem(`${STORAGE_PREFIX}orcamento_inteligente`);
      if (localVal === 'false' || localVal === '0') return false;
      if (localVal === 'true' || localVal === '1') return true;
    }

    if (envVal === 'true' || envVal === '1' || envVal === 'on') {
      return true;
    }

    // 3. Padrão seguro: ativo em homologação/preview/desenvolvimento; em produção oficial exige opt-in explícito
    if (typeof window !== 'undefined') {
      const host = window.location.hostname.toLowerCase();
      const isProducaoOficial = host === 'app.lentesemresinamaceio.com.br';
      if (isProducaoOficial) {
        return false;
      }
    }

    return true;
  } catch {
    return true;
  }
}
