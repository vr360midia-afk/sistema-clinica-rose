import React from 'react';
import { parsearLinhasDocumentoClinico } from '@/utils/centralDocumentosClinicosEngine';

interface Props {
  texto: string;
  className?: string;
}

/**
 * Renderiza o texto clínico revisado com suporte seguro a **negrito**, listas (• / -) e títulos [Seção],
 * sem usar dangerouslySetInnerHTML e garantindo identidade visual entre prévia, página pública e PDF.
 */
const DocumentoClinicoTextoFormatado: React.FC<Props> = ({ texto, className = '' }) => {
  const blocos = parsearLinhasDocumentoClinico(texto);

  return (
    <div className={`space-y-1.5 leading-relaxed ${className}`}>
      {blocos.map((bloco, idx) => {
        if (bloco.tipo === 'vazia') {
          return <div key={idx} className="h-1.5" />;
        }
        if (bloco.tipo === 'titulo') {
          return (
            <h4
              key={idx}
              className="font-semibold text-[#755A2E] pt-1.5 pb-0.5 text-[13px] tracking-wide uppercase"
            >
              {bloco.segmentos.map((s, i) => (
                <React.Fragment key={i}>{s.texto}</React.Fragment>
              ))}
            </h4>
          );
        }
        if (bloco.tipo === 'lista') {
          return (
            <div key={idx} className="flex items-start gap-2 pl-2">
              <span className="text-[#8C6F3E] font-bold select-none mt-0.5">•</span>
              <p className="flex-1">
                {bloco.segmentos.map((s, i) =>
                  s.negrito ? (
                    <strong key={i} className="font-semibold text-inherit">
                      {s.texto}
                    </strong>
                  ) : (
                    <React.Fragment key={i}>{s.texto}</React.Fragment>
                  )
                )}
              </p>
            </div>
          );
        }
        return (
          <p key={idx}>
            {bloco.segmentos.map((s, i) =>
              s.negrito ? (
                <strong key={i} className="font-semibold text-inherit">
                  {s.texto}
                </strong>
              ) : (
                <React.Fragment key={i}>{s.texto}</React.Fragment>
              )
            )}
          </p>
        );
      })}
    </div>
  );
};

export default DocumentoClinicoTextoFormatado;
