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
  BookMarked,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Clock,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileEdit,
  FileJson,
  FilePlus2,
  FileUp,
  GitBranch,
  History,
  Loader2,
  MessageCircle,
  MoreVertical,
  PenTool,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Star,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import { useConfigOrientacoes } from '@/hooks/useOrientacoesPos';
import {
  useBibliotecaModelosClinicos,
  useCentralDocumentosClinicos,
} from '@/hooks/useCentralDocumentosClinicos';
import { baixarCentralDocumentoClinicoPdf } from '@/utils/centralDocumentosClinicosPdf';
import {
  CATALOGO_INICIAL_MODELOS_CLINICOS,
  LABELS_GRUPO_DOCUMENTO,
  LABELS_STATUS_CENTRAL,
  construirUrlPublicaDocumentoCentral,
  montarMensagemWhatsAppCentral,
  obterLabelStatusCentral,
  type DocumentoClinicoCentral,
  type GrupoDocumentoClinico,
  type ModoCriacaoDocumento,
  type StatusDocumentoCentral,
} from '@/utils/centralDocumentosClinicosEngine';
import CentralDocumentoClinicoModal from './CentralDocumentoClinicoModal';
import PatientOrientacoesPos from '@/components/orientacoes/PatientOrientacoesPos';
import type { Paciente } from '@/types';

interface Props {
  paciente: Paciente;
  categoriaInicial?: 'documentos' | 'orientacoes_pos';
}

type VisaoCentral =
  | 'historico'
  | 'rascunhos'
  | 'aguardando_assinatura'
  | 'assinados'
  | 'biblioteca'
  | 'meus_modelos';

