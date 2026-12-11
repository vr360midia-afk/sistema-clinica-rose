/**
 * Motor Puro da V4.7.0 — Jornada Inteligente do Paciente & Galeria Clínica
 *
 * Princípios:
 * - Reutiliza integralmente os dados oficiais do paciente sem criar fontes concorrentes.
 * - Separa explicitamente indicadores clínicos de indicadores financeiros.
 * - Nunca gera ou infere informações clínicas inexistentes.
 * - Nunca duplica arquivos de imagem nem realiza diagnóstico automatizado por imagem.
 */

export interface ResumoInteligentePaciente {
  clinico: {
    dataCadastro: string | null;
    tempoRelacionamentoLabel: string;
    ultimoAtendimento: string | null;
    proximoAtendimento: string | null;
    tratamentosContratados: number;
    tratamentosConcluidos: number;
    tratamentosEmAndamento: number;
    sessoesRealizadas: number;
    sessoesPendentes: number;
    pendenciasClinicas: number;
    pendenciasDocumentais: number;
  };
  financeiro: {
    totalContratado: number;
    totalRecebido: number;
    saldoFinanceiro: number;
    parcelasVencidas: number;
  };
}

export type FaseFotoClinica = 'inicial' | 'evolucao' | 'final' | 'outras';

export interface FotoClinicaCatalogada {
  id: string;
  nome: string;
  url: string;
  dataIso: string;
  fase: FaseFotoClinica;
  tratamentoLabel: string;
  procedimentoLabel: string;
  sessaoLabel: string;
  categoriaOriginal: string;
  autor?: string;
}

