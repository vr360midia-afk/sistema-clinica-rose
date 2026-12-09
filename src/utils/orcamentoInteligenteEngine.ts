/**
 * MOTOR DE ORÇAMENTO INTELIGENTE POR TEXTO E ÁUDIO (V4.2.0 — HOMOLOGAÇÃO)
 *
 * Arquitetura Híbrida & Determinística (Zero Custo Padrão, LGPD-First):
 * - Interpreta linguagem natural em português brasileiro (números por extenso, valores
 *   informais, percentuais, datas relativas/absolutas no fuso America/Maceio, periodicidades,
 *   7 modalidades de pagamento, entrada quitada/pendente/parcial, múltiplas propostas,
 *   catálogo de procedimentos e alterações incrementais com comparativo Antes -> Depois).
 * - TODOS os cálculos monetários, percentuais, saldos residuais, arredondamentos em centavos
 *   e validações são executados EXCLUSIVAMENTE pelo motor financeiro validado
 *   (`src/utils/composicaoFinanceira.ts`).
 * - NUNCA aprova orçamento, NUNCA assina contrato, NUNCA gera transações financeiras nem
 *   executa ações administrativas automaticamente. Produz apenas prévia revisável para rascunho.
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
  SituacaoPagamentoCanonico,
  somarDiasCorridosIso,
  validarPropostaComercial,
} from '@/utils/composicaoFinanceira';

// ============================================================================
// 1. TIPOS PÚBLICOS
// ============================================================================

export type ModoOrcamentoInteligente = 'pagamento' | 'completo' | 'alterar';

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
  /** Data local da clínica (YYYY-MM-DD em America/Maceio). Opcional para testes determinísticos. */
  dataReferenciaIso?: string;
  /** Valor final atual do orçamento (obrigatório nos modos 'pagamento' e 'alterar'). */
  valorReferenciaCentavos?: number;
  /** Itens atuais do orçamento (para contexto nos modos 'pagamento' e 'alterar'). */
  itensAtuais?: Array<{ nome: string; quantidade: number; valor: number }>;
  /** Desconto global atual em centavos. */
  descontoAtualCentavos?: number;
  /** Propostas já configuradas no formulário (para modo 'alterar' ou adição de opção). */
  propostasAtuais?: PropostaComercialCanonica[];
  /** ID da proposta ativa/selecionada para alteração incremental. */
  propostaAtivaId?: string | null;
  /** Catálogo de procedimentos ativos da clínica (para correspondência sem criar itens no catálogo). */
  procedimentosCatalogo?: ProcedimentoCatalogoRef[];
  /** Resolvedor de conta financeira padrão V4 por meio de pagamento. */
  resolverContaPadrao?: ContaPadraoResolver;
}

export interface ResultadoInterpretacaoInteligente {
  validoParaAplicar: boolean;
  modoAplicado: ModoOrcamentoInteligente;
  textoNormalizado: string;
  /** Título sugerido apenas no modo completo, quando vazio. */
  tituloSugerido?: string | null;
  /** Itens interpretados (preenchido no modo 'completo'; null nos modos 'pagamento'/'alterar'). */
  itensInterpretados: ItemInterpretadoInteligente[] | null;
  subtotalCentavos: number;
  descontoGlobalCentavos: number;
  valorFinalCentavos: number;
  propostas: PropostaComercialCanonica[];
  propostaPadraoId: string | null;
  resumosPorProposta: Record<string, ResumoFinanceiroContratual>;
  observacoesSugeridas?: string | null;
  alertas: AlertaInterpretacaoInteligente[];
  errosBloqueantes: string[];
  comparativoAlteracoes: ComparativoAlteracaoInteligente[];
  metadados: {
    fusoHorario: 'America/Maceio';
    dataReferenciaIso: string;
    motor: 'deterministico_local_v420' | 'hibrido_ia_validado_v420';
    requerConfirmacaoManual: boolean;
  };
}

// ============================================================================
// 2. DATA LOCAL DA CLÍNICA (AMERICA/MACEIO) E NORMALIZAÇÃO DE TEXTO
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
    // Fallback UTC-3 fixo (Maceió não adota horário de verão)
  }
  const utcMs = agora.getTime() + agora.getTimezoneOffset() * 60000;
  const maceio = new Date(utcMs - 3 * 3600 * 1000);
  const y = maceio.getFullYear();
  const m = String(maceio.getMonth() + 1).padStart(2, '0');
  const d = String(maceio.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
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

// ============================================================================
// 3. PARSER DETERMINÍSTICO DE NÚMEROS POR EXTENSO E VALORES PT-BR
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

const PALAVRAS_NUMERICAS = new Set<string>([
  ...Object.keys(UNIDADES),
  ...Object.keys(DEZENAS),
  ...Object.keys(CENTENAS),
  'mil',
  'meio',
  'meia',
]);

/**
 * Converte uma expressão numérica em português brasileiro para número.
 * Ex.: "cinco mil e quinhentos" -> 5500, "mil e quinhentos" -> 1500,
 *      "setecentos e cinquenta" -> 750, "vinte e quatro" -> 24,
 *      "dois e quinhentos" -> 2500 (marca `shorthandMil: true`).
 */
export function parseNumeroExtensoPtBr(
  textoBruto: string
): { valor: number; shorthandMil: boolean } | null {
  const limpo = normalizarTextoBusca(textoBruto)
    .replace(/\breais?\b/g, '')
    .replace(/\br\$\s*/g, '')
    .trim();
  if (!limpo) return null;

  // Caso especial: "X e meio" (ex.: "dois e meio", "3 e meio")
  const mMeio = limpo.match(/^([a-z0-9]+)\s+e\s+mei[oa]$/);
  if (mMeio) {
    const base = /^\d+$/.test(mMeio[1]) ? Number(mMeio[1]) : UNIDADES[mMeio[1]];
    if (base != null && base >= 1 && base <= 50) {
      return { valor: base * 1000 + 500, shorthandMil: true };
    }
  }

  // Caso especial: "X e Y" onde X é 1..50 e Y é centena (100..999) — ex.: "dois e quinhentos", "2 e 500"
  const mShort = limpo.match(/^([a-z0-9]+)\s+e\s+([a-z0-9\s]+)$/);
  if (mShort && !limpo.includes('mil')) {
    const leftVal = /^\d+$/.test(mShort[1]) ? Number(mShort[1]) : UNIDADES[mShort[1]];
    const rightParsed = parseTokensExtensoPuros(mShort[2]);
    if (leftVal != null && leftVal >= 1 && leftVal <= 50 && rightParsed != null && rightParsed >= 100 && rightParsed < 1000) {
      return { valor: leftVal * 1000 + rightParsed, shorthandMil: true };
    }
  }

  // Caso "5k" / "1,5k"
  const mK = limpo.match(/^(\d+(?:[.,]\d+)?)\s*k$/);
  if (mK) {
    const n = Number(mK[1].replace(',', '.'));
    if (Number.isFinite(n) && n > 0) return { valor: n * 1000, shorthandMil: false };
  }

  // Caso "5 mil", "2,5 mil", "1.5 mil e 200"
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

function parseTokensExtensoPuros(texto: string): number | null {
  const tokens = texto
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

/**
 * Converte expressões monetárias numéricas ou por extenso em centavos inteiros.
 */
export function extrairValorCentavosDaFrase(
  trecho: string,
  opcoes?: { ignorarAposPalavras?: boolean }
): { centavos: number; shorthandMil: boolean; raw: string } | null {
  if (!trecho) return null;

  // 1. Padrão explícito com R$ ou número + mil / k / reais
  const mRs = trecho.match(
    /(?:r\$\s*)?(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:,\d{1,2})?)\s*(?:mil\b|k\b|reais?\b)?/i
  );

  // Primeiro tenta capturar "X mil e Y" por extenso ou misto (ex.: "cinco mil e quinhentos", "2 mil e 500", "dois e quinhentos")
  const norm = normalizarTextoBusca(trecho);

  // Expressão mista "2 mil e 500" / "5 mil" / "1,5 mil"
  const mMilMisto = norm.match(
    /\b(\d+(?:[.,]\d+)?\s*mil(?:\s+e\s+(?:\d{1,3}|[a-z]+(?:\s+e\s+[a-z]+)?))?)\b/
  );
  if (mMilMisto) {
    const parsed = parseNumeroExtensoPtBr(mMilMisto[1]);
    if (parsed && parsed.valor > 0) {
      return { centavos: Math.round(parsed.valor * 100), shorthandMil: parsed.shorthandMil, raw: mMilMisto[1] };
    }
  }

  // Expressão "2 e 500" / "dois e quinhentos" / "dois e meio"
  const mShorthand = norm.match(
    /\b((?:um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|\d{1,2})\s+e\s+(?:mei[oa]|cem|cento|duzentos|trezentos|quatrocentos|quinhentos|seiscentos|setecentos|oitocentos|novecentos|\d{3}))\b/
  );
  if (mShorthand) {
    const parsed = parseNumeroExtensoPtBr(mShorthand[1]);
    if (parsed && parsed.valor > 0) {
      return { centavos: Math.round(parsed.valor * 100), shorthandMil: true, raw: mShorthand[1] };
    }
  }

  // Expressão por extenso pura (ex.: "cinco mil e quinhentos", "mil", "setecentos e cinquenta")
  const normSemPontuacao = norm.replace(/([a-z])([.,;:!?]+)/g, '$1 ').replace(/\s+/g, ' ').trim();
  const tokens = normSemPontuacao.split(/\s+/);
  let melhorSeq = '';
  let seqAtual: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const tk = tokens[i];
    if (PALAVRAS_NUMERICAS.has(tk) || (tk === 'e' && seqAtual.length > 0)) {
      seqAtual.push(tk);
    } else {
      const trimmed = seqAtual.filter((w, idx) => !(w === 'e' && (idx === 0 || idx === seqAtual.length - 1)));
      if (trimmed.length > 0) {
        const cand = trimmed.join(' ');
        // Ignora números isolados que são claramente quantidade de parcelas ou dia do mês
        const prox = tokens[i] || '';
        const ant = tokens[i - trimmed.length - 1] || '';
        const isParcelaOuDia =
          /^(vezes|parcelas?|x|dias?|mes|meses|semanas?|por|%|lentes?|sessoes?|dentes?|elementos?)/.test(prox) ||
          /^(dia|dias|cada|em|todo|daqui|a|de)$/.test(ant);
        if (!isParcelaOuDia || cand.includes('mil') || Object.keys(CENTENAS).some((c) => cand.includes(c))) {
          if (cand.length > melhorSeq.length) melhorSeq = cand;
        }
      }
      seqAtual = [];
    }
  }
  if (seqAtual.length > 0) {
    const trimmed = seqAtual.filter((w, idx) => !(w === 'e' && (idx === 0 || idx === seqAtual.length - 1)));
    if (trimmed.length > 0) {
      const cand = trimmed.join(' ');
      const ant = tokens[tokens.length - trimmed.length - 1] || '';
      const isDiaOuQtd = /^(dia|dias|cada|em|todo)$/.test(ant) && !cand.includes('mil');
      if (!isDiaOuQtd && cand.length > melhorSeq.length) melhorSeq = cand;
    }
  }

  if (melhorSeq && !opcoes?.ignorarAposPalavras) {
    const parsed = parseNumeroExtensoPtBr(melhorSeq);
    if (parsed && parsed.valor > 0) {
      // Se for apenas "um" / "uma" / "dois" sem "mil" nem "reais" e pequeno (< 50), evita confundir artigo "uma opção"
      const pareceArtigo = parsed.valor <= 2 && !/\breais?\b|\bmil\b/.test(norm);
      if (!pareceArtigo) {
        return { centavos: Math.round(parsed.valor * 100), shorthandMil: parsed.shorthandMil, raw: melhorSeq };
      }
    }
  }

  // Padrão numérico direto (evitando datas DD/MM, percentuais X%, parcelas Nx, dias)
  const semDatasPercParcelas = trecho
    .replace(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g, ' ')
    .replace(/\b\d+(?:[.,]\d+)?\s*(?:%|por\s*cento)\b/gi, ' ')
    .replace(/\b\d{1,2}\s*(?:x|vezes|parcelas?)\b/gi, ' ')
    .replace(/\b(?:dia|todo\s+dia|cada|daqui\s+a)\s+\d{1,2}\b/gi, ' ')
    .replace(/\bde\s+\d{1,2}\s+em\s+\d{1,2}\s+dias?\b/gi, ' ')
    .replace(/\bop[cç][aã]o\s+\d+\b/gi, ' ');

  const mNumK = semDatasPercParcelas.match(/\b(\d+(?:[.,]\d+)?)\s*k\b/i);
  if (mNumK) {
    const v = Number(mNumK[1].replace(',', '.')) * 1000;
    if (Number.isFinite(v) && v > 0) {
      return { centavos: Math.round(v * 100), shorthandMil: false, raw: mNumK[0] };
    }
  }

  const mNum = semDatasPercParcelas.match(
    /(?:r\$\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:,\d{1,2})?)\s*(?:reais?)?/i
  );
  if (mNum && mNum[1]) {
    const cent = parseMoedaBrlParaCentavos(mNum[1]);
    if (cent > 0) {
      return { centavos: cent, shorthandMil: false, raw: mNum[0].trim() };
    }
  }

  // Fallback original se nada acima bateu mas havia R$ explícito
  if (mRs && /r\$/i.test(mRs[0])) {
    const cent = parseMoedaBrlParaCentavos(mRs[1]);
    if (cent > 0) {
      return { centavos: cent, shorthandMil: false, raw: mRs[0].trim() };
    }
  }

  return null;
}

