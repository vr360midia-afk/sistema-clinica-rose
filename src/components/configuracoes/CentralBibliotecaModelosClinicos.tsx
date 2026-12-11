import React, { useMemo, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Checkbox } from '@/components/ui/checkbox';
import {
  AlertTriangle,
  Archive,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Edit3,
  FileLock2,
  GitBranch,
  Loader2,
  Plus,
  Scale,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
} from 'lucide-react';
import { toast } from 'sonner';
import { useBibliotecaModelosClinicos } from '@/hooks/useCentralDocumentosClinicos';
import {
  CATALOGO_INICIAL_MODELOS_CLINICOS,
  LABELS_GRUPO_DOCUMENTO,
  MATRIZ_NORMATIVA_ASSINATURAS_V440,
  MODELOS_PRESERVADOS_OFICIAIS,
  type CampoVariavelModelo,
  type GrupoDocumentoClinico,
  type ModeloClinicoBiblioteca,
} from '@/utils/centralDocumentosClinicosEngine';

const GRUPOS = Object.entries(LABELS_GRUPO_DOCUMENTO) as Array<[GrupoDocumentoClinico, string]>;

interface FormState {
  id?: string;
  versaoAtual: number;
  criarNovaVersao: boolean;
  codigoCatalogo: string;
  grupo: GrupoDocumentoClinico;
  categoria: string;
  titulo: string;
  subtitulo: string;
  palavrasChaveTexto: string;
  corpoTemplate: string;
  blocoDeclaracao: string;
  sugestoesRevisao: string;
  exigeAssinaturaPaciente: boolean;
  permiteRecusaSemAssinatura: boolean;
  bloqueiaRetroativo: boolean;
  camposVariaveis: CampoVariavelModelo[];
}

const formVazio = (): FormState => ({
  versaoAtual: 1,
  criarNovaVersao: false,
  codigoCatalogo: `MOD-CUST-${Date.now().toString().slice(-4)}`,
  grupo: 'orientacao_pos_procedimento',
  categoria: 'personalizado',
  titulo: '',
  subtitulo: '',
  palavrasChaveTexto: '',
  corpoTemplate: '',
  blocoDeclaracao: '',
  sugestoesRevisao: '',
  exigeAssinaturaPaciente: true,
  permiteRecusaSemAssinatura: false,
  bloqueiaRetroativo: false,
  camposVariaveis: [],
});

const modeloParaForm = (m: ModeloClinicoBiblioteca): FormState => ({
  id: m.id,
  versaoAtual: m.versao || 1,
  criarNovaVersao: false,
  codigoCatalogo: m.codigoCatalogo,
  grupo: m.grupo,
  categoria: m.categoria,
  titulo: m.titulo,
  subtitulo: m.subtitulo || '',
  palavrasChaveTexto: (m.palavrasChave || []).join(', '),
  corpoTemplate: m.corpoTemplate,
  blocoDeclaracao: m.blocoDeclaracao,
  sugestoesRevisao: m.sugestoesRevisao || '',
  exigeAssinaturaPaciente: m.exigeAssinaturaPaciente,
  permiteRecusaSemAssinatura: m.permiteRecusaSemAssinatura,
  bloqueiaRetroativo: m.bloqueiaRetroativo,
  camposVariaveis: m.camposVariaveis || [],
});

