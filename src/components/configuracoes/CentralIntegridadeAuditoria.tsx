import { hojeIsoMaceio } from '@/utils/dateMaceio';
import React, { useMemo, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  ShieldCheck,
  ShieldAlert,
  Play,
  Loader2,
  Filter,
  Download,
  Eye,
  AlertTriangle,
  FileText,
  Receipt,
  FileSignature,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Lock,
  FlaskConical,
  Landmark,
  Info,
  CheckCircle2,
} from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';
import { useUserRoles } from '@/hooks/useUserRoles';
import { formatMoney } from '@/utils/exportCsv';
import { toast } from 'sonner';
import {
  executarAuditoriaIntegridadeSomenteLeitura,
  simularRegularizacaoOcorrencia,
  gerarRelatorioTecnicoSanitizado,
  LABELS_CATEGORIA_INTEGRIDADE,
  LABELS_ESTADO_CLASSIFICACAO,
  type CategoriaIntegridade,
  type EstadoClassificacaoIntegridade,
  type GravidadeIntegridade,
  type OcorrenciaIntegridade,
  type ResultadoAuditoriaIntegridade,
} from '@/utils/integridadeAuditoriaEngine';

const PAGE_SIZE = 10;

const CATEGORIAS_ORDEM: CategoriaIntegridade[] = [
  'orcamentos_inconsistentes',
  'contratos_sem_vinculo',
  'contratos_nao_localizados',
  'possiveis_duplicidades_financeiras',
  'receitas_sem_aprovacao',
  'divergencias_valores',
  'documentos_sem_arquivo',
  'parcelas_sem_obrigacao',
  'assinaturas_incompletas',
  'registros_legados',
];

const ESTADOS_ORDEM: EstadoClassificacaoIntegridade[] = [
  'pendente_analise',
  'suspeita_inconsistencia',
  'inconsistencia_confirmada',
  'registro_legado_valido',
  'divergencia_justificada',
  'regularizacao_planejada',
  'regularizado',
];

