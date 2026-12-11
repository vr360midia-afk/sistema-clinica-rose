import React, { useMemo, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { MessageSquare, RotateCcw, Save, Eye, Search, Loader2, Sparkles } from 'lucide-react';
import {
  CATEGORIAS_MENSAGEM_WHATSAPP,
  CategoriaMensagemWhatsapp,
  ChaveMensagemWhatsapp,
  DEFINICOES_MENSAGENS_WHATSAPP,
  MapaMensagensWhatsapp,
  renderizarMensagemWhatsappCentral,
} from '@/utils/mensagensWhatsappCentral';

interface CentralMensagensWhatsappCardProps {
  mensagens: MapaMensagensWhatsapp;
  onChange: (novoMapa: MapaMensagensWhatsapp) => void;
  onSave: () => Promise<boolean | void>;
  saving?: boolean;
  nomeClinica?: string;
}

const EXEMPLO_VARIAVEIS = {
  nome_paciente: 'Maria Clara Demonstração',
  primeiro_nome: 'Maria',
  profissional: 'Dra. Rosângela',
  titulo: 'Lentes em Resina Superior',
  link: 'https://app.lentesemresinamaceio.com.br/exemplo-seguro',
  data: '18/12/2026',
  horario: '14:30',
  procedimento: 'Lentes em Resina Superior',
  valor: 'R$ 1.500,00',
};

export const CentralMensagensWhatsappCard: React.FC<CentralMensagensWhatsappCardProps> = ({
  mensagens,
  onChange,
  onSave,
  saving = false,
  nomeClinica = 'Duracenski Odontologia',
}) => {
  const [categoriaAtiva, setCategoriaAtiva] = useState<'todas' | CategoriaMensagemWhatsapp>('todas');
  const [busca, setBusca] = useState('');
  const [previewAberta, setPreviewAberta] = useState<Record<string, boolean>>({});

  const itensFiltrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return DEFINICOES_MENSAGENS_WHATSAPP.filter((def) => {
      if (categoriaAtiva !== 'todas' && def.categoria !== categoriaAtiva) return false;
      if (!q) return true;
      return (
        def.titulo.toLowerCase().includes(q) ||
        def.descricao.toLowerCase().includes(q) ||
        def.chave.toLowerCase().includes(q)
      );
    });
  }, [categoriaAtiva, busca]);

  const handleUpdate = (chave: ChaveMensagemWhatsapp, valor: string) => {
    onChange({
      ...mensagens,
      [chave]: valor,
    });
  };

  const handleReset = (chave: ChaveMensagemWhatsapp) => {
    const copia = { ...mensagens };
    delete copia[chave];
    onChange(copia);
  };

  const handleInsertVar = (chave: ChaveMensagemWhatsapp, atual: string, variavel: string) => {
    const sep = atual && !atual.endsWith(' ') && !atual.endsWith('\n') ? ' ' : '';
    handleUpdate(chave, `${atual}${sep}${variavel}`);
  };

  const qtdPersonalizadas = Object.values(mensagens || {}).filter((v) => Boolean(v && v.trim())).length;

  return (
    <Card data-testid="central-mensagens-whatsapp-card" className="border-border/80">
      <CardHeader className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
              <MessageSquare className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              Central Geral de Mensagens Padrão do WhatsApp
            </CardTitle>
            <CardDescription className="text-xs sm:text-sm">
              Edite em um único lugar todas as mensagens padrão enviadas para pacientes (orçamentos, contratos, documentos clínicos, orientações, anamnese, agenda e financeiro). As variáveis entre chaves são preenchidas automaticamente.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Badge variant="secondary" className="text-xs">
              {DEFINICOES_MENSAGENS_WHATSAPP.length} modelos • {qtdPersonalizadas} personalizado(s)
            </Badge>
            <Button
              type="button"
              size="sm"
              disabled={saving}
              onClick={onSave}
              data-testid="btn-salvar-mensagens-whatsapp"
              className="h-9 text-xs font-semibold gap-1.5"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              Salvar mensagens
            </Button>
          </div>
        </div>

        {/* Filtros por categoria e busca */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
          <div className="relative flex-1 min-w-0">
            <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar modelo (ex.: orçamento, contrato, consulta, PIX...)"
              className="pl-8 h-9 text-xs"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCategoriaAtiva('todas')}
              className={`h-8 min-h-0 px-2.5 rounded-lg text-xs font-medium border transition-colors ${
                categoriaAtiva === 'todas'
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'bg-background text-muted-foreground border-border hover:text-foreground'
              }`}
            >
              Todas
            </button>
            {(Object.keys(CATEGORIAS_MENSAGEM_WHATSAPP) as CategoriaMensagemWhatsapp[]).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoriaAtiva(cat)}
                className={`h-8 min-h-0 px-2.5 rounded-lg text-xs font-medium border transition-colors ${
                  categoriaAtiva === cat
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-background text-muted-foreground border-border hover:text-foreground'
                }`}
              >
                {CATEGORIAS_MENSAGEM_WHATSAPP[cat]}
              </button>
            ))}
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {itensFiltrados.map((def) => {
          const valorAtual = mensagens?.[def.chave] ?? def.padrao;
          const estaPersonalizado =
            Boolean(mensagens?.[def.chave]) && mensagens[def.chave]?.trim() !== def.padrao.trim();
          const mostrarPreview = Boolean(previewAberta[def.chave]);
          const previaRenderizada = renderizarMensagemWhatsappCentral(
            def.chave,
            { ...EXEMPLO_VARIAVEIS, nome_clinica: nomeClinica },
            { [def.chave]: valorAtual }
          );

          return (
            <div
              key={def.chave}
              data-testid={`modelo-whatsapp-${def.chave}`}
              className="rounded-xl border border-border/80 bg-card/60 p-3.5 sm:p-4 space-y-2.5"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h4 className="text-sm font-semibold text-foreground">{def.titulo}</h4>
                    <Badge variant="outline" className="text-[10px]">
                      {CATEGORIAS_MENSAGEM_WHATSAPP[def.categoria]}
                    </Badge>
                    {estaPersonalizado && (
                      <Badge className="text-[10px] bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                        Personalizado
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">{def.descricao}</p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setPreviewAberta((prev) => ({ ...prev, [def.chave]: !prev[def.chave] }))
                    }
                    className="h-7 min-h-0 px-2.5 text-[11px] gap-1"
                  >
                    <Eye className="h-3 w-3" />
                    {mostrarPreview ? 'Ocultar prévia' : 'Prévia'}
                  </Button>
                  {estaPersonalizado && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => handleReset(def.chave)}
                      className="h-7 min-h-0 px-2 text-[11px] gap-1 text-muted-foreground hover:text-foreground"
                      title="Restaurar texto padrão original"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Restaurar
                    </Button>
                  )}
                </div>
              </div>

              <Textarea
                rows={4}
                value={valorAtual}
                onChange={(e) => handleUpdate(def.chave, e.target.value)}
                data-testid={`textarea-whatsapp-${def.chave}`}
                className="text-xs sm:text-sm leading-relaxed font-normal"
              />

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-muted-foreground flex items-center gap-1 mr-1">
                  <Sparkles className="h-3 w-3 text-primary" />
                  Inserir variável:
                </span>
                {def.variaveis.map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => handleInsertVar(def.chave, valorAtual, v)}
                    className="h-6 min-h-0 px-2 rounded-md border border-border bg-muted/40 hover:bg-muted text-[11px] font-mono text-foreground transition-colors"
                  >
                    {v}
                  </button>
                ))}
              </div>

              {mostrarPreview && (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/[0.06] p-3 text-xs whitespace-pre-wrap text-foreground">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 mb-1.5">
                    Prévia simulada (dados fictícios)
                  </p>
                  {previaRenderizada}
                </div>
              )}
            </div>
          );
        })}

        <div className="flex justify-end pt-2 border-t border-border/60">
          <Button
            type="button"
            disabled={saving}
            onClick={onSave}
            className="h-10 px-4 text-xs font-semibold gap-1.5"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Salvar todas as mensagens padrão
          </Button>
        </div>
      </CardContent>
    </Card>
  );
};

export default CentralMensagensWhatsappCard;
