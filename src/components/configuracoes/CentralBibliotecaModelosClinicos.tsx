import React, { Suspense, useMemo, useRef, useState } from 'react';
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
  ArrowDown,
  ArrowUp,
  BookOpen,
  ClipboardCheck,
  Copy,
  Edit3,
  FileLock2,
  FileUp,
  GitBranch,
  History,
  Loader2,
  Plus,
  Power,
  RotateCcw,
  Scale,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Star,
  Trash2,
  Type,
} from 'lucide-react';
import { toast } from 'sonner';
import { useBibliotecaModelosClinicos } from '@/hooks/useCentralDocumentosClinicos';
import {
  CATALOGO_INICIAL_MODELOS_CLINICOS,
  LABELS_GRUPO_DOCUMENTO,
  MATRIZ_NORMATIVA_ASSINATURAS_V440,
  MODELOS_PRESERVADOS_OFICIAIS,
  obterModeloOriginalCatalogo,
  type CampoVariavelModelo,
  type ConfigVisualDocumento,
  type GrupoDocumentoClinico,
  type ModeloClinicoBiblioteca,
  type ModoEmissaoDocumento,
  type ObrigatoriedadeCampo,
  type TipoCampoModelo,
} from '@/utils/centralDocumentosClinicosEngine';
import { importarArquivoParaDocumentoClinico } from '@/utils/documentoImportacaoEngine';
const EditorVisualDocumentoClinico = React.lazy(
  () => import('@/components/documentos-clinicos/EditorVisualDocumentoClinico')
);

const GRUPOS = Object.entries(LABELS_GRUPO_DOCUMENTO) as Array<[GrupoDocumentoClinico, string]>;

const ORIGENS_AUTO_OPCOES: Array<{ value: string; label: string }> = [
  { value: 'nenhuma', label: 'Manual / Sugestão do modelo' },
  { value: 'procedimentos_planejados', label: 'Planejamento / Orçamento aprovado' },
  { value: 'procedimentos_realizados', label: 'Procedimentos realizados (Prontuário)' },
  { value: 'regiao_tratada', label: 'Elementos dentários / Região' },
  { value: 'diagnostico_prontuario', label: 'Diagnóstico (Prontuário)' },
  { value: 'queixa_prontuario', label: 'Queixa principal (Prontuário/Anamnese)' },
  { value: 'avaliacao_prontuario', label: 'Avaliação clínica (Prontuário)' },
  { value: 'plano_tratamento', label: 'Plano de tratamento' },
  { value: 'etapas_executadas', label: 'Etapas executadas (Ficha clínica)' },
  { value: 'etapas_pendentes', label: 'Etapas pendentes (Planejamento)' },
  { value: 'condutas_prontuario', label: 'Condutas adotadas' },
  { value: 'orientacoes_prontuario', label: 'Orientações registradas' },
  { value: 'tecnicas_materiais_prontuario', label: 'Técnicas e materiais' },
  { value: 'intercorrencias_prontuario', label: 'Intercorrências' },
  { value: 'alergias_anamnese', label: 'Alergias (Anamnese — uso específico)' },
  { value: 'medicamentos_anamnese', label: 'Medicamentos (Anamnese — uso específico)' },
];

interface FormState {
  id?: string;
  versaoAtual: number;
  criarNovaVersao: boolean;
  isModeloInicial: boolean;
  codigoModeloBase?: string | null;
  codigoCatalogo: string;
  grupo: GrupoDocumentoClinico;
  categoria: string;
  categoriaPersonalizada: string;
  origemModelo: 'biblioteca' | 'personalizado' | 'importado';
  modoEmissaoPadrao: ModoEmissaoDocumento;
  configVisual: ConfigVisualDocumento;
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
  isModeloInicial: false,
  codigoModeloBase: null,
  codigoCatalogo: `MOD-CUST-${Date.now().toString().slice(-4)}`,
  grupo: 'documentacao_complementar',
  categoria: 'personalizado',
  categoriaPersonalizada: 'Meus Modelos',
  origemModelo: 'personalizado',
  modoEmissaoPadrao: 'rapido',
  configVisual: {
    usarIdentidadeClinica: true,
    tamanhoFonte: 'normal',
    espacamentoLinhas: 'normal',
    alinhamentoPadrao: 'left',
  },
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
  isModeloInicial: m.isModeloInicial,
  codigoModeloBase: m.codigoModeloBase || (m.isModeloInicial ? m.codigoCatalogo : null),
  codigoCatalogo: m.codigoCatalogo,
  grupo: m.grupo,
  categoria: m.categoria,
  categoriaPersonalizada: m.categoriaPersonalizada || '',
  origemModelo: m.origemModelo || (m.isModeloInicial ? 'biblioteca' : 'personalizado'),
  modoEmissaoPadrao: m.modoEmissaoPadrao || 'rapido',
  configVisual: m.configVisual || {
    usarIdentidadeClinica: true,
    tamanhoFonte: 'normal',
    espacamentoLinhas: 'normal',
    alinhamentoPadrao: 'left',
  },
  titulo: m.titulo,
  subtitulo: m.subtitulo || '',
  palavrasChaveTexto: (m.palavrasChave || []).join(', '),
  corpoTemplate: m.corpoTemplate,
  blocoDeclaracao: m.blocoDeclaracao,
  sugestoesRevisao: m.sugestoesRevisao || '',
  exigeAssinaturaPaciente: m.exigeAssinaturaPaciente,
  permiteRecusaSemAssinatura: m.permiteRecusaSemAssinatura,
  bloqueiaRetroativo: m.bloqueiaRetroativo,
  camposVariaveis: (m.camposVariaveis || []).map((c, idx) => ({
    ...c,
    modoObrigatoriedade: c.modoObrigatoriedade || (c.obrigatorio ? 'obrigatorio' : 'opcional'),
    visivel: c.visivel ?? true,
    ordem: c.ordem ?? idx + 1,
  })),
});

