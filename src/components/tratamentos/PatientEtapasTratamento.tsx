import React, { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  ChevronDown,
  ChevronUp,
  MessageSquare,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { useDentalSystem } from '@/context/DentalSystemContext';
import { useTratamentos } from '@/hooks/useTratamentos';
import { useOrcamentos, OrcamentoItem } from '@/hooks/useOrcamentos';
import {
  OdontogramaVisual,
  DenticaoTipo,
  EstadoProcedimentoVisual,
} from './OdontogramaVisual';
import { ModalAnotacao, AnotacaoItem } from './ModalAnotacao';
import PainelPlanosTratamentoV450 from './PainelPlanosTratamentoV450';
import RegistrarAtendimentoModal, {
  type DadosCienciaPosAtendimento,
} from '@/components/prontuarios/RegistrarAtendimentoModal';
import CentralDocumentoClinicoModal, {
  type ReferenciasClinicasDocumento,
} from '@/components/documentos-clinicos/CentralDocumentoClinicoModal';
import OrientacaoPosModal from '@/components/orientacoes/OrientacaoPosModal';
import type { DocumentoClinicoCentral } from '@/utils/centralDocumentosClinicosEngine';
import type { ProcedimentoTratamento } from '@/types/tratamento';

interface Props {
  patient: any;
  onTabChange?: (tab: string) => void;
}

/**
 * V4.5.0 — Ficha Clínica Unificada (Fonte Única de Verdade)
 *
 * - Elimina a antiga tabela duplicada ("Marcar como realizado") e o banner indevido
 *   de orçamento em elaboração para procedimentos já aprovados/contratados/quitados.
 * - Integra Odontograma anatômico (opcional/recolhível), Central de Acompanhamento Clínico
 *   com sessões flexíveis, Atendimento Unificado, MOD-28 (presencial e remoto) e Anotações.
 */
export const PatientEtapasTratamento: React.FC<Props> = ({ patient, onTabChange }) => {
  const { updatePaciente } = useDentalSystem();
  const {
    procedimentos: procedimentosTratamento,
    recarregar: recarregarTratamentos,
    criarProcedimentoClinico,
  } = useTratamentos(patient?.id);
  const { orcamentos, saveOrcamento } = useOrcamentos(patient?.id);

  // Estado da Dentição e Odontograma (recolhível para interface mais limpa)
  const [denticao, setDenticao] = useState<DenticaoTipo>('permanente');
  const [mostrarOdontograma, setMostrarOdontograma] = useState(false);
  const [selectedDentes, setSelectedDentes] = useState<string[]>([]);

  // Anotações clínicas do paciente
  const [anotacoes, setAnotacoes] = useState<AnotacaoItem[]>([]);
  const [isModalAnotacaoOpen, setIsModalAnotacaoOpen] = useState(false);
  const [anotacaoEmEdicao, setAnotacaoEmEdicao] = useState<AnotacaoItem | null>(null);
  const [textoAnotacaoRapida, setTextoAnotacaoRapida] = useState('');

  // Modais integrados V4.5.0 (Atendimento Unificado, Ciência MOD-28, Orientações)
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const dispararRefreshFicha = () => {
    setRefreshTrigger((n) => n + 1);
    void recarregarTratamentos(true);
  };
  const [atendimentoOpen, setAtendimentoOpen] = useState(false);
  const [atendimentoProcAlvo, setAtendimentoProcAlvo] = useState<ProcedimentoTratamento | null>(null);
  const [atendimentoEtapaAlvoId, setAtendimentoEtapaAlvoId] = useState<string | null>(null);
  const [atendimentoGrupoIdAlvo, setAtendimentoGrupoIdAlvo] = useState<string | null>(null);

  const [cienciaModalState, setCienciaModalState] = useState<{
    open: boolean;
    documentoInicial?: DocumentoClinicoCentral | null;
    modeloCodigo?: string;
    valores?: Record<string, string>;
    refs?: ReferenciasClinicasDocumento;
    procs?: Array<{ id: string; nome: string; dataRealizacao?: string; origem?: string }>;
    dataIso?: string;
  }>({ open: false });

  const [orientacaoPosState, setOrientacaoPosState] = useState<{
    open: boolean;
    procs: Array<{
      id: string;
      nome: string;
      dataRealizacao?: string;
      origem?: 'prontuario' | 'tratamento' | 'consulta' | 'manual';
      origemId?: string | null;
    }>;
    dataIso?: string;
  }>({ open: false, procs: [] });

  // Carrega dentição e anotações persistidas do paciente (preservando dados históricos!)
  useEffect(() => {
    if (patient?.odontograma) {
      try {
        const parsed =
          typeof patient.odontograma === 'string'
            ? JSON.parse(patient.odontograma)
            : patient.odontograma;
        if (parsed?.tipoDenticao) setDenticao(parsed.tipoDenticao);
        if (Array.isArray(parsed?.anotacoes)) {
          setAnotacoes(parsed.anotacoes);
        } else if (patient?.observacoes && typeof patient.observacoes === 'string') {
          setAnotacoes([
            {
              id: 'nota_obs_1',
              texto: patient.observacoes,
              data: new Date().toISOString(),
              autor: 'Profissional',
            },
          ]);
        }
      } catch (err) {
        console.error('Erro ao ler odontograma persistido:', err);
      }
    } else if (patient?.observacoes && typeof patient.observacoes === 'string') {
      setAnotacoes([
        {
          id: 'nota_obs_1',
          texto: patient.observacoes,
          data: new Date().toISOString(),
          autor: 'Profissional',
        },
      ]);
    }
  }, [patient?.odontograma, patient?.observacoes]);

  const salvarAnotacoesEDenticao = async (novasAnotacoes: AnotacaoItem[], novaDenticao = denticao) => {
    if (!patient?.id || !updatePaciente) return;
    let baseOdonto: any = {};
    if (typeof patient.odontograma === 'string') {
      try {
        baseOdonto = JSON.parse(patient.odontograma);
      } catch (_) {}
    } else if (typeof patient.odontograma === 'object' && patient.odontograma !== null) {
      baseOdonto = { ...patient.odontograma };
    }
    try {
      await updatePaciente(patient.id, {
        odontograma: {
          ...baseOdonto,
          tipoDenticao: novaDenticao,
          anotacoes: novasAnotacoes,
        },
        observacoes:
          novasAnotacoes.length > 0
            ? novasAnotacoes.map((a) => a.texto).join('\n\n')
            : patient?.observacoes,
      });
    } catch (err) {
      console.error('Erro ao salvar anotações na ficha:', err);
    }
  };

  // Mapa de cores no Odontograma calculado EXCLUSIVAMENTE dos procedimentos estruturados oficiais
  const dentesStatus = useMemo(() => {
    const statusMap: Record<string, EstadoProcedimentoVisual> = {};
    for (const p of procedimentosTratamento || []) {
      const elems = Array.isArray(p.elementos_dentarios) ? p.elementos_dentarios : [];
      let est: EstadoProcedimentoVisual = 'a_realizar';
      if (p.status === 'concluido') est = 'realizado';
      else if (p.status === 'pre_existente') est = 'pre_existente';
      else if (
        p.status === 'em_tratamento' ||
        p.status === 'parcialmente_realizado' ||
        p.status === 'pausado' ||
        p.status === 'suspenso'
      ) {
        est = 'iniciado';
      }
      for (const d of elems) {
        const atual = statusMap[d];
        if (!atual) statusMap[d] = est;
        else if (est === 'a_realizar') statusMap[d] = 'a_realizar';
        else if (est === 'iniciado' && atual !== 'a_realizar') statusMap[d] = 'iniciado';
      }
    }
    return statusMap;
  }, [procedimentosTratamento]);

  // Fluxo Ficha Clínica -> Novo Orçamento (APENAS para itens elegíveis selecionados — Seção 2!)
  const handleGerarOrcamentoDeSelecionadosV450 = async (procs: ProcedimentoTratamento[]) => {
    const elegiveis = procs.filter(
      (p) =>
        !p.orcamento_id &&
        p.status !== 'pre_existente' &&
        p.status !== 'cancelado' &&
        p.tipo_valor !== 'gratuito' &&
        p.tipo_valor !== 'incluido_tratamento'
    );
    if (elegiveis.length === 0) {
      toast.info('Nenhum procedimento selecionado é elegível para novo orçamento.');
      return;
    }

    // Se já existir orçamento em rascunho para o paciente, reutiliza sem duplicar!
    const rascunho = (orcamentos || []).find((o) => o.status === 'rascunho');

    try {
      const novosItens: OrcamentoItem[] = elegiveis.map((p) => ({
        tratamento_procedimento_id: p.id,
        nome: p.procedimento_nome,
        quantidade: p.quantidade || 1,
        valor: p.valor_aprovado ? Number(p.valor_aprovado) : 0,
      })) as any;

      const itensCombinados = rascunho
        ? [
            ...(rascunho.itens || []).filter(
              (ex: any) => !novosItens.some((ni: any) => ni.tratamento_procedimento_id === ex?.tratamento_procedimento_id)
            ),
            ...novosItens,
          ]
        : novosItens;

      const subtotalCalc = itensCombinados.reduce(
        (acc, it) => acc + Number(it.valor || 0) * Math.max(1, Number(it.quantidade || 1)),
        0
      );

      const savedId = await saveOrcamento({
        id: rascunho?.id || undefined,
        pacienteId: patient.id,
        pacienteNome: patient.nome,
        titulo: rascunho?.titulo || `Plano de Tratamento - ${patient.nome || 'Paciente'}`,
        itens: itensCombinados,
        desconto: rascunho?.desconto || 0,
        total: Math.max(0, subtotalCalc - (rascunho?.desconto || 0)),
        status: 'rascunho',
        observacoes:
          rascunho?.observacoes ||
          'Orçamento gerado a partir dos procedimentos elegíveis da Ficha Clínica.',
      } as any);

      if (savedId) {
        try {
          sessionStorage.setItem('auto_open_orcamento_id', savedId);
        } catch (_) {}
      }

      toast.success(
        rascunho
          ? `${elegiveis.length} procedimento(s) adicionado(s) ao orçamento em elaboração!`
          : `Orçamento em elaboração criado com ${elegiveis.length} procedimento(s)!`
      );
      if (onTabChange) onTabChange('orcamentos');
    } catch (err: any) {
      toast.error(err?.message || 'Não foi possível criar o orçamento a partir da Ficha Clínica.');
    }
  };

  // Atalho rápido no odontograma (Lentes / Restauração) cria direto na tabela oficial sem cobrar
  const handleAtalhoOdontograma = async (tipo: 'lentes' | 'carie', dentes: string[]) => {
    try {
      await criarProcedimentoClinico({
        procedimento_nome:
          tipo === 'lentes'
            ? `Lentes em Resina (${dentes.length} elemento${dentes.length === 1 ? '' : 's'})`
            : `Restauração / Cárie (${dentes.length} elemento${dentes.length === 1 ? '' : 's'})`,
        origem_clinica: 'ficha_clinica',
        tipo_valor: 'nao_informado',
        valor_aprovado: null,
        quantidade: Math.max(1, dentes.length),
        elementos_dentarios: dentes,
        status: 'nao_iniciado',
      });
      dispararRefreshFicha();
      toast.success('Procedimento adicionado à Ficha Clínica a partir do odontograma.');
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao adicionar procedimento pelo odontograma.');
    }
  };

  const handleSaveAnotacao = (item: AnotacaoItem) => {
    const existe = anotacoes.some((a) => a.id === item.id);
    const atualizadas = existe
      ? anotacoes.map((a) => (a.id === item.id ? item : a))
      : [item, ...anotacoes];
    setAnotacoes(atualizadas);
    salvarAnotacoesEDenticao(atualizadas);
    setAnotacaoEmEdicao(null);
    toast.success(existe ? 'Anotação atualizada.' : 'Anotação adicionada à Ficha Clínica.');
  };

  const handleSalvarAnotacaoRapida = () => {
    if (!textoAnotacaoRapida.trim()) return;
    handleSaveAnotacao({
      id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      texto: textoAnotacaoRapida.trim(),
      data: new Date().toISOString(),
      autor: 'Profissional',
    });
    setTextoAnotacaoRapida('');
  };

  const handleDeleteAnotacao = (id: string) => {
    if (!window.confirm('Deseja realmente remover esta anotação da ficha?')) return;
    const atualizadas = anotacoes.filter((a) => a.id !== id);
    setAnotacoes(atualizadas);
    salvarAnotacoesEDenticao(atualizadas);
    toast.success('Anotação removida.');
  };

  return (
    <div className="space-y-4 sm:space-y-5 min-w-0">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-5 items-start">
        {/* Coluna Principal: Central de Acompanhamento Clínico + Odontograma opcional */}
        <div className="xl:col-span-9 space-y-4 min-w-0">
          <PainelPlanosTratamentoV450
            patient={patient}
            selectedDentes={selectedDentes}
            refreshTrigger={refreshTrigger}
            onTabChange={onTabChange}
            onAbrirRegistrarAtendimento={(ctx) => {
              const procEncontrado = ctx?.procedimentoId
                ? (procedimentosTratamento || []).find((p) => p.id === ctx.procedimentoId) || null
                : null;
              setAtendimentoProcAlvo(procEncontrado);
              setAtendimentoEtapaAlvoId(ctx?.etapaId || null);
              setAtendimentoGrupoIdAlvo(ctx?.atendimentoGrupoId || null);
              setAtendimentoOpen(true);
            }}
            onEmitirCienciaUnificada={(payload) => {
              setCienciaModalState({
                open: true,
                documentoInicial: null,
                modeloCodigo: 'MOD-28',
                dataIso: payload.dataIso,
                procs: payload.procedimentosPreSelecionados,
                valores: payload.valoresPrePreenchidos,
                refs: payload.referencias,
              });
            }}
            onAbrirDocumentoExistente={(doc) => {
              setCienciaModalState({
                open: true,
                documentoInicial: doc,
              });
            }}
            onGerarOrcamentoDeSelecionados={handleGerarOrcamentoDeSelecionadosV450}
          />

          {/* Odontograma Anatômico (Recolhível para manter a Ficha Clínica limpa e focada) */}
          <div className="rounded-2xl border border-border bg-card overflow-hidden">
            <button
              type="button"
              onClick={() => setMostrarOdontograma((v) => !v)}
              data-testid="btn-toggle-odontograma-ficha"
              className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-muted/30 transition-colors"
            >
              <div className="flex items-center gap-2 min-w-0">
                <Sparkles className="h-4 w-4 text-primary shrink-0" />
                <span className="text-xs sm:text-sm font-bold text-foreground">
                  Odontograma anatômico
                </span>
                {selectedDentes.length > 0 && (
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-primary/15 text-primary">
                    Filtrando {selectedDentes.length} dente(s): {selectedDentes.join(', ')}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {selectedDentes.length > 0 && (
                  <span
                    role="button"
                    tabIndex={0}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedDentes([]);
                    }}
                    className="text-[11px] text-destructive hover:underline inline-flex items-center gap-0.5"
                  >
                    <X className="h-3 w-3" /> Limpar filtro
                  </span>
                )}
                {mostrarOdontograma ? (
                  <ChevronUp className="h-4 w-4 text-muted-foreground" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-muted-foreground" />
                )}
              </div>
            </button>

            {mostrarOdontograma && (
              <div className="p-3 sm:p-4 border-t border-border/60">
                <OdontogramaVisual
                  denticao={denticao}
                  onToggleDenticao={(tipo) => {
                    setDenticao(tipo);
                    salvarAnotacoesEDenticao(anotacoes, tipo);
                  }}
                  selectedDentes={selectedDentes}
                  onToggleSelectDente={(d) =>
                    setSelectedDentes((prev) =>
                      prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]
                    )
                  }
                  onSelectMultiplosDentes={setSelectedDentes}
                  onLimparSelecao={() => setSelectedDentes([])}
                  dentesStatus={dentesStatus}
                  onColocarLentes={(dentes) => handleAtalhoOdontograma('lentes', dentes)}
                  onColocarCaries={(dentes) => handleAtalhoOdontograma('carie', dentes)}
                />
              </div>
            )}
          </div>
        </div>

        {/* Coluna Lateral: Anotações Clínicas Rápidas */}
        <div className="xl:col-span-3 space-y-4 min-w-0">
          <div className="bg-card border border-border rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <MessageSquare className="h-4 w-4 text-primary shrink-0" />
                <h3 className="text-sm font-bold text-foreground truncate">Anotações</h3>
                {anotacoes.length > 0 && (
                  <span className="text-[11px] text-muted-foreground font-semibold">
                    ({anotacoes.length})
                  </span>
                )}
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setAnotacaoEmEdicao(null);
                  setIsModalAnotacaoOpen(true);
                }}
                className="h-7 min-h-0 px-2 text-[11px]"
              >
                <Plus className="h-3 w-3 mr-1" />
                Nova
              </Button>
            </div>

            <div className="space-y-1.5">
              <textarea
                value={textoAnotacaoRapida}
                onChange={(e) => setTextoAnotacaoRapida(e.target.value)}
                placeholder="Anotação rápida na ficha..."
                rows={2}
                className="w-full text-xs p-2.5 rounded-lg border border-input bg-background focus:ring-1 focus:ring-primary outline-none resize-none leading-relaxed"
              />
              <div className="flex justify-end">
                <Button
                  type="button"
                  size="sm"
                  disabled={!textoAnotacaoRapida.trim()}
                  onClick={handleSalvarAnotacaoRapida}
                  className="h-7 min-h-0 px-3 text-[11px]"
                >
                  Salvar nota
                </Button>
              </div>
            </div>

            {anotacoes.length === 0 ? (
              <p className="text-xs text-muted-foreground leading-relaxed">
                Nenhuma anotação adicionada na ficha clínica.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-0.5">
                {anotacoes.map((item) => (
                  <div
                    key={item.id}
                    className="p-2.5 rounded-xl border border-border bg-muted/25 space-y-1 relative group"
                  >
                    <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                      <span>{item.autor}</span>
                      <span>
                        {item.data ? format(new Date(item.data), "dd/MM/yyyy 'às' HH:mm") : ''}
                      </span>
                    </div>
                    <p className="text-xs text-foreground whitespace-pre-line leading-relaxed pr-8">
                      {item.texto}
                    </p>
                    <div className="absolute top-2 right-2 flex items-center gap-0.5 opacity-80 group-hover:opacity-100">
                      <button
                        type="button"
                        onClick={() => {
                          setAnotacaoEmEdicao(item);
                          setIsModalAnotacaoOpen(true);
                        }}
                        className="min-h-0 p-1 text-muted-foreground hover:text-primary rounded"
                        title="Editar anotação"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteAnotacao(item.id)}
                        className="min-h-0 p-1 text-muted-foreground hover:text-destructive rounded"
                        title="Excluir anotação"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Modal de Anotação */}
      <ModalAnotacao
        isOpen={isModalAnotacaoOpen}
        onClose={() => {
          setIsModalAnotacaoOpen(false);
          setAnotacaoEmEdicao(null);
        }}
        onSave={handleSaveAnotacao}
        anotacaoEmEdicao={anotacaoEmEdicao}
      />

      {/* Drawer Integrado de Registro de Sessão / Atendimento Unificado */}
      {atendimentoOpen && (
        <RegistrarAtendimentoModal
          open={atendimentoOpen}
          onOpenChange={(v) => {
            setAtendimentoOpen(v);
            if (!v) dispararRefreshFicha();
          }}
          patient={patient}
          procedimentoPreSelecionado={atendimentoProcAlvo}
          etapaPreSelecionadaId={atendimentoEtapaAlvoId}
          atendimentoGrupoIdInicial={atendimentoGrupoIdAlvo}
          onAtendimentoSalvo={() => {
            dispararRefreshFicha();
          }}
          onAbrirCienciaSessao={(dados: DadosCienciaPosAtendimento) => {
            setCienciaModalState({
              open: true,
              documentoInicial: null,
              modeloCodigo: 'MOD-28',
              dataIso: dados.procedimentosRealizados[0]?.dataRealizacao,
              procs: dados.procedimentosRealizados,
              valores: dados.valoresPrePreenchidos,
              refs: {
                prontuarioId: dados.prontuario.id,
                sessaoId: dados.sessaoPrincipal?.id || dados.sessoesIds?.[0] || null,
                sessoesIds: dados.sessoesIds || (dados.sessaoPrincipal?.id ? [dados.sessaoPrincipal.id] : []),
                atendimentoGrupoId: dados.atendimentoGrupoId || null,
                tratamentoProcedimentoId: dados.tratamentoProcedimentoId || null,
                etapaId: dados.etapaId || null,
                orcamentoId: dados.orcamentoId || null,
                modalidadeCiencia: dados.modalidadeCiencia,
              },
            });
          }}
          onAbrirOrientacoesPos={(dados) => {
            setOrientacaoPosState({
              open: true,
              procs: dados.procedimentosRealizados.map((p) => ({
                id: p.id,
                nome: p.nome,
                dataRealizacao: p.dataRealizacao,
                origem: 'prontuario',
                origemId: dados.prontuario.id,
              })),
              dataIso: dados.procedimentosRealizados[0]?.dataRealizacao,
            });
          }}
          onAbrirCentralDocumentos={(dados) => {
            setCienciaModalState({
              open: true,
              documentoInicial: null,
              dataIso: dados.procedimentosRealizados[0]?.dataRealizacao,
              procs: dados.procedimentosRealizados,
              valores: dados.valoresPrePreenchidos,
              refs: {
                prontuarioId: dados.prontuario.id,
                sessaoId: dados.sessaoPrincipal?.id || dados.sessoesIds?.[0] || null,
                sessoesIds: dados.sessoesIds || [],
                atendimentoGrupoId: dados.atendimentoGrupoId || null,
                orcamentoId: dados.orcamentoId || null,
              },
            });
          }}
          onAbrirOrcamentoComplementar={() => {
            if (onTabChange) onTabChange('orcamentos');
          }}
        />
      )}

      {/* Central de Documentos Clínicos (MOD-28 — Assinar agora presencial ou Enviar link remoto) */}
      {cienciaModalState.open && (
        <CentralDocumentoClinicoModal
          open={cienciaModalState.open}
          onOpenChange={(v) => {
            setCienciaModalState((prev) => ({ ...prev, open: v }));
            if (!v) dispararRefreshFicha();
          }}
          paciente={patient}
          documentoInicial={cienciaModalState.documentoInicial || null}
          modeloPreSelecionadoCodigo={cienciaModalState.modeloCodigo}
          valoresPrePreenchidos={cienciaModalState.valores}
          referenciasClinicas={cienciaModalState.refs}
          procedimentosPreSelecionados={cienciaModalState.procs}
          dataProcedimentoInicial={cienciaModalState.dataIso}
          onConcluido={() => {
            dispararRefreshFicha();
          }}
        />
      )}

      {/* Orientações Pós-Procedimento */}
      {orientacaoPosState.open && (
        <OrientacaoPosModal
          open={orientacaoPosState.open}
          onOpenChange={(v) => setOrientacaoPosState((prev) => ({ ...prev, open: v }))}
          paciente={patient}
          procedimentosPreSelecionados={orientacaoPosState.procs}
          dataProcedimentoInicial={orientacaoPosState.dataIso}
        />
      )}
    </div>
  );
};

export default PatientEtapasTratamento;
