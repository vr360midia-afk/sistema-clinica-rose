import React from 'react';
import {
  parsearLinhasDocumentoClinico,
  sanitizarTextoFinalDocumento,
  type ConfigVisualDocumento,
  type SegmentoTextoClinico,
} from '@/utils/centralDocumentosClinicosEngine';

interface Props {
  texto: string;
  configVisual?: ConfigVisualDocumento | null;
  className?: string;
}

const alignClass = (alinhamento?: 'left' | 'center' | 'right' | 'justify'): string => {
  switch (alinhamento) {
    case 'center':
      return 'text-center';
    case 'right':
      return 'text-right';
    case 'justify':
      return 'text-justify';
    default:
      return 'text-left';
  }
};

const renderSegmentos = (segmentos: SegmentoTextoClinico[]) =>
  segmentos.map((s, i) => {
    let el: React.ReactNode = s.texto;
    if (s.sublinhado) el = <span className="underline underline-offset-2">{el}</span>;
    if (s.italico) el = <em className="italic">{el}</em>;
    if (s.negrito) el = <strong className="font-semibold text-inherit">{el}</strong>;
    return <React.Fragment key={i}>{el}</React.Fragment>;
  });

/**
 * Renderiza o documento clínico com suporte seguro a títulos [Seção], subtítulos,
 * **negrito**, *itálico*, __sublinhado__, listas com marcadores e numeradas,
 * caixas de seleção, tabelas, imagens, alinhamentos e quebras de página —
 * sem usar dangerouslySetInnerHTML e garantindo fidelidade entre prévia A4, página pública e PDF.
 */
const DocumentoClinicoTextoFormatado: React.FC<Props> = ({ texto, configVisual, className = '' }) => {
  const textoLimpo = sanitizarTextoFinalDocumento(texto);
  const blocos = parsearLinhasDocumentoClinico(textoLimpo);

  const fontSizeClass =
    configVisual?.tamanhoFonte === 'pequeno'
      ? 'text-[12px]'
      : configVisual?.tamanhoFonte === 'grande'
        ? 'text-[15px]'
        : 'text-[13.5px]';

  const spacingClass =
    configVisual?.espacamentoLinhas === 'compacto'
      ? 'leading-snug space-y-1'
      : configVisual?.espacamentoLinhas === 'amplo'
        ? 'leading-loose space-y-2.5'
        : 'leading-relaxed space-y-1.5';

  const padraoAlign = configVisual?.alinhamentoPadrao || 'left';
  const imagensMap = new Map((configVisual?.imagens || []).map((img) => [img.id, img]));

  return (
    <div className={`${fontSizeClass} ${spacingClass} ${className}`}>
      {blocos.map((bloco, idx) => {
        const alignCls = alignClass(bloco.alinhamento || padraoAlign);

        if (bloco.tipo === 'vazia') {
          return <div key={idx} className="h-1.5" />;
        }

        if (bloco.tipo === 'quebra_pagina') {
          return (
            <div key={idx} className="my-3 flex items-center gap-2 select-none print:break-before-page">
              <div className="h-px flex-1 border-t border-dashed border-[#D6C29C]" />
              <span className="text-[10px] uppercase tracking-wider text-[#9A7B47] font-medium">
                Quebra de página
              </span>
              <div className="h-px flex-1 border-t border-dashed border-[#D6C29C]" />
            </div>
          );
        }

        if (bloco.tipo === 'imagem') {
          const img = bloco.imagemId ? imagensMap.get(bloco.imagemId) : null;
          if (!img || !img.dataUrl) return null;
          const justifyImg =
            (img.alinhamento || bloco.alinhamento) === 'left'
              ? 'items-start'
              : (img.alinhamento || bloco.alinhamento) === 'right'
                ? 'items-end'
                : 'items-center';
          return (
            <figure key={idx} className={`my-2 flex flex-col ${justifyImg}`}>
              <img
                src={img.dataUrl}
                alt={img.legenda || 'Imagem do documento'}
                style={{ maxWidth: `${Math.min(100, Math.max(25, img.larguraPercent || 70))}%` }}
                className="rounded-lg border border-[#E5D7BC] object-contain max-h-64"
              />
              {img.legenda && (
                <figcaption className="text-[11px] text-[#7D6A52] italic mt-1">{img.legenda}</figcaption>
              )}
            </figure>
          );
        }

        if (bloco.tipo === 'titulo') {
          return (
            <h4
              key={idx}
              className={`font-semibold text-[#755A2E] pt-2 pb-0.5 text-[13px] tracking-wide uppercase ${alignCls}`}
            >
              {renderSegmentos(bloco.segmentos)}
            </h4>
          );
        }

        if (bloco.tipo === 'subtitulo') {
          return (
            <h5 key={idx} className={`font-medium text-[#5C4B36] pt-1 text-[13px] ${alignCls}`}>
              {renderSegmentos(bloco.segmentos)}
            </h5>
          );
        }

        if (bloco.tipo === 'tabela' && bloco.linhasTabela && bloco.linhasTabela.length > 0) {
          const [cabecalho, ...linhasCorpo] = bloco.linhasTabela;
          return (
            <div key={idx} className="my-2 overflow-x-auto rounded-lg border border-[#DFCCA8]">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="bg-[#F3EAD8] text-[#4B3D2C]">
                    {cabecalho.map((col, cIdx) => (
                      <th key={cIdx} className="border-b border-[#DFCCA8] px-2.5 py-1.5 font-semibold">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                {linhasCorpo.length > 0 && (
                  <tbody>
                    {linhasCorpo.map((row, rIdx) => (
                      <tr key={rIdx} className={rIdx % 2 === 1 ? 'bg-[#FAF6EE]/60' : 'bg-white/70'}>
                        {cabecalho.map((_, cIdx) => (
                          <td key={cIdx} className="border-t border-[#EADFCB] px-2.5 py-1.5 align-top">
                            {row[cIdx] || ''}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                )}
              </table>
            </div>
          );
        }

        if (bloco.tipo === 'checkbox') {
          return (
            <div key={idx} className={`flex items-start gap-2 pl-1 ${alignCls}`}>
              <span
                className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px] font-bold select-none ${
                  bloco.marcado
                    ? 'border-[#8C6F3E] bg-[#8C6F3E] text-white'
                    : 'border-[#B89F74] bg-white text-transparent'
                }`}
                aria-hidden="true"
              >
                ✓
              </span>
              <p className="flex-1">{renderSegmentos(bloco.segmentos)}</p>
            </div>
          );
        }

        if (bloco.tipo === 'lista_numerada') {
          return (
            <div key={idx} className={`flex items-start gap-2 pl-2 ${alignCls}`}>
              <span className="text-[#8C6F3E] font-semibold select-none min-w-[1.25rem]">
                {bloco.numero}.
              </span>
              <p className="flex-1">{renderSegmentos(bloco.segmentos)}</p>
            </div>
          );
        }

        if (bloco.tipo === 'lista') {
          return (
            <div key={idx} className={`flex items-start gap-2 pl-2 ${alignCls}`}>
              <span className="text-[#8C6F3E] font-bold select-none mt-0.5">•</span>
              <p className="flex-1">{renderSegmentos(bloco.segmentos)}</p>
            </div>
          );
        }

        return (
          <p key={idx} className={alignCls}>
            {renderSegmentos(bloco.segmentos)}
          </p>
        );
      })}
    </div>
  );
};

export default DocumentoClinicoTextoFormatado;