export function extrairPercentualDaFrase(trecho: string): number | null {
  const norm = normalizarTextoBusca(trecho);
  // "40%", "12,5%", "33.33 por cento"
  const mDig = norm.match(/\b(\d+(?:[.,]\d+)?)\s*(?:%|por\s*cento)\b/);
  if (mDig) {
    const v = Number(mDig[1].replace(',', '.'));
    if (Number.isFinite(v) && v >= 0 && v <= 100) return v;
  }
  // "quarenta por cento", "dez por cento", "cem por cento", "doze virgula cinco por cento"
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
  const norm = normalizarTextoBusca(trecho);
  // "10x", "4 x", "10 vezes", "4 parcelas"
  const mDig = norm.match(/\b(\d{1,2})\s*(?:x|vezes|parcelas?)\b/);
  if (mDig) {
    const q = Number(mDig[1]);
    if (q >= 1 && q <= 60) return q;
  }
  // "em quatro parcelas", "dez vezes", "vinte e quatro vezes", "seis parcelas"
  const mExt = norm.match(
    /\b((?:vinte\s+e\s+)?[a-z]+)\s+(?:vezes|parcelas?)\b/
  );
  if (mExt) {
    const p = parseNumeroExtensoPtBr(mExt[1]);
    if (p && p.valor >= 1 && p.valor <= 60) return Math.round(p.valor);
  }
  if (/\ba\s+vista\b/.test(norm)) return 1;
  return null;
}

// ============================================================================
// 4. PARSER DE DATAS ABSOLUTAS, RELATIVAS E FREQUÊNCIAS (AMERICA/MACEIO)
// ============================================================================

const MESES_PT: Record<string, number> = {
  janeiro: 1,
  jan: 1,
  fevereiro: 2,
  fev: 2,
  marco: 3,
  mar: 3,
  abril: 4,
  abr: 4,
  maio: 5,
  mai: 5,
  junho: 6,
  jun: 6,
  julho: 7,
  jul: 7,
  agosto: 8,
  ago: 8,
  setembro: 9,
  set: 9,
  outubro: 10,
  out: 10,
  novembro: 11,
  nov: 11,
  dezembro: 12,
  dez: 12,
};

const DIAS_SEMANA_PT: Record<string, number> = {
  domingo: 0,
  segunda: 1,
  'segunda-feira': 1,
  terca: 2,
  'terca-feira': 2,
  quarta: 3,
  'quarta-feira': 3,
  quinta: 4,
  'quinta-feira': 4,
  sexta: 5,
  'sexta-feira': 5,
  sabado: 6,
};

export interface DataInterpretadaInfo {
  dataIso: string;
  diaFixo?: number | null;
  descricaoOrigem: string;
  ambigua?: boolean;
}

