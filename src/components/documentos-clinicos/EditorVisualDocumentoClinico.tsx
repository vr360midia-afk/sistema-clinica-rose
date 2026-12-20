import React, { useCallback, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  CheckSquare,
  Eye,
  FileCheck2,
  FilePlus2,
  Heading1,
  Heading2,
  ImagePlus,
  Italic,
  List,
  ListOrdered,
  Maximize2,
  Minimize2,
  PenTool,
  Plus,
  Redo2,
  RotateCcw,
  Scissors,
  Search,
  SlidersHorizontal,
  Sparkles,
  Table2,
  Trash2,
  Underline,
  Undo2,
} from 'lucide-react';
import { toast } from 'sonner';
import DocumentoClinicoTextoFormatado from './DocumentoClinicoTextoFormatado';
import {
  VARIAVEIS_AUTOMATICAS_CATALOGO,
  type AssinaturaExtraConfig,
  type ConfigVisualDocumento,
  type ImagemDocumentoConfig,
} from '@/utils/centralDocumentosClinicosEngine';

interface CampoAutomaticoOpcao {
  chave: string;
  rotulo: string;
  valorAtual?: string;
}

interface EditorVisualDocumentoClinicoProps {
  titulo: string;
  onTituloChange?: (v: string) => void;
  texto: string;
  onTextoChange: (novoTexto: string) => void;
  configVisual: ConfigVisualDocumento;
  onConfigVisualChange: (cfg: ConfigVisualDocumento) => void;
  blocoDeclaracao?: string;
  onBlocoDeclaracaoChange?: (v: string) => void;
  clinicaSnapshot?: {
    nomeClinica: string;
    logoUrl?: string;
    cnpj?: string;
    telefone?: string;
    endereco?: string;
  };
  pacienteNome?: string;
  pacienteCpf?: string;
  profissionalNome?: string;
  profissionalCro?: string;
  dataProcedimentoBr?: string;
  exigeAssinaturaPaciente?: boolean;
  personalizacaoManualAtiva?: boolean;
  onSolicitarRestauracao?: () => void;
  /** Em modo template (Biblioteca), inserir campo automático grava {{chave}}; em emissão, insere o dado real já preenchido */
  modoTemplate?: boolean;
  camposAutomaticosDisponiveis?: CampoAutomaticoOpcao[];
  /** Upload opcional de imagens no Storage privado para evitar Base64 pesado no banco */
  onUploadImagemPrivada?: (file: File) => Promise<{ storagePath: string; signedUrl: string | null } | null>;
  /** Identificador de teste mantido para compatibilidade com suítes existentes */
  textareaTestId?: string;
}

const CAMPOS_AUTO_PADRAO: CampoAutomaticoOpcao[] = VARIAVEIS_AUTOMATICAS_CATALOGO.map((v) => ({
  chave: v.chave,
  rotulo: v.rotulo,
}));

