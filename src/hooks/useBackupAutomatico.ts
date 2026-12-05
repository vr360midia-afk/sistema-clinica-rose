import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import { useConfiguracoes } from '@/hooks/useConfiguracoes';

/**
 * Controle seguro do backup automático no navegador (V3.0.2).
 *
 * REGRA DE SEGURANÇA (Seção 2 — Conferência Final V3.0.2):
 * - Mantém o backup COMPLETO (incluindo Storage: incluirArquivos = true) integralmente
 *   operacional em produção até que a rotina centralizada agendada em produção
 *   (`.github/workflows/backup-diario-incremental.yml`) esteja efetivamente configurada
 *   com Secrets, executada, validada e explicitamente confirmada via
 *   `VITE_CENTRALIZED_BACKUP_ACTIVE=true`.
 * - O backup manual completo sob demanda no painel Administrativo/Configurações permanece 100% ativo.
 */

const MARKER_PREFIX = 'dental-backup-ultimo';

const intervaloDias = (frequencia: string) => {
  if (frequencia === 'semanal') return 7;
  if (frequencia === 'mensal') return 30;
  return 1; // diário
};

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

export const useBackupAutomatico = () => {
  const { user, clinicaId } = useAuth();
  const { configuracoes, loading } = useConfiguracoes();
  const executado = useRef(false);

  useEffect(() => {
    // Quando o backup centralizado em produção estiver confirmado operacional, desativa o disparo por navegador
    if (String(import.meta.env.VITE_CENTRALIZED_BACKUP_ACTIVE || '').toLowerCase() === 'true') {
      return;
    }

    // Em homologação, o backup centralizado já foi validado; evita downloads indesejados durante testes
    if (String(import.meta.env.VITE_APP_ENV || '').toLowerCase() === 'homologacao') {
      return;
    }

    if (isDispositivoMovel()) return;
    if (!user?.id || loading || executado.current) return;
    if (!configuracoes.backupAutomatico) return;

    const ultimo = ultimoBackupEm(user.id);
    const dias = intervaloDias(configuracoes.frequenciaBackup);
    const precisa = !ultimo || (Date.now() - ultimo.getTime()) / 86400000 >= dias;
    if (!precisa) return;

    executado.current = true;
    const timer = setTimeout(async () => {
      try {
        // Carregamento sob demanda + backup COMPLETO (incluindo Storage) preservado
        // até a ativação confirmada do backup centralizado (VITE_CENTRALIZED_BACKUP_ACTIVE=true)
        const { downloadBackupCompleto } = await import('@/utils/backup');
        const total = await downloadBackupCompleto('backup-dental', true);
        marcarBackupFeito(user.id);
        toast.success(`Backup automático completo gerado (${total} itens)`);
      } catch (e) {
        console.error('Erro no backup automático:', e);
      }
    }, 6000);

    return () => clearTimeout(timer);
  }, [user?.id, clinicaId, loading, configuracoes.backupAutomatico, configuracoes.frequenciaBackup]);
};