export function interpretarDataPtBr(
  trecho: string,
  hojeIso: string
): DataInterpretadaInfo | null {
  const norm = normalizarTextoBusca(trecho);
  const [anoHoje, mesHoje, diaHoje] = hojeIso.split('-').map(Number);

  // 1. Data numérica DD/MM/AAAA ou DD/MM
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
      if (valida) {
        return { dataIso: valida, diaFixo: d, descricaoOrigem: mSlash[0] };
      }
    }
  }

  // 2. "dia 16 de janeiro de 2027" ou "dia quinze de janeiro"
  const mExtenso = norm.match(
    /\b(?:dia\s+)?(\d{1,2}|[a-z]+(?:\s+e\s+[a-z]+)?)\s+de\s+(janeiro|jan|fevereiro|fev|marco|mar|abril|abr|maio|mai|junho|jun|julho|jul|agosto|ago|setembro|set|outubro|out|novembro|nov|dezembro|dez)(?:\s+de\s+(\d{4}))?\b/
  );
  if (mExtenso) {
    const dParsed = /^\d+$/.test(mExtenso[1])
      ? Number(mExtenso[1])
      : parseNumeroExtensoPtBr(mExtenso[1])?.valor;
    const mNum = MESES_PT[mExtenso[2]];
    if (dParsed && dParsed >= 1 && dParsed <= 31 && mNum) {
      let y = mExtenso[3] ? Number(mExtenso[3]) : anoHoje;
      let iso = `${y}-${String(mNum).padStart(2, '0')}-${String(Math.round(dParsed)).padStart(2, '0')}`;
      if (!mExtenso[3] && iso < hojeIso) {
        y += 1;
        iso = `${y}-${String(mNum).padStart(2, '0')}-${String(Math.round(dParsed)).padStart(2, '0')}`;
      }
      const valida = normalizarDataParaIso(iso);
      if (valida) {
        return { dataIso: valida, diaFixo: Math.round(dParsed), descricaoOrigem: mExtenso[0] };
      }
    }
  }

  // 3. Relativas explícitas
  if (/\bdepois\s+de\s+amanha\b/.test(norm)) {
    return { dataIso: somarDiasCorridosIso(hojeIso, 2), descricaoOrigem: 'depois de amanhã' };
  }
  if (/\bamanha\b/.test(norm)) {
    return { dataIso: somarDiasCorridosIso(hojeIso, 1), descricaoOrigem: 'amanhã' };
  }
  if (/\bhoje\b/.test(norm)) {
    return { dataIso: hojeIso, descricaoOrigem: 'hoje' };
  }

  // "daqui a 10 dias" / "daqui a trinta dias" / "para 30 dias"
  const mDaquiDias = norm.match(/\b(?:daqui\s+a|em|para)\s+(\d{1,3}|[a-z]+(?:\s+e\s+[a-z]+)?)\s+dias?\b/);
  if (mDaquiDias) {
    const qtd = /^\d+$/.test(mDaquiDias[1])
      ? Number(mDaquiDias[1])
      : parseNumeroExtensoPtBr(mDaquiDias[1])?.valor;
    if (qtd && qtd >= 1 && qtd <= 365) {
      return {
        dataIso: somarDiasCorridosIso(hojeIso, Math.round(qtd)),
        descricaoOrigem: mDaquiDias[0],
      };
    }
  }

  // "daqui a dois meses" / "daqui a 2 meses"
  const mDaquiMeses = norm.match(/\bdaqui\s+a\s+(\d{1,2}|[a-z]+)\s+mes(?:es)?\b/);
  if (mDaquiMeses) {
    const qtd = /^\d+$/.test(mDaquiMeses[1])
      ? Number(mDaquiMeses[1])
      : parseNumeroExtensoPtBr(mDaquiMeses[1])?.valor;
    if (qtd && qtd >= 1 && qtd <= 36) {
      return {
        dataIso: adicionarMesesCalendarioIso(hojeIso, Math.round(qtd), diaHoje),
        diaFixo: diaHoje,
        descricaoOrigem: mDaquiMeses[0],
      };
    }
  }

  // "mês que vem" / "próximo mês"
  if (/\b(?:mes\s+que\s+vem|proximo\s+mes)\b/.test(norm)) {
    const mDiaMesQueVem = norm.match(/\bdia\s+(\d{1,2}|[a-z]+)\b/);
    const diaAlvo = mDiaMesQueVem
      ? /^\d+$/.test(mDiaMesQueVem[1])
        ? Number(mDiaMesQueVem[1])
        : parseNumeroExtensoPtBr(mDiaMesQueVem[1])?.valor || diaHoje
      : diaHoje;
    return {
      dataIso: adicionarMesesCalendarioIso(hojeIso, 1, Math.min(31, Math.max(1, Math.round(diaAlvo)))),
      diaFixo: Math.min(31, Math.max(1, Math.round(diaAlvo))),
      descricaoOrigem: 'mês que vem',
    };
  }

  // "próxima segunda-feira" / "próxima sexta"
  const mDiaSem = norm.match(
    /\bproxim[ao]\s+(domingo|segunda(?:-feira)?|terca(?:-feira)?|quarta(?:-feira)?|quinta(?:-feira)?|sexta(?:-feira)?|sabado)\b/
  );
  if (mDiaSem) {
    const alvoDow = DIAS_SEMANA_PT[mDiaSem[1]];
    if (alvoDow != null) {
      const dtBase = new Date(Date.UTC(anoHoje, mesHoje - 1, diaHoje, 12, 0, 0));
      const curDow = dtBase.getUTCDay();
      let delta = (alvoDow - curDow + 7) % 7;
      if (delta === 0) delta = 7;
      return {
        dataIso: somarDiasCorridosIso(hojeIso, delta),
        descricaoOrigem: mDiaSem[0],
      };
    }
  }

  // "todo dia 15" / "todo dia vinte" / "no dia 20" / "começando dia 20"
  const mTodoDia = norm.match(
    /\b(?:todo\s+dia|no\s+dia|comecando\s+(?:no\s+)?dia|a\s+partir\s+do\s+dia|para\s+o\s+dia|vencimento\s+(?:no\s+)?dia)\s+(\d{1,2}|[a-z]+(?:\s+e\s+[a-z]+)?)\b/
  );
  if (mTodoDia) {
    const dParsed = /^\d+$/.test(mTodoDia[1])
      ? Number(mTodoDia[1])
      : parseNumeroExtensoPtBr(mTodoDia[1])?.valor;
    if (dParsed && dParsed >= 1 && dParsed <= 31) {
      const dia = Math.round(dParsed);
      // Se o dia ainda não passou neste mês, usa este mês; caso contrário, próximo mês
      const mesAlvo = dia > diaHoje ? mesHoje : mesHoje === 12 ? 1 : mesHoje + 1;
      const anoAlvo = dia > diaHoje ? anoHoje : mesHoje === 12 ? anoHoje + 1 : anoHoje;
      const ultimoDiaMes = new Date(Date.UTC(anoAlvo, mesAlvo, 0)).getUTCDate();
      const diaReal = Math.min(dia, ultimoDiaMes);
      const iso = `${anoAlvo}-${String(mesAlvo).padStart(2, '0')}-${String(diaReal).padStart(2, '0')}`;
      return {
        dataIso: iso,
        diaFixo: dia,
        descricaoOrigem: mTodoDia[0],
      };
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

  // "de quinze em quinze dias" / "a cada 15 dias" / "quinzenal"
  if (
    /\b(?:quinzenal|quinzenalmente|a\s+cada\s+(?:15|quinze)\s+dias?|de\s+(?:15|quinze)\s+em\s+(?:15|quinze)\s+dias?)\b/.test(
      norm
    )
  ) {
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

  // Intervalo personalizado: "a cada 12 dias", "de 14 em 14 dias", "intervalo de 25 dias"
  const mPers = norm.match(
    /\b(?:a\s+cada|intervalo\s+(?:de|para)|de\s+\d+\s+em)\s+(\d{1,3}|[a-z]+)\s+dias?\b/
  );
  if (mPers) {
    const dias = /^\d+$/.test(mPers[1])
      ? Number(mPers[1])
      : parseNumeroExtensoPtBr(mPers[1])?.valor;
    if (dias && dias >= 1 && dias <= 180) {
      const d = Math.round(dias);
      if (d === 7) return { frequencia: 'semanal', descricao: 'Semanal' };
      if (d === 10) return { frequencia: 'a_cada_10_dias', descricao: 'A cada 10 dias' };
      if (d === 15) return { frequencia: 'a_cada_15_dias', descricao: 'A cada 15 dias' };
      if (d === 20) return { frequencia: 'a_cada_20_dias', descricao: 'A cada 20 dias' };
      if (d === 30) return { frequencia: 'a_cada_30_dias', descricao: 'A cada 30 dias (fixos)' };
      return {
        frequencia: 'personalizado_dias',
        intervaloDiasPersonalizado: d,
        descricao: `A cada ${d} dias`,
      };
    }
  }

  if (/\b(?:mensal|mensais|mensalmente|por\s+mes|todo\s+mes|todo\s+dia\s+\d{1,2})\b/.test(norm)) {
    return { frequencia: 'mensal', descricao: 'Mensal (mesmo dia do mês)' };
  }

  return null;
}

// ============================================================================
// 5. DETECÇÃO DE MEIOS DE PAGAMENTO E AJUSTE DE CENTAVOS NA ÚLTIMA PARCELA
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
  if (/\bpix\b/.test(norm)) {
    return qtdParcelas && qtdParcelas > 1 ? 'pix_parcelado' : 'pix';
  }
  return null;
}

/**
 * Regra Seção 7: Ajusta diferenças de centavos na ÚLTIMA parcela, mantendo soma exata.
 * Ex.: R$ 1.000,00 em 3x -> 333,33 + 333,33 + 333,34 = 1.000,00.
 */
export function aplicarAjusteCentavosUltimaParcela(
  forma: FormaPagamentoComposicao
): FormaPagamentoComposicao {
  if (!forma.parcelas || forma.parcelas.length <= 1) return forma;
  const qtd = forma.parcelas.length;
  const base = Math.floor(forma.valorCentavos / qtd);
  const resto = forma.valorCentavos - base * qtd;
  if (resto === 0) return forma;

  const parcelasAjustadas = forma.parcelas.map((p, idx) => {
    const centavos = idx === qtd - 1 ? base + resto : base;
    return {
      ...p,
      valorCentavos: centavos,
      valor: centavosParaReais(centavos),
      valorRecebidoCentavos: p.situacao === 'recebido' ? centavos : p.valorRecebidoCentavos,
    };
  });

  return {
    ...forma,
    parcelas: parcelasAjustadas,
  };
}

// ============================================================================
// 6. DETECTOR DE CONFIANÇA DE ÁUDIO E AMBIGUIDADES (SEÇÕES 4 E 10)
// ============================================================================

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
// 7. CORRESPONDÊNCIA COM CATÁLOGO DE PROCEDIMENTOS (SEÇÃO 11)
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
// 8. INTERPRETAÇÃO DE UMA PROPOSTA / CONDIÇÕES DE PAGAMENTO
// ============================================================================

interface ResultadoParseProposta {
  proposta: PropostaComercialCanonica;
  descontoExplicitoCentavos: number;
  acrescimoExplicitoCentavos: number;
  valorTotalInformadoCentavos: number | null;
  alertas: AlertaInterpretacaoInteligente[];
}

function extrairObservacoes(texto: string): string | null {
  const m = texto.match(/\b(?:observa[cç][aã]o|observa[cç][oõ]es|obs\.?)\s*[:\-]\s*(.+)$/i);
  if (m && m[1]) return m[1].trim();
  return null;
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

  // 1. Detectar desconto explícito ("desconto de quinhentos reais" / "desconto de dez por cento" / "10% de desconto")
  let descontoCentavos = 0;
  let acrescimoCentavos = 0;
  let valorBase = Math.max(0, Math.round(params.valorBaseCentavos));

  // Se o bloco informa explicitamente um valor total do tratamento/proposta (ex.: "Tratamento de 5 mil, ..." ou "cinco mil à vista no PIX")
  let valorTotalInformadoCentavos: number | null = null;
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

  // Em propostas numeradas ("Primeira opção: cinco mil à vista no PIX. Segunda opção: cinco mil e quinhentos, com mil de entrada...")
  if (valorTotalInformadoCentavos == null && params.permitirAlterarTotalPorTexto) {
    const inicioClausula = textoBloco.split(/,|;|\bcom\b|\bsendo\b/i)[0] || '';
    // Só assume total no início se NÃO for já uma cláusula de entrada/desconto/parcela isolada
    if (
      inicioClausula &&
      !/\b(?:entrada|sinal|desconto|restante|saldo|parcela|vezes)\b/i.test(normalizarTextoBusca(inicioClausula))
    ) {
      const valIni = extrairValorCentavosDaFrase(inicioClausula);
      if (valIni && valIni.centavos > 0) {
        valorTotalInformadoCentavos = valIni.centavos;
      }
    }
  }

  // Se não havia valor base e o texto informou valor total, usa como base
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

  // Desconto explícito no texto ("desconto de quinhentos reais", "desconto de 10%", "10% de desconto", "com 500 de desconto")
  let textoSemDesconto = textoBloco;
  const mDescPos = textoBloco.match(
    /(?:com\s+)?(?:desconto\s+(?:de\s+)?([^,.;]+?)(?=,|\.|;|\be\b|\bcom\b|\bno\b|\bem\b|$)|([^,.;]+?)\s+de\s+desconto)/i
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

  // Frequência e data global da proposta (usada como fallback nas parcelas)
  const freqGlobal = interpretarFrequenciaPtBr(textoBloco);
  const dataGlobal = interpretarDataPtBr(textoBloco, hojeIso);
  const semJuros = /\bsem\s+juros\b/.test(norm);

  // 2. Caso integralmente por PARCERIA ("tudo por parceria", "100% parceria", "compensação por parceria")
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
    const prop = montarPropostaCanonica({
      indiceProposta,
      valorBaseCentavos: valorBase,
      descontoCentavos,
      acrescimoCentavos,
      formas: [formaParc],
    });
    return {
      proposta: prop,
      descontoExplicitoCentavos: descontoCentavos,
      acrescimoExplicitoCentavos: acrescimoCentavos,
      valorTotalInformadoCentavos,
      alertas,
    };
  }

  // 3. Caso "metade agora e metade depois" (50% entrada + 50% restante)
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
    const prop = montarPropostaCanonica({
      indiceProposta,
      valorBaseCentavos: valorBase,
      descontoCentavos,
      acrescimoCentavos,
      formas: [f1, aplicarAjusteCentavosUltimaParcela(f2)],
    });
    if (!dataGlobal) {
      alertas.push({
        id: gerarIdEstavel('alerta_data'),
        tipo: 'padrao_adotado',
        severidade: 'info',
        titulo: `Vencimento padrão aplicado (${formatarDataIsoParaBr(dataSaldo)})`,
        detalhe: 'A expressão "metade depois" não trouxe uma data exata; aplicamos 1 mês à frente (editável).',
      });
    }
    return {
      proposta: prop,
      descontoExplicitoCentavos: descontoCentavos,
      acrescimoExplicitoCentavos: acrescimoCentavos,
      valorTotalInformadoCentavos,
      alertas,
    };
  }

  // 4. Segmentação inteligente das cláusulas de pagamento (ex.: "2 mil no PIX, mil em dinheiro e o restante em 4x no cartão")
  const segmentos = segmentarClausulasPagamento(textoSemDesconto);
  const formas: FormaPagamentoComposicao[] = [];
  let ultimoMeioDireto: MeioPagamentoCanonico | null = null;
  let dataEntradaIso: string | null = null;

  for (const segRaw of segmentos) {
    const seg = segRaw.trim();
    if (!seg) continue;
    const segNorm = normalizarTextoBusca(seg);

    // Ignora segmento que só traz cabeçalho de tratamento/total ou desconto sem forma de pagamento
    const temIndicadorForma =
      /\b(?:entrada|sinal|restante|resto|saldo|divide|dividido|parcela|parcelas|vezes|x|pix|cartao|credito|debito|boleto|dinheiro|especie|parceria|capim|financiamento|a\s+vista)\b/.test(
        segNorm
      );
    if (!temIndicadorForma) continue;

    // Ignora segmento que é apenas "desconto de X"
    if (/^(?:com\s+)?(?:desconto\s+de|mais\s+\S+\s+de\s+desconto)/.test(segNorm) && !/\b(?:pix|cartao|boleto|dinheiro|parceria|capim|entrada|restante|parcela|vezes)\b/.test(segNorm)) {
      continue;
    }

    const isEntrada =
      /\b(?:entrada|sinal)\b/.test(segNorm) ||
      (formas.length === 0 && /\b(?:ja\s+pag[ao]|recebeu|pagou|agora)\b/.test(segNorm));
    const isSaldoResidual =
      /\b(?:restante|resto|saldo|diferenca|demais|o\s+que\s+sobrar|divide\s+o\s+saldo)\b/.test(segNorm);

    const qtdParcelas = extrairQuantidadeParcelasDaFrase(seg);
    let meio = detectarMeioPagamentoNaFrase(seg, qtdParcelas);
    const perc = extrairPercentualDaFrase(seg);

    // Detecta recebimento parcial explícito: "entrada de dois mil, mas recebeu apenas mil"
    let valorEntradaParcialRecebidoCentavos: number | null = null;
    let trechoParaValor = seg;
    const mParcial = seg.match(
      /(.+?)(?:,\s*|\s+)(?:mas\s+|porem\s+|porém\s+|sendo\s+que\s+)?(?:recebeu|pagou|quitou)\s+(?:apenas\s+|so\s+|só\s+|somente\s+)?(.+)/i
    );
    if (mParcial && mParcial[1] && mParcial[2]) {
      trechoParaValor = mParcial[1];
      const vRec = extrairValorCentavosDaFrase(mParcial[2]);
      if (vRec && vRec.centavos > 0) {
        valorEntradaParcialRecebidoCentavos = vRec.centavos;
      }
    }

    // Detecta "4 parcelas de setecentos e cinquenta" (valor por parcela × quantidade!), ignorando "parcelas de quinze em quinze dias"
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

    if (valorExtraidoCentavos == null && perc != null && valorFinalAlvoCentavos > 0) {
      valorExtraidoCentavos = calcularValorCentavosPorPercentual(valorFinalAlvoCentavos, perc);
    }

    if (valorExtraidoCentavos == null && !isSaldoResidual) {
      // Remove prefixo "tratamento de 5 mil" e cláusulas de frequência ("de quinze em quinze dias") antes de extrair valor monetário
      const semPrefixoTrat = trechoParaValor
        .replace(/^(?:tratamento|or[cç]amento|plano)\s+de\s+[^,.;]+?\s+(?:com\s+|sendo\s+)?/i, '')
        .replace(/\bde\s+(?:\d+|quinze|dez|vinte|trinta)\s+em\s+(?:\d+|quinze|dez|vinte|trinta)\s+dias?\b/gi, ' ')
        .replace(/\ba\s+cada\s+(?:\d+|[a-z]+)\s+dias?\b/gi, ' ')
        .replace(/\b(?:comecando|começando|a\s+partir\s+do?)\s+dia\s+[^,.;]+/gi, ' ');
      const val = extrairValorCentavosDaFrase(semPrefixoTrat);
      if (val && val.centavos > 0) {
        valorExtraidoCentavos = val.centavos;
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

    // Inferência segura de meio quando omitido (ex.: "restante em quatro parcelas mensais" após entrada PIX -> PIX Parcelado)
    if (!meio) {
      if (qtdParcelas && qtdParcelas > 1) {
        if (ultimoMeioDireto === 'pix' || /\bmensais\b|\bparcelas?\b/.test(segNorm)) {
          meio = 'pix_parcelado';
          alertas.push({
            id: gerarIdEstavel('alerta_meio_inferido'),
            tipo: 'padrao_adotado',
            severidade: 'info',
            titulo: 'Modalidade inferida: PIX Parcelado',
            detalhe: `O trecho "${seg}" não especificou cartão/boleto; aplicamos PIX Parcelado (alterável antes de aplicar).`,
          });
        } else {
          meio = 'cartao_credito';
        }
      } else {
        meio = 'pix';
      }
    }

    if (meio === 'pix' && qtdParcelas && qtdParcelas > 1) {
      meio = 'pix_parcelado';
    }

    if (meio === 'pix' || meio === 'dinheiro' || meio === 'pix_parcelado') {
      ultimoMeioDireto = meio;
    }

    // Frequência e data deste segmento (ou herda global se este é o segmento parcelado)
    const freqSeg = interpretarFrequenciaPtBr(seg) || (qtdParcelas && qtdParcelas > 1 ? freqGlobal : null);
    const dataSeg = interpretarDataPtBr(seg, hojeIso) || (qtdParcelas && qtdParcelas > 1 ? dataGlobal : null);

    // Status da entrada (Seção 6: padrão quitado/recebido hoje, respeitando "pendente" ou parcial)
    const isPendenteExplicito = /\b(?:pendente|a\s+vencer|ainda\s+nao\s+pag|nao\s+pagou|vai\s+pagar|em\s+aberto)\b/.test(
      segNorm
    );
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
        // Regra Seção 6: Entrada quitada por padrão, data atual editável
        situacao = 'recebido';
        dataRecebimento = dataSeg?.dataIso || hojeIso;
      }
      dataEntradaIso = dataSeg?.dataIso || hojeIso;
    } else if (isMeioPagamentoDiretoClinica(meio)) {
      situacao = isQuitadoExplicito && !qtdParcelas ? 'recebido' : 'a_vencer';
      dataRecebimento = situacao === 'recebido' ? dataSeg?.dataIso || hojeIso : null;
    }

    // Conta financeira padrão V4 (nunca em Parceria!)
    const contaPadrao = meio === 'parceria' ? null : resolverContaPadrao?.(meio) || null;

    // Valor final desta forma (se residual ou única forma sem valor explícito, calcula saldo restante)
    const jaAlocado = formas.reduce((acc, f) => acc + f.valorCentavos, 0);
    let valorFormaCentavos = valorExtraidoCentavos ?? Math.max(0, valorFinalAlvoCentavos - jaAlocado);
    if (isSaldoResidual && valorExtraidoCentavos == null) {
      valorFormaCentavos = Math.max(0, valorFinalAlvoCentavos - jaAlocado);
    }

    // Se entrada parcial informou valor recebido maior que o valor da entrada, ajusta alerta
    if (valorRecebidoCentavos != null && valorRecebidoCentavos >= valorFormaCentavos && valorFormaCentavos > 0) {
      situacao = 'recebido';
      valorRecebidoCentavos = valorFormaCentavos;
    }

    const modoValor: 'automatico' | 'manual' =
      isSaldoResidual || valorExtraidoCentavos == null ? 'automatico' : 'manual';

    const dataPrimeiraParcela =
      dataSeg?.dataIso ||
      (qtdParcelas && qtdParcelas > 1
        ? adicionarMesesCalendarioIso(dataEntradaIso || hojeIso, 1)
        : hojeIso);

    if (qtdParcelas && qtdParcelas > 1 && !dataSeg && meio !== 'cartao_credito') {
      alertas.push({
        id: gerarIdEstavel('alerta_venc_padrao'),
        tipo: 'padrao_adotado',
        severidade: 'info',
        titulo: `1º vencimento padrão: ${formatarDataIsoParaBr(dataPrimeiraParcela)}`,
        detalhe: `Nenhuma data inicial foi informada para ${LABELS_MEIO_PAGAMENTO[meio]} (${qtdParcelas}x); adotamos 1 mês após hoje (editável).`,
      });
    }

    const forma = criarFormaPagamento({
      meio,
      finalidade: isEntrada ? 'entrada' : isSaldoResidual ? 'saldo' : formas.length > 0 ? 'complemento' : null,
      modoValor,
      valorCentavos: valorFormaCentavos,
      quantidadeParcelas: qtdParcelas || 1,
      frequencia:
        qtdParcelas && qtdParcelas > 1
          ? freqSeg?.frequencia || 'mensal'
          : freqSeg?.frequencia || 'unico',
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

  // Se o texto tinha apenas valor total sem especificar meio (ex.: "5 mil em 10x"), cria forma única
  if (formas.length === 0 && valorFinalAlvoCentavos > 0) {
    const qtd = extrairQuantidadeParcelasDaFrase(textoBloco) || 1;
    const meio = detectarMeioPagamentoNaFrase(textoBloco, qtd) || (qtd > 1 ? 'cartao_credito' : 'pix');
    const contaPadrao = meio === 'parceria' ? null : resolverContaPadrao?.(meio) || null;
    const fUnica = criarFormaPagamento({
      meio,
      finalidade: qtd === 1 ? 'entrada' : null,
      modoValor: 'automatico',
      valorCentavos: valorFinalAlvoCentavos,
      quantidadeParcelas: qtd,
      frequencia: qtd > 1 ? freqGlobal?.frequencia || 'mensal' : 'unico',
      intervaloDiasPersonalizado: freqGlobal?.intervaloDiasPersonalizado || null,
      dataPrevista: dataGlobal?.dataIso || hojeIso,
      diaVencimento: dataGlobal?.diaFixo || null,
      contaFinanceiraId: meio === 'parceria' ? null : contaPadrao?.id || null,
      contaFinanceiraNome: meio === 'parceria' ? null : contaPadrao?.nome || null,
    });
    formas.push(aplicarAjusteCentavosUltimaParcela(fUnica));
  }

  // Se entrada = 100% e existe forma residual com valor 0, remove a forma zerada (Regra Seção 1 V4.1.0)
  const formasLimpas =
    formas.length > 1 ? formas.filter((f) => f.valorCentavos > 0 || f.modoValor === 'manual') : formas;

  const prop = montarPropostaCanonica({
    indiceProposta,
    valorBaseCentavos: valorBase > 0 ? valorBase : formasLimpas.reduce((s, f) => s + f.valorCentavos, 0),
    descontoCentavos,
    acrescimoCentavos,
    formas: formasLimpas,
  });

  return {
    proposta: prop,
    descontoExplicitoCentavos: descontoCentavos,
    acrescimoExplicitoCentavos: acrescimoCentavos,
    valorTotalInformadoCentavos,
    alertas,
  };
}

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

  // Passa pelo motor determinístico oficial e reaplica ajuste de centavos na última parcela
  const recalculada = recalcularPropostaComercial(bruta);
  const comUltimaAjustada: PropostaComercialCanonica = {
    ...recalculada,
    formas: recalculada.formas.map((f) => aplicarAjusteCentavosUltimaParcela(f)),
  };
  comUltimaAjustada.titulo = gerarTituloAutomaticoProposta(comUltimaAjustada, params.indiceProposta);
  return comUltimaAjustada;
}

/**
 * Divide uma frase de pagamento em segmentos independentes sem quebrar "dois mil e quinhentos"
 * nem "entrada de dois mil, mas recebeu apenas mil".
 */
function segmentarClausulasPagamento(texto: string): string[] {
  // Protege conectivos internos de números por extenso e recebimento parcial
  let protegido = texto
    .replace(/\b(mil|cem|cento|duzentos|trezentos|quatrocentos|quinhentos|seiscentos|setecentos|oitocentos|novecentos|vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa|um|uma|dois|duas|tres|três|quatro|cinco|seis|sete|oito|nove|dez|\d+)\s+e\s+(?=(?:mei[oa]|cem|cento|duzentos|trezentos|quatrocentos|quinhentos|seiscentos|setecentos|oitocentos|novecentos|vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa|um|uma|dois|duas|tres|três|quatro|cinco|seis|sete|oito|nove|\d{2,3})\b)/gi, '$1 __E_NUM__ ')
    .replace(/(?:,\s*|\s+)(mas\s+(?:recebeu|pagou|quitou))/gi, ' __PARCIAL__ $1');

  // Divide antes de "e o restante" / "e restante" / "e saldo" / "e mais" / "; " / "," seguido de novo valor ou meio
  const partes = protegido
    .split(
      /\s*(?:;\s*|\be\s+(?=(?:o\s+)?(?:restante|resto|saldo|diferen[cç]a|divide|dividido|mais\s|entrada|pix|cart[aã]o|boleto|dinheiro|parceria|capim|\d|um\b|uma\b|dois\b|duas\b|tr[eê]s\b|quatro\b|cinco\b|seis\b|sete\b|oito\b|nove\b|dez\b|mil\b|quinhentos\b))|,\s*(?=(?:o\s+)?(?:restante|resto|saldo|entrada|sinal|pix|cart[aã]o|boleto|dinheiro|parceria|capim|\d|mil\b|dois\b|tr[eê]s\b|quatro\b|cinco\b|seis\b|sete\b|oito\b|nove\b|dez\b|quinhentos\b|quarenta\b|trinta\b|vinte\b|cinquenta\b|com\s+\d|com\s+mil\b|com\s+entrada|mais\s)))\s*/i
    )
    .map((p) => p.replace(/__E_NUM__/g, 'e').replace(/__PARCIAL__/g, ', ').trim())
    .filter(Boolean);

  // Reacopla cláusulas que são apenas modificadores de data/frequência/status ao segmento anterior
  const consolidados: string[] = [];
  for (const parte of partes) {
    const pNorm = normalizarTextoBusca(parte);
    const ehApenasModificador =
      consolidados.length > 0 &&
      /^(?:comecando|a\s+partir|todo\s+dia|a\s+cada|de\s+\d+\s+em|de\s+quinze|mensal|mensais|sem\s+juros|entrada\s+(?:ja\s+pag|ainda\s+pendente|pendente)|ja\s+pag[ao]|ainda\s+pendente|mas\s+recebeu|recebeu\s+apenas)/.test(
        pNorm
      ) &&
      !/\b(?:restante|saldo|cart[aã]o|boleto|dinheiro|parceria|capim)\b/.test(pNorm);

    if (ehApenasModificador) {
      consolidados[consolidados.length - 1] = `${consolidados[consolidados.length - 1]}, ${parte}`;
    } else {
      consolidados.push(parte);
    }
  }

  return consolidados;
}

// ============================================================================
// 9. EXTRAÇÃO DE MÚLTIPLAS PROPOSTAS (SEÇÃO 12)
// ============================================================================

function dividirEmBlocosDePropostas(texto: string): string[] {
  const marcadorRegex =
    /(?:^|[.\n;]\s*)(?:(?:primeira|segunda|terceira|quarta|1[ªa°]?|2[ªa°]?|3[ªa°]?|4[ªa°]?)\s+op[cç][aã]o|op[cç][aã]o\s+(?:1|2|3|4|um|uma|dois|duas|tr[eê]s)|proposta\s+(?:1|2|3|4))\s*[:\-–]?\s*/gi;

  const matches = [...texto.matchAll(marcadorRegex)];
  if (matches.length >= 2) {
    const blocos: string[] = [];
    for (let i = 0; i < matches.length; i++) {
      const start = (matches[i].index ?? 0) + matches[i][0].length;
      const end = i + 1 < matches.length ? (matches[i + 1].index ?? texto.length) : texto.length;
      const bloco = texto.slice(start, end).trim().replace(/[.;]+$/, '').trim();
      if (bloco) blocos.push(bloco);
    }
    if (blocos.length >= 2) return blocos;
  }

  // Fallback: "ou então ..." / "ou parcelado ..."
  const mOu = texto.split(/\s+(?:ou\s+ent[aã]o|ou\s+como\s+segunda\s+op[cç][aã]o)\s*[:,-]?\s*/i);
  if (mOu.length >= 2) {
    return mOu.map((s) => s.trim()).filter(Boolean);
  }

  return [texto.trim()];
}

// ============================================================================
// 10. EXTRAÇÃO DE PROCEDIMENTOS NO MODO COMPLETO (SEÇÕES 3 E 11)
// ============================================================================

function extrairItensModoCompleto(
  texto: string,
  catalogo: ProcedimentoCatalogoRef[],
  alertas: AlertaInterpretacaoInteligente[]
): { itens: ItemInterpretadoInteligente[]; textoPagamento: string } {
  // Remove bloco de observações antes
  const semObs = texto.replace(/\b(?:observa[cç][aã]o|observa[cç][oõ]es|obs\.?)\s*[:\-]\s*.+$/i, '').trim();

  // Separa parte de procedimentos da parte de pagamento quando houver delimitadores claros
  const idxPag = semObs.search(
    /\b(?:primeira\s+op[cç][aã]o|op[cç][aã]o\s+1|pagamento\s*[:\-]|pagando|forma\s+de\s+pagamento|com\s+entrada|entrada\s+de|sendo\s+\d|sendo\s+mil|sendo\s+dois|à\s+vista|a\s+vista|no\s+pix|no\s+cart[aã]o|tudo\s+por\s+parceria|metade\s+agora)\b/i
  );

  const parteProcs = idxPag > 0 ? semObs.slice(0, idxPag).trim().replace(/[,.;:-]+$/, '') : semObs;
  const textoPagamento = idxPag > 0 ? semObs.slice(idxPag).trim() : semObs;

  const itens: ItemInterpretadoInteligente[] = [];

  // Tenta extrair itens separados por "+", ",", "e" dentro da parte de procedimentos
  const candidatosTexto = parteProcs
    .replace(/^(?:or[cç]amento|tratamento|plano)\s+(?:de|para|com)\s+/i, '')
    .split(/\s*(?:\+|;|\be\s+(?=\d|um\b|uma\b|duas\b|dois\b|clareamento|gengivoplastia|lente|limpeza|profilaxia|canal|implante|restaura|extra|avalia|placa)|,\s*(?=[a-zA-ZÀ-ÿ0-9]))\s*/i)
    .map((s) => s.trim())
    .filter((s) => s.length >= 3);

  for (const cand of candidatosTexto) {
    const cNorm = normalizarTextoBusca(cand);
    // Pula trechos puramente financeiros ("desconto de 500", "2 mil de entrada", "total de 5 mil")
    if (
      /^(?:desconto|entrada|restante|saldo|total|valor|pix|cart[aã]o|boleto|dinheiro|parceria|capim|\d+\s*(?:x|vezes|parcelas|%|reais|mil))/.test(
        cNorm
      )
    ) {
      continue;
    }

    // Extrai quantidade inicial ("8 lentes superiores", "2 sessões de clareamento")
    let quantidade = 1;
    let restoNome = cand;
    const mQtdDig = cand.match(/^(\d{1,2})\s+(?:unidades?\s+de\s+|elementos?\s+de\s+|sess[oõ]es?\s+de\s+)?(.+)/i);
    if (mQtdDig) {
      const q = Number(mQtdDig[1]);
      if (q >= 1 && q <= 32 && !/^(?:mil|reais?|%|por\s+cento)/i.test(mQtdDig[2])) {
        quantidade = q;
        restoNome = mQtdDig[2].trim();
      }
    } else {
      const mQtdExt = cand.match(/^(duas|dois|tr[eê]s|quatro|cinco|seis|sete|oito|nove|dez)\s+(.+)/i);
      if (mQtdExt && !/^(?:mil|reais?|por\s+cento|vezes|parcelas)/i.test(mQtdExt[2])) {
        const q = parseNumeroExtensoPtBr(mQtdExt[1])?.valor;
        if (q && q >= 1 && q <= 32) {
          quantidade = Math.round(q);
          restoNome = mQtdExt[2].trim();
        }
      }
    }

    // Extrai valor explícito do item ("lentes superiores por 5 mil", "clareamento 800 reais", "8 lentes a 600 cada")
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
      const mPor = restoNome.match(/(.+?)\s+(?:por|de|no\s+valor\s+de|valor\s+de|r\$)\s*(.+)$/i);
      if (mPor && mPor[1].trim().length >= 3) {
        const vTot = extrairValorCentavosDaFrase(mPor[2]);
        if (vTot && vTot.centavos > 0) {
          restoNome = mPor[1].trim();
          valorTotalItemCentavos = vTot.centavos;
          valorUnitarioCentavos = Math.round(vTot.centavos / quantidade);
          origemValor = 'informado';
        }
      } else {
        const vSolto = extrairValorCentavosDaFrase(restoNome);
        if (vSolto && vSolto.centavos >= 5000) {
          valorTotalItemCentavos = vSolto.centavos;
          valorUnitarioCentavos = Math.round(vSolto.centavos / quantidade);
          restoNome = restoNome.replace(new RegExp(vSolto.raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), '').trim();
          origemValor = 'informado';
        }
      }
    }

    // Limpa preposições finais soltas do nome
    restoNome = restoNome.replace(/\s+(?:de|por|com|no|na|em|a|r\$)$/i, '').trim();
    if (restoNome.length < 3) continue;

    // Busca no catálogo de procedimentos (Seção 11)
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
          detalhe: `Encontramos ${candidatos.length} procedimentos semelhantes no catálogo. Selecione o desejado na prévia antes de aplicar.`,
          perguntaConfirmacao: `Qual procedimento do catálogo corresponde a "${restoNome}"?`,
        });
      }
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

  // Se nenhum item nomeado foi extraído mas houve um valor total explícito no modo completo, cria item genérico revisável
  if (itens.length === 0) {
    const valGeral = extrairValorCentavosDaFrase(semObs);
    if (valGeral && valGeral.centavos > 0) {
      itens.push({
        id: gerarIdEstavel('item_int'),
        nome: 'Tratamento Odontológico Personalizado',
        quantidade: 1,
        valorUnitarioCentavos: valGeral.centavos,
        valorUnitario: centavosParaReais(valGeral.centavos),
        valorTotalCentavos: valGeral.centavos,
        origemValor: 'informado',
      });
      alertas.push({
        id: gerarIdEstavel('alerta_item_gen'),
        tipo: 'padrao_adotado',
        severidade: 'alerta',
        titulo: 'Procedimento não especificado nominalmente',
        detalhe: 'Nenhum procedimento do catálogo foi citado. Criamos um item editável com o valor total informado.',
        perguntaConfirmacao: 'Deseja renomear ou escolher o procedimento do catálogo após aplicar?',
      });
    }
  }

  return { itens, textoPagamento };
}