const GRAVIDADE_STYLE: Record<GravidadeIntegridade, { label: string; cls: string }> = {
  critica: { label: 'Crítica', cls: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30' },
  alta: { label: 'Alta', cls: 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30' },
  media: { label: 'Média', cls: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30' },
  informativa: { label: 'Informativa', cls: 'bg-muted text-muted-foreground border-border' },
};

const ESTADO_BADGE_STYLE: Record<EstadoClassificacaoIntegridade, string> = {
  pendente_analise: 'bg-muted text-muted-foreground border-border',
  suspeita_inconsistencia: 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30',
  inconsistencia_confirmada: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
  registro_legado_valido: 'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 border-indigo-500/30',
  divergencia_justificada: 'bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/30',
  regularizacao_planejada: 'bg-purple-500/12 text-purple-700 dark:text-purple-300 border-purple-500/30',
  regularizado: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
};

async function fetchPaginatedSelect(
  table: string,
  columns: string,
  clinicaId: string,
  extraEq?: { col: string; val: string }
): Promise<any[]> {
  const rows: any[] = [];
  const step = 500;
  let from = 0;
  while (from < 5000) {
    let q = (supabase as any)
      .from(table)
      .select(columns)
      .eq('user_id', clinicaId)
      .range(from, from + step - 1);
    if (extraEq) {
      q = q.eq(extraEq.col, extraEq.val);
    }
    const { data, error } = await q;
    if (error) {
      console.warn(`[CentralIntegridade] Aviso na leitura de ${table}:`, error.message);
      break;
    }
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < step) break;
    from += step;
  }
  return rows;
}

export const CentralIntegridadeAuditoria: React.FC = () => {
  const { clinicaId } = useAuth();
  const { isAdmin, loading: loadingRole } = useUserRoles();

  const [executando, setExecutando] = useState(false);
  const [resultado, setResultado] = useState<ResultadoAuditoriaIntegridade | null>(null);
  const [verificarStorageMetadados, setVerificarStorageMetadados] = useState(true);

  // Filtros
  const [filtroPeriodo, setFiltroPeriodo] = useState<'todos' | '30d' | '90d' | 'ano'>('todos');
  const [filtroCategoria, setFiltroCategoria] = useState<'todas' | CategoriaIntegridade>('todas');
  const [filtroGravidade, setFiltroGravidade] = useState<'todas' | GravidadeIntegridade>('todas');
  const [filtroSituacao, setFiltroSituacao] = useState<'todas' | EstadoClassificacaoIntegridade>('todas');
  const [paginaAtual, setPaginaAtual] = useState(1);

  // Painéis recolhíveis para manter interface limpa e compacta
  const [mostrarResumoFinanceiro, setMostrarResumoFinanceiro] = useState(false);
  const [mostrarMarcoZero, setMostrarMarcoZero] = useState(false);

  // Triagem administrativa local (NÃO altera tabelas clínicas/financeiras do banco!)
  const storageKeyTriagem = clinicaId ? `integridade_triagem_v432_${clinicaId}` : 'integridade_triagem_v432';
  const [classificacoes, setClassificacoes] = useState<Record<string, EstadoClassificacaoIntegridade>>(() => {
    try {
      const raw = localStorage.getItem(storageKeyTriagem);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  // Modal de detalhe lado a lado + simulação
  const [ocorrenciaAberta, setOcorrenciaAberta] = useState<OcorrenciaIntegridade | null>(null);
  const [abaDetalhe, setAbaDetalhe] = useState<'analise' | 'simulacao'>('analise');

  const atualizarClassificacao = (ocId: string, novoEstado: EstadoClassificacaoIntegridade) => {
    setClassificacoes((prev) => {
      const next = { ...prev, [ocId]: novoEstado };
      try {
        localStorage.setItem(storageKeyTriagem, JSON.stringify(next));
      } catch {}
      return next;
    });
    toast.success(`Classificação de triagem atualizada para "${LABELS_ESTADO_CLASSIFICACAO[novoEstado]}" (somente leitura no banco).`);
  };

  const handleExecutarAuditoria = async () => {
    if (!clinicaId || !isAdmin) return;
    setExecutando(true);
    try {
      // Consultas paginadas com projeção estrita de colunas (preserva egress — ZERO download de PDFs!)
      const [orcamentos, documentos, transacoes] = await Promise.all([
        fetchPaginatedSelect(
          'orcamentos',
          'id, paciente_id, paciente_nome, titulo, status, total, desconto, itens, formas_pagamento, condicao_escolhida, contrato_id, contrato_token, versao, criado_em, atualizado_em, aprovado_em, assinatura_paciente, ocultar_valor_total',
          clinicaId
        ),
        fetchPaginatedSelect(
          'documentos_clinicos',
          'id, paciente_id, tipo, titulo, identificador, assinado_em, criado_em, valor_total, itens',
          clinicaId
        ),
        fetchPaginatedSelect(
          'transacoes',
          'id, orcamento_id, paciente_id, tipo, status, valor, valor_liquido, taxa_cartao_valor, taxa_cartao_percentual, metodo_pagamento, parcelas, data, vencimento, data_liquidacao, criado_em, descricao, categoria, conta_financeira_id, obrigacao_id',
          clinicaId
        ),
      ]);

      // Listagem leve de metadados do Storage (1 RPC única multitenant-safe com fallback — ZERO download de PDF)
      let storagePathsExistentes: Set<string> | null = null;
      if (verificarStorageMetadados) {
        try {
          const setPaths = new Set<string>();
          const { data: rpcPaths, error: rpcErr } = await (supabase as any).rpc(
            'listar_metadados_storage_contratos_clinica'
          );
          if (!rpcErr && Array.isArray(rpcPaths)) {
            for (const row of rpcPaths) {
              const objName = typeof row === 'string' ? row : row?.object_name;
              if (objName) setPaths.add(String(objName).toLowerCase());
            }
            storagePathsExistentes = setPaths;
          } else {
            // Fallback seguro caso a RPC otimizada ainda não exista no ambiente
            const { data: folders } = await supabase.storage
              .from('documentos-pacientes')
              .list('contratos', { limit: 200 });
            if (Array.isArray(folders)) {
              const subChecks = folders
                .filter((f) => f.id === null)
                .slice(0, 60)
                .map(async (folder) => {
                  const { data: sub } = await supabase.storage
                    .from('documentos-pacientes')
                    .list(`contratos/${folder.name}`, { limit: 20 });
                  for (const sf of sub || []) {
                    setPaths.add(`contratos/${folder.name}/${sf.name}`.toLowerCase());
                  }
                });
              await Promise.all(subChecks);
              for (const f of folders.filter((x) => x.id !== null)) {
                setPaths.add(`contratos/${f.name}`.toLowerCase());
              }
              storagePathsExistentes = setPaths;
            }
          }
        } catch (err) {
          console.warn('[CentralIntegridade] Listagem de metadados do Storage indisponível:', err);
        }
      }

      const res = executarAuditoriaIntegridadeSomenteLeitura({
        orcamentos,
        documentos,
        transacoes,
        storagePathsExistentes,
      });

      setResultado(res);
      setPaginaAtual(1);
      toast.success(
        `Auditoria somente leitura concluída: ${res.totalOcorrencias} ocorrência(s) mapeada(s) em ${res.totalOrcamentosAuditados} orçamento(s).`
      );
    } catch (err: any) {
      console.error('[CentralIntegridade] Erro na auditoria:', err);
      toast.error('Não foi possível concluir a auditoria somente leitura.');
    } finally {
      setExecutando(false);
    }
  };

  const handleExportarSanitizado = () => {
    if (!resultado) return;
    const payload = gerarRelatorioTecnicoSanitizado(resultado, classificacoes);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `auditoria_integridade_sanitizada_${hojeIsoMaceio()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Relatório técnico sanitizado exportado (sem dados pessoais ou clínicos).');
  };

  const ocorrenciasFiltradas = useMemo(() => {
    if (!resultado) return [];
    const agora = Date.now();
    const anoAtual = new Date().getFullYear();

    return resultado.ocorrencias.filter((oc) => {
      if (filtroCategoria !== 'todas' && oc.categoria !== filtroCategoria) return false;
      if (filtroGravidade !== 'todas' && oc.gravidade !== filtroGravidade) return false;
      const sitAtual = classificacoes[oc.id] || oc.estadoPadrao;
      if (filtroSituacao !== 'todas' && sitAtual !== filtroSituacao) return false;

      if (filtroPeriodo !== 'todos' && oc.dataReferencia) {
        const dt = new Date(`${oc.dataReferencia}T12:00:00`).getTime();
        if (!Number.isNaN(dt)) {
          const diffDias = (agora - dt) / (1000 * 60 * 60 * 24);
          if (filtroPeriodo === '30d' && diffDias > 30) return false;
          if (filtroPeriodo === '90d' && diffDias > 90) return false;
          if (filtroPeriodo === 'ano' && new Date(dt).getFullYear() !== anoAtual) return false;
        }
      }
      return true;
    });
  }, [resultado, filtroCategoria, filtroGravidade, filtroSituacao, filtroPeriodo, classificacoes]);

  const totalPaginas = Math.max(1, Math.ceil(ocorrenciasFiltradas.length / PAGE_SIZE));
  const paginaSegura = Math.min(paginaAtual, totalPaginas);
  const ocorrenciasPaginadas = useMemo(() => {
    const start = (paginaSegura - 1) * PAGE_SIZE;
    return ocorrenciasFiltradas.slice(start, start + PAGE_SIZE);
  }, [ocorrenciasFiltradas, paginaSegura]);

  const simulacaoAtual = useMemo(
    () => (ocorrenciaAberta ? simularRegularizacaoOcorrencia(ocorrenciaAberta) : null),
    [ocorrenciaAberta]
  );

  if (loadingRole) {
    return (
      <Card>
        <CardContent className="py-10 flex items-center justify-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Verificando permissões administrativas...
        </CardContent>
      </Card>
    );
  }

  if (!isAdmin) {
    return (
      <Card data-testid="integridade-acesso-restrito" className="border-rose-500/30 bg-rose-500/5">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base text-rose-700 dark:text-rose-300">
            <Lock className="h-4 w-4" />
            Acesso Restrito à Administração
          </CardTitle>
          <CardDescription className="text-xs">
            A Central de Integridade e Auditoria é exclusiva para usuários administrativos autorizados da clínica.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <div className="space-y-4" data-testid="central-integridade-auditoria">
      {/* Cabeçalho e Controle Sob Demanda (Somente Leitura) */}
      <Card className="border-primary/25">
        <CardHeader className="p-4 sm:p-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <ShieldCheck className="h-5 w-5 text-primary shrink-0" />
                <CardTitle className="text-base sm:text-lg font-bold">
                  Central de Integridade e Auditoria
                </CardTitle>
                <Badge
                  data-testid="badge-modo-somente-leitura"
                  className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-[10px] font-semibold"
                >
                  Somente Leitura
                </Badge>
              </div>
              <CardDescription className="text-xs leading-relaxed">
                Diagnóstico sob demanda de orçamentos, contratos, assinaturas, Storage e lançamentos financeiros.
                Nenhuma alteração, exclusão ou emissão retroativa é executada automaticamente.
              </CardDescription>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {resultado && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid="btn-exportar-relatorio-sanitizado"
                  onClick={handleExportarSanitizado}
                  className="h-10 sm:h-9 text-xs gap-1.5"
                >
                  <Download className="h-3.5 w-3.5" />
                  Exportar sanitizado
                </Button>
              )}

              <Button
                type="button"
                size="sm"
                data-testid="btn-executar-auditoria-integridade"
                disabled={executando}
                onClick={handleExecutarAuditoria}
                className="h-10 sm:h-9 text-xs font-semibold gap-1.5"
              >
                {executando ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
                {executando ? 'Auditando...' : resultado ? 'Atualizar auditoria' : 'Executar auditoria (somente leitura)'}
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/50 text-[11px] text-muted-foreground">
            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={verificarStorageMetadados}
                onChange={(e) => setVerificarStorageMetadados(e.target.checked)}
                className="h-4 w-4 rounded border-input accent-primary"
              />
              <span>Conferir metadados de PDFs no Storage (sem baixar arquivos)</span>
            </label>

            {resultado && (
              <span className="text-[11px] font-medium">
                Última leitura: {new Date(resultado.executadoEm).toLocaleString('pt-BR')} ·{' '}
                {resultado.totalOrcamentosAuditados} orç. · {resultado.totalContratosAuditados} ctr. ·{' '}
                {resultado.totalTransacoesAuditadas} lanç.
              </span>
            )}
          </div>
        </CardHeader>
      </Card>

      {/* Estado inicial (zero consultas pesadas automáticas ao abrir a tela!) */}
      {!resultado && !executando && (
        <Card data-testid="integridade-estado-inicial" className="border-dashed">
          <CardContent className="py-10 px-4 text-center space-y-2.5">
            <ShieldAlert className="h-8 w-8 text-primary/70 mx-auto" />
            <p className="text-sm font-semibold text-foreground">
              Auditoria sob demanda pronta para execução segura
            </p>
            <p className="text-xs text-muted-foreground max-w-lg mx-auto">
              Para preservar o desempenho e a cota do Supabase, nenhuma varredura é disparada automaticamente ao abrir
              esta tela. Clique em <strong>Executar auditoria (somente leitura)</strong> quando desejar inspecionar a base.
            </p>
          </CardContent>
        </Card>
      )}

      {/* Resultados da Auditoria */}
      {resultado && (
        <>
          {/* 10 Indicadores de Integridade (clicáveis como filtro rápido) */}
          <div
            data-testid="kpis-integridade-grid"
            className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5"
          >
            {CATEGORIAS_ORDEM.map((cat) => {
              const qtd = resultado.contadoresPorCategoria[cat];
              const ativo = filtroCategoria === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  data-testid={`kpi-cat-${cat}`}
                  onClick={() => {
                    setFiltroCategoria(ativo ? 'todas' : cat);
                    setPaginaAtual(1);
                  }}
                  className={`text-left rounded-xl border p-3 transition-all cursor-pointer ${
                    ativo
                      ? 'border-primary bg-primary/10 ring-1 ring-primary'
                      : qtd > 0
                        ? 'border-border bg-card hover:border-primary/40'
                        : 'border-border/60 bg-muted/20 hover:border-border'
                  }`}
                >
                  <span className="text-[10.5px] font-medium text-muted-foreground line-clamp-2 min-h-[28px] block leading-tight">
                    {LABELS_CATEGORIA_INTEGRIDADE[cat]}
                  </span>
                  <span
                    className={`text-xl font-black tabular-nums block mt-1 ${
                      qtd > 0 ? 'text-foreground' : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {qtd}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Seção recolhível: Impacto Financeiro Detalhado (Sem Dupla Contagem) */}
          <Card>
            <button
              type="button"
              data-testid="btn-toggle-financeiro-integridade"
              onClick={() => setMostrarResumoFinanceiro((v) => !v)}
              className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-muted/30 transition-colors"
            >
              <div className="flex items-center gap-2 min-w-0">
                <Receipt className="h-4 w-4 text-primary shrink-0" />
                <div className="min-w-0">
                  <span className="text-xs sm:text-sm font-bold text-foreground block">
                    Resumo Financeiro Potencial (Sem Dupla Contagem)
                  </span>
                  <span className="text-[11px] text-muted-foreground block truncate">
                    Suspeitas: {formatMoney(resultado.resumoFinanceiro.valorTransacoesSuspeitasUnicas)} · Impacto
                    potencial DRE/Caixa: {formatMoney(resultado.resumoFinanceiro.impactoPotencialDRE)}
                  </span>
                </div>
              </div>
              {mostrarResumoFinanceiro ? (
                <ChevronUp className="h-4 w-4 text-muted-foreground shrink-0" />
              ) : (
                <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
              )}
            </button>

            {mostrarResumoFinanceiro && (
              <CardContent
                data-testid="painel-financeiro-integridade"
                className="pt-0 px-4 pb-4 space-y-3 border-t border-border/50"
              >
                <p className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-lg p-2.5 mt-3">
                  Valores abaixo representam <strong>ocorrências suspeitas ou potenciais</strong> para investigação humana
                  — não devem ser interpretados como prejuízo confirmado. Interseções entre duplicidades e receitas sem
                  aprovação ({formatMoney(resultado.resumoFinanceiro.intersecaoDuplicidadeESemAprovacao)}) já foram
                  descontadas para evitar dupla contagem.
                </p>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                  <div className="p-2.5 rounded-lg border bg-muted/20">
                    <span className="text-[10px] text-muted-foreground block">Nominal dos orçamentos</span>
                    <strong className="text-sm font-bold tabular-nums">
                      {formatMoney(resultado.resumoFinanceiro.valorNominalOrcamentosEnvolvidos)}
                    </strong>
                  </div>
                  <div className="p-2.5 rounded-lg border bg-muted/20">
                    <span className="text-[10px] text-muted-foreground block">Transações suspeitas</span>
                    <strong className="text-sm font-bold tabular-nums text-amber-600 dark:text-amber-400">
                      {formatMoney(resultado.resumoFinanceiro.valorTransacoesSuspeitasUnicas)}
                    </strong>
                  </div>
                  <div className="p-2.5 rounded-lg border bg-muted/20">
                    <span className="text-[10px] text-muted-foreground block">Recebido nos envolvidos</span>
                    <strong className="text-sm font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                      {formatMoney(resultado.resumoFinanceiro.valorTransacoesEfetivamenteRecebidas)}
                    </strong>
                  </div>
                  <div className="p-2.5 rounded-lg border bg-muted/20">
                    <span className="text-[10px] text-muted-foreground block">Parcelas pendentes</span>
                    <strong className="text-sm font-bold tabular-nums">
                      {formatMoney(resultado.resumoFinanceiro.valorParcelasPendentes)}
                    </strong>
                  </div>
                  <div className="p-2.5 rounded-lg border bg-muted/20">
                    <span className="text-[10px] text-muted-foreground block">Possíveis receitas duplicadas</span>
                    <strong className="text-sm font-bold tabular-nums text-rose-600 dark:text-rose-400">
                      {formatMoney(resultado.resumoFinanceiro.possiveisReceitasDuplicadasTotal)}
                    </strong>
                  </div>
                  <div className="p-2.5 rounded-lg border bg-muted/20">
                    <span className="text-[10px] text-muted-foreground block">Possíveis taxas duplicadas</span>
                    <strong className="text-sm font-bold tabular-nums text-amber-600 dark:text-amber-400">
                      {formatMoney(resultado.resumoFinanceiro.possiveisTaxasDuplicadasValor)} (
                      {resultado.resumoFinanceiro.possiveisTaxasDuplicadasQtd})
                    </strong>
                  </div>
                  <div className="p-2.5 rounded-lg border bg-muted/20">
                    <span className="text-[10px] text-muted-foreground block">Impacto potencial Contas a Receber</span>
                    <strong className="text-sm font-bold tabular-nums">
                      {formatMoney(resultado.resumoFinanceiro.impactoPotencialContasAReceber)}
                    </strong>
                  </div>
                  <div className="p-2.5 rounded-lg border bg-muted/20">
                    <span className="text-[10px] text-muted-foreground block">Impacto potencial DRE / Caixa</span>
                    <strong className="text-sm font-bold tabular-nums text-rose-600 dark:text-rose-400">
                      {formatMoney(resultado.resumoFinanceiro.impactoPotencialDRE)}
                    </strong>
                  </div>
                </div>
              </CardContent>
            )}
          </Card>

          {/* Seção recolhível: Prontidão para Marco Zero Financeiro (Seção 11 — Sem ativação) */}
          <Card>
            <button
              type="button"
              data-testid="btn-toggle-marco-zero-prontidao"
              onClick={() => setMostrarMarcoZero((v) => !v)}
              className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-muted/30 transition-colors"
            >
              <div className="flex items-center gap-2 min-w-0">
                <Landmark className="h-4 w-4 text-indigo-500 shrink-0" />
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs sm:text-sm font-bold text-foreground">
                      Preparação para Marco Zero Financeiro
                    </span>
                    <Badge variant="outline" className="text-[10px]">
                      Marco Zero inativo
                    </Badge>
                  </div>
                  <span className="text-[11px] text-muted-foreground block truncate">
                    Preserva integralmente histórico financeiro, contratos, assinaturas e contas a receber/pagar.
                  </span>
                </div>
              </div>
              {mostrarMarcoZero ? (
                <ChevronUp className="h-4 w-4 text-muted-foreground shrink-0" />
              ) : (
                <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
              )}
            </button>

            {mostrarMarcoZero && (
              <CardContent
                data-testid="painel-marco-zero-prontidao"
                className="pt-3 px-4 pb-4 space-y-3 border-t border-border/50 text-xs"
              >
                <p className="text-muted-foreground leading-relaxed">
                  Quando autorizado no futuro, o Marco Zero estabelecerá o saldo bancário inicial a partir da data de
                  corte <strong>sem apagar, ocultar ou alterar artificialmente</strong> nenhuma inconsistência ou
                  registro histórico listado abaixo:
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <div className="p-2.5 rounded-lg border bg-muted/20">
                    <span className="text-[10px] text-muted-foreground block">Recebimentos históricos preservados</span>
                    <strong>
                      {resultado.prontidaoMarcoZero.itensPreservarHistorico.recebimentosAnterioresQtd} ·{' '}
                      {formatMoney(resultado.prontidaoMarcoZero.itensPreservarHistorico.recebimentosAnterioresValor)}
                    </strong>
                  </div>
                  <div className="p-2.5 rounded-lg border bg-muted/20">
                    <span className="text-[10px] text-muted-foreground block">Contas a receber pendentes</span>
                    <strong>
                      {resultado.prontidaoMarcoZero.itensPreservarHistorico.contasAReceberPendentesQtd} ·{' '}
                      {formatMoney(resultado.prontidaoMarcoZero.itensPreservarHistorico.contasAReceberPendentesValor)}
                    </strong>
                  </div>
                  <div className="p-2.5 rounded-lg border bg-muted/20">
                    <span className="text-[10px] text-muted-foreground block">Contas a pagar pendentes</span>
                    <strong>
                      {resultado.prontidaoMarcoZero.itensPreservarHistorico.contasAPagarPendentesQtd} ·{' '}
                      {formatMoney(resultado.prontidaoMarcoZero.itensPreservarHistorico.contasAPagarPendentesValor)}
                    </strong>
                  </div>
                  <div className="p-2.5 rounded-lg border bg-muted/20">
                    <span className="text-[10px] text-muted-foreground block">Contratos preservados</span>
                    <strong>
                      {resultado.prontidaoMarcoZero.itensPreservarHistorico.contratosTotal} ({resultado.prontidaoMarcoZero.itensPreservarHistorico.contratosAssinados} assinado(s))
                    </strong>
                  </div>
                  <div className="p-2.5 rounded-lg border bg-muted/20">
                    <span className="text-[10px] text-muted-foreground block">Documentos clínicos preservados</span>
                    <strong>{resultado.prontidaoMarcoZero.itensPreservarHistorico.documentosClinicosTotal}</strong>
                  </div>
                  <div className="p-2.5 rounded-lg border bg-muted/20">
                    <span className="text-[10px] text-muted-foreground block">Assinaturas incompletas mapeadas</span>
                    <strong>{resultado.prontidaoMarcoZero.itensPreservarHistorico.assinaturasIncompletas}</strong>
                  </div>
                </div>
                <ul className="space-y-1 text-[11px] text-muted-foreground list-disc pl-4">
                  {resultado.prontidaoMarcoZero.alertasPreMarcoZero.map((alerta, idx) => (
                    <li key={idx}>{alerta}</li>
                  ))}
                </ul>
              </CardContent>
            )}
          </Card>

          {/* Filtros + Lista Paginada de Ocorrências */}
          <Card>
            <CardHeader className="p-4 pb-3 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <CardTitle className="text-sm sm:text-base font-bold flex items-center gap-2">
                  <Filter className="h-4 w-4 text-primary" />
                  Ocorrências Auditadas ({ocorrenciasFiltradas.length})
                </CardTitle>
                {(filtroCategoria !== 'todas' ||
                  filtroGravidade !== 'todas' ||
                  filtroSituacao !== 'todas' ||
                  filtroPeriodo !== 'todos') && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setFiltroCategoria('todas');
                      setFiltroGravidade('todas');
                      setFiltroSituacao('todas');
                      setFiltroPeriodo('todos');
                      setPaginaAtual(1);
                    }}
                    className="h-8 text-xs text-primary"
                  >
                    Limpar filtros
                  </Button>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <select
                  aria-label="Filtrar por período"
                  data-testid="filtro-integridade-periodo"
                  value={filtroPeriodo}
                  onChange={(e) => {
                    setFiltroPeriodo(e.target.value as any);
                    setPaginaAtual(1);
                  }}
                  className="h-10 sm:h-9 rounded-lg border border-input bg-background px-2.5 text-xs font-medium"
                >
                  <option value="todos">Período: Todos</option>
                  <option value="30d">Últimos 30 dias</option>
                  <option value="90d">Últimos 90 dias</option>
                  <option value="ano">Ano atual</option>
                </select>

                <select
                  aria-label="Filtrar por categoria"
                  data-testid="filtro-integridade-categoria"
                  value={filtroCategoria}
                  onChange={(e) => {
                    setFiltroCategoria(e.target.value as any);
                    setPaginaAtual(1);
                  }}
                  className="h-10 sm:h-9 rounded-lg border border-input bg-background px-2.5 text-xs font-medium"
                >
                  <option value="todas">Categoria: Todas</option>
                  {CATEGORIAS_ORDEM.map((cat) => (
                    <option key={cat} value={cat}>
                      {LABELS_CATEGORIA_INTEGRIDADE[cat]} ({resultado.contadoresPorCategoria[cat]})
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filtrar por gravidade"
                  data-testid="filtro-integridade-gravidade"
                  value={filtroGravidade}
                  onChange={(e) => {
                    setFiltroGravidade(e.target.value as any);
                    setPaginaAtual(1);
                  }}
                  className="h-10 sm:h-9 rounded-lg border border-input bg-background px-2.5 text-xs font-medium"
                >
                  <option value="todas">Gravidade: Todas</option>
                  <option value="critica">Crítica</option>
                  <option value="alta">Alta</option>
                  <option value="media">Média</option>
                  <option value="informativa">Informativa</option>
                </select>

                <select
                  aria-label="Filtrar por situação"
                  data-testid="filtro-integridade-situacao"
                  value={filtroSituacao}
                  onChange={(e) => {
                    setFiltroSituacao(e.target.value as any);
                    setPaginaAtual(1);
                  }}
                  className="h-10 sm:h-9 rounded-lg border border-input bg-background px-2.5 text-xs font-medium"
                >
                  <option value="todas">Situação: Todas</option>
                  {ESTADOS_ORDEM.map((st) => (
                    <option key={st} value={st}>
                      {LABELS_ESTADO_CLASSIFICACAO[st]}
                    </option>
                  ))}
                </select>
              </div>
            </CardHeader>

            <CardContent className="p-4 pt-0 space-y-2.5">
              {ocorrenciasPaginadas.length === 0 ? (
                <div className="py-8 text-center text-xs text-muted-foreground space-y-1">
                  <CheckCircle2 className="h-6 w-6 text-emerald-500 mx-auto" />
                  <p>Nenhuma ocorrência encontrada para os filtros selecionados.</p>
                </div>
              ) : (
                ocorrenciasPaginadas.map((oc) => {
                  const situacaoAtual = classificacoes[oc.id] || oc.estadoPadrao;
                  const grav = GRAVIDADE_STYLE[oc.gravidade];
                  return (
                    <div
                      key={oc.id}
                      data-testid="card-ocorrencia-integridade"
                      className="rounded-xl border border-border/80 bg-card p-3 sm:p-3.5 space-y-2"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge className={`text-[10px] border font-semibold ${grav.cls}`}>
                              {grav.label}
                            </Badge>
                            <Badge variant="outline" className="text-[10px]">
                              {LABELS_CATEGORIA_INTEGRIDADE[oc.categoria]}
                            </Badge>
                            <Badge className={`text-[10px] border ${ESTADO_BADGE_STYLE[situacaoAtual]}`}>
                              {LABELS_ESTADO_CLASSIFICACAO[situacaoAtual]}
                            </Badge>
                          </div>
                          <p className="text-xs sm:text-sm font-bold text-foreground leading-snug">
                            {oc.titulo}
                          </p>
                          <p className="text-xs text-muted-foreground leading-relaxed">{oc.resumo}</p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-between sm:justify-end pt-1 sm:pt-0 border-t sm:border-0 border-border/40">
                          <div className="text-left sm:text-right text-[11px] text-muted-foreground">
                            <span className="font-mono">{oc.pacienteCodigoAnonimo}</span>
                            {oc.dataReferencia && <span> · {oc.dataReferencia}</span>}
                            {oc.valorNominalEnvolvido > 0 && (
                              <strong className="block text-foreground tabular-nums">
                                {formatMoney(oc.valorNominalEnvolvido)}
                              </strong>
                            )}
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            data-testid="btn-analisar-ocorrencia"
                            onClick={() => {
                              setOcorrenciaAberta(oc);
                              setAbaDetalhe('analise');
                            }}
                            className="h-9 sm:h-8 text-xs font-semibold gap-1.5"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Analisar
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}

              {/* Paginação */}
              {totalPaginas > 1 && (
                <div className="flex items-center justify-between pt-2 border-t border-border/50 text-xs">
                  <span className="text-muted-foreground">
                    Página {paginaSegura} de {totalPaginas}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={paginaSegura <= 1}
                      onClick={() => setPaginaAtual((p) => Math.max(1, p - 1))}
                      className="h-9 sm:h-8 px-2.5 text-xs gap-1"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      Anterior
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={paginaSegura >= totalPaginas}
                      onClick={() => setPaginaAtual((p) => Math.min(totalPaginas, p + 1))}
                      className="h-9 sm:h-8 px-2.5 text-xs gap-1"
                    >
                      Próxima
                      <ChevronRight className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}

      {/* Modal de Análise Lado a Lado + Classificação (7 estados) + Simulação Somente Leitura */}
      <Dialog open={!!ocorrenciaAberta} onOpenChange={(open) => !open && setOcorrenciaAberta(null)}>
        <DialogContent
          mobileFullScreen
          data-testid="modal-detalhe-integridade"
          className="sm:max-w-4xl p-0 gap-0 overflow-hidden"
        >
          {ocorrenciaAberta && simulacaoAtual && (
            <>
              <DialogHeader className="px-4 sm:px-5 py-3 border-b border-border/70 shrink-0 text-left pr-12 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge className={`text-[10px] border ${GRAVIDADE_STYLE[ocorrenciaAberta.gravidade].cls}`}>
                    {GRAVIDADE_STYLE[ocorrenciaAberta.gravidade].label}
                  </Badge>
                  <Badge variant="outline" className="text-[10px]">
                    {LABELS_CATEGORIA_INTEGRIDADE[ocorrenciaAberta.categoria]}
                  </Badge>
                  <span className="text-[11px] font-mono text-muted-foreground">
                    {ocorrenciaAberta.pacienteCodigoAnonimo}
                  </span>
                </div>
                <DialogTitle className="text-sm sm:text-base font-bold leading-snug">
                  {ocorrenciaAberta.titulo}
                </DialogTitle>
              </DialogHeader>

              {/* Abas Análise vs Simulação */}
              <div className="px-4 sm:px-5 py-2 border-b border-border/60 bg-muted/20 shrink-0 grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  data-testid="tab-analise-lado-a-lado"
                  onClick={() => setAbaDetalhe('analise')}
                  className={`min-h-[38px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                    abaDetalhe === 'analise'
                      ? 'bg-background text-foreground shadow-xs border border-border'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Eye className="h-3.5 w-3.5" />
                  Análise lado a lado
                </button>
                <button
                  type="button"
                  data-testid="tab-simulacao-regularizacao"
                  onClick={() => setAbaDetalhe('simulacao')}
                  className={`min-h-[38px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                    abaDetalhe === 'simulacao'
                      ? 'bg-background text-foreground shadow-xs border border-border'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <FlaskConical className="h-3.5 w-3.5 text-primary" />
                  Simular regularização
                </button>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4">
                {abaDetalhe === 'analise' ? (
                  <>
                    {/* Classificação da ocorrência (7 estados) */}
                    <div className="rounded-xl border border-border bg-muted/20 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="space-y-0.5">
                        <span className="text-xs font-bold text-foreground block">
                          Classificação de triagem administrativa
                        </span>
                        <span className="text-[11px] text-muted-foreground block">
                          Salva apenas para triagem local; não modifica o registro oficial no banco.
                        </span>
                      </div>
                      <select
                        data-testid="select-classificacao-ocorrencia"
                        aria-label="Classificação da ocorrência"
                        value={classificacoes[ocorrenciaAberta.id] || ocorrenciaAberta.estadoPadrao}
                        onChange={(e) =>
                          atualizarClassificacao(
                            ocorrenciaAberta.id,
                            e.target.value as EstadoClassificacaoIntegridade
                          )
                        }
                        className="h-10 sm:h-9 rounded-lg border border-input bg-background px-2.5 text-xs font-semibold sm:min-w-[230px]"
                      >
                        {ESTADOS_ORDEM.map((st) => (
                          <option key={st} value={st}>
                            {LABELS_ESTADO_CLASSIFICACAO[st]}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Explicação técnica e recomendação */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 space-y-1">
                        <span className="font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                          <Info className="h-3.5 w-3.5 shrink-0" />
                          Explicação da inconsistência
                        </span>
                        <p className="text-foreground/90 leading-relaxed">
                          {ocorrenciaAberta.explicacaoTecnica}
                        </p>
                      </div>
                      <div className="rounded-xl border border-primary/25 bg-primary/5 p-3 space-y-1">
                        <span className="font-bold text-primary flex items-center gap-1.5">
                          <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                          Recomendação de investigação
                        </span>
                        <p className="text-foreground/90 leading-relaxed">
                          {ocorrenciaAberta.recomendacaoInvestigacao}
                        </p>
                      </div>
                    </div>

                    {/* Registros relacionados lado a lado */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                      {/* Coluna 1: Orçamento */}
                      <div className="rounded-xl border border-border p-3 space-y-2 bg-card">
                        <h4 className="font-bold flex items-center gap-1.5 text-foreground border-b border-border/60 pb-1.5">
                          <FileText className="h-3.5 w-3.5 text-primary" />
                          Orçamento
                        </h4>
                        {ocorrenciaAberta.registrosLadoALado.orcamento ? (
                          <div className="space-y-1 text-[11px]">
                            <p className="font-semibold text-foreground">
                              {ocorrenciaAberta.registrosLadoALado.orcamento.titulo}
                            </p>
                            <p className="text-muted-foreground">
                              ID: <code className="font-mono">{ocorrenciaAberta.registrosLadoALado.orcamento.idCurto}</code> · Status:{' '}
                              <strong>{ocorrenciaAberta.registrosLadoALado.orcamento.status}</strong>
                            </p>
                            <p className="text-muted-foreground">
                              Valor:{' '}
                              <strong className="text-foreground">
                                {formatMoney(ocorrenciaAberta.registrosLadoALado.orcamento.valor || 0)}
                              </strong>
                            </p>
                            <p className="text-muted-foreground">
                              Contrato ref.:{' '}
                              <code className="font-mono">
                                {String(ocorrenciaAberta.registrosLadoALado.orcamento.detalhes.contratoIdCol || 'nulo')}
                              </code>
                            </p>
                            <p className="text-muted-foreground">
                              Condição estruturada:{' '}
                              <strong>
                                {ocorrenciaAberta.registrosLadoALado.orcamento.detalhes.possuiCondicaoEstruturada
                                  ? 'Sim'
                                  : 'Ausente'}
                              </strong>
                            </p>
                          </div>
                        ) : (
                          <p className="text-[11px] text-muted-foreground">Sem orçamento vinculado.</p>
                        )}
                      </div>

                      {/* Coluna 2: Contratos */}
                      <div className="rounded-xl border border-border p-3 space-y-2 bg-card">
                        <h4 className="font-bold flex items-center gap-1.5 text-foreground border-b border-border/60 pb-1.5">
                          <FileSignature className="h-3.5 w-3.5 text-indigo-500" />
                          Contrato(s) ({ocorrenciaAberta.registrosLadoALado.contratos.length})
                        </h4>
                        {ocorrenciaAberta.registrosLadoALado.contratos.length === 0 ? (
                          <p className="text-[11px] text-muted-foreground">
                            Nenhum contrato localizado em documentos_clinicos.
                          </p>
                        ) : (
                          <ul className="space-y-2">
                            {ocorrenciaAberta.registrosLadoALado.contratos.map((c) => (
                              <li key={c.idCompleto} className="p-2 rounded-lg bg-muted/30 space-y-0.5 text-[11px]">
                                <p className="font-semibold text-foreground truncate">{c.titulo}</p>
                                <p className="text-muted-foreground">
                                  Doc: <code className="font-mono">{c.idCurto}</code> · {c.status}
                                </p>
                                <p className="text-muted-foreground">
                                  Dra.: {c.detalhes.assinaturaProfissional ? 'Assinado' : 'Pendente'} · Paciente:{' '}
                                  {c.detalhes.assinaturaPaciente ? 'Assinado' : 'Pendente'}
                                </p>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      {/* Coluna 3: Transações */}
                      <div className="rounded-xl border border-border p-3 space-y-2 bg-card">
                        <h4 className="font-bold flex items-center gap-1.5 text-foreground border-b border-border/60 pb-1.5">
                          <Receipt className="h-3.5 w-3.5 text-emerald-500" />
                          Lançamentos ({ocorrenciaAberta.registrosLadoALado.transacoes.length})
                        </h4>
                        {ocorrenciaAberta.registrosLadoALado.transacoes.length === 0 ? (
                          <p className="text-[11px] text-muted-foreground">
                            Nenhuma transação ativa vinculada a este orçamento.
                          </p>
                        ) : (
                          <ul className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                            {ocorrenciaAberta.registrosLadoALado.transacoes.map((t) => (
                              <li key={t.idCompleto} className="p-2 rounded-lg bg-muted/30 text-[11px] space-y-0.5">
                                <div className="flex items-center justify-between gap-1">
                                  <code className="font-mono text-[10px] text-muted-foreground">{t.idCurto}</code>
                                  <strong className="tabular-nums text-foreground">
                                    {formatMoney(t.valor || 0)}
                                  </strong>
                                </div>
                                <p className="text-muted-foreground truncate">{t.titulo}</p>
                                <p className="text-[10px] text-muted-foreground">
                                  {String(t.detalhes.tipo)} · {t.status} · {String(t.detalhes.metodo)} ·{' '}
                                  {t.dataRef || 'sem data'}
                                </p>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
                  </>
                ) : (
                  /* Aba 2: Simulação Somente Leitura (Seção 8) */
                  <div data-testid="painel-simulacao-regularizacao" className="space-y-3.5 text-xs">
                    <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 flex items-start gap-2.5">
                      <FlaskConical className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <div className="space-y-0.5">
                        <p className="font-bold text-emerald-800 dark:text-emerald-300">
                          Simulação estritamente somente leitura — nenhuma alteração foi executada
                        </p>
                        <p className="text-[11px] text-emerald-800/80 dark:text-emerald-200/80">
                          Esta visualização projeta o efeito de uma futura regularização manual. Qualquer execução real
                          exigirá autorização expressa, controle administrativo, justificativa e trilha de auditoria.
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="rounded-xl border p-3 space-y-1.5">
                        <h4 className="font-bold text-foreground">Situação atual</h4>
                        <ul className="list-disc pl-4 space-y-1 text-muted-foreground">
                          {simulacaoAtual.situacaoAtual.map((s, i) => (
                            <li key={i}>{s}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="rounded-xl border p-3 space-y-1.5">
                        <h4 className="font-bold text-foreground">Alteração proposta</h4>
                        <ul className="list-disc pl-4 space-y-1 text-muted-foreground">
                          {simulacaoAtual.alteracaoProposta.map((s, i) => (
                            <li key={i}>{s}</li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    {/* Impacto financeiro projetado */}
                    <div className="rounded-xl border p-3 space-y-2">
                      <h4 className="font-bold text-foreground">Impacto financeiro projetado</h4>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <div className="p-2 rounded-lg bg-muted/30">
                          <span className="text-[10px] text-muted-foreground block">Faturamento</span>
                          <strong className="tabular-nums">{formatMoney(simulacaoAtual.impactoFinanceiro.faturamentoComercial)}</strong>
                        </div>
                        <div className="p-2 rounded-lg bg-muted/30">
                          <span className="text-[10px] text-muted-foreground block">Contas a receber</span>
                          <strong className="tabular-nums">{formatMoney(simulacaoAtual.impactoFinanceiro.contasAReceber)}</strong>
                        </div>
                        <div className="p-2 rounded-lg bg-muted/30">
                          <span className="text-[10px] text-muted-foreground block">DRE</span>
                          <strong className="tabular-nums">{formatMoney(simulacaoAtual.impactoFinanceiro.dre)}</strong>
                        </div>
                        <div className="p-2 rounded-lg bg-muted/30">
                          <span className="text-[10px] text-muted-foreground block">Saldo caixa</span>
                          <strong className="tabular-nums">{formatMoney(simulacaoAtual.impactoFinanceiro.saldoCaixa)}</strong>
                        </div>
                      </div>
                      <p className="text-[11px] text-muted-foreground">{simulacaoAtual.impactoFinanceiro.observacao}</p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="rounded-xl border p-3 space-y-1.5">
                        <h4 className="font-bold text-foreground">Dependências e pré-requisitos</h4>
                        <ul className="list-disc pl-4 space-y-1 text-muted-foreground">
                          {simulacaoAtual.dependencias.map((d, i) => (
                            <li key={i}>{d}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 space-y-1.5">
                        <h4 className="font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          Riscos mapeados
                        </h4>
                        <ul className="list-disc pl-4 space-y-1 text-foreground/90">
                          {simulacaoAtual.riscos.map((r, i) => (
                            <li key={i}>{r}</li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    <div className="rounded-xl border p-3 space-y-1.5">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <h4 className="font-bold text-foreground">Reversibilidade e governança futura</h4>
                        <Badge variant="outline" className="text-[10px] uppercase">
                          Reversibilidade: {simulacaoAtual.reversibilidade.replace('_', ' ')}
                        </Badge>
                      </div>
                      <p className="text-muted-foreground">{simulacaoAtual.reversibilidadeExplicacao}</p>
                      <p className="text-[11px] font-semibold text-foreground pt-1">
                        Registros afetados na simulação ({simulacaoAtual.registrosAfetados.length}):{' '}
                        <span className="font-normal font-mono text-muted-foreground">
                          {simulacaoAtual.registrosAfetados.map((r) => `${r.tabela}:${r.idCurto}`).join(', ') || 'nenhum'}
                        </span>
                      </p>
                    </div>
                  </div>
                )}
              </div>

              <div className="px-4 sm:px-5 py-3 border-t border-border/70 bg-background/95 shrink-0 flex items-center justify-between gap-2">
                <span className="text-[11px] text-muted-foreground">
                  Modo somente leitura · Zero mutações
                </span>
                <Button type="button" size="sm" variant="outline" onClick={() => setOcorrenciaAberta(null)} className="h-9 text-xs">
                  Fechar
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default CentralIntegridadeAuditoria;
