/**
 * V4.4.0 — MOTOR DE PREENCHIMENTO CLÍNICO INTELIGENTE POR TEXTO E ÁUDIO
 *
 * Assistente determinístico, 100% local (zero envio de dados clínicos a APIs externas,
 * custo zero, LGPD-first), projetado especificamente para documentação odontológica.
 *
 * REGRAS INEGOCIÁVEIS DE SEGURANÇA CLÍNICA:
 * 1. NUNCA inventa diagnósticos, procedimentos, medicamentos, dosagens, prescrições,
 *    materiais, riscos, consentimentos, intercorrências ou datas não informadas.
 * 2. Identifica DINAMICAMENTE apenas os campos existentes no modelo selecionado.
 * 3. Diferencia rigorosamente procedimentos PLANEJADOS de procedimentos REALIZADOS
 *    (em TCLEs pré-operatórios, jamais converte planejado em realizado).
 * 4. Jamais presume ciência, compreensão ou consentimento do paciente.
 * 5. Jamais sobrescreve campos já preenchidos sem confirmação explícita da profissional.
 * 6. Jamais emite, assina ou compartilha documentos automaticamente.
 */

import type {
  CampoVariavelModelo,
  GrupoDocumentoClinico,
} from '@/utils/centralDocumentosClinicosEngine';

export type AcaoPropostaCampo = 'preencher' | 'complementar' | 'substituir';

export interface SugestaoCampoClinico {
  id: string;
  chave: string;
  label: string;
  obrigatorio: boolean;
  tipo: 'texto' | 'textarea' | 'data';
  valorAtual: string;
  valorProposto: string;
  /** Para campos de data, também fornece o formato ISO YYYY-MM-DD para o input date único */
  valorIso?: string;
  acao: AcaoPropostaCampo;
  /** Por segurança, substituições de campos já preenchidos começam DESMARCADAS exigindo confirmação explícita */
  aceitoPorPadrao: boolean;
  origemTrecho: string;
  confianca: 'alta' | 'media';
  avisoCampo?: string;
}

export interface AlertaClinicoInterpretacao {
  id: string;
  severidade: 'info' | 'atencao' | 'contradicao';
  titulo: string;
  descricao: string;
}

export interface ResultadoOrganizacaoClinica {
  textoOrganizado: string;
  sugestoes: SugestaoCampoClinico[];
  alertas: AlertaClinicoInterpretacao[];
  camposObrigatoriosAindaFaltantes: Array<{ chave: string; label: string }>;
  elementosDentariosDetectados: string[];
  datasDetectadas: Array<{ tipo: 'procedimento' | 'retorno'; br: string; iso: string }>;
  modoComplementarDetectado: boolean;
  estatisticas: {
    correcoesOrtograficas: number;
    camposIdentificados: number;
    camposComSobrescritaProtegida: number;
  };
}

export interface ContextoOrganizacaoClinica {
  textoBruto: string;
  grupoDocumento: GrupoDocumentoClinico;
  codigoCatalogo?: string;
  camposModelo: CampoVariavelModelo[];
  usaDataRetorno?: boolean;
  valoresAtuais?: Record<string, string>;
  dataProcedimentoAtualIso?: string;
  dataRetornoAtualIso?: string;
  /** Quando true, força interpretação incremental sobre campos já existentes */
  modoComplementar?: boolean;
}

// =============================================================================
// 1. CORREÇÃO ORTOGRÁFICA SEGURA COM PRESERVAÇÃO DA TERMINOLOGIA ODONTOLÓGICA
// =============================================================================

