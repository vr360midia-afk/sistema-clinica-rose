import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Layout from '@/components/layout/Layout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import {
  AlertCircle,
  BellRing,
  CheckCircle2,
  Clock,
  DollarSign,
  ExternalLink,
  FileSignature,
  RefreshCw,
  Search,
  ShieldAlert,
  Stethoscope,
  TrendingUp,
  UserCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';
import { useDentalSystem } from '@/context/DentalSystemContext';
import {
  CategoriaPendencia,
  gerarCentralPendencias,
  GestaoPendenciaMeta,
  PendenciaOperacional,
  PrioridadePendencia,
} from '@/utils/centralPendenciasEngine';

const GESTAO_LOCAL_KEY = 'clinica_v480_pendencias_gestao_';

function limparGestaoLegadaLocal(clinicaId?: string | null) {
  if (typeof window === 'undefined' || !clinicaId) return;
  try {
    localStorage.removeItem(`${GESTAO_LOCAL_KEY}${clinicaId}`);
  } catch {
    // noop
  }
}

const PRIO_BADGE: Record<PrioridadePendencia, { label: string; cls: string }> = {
  alta: { label: 'Alta', cls: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/35' },
  media: { label: 'Média', cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35' },
  baixa: { label: 'Baixa', cls: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/35' },
};

const CAT_BADGE: Record<CategoriaPendencia, { label: string; icon: React.ComponentType<{ className?: string }> }> = {
  comercial: { label: 'Comercial', icon: TrendingUp },
  clinica: { label: 'Clínica', icon: Stethoscope },
  financeira: { label: 'Financeira', icon: DollarSign },
};

const CentralPendencias: React.FC = () => {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { clinicaId, user } = useAuth();
  const { pacientes, consultas, prontuarios, anamneses, transacoes } = useDentalSystem();

  const [categoria, setCategoria] = useState<'todas' | CategoriaPendencia>('todas');
  const [prioridade, setPrioridade] = useState<'todas' | PrioridadePendencia>('todas');
  const [filtroResponsavel, setFiltroResponsavel] = useState<string>('todos');
  const [busca, setBusca] = useState('');
  const [mostrarAdiadas, setMostrarAdiadas] = useState(false);

  // Metadados operacionais sincronizados entre dispositivos via Supabase (RLS por clinica_id + optimistic locking)
  const { data: gestaoMapaServidor = {}, refetch: refetchGestao } = useQuery({
    queryKey: ['central-pendencias-gestao-v501', clinicaId],
    enabled: Boolean(clinicaId),
    staleTime: 2 * 60 * 1000,
    queryFn: async (): Promise<Record<string, GestaoPendenciaMeta>> => {
      limparGestaoLegadaLocal(clinicaId);
      const { data, error } = await (supabase as any)
        .from('pendencias_gestao_clinica')
        .select('chave_pendencia, prioridade_override, responsavel, prazo_override, adiado_ate, justificativa_adiamento, historico, versao')
        .limit(500);
      if (error || !Array.isArray(data)) return {};
      const mapa: Record<string, GestaoPendenciaMeta> = {};
      for (const row of data) {
        mapa[row.chave_pendencia] = {
          chave: row.chave_pendencia,
          prioridadeOverride: row.prioridade_override || undefined,
          responsavel: row.responsavel || undefined,
          prazo: row.prazo_override || undefined,
          adiadoAte: row.adiado_ate || undefined,
          justificativaAdiamento: row.justificativa_adiamento || undefined,
          historico: Array.isArray(row.historico) ? row.historico : [],
          versao: Number(row.versao || 1),
        };
      }
      return mapa;
    },
  });
  const gestaoMapa = gestaoMapaServidor;
  const [salvandoGestao, setSalvandoGestao] = useState(false);
  const [pendenciaEditando, setPendenciaEditando] = useState<PendenciaOperacional | null>(null);
  const [formPrio, setFormPrio] = useState<PrioridadePendencia>('media');
  const [formResp, setFormResp] = useState('');
  const [formPrazo, setFormPrazo] = useState('');
  const [formAdiadoAte, setFormAdiadoAte] = useState('');
  const [formJustificativa, setFormJustificativa] = useState('');

  // Consulta consolidada leve e cacheada (staleTime 5 min para baixo egress)
  const { data: extras, isLoading, refetch } = useQuery({
    queryKey: ['central-pendencias-v480', clinicaId],
    enabled: Boolean(clinicaId),
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const [orcRes, ctrRes, docCentralRes, tratRes, sessRes] = await Promise.all([
        supabase
          .from('orcamentos')
          .select('id, paciente_id, paciente_nome, titulo, status, total, valor_total, contrato_id, criado_em, aprovado_em')
          .limit(300),
        supabase
          .from('documentos_clinicos')
          .select('id, paciente_id, paciente_nome, tipo, titulo, identificador, assinado_em, itens, criado_em')
          .eq('tipo', 'contrato')
          .limit(300),
        supabase
          .from('documentos_clinicos_central')
          .select('id, paciente_id, paciente_nome, codigo_documento, titulo, status, data_emissao, criado_em')
          .in('status', ['assinatura_paciente_pendente', 'assinatura_profissional_pendente', 'revisao_pendente'])
          .limit(200),
        supabase
          .from('tratamentos_procedimentos')
          .select('id, paciente_id, orcamento_id, procedimento_nome, status, criado_em, atualizado_em')
          .neq('status', 'concluido')
          .neq('status', 'cancelado')
          .limit(300),
        supabase
          .from('tratamento_sessoes')
          .select('id, tratamento_procedimento_id, numero_sessao, nome_objetivo, status, data_prevista')
          .in('status', ['prevista', 'agendada'])
          .limit(300),
      ]);

      const sessPorTrat = new Map<string, any[]>();
      (sessRes.data || []).forEach((s: any) => {
        const arr = sessPorTrat.get(s.tratamento_procedimento_id) || [];
        arr.push(s);
        sessPorTrat.set(s.tratamento_procedimento_id, arr);
      });

      const tratamentosComSess = (tratRes.data || []).map((t: any) => ({
        ...t,
        sessoes: sessPorTrat.get(t.id) || [],
      }));

      return {
        orcamentos: orcRes.data || [],
        contratos: ctrRes.data || [],
        documentosCentrais: docCentralRes.data || [],
        tratamentos: tratamentosComSess,
      };
    },
  });

  const resumo = useMemo(
    () =>
      gerarCentralPendencias({
        pacientes,
        consultas,
        prontuarios,
        anamneses,
        orcamentos: extras?.orcamentos || [],
        contratos: extras?.contratos || [],
        documentosCentrais: extras?.documentosCentrais || [],
        tratamentos: extras?.tratamentos || [],
        transacoes,
        gestaoMapa,
      }),
    [pacientes, consultas, prontuarios, anamneses, extras, transacoes, gestaoMapa]
  );

  const responsaveisDisponiveis = useMemo(() => {
    const s = new Set<string>(['Dra. Rosângela', 'Recepção', 'Financeiro']);
    Object.values(gestaoMapa).forEach((m) => m.responsavel && s.add(m.responsavel));
    return Array.from(s);
  }, [gestaoMapa]);

  const filtradas = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return resumo.pendencias.filter((p) => {
      if (!mostrarAdiadas && p.adiadaAtiva) return false;
      if (categoria !== 'todas' && p.categoria !== categoria) return false;
      if (prioridade !== 'todas' && p.prioridade !== prioridade) return false;
      if (filtroResponsavel !== 'todos' && (p.gestao?.responsavel || '') !== filtroResponsavel) return false;
      if (q) {
        const hay = `${p.titulo} ${p.descricao} ${p.pacienteNome || ''} ${p.subtipo}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [resumo.pendencias, mostrarAdiadas, categoria, prioridade, filtroResponsavel, busca]);

  const abrirGestao = (p: PendenciaOperacional) => {
    setPendenciaEditando(p);
    setFormPrio(p.prioridade);
    setFormResp(p.gestao?.responsavel || '');
    setFormPrazo(p.gestao?.prazo || '');
    setFormAdiadoAte(p.gestao?.adiadoAte || '');
    setFormJustificativa(p.gestao?.justificativaAdiamento || '');
  };

  const salvarGestao = async () => {
    if (!pendenciaEditando || !clinicaId || salvandoGestao) return;
    if (formAdiadoAte && !formJustificativa.trim()) {
      toast.error('Informe uma justificativa ao adiar uma pendência.');
      return;
    }
    const anterior = gestaoMapa[pendenciaEditando.chave];
    const historicoAtualizado = [
      ...(anterior?.historico || []),
      {
        dataHora: new Date().toISOString(),
        acao: formAdiadoAte ? `Adiada até ${formAdiadoAte}` : 'Gestão atualizada',
        autor: user?.email || 'Equipe',
        detalhe: [
          formResp ? `Resp.: ${formResp}` : null,
          formPrazo ? `Prazo: ${formPrazo}` : null,
          formJustificativa ? `Motivo: ${formJustificativa}` : null,
        ]
          .filter(Boolean)
          .join(' • '),
      },
    ];

    setSalvandoGestao(true);
    try {
      const { data, error } = await (supabase as any).rpc('salvar_gestao_pendencia_v501', {
        p_chave_pendencia: pendenciaEditando.chave,
        p_prioridade_override: formPrio,
        p_responsavel: formResp.trim() || null,
        p_prazo_override: formPrazo || null,
        p_adiado_ate: formAdiadoAte || null,
        p_justificativa_adiamento: formJustificativa.trim() || null,
        p_historico: historicoAtualizado,
        p_versao_esperada: anterior?.versao ?? null,
        p_forcar: false,
      });

      if (error) {
        toast.error('Não foi possível sincronizar a gestão da pendência.', {
          description: error.message,
        });
        return;
      }

      if (data?.conflito) {
        await refetchGestao();
        toast.warning('Outro usuário/dispositivo atualizou esta pendência primeiro.', {
          description: 'Os dados mais recentes foram recarregados para evitar sobrescrita. Revise e salve novamente se desejar.',
        });
        setPendenciaEditando(null);
        return;
      }

      await qc.invalidateQueries({ queryKey: ['central-pendencias-gestao-v501', clinicaId] });
      setPendenciaEditando(null);
      toast.success('Gestão da pendência sincronizada com segurança.');
    } finally {
      setSalvandoGestao(false);
    }
  };

  const handleVerificarResolucao = async (p: PendenciaOperacional) => {
    await qc.invalidateQueries({ queryKey: ['central-pendencias-v480', clinicaId] });
    await refetch();
    toast.info('Verificação de causa raiz executada', {
      description:
        'Uma pendência só é concluída automaticamente quando sua causa original (assinatura, pagamento, agendamento ou evolução) é resolvida no módulo de origem.',
    });
  };

  return (
    <Layout>
      <div className="space-y-4 sm:space-y-5" data-testid="central-pendencias-v480">
        {/* Cabeçalho */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-foreground flex items-center gap-2">
              <BellRing className="h-6 w-6 text-primary shrink-0" />
              Central Inteligente de Pendências
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground">
              Painel proativo comercial, clínico e financeiro — nenhuma divergência financeira é corrigida automaticamente e nenhuma pendência é encerrada sem resolução real da causa.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            disabled={isLoading}
            className="h-9 text-xs gap-1.5 self-start sm:self-auto"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            Reavaliar agora
          </Button>
        </div>

        {/* 8 Indicadores Operacionais */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5" data-testid="dashboard-pendencias-kpis-v480">
          <Card className="border-rose-500/35">
            <CardContent className="p-3">
              <p className="text-[11px] text-muted-foreground">Atrasadas</p>
              <p className="text-2xl font-bold text-rose-600 dark:text-rose-400">{resumo.indicadores.atrasadas}</p>
              <p className="text-[10px] text-muted-foreground">{resumo.indicadores.hoje} vence(m) hoje</p>
            </CardContent>
          </Card>
          <Card className="border-amber-500/35">
            <CardContent className="p-3">
              <p className="text-[11px] text-muted-foreground">Docs / Assinaturas</p>
              <p className="text-2xl font-bold text-amber-600 dark:text-amber-400">
                {resumo.indicadores.documentosAssinatura}
              </p>
              <p className="text-[10px] text-muted-foreground">Contratos e docs clínicos</p>
            </CardContent>
          </Card>
          <Card className="border-emerald-500/35">
            <CardContent className="p-3">
              <p className="text-[11px] text-muted-foreground">Clínicas & Retornos</p>
              <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                {resumo.indicadores.clinicas}
              </p>
              <p className="text-[10px] text-muted-foreground">
                {resumo.indicadores.retornos} retorno(s) • {resumo.indicadores.atendimentosAtencao} atenção
              </p>
            </CardContent>
          </Card>
          <Card className="border-teal-500/35">
            <CardContent className="p-3">
              <p className="text-[11px] text-muted-foreground">Comercial & Financeiro</p>
              <p className="text-2xl font-bold text-foreground">
                {resumo.indicadores.comerciais + resumo.indicadores.financeiras}
              </p>
              <p className="text-[10px] text-muted-foreground">
                {resumo.indicadores.comerciais} comerc. • {resumo.indicadores.financeiras} financ.
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Barra de Filtros */}
        <div className="rounded-xl border bg-card p-3 space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar paciente, documento ou motivo..."
                className="pl-8 h-9 text-xs"
              />
            </div>

            <Select value={categoria} onValueChange={(v) => setCategoria(v as any)}>
              <SelectTrigger className="h-9 text-xs">
                <SelectValue placeholder="Categoria" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas" className="text-xs">Todas as categorias ({resumo.indicadores.totalAtivas})</SelectItem>
                <SelectItem value="comercial" className="text-xs">Comercial ({resumo.indicadores.comerciais})</SelectItem>
                <SelectItem value="clinica" className="text-xs">Clínica ({resumo.indicadores.clinicas})</SelectItem>
                <SelectItem value="financeira" className="text-xs">Financeira ({resumo.indicadores.financeiras})</SelectItem>
              </SelectContent>
            </Select>

            <Select value={prioridade} onValueChange={(v) => setPrioridade(v as any)}>
              <SelectTrigger className="h-9 text-xs">
                <SelectValue placeholder="Prioridade" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas" className="text-xs">Todas as prioridades</SelectItem>
                <SelectItem value="alta" className="text-xs">Alta prioridade</SelectItem>
                <SelectItem value="media" className="text-xs">Média prioridade</SelectItem>
                <SelectItem value="baixa" className="text-xs">Baixa prioridade</SelectItem>
              </SelectContent>
            </Select>

            <Select value={filtroResponsavel} onValueChange={setFiltroResponsavel}>
              <SelectTrigger className="h-9 text-xs">
                <SelectValue placeholder="Responsável" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos" className="text-xs">Todos os responsáveis</SelectItem>
                {responsaveisDisponiveis.map((r) => (
                  <SelectItem key={r} value={r} className="text-xs">
                    {r}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>Exibindo {filtradas.length} pendência(s)</span>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={mostrarAdiadas}
                onChange={(e) => setMostrarAdiadas(e.target.checked)}
                className="accent-primary"
              />
              <span>Mostrar adiadas ({resumo.indicadores.adiadas})</span>
            </label>
          </div>
        </div>

        {/* Lista de Pendências */}
        <div className="space-y-2.5" data-testid="lista-pendencias-v480">
          {filtradas.length === 0 ? (
            <Card className="border-dashed">
              <CardContent className="py-10 text-center space-y-2">
                <CheckCircle2 className="h-8 w-8 mx-auto text-emerald-500" />
                <p className="text-sm font-semibold">Nenhuma pendência ativa com esses filtros</p>
              </CardContent>
            </Card>
          ) : (
            filtradas.slice(0, 60).map((p) => {
              const pr = PRIO_BADGE[p.prioridade];
              const CatIcon = CAT_BADGE[p.categoria].icon;
              return (
                <Card key={p.chave} className={`border-border/80 ${p.adiadaAtiva ? 'opacity-65' : ''}`}>
                  <CardContent className="p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge className={`text-[10px] border ${pr.cls}`}>{pr.label}</Badge>
                        <Badge variant="outline" className="text-[10px] gap-1">
                          <CatIcon className="h-3 w-3" />
                          {CAT_BADGE[p.categoria].label}
                        </Badge>
                        {p.atrasada && (
                          <Badge variant="destructive" className="text-[10px]">
                            Atrasada
                          </Badge>
                        )}
                        {p.adiadaAtiva && (
                          <Badge variant="secondary" className="text-[10px]">
                            Adiada até {p.gestao?.adiadoAte}
                          </Badge>
                        )}
                        {p.gestao?.responsavel && (
                          <Badge variant="secondary" className="text-[10px]">
                            Resp.: {p.gestao.responsavel}
                          </Badge>
                        )}
                      </div>
                      <p className="text-sm font-bold text-foreground">
                        {p.pacienteNome ? `${p.pacienteNome} — ` : ''}
                        {p.titulo}
                      </p>
                      <p className="text-xs text-muted-foreground">{p.descricao}</p>
                      {p.gestao?.justificativaAdiamento && (
                        <p className="text-[11px] text-amber-700 dark:text-amber-300">
                          Justificativa: {p.gestao.justificativaAdiamento}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => abrirGestao(p)}
                        className="h-8 text-xs gap-1"
                      >
                        <Clock className="h-3.5 w-3.5" />
                        Gerir / Adiar
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => handleVerificarResolucao(p)}
                        className="h-8 text-xs gap-1"
                        title="Reverificar se a causa raiz já foi resolvida"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        Reverificar
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => navigate(p.linkDestino)}
                        className="h-8 text-xs font-semibold gap-1"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Resolver no registro
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })
          )}
        </div>
      </div>

      {/* Modal de Gestão / Adiamento com Justificativa e Histórico */}
      <Dialog open={Boolean(pendenciaEditando)} onOpenChange={(o) => !o && setPendenciaEditando(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base">Gerir Pendência</DialogTitle>
            <DialogDescription className="text-xs">
              {pendenciaEditando?.pacienteNome ? `${pendenciaEditando.pacienteNome} — ` : ''}
              {pendenciaEditando?.titulo}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="font-semibold">Prioridade</label>
                <Select value={formPrio} onValueChange={(v) => setFormPrio(v as PrioridadePendencia)}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="alta">Alta</SelectItem>
                    <SelectItem value="media">Média</SelectItem>
                    <SelectItem value="baixa">Baixa</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="font-semibold">Responsável</label>
                <Input
                  value={formResp}
                  onChange={(e) => setFormResp(e.target.value)}
                  placeholder="Ex.: Recepção / Dra. Rosângela"
                  className="h-9 text-xs"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="font-semibold">Prazo interno</label>
                <Input type="date" value={formPrazo} onChange={(e) => setFormPrazo(e.target.value)} className="h-9 text-xs" />
              </div>
              <div className="space-y-1">
                <label className="font-semibold">Adiar até (opcional)</label>
                <Input type="date" value={formAdiadoAte} onChange={(e) => setFormAdiadoAte(e.target.value)} className="h-9 text-xs" />
              </div>
            </div>
            <div className="space-y-1">
              <label className="font-semibold">Justificativa / observação</label>
              <Textarea
                rows={2}
                value={formJustificativa}
                onChange={(e) => setFormJustificativa(e.target.value)}
                placeholder="Obrigatório ao adiar a pendência."
                className="text-xs"
              />
            </div>
            {pendenciaEditando?.gestao?.historico && pendenciaEditando.gestao.historico.length > 0 && (
              <div className="rounded-lg border bg-muted/30 p-2 space-y-1 max-h-28 overflow-y-auto">
                <p className="font-semibold text-[11px]">Histórico de ações:</p>
                {pendenciaEditando.gestao.historico.map((h, i) => (
                  <p key={i} className="text-[10px] text-muted-foreground">
                    • {h.dataHora.slice(0, 10)} — {h.acao} ({h.autor}){h.detalhe ? `: ${h.detalhe}` : ''}
                  </p>
                ))}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setPendenciaEditando(null)} className="h-9 text-xs">
              Cancelar
            </Button>
            <Button type="button" onClick={salvarGestao} disabled={salvandoGestao} className="h-9 text-xs font-semibold">
              {salvandoGestao ? 'Salvando...' : 'Salvar gestão'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Layout>
  );
};

export default CentralPendencias;
