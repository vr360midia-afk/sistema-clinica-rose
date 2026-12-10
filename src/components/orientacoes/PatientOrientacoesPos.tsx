import React, { useMemo, useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Ban,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  Download,
  Edit3,
  Eye,
  ExternalLink,
  FilePlus2,
  GitBranch,
  Loader2,
  MessageCircle,
  MoreVertical,
  Plus,
  Search,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { useConfigOrientacoes, useOrientacoesPos } from '@/hooks/useOrientacoesPos';
import { baixarOrientacoesPosPdf } from '@/utils/orientacoesPosPdf';
import {
  LABELS_STATUS_ORIENTACAO,
  construirUrlPublicaOrientacoes,
  montarMensagemWhatsAppOrientacoes,
  type OrientacaoPosDocumento,
  type StatusOrientacaoDocumento,
} from '@/utils/orientacoesPosEngine';
import OrientacaoPosModal from './OrientacaoPosModal';
import type { Paciente } from '@/types';

interface PatientOrientacoesPosProps {
  paciente: Paciente;
}

const badgeClassPorStatus = (status: StatusOrientacaoDocumento): string => {
  switch (status) {
    case 'assinaturas_concluidas':
      return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30';
    case 'aguardando_assinatura_paciente':
      return 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30';
    case 'aguardando_assinatura_profissional':
      return 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30';
    case 'substituido':
      return 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30';
    case 'cancelado':
      return 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30';
    default:
      return 'bg-muted text-muted-foreground border-border';
  }
};

const formatarDataBr = (iso?: string | null): string => {
  if (!iso) return '—';
  const parte = String(iso).slice(0, 10);
  const [y, m, d] = parte.split('-');
  if (y && m && d) return `${d}/${m}/${y}`;
  return iso;
};

const limparTelefoneWhatsapp = (tel?: string | null): string => {
  const digits = String(tel || '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.startsWith('55') ? digits : `55${digits}`;
};

const PatientOrientacoesPos: React.FC<PatientOrientacoesPosProps> = ({ paciente }) => {
  const {
    orientacoes,
    isLoading,
    criarNovaVersao,
    cancelarDocumento,
    registrarCompartilhamentoWhatsapp,
  } = useOrientacoesPos(paciente.id, true);
  const { config: configOrientacoes } = useConfigOrientacoes(true);

  const [busca, setBusca] = useState('');
  const [filtroStatus, setFiltroStatus] = useState<string>('todos');
  const [filtroPeriodo, setFiltroPeriodo] = useState<'todos' | '7d' | '30d' | '90d'>('todos');

  const [modalAberto, setModalAberto] = useState(false);
  const [docEdicao, setDocEdicao] = useState<OrientacaoPosDocumento | null>(null);
  const [processandoId, setProcessandoId] = useState<string | null>(null);

  const orientacoesFiltradas = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const agora = Date.now();
    const diasMs =
      filtroPeriodo === '7d'
        ? 7 * 86400000
        : filtroPeriodo === '30d'
        ? 30 * 86400000
        : filtroPeriodo === '90d'
        ? 90 * 86400000
        : 0;

    return orientacoes.filter((doc) => {
      if (filtroStatus !== 'todos' && doc.status !== filtroStatus) return false;
      if (diasMs > 0) {
        const dt = new Date(doc.criadoEm).getTime();
        if (Number.isFinite(dt) && agora - dt > diasMs) return false;
      }
      if (q) {
        const procs = (doc.procedimentosRealizados || []).map((p) => p.nome).join(' ');
        const alvo = `${doc.codigoDocumento} ${procs} ${doc.profissionalNome}`.toLowerCase();
        if (!alvo.includes(q)) return false;
      }
      return true;
    });
  }, [orientacoes, busca, filtroStatus, filtroPeriodo]);

  const abrirNovo = () => {
    setDocEdicao(null);
    setModalAberto(true);
  };

  const abrirDocumento = (doc: OrientacaoPosDocumento) => {
    setDocEdicao(doc);
    setModalAberto(true);
  };

  const handleEnviarWhatsApp = async (doc: OrientacaoPosDocumento) => {
    if (!doc.tokenPublico) {
      toast.error('Emita e assine como profissional antes de compartilhar com o paciente.');
      return;
    }
    const link = construirUrlPublicaOrientacoes(doc.codigoDocumento, doc.tokenPublico);
    const msg = montarMensagemWhatsAppOrientacoes({
      template: configOrientacoes.mensagemWhatsappPadrao,
      nomePaciente: paciente.nome,
      linkOrientacoes: link,
    });
    const tel = limparTelefoneWhatsapp(paciente.telefone);
    const url = tel
      ? `https://wa.me/${tel}?text=${encodeURIComponent(msg)}`
      : `https://wa.me/?text=${encodeURIComponent(msg)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
    try {
      await registrarCompartilhamentoWhatsapp(doc);
    } catch {}
  };

  const handleCopiarLink = async (doc: OrientacaoPosDocumento) => {
    if (!doc.tokenPublico) return;
    const link = construirUrlPublicaOrientacoes(doc.codigoDocumento, doc.tokenPublico);
    try {
      await navigator.clipboard.writeText(link);
      toast.success('Link das orientações copiado!');
    } catch {
      toast.error('Erro ao copiar link.');
    }
  };

  const handleBaixarPdf = async (doc: OrientacaoPosDocumento) => {
    setProcessandoId(doc.id);
    try {
      await baixarOrientacoesPosPdf(doc);
      toast.success(`PDF ${doc.codigoDocumento} baixado.`);
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao gerar PDF.');
    } finally {
      setProcessandoId(null);
    }
  };

  const handleCriarNovaVersao = async (doc: OrientacaoPosDocumento) => {
    setProcessandoId(doc.id);
    try {
      const nova = await criarNovaVersao(doc);
      toast.success(
        `Versão v${nova.versao} criada em rascunho. A versão v${doc.versao} original permanece íntegra e marcada como substituída.`
      );
      setDocEdicao(nova);
      setModalAberto(true);
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao criar nova versão.');
    } finally {
      setProcessandoId(null);
    }
  };

  const handleCancelar = async (doc: OrientacaoPosDocumento) => {
    setProcessandoId(doc.id);
    try {
      await cancelarDocumento(doc);
      toast.success(`Documento ${doc.codigoDocumento} cancelado.`);
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao cancelar documento.');
    } finally {
      setProcessandoId(null);
    }
  };

  return (
    <div className="space-y-4" data-testid="patient-orientacoes-pos">
      {/* Cabeçalho compacto + ação principal única */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <div>
          <h3 className="text-base font-semibold text-foreground flex items-center gap-2">
            <ClipboardCheck className="h-4 w-4 text-amber-600" />
            Orientações Pós-Procedimento
          </h3>
          <p className="text-xs text-muted-foreground">
            Termos de ciência e cuidados pós-operatórios emitidos para {paciente.nome}.
          </p>
        </div>
        <Button type="button" size="sm" onClick={abrirNovo} data-testid="btn-nova-orientacao-paciente">
          <Plus className="h-4 w-4 mr-1.5" />
          Nova orientação
        </Button>
      </div>

      {/* Filtros compactos (Seção 9) */}
      {orientacoes.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Filtrar por procedimento ou código..."
              className="pl-8 h-9 text-xs"
            />
          </div>
          <Select value={filtroStatus} onValueChange={setFiltroStatus}>
            <SelectTrigger className="h-9 text-xs">
              <SelectValue placeholder="Todos os status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos os status</SelectItem>
              {Object.entries(LABELS_STATUS_ORIENTACAO).map(([k, label]) => (
                <SelectItem key={k} value={k}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={filtroPeriodo} onValueChange={(v: any) => setFiltroPeriodo(v)}>
            <SelectTrigger className="h-9 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todo o período</SelectItem>
              <SelectItem value="7d">Últimos 7 dias</SelectItem>
              <SelectItem value="30d">Últimos 30 dias</SelectItem>
              <SelectItem value="90d">Últimos 90 dias</SelectItem>
            </SelectContent>
          </Select>
        </div>
      )}

      {/* Lista de documentos */}
      {isLoading ? (
        <div className="flex items-center justify-center py-8 text-xs text-muted-foreground gap-2">
          <Loader2 className="h-4 w-4 animate-spin" />
          Carregando orientações...
        </div>
      ) : orientacoesFiltradas.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-8 text-center space-y-3">
            <ClipboardCheck className="h-8 w-8 mx-auto text-muted-foreground/60" />
            <div>
              <p className="text-sm font-medium text-foreground">
                {orientacoes.length === 0
                  ? 'Nenhuma orientação pós-procedimento emitida'
                  : 'Nenhum documento encontrado para os filtros aplicados'}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                Crie orientações personalizadas com base nos procedimentos realizados e colete a ciência digital do paciente.
              </p>
            </div>
            {orientacoes.length === 0 && (
              <Button type="button" size="sm" variant="outline" onClick={abrirNovo}>
                <FilePlus2 className="h-4 w-4 mr-1.5" />
                Criar primeira orientação
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2.5">
          {orientacoesFiltradas.map((doc) => {
            const procsTexto =
              (doc.procedimentosRealizados || []).map((p) => p.nome).join(', ') || 'Procedimento registrado';
            const linkPublico = doc.tokenPublico
              ? construirUrlPublicaOrientacoes(doc.codigoDocumento, doc.tokenPublico)
              : '';
            const ocupado = processandoId === doc.id;

            return (
              <Card
                key={doc.id}
                className="border-border/80"
                data-testid={`card-orientacao-${doc.codigoDocumento}`}
              >
                <CardContent className="p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-xs font-semibold text-foreground">
                          {doc.codigoDocumento}
                        </span>
                        <Badge variant="outline" className="text-[10px]">
                          v{doc.versao}
                        </Badge>
                        <Badge className={`text-[11px] ${badgeClassPorStatus(doc.status)}`}>
                          {LABELS_STATUS_ORIENTACAO[doc.status]}
                        </Badge>
                      </div>
                      <p className="text-sm font-medium text-foreground leading-snug">{procsTexto}</p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3 w-3" />
                          Procedimento: {formatarDataBr(doc.dataProcedimento)}
                        </span>
                        {doc.dataRetorno && <span>Retorno: {formatarDataBr(doc.dataRetorno)}</span>}
                        <span>{doc.profissionalNome}</span>
                      </div>
                    </div>

                    {/* Menu de ações secundárias */}
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button type="button" size="icon" variant="ghost" className="h-8 w-8 shrink-0">
                          <MoreVertical className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {doc.status === 'rascunho' && (
                          <DropdownMenuItem onClick={() => abrirDocumento(doc)}>
                            <Edit3 className="h-3.5 w-3.5 mr-2" />
                            Continuar edição
                          </DropdownMenuItem>
                        )}
                        {linkPublico && doc.status !== 'rascunho' && doc.status !== 'cancelado' && (
                          <>
                            <DropdownMenuItem onClick={() => handleEnviarWhatsApp(doc)}>
                              <MessageCircle className="h-3.5 w-3.5 mr-2 text-emerald-600" />
                              Reenviar pelo WhatsApp
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => handleCopiarLink(doc)}>
                              <Copy className="h-3.5 w-3.5 mr-2" />
                              Copiar link
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => window.open(linkPublico, '_blank', 'noopener,noreferrer')}
                            >
                              <ExternalLink className="h-3.5 w-3.5 mr-2" />
                              Abrir página do paciente
                            </DropdownMenuItem>
                          </>
                        )}
                        <DropdownMenuItem onClick={() => handleBaixarPdf(doc)}>
                          <Download className="h-3.5 w-3.5 mr-2" />
                          Baixar PDF
                        </DropdownMenuItem>
                        {(doc.status === 'assinaturas_concluidas' ||
                          doc.status === 'aguardando_assinatura_paciente') && (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem onClick={() => handleCriarNovaVersao(doc)}>
                              <GitBranch className="h-3.5 w-3.5 mr-2 text-purple-600" />
                              Emitir nova versão (v{doc.versao + 1})
                            </DropdownMenuItem>
                          </>
                        )}
                        {doc.status !== 'assinaturas_concluidas' &&
                          doc.status !== 'cancelado' &&
                          doc.status !== 'substituido' && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                className="text-destructive focus:text-destructive"
                                onClick={() => handleCancelar(doc)}
                              >
                                <Ban className="h-3.5 w-3.5 mr-2" />
                                Cancelar documento
                              </DropdownMenuItem>
                            </>
                          )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>

                  {/* Rastros reais verificáveis — NUNCA afirma entregue/lido no WhatsApp (Seção 9) */}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                    {doc.compartilhadoWhatsappEm && (
                      <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                        <Send className="h-3 w-3" />
                        Compartilhado via WhatsApp em{' '}
                        {new Date(doc.compartilhadoWhatsappEm).toLocaleString('pt-BR')}
                      </span>
                    )}
                    {doc.visualizadoPacienteEm && (
                      <span className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400">
                        <Eye className="h-3 w-3" />
                        Visualizado pelo paciente em{' '}
                        {new Date(doc.visualizadoPacienteEm).toLocaleString('pt-BR')}
                      </span>
                    )}
                    {doc.assinadoPacienteEm && (
                      <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                        <CheckCircle2 className="h-3 w-3" />
                        Assinado por {doc.assinaturaPaciente?.assinanteNome} em{' '}
                        {new Date(doc.assinadoPacienteEm).toLocaleString('pt-BR')}
                      </span>
                    )}
                    {doc.pdfStoragePath && (
                      <span className="inline-flex items-center gap-1">
                        <ShieldCheck className="h-3 w-3 text-emerald-600" />
                        PDF arquivado
                      </span>
                    )}
                  </div>

                  {/* Ação principal contextual única */}
                  <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-border/50">
                    {doc.status === 'rascunho' && (
                      <Button type="button" size="sm" className="h-8 text-xs" onClick={() => abrirDocumento(doc)}>
                        <Edit3 className="h-3.5 w-3.5 mr-1.5" />
                        Revisar e assinar
                      </Button>
                    )}
                    {doc.status === 'aguardando_assinatura_paciente' && (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                          onClick={() => handleEnviarWhatsApp(doc)}
                        >
                          <MessageCircle className="h-3.5 w-3.5 mr-1.5" />
                          Enviar WhatsApp
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 text-xs"
                          onClick={() => abrirDocumento(doc)}
                        >
                          <Clock className="h-3.5 w-3.5 mr-1.5" />
                          Assinar presencial / Link
                        </Button>
                      </>
                    )}
                    {doc.status === 'assinaturas_concluidas' && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 text-xs"
                        disabled={ocupado}
                        onClick={() => handleBaixarPdf(doc)}
                      >
                        {ocupado ? (
                          <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                        ) : (
                          <Download className="h-3.5 w-3.5 mr-1.5" />
                        )}
                        Baixar PDF assinado
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <OrientacaoPosModal
        open={modalAberto}
        onOpenChange={setModalAberto}
        paciente={paciente}
        documentoInicial={docEdicao}
      />
    </div>
  );
};

export default PatientOrientacoesPos;