const CentralBibliotecaModelosClinicos: React.FC = () => {
  const {
    modelos,
    isLoading,
    importarBibliotecaCompleta,
    salvarModelo,
    duplicarModelo,
    alternarFavorito,
    aprovarRevisao,
    alternarArquivar,
  } = useBibliotecaModelosClinicos(true);

  const [busca, setBusca] = useState('');
  const [filtroGrupo, setFiltroGrupo] = useState<string>('todos');
  const [filtroStatus, setFiltroStatus] = useState<'ativos' | 'favoritos' | 'pendentes' | 'aprovados' | 'arquivados'>('ativos');
  const [importando, setImportando] = useState(false);
  const [mostrarMatrizNormativa, setMostrarMatrizNormativa] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<FormState>(formVazio);
  const [salvando, setSalvando] = useState(false);

  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return modelos.filter((m) => {
      if (filtroStatus === 'arquivados' && !m.arquivado) return false;
      if (filtroStatus !== 'arquivados' && m.arquivado) return false;
      if (filtroStatus === 'favoritos' && !m.favorito) return false;
      if (
        filtroStatus === 'pendentes' &&
        m.statusRevisaoClinica === 'aprovado_clinico' &&
        m.statusRevisaoJuridica === 'aprovado_juridico'
      ) {
        return false;
      }
      if (
        filtroStatus === 'aprovados' &&
        (m.statusRevisaoClinica !== 'aprovado_clinico' || m.statusRevisaoJuridica !== 'aprovado_juridico')
      ) {
        return false;
      }
      if (filtroGrupo !== 'todos' && m.grupo !== filtroGrupo) return false;
      if (q) {
        const alvo = `${m.codigoCatalogo} ${m.titulo} ${m.categoria} ${(m.palavrasChave || []).join(' ')}`.toLowerCase();
        if (!alvo.includes(q)) return false;
      }
      return true;
    });
  }, [modelos, busca, filtroGrupo, filtroStatus]);

  const stats = useMemo(() => {
    const ativos = modelos.filter((m) => !m.arquivado);
    return {
      ativos: ativos.length,
      favoritos: ativos.filter((m) => m.favorito).length,
      aprovadosClinico: ativos.filter((m) => m.statusRevisaoClinica === 'aprovado_clinico').length,
      aprovadosJuridico: ativos.filter((m) => m.statusRevisaoJuridica === 'aprovado_juridico').length,
      arquivados: modelos.filter((m) => m.arquivado).length,
    };
  }, [modelos]);

  const handleImportar = async () => {
    setImportando(true);
    try {
      await importarBibliotecaCompleta();
    } catch {
      // toast no hook
    } finally {
      setImportando(false);
    }
  };

  const handleSalvar = async () => {
    if (!form.titulo.trim() || !form.corpoTemplate.trim()) {
      toast.error('Informe título e texto do modelo clínico.');
      return;
    }
    setSalvando(true);
    try {
      await salvarModelo({
        id: form.id,
        criarNovaVersao: form.criarNovaVersao,
        versaoAtual: form.versaoAtual,
        codigoCatalogo: form.codigoCatalogo,
        grupo: form.grupo,
        categoria: form.categoria,
        titulo: form.titulo,
        subtitulo: form.subtitulo,
        palavrasChave: form.palavrasChaveTexto
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        corpoTemplate: form.corpoTemplate,
        blocoDeclaracao: form.blocoDeclaracao,
        sugestoesRevisao: form.sugestoesRevisao,
        exigeAssinaturaPaciente: form.exigeAssinaturaPaciente,
        permiteRecusaSemAssinatura: form.permiteRecusaSemAssinatura,
        bloqueiaRetroativo: form.bloqueiaRetroativo,
        camposVariaveis: form.camposVariaveis,
      });
      toast.success(
        form.criarNovaVersao
          ? `Nova versão v${form.versaoAtual + 1} criada com segurança (versão anterior arquivada).`
          : 'Modelo clínico salvo com sucesso.'
      );
      setModalOpen(false);
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao salvar modelo.');
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="space-y-5" data-testid="central-biblioteca-modelos-clinicos">
      <Card>
        <CardHeader className="pb-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-lg">
                <BookOpen className="h-5 w-5 text-amber-600" />
                Central de Modelos Clínicos e Odontológicos (V4.4.0)
              </CardTitle>
              <CardDescription className="mt-1">
                Biblioteca editável, versionada e favorável com 23 modelos + 3 complementos (TCLEs prévios, Orientações pós-procedimento, Acompanhamento/Recusa, Protocolo de entrega e Evolução interna). Referências CFO 118/2012, CRO-AL, Lei 13.787/2018 e Lei 14.063/2020.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleImportar}
                disabled={importando}
                data-testid="btn-importar-biblioteca-v440"
              >
                {importando ? (
                  <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4 mr-1.5 text-amber-600" />
                )}
                Importar {CATALOGO_INICIAL_MODELOS_CLINICOS.length} modelos da biblioteca
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setForm(formVazio());
                  setModalOpen(true);
                }}
                data-testid="btn-novo-modelo-central-v440"
              >
                <Plus className="h-4 w-4 mr-1.5" />
                Novo modelo
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {/* Aviso ético/jurídico obrigatório da especificação DOCX */}
          <div className="rounded-xl border border-amber-500/40 bg-amber-50/70 dark:bg-amber-950/30 p-3 text-xs text-amber-950 dark:text-amber-200 flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
            <p>
              <strong>Aviso Ético e Jurídico:</strong> Todos os modelos importados iniciam como{' '}
              <strong>PENDENTES DE REVISÃO CLÍNICA E JURÍDICA</strong> (minutas próprias, não certificadas pelo CFO ou CRO). A profissional responsável pode editar integralmente qualquer texto e aprovar individualmente cada modelo antes do uso com pacientes reais.
            </p>
          </div>

          {/* KPIs compactos */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            <div className="rounded-xl border border-border/70 bg-muted/25 p-2.5">
              <p className="text-[11px] text-muted-foreground">Modelos ativos</p>
              <p className="text-lg font-bold text-foreground">{stats.ativos}</p>
            </div>
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-2.5">
              <p className="text-[11px] text-amber-700 dark:text-amber-400">Favoritos</p>
              <p className="text-lg font-bold text-amber-700 dark:text-amber-400">{stats.favoritos}</p>
            </div>
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-2.5">
              <p className="text-[11px] text-emerald-700 dark:text-emerald-400">Revisão clínica OK</p>
              <p className="text-lg font-bold text-emerald-700 dark:text-emerald-400">{stats.aprovadosClinico}</p>
            </div>
            <div className="rounded-xl border border-blue-500/30 bg-blue-500/5 p-2.5">
              <p className="text-[11px] text-blue-700 dark:text-blue-400">Revisão jurídica OK</p>
              <p className="text-lg font-bold text-blue-700 dark:text-blue-400">{stats.aprovadosJuridico}</p>
            </div>
            <div className="rounded-xl border border-border/70 bg-muted/20 p-2.5">
              <p className="text-[11px] text-muted-foreground">Arquivados</p>
              <p className="text-lg font-bold text-muted-foreground">{stats.arquivados}</p>
            </div>
          </div>

          {/* Termos Oficiais Preservados (MOD-02 Lentes & MOD-24 Uso de Imagem) */}
          <div
            className="rounded-xl border border-emerald-500/35 bg-emerald-50/40 dark:bg-emerald-950/20 p-3.5 space-y-2"
            data-testid="bloco-termos-preservados-v440"
          >
            <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
              <FileLock2 className="h-4 w-4 shrink-0" />
              Termos Oficiais Já Existentes — Preservados 100% Intactos (Sem Alteração)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {MODELOS_PRESERVADOS_OFICIAIS.map((item) => (
                <div key={item.codigoCatalogo} className="rounded-lg border border-emerald-500/25 bg-background/80 p-2.5 text-xs space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-foreground">{item.titulo}</span>
                    <Badge variant="outline" className="text-[10px] border-emerald-500/40 text-emerald-700 dark:text-emerald-300">
                      Preservado
                    </Badge>
                  </div>
                  <p className="text-[11px] text-muted-foreground">{item.observacao}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Filtros */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="relative">
              <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar por código, título ou palavra-chave..."
                className="pl-9"
                data-testid="input-busca-biblioteca-v440"
              />
            </div>
            <Select value={filtroGrupo} onValueChange={setFiltroGrupo}>
              <SelectTrigger data-testid="select-grupo-biblioteca-v440">
                <SelectValue placeholder="Todos os grupos" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos os grupos (5)</SelectItem>
                {GRUPOS.map(([k, label]) => (
                  <SelectItem key={k} value={k}>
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
                <SelectItem value="ativos">Ativos ({stats.ativos})</SelectItem>
                <SelectItem value="favoritos">Favoritos ({stats.favoritos})</SelectItem>
                <SelectItem value="pendentes">Pendentes de revisão</SelectItem>
                <SelectItem value="aprovados">Totalmente aprovados</SelectItem>
                <SelectItem value="arquivados">Arquivados ({stats.arquivados})</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Lista de modelos */}
          {isLoading ? (
            <div className="flex items-center justify-center py-10 text-xs text-muted-foreground gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              Carregando biblioteca clínica...
            </div>
          ) : filtrados.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-8 text-center space-y-3">
              <p className="text-sm font-medium text-foreground">Nenhum modelo encontrado nesta visualização</p>
              {modelos.length === 0 && (
                <Button type="button" size="sm" variant="outline" onClick={handleImportar} disabled={importando}>
                  <Sparkles className="h-4 w-4 mr-1.5 text-amber-600" />
                  Importar {CATALOGO_INICIAL_MODELOS_CLINICOS.length} modelos da biblioteca
                </Button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filtrados.map((m) => (
                <div
                  key={m.id}
                  className="rounded-xl border border-border/80 bg-card p-3.5 flex flex-col justify-between gap-2.5"
                  data-testid={`bib-modelo-card-${m.codigoCatalogo}`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-mono text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                            {m.codigoCatalogo}
                          </span>
                          <Badge variant="outline" className="text-[10px]">
                            v{m.versao}
                          </Badge>
                          <Badge variant="secondary" className="text-[10px]">
                            {LABELS_GRUPO_DOCUMENTO[m.grupo]}
                          </Badge>
                        </div>
                        <h4 className="font-semibold text-sm text-foreground mt-1 leading-snug">{m.titulo}</h4>
                      </div>
                      <button
                        type="button"
                        onClick={() => alternarFavorito(m.id, !m.favorito)}
                        className="p-1.5 rounded-lg hover:bg-muted shrink-0"
                        title={m.favorito ? 'Remover dos favoritos' : 'Favoritar modelo'}
                        data-testid={`btn-favorito-${m.codigoCatalogo}`}
                      >
                        <Star
                          className={`h-4 w-4 ${
                            m.favorito ? 'fill-amber-500 text-amber-500' : 'text-muted-foreground'
                          }`}
                        />
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      <Badge
                        className={
                          m.statusRevisaoClinica === 'aprovado_clinico'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 text-[10px]'
                            : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30 text-[10px]'
                        }
                      >
                        Clínica: {m.statusRevisaoClinica === 'aprovado_clinico' ? 'Aprovada' : 'Pendente'}
                      </Badge>
                      <Badge
                        className={
                          m.statusRevisaoJuridica === 'aprovado_juridico'
                            ? 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30 text-[10px]'
                            : 'bg-muted text-muted-foreground border-border text-[10px]'
                        }
                      >
                        Jurídica: {m.statusRevisaoJuridica === 'aprovado_juridico' ? 'Aprovada' : 'Pendente'}
                      </Badge>
                      <Badge variant="outline" className="text-[10px] font-normal">
                        {m.camposVariaveis.filter((c) => c.obrigatorio).length} campos obrig.
                      </Badge>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-border/60">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      onClick={() => {
                        setForm(modeloParaForm(m));
                        setModalOpen(true);
                      }}
                    >
                      <Edit3 className="h-3 w-3 mr-1" />
                      Editar
                    </Button>
                    {m.statusRevisaoClinica !== 'aprovado_clinico' && !m.arquivado && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs text-emerald-700 border-emerald-500/40"
                        onClick={async () => {
                          await aprovarRevisao(m.id, 'clinica');
                          toast.success(`Revisão clínica aprovada: ${m.codigoCatalogo}`);
                        }}
                      >
                        <ClipboardCheck className="h-3 w-3 mr-1" />
                        Aprovar clínica
                      </Button>
                    )}
                    {m.statusRevisaoJuridica !== 'aprovado_juridico' && !m.arquivado && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs text-blue-700 border-blue-500/40"
                        onClick={async () => {
                          await aprovarRevisao(m.id, 'juridica');
                          toast.success(`Revisão jurídica aprovada: ${m.codigoCatalogo}`);
                        }}
                      >
                        <Scale className="h-3 w-3 mr-1" />
                        Aprovar jurídica
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-7 text-xs"
                      onClick={async () => {
                        await duplicarModelo(m);
                        toast.success('Modelo duplicado (pendente de revisão).');
                      }}
                    >
                      <Copy className="h-3 w-3 mr-1" />
                      Duplicar
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-7 text-xs text-muted-foreground"
                      onClick={() => alternarArquivar(m.id, !m.arquivado)}
                    >
                      <Archive className="h-3 w-3 mr-1" />
                      {m.arquivado ? 'Reativar' : 'Arquivar'}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Matriz Normativa e Técnica de Assinaturas (Auditoria Lei 14.063/2020 + CFO + Lei 13.787/2018) */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-blue-600" />
                Matriz Normativa e Técnica das Assinaturas (CFO • CRO-AL • Lei 14.063/2020 • Lei 13.787/2018)
              </CardTitle>
              <CardDescription>
                Transparência regulatória sobre validade probatória, guarda mínima de 20 anos e limites da assinatura eletrônica simples.
              </CardDescription>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setMostrarMatrizNormativa((v) => !v)}
              data-testid="btn-toggle-matriz-normativa"
            >
              {mostrarMatrizNormativa ? 'Ocultar matriz' : 'Ver matriz normativa'}
            </Button>
          </div>
        </CardHeader>
        {mostrarMatrizNormativa && (
          <CardContent className="space-y-3" data-testid="conteudo-matriz-normativa">
            {MATRIZ_NORMATIVA_ASSINATURAS_V440.map((item) => (
              <div key={item.categoria} className="rounded-xl border border-border/80 bg-muted/20 p-3.5 space-y-1.5 text-xs">
                <p className="font-semibold text-foreground">{item.categoria}</p>
                <p className="text-muted-foreground">
                  <strong>Base legal:</strong> {item.baseLegal}
                </p>
                <p className="text-muted-foreground">
                  <strong>Regra operacional:</strong> {item.regraOperacional}
                </p>
                <p className="text-muted-foreground">
                  <strong>Nível técnico atual:</strong> {item.nivelAtualSistema}
                </p>
                <p className="text-amber-800 dark:text-amber-300">
                  <strong>Alerta normativo:</strong> {item.alertaJuridico}
                </p>
              </div>
            ))}
          </CardContent>
        )}
      </Card>

      {/* Modal Editor Versionado */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent mobileFullScreen className="max-w-3xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{form.id ? `Editar ${form.codigoCatalogo} (v${form.versaoAtual})` : 'Novo modelo clínico'}</DialogTitle>
            <DialogDescription>
              Personalize integralmente o texto e as variáveis {'{{...}}'}. Editar modelos nunca altera documentos já emitidos ou assinados.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Título *</Label>
                <Input
                  value={form.titulo}
                  onChange={(e) => setForm((f) => ({ ...f, titulo: e.target.value }))}
                  placeholder="Ex.: TCLE — Procedimento Especial"
                />
              </div>
              <div className="space-y-1">
                <Label>Grupo clínico *</Label>
                <Select
                  value={form.grupo}
                  onValueChange={(v: GrupoDocumentoClinico) => setForm((f) => ({ ...f, grupo: v }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {GRUPOS.map(([k, label]) => (
                      <SelectItem key={k} value={k}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {form.camposVariaveis.length > 0 && (
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">
                  Variáveis disponíveis (clique para inserir no texto):
                </Label>
                <div className="flex flex-wrap gap-1">
                  {form.camposVariaveis.map((c) => (
                    <button
                      key={c.chave}
                      type="button"
                      onClick={() =>
                        setForm((f) => ({ ...f, corpoTemplate: `${f.corpoTemplate} {{${c.chave}}}` }))
                      }
                      className="rounded-md border border-border bg-muted/40 hover:bg-muted px-2 py-0.5 text-[11px] font-mono"
                    >
                      {`{{${c.chave}}}`}
                      {c.obrigatorio ? '*' : ''}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-1">
              <Label>Corpo editável do modelo *</Label>
              <Textarea
                rows={8}
                value={form.corpoTemplate}
                onChange={(e) => setForm((f) => ({ ...f, corpoTemplate: e.target.value }))}
              />
            </div>

            <div className="space-y-1">
              <Label>Bloco de declaração / manifestação de vontade</Label>
              <Textarea
                rows={3}
                value={form.blocoDeclaracao}
                onChange={(e) => setForm((f) => ({ ...f, blocoDeclaracao: e.target.value }))}
              />
            </div>

            <div className="flex flex-wrap gap-4 pt-1">
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <Checkbox
                  checked={form.exigeAssinaturaPaciente}
                  onCheckedChange={(v) => setForm((f) => ({ ...f, exigeAssinaturaPaciente: Boolean(v) }))}
                />
                Exige assinatura do paciente
              </label>
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <Checkbox
                  checked={form.permiteRecusaSemAssinatura}
                  onCheckedChange={(v) => setForm((f) => ({ ...f, permiteRecusaSemAssinatura: Boolean(v) }))}
                />
                Permite registrar recusa sem assinatura
              </label>
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <Checkbox
                  checked={form.bloqueiaRetroativo}
                  onCheckedChange={(v) => setForm((f) => ({ ...f, bloqueiaRetroativo: Boolean(v) }))}
                />
                Consentimento prévio (não retroativo)
              </label>
            </div>

            {form.id && (
              <label className="flex items-center gap-2 rounded-lg border border-purple-500/30 bg-purple-500/5 p-2.5 text-xs cursor-pointer">
                <Checkbox
                  checked={form.criarNovaVersao}
                  onCheckedChange={(v) => setForm((f) => ({ ...f, criarNovaVersao: Boolean(v) }))}
                />
                <GitBranch className="h-3.5 w-3.5 text-purple-600" />
                <span>
                  Salvar como <strong>nova versão v{form.versaoAtual + 1}</strong> (arquivando a versão v{form.versaoAtual} anterior)
                </span>
              </label>
            )}
          </div>

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="button" onClick={handleSalvar} disabled={salvando}>
              {salvando && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}
              Salvar modelo
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default CentralBibliotecaModelosClinicos;
