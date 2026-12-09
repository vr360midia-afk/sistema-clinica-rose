/**
 * MOTOR SEMÂNTICO DE ORÇAMENTO INTELIGENTE POR TEXTO E ÁUDIO (V4.2.1 — HOMOLOGAÇÃO)
 *
 * Arquitetura Híbrida & Determinística em 6 Estágios:
 * 1. Pré-processamento clínico/WhatsApp (preserva quebras de linha, normaliza abreviações e erros comuns de PT-BR).
 * 2. Tokenização semântica tipada (nunca confunde %, quantidade de parcelas, datas, ordinais e valores R$).
 * 3. Segmentação estrutural (separa Procedimentos, Cabeçalhos de Opções, Propostas Alternativas,
 *    Formas Combinadas em 1 Proposta e Observações — detectando ambiguidade entre propostas vs formas).
 * 4. Cálculo financeiro 100% determinístico via `composicaoFinanceira.ts` (centavos inteiros,
 *    fuso America/Maceio, desconto isolado por proposta e ajuste de centavos na última parcela).
 * 5. Edição inteligente direcionada por proposta ("segunda opção", "terceira proposta", remover opção,
 *    acrescentar procedimento) com preservação dos campos intocados e diff Antes -> Depois.
 * 6. Validação bloqueante pré-aplicação (divergência de quantidade de propostas solicitadas vs
 *    interpretadas, trechos não compreendidos, procedimentos inválidos e ambiguidades em aberto).
 *
 * NUNCA aprova orçamento, NUNCA assina contrato e NUNCA gera lançamentos financeiros automaticamente.
 */

import {
  adicionarMesesCalendarioIso,
  aplicarDescontoOuAcrescimoProposta,
  aplicarPercentualNaFormaProposta,
  calcularPercentualPorValorCentavos,
  calcularSubtotalItensCentavos,
  calcularValorCentavosPorPercentual,
  centavosParaReais,
  criarFormaPagamento,
  formatarCentavos,
  formatarDataIsoParaBr,
  FormaPagamentoComposicao,
  FrequenciaParcelas,
  gerarIdEstavel,
  gerarParcelasForma,
  gerarResumoFinanceiroContratual,
  gerarTituloAutomaticoProposta,
  isMeioCartao,
  isMeioPagamentoDiretoClinica,
  LABELS_MEIO_PAGAMENTO,
  MeioPagamentoCanonico,
  normalizarDataParaIso,
  obterLabelSituacao,
  parseMoedaBrlParaCentavos,
  PropostaComercialCanonica,
  reaisParaCentavos,
  recalcularPropostaComercial,
  redistribuirSaldoAutomatico,
  ResumoFinanceiroContratual,
  sincronizarPropostaComValorOrcamento,
  SituacaoPagamentoCanonico,
  somarDiasCorridosIso,
  validarPropostaComercial,
} from '@/utils/composicaoFinanceira';

// ============================================================================
// 1. TIPOS PÚBLICOS
// ============================================================================

export type ModoOrcamentoInteligente = 'pagamento' | 'completo' | 'alterar';

export type PreferenciaInterpretacaoMultiplos = 'auto' | 'propostas_alternativas' | 'formas_combinadas';

export interface ProcedimentoCatalogoRef {
  id: string;
  nome: string;
  preco: number;
  categoria?: string;
  descricao?: string;
  ativo?: boolean;
}

export interface ContaPadraoResolver {
  (meio: MeioPagamentoCanonico): { id: string | null; nome: string | null };
}

export interface ItemInterpretadoInteligente {
  id: string;
  nome: string;
  quantidade: number;
  valorUnitarioCentavos: number;
  valorUnitario: number;
  valorTotalCentavos: number;
  procedimentoCatalogoId?: string | null;
  procedimentoCatalogoNome?: string | null;
  precoCatalogoCentavos?: number | null;
  divergenciaPrecoCatalogo?: boolean;
  candidatosCatalogo?: Array<{
    id: string;
    nome: string;
    precoCentavos: number;
    score: number;
  }>;
  origemValor: 'informado' | 'catalogo' | 'pendente_confirmacao';
}

export interface AlertaInterpretacaoInteligente {
  id: string;
  tipo: 'ambiguidade' | 'confianca_audio' | 'divergencia_catalogo' | 'padrao_adotado' | 'erro_validacao';
  severidade: 'info' | 'alerta' | 'bloqueio';
  titulo: string;
  detalhe: string;
  perguntaConfirmacao?: string;
}

export interface ComparativoAlteracaoInteligente {
  campo: string;
  antes: string;
  depois: string;
}

export interface ContextoInterpretacaoInteligente {
  modo: ModoOrcamentoInteligente;
  origemEntrada?: 'texto' | 'audio';
  /** Data local da clínica (YYYY-MM-DD em America/Maceio). */
  dataReferenciaIso?: string;
  /** Valor final atual do orçamento (obrigatório nos modos 'pagamento' e 'alterar'). */
  valorReferenciaCentavos?: number;
  /** Itens atuais do orçamento. */
  itensAtuais?: Array<{ nome: string; quantidade: number; valor: number }>;
  /** Desconto global atual em centavos. */
  descontoAtualCentavos?: number;
  /** Propostas já configuradas no formulário (para modo 'alterar'). */
  propostasAtuais?: PropostaComercialCanonica[];
  /** ID da proposta selecionada para alteração (quando o comando não especifica "primeira/segunda/terceira"). */
  propostaAtivaId?: string | null;
  /** Catálogo de procedimentos ativos da clínica. */
  procedimentosCatalogo?: ProcedimentoCatalogoRef[];
  /** Resolvedor de conta financeira padrão V4 por meio de pagamento. */
  resolverContaPadrao?: ContaPadraoResolver;
  /** Desambiguação explícita do usuário entre N propostas alternativas vs N formas combinadas em 1 proposta. */
  preferenciaMultiplos?: PreferenciaInterpretacaoMultiplos;
}

export interface ResultadoInterpretacaoInteligente {
  validoParaAplicar: boolean;
  modoAplicado: ModoOrcamentoInteligente;
  textoNormalizado: string;
  tituloSugerido?: string | null;
  itensInterpretados: ItemInterpretadoInteligente[] | null;
  subtotalCentavos: number;
  descontoGlobalCentavos: number;
  valorFinalCentavos: number;
  propostas: PropostaComercialCanonica[];
  propostaPadraoId: string | null;
  resumosPorProposta: Record<string, ResumoFinanceiroContratual>;
  observacoesSugeridas?: string | null;
  /** Quantidade de propostas/opções explicitamente anunciada no texto (ex.: "3 formas de pagamento" -> 3). */
  propostasSolicitadas: number | null;
  /** Quantidade efetivamente interpretada de propostas independentes. */
  propostasInterpretadas: number;
  /** Trechos relevantes que não puderam ser compreendidos com segurança. */
  trechosNaoCompreendidos: string[];
  /** Quando verdadeiro, exige que o usuário escolha entre criar N propostas ou combinar em 1 proposta. */
  ambiguidadePropostasVsFormas?: {
    quantidade: number;
    pergunta: string;
  } | null;
  alertas: AlertaInterpretacaoInteligente[];
  errosBloqueantes: string[];
  comparativoAlteracoes: ComparativoAlteracaoInteligente[];
  metadados: {
    fusoHorario: 'America/Maceio';
    dataReferenciaIso: string;
    motor: 'deterministico_semantico_v421' | 'hibrido_ia_validado_v421';
    requerConfirmacaoManual: boolean;
  };
}

// ============================================================================
// 2. DATA LOCAL (AMERICA/MACEIO) & PRÉ-PROCESSAMENTO PT-BR / WHATSAPP / TYPOS
// ============================================================================

export function obterHojeMaceioIso(agora: Date = new Date()): string {
  try {
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Maceio',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(agora);
    if (/^\d{4}-\d{2}-\d{2}$/.test(fmt)) return fmt;
  } catch {
    // Fallback UTC-3 fixo
  }
  const utcMs = agora.getTime() + agora.getTimezoneOffset() * 60000;
  const maceio = new Date(utcMs - 3 * 3600 * 1000);
  return `${maceio.getFullYear()}-${String(maceio.getMonth() + 1).padStart(2, '0')}-${String(maceio.getDate()).padStart(2, '0')}`;
}

