import React, { useEffect, useState } from 'react';
import { X, Check, Clock, AlertTriangle, ChevronRight, Info } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Switch } from '@/components/ui/switch';
import type { EstadoFluxoContratualOficial } from '@/utils/contratoStatusOficial';

/**
 * DESIGN SYSTEM MOBILE-FIRST — CLÍNICA ROSE (V4.3.0)
 *
 * Componentes reutilizáveis padronizados para uso com uma mão no iPhone/Android,
 * mantendo excelente usabilidade em iPad e Desktop, com suporte completo aos temas claro e escuro.
 */

export type SemanticTone = 'neutral' | 'success' | 'warning' | 'info' | 'danger' | 'brand';

const TONE_CLASSES: Record<SemanticTone, string> = {
  neutral: 'bg-muted text-muted-foreground border-border',
  success: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  warning: 'bg-amber-500/12 text-amber-800 dark:text-amber-300 border-amber-500/30',
  info: 'bg-blue-500/12 text-blue-700 dark:text-blue-300 border-blue-500/30',
  danger: 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/30',
  brand: 'bg-primary/12 text-primary border-primary/25',
};

export const StatusPill: React.FC<{
  label: string;
  tone?: SemanticTone;
  icon?: React.ReactNode;
  className?: string;
}> = ({ label, tone = 'neutral', icon, className }) => (
  <span
    className={cn(
      'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold leading-tight whitespace-nowrap',
      TONE_CLASSES[tone],
      className
    )}
  >
    {icon}
    <span>{label}</span>
  </span>
);

/**
 * Bottom Sheet nativo mobile (e popover centralizado limpo no desktop)
 * com área de toque mínima 48px, suporte a safe-area-inset-bottom e fechamento por ESC/backdrop.
 */
export interface MobileSheetAction {
  id: string;
  label: string;
  description?: string;
  icon?: React.ReactNode;
  tone?: 'default' | 'success' | 'warning' | 'danger' | 'primary';
  badge?: string | number | null;
  disabled?: boolean;
  onClick: () => void;
}