const CORRECOES_ODONTOLOGICAS: Array<[RegExp, string]> = [
  [/\bcirugia\b/gi, 'cirurgia'],
  [/\bcirugico\b/gi, 'cirúrgico'],
  [/\bcirugica\b/gi, 'cirúrgica'],
  [/\bperioodontal\b/gi, 'periodontal'],
  [/\bperidontal\b/gi, 'periodontal'],
  [/\bperiodontite\b/gi, 'periodontite'],
  [/\bgengivoplasti\b/gi, 'gengivoplastia'],
  [/\bgengivectomi\b/gi, 'gengivectomia'],
  [/\bosteotmia\b/gi, 'osteotomia'],
  [/\bosteoplastia\b/gi, 'osteoplastia'],
  [/\binplante\b/gi, 'implante'],
  [/\binplantes\b/gi, 'implantes'],
  [/\bimplanti\b/gi, 'implante'],
  [/\bencherto\b/gi, 'enxerto'],
  [/\benchertos\b/gi, 'enxertos'],
  [/\benxerto osseo\b/gi, 'enxerto ósseo'],
  [/\benxertos osseos\b/gi, 'enxertos ósseos'],
  [/\bintervencao ossea\b/gi, 'intervenção óssea'],
  [/\bintervencao\b/gi, 'intervenção'],
  [/\bossea\b/gi, 'óssea'],
  [/\bosseo\b/gi, 'ósseo'],
  [/\bosseos\b/gi, 'ósseos'],
  [/\bosseointegracao\b/gi, 'osseointegração'],
  [/\bclareameno\b/gi, 'clareamento'],
  [/\bclareamento dentario\b/gi, 'clareamento dental'],
  [/\brezina\b/gi, 'resina'],
  [/\bresina conposta\b/gi, 'resina composta'],
  [/\blentes de resina\b/gi, 'lentes em resina'],
  [/\bsencibilidade\b/gi, 'sensibilidade'],
  [/\bsensiblidade\b/gi, 'sensibilidade'],
  [/\bparestezia\b/gi, 'parestesia'],
  [/\binflamacao\b/gi, 'inflamação'],
  [/\binfeccao\b/gi, 'infecção'],
  [/\bsangrameno\b/gi, 'sangramento'],
  [/\bcicatrizacao\b/gi, 'cicatrização'],
  [/\bhigienizacao\b/gi, 'higienização'],
  [/\bhigieneisacao\b/gi, 'higienização'],
  [/\bmanutencao\b/gi, 'manutenção'],
  [/\bcontencao\b/gi, 'contenção'],
  [/\bavaliacao\b/gi, 'avaliação'],
  [/\bdiagnostico\b/gi, 'diagnóstico'],
  [/\bprognostico\b/gi, 'prognóstico'],
  [/\bintercorrencia\b/gi, 'intercorrência'],
  [/\bintercorrencias\b/gi, 'intercorrências'],
  [/\borientacao\b/gi, 'orientação'],
  [/\borientacoes\b/gi, 'orientações'],
  [/\brecomendacao\b/gi, 'recomendação'],
  [/\brecomendacoes\b/gi, 'recomendações'],
  [/\brestauracao\b/gi, 'restauração'],
  [/\brestauracoes\b/gi, 'restaurações'],
  [/\bprotese\b/gi, 'prótese'],
  [/\bproteses\b/gi, 'próteses'],
  [/\bextracao\b/gi, 'extração'],
  [/\bexodontia\b/gi, 'exodontia'],
  [/\breabsorcao\b/gi, 'reabsorção'],
  [/\bconclusao\b/gi, 'conclusão'],
  [/\binterrupcao\b/gi, 'interrupção'],
  [/\balimentacao\b/gi, 'alimentação'],
  [/\bobservacao\b/gi, 'observação'],
  [/\bobservacoes\b/gi, 'observações'],
  [/\bregiao\b/gi, 'região'],
  [/\bregioes\b/gi, 'regiões'],
  [/\bpos-operatorio\b/gi, 'pós-operatório'],
  [/\bpos operatorio\b/gi, 'pós-operatório'],
  [/\bpre-operatorio\b/gi, 'pré-operatório'],
  [/\bpre operatorio\b/gi, 'pré-operatório'],
  [/\bpos-procedimento\b/gi, 'pós-procedimento'],
  [/\bpos procedimento\b/gi, 'pós-procedimento'],
  [/\banestezia\b/gi, 'anestesia'],
  [/\bnao\b/gi, 'não'],
  [/\btambem\b/gi, 'também'],
  [/\bapos\b/gi, 'após'],
  [/\bate\b/gi, 'até'],
  [/\bsera\b/gi, 'será'],
  [/\bserao\b/gi, 'serão'],
  [/\bclinico\b/gi, 'clínico'],
  [/\bclinica\b/gi, 'clínica'],
  [/\bestetico\b/gi, 'estético'],
  [/\bestetica\b/gi, 'estética'],
  [/\btecnica\b/gi, 'técnica'],
  [/\btecnicas\b/gi, 'técnicas'],
  [/\bduvidas\b/gi, 'dúvidas'],
  [/\bduvida\b/gi, 'dúvida'],
  [/\bconsequencias\b/gi, 'consequências'],
  [/\bbeneficios\b/gi, 'benefícios'],
  [/\bnecessario\b/gi, 'necessário'],
  [/\bnecessarios\b/gi, 'necessários'],
  [/\bprevio\b/gi, 'prévio'],
  [/\bprevia\b/gi, 'prévia'],
  [/\bprevios\b/gi, 'prévios'],
  [/\bfrequencia\b/gi, 'frequência'],
  [/\bausencia\b/gi, 'ausência'],
  [/\bjustificativa\b/gi, 'justificativa'],
  [/\bmanifestacao\b/gi, 'manifestação'],
  [/\brecuzou\b/gi, 'recusou'],
  [/\brecuza\b/gi, 'recusa'],
  [/\bcompressao\b/gi, 'compressão'],
  [/\binchaco\b/gi, 'inchaço'],
  [/\bdesconforto\b/gi, 'desconforto'],
  [/\bsutura\b/gi, 'sutura'],
  [/\bescovacao\b/gi, 'escovação'],
  [/\bpigmentacao\b/gi, 'pigmentação'],
  [/\boclusao\b/gi, 'oclusão'],
  [/\bestavel\b/gi, 'estável'],
  [/\bfuncao\b/gi, 'função'],
  [/\binstalacao\b/gi, 'instalação'],
  [/\bdentaria\b/gi, 'dentária'],
  [/\bdentario\b/gi, 'dentário'],
  [/\bdentarios\b/gi, 'dentários'],
  [/\breabilitacao\b/gi, 'reabilitação'],
  [/\bmastigatoria\b/gi, 'mastigatória'],
  [/\bremovivel\b/gi, 'removível'],
  [/\bprogressao\b/gi, 'progressão'],
  [/\bmigracao\b/gi, 'migração'],
  [/\besforco\b/gi, 'esforço'],
  [/\bfisico\b/gi, 'físico'],
  [/\bconfeccao\b/gi, 'confecção'],
  [/\bceramicas\b/gi, 'cerâmicas'],
  [/\bceramica\b/gi, 'cerâmica'],
];

function preservarCapitalizacao(original: string, substituto: string): string {
  if (!original) return substituto;
  if (original === original.toUpperCase() && original.length > 1) return substituto.toUpperCase();
  if (original[0] === original[0].toUpperCase()) {
    return substituto[0].toUpperCase() + substituto.slice(1);
  }
  return substituto;
}

export function higienizarTextoClinico(textoBruto: string): {
  textoCorrigido: string;
  correcoesCount: number;
} {
  let texto = String(textoBruto || '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  let correcoesCount = 0;
  for (const [regex, correto] of CORRECOES_ODONTOLOGICAS) {
    texto = texto.replace(regex, (match) => {
      const ajustado = preservarCapitalizacao(match, correto);
      if (ajustado !== match) correcoesCount += 1;
      return ajustado;
    });
  }

  // Limpa espaços antes de pontuação mantendo datas, decimais, horários (14:30), proporções (1:100.000) e medidas intactas
  texto = texto
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/([;:])(?!\s|$|\d)/g, '$1 ');

  return { textoCorrigido: texto, correcoesCount };
}

