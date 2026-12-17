import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import {
  Activity,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Database,
  HardDrive,
  Lock,
  RefreshCw,
  Server,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  gerarDiagnosticoSaudeFicticio,
  type DiagnosticoSaudeSistema,
  type NivelAlertaCapacidade,
} from '@/utils/centralSaudeEngine';

const BADGE_NIVEL: Record<NivelAlertaCapacidade, { label: string; className: string }> = {
  ok: { label: 'Saudável (< 50%)', className: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30' },
  atencao_50: { label: 'Atenção (≥ 50%)', className: 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30' },
  alerta_75: { label: 'Alerta (≥ 75%)', className: 'bg-orange-500/15 text-orange-800 dark:text-orange-300 border-orange-500/30' },
  critico_90: { label: 'Crítico (≥ 90%)', className: 'bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-500/30' },
};

const CentralSaudeSistema: React.FC = () => {
  const [cenario, setCenario] = useState<'atual' | 'alerta_50' | 'alerta_75' | 'critico_90'>('atual');
  const [diagnostico, setDiagnostico] = useState<DiagnosticoSaudeSistema>(() =>
    gerarDiagnosticoSaudeFicticio('atual')
  );
  const [atualizacoesManuais, setAtualizacoesManuais] = useState(1);

  const handleAtualizarSobDemanda = (novoCenario = cenario) => {
    setCenario(novoCenario);
    setDiagnostico(gerarDiagnosticoSaudeFicticio(novoCenario));
    setAtualizacoesManuais((n) => n + 1);
    toast.success('Diagnóstico atualizado sob demanda (zero polling contínuo / zero egress ocioso).');
  };

  return (
    <div className="min-h-screen bg-background text-foreground p-4 sm:p-6 max-w-6xl mx-auto space-y-5">
      {/* Banner Sob Demanda & Privacidade */}
      <div className="rounded-2xl border border-primary/30 bg-primary/5 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="text-xs space-y-0.5">
          <p className="font-bold text-foreground flex items-center gap-1.5">
            <Activity className="h-4 w-4 text-primary" />
            CENTRAL DE SAÚDE DO SISTEMA — PROTÓTIPO ADMINISTRATIVO V5.1 (SOB DEMANDA • DADOS FICTÍCIOS)
          </p>
          <p className="text-muted-foreground">
            <strong>Polling contínuo desabilitado</strong> (zero requisições automáticas em segundo plano) e <strong>zero credenciais administrativas no frontend</strong>.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            type="button"
            size="sm"
            onClick={() => handleAtualizarSobDemanda(cenario)}
            data-testid="btn-atualizar-diagnostico-saude"
            className="h-8 text-xs gap-1.5"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Atualizar Diagnóstico
          </Button>
          <Button asChild size="sm" variant="outline" className="h-8 text-xs gap-1.5">
            <Link to="/prototipo-rose-ai">
              <Bot className="h-3.5 w-3.5" />
              Ir para Rose AI
            </Link>
          </Button>
        </div>
      </div>

      {/* Simulador de Limiares 50% / 75% / 90% */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border p-3 bg-card">
        <span className="text-xs font-semibold text-foreground">
          Simular alertas de capacidade (50% / 75% / 90%):
        </span>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['atual', 'Estado Atual'],
              ['alerta_50', 'Simular 50%'],
              ['alerta_75', 'Simular 75%'],
              ['critico_90', 'Simular 90%'],
            ] as const
          ).map(([id, label]) => (
            <Button
              key={id}
              type="button"
              size="sm"
              variant={cenario === id ? 'default' : 'outline'}
              onClick={() => handleAtualizarSobDemanda(id)}
              className="h-7 text-xs"
              data-testid={`btn-simular-${id}`}
            >
              {label}
            </Button>
          ))}
        </div>
      </div>

      {/* Cards de Capacidade (Banco, Storage, Egress) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {diagnostico.capacidade.map((m) => {
          const badge = BADGE_NIVEL[m.nivel];
          return (
            <Card key={m.id} data-testid={`card-capacidade-${m.id}`}>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-sm flex items-center gap-1.5">
                    {m.id === 'banco' ? (
                      <Database className="h-4 w-4 text-primary" />
                    ) : m.id === 'storage' ? (
                      <HardDrive className="h-4 w-4 text-primary" />
                    ) : (
                      <TrendingUp className="h-4 w-4 text-primary" />
                    )}
                    {m.nome}
                  </CardTitle>
                  <Badge className={`text-[10px] border ${badge.className}`}>{badge.label}</Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-2.5">
                <div className="flex items-baseline justify-between">
                  <span className="text-2xl font-bold">
                    {m.atualValor} {m.unidade}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    de {m.limiteGratuito} {m.unidade} ({m.percentual}%)
                  </span>
                </div>
                <Progress value={Math.min(100, m.percentual)} className="h-2" />
                <p className="text-[11px] text-muted-foreground">{m.observacao}</p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Grid Intermediário: Crescimento Mensal + Tabelas Mais Pesadas */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Crescimento Mensal (Série Histórica Fictícia)</CardTitle>
            <CardDescription className="text-xs">Evolução de Banco (MiB), Storage (MiB) e Egress (GB).</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {diagnostico.crescimentoMensal.map((row) => (
              <div key={row.mes} className="grid grid-cols-4 text-xs py-1.5 border-b border-border/50 last:border-0">
                <span className="font-mono font-semibold">{row.mes}</span>
                <span>DB: {row.dbMiB} MiB</span>
                <span>Storage: {row.storageMiB} MiB</span>
                <span>Egress: {row.egressGB} GB</span>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Tabelas Mais Pesadas do Banco</CardTitle>
            <CardDescription className="text-xs">Percentuais calculados sobre o banco inteiro.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {diagnostico.tabelasPesadas.map((t) => (
              <div key={t.tabela} className="rounded-lg border border-border/60 p-2 text-xs space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold font-mono">{t.tabela}</span>
                  <Badge variant="outline" className="text-[10px]">
                    {t.tamanhoMiB} MiB ({t.percentualDb}%)
                  </Badge>
                </div>
                <p className="text-[11px] text-muted-foreground">{t.destaque}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Segurança de Buckets, Backups, Integridade e Versões */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              Segurança dos Buckets, Backups e Integridade
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            {diagnostico.segurancaBuckets.map((b) => (
              <div key={b.bucket} className="rounded-lg border border-emerald-500/30 bg-emerald-500/[0.06] p-2.5 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-semibold flex items-center gap-1.5">
                    <Lock className="h-3.5 w-3.5 text-emerald-600" />
                    {b.bucket}
                  </span>
                  <Badge className="bg-emerald-600 text-white text-[10px]">Privado (public=false)</Badge>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {b.politicasRlsMultitenant} políticas RLS multitenant ativas • {b.chamadasGetPublicUrl} chamadas getPublicUrl
                </p>
              </div>
            ))}

            <div className="rounded-lg border border-border p-2.5 space-y-1">
              <p className="font-semibold">Último Backup Criptografado</p>
              <p className="text-[11px] text-muted-foreground">
                Snapshot: <span className="font-mono">{diagnostico.backups.ultimoSnapshot}</span> • {diagnostico.backups.criptografia} • SHA-256: {diagnostico.backups.integridadeSha256}
              </p>
              <p className="text-[11px] text-muted-foreground">{diagnostico.backups.dedupFisicaBackup}</p>
            </div>

            <div className="rounded-lg border border-border p-2.5 space-y-1">
              <p className="font-semibold flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                Última Verificação de Integridade ({diagnostico.ultimaVerificacaoIntegridade.dataHoraBr})
              </p>
              <p className="text-[11px] text-muted-foreground">
                {diagnostico.ultimaVerificacaoIntegridade.contratosAssinadosIntactos} contratos/versões assinadas intactas • {diagnostico.ultimaVerificacaoIntegridade.divergenciasBloqueantes} divergências bloqueantes.
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <Server className="h-4 w-4 text-primary" />
              Versões Publicadas e Disponibilidade das Integrações
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="rounded-lg border border-border bg-muted/20 p-2.5 space-y-1">
              <p><strong>Produção Oficial:</strong> {diagnostico.versoes.producao}</p>
              <p><strong>Homologação V5.0.2:</strong> {diagnostico.versoes.homologacaoV502}</p>
              <p><strong>Laboratório V5.1:</strong> {diagnostico.versoes.laboratorioV51}</p>
            </div>

            <div className="space-y-1.5">
              {diagnostico.integracoes.map((integ) => (
                <div key={integ.nome} className="rounded-lg border border-border/70 p-2 flex flex-col gap-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">{integ.nome}</span>
                    <Badge variant="outline" className="text-[10px]">
                      {integ.status} {integ.latenciaMs ? `• ${integ.latenciaMs} ms` : ''}
                    </Badge>
                  </div>
                  <p className="text-[11px] text-muted-foreground">API futura: {integ.apiFutura}</p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="text-[11px] text-muted-foreground flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/60">
        <span>
          Última coleta manual (UTC): <span className="font-mono">{diagnostico.geradoEmUtc}</span> • Atualizações manuais na sessão: {atualizacoesManuais}
        </span>
        <span className="flex items-center gap-1">
          <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
          Coleta real futura exclusivamente via Edge Function Admin com tokens em Secrets do servidor.
        </span>
      </div>
    </div>
  );
};

export default CentralSaudeSistema;