export const MobileBottomSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  actions?: MobileSheetAction[];
  children?: React.ReactNode;
  testId?: string;
}> = ({ open, onClose, title, subtitle, actions, children, testId }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-[2px] animate-in fade-in duration-150"
      onClick={onClose}
      data-testid={testId || 'mobile-bottom-sheet'}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md bg-card text-card-foreground border-t sm:border border-border rounded-t-3xl sm:rounded-2xl shadow-2xl max-h-[86dvh] flex flex-col overflow-hidden animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200 safe-bottom"
      >
        {/* Alça visual estilo iOS */}
        <div className="pt-2.5 pb-1 flex justify-center sm:hidden shrink-0">
          <div className="h-1 w-10 rounded-full bg-muted-foreground/30" />
        </div>

        {/* Cabeçalho compacto */}
        <div className="px-4 sm:px-5 py-3 border-b border-border/70 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-bold text-foreground truncate">{title}</h3>
            {subtitle && <p className="text-xs text-muted-foreground truncate mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar menu"
            className="h-10 w-10 min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Conteúdo rolável com alvos de toque >= 48px */}
        <div className="overflow-y-auto overscroll-contain p-2.5 sm:p-3 space-y-1">
          {actions &&
            actions.map((act) => (
              <button
                key={act.id}
                type="button"
                disabled={act.disabled}
                onClick={() => {
                  onClose();
                  act.onClick();
                }}
                className={cn(
                  'w-full min-h-[48px] px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-3 text-left transition-colors disabled:opacity-45 disabled:cursor-not-allowed',
                  act.tone === 'danger'
                    ? 'text-rose-600 dark:text-rose-400 hover:bg-rose-500/10'
                    : act.tone === 'success'
                      ? 'text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10'
                      : act.tone === 'warning'
                        ? 'text-amber-700 dark:text-amber-400 hover:bg-amber-500/10'
                        : act.tone === 'primary'
                          ? 'text-primary hover:bg-primary/10 font-semibold'
                          : 'text-foreground hover:bg-muted/80'
                )}
              >
                <div className="flex items-center gap-3 min-w-0">
                  {act.icon && <span className="shrink-0 opacity-90">{act.icon}</span>}
                  <div className="min-w-0">
                    <span className="text-sm font-medium block truncate">{act.label}</span>
                    {act.description && (
                      <span className="text-[11px] text-muted-foreground block truncate">{act.description}</span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {act.badge !== undefined && act.badge !== null && act.badge !== '' && (
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                      {act.badge}
                    </span>
                  )}
                  <ChevronRight className="h-4 w-4 text-muted-foreground/60" />
                </div>
              </button>
            ))}
          {children}
        </div>
      </div>
    </div>
  );
};

/**
 * Linha de acompanhamento compacta de 5 etapas do fluxo contratual (Seção 5).
 * Substitui os 4 cartões grandes por uma trilha limpa + destaque exclusivo da próxima ação necessária.
 */
export const CompactContractTimeline: React.FC<{
  estado: EstadoFluxoContratualOficial;
  onExecutarProximaAcao: () => void;
  onAbrirMaisAcoesContrato?: () => void;
  testId?: string;
}> = ({ estado, onExecutarProximaAcao, onAbrirMaisAcoesContrato, testId }) => {
  const toneMap: Record<EstadoFluxoContratualOficial['tomStatus'], SemanticTone> = {
    emerald: 'success',
    amber: 'warning',
    blue: 'info',
    slate: 'neutral',
  };

  return (
    <div
      data-testid={testId || 'linha-acompanhamento-contrato'}
      className="rounded-xl border border-border/80 bg-muted/25 p-3 space-y-3"
    >
      {/* Topo: status canônico único + identificador discreto */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 min-w-0">
          <StatusPill
            label={estado.rotuloStatusPrincipal}
            tone={toneMap[estado.tomStatus]}
            icon={
              estado.temAmbiguidadeReal ? (
                <AlertTriangle className="h-3 w-3 shrink-0" />
              ) : estado.contratoFinalizado ? (
                <Check className="h-3 w-3 shrink-0" />
              ) : (
                <Clock className="h-3 w-3 shrink-0" />
              )
            }
            className="whitespace-normal text-left py-1"
          />
        </div>
        {estado.idContratoExibicao && (
          <span className="text-[11px] font-mono text-muted-foreground shrink-0">
            #{estado.idContratoExibicao}
          </span>
        )}
      </div>

      {/* Trilha compacta das 5 etapas */}
      <div className="grid grid-cols-5 gap-1 pt-0.5" aria-label="Etapas do contrato">
        {estado.etapas.map((etapa, idx) => (
          <div key={etapa.id} className="flex flex-col items-center text-center min-w-0">
            <div className="w-full flex items-center">
              <div
                className={cn(
                  'h-0.5 flex-1',
                  idx === 0 ? 'bg-transparent' : etapa.concluida || etapa.atual ? 'bg-emerald-500/70' : 'bg-border'
                )}
              />
              <div
                className={cn(
                  'h-6 w-6 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 border transition-colors',
                  etapa.concluida
                    ? 'bg-emerald-600 border-emerald-600 text-white'
                    : etapa.atual
                      ? 'bg-amber-500/15 border-amber-500 text-amber-700 dark:text-amber-300'
                      : 'bg-background border-border text-muted-foreground'
                )}
                title={etapa.titulo}
              >
                {etapa.concluida ? <Check className="h-3 w-3 stroke-[3]" /> : etapa.numero}
              </div>
              <div
                className={cn(
                  'h-0.5 flex-1',
                  idx === estado.etapas.length - 1
                    ? 'bg-transparent'
                    : estado.etapas[idx + 1]?.concluida || estado.etapas[idx + 1]?.atual
                      ? 'bg-emerald-500/70'
                      : 'bg-border'
                )}
              />
            </div>
            <span
              className={cn(
                'text-[10px] mt-1 leading-tight truncate max-w-full px-0.5',
                etapa.concluida
                  ? 'text-foreground font-medium'
                  : etapa.atual
                    ? 'text-amber-700 dark:text-amber-300 font-semibold'
                    : 'text-muted-foreground'
              )}
            >
              {etapa.tituloCurto}
            </span>
          </div>
        ))}
      </div>

      {/* Única próxima ação necessária destacada */}
      <div className="flex items-center gap-2 pt-1">
        <button
          type="button"
          data-testid="btn-proxima-acao-contrato"
          onClick={onExecutarProximaAcao}
          className={cn(
            'flex-1 min-h-[44px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors shadow-2xs',
            estado.contratoFinalizado
              ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
              : estado.proximaAcaoTipo === 'assinar_profissional' || estado.proximaAcaoTipo === 'emitir_contrato'
                ? 'bg-primary hover:bg-primary/90 text-primary-foreground'
                : 'bg-blue-600 hover:bg-blue-700 text-white'
          )}
        >
          <span>{estado.proximaAcaoRotulo}</span>
          <ChevronRight className="h-3.5 w-3.5 shrink-0" />
        </button>

        {onAbrirMaisAcoesContrato && estado.contratoEmitido && (
          <button
            type="button"
            onClick={onAbrirMaisAcoesContrato}
            className="min-h-[44px] px-3 rounded-xl border border-border bg-background hover:bg-muted text-xs font-medium text-foreground shrink-0 transition-colors"
          >
            Opções
          </button>
        )}
      </div>
    </div>
  );
};

/**
 * Linha minimalista e compacta (~48-52px) para opções de configuração com interruptor.
 * Mantém apenas título, ícone discreto de informação (que revela a explicação sob demanda)
 * e o interruptor — sem textos permanentes redundantes, selos decorativos ou "Ativado/Desativado".
 */
export interface CompactToggleRowProps {
  id: string;
  title: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  infoText?: string;
  disabled?: boolean;
  className?: string;
  tone?: 'default' | 'warm';
  testId?: string;
  infoTestId?: string;
}

export const CompactToggleRow: React.FC<CompactToggleRowProps> = ({
  id,
  title,
  checked,
  onCheckedChange,
  infoText,
  disabled = false,
  className,
  tone = 'default',
  testId,
  infoTestId,
}) => {
  const [infoOpen, setInfoOpen] = useState(false);

  const isWarm = tone === 'warm';

  return (
    <div
      data-testid={testId}
      className={cn(
        'rounded-xl border transition-colors',
        isWarm
          ? checked
            ? 'border-[#CBB692] bg-[#FAF4E8]'
            : 'border-[#E5D8C2] bg-[#FBF7EE]'
          : checked
            ? 'border-primary/40 bg-primary/[0.04]'
            : 'border-border bg-card/80',
        className
      )}
    >
      <div className="min-h-[48px] px-3 py-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <label
            htmlFor={id}
            className={cn(
              'text-xs sm:text-[13px] font-medium leading-snug truncate cursor-pointer select-none',
              isWarm ? 'text-[#231E18]' : 'text-foreground'
            )}
          >
            {title}
          </label>

          {infoText && (
            <button
              type="button"
              data-testid={infoTestId || `${testId || id}-info`}
              onClick={() => setInfoOpen((prev) => !prev)}
              aria-expanded={infoOpen}
              aria-label={`Mais informações sobre ${title}`}
              title="Ver explicação"
              style={{ minHeight: '28px', minWidth: '28px' }}
              className={cn(
                '!min-h-0 h-7 w-7 rounded-full inline-flex items-center justify-center shrink-0 transition-colors',
                isWarm
                  ? infoOpen
                    ? 'bg-[#E9DCC5] text-[#231E18]'
                    : 'text-[#8C7B63] hover:text-[#231E18] hover:bg-[#EFE4D0]'
                  : infoOpen
                    ? 'bg-primary/15 text-primary'
                    : 'text-muted-foreground/75 hover:text-foreground hover:bg-muted'
              )}
            >
              <Info className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <Switch
          id={id}
          checked={checked}
          onCheckedChange={onCheckedChange}
          disabled={disabled}
          className="shrink-0"
        />
      </div>

      {infoText && infoOpen && (
        <div
          data-testid={`${testId || id}-info-panel`}
          className={cn(
            'px-3 pb-2.5 pt-2 border-t text-[11.5px] leading-relaxed animate-in fade-in duration-150',
            isWarm
              ? 'border-[#E5D8C2] text-[#665947]'
              : 'border-border/60 text-muted-foreground'
          )}
        >
          {infoText}
        </div>
      )}
    </div>
  );
};

/**
 * Extrai iniciais elegantes para avatar do paciente (ex.: "Maria Clara" -> "MC").
 */
export function extrairIniciaisNome(nome?: string | null): string {
  const partes = String(nome || '').trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return 'P';
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return `${partes[0][0]}${partes[partes.length - 1][0]}`.toUpperCase();
}