export function removerAcentos(str: string): string {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function normalizarTextoBusca(str: string): string {
  return removerAcentos(str)
    .toLowerCase()
    .replace(/[^a-z0-9\s%.,:/-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Estágio 1: Limpa ruídos de WhatsApp, normaliza abreviações comerciais e erros ortográficos comuns
 * PRESERVANDO integralmente as quebras de linha (\n) e números.
 */
export function preProcessarTextoNatural(raw: string): string {
  const linhas = String(raw || '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((linha) => {
      let l = linha.trim();
      if (!l) return '';

      // Remove timestamps/cabeçalhos de cópia do WhatsApp: "[10:22, 09/12/2026] Dra. Rose: ..." ou "09/12 10:22 - Nome: ..."
      l = l.replace(/^\[?\d{1,2}[/:]\d{1,2}(?:[/:]\d{2,4})?(?:,?\s+\d{1,2}[:/]\d{2}(?::\d{2})?)?\]?\s*(?:-\s*)?[^:\n]{1,40}:\s*/i, '');
      // Remove emojis comuns decorativos mantendo texto/números
      l = l.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2700}-\u{27BF}]/gu, ' ');

      // Abreviações e erros de digitação comuns em português brasileiro (usando (?![a-zA-ZÀ-ÿ]) para não quebrar palavras acentuadas como "cartão" ou "opção"!)
      l = l
        .replace(/(?<![a-zA-ZÀ-ÿ])(?:a\s*vista|avista|àvista)(?![a-zA-ZÀ-ÿ])/gi, 'à vista')
        .replace(/(?<![a-zA-ZÀ-ÿ])c\/\s*/gi, 'com ')
        .replace(/(?<![a-zA-ZÀ-ÿ])s\/\s*/gi, 'sem ')
        .replace(/(?<![a-zA-ZÀ-ÿ])p\/\s*/gi, 'para ')
        .replace(/(?<![a-zA-ZÀ-ÿ])(?:desc\.?|desct|descont)(?![a-zA-ZÀ-ÿ])/gi, 'desconto')
        .replace(/(?<![a-zA-ZÀ-ÿ])(?:ent\.|entr\.?|entrad)(?![a-zA-ZÀ-ÿ])/gi, 'entrada')
        .replace(/(?<![a-zA-ZÀ-ÿ])(?:parc\.?|parcs|parcela[sz])(?![a-zA-ZÀ-ÿ])/gi, 'parcelas')
        .replace(/(?<![a-zA-ZÀ-ÿ])(?:cart\.|carto|carta[oõ])(?![a-zA-ZÀ-ÿ])/gi, 'cartão')
        .replace(/(?<![a-zA-ZÀ-ÿ])(?:cred\.?|credit)(?![a-zA-ZÀ-ÿ])/gi, 'crédito')
        .replace(/(?<![a-zA-ZÀ-ÿ])(?:dinh\.?|dinherio|dinhero)(?![a-zA-ZÀ-ÿ])/gi, 'dinheiro')
        .replace(/(?<![a-zA-ZÀ-ÿ])(?:rest\.?|restant)(?![a-zA-ZÀ-ÿ])/gi, 'restante')
        .replace(/(?<![a-zA-ZÀ-ÿ])(?:mens\.?|mensalment)(?![a-zA-ZÀ-ÿ])/gi, 'mensalmente')
        .replace(/(?<![a-zA-ZÀ-ÿ])(?:quinz\.?|quinzenalment)(?![a-zA-ZÀ-ÿ])/gi, 'quinzenal')
        .replace(/(?<![a-zA-ZÀ-ÿ])bolet(?![a-zA-ZÀ-ÿ])/gi, 'boleto')
        .replace(/(?<![a-zA-ZÀ-ÿ])hj(?![a-zA-ZÀ-ÿ])/gi, 'hoje')
        .replace(/(?<![a-zA-ZÀ-ÿ])(?:td\s+dia|todo\s+d)(?![a-zA-ZÀ-ÿ])/gi, 'todo dia')
        .replace(/(?<![a-zA-ZÀ-ÿ])(?:clareamnto|clareament|claremento)(?![a-zA-ZÀ-ÿ])/gi, 'clareamento')
        .replace(/(?<![a-zA-ZÀ-ÿ])(?:lents|lenti|lentis)(?![a-zA-ZÀ-ÿ])/gi, 'lentes')
        .replace(/(?<![a-zA-ZÀ-ÿ])(?:superiors|superioris)(?![a-zA-ZÀ-ÿ])/gi, 'superiores')
        .replace(/(?<![a-zA-ZÀ-ÿ])gengivo(?![a-zA-ZÀ-ÿ])/gi, 'gengivoplastia')
        .replace(/(?<![a-zA-ZÀ-ÿ])(?:opcao|opc\.?)(?![a-zA-ZÀ-ÿ])/gi, 'opção')
        .replace(/(?<![a-zA-ZÀ-ÿ])(?:2[ªa°]\s*op[cç][aã]o|segunda\s+op[cç][aã]o)(?![a-zA-ZÀ-ÿ])/gi, 'Segunda opção')
        .replace(/(?<![a-zA-ZÀ-ÿ])(?:3[ªa°]\s*op[cç][aã]o|terceira\s+op[cç][aã]o)(?![a-zA-ZÀ-ÿ])/gi, 'Terceira opção')
        .replace(/(?<![a-zA-ZÀ-ÿ])(?:4[ªa°]\s*op[cç][aã]o|quarta\s+op[cç][aã]o)(?![a-zA-ZÀ-ÿ])/gi, 'Quarta opção')
        .replace(/(?<![a-zA-ZÀ-ÿ])(?:5[ªa°]\s*op[cç][aã]o|quinta\s+op[cç][aã]o)(?![a-zA-ZÀ-ÿ])/gi, 'Quinta opção')
        .replace(/(?<![a-zA-ZÀ-ÿ])(?:1[ªa°]\s*op[cç][aã]o|primeira\s+op[cç][aã]o)(?![a-zA-ZÀ-ÿ])/gi, 'Primeira opção')
        .replace(/\s+/g, ' ')
        .trim();

      return l;
    });

  return linhas.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

// ============================================================================
// 3. PARSER DETERMINÍSTICO DE NÚMEROS POR EXTENSO, PERCENTUAIS E PARCELAS
// ============================================================================

const UNIDADES: Record<string, number> = {
  zero: 0,
  um: 1,
  uma: 1,
  dois: 2,
  duas: 2,
  tres: 3,
  quatro: 4,
  cinco: 5,
  seis: 6,
  sete: 7,
  oito: 8,
  nove: 9,
  dez: 10,
  onze: 11,
  doze: 12,
  treze: 13,
  quatorze: 14,
  catorze: 14,
  quinze: 15,
  dezesseis: 16,
  dezessete: 17,
  dezoito: 18,
  dezenove: 19,
};

const DEZENAS: Record<string, number> = {
  vinte: 20,
  trinta: 30,
  quarenta: 40,
  cinquenta: 50,
  sessenta: 60,
  setenta: 70,
  oitenta: 80,
  noventa: 90,
};

const CENTENAS: Record<string, number> = {
  cem: 100,
  cento: 100,
  duzentos: 200,
  duzentas: 200,
  trezentos: 300,
  trezentas: 300,
  quatrocentos: 400,
  quatrocentas: 400,
  quinhentos: 500,
  quinhentas: 500,
  seiscentos: 600,
  seiscentas: 600,
  setecentos: 700,
  setecentas: 700,
  oitocentos: 800,
  oitocentas: 800,
  novecentos: 900,
  novecentas: 900,
};

const ORDINAIS_INDICE: Record<string, number> = {
  primeira: 0,
  primeiro: 0,
  '1': 0,
  '1a': 0,
  segunda: 1,
  segundo: 1,
  '2': 1,
  '2a': 1,
  terceira: 2,
  terceiro: 2,
  '3': 2,
  '3a': 2,
  quarta: 3,
  quarto: 3,
  '4': 3,
  '4a': 3,
  quinta: 4,
  quinto: 4,
  '5': 4,
  '5a': 4,
  sexta: 5,
  sexto: 5,
  '6': 5,
};

const PALAVRAS_NUMERICAS = new Set<string>([
  ...Object.keys(UNIDADES),
  ...Object.keys(DEZENAS),
  ...Object.keys(CENTENAS),
  'mil',
  'meio',
  'meia',
]);

function parseTokensExtensoPuros(texto: string): number | null {
  const tokens = texto
    .replace(/([a-z])([.,;:!?]+)/g, '$1 ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t && t !== 'e');
  if (tokens.length === 0) return null;

  let total = 0;
  let corrente = 0;
  let consumiuAlgo = false;

  for (const tok of tokens) {
    if (/^\d+(?:[.,]\d+)?$/.test(tok)) {
      const cent = parseMoedaBrlParaCentavos(tok);
      corrente += cent / 100;
      consumiuAlgo = true;
    } else if (tok === 'mil') {
      total += (corrente === 0 ? 1 : corrente) * 1000;
      corrente = 0;
      consumiuAlgo = true;
    } else if (CENTENAS[tok] != null) {
      corrente += CENTENAS[tok];
      consumiuAlgo = true;
    } else if (DEZENAS[tok] != null) {
      corrente += DEZENAS[tok];
      consumiuAlgo = true;
    } else if (UNIDADES[tok] != null) {
      corrente += UNIDADES[tok];
      consumiuAlgo = true;
    } else {
      return null;
    }
  }

  return consumiuAlgo ? total + corrente : null;
}

export function parseNumeroExtensoPtBr(
  textoBruto: string
): { valor: number; shorthandMil: boolean } | null {
  const limpo = normalizarTextoBusca(textoBruto)
    .replace(/([a-z])([.,;:!?]+)/g, '$1 ')
    .replace(/\breais?\b/g, '')
    .replace(/\br\$\s*/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!limpo) return null;

  const mMeio = limpo.match(/^([a-z0-9]+)\s+e\s+mei[oa]$/);
  if (mMeio) {
    const base = /^\d+$/.test(mMeio[1]) ? Number(mMeio[1]) : UNIDADES[mMeio[1]];
    if (base != null && base >= 1 && base <= 50) {
      return { valor: base * 1000 + 500, shorthandMil: true };
    }
  }

  const mShort = limpo.match(/^([a-z0-9]+)\s+e\s+([a-z0-9\s]+)$/);
  if (mShort && !limpo.includes('mil')) {
    const leftVal = /^\d+$/.test(mShort[1]) ? Number(mShort[1]) : UNIDADES[mShort[1]];
    const rightParsed = parseTokensExtensoPuros(mShort[2]);
    if (leftVal != null && leftVal >= 1 && leftVal <= 50 && rightParsed != null && rightParsed >= 100 && rightParsed < 1000) {
      return { valor: leftVal * 1000 + rightParsed, shorthandMil: true };
    }
  }

  const mK = limpo.match(/^(\d+(?:[.,]\d+)?)\s*k$/);
  if (mK) {
    const n = Number(mK[1].replace(',', '.'));
    if (Number.isFinite(n) && n > 0) return { valor: n * 1000, shorthandMil: false };
  }

  const mDigMil = limpo.match(/^(\d+(?:[.,]\d+)?)\s*mil(?:\s+e\s+(.+))?$/);
  if (mDigMil) {
    const base = Number(mDigMil[1].replace(',', '.')) * 1000;
    let resto = 0;
    if (mDigMil[2]) {
      const r = parseTokensExtensoPuros(mDigMil[2]);
      if (r != null) resto = r;
    }
    return { valor: base + resto, shorthandMil: false };
  }

  const puro = parseTokensExtensoPuros(limpo);
  if (puro != null) {
    return { valor: puro, shorthandMil: false };
  }
  return null;
}

/**
 * Estágio 2: Remove tokens tipados NÃO-MONETÁRIOS (datas, recorrências, percentuais,
 * parcelas, ordinais de proposta) antes de extrair qualquer valor em R$.
 * Isso elimina pela raiz a confusão entre %, 10x, dia 15 e R$.
 */
function mascararTokensNaoMonetarios(trecho: string): string {
  return trecho
    .replace(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g, ' ')
    .replace(/\b\d+(?:[.,]\d+)?\s*(?:%|por\s*cento\b)/gi, ' ')
    .replace(/\b(?:[a-z]+(?:\s+e\s+[a-z]+)?)\s+por\s*cento\b/gi, ' ')
    .replace(/\b\d{1,2}\s*(?:x|vezes|parcelas?)\b/gi, ' ')
    .replace(/\b(?:vinte\s+e\s+[a-z]+|um|uma|dois|duas|tr[eê]s|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|quinze|dezoito|vinte)\s+(?:vezes|parcelas?)\b/gi, ' ')
    .replace(/\bde\s+(?:\d+|[a-z]+)\s+em\s+(?:\d+|[a-z]+)\s+dias?\b/gi, ' ')
    .replace(/\ba\s+cada\s+(?:\d+|[a-z]+)\s+dias?\b/gi, ' ')
    .replace(/\b(?:daqui\s+a|para|em)\s+(?:\d+|[a-z]+)\s+(?:dias?|mes(?:es)?|semanas?)\b/gi, ' ')
    .replace(/\b(?:todo\s+dia|no\s+dia|come[cç]ando\s+(?:no\s+)?dia|dia)\s+(?:\d{1,2}|[a-z]+)(?:\s+de\s+[a-z]+(?:\s+de\s+\d{4})?)?\b/gi, ' ')
    .replace(/\b(?:op[cç][aã]o|proposta)\s+\d+\b/gi, ' ')
    .replace(/^\s*\d{1,2}\s*[\)\-\.]\s+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extrairValorCentavosDaFrase(
  trecho: string
): { centavos: number; shorthandMil: boolean; raw: string } | null {
  if (!trecho) return null;

  const limpoNaoMon = mascararTokensNaoMonetarios(trecho);
  if (!limpoNaoMon) return null;

  const norm = normalizarTextoBusca(limpoNaoMon).replace(/([a-z])([.,;:!?]+)/g, '$1 ').replace(/\s+/g, ' ').trim();

  // 1. Expressão mista "2 mil e 500" / "5 mil" / "1,5 mil"
  const mMilMisto = norm.match(
    /\b(\d+(?:[.,]\d+)?\s*mil(?:\s+e\s+(?:\d{1,3}|[a-z]+(?:\s+e\s+[a-z]+)?))?)\b/
  );
  if (mMilMisto) {
    const parsed = parseNumeroExtensoPtBr(mMilMisto[1]);
    if (parsed && parsed.valor > 0) {
      return { centavos: Math.round(parsed.valor * 100), shorthandMil: parsed.shorthandMil, raw: mMilMisto[1] };
    }
  }

  // 2. Expressão shorthand "dois e quinhentos" / "2 e 500" / "dois e meio"
  const mShorthand = norm.match(
    /\b((?:um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|\d{1,2})\s+e\s+(?:mei[oa]|cem|cento|duzentos|trezentos|quatrocentos|quinhentos|seiscentos|setecentos|oitocentos|novecentos|\d{3}))\b/
  );
  if (mShorthand) {
    const parsed = parseNumeroExtensoPtBr(mShorthand[1]);
    if (parsed && parsed.valor > 0) {
      return { centavos: Math.round(parsed.valor * 100), shorthandMil: true, raw: mShorthand[1] };
    }
  }

  // 3. Padrão "5k" / "1,5k"
  const mNumK = limpoNaoMon.match(/\b(\d+(?:[.,]\d+)?)\s*k\b/i);
  if (mNumK) {
    const v = Number(mNumK[1].replace(',', '.')) * 1000;
    if (Number.isFinite(v) && v > 0) {
      return { centavos: Math.round(v * 100), shorthandMil: false, raw: mNumK[0] };
    }
  }

  // 4. Expressão por extenso pura ("cinco mil e quinhentos", "mil e quinhentos", "setecentos e cinquenta")
  const tokens = norm.split(/\s+/);
  let melhorSeq = '';
  let seqAtual: string[] = [];
  const flushSeq = (endIdx: number) => {
    const trimmed = seqAtual.filter((w, idx) => !(w === 'e' && (idx === 0 || idx === seqAtual.length - 1)));
    if (trimmed.length > 0) {
      const cand = trimmed.join(' ');
      const ant = tokens[endIdx - trimmed.length - 1] || '';
      const prox = tokens[endIdx] || '';
      const ehContagemItem = /^(?:lentes?|dentes?|sessoes?|elementos?|opcoes|propostas|formas)$/.test(prox);
      const ehOrdinalOuDia = /^(?:dia|todo|cada)$/.test(ant) && !cand.includes('mil');
      if (!ehContagemItem && !ehOrdinalOuDia && cand.length > melhorSeq.length) {
        melhorSeq = cand;
      }
    }
    seqAtual = [];
  };

  for (let i = 0; i < tokens.length; i++) {
    const tk = tokens[i];
    if (PALAVRAS_NUMERICAS.has(tk) || (tk === 'e' && seqAtual.length > 0)) {
      seqAtual.push(tk);
    } else {
      flushSeq(i);
    }
  }
  flushSeq(tokens.length);

  if (melhorSeq) {
    const parsed = parseNumeroExtensoPtBr(melhorSeq);
    if (parsed && parsed.valor > 0) {
      const pareceArtigo = parsed.valor <= 2 && !/\breais?\b|\bmil\b/.test(norm);
      if (!pareceArtigo) {
        return { centavos: Math.round(parsed.valor * 100), shorthandMil: parsed.shorthandMil, raw: melhorSeq };
      }
    }
  }

  // 5. Padrão numérico brasileiro (com ou sem R$, com ou sem pontos/vírgulas: 5432, 997, 5.432,00, 1.500,50)
  const mNum = limpoNaoMon.match(
    /(?:r\$\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:,\d{1,2})?)\s*(?:reais?)?/i
  );
  if (mNum && mNum[1]) {
    const cent = parseMoedaBrlParaCentavos(mNum[1]);
    if (cent > 0) {
      return { centavos: cent, shorthandMil: false, raw: mNum[0].trim() };
    }
  }

  return null;
}

export function extrairPercentualDaFrase(trecho: string): number | null {
  const norm = normalizarTextoBusca(trecho).replace(/([a-z])([.,;:!?]+)/g, '$1 ').replace(/\s+/g, ' ');
  const mDig = norm.match(/\b(\d+(?:[.,]\d+)?)\s*(?:%|por\s*cento\b)/);
  if (mDig) {
    const v = Number(mDig[1].replace(',', '.'));
    if (Number.isFinite(v) && v >= 0 && v <= 100) return v;
  }
  const mExt = norm.match(/\b([a-z]+(?:\s+e\s+[a-z]+)?)\s+por\s*cento\b/);
  if (mExt) {
    const p = parseNumeroExtensoPtBr(mExt[1]);
    if (p && p.valor >= 0 && p.valor <= 100) return p.valor;
  }
  if (/\bmetade\b/.test(norm)) return 50;
  if (/\bum\s+terco\b/.test(norm)) return 33.33;
  return null;
}

export function extrairQuantidadeParcelasDaFrase(trecho: string): number | null {
  const norm = normalizarTextoBusca(trecho).replace(/([a-z])([.,;:!?]+)/g, '$1 ');
  const mDig = norm.match(/\b(\d{1,2})\s*(?:x|vezes|parcelas?)\b/);
  if (mDig) {
    const q = Number(mDig[1]);
    if (q >= 1 && q <= 60) return q;
  }
  const mExt = norm.match(/\b((?:vinte\s+e\s+)?[a-z]+)\s+(?:vezes|parcelas?)\b/);
  if (mExt) {
    const p = parseNumeroExtensoPtBr(mExt[1]);
    if (p && p.valor >= 1 && p.valor <= 60) return Math.round(p.valor);
  }
  if (/\ba\s+vista\b/.test(norm)) return 1;
  return null;
}

// ============================================================================
// 4. DATAS ABSOLUTAS, RELATIVAS E FREQUÊNCIAS (AMERICA/MACEIO)
// ============================================================================

const MESES_PT: Record<string, number> = {
  janeiro: 1, jan: 1, fevereiro: 2, fev: 2, marco: 3, mar: 3, abril: 4, abr: 4,
  maio: 5, mai: 5, junho: 6, jun: 6, julho: 7, jul: 7, agosto: 8, ago: 8,
  setembro: 9, set: 9, outubro: 10, out: 10, novembro: 11, nov: 11, dezembro: 12, dez: 12,
};

const DIAS_SEMANA_PT: Record<string, number> = {
  domingo: 0, segunda: 1, 'segunda-feira': 1, terca: 2, 'terca-feira': 2,
  quarta: 3, 'quarta-feira': 3, quinta: 4, 'quinta-feira': 4,
  sexta: 5, 'sexta-feira': 5, sabado: 6,
};

export interface DataInterpretadaInfo {
  dataIso: string;
  diaFixo?: number | null;
  descricaoOrigem: string;
}

export function interpretarDataPtBr(trecho: string, hojeIso: string): DataInterpretadaInfo | null {
  const norm = normalizarTextoBusca(trecho);
  const [anoHoje, mesHoje, diaHoje] = hojeIso.split('-').map(Number);

  const mSlash = trecho.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  if (mSlash) {
    const d = Number(mSlash[1]);
    const m = Number(mSlash[2]);
    let y = mSlash[3] ? Number(mSlash[3]) : anoHoje;
    if (y < 100) y += 2000;
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      let iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      if (!mSlash[3] && iso < hojeIso) {
        iso = `${y + 1}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      }
      const valida = normalizarDataParaIso(iso);
      if (valida) return { dataIso: valida, diaFixo: d, descricaoOrigem: mSlash[0] };
    }
  }

  const mExtenso = norm.match(
    /\b(?:dia\s+)?(\d{1,2}|[a-z]+(?:\s+e\s+[a-z]+)?)\s+de\s+(janeiro|jan|fevereiro|fev|marco|mar|abril|abr|maio|mai|junho|jun|julho|jul|agosto|ago|setembro|set|outubro|out|novembro|nov|dezembro|dez)(?:\s+de\s+(\d{4}))?\b/
  );
  if (mExtenso) {
    const dParsed = /^\d+$/.test(mExtenso[1]) ? Number(mExtenso[1]) : parseNumeroExtensoPtBr(mExtenso[1])?.valor;
    const mNum = MESES_PT[mExtenso[2]];
    if (dParsed && dParsed >= 1 && dParsed <= 31 && mNum) {
      let y = mExtenso[3] ? Number(mExtenso[3]) : anoHoje;
      let iso = `${y}-${String(mNum).padStart(2, '0')}-${String(Math.round(dParsed)).padStart(2, '0')}`;
      if (!mExtenso[3] && iso < hojeIso) {
        y += 1;
        iso = `${y}-${String(mNum).padStart(2, '0')}-${String(Math.round(dParsed)).padStart(2, '0')}`;
      }
      const valida = normalizarDataParaIso(iso);
      if (valida) return { dataIso: valida, diaFixo: Math.round(dParsed), descricaoOrigem: mExtenso[0] };
    }
  }

  if (/\bdepois\s+de\s+amanha\b/.test(norm)) return { dataIso: somarDiasCorridosIso(hojeIso, 2), descricaoOrigem: 'depois de amanhã' };
  if (/\bamanha\b/.test(norm)) return { dataIso: somarDiasCorridosIso(hojeIso, 1), descricaoOrigem: 'amanhã' };
  if (/\bhoje\b/.test(norm)) return { dataIso: hojeIso, descricaoOrigem: 'hoje' };

  const mDaquiDias = norm.match(/\b(?:daqui\s+a|em|para)\s+(\d{1,3}|[a-z]+(?:\s+e\s+[a-z]+)?)\s+dias?\b/);
  if (mDaquiDias) {
    const qtd = /^\d+$/.test(mDaquiDias[1]) ? Number(mDaquiDias[1]) : parseNumeroExtensoPtBr(mDaquiDias[1])?.valor;
    if (qtd && qtd >= 1 && qtd <= 365) {
      return { dataIso: somarDiasCorridosIso(hojeIso, Math.round(qtd)), descricaoOrigem: mDaquiDias[0] };
    }
  }

  const mDaquiMeses = norm.match(/\bdaqui\s+a\s+(\d{1,2}|[a-z]+)\s+mes(?:es)?\b/);
  if (mDaquiMeses) {
    const qtd = /^\d+$/.test(mDaquiMeses[1]) ? Number(mDaquiMeses[1]) : parseNumeroExtensoPtBr(mDaquiMeses[1])?.valor;
    if (qtd && qtd >= 1 && qtd <= 36) {
      return {
        dataIso: adicionarMesesCalendarioIso(hojeIso, Math.round(qtd), diaHoje),
        diaFixo: diaHoje,
        descricaoOrigem: mDaquiMeses[0],
      };
    }
  }

  if (/\b(?:mes\s+que\s+vem|proximo\s+mes)\b/.test(norm)) {
    const mDiaMesQueVem = norm.match(/\bdia\s+(\d{1,2}|[a-z]+)\b/);
    const diaAlvo = mDiaMesQueVem
      ? /^\d+$/.test(mDiaMesQueVem[1])
        ? Number(mDiaMesQueVem[1])
        : parseNumeroExtensoPtBr(mDiaMesQueVem[1])?.valor || diaHoje
      : diaHoje;
    const dClamp = Math.min(31, Math.max(1, Math.round(diaAlvo)));
    return {
      dataIso: adicionarMesesCalendarioIso(hojeIso, 1, dClamp),
      diaFixo: dClamp,
      descricaoOrigem: 'mês que vem',
    };
  }

  const mDiaSem = norm.match(
    /\bproxim[ao]\s+(domingo|segunda(?:-feira)?|terca(?:-feira)?|quarta(?:-feira)?|quinta(?:-feira)?|sexta(?:-feira)?|sabado)\b/
  );
  if (mDiaSem) {
    const alvoDow = DIAS_SEMANA_PT[mDiaSem[1]];
    if (alvoDow != null) {
      const dtBase = new Date(Date.UTC(anoHoje, mesHoje - 1, diaHoje, 12, 0, 0));
      let delta = (alvoDow - dtBase.getUTCDay() + 7) % 7;
      if (delta === 0) delta = 7;
      return { dataIso: somarDiasCorridosIso(hojeIso, delta), descricaoOrigem: mDiaSem[0] };
    }
  }

  const mTodoDia = norm.match(
    /\b(?:todo\s+dia|no\s+dia|comecando\s+(?:no\s+)?dia|a\s+partir\s+do\s+dia|para\s+o\s+dia|vencimento\s+(?:no\s+)?dia)\s+(\d{1,2}|[a-z]+(?:\s+e\s+[a-z]+)?)\b/
  );
  if (mTodoDia) {
    const dParsed = /^\d+$/.test(mTodoDia[1]) ? Number(mTodoDia[1]) : parseNumeroExtensoPtBr(mTodoDia[1])?.valor;
    if (dParsed && dParsed >= 1 && dParsed <= 31) {
      const dia = Math.round(dParsed);
      const mesAlvo = dia > diaHoje ? mesHoje : mesHoje === 12 ? 1 : mesHoje + 1;
      const anoAlvo = dia > diaHoje ? anoHoje : mesHoje === 12 ? anoHoje + 1 : anoHoje;
      const ultimoDiaMes = new Date(Date.UTC(anoAlvo, mesAlvo, 0)).getUTCDate();
      const iso = `${anoAlvo}-${String(mesAlvo).padStart(2, '0')}-${String(Math.min(dia, ultimoDiaMes)).padStart(2, '0')}`;
      return { dataIso: iso, diaFixo: dia, descricaoOrigem: mTodoDia[0] };
    }
  }

  return null;
}

export interface FrequenciaInterpretadaInfo {
  frequencia: FrequenciaParcelas;
  intervaloDiasPersonalizado?: number | null;
  descricao: string;
}

export function interpretarFrequenciaPtBr(trecho: string): FrequenciaInterpretadaInfo | null {
  const norm = normalizarTextoBusca(trecho);
  if (/\b(?:semanal|semanalmente|toda\s+semana|por\s+semana|a\s+cada\s+7\s+dias|de\s+7\s+em\s+7\s+dias)\b/.test(norm)) {
    return { frequencia: 'semanal', descricao: 'Semanal' };
  }
  if (/\b(?:quinzenal|quinzenalmente|a\s+cada\s+(?:15|quinze)\s+dias?|de\s+(?:15|quinze)\s+em\s+(?:15|quinze)\s+dias?)\b/.test(norm)) {
    return { frequencia: 'a_cada_15_dias', descricao: 'A cada 15 dias' };
  }
  if (/\b(?:a\s+cada\s+(?:10|dez)\s+dias?|de\s+(?:10|dez)\s+em\s+(?:10|dez)\s+dias?)\b/.test(norm)) {
    return { frequencia: 'a_cada_10_dias', descricao: 'A cada 10 dias' };
  }
  if (/\b(?:a\s+cada\s+(?:20|vinte)\s+dias?|de\s+(?:20|vinte)\s+em\s+(?:20|vinte)\s+dias?)\b/.test(norm)) {
    return { frequencia: 'a_cada_20_dias', descricao: 'A cada 20 dias' };
  }
  if (/\b(?:a\s+cada\s+(?:30|trinta)\s+dias?|de\s+(?:30|trinta)\s+em\s+(?:30|trinta)\s+dias?)\b/.test(norm)) {
    return { frequencia: 'a_cada_30_dias', descricao: 'A cada 30 dias (fixos)' };
  }
  const mPers = norm.match(/\b(?:a\s+cada|intervalo\s+(?:de|para)|de\s+\d+\s+em)\s+(\d{1,3}|[a-z]+)\s+dias?\b/);
  if (mPers) {
    const dias = /^\d+$/.test(mPers[1]) ? Number(mPers[1]) : parseNumeroExtensoPtBr(mPers[1])?.valor;
    if (dias && dias >= 1 && dias <= 180) {
      const d = Math.round(dias);
      if (d === 7) return { frequencia: 'semanal', descricao: 'Semanal' };
      if (d === 10) return { frequencia: 'a_cada_10_dias', descricao: 'A cada 10 dias' };
      if (d === 15) return { frequencia: 'a_cada_15_dias', descricao: 'A cada 15 dias' };
      if (d === 20) return { frequencia: 'a_cada_20_dias', descricao: 'A cada 20 dias' };
      if (d === 30) return { frequencia: 'a_cada_30_dias', descricao: 'A cada 30 dias (fixos)' };
      return { frequencia: 'personalizado_dias', intervaloDiasPersonalizado: d, descricao: `A cada ${d} dias` };
    }
  }
  if (/\b(?:mensal|mensais|mensalmente|por\s+mes|todo\s+mes|todo\s+dia\s+\d{1,2})\b/.test(norm)) {
    return { frequencia: 'mensal', descricao: 'Mensal (mesmo dia do mês)' };
  }
  return null;
}

// ============================================================================
// 5. MEIOS DE PAGAMENTO, CENTAVOS NA ÚLTIMA PARCELA E CONFIANÇA DE ÁUDIO
// ============================================================================

export function detectarMeioPagamentoNaFrase(
  trecho: string,
  qtdParcelas?: number | null
): MeioPagamentoCanonico | null {
  const norm = normalizarTextoBusca(trecho);
  if (/\b(?:parceria|permuta|compensacao\s+por\s+parceria)\b/.test(norm)) return 'parceria';
  if (/\b(?:capim|financiamento(?:\s+capim)?)\b/.test(norm)) return 'financiamento_capim';
  if (/\bboleto(?:\s+parcelado)?\b/.test(norm)) return 'boleto_parcelado';
  if (/\b(?:cartao\s+de\s+debito|debito)\b/.test(norm)) return 'cartao_debito';
  if (/\b(?:cartao|credito|maquininha|parcelado\s+no\s+cartao)\b/.test(norm)) return 'cartao_credito';
  if (/\b(?:dinheiro|especie)\b/.test(norm)) return 'dinheiro';
  if (/\bpix\s+parcelado\b/.test(norm)) return 'pix_parcelado';
  if (/\bpix\b/.test(norm)) return qtdParcelas && qtdParcelas > 1 ? 'pix_parcelado' : 'pix';
  return null;
}

export function aplicarAjusteCentavosUltimaParcela(
  forma: FormaPagamentoComposicao
): FormaPagamentoComposicao {
  if (!forma.parcelas || forma.parcelas.length <= 1) return forma;
  const qtd = forma.parcelas.length;
  const base = Math.floor(forma.valorCentavos / qtd);
  const resto = forma.valorCentavos - base * qtd;
  if (resto === 0) return forma;

  return {
    ...forma,
    parcelas: forma.parcelas.map((p, idx) => {
      const centavos = idx === qtd - 1 ? base + resto : base;
      return {
        ...p,
        valorCentavos: centavos,
        valor: centavosParaReais(centavos),
        valorRecebidoCentavos: p.situacao === 'recebido' ? centavos : p.valorRecebidoCentavos,
      };
    }),
  };
}

const PARES_CONFUSAVEIS_AUDIO: Array<{ regex: RegExp; rotulo: string; dica: string }> = [
  { regex: /\b(?:15|quinze|50|cinquenta)\b/i, rotulo: '15 vs 50', dica: 'Confirme se o número falado é 15 (quinze) ou 50 (cinquenta).' },
  { regex: /\b(?:100|cem|1\.?000|mil)\b/i, rotulo: '100 vs 1.000', dica: 'Confirme se o valor falado é R$ 100,00 (cem) ou R$ 1.000,00 (mil).' },
  { regex: /\b(?:600|seiscentos|6\.?000|seis\s+mil)\b/i, rotulo: '600 vs 6.000', dica: 'Confirme se o valor falado é R$ 600,00 (seiscentos) ou R$ 6.000,00 (seis mil).' },
];

export function detectarAlertasConfiancaAudio(
  texto: string,
  origem: 'texto' | 'audio'
): AlertaInterpretacaoInteligente[] {
  if (origem !== 'audio') return [];
  const alertas: AlertaInterpretacaoInteligente[] = [];
  const norm = normalizarTextoBusca(texto);
  for (const par of PARES_CONFUSAVEIS_AUDIO) {
    if (par.regex.test(norm)) {
      alertas.push({
        id: gerarIdEstavel('alerta_audio'),
        tipo: 'confianca_audio',
        severidade: 'alerta',
        titulo: `Revisão de áudio recomendada (${par.rotulo})`,
        detalhe: par.dica,
        perguntaConfirmacao: `Os valores transcritos (${par.rotulo}) correspondem exatamente ao combinado?`,
      });
    }
  }
  return alertas;
}

// ============================================================================
// 6. CATÁLOGO DE PROCEDIMENTOS (FUZZY + SINÔNIMOS)
// ============================================================================

const STOPWORDS_PROC = new Set([
  'de', 'da', 'do', 'das', 'dos', 'em', 'no', 'na', 'nos', 'nas', 'para', 'com', 'por', 'e', 'o', 'a', 'os', 'as', 'um', 'uma',
]);

const SINONIMOS_ODONTO: Record<string, string[]> = {
  lente: ['lentes', 'faceta', 'facetas', 'resina'],
  lentes: ['lente', 'faceta', 'facetas', 'resina'],
  superior: ['superiores', 'arcada', 'cima'],
  superiores: ['superior', 'arcada'],
  inferior: ['inferiores', 'baixo'],
  inferiores: ['inferior'],
  clareamento: ['clarear', 'branqueamento'],
  gengivoplastia: ['gengiva', 'plastica'],
  limpeza: ['profilaxia', 'raspagem'],
  profilaxia: ['limpeza'],
  canal: ['endodontia'],
  implante: ['implantes', 'protese'],
  avaliacao: ['consulta', 'diagnostico'],
};

function tokenizarProcedimento(texto: string): string[] {
  return normalizarTextoBusca(texto)
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2 && !STOPWORDS_PROC.has(t));
}

export function buscarCandidatosNoCatalogo(
  termoFalado: string,
  catalogo: ProcedimentoCatalogoRef[]
): Array<{ id: string; nome: string; precoCentavos: number; score: number }> {
  const ativos = (catalogo || []).filter((p) => p.ativo !== false);
  if (ativos.length === 0) return [];
  const tokensFalados = tokenizarProcedimento(termoFalado);
  if (tokensFalados.length === 0) return [];

  const normFalado = normalizarTextoBusca(termoFalado);
  const scored: Array<{ id: string; nome: string; precoCentavos: number; score: number }> = [];

  for (const proc of ativos) {
    const normNome = normalizarTextoBusca(proc.nome);
    const tokensProc = tokenizarProcedimento(proc.nome);
    let score = 0;

    if (normNome === normFalado) {
      score = 100;
    } else if (normNome.includes(normFalado) || normFalado.includes(normNome)) {
      score = 85;
    } else {
      let acertos = 0;
      for (const tf of tokensFalados) {
        const exato = tokensProc.some((tp) => tp === tf || tp.startsWith(tf) || tf.startsWith(tp));
        if (exato) {
          acertos += 1;
        } else {
          const sins = SINONIMOS_ODONTO[tf] || [];
          if (sins.some((s) => tokensProc.some((tp) => tp === s || tp.startsWith(s)))) {
            acertos += 0.75;
          }
        }
      }
      if (acertos > 0) {
        score = Math.round((acertos / tokensFalados.length) * 75 + (acertos / Math.max(1, tokensProc.length)) * 20);
      }
    }

    if (score >= 45) {
      scored.push({
        id: proc.id,
        nome: proc.nome,
        precoCentavos: reaisParaCentavos(proc.preco),
        score,
      });
    }
  }

  return scored.sort((a, b) => b.score - a.score).slice(0, 4);
}

// ============================================================================
// 7. ESTÁGIO 3: SEGMENTADOR ESTRUTURAL (PROCEDIMENTOS vs PROPOSTAS vs FORMAS)
// ============================================================================

const RE_CABECALHO_OPCOES =
  /^(?:com\s+|sendo\s+|temos\s+|seguem?\s+)?(\d{1,2}|duas|dois|tr[eê]s|quatro|cinco|seis)\s+(?:formas?\s+de\s+pagamento|op[cç][oõ]es(?:\s+de\s+pagamento)?|propostas?(?:\s+de\s+pagamento)?|condi[cç][oõ]es(?:\s+de\s+pagamento)?)\s*[:\-–]?\s*(.*)$/i;

const RE_MARCADOR_PROPOSTA_INICIO =
  /^(?:(?:[-*•]\s*)?(?:(?:primeira|segunda|terceira|quarta|quinta|sexta|1[ªa°]?|2[ªa°]?|3[ªa°]?|4[ªa°]?|5[ªa°]?|6[ªa°]?)\s+(?:op[cç][aã]o|proposta|forma)|(?:op[cç][aã]o|proposta)\s+(?:1|2|3|4|5|6|um|uma|dois|duas|tr[eê]s|quatro|cinco))\s*[:\-–]?\s*)/i;

const RE_LINHA_SAUDACAO_RUIDO =
  /^(?:(?:oi|ol[aá]|bom\s+dia|boa\s+tarde|boa\s+noite)[!,.\s]*)?(?:segue\s+(?:o\s+)?(?:or[cç]amento|plano)|or[cç]amento|plano\s+de\s+tratamento|procedimentos?|itens?|pagamento|condi[cç][oõ]es\s+de\s+pagamento|formas\s+de\s+pagamento|ficou\s+combinado(?:\s+assim)?|combinado\s+assim)?\s*[:!\-.]*$/i;

function linhaEhComercial(linha: string): boolean {
  const n = normalizarTextoBusca(linha);
  if (!n) return false;
  if (RE_CABECALHO_OPCOES.test(linha)) return true;
  if (RE_MARCADOR_PROPOSTA_INICIO.test(linha)) return true;
  // Linha de pagamento/proposta: menciona meio de pagamento, parcelamento, à vista, entrada, desconto, valor integral
  return /\b(?:a\s+vista|pix|cartao|credito|debito|boleto|dinheiro|parceria|capim|financiamento|entrada|sinal|restante|saldo|parcela|parcelas|vezes|\d+\s*x\b|desconto|valor\s+integral|sem\s+juros|metade\s+agora|todo\s+dia|a\s+cada\s+\d+)\b/.test(
    n
  );
}

function extrairContagemCabecalho(texto: string): { quantidade: number; restoLinha: string } | null {
  const m = texto.trim().match(RE_CABECALHO_OPCOES);
  if (!m) return null;
  const q = /^\d+$/.test(m[1]) ? Number(m[1]) : parseNumeroExtensoPtBr(m[1])?.valor;
  if (q && q >= 2 && q <= 10) {
    return { quantidade: Math.round(q), restoLinha: (m[2] || '').trim() };
  }
  return null;
}

/**
 * Extrai múltiplos procedimentos de uma linha ou bloco de procedimentos,
 * suportando quebras de linha, vírgulas, ponto e vírgula, marcadores, "e" e até
 * dois procedimentos na mesma linha sem pontuação ("Lentes superiores 5432 Clareamento dental 997").
 */
function extrairProcedimentosDeLinhas(
  linhasProc: string[],
  catalogo: ProcedimentoCatalogoRef[],
  alertas: AlertaInterpretacaoInteligente[],
  trechosNaoCompreendidos: string[]
): ItemInterpretadoInteligente[] {
  const itens: ItemInterpretadoInteligente[] = [];

  for (const linhaRaw of linhasProc) {
    const linhaLimpa = linhaRaw.replace(/^[-*•]\s*/, '').replace(/^\d{1,2}\s*[\)\.]\s+/, '').trim();
    if (!linhaLimpa || RE_LINHA_SAUDACAO_RUIDO.test(linhaLimpa)) continue;

    // 1. Separa por ";", "+", ", " (exige espaço após vírgula para NUNCA quebrar decimais 12.450,50!) ou " e " seguido de procedimento
    const partes = linhaLimpa
      .replace(/^(?:or[cç]amento|tratamento|plano)\s+(?:de|para|com)\s+/i, '')
      .split(/\s*(?:\+|;|\be\s+(?=\d|um\b|uma\b|duas\b|dois\b|clareamento|gengivoplastia|lente|limpeza|profilaxia|canal|implante|restaura|extra|avalia|placa|botox|preenchimento|raspagem)|,\s+(?=[a-zA-ZÀ-ÿ0-9]))\s*/i)
      .map((s) => s.trim())
      .filter(Boolean);

    // 2. Para cada parte, detecta também pares "<nome> <valor> <nome> <valor>" SEM pontuação!
    // Ex.: "Lentes superiores 5432 Clareamento dental 997"
    const subSegmentos: string[] = [];
    for (const p of partes) {
      const paresSemPontuacao = p.match(
        /([a-zA-ZÀ-ÿ][a-zA-ZÀ-ÿ\s/-]{2,}?\s+(?:(?:por|de|a|valor\s+de)\s+)?(?:r\$\s*)?(?:\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d{2,6}(?:,\d{1,2})?)(?:\s*(?:reais|mil|k))?)/gi
      );
      if (paresSemPontuacao && paresSemPontuacao.length >= 2) {
        const reconstruido = paresSemPontuacao.join(' ').replace(/\s+/g, ' ').trim();
        if (reconstruido.length >= p.length * 0.75) {
          subSegmentos.push(...paresSemPontuacao.map((x) => x.trim()));
          continue;
        }
      }
      subSegmentos.push(p);
    }

    for (const candRaw of subSegmentos) {
      const cand = candRaw.replace(/[.,;:]+$/, '').trim();
      if (cand.length < 3) continue;
      const cNorm = normalizarTextoBusca(cand);
      if (RE_LINHA_SAUDACAO_RUIDO.test(cand)) continue;
      if (/^(?:desconto|entrada|restante|saldo|total|valor|pix|cartao|boleto|dinheiro|parceria|capim)$/.test(cNorm)) {
        continue;
      }

      // Quantidade inicial ("8 lentes superiores", "2 sessões de clareamento")
      let quantidade = 1;
      let restoNome = cand;
      const mQtdDig = cand.match(/^(\d{1,2})\s+(?:unidades?\s+de\s+|elementos?\s+de\s+|sess[oõ]es?\s+de\s+|x\s+)?(.+)/i);
      if (mQtdDig) {
        const q = Number(mQtdDig[1]);
        if (q >= 1 && q <= 32 && !/^(?:mil|reais?|%|por\s+cento|formas?|op[cç][oõ]es|propostas?)/i.test(mQtdDig[2])) {
          quantidade = q;
          restoNome = mQtdDig[2].trim();
        }
      } else {
        const mQtdExt = cand.match(/^(duas|dois|tr[eê]s|quatro|cinco|seis|sete|oito|nove|dez)\s+(.+)/i);
        if (mQtdExt && !/^(?:mil|reais?|por\s+cento|vezes|parcelas?|formas?|op[cç][oõ]es|propostas?)/i.test(mQtdExt[2])) {
          const q = parseNumeroExtensoPtBr(mQtdExt[1])?.valor;
          if (q && q >= 1 && q <= 32) {
            quantidade = Math.round(q);
            restoNome = mQtdExt[2].trim();
          }
        }
      }

      // Extrai valor unitário ou total do procedimento
      let valorUnitarioCentavos = 0;
      let valorTotalItemCentavos = 0;
      let origemValor: ItemInterpretadoInteligente['origemValor'] = 'pendente_confirmacao';

      const mCada = restoNome.match(/(.+?)\s+(?:a|por|de)\s+(.+?)\s+(?:cada|unit[aá]rio|por\s+elemento|por\s+dente)$/i);
      if (mCada) {
        restoNome = mCada[1].trim();
        const vUnit = extrairValorCentavosDaFrase(mCada[2]);
        if (vUnit && vUnit.centavos > 0) {
          valorUnitarioCentavos = vUnit.centavos;
          valorTotalItemCentavos = vUnit.centavos * quantidade;
          origemValor = 'informado';
        }
      } else {
        const mPor = restoNome.match(/(.+?)\s+(?:\b(?:por|de|no\s+valor\s+de|valor\s+de)\b|r\$|:|-|–)\s*(.+)$/i);
        if (mPor && mPor[1].trim().length >= 3) {
          const vTot = extrairValorCentavosDaFrase(mPor[2]);
          if (vTot && vTot.centavos > 0) {
            restoNome = mPor[1].trim();
            valorTotalItemCentavos = vTot.centavos;
            valorUnitarioCentavos = Math.round(vTot.centavos / quantidade);
            origemValor = 'informado';
          }
        }
        if (origemValor === 'pendente_confirmacao') {
          // Valor colado no final sem preposição: "Lentes superiores 5432", "Clareamento dental 997", "Clareamento seiscentos reais"
          const mFim = restoNome.match(
            /^(.+?)\s+((?:r\$\s*)?(?:\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:,\d{1,2})?)\s*(?:mil|k|reais?)?|(?:(?:um|uma|dois|duas|tr[eê]s|quatro|cinco|seis|sete|oito|nove|dez)\s+)?mil(?:\s+e\s+[a-z\s]+)?(?:\s+reais?)?|(?:cem|cento|duzentos|trezentos|quatrocentos|quinhentos|seiscentos|setecentos|oitocentos|novecentos)(?:\s+e\s+[a-z\s]+)?(?:\s+reais?)?)$/i
          );
          if (mFim && mFim[1].trim().length >= 3) {
            const vFim = extrairValorCentavosDaFrase(mFim[2]);
            if (vFim && vFim.centavos > 0) {
              restoNome = mFim[1].trim();
              valorTotalItemCentavos = vFim.centavos;
              valorUnitarioCentavos = Math.round(vFim.centavos / quantidade);
              origemValor = 'informado';
            }
          }
        }
      }

      restoNome = restoNome.replace(/\s+(?:de|por|com|no|na|em|a|r\$|:|-|–)$/i, '').trim();
      if (restoNome.length < 3) {
        trechosNaoCompreendidos.push(cand);
        continue;
      }

      const candidatos = buscarCandidatosNoCatalogo(restoNome, catalogo);
      const melhor = candidatos[0] || null;
      const multiplosCandidatos = candidatos.length > 1 && candidatos[1].score >= melhor.score - 15;

      let nomeFinal = restoNome.charAt(0).toUpperCase() + restoNome.slice(1);
      let catalogoId: string | null = null;
      let catalogoNome: string | null = null;
      let precoCatalogoCentavos: number | null = null;
      let divergenciaPreco = false;

      if (melhor) {
        nomeFinal = melhor.nome;
        catalogoId = melhor.id;
        catalogoNome = melhor.nome;
        precoCatalogoCentavos = melhor.precoCentavos;

        if (origemValor === 'pendente_confirmacao' && melhor.precoCentavos > 0) {
          valorUnitarioCentavos = melhor.precoCentavos;
          valorTotalItemCentavos = melhor.precoCentavos * quantidade;
          origemValor = 'catalogo';
        } else if (
          origemValor === 'informado' &&
          melhor.precoCentavos > 0 &&
          valorUnitarioCentavos !== melhor.precoCentavos &&
          valorTotalItemCentavos !== melhor.precoCentavos
        ) {
          divergenciaPreco = true;
          alertas.push({
            id: gerarIdEstavel('alerta_cat_preco'),
            tipo: 'divergencia_catalogo',
            severidade: 'info',
            titulo: `Valor negociado difere do catálogo em "${melhor.nome}"`,
            detalhe: `Catálogo: ${formatarCentavos(melhor.precoCentavos)} • Negociado mantido: ${formatarCentavos(valorUnitarioCentavos)}.`,
          });
        }

        if (multiplosCandidatos) {
          alertas.push({
            id: gerarIdEstavel('alerta_cat_multi'),
            tipo: 'ambiguidade',
            severidade: 'alerta',
            titulo: `Múltiplos procedimentos compatíveis para "${restoNome}"`,
            detalhe: `Encontramos ${candidatos.length} procedimentos semelhantes no catálogo. Selecione o desejado na prévia.`,
            perguntaConfirmacao: `Qual procedimento do catálogo corresponde a "${restoNome}"?`,
          });
        }
      }

      if (valorTotalItemCentavos <= 0 && origemValor === 'pendente_confirmacao') {
        trechosNaoCompreendidos.push(`Procedimento sem valor identificado: "${nomeFinal}"`);
        continue;
      }

      itens.push({
        id: gerarIdEstavel('item_int'),
        nome: nomeFinal,
        quantidade,
        valorUnitarioCentavos,
        valorUnitario: centavosParaReais(valorUnitarioCentavos),
        valorTotalCentavos: valorUnitarioCentavos * quantidade,
        procedimentoCatalogoId: catalogoId,
        procedimentoCatalogoNome: catalogoNome,
        precoCatalogoCentavos,
        divergenciaPrecoCatalogo: divergenciaPreco,
        candidatosCatalogo: candidatos.length > 0 ? candidatos : undefined,
        origemValor,
      });
    }
  }

  return itens;
}

interface EstruturaDocumentoSeparada {
  linhasProcedimentos: string[];
  blocosComerciaisBrutos: string[];
  propostasSolicitadas: number | null;
  temMarcadorPropostaAlternativa: boolean;
  observacoes: string | null;
}

/**
 * Estágio 3: Separa o documento completo em Procedimentos, Seção Comercial (blocos de propostas
 * ou formas) e Observações — tratando quebras de linha, cabeçalhos "3 formas de pagamento:",
 * 1ª opção sem prefixo seguida de "Segunda opção:", listas numeradas e texto corrido!
 */
function separarEstruturaDoDocumento(
  textoLimpo: string,
  modo: ModoOrcamentoInteligente
): EstruturaDocumentoSeparada {
  let observacoes: string | null = null;
  const mObs = textoLimpo.match(/\b(?:observa[cç][aã]o|observa[cç][oõ]es|obs\.?)\s*[:\-]\s*(.+)$/is);
  const textoSemObs = mObs ? textoLimpo.slice(0, mObs.index).trim() : textoLimpo;
  if (mObs && mObs[1]) observacoes = mObs[1].trim();

  const linhas = textoSemObs.split('\n').map((l) => l.trim()).filter(Boolean);
  const linhasProcedimentos: string[] = [];
  const linhasComerciais: string[] = [];
  let propostasSolicitadas: number | null = null;
  let emSecaoComercial = modo !== 'completo';

  for (const linha of linhas) {
    // 1. Detecta cabeçalho explícito ("3 formas de pagamento:", "5 opções:", "Duas propostas:")
    const cab = extrairContagemCabecalho(linha);
    if (cab) {
      propostasSolicitadas = cab.quantidade;
      emSecaoComercial = true;
      if (cab.restoLinha) linhasComerciais.push(cab.restoLinha);
      continue;
    }

    // 2. Se ainda estamos na parte de procedimentos (modo completo), verifica se a linha é mista ou comercial
    if (!emSecaoComercial) {
      if (RE_LINHA_SAUDACAO_RUIDO.test(linha)) {
        if (/\b(?:pagamento|condi[cç][oõ]es|formas)\b/i.test(linha)) {
          emSecaoComercial = true;
        }
        continue;
      }

      if (RE_MARCADOR_PROPOSTA_INICIO.test(linha)) {
        emSecaoComercial = true;
        linhasComerciais.push(linha);
        continue;
      }

      // Verifica se uma ÚNICA linha contém procedimentos + pagamento juntos
      // Ex.: "Lentes superiores por 5 mil, 2 mil de entrada no PIX e o restante em 4x no cartão."
      // Ex.: "Lentes superiores por 5.500. Primeira opção: 5 mil no PIX. Segunda opção: ..."
      const idxSplitInline = encontrarPontoCorteComercialNaLinha(linha);
      if (idxSplitInline === 0) {
        emSecaoComercial = true;
        linhasComerciais.push(linha);
        continue;
      } else if (idxSplitInline > 0) {
        const parteProc = linha.slice(0, idxSplitInline).trim().replace(/[,.;:-]+$/, '').trim();
        const partePag = linha.slice(idxSplitInline).trim();
        if (parteProc) linhasProcedimentos.push(parteProc);
        if (partePag) {
          const cabInline = extrairContagemCabecalho(partePag);
          if (cabInline) {
            propostasSolicitadas = cabInline.quantidade;
            if (cabInline.restoLinha) linhasComerciais.push(cabInline.restoLinha);
          } else {
            linhasComerciais.push(partePag);
          }
        }
        emSecaoComercial = true;
        continue;
      }

      linhasProcedimentos.push(linha);
    } else {
      linhasComerciais.push(linha);
    }
  }

  // Agora divide `linhasComerciais` em blocos candidatos de propostas!
  const { blocos, temMarcadorAlternativa } = dividirSecaoComercialEmBlocos(linhasComerciais);

  return {
    linhasProcedimentos,
    blocosComerciaisBrutos: blocos,
    propostasSolicitadas,
    temMarcadorPropostaAlternativa: temMarcadorAlternativa,
    observacoes,
  };
}

function encontrarPontoCorteComercialNaLinha(linha: string): number {
  const normL = normalizarTextoBusca(linha);
  // Se a linha inteira já é puramente comercial (sem nomes de procedimentos), corta em 0!
  const temPalavraProcedimento = /\b(?:lente|lentes|faceta|clareamento|gengivoplastia|canal|implante|limpeza|profilaxia|restauracao|extracao|avaliacao|placa|protocolo|coroa|botox|tratamento)\b/.test(
    normL
  );
  if (!temPalavraProcedimento && linhaEhComercial(linha)) {
    return 0;
  }

  const mCabInline = linha.match(
    /(?:^|[.;,]\s*)(?:\d{1,2}|duas|tr[eê]s|quatro|cinco|seis)\s+(?:formas?\s+de\s+pagamento|op[cç][oõ]es(?:\s+de\s+pagamento)?|propostas?)\s*[:\-–]?/i
  );
  if (mCabInline && mCabInline.index != null) {
    return mCabInline.index + (/^[.,;]/.test(mCabInline[0]) ? 1 : 0);
  }

  const mCut = linha.match(
    /(?:^|[\s,.;:])(?:primeira\s+op[cç][aã]o|op[cç][aã]o\s+1|proposta\s+1|pagamento\b|pagando\b|forma\s+de\s+pagamento|com\s+entrada|entrada\s+de|sendo\s+\d|sendo\s+mil|sendo\s+dois|à\s+vista|a\s+vista|no\s+pix|no\s+cart[aã]o|tudo\s+por\s+parceria|metade\s+agora|\d+\s*(?:mil|reais)?\s+de\s+entrada|(?:um|uma|dois|duas|tr[eê]s|quatro|cinco|mil)\s+(?:mil\s+)?(?:e\s+\w+\s+)?de\s+entrada)/i
  );
  if (mCut && mCut.index != null) {
    let idx = mCut.index;
    if (/^[\s,.;:]/.test(mCut[0])) idx += 1;
    if (idx > 0) {
      const antes = linha.slice(0, idx);
      const mVirg = antes.match(/([,.;]\s+)(?:(?:dois|duas|tr[eê]s|quatro|cinco|mil|\d[\d.,]*)\s*(?:mil|reais?)?\s+(?:de\s+)?)?$/i);
      if (mVirg && mVirg.index != null) {
        return mVirg.index + mVirg[1].length;
      }
    }
    return idx;
  }
  return -1;
}

function dividirSecaoComercialEmBlocos(linhasComerciais: string[]): {
  blocos: string[];
  temMarcadorAlternativa: boolean;
} {
  if (linhasComerciais.length === 0) return { blocos: [], temMarcadorAlternativa: false };

  const textoUnido = linhasComerciais.join('\n').trim();

  // 1. Procura marcadores explícitos de proposta/opção em qualquer posição (inclusive quando a 1ª opção NÃO tem marcador!)
  // Ex.: "À vista com 10% de desconto.\nSegunda opção: ...\nTerceira opção: ..."
  const reMarcadorGlobal =
    /(?:^|\n|[.;]\s*)(?:[-*•]\s*)?(?:(?:primeira|segunda|terceira|quarta|quinta|sexta|1[ªa°]?|2[ªa°]?|3[ªa°]?|4[ªa°]?|5[ªa°]?|6[ªa°]?)\s+(?:op[cç][aã]o|proposta|forma)|(?:op[cç][aã]o|proposta)\s+(?:1|2|3|4|5|6|um|uma|dois|duas|tr[eê]s|quatro|cinco)|^\s*[1-6]\s*[\)\-])\s*[:\-–]?\s*/gim;

  const matches = [...textoUnido.matchAll(reMarcadorGlobal)];
  if (matches.length >= 1) {
    const blocos: string[] = [];
    const primeiroStart = matches[0].index ?? 0;
    // Se existe conteúdo comercial ANTES do primeiro marcador ("À vista com 10% de desconto." antes de "Segunda opção:"),
    // esse trecho é a Proposta 1!
    const prefixoAntesDoPrimeiro = textoUnido.slice(0, primeiroStart).trim().replace(/[.;]+$/, '').trim();
    if (prefixoAntesDoPrimeiro && linhaEhComercial(prefixoAntesDoPrimeiro)) {
      blocos.push(prefixoAntesDoPrimeiro);
    }

    for (let i = 0; i < matches.length; i++) {
      const start = (matches[i].index ?? 0) + matches[i][0].length;
      const end = i + 1 < matches.length ? (matches[i + 1].index ?? textoUnido.length) : textoUnido.length;
      const bloco = textoUnido.slice(start, end).trim().replace(/[.;]+$/, '').trim();
      if (bloco) blocos.push(bloco);
    }

    if (blocos.length >= 2) {
      return { blocos, temMarcadorAlternativa: true };
    }
  }

  // 2. Separador explícito de alternativas na mesma frase ("ou então", "ou parcelado", "ou 10x", "ou em 10x")
  const splitOu = textoUnido
    .split(/\s+(?:ou\s+ent[aã]o|ou\s+como\s+(?:segunda|outra)\s+op[cç][aã]o|\bou\s+(?=(?:\d{1,2}\s*x\b|em\s+\d|parcelado|valor\s+integral|no\s+cart[aã]o|no\s+boleto|no\s+pix|com\s+entrada|à\s+vista|a\s+vista)))\s*[:,-]?\s*/i)
    .map((s) => s.trim().replace(/[.;]+$/, '').trim())
    .filter(Boolean);
  if (splitOu.length >= 2) {
    return { blocos: splitOu, temMarcadorAlternativa: true };
  }

  // 3. Múltiplas linhas comerciais separadas por quebra de linha ou bullets (- / *)
  if (linhasComerciais.length >= 2) {
    const limpas = linhasComerciais
      .map((l) => l.replace(/^[-*•]\s*/, '').replace(/^\d{1,2}\s*[\)\.]\s+/, '').replace(/[.;]+$/, '').trim())
      .filter((l) => l && !RE_LINHA_SAUDACAO_RUIDO.test(l));
    if (limpas.length >= 2) {
      // Verifica se cada linha parece uma proposta independente ou se são formas combinadas
      const temIndicioAlternativaPorLinha = limpas.some((l) =>
        /\b(?:a\s+vista|valor\s+integral|desconto|total\s+no\s+cartao|restante\s+em)\b/i.test(normalizarTextoBusca(l))
      );
      return { blocos: limpas, temMarcadorAlternativa: temIndicioAlternativaPorLinha };
    }
  }

  return { blocos: [textoUnido], temMarcadorAlternativa: false };
}

/**
 * Seção 3: Decide matematicamente e semanticamente se múltiplos blocos comerciais são
 * PROPOSTAS ALTERNATIVAS, FORMAS COMBINADAS EM 1 PROPOSTA ou AMBÍGUOS (perguntando ao usuário).
 */
function classificarPropostasVsFormas(params: {
  blocos: string[];
  valorBaseCentavos: number;
  propostasSolicitadas: number | null;
  temMarcadorAlternativa: boolean;
  preferencia?: PreferenciaInterpretacaoMultiplos;
}): {
  modo: 'propostas_alternativas' | 'formas_combinadas' | 'ambiguo';
} {
  const { blocos, valorBaseCentavos, temMarcadorAlternativa, preferencia } = params;
  if (blocos.length <= 1) return { modo: 'propostas_alternativas' };

  if (preferencia === 'propostas_alternativas') return { modo: 'propostas_alternativas' };
  if (preferencia === 'formas_combinadas') return { modo: 'formas_combinadas' };

  // 1. Se tem marcadores explícitos de alternativa ("Segunda opção", "à vista", "valor integral", "ou em"), são PROPOSTAS ALTERNATIVAS!
  if (temMarcadorAlternativa) {
    return { modo: 'propostas_alternativas' };
  }

  // 2. Verifica se os blocos são parcelas/partes somáveis de uma única proposta:
  //    Ex.: "R$ 2.000 no PIX", "R$ 1.000 em dinheiro", "R$ 3.429 no cartão" -> soma == 6.429!
  const valoresPorBloco = blocos.map((b) => extrairValorCentavosDaFrase(b)?.centavos ?? null);
  const todosTemValor = valoresPorBloco.every((v) => v != null && v > 0);
  const algumTemRestante = blocos.some((b) => /\b(?:restante|resto|saldo|diferenca)\b/i.test(normalizarTextoBusca(b)));

  if (algumTemRestante) {
    // Se cada bloco por si só tem entrada + restante (ex.: duas opções com entrada+restante), são propostas alternativas;
    // se um bloco é só "restante em 4x no cartão", são formas combinadas!
    const blocosComEntradaERestante = blocos.filter(
      (b) => /\bentrada\b/i.test(normalizarTextoBusca(b)) && /\b(?:restante|saldo)\b/i.test(normalizarTextoBusca(b))
    ).length;
    if (blocosComEntradaERestante >= 1) return { modo: 'propostas_alternativas' };
    return { modo: 'formas_combinadas' };
  }

  if (todosTemValor && valorBaseCentavos > 0) {
    const soma = (valoresPorBloco as number[]).reduce((acc, v) => acc + v, 0);
    if (Math.abs(soma - valorBaseCentavos) <= 100) {
      // A soma exata dos blocos bate com o total do orçamento -> claramente FORMAS COMBINADAS em 1 proposta!
      return { modo: 'formas_combinadas' };
    }
  }

  // 3. Se nenhum bloco tem valor (ex.: "3 formas de pagamento:\nPIX\nDinheiro\nCartão") e não houve marcador de alternativa -> AMBÍGUO!
  const nenhumTemValor = valoresPorBloco.every((v) => v == null);
  if (nenhumTemValor && blocos.length >= 2) {
    return { modo: 'ambiguo' };
  }

  return { modo: 'propostas_alternativas' };
}

// ============================================================================
// 8. INTERPRETAÇÃO DETERMINÍSTICA DE UMA PROPOSTA INDIVIDUAL (ESTÁGIO 4)
// ============================================================================

function montarPropostaCanonica(params: {
  indiceProposta: number;
  valorBaseCentavos: number;
  descontoCentavos: number;
  acrescimoCentavos: number;
  formas: FormaPagamentoComposicao[];
}): PropostaComercialCanonica {
  const valorBase = Math.max(0, Math.round(params.valorBaseCentavos));
  const desconto = Math.max(0, Math.min(valorBase, Math.round(params.descontoCentavos)));
  const acrescimo = Math.max(0, Math.round(params.acrescimoCentavos));
  const valorFinal = Math.max(0, valorBase - desconto + acrescimo);

  const bruta: PropostaComercialCanonica = {
    id: gerarIdEstavel('prop'),
    titulo: `Opção ${params.indiceProposta + 1}`,
    valorBaseCentavos: valorBase,
    valorBase: centavosParaReais(valorBase),
    descontoCentavos: desconto,
    desconto: centavosParaReais(desconto),
    acrescimoCentavos: acrescimo,
    acrescimo: centavosParaReais(acrescimo),
    valorFinalCentavos: valorFinal,
    valorFinal: centavosParaReais(valorFinal),
    formas: params.formas,
    padrao: params.indiceProposta === 0,
    recomendada: params.indiceProposta === 0,
    formaSaldoId:
      params.formas.find((f) => f.modoValor === 'automatico')?.id ||
      params.formas[params.formas.length - 1]?.id ||
      null,
    regraDistribuicaoAutomatica: 'ultimo_automatico',
  };

  const recalculada = recalcularPropostaComercial(bruta);
  const comUltimaAjustada: PropostaComercialCanonica = {
    ...recalculada,
    formas: recalculada.formas.map((f) => aplicarAjusteCentavosUltimaParcela(f)),
  };
  comUltimaAjustada.titulo = gerarTituloAutomaticoProposta(comUltimaAjustada, params.indiceProposta);
  return comUltimaAjustada;
}

function segmentarClausulasPagamento(texto: string): string[] {
  const protegido = texto
    .replace(
      /\b(mil|cem|cento|duzentos|trezentos|quatrocentos|quinhentos|seiscentos|setecentos|oitocentos|novecentos|vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa|um|uma|dois|duas|tres|três|quatro|cinco|seis|sete|oito|nove|dez|\d+)\s+e\s+(?=(?:mei[oa]|cem|cento|duzentos|trezentos|quatrocentos|quinhentos|seiscentos|setecentos|oitocentos|novecentos|vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa|um|uma|dois|duas|tres|três|quatro|cinco|seis|sete|oito|nove|\d{2,3})\b)/gi,
      '$1 __E_NUM__ '
    )
    .replace(/(?:,\s*|\s+)(mas\s+(?:recebeu|pagou|quitou))/gi, ' __PARCIAL__ $1');

  const partes = protegido
    .split(
      /\s*(?:\n|;\s*|\+\s*|\be\s+(?=(?:o\s+)?(?:restante|resto|saldo|diferen[cç]a|divide|dividir|dividido|mais\s|entrada|pix|cart[aã]o|boleto|dinheiro|parceria|capim|\d|r\$|um\b|uma\b|dois\b|duas\b|tr[eê]s\b|quatro\b|cinco\b|seis\b|sete\b|oito\b|nove\b|dez\b|mil\b|quinhentos\b))|,\s+(?=(?:o\s+)?(?:restante|resto|saldo|entrada|sinal|pix|cart[aã]o|boleto|dinheiro|parceria|capim|\d|r\$|mil\b|dois\b|tr[eê]s\b|quatro\b|cinco\b|seis\b|sete\b|oito\b|nove\b|dez\b|quinhentos\b|quarenta\b|trinta\b|vinte\b|cinquenta\b|com\s+\d|com\s+mil\b|com\s+entrada|mais\s)))\s*/i
    )
    .map((p) => p.replace(/__E_NUM__/g, 'e').replace(/__PARCIAL__/g, ', ').trim())
    .filter(Boolean);

  const consolidados: string[] = [];
  for (const parte of partes) {
    const pNorm = normalizarTextoBusca(parte);
    const ehApenasModificador =
      consolidados.length > 0 &&
      /^(?:comecando|a\s+partir|todo\s+dia|a\s+cada|de\s+\d+\s+em|de\s+quinze|mensal|mensais|sem\s+juros|entrada\s+(?:ja\s+pag|ainda\s+pendente|pendente)|ja\s+pag[ao]|ainda\s+pendente|mas\s+recebeu|recebeu\s+apenas)/.test(
        pNorm
      ) &&
      !/\b(?:restante|saldo|cartao|boleto|dinheiro|parceria|capim)\b/.test(pNorm);

    if (ehApenasModificador) {
      consolidados[consolidados.length - 1] = `${consolidados[consolidados.length - 1]}, ${parte}`;
    } else {
      consolidados.push(parte);
    }
  }

  return consolidados;
}

interface ResultadoParseProposta {
  proposta: PropostaComercialCanonica;
  alertas: AlertaInterpretacaoInteligente[];
}

function interpretarBlocoProposta(params: {
  textoBloco: string;
  indiceProposta: number;
  valorBaseCentavos: number;
  hojeIso: string;
  origemEntrada: 'texto' | 'audio';
  resolverContaPadrao?: ContaPadraoResolver;
  permitirAlterarTotalPorTexto: boolean;
}): ResultadoParseProposta {
  const { textoBloco, indiceProposta, hojeIso, resolverContaPadrao } = params;
  const alertas: AlertaInterpretacaoInteligente[] = [];
  const norm = normalizarTextoBusca(textoBloco);

  let descontoCentavos = 0;
  let acrescimoCentavos = 0;
  let valorBase = Math.max(0, Math.round(params.valorBaseCentavos));
  let valorTotalInformadoCentavos: number | null = null;

  // 1. Se o bloco declara "valor integral" explicitamente, usa exatamente o valorBase sem desconto!
  const ehValorIntegral = /\bvalor\s+integral\b/.test(norm);

  if (!ehValorIntegral) {
    const mTotalTrat = textoBloco.match(
      /(?:tratamento|or[cç]amento|total|valor(?:\s+total)?|plano)\s+(?:de\s+|em\s+|por\s+|no\s+valor\s+de\s+)?([^,.;]+?)(?=,|\.|;|com\b|sendo\b|entrada\b|no\s+pix|em\s+\d|parcela|$)/i
    );
    if (mTotalTrat && mTotalTrat[1]) {
      const val = extrairValorCentavosDaFrase(mTotalTrat[1]);
      if (val && val.centavos > 0) {
        valorTotalInformadoCentavos = val.centavos;
        if (val.shorthandMil) {
          alertas.push({
            id: gerarIdEstavel('alerta_shorthand'),
            tipo: 'ambiguidade',
            severidade: 'alerta',
            titulo: `Valor informal interpretado como ${formatarCentavos(val.centavos)}`,
            detalhe: `A expressão "${val.raw}" foi interpretada como ${formatarCentavos(val.centavos)} pelo contexto.`,
            perguntaConfirmacao: `Confirma o valor total de ${formatarCentavos(val.centavos)}?`,
          });
        }
      }
    }

    if (valorTotalInformadoCentavos == null && params.permitirAlterarTotalPorTexto) {
      const inicioClausula = textoBloco.split(/,|;|\bcom\b|\bsendo\b/i)[0] || '';
      if (
        inicioClausula &&
        !/\b(?:entrada|sinal|desconto|restante|saldo|parcela|vezes|pix|dinheiro|cartao|boleto)\b/i.test(
          normalizarTextoBusca(inicioClausula)
        )
      ) {
        const valIni = extrairValorCentavosDaFrase(inicioClausula);
        if (valIni && valIni.centavos > 0) {
          valorTotalInformadoCentavos = valIni.centavos;
        }
      }
      // Caso "cinco mil à vista no PIX" onde "à vista no PIX" está na mesma cláusula inicial
      if (
        valorTotalInformadoCentavos == null &&
        /\ba\s+vista\b/i.test(normalizarTextoBusca(inicioClausula)) &&
        !/\b(?:entrada|desconto)\b/i.test(normalizarTextoBusca(inicioClausula))
      ) {
        const valAvista = extrairValorCentavosDaFrase(inicioClausula);
        if (valAvista && valAvista.centavos > 0) {
          valorTotalInformadoCentavos = valAvista.centavos;
        }
      }
    }
  }

  if (valorBase <= 0 && valorTotalInformadoCentavos && valorTotalInformadoCentavos > 0) {
    valorBase = valorTotalInformadoCentavos;
  } else if (
    params.permitirAlterarTotalPorTexto &&
    valorTotalInformadoCentavos &&
    valorTotalInformadoCentavos !== valorBase &&
    valorBase > 0
  ) {
    if (valorTotalInformadoCentavos < valorBase) {
      descontoCentavos = valorBase - valorTotalInformadoCentavos;
    } else {
      acrescimoCentavos = valorTotalInformadoCentavos - valorBase;
    }
  }

  // 2. Desconto explícito EXCLUSIVO desta proposta ("com 10% de desconto", "10% desconto", "desconto de quinhentos reais")
  let textoSemDesconto = textoBloco;
  const mDescPos = textoBloco.match(
    /(?:com\s+)?(?:desconto\s+(?:de\s+)?([^,.;]+?)(?=,|\.|;|\be\b|\bcom\b|\bno\b|\bem\b|$)|([^,.;]+?)\s+(?:de\s+)?desconto)/i
  );
  if (mDescPos) {
    const rawDesc = (mDescPos[1] || mDescPos[2] || '').trim();
    const percDesc = extrairPercentualDaFrase(rawDesc);
    if (percDesc != null && percDesc > 0 && valorBase > 0) {
      descontoCentavos = calcularValorCentavosPorPercentual(valorBase, percDesc);
      textoSemDesconto = textoBloco.replace(mDescPos[0], ' ').replace(/\s+/g, ' ').trim();
    } else {
      const valDesc = extrairValorCentavosDaFrase(rawDesc);
      if (valDesc && valDesc.centavos > 0) {
        descontoCentavos = Math.min(valorBase > 0 ? valorBase : valDesc.centavos, valDesc.centavos);
        textoSemDesconto = textoBloco.replace(mDescPos[0], ' ').replace(/\s+/g, ' ').trim();
      }
    }
  }

  const valorFinalAlvoCentavos = Math.max(0, valorBase - descontoCentavos + acrescimoCentavos);
  const freqGlobal = interpretarFrequenciaPtBr(textoBloco);
  const dataGlobal = interpretarDataPtBr(textoBloco, hojeIso);
  const semJuros = /\bsem\s+juros\b/.test(norm);

  // 3. Caso integralmente por Parceria
  const isTudoParceria =
    /\b(?:tudo|integral|integralmente|100%|cem\s+por\s+cento)\s+(?:por\s+|em\s+|via\s+)?parceria\b/.test(norm) ||
    (/\bparceria\b/.test(norm) && !/\b(?:pix|cartao|credito|boleto|dinheiro|capim)\b/.test(norm));

  if (isTudoParceria) {
    const formaParc = criarFormaPagamento({
      meio: 'parceria',
      finalidade: 'entrada',
      modoValor: 'automatico',
      valorCentavos: valorFinalAlvoCentavos,
      quantidadeParcelas: 1,
      situacao: /\b(?:cumprid[ao]|realizada|efetivada)\b/.test(norm)
        ? 'cumprido'
        : /\b(?:formalizad[ao])\b/.test(norm)
          ? 'formalizado'
          : 'aguardando_formalizacao',
      contaFinanceiraId: null,
      contaFinanceiraNome: null,
      observacoes: 'Compensação não monetária por parceria (sem entrada bancária).',
    });
    return {
      proposta: montarPropostaCanonica({
        indiceProposta,
        valorBaseCentavos: valorBase,
        descontoCentavos,
        acrescimoCentavos,
        formas: [formaParc],
      }),
      alertas,
    };
  }

  // 4. Caso "metade agora e metade depois"
  if (/\bmetade\s+agora\b.*\bmetade\s+depois\b/.test(norm)) {
    const meioDet = detectarMeioPagamentoNaFrase(textoBloco) || 'pix';
    const meioEntrada: MeioPagamentoCanonico = meioDet === 'pix_parcelado' ? 'pix' : meioDet;
    const meioSaldo: MeioPagamentoCanonico = meioEntrada === 'pix' ? 'pix_parcelado' : meioEntrada;
    const contaEnt = resolverContaPadrao?.(meioEntrada);
    const valEntrada = calcularValorCentavosPorPercentual(valorFinalAlvoCentavos, 50);
    const valSaldo = Math.max(0, valorFinalAlvoCentavos - valEntrada);
    const dataSaldo = dataGlobal?.dataIso || adicionarMesesCalendarioIso(hojeIso, 1);

    const f1 = criarFormaPagamento({
      meio: meioEntrada,
      finalidade: 'entrada',
      modoValor: 'manual',
      valorCentavos: valEntrada,
      situacao: /\b(?:pendente|a\s+vencer|nao\s+pagou)\b/.test(norm) ? 'a_vencer' : 'recebido',
      dataPrevista: hojeIso,
      dataRecebimento: /\b(?:pendente|a\s+vencer|nao\s+pagou)\b/.test(norm) ? null : hojeIso,
      contaFinanceiraId: meioEntrada === 'parceria' ? null : contaEnt?.id || null,
      contaFinanceiraNome: meioEntrada === 'parceria' ? null : contaEnt?.nome || null,
    });
    f1.percentualSobreProposta = 50;
    f1.modoCalculoEntrada = 'percentual';

    const f2 = criarFormaPagamento({
      meio: meioSaldo,
      finalidade: 'saldo',
      modoValor: 'automatico',
      valorCentavos: valSaldo,
      quantidadeParcelas: extrairQuantidadeParcelasDaFrase(textoBloco) || 1,
      frequencia: freqGlobal?.frequencia || 'mensal',
      intervaloDiasPersonalizado: freqGlobal?.intervaloDiasPersonalizado || null,
      dataPrevista: dataSaldo,
      diaVencimento: dataGlobal?.diaFixo || null,
      situacao: isMeioPagamentoDiretoClinica(meioSaldo) ? 'a_vencer' : undefined,
    });
    if (!dataGlobal) {
      alertas.push({
        id: gerarIdEstavel('alerta_data'),
        tipo: 'padrao_adotado',
        severidade: 'info',
        titulo: `Vencimento padrão aplicado (${formatarDataIsoParaBr(dataSaldo)})`,
        detalhe: 'A expressão "metade depois" não trouxe data exata; aplicamos 1 mês à frente (editável).',
      });
    }
    return {
      proposta: montarPropostaCanonica({
        indiceProposta,
        valorBaseCentavos: valorBase,
        descontoCentavos,
        acrescimoCentavos,
        formas: [f1, aplicarAjusteCentavosUltimaParcela(f2)],
      }),
      alertas,
    };
  }

  // 5. Segmentação das cláusulas de pagamento dentro desta proposta
  const segmentos = segmentarClausulasPagamento(textoSemDesconto);
  const formas: FormaPagamentoComposicao[] = [];
  let ultimoMeioDireto: MeioPagamentoCanonico | null = null;
  let dataEntradaIso: string | null = null;

  for (const segRaw of segmentos) {
    const seg = segRaw.trim();
    if (!seg) continue;
    const segNorm = normalizarTextoBusca(seg);

    const temIndicadorForma =
      /\b(?:entrada|sinal|restante|resto|saldo|divide|dividido|parcela|parcelas|vezes|\d+\s*x\b|pix|cartao|credito|debito|boleto|dinheiro|especie|parceria|capim|financiamento|a\s+vista|valor\s+integral)\b/.test(
        segNorm
      );
    if (!temIndicadorForma) continue;

    const isEntrada =
      /\b(?:entrada|sinal)\b/.test(segNorm) ||
      (formas.length === 0 && /\b(?:ja\s+pag[ao]|recebeu|pagou|agora)\b/.test(segNorm));
    const isSaldoResidual =
      /\b(?:restante|resto|saldo|diferenca|demais|o\s+que\s+sobrar|divide\s+o\s+saldo|dividir\s+o\s+saldo)\b/.test(segNorm);

    const qtdParcelas = extrairQuantidadeParcelasDaFrase(seg);
    let meio = detectarMeioPagamentoNaFrase(seg, qtdParcelas);
    const perc = extrairPercentualDaFrase(seg);

    // Recebimento parcial explícito: "entrada de dois mil, mas recebeu apenas mil"
    let valorEntradaParcialRecebidoCentavos: number | null = null;
    let trechoParaValor = seg;
    const mParcial = seg.match(
      /(.+?)(?:,\s*|\s+)(?:mas\s+|porem\s+|porém\s+|sendo\s+que\s+)?(?:recebeu|pagou|quitou)\s+(?:apenas\s+|so\s+|só\s+|somente\s+)?(.+)/i
    );
    if (mParcial && mParcial[1] && mParcial[2]) {
      trechoParaValor = mParcial[1];
      const vRec = extrairValorCentavosDaFrase(mParcial[2]);
      if (vRec && vRec.centavos > 0) valorEntradaParcialRecebidoCentavos = vRec.centavos;
    }

    // "4 parcelas de setecentos e cinquenta" (excluindo "de 15 em 15 dias")
    let valorExtraidoCentavos: number | null = null;
    const mParcDe = seg.match(
      /(?:\d{1,2}|[a-z]+)\s+(?:parcelas?|vezes|x)\s+(?:mensais\s+|quinzenais\s+|semanais\s+)?de\s+([^,.;]+)/i
    );
    if (
      mParcDe &&
      mParcDe[1] &&
      qtdParcelas &&
      qtdParcelas >= 1 &&
      !/\bem\s+\S+\s+dias?\b|\bdias?\b/i.test(normalizarTextoBusca(mParcDe[1]))
    ) {
      const valParcela = extrairValorCentavosDaFrase(mParcDe[1]);
      if (valParcela && valParcela.centavos > 0) {
        valorExtraidoCentavos = valParcela.centavos * qtdParcelas;
      }
    }

    if (valorExtraidoCentavos == null && perc != null && valorFinalAlvoCentavos > 0 && !/\ba\s+vista\b/.test(segNorm)) {
      valorExtraidoCentavos = calcularValorCentavosPorPercentual(valorFinalAlvoCentavos, perc);
    }

    if (valorExtraidoCentavos == null && !isSaldoResidual && !/\bvalor\s+integral\b/.test(segNorm)) {
      const semPrefixoTrat = trechoParaValor
        .replace(/^(?:tratamento|or[cç]amento|plano)\s+de\s+[^,.;]+?\s+(?:com\s+|sendo\s+)?/i, '')
        .replace(/\bde\s+(?:\d+|quinze|dez|vinte|trinta)\s+em\s+(?:\d+|quinze|dez|vinte|trinta)\s+dias?\b/gi, ' ')
        .replace(/\ba\s+cada\s+(?:\d+|[a-z]+)\s+dias?\b/gi, ' ')
        .replace(/\b(?:comecando|começando|a\s+partir\s+do?)\s+dia\s+[^,.;]+/gi, ' ');
      const val = extrairValorCentavosDaFrase(semPrefixoTrat);
      if (val && val.centavos > 0) {
        // Se for proposta única "à vista" que já aplicou o total no valorBase/desconto, evita usar valor bruto pré-desconto
        if (!(/\ba\s+vista\b/.test(segNorm) && descontoCentavos > 0 && val.centavos === valorBase)) {
          valorExtraidoCentavos = val.centavos;
        }
        if (val.shorthandMil) {
          alertas.push({
            id: gerarIdEstavel('alerta_shorthand'),
            tipo: 'ambiguidade',
            severidade: 'alerta',
            titulo: `Valor informal interpretado como ${formatarCentavos(val.centavos)}`,
            detalhe: `A expressão "${val.raw}" foi interpretada como ${formatarCentavos(val.centavos)}.`,
            perguntaConfirmacao: `Confirma ${formatarCentavos(val.centavos)} neste pagamento?`,
          });
        }
      }
    }

    if (!meio) {
      if (qtdParcelas && qtdParcelas > 1) {
        if (ultimoMeioDireto === 'pix' || /\bmensais\b|\bparcelas?\b/.test(segNorm)) {
          meio = 'pix_parcelado';
        } else {
          meio = 'cartao_credito';
        }
      } else {
        meio = 'pix';
      }
    }
    if (meio === 'pix' && qtdParcelas && qtdParcelas > 1) meio = 'pix_parcelado';
    if (meio === 'pix' || meio === 'dinheiro' || meio === 'pix_parcelado') ultimoMeioDireto = meio;

    const freqSeg = interpretarFrequenciaPtBr(seg) || (qtdParcelas && qtdParcelas > 1 ? freqGlobal : null);
    const dataSeg = interpretarDataPtBr(seg, hojeIso) || (qtdParcelas && qtdParcelas > 1 ? dataGlobal : null);

    const isPendenteExplicito = /\b(?:pendente|a\s+vencer|ainda\s+nao\s+pag|nao\s+pagou|vai\s+pagar|em\s+aberto)\b/.test(segNorm);
    const isQuitadoExplicito = /\b(?:ja\s+pag[ao]|quitad[ao]|recebid[ao]|pagou\s+agora)\b/.test(segNorm);

    let situacao: SituacaoPagamentoCanonico | undefined;
    let dataRecebimento: string | null = null;
    let valorRecebidoCentavos: number | undefined;

    if (meio === 'parceria') {
      situacao = /\bcumprid[ao]\b/.test(segNorm) ? 'cumprido' : 'aguardando_formalizacao';
    } else if (isEntrada && isMeioPagamentoDiretoClinica(meio)) {
      if (valorEntradaParcialRecebidoCentavos != null) {
        situacao = 'recebido_parcialmente';
        valorRecebidoCentavos = valorEntradaParcialRecebidoCentavos;
        dataRecebimento = hojeIso;
      } else if (isPendenteExplicito && !isQuitadoExplicito) {
        situacao = 'a_vencer';
        valorRecebidoCentavos = 0;
        dataRecebimento = null;
      } else {
        situacao = 'recebido';
        dataRecebimento = dataSeg?.dataIso || hojeIso;
      }
      dataEntradaIso = dataSeg?.dataIso || hojeIso;
    } else if (isMeioPagamentoDiretoClinica(meio)) {
      situacao = isQuitadoExplicito && !qtdParcelas ? 'recebido' : 'a_vencer';
      dataRecebimento = situacao === 'recebido' ? dataSeg?.dataIso || hojeIso : null;
    }

    const contaPadrao = meio === 'parceria' ? null : resolverContaPadrao?.(meio) || null;
    const jaAlocado = formas.reduce((acc, f) => acc + f.valorCentavos, 0);
    let valorFormaCentavos = valorExtraidoCentavos ?? Math.max(0, valorFinalAlvoCentavos - jaAlocado);
    if (isSaldoResidual && valorExtraidoCentavos == null) {
      valorFormaCentavos = Math.max(0, valorFinalAlvoCentavos - jaAlocado);
    }
    if (valorRecebidoCentavos != null && valorRecebidoCentavos >= valorFormaCentavos && valorFormaCentavos > 0) {
      situacao = 'recebido';
      valorRecebidoCentavos = valorFormaCentavos;
    }

    const modoValor: 'automatico' | 'manual' =
      isSaldoResidual || valorExtraidoCentavos == null ? 'automatico' : 'manual';

    const dataPrimeiraParcela =
      dataSeg?.dataIso ||
      (qtdParcelas && qtdParcelas > 1 ? adicionarMesesCalendarioIso(dataEntradaIso || hojeIso, 1) : hojeIso);

    if (qtdParcelas && qtdParcelas > 1 && !dataSeg && meio !== 'cartao_credito') {
      alertas.push({
        id: gerarIdEstavel('alerta_venc_padrao'),
        tipo: 'padrao_adotado',
        severidade: 'info',
        titulo: `1º vencimento padrão: ${formatarDataIsoParaBr(dataPrimeiraParcela)}`,
        detalhe: `Nenhuma data inicial foi informada para ${LABELS_MEIO_PAGAMENTO[meio]} (${qtdParcelas}×); adotamos 1 mês após hoje (editável).`,
      });
    }

    const forma = criarFormaPagamento({
      meio,
      finalidade: isEntrada ? 'entrada' : isSaldoResidual ? 'saldo' : formas.length > 0 ? 'complemento' : null,
      modoValor,
      valorCentavos: valorFormaCentavos,
      quantidadeParcelas: qtdParcelas || 1,
      frequencia: qtdParcelas && qtdParcelas > 1 ? freqSeg?.frequencia || 'mensal' : freqSeg?.frequencia || 'unico',
      intervaloDiasPersonalizado: freqSeg?.intervaloDiasPersonalizado || null,
      dataPrevista: dataPrimeiraParcela,
      diaVencimento: dataSeg?.diaFixo || null,
      dataEntradaReferenciaIso: dataEntradaIso,
      situacao,
      dataRecebimento,
      valorRecebidoCentavos,
      contaFinanceiraId: meio === 'parceria' ? null : contaPadrao?.id || null,
      contaFinanceiraNome: meio === 'parceria' ? null : contaPadrao?.nome || null,
      observacoes: semJuros && isMeioCartao(meio) ? 'Sem juros conforme negociação.' : null,
    });

    if (isEntrada && valorFinalAlvoCentavos > 0) {
      forma.percentualSobreProposta =
        perc != null ? perc : calcularPercentualPorValorCentavos(valorFormaCentavos, valorFinalAlvoCentavos);
      forma.modoCalculoEntrada = perc != null ? 'percentual' : 'valor_fixo';
    }

    formas.push(aplicarAjusteCentavosUltimaParcela(forma));
  }

  // Fallback seguro quando o bloco tinha apenas total/desconto/parcelas (ex.: "À vista com 10% de desconto.")
  if (formas.length === 0 && valorFinalAlvoCentavos > 0) {
    const qtd = extrairQuantidadeParcelasDaFrase(textoBloco) || 1;
    const meio = detectarMeioPagamentoNaFrase(textoBloco, qtd) || (qtd > 1 ? 'cartao_credito' : 'pix');
    const contaPadrao = meio === 'parceria' ? null : resolverContaPadrao?.(meio) || null;
    const fUnica = criarFormaPagamento({
      meio,
      finalidade: null,
      modoValor: 'automatico',
      valorCentavos: valorFinalAlvoCentavos,
      quantidadeParcelas: qtd,
      frequencia: qtd > 1 ? freqGlobal?.frequencia || 'mensal' : 'unico',
      intervaloDiasPersonalizado: freqGlobal?.intervaloDiasPersonalizado || null,
      dataPrevista: dataGlobal?.dataIso || hojeIso,
      diaVencimento: dataGlobal?.diaFixo || null,
      situacao: isMeioPagamentoDiretoClinica(meio) ? 'a_vencer' : undefined,
      contaFinanceiraId: meio === 'parceria' ? null : contaPadrao?.id || null,
      contaFinanceiraNome: meio === 'parceria' ? null : contaPadrao?.nome || null,
    });
    formas.push(aplicarAjusteCentavosUltimaParcela(fUnica));
  }

  const formasLimpas =
    formas.length > 1 ? formas.filter((f) => f.valorCentavos > 0 || f.modoValor === 'manual') : formas;

  return {
    proposta: montarPropostaCanonica({
      indiceProposta,
      valorBaseCentavos: valorBase > 0 ? valorBase : formasLimpas.reduce((s, f) => s + f.valorCentavos, 0),
      descontoCentavos,
      acrescimoCentavos,
      formas: formasLimpas,
    }),
    alertas,
  };
}

// ============================================================================
// 9. ESTÁGIO 5: EDIÇÃO INTELIGENTE DIRECIONADA (SEÇÃO 7)
// ============================================================================

export function detectarComandoAlteracaoIncremental(texto: string): boolean {
  const norm = normalizarTextoBusca(texto);
  return /\b(?:muda|mudar|altera|alterar|altere|troca|trocar|substitui|substituir|coloca|coloque|adiciona|adicione|acrescenta|acrescente|inclui|inclua|remove|remova|exclui|exclua|apaga|apague|da\s+mais|dar\s+mais|aplica\s+mais|marca\s+a\s+entrada|marcar\s+a\s+entrada|comeca\s+as\s+parcelas)\b/.test(
    norm
  );
}

function identificarIndicePropostaAlvo(texto: string, propostas: PropostaComercialCanonica[], fallbackId: string | null): number {
  const norm = normalizarTextoBusca(texto);
  const mOrd = norm.match(
    /\b(primeira|primeiro|segunda|segundo|terceira|terceiro|quarta|quarto|quinta|quinto|sexta|sexto|1a?|2a?|3a?|4a?|5a?)\s+(?:opcao|proposta)\b|\b(?:opcao|proposta)\s+(\d)\b/
  );
  if (mOrd) {
    const chave = (mOrd[1] || mOrd[2] || '').toLowerCase();
    const idx = ORDINAIS_INDICE[chave];
    if (idx != null && idx >= 0 && idx < propostas.length) return idx;
  }
  const idxFallback = propostas.findIndex((p) => p.id === fallbackId);
  if (idxFallback >= 0) return idxFallback;
  const idxPadrao = propostas.findIndex((p) => p.padrao);
  return idxPadrao >= 0 ? idxPadrao : 0;
}

function aplicarAlteracaoIncremental(params: {
  texto: string;
  propostasAtuais: PropostaComercialCanonica[];
  propostaAtivaId: string | null;
  itensAtuais: Array<{ nome: string; quantidade: number; valor: number }>;
  procedimentosCatalogo: ProcedimentoCatalogoRef[];
  hojeIso: string;
  valorReferenciaCentavos: number;
  resolverContaPadrao?: ContaPadraoResolver;
}): {
  propostas: PropostaComercialCanonica[];
  propostaPadraoId: string | null;
  itensAtualizados: ItemInterpretadoInteligente[] | null;
  novoSubtotalCentavos: number;
  comparativo: ComparativoAlteracaoInteligente[];
  alertas: AlertaInterpretacaoInteligente[];
} {
  const { texto, propostasAtuais, hojeIso, resolverContaPadrao } = params;
  const norm = normalizarTextoBusca(texto);
  const comparativo: ComparativoAlteracaoInteligente[] = [];
  const alertas: AlertaInterpretacaoInteligente[] = [];
  let itensAtualizados: ItemInterpretadoInteligente[] | null = null;
  let novoSubtotalCentavos = params.valorReferenciaCentavos;

  const propostasClonadas: PropostaComercialCanonica[] = JSON.parse(JSON.stringify(propostasAtuais));

  // A. "Acrescente clareamento por R$ 950" (mantendo demais procedimentos e condições!)
  if (/\b(?:acrescenta|acrescente|adiciona|adicione|inclui|inclua)\b/.test(norm) && !/\b(?:opcao|proposta)\b/.test(norm)) {
    const trechoNovoItem = texto.replace(/^.*?\b(?:acrescenta|acrescente|adiciona|adicione|inclui|inclua)\s+/i, '').replace(/,?\s*mantenha.*$/i, '').trim();
    const novosItens = extrairProcedimentosDeLinhas([trechoNovoItem], params.procedimentosCatalogo, alertas, []);
    if (novosItens.length > 0) {
      const existentes: ItemInterpretadoInteligente[] = (params.itensAtuais || []).map((it) => ({
        id: gerarIdEstavel('item_exist'),
        nome: it.nome,
        quantidade: it.quantidade,
        valorUnitarioCentavos: reaisParaCentavos(it.valor),
        valorUnitario: it.valor,
        valorTotalCentavos: reaisParaCentavos(it.valor) * it.quantidade,
        origemValor: 'informado',
      }));
      itensAtualizados = [...existentes, ...novosItens];
      novoSubtotalCentavos = itensAtualizados.reduce((s, i) => s + i.valorTotalCentavos, 0);
      const adicionadosVal = novosItens.reduce((s, i) => s + i.valorTotalCentavos, 0);
      comparativo.push({
        campo: 'Procedimentos',
        antes: `${existentes.length} item(ns) (${formatarCentavos(params.valorReferenciaCentavos)})`,
        depois: `${itensAtualizados.length} itens (+ ${novosItens.map((i) => `${i.nome} ${formatarCentavos(i.valorTotalCentavos)}`).join(', ')} → Subtotal ${formatarCentavos(novoSubtotalCentavos)})`,
      });
      // Sincroniza o novo valor base em todas as propostas preservando descontos/meios!
      const sincronizadas = propostasClonadas.map((p, idx) => {
        const synced = sincronizarPropostaComValorOrcamento(p, novoSubtotalCentavos);
        synced.formas = synced.formas.map((f) => aplicarAjusteCentavosUltimaParcela(f));
        synced.titulo = gerarTituloAutomaticoProposta(synced, idx);
        return synced;
      });
      if (adicionadosVal > 0) {
        return {
          propostas: sincronizadas,
          propostaPadraoId: sincronizadas.find((p) => p.padrao)?.id || sincronizadas[0]?.id || null,
          itensAtualizados,
          novoSubtotalCentavos,
          comparativo,
          alertas,
        };
      }
    }
  }

  // B. "Remova a segunda opção" / "Exclua a terceira proposta"
  if (/\b(?:remove|remova|exclui|exclua|apaga|apague|retira|retire)\b/.test(norm) && /\b(?:opcao|proposta)\b/.test(norm)) {
    const idxRem = identificarIndicePropostaAlvo(texto, propostasClonadas, params.propostaAtivaId);
    if (propostasClonadas.length <= 1) {
      alertas.push({
        id: gerarIdEstavel('alerta_rem_unica'),
        tipo: 'erro_validacao',
        severidade: 'bloqueio',
        titulo: 'Não é possível remover a única proposta',
        detalhe: 'O orçamento precisa manter pelo menos 1 proposta válida.',
      });
    } else if (idxRem >= 0 && idxRem < propostasClonadas.length) {
      const removida = propostasClonadas[idxRem];
      propostasClonadas.splice(idxRem, 1);
      if (!propostasClonadas.some((p) => p.padrao) && propostasClonadas[0]) {
        propostasClonadas[0].padrao = true;
      }
      comparativo.push({
        campo: 'Propostas comerciais',
        antes: `${propostasAtuais.length} opções (incluindo "${removida.titulo}")`,
        depois: `${propostasClonadas.length} opção(ões) — removida Proposta ${idxRem + 1}`,
      });
      return {
        propostas: propostasClonadas,
        propostaPadraoId: propostasClonadas.find((p) => p.padrao)?.id || propostasClonadas[0]?.id || null,
        itensAtualizados: null,
        novoSubtotalCentavos,
        comparativo,
        alertas,
      };
    }
  }

  // C. "Adicione mais uma opção à vista com 15% de desconto" / "Coloca mais uma opção..."
  if (/\b(?:coloca|coloque|adiciona|adicione|cria|crie|inclui|inclua)\s+(?:mais\s+)?uma\s+(?:opcao|proposta)\b/.test(norm)) {
    const subTexto = texto.replace(/^.*?\b(?:op[cç][aã]o|proposta)\b\s*/i, '').trim() || 'à vista no PIX';
    const baseRef = propostasClonadas[0]?.valorBaseCentavos || params.valorReferenciaCentavos;
    const novaRes = interpretarBlocoProposta({
      textoBloco: subTexto,
      indiceProposta: propostasClonadas.length,
      valorBaseCentavos: baseRef,
      hojeIso,
      origemEntrada: 'texto',
      resolverContaPadrao,
      permitirAlterarTotalPorTexto: true,
    });
    novaRes.proposta.padrao = false;
    novaRes.proposta.recomendada = false;
    propostasClonadas.push(novaRes.proposta);
    comparativo.push({
      campo: 'Propostas comerciais',
      antes: `${propostasAtuais.length} opção(ões)`,
      depois: `${propostasClonadas.length} opções (+ ${novaRes.proposta.titulo}: ${formatarCentavos(novaRes.proposta.valorFinalCentavos)})`,
    });
    return {
      propostas: propostasClonadas,
      propostaPadraoId: propostasClonadas.find((p) => p.padrao)?.id || propostasClonadas[0]?.id || null,
      itensAtualizados: null,
      novoSubtotalCentavos,
      comparativo,
      alertas: [...alertas, ...novaRes.alertas],
    };
  }

  // D. Edição direcionada de UMA proposta específica (preservando todas as demais intactas!)
  const idxAlvo = identificarIndicePropostaAlvo(texto, propostasClonadas, params.propostaAtivaId);
  let alvo = propostasClonadas[idxAlvo];
  if (!alvo) {
    return { propostas: propostasClonadas, propostaPadraoId: null, itensAtualizados: null, novoSubtotalCentavos, comparativo, alertas };
  }
  const tagProp = propostasClonadas.length > 1 ? ` (Proposta ${idxAlvo + 1})` : '';

  const idxEntrada = alvo.formas.findIndex((f) => f.finalidade === 'entrada');
  const idxSaldo = alvo.formas.findIndex((f, i) => i !== idxEntrada && (f.modoValor === 'automatico' || f.finalidade === 'saldo'));
  const idxRestante = idxSaldo >= 0 ? idxSaldo : alvo.formas.length > 1 ? alvo.formas.length - 1 : 0;

  // 1. Desconto apenas da proposta alvo
  if (/\bdesconto\b/.test(norm)) {
    const descAntes = alvo.descontoCentavos;
    const isAdicional = /\bmais\b/.test(norm);
    const perc = extrairPercentualDaFrase(texto);
    const val = extrairValorCentavosDaFrase(texto);
    let novoDesc = descAntes;
    if (perc != null && perc > 0) {
      novoDesc = isAdicional
        ? descAntes + calcularValorCentavosPorPercentual(alvo.valorBaseCentavos, perc)
        : calcularValorCentavosPorPercentual(alvo.valorBaseCentavos, perc);
    } else if (val && val.centavos > 0) {
      novoDesc = isAdicional ? descAntes + val.centavos : val.centavos;
    }
    novoDesc = Math.min(alvo.valorBaseCentavos, Math.max(0, novoDesc));
    if (novoDesc !== descAntes) {
      alvo = aplicarDescontoOuAcrescimoProposta(alvo, { descontoCentavos: novoDesc });
      comparativo.push({
        campo: `Desconto${tagProp}`,
        antes: `${formatarCentavos(descAntes)} (Total ${formatarCentavos(propostasAtuais[idxAlvo].valorFinalCentavos)})`,
        depois: `${formatarCentavos(novoDesc)} (Total ${formatarCentavos(alvo.valorFinalCentavos)})`,
      });
    }
  }

  // 2. Valor/percentual da entrada (suporta comando composto com status na mesma frase!)
  const mEntradaValor = texto.match(/\bentrada(?:\s+da\s+(?:primeira|segunda|terceira|quarta|quinta)\s+(?:op[cç][aã]o|proposta))?\s+(?:para|pra|em|de)\s+([^,.;]+?)(?=\s+e\s+(?:marca|coloca|altera|troca|muda)|,|\.|;|$)/i);
  if (/\bentrada\b/.test(norm) && (mEntradaValor || /\b(?:muda|mudar|altera|alterar|altere|para|pra)\b/.test(norm))) {
    const trechoEntradaVal = mEntradaValor ? mEntradaValor[1] : texto;
    const perc = extrairPercentualDaFrase(trechoEntradaVal);
    const val = extrairValorCentavosDaFrase(trechoEntradaVal);
    const idxEnt = idxEntrada >= 0 ? idxEntrada : 0;
    const formaEntAntes = alvo.formas[idxEnt];
    if (formaEntAntes && (perc != null || (val && val.centavos > 0))) {
      if (perc != null) {
        const antesStr = `${formatarCentavos(formaEntAntes.valorCentavos)} (${formaEntAntes.percentualSobreProposta ?? calcularPercentualPorValorCentavos(formaEntAntes.valorCentavos, alvo.valorFinalCentavos)}%)`;
        alvo = aplicarPercentualNaFormaProposta(alvo, formaEntAntes.id, perc);
        const fDep = alvo.formas.find((f) => f.id === formaEntAntes.id);
        comparativo.push({
          campo: `Entrada${tagProp}`,
          antes: antesStr,
          depois: `${formatarCentavos(fDep?.valorCentavos || 0)} (${perc}%)`,
        });
      } else if (val && val.centavos > 0) {
        if (val.centavos > alvo.valorFinalCentavos) {
          alertas.push({
            id: gerarIdEstavel('alerta_ent_exc'),
            tipo: 'erro_validacao',
            severidade: 'bloqueio',
            titulo: 'Entrada excede o valor total da proposta',
            detalhe: `${formatarCentavos(val.centavos)} ultrapassa o total de ${formatarCentavos(alvo.valorFinalCentavos)}.`,
          });
        } else {
          const antesStr = formatarCentavos(formaEntAntes.valorCentavos);
          let novasFormas = alvo.formas.map((f, i) =>
            i === idxEnt
              ? {
                  ...f,
                  finalidade: 'entrada' as const,
                  modoValor: 'manual' as const,
                  modoCalculoEntrada: 'valor_fixo' as const,
                  valorCentavos: val.centavos,
                  valor: centavosParaReais(val.centavos),
                  valorRecebidoCentavos: f.situacao === 'recebido' ? val.centavos : f.valorRecebidoCentavos,
                  percentualSobreProposta: calcularPercentualPorValorCentavos(val.centavos, alvo.valorFinalCentavos),
                }
              : f
          );
          if (novasFormas.length === 1 && val.centavos < alvo.valorFinalCentavos) {
            const restante = alvo.valorFinalCentavos - val.centavos;
            novasFormas = [
              ...novasFormas,
              criarFormaPagamento({
                meio: 'pix_parcelado',
                finalidade: 'saldo',
                modoValor: 'automatico',
                valorCentavos: restante,
                quantidadeParcelas: 1,
                dataPrevista: adicionarMesesCalendarioIso(hojeIso, 1),
                situacao: 'a_vencer',
              }),
            ];
          }
          alvo = redistribuirSaldoAutomatico({ ...alvo, formas: novasFormas });
          comparativo.push({
            campo: `Valor da entrada${tagProp}`,
            antes: antesStr,
            depois: formatarCentavos(val.centavos),
          });
        }
      }
    }
  }

  // 3. Status da entrada (pendente / quitada)
  if (/\bentrada\b/.test(norm) && /\b(?:pendente|a\s+vencer|quitad[ao]|pag[ao]|recebid[ao])\b/.test(norm)) {
    const idxEntAtual = alvo.formas.findIndex((f) => f.finalidade === 'entrada');
    const idxEnt = idxEntAtual >= 0 ? idxEntAtual : 0;
    const fEnt = alvo.formas[idxEnt];
    if (fEnt && isMeioPagamentoDiretoClinica(fEnt.meio)) {
      const querPendente = /\b(?:pendente|a\s+vencer)\b/.test(norm);
      const novaSit: SituacaoPagamentoCanonico = querPendente ? 'a_vencer' : 'recebido';
      const antesLabel = obterLabelSituacao(fEnt.situacao);
      alvo = {
        ...alvo,
        formas: alvo.formas.map((f, i) =>
          i === idxEnt
            ? {
                ...f,
                situacao: novaSit,
                valorRecebidoCentavos: novaSit === 'recebido' ? f.valorCentavos : 0,
                dataRecebimento: novaSit === 'recebido' ? f.dataRecebimento || hojeIso : null,
                parcelas: f.parcelas.map((p) => ({
                  ...p,
                  situacao: novaSit,
                  valorRecebidoCentavos: novaSit === 'recebido' ? p.valorCentavos : 0,
                  dataRecebimento: novaSit === 'recebido' ? hojeIso : null,
                })),
              }
            : f
        ),
      };
      comparativo.push({
        campo: `Status da entrada${tagProp}`,
        antes: antesLabel === obterLabelSituacao(novaSit) ? `${antesLabel} (mantido)` : antesLabel,
        depois: obterLabelSituacao(novaSit),
      });
    }
  }

  // 4. Troca de modalidade ("troca cartão por PIX Parcelado")
  const mTroca = texto.match(/\b(?:troca|trocar|muda|mudar|substitui|substituir)\s+(?:o\s+|a\s+)?(.+?)\s+(?:por|para|pelo|pela)\s+(.+)/i);
  if (mTroca) {
    const meioDe = detectarMeioPagamentoNaFrase(mTroca[1]);
    const meioPara = detectarMeioPagamentoNaFrase(mTroca[2], alvo.formas[idxRestante]?.quantidadeParcelas);
    if (meioPara && (!meioDe || meioDe !== meioPara)) {
      const idxAlvoForma = meioDe ? alvo.formas.findIndex((f) => f.meio === meioDe) : idxRestante;
      if (idxAlvoForma >= 0) {
        const fAnt = alvo.formas[idxAlvoForma];
        const contaNova = meioPara === 'parceria' ? null : resolverContaPadrao?.(meioPara) || null;
        const qtdNova = meioPara === 'pix' || meioPara === 'dinheiro' || meioPara === 'parceria' ? 1 : fAnt.quantidadeParcelas;
        const formaSubst = criarFormaPagamento({
          ...fAnt,
          id: fAnt.id,
          obrigacaoId: fAnt.obrigacaoId,
          meio: meioPara,
          quantidadeParcelas: qtdNova,
          situacao: meioPara === 'parceria' ? 'aguardando_formalizacao' : undefined,
          contaFinanceiraId: meioPara === 'parceria' ? null : contaNova?.id || null,
          contaFinanceiraNome: meioPara === 'parceria' ? null : contaNova?.nome || null,
        });
        if (qtdNova === fAnt.parcelas.length) {
          formaSubst.parcelas = formaSubst.parcelas.map((p, idx) =>
            fAnt.parcelas[idx]?.dataEditadaManualmente
              ? { ...p, dataVencimento: fAnt.parcelas[idx].dataVencimento, dataEditadaManualmente: true }
              : p
          );
        }
        alvo = {
          ...alvo,
          formas: alvo.formas.map((f, i) => (i === idxAlvoForma ? aplicarAjusteCentavosUltimaParcela(formaSubst) : f)),
        };
        comparativo.push({
          campo: `Modalidade${tagProp}`,
          antes: LABELS_MEIO_PAGAMENTO[fAnt.meio],
          depois: LABELS_MEIO_PAGAMENTO[meioPara],
        });
      }
    }
  }

  // 5. Quantidade de parcelas ("Coloque a segunda opção em 6 parcelas" / "coloca o restante em 6x")
  const qtdNova = extrairQuantidadeParcelasDaFrase(texto);
  if (qtdNova && qtdNova >= 1 && /\b(?:restante|saldo|parcela|parcelas|vezes|x|opcao|proposta)\b/.test(norm)) {
    const fAlvo = alvo.formas[idxRestante];
    if (fAlvo && fAlvo.quantidadeParcelas !== qtdNova) {
      const meioAjustado: MeioPagamentoCanonico = fAlvo.meio === 'pix' && qtdNova > 1 ? 'pix_parcelado' : fAlvo.meio;
      const antesParc = `${fAlvo.quantidadeParcelas}× (${LABELS_MEIO_PAGAMENTO[fAlvo.meio]})`;
      const atualizada = criarFormaPagamento({
        ...fAlvo,
        id: fAlvo.id,
        obrigacaoId: fAlvo.obrigacaoId,
        meio: meioAjustado,
        quantidadeParcelas: qtdNova,
        frequencia: qtdNova > 1 && fAlvo.frequencia === 'unico' ? 'mensal' : fAlvo.frequencia,
      });
      alvo = {
        ...alvo,
        formas: alvo.formas.map((f, i) => (i === idxRestante ? aplicarAjusteCentavosUltimaParcela(atualizada) : f)),
      };
      comparativo.push({
        campo: `Parcelamento${tagProp}`,
        antes: antesParc,
        depois: `${qtdNova}× (${LABELS_MEIO_PAGAMENTO[meioAjustado]})`,
      });
    }
  }

  // 6. Periodicidade das parcelas (preservando datas manuais!)
  const novaFreq = interpretarFrequenciaPtBr(texto);
  if (novaFreq) {
    const fAlvo = alvo.formas[idxRestante];
    if (fAlvo) {
      const antesFreq = fAlvo.frequencia || 'mensal';
      const formaBaseNovaFreq: FormaPagamentoComposicao = {
        ...fAlvo,
        frequencia: novaFreq.frequencia,
        intervaloDiasPersonalizado: novaFreq.intervaloDiasPersonalizado || null,
      };
      const parcelasAtualizadas = gerarParcelasForma(formaBaseNovaFreq, fAlvo.parcelas, {
        preservarManuais: true,
        recalcularDatasAutomaticas: true,
      });
      alvo = {
        ...alvo,
        formas: alvo.formas.map((f, i) =>
          i === idxRestante ? aplicarAjusteCentavosUltimaParcela({ ...formaBaseNovaFreq, parcelas: parcelasAtualizadas }) : f
        ),
      };
      comparativo.push({
        campo: `Periodicidade${tagProp}`,
        antes: antesFreq,
        depois: novaFreq.descricao,
      });
    }
  }

  // 7. Data inicial das parcelas (preservando datas manuais!)
  const novaData = interpretarDataPtBr(texto, hojeIso);
  if (novaData && !novaFreq) {
    const fAlvo = alvo.formas[idxRestante];
    if (fAlvo) {
      const antesData = fAlvo.dataPrevista ? formatarDataIsoParaBr(fAlvo.dataPrevista) : 'Não definida';
      const formaBaseNovaData: FormaPagamentoComposicao = {
        ...fAlvo,
        dataPrevista: novaData.dataIso,
        diaVencimento: novaData.diaFixo || fAlvo.diaVencimento || null,
      };
      const parcelasAtualizadas = gerarParcelasForma(formaBaseNovaData, fAlvo.parcelas, {
        preservarManuais: true,
        recalcularDatasAutomaticas: true,
      });
      alvo = {
        ...alvo,
        formas: alvo.formas.map((f, i) =>
          i === idxRestante ? aplicarAjusteCentavosUltimaParcela({ ...formaBaseNovaData, parcelas: parcelasAtualizadas }) : f
        ),
      };
      comparativo.push({
        campo: `1º vencimento${tagProp}`,
        antes: antesData,
        depois: formatarDataIsoParaBr(novaData.dataIso),
      });
    }
  }

  const alvoFinal = recalcularPropostaComercial(alvo);
  alvoFinal.formas = alvoFinal.formas.map((f) => aplicarAjusteCentavosUltimaParcela(f));
  alvoFinal.titulo = gerarTituloAutomaticoProposta(alvoFinal, idxAlvo);
  propostasClonadas[idxAlvo] = alvoFinal;

  if (comparativo.length === 0) {
    alertas.push({
      id: gerarIdEstavel('alerta_sem_alteracao'),
      tipo: 'ambiguidade',
      severidade: 'bloqueio',
      titulo: 'Nenhuma alteração específica identificada no comando',
      detalhe: 'Informe claramente o que deseja alterar (ex.: "coloque a segunda opção em 6 parcelas", "altere a entrada da terceira proposta para 1500", "remova a segunda opção").',
    });
  }

  return {
    propostas: propostasClonadas,
    propostaPadraoId: propostasClonadas.find((p) => p.padrao)?.id || propostasClonadas[0]?.id || null,
    itensAtualizados: null,
    novoSubtotalCentavos,
    comparativo,
    alertas,
  };
}

// ============================================================================
// 10. ORQUESTRADOR PRINCIPAL + ESTÁGIO 6 (VALIDAÇÃO BLOQUEANTE PRÉ-APLICAÇÃO)
// ============================================================================

export function interpretarComandoOrcamento(
  textoEntrada: string,
  contexto: ContextoInterpretacaoInteligente
): ResultadoInterpretacaoInteligente {
  const textoPre = preProcessarTextoNatural(textoEntrada);
  const hojeIso = contexto.dataReferenciaIso || obterHojeMaceioIso();
  const origemEntrada = contexto.origemEntrada || 'texto';
  const alertas: AlertaInterpretacaoInteligente[] = [];
  const errosBloqueantes: string[] = [];
  const trechosNaoCompreendidos: string[] = [];

  if (!textoPre) {
    return {
      validoParaAplicar: false,
      modoAplicado: contexto.modo,
      textoNormalizado: '',
      itensInterpretados: null,
      subtotalCentavos: contexto.valorReferenciaCentavos || 0,
      descontoGlobalCentavos: contexto.descontoAtualCentavos || 0,
      valorFinalCentavos: contexto.valorReferenciaCentavos || 0,
      propostas: [],
      propostaPadraoId: null,
      resumosPorProposta: {},
      propostasSolicitadas: null,
      propostasInterpretadas: 0,
      trechosNaoCompreendidos: [],
      ambiguidadePropostasVsFormas: null,
      alertas: [],
      errosBloqueantes: ['Digite ou grave a negociação antes de interpretar.'],
      comparativoAlteracoes: [],
      metadados: {
        fusoHorario: 'America/Maceio',
        dataReferenciaIso: hojeIso,
        motor: 'deterministico_semantico_v421',
        requerConfirmacaoManual: false,
      },
    };
  }

  alertas.push(...detectarAlertasConfiancaAudio(textoPre, origemEntrada));

  const temPropostasExistentes = Array.isArray(contexto.propostasAtuais) && contexto.propostasAtuais.length > 0;
  const modoEfetivo: ModoOrcamentoInteligente =
    contexto.modo === 'alterar' ||
    (contexto.modo === 'pagamento' && temPropostasExistentes && detectarComandoAlteracaoIncremental(textoPre))
      ? 'alterar'
      : contexto.modo;

  // === MODO ALTERAR PROPOSTA EXISTENTE ===
  if (modoEfetivo === 'alterar' && temPropostasExistentes) {
    const resAlt = aplicarAlteracaoIncremental({
      texto: textoPre,
      propostasAtuais: contexto.propostasAtuais!,
      propostaAtivaId: contexto.propostaAtivaId || null,
      itensAtuais: contexto.itensAtuais || [],
      procedimentosCatalogo: contexto.procedimentosCatalogo || [],
      hojeIso,
      valorReferenciaCentavos: contexto.valorReferenciaCentavos || 0,
      resolverContaPadrao: contexto.resolverContaPadrao,
    });
    alertas.push(...resAlt.alertas);
    return finalizarResultadoValidado({
      modoAplicado: 'alterar',
      textoNormalizado: textoPre,
      itensInterpretados: resAlt.itensAtualizados,
      subtotalCentavos: resAlt.novoSubtotalCentavos || resAlt.propostas[0]?.valorBaseCentavos || 0,
      descontoGlobalCentavos: contexto.descontoAtualCentavos || 0,
      propostas: resAlt.propostas,
      propostaPadraoId: resAlt.propostaPadraoId,
      propostasSolicitadas: null,
      trechosNaoCompreendidos,
      ambiguidadePropostasVsFormas: null,
      alertas,
      errosBloqueantes,
      comparativoAlteracoes: resAlt.comparativo,
      hojeIso,
    });
  }

  // === ESTÁGIO 3: SEPARAÇÃO ESTRUTURAL (PROCEDIMENTOS vs PROPOSTAS vs OBSERVAÇÕES) ===
  const estrutura = separarEstruturaDoDocumento(textoPre, modoEfetivo);

  let itensInterpretados: ItemInterpretadoInteligente[] | null = null;
  let subtotalCentavos = Math.max(0, Math.round(contexto.valorReferenciaCentavos || 0));
  const descontoGlobalCentavos = Math.max(0, Math.round(contexto.descontoAtualCentavos || 0));
  let tituloSugerido: string | null = null;

  if (modoEfetivo === 'completo') {
    itensInterpretados = extrairProcedimentosDeLinhas(
      estrutura.linhasProcedimentos,
      contexto.procedimentosCatalogo || [],
      alertas,
      trechosNaoCompreendidos
    );

    if (itensInterpretados.length > 0) {
      subtotalCentavos = calcularSubtotalItensCentavos(
        itensInterpretados.map((it) => ({ quantidade: it.quantidade, valor: it.valorUnitario }))
      );
      tituloSugerido =
        itensInterpretados.length === 1
          ? `Plano de Tratamento — ${itensInterpretados[0].nome}`
          : `Plano de Tratamento — ${itensInterpretados[0].nome} + ${itensInterpretados.length - 1} item(ns)`;
    } else if (estrutura.blocosComerciaisBrutos.length > 0) {
      // Caso o usuário informou só um total global sem citar procedimentos ("Tratamento de 5 mil, ...")
      const valGeral = extrairValorCentavosDaFrase(estrutura.blocosComerciaisBrutos[0]);
      if (valGeral && valGeral.centavos > 0) {
        itensInterpretados = [
          {
            id: gerarIdEstavel('item_int'),
            nome: 'Tratamento Odontológico Personalizado',
            quantidade: 1,
            valorUnitarioCentavos: valGeral.centavos,
            valorUnitario: centavosParaReais(valGeral.centavos),
            valorTotalCentavos: valGeral.centavos,
            origemValor: 'informado',
          },
        ];
        subtotalCentavos = valGeral.centavos;
        alertas.push({
          id: gerarIdEstavel('alerta_item_gen'),
          tipo: 'padrao_adotado',
          severidade: 'alerta',
          titulo: 'Procedimento não especificado nominalmente',
          detalhe: 'Nenhum procedimento foi listado; criamos um item editável com o valor total informado.',
        });
      }
    }
  } else {
    // Modo 1 (Pagamento): preserva os procedimentos e usa o valor final do orçamento atual
    if (subtotalCentavos <= 0) {
      const valNoTexto = extrairValorCentavosDaFrase(textoPre);
      if (valNoTexto && valNoTexto.centavos > 0) {
        subtotalCentavos = valNoTexto.centavos;
      } else {
        errosBloqueantes.push(
          'O orçamento atual está com valor R$ 0,00. Adicione os procedimentos primeiro ou use o modo "Criar orçamento completo".'
        );
      }
    }
  }

  // Decide se blocos comerciais são Propostas Alternativas, Formas Combinadas ou Ambíguos (Seção 3)
  const classificacao = classificarPropostasVsFormas({
    blocos: estrutura.blocosComerciaisBrutos,
    valorBaseCentavos: subtotalCentavos,
    propostasSolicitadas: estrutura.propostasSolicitadas,
    temMarcadorAlternativa: estrutura.temMarcadorPropostaAlternativa,
    preferencia: contexto.preferenciaMultiplos,
  });

  let ambiguidadePropostasVsFormas: { quantidade: number; pergunta: string } | null = null;
  let blocosParaInterpretar = estrutura.blocosComerciaisBrutos;

  if (classificacao.modo === 'formas_combinadas') {
    // Junta todos os blocos em UMA única proposta com múltiplas formas de pagamento combinadas!
    blocosParaInterpretar = [estrutura.blocosComerciaisBrutos.join('; ')];
  } else if (classificacao.modo === 'ambiguo') {
    const qtdAmb = estrutura.propostasSolicitadas || estrutura.blocosComerciaisBrutos.length;
    ambiguidadePropostasVsFormas = {
      quantidade: qtdAmb,
      pergunta: `Você deseja criar ${qtdAmb} propostas alternativas ou combinar ${qtdAmb} formas de pagamento em uma única proposta?`,
    };
    alertas.push({
      id: gerarIdEstavel('alerta_amb_prop_forma'),
      tipo: 'ambiguidade',
      severidade: 'bloqueio',
      titulo: 'Confirmação necessária: Propostas alternativas ou Formas combinadas?',
      detalhe: ambiguidadePropostasVsFormas.pergunta,
      perguntaConfirmacao: ambiguidadePropostasVsFormas.pergunta,
    });
  }

  const propostasInterpretadas: PropostaComercialCanonica[] = [];
  for (let i = 0; i < blocosParaInterpretar.length; i++) {
    const bloco = blocosParaInterpretar[i];
    const resBloco = interpretarBlocoProposta({
      textoBloco: bloco,
      indiceProposta: i,
      valorBaseCentavos: subtotalCentavos,
      hojeIso,
      origemEntrada,
      resolverContaPadrao: contexto.resolverContaPadrao,
      // Só permite que um bloco altere o valor base se não houver itens extraídos ou se houver múltiplas propostas com valores explícitos diferentes
      permitirAlterarTotalPorTexto:
        (modoEfetivo === 'completo' && (!itensInterpretados || itensInterpretados.length === 0)) ||
        (blocosParaInterpretar.length > 1 && /\b(?:cinco\s+mil|seis\s+mil|quatro\s+mil|\d\.?\d{3})\s+(?:a\s+vista|com\s+)/i.test(normalizarTextoBusca(bloco))),
    });
    alertas.push(...resBloco.alertas);
    propostasInterpretadas.push(resBloco.proposta);
  }

  // Se no modo completo os itens tinham valor 0 mas a proposta trouxe valor total explícito, sincroniza
  if (
    modoEfetivo === 'completo' &&
    subtotalCentavos === 0 &&
    propostasInterpretadas[0]?.valorFinalCentavos > 0 &&
    itensInterpretados &&
    itensInterpretados.length === 1 &&
    itensInterpretados[0].valorTotalCentavos === 0
  ) {
    const valRef = propostasInterpretadas[0].valorFinalCentavos;
    subtotalCentavos = valRef;
    itensInterpretados[0].valorUnitarioCentavos = Math.round(valRef / itensInterpretados[0].quantidade);
    itensInterpretados[0].valorUnitario = centavosParaReais(itensInterpretados[0].valorUnitarioCentavos);
    itensInterpretados[0].valorTotalCentavos = valRef;
    itensInterpretados[0].origemValor = 'informado';
  }

  // Estágio 6 — Validação rigorosa de contagem de propostas solicitadas vs interpretadas (Seção 6!)
  if (estrutura.propostasSolicitadas != null && classificacao.modo !== 'formas_combinadas' && !ambiguidadePropostasVsFormas) {
    if (propostasInterpretadas.length !== estrutura.propostasSolicitadas) {
      errosBloqueantes.push(
        `Foram solicitadas ${estrutura.propostasSolicitadas} propostas, mas apenas ${propostasInterpretadas.length} foi(ram) identificada(s). Revise as informações.`
      );
    }
  }

  // Valida se no modo completo algum procedimento ficou com nome suspeito (texto inteiro agrupado)
  if (itensInterpretados) {
    for (const it of itensInterpretados) {
      if (it.nome.includes('\n') || it.nome.length > 90) {
        errosBloqueantes.push(
          `O trecho "${it.nome.slice(0, 60)}..." parece agrupar mais de um item. Separe os procedimentos por linha ou vírgula.`
        );
      }
    }
  }

  return finalizarResultadoValidado({
    modoAplicado: modoEfetivo,
    textoNormalizado: textoPre,
    tituloSugerido,
    itensInterpretados,
    subtotalCentavos,
    descontoGlobalCentavos,
    propostas: propostasInterpretadas,
    propostaPadraoId: propostasInterpretadas[0]?.id || null,
    observacoesSugeridas: estrutura.observacoes,
    propostasSolicitadas: classificacao.modo === 'formas_combinadas' ? null : estrutura.propostasSolicitadas,
    trechosNaoCompreendidos,
    ambiguidadePropostasVsFormas,
    alertas,
    errosBloqueantes,
    comparativoAlteracoes: [],
    hojeIso,
  });
}

function finalizarResultadoValidado(params: {
  modoAplicado: ModoOrcamentoInteligente;
  textoNormalizado: string;
  tituloSugerido?: string | null;
  itensInterpretados: ItemInterpretadoInteligente[] | null;
  subtotalCentavos: number;
  descontoGlobalCentavos: number;
  propostas: PropostaComercialCanonica[];
  propostaPadraoId: string | null;
  observacoesSugeridas?: string | null;
  propostasSolicitadas: number | null;
  trechosNaoCompreendidos: string[];
  ambiguidadePropostasVsFormas: { quantidade: number; pergunta: string } | null;
  alertas: AlertaInterpretacaoInteligente[];
  errosBloqueantes: string[];
  comparativoAlteracoes: ComparativoAlteracaoInteligente[];
  hojeIso: string;
}): ResultadoInterpretacaoInteligente {
  const errosBloqueantes = [...params.errosBloqueantes];
  const alertas = [...params.alertas];
  const resumosPorProposta: Record<string, ResumoFinanceiroContratual> = {};

  if (params.propostas.length === 0) {
    errosBloqueantes.push('Nenhuma proposta financeira pôde ser montada a partir do comando informado.');
  }

  if (params.trechosNaoCompreendidos.length > 0) {
    errosBloqueantes.push(
      `Existem ${params.trechosNaoCompreendidos.length} trecho(s) não compreendido(s) que precisam ser revisados antes de aplicar.`
    );
  }

  for (const prop of params.propostas) {
    resumosPorProposta[prop.id] = gerarResumoFinanceiroContratual(prop);
    const val = validarPropostaComercial(prop, { exigirConfirmacaoDescontoElevado: false });
    if (!val.valido) {
      for (const err of val.erros) {
        errosBloqueantes.push(`[${prop.titulo}] ${err}`);
      }
    }
  }

  for (const a of alertas) {
    if (a.severidade === 'bloqueio') {
      errosBloqueantes.push(a.detalhe);
    }
  }

  const propPrincipal =
    params.propostas.find((p) => p.id === params.propostaPadraoId) || params.propostas[0];
  const valorFinalCentavos =
    propPrincipal?.valorFinalCentavos ?? Math.max(0, params.subtotalCentavos - params.descontoGlobalCentavos);

  const validoParaAplicar =
    errosBloqueantes.length === 0 &&
    params.trechosNaoCompreendidos.length === 0 &&
    !params.ambiguidadePropostasVsFormas &&
    params.propostas.length > 0 &&
    valorFinalCentavos > 0;

  return {
    validoParaAplicar,
    modoAplicado: params.modoAplicado,
    textoNormalizado: params.textoNormalizado,
    tituloSugerido: params.tituloSugerido || null,
    itensInterpretados: params.itensInterpretados,
    subtotalCentavos: params.subtotalCentavos,
    descontoGlobalCentavos: params.descontoGlobalCentavos,
    valorFinalCentavos,
    propostas: params.propostas,
    propostaPadraoId: params.propostaPadraoId,
    resumosPorProposta,
    observacoesSugeridas: params.observacoesSugeridas || null,
    propostasSolicitadas: params.propostasSolicitadas,
    propostasInterpretadas: params.propostas.length,
    trechosNaoCompreendidos: params.trechosNaoCompreendidos,
    ambiguidadePropostasVsFormas: params.ambiguidadePropostasVsFormas,
    alertas,
    errosBloqueantes: Array.from(new Set(errosBloqueantes)),
    comparativoAlteracoes: params.comparativoAlteracoes,
    metadados: {
      fusoHorario: 'America/Maceio',
      dataReferenciaIso: params.hojeIso,
      motor: 'deterministico_semantico_v421',
      requerConfirmacaoManual: alertas.some((a) => a.severidade === 'alerta') || !validoParaAplicar,
    },
  };
}