// ============================================================================
// 11. ALTERAÇÃO INCREMENTAL EM PROPOSTA EXISTENTE (SEÇÃO 13)
// ============================================================================

export function detectarComandoAlteracaoIncremental(texto: string): boolean {
  const norm = normalizarTextoBusca(texto);
  return /\b(?:muda|mudar|altera|alterar|troca|trocar|substitui|substituir|coloca\s+o\s+restante|coloca\s+mais\s+uma|adiciona\s+(?:mais\s+)?uma\s+op|da\s+mais|dar\s+mais|aplica\s+mais|marca\s+a\s+entrada|marcar\s+a\s+entrada|comeca\s+as\s+parcelas|comecar\s+as\s+parcelas)\b/.test(
    norm
  );
}

function aplicarAlteracaoIncremental(params: {
  texto: string;
  propostasAtuais: PropostaComercialCanonica[];
  propostaAtivaId: string | null;
  hojeIso: string;
  valorReferenciaCentavos: number;
  resolverContaPadrao?: ContaPadraoResolver;
}): {
  propostas: PropostaComercialCanonica[];
  propostaPadraoId: string | null;
  comparativo: ComparativoAlteracaoInteligente[];
  alertas: AlertaInterpretacaoInteligente[];
} {
  const { texto, propostasAtuais, hojeIso, resolverContaPadrao } = params;
  const norm = normalizarTextoBusca(texto);
  const comparativo: ComparativoAlteracaoInteligente[] = [];
  const alertas: AlertaInterpretacaoInteligente[] = [];

  const propostasClonadas: PropostaComercialCanonica[] = JSON.parse(JSON.stringify(propostasAtuais));
  let idxAlvo = Math.max(
    0,
    propostasClonadas.findIndex((p) => p.id === params.propostaAtivaId || p.padrao)
  );
  // Se o comando cita "entrada" e a proposta ativa não tem entrada, mas outra proposta tem, seleciona-a automaticamente
  if (
    !params.propostaAtivaId &&
    /\bentrada\b/.test(norm) &&
    !propostasClonadas[idxAlvo]?.formas.some((f) => f.finalidade === 'entrada')
  ) {
    const idxComEntrada = propostasClonadas.findIndex((p) => p.formas.some((f) => f.finalidade === 'entrada'));
    if (idxComEntrada >= 0) idxAlvo = idxComEntrada;
  }
  let alvo = propostasClonadas[idxAlvo];
  if (!alvo) {
    return { propostas: propostasClonadas, propostaPadraoId: null, comparativo, alertas };
  }

  // Caso especial: "coloca mais uma opção à vista" / "adiciona mais uma opção ..."
  if (/\b(?:coloca|adiciona|cria|inclui)\s+(?:mais\s+)?uma\s+op[cç][aã]o\b/.test(norm)) {
    const subTexto = texto.replace(/^.*?\bop[cç][aã]o\b\s*/i, '').trim() || 'à vista no PIX';
    const novaRes = interpretarBlocoProposta({
      textoBloco: subTexto,
      indiceProposta: propostasClonadas.length,
      valorBaseCentavos: alvo.valorBaseCentavos || params.valorReferenciaCentavos,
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
      comparativo,
      alertas: [...alertas, ...novaRes.alertas],
    };
  }

  // Helper para localizar forma de entrada e forma de saldo sem tocar nas demais
  const idxEntrada = alvo.formas.findIndex((f) => f.finalidade === 'entrada');
  const idxSaldo = alvo.formas.findIndex((f, i) => i !== idxEntrada && (f.modoValor === 'automatico' || f.finalidade === 'saldo'));
  const idxRestante = idxSaldo >= 0 ? idxSaldo : alvo.formas.length > 1 ? alvo.formas.length - 1 : 0;

  // 1. "dá mais quinhentos de desconto" / "aplica 10% de desconto"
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
        campo: 'Desconto da proposta',
        antes: `${formatarCentavos(descAntes)} (Total ${formatarCentavos(propostasAtuais[idxAlvo].valorFinalCentavos)})`,
        depois: `${formatarCentavos(novoDesc)} (Total ${formatarCentavos(alvo.valorFinalCentavos)})`,
      });
    }
  }

  // 2. "muda a entrada para mil e quinhentos" ou "altera a entrada para 30%" (suporta comando composto com status na mesma frase!)
  const mEntradaValor = texto.match(/\bentrada\s+(?:para|pra|em|de)\s+([^,.;]+?)(?=\s+e\s+(?:marca|coloca|altera|troca|muda)|,|\.|;|$)/i);
  if (/\bentrada\b/.test(norm) && (mEntradaValor || /\b(?:muda|mudar|altera|alterar|para|pra)\b/.test(norm))) {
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
          campo: 'Entrada',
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
          // Se a proposta tinha apenas 1 forma (ex.: à vista) e agora recebeu entrada parcial, cria forma residual automática
          if (novasFormas.length === 1 && val.centavos < alvo.valorFinalCentavos) {
            const restante = alvo.valorFinalCentavos - val.centavos;
            const formaSaldo = criarFormaPagamento({
              meio: 'pix_parcelado',
              finalidade: 'saldo',
              modoValor: 'automatico',
              valorCentavos: restante,
              quantidadeParcelas: 1,
              dataPrevista: adicionarMesesCalendarioIso(hojeIso, 1),
              situacao: 'a_vencer',
            });
            novasFormas = [...novasFormas, formaSaldo];
          }
          alvo = redistribuirSaldoAutomatico({ ...alvo, formas: novasFormas });
          comparativo.push({
            campo: 'Valor da entrada',
            antes: antesStr,
            depois: formatarCentavos(val.centavos),
          });
        }
      }
    }
  }

  // 3. "marca a entrada como pendente" / "marca a entrada como paga/quitada"
  if (/\bentrada\b/.test(norm) && /\b(?:pendente|a\s+vencer|quitad[ao]|pag[ao]|recebid[ao])\b/.test(norm)) {
    const idxEntAtual = alvo.formas.findIndex((f) => f.finalidade === 'entrada');
    const idxEnt = idxEntAtual >= 0 ? idxEntAtual : 0;
    const fEnt = alvo.formas[idxEnt];
    if (fEnt && isMeioPagamentoDiretoClinica(fEnt.meio)) {
      const querPendente = /\b(?:pendente|a\s+vencer)\b/.test(norm);
      const novaSit: SituacaoPagamentoCanonico = querPendente ? 'a_vencer' : 'recebido';
      const antesLabel = obterLabelSituacao(fEnt.situacao);
      const novasFormas = alvo.formas.map((f, i) =>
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
      );
      alvo = { ...alvo, formas: novasFormas };
      if (antesLabel !== obterLabelSituacao(novaSit)) {
        comparativo.push({
          campo: 'Status da entrada',
          antes: antesLabel,
          depois: obterLabelSituacao(novaSit),
        });
      } else {
        comparativo.push({
          campo: 'Status da entrada',
          antes: `${antesLabel} (mantido)`,
          depois: obterLabelSituacao(novaSit),
        });
      }
    }
  }

  // 4. "troca o cartão por PIX Parcelado"
  const mTroca = texto.match(/\b(?:troca|trocar|muda|mudar|substitui|substituir)\s+(?:o\s+|a\s+)?(.+?)\s+(?:por|para|pelo|pela)\s+(.+)/i);
  if (mTroca) {
    const meioDe = detectarMeioPagamentoNaFrase(mTroca[1]);
    const meioPara = detectarMeioPagamentoNaFrase(mTroca[2], alvo.formas[idxRestante]?.quantidadeParcelas);
    if (meioPara && (!meioDe || meioDe !== meioPara)) {
      const idxAlvoForma = meioDe
        ? alvo.formas.findIndex((f) => f.meio === meioDe)
        : idxRestante;
      if (idxAlvoForma >= 0) {
        const fAnt = alvo.formas[idxAlvoForma];
        const contaNova = meioPara === 'parceria' ? null : resolverContaPadrao?.(meioPara) || null;
        const qtdNova =
          meioPara === 'pix' || meioPara === 'dinheiro' || meioPara === 'parceria'
            ? 1
            : fAnt.quantidadeParcelas;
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
        // Preserva datas editadas manualmente se quantidade de parcelas não mudou!
        if (qtdNova === fAnt.parcelas.length) {
          formaSubst.parcelas = formaSubst.parcelas.map((p, idx) =>
            fAnt.parcelas[idx]?.dataEditadaManualmente
              ? {
                  ...p,
                  dataVencimento: fAnt.parcelas[idx].dataVencimento,
                  dataEditadaManualmente: true,
                }
              : p
          );
        }
        alvo = {
          ...alvo,
          formas: alvo.formas.map((f, i) => (i === idxAlvoForma ? aplicarAjusteCentavosUltimaParcela(formaSubst) : f)),
        };
        comparativo.push({
          campo: `Modalidade (#${idxAlvoForma + 1})`,
          antes: LABELS_MEIO_PAGAMENTO[fAnt.meio],
          depois: LABELS_MEIO_PAGAMENTO[meioPara],
        });
      }
    }
  }

  // 5. "coloca o restante em seis vezes" / "muda para 6 parcelas"
  const qtdNova = extrairQuantidadeParcelasDaFrase(texto);
  if (qtdNova && qtdNova >= 1 && /\b(?:restante|saldo|parcela|vezes|x)\b/.test(norm)) {
    const fAlvo = alvo.formas[idxRestante];
    if (fAlvo && fAlvo.quantidadeParcelas !== qtdNova) {
      const meioAjustado: MeioPagamentoCanonico =
        fAlvo.meio === 'pix' && qtdNova > 1 ? 'pix_parcelado' : fAlvo.meio;
      const antesParc = `${fAlvo.quantidadeParcelas}x (${LABELS_MEIO_PAGAMENTO[fAlvo.meio]})`;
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
        campo: 'Parcelamento do saldo',
        antes: antesParc,
        depois: `${qtdNova}x (${LABELS_MEIO_PAGAMENTO[meioAjustado]})`,
      });
    }
  }

  // 6. "altera o intervalo para quinze dias" / "muda periodicidade para mensal"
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
      const formaAtualizada = aplicarAjusteCentavosUltimaParcela({
        ...formaBaseNovaFreq,
        parcelas: parcelasAtualizadas,
      });
      alvo = {
        ...alvo,
        formas: alvo.formas.map((f, i) => (i === idxRestante ? formaAtualizada : f)),
      };
      comparativo.push({
        campo: 'Periodicidade das parcelas',
        antes: antesFreq,
        depois: novaFreq.descricao,
      });
    }
  }

  // 7. "começa as parcelas no dia vinte" / "muda o vencimento para 20/01/2027"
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
      const formaAtualizada = aplicarAjusteCentavosUltimaParcela({
        ...formaBaseNovaData,
        parcelas: parcelasAtualizadas,
      });
      alvo = {
        ...alvo,
        formas: alvo.formas.map((f, i) => (i === idxRestante ? formaAtualizada : f)),
      };
      comparativo.push({
        campo: 'Data inicial das parcelas',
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
      severidade: 'alerta',
      titulo: 'Nenhuma alteração específica identificada no comando',
      detalhe: 'Informe claramente o que deseja alterar (ex.: "muda a entrada para 1.500", "coloca o restante em 6x", "troca cartão por PIX Parcelado").',
    });
  }

  return {
    propostas: propostasClonadas,
    propostaPadraoId: propostasClonadas.find((p) => p.padrao)?.id || propostasClonadas[0]?.id || null,
    comparativo,
    alertas,
  };
}

