import React, { useState } from 'react';
import {
  Plus,
  Trash2,
  Star,
  CheckCircle2,
  AlertCircle,
  Copy,
  ChevronDown,
  ChevronUp,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  type PropostaComercialCanonica,
  aplicarModeloRapido,
  recalcularPropostaComercial,
  validarPropostaComercial,
  gerarDescricaoEstruturadaProposta,
  gerarIdEstavel,
  formatarCentavos,
  reaisParaCentavos,
  centavosParaReais,
} from '@/utils/composicaoFinanceira';
import { ConstrutorPagamentoUniversal } from './ConstrutorPagamentoUniversal';

interface EditorPropostasComerciaisProps {
  valorBaseCentavos: number;
  propostas: PropostaComercialCanonica[];
  propostaPadraoId?: string | null;
  propostaAprovadaId?: string | null;
  onChange: (dados: {
    propostas: PropostaComercialCanonica[];
    propostaPadraoId: string | null;
  }) => void;
  onGerarTrioSugerido?: () => void;
}

/**
 * Gerenciador compacto de múltiplas propostas comerciais (Req 2, 6, 15).
 * Diferencia claramente Proposta Padrão, Proposta Recomendada e Proposta Aprovada.
 */
export const EditorPropostasComerciais: React.FC<EditorPropostasComerciaisProps> = ({
  valorBaseCentavos,
  propostas,
  propostaPadraoId,
  propostaAprovadaId,
  onChange,
  onGerarTrioSugerido,
}) => {
  const [expandidaId, setExpandidaId] = useState<string | null>(propostas[0]?.id || null);

  const handleAtualizarProposta = (atualizada: PropostaComercialCanonica) => {
    const novas = propostas.map((p) => (p.id === atualizada.id ? recalcularPropostaComercial(atualizada) : p));
    onChange({
      propostas: novas,
      propostaPadraoId: propostaPadraoId || novas[0]?.id || null,
    });
  };

  const handleAdicionarProposta = () => {
    const nova = aplicarModeloRapido('cartao_parcelado', valorBaseCentavos);
    nova.titulo = `Opção ${propostas.length + 1}: Nova proposta comercial`;
    const novas = [...propostas, nova];
    onChange({
      propostas: novas,
      propostaPadraoId: propostaPadraoId || nova.id,
    });
    setExpandidaId(nova.id);
  };

  const handleDuplicarProposta = (origem: PropostaComercialCanonica) => {
    const novoId = gerarIdEstavel('prop');
    const copia: PropostaComercialCanonica = recalcularPropostaComercial({
      ...origem,
      id: novoId,
      titulo: `${origem.titulo} (cópia)`,
      padrao: false,
      aprovada: false,
      aprovadaEm: null,
      formas: origem.formas.map((f) => {
        const fId = gerarIdEstavel('fp');
        return {
          ...f,
          id: fId,
          obrigacaoId: `obr_${fId}`,
          parcelas: f.parcelas.map((p, idx) => ({
            ...p,
            id: `${fId}-p${idx + 1}`,
            obrigacaoId: `obr_${fId}-p${idx + 1}`,
          })),
        };
      }),
    });
    const novas = [...propostas, copia];
    onChange({
      propostas: novas,
      propostaPadraoId: propostaPadraoId || novas[0]?.id || null,
    });
    setExpandidaId(copia.id);
  };

  const handleRemoverProposta = (id: string) => {
    if (propostas.length <= 1) return;
    const novas = propostas.filter((p) => p.id !== id);
    const novoPadrao = propostaPadraoId === id ? novas[0]?.id || null : propostaPadraoId || null;
    onChange({
      propostas: novas.map((p) => ({ ...p, padrao: p.id === novoPadrao })),
      propostaPadraoId: novoPadrao,
    });
    if (expandidaId === id) {
      setExpandidaId(novas[0]?.id || null);
    }
  };

  const handleDefinirPadrao = (id: string) => {
    onChange({
      propostas: propostas.map((p) => ({ ...p, padrao: p.id === id })),
      propostaPadraoId: id,
    });
  };

  const handleToggleRecomendada = (id: string) => {
    onChange({
      propostas: propostas.map((p) => (p.id === id ? { ...p, recomendada: !p.recomendada } : p)),
      propostaPadraoId: propostaPadraoId || null,
    });
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
            Propostas Comerciais ({propostas.length})
          </h4>
          <p className="text-[11px] text-muted-foreground">
            Somente a proposta efetivamente aprovada originará contrato e obrigações financeiras.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {onGerarTrioSugerido && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onGerarTrioSugerido}
              className="h-7 text-[11px] gap-1"
            >
              <Sparkles className="h-3 w-3 text-primary" />
              Gerar 3 opções
            </Button>
          )}
          <Button
            type="button"
            variant="default"
            size="sm"
            onClick={handleAdicionarProposta}
            className="h-7 text-[11px] gap-1"
          >
            <Plus className="h-3.5 w-3.5" />
            Nova proposta
          </Button>
        </div>
      </div>

      <div className="space-y-2.5">
        {propostas.map((prop) => {
          const valid = validarPropostaComercial(prop);
          const isExpandida = expandidaId === prop.id;
          const isPadrao = propostaPadraoId === prop.id || Boolean(prop.padrao);
          const isAprovada = propostaAprovadaId === prop.id || Boolean(prop.aprovada);

          return (
            <div
              key={prop.id}
              className={`rounded-xl border transition-all overflow-hidden ${
                !valid.valido
                  ? 'border-rose-500/60 bg-rose-500/[0.02]'
                  : isAprovada
                    ? 'border-emerald-500/60 bg-emerald-500/[0.03]'
                    : isPadrao
                      ? 'border-primary/50 bg-primary/[0.02]'
                      : 'border-border bg-card'
              }`}
            >
              {/* Cabeçalho compacto da proposta */}
              <div
                className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 cursor-pointer hover:bg-muted/30 transition-colors"
                onClick={() => setExpandidaId(isExpandida ? null : prop.id)}
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-bold text-xs sm:text-sm text-foreground truncate">
                      {prop.titulo}
                    </span>
                    {isAprovada && (
                      <Badge className="bg-emerald-600 text-white text-[10px] gap-1">
                        <CheckCircle2 className="h-3 w-3" /> Aprovada
                      </Badge>
                    )}
                    {isPadrao && !isAprovada && (
                      <Badge variant="outline" className="text-[10px] border-primary/40 text-primary bg-primary/5">
                        Padrão
                      </Badge>
                    )}
                    {prop.recomendada && (
                      <Badge variant="outline" className="text-[10px] border-amber-500/40 text-amber-700 dark:text-amber-300 bg-amber-500/10 gap-0.5">
                        <Star className="h-2.5 w-2.5 fill-current" /> Recomendada
                      </Badge>
                    )}
                    {!valid.valido && (
                      <Badge variant="destructive" className="text-[10px] gap-1">
                        <AlertCircle className="h-3 w-3" /> Divergência
                      </Badge>
                    )}
                  </div>
                  <p className="text-[11px] text-muted-foreground line-clamp-1">
                    {gerarDescricaoEstruturadaProposta(prop)}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="text-right">
                    <span className="text-sm font-black text-foreground block">
                      {formatarCentavos(prop.valorFinalCentavos)}
                    </span>
                    {prop.descontoCentavos > 0 && (
                      <span className="text-[10px] text-emerald-600 font-semibold block">
                        -{formatarCentavos(prop.descontoCentavos)} desc.
                      </span>
                    )}
                  </div>
                  {isExpandida ? (
                    <ChevronUp className="h-4 w-4 text-muted-foreground" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-muted-foreground" />
                  )}
                </div>
              </div>

              {/* Corpo expandido da proposta */}
              {isExpandida && (
                <div className="p-3.5 border-t border-border/70 space-y-3 bg-background/50">
                  {/* Metadados + Desconto / Acréscimo da proposta */}
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                    <div className="sm:col-span-5 space-y-1">
                      <Label className="text-[11px] font-semibold">Título da proposta</Label>
                      <Input
                        value={prop.titulo}
                        onChange={(e) => handleAtualizarProposta({ ...prop, titulo: e.target.value })}
                        className="h-8 text-xs font-semibold"
                        placeholder="Ex: Opção 1: Cartão + PIX"
                      />
                    </div>
                    <div className="sm:col-span-2 space-y-1">
                      <Label className="text-[11px]">Desconto (R$)</Label>
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        value={centavosParaReais(prop.descontoCentavos) || ''}
                        onChange={(e) => {
                          const desc = reaisParaCentavos(e.target.value);
                          const novoFinal = Math.max(0, prop.valorBaseCentavos - desc + prop.acrescimoCentavos);
                          handleAtualizarProposta({
                            ...prop,
                            descontoCentavos: desc,
                            valorFinalCentavos: novoFinal,
                          });
                        }}
                        className="h-8 text-xs"
                      />
                    </div>
                    <div className="sm:col-span-2 space-y-1">
                      <Label className="text-[11px]">Acréscimo (R$)</Label>
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        value={centavosParaReais(prop.acrescimoCentavos) || ''}
                        onChange={(e) => {
                          const acr = reaisParaCentavos(e.target.value);
                          const novoFinal = Math.max(0, prop.valorBaseCentavos - prop.descontoCentavos + acr);
                          handleAtualizarProposta({
                            ...prop,
                            acrescimoCentavos: acr,
                            valorFinalCentavos: novoFinal,
                          });
                        }}
                        className="h-8 text-xs"
                      />
                    </div>
                    <div className="sm:col-span-3 space-y-1">
                      <Label className="text-[11px] font-bold text-primary">Valor final (R$)</Label>
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        value={centavosParaReais(prop.valorFinalCentavos) || ''}
                        onChange={(e) => {
                          const novoFinal = reaisParaCentavos(e.target.value);
                          const diff = prop.valorBaseCentavos - novoFinal;
                          handleAtualizarProposta({
                            ...prop,
                            descontoCentavos: diff > 0 ? diff : 0,
                            acrescimoCentavos: diff < 0 ? Math.abs(diff) : 0,
                            valorFinalCentavos: novoFinal,
                          });
                        }}
                        className="h-8 text-xs font-black text-primary"
                      />
                    </div>
                  </div>

                  {/* Ações rápidas da proposta */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        type="button"
                        variant={isPadrao ? 'default' : 'outline'}
                        size="sm"
                        onClick={() => handleDefinirPadrao(prop.id)}
                        className="h-7 text-[11px]"
                      >
                        {isPadrao ? 'Proposta padrão' : 'Definir como padrão'}
                      </Button>
                      <Button
                        type="button"
                        variant={prop.recomendada ? 'secondary' : 'outline'}
                        size="sm"
                        onClick={() => handleToggleRecomendada(prop.id)}
                        className="h-7 text-[11px] gap-1"
                      >
                        <Star className={`h-3 w-3 ${prop.recomendada ? 'fill-amber-500 text-amber-500' : ''}`} />
                        {prop.recomendada ? 'Recomendada' : 'Marcar recomendada'}
                      </Button>
                    </div>

                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDuplicarProposta(prop)}
                        className="h-7 text-[11px] gap-1 text-muted-foreground"
                      >
                        <Copy className="h-3 w-3" /> Duplicar
                      </Button>
                      {propostas.length > 1 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => handleRemoverProposta(prop.id)}
                          className="h-7 text-[11px] gap-1 text-destructive hover:text-destructive"
                        >
                          <Trash2 className="h-3 w-3" /> Remover
                        </Button>
                      )}
                    </div>
                  </div>

                  {/* Construtor Universal de Pagamentos */}
                  <ConstrutorPagamentoUniversal
                    proposta={prop}
                    onChange={handleAtualizarProposta}
                    mostrarModelosRapidos={true}
                    mostrarSimulacaoInterna={true}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default EditorPropostasComerciais;