const gerarChaveCampo = (label: string, existentes: Set<string>): string => {
  const base = String(label || 'campo_personalizado')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 36) || 'campo_personalizado';
  let cand = base;
  let n = 2;
  while (existentes.has(cand)) {
    cand = `${base}_${n}`;
    n += 1;
  }
  return cand;
};

const CentralBibliotecaModelosClinicos: React.FC = () => {
  const {
    modelos,
    isLoading,
    importarBibliotecaCompleta,
    salvarModelo,
    duplicarModelo,
    restaurarPadraoOriginal,
    alternarFavorito,
    aprovarRevisao,
    alternarArquivar,
  } = useBibliotecaModelosClinicos(true);

  const [busca, setBusca] = useState('');
  const [filtroGrupo, setFiltroGrupo] = useState<string>('todos');
  const [filtroCategoriaCustom, setFiltroCategoriaCustom] = useState<string>('todas');
  const [filtroStatus, setFiltroStatus] = useState<
    'ativos' | 'biblioteca' | 'personalizados' | 'favoritos' | 'pendentes' | 'aprovados' | 'arquivados'
  >('ativos');
  const [importando, setImportando] = useState(false);
  const [mostrarMatrizNormativa, setMostrarMatrizNormativa] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [abaEditor, setAbaEditor] = useState<'conteudo' | 'campos'>('conteudo');
  const [form, setForm] = useState<FormState>(formVazio);
  const [salvando, setSalvando] = useState(false);
  const [restaurandoId, setRestaurandoId] = useState<string | null>(null);
  const [historicoModelo, setHistoricoModelo] = useState<ModeloClinicoBiblioteca | null>(null);
  const [renomearModal, setRenomearModal] = useState<{ modelo: ModeloClinicoBiblioteca; novoTitulo: string } | null>(null);

  const fileImportModeloRef = useRef<HTMLInputElement | null>(null);

  const categoriasPersonalizadas = useMemo(() => {
    const set = new Set<string>();
    for (const m of modelos) {
      if (m.categoriaPersonalizada?.trim()) set.add(m.categoriaPersonalizada.trim());
    }
    return Array.from(set).sort();
  }, [modelos]);

  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return modelos.filter((m) => {
      if (filtroStatus === 'arquivados' && !m.arquivado) return false;
      if (filtroStatus !== 'arquivados' && m.arquivado) return false;
      if (filtroStatus === 'biblioteca' && !m.isModeloInicial) return false;
      if (filtroStatus === 'personalizados' && m.isModeloInicial) return false;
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
      if (filtroCategoriaCustom !== 'todas' && (m.categoriaPersonalizada || '') !== filtroCategoriaCustom) {
        return false;
      }
      if (q) {
        const alvo = `${m.codigoCatalogo} ${m.titulo} ${m.categoria} ${m.categoriaPersonalizada || ''} ${(m.palavrasChave || []).join(' ')}`.toLowerCase();
        if (!alvo.includes(q)) return false;
      }
      return true;
    });
  }, [modelos, busca, filtroGrupo, filtroCategoriaCustom, filtroStatus]);

  const stats = useMemo(() => {
    const ativos = modelos.filter((m) => !m.arquivado);
    return {
      ativos: ativos.length,
      biblioteca: ativos.filter((m) => m.isModeloInicial).length,
      personalizados: ativos.filter((m) => !m.isModeloInicial).length,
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

  const handleImportarArquivoComoModelo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const res = await importarArquivoParaDocumentoClinico(file);
      const base = formVazio();
      setForm({
        ...base,
        titulo: res.tituloSugerido,
        origemModelo: 'importado',
        categoriaPersonalizada: 'Modelos Importados',
        corpoTemplate: res.conteudoEstruturado,
        blocoDeclaracao:
          'Declaro que li integralmente este documento, tive oportunidade de esclarecer minhas dúvidas e assino livremente.',
      });
      setAbaEditor('conteudo');
      setModalOpen(true);
      toast.success(`Arquivo "${file.name}" importado para o editor de modelos.`);
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao importar arquivo.');
    }
  };

  const handleSalvar = async () => {
    if (!form.titulo.trim() || !form.corpoTemplate.trim()) {
      toast.error('Informe título e texto do modelo clínico.');
      return;
    }
    setSalvando(true);
    try {
      const camposOrdenados = form.camposVariaveis.map((c, idx) => {
        const modo = c.modoObrigatoriedade || (c.obrigatorio ? 'obrigatorio' : 'opcional');
        return {
          ...c,
          modoObrigatoriedade: modo,
          obrigatorio: modo === 'obrigatorio',
          visivel: modo !== 'oculto' && c.visivel !== false,
          ordem: idx + 1,
        };
      });

      await salvarModelo({
        id: form.id,
        criarNovaVersao: form.criarNovaVersao,
        versaoAtual: form.versaoAtual,
        isModeloInicial: form.isModeloInicial,
        codigoModeloBase: form.codigoModeloBase,
        codigoCatalogo: form.codigoCatalogo,
        grupo: form.grupo,
        categoria: form.categoria,
        categoriaPersonalizada: form.categoriaPersonalizada,
        origemModelo: form.origemModelo,
        modoEmissaoPadrao: form.modoEmissaoPadrao,
        configVisual: form.configVisual,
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
        camposVariaveis: camposOrdenados,
      });
      toast.success(
        form.criarNovaVersao
          ? `Nova versão v${form.versaoAtual + 1} criada com segurança (versão anterior arquivada).`
          : 'Modelo salvo com sucesso. Documentos já emitidos permanecem intactos.'
      );
      setModalOpen(false);
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao salvar modelo.');
    } finally {
      setSalvando(false);
    }
  };

  const adicionarCampoCustom = () => {
    const existentes = new Set(form.camposVariaveis.map((c) => c.chave));
    const chave = gerarChaveCampo(`campo_${form.camposVariaveis.length + 1}`, existentes);
    const novo: CampoVariavelModelo = {
      chave,
      label: `Novo campo ${form.camposVariaveis.length + 1}`,
      obrigatorio: false,
      modoObrigatoriedade: 'opcional',
      visivel: true,
      ordem: form.camposVariaveis.length + 1,
      tipo: 'texto',
      textoPadrao: '',
      textoAjuda: '',
      placeholder: '',
    };
    setForm((f) => ({ ...f, camposVariaveis: [...f.camposVariaveis, novo] }));
  };

  const atualizarCampo = (idx: number, patch: Partial<CampoVariavelModelo>) => {
    setForm((f) => {
      const lista = [...f.camposVariaveis];
      const atual = { ...lista[idx], ...patch };
      if (patch.modoObrigatoriedade) {
        atual.obrigatorio = patch.modoObrigatoriedade === 'obrigatorio';
        atual.visivel = patch.modoObrigatoriedade !== 'oculto';
      }
      lista[idx] = atual;
      return { ...f, camposVariaveis: lista };
    });
  };

  const moverCampo = (idx: number, direcao: -1 | 1) => {
    setForm((f) => {
      const alvo = idx + direcao;
      if (alvo < 0 || alvo >= f.camposVariaveis.length) return f;
      const lista = [...f.camposVariaveis];
      const [item] = lista.splice(idx, 1);
      lista.splice(alvo, 0, item);
      return { ...f, camposVariaveis: lista };
    });
  };

  const removerCampo = (idx: number) => {
    setForm((f) => ({
      ...f,
      camposVariaveis: f.camposVariaveis.filter((_, i) => i !== idx),
    }));
  };

  const handleRestaurarOriginalNoEditor = () => {
    const orig = obterModeloOriginalCatalogo(form.codigoModeloBase || form.codigoCatalogo);
    if (!orig) {
      toast.info('Este modelo personalizado não possui padrão original de biblioteca.');
      return;
    }
    setForm((f) => ({
      ...f,
      grupo: orig.grupo,
      categoria: orig.categoria,
      subtitulo: orig.subtitulo || '',
      corpoTemplate: orig.corpoTemplate,
      blocoDeclaracao: orig.blocoDeclaracao,
      camposVariaveis: orig.camposVariaveis.map((c, idx) => ({ ...c, ordem: idx + 1 })),
      exigeAssinaturaPaciente: orig.exigeAssinaturaPaciente,
      permiteRecusaSemAssinatura: orig.permiteRecusaSemAssinatura,
      bloqueiaRetroativo: orig.bloqueiaRetroativo,
    }));
    toast.success('Padrão original restaurado no formulário (clique em Salvar para confirmar).');
  };

  const camposParaEditorVisual = useMemo(
    () => [
      { chave: 'nome_paciente', rotulo: 'Nome do paciente' },
      { chave: 'identificacao_paciente', rotulo: 'CPF / Documento' },
      { chave: 'data_procedimento', rotulo: 'Data do procedimento' },
      { chave: 'data_retorno', rotulo: 'Data de retorno' },
      { chave: 'nome_profissional', rotulo: 'Profissional responsável' },
      { chave: 'cro_profissional', rotulo: 'CRO da profissional' },
      ...form.camposVariaveis.map((c) => ({ chave: c.chave, rotulo: c.label })),
    ],
    [form.camposVariaveis]
  );

  return (
    <div className="space-y-5" data-testid="central-biblioteca-modelos-clinicos">
      <input
        ref={fileImportModeloRef}
        type="file"
        accept=".docx,.pdf,.txt,.md,.html,.htm"
        className="hidden"
        onChange={handleImportarArquivoComoModelo}
      />

      <Card>
        <CardHeader className="pb-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-lg">
                <BookOpen className="h-5 w-5 text-amber-600" />
                Central de Modelos Clínicos Personalizáveis
              </CardTitle>
              <CardDescription className="mt-1">
                Biblioteca editável e versionada com os 26 modelos clínicos (sugestões pré-preenchidas individuais + obrigatoriedade configurável por campo) e autonomia total para criar, importar e personalizar novos modelos.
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
                variant="outline"
                onClick={() => fileImportModeloRef.current?.click()}
                data-testid="btn-importar-arquivo-modelo"
              >
                <FileUp className="h-4 w-4 mr-1.5 text-purple-600" />
                Importar arquivo
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setForm(formVazio());
                  setAbaEditor('conteudo');
                  setModalOpen(true);
                }}
                data-testid="btn-novo-modelo-central-v440"
              >
                <Plus className="h-4 w-4 mr-1.5" />
                + Novo Modelo
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {/* Aviso ético/jurídico obrigatório */}
          <div className="rounded-xl border border-amber-500/40 bg-amber-50/70 dark:bg-amber-950/30 p-3 text-xs text-amber-950 dark:text-amber-200 flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
            <p>
              <strong>Aviso Ético e Governança:</strong> Nenhum modelo clínico é aprovado automaticamente. Todos iniciam como{' '}
              <strong>PENDENTES DE REVISÃO CLÍNICA E JURÍDICA</strong>. Alterar ou restaurar qualquer modelo <strong>nunca modifica documentos já emitidos ou assinados</strong>.
            </p>
          </div>

          {/* KPIs */}
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
            <div className="rounded-xl border border-border/70 bg-muted/25 p-2.5">
              <p className="text-[11px] text-muted-foreground">Biblioteca padrão</p>
              <p className="text-lg font-bold text-foreground">{stats.biblioteca}</p>
            </div>
            <div className="rounded-xl border border-purple-500/30 bg-purple-500/5 p-2.5">
              <p className="text-[11px] text-purple-700 dark:text-purple-400">Meus modelos</p>
              <p className="text-lg font-bold text-purple-700 dark:text-purple-400">{stats.personalizados}</p>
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
                <div
                  key={item.codigoCatalogo}
                  className="rounded-lg border border-emerald-500/25 bg-background/80 p-2.5 text-xs space-y-0.5"
                >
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
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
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
                <SelectItem value="ativos">Todos ativos ({stats.ativos})</SelectItem>
                <SelectItem value="biblioteca">Biblioteca original ({stats.biblioteca})</SelectItem>
                <SelectItem value="personalizados">Meus modelos ({stats.personalizados})</SelectItem>
                <SelectItem value="favoritos">Favoritos ({stats.favoritos})</SelectItem>
                <SelectItem value="pendentes">Pendentes de revisão</SelectItem>
                <SelectItem value="aprovados">Totalmente aprovados</SelectItem>
                <SelectItem value="arquivados">Arquivados ({stats.arquivados})</SelectItem>
              </SelectContent>
            </Select>
            <Select value={filtroCategoriaCustom} onValueChange={setFiltroCategoriaCustom}>
              <SelectTrigger>
                <SelectValue placeholder="Categorias personalizadas" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Todas as categorias</SelectItem>
                {categoriasPersonalizadas.map((cat) => (
                  <SelectItem key={cat} value={cat}>
                    {cat}
                  </SelectItem>
                ))}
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
              {filtrados.map((m) => {
                const temOriginal = Boolean(obterModeloOriginalCatalogo(m.codigoModeloBase || m.codigoCatalogo));
                const qtdObrig = (m.camposVariaveis || []).filter(
                  (c) => (c.modoObrigatoriedade || (c.obrigatorio ? 'obrigatorio' : 'opcional')) === 'obrigatorio'
                ).length;
                const qtdSug = (m.camposVariaveis || []).filter((c) => Boolean(c.textoPadrao)).length;

                return (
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
                            {!m.isModeloInicial && (
                              <Badge variant="outline" className="text-[10px] border-purple-500/40 text-purple-700 dark:text-purple-300">
                                Personalizado
                              </Badge>
                            )}
                            {m.categoriaPersonalizada && (
                              <Badge variant="outline" className="text-[10px]">
                                {m.categoriaPersonalizada}
                              </Badge>
                            )}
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
                          {qtdObrig} obrig. • {qtdSug} pré-preench.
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
                          setAbaEditor('conteudo');
                          setModalOpen(true);
                        }}
                      >
                        <Edit3 className="h-3 w-3 mr-1" />
                        Configurar / Editar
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
                          toast.success('Versão personalizada criada em Meus Modelos (pendente de revisão).');
                        }}
                      >
                        <Copy className="h-3 w-3 mr-1" />
                        Criar versão personalizada
                      </Button>
                      {temOriginal && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-7 text-xs text-amber-700 dark:text-amber-400"
                          disabled={restaurandoId === m.id}
                          onClick={async () => {
                            setRestaurandoId(m.id);
                            try {
                              await restaurarPadraoOriginal(m);
                              toast.success(`Modelo ${m.codigoCatalogo} restaurado para o padrão original.`);
                            } catch (err: any) {
                              toast.error(err?.message || 'Erro ao restaurar padrão.');
                            } finally {
                              setRestaurandoId(null);
                            }
                          }}
                          data-testid={`btn-restaurar-original-${m.codigoCatalogo}`}
                        >
                          <RotateCcw className="h-3 w-3 mr-1" />
                          Restaurar padrão original
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 text-xs"
                        onClick={() => setRenomearModal({ modelo: m, novoTitulo: m.titulo })}
                        data-testid={`btn-renomear-${m.codigoCatalogo}`}
                      >
                        <Type className="h-3 w-3 mr-1" />
                        Renomear
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 text-xs"
                        onClick={() => setHistoricoModelo(m)}
                        data-testid={`btn-historico-${m.codigoCatalogo}`}
                      >
                        <History className="h-3 w-3 mr-1" />
                        Versões
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 text-xs text-muted-foreground"
                        onClick={() => alternarArquivar(m.id, !m.arquivado)}
                      >
                        {m.arquivado ? <Power className="h-3 w-3 mr-1 text-emerald-600" /> : <Archive className="h-3 w-3 mr-1" />}
                        {m.arquivado ? 'Ativar / Reativar' : 'Desativar / Arquivar'}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Matriz Normativa e Técnica */}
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

      {/* Modal Editor Completo + Configurador Individual de Campos */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent mobileFullScreen className="max-w-4xl max-h-[93vh] overflow-y-auto">
          <DialogHeader>
            <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
              <div>
                <DialogTitle>
                  {form.id ? `Configurar ${form.codigoCatalogo} (v${form.versaoAtual})` : 'Novo modelo clínico personalizado'}
                </DialogTitle>
                <DialogDescription>
                  Personalize texto, layout A4, sugestões padrão e obrigatoriedade individual de cada campo. Editar um modelo nunca altera documentos já emitidos.
                </DialogDescription>
              </div>
              {obterModeloOriginalCatalogo(form.codigoModeloBase || form.codigoCatalogo) && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs text-amber-700 border-amber-500/40"
                  onClick={handleRestaurarOriginalNoEditor}
                  data-testid="btn-modal-restaurar-original"
                >
                  <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
                  Restaurar padrão original
                </Button>
              )}
            </div>
          </DialogHeader>

          {/* Abas internas: Conteúdo & Layout vs Campos & Preenchimento Inteligente */}
          <div className="flex items-center gap-1.5 border-b border-border pb-2">
            <Button
              type="button"
              size="sm"
              variant={abaEditor === 'conteudo' ? 'default' : 'ghost'}
              className="h-8 text-xs"
              onClick={() => setAbaEditor('conteudo')}
            >
              <BookOpen className="h-3.5 w-3.5 mr-1.5" />
              Conteúdo e Layout A4
            </Button>
            <Button
              type="button"
              size="sm"
              variant={abaEditor === 'campos' ? 'default' : 'ghost'}
              className="h-8 text-xs"
              onClick={() => setAbaEditor('campos')}
              data-testid="aba-configurar-campos-modelo"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 mr-1.5" />
              Campos e Preenchimento ({form.camposVariaveis.length})
            </Button>
          </div>

          {abaEditor === 'conteudo' ? (
            <div className="space-y-3 py-2">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1 sm:col-span-2">
                  <Label>Título *</Label>
                  <Input
                    value={form.titulo}
                    onChange={(e) => setForm((f) => ({ ...f, titulo: e.target.value }))}
                    placeholder="Ex.: Termo de Autorização Personalizado"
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
                <div className="space-y-1">
                  <Label className="text-xs">Categoria personalizada</Label>
                  <Input
                    value={form.categoriaPersonalizada}
                    onChange={(e) => setForm((f) => ({ ...f, categoriaPersonalizada: e.target.value }))}
                    placeholder="Ex.: Estética, Cirurgia, Declarações"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Modo de emissão padrão</Label>
                  <Select
                    value={form.modoEmissaoPadrao}
                    onValueChange={(v: ModoEmissaoDocumento) => setForm((f) => ({ ...f, modoEmissaoPadrao: v }))}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="rapido">Emissão rápida (recomendado)</SelectItem>
                      <SelectItem value="guiado">Preenchimento guiado</SelectItem>
                      <SelectItem value="texto_livre">Edição direta do texto completo</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Palavras-chave (busca)</Label>
                  <Input
                    value={form.palavrasChaveTexto}
                    onChange={(e) => setForm((f) => ({ ...f, palavrasChaveTexto: e.target.value }))}
                    placeholder="Ex.: termo, ciência, declaração"
                  />
                </div>
              </div>

              <Suspense
                fallback={
                  <div className="flex items-center justify-center py-8 text-xs text-muted-foreground gap-2 rounded-xl border border-dashed">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Carregando editor visual sob demanda...
                  </div>
                }
              >
                <EditorVisualDocumentoClinico
                  titulo={form.titulo}
                  texto={form.corpoTemplate}
                  onTextoChange={(novo) => setForm((f) => ({ ...f, corpoTemplate: novo }))}
                  configVisual={form.configVisual}
                  onConfigVisualChange={(cfg) => setForm((f) => ({ ...f, configVisual: cfg }))}
                  blocoDeclaracao={form.blocoDeclaracao}
                  onBlocoDeclaracaoChange={(v) => setForm((f) => ({ ...f, blocoDeclaracao: v }))}
                  exigeAssinaturaPaciente={form.exigeAssinaturaPaciente}
                  modoTemplate={true}
                  camposAutomaticosDisponiveis={camposParaEditorVisual}
                  textareaTestId="biblioteca-editor-corpo-modelo"
                />
              </Suspense>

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
          ) : (
            /* ABA CONFIGURADOR INDIVIDUAL DE CAMPOS (Item 4 do Complemento) */
            <div className="space-y-3 py-2" data-testid="configurador-campos-modelo">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">
                  Configure individualmente nome, tipo, obrigatoriedade (Obrigatório, Opcional, Oculto ou Condicional), origem automática, sugestão padrão, ordem e texto de ajuda.
                </p>
                <Button type="button" size="sm" variant="outline" onClick={adicionarCampoCustom} data-testid="btn-adicionar-campo-modelo">
                  <Plus className="h-3.5 w-3.5 mr-1" />
                  Adicionar campo
                </Button>
              </div>

              {form.camposVariaveis.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground space-y-2">
                  <p>Este modelo funciona como documento de texto livre (sem campos clínicos obrigatórios).</p>
                  <Button type="button" size="sm" variant="outline" onClick={adicionarCampoCustom}>
                    <Plus className="h-3.5 w-3.5 mr-1" />
                    Criar primeiro campo configurável
                  </Button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {form.camposVariaveis.map((campo, idx) => (
                    <div
                      key={`${campo.chave}-${idx}`}
                      className="rounded-xl border border-border/80 bg-muted/15 p-3 space-y-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <Badge variant="outline" className="text-[10px]">
                            #{idx + 1}
                          </Badge>
                          <span className="font-semibold text-foreground">{campo.label || 'Sem nome'}</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7"
                            disabled={idx === 0}
                            onClick={() => moverCampo(idx, -1)}
                            title="Subir ordem"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7"
                            disabled={idx === form.camposVariaveis.length - 1}
                            onClick={() => moverCampo(idx, 1)}
                            title="Descer ordem"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 text-destructive"
                            onClick={() => removerCampo(idx)}
                            title="Remover campo"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                        <div className="space-y-1 sm:col-span-2">
                          <Label className="text-[11px]">Nome do campo</Label>
                          <Input
                            className="h-8 text-xs"
                            value={campo.label}
                            onChange={(e) => atualizarCampo(idx, { label: e.target.value })}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[11px]">Tipo</Label>
                          <Select
                            value={campo.tipo || 'texto'}
                            onValueChange={(v: TipoCampoModelo) => atualizarCampo(idx, { tipo: v })}
                          >
                            <SelectTrigger className="h-8 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="texto">Texto curto</SelectItem>
                              <SelectItem value="textarea">Texto longo</SelectItem>
                              <SelectItem value="data">Data</SelectItem>
                              <SelectItem value="selecao">Lista de seleção</SelectItem>
                              <SelectItem value="checkbox">Caixa de seleção</SelectItem>
                              <SelectItem value="assinatura">Assinatura</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[11px]">Obrigatoriedade</Label>
                          <Select
                            value={campo.modoObrigatoriedade || (campo.obrigatorio ? 'obrigatorio' : 'opcional')}
                            onValueChange={(v: ObrigatoriedadeCampo) => atualizarCampo(idx, { modoObrigatoriedade: v })}
                          >
                            <SelectTrigger className="h-8 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="obrigatorio">Obrigatório</SelectItem>
                              <SelectItem value="opcional">Opcional</SelectItem>
                              <SelectItem value="oculto">Oculto</SelectItem>
                              <SelectItem value="condicional">Condicional</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <Label className="text-[11px]">Origem automática da informação</Label>
                          <Select
                            value={campo.origemAuto || 'nenhuma'}
                            onValueChange={(v) =>
                              atualizarCampo(idx, { origemAuto: v === 'nenhuma' ? undefined : (v as any) })
                            }
                          >
                            <SelectTrigger className="h-8 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {ORIGENS_AUTO_OPCOES.map((op) => (
                                <SelectItem key={op.value} value={op.value} className="text-xs">
                                  {op.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[11px]">Texto de ajuda (opcional)</Label>
                          <Input
                            className="h-8 text-xs"
                            value={campo.textoAjuda || ''}
                            onChange={(e) => atualizarCampo(idx, { textoAjuda: e.target.value })}
                            placeholder="Dica exibida ao preencher o formulário"
                          />
                        </div>
                      </div>

                      <div className="space-y-1">
                        <Label className="text-[11px]">Texto padrão sugerido pelo modelo (editável na emissão)</Label>
                        <Textarea
                          rows={2}
                          className="text-xs"
                          value={campo.textoPadrao || ''}
                          onChange={(e) => atualizarCampo(idx, { textoPadrao: e.target.value })}
                          placeholder="Deixe vazio se o dado depender estritamente de cada paciente (ex.: diagnóstico ou dente)."
                        />
                      </div>

                      {(campo.modoObrigatoriedade === 'condicional') && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 rounded-lg border border-blue-500/30 bg-blue-500/5 p-2">
                          <div className="space-y-1">
                            <Label className="text-[10px]">Exibir quando o campo:</Label>
                            <Select
                              value={campo.condicaoExibicao?.campoChave || ''}
                              onValueChange={(v) =>
                                atualizarCampo(idx, {
                                  condicaoExibicao: {
                                    campoChave: v,
                                    operador: campo.condicaoExibicao?.operador || 'preenchido',
                                    valor: campo.condicaoExibicao?.valor || '',
                                  },
                                })
                              }
                            >
                              <SelectTrigger className="h-7 text-[11px]">
                                <SelectValue placeholder="Escolha o campo" />
                              </SelectTrigger>
                              <SelectContent>
                                {form.camposVariaveis
                                  .filter((_, i) => i !== idx)
                                  .map((outro) => (
                                    <SelectItem key={outro.chave} value={outro.chave} className="text-xs">
                                      {outro.label}
                                    </SelectItem>
                                  ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[10px]">Condição:</Label>
                            <Select
                              value={campo.condicaoExibicao?.operador || 'preenchido'}
                              onValueChange={(v: any) =>
                                atualizarCampo(idx, {
                                  condicaoExibicao: {
                                    campoChave: campo.condicaoExibicao?.campoChave || '',
                                    operador: v,
                                    valor: campo.condicaoExibicao?.valor || '',
                                  },
                                })
                              }
                            >
                              <SelectTrigger className="h-7 text-[11px]">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="preenchido">Estiver preenchido</SelectItem>
                                <SelectItem value="igual">For igual a</SelectItem>
                                <SelectItem value="contem">Contiver texto</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                          {campo.condicaoExibicao?.operador && campo.condicaoExibicao.operador !== 'preenchido' && (
                            <div className="space-y-1">
                              <Label className="text-[10px]">Valor esperado:</Label>
                              <Input
                                className="h-7 text-[11px]"
                                value={campo.condicaoExibicao?.valor || ''}
                                onChange={(e) =>
                                  atualizarCampo(idx, {
                                    condicaoExibicao: {
                                      campoChave: campo.condicaoExibicao?.campoChave || '',
                                      operador: campo.condicaoExibicao?.operador || 'contem',
                                      valor: e.target.value,
                                    },
                                  })
                                }
                              />
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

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

      {/* Modal Renomear Modelo */}
      <Dialog open={Boolean(renomearModal)} onOpenChange={(v) => !v && setRenomearModal(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Renomear modelo</DialogTitle>
            <DialogDescription>
              Alterar o nome do modelo não afeta documentos anteriormente emitidos ou assinados.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label className="text-xs">Novo título *</Label>
            <Input
              value={renomearModal?.novoTitulo || ''}
              onChange={(e) =>
                setRenomearModal((prev) => (prev ? { ...prev, novoTitulo: e.target.value } : null))
              }
            />
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setRenomearModal(null)}>
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={async () => {
                if (!renomearModal || !renomearModal.novoTitulo.trim()) return;
                const m = renomearModal.modelo;
                await salvarModelo({
                  id: m.id,
                  codigoCatalogo: m.codigoCatalogo,
                  grupo: m.grupo,
                  categoria: m.categoria,
                  categoriaPersonalizada: m.categoriaPersonalizada,
                  origemModelo: m.origemModelo,
                  codigoModeloBase: m.codigoModeloBase,
                  modoEmissaoPadrao: m.modoEmissaoPadrao,
                  configVisual: m.configVisual,
                  titulo: renomearModal.novoTitulo.trim(),
                  subtitulo: m.subtitulo,
                  palavrasChave: m.palavrasChave,
                  corpoTemplate: m.corpoTemplate,
                  blocoDeclaracao: m.blocoDeclaracao,
                  camposVariaveis: m.camposVariaveis,
                  sugestoesRevisao: m.sugestoesRevisao,
                  exigeAssinaturaPaciente: m.exigeAssinaturaPaciente,
                  permiteRecusaSemAssinatura: m.permiteRecusaSemAssinatura,
                  bloqueiaRetroativo: m.bloqueiaRetroativo,
                  referenciasNormativas: m.referenciasNormativas,
                  isModeloInicial: m.isModeloInicial,
                });
                toast.success('Modelo renomeado com sucesso.');
                setRenomearModal(null);
              }}
            >
              Salvar nome
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal Histórico de Versões do Modelo */}
      <Dialog open={Boolean(historicoModelo)} onOpenChange={(v) => !v && setHistoricoModelo(null)}>
        <DialogContent className="max-w-lg max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <History className="h-4 w-4 text-amber-600" />
              Histórico de Versões — {historicoModelo?.codigoCatalogo}
            </DialogTitle>
            <DialogDescription>
              Versões anteriores permanecem arquivadas com rastreabilidade. Documentos já emitidos preservam o snapshot da versão utilizada.
            </DialogDescription>
          </DialogHeader>
          {historicoModelo && (
            <div className="space-y-2 py-2 text-xs">
              {modelos
                .filter(
                  (x) =>
                    x.codigoCatalogo === historicoModelo.codigoCatalogo ||
                    x.id === historicoModelo.modeloAnteriorId ||
                    x.modeloAnteriorId === historicoModelo.id
                )
                .sort((a, b) => (b.versao || 1) - (a.versao || 1))
                .map((ver) => (
                  <div key={ver.id} className="rounded-xl border border-border p-3 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">
                        v{ver.versao} — {ver.titulo}
                      </span>
                      <Badge variant={ver.arquivado ? 'secondary' : 'default'} className="text-[10px]">
                        {ver.arquivado ? 'Arquivada' : 'Ativa'}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Clínica: {ver.statusRevisaoClinica === 'aprovado_clinico' ? 'Aprovada' : 'Pendente'} • Jurídica:{' '}
                      {ver.statusRevisaoJuridica === 'aprovado_juridico' ? 'Aprovada' : 'Pendente'}
                      {ver.atualizadoEm ? ` • Atualizado em ${new Date(ver.atualizadoEm).toLocaleString('pt-BR')}` : ''}
                    </p>
                  </div>
                ))}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default CentralBibliotecaModelosClinicos;
