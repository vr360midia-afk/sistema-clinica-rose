/**
 * PENDÊNCIA 001 — MOTOR DETERMINÍSTICO DE CADASTRO INTELIGENTE VIA WHATSAPP
 *
 * Princípios obrigatórios:
 * - 100% local e determinístico (ZERO envio de PII para IA ou APIs externas).
 * - NUNCA grava o texto original do WhatsApp em logs, localStorage ou banco.
 * - NUNCA inventa informações ausentes.
 * - NUNCA sobrescreve dados existentes sem confirmação explícita do usuário.
 * - NUNCA cadastra automaticamente nem gera anamnese assinada automaticamente.
 * - Registra a última visita ao dentista como relato do paciente (não confirmado pela profissional).
 */

import { hojeIsoMaceio } from './dateMaceio';

export type CampoCadastroImportavel =
  | 'nome'
  | 'telefone'
  | 'origemLead'
  | 'cpf'
  | 'rg'
  | 'dataNascimento'
  | 'email'
  | 'cep'
  | 'endereco'
  | 'profissao'
  | 'estadoCivil'
  | 'convenio'
  | 'ultimaConsulta'
  | 'alergias'
  | 'medicamentos'
  | 'historicoMedico'
  | 'observacoes';

export const ROTULOS_CAMPOS_CADASTRO: Record<CampoCadastroImportavel, string> = {
  nome: 'Nome completo',
  telefone: 'Telefone / WhatsApp',
  origemLead: 'Origem do paciente',
  cpf: 'CPF',
  rg: 'RG',
  dataNascimento: 'Data de nascimento',
  email: 'E-mail',
  cep: 'CEP',
  endereco: 'Endereço completo',
  profissao: 'Profissão',
  estadoCivil: 'Estado civil',
  convenio: 'Convênio',
  ultimaConsulta: 'Última visita ao dentista (relato)',
  alergias: 'Alergias (relato)',
  medicamentos: 'Medicamentos em uso (relato)',
  historicoMedico: 'Histórico médico (relato)',
  observacoes: 'Observações',
};

export const CAMPOS_COMPLEMENTARES_SET = new Set<CampoCadastroImportavel>([
  'cpf',
  'rg',
  'dataNascimento',
  'email',
  'cep',
  'endereco',
  'profissao',
  'estadoCivil',
  'convenio',
  'ultimaConsulta',
  'alergias',
  'medicamentos',
  'historicoMedico',
  'observacoes',
]);

export interface OrigemOpcaoResumo {
  id: string;
  label: string;
}

export interface ValidacaoCpfResultado {
  valido: boolean;
  digitos: string;
  formatado: string;
  motivo?: string;
}

export interface ValidacaoDataNascimentoResultado {
  valida: boolean;
  dataFormatadaBr?: string;
  dataIso?: string;
  idade?: number;
  motivo?: string;
}

export interface ValidacaoTelefoneResultado {
  valido: boolean;
  digitos: string;
  formatado: string;
  motivo?: string;
}

export interface ValidacaoEmailResultado {
  valido: boolean;
  normalizado: string;
  motivo?: string;
}

export interface ItemCampoIdentificado {
  campo: CampoCadastroImportavel;
  rotulo: string;
  valor: string;
  valorExibicao: string;
  confianca: 'alta' | 'media';
  origemExtracao: 'rotulo' | 'heuristica' | 'cabecalho_whatsapp' | 'endereco';
  observacao?: string;
}

export interface ItemAlertaAmbiguidade {
  campo?: CampoCadastroImportavel;
  rotulo: string;
  valorBruto: string;
  motivo: string;
  tipo: 'invalido' | 'ambiguo' | 'nao_classificado';
}

export interface PossivelDuplicadoPaciente {
  pacienteId: string;
  nome: string;
  telefone?: string;
  cpf?: string;
  status?: string;
  motivos: string[];
  nivel: 'alto' | 'medio';
}

export interface ResultadoInterpretacaoWhatsapp {
  campos: Partial<Record<CampoCadastroImportavel, string>>;
  idadeCalculada?: number;
  cepIdentificado?: string;
  identificados: ItemCampoIdentificado[];
  ausentes: CampoCadastroImportavel[];
  alertas: ItemAlertaAmbiguidade[];
  possuiUltimaVisitaRelatada: boolean;
  possuiCamposComplementares: boolean;
}

export interface ConflitoSobrescritaCampo {
  campo: CampoCadastroImportavel;
  rotulo: string;
  valorAtual: string;
  valorImportado: string;
}

export interface PlanoAplicacaoImportacao {
  aplicarDireto: Partial<Record<CampoCadastroImportavel, string>>;
  conflitos: ConflitoSobrescritaCampo[];
  jaIguais: CampoCadastroImportavel[];
}

export const PREFIXO_ULTIMA_VISITA_RELATADA =
  '[Relatado pelo paciente — não confirmado pela profissional] Última visita ao dentista:';

// ============================================================================
// UTILITÁRIOS DE NORMALIZAÇÃO E VALIDAÇÃO
// ============================================================================

export function removerAcentos(texto: string): string {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function limparInvisiveis(texto: string): string {
  return String(texto || '')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');
}

function removerMarkdownWhatsapp(texto: string): string {
  return String(texto || '')
    .replace(/^\s*[*_~`]+/, '')
    .replace(/[*_~`]+\s*$/, '')
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/_([^_\n]+)_/g, '$1')
    .replace(/~([^~\n]+)~/g, '$1')
    .trim();
}

