/**
 * Parser OFX / CSV e Motor de Sugestão de Correspondências para Conciliação Bancária V4
 * 100% em centavos inteiros, com hash determinístico para impedir importação duplicada.
 */

import { reaisParaCentavos } from '@/utils/contasFinanceirasEngine';
import { ContaFinanceiraV4, ExtratoImportadoV4 } from '@/types/contasFinanceirasV4';

export interface LinhaExtratoParseada {
  fitidOuHash: string;
  dataMovimento: string; // YYYY-MM-DD
  valorCentavos: number;
  tipoSinal: 'credito' | 'debito';
  descricaoBanco: string;
  categoriaSugerida: 'operacional' | 'taxa' | 'estorno' | 'transferencia';
}

export interface ResultadoParseExtrato {
  formato: 'ofx' | 'csv';
  linhas: LinhaExtratoParseada[];
  saldoExtratoCentavos?: number | null;
  dataSaldoExtrato?: string | null;
  avisos: string[];
}

function hashDeterministico(texto: string): string {
  // FNV-1a 64-bit compatível com browser e Node sem dependências externas
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5;
  for (let i = 0; i < texto.length; i += 1) {
    const ch = texto.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x01000193);
  }
  return `h_${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

function classificarDescricaoBanco(desc: string): 'operacional' | 'taxa' | 'estorno' | 'transferencia' {
  const d = (desc || '').toLowerCase();
  if (d.includes('estorno') || d.includes('devolucao') || d.includes('devolução') || d.includes('chargeback')) {
    return 'estorno';
  }
  if (d.includes('tarifa') || d.includes('taxa') || d.includes('iof') || d.includes('anuidade') || d.includes('mdr')) {
    return 'taxa';
  }
  if (
    d.includes('transf') ||
    d.includes('ted ') ||
    d.includes('doc ') ||
    d.includes('repasse') ||
    d.includes('infinitepay') ||
    d.includes('pagseguro') ||
    d.includes('stone') ||
    d.includes('ton ')
  ) {
    return 'transferencia';
  }
  return 'operacional';
}

function normalizarDataOfx(raw: string): string | null {
  const m = (raw || '').trim().match(/^(\d{4})(\d{2})(\d{2})/);
  if (!m) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

function normalizarDataFlexivel(raw: string): string | null {
  const s = (raw || '').trim().replace(/^["']|["']$/g, '');
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const br = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (br) {
    return `${br[3]}-${br[2].padStart(2, '0')}-${br[1].padStart(2, '0')}`;
  }
  return null;
}

export function parsearExtratoOFX(conteudo: string): ResultadoParseExtrato {
  const avisos: string[] = [];
  const linhas: LinhaExtratoParseada[] = [];

  const extrairTag = (bloco: string, tag: string): string => {
    const rx = new RegExp(`<${tag}>([^<\\r\\n]+)`, 'i');
    const m = bloco.match(rx);
    return m ? m[1].trim() : '';
  };

  // Saldo de fechamento do OFX (<LEDGERBAL>)
  let saldoExtratoCentavos: number | null = null;
  let dataSaldoExtrato: string | null = null;
  const ledgerMatch = conteudo.match(/<LEDGERBAL>([\s\S]*?)(?:<\/LEDGERBAL>|<AVAILBAL>|<\/STMTRS>)/i);
  if (ledgerMatch) {
    const balAmt = extrairTag(ledgerMatch[1], 'BALAMT');
    const dtAsOf = extrairTag(ledgerMatch[1], 'DTASOF');
    if (balAmt) saldoExtratoCentavos = reaisParaCentavos(balAmt);
    if (dtAsOf) dataSaldoExtrato = normalizarDataOfx(dtAsOf);
  }

  const blocos = conteudo.match(/<STMTTRN>[\s\S]*?(?=<\/STMTTRN>|<STMTTRN>|<\/BANKTRANLIST>)/gi) || [];
  const ocorrenciasHash = new Map<string, number>();

  for (const bloco of blocos) {
    const dtRaw = extrairTag(bloco, 'DTPOSTED');
    const amtRaw = extrairTag(bloco, 'TRNAMT');
    const fitid = extrairTag(bloco, 'FITID');
    const memo = extrairTag(bloco, 'MEMO');
    const name = extrairTag(bloco, 'NAME');
    const trnType = extrairTag(bloco, 'TRNTYPE').toUpperCase();

    const dataMovimento = normalizarDataOfx(dtRaw);
    if (!dataMovimento) {
      avisos.push('Linha OFX ignorada por data inválida.');
      continue;
    }

    const signedCent = reaisParaCentavos(amtRaw);
    if (signedCent === 0) continue;

    const tipoSinal: 'credito' | 'debito' =
      signedCent > 0 && trnType !== 'DEBIT' ? 'credito' : 'debito';
    const valorCentavos = Math.abs(signedCent);
    const descricaoBanco = [name, memo].filter(Boolean).join(' — ') || 'Movimento bancário OFX';

    const baseKey = fitid
      ? `ofx_${fitid}`
      : hashDeterministico(`${dataMovimento}|${tipoSinal}|${valorCentavos}|${descricaoBanco}`);
    const seq = (ocorrenciasHash.get(baseKey) || 0) + 1;
    ocorrenciasHash.set(baseKey, seq);

    linhas.push({
      fitidOuHash: seq > 1 ? `${baseKey}_${seq}` : baseKey,
      dataMovimento,
      valorCentavos,
      tipoSinal,
      descricaoBanco,
      categoriaSugerida: classificarDescricaoBanco(descricaoBanco),
    });
  }

  return {
    formato: 'ofx',
    linhas,
    saldoExtratoCentavos,
    dataSaldoExtrato,
    avisos,
  };
}

function splitCsvLinha(linha: string, sep: string): string[] {
  const cols: string[] = [];
  let atual = '';
  let emAspas = false;
  for (let i = 0; i < linha.length; i += 1) {
    const c = linha[i];
    if (c === '"') {
      emAspas = !emAspas;
    } else if (c === sep && !emAspas) {
      cols.push(atual.trim());
      atual = '';
    } else {
      atual += c;
    }
  }
  cols.push(atual.trim());
  return cols;
}

export function parsearExtratoCSV(conteudo: string): ResultadoParseExtrato {
  const avisos: string[] = [];
  const linhas: LinhaExtratoParseada[] = [];

  const rawLines = conteudo
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (rawLines.length < 2) {
    return { formato: 'csv', linhas: [], avisos: ['CSV sem linhas suficientes para importação.'] };
  }

  const headerLine = rawLines[0];
  const sep = (headerLine.match(/;/g) || []).length >= (headerLine.match(/,/g) || []).length ? ';' : ',';
  const headers = splitCsvLinha(headerLine, sep).map((h) =>
    h
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
  );

  const idxData = headers.findIndex((h) => h.includes('data') || h.includes('date'));
  const idxDesc = headers.findIndex(
    (h) => h.includes('desc') || h.includes('hist') || h.includes('memo') || h.includes('lancamento') || h.includes('titulo')
  );
  const idxValor = headers.findIndex((h) => h.includes('valor') || h.includes('amount') || h.includes('quantia'));
  const idxTipo = headers.findIndex((h) => h.includes('tipo') || h.includes('natureza') || h.includes('dc'));
  const idxId = headers.findIndex((h) => h.includes('id') || h.includes('identificador') || h.includes('fitid'));

  if (idxData === -1 || idxValor === -1) {
    return {
      formato: 'csv',
      linhas: [],
      avisos: ['Colunas obrigatórias "Data" e "Valor" não identificadas no cabeçalho CSV.'],
    };
  }

  const ocorrenciasHash = new Map<string, number>();
  for (let i = 1; i < rawLines.length; i += 1) {
    const cols = splitCsvLinha(rawLines[i], sep);
    const dataMovimento = normalizarDataFlexivel(cols[idxData] || '');
    if (!dataMovimento) continue;

    const rawValor = cols[idxValor] || '';
    const signedCent = reaisParaCentavos(rawValor);
    if (signedCent === 0) continue;

    const tipoCol = idxTipo >= 0 ? (cols[idxTipo] || '').toLowerCase() : '';
    const ehDebitoPorCol = tipoCol === 'd' || tipoCol.includes('deb') || tipoCol.includes('said');
    const tipoSinal: 'credito' | 'debito' =
      signedCent < 0 || ehDebitoPorCol ? 'debito' : 'credito';
    const valorCentavos = Math.abs(signedCent);
    const descricaoBanco = (idxDesc >= 0 ? cols[idxDesc] : '') || `Movimento CSV linha ${i + 1}`;
    const extId = idxId >= 0 ? cols[idxId] : '';

    const baseKey = extId
      ? `csv_${extId}`
      : hashDeterministico(`${dataMovimento}|${tipoSinal}|${valorCentavos}|${descricaoBanco}`);
    const seq = (ocorrenciasHash.get(baseKey) || 0) + 1;
    ocorrenciasHash.set(baseKey, seq);

    linhas.push({
      fitidOuHash: seq > 1 ? `${baseKey}_${seq}` : baseKey,
      dataMovimento,
      valorCentavos,
      tipoSinal,
      descricaoBanco,
      categoriaSugerida: classificarDescricaoBanco(descricaoBanco),
    });
  }

  return { formato: 'csv', linhas, avisos };
}

export interface SugestaoMatchConciliacao {
  extratoItemId: string;
  transacaoSugeridaId?: string | null;
  candidatasIds?: string[];
  ambiguo?: boolean;
  tipoSugestao:
    | 'match_exato'
    | 'match_parcial'
    | 'possivel_duplicidade'
    | 'taxa_bancaria'
    | 'transferencia_interna'
    | 'estorno'
    | 'sem_correspondencia';
  confianca: number; // 0..100
  motivo: string;
  contaContraparteSugeridaId?: string | null;
}

function diffDiasAbs(aISO: string, bISO: string): number {
  const ta = new Date(`${aISO.slice(0, 10)}T12:00:00Z`).getTime();
  const tb = new Date(`${bISO.slice(0, 10)}T12:00:00Z`).getTime();
  if (Number.isNaN(ta) || Number.isNaN(tb)) return 999;
  return Math.round(Math.abs(ta - tb) / (24 * 60 * 60 * 1000));
}

export function sugerirCorrespondenciasConciliacao(
  itensExtrato: ExtratoImportadoV4[],
  transacoesConta: any[],
  todasContas: ContaFinanceiraV4[]
): SugestaoMatchConciliacao[] {
  const itensPendentes = itensExtrato.filter((i) => i.statusMatch !== 'conciliado');
  const transacoesLivres = transacoesConta.filter(
    (t) => !t.conciliado && String(t.status || '').toLowerCase() !== 'estornado' && String(t.status || '').toLowerCase() !== 'cancelado'
  );

  // Pré-cálculo bidirecional para detectar ambiguidade tanto 1->N quanto M->1 (impede conciliação automática ambígua)
  const candidatasPorItem = new Map<string, any[]>();
  const itensPorTx = new Map<string, string[]>();

  for (const item of itensPendentes) {
    const tipoEsperado = item.tipoSinal === 'credito' ? 'receita' : 'despesa';
    const candidatas = transacoesLivres.filter((t) => {
      if (t.tipo !== tipoEsperado) return false;
      const valCent =
        t.tipo === 'receita' && t.valorLiquido !== undefined && t.valorLiquido !== null
          ? reaisParaCentavos(t.valorLiquido)
          : reaisParaCentavos(t.valor);
      if (valCent !== item.valorCentavos) return false;
      const dtTx = String(t.dataLiquidacao || t.data || '').slice(0, 10);
      return diffDiasAbs(item.dataMovimento, dtTx) <= 3;
    });
    candidatasPorItem.set(item.id, candidatas);
    for (const tx of candidatas) {
      const arr = itensPorTx.get(tx.id) || [];
      arr.push(item.id);
      itensPorTx.set(tx.id, arr);
    }
  }

  const txUsadas = new Set<string>();
  const sugestoes: SugestaoMatchConciliacao[] = [];

  for (const item of itensPendentes) {
    const tipoEsperado = item.tipoSinal === 'credito' ? 'receita' : 'despesa';
    const candidatasExatas = (candidatasPorItem.get(item.id) || []).filter((t) => !txUsadas.has(t.id));

    // Caso 1a: Ambiguidade 1->N (1 linha do extrato combina com múltiplos lançamentos do sistema)
    if (candidatasExatas.length > 1) {
      sugestoes.push({
        extratoItemId: item.id,
        transacaoSugeridaId: null,
        candidatasIds: candidatasExatas.map((c) => c.id),
        ambiguo: true,
        tipoSugestao: 'possivel_duplicidade',
        confianca: 0,
        motivo: `Ambíguo: encontrados ${candidatasExatas.length} lançamentos com mesmo valor na mesma janela de datas. Selecione manualmente.`,
      });
      continue;
    }

    // Caso 1b: Ambiguidade M->1 (múltiplas linhas do extrato disputam o mesmo lançamento do sistema)
    if (candidatasExatas.length === 1) {
      const tx = candidatasExatas[0];
      const competidores = itensPorTx.get(tx.id) || [];
      if (competidores.length > 1) {
        sugestoes.push({
          extratoItemId: item.id,
          transacaoSugeridaId: null,
          candidatasIds: [tx.id],
          ambiguo: true,
          tipoSugestao: 'possivel_duplicidade',
          confianca: 0,
          motivo: `Ambíguo: ${competidores.length} itens do extrato coincidem com o mesmo lançamento. Conciliação automática bloqueada — revise manualmente.`,
        });
        continue;
      }

      txUsadas.add(tx.id);
      const dias = diffDiasAbs(item.dataMovimento, String(tx.dataLiquidacao || tx.data || '').slice(0, 10));
      const fitidNorm = String(item.fitidOuHash || '').replace(/^(ofx_|csv_)/i, '').toLowerCase();
      const obsTx = `${tx.descricao || ''} ${tx.observacoes || ''}`.toLowerCase();
      const matchId = fitidNorm.length >= 4 && !fitidNorm.startsWith('h_') && obsTx.includes(fitidNorm);
      sugestoes.push({
        extratoItemId: item.id,
        transacaoSugeridaId: tx.id,
        candidatasIds: [tx.id],
        ambiguo: false,
        tipoSugestao: 'match_exato',
        confianca: matchId ? 100 : dias === 0 ? 99 : 92,
        motivo: matchId
          ? 'Valor, data e identificador bancário coincidentes.'
          : dias === 0
          ? 'Valor e data idênticos.'
          : `Valor idêntico (${dias} dia(s) de diferença).`,
      });
      continue;
    }

    // 2. Buscar possível recebimento parcial (mesmo dia/janela, valor menor que transação pendente)
    const parcial = transacoesLivres.find((t) => {
      if (txUsadas.has(t.id)) return false;
      if (t.tipo !== tipoEsperado) return false;
      const valCent = reaisParaCentavos(t.valor);
      const dtTx = String(t.data || t.vencimento || '').slice(0, 10);
      return item.valorCentavos < valCent && diffDiasAbs(item.dataMovimento, dtTx) <= 5;
    });

    if (parcial) {
      sugestoes.push({
        extratoItemId: item.id,
        transacaoSugeridaId: parcial.id,
        tipoSugestao: 'match_parcial',
        confianca: 70,
        motivo: 'Possível recebimento/pagamento parcial de lançamento existente.',
      });
      continue;
    }

    // 3. Classificação inteligente por texto do extrato (taxa, estorno, transferência)
    const cat = item.categoriaSugerida || classificarDescricaoBanco(item.descricaoBanco);
    if (cat === 'taxa') {
      sugestoes.push({
        extratoItemId: item.id,
        tipoSugestao: 'taxa_bancaria',
        confianca: 85,
        motivo: 'Identificado como tarifa/taxa bancária ou de operadora.',
      });
    } else if (cat === 'estorno') {
      sugestoes.push({
        extratoItemId: item.id,
        tipoSugestao: 'estorno',
        confianca: 85,
        motivo: 'Identificado como estorno ou devolução no extrato.',
      });
    } else if (cat === 'transferencia') {
      const descLower = item.descricaoBanco.toLowerCase();
      const contraparte = todasContas.find(
        (c) =>
          c.id !== item.contaFinanceiraId &&
          c.ativa &&
          (descLower.includes(c.nome.toLowerCase()) ||
            (c.instituicao && descLower.includes(c.instituicao.toLowerCase())))
      );
      sugestoes.push({
        extratoItemId: item.id,
        tipoSugestao: 'transferencia_interna',
        confianca: contraparte ? 88 : 75,
        motivo: contraparte
          ? `Possível transferência interna envolvendo "${contraparte.nome}".`
          : 'Identificado como transferência/repasse entre contas.',
        contaContraparteSugeridaId: contraparte?.id || null,
      });
    } else {
      sugestoes.push({
        extratoItemId: item.id,
        tipoSugestao: 'sem_correspondencia',
        confianca: 0,
        motivo: 'Nenhuma correspondência localizada no sistema.',
      });
    }
  }

  return sugestoes;
}
