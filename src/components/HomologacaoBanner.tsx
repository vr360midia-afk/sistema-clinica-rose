import React from 'react';
import { FlaskConical } from 'lucide-react';

/**
 * Detecta se a aplicação foi compilada para o ambiente de HOMOLOGAÇÃO ISOLADA.
 * Usa exclusivamente a flag de build `import.meta.env.VITE_APP_ENV === 'homologacao'`
 * para que o Vite/Rollup elimine completamente (dead-code elimination) qualquer
 * referência de homologação do bundle oficial de produção.
 */
export function isAmbienteHomologacao(): boolean {
  return import.meta.env.VITE_APP_ENV === 'homologacao';
}

export const HomologacaoBanner: React.FC = () => {
  if (import.meta.env.VITE_APP_ENV !== 'homologacao') return null;

  return (
    <div
      data-testid="banner-homologacao"
      role="status"
      aria-label="Ambiente de Homologação"
      className="print:hidden sticky top-0 z-30 w-full bg-amber-500 text-amber-950 border-b border-amber-600/40 px-3 py-1 text-[10px] sm:text-xs font-semibold shadow-2xs"
    >
      <div className="max-w-7xl mx-auto flex items-center justify-center gap-x-1.5 text-center truncate">
        <span className="inline-flex items-center gap-1 font-extrabold uppercase tracking-wide shrink-0">
          <FlaskConical className="h-3 w-3 shrink-0" />
          HOMOLOGAÇÃO
        </span>
        <span className="opacity-80 hidden sm:inline">•</span>
        <span className="truncate hidden sm:inline">Ambiente isolado de testes com dados fictícios (Supabase Homologação) — Produção intacta</span>
        <span className="truncate sm:hidden">• Ambiente isolado — Produção intacta</span>
      </div>
    </div>
  );
};

export default HomologacaoBanner;
