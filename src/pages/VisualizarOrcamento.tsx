import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useParams, useSearchParams, useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import {
  FileText,
  CheckCircle2,
  Clock,
  AlertCircle,
  Loader2,
  Copy,
  Check,
  Building2,
  Wallet,
  CreditCard,
  Banknote,
  QrCode,
  CalendarDays,
  Sparkles,
  ArrowRight,
  ExternalLink,
  MessageCircle,
  ShieldCheck,
  FileSignature,
  Maximize2,
  Minimize2,
  Camera,
  Image as ImageIcon,
  ChevronRight,
  HelpCircle,
  Info,
  Phone,
  Mail,
  User,
  HeartHandshake,
  SlidersHorizontal,
  Send,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { formatMoney } from '@/utils/exportCsv';
import { gerarPayloadPix, gerarQrCodePixUrl } from '@/utils/pixPayload';
import {
  obterOrcamentoPublico,
  aprovarOrcamentoPublico,
  solicitarAjusteOrcamentoPublico,
  obterUrlAssinadaFoto,
  gerarContratoDoOrcamentoAprovado,
  OrcamentoPublicoDados,
  FotoPlanejamento,
  SolicitacaoAjuste,
} from '@/utils/orcamentoEngine';
import { CondicaoPagamento, sanitizarTextoPublicoCondicao } from '@/utils/orcamentoCondicoes';
import {
  gerarDescricaoEstruturadaProposta,
  gerarResumoFinanceiroContratual,
  sanitizarPropostaParaPublico,
  isMeioPix,
  reaisParaCentavos,
  distribuirParcelasCentavos,
  resumirDistribuicaoParcelas,
} from '@/utils/composicaoFinanceira';
import { validarChavePix } from '@/utils/pixPayload';
import { construirUrlPublicaContrato } from '@/utils/contratoEngine';
import { openWhatsApp } from '@/lib/whatsapp';
import {
  ApresentacaoComercialPremium,
  ResumoConfirmacaoAprovacaoPremium,
  resolverLogoOficialClinica,
} from '@/components/orcamentos/ApresentacaoComercialPremium';

export const OPCOES_MOTIVO_AJUSTE = [
  'Gostaria de uma condição melhor no valor',
  'Quero ajustar o valor da entrada',
  'Preciso de mais opções de parcelamento',
  'Quero revisar os procedimentos',
  'Outro motivo',
] as const;

export default function VisualizarOrcamento() {
  const navigate = useNavigate();
  const { pacienteSlug, identificador: paramIdentificador, token: tokenParam } = useParams<{
    pacienteSlug?: string;
    identificador?: string;
    token?: string;
  }>();

  const [searchParams] = useSearchParams();
  const queryToken = searchParams.get('token') || searchParams.get('t') || tokenParam;
  const targetId = paramIdentificador || searchParams.get('id') || searchParams.get('orcamentoId') || searchParams.get('ctr') || searchParams.get('ref');

  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [isExpirado, setIsExpirado] = useState(false);
  const [orcamento, setOrcamento] = useState<OrcamentoPublicoDados | null>(null);

  // Seleção de condição de pagamento pelo paciente
  const [condicaoSelecionadaId, setCondicaoSelecionadaId] = useState<string>('');

  // Modal de confirmação da aprovação
  const [modalConfirmarOpen, setModalConfirmarOpen] = useState(false);
  const [aprovando, setAprovando] = useState(false);
  const [preparandoContrato, setPreparandoContrato] = useState(false);
  const [contratoProntoParaAssinar, setContratoProntoParaAssinar] = useState(false);
  const [erroPreparoContrato, setErroPreparoContrato] = useState<string | null>(null);
  const aprovandoRef = useRef(false);

  const construirRotaContratoLocal = (params: {
    pacienteNome?: string | null;
    contratoId?: string | null;
    contratoToken?: string | null;
    contratoLink?: string | null;
  }): string | null => {
    const cid = String(params.contratoId || '').trim();
    const tok = String(params.contratoToken || '').trim();
    if (cid && tok) {
      const urlLocal = construirUrlPublicaContrato({
        pacienteNome: params.pacienteNome || 'paciente',
        identificador: cid,
        token: tok,
      });
      try {
        const u = new URL(urlLocal);
        return u.pathname + u.search;
      } catch {
        return `/contrato/${encodeURIComponent(cid)}?token=${encodeURIComponent(tok)}`;
      }
    }
    if (params.contratoLink) {
      try {
        const u = new URL(params.contratoLink, window.location.origin);
        return u.pathname + u.search;
      } catch {
        return params.contratoLink;
      }
    }
    return null;
  };

  const confirmarContratoDisponivelPublicamente = async (
    contratoId: string,
    contratoToken: string
  ): Promise<boolean> => {
    const atrasos = [0, 450, 900, 1500];
    for (let i = 0; i < atrasos.length; i++) {
      if (atrasos[i] > 0) {
        await new Promise((r) => setTimeout(r, atrasos[i]));
      }
      try {
        const { data, error } = await supabase.functions.invoke('contrato-publico', {
          body: {
            action: 'get',
            identificador: contratoId,
            token: contratoToken,
          },
        });
        if (!error && data?.ok && (data.snapshot || data.id)) {
          return true;
        }
      } catch (_) {}
    }
    return false;
  };

  // Modal de solicitação de ajuste pelo paciente
  const [modalAjusteOpen, setModalAjusteOpen] = useState(false);
  const [motivoAjuste, setMotivoAjuste] = useState<string>(OPCOES_MOTIVO_AJUSTE[0]);
  const [mensagemAjuste, setMensagemAjuste] = useState('');
  const [enviandoAjuste, setEnviandoAjuste] = useState(false);

  // Modal de foto ampliada do planejamento
  const [fotoAmpliada, setFotoAmpliada] = useState<FotoPlanejamento | null>(null);

  // Modal de PIX (se o paciente quiser copiar ou escanear)
  const [modalPixOpen, setModalPixOpen] = useState(false);
  const [copiouPix, setCopiouPix] = useState(false);

  // Carrega orçamento do backend
  useEffect(() => {
    async function carregar() {
      if (!targetId || !queryToken) {
        setErro('Link incompleto ou token de acesso ausente. Por razões de privacidade e segurança jurídica, utilize o link oficial completo fornecido pela clínica.');
        setLoading(false);
        return;
      }

      setLoading(true);
      setErro(null);

      const res = await obterOrcamentoPublico(targetId, queryToken);
      if (res.ok && res.orcamento) {
        let orcLoaded = res.orcamento;

        // Se já existe contratoId + contratoToken no orçamento aprovado, normaliza contratoLink no origin atual
        // sem gerar contrato redundante!
        if (orcLoaded.status === 'aprovado' && orcLoaded.contratoId && orcLoaded.contratoToken) {
          orcLoaded = {
            ...orcLoaded,
            contratoLink: construirUrlPublicaContrato({
              pacienteNome: orcLoaded.pacienteNome,
              identificador: orcLoaded.contratoId,
              token: orcLoaded.contratoToken,
            }),
          };
        } else if (
          orcLoaded.status === 'aprovado' &&
          (!orcLoaded.contratoId || !orcLoaded.contratoToken)
        ) {
          // Somente se realmente estiver aprovado sem contrato persistido, recupera idempotentemente
          try {
            const condicao = orcLoaded.condicaoEscolhida || (Array.isArray(orcLoaded.condicoes) ? orcLoaded.condicoes[0] : null);
            if (condicao) {
              const resContrato = await gerarContratoDoOrcamentoAprovado({
                orcamento: orcLoaded,
                patient: { id: orcLoaded.pacienteId, nome: orcLoaded.pacienteNome },
                configuracoes: {},
                configContrato: {},
              });
              if (resContrato.ok && resContrato.contratoId) {
                orcLoaded = {
                  ...orcLoaded,
                  contratoId: resContrato.contratoId,
                  contratoToken: resContrato.contratoToken,
                  contratoLink: construirUrlPublicaContrato({
                    pacienteNome: orcLoaded.pacienteNome,
                    identificador: resContrato.contratoId,
                    token: resContrato.contratoToken,
                  }),
                  contratoStatus: resContrato.snapshot?.status,
                };
              }
            }
          } catch (_) {}
        }

        setOrcamento(orcLoaded);

        // Se já houver condição aprovada ou previamente selecionada
        if (orcLoaded.condicaoEscolhida?.id) {
          setCondicaoSelecionadaId(orcLoaded.condicaoEscolhida.id);
        } else if (orcLoaded.condicoes.length > 0) {
          // Seleciona a primeira condição por padrão para facilitar a visualização do paciente
          const ativa = orcLoaded.condicoes.find((c) => c.selecionada) || orcLoaded.condicoes[0];
          setCondicaoSelecionadaId(ativa.id);
        }
      } else {
        setErro(res.error || 'Não foi possível carregar o orçamento.');
        if (res.isExpirado) {
          setIsExpirado(true);
        }
      }
      setLoading(false);
    }

    carregar();
  }, [targetId, queryToken]);

  // Condição atualmente selecionada
  const condicaoAtiva = useMemo(() => {
    if (!orcamento) return null;
    return orcamento.condicoes.find((c) => c.id === condicaoSelecionadaId) || orcamento.condicoes[0] || null;
  }, [orcamento, condicaoSelecionadaId]);

  // Informações de PIX da condição ativa (nunca usa chave PIX fictícia/hardcoded!)
  const { chavePix, favorecidoPix, valorPix, temChavePixValida } = useMemo(() => {
    const chaveClinica = (orcamento?.clinica as any)?.chavePix || '';
    const chaveOk = Boolean(chaveClinica && validarChavePix(chaveClinica).valido);
    const defaultFav = (orcamento?.clinica as any)?.favorecidoPix || orcamento?.clinica?.nome || 'Clínica Odontológica';
    let vPix = 0;

    if (condicaoAtiva?.propostaV3) {
      const formaPix = condicaoAtiva.propostaV3.formas.find(
        (f) => isMeioPix(f.meio) && f.situacao !== 'recebido' && f.situacao !== 'cancelado'
      );
      if (formaPix) {
        vPix = formaPix.parcelas?.[0]?.valor ?? formaPix.valor;
      }
    } else if (condicaoAtiva) {
      if (condicaoAtiva.tipo === 'a_vista') {
        vPix = condicaoAtiva.valorTotal || orcamento?.total || 0;
      } else if (condicaoAtiva.tipo === 'entrada_saldo' || condicaoAtiva.tipo === 'pix_parcelado') {
        vPix = condicaoAtiva.valorEntrada || (condicaoAtiva.valorTotal ? condicaoAtiva.valorTotal / (condicaoAtiva.parcelas || 1) : 0);
      }
    }

    return {
      chavePix: chaveOk ? chaveClinica : '',
      favorecidoPix: defaultFav,
      valorPix: vPix,
      temChavePixValida: chaveOk,
    };
  }, [orcamento, condicaoAtiva]);

  const payloadPix = useMemo(() => {
    if (!temChavePixValida || !chavePix || valorPix <= 0) return '';
    return gerarPayloadPix({
      chave: chavePix,
      nomeFavorecido: favorecidoPix,
      cidade: 'MACEIO',
      valor: valorPix,
      txId: (orcamento?.identificador || 'ORC').replace(/[^a-zA-Z0-9]/g, '').slice(0, 20),
    });
  }, [temChavePixValida, chavePix, favorecidoPix, valorPix, orcamento]);

  const qrCodePixUrl = useMemo(() => {
    return payloadPix ? gerarQrCodePixUrl(payloadPix) : '';
  }, [payloadPix]);

  const handleCopiarPix = () => {
    navigator.clipboard.writeText(payloadPix);
    setCopiouPix(true);
    toast.success('Código PIX Copia e Cola copiado com sucesso!');
    setTimeout(() => setCopiouPix(false), 2500);
  };

  // Executa a aprovação do orçamento com proteção contra duplo clique,
  // verificação real de disponibilidade do contrato e redirecionamento seguro no mesmo ambiente
  const handleConfirmarAprovacao = async () => {
    if (!orcamento || !condicaoAtiva || !queryToken || aprovandoRef.current) return;

    aprovandoRef.current = true;
    setErroPreparoContrato(null);
    try {
      setAprovando(true);
      setPreparandoContrato(true);

      const res = await aprovarOrcamentoPublico({
        identificador: orcamento.identificador || targetId!,
        orcamentoId: orcamento.id,
        token: queryToken,
        condicaoEscolhida: condicaoAtiva,
        versaoAprovada: orcamento.versao,
        evidencias: {
          userAgent: navigator.userAgent,
          dispositivo: /mobile/i.test(navigator.userAgent) ? 'Celular' : 'Computador',
        },
      });

      if (!res.ok) {
        const msgErro = res.error || 'Não foi possível preparar o contrato. Tente novamente em alguns instantes.';
        setErroPreparoContrato(msgErro);
        toast.error(msgErro);
        return;
      }

      const condicaoOficial = res.condicaoEscolhida || condicaoAtiva;
      const contratoIdFinal = res.contratoId || orcamento.contratoId || '';
      const contratoTokenFinal = res.contratoToken || orcamento.contratoToken || '';
      const linkLocalAbsoluto =
        contratoIdFinal && contratoTokenFinal
          ? construirUrlPublicaContrato({
              pacienteNome: orcamento.pacienteNome,
              identificador: contratoIdFinal,
              token: contratoTokenFinal,
            })
          : null;

      setOrcamento((prev) =>
        prev
          ? {
              ...prev,
              status: 'aprovado',
              aprovadoEm: res.aprovadoEm || new Date().toISOString(),
              total: typeof condicaoOficial.valorTotal === 'number' && condicaoOficial.valorTotal > 0 ? condicaoOficial.valorTotal : prev.total,
              desconto: typeof condicaoOficial.descontoValor === 'number' ? condicaoOficial.descontoValor : prev.desconto,
              condicaoEscolhida: condicaoOficial,
              condicoes: [condicaoOficial],
              contratoId: contratoIdFinal || prev.contratoId,
              contratoToken: contratoTokenFinal || prev.contratoToken,
              contratoLink: linkLocalAbsoluto || prev.contratoLink,
              contratoStatus: res.contratoStatus || prev.contratoStatus,
            }
          : null
      );
      if (condicaoOficial?.id) {
        setCondicaoSelecionadaId(condicaoOficial.id);
      }

      // Passo obrigatório: confirmar que o contrato está efetivamente disponível para consulta pública
      // antes de liberar o botão "Acessar e assinar meu contrato" na tela de confirmação elegante.
      if (contratoIdFinal && contratoTokenFinal) {
        const disponivel = await confirmarContratoDisponivelPublicamente(contratoIdFinal, contratoTokenFinal);
        setContratoProntoParaAssinar(disponivel);
        setModalConfirmarOpen(false);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        if (disponivel) {
          toast.success('Seu tratamento foi aprovado! Seu contrato já está disponível para assinatura.');
        } else {
          setErroPreparoContrato(
            'Sua aprovação foi registrada, mas o contrato ainda está sendo finalizado. Clique abaixo para verificar novamente sem risco de duplicação.'
          );
          toast.warning('Aprovação registrada! Aguarde a preparação final do contrato.');
        }
        return;
      } else {
        setContratoProntoParaAssinar(false);
        setErroPreparoContrato(
          'Sua aprovação foi registrada, mas o contrato apresentou pendência na geração automática. Clique abaixo para tentar gerar novamente sem duplicar.'
        );
        setModalConfirmarOpen(false);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } catch (err: any) {
      console.error(err);
      const msg = 'Não foi possível concluir a preparação do contrato. Tente novamente sem risco de duplicação.';
      setErroPreparoContrato(msg);
      toast.error(msg);
    } finally {
      setAprovando(false);
      setPreparandoContrato(false);
      aprovandoRef.current = false;
    }
  };

  // Abertura segura e recuperável do contrato a partir do orçamento aprovado
  const handleAbrirContratoSeguro = async () => {
    if (!orcamento || preparandoContrato) return;
    setErroPreparoContrato(null);
    setPreparandoContrato(true);
    try {
      let cid = orcamento.contratoId || orcamento.contratoIdentificador || '';
      let tok = orcamento.contratoToken || '';

      // Se faltar referência, aciona recuperação idempotente via Edge Function (nunca duplica)
      if ((!cid || !tok) && targetId && queryToken) {
        const rec = await obterOrcamentoPublico(targetId, queryToken);
        if (rec.ok && rec.orcamento) {
          cid = rec.orcamento.contratoId || rec.orcamento.contratoIdentificador || cid;
          tok = rec.orcamento.contratoToken || tok;
        }
        if ((!cid || !tok) && (orcamento.condicaoEscolhida || condicaoAtiva)) {
          const recAprov = await aprovarOrcamentoPublico({
            identificador: orcamento.identificador || targetId,
            orcamentoId: orcamento.id,
            token: queryToken,
            condicaoEscolhida: orcamento.condicaoEscolhida || condicaoAtiva!,
            versaoAprovada: orcamento.versao,
          });
          if (recAprov.ok && recAprov.contratoId && recAprov.contratoToken) {
            cid = recAprov.contratoId;
            tok = recAprov.contratoToken;
          }
        }
        if (cid && tok) {
          setOrcamento((prev) =>
            prev
              ? {
                  ...prev,
                  contratoId: cid,
                  contratoToken: tok,
                  contratoLink: construirUrlPublicaContrato({
                    pacienteNome: prev.pacienteNome,
                    identificador: cid,
                    token: tok,
                  }),
                }
              : prev
          );
        }
      }

      if (!cid || !tok) {
        setErroPreparoContrato('Ainda estamos finalizando o preparo do seu contrato. Aguarde alguns instantes e tente novamente.');
        return;
      }

      const disponivel = await confirmarContratoDisponivelPublicamente(cid, tok);
      if (!disponivel) {
        setErroPreparoContrato('Conexão lenta detectada ao verificar seu contrato. Clique novamente para tentar abrir sem duplicar.');
        return;
      }

      const rotaLocal = construirRotaContratoLocal({
        pacienteNome: orcamento.pacienteNome,
        contratoId: cid,
        contratoToken: tok,
      });
      if (rotaLocal) {
        navigate(rotaLocal);
      }
    } finally {
      setPreparandoContrato(false);
    }
  };

  // Envia solicitação de ajuste do paciente para a clínica
  const handleEnviarSolicitacaoAjuste = async () => {
    if (!orcamento || !queryToken || !motivoAjuste || enviandoAjuste) return;

    try {
      setEnviandoAjuste(true);
      const res = await solicitarAjusteOrcamentoPublico({
        identificador: orcamento.identificador || targetId!,
        orcamentoId: orcamento.id,
        token: queryToken,
        motivo: motivoAjuste,
        mensagem: mensagemAjuste.trim() || undefined,
      });

      if (res.ok && res.solicitacao) {
        toast.success('Solicitação de ajuste enviada com sucesso! A equipe da clínica analisará seu pedido.');
        setOrcamento((prev) =>
          prev
            ? {
                ...prev,
                status: 'ajuste_solicitado',
                solicitacoesAjuste: [...(prev.solicitacoesAjuste || []), res.solicitacao!],
              }
            : null
        );
        setModalAjusteOpen(false);
        setMensagemAjuste('');
      } else {
        toast.error(res.error || 'Falha ao enviar solicitação de ajuste.');
      }
    } catch (err: any) {
      console.error(err);
      toast.error('Erro de conexão ao enviar solicitação. Tente novamente.');
    } finally {
      setEnviandoAjuste(false);
    }
  };

  // Contato com a clínica via WhatsApp
  const handleFalarComClinica = () => {
    const tel = orcamento?.clinica?.telefone || '';
    const msg = `Olá! Estou visualizando o orçamento *${orcamento?.titulo}* (${orcamento?.identificador}) e gostaria de tirar uma dúvida.`;
    openWhatsApp(tel, msg);
  };

  // 1. Tela de Carregamento (Identidade Boutique Independente)
  if (loading) {
    return (
      <div
        className="min-h-screen flex flex-col items-center justify-center p-6"
        style={{
          background: 'linear-gradient(180deg, #F5EFE4 0%, #FAF7F1 100%)',
          color: '#231E18',
          fontFamily: "'Inter', system-ui, sans-serif",
        }}
      >
        <div className="text-center space-y-5 max-w-sm">
          <img
            src={resolverLogoOficialClinica(null)}
            alt="Dra. Rosângela Duracenski — Lapidação de Sorrisos"
            className="h-14 w-auto mx-auto object-contain opacity-90"
          />
          <div className="space-y-1.5">
            <h3
              className="text-2xl font-medium"
              style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", color: '#211C16' }}
            >
              Preparando sua proposta...
            </h3>
            <p className="text-xs" style={{ color: '#7A6E5E' }}>
              Validando seu acesso privado com segurança.
            </p>
          </div>
          <Loader2 className="h-5 w-5 animate-spin mx-auto" style={{ color: '#A5854D' }} />
        </div>
      </div>
    );
  }

  // 2. Tela de Erro / Token Inválido / Expirado (Identidade Boutique)
  if (erro || !orcamento) {
    return (
      <div
        className="min-h-screen flex flex-col items-center justify-center p-6"
        style={{
          background: 'linear-gradient(180deg, #F5EFE4 0%, #FAF7F1 100%)',
          color: '#231E18',
          fontFamily: "'Inter', system-ui, sans-serif",
        }}
      >
        <div
          className="max-w-md w-full rounded-3xl border shadow-lg text-center p-7 sm:p-8 space-y-5"
          style={{ backgroundColor: '#FFFDF9', borderColor: '#E4D7C1' }}
        >
          <img
            src={resolverLogoOficialClinica(null)}
            alt="Dra. Rosângela Duracenski"
            className="h-12 w-auto mx-auto object-contain"
          />
          <div
            className="h-12 w-12 rounded-2xl border flex items-center justify-center mx-auto"
            style={{ backgroundColor: '#FBF5E8', borderColor: '#E2CFAF', color: '#9D7F4C' }}
          >
            <AlertCircle className="h-6 w-6" />
          </div>
          <div className="space-y-1.5">
            <h3
              className="text-2xl font-medium"
              style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", color: '#211C16' }}
            >
              {isExpirado ? 'Esta proposta expirou' : 'Acesso restrito'}
            </h3>
            <p className="text-xs leading-relaxed" style={{ color: '#615648' }}>
              {erro || 'Não foi possível validar este link.'}
            </p>
          </div>
          <div
            className="p-3.5 rounded-2xl text-left text-xs space-y-1 border"
            style={{ backgroundColor: '#FAF5EB', borderColor: '#EAE0CE', color: '#5A4E3F' }}
          >
            <div className="flex items-center gap-1.5 font-semibold" style={{ color: '#231E18' }}>
              <ShieldCheck className="h-4 w-4" style={{ color: '#9D7F4C' }} />
              Privacidade e segurança
            </div>
            <p className="text-[11px] leading-snug">
              As propostas da clínica são protegidas por links individuais. Caso precise de uma segunda via ou de um link atualizado, fale com nossa equipe.
            </p>
          </div>
          <button
            type="button"
            onClick={() => window.history.back()}
            className="w-full rounded-full border py-2.5 text-xs font-medium transition-colors hover:bg-[#F5ECDC]"
            style={{ backgroundColor: '#FFFDF9', borderColor: '#DFD2BC', color: '#3E352B' }}
          >
            Voltar
          </button>
        </div>
      </div>
    );
  }

  const isAprovado = orcamento.status === 'aprovado';
  const fotosAutorizadas = (orcamento.fotosPlanejamento || []).filter((f) => f.autorizada !== false);

  // Banners de status elegantes (Ajuste Solicitado / Nova Proposta / Aprovado + Contrato)
  const bannerStatusEl = (
    <>
      {orcamento.status === 'ajuste_solicitado' && !isAprovado && (
        <div
          className="rounded-3xl border p-5 sm:p-6 space-y-3"
          style={{ backgroundColor: '#FFFBF2', borderColor: '#E2C992' }}
        >
          <div className="flex items-start gap-3.5">
            <div
              className="h-10 w-10 rounded-2xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: '#F3E3BD', color: '#866326' }}
            >
              <Clock className="h-5 w-5" />
            </div>
            <div className="space-y-1 flex-1">
              <h3
                className="text-xl font-medium"
                style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", color: '#231E18' }}
              >
                Recebemos sua solicitação de conversa sobre as condições
              </h3>
              <p className="text-xs leading-relaxed" style={{ color: '#5E513F' }}>
                Nossa equipe está analisando seu pedido com carinho para preparar uma nova opção sob medida. Quando estiver pronta, ela aparecerá automaticamente neste mesmo link.
              </p>
            </div>
          </div>

          {orcamento.solicitacoesAjuste && orcamento.solicitacoesAjuste.length > 0 && (() => {
            const ult = orcamento.solicitacoesAjuste[orcamento.solicitacoesAjuste.length - 1];
            return (
              <div
                className="p-3.5 rounded-2xl border text-xs space-y-1"
                style={{ backgroundColor: '#FFFDF9', borderColor: '#EAE0CE', color: '#4E4336' }}
              >
                <div className="flex justify-between gap-2">
                  <span style={{ color: '#7D705F' }}>Motivo:</span>
                  <strong className="text-right">{ult.motivo}</strong>
                </div>
                {ult.mensagem && (
                  <p className="pt-1 border-t" style={{ borderColor: '#F1E8D9' }}>
                    <strong>Sua mensagem:</strong> "{ult.mensagem}"
                  </p>
                )}
              </div>
            );
          })()}

          <div className="pt-1 flex flex-col sm:flex-row items-center justify-between gap-2.5 text-xs">
            <span style={{ color: '#6E5F49' }}>Prefere conversar agora pelo WhatsApp?</span>
            <button
              type="button"
              onClick={handleFalarComClinica}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-full border px-4 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border-emerald-200 hover:bg-emerald-100 transition-colors"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              Conversar no WhatsApp
            </button>
          </div>
        </div>
      )}

      {orcamento.status === 'nova_proposta_enviada' && !isAprovado && (
        <div
          className="rounded-3xl border p-5 sm:p-6 flex items-start gap-3.5"
          style={{ backgroundColor: '#FAF5EB', borderColor: '#D8BE8C' }}
        >
          <div
            className="h-10 w-10 rounded-2xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: '#EFE1C2', color: '#8A6B34' }}
          >
            <Sparkles className="h-5 w-5" />
          </div>
          <div className="space-y-1">
            <h3
              className="text-xl font-medium"
              style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", color: '#211C16' }}
            >
              Sua proposta atualizada já está disponível (Versão {orcamento.versao})
            </h3>
            <p className="text-xs leading-relaxed" style={{ color: '#5E5447' }}>
              Revisamos o planejamento e as condições de pagamento conforme nossa conversa. Confira abaixo com calma e escolha a melhor opção para você.
            </p>
          </div>
        </div>
      )}

      {isAprovado && (() => {
        const condAprov = orcamento.condicaoEscolhida || condicaoAtiva;
        const propV3Aprov = condAprov?.propostaV3;
        const valorContratado =
          propV3Aprov?.valorFinalCentavos
            ? propV3Aprov.valorFinalCentavos / 100
            : (typeof condAprov?.valorTotal === 'number' && condAprov.valorTotal > 0 ? condAprov.valorTotal : orcamento.total);
        const formaEntrada = propV3Aprov?.formas?.find((f) => f.finalidade === 'entrada');
        const valorEntrada = formaEntrada
          ? (formaEntrada.valorCentavos ? formaEntrada.valorCentavos / 100 : formaEntrada.valor)
          : (Number(condAprov?.valorEntrada || 0) > 0 ? Number(condAprov?.valorEntrada) : 0);
        const formaParcelada = propV3Aprov?.formas?.find((f) => (f.quantidadeParcelas || 1) > 1);
        const textoParcelamento = formaParcelada
          ? `${formaParcelada.quantidadeParcelas}x de ${formatMoney(((formaParcelada.valorCentavos || Math.round((formaParcelada.valor || 0) * 100)) / (formaParcelada.quantidadeParcelas || 1)) / 100)}`
          : (condAprov?.parcelas && condAprov.parcelas > 1 && condAprov.valorParcela
              ? `${condAprov.parcelas}x de ${formatMoney(condAprov.valorParcela)}`
              : 'Pagamento à vista');
        const temRefContrato = Boolean(
          (orcamento.contratoId || orcamento.contratoIdentificador) && orcamento.contratoToken
        );
        const contratoDisponivel = temRefContrato && (contratoProntoParaAssinar || Boolean(orcamento.contratoLink)) && !erroPreparoContrato;

        return (
          <div
            data-testid="tela-confirmacao-aprovacao"
            className="rounded-3xl border p-6 sm:p-8 space-y-5 shadow-[0_14px_40px_-24px_rgba(33,96,60,0.22)]"
            style={{ backgroundColor: '#FAFDFB', borderColor: '#C5E1CF' }}
          >
            <div className="flex items-start gap-4">
              <div className="h-12 w-12 rounded-2xl bg-emerald-700 text-white flex items-center justify-center shrink-0 shadow-sm">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <div className="space-y-1 flex-1 min-w-0">
                <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-700 block">
                  Aprovação confirmada
                </span>
                <h3
                  className="text-2xl sm:text-3xl font-medium text-emerald-950 leading-tight"
                  style={{ fontFamily: "'Cormorant Garamond', Georgia, serif" }}
                >
                  Seu tratamento foi aprovado!
                </h3>
                {orcamento.aprovadoEm && (
                  <p className="text-xs text-emerald-900/75">
                    Registrado oficialmente em {new Date(orcamento.aprovadoEm).toLocaleString('pt-BR')}
                  </p>
                )}
              </div>
            </div>

            {/* Resumo estruturado da aprovação (Seção 3) */}
            <div
              className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-2xl border p-4 text-xs"
              style={{ backgroundColor: '#FFFDF9', borderColor: '#E4DAC7' }}
            >
              <div className="space-y-0.5">
                <span className="text-[10.5px] uppercase tracking-wider font-semibold" style={{ color: '#8C7552' }}>
                  Condição escolhida
                </span>
                <p className="font-semibold text-sm" style={{ color: '#211C16' }}>
                  {sanitizarTextoPublicoCondicao(condAprov?.titulo || 'Condição aprovada')}
                </p>
              </div>
              <div className="space-y-0.5">
                <span className="text-[10.5px] uppercase tracking-wider font-semibold" style={{ color: '#8C7552' }}>
                  Valor contratado
                </span>
                <p className="font-bold text-base tabular-nums" style={{ color: '#211C16' }}>
                  {formatMoney(valorContratado)}
                </p>
              </div>
              {valorEntrada > 0 && (
                <div className="space-y-0.5">
                  <span className="text-[10.5px] uppercase tracking-wider font-semibold" style={{ color: '#8C7552' }}>
                    Entrada
                  </span>
                  <p className="font-semibold text-sm tabular-nums" style={{ color: '#211C16' }}>
                    {formatMoney(valorEntrada)}
                  </p>
                </div>
              )}
              <div className="space-y-0.5">
                <span className="text-[10.5px] uppercase tracking-wider font-semibold" style={{ color: '#8C7552' }}>
                  Parcelamento
                </span>
                <p className="font-semibold text-sm tabular-nums" style={{ color: '#211C16' }}>
                  {textoParcelamento}
                </p>
              </div>
              <div className="sm:col-span-2 pt-2 border-t space-y-0.5" style={{ borderColor: '#EFE6D7' }}>
                <span className="text-[10.5px] uppercase tracking-wider font-semibold" style={{ color: '#8C7552' }}>
                  Próximo passo
                </span>
                <p className="text-xs leading-relaxed" style={{ color: '#4E4438' }}>
                  {contratoDisponivel
                    ? 'Seu contrato de prestação de serviços já está pronto. Acesse abaixo para revisar as cláusulas e concluir sua assinatura digital.'
                    : preparandoContrato
                      ? 'Estamos preparando seu contrato oficial com os valores e condições escolhidos.'
                      : 'Clique abaixo para verificar a disponibilidade do seu contrato sem risco de duplicação.'}
                </p>
              </div>
            </div>

            {preparandoContrato && (
              <div
                data-testid="status-preparando-contrato"
                className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900 flex items-center gap-2"
              >
                <Loader2 className="h-4 w-4 animate-spin shrink-0 text-emerald-700" />
                <span>Estamos preparando seu contrato. Aguarde alguns instantes...</span>
              </div>
            )}

            {erroPreparoContrato && (
              <div
                data-testid="erro-preparo-contrato"
                className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950"
              >
                {erroPreparoContrato}
              </div>
            )}

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-1">
              <button
                type="button"
                data-testid="btn-acessar-assinar-contrato"
                onClick={handleAbrirContratoSeguro}
                disabled={preparandoContrato}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-full bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-xs sm:text-sm px-6 py-3.5 min-h-[48px] shadow-sm transition-colors disabled:opacity-50"
              >
                {preparandoContrato ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Preparando contrato...
                  </>
                ) : (
                  <>
                    <FileSignature className="h-4 w-4" />
                    {contratoDisponivel
                      ? 'Acessar e assinar meu contrato'
                      : 'Verificar e abrir meu contrato'}
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  const tel = orcamento.clinica?.telefone || '';
                  const msg = `Olá! Acabei de aprovar o plano *${orcamento.titulo}* (${sanitizarTextoPublicoCondicao(condAprov?.titulo || '')} — ${formatMoney(valorContratado)}).`;
                  openWhatsApp(tel, msg);
                }}
                className="inline-flex items-center justify-center gap-2 rounded-full border px-5 py-3 min-h-[48px] text-xs font-semibold transition-colors hover:bg-[#F5ECDC]"
                style={{ backgroundColor: '#FFFDF9', borderColor: '#DFD2BC', color: '#3F352A' }}
              >
                <MessageCircle className="h-4 w-4 text-emerald-700" />
                Falar pelo WhatsApp
              </button>
            </div>
          </div>
        );
      })()}
    </>
  );

  return (
    <div className="min-h-screen w-full">
      <ApresentacaoComercialPremium
        modo="paciente"
        tituloPlano={orcamento.titulo}
        pacienteNome={orcamento.pacienteNome}
        clinica={orcamento.clinica}
        itens={orcamento.itens}
        subtotal={orcamento.subtotal}
        descontoGeral={orcamento.desconto}
        totalBase={orcamento.total}
        ocultarValorTotal={orcamento.ocultarValorTotal}
        validade={orcamento.validade}
        observacoes={orcamento.observacoes}
        versao={orcamento.versao}
        status={orcamento.status}
        condicoes={orcamento.condicoes}
        condicaoSelecionadaId={condicaoSelecionadaId}
        condicaoAprovadaId={orcamento.condicaoEscolhida?.id || null}
        fotosAutorizadas={fotosAutorizadas}
        onSelecionarCondicao={(id) => !isAprovado && setCondicaoSelecionadaId(id)}
        onIniciarTratamento={() => setModalConfirmarOpen(true)}
        onSolicitarAjuste={() => setModalAjusteOpen(true)}
        onAbrirFoto={(foto) => setFotoAmpliada(foto)}
        onAbrirPix={(cond) => {
          setCondicaoSelecionadaId(cond.id);
          setModalPixOpen(true);
        }}
        onFalarWhatsApp={handleFalarComClinica}
        bannerStatus={bannerStatusEl}
      />

      {/* MODAL 1: Confirmação Transparente antes da Aprovação Definitiva */}
      <Dialog open={modalConfirmarOpen} onOpenChange={setModalConfirmarOpen}>
        <DialogContent
          position="center"
          className="max-w-lg w-[95vw] p-6 sm:p-7 space-y-4 rounded-3xl border shadow-2xl max-h-[90vh] overflow-y-auto"
          style={{
            backgroundColor: '#FFFDF9',
            borderColor: '#E4D7C1',
            color: '#231E18',
          }}
        >
          <DialogHeader className="space-y-1">
            <DialogTitle
              className="text-2xl font-medium flex items-center gap-2"
              style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", color: '#211C16' }}
            >
              <CheckCircle2 className="h-5 w-5 shrink-0" style={{ color: '#9D7F4C' }} />
              Confirmar início do tratamento
            </DialogTitle>
            <DialogDescription className="text-xs" style={{ color: '#6D6254' }}>
              Revise com tranquilidade todos os detalhes da opção escolhida antes de confirmar:
            </DialogDescription>
          </DialogHeader>

          {condicaoAtiva && (
            <ResumoConfirmacaoAprovacaoPremium
              tituloPlano={orcamento.titulo}
              qtdProcedimentos={orcamento.itens.length}
              condicao={condicaoAtiva}
              totalBaseOrcamento={orcamento.total}
            />
          )}

          {aprovando && (
            <div
              data-testid="modal-preparando-contrato"
              className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center gap-2.5 text-xs text-emerald-900 font-medium"
            >
              <Loader2 className="h-4 w-4 animate-spin shrink-0 text-emerald-700" />
              <span>Estamos preparando seu contrato. Aguarde alguns instantes...</span>
            </div>
          )}

          {erroPreparoContrato && !aprovando && (
            <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
              {erroPreparoContrato}
            </div>
          )}

          <DialogFooter className="flex-col-reverse sm:flex-row gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setModalConfirmarOpen(false)}
              disabled={aprovando}
              className="w-full sm:w-auto rounded-full border px-5 py-2.5 text-xs font-medium transition-colors hover:bg-[#F5ECDC]"
              style={{ backgroundColor: '#FFFDF9', borderColor: '#DFD2BC', color: '#463C30' }}
            >
              Voltar e revisar
            </button>
            <button
              type="button"
              data-testid="btn-confirmar-aprovacao-publica"
              onClick={handleConfirmarAprovacao}
              disabled={aprovando}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-full px-6 py-2.5 text-xs font-semibold transition-all shadow-sm disabled:opacity-50"
              style={{ backgroundColor: '#262018', color: '#FAF6EE' }}
            >
              {aprovando ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Preparando contrato...
                </>
              ) : (
                <>
                  <Check className="h-4 w-4" style={{ color: '#D9BC84' }} />
                  Confirmar e iniciar tratamento
                </>
              )}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 2: Visualizar Foto do Planejamento Ampliada */}
      <Dialog open={!!fotoAmpliada} onOpenChange={(open) => !open && setFotoAmpliada(null)}>
        <DialogContent
          position="center"
          className="max-w-2xl w-[95vw] p-3 sm:p-5 rounded-3xl border"
          style={{ backgroundColor: '#FFFDF9', borderColor: '#E4D7C1', color: '#231E18' }}
        >
          {fotoAmpliada && (
            <div className="space-y-3">
              <div className="aspect-[4/3] sm:aspect-[16/10] rounded-2xl overflow-hidden bg-[#1B1713] flex items-center justify-center">
                <img
                  src={fotoAmpliada.url}
                  alt={fotoAmpliada.titulo || 'Foto do Planejamento'}
                  className="max-h-[70vh] w-full object-contain"
                />
              </div>
              <div className="px-1 space-y-0.5">
                <h4 className="font-semibold text-sm" style={{ color: '#231E18' }}>
                  {fotoAmpliada.titulo || 'Referência do planejamento'}
                </h4>
                {fotoAmpliada.descricao && (
                  <p className="text-xs leading-relaxed" style={{ color: '#6D6254' }}>
                    {fotoAmpliada.descricao}
                  </p>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* MODAL 3: Visualizar Chave e QR Code PIX (somente quando a opção inclui PIX) */}
      <Dialog open={modalPixOpen} onOpenChange={setModalPixOpen}>
        <DialogContent
          position="center"
          className="max-w-md w-[95vw] p-6 text-center space-y-4 rounded-3xl border"
          style={{ backgroundColor: '#FFFDF9', borderColor: '#E4D7C1', color: '#231E18' }}
        >
          <DialogHeader className="text-center space-y-1">
            <DialogTitle
              className="text-2xl font-medium flex items-center justify-center gap-2"
              style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", color: '#211C16' }}
            >
              <QrCode className="h-5 w-5" style={{ color: '#9D7F4C' }} />
              Pagamento via PIX oficial
            </DialogTitle>
            <DialogDescription className="text-xs" style={{ color: '#6D6254' }}>
              Aponte a câmera do aplicativo bancário ou copie o código Copia e Cola:
            </DialogDescription>
          </DialogHeader>

          <div className="p-3.5 bg-white rounded-2xl border inline-block mx-auto shadow-xs" style={{ borderColor: '#E2D3B8' }}>
            <img src={qrCodePixUrl} alt="QR Code PIX" className="w-48 h-48 mx-auto block rounded" />
          </div>

          <div
            className="p-4 rounded-2xl text-left text-xs space-y-1.5 border"
            style={{ backgroundColor: '#FAF5EB', borderColor: '#EAE0CE' }}
          >
            <div className="flex justify-between gap-2">
              <span style={{ color: '#7D705F' }}>Valor:</span>
              <strong className="text-sm tabular-nums" style={{ color: '#231E18' }}>
                {formatMoney(valorPix)}
              </strong>
            </div>
            <div className="flex justify-between gap-2">
              <span style={{ color: '#7D705F' }}>Favorecido:</span>
              <span className="font-medium text-right" style={{ color: '#231E18' }}>
                {favorecidoPix}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span style={{ color: '#7D705F' }}>Chave:</span>
              <span className="font-mono font-semibold text-right" style={{ color: '#231E18' }}>
                {chavePix}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCopiarPix}
            className="w-full inline-flex items-center justify-center gap-2 rounded-full py-3 text-xs font-semibold transition-all shadow-sm"
            style={{ backgroundColor: '#262018', color: '#FAF6EE' }}
          >
            {copiouPix ? <Check className="h-4 w-4" style={{ color: '#D9BC84' }} /> : <Copy className="h-4 w-4" style={{ color: '#D9BC84' }} />}
            {copiouPix ? 'Código PIX copiado!' : 'Copiar código Copia e Cola'}
          </button>
        </DialogContent>
      </Dialog>

      {/* MODAL 4: Conversar sobre as condições (Solicitação de Ajuste) */}
      <Dialog open={modalAjusteOpen} onOpenChange={setModalAjusteOpen}>
        <DialogContent
          position="center"
          className="max-w-lg w-[95vw] p-6 sm:p-7 space-y-4 rounded-3xl border shadow-2xl max-h-[90vh] overflow-y-auto"
          style={{ backgroundColor: '#FFFDF9', borderColor: '#E4D7C1', color: '#231E18' }}
        >
          <DialogHeader className="space-y-1">
            <DialogTitle
              className="text-2xl font-medium flex items-center gap-2"
              style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", color: '#211C16' }}
            >
              <MessageCircle className="h-5 w-5 shrink-0" style={{ color: '#9D7F4C' }} />
              Vamos ajustar as condições para você
            </DialogTitle>
            <DialogDescription className="text-xs leading-relaxed" style={{ color: '#6D6254' }}>
              Conte-nos como podemos tornar esta proposta ainda mais confortável. Nossa equipe preparará uma nova opção personalizada neste mesmo link.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 text-xs">
            <div className="space-y-2">
              <Label className="text-xs font-semibold" style={{ color: '#231E18' }}>
                O que você gostaria de conversar?
              </Label>
              <div className="space-y-1.5">
                {OPCOES_MOTIVO_AJUSTE.map((opt) => {
                  const isSel = motivoAjuste === opt;
                  return (
                    <div
                      key={opt}
                      onClick={() => setMotivoAjuste(opt)}
                      className="flex items-center gap-3 p-3 rounded-2xl border cursor-pointer transition-all text-xs select-none"
                      style={{
                        backgroundColor: isSel ? '#FBF6EB' : '#FFFDF9',
                        borderColor: isSel ? '#A88952' : '#E6DAC7',
                        color: isSel ? '#231E18' : '#5E5447',
                        fontWeight: isSel ? 600 : 400,
                      }}
                    >
                      <div
                        className="h-4 w-4 rounded-full border flex items-center justify-center shrink-0 transition-colors"
                        style={{
                          borderColor: isSel ? '#8C6F3E' : '#C9BBA3',
                          backgroundColor: isSel ? '#8C6F3E' : 'transparent',
                        }}
                      >
                        {isSel && <div className="h-1.5 w-1.5 rounded-full bg-white" />}
                      </div>
                      <span className="flex-1">{opt}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="msgAjuste" className="text-xs font-semibold" style={{ color: '#231E18' }}>
                Detalhes da sua preferência (opcional):
              </Label>
              <Textarea
                id="msgAjuste"
                value={mensagemAjuste}
                onChange={(e) => setMensagemAjuste(e.target.value)}
                placeholder="Ex.: Gostaria de uma entrada menor ou parcelar o restante em mais vezes..."
                rows={3}
                maxLength={600}
                className="text-xs resize-none rounded-2xl border bg-[#FFFDF9] text-[#231E18]"
                style={{ borderColor: '#DFD2BC' }}
              />
              <p className="text-[10px] text-right" style={{ color: '#8F8271' }}>
                {mensagemAjuste.length}/600 caracteres
              </p>
            </div>
          </div>

          <DialogFooter className="flex-col-reverse sm:flex-row gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setModalAjusteOpen(false)}
              disabled={enviandoAjuste}
              className="w-full sm:w-auto rounded-full border px-5 py-2.5 text-xs font-medium transition-colors hover:bg-[#F5ECDC]"
              style={{ backgroundColor: '#FFFDF9', borderColor: '#DFD2BC', color: '#463C30' }}
            >
              Cancelar
            </button>
            <button
              type="button"
              data-testid="btn-enviar-solicitacao-ajuste"
              onClick={handleEnviarSolicitacaoAjuste}
              disabled={enviandoAjuste || !motivoAjuste}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-full px-6 py-2.5 text-xs font-semibold transition-all shadow-sm disabled:opacity-50"
              style={{ backgroundColor: '#262018', color: '#FAF6EE' }}
            >
              {enviandoAjuste ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Enviando...
                </>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5" style={{ color: '#D9BC84' }} />
                  Enviar solicitação
                </>
              )}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