// ============================================================================
// 12. ORQUESTRADOR PRINCIPAL (PONTO DE ENTRADA ÚNICO)
// ============================================================================

export function interpretarComandoOrcamento(
  textoEntrada: string,
  contexto: ContextoInterpretacaoInteligente
): ResultadoInterpretacaoInteligente {
  const textoLimpo = String(textoEntrada || '').trim();
  const hojeIso = contexto.dataReferenciaIso || obterHojeMaceioIso();
  const origemEntrada = contexto.origemEntrada || 'texto';
  const alertas: AlertaInterpretacaoInteligente[] = [];
  const errosBloqueantes: string[] = [];

  if (!textoLimpo) {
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
      alertas: [],
      errosBloqueantes: ['Digite ou grave a negociação antes de interpretar.'],
      comparativoAlteracoes: [],
      metadados: {
        fusoHorario: 'America/Maceio',
        dataReferenciaIso: hojeIso,
        motor: 'deterministico_local_v420',
        requerConfirmacaoManual: false,
      },
    };
  }

  // Alertas de confiança de áudio (números confusáveis 15/50, 100/1000, 600/6000)
  alertas.push(...detectarAlertasConfiancaAudio(textoLimpo, origemEntrada));

  const observacoesSugeridas = extrairObservacoes(textoLimpo);
  const textoSemObs = observacoesSugeridas
    ? textoLimpo.replace(/\b(?:observa[cç][aã]o|observa[cç][oõ]es|obs\.?)\s*[:\-]\s*.+$/i, '').trim()
    : textoLimpo;

  // Decide modo efetivo (auto-detecta alteração incremental se estiver em modo 'pagamento' com propostas existentes)
  const temPropostasExistentes = Array.isArray(contexto.propostasAtuais) && contexto.propostasAtuais.length > 0;
  const modoEfetivo: ModoOrcamentoInteligente =
    contexto.modo === 'alterar' ||
    (contexto.modo === 'pagamento' && temPropostasExistentes && detectarComandoAlteracaoIncremental(textoSemObs))
      ? 'alterar'
      : contexto.modo;

  // === MODO ALTERAR PROPOSTA EXISTENTE (SEÇÃO 13) ===
  if (modoEfetivo === 'alterar' && temPropostasExistentes) {
    const resAlt = aplicarAlteracaoIncremental({
      texto: textoSemObs,
      propostasAtuais: contexto.propostasAtuais!,
      propostaAtivaId: contexto.propostaAtivaId || null,
      hojeIso,
      valorReferenciaCentavos: contexto.valorReferenciaCentavos || 0,
      resolverContaPadrao: contexto.resolverContaPadrao,
    });
    alertas.push(...resAlt.alertas);
    return finalizarResultadoValidado({
      modoAplicado: 'alterar',
      textoNormalizado: textoLimpo,
      itensInterpretados: null,
      subtotalCentavos: contexto.valorReferenciaCentavos || resAlt.propostas[0]?.valorBaseCentavos || 0,
      descontoGlobalCentavos: contexto.descontoAtualCentavos || 0,
      propostas: resAlt.propostas,
      propostaPadraoId: resAlt.propostaPadraoId,
      observacoesSugeridas,
      alertas,
      errosBloqueantes,
      comparativoAlteracoes: resAlt.comparativo,
      hojeIso,
    });
  }

  // === MODO 2: CRIAR ORÇAMENTO COMPLETO ===
  let itensInterpretados: ItemInterpretadoInteligente[] | null = null;
  let textoParaPropostas = textoSemObs;
  let subtotalCentavos = Math.max(0, Math.round(contexto.valorReferenciaCentavos || 0));
  let descontoGlobalCentavos = Math.max(0, Math.round(contexto.descontoAtualCentavos || 0));
  let tituloSugerido: string | null = null;

  if (modoEfetivo === 'completo') {
    const extracao = extrairItensModoCompleto(
      textoSemObs,
      contexto.procedimentosCatalogo || [],
      alertas
    );
    itensInterpretados = extracao.itens;
    textoParaPropostas = extracao.textoPagamento;
    subtotalCentavos = calcularSubtotalItensCentavos(
      itensInterpretados.map((it) => ({ quantidade: it.quantidade, valor: it.valorUnitario }))
    );
    if (itensInterpretados.length > 0) {
      tituloSugerido =
        itensInterpretados.length === 1
          ? `Plano de Tratamento — ${itensInterpretados[0].nome}`
          : `Plano de Tratamento — ${itensInterpretados[0].nome} + ${itensInterpretados.length - 1} item(ns)`;
    }
    descontoGlobalCentavos = 0;
  } else {
    // Modo 1 (Pagamento): preserva procedimentos e valor final atual do orçamento
    if (subtotalCentavos <= 0) {
      const valNoTexto = extrairValorCentavosDaFrase(textoSemObs);
      if (valNoTexto && valNoTexto.centavos > 0) {
        subtotalCentavos = valNoTexto.centavos;
      } else {
        errosBloqueantes.push(
          'O orçamento atual está com valor R$ 0,00. Adicione os procedimentos primeiro ou use o modo "Criar orçamento completo".'
        );
      }
    }
  }

  // Divide em 1 ou mais propostas (Seção 12)
  const blocos = dividirEmBlocosDePropostas(textoParaPropostas);

  // No modo completo com múltiplas propostas onde cada proposta traz um total diferente (ex.: 5.000 vs 5.500),
  // o valor base dos procedimentos deve acompanhar o maior valor ou o subtotal real dos itens.
  const propostasInterpretadas: PropostaComercialCanonica[] = [];
  const resultadosBlocos: ResultadoParseProposta[] = [];

  for (let i = 0; i < blocos.length; i++) {
    const resBloco = interpretarBlocoProposta({
      textoBloco: blocos[i],
      indiceProposta: i,
      valorBaseCentavos: subtotalCentavos,
      hojeIso,
      origemEntrada,
      resolverContaPadrao: contexto.resolverContaPadrao,
      permitirAlterarTotalPorTexto: modoEfetivo === 'completo' || blocos.length > 1,
    });
    resultadosBlocos.push(resBloco);
    alertas.push(...resBloco.alertas);
    propostasInterpretadas.push(resBloco.proposta);
  }

  // Se no modo completo o item genérico ficou sem valor mas a proposta trouxe valor total, sincroniza
  if (
    modoEfetivo === 'completo' &&
    subtotalCentavos === 0 &&
    propostasInterpretadas[0]?.valorFinalCentavos > 0
  ) {
    const valRef = propostasInterpretadas[0].valorFinalCentavos;
    subtotalCentavos = valRef;
    if (itensInterpretados && itensInterpretados.length === 1 && itensInterpretados[0].valorTotalCentavos === 0) {
      itensInterpretados[0].valorUnitarioCentavos = Math.round(valRef / itensInterpretados[0].quantidade);
      itensInterpretados[0].valorUnitario = centavosParaReais(itensInterpretados[0].valorUnitarioCentavos);
      itensInterpretados[0].valorTotalCentavos = valRef;
      itensInterpretados[0].origemValor = 'informado';
    }
  }

  const propostaPadraoId = propostasInterpretadas[0]?.id || null;

  return finalizarResultadoValidado({
    modoAplicado: modoEfetivo,
    textoNormalizado: textoLimpo,
    tituloSugerido,
    itensInterpretados,
    subtotalCentavos,
    descontoGlobalCentavos,
    propostas: propostasInterpretadas,
    propostaPadraoId,
    observacoesSugeridas,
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
  const valorFinalCentavos = propPrincipal?.valorFinalCentavos ?? Math.max(0, params.subtotalCentavos - params.descontoGlobalCentavos);

  return {
    validoParaAplicar: errosBloqueantes.length === 0 && params.propostas.length > 0 && valorFinalCentavos > 0,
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
    alertas,
    errosBloqueantes: Array.from(new Set(errosBloqueantes)),
    comparativoAlteracoes: params.comparativoAlteracoes,
    metadados: {
      fusoHorario: 'America/Maceio',
      dataReferenciaIso: params.hojeIso,
      motor: 'deterministico_local_v420',
      requerConfirmacaoManual: alertas.some((a) => a.severidade === 'alerta'),
    },
  };
}