function capitalizarFrase(s: string): string {
  const clean = s.replace(/^[\s\-•:,;.]+/, '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

function normalizarSemAcento(s: string): string {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

// =============================================================================
// 2. EXTRATOR DE ELEMENTOS DENTÁRIOS (FDI) E REGIÕES ANATÔMICAS
// =============================================================================

const DENTES_FDI_VALIDOS = new Set<number>([
  11, 12, 13, 14, 15, 16, 17, 18,
  21, 22, 23, 24, 25, 26, 27, 28,
  31, 32, 33, 34, 35, 36, 37, 38,
  41, 42, 43, 44, 45, 46, 47, 48,
  51, 52, 53, 54, 55,
  61, 62, 63, 64, 65,
  71, 72, 73, 74, 75,
  81, 82, 83, 84, 85,
]);

export function extrairElementosERegiao(texto: string): {
  elementos: string[];
  regiaoFormatada: string | null;
  regioesAnatomicas: string[];
} {
  const encontrados: string[] = [];
  const intervalos: string[] = [];
  const regioes: string[] = [];

  // 1) Intervalos explícitos: "elementos 13 ao 23", "dentes 11 a 21"
  const reIntervalo =
    /(?:elementos?(?:\s+dent[aá]rios?)?|dentes?)\s+(\d{2})\s+(?:ao|a|at[eé]|-)\s+(\d{2})\b/gi;
  let m: RegExpExecArray | null;
  while ((m = reIntervalo.exec(texto)) !== null) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (DENTES_FDI_VALIDOS.has(a) && DENTES_FDI_VALIDOS.has(b)) {
      intervalos.push(`${m[1]} ao ${m[2]}`);
      encontrados.push(m[1], m[2]);
    }
  }

  // 2) Listas explícitas: "elementos 23, 24 e 25", "elemento 25", "dente 48", "no 36 e 37"
  const reLista =
    /(?:elementos?(?:\s+dent[aá]rios?)?|dentes?|regi[aã]o\s+(?:do|dos|de)?)\s*[:\-]?\s*(\d{2}(?:\s*(?:,|e|\/)\s*\d{2})*)/gi;
  while ((m = reLista.exec(texto)) !== null) {
    const bloco = m[1];
    // Evita re-capturar intervalo já capturado
    const apos = texto.slice(m.index + m[0].length, m.index + m[0].length + 6);
    if (/^\s*(?:ao|a|at[eé])\s+\d{2}/i.test(apos)) continue;
    const nums = bloco.match(/\d{2}/g) || [];
    for (const n of nums) {
      if (DENTES_FDI_VALIDOS.has(Number(n))) {
        encontrados.push(n);
      }
    }
  }

  // 3) Regiões anatômicas expressas
  const padroesRegiao = [
    /\barcada\s+superior\s+e\s+inferior\b/gi,
    /\bambas\s+as\s+arcadas\b/gi,
    /\barcada\s+(?:superior|inferior)\b/gi,
    /\bmaxila(?:\s+(?:anterior|posterior)(?:\s+(?:direita|esquerda))?)?\b/gi,
    /\bmand[ií]bula(?:\s+(?:anterior|posterior)(?:\s+(?:direita|esquerda))?)?\b/gi,
    /\bregi[aã]o\s+(?:anterior|posterior)(?:\s+(?:superior|inferior))?(?:\s+(?:direita|esquerda))?\b/gi,
    /\bseio\s+maxilar(?:\s+(?:direito|esquerdo))?\b/gi,
  ];
  for (const re of padroesRegiao) {
    const matches = texto.match(re);
    if (matches) {
      for (const hit of matches) {
        regioes.push(capitalizarFrase(hit));
      }
    }
  }

  const unicos = Array.from(new Set(encontrados));
  const regioesUnicas = Array.from(new Set(regioes));

  const partes: string[] = [];
  if (intervalos.length > 0) {
    partes.push(`Elementos ${intervalos.join(', ')}`);
  } else if (unicos.length === 1) {
    partes.push(`Elemento ${unicos[0]}`);
  } else if (unicos.length > 1) {
    const ult = unicos[unicos.length - 1];
    partes.push(`Elementos ${unicos.slice(0, -1).join(', ')} e ${ult}`);
  }

  if (regioesUnicas.length > 0) {
    partes.push(regioesUnicas.join('; '));
  }

  return {
    elementos: unicos,
    regiaoFormatada: partes.length > 0 ? partes.join(' — ') : null,
    regioesAnatomicas: regioesUnicas,
  };
}

// =============================================================================
// 3. EXTRATOR DE DATAS EXPRESSAMENTE INFORMADAS (NUNCA INVENTA DATAS!)
// =============================================================================

const MESES_PT: Record<string, string> = {
  janeiro: '01',
  fevereiro: '02',
  marco: '03',
  abril: '04',
  maio: '05',
  junho: '06',
  julho: '07',
  agosto: '08',
  setembro: '09',
  outubro: '10',
  novembro: '11',
  dezembro: '12',
};

export function extrairDatasExplicitas(texto: string): Array<{
  tipo: 'procedimento' | 'retorno';
  br: string;
  iso: string;
  trecho: string;
}> {
  const encontradas: Array<{ tipo: 'procedimento' | 'retorno'; br: string; iso: string; trecho: string }> = [];
  const vistas = new Set<string>();

  const classificarTipo = (contextoAntes: string): 'procedimento' | 'retorno' => {
    const norm = normalizarSemAcento(contextoAntes);
    if (/\b(retorno|voltar|reavaliacao|revisao|remocao de pontos|remocao de sutura|proximo retorno)\b/.test(norm)) {
      return 'retorno';
    }
    return 'procedimento';
  };

  // Formato DD/MM/AAAA
  const reNum = /\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g;
  let m: RegExpExecArray | null;
  while ((m = reNum.exec(texto)) !== null) {
    const d = m[1].padStart(2, '0');
    const mes = m[2].padStart(2, '0');
    const ano = m[3];
    if (Number(d) >= 1 && Number(d) <= 31 && Number(mes) >= 1 && Number(mes) <= 12) {
      const ctxAntes = texto.slice(Math.max(0, m.index - 45), m.index);
      const tipo = classificarTipo(ctxAntes);
      const iso = `${ano}-${mes}-${d}`;
      const key = `${tipo}:${iso}`;
      if (!vistas.has(key)) {
        vistas.add(key);
        encontradas.push({ tipo, br: `${d}/${mes}/${ano}`, iso, trecho: `${ctxAntes.trim()} ${m[0]}`.trim() });
      }
    }
  }

  // Formato "16 de janeiro de 2027"
  const reExtenso =
    /\b(\d{1,2})\s+de\s+(janeiro|fevereiro|mar[çc]o|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\s+de\s+(\d{4})\b/gi;
  while ((m = reExtenso.exec(texto)) !== null) {
    const d = m[1].padStart(2, '0');
    const mes = MESES_PT[normalizarSemAcento(m[2])];
    const ano = m[3];
    if (mes && Number(d) >= 1 && Number(d) <= 31) {
      const ctxAntes = texto.slice(Math.max(0, m.index - 45), m.index);
      const tipo = classificarTipo(ctxAntes);
      const iso = `${ano}-${mes}-${d}`;
      const key = `${tipo}:${iso}`;
      if (!vistas.has(key)) {
        vistas.add(key);
        encontradas.push({ tipo, br: `${d}/${mes}/${ano}`, iso, trecho: `${ctxAntes.trim()} ${m[0]}`.trim() });
      }
    }
  }

  return encontradas;
}

// =============================================================================
// 4. SEGMENTAÇÃO SEMÂNTICA E CLASSIFICAÇÃO DINÂMICA POR MODELO
// =============================================================================

interface RegraSemanticaCampo {
  /** Chaves de campo compatíveis em qualquer modelo da biblioteca */
  chavesAlvo: string[];
  /** Prefixos explícitos (ex.: "Diagnóstico:", "Riscos:", "Queixa principal:") */
  prefixosExplicitos: RegExp[];
  /** Padrões de linguagem natural livre */
  padroesNaturais: RegExp[];
}

const REGRAS_SEMANTICAS: RegraSemanticaCampo[] = [
  {
    chavesAlvo: ['diagnostico'],
    prefixosExplicitos: [/^diagn[oó]stico(?:\s+cl[ií]nico)?\s*[:\-]\s*/i],
    padroesNaturais: [
      /\b(?:diagn[oó]stico\s+(?:de|cl[ií]nico)|diagnosticad[oa]\s+com|quadro\s+de|apresenta\s+(?:aus[eê]ncia|perda\s+[oó]ssea|erup[çc][aã]o\s+passiva|fratura|les[aã]o|c[aá]rie|escurecimento|desgaste|diastema|retr[aã][çc][aã]o|atrofia))\b/i,
    ],
  },
  {
    chavesAlvo: ['queixa'],
    prefixosExplicitos: [/^queixa(?:\s+principal)?\s*[:\-]\s*/i],
    padroesNaturais: [
      /\b(?:queixa(?:\s+principal)?|paciente\s+(?:relata|refere|procurou|queixa-se|veio\s+com|reclama))\b/i,
    ],
  },
  {
    chavesAlvo: ['avaliacao_clinica', 'avaliacao_final'],
    prefixosExplicitos: [
      /^avalia[çc][aã]o(?:\s+(?:cl[ií]nica|final))?\s*[:\-]\s*/i,
      /^exame\s+cl[ií]nico\s*[:\-]\s*/i,
    ],
    padroesNaturais: [
      /\b(?:ao\s+exame\s+cl[ií]nico|exame\s+(?:cl[ií]nico|f[ií]sico|intraoral|radiogr[aá]fico|tomogr[aá]fico)|avalia[çc][aã]o\s+(?:cl[ií]nica|final)|observou-se|constatou-se|sondagem|oclus[aã]o\s+est[aá]vel|cicatriza[çc][aã]o\s+satisfat[oó]ria|est[eé]tica\s+e\s+fun[çc][aã]o\s+restabelecidas)\b/i,
    ],
  },
  {
    chavesAlvo: ['procedimento_proposto', 'procedimentos_realizados', 'tratamento', 'recomendacao_recusada'],
    prefixosExplicitos: [
      /^procedimentos?\s+(?:propostos?|planejados?|realizados?|efetivamente\s+realizados?|conclu[ií]dos?)\s*[:\-]\s*/i,
      /^tratamento(?:\s+(?:proposto|em\s+curso|em\s+acompanhamento))?\s*[:\-]\s*/i,
      /^recomenda[çc][aã]o(?:\s+cl[ií]nica)?(?:\s+(?:apresentada|recusada))?\s*[:\-]\s*/i,
    ],
    padroesNaturais: [
      /\b(?:cirurgia\s+periodontal|interven[çc][aã]o\s+[oó]ssea|implante\s+dent[aá]rio|implantes|enxerto\s+[oó]sseo|levantamento\s+de\s+seio|lentes\s+em\s+resina|facetas?\s+(?:em\s+resina|cer[aâ]micas?)|lentes\s+em\s+porcelana|clareamento\s+dental|gengivoplastia|extra[çc][aã]o|exodontia|siso|tratamento\s+de\s+canal|endodontia|alinhadores?\s+invis[ií]veis?|osteotomia|osteoplastia|aumento\s+de\s+coroa|profilaxia|polimento|restauração|restaurações)\b/i,
    ],
  },
  {
    chavesAlvo: ['tecnica_cirurgica', 'tecnicas_materiais'],
    prefixosExplicitos: [
      /^t[eé]cnicas?(?:\s+(?:cir[uú]rgica|e\s+materiais|utilizadas?))?\s*[:\-]\s*/i,
      /^materiais?(?:\s+utilizados?)?\s*[:\-]\s*/i,
    ],
    padroesNaturais: [
      /\b(?:t[eé]cnica\s+(?:de|cir[uú]rgica|utilizada)|utilizad[oa]s?\s+(?:resina|fio\s+de\s+sutura|biomaterial|membrana|implante|pino|adesivo|broca|anest[eé]sico)|material\s+utilizado|materiais\s+utilizados|osteoplastia|osteotomia|sutura\s+simples|nylon\s+\d|bio-oss|straumann|neodent|resina\s+composta\s+nanoh[ií]brida)\b/i,
    ],
  },
  {
    chavesAlvo: ['beneficios_esperados'],
    prefixosExplicitos: [
      /^(?:objetivos?\s+e\s+)?benef[ií]cios?(?:\s+(?:esperados?|discutidos?))?\s*[:\-]\s*/i,
      /^objetivos?\s*[:\-]\s*/i,
    ],
    padroesNaturais: [
      /\b(?:benef[ií]cios?\s+(?:esperados?|discutidos?|incluem)|objetivo\s+(?:de|[eé])|visa\s+(?:reabilitar|devolver|melhorar|restabelecer)|restabelecimento\s+(?:est[eé]tico|funcional|mastigat[oó]rio))\b/i,
    ],
  },
  {
    chavesAlvo: ['riscos_especificos', 'riscos_recusa', 'riscos_interrupcao'],
    prefixosExplicitos: [
      /^riscos?(?:\s+(?:e\s+limita[çc][oõ]es|espec[ií]ficos?|esclarecidos?|da\s+recusa|da\s+interrup[çc][aã]o))?\s*[:\-]\s*/i,
    ],
    padroesNaturais: [
      /\b(?:riscos?\s+(?:de|incluem|esclarecidos?|explicados?|envolvidos?|da\s+recusa|da\s+interrup[çc][aã]o)|esclarecidos?\s+(?:os\s+)?riscos|limita[çc][oõ]es|falha\s+de\s+osseointegra[çc][aã]o|perda\s+do\s+enxerto|parestesia|alveolite|fratura|descolamento|manchamento|pigmenta[çc][aã]o|infec[çc][aã]o|sangramento|edema|sensibilidade\s+dent[aá]ria|progress[aã]o\s+da\s+(?:les[aã]o|doen[çc]a|perda\s+[oó]ssea))\b/i,
    ],
  },
  {
    chavesAlvo: ['alternativas_tratamento', 'alternativas', 'alternativas_encaminhamentos'],
    prefixosExplicitos: [
      /^alternativas?(?:\s+(?:de\s+tratamento|terap[eê]uticas?|apresentadas?|e\s+encaminhamentos?))?\s*[:\-]\s*/i,
    ],
    padroesNaturais: [
      /\b(?:alternativas?\s+(?:de\s+tratamento|apresentadas?|discutidas?|incluem|como)|como\s+alternativa|pr[oó]tese\s+(?:fixa|remov[ií]vel|parcial)|n[aã]o\s+interven[çc][aã]o|acompanhamento\s+conservador)\b/i,
    ],
  },
  {
    chavesAlvo: ['consequencias_nao_realizacao'],
    prefixosExplicitos: [/^consequ[eê]ncias?(?:\s+da\s+n[aã]o\s+realiza[çc][aã]o)?\s*[:\-]\s*/i],
    padroesNaturais: [
      /\b(?:consequ[eê]ncias?\s+(?:da\s+n[aã]o\s+realiza[çc][aã]o|de\s+n[aã]o\s+realizar)|caso\s+n[aã]o\s+realize|se\s+n[aã]o\s+(?:fizer|realizar)|n[aã]o\s+realizar\s+pode)\b/i,
    ],
  },
  {
    chavesAlvo: ['cuidados_necessarios', 'orientacoes_personalizadas', 'orientacoes', 'orientacoes_manutencao', 'orientacoes_continuidade'],
    prefixosExplicitos: [
      /^(?:cuidados?|orienta[çc][oõ]es?|recomenda[çc][oõ]es?|restri[çc][oõ]es?)(?:\s+(?:pr[eé]vios?|posteriores?|p[oó]s-procedimento|personalizadas?|de\s+manuten[çc][aã]o|de\s+continuidade|fornecidas?))?\s*[:\-]\s*/i,
    ],
    padroesNaturais: [
      /\b(?:orientad[oa]\s+a|orienta[çc][oõ]es?|recomenda-se|recomendado|cuidados?\s+(?:pr[eé]vios?|posteriores?|p[oó]s|de\s+manuten[çc][aã]o)|evitar\s+(?:esfor[çc]o|bochecho|alimentos|morder|fumar|tabagismo|calor|escova[çc][aã]o\s+direta)|compressa\s+fria|gelo|dieta\s+(?:l[ií]quida|pastosa|macia)|repouso|higieniza[çc][aã]o\s+delicada|uso\s+de\s+placa|polimento\s+semestral|manter\s+higiene)\b/i,
    ],
  },
  {
    chavesAlvo: ['duvidas_esclarecidas'],
    prefixosExplicitos: [/^d[uú]vidas?(?:\s+(?:apresentadas?|e\s+esclarecimentos?))?\s*[:\-]\s*/i],
    padroesNaturais: [
      /\b(?:d[uú]vidas?\s+(?:sobre|esclarecidas?|apresentadas?)|paciente\s+perguntou|esclarecidas?\s+as\s+d[uú]vidas)\b/i,
    ],
  },
  {
    chavesAlvo: ['intercorrencias'],
    prefixosExplicitos: [/^intercorr[eê]ncias?(?:\s+observadas?)?\s*[:\-]\s*/i],
    padroesNaturais: [
      /\b(?:sem\s+intercorr[eê]ncias|n[aã]o\s+houve\s+intercorr[eê]ncias|intercorr[eê]ncia|houve\s+(?:sangramento|perfura[çc][aã]o|fratura|lipo|mal-estar|edema\s+imediato|exposi[çc][aã]o))\b/i,
    ],
  },
  {
    chavesAlvo: ['condutas'],
    prefixosExplicitos: [/^condutas?(?:\s+adotadas?)?\s*[:\-]\s*/i],
    padroesNaturais: [
      /\b(?:condutas?\s+(?:adotada|cl[ií]nica)|realizada\s+(?:hemostasia|sutura|irrigação|anestesia|desinfec[çc][aã]o)|procedeu-se|adotada\s+conduta)\b/i,
    ],
  },
  {
    chavesAlvo: ['plano_acompanhamento', 'frequencia_retorno'],
    prefixosExplicitos: [
      /^plano\s+de\s+acompanhamento\s*[:\-]\s*/i,
      /^acompanhamento\s*[:\-]\s*/i,
      /^frequ[eê]ncia(?:\s+(?:individual\s+)?de\s+retorno)?\s*[:\-]\s*/i,
      /^retorno(?:\s+cl[ií]nico)?\s*[:\-]\s*/i,
    ],
    padroesNaturais: [
      /\b(?:retorno\s+(?:em|ap[oó]s|previsto|programado|agendado|para|a\s+cada)|a\s+cada\s+\d+\s+(?:dias?|semanas?|meses?)|reavalia[çc][aã]o\s+em|remo[çc][aã]o\s+(?:de\s+)?(?:pontos|sutura)\s+em|acompanhamento\s+(?:em|semestral|trimestral|anual))\b/i,
    ],
  },
  {
    chavesAlvo: ['justificativa_clinica'],
    prefixosExplicitos: [/^justificativa(?:\s+cl[ií]nica)?\s*[:\-]\s*/i],
    padroesNaturais: [/\b(?:justificativa\s+cl[ií]nica|indicado\s+por|indica[çc][aã]o\s+cl[ií]nica|necessidade\s+de\s+(?:prevenir|tratar|reabilitar))\b/i],
  },
  {
    chavesAlvo: ['manifestacao_paciente'],
    prefixosExplicitos: [/^manifesta[çc][aã]o(?:\s+do\s+paciente)?\s*[:\-]\s*/i],
    padroesNaturais: [
      /\b(?:paciente\s+(?:recusou|optou\s+por\s+n[aã]o|manifestou|relatou\s+satisfa[çc][aã]o|declarou\s+que\s+prefere|decidiu\s+adiar|informou\s+que\s+n[aã]o\s+deseja))\b/i,
    ],
  },
  {
    chavesAlvo: ['etapas_realizadas'],
    prefixosExplicitos: [/^etapas?\s+(?:efetivamente\s+)?realizadas?\s*[:\-]\s*/i],
    padroesNaturais: [/\b(?:etapas?\s+(?:realizadas?|conclu[ií]das?)|j[aá]\s+(?:foram\s+)?realizadas?)\b/i],
  },
  {
    chavesAlvo: ['etapas_pendentes'],
    prefixosExplicitos: [/^etapas?\s+pendentes?\s*[:\-]\s*/i],
    padroesNaturais: [/\b(?:etapas?\s+pendentes?|ficou\s+pendente|pendente\s+(?:a|o|de)|ainda\s+falta)\b/i],
  },
  {
    chavesAlvo: ['motivo_interrupcao'],
    prefixosExplicitos: [/^motivo(?:\s+(?:da\s+interrup[çc][aã]o|informado))?\s*[:\-]\s*/i],
    padroesNaturais: [/\b(?:motivo\s+(?:da\s+interrup[çc][aã]o|informado)|interrompeu\s+por|desistiu\s+por|motivos?\s+(?:pessoais|financeiros|viagem|mudan[çc]a))\b/i],
  },
  {
    chavesAlvo: ['horas_uso_diario'],
    prefixosExplicitos: [/^horas?\s+de\s+uso(?:\s+di[aá]rio)?\s*[:\-]\s*/i],
    padroesNaturais: [/\b(?:\d{1,2}\s*(?:a|-)\s*\d{1,2}\s*horas?\s*(?:por\s+dia|di[aá]rias?)|\d{1,2}\s*horas?\s*(?:por\s+dia|di[aá]rias?))\b/i],
  },
  {
    chavesAlvo: ['intervalo_troca'],
    prefixosExplicitos: [/^intervalo\s+de\s+troca\s*[:\-]\s*/i],
    padroesNaturais: [/\b(?:troca\s+a\s+cada\s+\d+\s+dias?|trocar\s+a\s+cada\s+\d+\s+dias?)\b/i],
  },
  {
    chavesAlvo: ['documentos_entregues', 'documentos_vinculados'],
    prefixosExplicitos: [
      /^documentos?\s+(?:entregues?|vinculados?)\s*[:\-]\s*/i,
      /^prescri[çc][oõ]es?\s+e\s+documentos?\s*[:\-]\s*/i,
    ],
    padroesNaturais: [/\b(?:entregue(?:s)?\s+(?:c[oó]pia|radiografia|tomografia|prontu[aá]rio|pdf|exames?)|prescri[çc][aã]o\s+entregue|receitu[aá]rio\s+entregue|atestado\s+emitido)\b/i],
  },
  {
    chavesAlvo: ['meio_entrega'],
    prefixosExplicitos: [/^meio\s+de\s+entrega\s*[:\-]\s*/i],
    padroesNaturais: [/\b(?:entregue\s+(?:presencialmente|impresso|por\s+whatsapp|via\s+whatsapp|por\s+e-?mail))\b/i],
  },
  {
    chavesAlvo: ['tentativas_contato'],
    prefixosExplicitos: [/^tentativas?\s+de\s+contato\s*[:\-]\s*/i],
    padroesNaturais: [/\b(?:tentativa(?:s)?\s+de\s+contato|enviado\s+whatsapp|liga[çc][aã]o\s+realizada|contato\s+telef[oô]nico)\b/i],
  },
];

function dividirEmSegmentos(texto: string): string[] {
  const linhas = texto
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const segmentos: string[] = [];
  for (const linha of linhas) {
    // Se a linha já tem rótulo explícito (ex.: "Riscos: dor, edema."), preserva inteira ou quebra apenas por ponto final seguido de nova frase
    const partes = linha
      .split(/(?<=[.!?;])\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ0-9])/)
      .map((p) => p.trim())
      .filter(Boolean);
    segmentos.push(...partes);
  }
  return segmentos;
}

function detectarComandoComplementar(texto: string, forcado?: boolean): boolean {
  if (forcado) return true;
  const norm = normalizarSemAcento(texto);
  return /^\s*(?:acrescente|acrescentar|adicione|adicionar|inclua|incluir|complemente|complementar|coloque\s+tambem|registre\s+tambem|altere|atualize|mude)\b/.test(
    norm
  );
}

function limparVerboComando(segmento: string): string {
  return segmento
    .replace(
      /^\s*(?:acrescente|acrescentar|adicione|adicionar|inclua|incluir|complemente|complementar|coloque|registre|informe)\s+(?:que\s+|tamb[eé]m\s+(?:que\s+)?)?/i,
      ''
    )
    .trim();
}

function ehTextoDeProcedimentoPlanejado(texto: string): boolean {
  const norm = normalizarSemAcento(texto);
  return /\b(planejad[oa]s?|propost[oa]s?|indicad[oa]s?|previst[oa]s?|sera\s+realizad[oa]|serao\s+realizad[oa]s|vamos\s+realizar|agendad[oa]\s+para|para\s+realizar)\b/.test(
    norm
  );
}

function ehTextoDeProcedimentoRealizado(texto: string): boolean {
  const norm = normalizarSemAcento(texto);
  return /\b(realizad[oa]s?|realizei|foi\s+feit[oa]|foram\s+feit[oa]s|executad[oa]s?|concluid[oa]s?|efetuad[oa]s?|operad[oa]s?|fizemos)\b/.test(
    norm
  );
}

// =============================================================================
// 5. FUNÇÃO PRINCIPAL — ORGANIZA TEXTO CLÍNICO DINAMICAMENTE PARA QUALQUER MODELO
// =============================================================================

export function organizarPreenchimentoClinico(
  ctx: ContextoOrganizacaoClinica
): ResultadoOrganizacaoClinica {
  const { textoCorrigido, correcoesCount } = higienizarTextoClinico(ctx.textoBruto);
  const valoresAtuais = ctx.valoresAtuais || {};
  const camposDisponiveis = new Map<string, CampoVariavelModelo>();
  for (const c of ctx.camposModelo || []) {
    camposDisponiveis.set(c.chave, c);
  }

  const alertas: AlertaClinicoInterpretacao[] = [];
  const modoComplementar = detectarComandoComplementar(textoCorrigido, ctx.modoComplementar);

  if (!textoCorrigido) {
    return {
      textoOrganizado: '',
      sugestoes: [],
      alertas: [
        {
          id: 'texto_vazio',
          severidade: 'info',
          titulo: 'Informe ou dite as informações clínicas',
          descricao: 'Descreva diagnóstico, procedimentos, elementos dentários ou orientações para organizar nos campos do modelo.',
        },
      ],
      camposObrigatoriosAindaFaltantes: (ctx.camposModelo || [])
        .filter((c) => c.obrigatorio && !String(valoresAtuais[c.chave] || '').trim())
        .map((c) => ({ chave: c.chave, label: c.label })),
      elementosDentariosDetectados: [],
      datasDetectadas: [],
      modoComplementarDetectado: modoComplementar,
      estatisticas: {
        correcoesOrtograficas: 0,
        camposIdentificados: 0,
        camposComSobrescritaProtegida: 0,
      },
    };
  }

  // Acumulador de trechos por chave de campo
  const extraidoPorChave = new Map<string, { trechos: string[]; origens: string[]; confianca: 'alta' | 'media' }>();
  const adicionarTrecho = (chave: string, trecho: string, origem: string, confianca: 'alta' | 'media') => {
    const limpo = capitalizarFrase(trecho);
    if (!limpo) return;
    const prev = extraidoPorChave.get(chave);
    if (!prev) {
      extraidoPorChave.set(chave, { trechos: [limpo], origens: [origem], confianca });
    } else {
      const jaTem = prev.trechos.some((t) => normalizarSemAcento(t) === normalizarSemAcento(limpo));
      if (!jaTem) {
        prev.trechos.push(limpo);
        prev.origens.push(origem);
      }
      if (confianca === 'alta') prev.confianca = 'alta';
    }
  };

  // A) Extrair elementos dentários e regiões anatômicas (se o modelo possuir regiao_tratada ou elementos_dentarios)
  const { elementos, regiaoFormatada, regioesAnatomicas } = extrairElementosERegiao(textoCorrigido);
  const chaveRegiao = camposDisponiveis.has('regiao_tratada')
    ? 'regiao_tratada'
    : camposDisponiveis.has('elementos_dentarios')
    ? 'elementos_dentarios'
    : null;
  if (chaveRegiao && regiaoFormatada) {
    adicionarTrecho(chaveRegiao, regiaoFormatada, regiaoFormatada, 'alta');
  }

  // B) Extrair datas expressamente informadas (jamais inventar!)
  const datasDetectadas = extrairDatasExplicitas(textoCorrigido);

  // C) Segmentar e classificar cada trecho contra os campos efetivamente existentes no modelo
  const segmentos = dividirEmSegmentos(textoCorrigido);
  const textoNormGeral = normalizarSemAcento(textoCorrigido);

  for (const segBruto of segmentos) {
    const segLimpo = limparVerboComando(segBruto);
    if (!segLimpo) continue;

    // 1) Tentar correspondência por prefixo explícito primeiro (confiança ALTA)
    let matchedExplicito = false;
    for (const regra of REGRAS_SEMANTICAS) {
      const chaveModelo = regra.chavesAlvo.find((k) => camposDisponiveis.has(k));
      if (!chaveModelo) continue;

      for (const pref of regra.prefixosExplicitos) {
        if (pref.test(segLimpo)) {
          const conteudo = segLimpo.replace(pref, '').trim();
          if (conteudo) {
            // Segurança clínica: no TCLE, procedimento vai para procedimento_proposto; no Pós-op, checar se é planejado
            const chaveFinal = resolverChaveProcedimentoPorGrupo(
              chaveModelo,
              regra.chavesAlvo,
              camposDisponiveis,
              ctx.grupoDocumento
            );
            adicionarTrecho(chaveFinal, conteudo, segBruto, 'alta');
            matchedExplicito = true;
            break;
          }
        }
      }
      if (matchedExplicito) break;
    }

    if (matchedExplicito) continue;

    // 2) Tentar correspondência por linguagem natural (pode preencher múltiplos campos quando o trecho traz p.ex. procedimento + diagnóstico)
    for (const regra of REGRAS_SEMANTICAS) {
      const chaveBase = regra.chavesAlvo.find((k) => camposDisponiveis.has(k));
      if (!chaveBase) continue;

      const bateu = regra.padroesNaturais.some((re) => re.test(segLimpo));
      if (!bateu) continue;

      const chaveFinal = resolverChaveProcedimentoPorGrupo(
        chaveBase,
        regra.chavesAlvo,
        camposDisponiveis,
        ctx.grupoDocumento
      );

      // Evita jogar frase puramente de elemento dentário no campo de procedimento
      if (
        (chaveFinal === 'procedimento_proposto' || chaveFinal === 'procedimentos_realizados') &&
        /^(?:o\s+procedimento\s+est[aá]\s+planejado\s+para\s+o?\s*elementos?\s+\d+)/i.test(segLimpo)
      ) {
        continue;
      }

      adicionarTrecho(chaveFinal, segLimpo, segBruto, 'media');
    }
  }

  // D) Verificações rigorosas de SEGURANÇA CLÍNICA (Seção 4)

  // D1. Contradição em intercorrências ("sem intercorrências" + complicação explícita)
  const dizSemIntercorrencia = /\b(sem\s+intercorrencias?|nenhuma\s+intercorrencia|nao\s+houve\s+intercorrencias?)\b/.test(
    textoNormGeral
  );
  const dizComIntercorrencia =
    /\b(houve\s+(?:sangramento\s+intenso|perfuracao|fratura|complicacao|hemorragia|exposicao|parestesia)|com\s+intercorrencia|intercorrencia\s+de)\b/.test(
      textoNormGeral
    );
  if (dizSemIntercorrencia && dizComIntercorrencia) {
    alertas.push({
      id: 'contradicao_intercorrencias',
      severidade: 'contradicao',
      titulo: 'Contradição detectada em intercorrências',
      descricao:
        'O texto menciona simultaneamente ausência de intercorrências e ocorrência de evento adverso/complicação. Revise manualmente o campo antes de aplicar.',
    });
  }

  // D2. Contradição anatômica (ex.: "arcada superior" citada junto com dentes inferiores 31–48, ou vice-versa)
  const citaSuperior = /\barcada\s+superior\b|\bmaxila\b/.test(textoNormGeral);
  const citaInferior = /\barcada\s+inferior\b|\bmandibula\b/.test(textoNormGeral);
  const temDenteSuperior = elementos.some((e) => Number(e) >= 11 && Number(e) <= 28);
  const temDenteInferior = elementos.some((e) => Number(e) >= 31 && Number(e) <= 48);
  if ((citaSuperior && !citaInferior && temDenteInferior) || (citaInferior && !citaSuperior && temDenteSuperior)) {
    alertas.push({
      id: 'contradicao_arcada_elementos',
      severidade: 'contradicao',
      titulo: 'Possível divergência entre arcada e elementos dentários',
      descricao: `Foram citados ${regioesAnatomicas.join(', ')} junto aos elementos ${elementos.join(', ')}. Confirme a numeração FDI antes de aplicar.`,
    });
  }

  // D3. Planejado vs Realizado (proteção crítica!)
  const temPlanejado = ehTextoDeProcedimentoPlanejado(textoCorrigido);
  const temRealizado = ehTextoDeProcedimentoRealizado(textoCorrigido);

  if (ctx.grupoDocumento === 'consentimento_previo' && temRealizado && !temPlanejado) {
    alertas.push({
      id: 'tcle_procedimento_ja_realizado',
      severidade: 'atencao',
      titulo: 'Atenção ética (CFO Art. 11, X): TCLE é pré-procedimento',
      descricao:
        'O texto descreve o procedimento como já realizado, mas este é um Termo de Consentimento Prévio (TCLE). Confirme se o procedimento ainda será realizado; não utilize TCLE retroativo.',
    });
  }

  if (ctx.grupoDocumento === 'orientacao_pos_procedimento' && temPlanejado && !temRealizado) {
    alertas.push({
      id: 'pos_procedimento_apenas_planejado',
      severidade: 'atencao',
      titulo: 'Procedimento descrito como planejado em documento Pós-Procedimento',
      descricao:
        'Orientações pós-procedimento devem referir-se apenas a procedimentos efetivamente realizados. Revise se o atendimento já ocorreu antes de aplicar.',
    });
  }

  // D4. Menção a medicamentos / dosagens (jamais gerar prescrição automática!)
  if (
    /\b(amoxicilina|ibuprofeno|dipirona|paracetamol|nimesulida|dexametasona|clorexidina|azitromicina|clindamicina|\d+\s*mg)\b/.test(
      textoNormGeral
    )
  ) {
    alertas.push({
      id: 'aviso_medicacao_manual',
      severidade: 'info',
      titulo: 'Menção a medicamento detectada',
      descricao:
        'O assistente não gera receitas nem posologias automáticas. Confirme que qualquer prescrição medicamentosa conste em receituário individual separado.',
    });
  }

  // D5. Múltiplas datas contraditórias do mesmo tipo
  const datasRetorno = datasDetectadas.filter((d) => d.tipo === 'retorno');
  if (datasRetorno.length > 1) {
    alertas.push({
      id: 'ambiguidade_datas_retorno',
      severidade: 'contradicao',
      titulo: 'Múltiplas datas de retorno detectadas',
      descricao: `Foram mencionadas as datas ${datasRetorno.map((d) => d.br).join(' e ')} para retorno. Confirme qual data deve permanecer.`,
    });
  }

  // E) Montar lista final de sugestões revisáveis (com proteção contra sobrescrita!)
  const sugestoes: SugestaoCampoClinico[] = [];
  let camposComSobrescritaProtegida = 0;

  for (const campo of ctx.camposModelo || []) {
    const achado = extraidoPorChave.get(campo.chave);
    if (!achado) continue;

    const valorAtual = String(valoresAtuais[campo.chave] || '').trim();
    const novoTrecho = achado.trechos.join(' ').trim();
    if (!novoTrecho) continue;

    // Se já é idêntico ao que está preenchido, não gera ruído
    if (valorAtual && normalizarSemAcento(valorAtual) === normalizarSemAcento(novoTrecho)) {
      continue;
    }

    let acao: AcaoPropostaCampo = 'preencher';
    let valorProposto = novoTrecho;
    let aceitoPorPadrao = true;
    let avisoCampo: string | undefined;

    if (valorAtual) {
      if (modoComplementar) {
        acao = 'complementar';
        // Para elementos/região em modo complementar, concatena de forma limpa
        const jaContem = normalizarSemAcento(valorAtual).includes(normalizarSemAcento(novoTrecho));
        valorProposto = jaContem
          ? valorAtual
          : campo.chave === 'regiao_tratada'
          ? `${valorAtual}; ${novoTrecho}`
          : `${valorAtual} ${novoTrecho}`;
        aceitoPorPadrao = true;
        avisoCampo = 'Complementação sugerida preservando o valor anterior.';
      } else {
        acao = 'substituir';
        aceitoPorPadrao = false; // NUNCA sobrescreve campo preenchido sem confirmação explícita!
        camposComSobrescritaProtegida += 1;
        avisoCampo = 'Campo já preenchido — marque explicitamente apenas se desejar substituir.';
      }
    }

    // Se houver contradição em intercorrências, força revisão desmarcando por padrão
    if (campo.chave === 'intercorrencias' && dizSemIntercorrencia && dizComIntercorrencia) {
      aceitoPorPadrao = false;
      avisoCampo = 'Contradição detectada — revise e edite o valor antes de aceitar.';
    }

    sugestoes.push({
      id: `sug_${campo.chave}`,
      chave: campo.chave,
      label: campo.label,
      obrigatorio: campo.obrigatorio,
      tipo: campo.tipo || 'texto',
      valorAtual,
      valorProposto,
      acao,
      aceitoPorPadrao,
      origemTrecho: achado.origens.join(' | '),
      confianca: achado.confianca,
      avisoCampo,
    });
  }

  // Datas explícitas -> campos únicos data_procedimento e data_retorno (quando aplicável)
  const dataProc = datasDetectadas.find((d) => d.tipo === 'procedimento');
  if (dataProc && dataProc.iso !== (ctx.dataProcedimentoAtualIso || '').slice(0, 10)) {
    const atualIso = (ctx.dataProcedimentoAtualIso || '').slice(0, 10);
    const atualBr = atualIso ? `${atualIso.slice(8, 10)}/${atualIso.slice(5, 7)}/${atualIso.slice(0, 4)}` : '';
    sugestoes.push({
      id: 'sug_data_procedimento',
      chave: 'data_procedimento',
      label: 'Data do procedimento',
      obrigatorio: true,
      tipo: 'data',
      valorAtual: atualBr,
      valorProposto: dataProc.br,
      valorIso: dataProc.iso,
      acao: atualBr ? 'substituir' : 'preencher',
      aceitoPorPadrao: !atualBr || modoComplementar,
      origemTrecho: dataProc.trecho,
      confianca: 'alta',
      avisoCampo: atualBr ? 'Substitui a data única do procedimento após sua confirmação.' : undefined,
    });
    if (atualBr && !modoComplementar) camposComSobrescritaProtegida += 1;
  }

  const dataRet = datasDetectadas.find((d) => d.tipo === 'retorno');
  if (dataRet && ctx.usaDataRetorno && dataRet.iso !== (ctx.dataRetornoAtualIso || '').slice(0, 10)) {
    const atualIso = (ctx.dataRetornoAtualIso || '').slice(0, 10);
    const atualBr = atualIso ? `${atualIso.slice(8, 10)}/${atualIso.slice(5, 7)}/${atualIso.slice(0, 4)}` : '';
    sugestoes.push({
      id: 'sug_data_retorno',
      chave: 'data_retorno',
      label: 'Data de retorno',
      obrigatorio: false,
      tipo: 'data',
      valorAtual: atualBr,
      valorProposto: dataRet.br,
      valorIso: dataRet.iso,
      acao: atualBr ? 'substituir' : 'preencher',
      aceitoPorPadrao: !atualBr || modoComplementar,
      origemTrecho: dataRet.trecho,
      confianca: 'alta',
    });
  }

  // Calcular quais campos obrigatórios AINDA ficarão faltando mesmo após aplicar as sugestões aceitas
  const chavesCobertas = new Set<string>();
  for (const [k, v] of Object.entries(valoresAtuais)) {
    if (String(v || '').trim()) chavesCobertas.add(k);
  }
  for (const s of sugestoes) {
    if (s.valorProposto.trim()) chavesCobertas.add(s.chave);
  }

  const camposObrigatoriosAindaFaltantes = (ctx.camposModelo || [])
    .filter((c) => c.obrigatorio && !chavesCobertas.has(c.chave))
    .map((c) => ({ chave: c.chave, label: c.label }));

  if (sugestoes.length === 0) {
    alertas.push({
      id: 'nenhum_campo_identificado',
      severidade: 'info',
      titulo: 'Nenhum campo específico do modelo foi identificado automaticamente',
      descricao:
        'Para maior precisão, mencione diagnóstico, procedimento, elementos dentários, riscos, alternativas ou orientações correspondentes ao modelo atual — ou preencha diretamente nos campos abaixo.',
    });
  }

  return {
    textoOrganizado: textoCorrigido,
    sugestoes,
    alertas,
    camposObrigatoriosAindaFaltantes,
    elementosDentariosDetectados: elementos,
    datasDetectadas: datasDetectadas.map(({ tipo, br, iso }) => ({ tipo, br, iso })),
    modoComplementarDetectado: modoComplementar,
    estatisticas: {
      correcoesOrtograficas: correcoesCount,
      camposIdentificados: sugestoes.length,
      camposComSobrescritaProtegida,
    },
  };
}

function resolverChaveProcedimentoPorGrupo(
  chaveDefault: string,
  chavesAlvo: string[],
  camposDisponiveis: Map<string, CampoVariavelModelo>,
  grupo: GrupoDocumentoClinico
): string {
  if (!chavesAlvo.includes('procedimento_proposto') && !chavesAlvo.includes('procedimentos_realizados')) {
    return chaveDefault;
  }
  if (grupo === 'consentimento_previo' && camposDisponiveis.has('procedimento_proposto')) {
    return 'procedimento_proposto';
  }
  if (grupo === 'orientacao_pos_procedimento' && camposDisponiveis.has('procedimentos_realizados')) {
    return 'procedimentos_realizados';
  }
  if (grupo === 'acompanhamento_clinico') {
    if (camposDisponiveis.has('recomendacao_recusada')) return 'recomendacao_recusada';
    if (camposDisponiveis.has('procedimentos_realizados')) return 'procedimentos_realizados';
    if (camposDisponiveis.has('tratamento')) return 'tratamento';
  }
  return chaveDefault;
}
