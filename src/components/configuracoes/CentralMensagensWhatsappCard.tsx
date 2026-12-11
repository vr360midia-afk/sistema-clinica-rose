import React, { useMemo, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import {
  CheckCircle2,
  Eye,
  History,
  Loader2,
  MessageSquare,
  RotateCcw,
  Save,
  Search,
  Sparkles,
} from 'lucide-react';
import {
  CATEGORIAS_MENSAGEM_WHATSAPP,
  CategoriaMensagemWhatsapp,
  ChaveMensagemWhatsapp,
  ConfigModeloWhatsappEditado,
  DEFINICOES_MENSAGENS_WHATSAPP,
  MapaMensagensWhatsapp,
  normalizarValorModelo,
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
  link_orcamento: 'https://app.lentesemresinamaceio.com.br/orcamento/exemplo',
  link_contrato: 'https://app.lentesemresinamaceio.com.br/contrato/exemplo',
  link_documento: 'https://app.lentesemresinamaceio.com.br/documento-clinico/exemplo',
  link_anamnese: 'https://app.lentesemresinamaceio.com.br/anamnese/exemplo',
  link_avaliacao: 'https://g.page/r/avaliacao-exemplo',
  data: '18/12/2026',
  vencimento: '20/12/2026',
  horario: '14:30',
  procedimento: 'Lentes em Resina Superior',
  valor: 'R$ 1.500,00',
  endereco: 'JTR - Edifício Espanha - Sl 405 - Jatiúca, Maceió - AL',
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
  const [historicoAberto, setHistoricoAberto] = useState<Record<string, boolean>>({});

  const itensFiltrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return DEFINICOES_MENSAGENS_WHATSAPP.filter((def) => {
      const salvo = normalizarValorModelo(mensagens?.[def.chave]);
      const catEfetiva = salvo?.categoria || def.categoria;
      const nomeEfetivo = salvo?.nome || def.titulo;
      if (categoriaAtiva !== 'todas' && catEfetiva !== categoriaAtiva) return false;
      if (!q) return true;
      return (
        nomeEfetivo.toLowerCase().includes(q) ||
        def.descricao.toLowerCase().includes(q) ||
        def.chave.toLowerCase().includes(q)
      );
    });
  }, [categoriaAtiva, busca, mensagens]);

  const atualizarModelo = (
    chave: ChaveMensagemWhatsapp,
    patch: Partial<ConfigModeloWhatsappEditado>,
    resumoAcao?: string
  ) => {
    const def = DEFINICOES_MENSAGENS_WHATSAPP.find((d) => d.chave === chave)!;
    const atual = normalizarValorModelo(mensagens?.[chave]) || {
      nome: def.titulo,
      categoria: def.categoria,
      conteudo: def.padrao,
      ativo: true,
      aprovadoPelaProfissional: Boolean(def.aprovadoOriginalmente),
      historico: [],
    };
    const novoHistorico = resumoAcao
      ? [
          ...(atual.historico || []).slice(-9),
          { dataHora: new Date().toISOString(), autor: 'Equipe Clínica', resumo: resumoAcao },
        ]
      : atual.historico || [];

    onChange({
      ...mensagens,
      [chave]: {
        ...atual,
        ...patch,
        historico: novoHistorico,
      },
    });
  };

  const handleReset = (chave: ChaveMensagemWhatsapp) => {
    const copia = { ...mensagens };
    delete copia[chave];
    onChange(copia);
  };

  const qtdPersonalizadas = Object.values(mensagens || {}).filter((v) => Boolean(normalizarValorModelo(v))).length;

  return (
    <Card data-testid="central-mensagens-whatsapp-card" className="border-border/80">
      <CardHeader className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
              <MessageSquare className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              Central de Comunicação WhatsApp — Modelos Editáveis
            </CardTitle>
            <CardDescription className="text-xs sm:text-sm">
              Organizada nas 5 categorias oficiais (Agenda, Comercial, Clínico, Financeiro e Relacionamento). Nenhuma mensagem é enviada automaticamente — todas passam por revisão antes da abertura do WhatsApp.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Badge variant="secondary" className="text-xs">
              {DEFINICOES_MENSAGENS_WHATSAPP.length} modelos • {qtdPersonalizadas} salvo(s)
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
              Salvar modelos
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
              placeholder="Buscar modelo (ex.: confirmação, orçamento, TCLE, recibo, Google...)"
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
              Todas ({DEFINICOES_MENSAGENS_WHATSAPP.length})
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
          const salvo = normalizarValorModelo(mensagens?.[def.chave]);
          const nomeAtual = salvo?.nome ?? def.titulo;
          const catAtual = salvo?.categoria ?? def.categoria;
          const conteudoAtual = salvo?.conteudo ?? def.padrao;
          const ativo = salvo?.ativo ?? true;
          const aprovado = salvo?.aprovadoPelaProfissional ?? Boolean(def.aprovadoOriginalmente);
          const historico = salvo?.historico || [];
          const estaPersonalizado = Boolean(salvo);

          const mostrarPreview = Boolean(previewAberta[def.chave]);
          const mostrarHist = Boolean(historicoAberto[def.chave]);
          const previaRenderizada = renderizarMensagemWhatsappCentral(
            def.chave,
            { ...EXEMPLO_VARIAVEIS, nome_clinica: nomeClinica },
            { [def.chave]: { conteudo: conteudoAtual, ativo, aprovadoPelaProfissional: aprovado } }
          );

          return (
            <div
              key={def.chave}
              data-testid={`modelo-whatsapp-${def.chave}`}
              className={`rounded-xl border border-border/80 bg-card/60 p-3.5 sm:p-4 space-y-2.5 ${!ativo ? 'opacity-65' : ''}`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Input
                      value={nomeAtual}
                      onChange={(e) => atualizarModelo(def.chave, { nome: e.target.value })}
                      className="h-8 text-xs sm:text-sm font-semibold max-w-xs"
                      aria-label={`Nome do modelo ${def.titulo}`}
                    />
                    <select
                      value={catAtual}
                      onChange={(e) =>
                        atualizarModelo(
                          def.chave,
                          { categoria: e.target.value as CategoriaMensagemWhatsapp },
                          `Categoria alterada para ${e.target.value}`
                        )
                      }
                      className="h-8 rounded-md border border-border bg-background px-2 text-[11px]"
                      aria-label="Categoria do modelo"
                    >
                      {(Object.keys(CATEGORIAS_MENSAGEM_WHATSAPP) as CategoriaMensagemWhatsapp[]).map((c) => (
                        <option key={c} value={c}>
                          {CATEGORIAS_MENSAGEM_WHATSAPP[c]}
                        </option>
                      ))}
                    </select>
                    {aprovado ? (
                      <Badge className="text-[10px] bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                        Aprovado
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="text-[10px] border-amber-500/40 text-amber-700 dark:text-amber-300">
                        Rascunho pendente de aprovação
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">{def.descricao}</p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground mr-1">
                    <Switch
                      checked={ativo}
                      onCheckedChange={(v) =>
                        atualizarModelo(def.chave, { ativo: v }, v ? 'Modelo ativado' : 'Modelo inativado')
                      }
                    />
                    <span>{ativo ? 'Ativo' : 'Inativo'}</span>
                  </label>
                  {!aprovado && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        atualizarModelo(def.chave, { aprovadoPelaProfissional: true }, 'Modelo aprovado para uso')
                      }
                      className="h-7 min-h-0 px-2 text-[11px] gap-1 border-emerald-500/40 text-emerald-700 dark:text-emerald-300"
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      Aprovar
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setPreviewAberta((prev) => ({ ...prev, [def.chave]: !prev[def.chave] }))
                    }
                    className="h-7 min-h-0 px-2 text-[11px] gap-1"
                  >
                    <Eye className="h-3 w-3" />
                    Prévia
                  </Button>
                  {historico.length > 0 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setHistoricoAberto((prev) => ({ ...prev, [def.chave]: !prev[def.chave] }))
                      }
                      className="h-7 min-h-0 px-2 text-[11px] gap-1"
                    >
                      <History className="h-3 w-3" />
                      Histórico ({historico.length})
                    </Button>
                  )}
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
                rows={3}
                value={conteudoAtual}
                onChange={(e) =>
                  atualizarModelo(def.chave, { conteudo: e.target.value }, 'Conteúdo editado')
                }
                data-testid={`textarea-whatsapp-${def.chave}`}
                className="text-xs sm:text-sm leading-relaxed font-normal"
              />

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-muted-foreground flex items-center gap-1 mr-1">
                  <Sparkles className="h-3 w-3 text-primary" />
                  Variáveis:
                </span>
                {def.variaveis.map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => {
                      const sep = conteudoAtual && !conteudoAtual.endsWith(' ') && !conteudoAtual.endsWith('\n') ? ' ' : '';
                      atualizarModelo(def.chave, { conteudo: `${conteudoAtual}${sep}${v}` });
                    }}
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

              {mostrarHist && historico.length > 0 && (
                <div className="rounded-lg border border-border bg-muted/30 p-2.5 text-[11px] space-y-1">
                  <p className="font-semibold text-foreground">Histórico recente de alterações:</p>
                  {historico.map((h, idx) => (
                    <p key={idx} className="text-muted-foreground">
                      • {h.dataHora.slice(0, 16).replace('T', ' ')} — {h.resumo} ({h.autor})
                    </p>
                  ))}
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
            Salvar todos os modelos de comunicação
          </Button>
        </div>
      </CardContent>
    </Card>
  );
};

export default CentralMensagensWhatsappCard;