function removerEmojisESimbolosIniciais(texto: string): string {
  // Remove emojis, Variation Selectors, bullets e numeração tipo "1." / "1)" no início
  return String(texto || '')
    .replace(/^[\s\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2300}-\u{23FF}\u{FE0E}\u{FE0F}\u{200D}•▪▫▸►➤➔➜●○■□◆◇★☆\-–—*_~`|]+/gu, '')
    .replace(/^\d{1,2}\s*[.)\-–]\s+/, '')
    .trim();
}

export function formatarCpf(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '').slice(0, 11);
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
  if (digits.length <= 9) return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`;
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9, 11)}`;
}

export function validarCpf(raw: string): ValidacaoCpfResultado {
  const digitos = String(raw || '').replace(/\D/g, '');
  if (!digitos) {
    return { valido: false, digitos: '', formatado: '', motivo: 'CPF vazio' };
  }
  if (digitos.length !== 11) {
    return {
      valido: false,
      digitos,
      formatado: formatarCpf(digitos),
      motivo: `CPF com ${digitos.length} dígito(s) (esperado 11 dígitos).`,
    };
  }
  if (/^(\d)\1{10}$/.test(digitos)) {
    return {
      valido: false,
      digitos,
      formatado: formatarCpf(digitos),
      motivo: 'CPF inválido (sequência repetida).',
    };
  }

  let soma = 0;
  for (let i = 0; i < 9; i++) {
    soma += Number(digitos[i]) * (10 - i);
  }
  let dv1 = (soma * 10) % 11;
  if (dv1 === 10) dv1 = 0;
  if (dv1 !== Number(digitos[9])) {
    return {
      valido: false,
      digitos,
      formatado: formatarCpf(digitos),
      motivo: 'CPF com dígito verificador inválido.',
    };
  }

  soma = 0;
  for (let i = 0; i < 10; i++) {
    soma += Number(digitos[i]) * (11 - i);
  }
  let dv2 = (soma * 10) % 11;
  if (dv2 === 10) dv2 = 0;
  if (dv2 !== Number(digitos[10])) {
    return {
      valido: false,
      digitos,
      formatado: formatarCpf(digitos),
      motivo: 'CPF com dígito verificador inválido.',
    };
  }

  return {
    valido: true,
    digitos,
    formatado: formatarCpf(digitos),
  };
}

export function normalizarTelefoneBr(raw: string): ValidacaoTelefoneResultado {
  let digits = String(raw || '').replace(/\D/g, '');
  if (!digits) {
    return { valido: false, digitos: '', formatado: '', motivo: 'Telefone vazio.' };
  }
  // Remove código do país +55 quando presente (12 ou 13 dígitos começando com 55)
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith('55')) {
    digits = digits.slice(2);
  }
  // Remove 0 inicial de DDD discado (082...)
  if ((digits.length === 11 || digits.length === 12) && digits.startsWith('0')) {
    digits = digits.slice(1);
  }

  if (digits.length === 11) {
    const ddd = Number(digits.slice(0, 2));
    if (ddd < 11 || ddd > 99) {
      return {
        valido: false,
        digitos: digits,
        formatado: raw.trim(),
        motivo: 'DDD brasileiro inválido no telefone.',
      };
    }
    return {
      valido: true,
      digitos: digits,
      formatado: `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`,
    };
  }

  if (digits.length === 10) {
    const ddd = Number(digits.slice(0, 2));
    if (ddd < 11 || ddd > 99) {
      return {
        valido: false,
        digitos: digits,
        formatado: raw.trim(),
        motivo: 'DDD brasileiro inválido no telefone.',
      };
    }
    return {
      valido: true,
      digitos: digits,
      formatado: `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`,
    };
  }

  return {
    valido: false,
    digitos: digits,
    formatado: raw.trim(),
    motivo: `Telefone incompleto ou fora do padrão BR (${digits.length} dígitos; esperado DDD + 8 ou 9 dígitos).`,
  };
}

export function validarEmail(raw: string): ValidacaoEmailResultado {
  const limpo = String(raw || '')
    .trim()
    .replace(/^mailto:/i, '')
    .replace(/^[<("'`]+/, '')
    .replace(/[>)"'`.,;:!?]+$/, '')
    .trim()
    .toLowerCase();

  if (!limpo) {
    return { valido: false, normalizado: '', motivo: 'E-mail vazio.' };
  }

  const regex = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]{2,})+$/;
  if (!regex.test(limpo) || limpo.includes('..')) {
    return {
      valido: false,
      normalizado: limpo,
      motivo: 'Formato de e-mail inválido — revise antes de salvar.',
    };
  }

  return { valido: true, normalizado: limpo };
}

const MESES_PT: Record<string, number> = {
  jan: 1,
  janeiro: 1,
  fev: 2,
  fevereiro: 2,
  mar: 3,
  marco: 3,
  abr: 4,
  abril: 4,
  mai: 5,
  maio: 5,
  jun: 6,
  junho: 6,
  jul: 7,
  julho: 7,
  ago: 8,
  agosto: 8,
  set: 9,
  setembro: 9,
  out: 10,
  outubro: 10,
  nov: 11,
  novembro: 11,
  dez: 12,
  dezembro: 12,
};

function calcularIdadePorPartes(ano: number, mes: number, dia: number, hojeIso: string): number {
  const [hAno, hMes, hDia] = hojeIso.split('-').map(Number);
  let idade = hAno - ano;
  if (hMes < mes || (hMes === mes && hDia < dia)) {
    idade -= 1;
  }
  return idade;
}