const badgePorStatus = (st: StatusDocumentoCentral): string => {
  switch (st) {
    case 'concluido':
      return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30';
    case 'assinatura_paciente_pendente':
      return 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30';
    case 'assinatura_profissional_pendente':
    case 'revisao_pendente':
      return 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30';
    case 'recusa_registrada':
      return 'bg-orange-500/15 text-orange-800 dark:text-orange-300 border-orange-500/30';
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
  const [y, m, d] = String(iso).slice(0, 10).split('-');
  return y && m && d ? `${d}/${m}/${y}` : iso;
};

const limparTel = (tel?: string | null): string => {
  const d = String(tel || '').replace(/\D/g, '');
  return d ? (d.startsWith('55') ? d : `55${d}`) : '';
};

const PatientCentralDocumentosClinicos: React.FC<Props> = ({
  paciente,
  categoriaInicial = 'documentos',
}) => {
  const [categoriaAtiva, setCategoriaAtiva] = useState<'documentos' | 'orientacoes_pos'>(categoriaInicial);
  const [visao, setVisao] = useState<VisaoCentral>('historico');

  React.useEffect(() => {
    setCategoriaAtiva(categoriaInicial);
  }, [categoriaInicial]);

  const {
    documentos,
    isLoading,
    criarNovaVersao,
    revogarLinkPublico,
    cancelarDocumento,
    registrarCompartilhamentoWhatsapp,
  } = useCentralDocumentosClinicos(paciente.id, categoriaAtiva === 'documentos');
  const {
    modelos,
    isLoading: carregandoModelos,
    importarBibliotecaCompleta,
    alternarFavorito,
  } = useBibliotecaModelosClinicos(categoriaAtiva === 'documentos');
  const { config: configOrientacoes } = useConfigOrientacoes(true);

  const [busca, setBusca] = useState('');
  const [filtroGrupo, setFiltroGrupo] = useState<string>('todos');
  const [filtroStatus, setFiltroStatus] = useState<string>('todos');
  const [somenteFavoritos, setSomenteFavoritos] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [docEdicao, setDocEdicao] = useState<DocumentoClinicoCentral | null>(null);
  const [grupoNovo, setGrupoNovo] = useState<GrupoDocumentoClinico | undefined>(undefined);
  const [modoNovo, setModoNovo] = useState<ModoCriacaoDocumento>('modelo_existente');
  const [modeloPreCodigo, setModeloPreCodigo] = useState<string | undefined>(undefined);
  const [ocupadoId, setOcupadoId] = useState<string | null>(null);

  const contadores = useMemo(() => {
    const rascunhos = documentos.filter((d) =>
      ['rascunho', 'revisao_pendente', 'assinatura_profissional_pendente'].includes(d.status)
    ).length;
    const aguardando = documentos.filter((d) => d.status === 'assinatura_paciente_pendente').length;
    const assinados = documentos.filter((d) => d.status === 'concluido').length;
    const ativosMod = modelos.filter((m) => !m.arquivado);
    const biblioteca = ativosMod.filter((m) => m.isModeloInicial).length;
    const personalizados = ativosMod.filter((m) => !m.isModeloInicial).length;
    return {
      historico: documentos.length,
      rascunhos,
      aguardando,
      assinados,
      biblioteca,
      personalizados,
    };
  }, [documentos, modelos]);

  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return documentos.filter((d) => {
      if (visao === 'rascunhos' && !['rascunho', 'revisao_pendente', 'assinatura_profissional_pendente'].includes(d.status)) {
        return false;
      }
      if (visao === 'aguardando_assinatura' && d.status !== 'assinatura_paciente_pendente') return false;
      if (visao === 'assinados' && d.status !== 'concluido') return false;
      if (filtroGrupo !== 'todos' && d.grupo !== filtroGrupo) return false;
      if (visao === 'historico' && filtroStatus !== 'todos' && d.status !== filtroStatus) return false;
      if (q) {
        const alvo = `${d.codigoDocumento} ${d.codigoCatalogo} ${d.titulo} ${d.profissionalNome}`.toLowerCase();
        if (!alvo.includes(q)) return false;
      }
      return true;
    });
  }, [documentos, visao, busca, filtroGrupo, filtroStatus]);

  const modelosVisiveis = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return modelos
      .filter((m) => !m.arquivado)
      .filter((m) => {
        if (visao === 'biblioteca' && !m.isModeloInicial) return false;
        if (visao === 'meus_modelos' && m.isModeloInicial) return false;
        if (somenteFavoritos && !m.favorito) return false;
        if (filtroGrupo !== 'todos' && m.grupo !== filtroGrupo) return false;
        if (q) {
          const alvo = `${m.codigoCatalogo} ${m.titulo} ${m.categoriaPersonalizada || ''} ${(m.palavrasChave || []).join(' ')}`.toLowerCase();
          if (!alvo.includes(q)) return false;
        }
        return true;
      });
  }, [modelos, visao, busca, filtroGrupo, somenteFavoritos]);

  const abrirNovo = (opts?: {
    grupo?: GrupoDocumentoClinico;
    modo?: ModoCriacaoDocumento;
    modeloCodigo?: string;
  }) => {
    setDocEdicao(null);
    setGrupoNovo(opts?.grupo);
    setModoNovo(opts?.modo || 'modelo_existente');
    setModeloPreCodigo(opts?.modeloCodigo);
    setModalOpen(true);
  };

  const handleWhatsapp = async (doc: DocumentoClinicoCentral) => {
    if (!doc.tokenPublico || doc.tokenRevogadoEm) {
      toast.error('Link público indisponível ou revogado.');
      return;
    }
    const link = construirUrlPublicaDocumentoCentral(doc.codigoDocumento, doc.tokenPublico);
    const msg = montarMensagemWhatsAppCentral({
      template:
        doc.grupo === 'orientacao_pos_procedimento' ? configOrientacoes.mensagemWhatsappPadrao : undefined,
      nomePaciente: paciente.nome,
      tituloDocumento: doc.titulo,
      linkDocumento: link,
      isOrientacao: doc.grupo === 'orientacao_pos_procedimento',
    });
    const tel = limparTel(paciente.telefone);
    window.open(
      tel ? `https://wa.me/${tel}?text=${encodeURIComponent(msg)}` : `https://wa.me/?text=${encodeURIComponent(msg)}`,
      '_blank',
      'noopener,noreferrer'
    );
    try {
      await registrarCompartilhamentoWhatsapp(doc);
    } catch {}
  };

  const handleExportarJson = (doc: DocumentoClinicoCentral) => {
    const { tokenPublico: _omitToken, verificacaoIdentidadeHash: _omitHash, ...exportSafe } = doc;
    const blob = new Blob([JSON.stringify(exportSafe, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${doc.codigoDocumento}_v${doc.versao}_auditoria.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast.success('Registro exportado em JSON (sem tokens secretos).');
  };

  const isVisaoModelos = visao === 'biblioteca' || visao === 'meus_modelos';

  return (
    <div className="space-y-4" data-testid="patient-central-documentos-clinicos">
      {/* Navegação principal preservada */}
      <div
        className="inline-flex flex-wrap items-center gap-1.5 rounded-xl border border-border bg-muted/40 p-1 w-full sm:w-auto"
        role="tablist"
        aria-label="Categorias da Central Clínica"
        data-testid="central-clinica-categorias"
      >
        <button
          type="button"
          role="tab"
          aria-selected={categoriaAtiva === 'documentos'}
          onClick={() => setCategoriaAtiva('documentos')}
          data-testid="central-cat-documentos"
          className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold min-h-[38px] transition-all ${
            categoriaAtiva === 'documentos'
              ? 'bg-background text-foreground shadow-xs border border-border/70'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <BookOpen className="h-3.5 w-3.5 text-amber-600 shrink-0" />
          <span>Termos, TCLEs e Evoluções</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={categoriaAtiva === 'orientacoes_pos'}
          onClick={() => setCategoriaAtiva('orientacoes_pos')}
          data-testid="central-cat-orientacoes"
          className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold min-h-[38px] transition-all ${
            categoriaAtiva === 'orientacoes_pos'
              ? 'bg-background text-foreground shadow-xs border border-border/70'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <ClipboardCheck className="h-3.5 w-3.5 text-amber-600 shrink-0" />
          <span>Orientações Pós-Procedimento</span>
        </button>
      </div>

      {categoriaAtiva === 'orientacoes_pos' ? (
        <PatientOrientacoesPos paciente={paciente} />
      ) : (
        <>
          {/* Cabeçalho + Botão Destacado "+ Novo Documento" com 4 modos de criação */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
            <div>
              <h3 className="text-base font-semibold text-foreground flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-amber-600" />
                Central de Documentos Clínicos Personalizáveis
              </h3>
              <p className="text-xs text-muted-foreground">
                26 modelos com preenchimento inteligente + criação livre, documentos avulsos, importação e assinatura (guarda 20 anos — Lei 13.787/2018).
              </p>
            </div>

            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                className="font-semibold shadow-xs"
                onClick={() => abrirNovo({ modo: 'modelo_existente' })}
                data-testid="btn-novo-doc-central-paciente"
              >
                <Plus className="h-4 w-4 mr-1.5" />
                + Novo Documento
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="px-2"
                    aria-label="Mais modos de criação"
                    data-testid="btn-modos-novo-documento"
                  >
                    <ChevronDown className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuItem onClick={() => abrirNovo({ modo: 'do_zero' })}>
                    <FilePlus2 className="h-4 w-4 mr-2 text-emerald-600" />
                    Criar documento do zero
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => abrirNovo({ modo: 'modelo_existente' })}>
                    <BookOpen className="h-4 w-4 mr-2 text-amber-600" />
                    Utilizar modelo existente
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => abrirNovo({ modo: 'avulso' })}>
                    <PenTool className="h-4 w-4 mr-2 text-blue-600" />
                    Criar documento avulso
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => abrirNovo({ modo: 'importado' })}>
                    <FileUp className="h-4 w-4 mr-2 text-purple-600" />
                    Importar documento (.docx/.pdf)
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>

          {/* Reorganização da Central (Abas unificadas: Histórico, Rascunhos, Aguardando, Assinados, Biblioteca, Meus Modelos) */}
          <div className="flex flex-wrap items-center gap-1.5" data-testid="central-visoes-navegacao">
            {(
              [
                { id: 'historico', label: 'Histórico', count: contadores.historico, icon: History },
                { id: 'aguardando_assinatura', label: 'Aguardando assinatura', count: contadores.aguardando, icon: Clock },
                { id: 'rascunhos', label: 'Rascunhos', count: contadores.rascunhos, icon: FileEdit },
                { id: 'assinados', label: 'Assinados', count: contadores.assinados, icon: CheckCircle2 },
                { id: 'biblioteca', label: 'Biblioteca (26)', count: contadores.biblioteca, icon: BookOpen },
                { id: 'meus_modelos', label: 'Meus modelos', count: contadores.personalizados, icon: BookMarked },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const ativo = visao === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setVisao(tab.id)}
                  data-testid={`central-visao-${tab.id}`}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    ativo
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border/70 bg-card text-muted-foreground hover:text-foreground hover:bg-muted/40'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{tab.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0 text-[10px] font-bold ${
                      ativo ? 'bg-primary-foreground/20 text-primary-foreground' : 'bg-muted text-foreground'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Barra de pesquisa e filtros */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder={isVisaoModelos ? 'Buscar modelo ou palavra-chave...' : 'Buscar código ou título...'}
                className="pl-8 h-9 text-xs"
              />
            </div>
            <Select value={filtroGrupo} onValueChange={setFiltroGrupo}>
              <SelectTrigger className="h-9 text-xs">
                <SelectValue placeholder="Todos os grupos" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos os grupos</SelectItem>
                {Object.entries(LABELS_GRUPO_DOCUMENTO).map(([k, label]) => (
                  <SelectItem key={k} value={k}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {isVisaoModelos ? (
              <Button
                type="button"
                variant={somenteFavoritos ? 'default' : 'outline'}
                size="sm"
                className="h-9 text-xs"
                onClick={() => setSomenteFavoritos((v) => !v)}
              >
                <Star className={`h-3.5 w-3.5 mr-1.5 ${somenteFavoritos ? 'fill-current' : 'text-amber-500'}`} />
                {somenteFavoritos ? 'Exibindo favoritos' : 'Filtrar favoritos'}
              </Button>
            ) : visao === 'historico' ? (
              <Select value={filtroStatus} onValueChange={setFiltroStatus}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Todos os status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todos">Todos os status</SelectItem>
                  {Object.entries(LABELS_STATUS_CENTRAL).map(([k, label]) => (
                    <SelectItem key={k} value={k}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <div className="flex items-center justify-end gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-9 text-xs w-full sm:w-auto"
                  onClick={() => abrirNovo({ modo: 'do_zero' })}
                >
                  <FilePlus2 className="h-3.5 w-3.5 mr-1.5" />
                  Criar do zero
                </Button>
              </div>
            )}
          </div>

          {/* VISÃO DE BIBLIOTECA / MEUS MODELOS PERSONALIZADOS */}
          {isVisaoModelos ? (
            carregandoModelos ? (
              <div className="flex items-center justify-center py-8 text-xs text-muted-foreground gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                Carregando modelos...
              </div>
            ) : modelosVisiveis.length === 0 ? (
              <Card className="border-dashed">
                <CardContent className="py-7 text-center space-y-3">
                  <BookMarked className="h-8 w-8 mx-auto text-muted-foreground/60" />
                  <div>
                    <p className="text-sm font-medium">
                      {visao === 'meus_modelos'
                        ? 'Você ainda não salvou modelos personalizados'
                        : 'Nenhum modelo encontrado'}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      {visao === 'meus_modelos'
                        ? 'Crie um documento do zero ou personalize um modelo existente e clique em "Salvar como novo modelo".'
                        : 'Importe os 26 modelos da biblioteca ou ajuste os filtros.'}
                    </p>
                  </div>
                  <div className="flex flex-wrap justify-center gap-2">
                    {visao === 'biblioteca' && contadores.biblioteca === 0 && (
                      <Button type="button" size="sm" variant="outline" onClick={() => importarBibliotecaCompleta()}>
                        <Sparkles className="h-4 w-4 mr-1.5 text-amber-600" />
                        Importar {CATALOGO_INICIAL_MODELOS_CLINICOS.length} modelos
                      </Button>
                    )}
                    <Button type="button" size="sm" onClick={() => abrirNovo({ modo: 'do_zero' })}>
                      <FilePlus2 className="h-4 w-4 mr-1.5" />
                      Criar documento do zero
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {modelosVisiveis.map((m) => (
                  <Card key={m.id} className="border-border/80">
                    <CardContent className="p-3.5 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-mono text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                              {m.codigoCatalogo}
                            </span>
                            <Badge variant="outline" className="text-[10px]">
                              {LABELS_GRUPO_DOCUMENTO[m.grupo]}
                            </Badge>
                            {m.categoriaPersonalizada && (
                              <Badge variant="secondary" className="text-[10px]">
                                {m.categoriaPersonalizada}
                              </Badge>
                            )}
                          </div>
                          <p className="text-sm font-medium text-foreground leading-snug">{m.titulo}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => alternarFavorito(m.id, !m.favorito)}
                          className="p-1 rounded-md hover:bg-muted shrink-0"
                          title={m.favorito ? 'Remover dos favoritos' : 'Favoritar'}
                        >
                          <Star
                            className={`h-4 w-4 ${
                              m.favorito ? 'fill-amber-500 text-amber-500' : 'text-muted-foreground'
                            }`}
                          />
                        </button>
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-border/50">
                        <span className="text-[11px] text-muted-foreground">
                          {(m.camposVariaveis || []).filter((c) => Boolean(c.textoPadrao)).length} sugestão(ões) pronta(s)
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          className="h-7 text-xs"
                          onClick={() => abrirNovo({ modo: 'modelo_existente', modeloCodigo: m.codigoCatalogo })}
                        >
                          <Zap className="h-3.5 w-3.5 mr-1" />
                          Emitir rápido
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )
          ) : isLoading ? (
            <div className="flex items-center justify-center py-8 text-xs text-muted-foreground gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              Carregando Central Clínica...
            </div>
          ) : filtrados.length === 0 ? (
            <Card className="border-dashed">
              <CardContent className="py-7 text-center space-y-3">
                <BookOpen className="h-8 w-8 mx-auto text-muted-foreground/60" />
                <div>
                  <p className="text-sm font-medium text-foreground">
                    Nenhum documento encontrado nesta aba
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Emita TCLEs com preenchimento inteligente, crie documentos do zero, termos avulsos ou importe arquivos existentes.
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => abrirNovo({ modo: 'modelo_existente', grupo: 'consentimento_previo' })}
                  >
                    TCLE Prévio
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => abrirNovo({ modo: 'do_zero' })}
                  >
                    Criar do zero
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => abrirNovo({ modo: 'avulso' })}
                  >
                    Documento avulso
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => abrirNovo({ modo: 'importado' })}
                  >
                    Importar arquivo
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-2.5">
              {filtrados.map((doc) => {
                const linkPublico =
                  doc.tokenPublico && !doc.tokenRevogadoEm
                    ? construirUrlPublicaDocumentoCentral(doc.codigoDocumento, doc.tokenPublico)
                    : '';
                const ocupado = ocupadoId === doc.id;
                return (
                  <Card key={doc.id} className="border-border/80" data-testid={`central-doc-card-${doc.codigoDocumento}`}>
                    <CardContent className="p-3.5 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-xs font-semibold">{doc.codigoDocumento}</span>
                            <Badge variant="outline" className="text-[10px]">
                              v{doc.versao}
                            </Badge>
                            <Badge variant="secondary" className="text-[10px]">
                              {LABELS_GRUPO_DOCUMENTO[doc.grupo]}
                            </Badge>
                            <Badge className={`text-[11px] ${badgePorStatus(doc.status)}`}>
                              {obterLabelStatusCentral(doc)}
                            </Badge>
                          </div>
                          <p className="text-sm font-medium text-foreground leading-snug">{doc.titulo}</p>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                            <span className="inline-flex items-center gap-1">
                              <Calendar className="h-3 w-3" />
                              Emissão: {formatarDataBr(doc.dataEmissao)}
                            </span>
                            <span>{doc.profissionalNome}</span>
                            {doc.retencaoMinimaAte && <span>Guarda até {formatarDataBr(doc.retencaoMinimaAte)}</span>}
                          </div>
                        </div>

                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button type="button" size="icon" variant="ghost" className="h-8 w-8 shrink-0">
                              <MoreVertical className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            {(doc.status === 'rascunho' || doc.status === 'revisao_pendente') && (
                              <DropdownMenuItem
                                onClick={() => {
                                  setDocEdicao(doc);
                                  setModeloPreCodigo(undefined);
                                  setModalOpen(true);
                                }}
                              >
                                <Edit3 className="h-3.5 w-3.5 mr-2" />
                                Continuar edição
                              </DropdownMenuItem>
                            )}
                            {linkPublico && doc.status !== 'rascunho' && doc.status !== 'cancelado' && (
                              <>
                                <DropdownMenuItem onClick={() => handleWhatsapp(doc)}>
                                  <MessageCircle className="h-3.5 w-3.5 mr-2 text-emerald-600" />
                                  Enviar pelo WhatsApp
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onClick={async () => {
                                    await navigator.clipboard.writeText(linkPublico);
                                    toast.success('Link copiado!');
                                  }}
                                >
                                  <Copy className="h-3.5 w-3.5 mr-2" />
                                  Copiar link
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onClick={() => window.open(linkPublico, '_blank', 'noopener,noreferrer')}
                                >
                                  <ExternalLink className="h-3.5 w-3.5 mr-2" />
                                  Abrir página pública
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onClick={async () => {
                                    await revogarLinkPublico(doc);
                                    toast.success('Link público revogado.');
                                  }}
                                >
                                  <Ban className="h-3.5 w-3.5 mr-2 text-amber-600" />
                                  Revogar link
                                </DropdownMenuItem>
                              </>
                            )}
                            <DropdownMenuItem
                              onClick={async () => {
                                setOcupadoId(doc.id);
                                try {
                                  await baixarCentralDocumentoClinicoPdf(doc);
                                } finally {
                                  setOcupadoId(null);
                                }
                              }}
                            >
                              <Download className="h-3.5 w-3.5 mr-2" />
                              Baixar PDF
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => handleExportarJson(doc)}>
                              <FileJson className="h-3.5 w-3.5 mr-2" />
                              Exportar JSON de auditoria
                            </DropdownMenuItem>
                            {(doc.status === 'concluido' ||
                              doc.status === 'recusa_registrada' ||
                              doc.status === 'assinatura_paciente_pendente') && (
                              <>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  onClick={async () => {
                                    setOcupadoId(doc.id);
                                    try {
                                      const nova = await criarNovaVersao(doc);
                                      toast.success(
                                        `Versão v${nova.versao} criada; v${doc.versao} preservada como substituída.`
                                      );
                                      setDocEdicao(nova);
                                      setModeloPreCodigo(undefined);
                                      setModalOpen(true);
                                    } finally {
                                      setOcupadoId(null);
                                    }
                                  }}
                                >
                                  <GitBranch className="h-3.5 w-3.5 mr-2 text-purple-600" />
                                  Retificar (nova versão v{doc.versao + 1})
                                </DropdownMenuItem>
                              </>
                            )}
                            {doc.status !== 'concluido' &&
                              doc.status !== 'recusa_registrada' &&
                              doc.status !== 'cancelado' &&
                              doc.status !== 'substituido' && (
                                <>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem
                                    className="text-destructive focus:text-destructive"
                                    onClick={() => cancelarDocumento(doc)}
                                  >
                                    <Ban className="h-3.5 w-3.5 mr-2" />
                                    Cancelar
                                  </DropdownMenuItem>
                                </>
                              )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>

                      {/* Rastros verificáveis */}
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                        {doc.assinadoProfissionalEm && (
                          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 className="h-3 w-3" />
                            Profissional assinou em {new Date(doc.assinadoProfissionalEm).toLocaleString('pt-BR')}
                          </span>
                        )}
                        {doc.compartilhadoWhatsappEm && (
                          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                            <Send className="h-3 w-3" />
                            WhatsApp em {new Date(doc.compartilhadoWhatsappEm).toLocaleString('pt-BR')}
                          </span>
                        )}
                        {doc.visualizadoPacienteEm && (
                          <span className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400">
                            <Eye className="h-3 w-3" />
                            Visualizado em {new Date(doc.visualizadoPacienteEm).toLocaleString('pt-BR')}
                          </span>
                        )}
                        {doc.assinadoPacienteEm && (
                          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                            <CheckCircle2 className="h-3 w-3" />
                            Paciente ({doc.assinaturaPaciente?.assinanteNome}) assinou em{' '}
                            {new Date(doc.assinadoPacienteEm).toLocaleString('pt-BR')}
                          </span>
                        )}
                        {doc.status === 'recusa_registrada' && doc.recusaRegistro && (
                          <span className="text-orange-700 dark:text-orange-400 font-medium">
                            Recusa registrada sem assinatura: {doc.recusaRegistro.motivo}
                          </span>
                        )}
                        {doc.pdfStoragePath && (
                          <span className="inline-flex items-center gap-1">
                            <ShieldCheck className="h-3 w-3 text-emerald-600" />
                            PDF arquivado
                          </span>
                        )}
                      </div>

                      {/* Ações principais */}
                      <div className="flex flex-wrap gap-2 pt-1 border-t border-border/50">
                        {(doc.status === 'rascunho' || doc.status === 'revisao_pendente') && (
                          <Button
                            type="button"
                            size="sm"
                            className="h-8 text-xs"
                            onClick={() => {
                              setDocEdicao(doc);
                              setModeloPreCodigo(undefined);
                              setModalOpen(true);
                            }}
                          >
                            <Edit3 className="h-3.5 w-3.5 mr-1.5" />
                            Revisar e assinar
                          </Button>
                        )}
                        {doc.status === 'assinatura_paciente_pendente' && (
                          <>
                            <Button
                              type="button"
                              size="sm"
                              className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                              onClick={() => handleWhatsapp(doc)}
                              disabled={!linkPublico}
                            >
                              <MessageCircle className="h-3.5 w-3.5 mr-1.5" />
                              {doc.compartilhadoWhatsappEm ? 'Reenviar WhatsApp' : 'Enviar pelo WhatsApp'}
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-8 text-xs"
                              disabled={ocupado}
                              onClick={async () => {
                                setOcupadoId(doc.id);
                                try {
                                  await baixarCentralDocumentoClinicoPdf(doc);
                                } finally {
                                  setOcupadoId(null);
                                }
                              }}
                            >
                              {ocupado ? (
                                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                              ) : (
                                <Download className="h-3.5 w-3.5 mr-1.5" />
                              )}
                              PDF (Dra.)
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-8 text-xs"
                              onClick={() => {
                                setDocEdicao(doc);
                                setModeloPreCodigo(undefined);
                                setModalOpen(true);
                              }}
                            >
                              Opções / Presencial
                            </Button>
                          </>
                        )}
                        {(doc.status === 'concluido' || doc.status === 'recusa_registrada') && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 text-xs"
                            disabled={ocupado}
                            onClick={async () => {
                              setOcupadoId(doc.id);
                              try {
                                await baixarCentralDocumentoClinicoPdf(doc);
                              } finally {
                                setOcupadoId(null);
                              }
                            }}
                          >
                            {ocupado ? (
                              <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                            ) : (
                              <Download className="h-3.5 w-3.5 mr-1.5" />
                            )}
                            Baixar PDF oficial
                          </Button>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}

          <CentralDocumentoClinicoModal
            open={modalOpen}
            onOpenChange={setModalOpen}
            paciente={paciente}
            documentoInicial={docEdicao}
            grupoInicial={grupoNovo}
            modoCriacaoInicial={modoNovo}
            modeloPreSelecionadoCodigo={modeloPreCodigo}
          />
        </>
      )}
    </div>
  );
};

export default PatientCentralDocumentosClinicos;
