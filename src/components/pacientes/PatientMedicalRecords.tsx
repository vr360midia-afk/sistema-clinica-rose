
import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { FileText, Plus, Calendar, Pencil, Sparkles, ClipboardCheck, BookOpen, Stethoscope, FileSignature } from 'lucide-react';
import { useDentalSystem } from '@/context/DentalSystemContext';
import EmptyState from '@/components/common/EmptyState';
import ProntuarioModal from '@/components/prontuarios/ProntuarioModal';
import RegistrarAtendimentoModal, {
  type DadosCienciaPosAtendimento,
} from '@/components/prontuarios/RegistrarAtendimentoModal';
import OrientacaoPosModal from '@/components/orientacoes/OrientacaoPosModal';
import CentralDocumentoClinicoModal, {
  type ReferenciasClinicasDocumento,
} from '@/components/documentos-clinicos/CentralDocumentoClinicoModal';
import type { ProcedimentoRealizadoItem } from '@/utils/orientacoesPosEngine';
import { PatientIA } from './PatientIA';
import { EvolucaoSorriso } from './EvolucaoSorriso';
import { Odontograma } from './Odontograma';

interface PatientMedicalRecordsProps {
  patient: any;
}

const PatientMedicalRecords = ({ patient }: PatientMedicalRecordsProps) => {
  const { prontuarios } = useDentalSystem();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [registrarAtendimentoOpen, setRegistrarAtendimentoOpen] = useState(false);
  const [prontuarioEmEdicao, setProntuarioEmEdicao] = useState<any>(null);
  const [orientacaoOpen, setOrientacaoOpen] = useState(false);
  const [centralDocOpen, setCentralDocOpen] = useState(false);
  const [centralProntuarioVinculado, setCentralProntuarioVinculado] = useState<any>(null);
  const [centralModeloPreCodigo, setCentralModeloPreCodigo] = useState<string | undefined>(undefined);
  const [centralValoresPre, setCentralValoresPre] = useState<Record<string, string> | undefined>(undefined);
  const [centralRefs, setCentralRefs] = useState<ReferenciasClinicasDocumento | undefined>(undefined);
  const [orientacaoProcs, setOrientacaoProcs] = useState<ProcedimentoRealizadoItem[]>([]);
  const [orientacaoData, setOrientacaoData] = useState<string | undefined>(undefined);
  const [ultimoRegistroRealizado, setUltimoRegistroRealizado] = useState<{
    procs: ProcedimentoRealizadoItem[];
    data: string;
  } | null>(null);
  
  const patientProntuarios = prontuarios.filter(p => p.pacienteId === patient.id);

  const handleRegistrarAtendimento = () => {
    setRegistrarAtendimentoOpen(true);
  };

  const handleEditProntuario = (prontuario: any) => {
    setProntuarioEmEdicao(prontuario);
    setIsModalOpen(true);
  };

  const abrirOrientacoesDeProcedimentos = (procs: ProcedimentoRealizadoItem[], dataIso?: string) => {
    setOrientacaoProcs(procs);
    setOrientacaoData(dataIso);
    setOrientacaoOpen(true);
  };

  const handleSaveProntuario = (data: any) => {
    // O modal já salva através do contexto
    console.log('Prontuário salvo para:', patient.nome);
    setIsModalOpen(false);
    setProntuarioEmEdicao(null);

    const procsRaw = Array.isArray(data?.procedimentosRealizados) ? data.procedimentosRealizados : [];
    if (procsRaw.length > 0) {
      const dataStr = data?.data
        ? new Date(data.data).toISOString().split('T')[0]
        : new Date().toISOString().split('T')[0];
      const itens: ProcedimentoRealizadoItem[] = procsRaw.map((nome: string, idx: number) => ({
        id: `recem_${Date.now()}_${idx}`,
        nome: String(nome).trim(),
        dataRealizacao: dataStr,
        origem: 'prontuario',
        origemId: null,
      }));
      setUltimoRegistroRealizado({ procs: itens, data: dataStr });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between items-center gap-2">
        <div>
          <h3 className="text-lg font-semibold">Prontuário e Evolução Clínica ({patientProntuarios.length})</h3>
          <p className="text-xs text-muted-foreground">
            Histórico cronológico integrado ao plano de tratamento, etapas, sessões e assinaturas
          </p>
        </div>
        <Button
          onClick={handleRegistrarAtendimento}
          className="bg-emerald-600 hover:bg-emerald-700 text-white"
          data-testid="btn-registrar-atendimento-prontuario"
        >
          <Stethoscope className="h-4 w-4 mr-2" />
          Registrar Atendimento
        </Button>
      </div>

      <PatientIA patient={patient} />

      {ultimoRegistroRealizado && (
        <div
          className="rounded-xl border border-amber-500/40 bg-amber-50/70 dark:bg-amber-950/25 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          data-testid="banner-pos-registro-orientacoes"
        >
          <div className="space-y-0.5 text-xs">
            <p className="font-semibold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
              <ClipboardCheck className="h-4 w-4 text-amber-600 shrink-0" />
              Procedimento(s) registrado(s) como realizado(s)
            </p>
            <p className="text-amber-800/90 dark:text-amber-300/90">
              Deseja emitir agora as orientações pós-procedimento para{' '}
              <strong>{ultimoRegistroRealizado.procs.map((p) => p.nome).join(', ')}</strong>?
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              size="sm"
              onClick={() => {
                abrirOrientacoesDeProcedimentos(ultimoRegistroRealizado.procs, ultimoRegistroRealizado.data);
                setUltimoRegistroRealizado(null);
              }}
            >
              <ClipboardCheck className="h-3.5 w-3.5 mr-1.5" />
              Criar orientações agora
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setUltimoRegistroRealizado(null)}
            >
              Depois
            </Button>
          </div>
        </div>
      )}

      {patientProntuarios.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="Nenhum prontuário encontrado"
          description="Este paciente ainda não possui prontuários médicos cadastrados"
          action={{
            label: 'Registrar Atendimento',
            onClick: handleRegistrarAtendimento
          }}
        />
      ) : (
        <div className="grid gap-4">
        {patientProntuarios.map((prontuario) => (
          <Card key={prontuario.id} className="hover:shadow-md transition-shadow">
            <CardHeader className="pb-3">
              <div className="flex justify-between items-start">
                <div>
                  <CardTitle className="text-base">{prontuario.queixaPrincipal}</CardTitle>
                  <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground mt-1">
                    <Calendar className="h-4 w-4" />
                    <span>{new Date(prontuario.data).toLocaleDateString('pt-BR')}</span>
                    {prontuario.profissionalNome && (
                      <span className="text-xs">
                        • {prontuario.profissionalNome}
                        {prontuario.profissionalCro ? ` (${prontuario.profissionalCro})` : ''}
                      </span>
                    )}
                    {prontuario.documentoCienciaId && (
                      <Badge variant="outline" className="text-[10px] border-emerald-500/40 text-emerald-700 dark:text-emerald-300">
                        Ciência vinculada
                      </Badge>
                    )}
                  </div>
                </div>
                {prontuario.diagnostico && (
                  <Badge variant="outline">
                    {prontuario.diagnostico}
                  </Badge>
                )}
                <Button 
                  variant="ghost" 
                  size="sm" 
                  className="ml-2 text-indigo-600 hover:text-indigo-800"
                  onClick={() => handleEditProntuario(prontuario)}
                >
                  <Pencil className="h-4 w-4" />
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {prontuario.historiaDoenca && (
                <div>
                  <span className="text-sm font-medium">História da Doença:</span>
                  <p className="text-sm text-muted-foreground mt-1">{prontuario.historiaDoenca}</p>
                </div>
              )}
              
              {prontuario.exameClinico && (
                <div>
                  <span className="text-sm font-medium">Exame Clínico:</span>
                  <p className="text-sm text-muted-foreground mt-1">{prontuario.exameClinico}</p>
                </div>
              )}

              {prontuario.procedimentosRealizados.length > 0 && (
                <div className="space-y-2">
                  <div>
                    <span className="text-sm font-medium">Procedimentos Realizados:</span>
                    <div className="flex flex-wrap gap-1 mt-1">
                      {prontuario.procedimentosRealizados.map((proc, index) => (
                        <Badge key={index} variant="secondary" className="text-xs">
                          {proc}
                        </Badge>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8 text-xs border-amber-500/40 text-amber-800 dark:text-amber-300 hover:bg-amber-500/10"
                    onClick={() => {
                      const dataStr = prontuario.data
                        ? new Date(prontuario.data).toISOString().split('T')[0]
                        : new Date().toISOString().split('T')[0];
                      abrirOrientacoesDeProcedimentos(
                        prontuario.procedimentosRealizados.map((nome, idx) => ({
                          id: `pront_${prontuario.id}_${idx}`,
                          nome,
                          dataRealizacao: dataStr,
                          origem: 'prontuario',
                          origemId: prontuario.id,
                        })),
                        dataStr
                      );
                    }}
                    data-testid={`btn-orientacoes-prontuario-${prontuario.id}`}
                  >
                    <ClipboardCheck className="h-3.5 w-3.5 mr-1.5" />
                    Orientações pós-procedimento
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8 text-xs"
                    onClick={() => {
                      const dataStr = prontuario.data
                        ? new Date(prontuario.data).toISOString().split('T')[0]
                        : new Date().toISOString().split('T')[0];
                      setOrientacaoProcs(
                        prontuario.procedimentosRealizados.map((nome, idx) => ({
                          id: `pront_${prontuario.id}_${idx}`,
                          nome,
                          dataRealizacao: dataStr,
                          origem: 'prontuario',
                          origemId: prontuario.id,
                        }))
                      );
                      setOrientacaoData(dataStr);
                      setCentralProntuarioVinculado(prontuario);
                      setCentralDocOpen(true);
                    }}
                  >
                    <BookOpen className="h-3.5 w-3.5 mr-1.5 text-amber-600" />
                    TCLE / Evolução / Termos
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8 text-xs border-emerald-500/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-500/10"
                    onClick={() => {
                      const dataStr = prontuario.data
                        ? new Date(prontuario.data).toISOString().split('T')[0]
                        : new Date().toISOString().split('T')[0];
                      setOrientacaoProcs(
                        prontuario.procedimentosRealizados.map((nome, idx) => ({
                          id: `pront_${prontuario.id}_${idx}`,
                          nome,
                          dataRealizacao: dataStr,
                          origem: 'prontuario',
                          origemId: prontuario.id,
                        }))
                      );
                      setOrientacaoData(dataStr);
                      setCentralProntuarioVinculado(prontuario);
                      setCentralModeloPreCodigo('MOD-28');
                      setCentralValoresPre({
                        procedimentos_realizados: prontuario.procedimentosRealizados.join(', '),
                        etapas_realizadas:
                          prontuario.etapasExecutadas && prontuario.etapasExecutadas.length > 0
                            ? prontuario.etapasExecutadas
                                .map((e: any) => `${e.procedimentoNome || ''} (${e.etapaNome || ''})`)
                                .join('; ')
                            : 'Atendimento registrado em prontuário',
                        regiao_tratada:
                          prontuario.regiao ||
                          (prontuario.elementosDentarios?.length
                            ? `Elementos ${prontuario.elementosDentarios.join(', ')}`
                            : 'Conforme prontuário'),
                        evolucao_resumida: prontuario.historiaDoenca || prontuario.queixaPrincipal,
                        intercorrencias: prontuario.intercorrencias || 'Sem intercorrências relatadas.',
                        orientacoes_fornecidas:
                          prontuario.orientacoes || 'Orientações clínicas repassadas durante o atendimento.',
                        proximo_atendimento: prontuario.proximoAtendimento || 'Conforme acompanhamento clínico.',
                      });
                      setCentralRefs({
                        prontuarioId: prontuario.id,
                        orcamentoId: prontuario.orcamentoId || null,
                        modalidadeCiencia: 'consolidada_sessao',
                      });
                      setCentralDocOpen(true);
                    }}
                  >
                    <FileSignature className="h-3.5 w-3.5 mr-1.5" />
                    Ciência do atendimento (MOD-28)
                  </Button>
                  </div>
                </div>
              )}

              {prontuario.restauracoesPreexistentes?.possuiPreexistentes && (
                <div className="p-3 rounded-md bg-amber-500/10 border border-amber-500/30 text-xs space-y-1.5 text-foreground">
                  <div className="flex items-center justify-between font-semibold text-amber-700 dark:text-amber-400">
                    <span className="flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5" />
                      Restaurações Preexistentes & Lentes em Resina
                    </span>
                    {prontuario.restauracoesPreexistentes.dataProximaManutencaoSemestral && (
                      <Badge variant="outline" className="border-amber-400 text-amber-700 dark:text-amber-300 bg-amber-100/50 dark:bg-amber-950/50">
                        📅 Manutenção: {new Date(`${prontuario.restauracoesPreexistentes.dataProximaManutencaoSemestral}T12:00:00`).toLocaleDateString('pt-BR')}
                      </Badge>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-muted-foreground">
                    <div><strong>Tipo:</strong> {prontuario.restauracoesPreexistentes.tipoRestauracao || 'Lentes/Facetas em Resina'}</div>
                    <div><strong>Dentes:</strong> {prontuario.restauracoesPreexistentes.dentesEnvolvidos || 'Conforme exame'}</div>
                    <div><strong>Remoção Prevista:</strong> {prontuario.restauracoesPreexistentes.remocaoPrevista ? 'Sim' : 'Não'}</div>
                    <div><strong>Tratamento Adicional:</strong> {prontuario.restauracoesPreexistentes.necessidadeTratamentoAdicional ? 'Sim' : 'Não'}</div>
                    {prontuario.restauracoesPreexistentes.condicoesAposRemocao && (
                      <div className="sm:col-span-2"><strong>Condições pós-remoção:</strong> {prontuario.restauracoesPreexistentes.condicoesAposRemocao}</div>
                    )}
                    {prontuario.restauracoesPreexistentes.orcamentoComplementar && (
                      <div className="sm:col-span-2 text-primary font-medium">
                        <strong>Orçamento Complementar:</strong> R$ {prontuario.restauracoesPreexistentes.orcamentoComplementar} ({prontuario.restauracoesPreexistentes.aprovacaoPaciente || 'Pendente de aprovação'})
                      </div>
                    )}
                  </div>
                </div>
              )}

              {(prontuario.elementosDentarios?.length ||
                prontuario.tecnicas ||
                prontuario.materiais ||
                prontuario.anestesia ||
                prontuario.intercorrencias ||
                prontuario.orientacoes ||
                prontuario.proximoAtendimento) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 rounded-lg bg-muted/30 border p-2.5 text-xs text-muted-foreground">
                  {prontuario.elementosDentarios && prontuario.elementosDentarios.length > 0 && (
                    <div><strong>Elementos:</strong> {prontuario.elementosDentarios.join(', ')}</div>
                  )}
                  {prontuario.tecnicas && (
                    <div><strong>Técnicas:</strong> {prontuario.tecnicas}</div>
                  )}
                  {prontuario.materiais && (
                    <div><strong>Materiais:</strong> {prontuario.materiais}</div>
                  )}
                  {prontuario.anestesia && (
                    <div><strong>Anestesia:</strong> {prontuario.anestesia}</div>
                  )}
                  {prontuario.intercorrencias && (
                    <div className="sm:col-span-2"><strong>Intercorrências:</strong> {prontuario.intercorrencias}</div>
                  )}
                  {prontuario.orientacoes && (
                    <div className="sm:col-span-2"><strong>Orientações:</strong> {prontuario.orientacoes}</div>
                  )}
                  {prontuario.proximoAtendimento && (
                    <div className="sm:col-span-2"><strong>Próximo atendimento:</strong> {prontuario.proximoAtendimento}</div>
                  )}
                </div>
              )}

              {prontuario.planoTratamento && (
                <div>
                  <span className="text-sm font-medium">Plano de Tratamento:</span>
                  <p className="text-sm text-muted-foreground mt-1 whitespace-pre-line">{prontuario.planoTratamento}</p>
                </div>
              )}

              {prontuario.observacoes && (
                <div>
                  <span className="text-sm font-medium">Observações:</span>
                  <p className="text-sm text-muted-foreground mt-1">{prontuario.observacoes}</p>
                </div>
              )}

              {prontuario.anexos && prontuario.anexos.length > 0 && (
                <div>
                  <span className="text-sm font-medium">Anexos:</span>
                  <div className="flex gap-2 mt-1">
                    {prontuario.anexos.map((anexo, index) => (
                      <Badge key={index} variant="outline" className="text-xs">
                        📎 Anexo {index + 1}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        ))}
      </div>
      )}

      <Odontograma patient={patient} />
      <EvolucaoSorriso patient={patient} />

      {registrarAtendimentoOpen && (
        <RegistrarAtendimentoModal
          open={registrarAtendimentoOpen}
          onOpenChange={setRegistrarAtendimentoOpen}
          patient={patient}
          onAbrirCienciaSessao={(dados: DadosCienciaPosAtendimento) => {
            setOrientacaoProcs(
              dados.procedimentosRealizados.map((p) => ({
                id: p.id,
                nome: p.nome,
                dataRealizacao: p.dataRealizacao,
                origem: 'prontuario',
                origemId: dados.prontuario.id,
              }))
            );
            setOrientacaoData(dados.procedimentosRealizados[0]?.dataRealizacao);
            setCentralProntuarioVinculado(dados.prontuario);
            setCentralModeloPreCodigo('MOD-28');
            setCentralValoresPre(dados.valoresPrePreenchidos);
            setCentralRefs({
              prontuarioId: dados.prontuario.id,
              sessaoId: dados.sessaoPrincipal?.id || null,
              tratamentoProcedimentoId: dados.tratamentoProcedimentoId || null,
              etapaId: dados.etapaId || null,
              orcamentoId: dados.orcamentoId || null,
              modalidadeCiencia: dados.modalidadeCiencia,
            });
            setCentralDocOpen(true);
          }}
          onAbrirOrientacoesPos={(dados) => {
            abrirOrientacoesDeProcedimentos(
              dados.procedimentosRealizados.map((p) => ({
                id: p.id,
                nome: p.nome,
                dataRealizacao: p.dataRealizacao,
                origem: 'prontuario',
                origemId: dados.prontuario.id,
              })),
              dados.procedimentosRealizados[0]?.dataRealizacao
            );
          }}
          onAbrirCentralDocumentos={(dados) => {
            setOrientacaoProcs(
              dados.procedimentosRealizados.map((p) => ({
                id: p.id,
                nome: p.nome,
                dataRealizacao: p.dataRealizacao,
                origem: 'prontuario',
                origemId: dados.prontuario.id,
              }))
            );
            setOrientacaoData(dados.procedimentosRealizados[0]?.dataRealizacao);
            setCentralProntuarioVinculado(dados.prontuario);
            setCentralModeloPreCodigo(undefined);
            setCentralValoresPre(dados.valoresPrePreenchidos);
            setCentralRefs({
              prontuarioId: dados.prontuario.id,
              sessaoId: dados.sessaoPrincipal?.id || null,
              orcamentoId: dados.orcamentoId || null,
            });
            setCentralDocOpen(true);
          }}
        />
      )}

      <ProntuarioModal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setProntuarioEmEdicao(null);
        }}
        onSave={handleSaveProntuario}
        preSelectedPatient={patient.id}
        prontuario={prontuarioEmEdicao}
      />

      {orientacaoOpen && (
        <OrientacaoPosModal
          open={orientacaoOpen}
          onOpenChange={setOrientacaoOpen}
          paciente={patient}
          procedimentosPreSelecionados={orientacaoProcs}
          dataProcedimentoInicial={orientacaoData}
        />
      )}

      {centralDocOpen && (
        <CentralDocumentoClinicoModal
          open={centralDocOpen}
          onOpenChange={(v) => {
            setCentralDocOpen(v);
            if (!v) {
              setCentralProntuarioVinculado(null);
              setCentralModeloPreCodigo(undefined);
              setCentralValoresPre(undefined);
              setCentralRefs(undefined);
            }
          }}
          paciente={patient}
          procedimentosPreSelecionados={orientacaoProcs}
          prontuarioVinculado={centralProntuarioVinculado}
          dataProcedimentoInicial={orientacaoData}
          modeloPreSelecionadoCodigo={centralModeloPreCodigo}
          valoresPrePreenchidos={centralValoresPre}
          referenciasClinicas={centralRefs}
        />
      )}
    </div>
  );
};

export default PatientMedicalRecords;