export function parsearDataNascimentoInteligente(
  raw: string,
  hojeIsoOverride?: string
): ValidacaoDataNascimentoResultado {
  const limpo = removerAcentos(String(raw || '').trim())
    .toLowerCase()
    .replace(/\s+/g, ' ');

  if (!limpo) {
    return { valida: false, motivo: 'Data de nascimento vazia.' };
  }

  let dia: number | null = null;
  let mes: number | null = null;
  let ano: number | null = null;

  // 1. ISO yyyy-mm-dd ou yyyy/mm/dd
  const mIso = limpo.match(/\b(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})\b/);
  if (mIso) {
    ano = Number(mIso[1]);
    mes = Number(mIso[2]);
    dia = Number(mIso[3]);
  }

  // 2. BR dd/mm/yyyy, dd-mm-yyyy, dd.mm.yyyy, dd/mm/yy
  if (dia === null) {
    const mBr = limpo.match(/\b(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{4}|\d{2})\b/);
    if (mBr) {
      dia = Number(mBr[1]);
      mes = Number(mBr[2]);
      ano = Number(mBr[3]);
      if (ano < 100) {
        const anoAtualCurto = Number((hojeIsoOverride || hojeIsoMaceio()).slice(2, 4));
        ano += ano <= anoAtualCurto ? 2000 : 1900;
      }
    }
  }

  // 3. Por extenso: "15 de marco de 1990" ou "15 mar 1990" ou "15/mar/1990"
  if (dia === null) {
    const mExt = limpo.match(
      /\b(\d{1,2})\s*(?:de\s+|\/|\-|\s)\s*([a-z]{3,10})\s*(?:de\s+|\/|\-|\s)\s*(\d{4}|\d{2})\b/
    );
    if (mExt && MESES_PT[mExt[2]]) {
      dia = Number(mExt[1]);
      mes = MESES_PT[mExt[2]];
      ano = Number(mExt[3]);
      if (ano < 100) {
        const anoAtualCurto = Number((hojeIsoOverride || hojeIsoMaceio()).slice(2, 4));
        ano += ano <= anoAtualCurto ? 2000 : 1900;
      }
    }
  }

  // 4. Apenas 8 dígitos puros (ddmmaaaa)
  if (dia === null) {
    const digitsOnly = limpo.replace(/\D/g, '');
    if (digitsOnly.length === 8 && /^\d{8}$/.test(limpo.replace(/\s+/g, ''))) {
      dia = Number(digitsOnly.slice(0, 2));
      mes = Number(digitsOnly.slice(2, 4));
      ano = Number(digitsOnly.slice(4, 8));
    }
  }

  if (dia === null || mes === null || ano === null) {
    return { valida: false, motivo: 'Formato de data de nascimento não reconhecido.' };
  }

  if (mes < 1 || mes > 12 || dia < 1 || dia > 31) {
    return { valida: false, motivo: 'Data de nascimento fora do calendário válido.' };
  }

  const probe = new Date(ano, mes - 1, dia);
  if (probe.getFullYear() !== ano || probe.getMonth() !== mes - 1 || probe.getDate() !== dia) {
    return { valida: false, motivo: `Data inexistente no calendário (${String(dia).padStart(2, '0')}/${String(mes).padStart(2, '0')}/${ano}).` };
  }

  const hojeIso = hojeIsoOverride || hojeIsoMaceio();
  const dataIso = `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
  if (dataIso > hojeIso) {
    return { valida: false, motivo: 'Data de nascimento não pode estar no futuro.' };
  }
  if (ano < 1900) {
    return { valida: false, motivo: 'Ano de nascimento anterior a 1900 — revise.' };
  }

  const idade = calcularIdadePorPartes(ano, mes, dia, hojeIso);
  if (idade < 0 || idade > 125) {
    return { valida: false, motivo: 'Idade fora de faixa plausível — revise.' };
  }

  return {
    valida: true,
    dataFormatadaBr: `${String(dia).padStart(2, '0')}/${String(mes).padStart(2, '0')}/${ano}`,
    dataIso,
    idade,
  };
}

export function extrairCepDeTexto(texto: string): string | undefined {
  const s = String(texto || '');
  // 1. Formato explícito com hífen: 57036-250
  const mHifen = s.match(/\b(\d{5})-(\d{3})\b/);
  if (mHifen) return `${mHifen[1]}-${mHifen[2]}`;

  // 2. Com palavra-chave CEP: "CEP: 57036250" ou "CEP 57.036-250"
  const mLabel = s.match(/\bcep\s*[:=\-]?\s*(\d{2})\.?(\d{3})[\s\-]?(\d{3})\b/i);
  if (mLabel) return `${mLabel[1]}${mLabel[2]}-${mLabel[3]}`;

  // 3. Apenas 8 dígitos quando for o valor isolado do campo CEP
  const digits = s.replace(/\D/g, '');
  if (digits.length === 8 && /^\s*[\d.\-\s]+\s*$/.test(s)) {
    return `${digits.slice(0, 5)}-${digits.slice(5)}`;
  }

  return undefined;
}

function normalizarEstadoCivil(raw: string): { valor?: string; observacao?: string } {
  const n = removerAcentos(raw).toLowerCase().trim();
  if (!n) return {};
  if (/solteir/.test(n)) return { valor: 'solteiro' };
  if (/casad/.test(n)) return { valor: 'casado' };
  if (/uniao\s+estavel|amasiad|companheir/.test(n)) {
    return { valor: 'casado', observacao: 'União estável mapeada para Casado(a) — revise se desejar.' };
  }
  if (/divorciad|separad|desquitad/.test(n)) return { valor: 'divorciado' };
  if (/viuv/.test(n)) return { valor: 'viuvo' };
  return {};
}

function normalizarConvenio(raw: string): string | undefined {
  const n = removerAcentos(raw).toLowerCase().trim();
  if (!n) return undefined;
  if (/particular|sem\s+convenio|nenhum|nao\s+tenho|nao\s+possuo/.test(n)) return 'particular';
  if (/unimed/.test(n)) return 'unimed';
  if (/bradesco/.test(n)) return 'bradesco';
  if (/amil/.test(n)) return 'amil';
  if (/sul\s*america/.test(n)) return 'sulamerica';
  return undefined;
}

function normalizarOrigemLead(
  raw: string,
  origensDisponiveis: OrigemOpcaoResumo[] = []
): { id?: string; label?: string } {
  const n = removerAcentos(raw).toLowerCase().trim();
  if (!n) return {};

  // 1. Tenta correspondência direta nas origens ativas da clínica
  for (const o of origensDisponiveis) {
    const idNorm = removerAcentos(o.id).toLowerCase();
    const labelNorm = removerAcentos(o.label).toLowerCase();
    if (n === idNorm || n === labelNorm || n.includes(labelNorm)) {
      return { id: o.id, label: o.label };
    }
  }

  // 2. Sinônimos comuns
  const sinonimos: Array<{ regex: RegExp; id: string; label: string }> = [
    { regex: /\b(insta|instagram|ig|reels|stories)\b/, id: 'instagram', label: 'Instagram' },
    { regex: /\b(google|pesquisa|buscador|maps)\b/, id: 'google', label: 'Google' },
    { regex: /\b(indicacao|indicado|indicada|amigo|amiga|familia|conhecido|paciente)\b/, id: 'indicacao', label: 'Indicação' },
    { regex: /\b(facebook|face|fb)\b/, id: 'facebook', label: 'Facebook' },
    { regex: /\b(whatsapp|whats|wpp|zap)\b/, id: 'whatsapp', label: 'WhatsApp' },
    { regex: /\b(site|website|portal|internet)\b/, id: 'site', label: 'Site' },
    { regex: /\b(panfleto|folheto|outdoor|cartao)\b/, id: 'panfleto', label: 'Panfleto' },
  ];

  for (const s of sinonimos) {
    if (s.regex.test(n)) {
      const existe = origensDisponiveis.find((o) => o.id === s.id);
      return { id: existe?.id || s.id, label: existe?.label || s.label };
    }
  }

  return {};
}

// ============================================================================
// RECONHECIMENTO DE RÓTULOS (FLEXÍVEL A ORDEM, EMOJIS, PONTUAÇÃO E QUEBRAS)
// ============================================================================

interface DefinicaoRotulo {
  campo: CampoCadastroImportavel;
  aliases: string[]; // sem acentos, minúsculas, mais longos primeiro
}

const DEFINICOES_ROTULOS: DefinicaoRotulo[] = [
  {
    campo: 'ultimaConsulta',
    aliases: [
      'quando foi sua ultima visita ao dentista',
      'quando foi a sua ultima visita ao dentista',
      'quando foi a ultima consulta odontologica',
      'quando foi sua ultima consulta ao dentista',
      'quando foi sua ultima consulta',
      'ultima visita ao dentista',
      'ultima consulta odontologica',
      'ultima consulta ao dentista',
      'ultima ida ao dentista',
      'ultima vez no dentista',
      'ultima vez ao dentista',
      'ultima visita',
      'ultima consulta',
    ],
  },
  {
    campo: 'dataNascimento',
    aliases: [
      'data de nascimento',
      'data nascimento',
      'dt de nascimento',
      'dt nascimento',
      'dt. nascimento',
      'data nasc',
      'dt. nasc',
      'dt nasc',
      'nascimento',
      'aniversario',
      'nasc',
      'dn',
    ],
  },
  {
    campo: 'nome',
    aliases: [
      'nome completo do paciente',
      'nome do paciente',
      'nome completo',
      'paciente',
      'nome',
    ],
  },
  {
    campo: 'telefone',
    aliases: [
      'telefone / whatsapp',
      'telefone/whatsapp',
      'whatsapp / telefone',
      'whatsapp/telefone',
      'numero de whatsapp',
      'numero de telefone',
      'telefone celular',
      'celular / whatsapp',
      'celular/whatsapp',
      'telefone',
      'whatsapp',
      'celular',
      'contato',
      'whats',
      'fone',
      'wpp',
      'zap',
      'tel',
    ],
  },
  {
    campo: 'cpf',
    aliases: ['cadastro de pessoa fisica', 'numero do cpf', 'nº do cpf', 'n do cpf', 'cpf'],
  },
  {
    campo: 'rg',
    aliases: ['documento de identidade', 'registro geral', 'numero do rg', 'identidade', 'rg'],
  },
  {
    campo: 'email',
    aliases: ['correio eletronico', 'endereco de email', 'endereco de e-mail', 'e-mail', 'email', 'mail'],
  },
  {
    campo: 'cep',
    aliases: ['codigo postal', 'cep'],
  },
  {
    campo: 'endereco',
    aliases: [
      'endereco completo',
      'endereco residencial',
      'endereco atual',
      'logradouro',
      'residencia',
      'onde mora',
      'endereco',
      'mora em',
    ],
  },
  {
    campo: 'profissao',
    aliases: ['atividade profissional', 'profissao', 'ocupacao', 'trabalho', 'cargo'],
  },
  {
    campo: 'estadoCivil',
    aliases: ['estado civil'],
  },
  {
    campo: 'convenio',
    aliases: ['plano odontologico', 'plano de saude', 'convenio', 'plano'],
  },
  {
    campo: 'origemLead',
    aliases: [
      'como conheceu a clinica',
      'como nos conheceu',
      'origem do paciente',
      'origem do lead',
      'como conheceu',
      'indicado por',
      'indicacao',
      'origem',
      'canal',
    ],
  },
  {
    campo: 'alergias',
    aliases: ['possui alguma alergia', 'possui alergia', 'tem alergia', 'alergias', 'alergia'],
  },
  {
    campo: 'medicamentos',
    aliases: [
      'medicamentos em uso',
      'toma algum medicamento',
      'usa medicamentos',
      'medicamentos',
      'medicacao',
      'remedios',
    ],
  },
  {
    campo: 'historicoMedico',
    aliases: ['historico medico', 'historico clinico', 'condicoes de saude', 'problemas de saude'],
  },
  {
    campo: 'observacoes',
    aliases: ['queixa principal', 'motivo da consulta', 'observacoes', 'observacao', 'obs'],
  },
];

// Ordena todos os pares (alias -> campo) por comprimento decrescente para evitar match parcial errado
const ALIASES_ORDENADOS: Array<{ alias: string; campo: CampoCadastroImportavel }> = DEFINICOES_ROTULOS.flatMap(
  (d) => d.aliases.map((alias) => ({ alias, campo: d.campo }))
).sort((a, b) => b.alias.length - a.alias.length);

interface LinhaRotuladaMatch {
  campo: CampoCadastroImportavel;
  valorNaLinha: string;
}

function tentarExtrairRotuloLinha(linhaOriginal: string): LinhaRotuladaMatch | null {
  const semEmoji = removerEmojisESimbolosIniciais(removerMarkdownWhatsapp(linhaOriginal));
  if (!semEmoji) return null;

  const semAcentoLower = removerAcentos(semEmoji).toLowerCase();

  for (const { alias, campo } of ALIASES_ORDENADOS) {
    if (!semAcentoLower.startsWith(alias)) continue;

    const restoOriginal = semEmoji.slice(alias.length);
    const restoSemAcento = semAcentoLower.slice(alias.length);

    // 1. Linha só com o rótulo (e opcionalmente ":", "?", "-", "=") -> valor virá na próxima linha
    if (/^\s*[\?:\-=–—.]*\s*$/.test(restoSemAcento)) {
      return { campo, valorNaLinha: '' };
    }

    // 2. Separador explícito após o rótulo: ":", "?", " - ", "=", "–", "—"
    const mSep = restoOriginal.match(/^\s*(?:\?\s*[:=\-–—]?|[:=]|[\-–—]\s+|\s+[\-–—]\s+)\s*(.*)$/);
    if (mSep) {
      return { campo, valorNaLinha: removerMarkdownWhatsapp(mSep[1] || '') };
    }

    // 3. Campos curtos onde pessoas omitem os dois-pontos (ex.: "CPF 123.456.789-09", "CEP 57036-250", "RG 123456")
    if (
      (campo === 'cpf' || campo === 'cep' || campo === 'rg' || campo === 'telefone' || campo === 'email') &&
      /^\s+\S/.test(restoOriginal)
    ) {
      return { campo, valorNaLinha: removerMarkdownWhatsapp(restoOriginal.trim()) };
    }
  }

  return null;
}

function limparCabecalhoWhatsappDaLinha(linha: string): {
  textoLimpo: string;
  telefoneCabecalho?: string;
} {
  let s = linha.trim();
  let telefoneCabecalho: string | undefined;

  // Padrão 1: "[14:32, 20/12/2026] Nome ou +55 82 99999-8888: mensagem"
  const mColchete = s.match(
    /^\[?\s*(?:\d{1,2}[\/\-]\d{1,2}(?:[\/\-]\d{2,4})?[,\s]+\d{1,2}:\d{2}(?::\d{2})?|\d{1,2}:\d{2}(?::\d{2})?[,\s]+\d{1,2}[\/\-]\d{1,2}(?:[\/\-]\d{2,4})?)\s*\]?\s*(?:-\s*)?([^:]{1,60}):\s*(.*)$/
  );
  if (mColchete) {
    const remetente = mColchete[1].trim();
    const telCheck = normalizarTelefoneBr(remetente);
    if (telCheck.valido) {
      telefoneCabecalho = telCheck.formatado;
    }
    s = (mColchete[2] || '').trim();
  }

  return { textoLimpo: s, telefoneCabecalho };
}

function isSaudacaoOuDespedida(linha: string): boolean {
  const n = removerAcentos(removerEmojisESimbolosIniciais(linha)).toLowerCase().trim();
  if (!n) return true;
  const partes = n
    .split(/[!.,;:\-\n]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (partes.length === 0) return true;
  const padraoParte =
    /^(?:(?:oi+|ola+|bom dia|boa tarde|boa noite|tudo bem|td bem|td certo|tudo certo|segue[m]? (?:os )?(?:meus )?dados|aqui estao (?:os )?(?:meus )?dados|meus dados|dados para cadastro|cadastro|obrigad[oa]|muito obrigad[oa]|valeu|ate logo|ate breve|aguardo|perfeito|certo|ok|blz|beleza|enviado|encaminhada|claro|sim|pronto|prontinho)\s*)+$/;
  return partes.every((p) => padraoParte.test(p));
}

function pareceEnderecoSemRotulo(linha: string): boolean {
  const n = removerAcentos(linha).toLowerCase();
  return /\b(rua|r\.|av\.|avenida|travessa|tv\.|alameda|rodovia|estrada|praca|condominio|edificio|ed\.|apto|apartamento|bloco|lote|quadra|bairro|conjunto|conj\.|loteamento|residencial|maceio|alagoas)\b/.test(
    n
  );
}

function pareceNomePessoaSemRotulo(linha: string): boolean {
  const limpo = removerEmojisESimbolosIniciais(removerMarkdownWhatsapp(linha)).trim();
  if (!limpo || limpo.length < 5 || limpo.length > 90) return false;
  if (/\d|@|http|www\.|\//.test(limpo)) return false;
  if (isSaudacaoOuDespedida(limpo) || pareceEnderecoSemRotulo(limpo)) return false;
  const palavras = limpo.split(/\s+/).filter(Boolean);
  if (palavras.length < 2 || palavras.length > 7) return false;
  return /^[A-Za-zÀ-ÖØ-öø-ÿ'\-\s.]+$/.test(limpo);
}

function isPlaceholderVazio(valor: string): boolean {
  const n = removerAcentos(valor).toLowerCase().trim();
  return (
    !n ||
    /^[\-_.*•…\s]+$/.test(n) ||
    /^(nao informado|nao possui|n\/a|na|nenhum|em branco)$/.test(n)
  );
}

// ============================================================================
// MOTOR PRINCIPAL DE INTERPRETAÇÃO
// ============================================================================

export function interpretarTextoCadastroWhatsapp(
  textoBruto: string,
  opcoes?: {
    origensDisponiveis?: OrigemOpcaoResumo[];
    hojeIsoOverride?: string;
  }
): ResultadoInterpretacaoWhatsapp {
  const origensDisponiveis = opcoes?.origensDisponiveis || [];
  const hojeIso = opcoes?.hojeIsoOverride;

  const limpo = limparInvisiveis(textoBruto);
  const linhasRaw = limpo.split('\n');

  const camposBrutos: Partial<Record<CampoCadastroImportavel, string[]>> = {};
  const origemCampo: Partial<
    Record<CampoCadastroImportavel, 'rotulo' | 'heuristica' | 'cabecalho_whatsapp' | 'endereco'>
  > = {};
  const linhasSemRotulo: string[] = [];
  let telefoneCabecalhoFallback: string | undefined;

  let campoAtual: CampoCadastroImportavel | null = null;

  for (const rawLine of linhasRaw) {
    const { textoLimpo, telefoneCabecalho } = limparCabecalhoWhatsappDaLinha(rawLine);
    if (telefoneCabecalho && !telefoneCabecalhoFallback) {
      telefoneCabecalhoFallback = telefoneCabecalho;
    }

    const linha = textoLimpo.trim();
    if (!linha) {
      // Linha em branco encerra continuação exceto se ainda não houve valor após o rótulo
      if (campoAtual && (camposBrutos[campoAtual]?.length || 0) > 0 && campoAtual !== 'endereco') {
        campoAtual = null;
      }
      continue;
    }

    const matchRotulo = tentarExtrairRotuloLinha(linha);
    if (matchRotulo) {
      campoAtual = matchRotulo.campo;
      if (!camposBrutos[campoAtual]) camposBrutos[campoAtual] = [];
      origemCampo[campoAtual] = 'rotulo';
      if (matchRotulo.valorNaLinha) {
        camposBrutos[campoAtual]!.push(matchRotulo.valorNaLinha);
      }
      continue;
    }

    // Continuação de um rótulo aberto
    if (campoAtual) {
      const jaTemValor = (camposBrutos[campoAtual]?.length || 0) > 0;
      const aceitaMultiLinha =
        campoAtual === 'endereco' ||
        campoAtual === 'ultimaConsulta' ||
        campoAtual === 'historicoMedico' ||
        campoAtual === 'observacoes' ||
        campoAtual === 'alergias' ||
        campoAtual === 'medicamentos';

      if (!jaTemValor || aceitaMultiLinha) {
        // Evita absorver despedida final como parte do endereço/histórico
        if (jaTemValor && isSaudacaoOuDespedida(linha)) {
          campoAtual = null;
          continue;
        }
        camposBrutos[campoAtual]!.push(removerMarkdownWhatsapp(linha));
        continue;
      } else {
        campoAtual = null;
      }
    }

    if (!isSaudacaoOuDespedida(linha)) {
      linhasSemRotulo.push(linha);
    }
  }

  // Fallback heurístico determinístico para linhas sem rótulo
  const trechosNaoClassificados: string[] = [];
  const linhasEnderecoHeuristico: string[] = [];

  for (const linha of linhasSemRotulo) {
    const semEmoji = removerEmojisESimbolosIniciais(removerMarkdownWhatsapp(linha));
    if (!semEmoji) continue;

    // 1. E-mail
    if (!camposBrutos.email?.length && /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(semEmoji)) {
      const m = semEmoji.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
      if (m) {
        camposBrutos.email = [m[0]];
        origemCampo.email = 'heuristica';
        continue;
      }
    }

    // 2. CPF (formatado 000.000.000-00 ou 11 dígitos com checksum válido)
    if (!camposBrutos.cpf?.length) {
      const mCpfFmt = semEmoji.match(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/);
      if (mCpfFmt) {
        camposBrutos.cpf = [mCpfFmt[0]];
        origemCampo.cpf = 'heuristica';
        continue;
      }
      const digitsOnly = semEmoji.replace(/\D/g, '');
      if (/^\d{11}$/.test(semEmoji.replace(/[\s.\-]/g, '')) && validarCpf(digitsOnly).valido) {
        camposBrutos.cpf = [digitsOnly];
        origemCampo.cpf = 'heuristica';
        continue;
      }
    }

    // 3. CEP isolado
    const cepLinha = extrairCepDeTexto(semEmoji);
    if (cepLinha && semEmoji.replace(/\D/g, '').length === 8 && !pareceEnderecoSemRotulo(semEmoji)) {
      if (!camposBrutos.cep?.length) {
        camposBrutos.cep = [cepLinha];
        origemCampo.cep = 'heuristica';
        continue;
      }
    }

    // 4. Data de nascimento isolada
    if (!camposBrutos.dataNascimento?.length && semEmoji.length <= 32) {
      const dtCheck = parsearDataNascimentoInteligente(semEmoji, hojeIso);
      if (dtCheck.valida) {
        camposBrutos.dataNascimento = [semEmoji];
        origemCampo.dataNascimento = 'heuristica';
        continue;
      }
    }

    // 5. Telefone brasileiro
    if (!camposBrutos.telefone?.length && /^[\s\d()+\-.]+$/.test(semEmoji)) {
      const telCheck = normalizarTelefoneBr(semEmoji);
      if (telCheck.valido) {
        camposBrutos.telefone = [semEmoji];
        origemCampo.telefone = 'heuristica';
        continue;
      }
    }

    // 6. Endereço
    if (!camposBrutos.endereco?.length && pareceEnderecoSemRotulo(semEmoji)) {
      linhasEnderecoHeuristico.push(semEmoji);
      continue;
    }

    // 7. Nome (primeira linha puramente alfabética com 2+ palavras)
    if (!camposBrutos.nome?.length && pareceNomePessoaSemRotulo(semEmoji)) {
      camposBrutos.nome = [semEmoji];
      origemCampo.nome = 'heuristica';
      continue;
    }

    trechosNaoClassificados.push(semEmoji);
  }

  if (linhasEnderecoHeuristico.length > 0 && !camposBrutos.endereco?.length) {
    camposBrutos.endereco = linhasEnderecoHeuristico;
    origemCampo.endereco = 'heuristica';
  }

  // Fallback de telefone a partir do cabeçalho copiado do WhatsApp ("[14:32, 20/12] +55 82 99999-8888:")
  if (!camposBrutos.telefone?.length && telefoneCabecalhoFallback) {
    camposBrutos.telefone = [telefoneCabecalhoFallback];
    origemCampo.telefone = 'cabecalho_whatsapp';
  }

  // ============================================================================
  // VALIDAÇÃO E MONTAGEM ESTRUTURADA DO RESULTADO
  // ============================================================================
  const campos: Partial<Record<CampoCadastroImportavel, string>> = {};
  const identificados: ItemCampoIdentificado[] = [];
  const alertas: ItemAlertaAmbiguidade[] = [];
  let idadeCalculada: number | undefined;
  let cepIdentificado: string | undefined;

  const registrarIdentificado = (
    campo: CampoCadastroImportavel,
    valor: string,
    opts?: {
      valorExibicao?: string;
      confianca?: 'alta' | 'media';
      origem?: 'rotulo' | 'heuristica' | 'cabecalho_whatsapp' | 'endereco';
      observacao?: string;
    }
  ) => {
    campos[campo] = valor;
    identificados.push({
      campo,
      rotulo: ROTULOS_CAMPOS_CADASTRO[campo],
      valor,
      valorExibicao: opts?.valorExibicao || valor,
      confianca: opts?.confianca || (origemCampo[campo] === 'rotulo' ? 'alta' : 'media'),
      origemExtracao: opts?.origem || origemCampo[campo] || 'rotulo',
      observacao: opts?.observacao,
    });
  };

  // Nome
  if (camposBrutos.nome?.length) {
    const val = camposBrutos.nome.join(' ').replace(/\s+/g, ' ').trim();
    if (!isPlaceholderVazio(val)) {
      if (val.split(/\s+/).length < 2) {
        alertas.push({
          campo: 'nome',
          rotulo: ROTULOS_CAMPOS_CADASTRO.nome,
          valorBruto: val,
          motivo: 'Apenas um nome identificado — confirme o sobrenome antes de cadastrar.',
          tipo: 'ambiguo',
        });
      }
      registrarIdentificado('nome', val);
    }
  }

  // Telefone
  if (camposBrutos.telefone?.length) {
    const val = camposBrutos.telefone.join(' ').trim();
    if (!isPlaceholderVazio(val)) {
      const tel = normalizarTelefoneBr(val);
      if (tel.valido) {
        registrarIdentificado('telefone', tel.formatado, {
          observacao:
            origemCampo.telefone === 'cabecalho_whatsapp'
              ? 'Extraído do cabeçalho copiado do WhatsApp.'
              : undefined,
        });
      } else {
        alertas.push({
          campo: 'telefone',
          rotulo: ROTULOS_CAMPOS_CADASTRO.telefone,
          valorBruto: val,
          motivo: tel.motivo || 'Telefone ambíguo — revise o DDD e os dígitos.',
          tipo: 'invalido',
        });
      }
    }
  }

  // CPF
  if (camposBrutos.cpf?.length) {
    const val = camposBrutos.cpf.join(' ').trim();
    if (!isPlaceholderVazio(val)) {
      const cpfRes = validarCpf(val);
      if (cpfRes.valido) {
        registrarIdentificado('cpf', cpfRes.formatado, {
          observacao: 'CPF válido (dígitos verificadores confirmados)',
        });
      } else {
        alertas.push({
          campo: 'cpf',
          rotulo: ROTULOS_CAMPOS_CADASTRO.cpf,
          valorBruto: val,
          motivo: cpfRes.motivo || 'CPF inválido — não preenchido automaticamente sem revisão.',
          tipo: 'invalido',
        });
      }
    }
  }

  // RG
  if (camposBrutos.rg?.length) {
    const val = camposBrutos.rg.join(' ').replace(/\s+/g, ' ').trim();
    if (!isPlaceholderVazio(val)) {
      registrarIdentificado('rg', val);
    }
  }

  // Data de nascimento
  if (camposBrutos.dataNascimento?.length) {
    const val = camposBrutos.dataNascimento.join(' ').trim();
    if (!isPlaceholderVazio(val)) {
      const dt = parsearDataNascimentoInteligente(val, hojeIso);
      if (dt.valida && dt.dataFormatadaBr) {
        idadeCalculada = dt.idade;
        registrarIdentificado('dataNascimento', dt.dataFormatadaBr, {
          valorExibicao:
            dt.idade !== undefined ? `${dt.dataFormatadaBr} (${dt.idade} anos)` : dt.dataFormatadaBr,
        });
      } else {
        alertas.push({
          campo: 'dataNascimento',
          rotulo: ROTULOS_CAMPOS_CADASTRO.dataNascimento,
          valorBruto: val,
          motivo: dt.motivo || 'Data de nascimento inválida — revise.',
          tipo: 'invalido',
        });
      }
    }
  }

  // E-mail
  if (camposBrutos.email?.length) {
    const val = camposBrutos.email.join(' ').trim();
    if (!isPlaceholderVazio(val)) {
      const em = validarEmail(val);
      if (em.valido) {
        registrarIdentificado('email', em.normalizado);
      } else {
        alertas.push({
          campo: 'email',
          rotulo: ROTULOS_CAMPOS_CADASTRO.email,
          valorBruto: val,
          motivo: em.motivo || 'E-mail inválido — revise antes de salvar.',
          tipo: 'invalido',
        });
      }
    }
  }

  // Endereço (preserva múltiplas linhas unidas com vírgula limpa)
  if (camposBrutos.endereco?.length) {
    const partes = camposBrutos.endereco
      .map((l) => l.replace(/^[,\-–—\s]+|[,\s]+$/g, '').trim())
      .filter((l) => !isPlaceholderVazio(l));
    if (partes.length > 0) {
      const enderecoFinal = partes.join(', ').replace(/,\s*,+/g, ', ').trim();
      registrarIdentificado('endereco', enderecoFinal);

      // Extrai CEP embutido no endereço caso não tenha campo CEP explícito
      const cepNoEnd = extrairCepDeTexto(enderecoFinal);
      if (cepNoEnd && !camposBrutos.cep?.length) {
        cepIdentificado = cepNoEnd;
        registrarIdentificado('cep', cepNoEnd, {
          origem: 'endereco',
          observacao: 'CEP identificado automaticamente no endereço (ViaCEP disponível sob solicitação).',
        });
      }
    }
  }

  // CEP explícito
  if (camposBrutos.cep?.length) {
    const val = camposBrutos.cep.join(' ').trim();
    if (!isPlaceholderVazio(val)) {
      const cepLimpo = extrairCepDeTexto(val);
      if (cepLimpo) {
        cepIdentificado = cepLimpo;
        registrarIdentificado('cep', cepLimpo, {
          observacao: 'ViaCEP disponível sob solicitação.',
        });
      } else {
        alertas.push({
          campo: 'cep',
          rotulo: ROTULOS_CAMPOS_CADASTRO.cep,
          valorBruto: val,
          motivo: 'CEP inválido (esperado 8 dígitos no padrão 00000-000).',
          tipo: 'invalido',
        });
      }
    }
  }

  // Profissão
  if (camposBrutos.profissao?.length) {
    const val = camposBrutos.profissao.join(' ').replace(/\s+/g, ' ').trim();
    if (!isPlaceholderVazio(val)) {
      registrarIdentificado('profissao', val);
    }
  }

  // Estado Civil
  if (camposBrutos.estadoCivil?.length) {
    const val = camposBrutos.estadoCivil.join(' ').trim();
    if (!isPlaceholderVazio(val)) {
      const ec = normalizarEstadoCivil(val);
      if (ec.valor) {
        const labelsEc: Record<string, string> = {
          solteiro: 'Solteiro(a)',
          casado: 'Casado(a)',
          divorciado: 'Divorciado(a)',
          viuvo: 'Viúvo(a)',
        };
        registrarIdentificado('estadoCivil', ec.valor, {
          valorExibicao: labelsEc[ec.valor] || ec.valor,
          observacao: ec.observacao,
        });
      } else {
        alertas.push({
          campo: 'estadoCivil',
          rotulo: ROTULOS_CAMPOS_CADASTRO.estadoCivil,
          valorBruto: val,
          motivo: 'Estado civil não reconhecido nas opções padrão — selecione manualmente.',
          tipo: 'ambiguo',
        });
      }
    }
  }

  // Convênio
  if (camposBrutos.convenio?.length) {
    const val = camposBrutos.convenio.join(' ').trim();
    if (!isPlaceholderVazio(val)) {
      const conv = normalizarConvenio(val);
      if (conv) {
        registrarIdentificado('convenio', conv);
      } else {
        alertas.push({
          campo: 'convenio',
          rotulo: ROTULOS_CAMPOS_CADASTRO.convenio,
          valorBruto: val,
          motivo: 'Convênio fora da lista padrão — selecione manualmente ou registre em observações.',
          tipo: 'ambiguo',
        });
      }
    }
  }

  // Origem do paciente
  if (camposBrutos.origemLead?.length) {
    const val = camposBrutos.origemLead.join(' ').trim();
    if (!isPlaceholderVazio(val)) {
      const org = normalizarOrigemLead(val, origensDisponiveis);
      if (org.id) {
        registrarIdentificado('origemLead', org.id, {
          valorExibicao: org.label || org.id,
        });
      } else {
        alertas.push({
          campo: 'origemLead',
          rotulo: ROTULOS_CAMPOS_CADASTRO.origemLead,
          valorBruto: val,
          motivo: 'Origem não corresponde a um canal cadastrado — selecione ou adicione manualmente.',
          tipo: 'ambiguo',
        });
      }
    }
  }

  // Última visita ao dentista (Integração Clínica — relato do paciente)
  if (camposBrutos.ultimaConsulta?.length) {
    const val = camposBrutos.ultimaConsulta.join(' ').replace(/\s+/g, ' ').trim();
    if (!isPlaceholderVazio(val)) {
      registrarIdentificado('ultimaConsulta', val, {
        observacao: 'Será registrado como relato do paciente no histórico clínico (não confirmado pela profissional).',
      });
    }
  }

  // Campos clínicos / observações adicionais
  const textCamposSimples: CampoCadastroImportavel[] = [
    'alergias',
    'medicamentos',
    'historicoMedico',
    'observacoes',
  ];
  for (const c of textCamposSimples) {
    if (camposBrutos[c]?.length) {
      const val = camposBrutos[c]!.join(' ').replace(/\s+/g, ' ').trim();
      if (!isPlaceholderVazio(val)) {
        registrarIdentificado(c, val);
      }
    }
  }

  // Trechos não classificados -> destacados como ambíguos para revisão humana
  for (const trecho of trechosNaoClassificados) {
    alertas.push({
      rotulo: 'Trecho não classificado',
      valorBruto: trecho,
      motivo: 'Não foi possível associar com segurança a um campo — revise e copie manualmente se relevante.',
      tipo: 'nao_classificado',
    });
  }

  // Campos principais ausentes (para transparência de que nada foi inventado)
  const camposPrincipaisMonitorados: CampoCadastroImportavel[] = [
    'nome',
    'telefone',
    'cpf',
    'dataNascimento',
    'email',
    'endereco',
    'ultimaConsulta',
  ];
  const ausentes = camposPrincipaisMonitorados.filter(
    (c) => !campos[c] && !alertas.some((a) => a.campo === c)
  );

  const possuiCamposComplementares = identificados.some((item) =>
    CAMPOS_COMPLEMENTARES_SET.has(item.campo)
  );

  return {
    campos,
    idadeCalculada,
    cepIdentificado,
    identificados,
    ausentes,
    alertas,
    possuiUltimaVisitaRelatada: Boolean(campos.ultimaConsulta),
    possuiCamposComplementares,
  };
}

// ============================================================================
// DETECÇÃO DE POSSÍVEIS PACIENTES DUPLICADOS
// ============================================================================

export interface PacienteResumoDuplicidade {
  id: string;
  nome?: string;
  cpf?: string;
  telefone?: string;
  email?: string;
  status?: string;
}

function normalizarNomeComparacao(nome: string): string {
  return removerAcentos(String(nome || ''))
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extrairUltimosDigitosTelefone(tel: string): string {
  let d = String(tel || '').replace(/\D/g, '');
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) d = d.slice(2);
  if ((d.length === 11 || d.length === 12) && d.startsWith('0')) d = d.slice(1);
  return d;
}

export function detectarPossiveisDuplicados(
  candidato: { nome?: string; cpf?: string; telefone?: string; email?: string },
  pacientesExistentes: PacienteResumoDuplicidade[],
  ignorarPacienteId?: string
): PossivelDuplicadoPaciente[] {
  const cpfCand = String(candidato.cpf || '').replace(/\D/g, '');
  const telCand = extrairUltimosDigitosTelefone(candidato.telefone || '');
  const emailCand = String(candidato.email || '').trim().toLowerCase();
  const nomeCand = normalizarNomeComparacao(candidato.nome || '');
  const tokensCand = nomeCand.split(' ').filter((t) => t.length >= 3);

  const encontrados: PossivelDuplicadoPaciente[] = [];

  for (const p of pacientesExistentes || []) {
    if (!p?.id || (ignorarPacienteId && p.id === ignorarPacienteId)) continue;

    const motivos: string[] = [];
    let nivel: 'alto' | 'medio' = 'medio';

    const cpfP = String(p.cpf || '').replace(/\D/g, '');
    if (cpfCand.length === 11 && cpfP.length === 11 && cpfCand === cpfP) {
      motivos.push('CPF idêntico');
      nivel = 'alto';
    }

    const telP = extrairUltimosDigitosTelefone(p.telefone || '');
    if (telCand.length >= 10 && telP.length >= 10 && telCand === telP) {
      motivos.push('Telefone/WhatsApp idêntico');
      nivel = 'alto';
    }

    const emailP = String(p.email || '').trim().toLowerCase();
    if (emailCand && emailP && emailCand === emailP) {
      motivos.push('E-mail idêntico');
      nivel = 'alto';
    }

    const nomeP = normalizarNomeComparacao(p.nome || '');
    if (nomeCand.length >= 6 && nomeP.length >= 6) {
      if (nomeCand === nomeP) {
        motivos.push('Nome completo idêntico');
        nivel = 'alto';
      } else if (tokensCand.length >= 2) {
        const tokensP = nomeP.split(' ').filter((t) => t.length >= 3);
        if (tokensP.length >= 2) {
          const primeiroIgual = tokensCand[0] === tokensP[0];
          const ultimoIgual = tokensCand[tokensCand.length - 1] === tokensP[tokensP.length - 1];
          const intersecao = tokensCand.filter((t) => tokensP.includes(t));
          if (primeiroIgual && ultimoIgual && intersecao.length >= 2) {
            motivos.push('Nome muito semelhante');
          }
        }
      }
    }

    if (motivos.length > 0) {
      encontrados.push({
        pacienteId: p.id,
        nome: p.nome || 'Paciente sem nome',
        telefone: p.telefone,
        cpf: p.cpf,
        status: p.status,
        motivos,
        nivel,
      });
    }
  }

  return encontrados.sort((a, b) => (a.nivel === 'alto' ? -1 : 1) - (b.nivel === 'alto' ? -1 : 1));
}

// ============================================================================
// PROTEÇÃO CONTRA SOBRESCRITA DE DADOS EXISTENTES
// ============================================================================

export function calcularPlanoAplicacaoImportacao(
  valoresAtuais: Partial<Record<CampoCadastroImportavel, string>>,
  valoresImportados: Partial<Record<CampoCadastroImportavel, string>>
): PlanoAplicacaoImportacao {
  const aplicarDireto: Partial<Record<CampoCadastroImportavel, string>> = {};
  const conflitos: ConflitoSobrescritaCampo[] = [];
  const jaIguais: CampoCadastroImportavel[] = [];

  for (const [key, novoRaw] of Object.entries(valoresImportados) as Array<
    [CampoCadastroImportavel, string | undefined]
  >) {
    const novo = String(novoRaw || '').trim();
    if (!novo) continue;

    const atual = String(valoresAtuais[key] || '').trim();
    // Convênio padrão 'particular' quando não alterado manualmente não bloqueia se for o mesmo
    if (!atual || (key === 'convenio' && atual === 'particular' && novo !== 'particular')) {
      aplicarDireto[key] = novo;
      continue;
    }

    if (atual.toLowerCase() === novo.toLowerCase()) {
      jaIguais.push(key);
      continue;
    }

    conflitos.push({
      campo: key,
      rotulo: ROTULOS_CAMPOS_CADASTRO[key],
      valorAtual: atual,
      valorImportado: novo,
    });
  }

  return { aplicarDireto, conflitos, jaIguais };
}

// ============================================================================
// INTEGRAÇÃO CLÍNICA SEGURA (RELATO DO PACIENTE — SEM ANAMNESE ASSINADA)
// ============================================================================

export function integrarUltimaVisitaRelatadaNoHistorico(
  historicoAtual: string,
  ultimaVisitaRelatada: string
): string {
  const relato = String(ultimaVisitaRelatada || '').trim();
  const historico = String(historicoAtual || '').trim();
  if (!relato) return historico;

  const linhaRelato = `${PREFIXO_ULTIMA_VISITA_RELATADA} ${relato}`;
  const linhas = historico ? historico.split('\n') : [];
  const idxExistente = linhas.findIndex((l) => l.trim().startsWith(PREFIXO_ULTIMA_VISITA_RELATADA));

  if (idxExistente >= 0) {
    linhas[idxExistente] = linhaRelato;
    return linhas.join('\n').trim();
  }

  return historico ? `${historico}\n${linhaRelato}` : linhaRelato;
}
