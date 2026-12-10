import React, { useMemo, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { CompactToggleRow } from '@/components/mobile/MobileDesignSystem';
import {
  AlertTriangle,
  Archive,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Edit3,
  FileText,
  Loader2,
  MessageSquare,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { useConfigOrientacoes, useModelosOrientacoes } from '@/hooks/useOrientacoesPos';
import { useConfiguracoesContrato } from '@/hooks/useConfiguracoesContrato';
import {
  LABELS_CATEGORIA_ORIENTACAO,
  MENSAGEM_WHATSAPP_ORIENTACOES_PADRAO,
  criarConteudoVazio,
  montarMensagemWhatsAppOrientacoes,
  type CategoriaOrientacaoClinica,
  type ConteudoOrientacoesEstruturado,
  type ModeloOrientacaoClinica,
  type StatusRevisaoModelo,
} from '@/utils/orientacoesPosEngine';

const CATEGORIAS_ORDENADAS = Object.entries(LABELS_CATEGORIA_ORIENTACAO) as Array<
  [CategoriaOrientacaoClinica, string]
>;

const linhasParaArray = (texto: string): string[] =>
  texto
    .split('\n')
    .map((l) => l.replace(/^[-•*]\s*/, '').trim())
    .filter(Boolean);

const arrayParaLinhas = (arr?: string[]): string => (Array.isArray(arr) ? arr.join('\n') : '');

interface FormModeloState {
  id?: string;
  titulo: string;
  categoria: CategoriaOrientacaoClinica;
  palavrasChaveTexto: string;
  statusRevisao: StatusRevisaoModelo;
  orientacoesGerais: string;
  cuidadosAlimentacao: string;
  cuidadosHigiene: string;
  restricoesEspecificas: string;
  sinaisAlerta: string;
  quandoContatarClinica: string;
  observacoesProfissional: string;
  topicosPersonalizados: Array<{ id: string; titulo: string; itensTexto: string }>;
}

const formVazio = (): FormModeloState => ({
  titulo: '',
  categoria: 'outros_procedimentos',
  palavrasChaveTexto: '',
  statusRevisao: 'aprovado_profissional',
  orientacoesGerais: '',
  cuidadosAlimentacao: '',
  cuidadosHigiene: '',
  restricoesEspecificas: '',
  sinaisAlerta: '',
  quandoContatarClinica: '',
  observacoesProfissional: '',
  topicosPersonalizados: [],
});

const modeloParaForm = (m: ModeloOrientacaoClinica): FormModeloState => ({
  id: m.id,
  titulo: m.titulo,
  categoria: m.categoria,
  palavrasChaveTexto: (m.palavrasChave || []).join(', '),
  statusRevisao: m.statusRevisao,
  orientacoesGerais: arrayParaLinhas(m.conteudoEstruturado.orientacoesGerais),
  cuidadosAlimentacao: arrayParaLinhas(m.conteudoEstruturado.cuidadosAlimentacao),
  cuidadosHigiene: arrayParaLinhas(m.conteudoEstruturado.cuidadosHigiene),
  restricoesEspecificas: arrayParaLinhas(m.conteudoEstruturado.restricoesEspecificas),
  sinaisAlerta: arrayParaLinhas(m.conteudoEstruturado.sinaisAlerta),
  quandoContatarClinica: arrayParaLinhas(m.conteudoEstruturado.quandoContatarClinica),
  observacoesProfissional: m.conteudoEstruturado.observacoesProfissional || '',
  topicosPersonalizados: (m.conteudoEstruturado.topicosPersonalizados || []).map((t) => ({
    id: t.id,
    titulo: t.titulo,
    itensTexto: arrayParaLinhas(t.itens),
  })),
});

const ModelosOrientacoesManager: React.FC = () => {
  const {
    modelos,
    isLoading,
    inicializarModelosSugeridos,
    salvarModelo,
    duplicarModelo,
    aprovarRevisaoModelo,
    alternarArquivarModelo,
  } = useModelosOrientacoes(true);

  const { config, salvarConfig } = useConfigOrientacoes(true);
  const { configContrato } = useConfiguracoesContrato() as any;

  const [busca, setBusca] = useState('');
  const [filtroCategoria, setFiltroCategoria] = useState<string>('todas');
  const [filtroStatus, setFiltroStatus] = useState<'ativos' | 'pendentes' | 'aprovados' | 'arquivados'>('ativos');
  const [inicializando, setInicializando] = useState(false);

  const [modalAberto, setModalAberto] = useState(false);
  const [form, setForm] = useState<FormModeloState>(formVazio);
  const [salvandoModelo, setSalvandoModelo] = useState(false);

  // Configurações de WhatsApp e assinatura automática específica
  const [msgWhatsapp, setMsgWhatsapp] = useState<string | null>(null);
  const [salvandoConfig, setSalvandoConfig] = useState(false);

  const mensagemEditavel = msgWhatsapp !== null ? msgWhatsapp : config.mensagemWhatsappPadrao;

  const modelosFiltrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return modelos.filter((m) => {
      if (filtroStatus === 'arquivados' && !m.arquivado) return false;
      if (filtroStatus !== 'arquivados' && m.arquivado) return false;
      if (filtroStatus === 'pendentes' && m.statusRevisao !== 'pendente_revisao') return false;
      if (filtroStatus === 'aprovados' && m.statusRevisao !== 'aprovado_profissional') return false;
      if (filtroCategoria !== 'todas' && m.categoria !== filtroCategoria) return false;
      if (q) {
        const alvo = `${m.titulo} ${LABELS_CATEGORIA_ORIENTACAO[m.categoria] || ''} ${(m.palavrasChave || []).join(' ')}`.toLowerCase();
        if (!alvo.includes(q)) return false;
      }
      return true;
    });
  }, [modelos, busca, filtroCategoria, filtroStatus]);

  const resumo = useMemo(() => {
    const ativos = modelos.filter((m) => !m.arquivado);
    return {
      totalAtivos: ativos.length,
      pendentes: ativos.filter((m) => m.statusRevisao === 'pendente_revisao').length,
      aprovados: ativos.filter((m) => m.statusRevisao === 'aprovado_profissional').length,
      arquivados: modelos.filter((m) => m.arquivado).length,
    };
  }, [modelos]);

  const handleCarregarModelosIniciais = async () => {
    setInicializando(true);
    try {
      await inicializarModelosSugeridos();
    } catch {
      // toast exibido no hook
    } finally {
      setInicializando(false);
    }
  };

  const abrirNovoModelo = () => {
    setForm(formVazio());
    setModalAberto(true);
  };

  const abrirEditarModelo = (m: ModeloOrientacaoClinica) => {
    setForm(modeloParaForm(m));
    setModalAberto(true);
  };

  const handleSalvarModelo = async () => {
    if (!form.titulo.trim()) {
      toast.error('Informe o título do modelo de orientações.');
      return;
    }
    const conteudo: ConteudoOrientacoesEstruturado = {
      ...criarConteudoVazio(),
      orientacoesGerais: linhasParaArray(form.orientacoesGerais),
      cuidadosAlimentacao: linhasParaArray(form.cuidadosAlimentacao),
      cuidadosHigiene: linhasParaArray(form.cuidadosHigiene),
      restricoesEspecificas: linhasParaArray(form.restricoesEspecificas),
      sinaisAlerta: linhasParaArray(form.sinaisAlerta),
      quandoContatarClinica: linhasParaArray(form.quandoContatarClinica),
      observacoesProfissional: form.observacoesProfissional.trim(),
      topicosPersonalizados: form.topicosPersonalizados
        .filter((t) => t.titulo.trim())
        .map((t) => ({
          id: t.id,
          titulo: t.titulo.trim(),
          itens: linhasParaArray(t.itensTexto),
        })),
    };

    const totalItens =
      conteudo.orientacoesGerais.length +
      conteudo.cuidadosAlimentacao.length +
      conteudo.cuidadosHigiene.length +
      conteudo.restricoesEspecificas.length +
      conteudo.sinaisAlerta.length +
      conteudo.quandoContatarClinica.length +
      conteudo.topicosPersonalizados.reduce((acc, t) => acc + t.itens.length, 0);

    if (totalItens === 0) {
      toast.error('Adicione ao menos uma orientação clínica ao modelo.');
      return;
    }

    setSalvandoModelo(true);
    try {
      await salvarModelo({
        id: form.id,
        titulo: form.titulo.trim(),
        categoria: form.categoria,
        palavrasChave: form.palavrasChaveTexto
          .split(',')
          .map((p) => p.trim())
          .filter(Boolean),
        conteudoEstruturado: conteudo,
        statusRevisao: form.statusRevisao,
      });
      toast.success(form.id ? 'Modelo atualizado com sucesso.' : 'Modelo criado com sucesso.');
      setModalAberto(false);
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao salvar modelo.');
    } finally {
      setSalvandoModelo(false);
    }
  };

  const handleDuplicar = async (m: ModeloOrientacaoClinica) => {
    try {
      await duplicarModelo(m);
      toast.success('Modelo duplicado (marcado como pendente de revisão).');
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao duplicar modelo.');
    }
  };

  const handleAprovarRevisao = async (m: ModeloOrientacaoClinica) => {
    try {
      await aprovarRevisaoModelo(m.id);
      toast.success(`Modelo "${m.titulo}" aprovado pela profissional responsável.`);
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao aprovar modelo.');
    }
  };

  const handleAlternarArquivo = async (m: ModeloOrientacaoClinica) => {
    try {
      await alternarArquivarModelo(m.id, !m.arquivado);
      toast.success(m.arquivado ? 'Modelo reativado na biblioteca.' : 'Modelo arquivado com segurança.');
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao atualizar arquivo.');
    }
  };

  const handleSalvarMensagemWhatsapp = async () => {
    setSalvandoConfig(true);
    try {
      await salvarConfig({ mensagemWhatsappPadrao: mensagemEditavel });
      setMsgWhatsapp(null);
      toast.success('Mensagem padrão de WhatsApp atualizada.');
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao salvar mensagem.');
    } finally {
      setSalvandoConfig(false);
    }
  };

  const handleToggleAutoAssinatura = async (checked: boolean) => {
    if (checked && !configContrato?.assinaturaPadraoDentista) {
      toast.warning(
        'Cadastre primeiro a rubrica oficial da dentista em Configurações > Contrato & PIX para habilitar a assinatura automática.'
      );
      return;
    }
    setSalvandoConfig(true);
    try {
      await salvarConfig({ autorizarAssinaturaAutoProfissional: checked });
      toast.success(
        checked
          ? 'Autorização específica de assinatura automática ativada exclusivamente para Orientações Pós-Procedimento.'
          : 'Assinatura profissional automática desativada para Orientações Pós-Procedimento.'
      );
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao salvar autorização.');
    } finally {
      setSalvandoConfig(false);
    }
  };

  const previaWhatsapp = useMemo(
    () =>
      montarMensagemWhatsAppOrientacoes({
        template: mensagemEditavel,
        nomePaciente: 'Maria Clara',
        linkOrientacoes: 'https://app.lentesemresinamaceio.com.br/orientacoes/ORI-EXEMPLO?token=...',
      }),
    [mensagemEditavel]
  );

  return (
    <div className="space-y-6" data-testid="modelos-orientacoes-manager">
      {/* Cabeçalho e Ações da Biblioteca */}
      <Card>
        <CardHeader className="pb-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-lg">
                <BookOpen className="h-5 w-5 text-amber-600" />
                Modelos de Orientações Clínicas
              </CardTitle>
              <CardDescription className="mt-1">
                Biblioteca editável de orientações pós-procedimento e pós-cirúrgicas. A edição de modelos nunca altera documentos já emitidos ou assinados.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleCarregarModelosIniciais}
                disabled={inicializando}
                data-testid="btn-inicializar-modelos-orientacoes"
              >
                {inicializando ? (
                  <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4 mr-1.5 text-amber-600" />
                )}
                Carregar 13 modelos iniciais
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={abrirNovoModelo}
                data-testid="btn-novo-modelo-orientacao"
              >
                <Plus className="h-4 w-4 mr-1.5" />
                Novo modelo
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {/* Resumo compacto */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-xl border border-border/70 bg-muted/30 p-3">
              <p className="text-xs text-muted-foreground">Modelos ativos</p>
              <p className="text-xl font-bold text-foreground">{resumo.totalAtivos}</p>
            </div>
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3">
              <p className="text-xs text-emerald-700 dark:text-emerald-400">Aprovados pela profissional</p>
              <p className="text-xl font-bold text-emerald-700 dark:text-emerald-400">{resumo.aprovados}</p>
            </div>
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3">
              <p className="text-xs text-amber-700 dark:text-amber-400">Pendentes de revisão</p>
              <p className="text-xl font-bold text-amber-700 dark:text-amber-400">{resumo.pendentes}</p>
            </div>
            <div className="rounded-xl border border-border/70 bg-muted/20 p-3">
              <p className="text-xs text-muted-foreground">Arquivados</p>
              <p className="text-xl font-bold text-muted-foreground">{resumo.arquivados}</p>
            </div>
          </div>

          {resumo.pendentes > 0 && (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/40 bg-amber-50/70 dark:bg-amber-950/30 p-3 text-xs text-amber-900 dark:text-amber-200">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
              <p>
                <strong>Revisão clínica obrigatória:</strong> Modelos marcados como <em>Pendente de revisão</em> são sugestões iniciais sem prescrição medicamentosa. Revise e aprove cada modelo antes de utilizá-lo como padrão na clínica; na emissão individual, o sistema sempre exigirá revisão explícita da profissional.
              </p>
            </div>
          )}

          {/* Filtros */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="relative">
              <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Pesquisar por nome, categoria ou palavra-chave..."
                className="pl-9"
                data-testid="input-busca-modelos-orientacoes"
              />
            </div>
            <Select value={filtroCategoria} onValueChange={setFiltroCategoria}>
              <SelectTrigger data-testid="select-categoria-modelos-orientacoes">
                <SelectValue placeholder="Todas as categorias" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Todas as categorias ({CATEGORIAS_ORDENADAS.length})</SelectItem>
                {CATEGORIAS_ORDENADAS.map(([key, label]) => (
                  <SelectItem key={key} value={key}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={filtroStatus} onValueChange={(v: any) => setFiltroStatus(v)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ativos">Ativos ({resumo.totalAtivos})</SelectItem>
                <SelectItem value="pendentes">Pendentes de revisão ({resumo.pendentes})</SelectItem>
                <SelectItem value="aprovados">Aprovados ({resumo.aprovados})</SelectItem>
                <SelectItem value="arquivados">Arquivados ({resumo.arquivados})</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Lista de modelos */}
          {isLoading ? (
            <div className="flex items-center justify-center py-10 text-sm text-muted-foreground gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              Carregando biblioteca de orientações...
            </div>
          ) : modelosFiltrados.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-8 text-center space-y-3">
              <FileText className="h-8 w-8 mx-auto text-muted-foreground/60" />
              <div>
                <p className="font-medium text-foreground">Nenhum modelo encontrado</p>
                <p className="text-xs text-muted-foreground mt-1">
                  Carregue os 13 modelos iniciais sugeridos ou crie um modelo personalizado para a clínica.
                </p>
              </div>
              {modelos.length === 0 && (
                <Button type="button" variant="outline" size="sm" onClick={handleCarregarModelosIniciais} disabled={inicializando}>
                  <Sparkles className="h-4 w-4 mr-1.5 text-amber-600" />
                  Carregar 13 modelos iniciais
                </Button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {modelosFiltrados.map((m) => {
                const qtdTopicos =
                  m.conteudoEstruturado.orientacoesGerais.length +
                  m.conteudoEstruturado.cuidadosAlimentacao.length +
                  m.conteudoEstruturado.cuidadosHigiene.length +
                  m.conteudoEstruturado.restricoesEspecificas.length +
                  m.conteudoEstruturado.sinaisAlerta.length +
                  m.conteudoEstruturado.quandoContatarClinica.length;
                return (
                  <div
                    key={m.id}
                    className="rounded-xl border border-border/80 bg-card p-3.5 flex flex-col justify-between gap-3"
                    data-testid={`modelo-orientacao-card-${m.categoria}`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="font-semibold text-sm text-foreground leading-snug">{m.titulo}</h4>
                        {m.statusRevisao === 'aprovado_profissional' ? (
                          <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 text-[11px] shrink-0">
                            <CheckCircle2 className="h-3 w-3 mr-1" />
                            Aprovado
                          </Badge>
                        ) : (
                          <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30 text-[11px] shrink-0">
                            <AlertTriangle className="h-3 w-3 mr-1" />
                            Pendente de revisão
                          </Badge>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                        <Badge variant="outline" className="text-[11px] font-normal">
                          {LABELS_CATEGORIA_ORIENTACAO[m.categoria] || m.categoria}
                        </Badge>
                        <span>• {qtdTopicos} orientações</span>
                        {m.isModeloInicial && <span>• Sugestão inicial</span>}
                      </div>
                      {m.revisadoEm && (
                        <p className="text-[11px] text-muted-foreground">
                          Revisado por {m.revisadoPor || 'Profissional'} em{' '}
                          {new Date(m.revisadoEm).toLocaleDateString('pt-BR')}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-border/60">
                      <Button type="button" size="sm" variant="outline" className="h-8 text-xs" onClick={() => abrirEditarModelo(m)}>
                        <Edit3 className="h-3.5 w-3.5 mr-1" />
                        Editar
                      </Button>
                      {m.statusRevisao === 'pendente_revisao' && !m.arquivado && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 text-xs text-emerald-700 border-emerald-500/40 hover:bg-emerald-500/10"
                          onClick={() => handleAprovarRevisao(m)}
                        >
                          <ClipboardCheck className="h-3.5 w-3.5 mr-1" />
                          Aprovar revisão
                        </Button>
                      )}
                      <Button type="button" size="sm" variant="ghost" className="h-8 text-xs" onClick={() => handleDuplicar(m)}>
                        <Copy className="h-3.5 w-3.5 mr-1" />
                        Duplicar
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-8 text-xs text-muted-foreground"
                        onClick={() => handleAlternarArquivo(m)}
                      >
                        <Archive className="h-3.5 w-3.5 mr-1" />
                        {m.arquivado ? 'Reativar' : 'Arquivar'}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Configurações de Assinatura Automática Exclusiva para Orientações (Seção 6) */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="h-5 w-5 text-emerald-600" />
            Autorização de Assinatura Profissional (Orientações)
          </CardTitle>
          <CardDescription>
            Categoria independente dos contratos comerciais. A assinatura automática só será utilizada se você habilitar expressamente esta autorização.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <CompactToggleRow
            id="toggle-auto-assinatura-orientacoes"
            title="Permitir assinatura profissional automática em Orientações Pós-Procedimento"
            infoText="Usa a rubrica oficial salva em Contrato & PIX somente após você marcar a revisão clínica individual do documento. Quando desativado, a profissional assina manualmente em cada emissão."
            checked={config.autorizarAssinaturaAutoProfissional}
            onCheckedChange={handleToggleAutoAssinatura}
            disabled={salvandoConfig}
          />
          {config.autorizarAssinaturaAutoProfissional && config.autorizacaoAssinaturaProfissionalEm && (
            <p className="text-xs text-emerald-700 dark:text-emerald-400">
              Autorização registrada por {config.autorizacaoAssinaturaProfissionalPor || 'Profissional'} em{' '}
              {new Date(config.autorizacaoAssinaturaProfissionalEm).toLocaleString('pt-BR')}.
            </p>
          )}
          {!configContrato?.assinaturaPadraoDentista && (
            <p className="text-xs text-muted-foreground">
              Nenhuma rubrica padrão salva encontrada em <strong>Contrato &amp; PIX</strong>; enquanto não houver rubrica salva, a assinatura será coletada manualmente no momento da emissão.
            </p>
          )}
        </CardContent>
      </Card>

      {/* Modelo Editável de Mensagem do WhatsApp (Seção 8) */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <MessageSquare className="h-5 w-5 text-emerald-600" />
                Mensagem Padrão de Envio pelo WhatsApp
              </CardTitle>
              <CardDescription>
                Variáveis disponíveis: <code className="text-xs bg-muted px-1 py-0.5 rounded">{'{{nome_paciente}}'}</code> e{' '}
                <code className="text-xs bg-muted px-1 py-0.5 rounded">{'{{link_orientacoes}}'}</code>.
              </CardDescription>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setMsgWhatsapp(MENSAGEM_WHATSAPP_ORIENTACOES_PADRAO)}
            >
              <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
              Restaurar padrão
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="msg-whatsapp-orientacoes">Texto editável</Label>
              <Textarea
                id="msg-whatsapp-orientacoes"
                rows={9}
                value={mensagemEditavel}
                onChange={(e) => setMsgWhatsapp(e.target.value)}
                data-testid="textarea-whatsapp-orientacoes"
              />
              <Button
                type="button"
                size="sm"
                onClick={handleSalvarMensagemWhatsapp}
                disabled={salvandoConfig}
                data-testid="btn-salvar-whatsapp-orientacoes"
              >
                {salvandoConfig && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
                Salvar mensagem do WhatsApp
              </Button>
            </div>
            <div className="space-y-2">
              <Label>Prévia para o paciente</Label>
              <div className="rounded-xl border border-emerald-500/25 bg-emerald-50/40 dark:bg-emerald-950/20 p-3.5 text-xs whitespace-pre-wrap leading-relaxed text-foreground">
                {previaWhatsapp}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Modal de Criação / Edição de Modelo */}
      <Dialog open={modalAberto} onOpenChange={setModalAberto}>
        <DialogContent mobileFullScreen className="max-w-3xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{form.id ? 'Editar modelo de orientações' : 'Novo modelo de orientações clínicas'}</DialogTitle>
            <DialogDescription>
              Escreva uma orientação por linha em cada seção. Nenhuma alteração afeta documentos já emitidos ou assinados.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Título do modelo *</Label>
                <Input
                  value={form.titulo}
                  onChange={(e) => setForm((f) => ({ ...f, titulo: e.target.value }))}
                  placeholder="Ex.: Orientações Pós-Gengivoplastia"
                  data-testid="input-titulo-modelo-orientacao"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Categoria clínica *</Label>
                <Select
                  value={form.categoria}
                  onValueChange={(v: CategoriaOrientacaoClinica) => setForm((f) => ({ ...f, categoria: v }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CATEGORIAS_ORDENADAS.map(([k, label]) => (
                      <SelectItem key={k} value={k}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Palavras-chave (separadas por vírgula)</Label>
                <Input
                  value={form.palavrasChaveTexto}
                  onChange={(e) => setForm((f) => ({ ...f, palavrasChaveTexto: e.target.value }))}
                  placeholder="ex.: gengivoplastia, gengiva, cirurgia"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Status de revisão profissional</Label>
                <Select
                  value={form.statusRevisao}
                  onValueChange={(v: StatusRevisaoModelo) => setForm((f) => ({ ...f, statusRevisao: v }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="aprovado_profissional">Aprovado pela profissional responsável</SelectItem>
                    <SelectItem value="pendente_revisao">Sugestão pendente de revisão</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Orientações gerais (1 por linha)</Label>
                <Textarea
                  rows={4}
                  value={form.orientacoesGerais}
                  onChange={(e) => setForm((f) => ({ ...f, orientacoesGerais: e.target.value }))}
                  placeholder="Repouse nas primeiras 24 horas..."
                />
              </div>
              <div className="space-y-1.5">
                <Label>Cuidados com alimentação (1 por linha)</Label>
                <Textarea
                  rows={4}
                  value={form.cuidadosAlimentacao}
                  onChange={(e) => setForm((f) => ({ ...f, cuidadosAlimentacao: e.target.value }))}
                  placeholder="Prefira alimentos frios e pastosos..."
                />
              </div>
              <div className="space-y-1.5">
                <Label>Cuidados com higiene (1 por linha)</Label>
                <Textarea
                  rows={4}
                  value={form.cuidadosHigiene}
                  onChange={(e) => setForm((f) => ({ ...f, cuidadosHigiene: e.target.value }))}
                  placeholder="Escove delicadamente com escova ultramacia..."
                />
              </div>
              <div className="space-y-1.5">
                <Label>Restrições específicas (1 por linha)</Label>
                <Textarea
                  rows={4}
                  value={form.restricoesEspecificas}
                  onChange={(e) => setForm((f) => ({ ...f, restricoesEspecificas: e.target.value }))}
                  placeholder="Evite esforço físico, cigarro e álcool..."
                />
              </div>
              <div className="space-y-1.5">
                <Label>Sinais de alerta (1 por linha)</Label>
                <Textarea
                  rows={4}
                  value={form.sinaisAlerta}
                  onChange={(e) => setForm((f) => ({ ...f, sinaisAlerta: e.target.value }))}
                  placeholder="Febre, sangramento persistente ou dor intensa..."
                />
              </div>
              <div className="space-y-1.5">
                <Label>Quando contatar a clínica (1 por linha)</Label>
                <Textarea
                  rows={4}
                  value={form.quandoContatarClinica}
                  onChange={(e) => setForm((f) => ({ ...f, quandoContatarClinica: e.target.value }))}
                  placeholder="Entre em contato imediatamente diante de qualquer sinal de alerta..."
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Observações padrão da profissional (opcional)</Label>
              <Textarea
                rows={2}
                value={form.observacoesProfissional}
                onChange={(e) => setForm((f) => ({ ...f, observacoesProfissional: e.target.value }))}
                placeholder="Observações complementares (evite prescrição automática de doses/medicamentos)."
              />
            </div>

            {/* Tópicos personalizados */}
            <div className="space-y-2 border-t border-border/60 pt-3">
              <div className="flex items-center justify-between">
                <Label>Tópicos personalizados (opcional)</Label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setForm((f) => ({
                      ...f,
                      topicosPersonalizados: [
                        ...f.topicosPersonalizados,
                        { id: `top_${Date.now()}`, titulo: '', itensTexto: '' },
                      ],
                    }))
                  }
                >
                  <Plus className="h-3.5 w-3.5 mr-1" />
                  Adicionar tópico
                </Button>
              </div>
              {form.topicosPersonalizados.map((t, idx) => (
                <div key={t.id} className="rounded-lg border border-border/70 p-3 space-y-2">
                  <div className="flex items-center gap-2">
                    <Input
                      value={t.titulo}
                      onChange={(e) =>
                        setForm((f) => {
                          const list = [...f.topicosPersonalizados];
                          list[idx] = { ...list[idx], titulo: e.target.value };
                          return { ...f, topicosPersonalizados: list };
                        })
                      }
                      placeholder="Título do tópico (ex.: Uso da placa de proteção)"
                    />
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="text-destructive shrink-0"
                      onClick={() =>
                        setForm((f) => ({
                          ...f,
                          topicosPersonalizados: f.topicosPersonalizados.filter((_, i) => i !== idx),
                        }))
                      }
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                  <Textarea
                    rows={2}
                    value={t.itensTexto}
                    onChange={(e) =>
                      setForm((f) => {
                        const list = [...f.topicosPersonalizados];
                        list[idx] = { ...list[idx], itensTexto: e.target.value };
                        return { ...f, topicosPersonalizados: list };
                      })
                    }
                    placeholder="Um item por linha..."
                  />
                </div>
              ))}
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setModalAberto(false)}>
              Cancelar
            </Button>
            <Button type="button" onClick={handleSalvarModelo} disabled={salvandoModelo} data-testid="btn-salvar-modelo-orientacao">
              {salvandoModelo && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}
              Salvar modelo
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default ModelosOrientacoesManager;