const EditorVisualDocumentoClinico: React.FC<EditorVisualDocumentoClinicoProps> = ({
  titulo,
  onTituloChange,
  texto,
  onTextoChange,
  configVisual,
  onConfigVisualChange,
  blocoDeclaracao = '',
  onBlocoDeclaracaoChange,
  clinicaSnapshot,
  pacienteNome = 'Paciente',
  pacienteCpf,
  profissionalNome = 'Dra. Rosângela Santos Pereira',
  profissionalCro = 'CRO-AL 06267',
  dataProcedimentoBr,
  exigeAssinaturaPaciente = true,
  personalizacaoManualAtiva = false,
  onSolicitarRestauracao,
  modoTemplate = false,
  camposAutomaticosDisponiveis,
  onUploadImagemPrivada,
  textareaTestId = 'central-texto-integral',
}) => {
  const [modoVisao, setModoVisao] = useState<'editar' | 'preview_a4' | 'dividido'>('editar');
  const [telaCheia, setTelaCheia] = useState(false);
  const [mostrarConfigLayout, setMostrarConfigLayout] = useState(false);
  const [mostrarSeletorVariaveis, setMostrarSeletorVariaveis] = useState(false);
  const [buscaVariavel, setBuscaVariavel] = useState('');
  const [novoAssinantePapel, setNovoAssinantePapel] = useState('');
  const [novoAssinanteNome, setNovoAssinanteNome] = useState('');

  // Pilha real de Desfazer / Refazer
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [redoStack, setRedoStack] = useState<string[]>([]);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const textareaFullRef = useRef<HTMLTextAreaElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  const aplicarMudancaTexto = useCallback(
    (novoTexto: string) => {
      if (novoTexto === texto) return;
      setUndoStack((prev) => [...prev.slice(-39), texto]);
      setRedoStack([]);
      onTextoChange(novoTexto);
    },
    [texto, onTextoChange]
  );

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const anterior = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [...prev.slice(-39), texto]);
    onTextoChange(anterior);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const proximo = redoStack[redoStack.length - 1];
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [...prev.slice(-39), texto]);
    onTextoChange(proximo);
  };

  const inserirNoCursor = (transformar: (selecionado: string, inicioLinha: boolean) => string) => {
    const el = telaCheia ? textareaFullRef.current : textareaRef.current;
    const start = el?.selectionStart ?? texto.length;
    const end = el?.selectionEnd ?? texto.length;
    const selecionado = texto.slice(start, end);
    const inicioLinha = start === 0 || texto[start - 1] === '\n';
    const inserido = transformar(selecionado, inicioLinha);
    const atualizado = texto.slice(0, start) + inserido + texto.slice(end);
    aplicarMudancaTexto(atualizado);

    requestAnimationFrame(() => {
      if (el) {
        el.focus();
        const pos = start + inserido.length;
        el.setSelectionRange(pos, pos);
      }
    });
  };

  const handleFormatar = (
    acao:
      | 'titulo'
      | 'subtitulo'
      | 'negrito'
      | 'italico'
      | 'sublinhado'
      | 'lista'
      | 'lista_numerada'
      | 'tabela'
      | 'checkbox'
      | 'campo_preenchimento'
      | 'quebra_pagina'
      | 'align_left'
      | 'align_center'
      | 'align_right'
      | 'align_justify'
  ) => {
    if (acao === 'align_left' || acao === 'align_center' || acao === 'align_right' || acao === 'align_justify') {
      const alvo = acao.replace('align_', '') as 'left' | 'center' | 'right' | 'justify';
      const el = telaCheia ? textareaFullRef.current : textareaRef.current;
      const temSelecao = el && el.selectionStart !== el.selectionEnd;
      if (temSelecao) {
        inserirNoCursor((sel, ini) => {
          const pref = ini ? '' : '\n';
          const limpo = sel.replace(/^\[ALIGN:[a-z]+\]\s*/i, '');
          return `${pref}[ALIGN:${alvo}] ${limpo}`;
        });
      } else {
        onConfigVisualChange({ ...configVisual, alinhamentoPadrao: alvo });
      }
      return;
    }

    inserirNoCursor((sel, ini) => {
      const nl = ini ? '' : '\n';
      switch (acao) {
        case 'titulo':
          return `${nl}[${(sel || 'TÍTULO DA SEÇÃO').toUpperCase()}]\n`;
        case 'subtitulo':
          return `${nl}[SUB:${sel || 'Subtítulo da seção'}]\n`;
        case 'negrito':
          return sel ? `**${sel}**` : '**texto em negrito**';
        case 'italico':
          return sel ? `*${sel}*` : '*texto em itálico*';
        case 'sublinhado':
          return sel ? `__${sel}__` : '__texto sublinhado__';
        case 'lista':
          return sel
            ? sel
                .split('\n')
                .map((l) => (l.trim() ? `• ${l.replace(/^[•\-]\s*/, '')}` : l))
                .join('\n')
            : `${nl}• `;
        case 'lista_numerada':
          return sel
            ? sel
                .split('\n')
                .map((l, idx) => (l.trim() ? `${idx + 1}. ${l.replace(/^\d+\.\s*/, '')}` : l))
                .join('\n')
            : `${nl}1. `;
        case 'checkbox':
          return sel
            ? sel
                .split('\n')
                .map((l) => (l.trim() ? `[ ] ${l.replace(/^\[[ xX✓]\]\s*/, '')}` : l))
                .join('\n')
            : `${nl}[ ] Opção de confirmação`;
        case 'campo_preenchimento':
          return `${nl}${sel || 'Campo de preenchimento'}: ______________________________`;
        case 'tabela':
          return `${nl}| Item / Etapa | Descrição | Observação |\n| 1 | Preencha aqui | — |\n| 2 | Preencha aqui | — |\n`;
        case 'quebra_pagina':
          return `\n---QUEBRA-DE-PAGINA---\n`;
        default:
          return sel;
      }
    });
  };

  const handleUploadImagem = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    if (!['png', 'jpg', 'jpeg', 'webp'].includes(ext) || !file.type.startsWith('image/')) {
      toast.error('Formato não permitido. Utilize imagens PNG, JPG ou WEBP (SVG bloqueado por segurança).');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      toast.error('Imagem muito grande. Utilize imagens de até 4 MB.');
      return;
    }

    let storagePath: string | undefined;
    let previewUrl = '';

    if (onUploadImagemPrivada) {
      try {
        const up = await onUploadImagemPrivada(file);
        if (up?.storagePath) {
          storagePath = up.storagePath;
          previewUrl = up.signedUrl || '';
        }
      } catch {
        // fallback local controlado
      }
    }

    const finalizar = (urlFinal: string) => {
      const novaImg: ImagemDocumentoConfig = {
        id: `img_${Date.now().toString(36)}`,
        storagePath,
        dataUrl: urlFinal,
        legenda: file.name.replace(/\.[^.]+$/, ''),
        larguraPercent: 65,
        alinhamento: 'center',
      };
      onConfigVisualChange({
        ...configVisual,
        imagens: [...(configVisual.imagens || []), novaImg],
      });
      inserirNoCursor((_, ini) => `${ini ? '' : '\n'}[IMG:${novaImg.id}]\n`);
      toast.success(storagePath ? 'Imagem salva no Storage privado e inserida.' : 'Imagem inserida no documento.');
    };

    if (previewUrl) {
      finalizar(previewUrl);
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (!dataUrl.startsWith('data:image/')) return;
      finalizar(dataUrl);
    };
    reader.readAsDataURL(file);
  };

  const handleInserirCampoAuto = (chave: string) => {
    const lista = camposAutomaticosDisponiveis || CAMPOS_AUTO_PADRAO;
    const item = lista.find((c) => c.chave === chave);
    if (!item) return;
    const el = telaCheia ? textareaFullRef.current : textareaRef.current;
    const endPos = el ? el.selectionEnd : texto.length;
    const startPos = el ? el.selectionStart : texto.length;
    const charAntes = startPos > 0 ? texto[startPos - 1] : '';
    const charDepois = endPos < texto.length ? texto[endPos] : '';
    const prefixo = charAntes && !/\s/.test(charAntes) ? ' ' : '';
    const sufixo = charDepois === '[' ? '\n\n' : charDepois && !/\s|[.,;:!?\])]/.test(charDepois) ? ' ' : '';

    if (modoTemplate) {
      inserirNoCursor(() => `${prefixo}{{${item.chave}}}${sufixo}`);
      toast.info(`Campo automático "${item.rotulo}" inserido no modelo.`);
    } else {
      const val = item.valorAtual?.trim();
      const bloco = val ? val : `${item.rotulo}: ____________________`;
      inserirNoCursor(() => `${prefixo}${bloco}${sufixo}`);
    }
  };

  const handleAdicionarAssinaturaExtra = () => {
    if (!novoAssinantePapel.trim()) {
      toast.error('Informe o papel do signatário (ex.: Testemunha, Responsável Legal).');
      return;
    }
    const nova: AssinaturaExtraConfig = {
      id: `sig_${Date.now().toString(36)}`,
      papel: novoAssinantePapel.trim(),
      nome: novoAssinanteNome.trim() || undefined,
    };
    onConfigVisualChange({
      ...configVisual,
      assinaturasExtras: [...(configVisual.assinaturasExtras || []), nova],
    });
    setNovoAssinantePapel('');
    setNovoAssinanteNome('');
    toast.success('Campo de assinatura adicionado ao documento.');
  };

  const removerAssinaturaExtra = (id: string) => {
    onConfigVisualChange({
      ...configVisual,
      assinaturasExtras: (configVisual.assinaturasExtras || []).filter((s) => s.id !== id),
    });
  };

  const camposAutoLista = camposAutomaticosDisponiveis || CAMPOS_AUTO_PADRAO;
  const usarIdentidade = configVisual.usarIdentidadeClinica !== false;

  const renderToolbar = (emTelaCheia: boolean) => (
    <div
      className="flex flex-wrap items-center gap-1 rounded-xl border border-border/80 bg-muted/35 p-1.5"
      data-testid="editor-visual-toolbar"
    >
      {/* Desfazer / Refazer */}
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="h-7 w-7 p-0"
        title="Desfazer"
        disabled={undoStack.length === 0}
        onClick={handleUndo}
        data-testid="editor-btn-undo"
      >
        <Undo2 className="h-3.5 w-3.5" />
      </Button>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="h-7 w-7 p-0"
        title="Refazer"
        disabled={redoStack.length === 0}
        onClick={handleRedo}
        data-testid="editor-btn-redo"
      >
        <Redo2 className="h-3.5 w-3.5" />
      </Button>

      <span className="h-4 w-px bg-border mx-0.5" />

      {/* Título, Subtítulo, Negrito, Itálico, Sublinhado */}
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="h-7 w-7 p-0"
        title="Título de seção"
        onClick={() => handleFormatar('titulo')}
      >
        <Heading1 className="h-3.5 w-3.5" />
      </Button>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="h-7 w-7 p-0"
        title="Subtítulo"
        onClick={() => handleFormatar('subtitulo')}
      >
        <Heading2 className="h-3.5 w-3.5" />
      </Button>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="h-7 w-7 p-0"
        title="Negrito"
        onClick={() => handleFormatar('negrito')}
        data-testid="central-btn-negrito"
      >
        <Bold className="h-3.5 w-3.5" />
      </Button>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="h-7 w-7 p-0"
        title="Itálico"
        onClick={() => handleFormatar('italico')}
        data-testid="editor-btn-italico"
      >
        <Italic className="h-3.5 w-3.5" />
      </Button>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="h-7 w-7 p-0"
        title="Sublinhado"
        onClick={() => handleFormatar('sublinhado')}
        data-testid="editor-btn-sublinhado"
      >
        <Underline className="h-3.5 w-3.5" />
      </Button>

      <span className="h-4 w-px bg-border mx-0.5" />

      {/* Alinhamento */}
      <Button
        type="button"
        size="sm"
        variant={configVisual.alinhamentoPadrao === 'left' || !configVisual.alinhamentoPadrao ? 'secondary' : 'ghost'}
        className="h-7 w-7 p-0"
        title="Alinhar à esquerda"
        onClick={() => handleFormatar('align_left')}
      >
        <AlignLeft className="h-3.5 w-3.5" />
      </Button>
      <Button
        type="button"
        size="sm"
        variant={configVisual.alinhamentoPadrao === 'center' ? 'secondary' : 'ghost'}
        className="h-7 w-7 p-0"
        title="Centralizar"
        onClick={() => handleFormatar('align_center')}
      >
        <AlignCenter className="h-3.5 w-3.5" />
      </Button>
      <Button
        type="button"
        size="sm"
        variant={configVisual.alinhamentoPadrao === 'right' ? 'secondary' : 'ghost'}
        className="h-7 w-7 p-0"
        title="Alinhar à direita"
        onClick={() => handleFormatar('align_right')}
      >
        <AlignRight className="h-3.5 w-3.5" />
      </Button>
      <Button
        type="button"
        size="sm"
        variant={configVisual.alinhamentoPadrao === 'justify' ? 'secondary' : 'ghost'}
        className="h-7 w-7 p-0"
        title="Justificar"
        onClick={() => handleFormatar('align_justify')}
      >
        <AlignJustify className="h-3.5 w-3.5" />
      </Button>

      <span className="h-4 w-px bg-border mx-0.5" />

      {/* Listas, Tabela, Checkbox, Campo de preenchimento, Quebra, Imagem */}
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="h-7 w-7 p-0"
        title="Lista com marcadores"
        onClick={() => handleFormatar('lista')}
        data-testid="central-btn-lista"
      >
        <List className="h-3.5 w-3.5" />
      </Button>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="h-7 w-7 p-0"
        title="Lista numerada"
        onClick={() => handleFormatar('lista_numerada')}
        data-testid="editor-btn-lista-numerada"
      >
        <ListOrdered className="h-3.5 w-3.5" />
      </Button>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="h-7 w-7 p-0"
        title="Inserir tabela"
        onClick={() => handleFormatar('tabela')}
        data-testid="editor-btn-tabela"
      >
        <Table2 className="h-3.5 w-3.5" />
      </Button>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="h-7 w-7 p-0"
        title="Inserir caixa de seleção"
        onClick={() => handleFormatar('checkbox')}
        data-testid="editor-btn-checkbox"
      >
        <CheckSquare className="h-3.5 w-3.5" />
      </Button>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="h-7 px-2 text-[11px]"
        title="Inserir campo de preenchimento"
        onClick={() => handleFormatar('campo_preenchimento')}
        data-testid="editor-btn-campo-fill"
      >
        <FilePlus2 className="h-3.5 w-3.5 mr-1" />
        Campo
      </Button>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="h-7 w-7 p-0"
        title="Inserir quebra de página"
        onClick={() => handleFormatar('quebra_pagina')}
        data-testid="editor-btn-quebra-pagina"
      >
        <Scissors className="h-3.5 w-3.5" />
      </Button>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="h-7 w-7 p-0"
        title="Inserir imagem"
        onClick={() => imageInputRef.current?.click()}
        data-testid="editor-btn-imagem"
      >
        <ImagePlus className="h-3.5 w-3.5" />
      </Button>

      <span className="h-4 w-px bg-border mx-0.5" />

      {/* Seletor pesquisável das 19 variáveis automáticas (sem exibir códigos técnicos ao usuário) */}
      <Button
        type="button"
        size="sm"
        variant={mostrarSeletorVariaveis ? 'secondary' : 'outline'}
        className="h-7 px-2 text-[11px] bg-background"
        onClick={() => setMostrarSeletorVariaveis((v) => !v)}
        data-testid="editor-btn-variaveis-automaticas"
      >
        <Sparkles className="h-3 w-3 mr-1 text-amber-600 shrink-0" />
        Dados automáticos ({camposAutoLista.length})
      </Button>

      {/* Fonte & Espaçamento & Cabeçalho/Rodapé/Assinaturas */}
      <Button
        type="button"
        size="sm"
        variant={mostrarConfigLayout ? 'secondary' : 'ghost'}
        className="h-7 px-2 text-[11px]"
        onClick={() => setMostrarConfigLayout((v) => !v)}
        data-testid="editor-btn-config-layout"
      >
        <SlidersHorizontal className="h-3.5 w-3.5 mr-1" />
        Layout A4
      </Button>

      <div className="flex items-center gap-1 ml-auto">
        <Button
          type="button"
          size="sm"
          variant={modoVisao === 'preview_a4' ? 'default' : 'outline'}
          className="h-7 px-2 text-[11px]"
          onClick={() => setModoVisao((v) => (v === 'preview_a4' ? 'editar' : 'preview_a4'))}
          data-testid="editor-btn-preview-a4"
        >
          <Eye className="h-3.5 w-3.5 mr-1" />
          {modoVisao === 'preview_a4' ? 'Voltar ao editor' : 'Prévia A4'}
        </Button>

        {!emTelaCheia ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 px-2 text-[11px]"
            onClick={() => setTelaCheia(true)}
            data-testid="central-btn-expandir-editor"
          >
            <Maximize2 className="h-3.5 w-3.5 mr-1" />
            Tela cheia
          </Button>
        ) : (
          <Button
            type="button"
            size="sm"
            variant="default"
            className="h-7 px-2.5 text-[11px]"
            onClick={() => setTelaCheia(false)}
          >
            <Minimize2 className="h-3.5 w-3.5 mr-1" />
            Fechar tela cheia
          </Button>
        )}

        {personalizacaoManualAtiva && onSolicitarRestauracao && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-[11px] text-amber-700 dark:text-amber-400"
            onClick={onSolicitarRestauracao}
            data-testid="central-btn-restaurar-modelo"
          >
            <RotateCcw className="h-3.5 w-3.5 mr-1" />
            Restaurar
          </Button>
        )}
      </div>
    </div>
  );

  const renderPainelLayout = () =>
    mostrarConfigLayout ? (
      <div
        className="rounded-xl border border-border/80 bg-muted/20 p-3 space-y-3 text-xs"
        data-testid="editor-painel-layout"
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="space-y-1">
            <Label className="text-[11px]">Tamanho da fonte</Label>
            <Select
              value={configVisual.tamanhoFonte || 'normal'}
              onValueChange={(v: any) => onConfigVisualChange({ ...configVisual, tamanhoFonte: v })}
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="pequeno">Compacta (9pt)</SelectItem>
                <SelectItem value="normal">Padrão (10pt)</SelectItem>
                <SelectItem value="grande">Ampliada (11.5pt)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-[11px]">Espaçamento</Label>
            <Select
              value={configVisual.espacamentoLinhas || 'normal'}
              onValueChange={(v: any) => onConfigVisualChange({ ...configVisual, espacamentoLinhas: v })}
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="compacto">Compacto</SelectItem>
                <SelectItem value="normal">Normal</SelectItem>
                <SelectItem value="amplo">Amplo</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-end pb-1">
            <label className="flex items-center gap-2 cursor-pointer">
              <Checkbox
                checked={usarIdentidade}
                onCheckedChange={(v) =>
                  onConfigVisualChange({ ...configVisual, usarIdentidadeClinica: Boolean(v) })
                }
              />
              <span className="text-xs font-medium">Identidade visual da clínica</span>
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="space-y-1">
            <Label className="text-[11px]">Subtítulo do documento</Label>
            <Input
              className="h-8 text-xs"
              value={configVisual.subtitulo || ''}
              onChange={(e) => onConfigVisualChange({ ...configVisual, subtitulo: e.target.value })}
              placeholder="Ex.: Documento informativo e termo de ciência"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-[11px]">Cabeçalho personalizado</Label>
            <Input
              className="h-8 text-xs"
              value={configVisual.cabecalhoPersonalizado || ''}
              onChange={(e) =>
                onConfigVisualChange({ ...configVisual, cabecalhoPersonalizado: e.target.value })
              }
              placeholder="Opcional (substitui slogan no topo)"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-[11px]">Rodapé personalizado</Label>
            <Input
              className="h-8 text-xs"
              value={configVisual.rodapePersonalizado || ''}
              onChange={(e) =>
                onConfigVisualChange({ ...configVisual, rodapePersonalizado: e.target.value })
              }
              placeholder="Ex.: Documento confidencial — uso clínico"
            />
          </div>
        </div>

        {/* Campos extras de assinatura */}
        <div className="pt-2 border-t border-border/60 space-y-2">
          <p className="font-semibold flex items-center gap-1.5 text-[11px] text-foreground">
            <PenTool className="h-3.5 w-3.5 text-amber-600" />
            Campos extras de assinatura (ex.: Testemunha, Responsável Legal)
          </p>
          <div className="flex flex-wrap gap-2">
            <Input
              className="h-8 text-xs flex-1 min-w-[150px]"
              value={novoAssinantePapel}
              onChange={(e) => setNovoAssinantePapel(e.target.value)}
              placeholder="Papel (ex.: Testemunha)"
            />
            <Input
              className="h-8 text-xs flex-1 min-w-[150px]"
              value={novoAssinanteNome}
              onChange={(e) => setNovoAssinanteNome(e.target.value)}
              placeholder="Nome (opcional)"
            />
            <Button type="button" size="sm" variant="outline" className="h-8 text-xs" onClick={handleAdicionarAssinaturaExtra}>
              <Plus className="h-3.5 w-3.5 mr-1" />
              Adicionar assinatura
            </Button>
          </div>
          {(configVisual.assinaturasExtras || []).length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {(configVisual.assinaturasExtras || []).map((s) => (
                <Badge key={s.id} variant="secondary" className="text-[11px] gap-1.5 py-1">
                  <span>{s.papel}{s.nome ? ` (${s.nome})` : ''}</span>
                  <button
                    type="button"
                    onClick={() => removerAssinaturaExtra(s.id)}
                    className="text-muted-foreground hover:text-destructive"
                    title="Remover assinatura"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </Badge>
              ))}
            </div>
          )}
        </div>
      </div>
    ) : null;

  const renderPreviewA4 = () => (
    <div
      className="mx-auto w-full max-w-[794px] rounded-xl border border-[#DFCCA8] bg-[#FFFDF9] text-[#2F261C] shadow-sm p-5 sm:p-8 space-y-4"
      data-testid="editor-preview-a4"
    >
      {/* Cabeçalho A4 */}
      {usarIdentidade ? (
        <div className="rounded-xl border border-[#DFCCA8] bg-[#FAF6EE] p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex items-center gap-3">
            {clinicaSnapshot?.logoUrl && (
              <img
                src={clinicaSnapshot.logoUrl}
                alt="Logo da clínica"
                className="h-11 w-11 object-contain rounded-lg bg-white/80 p-1 border border-[#EADFCB]"
              />
            )}
            <div>
              <p className="text-sm font-bold text-[#2F261C]">
                {clinicaSnapshot?.nomeClinica || 'Dra. Rosângela — Duracenski Odontologia'}
              </p>
              <p className="text-[11px] italic text-[#8C6F3E]">
                {configVisual.cabecalhoPersonalizado?.trim() || 'Lapidando sorrisos.'}
              </p>
              {(clinicaSnapshot?.cnpj || clinicaSnapshot?.telefone) && (
                <p className="text-[10px] text-[#6B5A45]">
                  {[clinicaSnapshot?.cnpj ? `CNPJ ${clinicaSnapshot.cnpj}` : '', clinicaSnapshot?.telefone || '']
                    .filter(Boolean)
                    .join(' • ')}
                </p>
              )}
            </div>
          </div>
          <Badge variant="outline" className="text-[10px] border-[#DFCCA8] text-[#755A2E] self-start sm:self-center">
            Pré-visualização A4
          </Badge>
        </div>
      ) : (
        configVisual.cabecalhoPersonalizado?.trim() && (
          <p className="text-center text-xs text-[#6B5A45] border-b border-[#EADFCB] pb-2">
            {configVisual.cabecalhoPersonalizado}
          </p>
        )
      )}

      {/* Título e Subtítulo */}
      <div className="text-center space-y-1">
        <h3 className="text-base sm:text-lg font-bold text-[#2F261C]">{titulo || 'Documento sem título'}</h3>
        {configVisual.subtitulo?.trim() && (
          <p className="text-xs italic text-[#6B5A45]">{configVisual.subtitulo}</p>
        )}
      </div>

      {/* Identificação */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 rounded-xl bg-[#FAF6EE] border border-[#EADFCB] p-3 text-xs">
        <p><strong>Paciente:</strong> {pacienteNome}</p>
        {pacienteCpf && <p><strong>CPF:</strong> {pacienteCpf}</p>}
        <p><strong>Profissional:</strong> {profissionalNome}{profissionalCro ? ` • ${profissionalCro}` : ''}</p>
        {dataProcedimentoBr && <p><strong>Data:</strong> {dataProcedimentoBr}</p>}
      </div>

      {/* Corpo */}
      <div className="min-h-[160px] text-[#2F261C]">
        <DocumentoClinicoTextoFormatado texto={texto} configVisual={configVisual} />
      </div>

      {/* Declaração */}
      {blocoDeclaracao.trim() && (
        <div className="rounded-xl bg-[#F3EAD8] border border-[#DFCCA8] p-3 text-[11px] leading-relaxed text-[#4B3D2C]">
          <p className="font-semibold uppercase text-[10px] text-[#755A2E] mb-1">
            Declaração e Manifestação de Vontade
          </p>
          <p>{blocoDeclaracao}</p>
        </div>
      )}

      {/* Assinaturas */}
      <div className={`grid gap-3 pt-2 ${exigeAssinaturaPaciente ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}>
        <div className="rounded-xl border border-[#DFCCA8] bg-white p-3 text-center space-y-1">
          <div className="h-8 border-b border-[#C9B796] mx-4" />
          <p className="text-xs font-semibold">{profissionalNome}</p>
          <p className="text-[10px] text-[#7D6A52]">Profissional Responsável {profissionalCro ? `• ${profissionalCro}` : ''}</p>
        </div>
        {exigeAssinaturaPaciente && (
          <div className="rounded-xl border border-[#DFCCA8] bg-white p-3 text-center space-y-1">
            <div className="h-8 border-b border-[#C9B796] mx-4" />
            <p className="text-xs font-semibold">{pacienteNome}</p>
            <p className="text-[10px] text-[#7D6A52]">Paciente / Representante Legal</p>
          </div>
        )}
        {(configVisual.assinaturasExtras || []).map((s) => (
          <div key={s.id} className="rounded-xl border border-[#DFCCA8] bg-white p-3 text-center space-y-1">
            <div className="h-8 border-b border-[#C9B796] mx-4" />
            <p className="text-xs font-semibold">{s.nome || s.papel}</p>
            <p className="text-[10px] text-[#7D6A52]">{s.papel}</p>
          </div>
        ))}
      </div>

      {/* Rodapé */}
      {configVisual.rodapePersonalizado?.trim() && (
        <div className="pt-2 border-t border-[#EADFCB] text-[10px] text-[#7D6A52] flex items-center justify-between">
          <span>{configVisual.rodapePersonalizado}</span>
          <span>Página 1</span>
        </div>
      )}
    </div>
  );

  const renderCorpoEditor = (emTelaCheia: boolean) => (
    <div className="space-y-2.5">
      {onTituloChange && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label className="text-[11px] text-muted-foreground">Título do documento</Label>
            <Input
              value={titulo}
              onChange={(e) => onTituloChange(e.target.value)}
              placeholder="Ex.: Termo de Ciência Personalizado"
              className="h-9 text-sm font-medium"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-[11px] text-muted-foreground">Subtítulo (opcional)</Label>
            <Input
              value={configVisual.subtitulo || ''}
              onChange={(e) => onConfigVisualChange({ ...configVisual, subtitulo: e.target.value })}
              placeholder="Breve descrição exibida abaixo do título"
              className="h-9 text-xs"
            />
          </div>
        </div>
      )}

      {renderToolbar(emTelaCheia)}

      {/* Seletor pesquisável das 19 variáveis automáticas */}
      {mostrarSeletorVariaveis && (
        <div
          className="rounded-xl border border-amber-500/35 bg-amber-50/30 dark:bg-amber-950/15 p-2.5 space-y-2"
          data-testid="editor-seletor-variaveis-pesquisavel"
        >
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
              <Input
                value={buscaVariavel}
                onChange={(e) => setBuscaVariavel(e.target.value)}
                placeholder="Pesquisar dado automático (nome, CPF, RG, idade, responsável, CRO, CNPJ, dentes...)"
                className="h-8 pl-8 text-xs bg-background"
              />
            </div>
            <Button type="button" size="sm" variant="ghost" className="h-8 text-xs" onClick={() => setMostrarSeletorVariaveis(false)}>
              Fechar
            </Button>
          </div>
          <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto">
            {camposAutoLista
              .filter((c) => !buscaVariavel.trim() || c.rotulo.toLowerCase().includes(buscaVariavel.trim().toLowerCase()))
              .map((c) => (
                <button
                  key={c.chave}
                  type="button"
                  onClick={() => handleInserirCampoAuto(c.chave)}
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-background hover:border-primary hover:bg-primary/5 px-2 py-1 text-[11px] font-medium transition-colors"
                  data-testid={`btn-inserir-var-${c.chave}`}
                >
                  <Plus className="h-3 w-3 text-amber-600" />
                  <span>{c.rotulo}</span>
                </button>
              ))}
          </div>
        </div>
      )}

      {/* Painel de Posicionamento de Campos de Assinatura quando um PDF original compatível foi preservado */}
      {configVisual.pdfOriginalNome && (
        <div
          className="rounded-xl border border-purple-500/35 bg-purple-50/30 dark:bg-purple-950/15 p-3 space-y-2 text-xs"
          data-testid="editor-pdf-preservado-assinaturas"
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <p className="font-semibold text-purple-900 dark:text-purple-200 flex items-center gap-1.5">
              <FileCheck2 className="h-4 w-4 text-purple-600" />
              PDF original preservado: {configVisual.pdfOriginalNome} ({configVisual.pdfOriginalTotalPaginas || 1} pág.)
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 text-[11px]"
              onClick={() =>
                onConfigVisualChange({
                  ...configVisual,
                  posicoesAssinaturaPdf: [
                    ...(configVisual.posicoesAssinaturaPdf || []),
                    {
                      id: `sig-pdf-${Date.now().toString(36)}`,
                      papel: 'Signatário adicional',
                      pagina: configVisual.pdfOriginalTotalPaginas || 1,
                      xPercent: 10,
                      yPercent: 68,
                      larguraPercent: 38,
                    },
                  ],
                })
              }
            >
              <Plus className="h-3 w-3 mr-1" />
              Posicionar assinatura
            </Button>
          </div>
          <div className="space-y-1.5">
            {(configVisual.posicoesAssinaturaPdf || []).map((pos, idx) => (
              <div key={pos.id} className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 items-center rounded-lg bg-background/80 border border-border/60 p-2">
                <Input
                  className="h-7 text-[11px] sm:col-span-2"
                  value={pos.papel}
                  onChange={(e) => {
                    const next = [...(configVisual.posicoesAssinaturaPdf || [])];
                    next[idx] = { ...pos, papel: e.target.value };
                    onConfigVisualChange({ ...configVisual, posicoesAssinaturaPdf: next });
                  }}
                />
                <div className="flex items-center gap-1">
                  <span className="text-[10px] text-muted-foreground">Pág.</span>
                  <Input
                    type="number"
                    min={1}
                    max={configVisual.pdfOriginalTotalPaginas || 1}
                    className="h-7 text-[11px]"
                    value={pos.pagina}
                    onChange={(e) => {
                      const next = [...(configVisual.posicoesAssinaturaPdf || [])];
                      next[idx] = { ...pos, pagina: Math.max(1, Number(e.target.value) || 1) };
                      onConfigVisualChange({ ...configVisual, posicoesAssinaturaPdf: next });
                    }}
                  />
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-[10px] text-muted-foreground">X%</span>
                  <Input
                    type="number"
                    min={0}
                    max={80}
                    className="h-7 text-[11px]"
                    value={pos.xPercent}
                    onChange={(e) => {
                      const next = [...(configVisual.posicoesAssinaturaPdf || [])];
                      next[idx] = { ...pos, xPercent: Math.min(80, Math.max(0, Number(e.target.value) || 0)) };
                      onConfigVisualChange({ ...configVisual, posicoesAssinaturaPdf: next });
                    }}
                  />
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-[10px] text-muted-foreground">Y%</span>
                  <Input
                    type="number"
                    min={0}
                    max={92}
                    className="h-7 text-[11px]"
                    value={pos.yPercent}
                    onChange={(e) => {
                      const next = [...(configVisual.posicoesAssinaturaPdf || [])];
                      next[idx] = { ...pos, yPercent: Math.min(92, Math.max(0, Number(e.target.value) || 0)) };
                      onConfigVisualChange({ ...configVisual, posicoesAssinaturaPdf: next });
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {renderPainelLayout()}

      {modoVisao === 'preview_a4' ? (
        renderPreviewA4()
      ) : (
        <div className={`grid gap-3 ${emTelaCheia ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'}`}>
          <div className="space-y-1.5">
            <Textarea
              ref={emTelaCheia ? textareaFullRef : textareaRef}
              rows={emTelaCheia ? 20 : 9}
              value={texto}
              onChange={(e) => aplicarMudancaTexto(e.target.value)}
              placeholder="Digite ou formate livremente o conteúdo do documento..."
              className={`font-sans text-sm leading-relaxed ${emTelaCheia ? 'min-h-[60vh]' : ''}`}
              data-testid={emTelaCheia ? `${textareaTestId}-fullscreen` : textareaTestId}
            />
            {onBlocoDeclaracaoChange && (
              <div className="space-y-1 pt-1">
                <Label className="text-[11px] text-muted-foreground">
                  Bloco de declaração / manifestação (opcional)
                </Label>
                <Textarea
                  rows={2}
                  value={blocoDeclaracao}
                  onChange={(e) => onBlocoDeclaracaoChange(e.target.value)}
                  placeholder="Texto da declaração exibido antes das assinaturas..."
                  className="text-xs"
                />
              </div>
            )}
          </div>
          {emTelaCheia && (
            <div className="overflow-y-auto max-h-[72vh] pr-1">{renderPreviewA4()}</div>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-2" data-testid="editor-visual-documento-clinico">
      <input
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={handleUploadImagem}
      />

      {renderCorpoEditor(false)}

      {/* Modo Tela Cheia com Prévia A4 lado a lado */}
      <Dialog open={telaCheia} onOpenChange={setTelaCheia}>
        <DialogContent
          mobileFullScreen
          className="max-w-6xl w-[97vw] h-[94vh] flex flex-col p-0 overflow-hidden"
          data-testid="central-editor-tela-cheia"
        >
          <div className="px-4 sm:px-6 py-3 border-b border-border flex items-center justify-between gap-2 shrink-0">
            <div className="min-w-0">
              <DialogTitle className="text-sm sm:text-base truncate">
                Editor Visual Completo — {titulo || 'Novo Documento'}
              </DialogTitle>
              <DialogDescription className="text-xs truncate">
                Edite visualmente à esquerda e acompanhe a pré-visualização fiel em formato A4 à direita.
              </DialogDescription>
            </div>
          </div>
          <div className="flex-1 overflow-y-auto p-4 sm:p-5">{renderCorpoEditor(true)}</div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default EditorVisualDocumentoClinico;
