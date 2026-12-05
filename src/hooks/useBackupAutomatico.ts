/**
 * Hook de compatibilidade do backup automático no navegador (V3.0.2).
 *
 * A partir da V3.0.2 (após validação integral da solução substituta em
 * `scripts/backup-centralizado-incremental.cjs` + `scripts/validar-restauracao-backup.cjs`
 * + workflow `.github/workflows/backup-diario-incremental.yml`), os downloads completos
 * automáticos disparados individualmente por cada computador/navegador foram desativados
 * para eliminar o egress redundante de banco e Storage.
 *
 * O backup manual sob demanda no painel Administrativo/Configurações continua 100% funcional.
 */

const MARKER_PREFIX = 'dental-backup-ultimo';

export const ultimoBackupEm = (userId?: string): Date | null => {
  if (!userId || typeof localStorage === 'undefined') return null;
  const v = localStorage.getItem(`${MARKER_PREFIX}-${userId}`);
  return v ? new Date(v) : null;
};

export const marcarBackupFeito = (userId?: string) => {
  if (userId && typeof localStorage !== 'undefined') {
    localStorage.setItem(`${MARKER_PREFIX}-${userId}`, new Date().toISOString());
  }
};

export const isDispositivoMovel = (): boolean => {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }
  const ua = navigator.userAgent || (navigator as any).vendor || (window as any).opera || '';
  if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(ua)) {
    return true;
  }
  if (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) {
    return true;
  }
  const largura = Math.min(window.innerWidth || Infinity, window.screen?.width || Infinity);
  if (largura < 1024) return true;
  if (window.matchMedia && window.matchMedia('(pointer: coarse) and (max-width: 1024px)').matches) {
    return true;
  }
  return false;
};

export const isComputadorDesktop = (): boolean => !isDispositivoMovel();

/** No-op intencional: backup automático agora roda de forma centralizada, criptografada e incremental no servidor/CI. */
export const useBackupAutomatico = () => {
  // Não dispara mais downloads redundantes de 26 tabelas + Storage em cada navegador desktop.
};