function isoDate(raw: any): string | null {
  if (!raw) return null;
  if (raw instanceof Date && !isNaN(raw.getTime())) {
    return `${raw.getFullYear()}-${String(raw.getMonth() + 1).padStart(2, '0')}-${String(raw.getDate()).padStart(2, '0')}`;
  }
  const s = String(raw);
  const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (m) return m[1];
  const dt = new Date(s);
  if (isNaN(dt.getTime())) return null;
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export function formatarTempoRelacionamento(dataInicioIso: string | null, agora = new Date()): string {
  if (!dataInicioIso) return 'Cadastro recente';
  const dt = new Date(`${dataInicioIso}T12:00:00`);
  if (isNaN(dt.getTime())) return 'Cadastro recente';
  const diffDias = Math.max(0, Math.floor((agora.getTime() - dt.getTime()) / (1000 * 60 * 60 * 24)));
  if (diffDias < 30) return diffDias === 0 ? 'Hoje' : `${diffDias} dia(s)`;
  const meses = Math.floor(diffDias / 30);
  if (meses < 12) return `${meses} mês(es)`;
  const anos = Math.floor(meses / 12);
  const restoMeses = meses % 12;
  return restoMeses > 0 ? `${anos} ano(s) e ${restoMeses} mês(es)` : `${anos} ano(s)`;
}

export function calcularResumoInteligentePaciente(params: {
  paciente: any;
  consultas: any[];
  prontuarios: any[];
  anamneses: any[];
  orcamentos: any[];
  tratamentos: any[];
  documentosCentrais: any[];
  documentosClinicos: any[];
  transacoes: any[];
  agora?: Date;
}): ResumoInteligentePaciente {
  const agora = params.agora || new Date();
  const hojeIso = isoDate(agora) || '';
  const pid = params.paciente?.id;

  const dataCadastro = isoDate(
    params.paciente?.criado_em || params.paciente?.createdAt || params.paciente?.dataCadastro
  );

  const consPac = (params.consultas || []).filter((c) => (c?.pacienteId || c?.paciente_id) === pid);
  const passadas = consPac
    .filter((c) => {
      const d = isoDate(c?.data);
      return d && d <= hojeIso && String(c?.status || '').toLowerCase() !== 'cancelado';
    })
    .sort((a, b) => String(isoDate(b?.data) || '').localeCompare(String(isoDate(a?.data) || '')));

  const prontsPac = (params.prontuarios || [])
    .filter((p) => (p?.pacienteId || p?.paciente_id) === pid)
    .sort((a, b) => String(isoDate(b?.data || b?.criado_em) || '').localeCompare(String(isoDate(a?.data || a?.criado_em) || '')));

  const ultimoAtendimento =
    isoDate(prontsPac[0]?.data || prontsPac[0]?.criado_em) ||
    isoDate(passadas[0]?.data) ||
    null;

  const futuras = consPac
    .filter((c) => {
      const d = isoDate(c?.data);
      const st = String(c?.status || '').toLowerCase();
      return d && d >= hojeIso && !['cancelado', 'concluido', 'faltou'].includes(st);
    })
    .sort((a, b) => String(isoDate(a?.data) || '').localeCompare(String(isoDate(b?.data) || '')));
  const proximoAtendimento = futuras[0]
    ? `${isoDate(futuras[0].data)}${futuras[0].hora ? ` às ${String(futuras[0].hora).slice(0, 5)}` : ''}`
    : null;

  const trats = (params.tratamentos || []).filter((t) => t?.status !== 'cancelado');
  const tratamentosContratados = trats.filter(
    (t) => Boolean(t?.orcamento_id || t?.contrato_id) || t?.tipo_valor === 'contratado'
  ).length;
  const tratamentosConcluidos = trats.filter((t) => t?.status === 'concluido').length;
  const tratamentosEmAndamento = trats.filter((t) => t?.status !== 'concluido').length;

  let sessoesRealizadas = 0;
  let sessoesPendentes = 0;
  trats.forEach((t) => {
    const ss = Array.isArray(t?.sessoes) ? t.sessoes : [];
    sessoesRealizadas += ss.filter((s: any) => s?.status === 'realizada').length;
    sessoesPendentes += ss.filter((s: any) => s?.status === 'prevista' || s?.status === 'agendada').length;
  });

  const temAnamnese = (params.anamneses || []).some((a) => (a?.pacienteId || a?.paciente_id) === pid);
  const pendenciasClinicas =
    (!temAnamnese ? 1 : 0) +
    (tratamentosEmAndamento > 0 && !proximoAtendimento ? 1 : 0) +
    sessoesPendentes;

  const docsPendentesCentral = (params.documentosCentrais || []).filter(
    (d) => d?.status === 'assinatura_paciente_pendente' || d?.status === 'aguardando_assinatura'
  ).length;
  const contratosPendentes = (params.documentosClinicos || []).filter(
    (d) => (d?.pacienteId || d?.paciente_id) === pid && d?.tipo === 'contrato' && !d?.assinado_em && !d?.assinadoEm
  ).length;
  const pendenciasDocumentais = docsPendentesCentral + contratosPendentes;

  const orcsAprov = (params.orcamentos || []).filter((o) => o?.status === 'aprovado');
  const totalContratado = Number(
    orcsAprov.reduce((s, o) => s + Number(o?.total ?? o?.valor_total ?? 0), 0).toFixed(2)
  );
  const txsPac = (params.transacoes || []).filter(
    (t) => (t?.pacienteId || t?.paciente_id) === pid && t?.tipo === 'receita' && t?.status !== 'cancelado'
  );
  const totalRecebido = Number(
    txsPac
      .filter((t) => t?.status === 'pago')
      .reduce((s, t) => s + Number(t?.valor || 0), 0)
      .toFixed(2)
  );
  const saldoFinanceiro = Math.max(0, Number((totalContratado - totalRecebido).toFixed(2)));
  const parcelasVencidas = txsPac.filter((t) => {
    const d = isoDate(t?.data);
    return t?.status !== 'pago' && d && d < hojeIso;
  }).length;

  return {
    clinico: {
      dataCadastro,
      tempoRelacionamentoLabel: formatarTempoRelacionamento(dataCadastro, agora),
      ultimoAtendimento,
      proximoAtendimento,
      tratamentosContratados,
      tratamentosConcluidos,
      tratamentosEmAndamento,
      sessoesRealizadas,
      sessoesPendentes,
      pendenciasClinicas,
      pendenciasDocumentais,
    },
    financeiro: {
      totalContratado,
      totalRecebido,
      saldoFinanceiro,
      parcelasVencidas,
    },
  };
}

export function classificarFotosClinicas(documentosPaciente: any[]): FotoClinicaCatalogada[] {
  return (documentosPaciente || [])
    .filter((d) => {
      const url = String(d?.url || d?.arquivoUrl || d?.arquivo_url || '');
      const tipo = String(d?.tipo || d?.categoria || '').toLowerCase();
      const nome = String(d?.nome || d?.titulo || '').toLowerCase();
      if (!url) return false;
      return (
        tipo.includes('foto') ||
        tipo.includes('imagem') ||
        url.startsWith('data:image/') ||
        /\.(jpg|jpeg|png|webp|gif|heic|svg)(\?|$)/i.test(url) ||
        /\.(jpg|jpeg|png|webp|gif|heic|svg)$/i.test(nome)
      );
    })
    .map((d) => {
      const texto = `${d?.nome || ''} ${d?.titulo || ''} ${d?.categoria || ''} ${d?.observacoes || ''}`.toLowerCase();
      let fase: FaseFotoClinica = 'outras';
      if (/antes|inicial|avaliacao|avaliação|pre[\s-]|pré[\s-]/i.test(texto)) {
        fase = 'inicial';
      } else if (/depois|final|conclus|resultado|alta/i.test(texto)) {
        fase = 'final';
      } else if (/evoluc|evoluç|sessao|sessão|andamento|etapa|prova/i.test(texto)) {
        fase = 'evolucao';
      }

      return {
        id: String(d.id),
        nome: String(d.nome || d.titulo || 'Fotografia clínica'),
        url: String(d.url || d.arquivoUrl || d.arquivo_url),
        dataIso: isoDate(d.data || d.criado_em || d.createdAt) || '',
        fase,
        tratamentoLabel: String(d.plano_titulo || d.tratamento || 'Registro clínico'),
        procedimentoLabel: String(d.procedimento || d.categoria || 'Fotografia'),
        sessaoLabel: d.sessao ? `Sessão ${d.sessao}` : '',
        categoriaOriginal: String(d.categoria || d.tipo || 'Foto'),
        autor: d.profissional || undefined,
      };
    })
    .sort((a, b) => b.dataIso.localeCompare(a.dataIso));
}
