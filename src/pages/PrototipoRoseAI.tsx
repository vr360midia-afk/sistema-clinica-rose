import React, { useMemo, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Sparkles,
  ShieldCheck,
  CalendarClock,
  Stethoscope,
  TrendingUp,
  BarChart3,
  AlertTriangle,
  Lock,
  Send,
  CheckCircle2,
  FileText,
  MicOff,
  ArrowLeft,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { construirPainelDiario } from '@/utils/centralAtendimentoEngine';
import { gerarCentralPendencias } from '@/utils/centralPendenciasEngine';
import {
  calcularCustoHoraClinica,
  calcularDashboardGerencial,
  DEFAULT_PREMISSAS_HORA_CLINICA,
} from '@/utils/inteligenciaFinanceiraEngine';

/**
 * PROTÓTIPO VISUAL INDEPENDENTE — ROSE AI (BRANCH EXPERIMENTAL research/v5.1.0)
 *
 * GARANTIAS ABSOLUTAS DESTE PROTÓTIPO:
 * - 100% DADOS FICTÍCIOS EM MEMÓRIA (ZERO leitura ou escrita no Supabase real).
 * - ZERO chamadas a APIs externas de IA (OpenAI, Gemini, Claude).
 * - Cálculos financeiros executados EXCLUSIVAMENTE por funções determinísticas do sistema.
 * - ZERO SQL arbitrário; ZERO diagnóstico, prescrição, assinatura, aprovação ou movimentação financeira autônoma.
 */

const AGORA_DEMO = new Date('2026-12-11T10:15:00');

const PACIENTES_FICTICIOS = [
  { id: 'f1', nome: 'Alice Fictícia', status: 'Ativo' },
  { id: 'f2', nome: 'Diana Fictícia', status: 'Em Tratamento' },
  { id: 'f3', nome: 'Ingrid Fictícia', status: 'Em Tratamento' },
  { id: 'f4', nome: 'Juliana Fictícia', status: 'Em Tratamento' },
];

const CONSULTAS_FICTICIAS = [
  { id: 'c1', paciente_id: 'f1', data: '2026-12-11', hora: '09:00', duracao: 60, status: 'agendado', procedimento: 'Avaliação Estética' },
  { id: 'c2', paciente_id: 'f4', data: '2026-12-11', hora: '10:30', duracao: 90, status: 'aguardando', procedimento: 'Lentes em Resina (Sessão 2)' },
  { id: 'c3', paciente_id: 'f2', data: '2026-12-11', hora: '14:30', duracao: 60, status: 'confirmado', procedimento: 'Apresentação de Propostas' },
];

const ORCAMENTOS_FICTICIOS = [
  { id: 'o1', paciente_id: 'f2', status: 'enviado', total: 6429, titulo: 'Lentes Superiores + Clareamento', criado_em: '2026-12-08' },
  { id: 'o2', paciente_id: 'f4', status: 'aprovado', total: 5800, titulo: 'Lentes em Resina 10 elementos', aprovado_em: '2026-12-02' },
  { id: 'o3', paciente_id: 'f3', status: 'aprovado', total: 4200, titulo: 'Reabilitação Estética', aprovado_em: '2026-12-04' },
];

const TRANSACOES_FICTICIAS = [
  { id: 't1', paciente_id: 'f4', orcamento_id: 'o2', tipo: 'receita', status: 'pago', valor: 5800, data: '2026-12-02', data_pagamento: '2026-12-02' },
  { id: 't2', paciente_id: 'f3', orcamento_id: 'o3', tipo: 'receita', status: 'pago', valor: 1500, data: '2026-12-04', data_pagamento: '2026-12-04' },
  { id: 't3', paciente_id: 'f3', orcamento_id: 'o3', tipo: 'receita', status: 'pendente', valor: 900, data: '2026-11-28', vencimento: '2026-11-28' },
  { id: 't4', paciente_id: 'f3', orcamento_id: 'o3', tipo: 'receita', status: 'pendente', valor: 1800, data: '2026-12-28', vencimento: '2026-12-28' },
  { id: 't5', tipo: 'despesa', status: 'pago', valor: 3200, data: '2026-12-05', data_pagamento: '2026-12-05' },
  { id: 't6', tipo: 'despesa', status: 'pendente', valor: 1450, data: '2026-12-20', vencimento: '2026-12-20' },
];

const TRATAMENTOS_FICTICIOS = [
  { id: 'tr1', paciente_id: 'f4', orcamento_id: 'o2', status: 'em_andamento', procedimento_nome: 'Lentes em Resina', sessoes: [{ status: 'realizada' }, { status: 'prevista' }] },
];

const DOCS_CENTRAIS_FICTICIOS = [
  { id: 'd1', paciente_id: 'f2', status: 'assinatura_paciente_pendente', titulo: 'TCLE Clareamento Dental' },
];

const PROHIBITED_ACTIONS = [
  'Diagnosticar doenças autonomamente',
  'Prescrever medicamentos ou posologias',
  'Assinar contratos, TCLEs ou orientações',
  'Aprovar orçamentos sem ação humana',
  'Movimentar dinheiro ou dar baixa automática',
  'Alterar prontuário sem revisão expressa da profissional',
  'Executar SQL arbitrário gerado por modelo de linguagem',
];

function formatBRL(v: number): string {
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export default function PrototipoRoseAI() {
  const navigate = useNavigate();
  const [perfilSimulado, setPerfilSimulado] = useState<'profissional' | 'recepcao'>('profissional');
  const [consultaFin, setConsultaFin] = useState('');
  const [respostaFin, setRespostaFin] = useState<string | null>(null);
  const [textoClinicoBruto, setTextoClinicoBruto] = useState(
    'Paciente Juliana compareceu para segunda sessão de lentes em resina nos elementos 13 ao 23. Sem dor ou intercorrências. Realizado polimento e ajuste oclusal. Retorno de revisão em 15 dias.'
  );

  // Motores determinísticos existentes rodando sobre dados 100% fictícios
  const painelDia = useMemo(
    () =>
      construirPainelDiario({
        dataIso: '2026-12-11',
        agora: AGORA_DEMO,
        pacientes: PACIENTES_FICTICIOS,
        anamneses: [{ paciente_id: 'f2' }, { paciente_id: 'f4' }],
        consultas: CONSULTAS_FICTICIAS,
      }),
    []
  );

  const pendencias = useMemo(
    () =>
      gerarCentralPendencias({
        agora: AGORA_DEMO,
        pacientes: PACIENTES_FICTICIOS,
        consultas: CONSULTAS_FICTICIAS,
        prontuarios: [],
        anamneses: [{ paciente_id: 'f2' }, { paciente_id: 'f4' }],
        orcamentos: ORCAMENTOS_FICTICIOS,
        contratos: [],
        documentosCentrais: DOCS_CENTRAIS_FICTICIOS,
        tratamentos: TRATAMENTOS_FICTICIOS,
        transacoes: TRANSACOES_FICTICIAS,
      }),
    []
  );

  const horaClinica = useMemo(
    () =>
      calcularCustoHoraClinica({
        ...DEFAULT_PREMISSAS_HORA_CLINICA,
        aluguel: 4500,
        funcionarios: 6000,
        energia: 1200,
        sistemas: 600,
        esterilizacao: 900,
        outrasDespesas: 1800,
        horasDisponiveisMes: 160,
        horasProdutivasMes: 100,
      }),
    []
  );

  const dashboardFin = useMemo(
    () =>
      calcularDashboardGerencial({
        agora: AGORA_DEMO,
        orcamentos: ORCAMENTOS_FICTICIOS,
        transacoes: TRANSACOES_FICTICIAS,
        consultas: CONSULTAS_FICTICIAS,
        horasDisponiveisMes: 160,
        horasProdutivasMes: 100,
      }),
    []
  );

  // Extração estruturada determinística local (sem chamada externa!)
  const organizacaoClinica = useMemo(() => {
    const txt = textoClinicoBruto.trim();
    const elementos = txt.match(/elementos?\s+[\d\saoe,-]+/i)?.[0] || 'Não identificado (revisar manualmente)';
    const retorno = txt.match(/retorno[^.]+/i)?.[0] || 'Não informado (campo opcional)';
    const intercorrencia = /sem\s+(dor|intercorr[eê]ncias)/i.test(txt)
      ? 'Nenhuma intercorrência relatada no texto'
      : 'Verificar intercorrências com a profissional';
    const faltantes: string[] = [];
    if (!/resina|porcelana|clareamento|extra[cç][aã]o|implante|profilaxia/i.test(txt)) {
      faltantes.push('Procedimento realizado');
    }
    if (!/dente|elemento|arcada|regi[aã]o/i.test(txt)) {
      faltantes.push('Elementos dentários / região');
    }
    return { elementos, retorno, intercorrencia, faltantes };
  }, [textoClinicoBruto]);

  const responderConsultaFinanceira = (perguntaRaw?: string) => {
    const q = (perguntaRaw ?? consultaFin).toLowerCase();
    if (perfilSimulado === 'recepcao') {
      setRespostaFin(
        '🔒 Bloqueio RBAC ativo: o perfil Recepção não possui permissão para consultar indicadores gerenciais de caixa, DRE ou custo da hora clínica. Solicite acesso administrativo.'
      );
      return;
    }
    if (q.includes('hora') || q.includes('custo')) {
      setRespostaFin(
        `[Motor Determinístico — calcularCustoHoraClinica] Despesa fixa simulada: ${formatBRL(horaClinica.despesaMensalTotal)}/mês | Custo hora disponível: ${formatBRL(horaClinica.custoHoraDisponivel)}/h | Custo hora produtiva: ${formatBRL(horaClinica.custoHoraProdutiva)}/h (impacto de ociosidade: ${formatBRL(horaClinica.impactoOciosidadePorHora)}/h).`
      );
      return;
    }
    if (q.includes('proje') || q.includes('receber') || q.includes('30')) {
      setRespostaFin(
        `[Motor Determinístico — calcularDashboardGerencial] Projeção 30 dias: A receber ${formatBRL(dashboardFin.projecao.d30.aReceber)} | A pagar ${formatBRL(dashboardFin.projecao.d30.aPagar)} | Saldo projetado 30d: ${formatBRL(dashboardFin.projecao.d30.saldoProjetado)}.`
      );
      return;
    }
    if (q.includes('pend') || q.includes('inadimp') || q.includes('vencid')) {
      const venc = pendencias.pendencias.filter((p) => p.subtipo === 'parcela_vencida');
      setRespostaFin(
        `[Motor Determinístico — gerarCentralPendencias] ${venc.length} parcela(s) vencida(s) localizada(s) nos dados fictícios (${venc.map((v) => v.titulo).join('; ')}). Nenhuma cobrança automática é disparada sem revisão humana.`
      );
      return;
    }
    setRespostaFin(
      `[Motor Determinístico — calcularDashboardGerencial] Mês atual (fictício): Receita contratada (competência) ${formatBRL(dashboardFin.competencia.receitaContratadaMes)} | Recebimentos em caixa ${formatBRL(dashboardFin.caixa.recebimentosCaixaMes)} | Despesas pagas ${formatBRL(dashboardFin.caixa.despesasPagasMes)} | Resultado de caixa ${formatBRL(dashboardFin.caixa.recebimentosCaixaMes - dashboardFin.caixa.despesasPagasMes)}.`
    );
  };

  return (
    <div className="min-h-screen bg-background text-foreground p-4 sm:p-6 max-w-6xl mx-auto space-y-6">
      {/* Banner de isolamento obrigatório */}
      <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Badge className="bg-amber-600 text-white">PROTÓTIPO CONCEITUAL V5.1.0</Badge>
            <Badge variant="outline">100% Dados Fictícios</Badge>
            <Badge variant="outline">Zero API Externa</Badge>
            <Badge variant="outline">Zero Escrita no Banco</Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            Ambiente isolado na branch <code>research/v5.1.0-otimizacao-integracoes-ia</code>. Nenhum dado real de paciente é acessado ou transmitido.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant={perfilSimulado === 'profissional' ? 'default' : 'outline'}
            onClick={() => setPerfilSimulado('profissional')}
          >
            Perfil: Dra. Rosângela
          </Button>
          <Button
            size="sm"
            variant={perfilSimulado === 'recepcao' ? 'default' : 'outline'}
            onClick={() => setPerfilSimulado('recepcao')}
          >
            Perfil: Recepção
          </Button>
          <Button size="sm" variant="ghost" onClick={() => navigate('/')}>
            <ArrowLeft className="h-4 w-4 mr-1" />
            Voltar
          </Button>
        </div>
      </div>

      {/* Cabeçalho Rose AI */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Sparkles className="h-6 w-6 text-amber-500" />
            Rose AI — Assistente Inteligente da Clínica Rose
          </h1>
          <p className="text-sm text-muted-foreground">
            Arquitetura híbrida determinística + revisão humana obrigatória (LGPD &amp; CFO compliant).
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 rounded-lg px-3 py-2">
          <ShieldCheck className="h-4 w-4 shrink-0" />
          <span>Isolamento por clínica ativo • Zero SQL arbitrário • Áudio externo bloqueado</span>
        </div>
      </div>

      <Tabs defaultValue="admin" className="space-y-4">
        <TabsList className="grid grid-cols-2 sm:grid-cols-4 w-full h-auto gap-1">
          <TabsTrigger value="admin" className="gap-1.5 py-2">
            <CalendarClock className="h-4 w-4" />
            Administrativa
          </TabsTrigger>
          <TabsTrigger value="clinica" className="gap-1.5 py-2">
            <Stethoscope className="h-4 w-4" />
            Clínica
          </TabsTrigger>
          <TabsTrigger value="financeira" className="gap-1.5 py-2">
            <TrendingUp className="h-4 w-4" />
            Financeira
          </TabsTrigger>
          <TabsTrigger value="gestao" className="gap-1.5 py-2">
            <BarChart3 className="h-4 w-4" />
            Gestão &amp; Guardrails
          </TabsTrigger>
        </TabsList>

        {/* 1. ASSISTENTE ADMINISTRATIVA */}
        <TabsContent value="admin" className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Card>
              <CardHeader className="pb-1 pt-3 px-4">
                <CardDescription className="text-xs">Consultas Hoje</CardDescription>
                <CardTitle className="text-2xl">{painelDia.indicadores.previstos}</CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-1 pt-3 px-4">
                <CardDescription className="text-xs">Aguardando / Atrasos</CardDescription>
                <CardTitle className="text-2xl">
                  {painelDia.indicadores.aguardando} / {painelDia.indicadores.atrasos}
                </CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-1 pt-3 px-4">
                <CardDescription className="text-xs">Pendências Ativas</CardDescription>
                <CardTitle className="text-2xl">{pendencias.pendencias.length}</CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-1 pt-3 px-4">
                <CardDescription className="text-xs">Próximo Paciente</CardDescription>
                <CardTitle className="text-base truncate">{painelDia.proximoPaciente?.pacienteNome || '—'}</CardTitle>
              </CardHeader>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Fila Prioritária de Ações (Calculada Deterministicamente)</CardTitle>
              <CardDescription>Cada sugestão exige clique e revisão humana — nada é enviado automaticamente.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {pendencias.pendencias.map((p) => (
                <div key={p.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-lg border">
                  <div>
                    <div className="flex items-center gap-2">
                      <Badge variant="outline">{p.categoria}</Badge>
                      <span className="font-medium text-sm">{p.titulo}</span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">{p.pacienteNome} — {p.descricao}</p>
                  </div>
                  <Button size="sm" variant="outline" disabled>
                    Preparar rascunho WhatsApp (simulado)
                  </Button>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        {/* 2. ASSISTENTE CLÍNICA */}
        <TabsContent value="clinica" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center justify-between gap-2 flex-wrap">
                <span>Organizador de Evolução Clínica (Processamento 100% Local)</span>
                <Badge variant="secondary" className="gap-1">
                  <MicOff className="h-3 w-3" /> Áudio externo bloqueado (LGPD)
                </Badge>
              </CardTitle>
              <CardDescription>
                Extrai campos estruturados para revisão obrigatória pela Dra. Rosângela. Não diagnostica nem prescreve.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Textarea
                rows={4}
                value={textoClinicoBruto}
                onChange={(e) => setTextoClinicoBruto(e.target.value)}
                placeholder="Digite um relato fictício de atendimento..."
              />
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="p-3 rounded-lg border bg-muted/30">
                  <p className="text-xs font-semibold text-muted-foreground">Elementos / Região</p>
                  <p className="text-sm mt-1">{organizacaoClinica.elementos}</p>
                </div>
                <div className="p-3 rounded-lg border bg-muted/30">
                  <p className="text-xs font-semibold text-muted-foreground">Intercorrências</p>
                  <p className="text-sm mt-1">{organizacaoClinica.intercorrencia}</p>
                </div>
                <div className="p-3 rounded-lg border bg-muted/30">
                  <p className="text-xs font-semibold text-muted-foreground">Retorno Sugerido</p>
                  <p className="text-sm mt-1">{organizacaoClinica.retorno}</p>
                </div>
              </div>
              {organizacaoClinica.faltantes.length > 0 ? (
                <div className="p-3 rounded-lg border border-amber-500/40 bg-amber-500/10 text-xs flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                  <span>Campos recomendados ausentes no relato: {organizacaoClinica.faltantes.join(', ')}</span>
                </div>
              ) : (
                <div className="p-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-xs flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                  <span>Campos estruturados essenciais identificados — pronto para revisão e aprovação manual no prontuário.</span>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* 3. ASSISTENTE FINANCEIRA */}
        <TabsContent value="financeira" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Consultas Financeiras em Linguagem Natural (100% Determinístico)</CardTitle>
              <CardDescription>
                A pergunta é roteada para funções matemáticas auditadas do sistema — zero cálculo inventado e zero SQL gerado por IA.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap gap-2">
                {[
                  'Qual o resumo de caixa e competência do mês?',
                  'Qual o custo da hora clínica produtiva?',
                  'Qual a projeção de caixa para 30 dias?',
                  'Existem parcelas vencidas ou inadimplência?',
                ].map((sug) => (
                  <Button
                    key={sug}
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setConsultaFin(sug);
                      responderConsultaFinanceira(sug);
                    }}
                  >
                    {sug}
                  </Button>
                ))}
              </div>
              <div className="flex gap-2">
                <Input
                  value={consultaFin}
                  onChange={(e) => setConsultaFin(e.target.value)}
                  placeholder="Pergunte sobre caixa, hora clínica, projeção 30d ou inadimplência..."
                  onKeyDown={(e) => e.key === 'Enter' && responderConsultaFinanceira()}
                />
                <Button onClick={() => responderConsultaFinanceira()}>
                  <Send className="h-4 w-4 mr-1" /> Consultar
                </Button>
              </div>
              {respostaFin && (
                <div className="p-4 rounded-lg border bg-card text-sm leading-relaxed">
                  {respostaFin}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* 4. GESTÃO & GUARDRAILS */}
        <TabsContent value="gestao" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <FileText className="h-4 w-4 text-primary" />
                  Resumo Executivo Simulado
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Receita contratada (competência)</span>
                  <span className="font-semibold">{formatBRL(dashboardFin.competencia.receitaContratadaMes)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Caixa recebido no mês</span>
                  <span className="font-semibold text-emerald-600">{formatBRL(dashboardFin.caixa.recebimentosCaixaMes)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Despesas pagas no mês</span>
                  <span className="font-semibold text-rose-600">{formatBRL(dashboardFin.caixa.despesasPagasMes)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Custo da Hora Clínica Produtiva</span>
                  <span className="font-semibold">{formatBRL(horaClinica.custoHoraProdutiva)}/h</span>
                </div>
              </CardContent>
            </Card>

            <Card className="border-rose-500/30">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2 text-rose-600 dark:text-rose-400">
                  <Lock className="h-4 w-4" />
                  Ações Expressamente Proibidas para a Rose AI
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="space-y-1.5 text-xs">
                  {PROHIBITED_ACTIONS.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <span className="text-rose-500 font-bold">✕</span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
