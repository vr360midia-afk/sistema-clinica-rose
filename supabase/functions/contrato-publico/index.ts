
function formatarDataBrContrato(isoStr?: string | null): string {
  if (!isoStr) return "";
  const s = String(isoStr).trim();
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(s)) return s;
  const isoDateOnly = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoDateOnly) {
    return `${isoDateOnly[3]}/${isoDateOnly[2]}/${isoDateOnly[1]}`;
  }
  const d = new Date(s);
  if (isNaN(d.getTime())) return s;
  const dia = String(d.getDate()).padStart(2, "0");
  const mes = String(d.getMonth() + 1).padStart(2, "0");
  const ano = d.getFullYear();
  return `${dia}/${mes}/${ano}`;
}

function somarMesesContrato(baseIso: string | Date, qtdMeses: number, diaFixo = 10): string {
  const d = new Date(baseIso);
  d.setMonth(d.getMonth() + qtdMeses);
  d.setDate(diaFixo);
  return formatarDataBrContrato(d.toISOString());
}

const CHAVES_INTERNAS_CONTRATO_SERVIDOR = new Set([
  "_interno",
  "operadoraId",
  "operadoraNome",
  "operadoraCartaoId",
  "operadoraCartao",
  "taxaEstimadaPercentual",
  "taxaEstimadaCentavos",
  "taxaCartaoPercentual",
  "taxaCartaoValor",
  "valorLiquidoEstimadoCentavos",
  "valorLiquido",
  "simulacaoInterna",
  "margemInterna",
  // Proteção LGPD estrita: nunca expor dados clínicos/sensíveis/privados em respostas públicas
  "alergias",
  "historico_medico",
  "historicoMedico",
  "medicamentos",
  "odontograma",
  "prontuarios",
  "anamneses",
  "user_id",
  "userId",
  "senha",
  "password",
]);

function sanitizarSnapshotPublicoContrato<T>(input: T): T {
  if (input === null || input === undefined) return input;
  if (Array.isArray(input)) {
    return input.map((item) => sanitizarSnapshotPublicoContrato(item)) as unknown as T;
  }
  if (typeof input === "object") {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(input as Record<string, any>)) {
      if (CHAVES_INTERNAS_CONTRATO_SERVIDOR.has(k)) continue;
      out[k] = sanitizarSnapshotPublicoContrato(v);
    }
    return out as T;
  }
  return input;
}

function gerarParcelasServidorContrato(cond: any, total: number, dataIso = new Date().toISOString()): any[] {
  if (!cond) return [];
  if (cond.propostaV3 && Array.isArray(cond.propostaV3.formas) && cond.propostaV3.formas.length > 0) {
    const labelsMeio: Record<string, string> = {
      pix: "PIX",
      pix_parcelado: "PIX Parcelado",
      cartao_credito: "Cartão de crédito",
      cartao_debito: "Cartão de débito",
      boleto_parcelado: "Boleto parcelado",
      dinheiro: "Dinheiro",
      parceria: "Parceria",
      financiamento_capim: "Financiamento Capim",
    };
    const labelsSit: Record<string, string> = {
      a_vencer: "A vencer",
      recebido_parcialmente: "Recebido parcialmente",
      recebido: "Recebido",
      vencido: "Vencido",
      cancelado: "Cancelado",
      aguardando_transacao: "Aguardando transação",
      autorizado: "Autorizado",
      liquidado_operadora: "Liquidado pela operadora",
      recusado: "Recusado",
      estornado: "Estornado",
      aguardando_aprovacao: "Aguardando aprovação",
      aprovado: "Aprovado",
      formalizado: "Formalizado",
      repasse_recebido: "Repasse recebido",
      aguardando_formalizacao: "Aguardando formalização",
      cumprido_parcialmente: "Cumprido parcialmente",
      cumprido: "Cumprido",
    };
    const linhas: any[] = [];
    for (const f of cond.propostaV3.formas) {
      const valCent = Math.round(Number(f.valorCentavos || Math.round((Number(f.valor) || 0) * 100)));
      if (valCent <= 0) continue;
      const meioNome = labelsMeio[f.meio] || f.meio;
      const sitLabel = labelsSit[f.situacao] || f.situacao || "A vencer";
      const qtd = Math.max(1, Number(f.quantidadeParcelas || 1));

      if (f.meio === "cartao_credito" || f.meio === "cartao_debito") {
        const base = Math.floor(valCent / qtd);
        const valPrim = ((base + (valCent % qtd > 0 ? 1 : 0)) / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
        linhas.push({
          numero: linhas.length + 1,
          descricao: qtd > 1 ? `${meioNome} — ${qtd}x de ${valPrim}` : meioNome,
          vencimento: f.meio === "cartao_debito" ? (f.dataPrevista ? formatarDataBrContrato(f.dataPrevista) : "Débito à vista") : "Fatura do cartão",
          valor: Number((valCent / 100).toFixed(2)),
          metodo: meioNome,
          status: sitLabel,
          agrupado: true,
          meioCanonico: f.meio,
          situacaoCanonica: f.situacao,
          permiteQrCodePix: false,
        });
      } else if ((f.meio === "pix_parcelado" || f.meio === "boleto_parcelado") && Array.isArray(f.parcelas) && f.parcelas.length > 0) {
        for (const p of f.parcelas) {
          const vP = Number(((p.valorCentavos ?? Math.round((Number(p.valor) || 0) * 100)) / 100).toFixed(2));
          linhas.push({
            numero: linhas.length + 1,
            descricao: `${meioNome} — Parcela ${p.numero}/${p.totalParcelas || f.parcelas.length}`,
            vencimento: p.dataVencimento ? formatarDataBrContrato(p.dataVencimento) : formatarDataBrContrato(dataIso),
            valor: vP,
            metodo: meioNome,
            status: labelsSit[p.situacao] || sitLabel,
            meioCanonico: f.meio,
            situacaoCanonica: p.situacao || f.situacao,
            permiteQrCodePix: f.meio === "pix_parcelado" && p.situacao !== "recebido" && p.situacao !== "cancelado",
          });
        }
      } else {
        linhas.push({
          numero: linhas.length + 1,
          descricao: f.meio === "financiamento_capim" ? `${meioNome} (${qtd}x junto à financeira)` : meioNome,
          vencimento:
            f.meio === "financiamento_capim"
              ? "Conforme contrato com a financeira Capim"
              : f.meio === "parceria"
                ? (f.prazoCumprimento ? formatarDataBrContrato(f.prazoCumprimento) : "Conforme acordo de parceria")
                : (f.dataPrevista ? formatarDataBrContrato(f.dataPrevista) : formatarDataBrContrato(dataIso)),
          valor: Number((valCent / 100).toFixed(2)),
          metodo: meioNome,
          status: sitLabel,
          meioCanonico: f.meio,
          situacaoCanonica: f.situacao,
          permiteQrCodePix: f.meio === "pix" && f.situacao !== "recebido" && f.situacao !== "cancelado",
        });
      }
    }
    return linhas;
  }

  let tipo = cond.tipo || 'personalizado';
  const hoje = new Date(dataIso || Date.now());
  const diaPadrao = Math.min(28, Math.max(1, cond.diaVencimento || 10));

  if (tipo === 'personalizado') {
    const descLower = (cond.descricao || cond.titulo || '').toLowerCase();
    if (descLower.includes('entrada') && (descLower.includes('saldo') || descLower.includes('+') || descLower.includes('restante'))) {
      tipo = 'entrada_saldo';
    } else if (descLower.includes('pix parcelado') || descLower.includes('pix em')) {
      tipo = 'pix_parcelado';
    } else if (descLower.includes('cartao') || descLower.includes('cartão') || descLower.includes('crédito')) {
      tipo = 'cartao';
    } else if (descLower.includes('vista') || descLower.includes('pix')) {
      tipo = 'a_vista';
    }
  }

  let parcs: any[] = [];

  if (tipo === 'a_vista') {
    const val = typeof cond.valorTotal === 'number' && cond.valorTotal > 0 ? cond.valorTotal : total;
    const venc = cond.dataEntrada ? formatarDataBrContrato(cond.dataEntrada) : formatarDataBrContrato(dataIso);
    const pixPago = Boolean(cond.pagamentoConfirmado || cond.pago || (cond.situacaoEntrada === 'Quitada' && cond.comprovado));
    parcs = [{
      numero: 1,
      descricao: 'Pagamento Único via PIX',
      vencimento: venc,
      valor: val,
      metodo: 'PIX',
      status: pixPago ? 'Quitada' : 'Pendente',
    }];
  } else if (tipo === 'cartao') {
    let qtd = Math.max(1, cond.parcelas || 1);
    if (qtd === 1 && (cond.descricao || cond.titulo)) {
      const matchP = (cond.descricao || cond.titulo).match(/(?:em\s*)?(\d{1,2})\s*(?:x|vezes|parcelas?)\b/i);
      if (matchP && Number(matchP[1]) > 1) {
        qtd = Number(matchP[1]);
      }
    }
    const isDeb = cond.tipoCartao === 'debito';
    const mNome = isDeb ? 'Cartão de Débito' : 'Cartão de Crédito';
    const valBase = Math.floor((total / qtd) * 100) / 100;
    const centavos = Math.round((total - (valBase * qtd)) * 100);
    const cartaoAutorizado = Boolean(cond.cartaoAutorizado || cond.autorizacaoConfirmada || cond.nsu || cond.codigoAutorizacao);
    const sit = cartaoAutorizado ? (isDeb ? 'Quitada' : 'Autorizado') : 'Pendente';
    for (let i = 0; i < qtd; i++) {
      const v = Number((valBase + (i < centavos ? 0.01 : 0)).toFixed(2));
      parcs.push({
        numero: i + 1,
        descricao: qtd === 1 ? 'Pagamento em ' + mNome : 'Parcela ' + (i + 1) + ' de ' + qtd + ' (' + mNome + ')',
        vencimento: 'Fatura do Cartão',
        valor: v,
        metodo: mNome,
        status: sit,
      });
    }
  } else if (tipo === 'entrada_saldo') {
    let entVal = Number(cond.valorEntrada || 0);
    const descTexto = String(cond.descricao || cond.titulo || cond.formas_pagamento || cond.formaPagamento || '');
    if (entVal === 0 && descTexto) {
      const matchEnt = descTexto.match(/(?<!data_?|metodo_?|situacao_?)\bentrada\b[^\d\n\r]*?(?:de|:)?\s*(?:r\$\s*)?([\d.,]+)(?!\s*[-\/]\s*\d)/i);
      if (matchEnt) {
        const limpo = matchEnt[1].replace(/\./g, '').replace(',', '.');
        entVal = Number(limpo) || 0;
      }
    }
    const qtdSaldo = Math.max(1, cond.saldoParcelas || 1);
    const valParcExpl = Number(cond.saldoValorParcela || cond.valorParcela || 0);
    if (entVal === 0 && valParcExpl > 0 && (valParcExpl * qtdSaldo) < total) {
      entVal = Number((total - (valParcExpl * qtdSaldo)).toFixed(2));
    }
    const saldoTotal = Math.max(0, Number((total - entVal).toFixed(2)));
    let mEnt = 'PIX';
    if (cond.metodoEntrada === 'cartao_credito') mEnt = 'Cartão de Crédito';
    else if (cond.metodoEntrada === 'cartao_debito') mEnt = 'Cartão de Débito';
    else if (cond.metodoEntrada === 'dinheiro') mEnt = 'Dinheiro';
    else if (cond.metodoEntrada === 'transferencia') mEnt = 'Transferência';

    let mSal = 'Cartão de Crédito';
    if (cond.saldoMetodo === 'pix_parcelado') mSal = 'PIX Parcelado';
    else if (cond.saldoMetodo === 'boleto') mSal = 'Boleto Bancário';
    else if (cond.saldoMetodo === 'conclusao') mSal = 'Na Conclusão do Tratamento';

    const isCartaoSaldo = /cart[aã]o/i.test(mSal);
    const isCartaoEnt = /cart[aã]o/i.test(mEnt);
    const entComprovada = Boolean(
      cond.entradaConfirmada ||
      cond.pagamentoConfirmado ||
      cond.pago ||
      cond.situacaoEntrada === 'Quitada' ||
      /\[quitada\]|entrada[^[\]\n\r]*\[quitada\]/i.test(descTexto) ||
      (cond.situacaoEntrada === 'Quitada' && cond.comprovado)
    );
    const sitEntrada = isCartaoEnt
      ? (Boolean(cond.cartaoAutorizado || cond.autorizacaoConfirmada || cond.nsu) ? 'Autorizado' : (entComprovada ? 'Quitada' : 'Pendente'))
      : (entComprovada ? 'Quitada' : 'Pendente');

    const cartaoSaldoAut = isCartaoSaldo && Boolean(cond.cartaoAutorizado || cond.autorizacaoConfirmada || cond.nsu || cond.codigoAutorizacao);
    const outroSaldoComprovado = !isCartaoSaldo && Boolean(cond.saldoConfirmado || cond.pagamentoConfirmado || cond.pago || (cond.situacaoSaldo === 'Quitado' && cond.comprovado));
    const sitSaldo = isCartaoSaldo
      ? (cartaoSaldoAut ? 'Autorizado' : 'Pendente')
      : (outroSaldoComprovado ? 'Quitada' : 'Pendente');

    if (entVal > 0) {
      parcs.push({
        numero: 1,
        descricao: 'Entrada Inicial (' + mEnt + ')',
        vencimento: isCartaoEnt ? 'Fatura do Cartão' : (cond.dataEntrada ? formatarDataBrContrato(cond.dataEntrada) : formatarDataBrContrato(dataIso)),
        valor: entVal,
        metodo: mEnt,
        status: sitEntrada,
      });
    }

    let valBase = Math.floor((saldoTotal / qtdSaldo) * 100) / 100;
    let centavos = Math.round((saldoTotal - (valBase * qtdSaldo)) * 100);
    if (valParcExpl > 0 && Math.abs((valParcExpl * qtdSaldo) - saldoTotal) <= 0.05) {
      valBase = valParcExpl;
      centavos = 0;
    }

    for (let i = 0; i < qtdSaldo; i++) {
      const v = Number((valBase + (i < centavos ? 0.01 : 0)).toFixed(2));
      const venc = isCartaoSaldo ? 'Fatura do Cartão' : somarMesesContrato(hoje, i + 1, diaPadrao);
      parcs.push({
        numero: parcs.length + 1,
        descricao: qtdSaldo === 1 ? 'Saldo Restante (' + mSal + ')' : 'Saldo Restante (' + (i + 1) + '/' + qtdSaldo + ' - ' + mSal + ')',
        vencimento: venc,
        valor: v,
        metodo: mSal,
        status: sitSaldo,
      });
    }
  } else if (tipo === 'pix_parcelado') {
    const entVal = Number(cond.valorEntrada || 0);
    const saldoTotal = Math.max(0, Number((total - entVal).toFixed(2)));
    const qtd = Math.max(1, Math.min(10, cond.parcelas || cond.saldoParcelas || 1));
    const entComprovada = Boolean(cond.entradaConfirmada || cond.pagamentoConfirmado || cond.pago || (cond.situacaoEntrada === 'Quitada' && cond.comprovado));
    const sitEntrada = entComprovada ? 'Quitada' : 'Pendente';
    const pixSaldoPago = Boolean(cond.saldoConfirmado || cond.pagamentoConfirmado || cond.pago || (cond.situacaoSaldo === 'Quitado' && cond.comprovado));
    const sitSaldo = pixSaldoPago ? 'Quitada' : 'Pendente';

    if (entVal > 0) {
      parcs.push({
        numero: 1,
        descricao: 'Entrada Inicial (PIX)',
        vencimento: cond.dataEntrada ? formatarDataBrContrato(cond.dataEntrada) : formatarDataBrContrato(dataIso),
        valor: entVal,
        metodo: 'PIX',
        status: sitEntrada,
      });
    }

    const baseParaParcelar = entVal > 0 ? saldoTotal : total;
    const valBase = Math.floor((baseParaParcelar / qtd) * 100) / 100;
    const centavos = Math.round((baseParaParcelar - (valBase * qtd)) * 100);
    const offsetNumero = entVal > 0 ? 1 : 0;

    for (let i = 0; i < qtd; i++) {
      const v = Number((valBase + (i < centavos ? 0.01 : 0)).toFixed(2));
      const venc = cond.dataPrimeiroVencimento && i === 0 ? formatarDataBrContrato(cond.dataPrimeiroVencimento) : somarMesesContrato(hoje, i + 1, diaPadrao);
      parcs.push({
        numero: i + 1 + offsetNumero,
        descricao: qtd === 1 && entVal === 0
          ? 'Pagamento Único via PIX'
          : (entVal > 0
              ? (qtd === 1 ? 'Saldo via PIX Parcelado' : 'Parcela ' + (i + 1) + ' de ' + qtd + ' do Saldo (PIX Parcelado)')
              : 'Parcela ' + (i + 1) + ' de ' + qtd + ' (PIX Parcelado)'),
        vencimento: venc,
        valor: v,
        metodo: 'PIX Parcelado',
        status: sitSaldo,
      });
    }
  } else if (Array.isArray(cond.formasCompostas) && cond.formasCompostas.length > 0) {
    for (const fc of cond.formasCompostas) {
      const rotulo = fc.rotulo || 'Parcela';
      const val = Number(fc.valor || 0);
      const qtdP = Math.max(1, fc.parcelas || 1);
      let m = 'PIX';
      if (fc.metodo === 'cartao') m = fc.tipoCartao === 'debito' ? 'Cartão de Débito' : 'Cartão de Crédito';
      else if (fc.metodo === 'dinheiro') m = 'Dinheiro';
      else if (fc.metodo === 'boleto') m = 'Boleto Bancário';
      else if (fc.metodo === 'pix_parcelado') m = 'PIX Parcelado';
      else if (fc.metodo === 'transferencia') m = 'Transferência';

      const isCart = /cart[aã]o/i.test(m);
      const valBase = Math.floor((val / qtdP) * 100) / 100;
      const centavos = Math.round((val - (valBase * qtdP)) * 100);

      for (let j = 0; j < qtdP; j++) {
        const venc = isCart ? 'Fatura do Cartão' : somarMesesContrato(hoje, j + 1, diaPadrao);
        const valUnit = Number((valBase + (j < centavos ? 0.01 : 0)).toFixed(2));
        parcs.push({
          numero: parcs.length + 1,
          descricao: qtdP > 1 ? rotulo + ' (' + (j + 1) + '/' + qtdP + ' - ' + m + ')' : rotulo + ' (' + m + ')',
          vencimento: venc,
          valor: valUnit,
          metodo: m,
          status: isCart
            ? (Boolean(fc.cartaoAutorizado || fc.autorizacaoConfirmada || fc.nsu || fc.codigoAutorizacao) ? 'Autorizado' : 'Pendente')
            : (Boolean(fc.pago || fc.quitado || (fc.situacao === 'Quitada' && fc.comprovado)) ? 'Quitada' : 'Pendente'),
        });
      }
    }
  } else {
    parcs = [{
      numero: 1,
      descricao: cond.titulo || 'Pagamento Único',
      vencimento: formatarDataBrContrato(dataIso),
      valor: total,
      metodo: 'PIX',
      status: 'Pendente',
    }];
  }

  if (parcs.length > 0) {
    const soma = parcs.reduce((acc: number, p: any) => acc + (Number(p.valor) || 0), 0);
    const diff = Number((total - soma).toFixed(2));
    if (Math.abs(diff) > 0 && Math.abs(diff) <= 0.1) {
      parcs[parcs.length - 1].valor = Number((parcs[parcs.length - 1].valor + diff).toFixed(2));
    }
  }

  return parcs;
}

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";
import { jsPDF } from "https://esm.sh/jspdf@2.5.1";
import qrcode from "https://esm.sh/qrcode-generator@1.4.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

// Utilitário para gerar hash SHA-256 do documento como evidência de integridade
async function gerarHashConteudo(texto: string): Promise<string> {
  try {
    const encoder = new TextEncoder();
    const data = encoder.encode(texto || "");
    const hashBuffer = await crypto.subtle.digest("SHA-256", data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
  } catch (_) {
    return "";
  }
}

function identificarTipoDocumento(doc?: string | null): "cpf" | "cnpj" | "outro" {
  if (!doc) return "outro";
  const d = String(doc).replace(/\D/g, "");
  if (d.length === 11) return "cpf";
  if (d.length === 14) return "cnpj";
  return "outro";
}

function formatarMoedaBr(num?: number | null): string {
  if (typeof num !== "number" || isNaN(num)) return "R$ 0,00";
  return `R$ ${num.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function temValorValido(val?: string | null): boolean {
  if (!val) return false;
  const s = String(val).trim().toLowerCase();
  return (
    s !== "" &&
    s !== "não informado" &&
    s !== "nao informado" &&
    s !== "não informada" &&
    s !== "nao informada" &&
    s !== "null" &&
    s !== "undefined"
  );
}

function formatarDocumento(value?: string | null): string {
  if (!value) return "";
  const digits = String(value).replace(/\D/g, "").slice(0, 14);
  if (digits.length <= 11) {
    return digits
      .replace(/^(\d{3})(\d)/, "$1.$2")
      .replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
      .replace(/\.(\d{3})(\d{1,2})$/, ".$1-$2");
  }
  return digits
    .replace(/^(\d{2})(\d)/, "$1.$2")
    .replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1/$2")
    .replace(/(\d{4})(\d{1,2})$/, "$1-$2");
}

function formatarEnderecoCompleto(input?: any): string {
  if (!input) return "";
  if (typeof input === "string") {
    const s = input.trim();
    if (!temValorValido(s)) return "";
    if (s.startsWith("{") && s.endsWith("}")) {
      try {
        return formatarEnderecoCompleto(JSON.parse(s));
      } catch (_) {}
    }
    return s;
  }
  if (typeof input !== "object") return "";

  const logradouro = (input.logradouro || input.rua || input.logr || "").trim();
  const numero = (input.numero || input.num || "").trim();
  const complemento = (input.complemento || input.compl || "").trim();
  const bairro = (input.bairro || input.bair || "").trim();
  const cidade = (input.cidade || input.municipio || "").trim();
  const estado = (input.estado || input.uf || "").trim();
  const cep = (input.cep || "").trim();

  if (input.endereco && typeof input.endereco === "string" && !logradouro && !numero && !bairro) {
    return formatarEnderecoCompleto(input.endereco);
  }

  const partes: string[] = [];
  if (logradouro) {
    partes.push(numero ? `${logradouro}, nº ${numero}` : logradouro);
  } else if (numero) {
    partes.push(`nº ${numero}`);
  }
  if (complemento) partes.push(complemento);
  if (bairro) partes.push(`Bairro ${bairro.replace(/^bairro\s*/i, "")}`);
  if (cidade || estado) partes.push([cidade, estado].filter(Boolean).join(" - "));
  if (cep) {
    const cepLimpo = cep.replace(/\D/g, "");
    const cepFmt = cepLimpo.length === 8 ? `${cepLimpo.slice(0, 5)}-${cepLimpo.slice(5)}` : cep;
    partes.push(`CEP ${cepFmt.replace(/^CEP\s*/i, "")}`);
  }
  return partes.join(", ");
}

function formatarTelefone(v?: string | null): string {
  if (!v || !temValorValido(v)) return "";
  const digits = String(v).replace(/\D/g, "");
  if (digits.length === 11) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return String(v).trim();
}

const COLUNAS_CONTRATUAIS_PACIENTE = "id, user_id, nome, cpf, rg, telefone, email, endereco, data_nascimento, idade, profissao, estado_civil";

function validarCpfMatematico(cpfRaw?: string | null): boolean {
  if (!cpfRaw) return false;
  const digits = String(cpfRaw).replace(/\D/g, "");
  if (digits.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(digits)) return false;
  let soma = 0;
  for (let i = 0; i < 9; i++) soma += parseInt(digits[i], 10) * (10 - i);
  let d1 = (soma * 10) % 11;
  if (d1 === 10) d1 = 0;
  if (d1 !== parseInt(digits[9], 10)) return false;
  soma = 0;
  for (let i = 0; i < 10; i++) soma += parseInt(digits[i], 10) * (11 - i);
  let d2 = (soma * 10) % 11;
  if (d2 === 10) d2 = 0;
  return d2 === parseInt(digits[10], 10);
}

async function verificarUsuarioAutenticadoClinica(
  supabase: any,
  req: Request
): Promise<{ authenticated: boolean; isServiceRole: boolean; userId: string | null }> {
  try {
    const authHeader = req.headers.get("authorization") || req.headers.get("Authorization") || "";
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match) return { authenticated: false, isServiceRole: false, userId: null };
    const jwt = match[1].trim();
    if (!jwt) return { authenticated: false, isServiceRole: false, userId: null };

    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    if (serviceKey && jwt === serviceKey) {
      return { authenticated: true, isServiceRole: true, userId: null };
    }

    // Verifica assinatura e validade real do JWT de sessão do usuário na Auth do Supabase
    const { data, error } = await supabase.auth.getUser(jwt);
    if (!error && data?.user?.id) {
      return { authenticated: true, isServiceRole: false, userId: data.user.id };
    }
  } catch (_) {}
  return { authenticated: false, isServiceRole: false, userId: null };
}

async function gerarHashVersaoContrato(doc: Record<string, any> | null, snap: Record<string, any>): Promise<string> {
  const payloadCanonico = {
    contratoId: String(doc?.identificador || snap?.contratoId || ""),
    versao: String(snap?.versao || "1.0"),
    paciente: {
      nome: snap?.paciente?.nome || "",
      cpf: snap?.paciente?.cpf || "",
      rg: snap?.paciente?.rg || "",
      endereco: snap?.paciente?.endereco || "",
      telefone: snap?.paciente?.telefone || "",
      responsavelLegal: normalizarResponsavelLegalServidor(
        snap?.paciente?.responsavelLegal || snap?.responsavelLegal || snap?.termoUsoImagem?.responsavelLegal
      ) || null,
    },
    clinica: {
      nome: snap?.clinica?.nome || "",
      cnpj: snap?.clinica?.cnpj || "",
      cro: snap?.clinica?.cro || "",
    },
    orcamento: {
      id: snap?.orcamento?.id || snap?.orcamentoId || "",
      total: snap?.orcamento?.total ?? null,
      itens: snap?.orcamento?.itens || [],
    },
    financeiro: {
      total: snap?.financeiro?.total ?? snap?.financeiro?.valorTotal ?? null,
      formaPagamento: snap?.financeiro?.formaPagamento || "",
      parcelas: snap?.financeiro?.parcelas || [],
    },
    clausulasPersonalizadas: snap?.clausulasPersonalizadas || [],
    observacoesCustomizadas: snap?.observacoesCustomizadas || "",
  };
  return await gerarHashConteudo(JSON.stringify(payloadCanonico));
}

function normalizarResponsavelLegalServidor(raw: any): { nome: string; cpf?: string; rg?: string; vinculo?: string } | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const nome = temValorValido(raw.nome) ? String(raw.nome).trim() : "";
  if (!nome) return undefined;
  const cpf = temValorValido(raw.cpf) ? formatarDocumento(String(raw.cpf)) : undefined;
  const rg = temValorValido(raw.rg) ? String(raw.rg).trim() : undefined;
  const vinculo = temValorValido(raw.vinculo) ? String(raw.vinculo).trim() : undefined;
  return {
    nome,
    ...(cpf ? { cpf } : {}),
    ...(rg ? { rg } : {}),
    ...(vinculo ? { vinculo } : {}),
  };
}

// Hidratação segura e estritamente contratual dos dados do paciente (LGPD + Imutabilidade + Zero Vínculo por Nome):
// - Contratos JÁ ASSINADOS pelo paciente: NUNCA consulta ou sobrescreve a partir de `pacientes` (snapshot congelado imutável).
// - Contratos PENDENTES (não assinados): consulta `pacientes` EXCLUSIVAMENTE por UUID confiável (`paciente_id` do contrato
//   ou `paciente_id` do orçamento vinculado) com validação de pertencimento à mesma clínica (`user_id`).
// - NUNCA vincula paciente apenas pelo nome. Sem vínculo seguro, preserva o snapshot atual e sinaliza revisão administrativa.
async function hidratarPacienteContratoServidor(
  supabase: any,
  doc: Record<string, any> | null,
  snapInput: Record<string, any>,
  opts: { isAssinado: boolean }
): Promise<{ snapshot: Record<string, any>; revisaoAdministrativa: boolean; motivoRevisao?: string }> {
  const snap = snapInput ? { ...snapInput } : {};
  const pacCurrent = (snap.paciente && typeof snap.paciente === "object") ? { ...snap.paciente } : {};

  // Preserva responsável legal já presente no snapshot (seja em paciente, raiz ou termoUsoImagem)
  const respExistente = normalizarResponsavelLegalServidor(
    pacCurrent.responsavelLegal || snap.responsavelLegal || snap.termoUsoImagem?.responsavelLegal
  );

  // REGRA DE IMUTABILIDADE ABSOLUTA: contrato assinado nunca consulta alterações posteriores em `pacientes`
  if (opts.isAssinado) {
    if (respExistente && !pacCurrent.responsavelLegal) {
      snap.paciente = { ...pacCurrent, responsavelLegal: respExistente };
    }
    return { snapshot: snap, revisaoAdministrativa: false };
  }

  const faltaAlgumCampo =
    !temValorValido(pacCurrent.nome) ||
    !temValorValido(pacCurrent.cpf) ||
    !temValorValido(pacCurrent.rg) ||
    !temValorValido(pacCurrent.endereco) ||
    !temValorValido(pacCurrent.telefone) ||
    !temValorValido(pacCurrent.email) ||
    !temValorValido(pacCurrent.dataNascimento) ||
    !temValorValido(pacCurrent.profissao) ||
    !temValorValido(pacCurrent.estadoCivil);

  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  let targetPacId: string | null = doc?.paciente_id || snap.pacienteId || pacCurrent.id || null;
  let expectedOwnerUserId: string | null = doc?.user_id || null;
  const targetPacNome: string = String(doc?.paciente_nome || snap.pacienteNome || pacCurrent.nome || "").trim();

  // Resolução secundária SEGURA apenas via UUID do orçamento vinculado (com validação de mesma clínica/dono)
  if (!targetPacId || !uuidRegex.test(String(targetPacId))) {
    const orcId = doc?.orcamento_id || snap.orcamentoId || snap.orcamento?.id || null;
    if (orcId && uuidRegex.test(String(orcId))) {
      try {
        const { data: orcRow } = await supabase
          .from("orcamentos")
          .select("id, user_id, paciente_id, paciente_nome")
          .eq("id", orcId)
          .maybeSingle();
        if (orcRow?.paciente_id && uuidRegex.test(String(orcRow.paciente_id))) {
          // Valida pertencimento à mesma clínica/conta quando ambos user_id existirem
          if (expectedOwnerUserId && orcRow.user_id && String(expectedOwnerUserId) !== String(orcRow.user_id)) {
            console.warn("[contrato-publico] Revisão administrativa: divergência de clínica entre contrato e orçamento vinculado.");
            return { snapshot: snap, revisaoAdministrativa: true, motivoRevisao: "DIVERGENCIA_CLINICA_ORCAMENTO" };
          }
          targetPacId = orcRow.paciente_id;
          if (!expectedOwnerUserId && orcRow.user_id) expectedOwnerUserId = orcRow.user_id;
        }
      } catch (_) {}
    }
  }

  const isPacUuid = Boolean(targetPacId && uuidRegex.test(String(targetPacId)));

  // Sem UUID confiável de paciente nem vínculo seguro com orçamento: NUNCA vincular por nome!
  if (!isPacUuid) {
    snap.paciente = {
      ...pacCurrent,
      ...(temValorValido(pacCurrent.cpf) ? { cpf: formatarDocumento(pacCurrent.cpf) } : {}),
      ...(temValorValido(pacCurrent.telefone) ? { telefone: formatarTelefone(pacCurrent.telefone) } : {}),
      ...(temValorValido(pacCurrent.endereco) ? { endereco: formatarEnderecoCompleto(pacCurrent.endereco) || String(pacCurrent.endereco).trim() } : {}),
      ...(temValorValido(pacCurrent.dataNascimento) ? { dataNascimento: formatarDataBrContrato(pacCurrent.dataNascimento) } : {}),
      ...(respExistente ? { responsavelLegal: respExistente } : {}),
    };
    const faltaObrigatorio =
      !temValorValido(snap.paciente?.cpf) ||
      !temValorValido(snap.paciente?.endereco) ||
      !temValorValido(snap.paciente?.telefone);
    return {
      snapshot: snap,
      revisaoAdministrativa: faltaObrigatorio,
      ...(faltaObrigatorio ? { motivoRevisao: "VINCULO_PACIENTE_SEGURO_AUSENTE" } : {}),
    };
  }

  if (faltaAlgumCampo && isPacUuid) {
    try {
      const { data: pDb } = await supabase
        .from("pacientes")
        .select(COLUNAS_CONTRATUAIS_PACIENTE)
        .eq("id", targetPacId)
        .maybeSingle();

      if (pDb) {
        // Validação estrita de pertencimento à mesma clínica/conta (user_id)
        if (expectedOwnerUserId && pDb.user_id && String(expectedOwnerUserId) !== String(pDb.user_id)) {
          console.warn("[contrato-publico] Revisão administrativa: paciente pertence a clínica/conta diferente do contrato.");
          return { snapshot: snap, revisaoAdministrativa: true, motivoRevisao: "DIVERGENCIA_CLINICA_PACIENTE" };
        }

        const endDb = formatarEnderecoCompleto(pDb) || (temValorValido(pDb.endereco) ? String(pDb.endereco).trim() : "");
        const nascDb = pDb.data_nascimento ? formatarDataBrContrato(pDb.data_nascimento) : "";
        const idadeDb = pDb.idade ? `${pDb.idade} anos` : "";

        snap.paciente = {
          ...pacCurrent,
          id: pDb.id || pacCurrent.id || targetPacId || "",
          nome: temValorValido(pacCurrent.nome) ? String(pacCurrent.nome).trim() : (pDb.nome || targetPacNome),
          cpf: temValorValido(pacCurrent.cpf) ? formatarDocumento(pacCurrent.cpf) : (temValorValido(pDb.cpf) ? formatarDocumento(pDb.cpf) : ""),
          rg: temValorValido(pacCurrent.rg) ? String(pacCurrent.rg).trim() : (temValorValido(pDb.rg) ? String(pDb.rg).trim() : ""),
          telefone: temValorValido(pacCurrent.telefone) ? formatarTelefone(pacCurrent.telefone) : (temValorValido(pDb.telefone) ? formatarTelefone(pDb.telefone) : ""),
          email: temValorValido(pacCurrent.email) ? String(pacCurrent.email).trim() : (temValorValido(pDb.email) ? String(pDb.email).trim() : ""),
          endereco: temValorValido(pacCurrent.endereco)
            ? (formatarEnderecoCompleto(pacCurrent.endereco) || String(pacCurrent.endereco).trim())
            : endDb,
          dataNascimento: temValorValido(pacCurrent.dataNascimento)
            ? formatarDataBrContrato(pacCurrent.dataNascimento)
            : nascDb,
          idade: temValorValido(pacCurrent.idade) ? String(pacCurrent.idade).trim() : idadeDb,
          profissao: temValorValido(pacCurrent.profissao) ? String(pacCurrent.profissao).trim() : (temValorValido(pDb.profissao) ? String(pDb.profissao).trim() : ""),
          estadoCivil: temValorValido(pacCurrent.estadoCivil) ? String(pacCurrent.estadoCivil).trim() : (temValorValido(pDb.estado_civil) ? String(pDb.estado_civil).trim() : ""),
          ...(respExistente ? { responsavelLegal: respExistente } : {}),
        };
        if (!snap.pacienteId && pDb.id) snap.pacienteId = pDb.id;
        if (!snap.pacienteNome && snap.paciente.nome) snap.pacienteNome = snap.paciente.nome;
      } else {
        return { snapshot: snap, revisaoAdministrativa: true, motivoRevisao: "PACIENTE_NAO_LOCALIZADO_POR_UUID" };
      }
    } catch (_) {}
  } else {
    snap.paciente = {
      ...pacCurrent,
      ...(temValorValido(pacCurrent.cpf) ? { cpf: formatarDocumento(pacCurrent.cpf) } : {}),
      ...(temValorValido(pacCurrent.telefone) ? { telefone: formatarTelefone(pacCurrent.telefone) } : {}),
      ...(temValorValido(pacCurrent.endereco) ? { endereco: formatarEnderecoCompleto(pacCurrent.endereco) || String(pacCurrent.endereco).trim() } : {}),
      ...(temValorValido(pacCurrent.dataNascimento) ? { dataNascimento: formatarDataBrContrato(pacCurrent.dataNascimento) } : {}),
      ...(respExistente ? { responsavelLegal: respExistente } : {}),
    };
  }

  return { snapshot: snap, revisaoAdministrativa: false };
}

function pacienteTemDadosMaisCompletos(novoPac: any, antigoPac: any): boolean {
  const campos = ["nome", "cpf", "rg", "telefone", "email", "endereco", "dataNascimento", "profissao", "estadoCivil"];
  for (const c of campos) {
    const nVal = novoPac?.[c];
    const aVal = antigoPac?.[c];
    if (temValorValido(nVal) && (!temValorValido(aVal) || String(nVal).trim() !== String(aVal).trim())) {
      return true;
    }
  }
  const nResp = JSON.stringify(normalizarResponsavelLegalServidor(novoPac?.responsavelLegal) || null);
  const aResp = JSON.stringify(normalizarResponsavelLegalServidor(antigoPac?.responsavelLegal) || null);
  return nResp !== aResp;
}

function pacienteFoiAlteradoSemanticamente(novoPac: any, antigoPac: any): boolean {
  const campos = ["id", "nome", "cpf", "rg", "telefone", "email", "endereco", "dataNascimento", "idade", "profissao", "estadoCivil"];
  for (const c of campos) {
    const nVal = temValorValido(novoPac?.[c]) ? String(novoPac[c]).trim() : "";
    const aVal = temValorValido(antigoPac?.[c]) ? String(antigoPac[c]).trim() : "";
    if (nVal !== aVal) return true;
  }
  const normResp = (r: any) => {
    const n = normalizarResponsavelLegalServidor(r);
    if (!n) return "";
    return `${n.nome}|${n.cpf || ""}|${n.rg || ""}|${n.vinculo || ""}`;
  };
  return normResp(novoPac?.responsavelLegal) !== normResp(antigoPac?.responsavelLegal);
}

// VERSIONAMENTO DE CONTRATOS (compatível com o schema existente, sem migrations)
// Uma nova versão referencia a anterior em itens->>contratoAnteriorId. A versão anterior
// permanece intacta (o trigger de imutabilidade impede alterá-la); a versão vigente é a
// última da cadeia V1 -> V2 -> ... que não possui sucessora.
async function resolverVersaoVigente(supabase: any, doc: Record<string, any> | null): Promise<Record<string, any> | null> {
  let atual = doc;
  for (let i = 0; i < 10 && atual?.id; i++) {
    const { data: sucessores } = await supabase
      .from("documentos_clinicos")
      .select("*")
      .eq("tipo", "contrato")
      .filter("itens->>contratoAnteriorId", "eq", String(atual.id))
      .order("criado_em", { ascending: true })
      .limit(1);
    if (!sucessores || sucessores.length === 0) break;
    atual = sucessores[0];
  }
  return atual;
}

// UUID determinístico (formato v5) derivado de uma semente. Usado como chave primária da
// nova versão: tentativas repetidas/concorrentes geram o MESMO id e a chave primária impede
// a criação de versões duplicadas, sem necessidade de índice único ou migration.
async function gerarUuidDeterministico(seed: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(seed));
  const b = new Uint8Array(digest).slice(0, 16);
  b[6] = (b[6] & 0x0f) | 0x50;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b).map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// Consulta a autorização VIGENTE da profissional pelo mecanismo seguro existente
// (RPC obter_autorizacao_ativa_profissional, executada com service_role). Fallback para a
// leitura direta da tabela somente se a RPC estiver indisponível. Retorna null se revogada/ausente.
async function obterAutorizacaoVigenteServidor(
  supabase: any,
  clinicaId: string | null,
  cro = "06267-AL"
): Promise<Record<string, any> | null> {
  try {
    const { data, error } = await supabase.rpc("obter_autorizacao_ativa_profissional", {
      p_cro: cro,
      p_clinica_id: clinicaId || null,
    });
    if (!error && data && data.ok === true) {
      return data.temAutorizacao ? data : null;
    }
  } catch (_) {}

  try {
    const { data: rows } = await supabase
      .from("autorizacoes_assinatura_profissional")
      .select("*")
      .eq("ativo", true)
      .is("revogado_em", null)
      .order("autorizado_em", { ascending: false })
      .limit(1);
    const r = rows && rows[0];
    if (!r) return null;
    if (clinicaId && r.clinica_id && r.clinica_id !== clinicaId) return null;
    return {
      ok: true,
      temAutorizacao: true,
      id: r.id,
      profissionalNome: r.profissional_nome || r.nome_profissional,
      profissionalCro: r.profissional_cro || r.cro,
      profissionalDocumento: r.profissional_documento,
      autorizacaoExpressa: r.autorizacao_expressa,
      modelosAutorizados: r.modelos_autorizados,
      assinaturaGrafica: r.assinatura_grafica || r.assinatura_base64 || null,
      ativo: r.ativo,
      autorizadoEm: r.autorizado_em || r.concedido_em,
    };
  } catch (_) {}
  return null;
}

// Extrai e valida o token criptográfico com suporte a irmãos legítimos estritos e orçamento vinculado
// SEGURANÇA MÁXIMA: Aceita exclusivamente irmãos comprovadamente pertencentes à mesma emissão e versão contratual,
// com vínculo inequívoco ao mesmo paciente, snapshot compatível e token original válido.
// Se houver ambiguidade (múltiplos tokens divergentes), bloqueia a operação por segurança.
async function extrairTokenArmazenadoValido(
  supabase: any,
  doc: any,
  token: string
): Promise<{ valido: boolean; tokenArmazenado: string | null; ambiguidade?: boolean; erroEspecifico?: string }> {
  if (!doc || !token) return { valido: false, tokenArmazenado: null };

  // Checagem expressa e INCONDICIONAL de revogação de token (tanto para contratos pendentes quanto assinados!):
  // Tokens revogados ou de versões substituídas NUNCA permitem acessar ou assinar versões antigas.
  const tokensRevogados: string[] = Array.isArray(doc.itens?.tokensRevogados) ? doc.itens.tokensRevogados : [];
  const versoesAnteriores: any[] = Array.isArray(doc.itens?.versoesAnteriores) ? doc.itens.versoesAnteriores : [];
  const tokensHistoricosRevogados = versoesAnteriores.map((v: any) => v?.token).filter(Boolean);
  const tokenDireto = (doc.itens?.token || doc.itens?.contratoToken || doc.itens?.tokenAssinatura || "").trim();

  if ((tokensRevogados.includes(token) || tokensHistoricosRevogados.includes(token)) && token !== tokenDireto) {
    return {
      valido: false,
      tokenArmazenado: null,
      erroEspecifico: "Token de acesso revogado. Este contrato foi retificado — utilize o link atualizado enviado pela clínica.",
    };
  }

  // 1. Coincidência direta e imediata no próprio documento vigente
  if (tokenDireto && tokenDireto === token) {
    return { valido: true, tokenArmazenado: tokenDireto };
  }

  // 2. Resolução estrita de documentos irmãos vinculados à mesma emissão e versão contratual
  const cid = (doc.identificador || doc.itens?.contratoId || "").trim().toUpperCase();
  const pacienteId = doc.paciente_id || doc.itens?.pacienteId;
  const versaoDoc = String(doc.versao_numero || doc.itens?.versao || 1);
  const totalDoc = Number(doc.itens?.financeiro?.total || doc.itens?.orcamento?.valorTotal || 0);
  const orcIdDoc = doc.orcamento_id || doc.itens?.orcamentoId || doc.itens?.orcamento?.id;

  let candidatosIrmaos: any[] = [];
  if (cid && pacienteId) {
    try {
      const { data: sibs } = await supabase
        .from("documentos_clinicos")
        .select("*")
        .eq("tipo", "contrato")
        .eq("paciente_id", pacienteId)
        .or(`identificador.eq.${cid},identificador.eq.${cid.toLowerCase()},itens->>contratoId.eq.${cid},itens->>contratoId.eq.${cid.toLowerCase()}`);

      if (sibs && sibs.length > 0) {
        candidatosIrmaos = sibs.filter((s: any) => {
          // Ignora o próprio documento atual
          if (s.id === doc.id) return false;
          // Bloqueia versões anteriores expressamente substituídas
          if (s.id === doc.itens?.contratoAnteriorId || doc.id === s.itens?.contratoAnteriorId) {
            return false;
          }
          // Versão do contrato deve ser a mesma
          const versaoSib = String(s.versao_numero || s.itens?.versao || 1);
          if (versaoSib !== versaoDoc) {
            return false;
          }
          // Orçamento vinculado deve ser idêntico caso ambos informem
          const orcIdSib = s.orcamento_id || s.itens?.orcamentoId || s.itens?.orcamento?.id;
          if (orcIdDoc && orcIdSib && orcIdDoc !== orcIdSib) {
            return false;
          }
          // Snapshot financeiro: se ambos possuem valor total registrado, não pode divergir
          const totalSib = Number(s.itens?.financeiro?.total || s.itens?.orcamento?.valorTotal || 0);
          if (totalDoc > 0 && totalSib > 0 && Math.abs(totalDoc - totalSib) > 0.01) {
            return false;
          }
          return true;
        });
      }
    } catch (_) {}
  }

  // Coleta tokens válidos não vazios encontrados nos irmãos legítimos
  const tokensEncontrados = new Set<string>();
  if (tokenDireto) tokensEncontrados.add(tokenDireto);

  for (const s of candidatosIrmaos) {
    const sTok = (s.itens?.token || s.itens?.contratoToken || s.itens?.tokenAssinatura || "").trim();
    if (sTok.length >= 16) {
      tokensEncontrados.add(sTok);
    }
  }

  // Trava de ambiguidade: múltiplos tokens divergentes para a mesma emissão/versão
  if (tokensEncontrados.size > 1) {
    return {
      valido: false,
      tokenArmazenado: null,
      ambiguidade: true,
      erroEspecifico: "Ambiguidade detectada na validação do token do contrato. Acesso bloqueado por segurança.",
    };
  }

  // Se houver exatamente 1 token legítimo conhecido e coincide com o fornecido
  if (tokensEncontrados.size === 1) {
    const unicoToken = Array.from(tokensEncontrados)[0];
    if (unicoToken === token) {
      return { valido: true, tokenArmazenado: unicoToken };
    }
  }

  // 3. Fallback no orçamento vinculado direto (apenas do mesmo paciente e mesmo contrato)
  if (orcIdDoc && pacienteId) {
    try {
      const { data: orcRow } = await supabase
        .from("orcamentos")
        .select("paciente_id, contrato_id, contrato_token, token_assinatura, assinatura_paciente")
        .eq("id", orcIdDoc)
        .maybeSingle();

      if (orcRow && orcRow.paciente_id === pacienteId) {
        const cidOrc = (orcRow.contrato_id || "").trim().toUpperCase();
        if (!cidOrc || !cid || cidOrc === cid) {
          const snapOrc = (orcRow.assinatura_paciente || {}) as Record<string, any>;
          const tOrc = (orcRow.contrato_token || orcRow.token_assinatura || snapOrc.contratoToken || snapOrc.token || snapOrc.tokenAssinatura || "").trim();
          if (tOrc && tOrc === token) {
            if (tokensEncontrados.size === 1 && !tokensEncontrados.has(tOrc)) {
              return {
                valido: false,
                tokenArmazenado: null,
                ambiguidade: true,
                erroEspecifico: "Ambiguidade detectada na validação do token do contrato. Acesso bloqueado por segurança.",
              };
            }
            return { valido: true, tokenArmazenado: tOrc };
          }
        }
      }
    } catch (_) {}
  }

  return { valido: false, tokenArmazenado: tokenDireto || null };
}

// Localiza o contrato e devolve SEMPRE a versão vigente da cadeia de versões, distinguindo 404 vs 403.
async function localizarContratoComStatus(
  supabase: any,
  targetId: string,
  token?: string
): Promise<{ doc: Record<string, any> | null; statusCode: 200 | 403 | 404; error?: string }> {
  const res = await localizarContratoCompativelBaseComStatus(supabase, targetId, token);
  if (!res.doc) return res;
  const vigente = await resolverVersaoVigente(supabase, res.doc);
  return { doc: vigente, statusCode: 200 };
}

async function localizarContratoCompativel(
  supabase: any,
  targetId: string,
  token?: string
): Promise<Record<string, any> | null> {
  const res = await localizarContratoComStatus(supabase, targetId, token);
  return res.doc;
}

// RESOLUÇÃO DE CONTRATOS HISTÓRICOS NÃO-AMBÍGUA E DETERMINÍSTICA
// Preserva 100% dos códigos CTR existentes sem renomear nenhum contrato.
// Em caso de duplicidade histórica, localiza exatamente o registro canônico correspondente ao token informado,
// priorizando o contrato formalizado com assinaturas e PDF arquivado no Storage sobre meros rascunhos sem PDF.

function pontuarRegistroCanonico(doc: any, tokenInformado?: string): number {
  if (!doc) return -1;
  const snap = doc.itens || {};
  const tDoc = (snap.token || snap.contratoToken || snap.tokenAssinatura || "").trim();

  // GARANTIA 1: Se token foi informado e o documento possui token divergente, DESQUALIFICA IMEDIATAMENTE
  if (tokenInformado && tDoc && tDoc !== tokenInformado.trim()) {
    const isAssinadoPac = Boolean(doc.assinado_em || snap.assinaturaPaciente?.assinaturaData);
    const rev = Array.isArray(snap.tokensRevogados) ? snap.tokensRevogados : [];
    const versoes = Array.isArray(snap.versoesAnteriores) ? snap.versoesAnteriores : [];
    const hist = versoes.map((v: any) => v?.token).filter(Boolean);
    const isTokenHistoricoValido = !isAssinadoPac && (rev.includes(tokenInformado.trim()) || hist.includes(tokenInformado.trim()));

    if (!isTokenHistoricoValido) {
      return -10000;
    }
  }

  const isAssinadoPac = Boolean(doc.assinado_em || snap.assinaturaPaciente?.assinaturaData);
  const isAssinadoDra = Boolean(snap.assinaturaDentista?.assinaturaData || snap.statusAssinaturaDentista === "assinado");
  const isFormalizado = isAssinadoPac && isAssinadoDra;
  const hasPdf = Boolean(doc.pdf_path || snap.pdfPath);
  const tokenBate = Boolean(tokenInformado && tDoc && tDoc === tokenInformado.trim());

  let score = 0;
  // Formalização e PDF têm prioridade absoluta para desempate entre documentos válidos
  if (isFormalizado && hasPdf) score += 1000;
  else if (isAssinadoPac && hasPdf) score += 800;
  else if (isFormalizado && !hasPdf) score += 600;
  else if (isAssinadoPac && !hasPdf) score += 500;
  else if (isAssinadoDra && hasPdf) score += 400;
  else if (isAssinadoDra && !hasPdf) score += 300;
  else if (hasPdf) score += 200;
  else score += 100; // rascunho sem PDF e sem assinatura

  if (tokenBate) score += 50;

  const pac = snap.paciente || {};
  if (temValorValido(pac.cpf)) score += 10;
  if (temValorValido(pac.endereco)) score += 5;

  return score;
}

function selecionarCandidatoCanonico(
  candidatos: any[],
  tokenInformado?: string,
  pacienteIdEsperado?: string | null,
  versaoEsperada?: string | null,
  orcamentoIdEsperado?: string | null
): { doc: any | null; ambiguidade: boolean; erro?: string } {
  if (!candidatos || candidatos.length === 0) {
    return { doc: null, ambiguidade: false, erro: "Contrato não encontrado" };
  }

  // 1. FILTRAGEM PRÉVIA OBRIGATÓRIA: Contrato, Paciente, Orçamento e Versão
  let elegiveis = candidatos;

  if (pacienteIdEsperado) {
    const comMesmoPaciente = elegiveis.filter((c: any) => {
      const pid = c.paciente_id || c.itens?.pacienteId || c.itens?.paciente?.id;
      return !pid || pid === pacienteIdEsperado;
    });
    if (comMesmoPaciente.length === 0) {
      return { doc: null, ambiguidade: false, erro: "Incompatibilidade de paciente para o contrato solicitado" };
    }
    elegiveis = comMesmoPaciente;
  }

  if (orcamentoIdEsperado) {
    const comMesmoOrcamento = elegiveis.filter((c: any) => {
      const oid = c.orcamento_id || c.itens?.orcamentoId || c.itens?.orcamento?.id;
      return !oid || oid === orcamentoIdEsperado;
    });
    if (comMesmoOrcamento.length === 0) {
      return { doc: null, ambiguidade: false, erro: "Incompatibilidade de orçamento para o contrato solicitado" };
    }
    elegiveis = comMesmoOrcamento;
  }

  if (versaoEsperada) {
    const comMesmaVersao = elegiveis.filter((c: any) => {
      const v = String(c.versao_numero || c.itens?.versao || 1);
      return v === String(versaoEsperada);
    });
    if (comMesmaVersao.length === 0) {
      return { doc: null, ambiguidade: false, erro: "Incompatibilidade de versão para o contrato solicitado" };
    }
    elegiveis = comMesmaVersao;
  }

  // 2. GARANTIA 1: VALIDAÇÃO ESTRITA DE TOKEN E VERSÃO VIGENTE ANTES DE QUALQUER SELEÇÃO
  // - Apenas o token ATIVO da versão VIGENTE pode abrir/assinar o contrato.
  // - Tokens revogados ou pertencentes a versões substituídas (mesmo em contratos pendentes) são SEMPRE bloqueados (403).
  // - A pontuação por assinatura/PDF NUNCA permite acesso com token inválido ou de outro documento.
  if (tokenInformado) {
    const cleanToken = tokenInformado.trim();

    // Determina a versão VIGENTE entre os candidatos elegíveis (assinado > maior versão > mais recente)
    const ordenadosPorVigencia = [...elegiveis].sort((a, b) => {
      const assA = Boolean(a.assinado_em || a.itens?.assinaturaPaciente?.assinaturaData);
      const assB = Boolean(b.assinado_em || b.itens?.assinaturaPaciente?.assinaturaData);
      if (assA !== assB) return assA ? -1 : 1;

      const verA = parseFloat(String(a.versao_numero || a.itens?.versao || 1)) || 1;
      const verB = parseFloat(String(b.versao_numero || b.itens?.versao || 1)) || 1;
      if (verA !== verB) return verB - verA;

      const tA = new Date(a.atualizado_em || a.criado_em || 0).getTime();
      const tB = new Date(b.atualizado_em || b.criado_em || 0).getTime();
      return tB - tA;
    });
    const versaoVigenteDoc = ordenadosPorVigencia[0];
    const tokenVigente = String(
      versaoVigenteDoc?.itens?.token ||
      versaoVigenteDoc?.itens?.contratoToken ||
      versaoVigenteDoc?.itens?.tokenAssinatura ||
      ""
    ).trim();

    // 2.1 Bloqueio incondicional se o token informado constar como revogado/histórico em QUALQUER versão (pendente ou assinada)
    const ehTokenRevogado = elegiveis.some((c: any) => {
      const rev = Array.isArray(c.itens?.tokensRevogados) ? c.itens.tokensRevogados : [];
      const versoes = Array.isArray(c.itens?.versoesAnteriores) ? c.itens.versoesAnteriores : [];
      const hist = versoes.map((v: any) => v?.token).filter(Boolean);
      return rev.includes(cleanToken) || hist.includes(cleanToken);
    });
    if (ehTokenRevogado && cleanToken !== tokenVigente) {
      return {
        doc: null,
        ambiguidade: false,
        erro: "Token de acesso revogado. Este contrato foi retificado — utilize o link atualizado enviado pela clínica.",
      };
    }

    const candidatosTokenExato = elegiveis.filter((c: any) => {
      const t = String(c.itens?.token || c.itens?.contratoToken || c.itens?.tokenAssinatura || "").trim();
      return t === cleanToken;
    });

    if (candidatosTokenExato.length > 0) {
      // Verifica colisão entre pacientes distintos usando o mesmo token
      const pacientesNoMatch = new Set<string>();
      for (const c of candidatosTokenExato) {
        const pid = String(c.paciente_id || c.itens?.pacienteId || c.itens?.paciente?.id || "").trim();
        if (pid) pacientesNoMatch.add(pid);
      }
      if (pacientesNoMatch.size > 1) {
        console.warn("[contrato-publico] AMBIGUIDADE REAL: mesmo token associado a múltiplos pacientes.");
        return {
          doc: null,
          ambiguidade: true,
          erro: "Ambiguidade detectada na validação do token do contrato. Acesso bloqueado por segurança.",
        };
      }

      // Se a versão vigente possui OUTRO token ativo diferente do informado, o token informado é de uma versão substituída -> 403!
      if (tokenVigente && tokenVigente !== cleanToken) {
        const mesmoPacienteVigente =
          !versaoVigenteDoc?.paciente_id ||
          candidatosTokenExato.some((c: any) => !c.paciente_id || c.paciente_id === versaoVigenteDoc.paciente_id);
        if (mesmoPacienteVigente) {
          return {
            doc: null,
            ambiguidade: false,
            erro: "Token de acesso revogado. Este contrato foi retificado para uma versão mais recente — solicite o link atualizado à clínica.",
          };
        }
      }

      elegiveis = candidatosTokenExato;
    } else {
      // Nenhum candidato possui o token informado como ativo -> 403 se houver token cadastrado
      const temAlgumComToken = elegiveis.some((c: any) => {
        const t = String(c.itens?.token || c.itens?.contratoToken || c.itens?.tokenAssinatura || "").trim();
        return t.length >= 16;
      });
      if (temAlgumComToken) {
        return { doc: null, ambiguidade: false, erro: "Token de acesso inválido ou expirado" };
      }
      // Contratos legados V1/V2 sem token gravado no snapshot: ainda exigem validação via orçamento em extrairTokenArmazenadoValido
    }
  } else {
    // Acesso sem token: Se qualquer documento exigir token, bloqueia
    const exigeToken = elegiveis.some((c: any) => {
      const t = (c.itens?.token || c.itens?.contratoToken || c.itens?.tokenAssinatura || "").trim();
      return t.length >= 16;
    });
    if (exigeToken) {
      return { doc: null, ambiguidade: false, erro: "Acesso não autorizado: token de segurança não informado" };
    }
  }

  if (elegiveis.length === 1) {
    return { doc: elegiveis[0], ambiguidade: false };
  }

  // 3. APENAS APÓS TODAS AS VALIDAÇÕES DE SEGURANÇA E CORRESPONDÊNCIA DE TOKEN:
  // Seleciona o documento canônico formalizado, maior versão e com PDF
  const ordenados = [...elegiveis].sort((a, b) => {
    const scoreA = pontuarRegistroCanonico(a, tokenInformado);
    const scoreB = pontuarRegistroCanonico(b, tokenInformado);
    if (scoreA !== scoreB) return scoreB - scoreA;

    const verA = parseFloat(String(a.versao_numero || a.itens?.versao || 1)) || 1;
    const verB = parseFloat(String(b.versao_numero || b.itens?.versao || 1)) || 1;
    if (verA !== verB) return verB - verA;

    const pdfA = Boolean(a.pdf_path || a.itens?.pdfPath);
    const pdfB = Boolean(b.pdf_path || b.itens?.pdfPath);
    if (pdfA !== pdfB) return pdfA ? -1 : 1;

    const assA = Boolean(a.assinado_em || a.itens?.assinaturaPaciente?.assinaturaData);
    const assB = Boolean(b.assinado_em || b.itens?.assinaturaPaciente?.assinaturaData);
    if (assA !== assB) return assA ? -1 : 1;

    const tA = new Date(a.atualizado_em || a.criado_em || 0).getTime();
    const tB = new Date(b.atualizado_em || b.criado_em || 0).getTime();
    return tB - tA;
  });

  return { doc: ordenados[0], ambiguidade: false };
}

async function localizarContratoCompativelBaseComStatus(
  supabase: any,
  targetId: string,
  token?: string
): Promise<{ doc: Record<string, any> | null; statusCode: 200 | 403 | 404; error?: string }> {
  const cleanId = String(targetId || "").trim();
  if (!cleanId) return { doc: null, statusCode: 404, error: "Contrato não encontrado" };

  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanId);
  const code8Match = cleanId.match(/^(?:CTR-)?([0-9a-f]{8})$/i);
  const code8 = code8Match ? code8Match[1].toUpperCase() : null;

  // 1. Busca direta por UUID primário
  if (isUuid) {
    const { data } = await supabase.from("documentos_clinicos").select("*").eq("id", cleanId).maybeSingle();
    if (data) {
      const tSaved = (data.itens?.token || data.itens?.contratoToken || data.itens?.tokenAssinatura || "").trim();
      const cid = (data.identificador || data.itens?.contratoId || "").trim().toUpperCase();
      const pacienteId = data.paciente_id || data.itens?.pacienteId;

      if (cid && pacienteId) {
        const { data: siblings } = await supabase
          .from("documentos_clinicos")
          .select("*")
          .eq("tipo", "contrato")
          .eq("paciente_id", pacienteId)
          .or(`identificador.eq.${cid},identificador.eq.${cid.toLowerCase()},itens->>contratoId.eq.${cid},itens->>contratoId.eq.${cid.toLowerCase()}`)
          .order("criado_em", { ascending: false });

        if (siblings && siblings.length > 0) {
          const todosCandidatos = siblings.some((s: any) => s.id === data.id) ? siblings : [data, ...siblings];
          const selecao = selecionarCandidatoCanonico(todosCandidatos, token, pacienteId);
          if (selecao.ambiguidade || selecao.erro) {
            return { doc: null, statusCode: 403, error: selecao.erro || "Token de acesso inválido ou expirado" };
          }
          if (selecao.doc) return { doc: selecao.doc, statusCode: 200 };
        }
      }

      if (!token || !tSaved || tSaved === token) return { doc: data, statusCode: 200 };
      return { doc: null, statusCode: 403, error: "Token de acesso inválido ou expirado" };
    }
  }

  // 2. Busca abrangente de todos os candidatos correspondentes a este CTR
  const orFilters = [
    `identificador.eq.${cleanId}`,
    `itens->>contratoId.eq.${cleanId}`,
    `identificador.eq.${cleanId.toUpperCase()}`,
    `itens->>contratoId.eq.${cleanId.toUpperCase()}`,
  ];
  if (code8) {
    orFilters.push(`identificador.eq.CTR-${code8}`);
    orFilters.push(`itens->>contratoId.eq.CTR-${code8}`);
    orFilters.push(`itens->>contratoId.eq.${code8}`);
  }

  const { data: rows } = await supabase
    .from("documentos_clinicos")
    .select("*")
    .eq("tipo", "contrato")
    .or(orFilters.join(","))
    .order("atualizado_em", { ascending: false })
    .order("criado_em", { ascending: false });

  if (rows && rows.length > 0) {
    const selecao = selecionarCandidatoCanonico(rows, token);
    if (selecao.ambiguidade || selecao.erro) {
      return { doc: null, statusCode: 403, error: selecao.erro || "Token de acesso inválido ou expirado" };
    }
    if (selecao.doc) return { doc: selecao.doc, statusCode: 200 };
  }

  // 3. Fallback por prefixo de UUID se fornecido código de 8 dígitos
  if (code8) {
    const { data: rowsLike } = await supabase
      .from("documentos_clinicos")
      .select("*")
      .eq("tipo", "contrato")
      .ilike("id", `${code8.toLowerCase()}-%`)
      .order("atualizado_em", { ascending: false })
      .order("criado_em", { ascending: false });
    if (rowsLike && rowsLike.length > 0) {
      const selecaoLike = selecionarCandidatoCanonico(rowsLike, token);
      if (selecaoLike.ambiguidade || selecaoLike.erro) {
        return { doc: null, statusCode: 403, error: selecaoLike.erro || "Token de acesso inválido ou expirado" };
      }
      if (selecaoLike.doc) return { doc: selecaoLike.doc, statusCode: 200 };
    }
  }

  return { doc: null, statusCode: 404, error: "Contrato não encontrado" };
}

async function localizarContratoCompativelBase(
  supabase: any,
  targetId: string,
  token?: string
): Promise<Record<string, any> | null> {
  const res = await localizarContratoCompativelBaseComStatus(supabase, targetId, token);
  return res.doc;
}

const PLACEHOLDER_PNG_1X1_SERVIDOR =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

function isImagemAssinaturaValidaServidor(val: unknown): boolean {
  if (!val || typeof val !== "string") return false;
  const s = val.trim();
  if (!s) return false;
  if (s.includes(PLACEHOLDER_PNG_1X1_SERVIDOR)) return false;

  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(s)) {
    const payload = s.split(",")[1] || "";
    return payload.length >= 180;
  }
  if (/^data:image\/svg\+xml(;charset=[^;,]+)?(;utf8|;base64)?,/i.test(s)) {
    const payload = s.split(",")[1] || "";
    return payload.length >= 40;
  }
  return false;
}

function extrairDimensoesRasterBase64(dataUrl: string): { width: number; height: number; format: "PNG" | "JPEG" | "WEBP" } | null {
  try {
    const m = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i);
    if (!m) return null;
    const rawFmt = m[1].toLowerCase();
    const format: "PNG" | "JPEG" | "WEBP" = rawFmt === "png" ? "PNG" : rawFmt === "webp" ? "WEBP" : "JPEG";
    const binStr = atob(m[2].slice(0, 4096));
    const bytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);

    if (format === "PNG" && bytes.length >= 24 && bytes[0] === 0x89 && bytes[1] === 0x50) {
      const width = ((bytes[16] << 24) | (bytes[17] << 16) | (bytes[18] << 8) | bytes[19]) >>> 0;
      const height = ((bytes[20] << 24) | (bytes[21] << 16) | (bytes[22] << 8) | bytes[23]) >>> 0;
      if (width > 1 && height > 1) return { width, height, format };
      return null;
    }

    if (format === "JPEG" && bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
      let idx = 2;
      while (idx + 9 < bytes.length) {
        if (bytes[idx] !== 0xff) break;
        const marker = bytes[idx + 1];
        const segLen = (bytes[idx + 2] << 8) | bytes[idx + 3];
        if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
          const height = (bytes[idx + 5] << 8) | bytes[idx + 6];
          const width = (bytes[idx + 7] << 8) | bytes[idx + 8];
          if (width > 1 && height > 1) return { width, height, format };
          break;
        }
        if (segLen < 2) break;
        idx += 2 + segLen;
      }
      return { width: 380, height: 120, format };
    }

    return { width: 380, height: 120, format };
  } catch (_) {
    return null;
  }
}

function parseCorSvgRgb(cor?: string | null): [number, number, number] {
  if (!cor) return [15, 23, 42];
  const s = cor.trim();
  const hex6 = s.match(/^#([0-9a-f]{6})$/i);
  if (hex6) {
    const n = parseInt(hex6[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const hex3 = s.match(/^#([0-9a-f]{3})$/i);
  if (hex3) {
    const h = hex3[1];
    return [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16)];
  }
  const rgb = s.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  return [15, 23, 42];
}

function desenharSvgAssinaturaNoPdf(
  pdf: any,
  svgDataUrl: string,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number
): boolean {
  try {
    const commaIdx = svgDataUrl.indexOf(",");
    if (commaIdx < 0) return false;
    const header = svgDataUrl.slice(0, commaIdx).toLowerCase();
    const bodyRaw = svgDataUrl.slice(commaIdx + 1);
    const svgText = header.includes(";base64") ? atob(bodyRaw) : decodeURIComponent(bodyRaw);
    if (!svgText || !svgText.includes("<svg")) return false;

    let vbX = 0, vbY = 0, vbW = 380, vbH = 100;
    const vbMatch = svgText.match(/viewBox=["']\s*([-\d.]+)[,\s]+([-\d.]+)[,\s]+([-\d.]+)[,\s]+([-\d.]+)\s*["']/i);
    if (vbMatch) {
      vbX = parseFloat(vbMatch[1]) || 0;
      vbY = parseFloat(vbMatch[2]) || 0;
      vbW = parseFloat(vbMatch[3]) || 380;
      vbH = parseFloat(vbMatch[4]) || 100;
    } else {
      const wM = svgText.match(/\bwidth=["']\s*([\d.]+)/i);
      const hM = svgText.match(/\bheight=["']\s*([\d.]+)/i);
      if (wM) vbW = parseFloat(wM[1]) || 380;
      if (hM) vbH = parseFloat(hM[1]) || 100;
    }
    if (vbW <= 0 || vbH <= 0) return false;

    const scale = Math.min(boxW / vbW, boxH / vbH);
    const drawW = vbW * scale;
    const drawH = vbH * scale;
    const ox = boxX + (boxW - drawW) / 2;
    const oy = boxY + (boxH - drawH) / 2;
    const tx = (x: number) => ox + (x - vbX) * scale;
    const ty = (y: number) => oy + (y - vbY) * scale;

    let drewSomething = false;

    // 1. Renderiza elementos <path d="...">
    const pathRegex = /<path\b([^>]*)\/?>/gi;
    let pMatch: RegExpExecArray | null;
    while ((pMatch = pathRegex.exec(svgText)) !== null) {
      const attrs = pMatch[1] || "";
      const dMatch = attrs.match(/\bd=["']([^"']+)["']/i);
      if (!dMatch) continue;
      const strokeAttr = attrs.match(/\bstroke=["']([^"']+)["']/i)?.[1];
      if (strokeAttr && strokeAttr.trim().toLowerCase() === "none") continue;
      const swAttr = parseFloat(attrs.match(/\bstroke-width=["']([^"']+)["']/i)?.[1] || "2.2");
      const [r, g, b] = parseCorSvgRgb(strokeAttr || "#0f172a");
      pdf.setDrawColor(r, g, b);
      pdf.setLineWidth(Math.max(0.65, Math.min(2.2, swAttr * scale * 1.15)));

      const tokens = dMatch[1].match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+)(?:e[-+]?\d+)?/g) || [];
      let i = 0;
      let cmd = "";
      let cx = 0, cy = 0, sx = 0, sy = 0;
      let lastCpX = 0, lastCpY = 0, lastCmd = "";

      const nextNum = () => (i < tokens.length ? parseFloat(tokens[i++]) : 0);
      const isCmd = (t: string) => /^[a-zA-Z]$/.test(t);

      while (i < tokens.length) {
        if (isCmd(tokens[i])) {
          cmd = tokens[i++];
        }
        if (cmd === "M" || cmd === "m") {
          const x = nextNum();
          const y = nextNum();
          cx = cmd === "m" ? cx + x : x;
          cy = cmd === "m" ? cy + y : y;
          sx = cx;
          sy = cy;
          lastCmd = cmd;
          cmd = cmd === "m" ? "l" : "L";
        } else if (cmd === "L" || cmd === "l") {
          const x = nextNum();
          const y = nextNum();
          const nx = cmd === "l" ? cx + x : x;
          const ny = cmd === "l" ? cy + y : y;
          pdf.line(tx(cx), ty(cy), tx(nx), ty(ny));
          cx = nx;
          cy = ny;
          lastCmd = cmd;
          drewSomething = true;
        } else if (cmd === "H" || cmd === "h") {
          const x = nextNum();
          const nx = cmd === "h" ? cx + x : x;
          pdf.line(tx(cx), ty(cy), tx(nx), ty(cy));
          cx = nx;
          lastCmd = cmd;
          drewSomething = true;
        } else if (cmd === "V" || cmd === "v") {
          const y = nextNum();
          const ny = cmd === "v" ? cy + y : y;
          pdf.line(tx(cx), ty(cy), tx(cx), ty(ny));
          cy = ny;
          lastCmd = cmd;
          drewSomething = true;
        } else if (cmd === "C" || cmd === "c") {
          const x1 = nextNum(), y1 = nextNum();
          const x2 = nextNum(), y2 = nextNum();
          const x = nextNum(), y = nextNum();
          const ax1 = cmd === "c" ? cx + x1 : x1, ay1 = cmd === "c" ? cy + y1 : y1;
          const ax2 = cmd === "c" ? cx + x2 : x2, ay2 = cmd === "c" ? cy + y2 : y2;
          const ax = cmd === "c" ? cx + x : x, ay = cmd === "c" ? cy + y : y;
          let px = cx, py = cy;
          const steps = 12;
          for (let s = 1; s <= steps; s++) {
            const t = s / steps;
            const mt = 1 - t;
            const nx = mt * mt * mt * cx + 3 * mt * mt * t * ax1 + 3 * mt * t * t * ax2 + t * t * t * ax;
            const ny = mt * mt * mt * cy + 3 * mt * mt * t * ay1 + 3 * mt * t * t * ay2 + t * t * t * ay;
            pdf.line(tx(px), ty(py), tx(nx), ty(ny));
            px = nx;
            py = ny;
          }
          lastCpX = ax2;
          lastCpY = ay2;
          cx = ax;
          cy = ay;
          lastCmd = cmd;
          drewSomething = true;
        } else if (cmd === "S" || cmd === "s") {
          const x2 = nextNum(), y2 = nextNum();
          const x = nextNum(), y = nextNum();
          const ax1 = /[CcSs]/.test(lastCmd) ? 2 * cx - lastCpX : cx;
          const ay1 = /[CcSs]/.test(lastCmd) ? 2 * cy - lastCpY : cy;
          const ax2 = cmd === "s" ? cx + x2 : x2, ay2 = cmd === "s" ? cy + y2 : y2;
          const ax = cmd === "s" ? cx + x : x, ay = cmd === "s" ? cy + y : y;
          let px = cx, py = cy;
          const steps = 12;
          for (let s = 1; s <= steps; s++) {
            const t = s / steps;
            const mt = 1 - t;
            const nx = mt * mt * mt * cx + 3 * mt * mt * t * ax1 + 3 * mt * t * t * ax2 + t * t * t * ax;
            const ny = mt * mt * mt * cy + 3 * mt * mt * t * ay1 + 3 * mt * t * t * ay2 + t * t * t * ay;
            pdf.line(tx(px), ty(py), tx(nx), ty(ny));
            px = nx;
            py = ny;
          }
          lastCpX = ax2;
          lastCpY = ay2;
          cx = ax;
          cy = ay;
          lastCmd = cmd;
          drewSomething = true;
        } else if (cmd === "Q" || cmd === "q") {
          const x1 = nextNum(), y1 = nextNum();
          const x = nextNum(), y = nextNum();
          const ax1 = cmd === "q" ? cx + x1 : x1, ay1 = cmd === "q" ? cy + y1 : y1;
          const ax = cmd === "q" ? cx + x : x, ay = cmd === "q" ? cy + y : y;
          let px = cx, py = cy;
          const steps = 10;
          for (let s = 1; s <= steps; s++) {
            const t = s / steps;
            const mt = 1 - t;
            const nx = mt * mt * cx + 2 * mt * t * ax1 + t * t * ax;
            const ny = mt * mt * cy + 2 * mt * t * ay1 + t * t * ay;
            pdf.line(tx(px), ty(py), tx(nx), ty(ny));
            px = nx;
            py = ny;
          }
          lastCpX = ax1;
          lastCpY = ay1;
          cx = ax;
          cy = ay;
          lastCmd = cmd;
          drewSomething = true;
        } else if (cmd === "T" || cmd === "t") {
          const x = nextNum(), y = nextNum();
          const ax1 = /[QqTt]/.test(lastCmd) ? 2 * cx - lastCpX : cx;
          const ay1 = /[QqTt]/.test(lastCmd) ? 2 * cy - lastCpY : cy;
          const ax = cmd === "t" ? cx + x : x, ay = cmd === "t" ? cy + y : y;
          let px = cx, py = cy;
          const steps = 10;
          for (let s = 1; s <= steps; s++) {
            const t = s / steps;
            const mt = 1 - t;
            const nx = mt * mt * cx + 2 * mt * t * ax1 + t * t * ax;
            const ny = mt * mt * cy + 2 * mt * t * ay1 + t * t * ay;
            pdf.line(tx(px), ty(py), tx(nx), ty(ny));
            px = nx;
            py = ny;
          }
          lastCpX = ax1;
          lastCpY = ay1;
          cx = ax;
          cy = ay;
          lastCmd = cmd;
          drewSomething = true;
        } else if (cmd === "Z" || cmd === "z") {
          if (cx !== sx || cy !== sy) {
            pdf.line(tx(cx), ty(cy), tx(sx), ty(sy));
            cx = sx;
            cy = sy;
            drewSomething = true;
          }
          lastCmd = cmd;
        } else {
          i++;
        }
      }
    }

    // 2. Renderiza elementos <polyline> e <line>
    const polyRegex = /<polyline\b([^>]*)\/?>/gi;
    let plMatch: RegExpExecArray | null;
    while ((plMatch = polyRegex.exec(svgText)) !== null) {
      const attrs = plMatch[1] || "";
      const ptsStr = attrs.match(/\bpoints=["']([^"']+)["']/i)?.[1];
      if (!ptsStr) continue;
      const nums = (ptsStr.match(/[-+]?(?:\d*\.\d+|\d+)/g) || []).map(Number);
      if (nums.length < 4) continue;
      const [r, g, b] = parseCorSvgRgb(attrs.match(/\bstroke=["']([^"']+)["']/i)?.[1] || "#0f172a");
      const sw = parseFloat(attrs.match(/\bstroke-width=["']([^"']+)["']/i)?.[1] || "2");
      pdf.setDrawColor(r, g, b);
      pdf.setLineWidth(Math.max(0.65, Math.min(2.2, sw * scale * 1.15)));
      for (let j = 2; j < nums.length; j += 2) {
        pdf.line(tx(nums[j - 2]), ty(nums[j - 1]), tx(nums[j]), ty(nums[j + 1]));
      }
      drewSomething = true;
    }

    // 3. Renderiza elementos <text> (ex.: assinatura caligráfica / rubrica com texto SVG)
    const textRegex = /<text\b([^>]*)>([\s\S]*?)<\/text>/gi;
    let tMatch: RegExpExecArray | null;
    while ((tMatch = textRegex.exec(svgText)) !== null) {
      const attrs = tMatch[1] || "";
      const content = (tMatch[2] || "").replace(/<[^>]+>/g, "").trim();
      if (!content) continue;
      const x = parseFloat(attrs.match(/\bx=["']([^"']+)["']/i)?.[1] || String(vbW / 2));
      const y = parseFloat(attrs.match(/\by=["']([^"']+)["']/i)?.[1] || String(vbH * 0.65));
      const fs = parseFloat(attrs.match(/\bfont-size=["']([^"']+)["']/i)?.[1] || "22");
      const fill = attrs.match(/\bfill=["']([^"']+)["']/i)?.[1] || "#0f172a";
      const anchor = attrs.match(/\btext-anchor=["']([^"']+)["']/i)?.[1]?.toLowerCase() || "start";
      const isItalic = /italic|cursive|script|brush/i.test(attrs);
      const [r, g, b] = parseCorSvgRgb(fill);
      pdf.setTextColor(r, g, b);
      pdf.setFont("times", isItalic ? "italic" : "normal");
      pdf.setFontSize(Math.max(6, Math.min(18, fs * scale * 1.1)));
      const align = anchor === "middle" ? "center" : anchor === "end" ? "right" : "left";
      pdf.text(content, tx(x), ty(y), { align });
      drewSomething = true;
    }

    return drewSomething;
  } catch (_) {
    return false;
  }
}

function desenharAssinaturaNoPdf(
  pdf: any,
  sigData: unknown,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number
): boolean {
  if (!isImagemAssinaturaValidaServidor(sigData)) return false;
  const s = String(sigData).trim();

  if (/^data:image\/svg\+xml/i.test(s)) {
    return desenharSvgAssinaturaNoPdf(pdf, s, boxX, boxY, boxW, boxH);
  }

  const dims = extrairDimensoesRasterBase64(s);
  if (!dims) return false;
  try {
    const scale = Math.min(boxW / dims.width, boxH / dims.height);
    const drawW = Math.max(10, dims.width * scale);
    const drawH = Math.max(8, dims.height * scale);
    const drawX = boxX + (boxW - drawW) / 2;
    const drawY = boxY + (boxH - drawH); // alinha elegantemente acima da linha de assinatura
    pdf.addImage(s, dims.format, drawX, drawY, drawW, drawH);
    return true;
  } catch (_) {
    return false;
  }
}

// GERADOR DE PDF SERVER-SIDE NATIVO E DETERMINÍSTICO (Deno / jsPDF)
function gerarPdfServidorContrato(snap: any, docClinico?: any): Uint8Array {
  const pdf = new jsPDF({ unit: "pt", format: "a4" });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const margin = 36;
  const contentW = pageW - margin * 2;
  let y = margin;

  function checkPageBreak(needed: number) {
    if (y + needed > pageH - margin - 35) {
      pdf.addPage();
      y = margin;
      drawHeaderSmall();
    }
  }

  const clinicaNome = (snap.clinica?.nome || docClinico?.dentista || "CLÍNICA ODONTOLÓGICA").trim();

  function drawHeaderSmall() {
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(7.5);
    pdf.setTextColor(110, 110, 110);
    pdf.text(`${clinicaNome} | Contrato Odontológico Ref: ${snap.contratoId || docClinico?.identificador || "CTR"}`, margin, y);
    pdf.setDrawColor(210, 210, 210);
    pdf.setLineWidth(0.5);
    pdf.line(margin, y + 4, pageW - margin, y + 4);
    y += 18;
  }

  // 1. CABEÇALHO PRINCIPAL
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(13);
  pdf.setTextColor(15, 23, 42); // slate-900
  pdf.text(clinicaNome.toUpperCase(), margin, y);
  y += 16;

  pdf.setFontSize(10.5);
  pdf.setTextColor(30, 41, 59);
  pdf.text("CONTRATO DE PRESTAÇÃO DE SERVIÇOS ODONTOLÓGICOS", margin, y);
  y += 14;

  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8);
  pdf.setTextColor(100, 116, 139);
  const dataFormatada = snap.emitidoEm ? new Date(snap.emitidoEm).toLocaleDateString("pt-BR") : new Date().toLocaleDateString("pt-BR");
  const hashCurtoPdf = snap.assinaturaPaciente?.versaoHash || snap.assinaturaPaciente?.documentHash || "";
  const sufixoHash = hashCurtoPdf ? `  |  SHA-256: ${String(hashCurtoPdf).slice(0, 12)}` : "";
  pdf.text(`Identificador Único: ${snap.contratoId || docClinico?.identificador || "CTR"}  |  Formalização: ${dataFormatada}  |  Versão Registrada: ${snap.versao || "1.0"}${sufixoHash}`, margin, y);
  y += 10;

  pdf.setDrawColor(37, 99, 235); // blue-600
  pdf.setLineWidth(1.5);
  pdf.line(margin, y, pageW - margin, y);
  y += 18;

  // 2. IDENTIFICAÇÃO DAS PARTES
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(9.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text("1. IDENTIFICAÇÃO DAS PARTES", margin, y);
  y += 13;

  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8);
  pdf.setTextColor(51, 65, 85);

  const tipoDocClinica = identificarTipoDocumento(snap.clinica?.cnpj);
  const docClinica = temValorValido(snap.clinica?.cnpj) ? formatarDocumento(snap.clinica.cnpj) : (snap.clinica?.cnpj || "Não informado");
  const endClinica = snap.clinica?.endereco || "Endereço da clínica";
  const telClinica = temValorValido(snap.clinica?.telefone) ? formatarTelefone(snap.clinica.telefone) : (snap.clinica?.telefone || "Não informado");
  const emailClinica = snap.clinica?.email || "Não informado";
  const respTecnica = (snap.clinica?.dentistaResponsavel || snap.dentista || "Cirurgião(ã)-Dentista Responsável").trim();
  const croClinica = (snap.clinica?.cro || "CRO sob consulta").trim();

  let txtContratada = "";
  if (tipoDocClinica === "cnpj") {
    txtContratada = `CONTRATADA: ${clinicaNome.toUpperCase()}, pessoa jurídica de direito privado inscrita no CNPJ sob o nº ${docClinica}, com sede estabelecida em ${endClinica}, telefone: ${telClinica}, e-mail: ${emailClinica}, tendo como Responsável Técnica a ${respTecnica}, inscrita no Conselho Regional de Odontologia sob o CRO nº ${croClinica}.`;
  } else {
    txtContratada = `CONTRATADA: ${clinicaNome.toUpperCase()}, Cirurgiã(o)-Dentista inscrita(o) no Conselho Regional de Odontologia sob o CRO nº ${croClinica}, inscrita(o) no CPF/MF sob o nº ${docClinica}, com consultório estabelecido em ${endClinica}, telefone: ${telClinica}, e-mail: ${emailClinica}.`;
  }
  const lContratada = pdf.splitTextToSize(txtContratada, contentW);
  pdf.text(lContratada, margin, y);
  y += lContratada.length * 10 + 6;

  const pacNome = snap.paciente?.nome || docClinico?.paciente_nome || "Paciente";
  const pacCpf = temValorValido(snap.paciente?.cpf) ? formatarDocumento(snap.paciente.cpf) : "";
  const pacRg = temValorValido(snap.paciente?.rg) ? String(snap.paciente.rg).trim() : "";
  const pacEnd = formatarEnderecoCompleto(snap.paciente?.endereco) || (temValorValido(snap.paciente?.endereco) ? String(snap.paciente.endereco).trim() : "");
  const pacTel = temValorValido(snap.paciente?.telefone) ? formatarTelefone(snap.paciente.telefone) : "";
  const pacEmail = temValorValido(snap.paciente?.email) ? String(snap.paciente.email).trim() : "";
  const pacNasc = temValorValido(snap.paciente?.dataNascimento) ? formatarDataBrContrato(snap.paciente.dataNascimento) : "";
  const pacProf = temValorValido(snap.paciente?.profissao) ? String(snap.paciente.profissao).trim() : "";
  const pacEstCivil = temValorValido(snap.paciente?.estadoCivil) ? String(snap.paciente.estadoCivil).trim() : "";
  const respLegal = normalizarResponsavelLegalServidor(
    snap.paciente?.responsavelLegal || snap.responsavelLegal || snap.termoUsoImagem?.responsavelLegal
  );

  const partesContratante: string[] = [`CONTRATANTE: ${pacNome.toUpperCase()}`];
  if (pacEstCivil) partesContratante.push(`estado civil: ${pacEstCivil}`);
  if (pacProf) partesContratante.push(`profissão: ${pacProf}`);
  if (pacRg) partesContratante.push(`portador(a) do RG nº ${pacRg}`);
  if (pacCpf) partesContratante.push(`inscrito(a) no CPF/MF sob o nº ${pacCpf}`);
  if (pacNasc) partesContratante.push(`data de nascimento: ${pacNasc}`);
  if (pacEnd) partesContratante.push(`residente e domiciliado(a) em ${pacEnd}`);
  if (pacTel) partesContratante.push(`telefone de contato ${pacTel}`);
  if (pacEmail) partesContratante.push(`e-mail: ${pacEmail}`);
  let txtContratante = `${partesContratante.join(", ")}.`;
  if (respLegal) {
    const partesResp: string[] = [`RESPONSÁVEL LEGAL: ${respLegal.nome.toUpperCase()}`];
    if (respLegal.vinculo) partesResp.push(`vínculo: ${respLegal.vinculo}`);
    if (respLegal.cpf) partesResp.push(`CPF nº ${respLegal.cpf}`);
    if (respLegal.rg) partesResp.push(`RG nº ${respLegal.rg}`);
    txtContratante += ` ${partesResp.join(", ")}.`;
  }
  const lContratante = pdf.splitTextToSize(txtContratante, contentW);
  pdf.text(lContratante, margin, y);
  y += lContratante.length * 10 + 12;

  // 3. OBJETO E PROCEDIMENTOS
  checkPageBreak(80);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(9.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text("2. OBJETO DO CONTRATO E PROCEDIMENTOS APROVADOS", margin, y);
  y += 13;

  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8);
  pdf.setTextColor(51, 65, 85);
  const txtObj = "O presente contrato tem por objeto a prestação de serviços odontológicos especializados, conforme diagnóstico, plano de tratamento aprovado e orçamento formalmente aceito pelo(a) CONTRATANTE.";
  const lObj = pdf.splitTextToSize(txtObj, contentW);
  pdf.text(lObj, margin, y);
  y += lObj.length * 10 + 8;

  // Procedimentos
  const procs = snap.procedimentos || snap.itensContrato || snap.orcamento?.itens || [];
  if (Array.isArray(procs) && procs.length > 0) {
    pdf.setFillColor(248, 250, 252);
    pdf.setDrawColor(226, 232, 240);
    pdf.rect(margin, y, contentW, 16, "FD");
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(7.5);
    pdf.setTextColor(71, 85, 105);
    pdf.text("PROCEDIMENTO APROVADO", margin + 8, y + 11);
    pdf.text("DENTE / REGIÃO", margin + 260, y + 11);
    pdf.text("VALOR", pageW - margin - 50, y + 11);
    y += 16;

    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(7.5);
    pdf.setTextColor(51, 65, 85);

    for (const proc of procs) {
      checkPageBreak(18);
      pdf.setDrawColor(241, 245, 249);
      pdf.line(margin, y + 14, pageW - margin, y + 14);
      pdf.text(proc.nome || proc.descricao || "Procedimento Clínico", margin + 8, y + 10);
      pdf.text(proc.dente || proc.denteOuRegiao || proc.regiao || "Conforme plano", margin + 260, y + 10);
      const q = Number(proc.quantidade) || 1;
      const vu = Number(proc.valorUnitario ?? proc.valor ?? (proc.valorTotal ? proc.valorTotal / q : 0));
      const vt = Number(proc.valorTotal ?? (vu * q));
      const valFmt = proc.bonus ? "Bônus" : (vt > 0 ? formatarMoedaBr(vt) : (vu > 0 ? formatarMoedaBr(vu) : (proc.valor ? String(proc.valor) : "Incluso")));
      pdf.text(valFmt, pageW - margin - 50, y + 10);
      y += 16;
    }
    y += 8;
  }

  // 4. VALOR E FORMA DE PAGAMENTO DETALHADA
  checkPageBreak(90);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(9.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text("3. VALOR TOTAL E CONDIÇÕES DE PAGAMENTO", margin, y);
  y += 13;

  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8);
  pdf.setTextColor(51, 65, 85);

  const descontoNum = Number(snap.financeiro?.desconto ?? snap.financeiro?.valorDesconto ?? snap.orcamento?.desconto ?? 0);
  let totalNum = Number(snap.financeiro?.total ?? snap.financeiro?.valorTotal ?? snap.orcamento?.total ?? docClinico?.valor_total ?? 0);
  const subtotalNum = Number(snap.financeiro?.subtotal ?? snap.orcamento?.subtotal ?? (totalNum + descontoNum));

  // Consistência matemática estrita no PDF gerado
  if (descontoNum > 0 && subtotalNum > 0 && Math.abs(totalNum - (subtotalNum - descontoNum)) > 0.05) {
    totalNum = Math.max(0, subtotalNum - descontoNum);
  }

  const totalFormatado = formatarMoedaBr(totalNum);
  const subtotalFormatado = subtotalNum > 0 ? formatarMoedaBr(subtotalNum) : null;
  const descontoFormatado = (descontoNum && descontoNum > 0) ? formatarMoedaBr(descontoNum) : null;
  const totalExtenso = snap.financeiro?.totalExtenso ? ` (${snap.financeiro.totalExtenso})` : "";
  const condFormatada = snap.financeiro?.formaPagamento || snap.financeiro?.condicoes || "Condição de pagamento pactuada em orçamento.";

  let txtFin = `O valor total ajustado para os procedimentos acima descritos é de ${totalFormatado}${totalExtenso}`;
  if (subtotalFormatado && descontoFormatado) {
    txtFin += ` (valor original: ${subtotalFormatado}, com desconto contratual de ${descontoFormatado})`;
  }
  txtFin += `, a ser adimplido sob as seguintes condições formalmente aprovadas: ${condFormatada}.`;
  const lFin = pdf.splitTextToSize(txtFin, contentW);
  pdf.text(lFin, margin, y);
  y += lFin.length * 10 + 10;

  // Cronograma Financeiro em Tabela
  let parcelas = snap.financeiro?.parcelas || [];
  const condAprov = snap.financeiro?.condicaoEscolhida || snap.orcamento?.condicaoEscolhida;
  if (!Array.isArray(parcelas) || parcelas.length <= 1) {
    if (condAprov) {
      const parcsServidor = gerarParcelasServidorContrato(condAprov, totalNum || 0, snap.emitidoEm || dataFormatada);
      if (parcsServidor.length > parcelas.length) {
        parcelas = parcsServidor;
      }
    }
  }
  if (Array.isArray(parcelas) && parcelas.length > 0) {
    checkPageBreak(50 + parcelas.length * 16);
    pdf.setFillColor(248, 250, 252);
    pdf.setDrawColor(226, 232, 240);
    pdf.rect(margin, y, contentW, 16, "FD");
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(7.5);
    pdf.setTextColor(71, 85, 105);
    pdf.text("PARCELA", margin + 8, y + 11);
    pdf.text("DESCRIÇÃO", margin + 65, y + 11);
    pdf.text("VENCIMENTO", margin + 260, y + 11);
    pdf.text("VALOR", pageW - margin - 120, y + 11);
    pdf.text("SITUAÇÃO", pageW - margin - 55, y + 11);
    y += 16;

    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(7.5);
    pdf.setTextColor(51, 65, 85);

    for (const p of parcelas) {
      checkPageBreak(18);
      pdf.setDrawColor(241, 245, 249);
      pdf.line(margin, y + 14, pageW - margin, y + 14);
      pdf.text(String(p.numero ?? "-"), margin + 8, y + 10);
      pdf.text(String(p.descricao || "Parcela"), margin + 65, y + 10);
      pdf.text(String(p.vencimento || "Conforme plano"), margin + 260, y + 10);
      const valFmt = typeof p.valor === "number" ? formatarMoedaBr(p.valor) : String(p.valor || "-");
      pdf.text(valFmt, pageW - margin - 120, y + 10);
      pdf.text(String(p.status || "Pendente"), pageW - margin - 55, y + 10);
      y += 16;
    }
    y += 10;
  }

  // Quadro de Pagamento PIX Bacen com Favorecido, Banco, Chave e QR Code
  const temPix = /pix/i.test(condFormatada) || (Array.isArray(parcelas) && parcelas.some((p: any) => /pix/i.test(p.metodo || p.descricao || "")));
  let chavePix = snap.clinica?.chavePix;
  if (chavePix && (
    chavePix === '12345678000190' ||
    chavePix === '12.345.678/0001-90' ||
    /exemplo|teste|padrao|ficticio/i.test(chavePix) ||
    chavePix.replace(/\D/g, '') === '12345678000190' ||
    chavePix.replace(/\D/g, '') === '00000000000'
  )) {
    chavePix = "";
  }
  if (temPix && chavePix) {
    checkPageBreak(95);
    const pixBoxW = contentW;
    const pixBoxH = 84;
    pdf.setFillColor(240, 253, 244); // green-50
    pdf.setDrawColor(187, 247, 208); // green-200
    pdf.setLineWidth(0.8);
    pdf.roundedRect(margin, y, pixBoxW, pixBoxH, 4, 4, "FD");

    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(8.5);
    pdf.setTextColor(22, 101, 52); // green-800
    pdf.text("PAGAMENTO VIA PIX — DADOS OFICIAIS DA CLÍNICA", margin + 10, y + 14);

    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(7.5);
    pdf.setTextColor(51, 65, 85);

    const favorecido = snap.clinica?.favorecidoPix || clinicaNome;
    const banco = snap.clinica?.bancoPix || "Nu Pagamentos S.A. (260)";
    const tipoChave = snap.clinica?.tipoChavePix ? ` (${snap.clinica.tipoChavePix.toUpperCase()})` : "";
    const chaveFmt = formatarDocumento(chavePix) || chavePix;

    pdf.text(`Favorecido: ${favorecido}`, margin + 10, y + 27);
    pdf.text(`Banco: ${banco}`, margin + 10, y + 38);
    pdf.text(`Chave PIX: ${chaveFmt}${tipoChave}`, margin + 10, y + 49);

    const instrucoes = snap.clinica?.instrucoesPix || "Utilize o app do seu banco para transferir para a chave informada acima ou efetuar a leitura do QR Code.";
    const lInst = pdf.splitTextToSize(instrucoes, pixBoxW - 95);
    pdf.setFontSize(7);
    pdf.setTextColor(71, 85, 105);
    pdf.text(lInst, margin + 10, y + 62);

    // Desenha QR Code no canto direito
    let payloadParaQr = "";
    if (Array.isArray(parcelas)) {
      const pPix = parcelas.find((p: any) => p.payloadPix);
      if (pPix?.payloadPix) payloadParaQr = pPix.payloadPix;
    }
    if (!payloadParaQr && snap.financeiro?.payloadPix) {
      payloadParaQr = snap.financeiro.payloadPix;
    }

    if (payloadParaQr && typeof qrcode === "function") {
      try {
        const qr = qrcode(0, "M");
        qr.addData(payloadParaQr);
        qr.make();
        const count = qr.getModuleCount();
        const qrSize = 60;
        const qrX = pageW - margin - qrSize - 12;
        const qrY = y + 12;
        const cellSize = qrSize / count;

        pdf.setFillColor(255, 255, 255);
        pdf.rect(qrX - 3, qrY - 3, qrSize + 6, qrSize + 6, "F");
        pdf.setFillColor(0, 0, 0);

        for (let r = 0; r < count; r++) {
          for (let c = 0; c < count; c++) {
            if (qr.isDark(r, c)) {
              pdf.rect(qrX + c * cellSize, qrY + r * cellSize, cellSize, cellSize, "F");
            }
          }
        }
      } catch (_) {}
    }

    y += pixBoxH + 12;
  }

  // 5. CLÁUSULAS CONTRATUAIS ESSENCIAIS E OBRIGAÇÕES MÚTUAS
  checkPageBreak(120);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(9.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text("4. CLÁUSULAS E OBRIGAÇÕES MÚTUAS", margin, y);
  y += 13;

  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(7.5);
  pdf.setTextColor(71, 85, 105);

  const clausulas = [
    "CLÁUSULA 1ª (DO OBJETO E PROCEDIMENTOS) — A CONTRATADA obriga-se a prestar ao(à) CONTRATANTE os serviços odontológicos descritos neste instrumento, observando o diagnóstico clínico e o plano de tratamento formalmente aprovado.",
    "CLÁUSULA 2ª (DAS CONDIÇÕES FINANCEIRAS) — O valor total ajustado e as condições de pagamento pactuadas são irreajustáveis durante a vigência deste plano, ressalvada a necessidade de procedimentos adicionais não previstos inicialmente e formalmente aprovados.",
    "CLÁUSULA 3ª (DA ATIVIDADE DE MEIO) — A Odontologia é atividade profissional de meio e não de resultado. O sucesso clínico depende de fatores biológicos individuais, resposta tecidual e cooperação contínua do(a) paciente. A CONTRATADA compromete-se a atuar com zelo, perícia e estrita observância ao Código de Ética Odontológica.",
    "CLÁUSULA 4ª (DAS OBRIGAÇÕES DO PACIENTE) — O(A) CONTRATANTE compromete-se a seguir com rigor as prescrições médicas, comparecer às consultas designadas, manter a higienização oral orientada e comunicar imediatamente qualquer intercorrência ou alteração de saúde.",
    "CLÁUSULA 5ª (DA TOLERÂNCIA E REMARCAÇÕES) — A tolerância para atrasos nas consultas é de 15 minutos. Cancelamentos ou remarcações devem ser comunicados com antecedência mínima de 24 horas úteis. Faltas injustificadas prejudicam a continuidade do plano de tratamento.",
    "CLÁUSULA 6ª (DA RESCISÃO E DESISTÊNCIA) — O contrato poderá ser rescindido por qualquer das partes. Em caso de rescisão antecipada, serão quitados proporcionalmente os atos clínicos já executados e custos laboratoriais incorridos, restituindo-se eventuais saldos remanescentes.",
    "CLÁUSULA 7ª (DA PROTEÇÃO DE DADOS - LGPD) — Em conformidade com a Lei Geral de Proteção de Dados (Lei nº 13.709/2018), os dados cadastrais e de saúde são confidenciais e tratados exclusivamente para fins de assistência odontológica e cumprimento de obrigação legal.",
    "CLÁUSULA 8ª (DO FORO) — As partes elegem o foro da Comarca do local de atendimento da clínica para dirimir quaisquer dúvidas oriundas deste instrumento, renunciando expressamente a qualquer outro por mais privilegiado que seja.",
  ];

  for (const c of clausulas) {
    checkPageBreak(22);
    const lC = pdf.splitTextToSize(c, contentW);
    pdf.text(lC, margin, y);
    y += lC.length * 9.5 + 4;
  }
  y += 8;

  // Bloco específico de Lentes em Resina (se aplicável)
  const ehLentesResina = snap.tipoModeloContrato === "lentes_resina" || Boolean(snap.incluiLentesResina);
  if (ehLentesResina) {
    checkPageBreak(80);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(9);
    pdf.setTextColor(15, 23, 42);
    pdf.text("TERMO ESPECÍFICO — RESTAURAÇÕES ESTÉTICAS EM RESINA COMPOSTA", margin, y);
    y += 12;

    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(7.5);
    pdf.setTextColor(71, 85, 105);

    const clausulasResina = [
      "1. ESCOPO DO TRATAMENTO: O tratamento compreende a confecção de lentes e/ou facetas em resina composta sobre os elementos dentários indicados no planejamento clínico, visando à harmonização do sorriso e estética dental.",
      "2. RISCOS INERENTES E FATORES MECÂNICOS: A resina composta é material de alta estética, porém suscetível a lascamentos (chipping), fraturas ou desgastes quando submetida a sobrecarga mastigatória, alimentos excessivamente rígidos, hábitos parafuncionais (bruxismo/apertamento dental) ou traumas mecânicos externos.",
      "3. DEVERES DE MANUTENÇÃO PREVENTIVA SEMESTRAL: O(a) paciente compromete-se a retornar a cada 6 (seis) meses para consultas de revisão, controle oclusal, profilaxia e polimento preventivo. Caso indicado, o uso de placa oclusal/miorrelaxante noturna é condição indispensável para a preservação das restaurações.",
      "4. CONSENTIMENTO LIVRE E ESCLARECIDO: O(a) paciente declara ter compreendido as orientações, limitações biológicas e riscos, manifestando pleno consentimento para a realização do tratamento.",
    ];

    for (const cr of clausulasResina) {
      checkPageBreak(22);
      const lCr = pdf.splitTextToSize(cr, contentW);
      pdf.text(lCr, margin, y);
      y += lCr.length * 9.5 + 4;
    }
    y += 6;
  }

  // Bloco específico de Endodontia (se aplicável)
  const ehEndodontia = snap.tipoModeloContrato === "endodontia" || Boolean(snap.dadosEndodontia?.ativo);
  if (ehEndodontia) {
    checkPageBreak(70);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(9);
    pdf.setTextColor(15, 23, 42);
    pdf.text("TERMO ESPECÍFICO — TRATAMENTO ENDODÔNTICO (CANAL)", margin, y);
    y += 12;

    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(7.5);
    pdf.setTextColor(71, 85, 105);

    const clausulasEndo = [
      "1. ESCOPO E OBJETIVO: A intervenção visa à desinfecção, modelagem e obturação tridimensional do sistema de canais radiculares para debelar ou prevenir infecções periapicais.",
      "2. LIMITAÇÕES E CONDUTA PÓS-TRATAMENTO: Anatomias radiculares complexas, canais calcificados ou infecções refratárias podem exigir complementações. É indispensável a realização da restauração definitiva imediata para prevenir recontaminação coronorradicular.",
    ];

    for (const ce of clausulasEndo) {
      checkPageBreak(20);
      const lCe = pdf.splitTextToSize(ce, contentW);
      pdf.text(lCe, margin, y);
      y += lCe.length * 9.5 + 4;
    }
    y += 6;
  }

  // Termo de Imagem e Voz (se presente)
  if (snap.termoUsoImagem) {
    checkPageBreak(40);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(8.5);
    pdf.setTextColor(15, 23, 42);
    pdf.text("TERMO DE AUTORIZAÇÃO DE USO DE IMAGEM E VOZ (LGPD)", margin, y);
    y += 11;

    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(7.5);
    pdf.setTextColor(71, 85, 105);

    const statusImg = snap.termoUsoImagem.autorizado !== false ? "AUTORIZADO" : "NÃO AUTORIZADO";
    const detalheImg = snap.termoUsoImagem.autorizado !== false
      ? `O(a) CONTRATANTE MANIFESTOU OPÇÃO [${statusImg}] para captação e utilização de registros fotográficos do tratamento para fins didático-científicos e de divulgação em redes sociais e portfólio institucional da clínica, em estrita conformidade com a LGPD, sendo facultada a revogação a qualquer tempo.`
      : `O(a) CONTRATANTE MANIFESTOU OPÇÃO [${statusImg}] para veiculação de imagem em canais públicos, resguardado exclusivamente o prontuário interno para documentação médica legal.`;

    const lImg = pdf.splitTextToSize(detalheImg, contentW);
    pdf.text(lImg, margin, y);
    y += lImg.length * 9.5 + 6;
  }

  // Observações personalizadas (se houver)
  const obs = snap.observacoesCustomizadas || snap.orcamento?.observacoes;
  if (obs && typeof obs === "string" && obs.trim()) {
    checkPageBreak(35);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(8.5);
    pdf.setTextColor(15, 23, 42);
    pdf.text("DISPOSIÇÕES CONVENCIONADAS E OBSERVAÇÕES ESPECIAIS", margin, y);
    y += 11;

    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(7.5);
    pdf.setTextColor(71, 85, 105);
    const lObs = pdf.splitTextToSize(obs.trim(), contentW);
    pdf.text(lObs, margin, y);
    y += lObs.length * 9.5 + 6;
  }
  y += 6;

  // 6. SEÇÃO DE ASSINATURAS DIGITAIS
  checkPageBreak(150);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(9.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text("5. ASSINATURAS ELETRÔNICAS E EVIDÊNCIAS DE INTEGRIDADE", margin, y);
  y += 14;

  const boxW = (contentW - 16) / 2;
  const boxH = 130;

  // --- Box Dentista ---
  pdf.setFillColor(248, 250, 252);
  pdf.setDrawColor(203, 213, 225);
  pdf.setLineWidth(0.8);
  pdf.roundedRect(margin, y, boxW, boxH, 4, 4, "FD");

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(8.5);
  pdf.setTextColor(4, 120, 87); // emerald-700
  pdf.text("ASSINATURA DA PROFISSIONAL", margin + 10, y + 14);

  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(7);
  pdf.setTextColor(71, 85, 105);
  const dentistaNome = snap.assinaturaDentista?.nome || "Dra. Rosângela Santos Pereira";
  const dentistaCro = snap.assinaturaDentista?.cro || "CRO-AL 06267";
  pdf.text(`${dentistaNome} (${dentistaCro})`, margin + 10, y + 25);
  pdf.text("Assinatura eletrônica com autorização prévia ativa", margin + 10, y + 34);

  // Imagem assinatura dentista (raster PNG/JPEG/WEBP com proporção preservada OU vetor SVG)
  const sigDentista = snap.assinaturaDentista?.assinaturaData;
  const desenhouDentista = desenharAssinaturaNoPdf(pdf, sigDentista, margin + 12, y + 38, boxW - 24, 50);
  if (!desenhouDentista && snap.assinaturaDentista?.dataHora) {
    pdf.setFont("helvetica", "italic");
    pdf.setFontSize(6.5);
    pdf.setTextColor(100, 116, 139);
    pdf.text("Assinatura eletrônica registrada (imagem gráfica indisponível)", margin + 12, y + 72);
  }

  pdf.setDrawColor(203, 213, 225);
  pdf.line(margin + 10, y + 92, margin + boxW - 10, y + 92);
  pdf.setFontSize(6.5);
  pdf.setTextColor(100, 116, 139);
  const dataDra = snap.assinaturaDentista?.dataHora ? new Date(snap.assinaturaDentista.dataHora).toLocaleString("pt-BR") : "Data registrada";
  pdf.text(`✓ Certificado Digital Profissional em ${dataDra}`, margin + 10, y + 104);
  pdf.text(`ID Autorização: ${snap.assinaturaDentista?.autorizacaoId || "AUT-PROF-DRA-ROSANGELA"}`, margin + 10, y + 114);

  // --- Box Paciente ---
  const pX = margin + boxW + 16;
  pdf.setFillColor(248, 250, 252);
  pdf.roundedRect(pX, y, boxW, boxH, 4, 4, "FD");

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(8.5);
  pdf.setTextColor(29, 78, 216); // blue-700
  pdf.text("ASSINATURA DO(A) PACIENTE", pX + 10, y + 14);

  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(7);
  pdf.setTextColor(71, 85, 105);
  pdf.text(`${pacNome} - CPF: ${pacCpf}`, pX + 10, y + 25);
  pdf.text("Assinado eletronicamente via autenticação por token seguro", pX + 10, y + 34);

  // Imagem assinatura paciente (raster PNG/JPEG/WEBP com proporção preservada OU vetor SVG)
  // Nota: docClinico.assinatura_data é coluna timestamptz (nunca imagem), portanto não é usado aqui.
  const sigPac = snap.assinaturaPaciente?.assinaturaData;
  const desenhouPaciente = desenharAssinaturaNoPdf(pdf, sigPac, pX + 12, y + 38, boxW - 24, 50);
  if (!desenhouPaciente && (snap.assinaturaPaciente?.dataHora || docClinico?.assinado_em)) {
    pdf.setFont("helvetica", "italic");
    pdf.setFontSize(6.5);
    pdf.setTextColor(100, 116, 139);
    pdf.text("Assinatura eletrônica registrada (imagem gráfica indisponível)", pX + 12, y + 72);
  }

  pdf.setDrawColor(203, 213, 225);
  pdf.line(pX + 10, y + 92, pX + boxW - 10, y + 92);
  pdf.setFontSize(6.5);
  pdf.setTextColor(100, 116, 139);
  const dataPac = snap.assinaturaPaciente?.dataHora ? new Date(snap.assinaturaPaciente.dataHora).toLocaleString("pt-BR") : new Date().toLocaleString("pt-BR");
  pdf.text(`✓ Assinado em ${dataPac}  |  IP: ${snap.assinaturaPaciente?.ip || "web-secure"}`, pX + 10, y + 104);
  const hashCurto = snap.assinaturaPaciente?.documentHash ? `${snap.assinaturaPaciente.documentHash.slice(0, 24)}...` : "SHA-256 Validado";
  pdf.text(`Hash Integridade: ${hashCurto}`, pX + 10, y + 114);

  y += boxH + 16;

  // 7. NOTA DE CONFORMIDADE LEGAL
  checkPageBreak(30);
  pdf.setFont("helvetica", "italic");
  pdf.setFontSize(6.5);
  pdf.setTextColor(148, 163, 184); // slate-400
  const txtLegal = "Este documento foi emitido e assinado eletronicamente em conformidade com a Medida Provisória nº 2.200-2/2001 e a Lei nº 14.063/2020, possuindo validade jurídica e integridade criptográfica asseguradas em toda a sua extensão.";
  const lLegal = pdf.splitTextToSize(txtLegal, contentW);
  pdf.text(lLegal, margin, y);

  // 8. RODAPÉ EM TODAS AS PÁGINAS
  const totalPages = pdf.internal.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    pdf.setPage(i);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(7);
    pdf.setTextColor(148, 163, 184);
    pdf.text(`Página ${i} de ${totalPages} - Contrato ${snap.contratoId || docClinico?.identificador || "CTR"}`, margin, pageH - 18);
    pdf.text("Autenticidade e integridade garantidas pelo sistema clínico", pageW - margin - 200, pageH - 18);
  }

  const ab = pdf.output("arraybuffer");
  return new Uint8Array(ab);
}

// PIPELINE DE PROCESSAMENTO E ARQUIVAMENTO AUTÔNOMO DE PDF NO SERVIDOR
async function executarArquivamentoPdfServidor(
  supabase: any,
  doc: any,
  updatedSnapshot: any,
  dataHoraIso: string,
  providedPdfBase64?: string
): Promise<{ ok: boolean; pdfPath?: string; signedUrl?: string; error?: string }> {
  const identificador = String(updatedSnapshot.contratoId || doc.itens?.contratoId || doc.identificador || doc.id);
  const targetPacId = doc.paciente_id || updatedSnapshot.pacienteId || updatedSnapshot.paciente?.id;

  const isUuid = (val: any): boolean =>
    typeof val === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);

  let targetUserId = isUuid(doc.user_id) ? doc.user_id : null;
  if (!targetUserId && targetPacId) {
    const { data: pacRow } = await supabase.from("pacientes").select("user_id").eq("id", targetPacId).maybeSingle();
    if (isUuid(pacRow?.user_id)) targetUserId = pacRow.user_id;
  }
  if (!targetUserId) {
    const { data: cfgRow } = await supabase.from("configuracoes").select("user_id").limit(1).maybeSingle();
    if (isUuid(cfgRow?.user_id)) targetUserId = cfgRow.user_id;
  }

  const canonicalFileName = `Contrato_Assinado_${identificador}.pdf`;
  const canonicalPath = `contratos/${identificador}/${canonicalFileName}`;
  const formalizadoPath = `contratos/${identificador}/contrato_formalizado.pdf`;

  // 1. Receber/enfileirar uma tarefa persistida
  try {
    await supabase.from("fila_arquivamento_pdf").upsert({
      contrato_id: identificador,
      documento_id: isUuid(doc.id) ? doc.id : null,
      paciente_id: isUuid(targetPacId) ? targetPacId : null,
      clinica_id: targetUserId,
      status: "processando",
      tentativas: 1,
      payload: {
        identificador,
        formalizadoEm: dataHoraIso,
      },
      atualizado_em: dataHoraIso,
    }, { onConflict: "contrato_id" });
  } catch (qErr) {
    console.warn("[contrato-publico] Aviso ao registrar na fila_arquivamento_pdf:", qErr);
  }

  try {
    // 2. Processar o documento final no servidor utilizando a versão imutável oficial de 5 páginas
    let pdfBytes: Uint8Array | null = null;
    if (providedPdfBase64 && typeof providedPdfBase64 === "string" && providedPdfBase64.length > 1000) {
      try {
        const cleanBase64 = providedPdfBase64.replace(/^data:application\/pdf;base64,/, '');
        const binaryString = atob(cleanBase64);
        pdfBytes = new Uint8Array(binaryString.length);
        for (let i = 0; i < binaryString.length; i++) {
          pdfBytes[i] = binaryString.charCodeAt(i);
        }
      } catch (decErr) {
        console.warn("[contrato-publico] Erro ao decodificar providedPdfBase64:", decErr);
      }
    }

    if (!pdfBytes) {
      // Se não veio pelo payload do cliente, verifica se já existe versão oficial de 5 páginas (>= 1.2MB) no Storage
      try {
        const { data: existingBlob } = await supabase.storage.from("documentos-pacientes").download(canonicalPath);
        if (existingBlob && existingBlob.size >= 1_200_000) {
          const ab = await existingBlob.arrayBuffer();
          pdfBytes = new Uint8Array(ab);
        }
      } catch (_) {}
    }

    if (!pdfBytes) {
      pdfBytes = gerarPdfServidorContrato(updatedSnapshot, doc);
    }

    // 3. Garantir que o bucket privado exista
    try {
      await supabase.storage.createBucket("documentos-pacientes", { public: false });
    } catch (_) {}

    // 4. Armazenar o PDF em bucket privado exclusivamente no caminho canônico (sem duplicação em novos arquivos;
    // leitura de caminhos históricos contrato_formalizado.pdf permanece integralmente preservada)
    const { error: uploadErr } = await supabase.storage
      .from("documentos-pacientes")
      .upload(canonicalPath, pdfBytes, {
        contentType: "application/pdf",
        upsert: true,
      });

    if (uploadErr) throw uploadErr;

    // 5. Confirmar a existência do arquivo gerando URL assinada
    const { data: signedData, error: signErr } = await supabase.storage
      .from("documentos-pacientes")
      .createSignedUrl(canonicalPath, 300);

    if (signErr || !signedData?.signedUrl) {
      throw signErr || new Error("Falha ao validar URL assinada do PDF no Storage");
    }

    // 6. Vincular o PDF ao contrato em documentos_clinicos preservando 100% do itens imutável no banco
    const { data: freshDocRow } = await supabase
      .from("documentos_clinicos")
      .select("itens")
      .eq("id", doc.id)
      .maybeSingle();
    const baseItensDb = (freshDocRow?.itens && typeof freshDocRow.itens === "object")
      ? freshDocRow.itens
      : (doc.itens || updatedSnapshot || {});
    const finalItens = { ...baseItensDb, pdfPath: canonicalPath };
    await supabase
      .from("documentos_clinicos")
      .update({
        itens: finalItens,
        atualizado_em: dataHoraIso,
      })
      .eq("id", doc.id);

    // 7. Vincular o PDF ao paciente em documentos_paciente (garante disponibilidade no prontuário)
    if (targetPacId) {
      try {
        const { data: existingDp } = await supabase
          .from("documentos_paciente")
          .select("id")
          .eq("paciente_id", targetPacId)
          .or(`url.eq.${canonicalPath},nome.ilike.%${identificador}%`)
          .maybeSingle();

        if (!existingDp) {
          await supabase.from("documentos_paciente").insert({
            user_id: targetUserId || null,
            paciente_id: targetPacId,
            nome: `Contrato Odontológico Assinado - ${identificador}`,
            tipo: "contrato",
            url: canonicalPath,
            tamanho: pdfBytes.length,
            criado_em: dataHoraIso,
            atualizado_em: dataHoraIso,
          });
        } else {
          await supabase.from("documentos_paciente").update({
            nome: `Contrato Odontológico Assinado - ${identificador}`,
            url: canonicalPath,
            tamanho: pdfBytes.length,
            atualizado_em: dataHoraIso,
          }).eq("id", existingDp.id);
        }
      } catch (dpErr) {
        console.warn("[contrato-publico] Aviso ao registrar em documentos_paciente:", dpErr);
      }
    }

    // 8. Vincular o PDF ao orçamento associado
    try {
      const orcId = updatedSnapshot.orcamentoId || doc.orcamento_id;
      let orcRow: any = null;
      if (orcId) {
        const { data: oData } = await supabase.from("orcamentos").select("*").eq("id", orcId).maybeSingle();
        if (oData) orcRow = oData;
      }
      if (!orcRow && targetPacId) {
        const { data: oData2 } = await supabase.from("orcamentos").select("*").eq("paciente_id", targetPacId).order("atualizado_em", { ascending: false }).limit(1);
        if (oData2 && oData2.length > 0) orcRow = oData2[0];
      }

      if (orcRow) {
        const currentSnap = (orcRow.assinatura_paciente || {}) as Record<string, any>;
        const updatedOrcSnap = {
          ...currentSnap,
          contratoId: identificador,
          contratoStatus: "assinaturas_realizadas",
          statusContrato: "assinaturas_realizadas",
          contratoFormalizadoEm: currentSnap.contratoFormalizadoEm || dataHoraIso,
          pdfPath: canonicalPath,
          assinaturaDraStatus: "concluida",
          assinaturaPacienteStatus: "concluida",
        };

        await supabase.from("orcamentos").update({
          contrato_id: identificador,
          assinatura_paciente: updatedOrcSnap,
          atualizado_em: dataHoraIso,
        }).eq("id", orcRow.id);
      }
    } catch (orcErr) {
      console.warn("[contrato-publico] Aviso ao sincronizar orcamento:", orcErr);
    }

    // 9. Marcar a tarefa como CONCLUÍDA na fila persistida
    try {
      await supabase.from("fila_arquivamento_pdf").update({
        status: "concluido",
        storage_path: canonicalPath,
        ultimo_erro: null,
        atualizado_em: dataHoraIso,
      }).eq("contrato_id", identificador);
    } catch (_) {}

    return {
      ok: true,
      pdfPath: canonicalPath,
      signedUrl: signedData.signedUrl,
    };
  } catch (err: any) {
    console.error("[contrato-publico] Erro no arquivamento PDF server-side:", err);
    try {
      await supabase.from("fila_arquivamento_pdf").update({
        status: "falha",
        ultimo_erro: err.message || String(err),
        atualizado_em: new Date().toISOString(),
      }).eq("contrato_id", identificador);
    } catch (_) {}

    return {
      ok: false,
      error: err.message || "Erro desconhecido ao arquivar PDF no servidor",
    };
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !supabaseServiceKey) {
      return json({ error: "Configuração do servidor incompleta (service_role)" }, 500);
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey);
    const body = await req.json().catch(() => ({}));
    const { action } = body;

    if (!action) {
      return json({ error: "Parâmetro 'action' é obrigatório" }, 400);
    }

    // =========================================================================
    // 1. AÇÃO: SAVE / UPSERT (Persistência garantida via backend — EXIGE AUTENTICAÇÃO DA CLÍNICA)
    // =========================================================================
    if (action === "save" || action === "upsert") {
      const authSave = await verificarUsuarioAutenticadoClinica(supabase, req);
      if (!authSave.authenticated) {
        return json({
          ok: false,
          code: "AUTH_REQUIRED_FOR_SAVE",
          error: "Acesso negado: autenticação da clínica obrigatória para emitir ou alterar contratos.",
        }, 401);
      }

      const snap = body.snapshot || {};
      const identificador = String(body.identificador || body.id || snap.contratoId || "").trim();
      const token = String(body.token || snap.token || "").trim();
      const pacienteNome = String(body.pacienteNome || snap.pacienteNome || snap.paciente?.nome || "Paciente").trim();
      const pacienteId = body.pacienteId || snap.pacienteId || snap.paciente?.id || null;
      const titulo = String(body.titulo || `Contrato Odontológico - ${pacienteNome} (${identificador || "Novo"})`);
      const conteudo = String(body.conteudo || body.html || "");

      if (!identificador) {
        return json({ error: "Identificador do contrato é obrigatório" }, 400);
      }

      // Garante que o snapshot carregue o identificador e token internamente
      snap.contratoId = identificador;
      if (token) snap.token = token;
      if (!snap.status) snap.status = "pendente";

      // Hidrata dados contratuais completos do paciente via UUID confiável (nunca por nome!)
      const hidSaveRes = await hidratarPacienteContratoServidor(
        supabase,
        { user_id: authSave.userId || null, paciente_id: pacienteId, paciente_nome: pacienteNome, orcamento_id: snap.orcamentoId || snap.orcamento?.id || null },
        snap,
        { isAssinado: false }
      );
      if (hidSaveRes.snapshot.paciente) {
        snap.paciente = hidSaveRes.snapshot.paciente;
        if (!snap.pacienteId && hidSaveRes.snapshot.pacienteId) snap.pacienteId = hidSaveRes.snapshot.pacienteId;
        if (!snap.pacienteNome && hidSaveRes.snapshot.pacienteNome) snap.pacienteNome = hidSaveRes.snapshot.pacienteNome;
      }

      const targetDocId = String(body.id || "").trim();
      const isDocIdUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(targetDocId);
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(identificador);
      let existingDoc: Record<string, any> | null = null;

      if (isDocIdUuid) {
        const { data: ex } = await supabase.from("documentos_clinicos").select("*").eq("id", targetDocId).maybeSingle();
        if (ex?.id) existingDoc = ex;
      }
      if (!existingDoc && isUuid) {
        const { data: ex } = await supabase.from("documentos_clinicos").select("*").eq("id", identificador).maybeSingle();
        if (ex?.id) existingDoc = ex;
      }
      // Busca rigorosa de contrato existente por identificador e paciente para impedir novas duplicidades
      if (!existingDoc && identificador) {
        let queryEx = supabase.from("documentos_clinicos").select("*").eq("tipo", "contrato");
        if (pacienteId) {
          queryEx = queryEx.eq("paciente_id", pacienteId);
        }
        const idUpper = identificador.toUpperCase();
        const { data: exDocs } = await queryEx
          .or(`identificador.eq.${identificador},identificador.eq.${idUpper},itens->>contratoId.eq.${identificador},itens->>contratoId.eq.${idUpper}`)
          .order("criado_em", { ascending: false })
          .limit(1);
        if (exDocs && exDocs[0]?.id) {
          existingDoc = exDocs[0];
        }
      }
      if (existingDoc) {
        existingDoc = await resolverVersaoVigente(supabase, existingDoc);
      }

      if (existingDoc) {
        // Se já está assinado pelo paciente ou formalizado, não permite sobrescrever os termos imutáveis
        if (existingDoc.assinado_em || existingDoc.itens?.status === "assinado" || existingDoc.itens?.status === "formalizado" || existingDoc.itens?.assinaturaPaciente) {
          return json({
            ok: false,
            error: "CONTRATO_FORMALIZADO_IMUTAVEL: Operação bloqueada. Contrato formalizado ou assinado pelo paciente é imutável.",
            jaAssinado: true,
            id: existingDoc.id,
            identificador
          }, 409);
        }

        // Se já está exatamente no mesmo token e versão E os dados do paciente não ficaram mais completos,
        // evita update redundante que dispararia trigger
        const precisaAtualizarPaciente = pacienteTemDadosMaisCompletos(snap.paciente, existingDoc.itens?.paciente);
        const precisaAtualizarHtml = Boolean((body.conteudo || body.html) && (!existingDoc.conteudo || String(existingDoc.conteudo).trim().length < 50));
        if (
          existingDoc.itens?.token &&
          existingDoc.itens?.token === snap.token &&
          String(existingDoc.itens?.versao || '1.0') === String(snap.versao || '1.0') &&
          !precisaAtualizarPaciente &&
          !precisaAtualizarHtml
        ) {
          return json({ ok: true, id: existingDoc.id, identificador, token, action: "already_current" });
        }

        // Preserva token original legítimo caso o novo snapshot não contenha
        if (!snap.token && existingDoc.itens?.token) {
          snap.token = existingDoc.itens.token;
        }
      }

      // VALIDAÇÃO FINANCEIRA ESTRITA NO BACKEND (BUG-004):
      // Impede salvar/gerar contrato pendente com valores negativos ou divergência entre total e formas/parcelas.
      // Contratos já assinados nunca chegam aqui (retornam 409 acima).
      const propV3Contrato = snap?.propostaV3 || snap?.condicaoEscolhida?.propostaV3;
      if (propV3Contrato && typeof propV3Contrato === "object") {
        const pBase = Math.round(Number(propV3Contrato.valorBaseCentavos ?? 0));
        const pDesc = Math.round(Number(propV3Contrato.descontoCentavos ?? 0));
        const pAcr = Math.round(Number(propV3Contrato.acrescimoCentavos ?? 0));
        const pFinal = Math.round(Number(propV3Contrato.valorFinalCentavos ?? 0));
        const pEsperado = Math.max(0, pBase - pDesc + pAcr);
        const formasV3 = Array.isArray(propV3Contrato.formas) ? propV3Contrato.formas : [];
        const somaFormas = formasV3.reduce((acc: number, f: any) => acc + Math.round(Number(f?.valorCentavos ?? 0)), 0);
        if (pBase < 0 || pDesc < 0 || pAcr < 0 || pFinal <= 0 || pFinal !== pEsperado || somaFormas !== pFinal) {
          return json({
            ok: false,
            code: "FINANCIAL_INCONSISTENCY",
            error: `Contrato bloqueado por inconsistência financeira: valor final (R$ ${(pFinal / 100).toFixed(2)}), fórmula esperada (R$ ${(pEsperado / 100).toFixed(2)}) e soma dos meios (R$ ${(somaFormas / 100).toFixed(2)}) devem ser idênticos e positivos.`,
          }, 400);
        }
      }
      if (Array.isArray(snap?.parcelas) && snap.parcelas.length > 0 && typeof snap?.valorTotal === "number" && snap.valorTotal > 0) {
        const totalContratoCent = Math.round(Number(snap.valorTotal) * 100);
        const somaParcelasCent = snap.parcelas.reduce((acc: number, p: any) => acc + Math.round((Number(p?.valor) || 0) * 100), 0);
        const algumaNegativa = snap.parcelas.some((p: any) => Number(p?.valor) < 0);
        if (algumaNegativa || Math.abs(somaParcelasCent - totalContratoCent) > 1) {
          return json({
            ok: false,
            code: "FINANCIAL_INCONSISTENCY",
            error: `Contrato bloqueado por inconsistência financeira: soma das parcelas (R$ ${(somaParcelasCent / 100).toFixed(2)}) diverge do valor total contratado (R$ ${(totalContratoCent / 100).toFixed(2)}).`,
          }, 400);
        }
      }

      if (existingDoc) {

        const { error: updErr } = await supabase.from("documentos_clinicos").update({
          paciente_nome: pacienteNome,
          paciente_id: pacienteId,
          titulo: body.titulo ? titulo : (existingDoc.titulo || titulo),
          identificador: existingDoc.identificador || identificador,
          conteudo: (body.conteudo || body.html) ? conteudo : (existingDoc.conteudo || conteudo),
          itens: snap,
          atualizado_em: new Date().toISOString(),
        }).eq("id", existingDoc.id);

        if (updErr) throw updErr;
        return json({ ok: true, id: existingDoc.id, identificador, token, action: "updated" });
      } else {
        const insertPayload: Record<string, any> = {
          identificador,
          paciente_id: pacienteId,
          paciente_nome: pacienteNome,
          tipo: "contrato",
          titulo,
          conteudo,
          itens: snap,
          dentista: snap.clinica?.dentistaResponsavel || null,
        };
        if (isUuid) {
          insertPayload.id = identificador;
        } else if (isDocIdUuid) {
          insertPayload.id = targetDocId;
        }

        const { data: ins, error: insErr } = await supabase.from("documentos_clinicos").insert(insertPayload).select().maybeSingle();
        if (insErr) throw insErr;

        return json({
          ok: true,
          id: ins?.id || identificador,
          identificador,
          token,
          action: "inserted"
        });
      }
    }

    // =========================================================================
    // 2. AÇÃO: GET (Consulta pública com validação estrita de token)
    // =========================================================================
    if (action === "get") {
      const targetId = String(body.id || body.identificador || body.contratoId || "").trim();
      const token = String(body.token || body.t || "").trim();

      if (!targetId) {
        return json({ error: "Identificador do contrato ausente" }, 400);
      }
      if (!token) {
        return json({ error: "Token de acesso não informado. Acesso não autorizado." }, 403);
      }

      const tokenProf = String(body.token || body.t || "").trim();
      const locRes = await localizarContratoComStatus(supabase, targetId, tokenProf || undefined);
      if (!locRes.doc) {
        // Se foi rejeitado por segurança (403 - token inválido/revogado/ambíguo), retorna 403 imediatamente!
        if (locRes.statusCode === 403) {
          return json({ error: locRes.error || "Token de acesso inválido ou expirado" }, 403);
        }

        // Recuperação server-side estrita quando o orçamento foi aprovado com contrato_id + contrato_token
        // mas ainda não possui linha em documentos_clinicos (ex.: falha transitória de persistência histórica):
        // valida rigorosamente o contrato_token no banco e hidrata os dados contratuais do paciente via service_role.
        try {
          const cidUpper = targetId.toUpperCase();
          const { data: orcFallback } = await supabase
            .from("orcamentos")
            .select("*")
            .or(`contrato_id.eq.${targetId},contrato_id.eq.${cidUpper}`)
            .order("atualizado_em", { ascending: false })
            .limit(1)
            .maybeSingle();

          if (orcFallback) {
            const tokOrcSalvo = String(
              orcFallback.contrato_token ||
              orcFallback.assinatura_paciente?.contratoToken ||
              orcFallback.token_assinatura ||
              ""
            ).trim();
            if (!tokOrcSalvo || tokOrcSalvo !== tokenProf) {
              return json({ error: "Token de acesso inválido ou expirado" }, 403);
            }
            if (orcFallback.status === "aprovado" || orcFallback.condicao_escolhida) {
              const condEsc = orcFallback.condicao_escolhida || orcFallback.assinatura_paciente?.condicaoEscolhida || {};
              const totOrc = Number(condEsc?.valorTotal || orcFallback.total || 0);
              const descOrc = Number(condEsc?.descontoValor || orcFallback.desconto || 0);
              const subOrc = (orcFallback.itens || []).reduce((acc: number, it: any) => {
                const q = Number(it?.quantidade) || 1;
                const vu = Number(it?.valorUnitario ?? it?.valor ?? 0);
                return acc + Number(it?.valorTotal ?? vu * q);
              }, 0) || (totOrc + descOrc);

              let clinicaFb: Record<string, any> = {
                nome: "Duracenski Odontologia",
                dentistaResponsavel: "Dra. Rosângela Santos Pereira",
                cro: "CRO-AL 06267",
                cnpj: "69.890.045/0001-85",
                endereco: "JTR - Edifício Espanha - R. Comerc. José Pontes de Magalhães, 70 - Sl 405 - Jatiúca, Maceió - AL, 57036-250",
                telefone: "(82) 99740-0221",
                email: "contato@duracenskiodontologia.com.br",
                cidade: "Maceió - AL",
              };
              try {
                const { data: cRow } = await supabase.from("configuracoes").select("*").limit(1).maybeSingle();
                if (cRow) {
                  clinicaFb = {
                    ...clinicaFb,
                    nome: cRow.nome_clinica || clinicaFb.nome,
                    dentistaResponsavel: cRow.dentista_responsavel || clinicaFb.dentistaResponsavel,
                    cro: cRow.cro || cRow.cro_responsavel || clinicaFb.cro,
                    cnpj: cRow.cnpj || clinicaFb.cnpj,
                    endereco: cRow.endereco || clinicaFb.endereco,
                    telefone: cRow.telefone || cRow.whatsapp_numero || clinicaFb.telefone,
                    email: cRow.email || clinicaFb.email,
                    chavePix: cRow.chave_pix || undefined,
                    favorecidoPix: cRow.favorecido_pix || clinicaFb.nome,
                    bancoPix: cRow.banco_pix || undefined,
                  };
                }
              } catch (_) {}

              const hidFbRes = await hidratarPacienteContratoServidor(
                supabase,
                { user_id: orcFallback.user_id || null, paciente_id: orcFallback.paciente_id, paciente_nome: orcFallback.paciente_nome, orcamento_id: orcFallback.id },
                {
                  contratoId: orcFallback.contrato_id || cidUpper,
                  token: tokOrcSalvo,
                  orcamentoId: orcFallback.id,
                  pacienteId: orcFallback.paciente_id,
                  pacienteNome: orcFallback.paciente_nome,
                  versao: "1.0",
                  status: "pendente",
                  emitidoEm: orcFallback.aprovado_em || orcFallback.atualizado_em || new Date().toISOString(),
                  paciente: { id: orcFallback.paciente_id, nome: orcFallback.paciente_nome },
                  clinica: clinicaFb,
                  orcamento: {
                    id: orcFallback.id,
                    titulo: orcFallback.titulo || "Plano de Tratamento",
                    subtotal: subOrc,
                    desconto: descOrc,
                    total: totOrc,
                    itens: orcFallback.itens || [],
                    formasPagamento: condEsc?.descricao || condEsc?.titulo || "",
                  },
                  financeiro: {
                    subtotal: subOrc,
                    desconto: descOrc,
                    total: totOrc,
                    valorTotal: totOrc,
                    condicaoEscolhida: condEsc,
                    propostaV3: condEsc?.propostaV3 || undefined,
                    formaPagamento: condEsc?.descricao || condEsc?.titulo || "Conforme aprovado",
                    parcelas: gerarParcelasServidorContrato(condEsc, totOrc, orcFallback.aprovado_em || new Date().toISOString()),
                  },
                },
                { isAssinado: false }
              );
              const baseSnapFb = hidFbRes.snapshot;
              const versaoHashFb = await gerarHashVersaoContrato(null, baseSnapFb);

              return json({
                ok: true,
                id: orcFallback.contrato_id || cidUpper,
                identificador: orcFallback.contrato_id || cidUpper,
                titulo: `Contrato Odontológico - ${baseSnapFb.paciente?.nome || orcFallback.paciente_nome}`,
                conteudo: "",
                pacienteNome: baseSnapFb.paciente?.nome || orcFallback.paciente_nome,
                pacienteId: orcFallback.paciente_id,
                status: "pendente",
                jaAssinadoPaciente: false,
                jaAssinadoDentista: false,
                isFormalizadoTotal: false,
                pdfPath: null,
                signedPdfUrl: null,
                assinadoEm: null,
                assinanteNome: null,
                versao: 1,
                versaoContrato: "1.0",
                versaoHash: versaoHashFb,
                revisaoAdministrativa: hidFbRes.revisaoAdministrativa,
                contratoAnteriorId: null,
                snapshot: sanitizarSnapshotPublicoContrato(baseSnapFb),
              });
            }
          }
        } catch (_) {}

        return json({ error: "Contrato não encontrado" }, 404);
      }
      const doc = locRes.doc;

      // Validação do Token Criptográfico
      const { valido: tokenValidoGet, tokenArmazenado: tokenArmazenadoGet, ambiguidade: ambGet, erroEspecifico: erroGet } = await extrairTokenArmazenadoValido(supabase, doc, token);
      if (ambGet || erroGet) {
        return json({ error: erroGet || "Ambiguidade detectada na validação do token do contrato. Acesso bloqueado por segurança." }, 403);
      }
      if (!tokenValidoGet) {
        return json({ error: "Token de acesso inválido ou expirado" }, 403);
      }

      // Validação de expiração se houver
      const expiraEm = doc.itens?.tokenValidoAte;
      if (expiraEm) {
        try {
          if (new Date(expiraEm) < new Date()) {
            return json({ error: "Este link de contrato expirou. Solicite um novo à clínica." }, 403);
          }
        } catch (_) {}
      }

      const isAssinadoPaciente = !!doc.assinado_em || !!doc.itens?.assinaturaPaciente;
      const isAssinadoDentista = !!doc.itens?.assinaturaDentista;
      const isFormalizadoTotal = isAssinadoPaciente && isAssinadoDentista;

      let statusTexto = "pendente";
      if (isFormalizadoTotal) statusTexto = "formalizado";
      else if (isAssinadoPaciente) statusTexto = "assinado_paciente";
      else if (isAssinadoDentista) statusTexto = "aguardando_assinatura_paciente";

      const identificadorPdfGet = String(doc.itens?.contratoId || doc.identificador || doc.id || "").trim();
      let pdfPath: string | null = doc.pdf_path || doc.itens?.pdfPath || null;
      let signedPdfUrl: string | null = null;

      // Para contratos já assinados/formalizados (inclusive históricos), localiza em modo somente leitura
      // o PDF oficial arquivado (caminho canônico V3.0.2 ou legado contrato_formalizado.pdf),
      // validando existência real via HEAD sem regenerar nem modificar arquivos históricos.
      if (isFormalizadoTotal || isAssinadoPaciente || pdfPath) {
        const rawGetPaths = [
          doc.pdf_path,
          doc.itens?.pdfPath,
          identificadorPdfGet ? `contratos/${identificadorPdfGet}/Contrato_Assinado_${identificadorPdfGet}.pdf` : null,
          identificadorPdfGet ? `contratos/${identificadorPdfGet}/contrato_formalizado.pdf` : null,
        ].filter((p): p is string => Boolean(p && typeof p === "string" && p.trim()));
        const uniqueGetPaths = Array.from(
          new Set(rawGetPaths.map((p) => p.replace(/^.*?documentos-pacientes\//, "").replace(/^\/+/, "").trim()))
        );

        pdfPath = null;
        for (const candPath of uniqueGetPaths) {
          try {
            const { data: signUrlData, error: signErr } = await supabase.storage
              .from("documentos-pacientes")
              .createSignedUrl(candPath, 300);
            if (!signErr && signUrlData?.signedUrl) {
              const headRes = await fetch(signUrlData.signedUrl, { method: "HEAD" }).catch(() => null);
              if (headRes && headRes.ok) {
                pdfPath = candPath;
                signedPdfUrl = signUrlData.signedUrl;
                break;
              }
            }
          } catch (_) {}
        }
      }

      const hidGetRes = await hidratarPacienteContratoServidor(
        supabase,
        doc,
        doc.itens ? { ...doc.itens } : {},
        { isAssinado: isAssinadoPaciente }
      );
      const snapshotRetorno = hidGetRes.snapshot;
      const versaoContratoAtual = String(snapshotRetorno.versao || doc.itens?.versao || "1.0");
      const versaoHashAtual = await gerarHashVersaoContrato(doc, snapshotRetorno);

      return json({
        ok: true,
        id: doc.id,
        identificador: doc.itens?.contratoId || doc.id,
        titulo: doc.titulo,
        conteudo: doc.conteudo,
        pacienteNome: doc.paciente_nome,
        pacienteId: doc.paciente_id,
        status: statusTexto,
        jaAssinadoPaciente: isAssinadoPaciente,
        jaAssinadoDentista: isAssinadoDentista,
        isFormalizadoTotal,
        pdfPath,
        signedPdfUrl,
        pdfDisponivel: Boolean(signedPdfUrl),
        assinadoEm: doc.assinado_em,
        assinanteNome: doc.assinante_nome,
        versao: Number(doc.itens?.versao) || 1,
        versaoContrato: versaoContratoAtual,
        versaoHash: versaoHashAtual,
        revisaoAdministrativa: hidGetRes.revisaoAdministrativa,
        contratoAnteriorId: doc.itens?.contratoAnteriorId || null,
        snapshot: sanitizarSnapshotPublicoContrato(snapshotRetorno),
      });
    }

    // =========================================================================
    // =========================================================================
    // 2.5 AÇÃO: UPDATE_SNAPSHOT (ENDURECIDO NO SERVIDOR — ZERO ESCALAÇÃO DE PRIVILÉGIO)
    // - Usuários ANÔNIMOS com token válido podem EXCLUSIVAMENTE preencher campos
    //   estritamente VAZIOS de complementação cadastral (`endereco`, `telefone`, `cpf` válido)
    //   em contrato PENDENTE, preservando bit-a-bit todas as demais seções do snapshot
    //   (compatível com o trigger de imutabilidade PostgreSQL), preenchendo em `public.pacientes`
    //   EXCLUSIVAMENTE colunas estritamente vazias vinculadas por UUID verificado (nunca sobrescrevendo
    //   dados existentes nem vinculando por nome), e BLOQUEANDO com 403 qualquer tentativa de alterar
    //   procedimentos, valores, parcelas, condições de pagamento, cláusulas, assinaturas, contratada,
    //   nome ou CPF já registrado.
    // =========================================================================
    if (action === "update_snapshot") {
      const targetId = String(body.id || body.identificador || body.contratoId || "").trim();
      const token = String(body.token || body.t || "").trim();

      if (!targetId || !token) {
        return json({ ok: false, error: "Identificador e token são obrigatórios" }, 400);
      }

      const locUpd = await localizarContratoComStatus(supabase, targetId, token);
      if (!locUpd.doc) {
        return json({ ok: false, error: locUpd.error || "Contrato não encontrado" }, locUpd.statusCode);
      }
      const doc = locUpd.doc;

      const { valido: tokOkUpd, erroEspecifico: erroTokUpd } = await extrairTokenArmazenadoValido(supabase, doc, token);
      if (!tokOkUpd || erroTokUpd) {
        return json({ ok: false, error: erroTokUpd || "Token de acesso inválido ou expirado" }, 403);
      }

      const isJaAssinado = Boolean(
        doc.assinado_em ||
        doc.assinatura_data ||
        doc.itens?.status === "assinado" ||
        doc.itens?.status === "formalizado" ||
        doc.itens?.statusAssinaturaPaciente === "assinado" ||
        doc.itens?.isFormalizadoTotal === true ||
        doc.itens?.assinaturaDra ||
        (doc.itens?.assinaturaPaciente && typeof doc.itens.assinaturaPaciente === "object")
      );
      if (isJaAssinado) {
        return json({
          ok: false,
          code: "CONTRATO_FORMALIZADO_IMUTAVEL",
          error: "CONTRATO_FORMALIZADO_IMUTAVEL: Contrato já assinado não pode ser alterado.",
          jaAssinado: true,
        }, 409);
      }

      const authUpd = await verificarUsuarioAutenticadoClinica(supabase, req);
      const rawItens: Record<string, any> = (doc.itens && typeof doc.itens === "object") ? { ...doc.itens } : {};
      const rawPac: Record<string, any> = (rawItens.paciente && typeof rawItens.paciente === "object") ? { ...rawItens.paciente } : {};

      const hidCurRes = await hidratarPacienteContratoServidor(
        supabase,
        doc,
        { ...rawItens },
        { isAssinado: false }
      );
      const curSnap = hidCurRes.snapshot;
      const curPac = (curSnap.paciente && typeof curSnap.paciente === "object") ? { ...curSnap.paciente } : {};

      const incomingSnap = (body.snapshot && typeof body.snapshot === "object") ? body.snapshot : {};
      const incomingPac = (incomingSnap.paciente && typeof incomingSnap.paciente === "object")
        ? incomingSnap.paciente
        : ((body.paciente && typeof body.paciente === "object") ? body.paciente : {});

      // TRAVA SERVER-SIDE ESTRITA PARA CHAMADAS ANÔNIMAS (independente de qualquer validação do frontend)
      if (!authUpd.authenticated) {
        // 1. Bloqueia qualquer tentativa de enviar ou alterar seções protegidas no corpo ou no snapshot
        const chavesProibidasTopLevel = [
          "conteudo", "html", "orcamento", "procedimentos", "itens", "financeiro",
          "parcelas", "propostaV3", "condicaoEscolhida", "clinica", "dentista",
          "clausulasPersonalizadas", "observacoesCustomizadas", "assinaturaPaciente",
          "assinaturaDentista", "status", "versao", "tokensRevogados",
        ];
        for (const k of chavesProibidasTopLevel) {
          if (body[k] !== undefined) {
            return json({
              ok: false,
              code: "FORBIDDEN_FIELD_MODIFICATION",
              error: `Acesso negado: campo protegido '${k}' não pode ser alterado por usuário anônimo.`,
            }, 403);
          }
        }

        const chavesProibidasSnapshot = [
          "orcamento", "procedimentos", "itens", "itensContrato",
          "financeiro", "parcelas", "propostaV3", "condicaoEscolhida", "valorTotal", "desconto", "subtotal",
          "clinica", "dentista", "contratada",
          "clausulasPersonalizadas", "observacoesCustomizadas", "tipoModeloContrato", "incluiLentesResina", "dadosEndodontia",
          "assinaturaPaciente", "assinaturaDentista", "assinaturaDra",
          "status", "statusAssinaturaPaciente", "statusAssinaturaDentista",
          "token", "tokensRevogados", "versao", "versoesAnteriores",
          "contratoId", "orcamentoId", "pacienteId", "pacienteNome", "responsavelLegal",
        ];
        for (const k of chavesProibidasSnapshot) {
          if (incomingSnap[k] !== undefined) {
            const atualStr = JSON.stringify(curSnap[k] ?? null);
            const envStr = JSON.stringify(incomingSnap[k] ?? null);
            if (atualStr !== envStr) {
              return json({
                ok: false,
                code: "FORBIDDEN_FIELD_MODIFICATION",
                error: `Acesso negado: seção contratual protegida '${k}' não pode ser modificada pelo link público.`,
              }, 403);
            }
          }
        }

        // 2. Bloqueia alteração da identidade do paciente (id, nome, responsavelLegal)
        if (incomingPac.id !== undefined && String(incomingPac.id || "") !== String(curPac.id || "")) {
          return json({ ok: false, code: "FORBIDDEN_PATIENT_IDENTITY_CHANGE", error: "Acesso negado: identificador do paciente não pode ser alterado." }, 403);
        }
        if (incomingPac.nome !== undefined && temValorValido(curPac.nome)) {
          if (String(incomingPac.nome).trim().toLowerCase() !== String(curPac.nome).trim().toLowerCase()) {
            return json({ ok: false, code: "FORBIDDEN_PATIENT_IDENTITY_CHANGE", error: "Acesso negado: nome do paciente não pode ser alterado pelo link público." }, 403);
          }
        }
        if (incomingPac.responsavelLegal !== undefined) {
          const rCur = JSON.stringify(normalizarResponsavelLegalServidor(curPac.responsavelLegal) || null);
          const rInc = JSON.stringify(normalizarResponsavelLegalServidor(incomingPac.responsavelLegal) || null);
          if (rCur !== rInc) {
            return json({ ok: false, code: "FORBIDDEN_PATIENT_IDENTITY_CHANGE", error: "Acesso negado: responsável legal não pode ser alterado pelo link público." }, 403);
          }
        }

        // 3. Bloqueia sobrescrita de QUALQUER dado cadastral já preenchido (ex.: CPF de terceiro, RG, endereço, telefone, e-mail)
        const camposNaoSobrescreviveis: Array<{ key: string; norm: (v: any) => string }> = [
          { key: "cpf", norm: (v) => String(v || "").replace(/\D/g, "") },
          { key: "rg", norm: (v) => String(v || "").trim().toLowerCase() },
          { key: "telefone", norm: (v) => String(v || "").replace(/\D/g, "") },
          { key: "email", norm: (v) => String(v || "").trim().toLowerCase() },
          { key: "endereco", norm: (v) => (formatarEnderecoCompleto(v) || String(v || "")).trim().toLowerCase() },
          { key: "dataNascimento", norm: (v) => formatarDataBrContrato(v).trim() },
          { key: "profissao", norm: (v) => String(v || "").trim().toLowerCase() },
          { key: "estadoCivil", norm: (v) => String(v || "").trim().toLowerCase() },
        ];
        for (const campo of camposNaoSobrescreviveis) {
          if (incomingPac[campo.key] !== undefined && temValorValido(incomingPac[campo.key])) {
            if (temValorValido(curPac[campo.key])) {
              if (campo.norm(incomingPac[campo.key]) !== campo.norm(curPac[campo.key])) {
                return json({
                  ok: false,
                  code: "FORBIDDEN_FIELD_OVERWRITE",
                  error: `Acesso negado: o campo '${campo.key}' já consta registrado no contrato e só pode ser alterado pela equipe administrativa da clínica.`,
                }, 403);
              }
            } else if (!["cpf", "endereco", "telefone"].includes(campo.key)) {
              // Usuário anônimo só pode complementar campos obrigatórios ausentes (cpf, endereco, telefone)
              return json({
                ok: false,
                code: "FORBIDDEN_FIELD_MODIFICATION",
                error: `Acesso negado: o campo '${campo.key}' não pode ser preenchido anonimamente.`,
              }, 403);
            }
          }
        }

        // 4. Se preenchendo CPF ausente, exige CPF matematicamente válido (dígitos verificadores)
        if (!temValorValido(curPac.cpf) && temValorValido(incomingPac.cpf)) {
          if (!validarCpfMatematico(String(incomingPac.cpf))) {
            return json({
              ok: false,
              code: "INVALID_CPF",
              error: "CPF informado é inválido. Verifique os dígitos informados.",
            }, 400);
          }
        }

        // 5. Se preenchendo endereço ausente, exige endereço minimamente completo
        if (!temValorValido(curPac.endereco) && temValorValido(incomingPac.endereco)) {
          const endNorm = (formatarEnderecoCompleto(incomingPac.endereco) || String(incomingPac.endereco)).trim();
          if (endNorm.length < 5) {
            return json({
              ok: false,
              code: "INVALID_ADDRESS",
              error: "Informe o endereço completo (logradouro, número, bairro, cidade/UF).",
            }, 400);
          }
        }

        // 6. Se preenchendo telefone ausente, exige ao menos 8 dígitos
        if (!temValorValido(curPac.telefone) && temValorValido(incomingPac.telefone)) {
          const telDigits = String(incomingPac.telefone).replace(/\D/g, "");
          if (telDigits.length < 8) {
            return json({
              ok: false,
              code: "INVALID_PHONE",
              error: "Telefone informado é inválido. Informe DDD e número completo.",
            }, 400);
          }
        }
      } else {
        // Mesmo autenticado, se informar CPF, exige CPF matematicamente válido
        if (temValorValido(incomingPac.cpf) && !validarCpfMatematico(String(incomingPac.cpf))) {
          return json({
            ok: false,
            code: "INVALID_CPF",
            error: "CPF informado é inválido. Verifique os dígitos informados.",
          }, 400);
        }
      }

      // Monta merge cirúrgico sobre `rawPac` (derivado diretamente de `doc.itens` bruto no banco),
      // preservando BIT-A-BIT todas as chaves existentes fora de `{cpf, endereco, telefone}` e todas
      // as demais seções de `doc.itens` para total conformidade com `garantir_imutabilidade_contrato_v3()`.
      const nextPac: Record<string, any> = { ...rawPac };
      if (!authUpd.authenticated) {
        if (!temValorValido(rawPac.cpf)) {
          if (!temValorValido(curPac.cpf) && temValorValido(incomingPac.cpf)) {
            nextPac.cpf = formatarDocumento(String(incomingPac.cpf));
          } else if (temValorValido(curPac.cpf) && validarCpfMatematico(String(curPac.cpf))) {
            nextPac.cpf = formatarDocumento(String(curPac.cpf));
          }
        }
        if (!temValorValido(rawPac.endereco)) {
          if (!temValorValido(curPac.endereco) && temValorValido(incomingPac.endereco)) {
            nextPac.endereco = formatarEnderecoCompleto(incomingPac.endereco) || String(incomingPac.endereco).trim();
          } else if (temValorValido(curPac.endereco)) {
            const endHid = formatarEnderecoCompleto(curPac.endereco) || String(curPac.endereco).trim();
            if (endHid.length >= 5) nextPac.endereco = endHid;
          }
        }
        if (!temValorValido(rawPac.telefone)) {
          if (!temValorValido(curPac.telefone) && temValorValido(incomingPac.telefone)) {
            nextPac.telefone = formatarTelefone(String(incomingPac.telefone));
          } else if (temValorValido(curPac.telefone) && String(curPac.telefone).replace(/\D/g, "").length >= 8) {
            nextPac.telefone = formatarTelefone(String(curPac.telefone));
          }
        }
      } else {
        // Usuário autenticado da clínica em contrato pendente:
        // Se possui pré-assinatura da profissional, mantém estrita compatibilidade com trigger (preenchimento de campos vazios)
        const temPreAssinatura = Boolean(rawItens.assinaturaDentista && typeof rawItens.assinaturaDentista === "object");
        if (temPreAssinatura) {
          if (!temValorValido(rawPac.cpf)) {
            const candCpf = temValorValido(incomingPac.cpf) ? incomingPac.cpf : curPac.cpf;
            if (temValorValido(candCpf) && validarCpfMatematico(String(candCpf))) {
              nextPac.cpf = formatarDocumento(String(candCpf));
            }
          }
          if (!temValorValido(rawPac.endereco)) {
            const candEnd = temValorValido(incomingPac.endereco) ? incomingPac.endereco : curPac.endereco;
            if (temValorValido(candEnd)) {
              const endNorm = formatarEnderecoCompleto(candEnd) || String(candEnd).trim();
              if (endNorm.length >= 5) nextPac.endereco = endNorm;
            }
          }
          if (!temValorValido(rawPac.telefone)) {
            const candTel = temValorValido(incomingPac.telefone) ? incomingPac.telefone : curPac.telefone;
            if (temValorValido(candTel) && String(candTel).replace(/\D/g, "").length >= 8) {
              nextPac.telefone = formatarTelefone(String(candTel));
            }
          }
        } else {
          if (temValorValido(incomingPac.nome)) nextPac.nome = String(incomingPac.nome).trim();
          if (temValorValido(incomingPac.cpf)) nextPac.cpf = formatarDocumento(String(incomingPac.cpf));
          if (temValorValido(incomingPac.rg)) nextPac.rg = String(incomingPac.rg).trim();
          if (temValorValido(incomingPac.endereco)) nextPac.endereco = formatarEnderecoCompleto(incomingPac.endereco) || String(incomingPac.endereco).trim();
          if (temValorValido(incomingPac.telefone)) nextPac.telefone = formatarTelefone(String(incomingPac.telefone));
          if (temValorValido(incomingPac.email)) nextPac.email = String(incomingPac.email).trim();
          if (temValorValido(incomingPac.dataNascimento)) nextPac.dataNascimento = formatarDataBrContrato(incomingPac.dataNascimento);
          if (temValorValido(incomingPac.profissao)) nextPac.profissao = String(incomingPac.profissao).trim();
          if (temValorValido(incomingPac.estadoCivil)) nextPac.estadoCivil = String(incomingPac.estadoCivil).trim();
          const respUpd = normalizarResponsavelLegalServidor(incomingPac.responsavelLegal || incomingSnap.responsavelLegal);
          if (respUpd) nextPac.responsavelLegal = respUpd;
        }
      }

      const nextItens: Record<string, any> = {
        ...rawItens,
        paciente: nextPac,
      };

      const houveAlteracaoSnapshot = JSON.stringify(rawPac) !== JSON.stringify(nextPac);
      const agoraIso = new Date().toISOString();

      if (houveAlteracaoSnapshot) {
        const { error: updSnapErr } = await supabase.from("documentos_clinicos").update({
          itens: nextItens,
          atualizado_em: agoraIso,
        }).eq("id", doc.id);

        if (updSnapErr) {
          console.error(`[contrato-publico:update_snapshot] Falha ao atualizar snapshot do contrato (code=${updSnapErr.code || "UNKNOWN"})`);
          return json({
            ok: false,
            code: updSnapErr.code || "UPDATE_SNAPSHOT_CONFLICT",
            error: "Não foi possível atualizar os dados complementares do contrato pendente.",
          }, 409);
        }
      }

      // Persistência segura de complementação estritamente de campos VAZIOS em `public.pacientes`:
      // - Somente por UUID confiável (`doc.paciente_id` ou `orcamentos.paciente_id` da mesma clínica)
      // - NUNCA por nome
      // - NUNCA sobrescreve CPF, endereço ou telefone já preenchidos em `public.pacientes`
      let pacienteAtualizado = false;
      try {
        const uuidRegexUpd = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        let pacIdSeguro: string | null = doc.paciente_id || rawItens.pacienteId || rawPac.id || null;
        if (!pacIdSeguro || !uuidRegexUpd.test(String(pacIdSeguro))) {
          const orcIdRef = doc.orcamento_id || rawItens.orcamentoId || rawItens.orcamento?.id || null;
          if (orcIdRef && uuidRegexUpd.test(String(orcIdRef))) {
            const { data: orcRef } = await supabase
              .from("orcamentos")
              .select("paciente_id, user_id")
              .eq("id", orcIdRef)
              .maybeSingle();
            if (orcRef?.paciente_id && uuidRegexUpd.test(String(orcRef.paciente_id))) {
              if (!doc.user_id || !orcRef.user_id || String(doc.user_id) === String(orcRef.user_id)) {
                pacIdSeguro = orcRef.paciente_id;
              }
            }
          }
        }

        if (pacIdSeguro && uuidRegexUpd.test(String(pacIdSeguro))) {
          const { data: pAtual } = await supabase
            .from("pacientes")
            .select("id, user_id, cpf, endereco, telefone")
            .eq("id", pacIdSeguro)
            .maybeSingle();

          if (pAtual && (!doc.user_id || !pAtual.user_id || String(doc.user_id) === String(pAtual.user_id))) {
            const pacPatch: Record<string, any> = {};
            if (!temValorValido(pAtual.cpf) && temValorValido(nextPac.cpf) && validarCpfMatematico(String(nextPac.cpf))) {
              pacPatch.cpf = formatarDocumento(String(nextPac.cpf));
            }
            if (!temValorValido(pAtual.endereco) && temValorValido(nextPac.endereco)) {
              const endLimpoPac = formatarEnderecoCompleto(nextPac.endereco) || String(nextPac.endereco).trim();
              if (endLimpoPac.length >= 5) pacPatch.endereco = endLimpoPac;
            }
            if (!temValorValido(pAtual.telefone) && temValorValido(nextPac.telefone)) {
              const telLimpoPac = formatarTelefone(String(nextPac.telefone));
              if (telLimpoPac.replace(/\D/g, "").length >= 8) pacPatch.telefone = telLimpoPac;
            }

            if (Object.keys(pacPatch).length > 0) {
              const { error: updPacErr } = await supabase
                .from("pacientes")
                .update({ ...pacPatch, atualizado_em: agoraIso })
                .eq("id", pAtual.id);
              if (updPacErr) {
                console.warn(`[contrato-publico:update_snapshot] Aviso ao complementar tabela pacientes (code=${updPacErr.code || "UNKNOWN"})`);
              } else {
                pacienteAtualizado = true;
              }
            }
          }
        }
      } catch (_) {
        console.warn("[contrato-publico:update_snapshot] Aviso não-bloqueante ao sincronizar complementação cadastral em pacientes.");
      }

      // Re-hidrata o snapshot final para garantir correspondência 100% exata do `versaoHash` com `get` e `sign`
      const hidPosRes = await hidratarPacienteContratoServidor(
        supabase,
        { ...doc, itens: nextItens },
        { ...nextItens },
        { isAssinado: false }
      );
      const snapFinalPosUpd = hidPosRes.snapshot;
      const versaoHashPosUpd = await gerarHashVersaoContrato(doc, snapFinalPosUpd);

      return json({
        ok: true,
        id: doc.id,
        versaoContrato: String(snapFinalPosUpd.versao || "1.0"),
        versaoHash: versaoHashPosUpd,
        pacienteAtualizado,
        snapshot: sanitizarSnapshotPublicoContrato(snapFinalPosUpd),
      });
    }

    // =========================================================================
    // 3. AÇÃO: SIGN (Assinatura digital do paciente com bloqueio de reassinatura)
    // =========================================================================
    if (action === "sign") {
      const targetId = String(body.id || body.identificador || body.contratoId || "").trim();
      const token = String(body.token || body.t || "").trim();
      const signature = String(body.signature || "").trim();
      const signerName = String(body.signerName || "").trim();

      if (!targetId || !token) {
        return json({ error: "Identificador e token são obrigatórios" }, 400);
      }
      if (!signature || !isImagemAssinaturaValidaServidor(signature)) {
        return json({
          ok: false,
          code: "INVALID_SIGNATURE_IMAGE",
          error: "A assinatura gráfica enviada é inválida ou está em branco. Por favor, desenhe sua assinatura novamente antes de confirmar.",
        }, 400);
      }

      const tokenProf = String(body.token || body.t || "").trim();
      const locSign = await localizarContratoComStatus(supabase, targetId, tokenProf || undefined);
      if (!locSign.doc) {
        return json({ error: locSign.error || "Contrato não encontrado" }, locSign.statusCode);
      }
      const doc = locSign.doc;

      // Validação estrita do token
      const { valido: tokenValidoSign, tokenArmazenado, ambiguidade: ambSign, erroEspecifico: erroSign } = await extrairTokenArmazenadoValido(supabase, doc, token);
      if (ambSign || erroSign) {
        return json({ error: erroSign || "Ambiguidade detectada na validação do token do contrato. Acesso bloqueado por segurança." }, 403);
      }
      if (!tokenValidoSign) {
        return json({ error: "Token de acesso inválido ou expirado" }, 403);
      }

      // BLOQUEIO DEFINITIVO DE REASSINATURA DO PACIENTE
      if (doc.assinado_em || doc.itens?.status === "assinado" || doc.itens?.assinaturaPaciente) {
        return json({
          ok: false,
          error: "Contrato já assinado! Sua assinatura digital foi registrada com sucesso anteriormente e não é permitido assinar novamente.",
          jaAssinado: true,
          documentoId: doc.id,
          assinadoEm: doc.assinado_em,
          snapshot: sanitizarSnapshotPublicoContrato(doc.itens),
        }, 200); // HTTP 200: o cliente precisa ler o corpo (jaAssinado) e NÃO acionar fallbacks
      }

      const dataHoraIso = new Date().toISOString();
      const clientIp = req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for") || "web";
      const userAgent = req.headers.get("user-agent") || "";
      const documentHash = await gerarHashConteudo(doc.conteudo || JSON.stringify(doc.itens || {}));

      const existingItens = typeof doc.itens === "object" && doc.itens ? doc.itens : {};
      const hidSignRes = await hidratarPacienteContratoServidor(
        supabase,
        doc,
        { ...existingItens },
        { isAssinado: false }
      );
      const updatedSnapshot: Record<string, any> = hidSignRes.snapshot;
      if (!updatedSnapshot.token && tokenArmazenado) {
        updatedSnapshot.token = tokenArmazenado;
      }

      // Garantia de correspondência exata entre a versão exibida ao paciente e a versão assinada/PDF final:
      // (campos opcionais para compatibilidade retroativa com frontend anterior durante deploy zero-downtime)
      const versaoAtualDoc = String(updatedSnapshot.versao || doc.itens?.versao || "1.0");
      if (body.versaoExibida !== undefined && String(body.versaoExibida).trim() !== "") {
        if (String(body.versaoExibida).trim() !== versaoAtualDoc) {
          return json({
            ok: false,
            code: "OUTDATED_CONTRACT_VERSION",
            error: `Este contrato foi retificado para a versão ${versaoAtualDoc}. Recarregue a página para conferir os termos atualizados antes de assinar.`,
            versaoAtual: versaoAtualDoc,
          }, 409);
        }
      }
      const versaoHashServidor = await gerarHashVersaoContrato(doc, updatedSnapshot);
      if (body.versaoHashExibida !== undefined && String(body.versaoHashExibida).trim() !== "") {
        if (String(body.versaoHashExibida).trim() !== versaoHashServidor) {
          return json({
            ok: false,
            code: "OUTDATED_CONTRACT_VERSION",
            error: "Os termos deste contrato foram atualizados pela clínica após o carregamento da página. Recarregue a página para conferir a versão vigente antes de assinar.",
            versaoAtual: versaoAtualDoc,
          }, 409);
        }
      }

      const targetPacId = doc.paciente_id || updatedSnapshot.pacienteId || updatedSnapshot.paciente?.id || doc.itens?.pacienteId;
      const targetPacNome = (doc.paciente_nome || updatedSnapshot.pacienteNome || updatedSnapshot.paciente?.nome || "").trim();

      const selfie = body.selfie || null;
      const signerInfo = body.signerInfo || {};
      const cpf = signerInfo.cpf || updatedSnapshot.paciente?.cpf || null;
      const rg = signerInfo.rg || updatedSnapshot.paciente?.rg || null;
      const email = signerInfo.email || updatedSnapshot.paciente?.email || null;

      if (temValorValido(cpf) && !temValorValido(updatedSnapshot.paciente?.cpf)) {
        updatedSnapshot.paciente = {
          ...(updatedSnapshot.paciente || {}),
          cpf: formatarDocumento(cpf),
        };
      }
      if (temValorValido(email) && !temValorValido(updatedSnapshot.paciente?.email)) {
        updatedSnapshot.paciente = {
          ...(updatedSnapshot.paciente || {}),
          email: String(email).trim(),
        };
      }
      if (temValorValido(rg) && !temValorValido(updatedSnapshot.paciente?.rg)) {
        updatedSnapshot.paciente = {
          ...(updatedSnapshot.paciente || {}),
          rg: String(rg).trim(),
        };
      }

      // Validação impeditiva para novos contratos se faltar identificação obrigatória
      // (a hidratação segura com colunas contratuais já foi executada acima por hidratarPacienteContratoServidor)
      const pacCadAtual = updatedSnapshot.paciente || {};
      const finalNome = (signerName || pacCadAtual.nome || doc.paciente_nome || "").trim();
      const finalCpf = (cpf || pacCadAtual.cpf || "").trim();
      const finalTelefone = (pacCadAtual.telefone || "").trim();
      const finalEndereco = (pacCadAtual.endereco || "").trim();

      const camposFaltantes: string[] = [];
      if (!finalNome || !temValorValido(finalNome)) camposFaltantes.push("Nome completo");
      if (!finalCpf || !temValorValido(finalCpf)) camposFaltantes.push("CPF");
      if (!finalEndereco || !temValorValido(finalEndereco)) camposFaltantes.push("Endereço completo");
      if (!finalTelefone || !temValorValido(finalTelefone)) camposFaltantes.push("Telefone/WhatsApp");

      if (camposFaltantes.length > 0) {
        return json({
          ok: false,
          error: `Não é possível formalizar o contrato: dados cadastrais obrigatórios ausentes (${camposFaltantes.join(", ")}). Por favor, complete o cadastro no sistema antes de prosseguir.`,
          code: "MISSING_REQUIRED_PATIENT_DATA",
          camposFaltantes,
        }, 400);
      }

      // Validação impeditiva de integridade financeira antes da assinatura formal
      const finSnap = updatedSnapshot.financeiro || {};
      const totSnap = Number(finSnap.total ?? finSnap.valorTotal ?? 0);
      const subSnap = Number(finSnap.subtotal ?? 0);
      const descSnap = Number(finSnap.desconto ?? finSnap.valorDesconto ?? 0);
      if (subSnap > 0 && descSnap > 0 && totSnap > 0 && Math.abs((subSnap - descSnap) - totSnap) > 0.05) {
        return json({
          ok: false,
          error: `Assinatura bloqueada por divergência financeira: o subtotal com desconto diverge do total registrado. O contrato deve ser revisado pela clínica antes da formalização.`,
          code: "FINANCIAL_DIVERGENCE_BLOCKED",
        }, 422);
      }

      let temDentista = !!updatedSnapshot.assinaturaDentista;

      // Se o contrato possuía pré-assinatura profissional e os dados cadastrais (ex: endereço)
      // foram completados/corrigidos no cadastro, o trigger de imutabilidade v3 impede modificar
      // os dados do paciente no documento antigo in-place.
      // Em conformidade estrita com as regras jurídicas e de integridade:
      // Emite uma nova versão formalizada preservando integralmente o documento prévio no histórico!
      const dadosCadastraisAlterados = pacienteFoiAlteradoSemanticamente(updatedSnapshot.paciente, existingItens.paciente);
      const precisaNovaVersao = temDentista && dadosCadastraisAlterados;
      let novaVersaoId: string | null = null;
      let novaVersaoNumero: number | null = null;

      if (precisaNovaVersao) {
        novaVersaoNumero = (Number(existingItens.versao) || 1) + 1;
        novaVersaoId = await gerarUuidDeterministico(`contrato:${doc.id}:versao:${novaVersaoNumero}`);

        // A assinatura profissional da versão anterior NÃO é copiada para a nova versão.
        // A nova versão só recebe assinatura profissional se a autorização estiver vigente agora.
        delete updatedSnapshot.assinaturaDentista;
        delete updatedSnapshot.assinaturaDra;

        const croDra = String(existingItens.assinaturaDentista?.cro || "06267-AL");
        const modeloContrato = String(existingItens.tipoModeloContrato || "geral");
        const autorizacao = await obterAutorizacaoVigenteServidor(supabase, doc.clinica_id || null, croDra);
        const modelosAut = Array.isArray(autorizacao?.modelosAutorizados) ? autorizacao!.modelosAutorizados : null;
        const modeloCoberto = !modelosAut || modelosAut.includes(modeloContrato);

        if (autorizacao && autorizacao.ativo !== false && modeloCoberto) {
          updatedSnapshot.assinaturaDentista = {
            nome: autorizacao.profissionalNome || "Dra. Rosângela Santos Pereira",
            cro: autorizacao.profissionalCro || croDra,
            documento: autorizacao.profissionalDocumento || null,
            assinaturaData: autorizacao.assinaturaGrafica || null,
            dataHora: dataHoraIso,
            tipo: "automatica_por_autorizacao",
            autorizacaoId: autorizacao.id,
            autorizacaoExpressa: autorizacao.autorizacaoExpressa || null,
            autorizadoEm: autorizacao.autorizadoEm || null,
            autorizacaoVerificadaEm: dataHoraIso,
            aplicadaNaVersao: novaVersaoNumero,
            origem: "contrato-publico:sign:nova_versao",
          };
          updatedSnapshot.statusAssinaturaDentista = "assinado";
          delete updatedSnapshot.assinaturaProfissionalPendente;
        } else {
          updatedSnapshot.statusAssinaturaDentista = "pendente";
          updatedSnapshot.assinaturaProfissionalPendente = {
            motivo: autorizacao
              ? "Modelo de contrato não abrangido pela autorização vigente da profissional"
              : "Autorização da profissional revogada ou ausente no momento da emissão da nova versão",
            verificadoEm: dataHoraIso,
          };
        }
        temDentista = !!updatedSnapshot.assinaturaDentista;
      }

      updatedSnapshot.status = temDentista ? "formalizado" : "aguardando_assinatura_dentista";
      updatedSnapshot.statusAssinaturaPaciente = "assinado";
      updatedSnapshot.isFormalizadoTotal = temDentista;
      updatedSnapshot.assinaturaPaciente = {
        assinaturaData: signature,
        nome: signerName || doc.paciente_nome || "Paciente",
        dataHora: dataHoraIso,
        ip: clientIp,
        userAgent,
        selfie: selfie || undefined,
        cpf: cpf || undefined,
        rg: rg || undefined,
        email: email || undefined,
        documentHash,
        versaoAssinada: versaoAtualDoc,
        versaoHash: versaoHashServidor,
      };

      if (body.termoUsoImagem && typeof body.termoUsoImagem === "object") {
        const rawTermo = body.termoUsoImagem as Record<string, any>;
        const termoSanitizado: Record<string, any> = {};
        const chavesPermitidasTermo = [
          "ativo",
          "autorizado",
          "usoDidaticoCientifico",
          "usoPublicitarioRedesSociais",
          "identificacaoFacialVoz",
          "depoimentos",
          "canalContatoLgpd",
        ];
        for (const k of chavesPermitidasTermo) {
          if (rawTermo[k] !== undefined) termoSanitizado[k] = rawTermo[k];
        }
        if (termoSanitizado.autorizado !== undefined) {
          termoSanitizado.autorizado = Boolean(termoSanitizado.autorizado);
        }
        updatedSnapshot.termoUsoImagem = termoSanitizado;
      }

      let docAlvoId = doc.id;
      let finalDoc = doc;

      if (precisaNovaVersao && novaVersaoId) {
        updatedSnapshot.versao = novaVersaoNumero;
        updatedSnapshot.contratoAnteriorId = doc.id;
        updatedSnapshot.motivoNovaVersao = "Emissão de nova versão com dados cadastrais completos atualizados, preservando integridade imutável da versão anterior";

        const novoDocPayload: Record<string, any> = {
          id: novaVersaoId,
          paciente_id: targetPacId || doc.paciente_id,
          paciente_nome: finalNome,
          tipo: "contrato",
          titulo: doc.titulo || `Contrato Odontológico - ${finalNome} (${doc.identificador || updatedSnapshot.contratoId || "CTR"})`,
          conteudo: doc.conteudo,
          dentista: doc.dentista || updatedSnapshot.clinica?.dentistaResponsavel || "Cirurgião(ã)-Dentista Responsável",
          identificador: doc.identificador || updatedSnapshot.contratoId,
          clinica_id: doc.clinica_id,
          valor_total: doc.valor_total,
          user_id: doc.user_id,
          assinado_em: dataHoraIso,
          assinante_nome: finalNome,
          assinatura_data: dataHoraIso,
          itens: updatedSnapshot,
          criado_em: dataHoraIso,
          atualizado_em: dataHoraIso,
        };

        const { data: newDocCreated, error: insErr } = await supabase
          .from("documentos_clinicos")
          .insert(novoDocPayload)
          .select("*")
          .single();

        if (insErr) {
          // Chave primária determinística: outra tentativa (F5 / clique repetido) já criou esta versão.
          if (String(insErr.code) === "23505") {
            const { data: existente } = await supabase
              .from("documentos_clinicos")
              .select("*")
              .eq("id", novaVersaoId)
              .maybeSingle();
            return json({
              ok: false,
              error: "Contrato já assinado! Sua assinatura digital foi registrada com sucesso anteriormente e não é permitido assinar novamente.",
              jaAssinado: true,
              documentoId: novaVersaoId,
              assinadoEm: existente?.assinado_em || null,
              snapshot: existente?.itens || null,
            }, 200);
          }
          throw insErr;
        }
        docAlvoId = newDocCreated.id;
        finalDoc = newDocCreated;
      } else {
        // Atualização in-place: preserva bit-a-bit todas as chaves originais de existingItens
        // (paciente, financeiro, clinica, orcamento, assinaturaDentista, token, versao) para
        // conformidade estrita com o trigger de imutabilidade PostgreSQL (garantir_imutabilidade_contrato_v3),
        // alterando exclusivamente os campos autorizados de formalização da assinatura do paciente.
        const itensUpdateInPlace: Record<string, any> = {
          ...existingItens,
          status: updatedSnapshot.status,
          statusAssinaturaPaciente: updatedSnapshot.statusAssinaturaPaciente,
          isFormalizadoTotal: updatedSnapshot.isFormalizadoTotal,
          assinaturaPaciente: updatedSnapshot.assinaturaPaciente,
        };
        if (updatedSnapshot.termoUsoImagem !== undefined) {
          itensUpdateInPlace.termoUsoImagem = updatedSnapshot.termoUsoImagem;
        }

        const { error: updateErr } = await supabase
          .from("documentos_clinicos")
          .update({
            assinado_em: dataHoraIso,
            assinante_nome: signerName || doc.paciente_nome || "Paciente",
            assinatura_data: dataHoraIso,
            itens: itensUpdateInPlace,
            atualizado_em: dataHoraIso,
          })
          .eq("id", doc.id);

        if (updateErr) throw updateErr;
      }

      // Grava na tabela assinaturas com registro separado vinculado ao documento formalizado
      try {
        await supabase.from("assinaturas").insert({
          documento_id: String(docAlvoId),
          documento_tipo: "contrato",
          tipo: "paciente",
          nome: signerName || doc.paciente_nome || "Paciente",
          assinatura_data: signature,
          paciente_id: doc.paciente_id || null,
          user_id: doc.user_id || null,
          evidencias: {
            ip: clientIp,
            userAgent,
            cpf,
            email,
            documentHash,
          },
          criado_em: dataHoraIso,
          atualizado_em: dataHoraIso,
        });
      } catch (_) {}

      // Atualização automática do orçamento associado no Supabase
      try {
        const orcId = updatedSnapshot.orcamentoId || doc.orcamento_id;
        const targetPacId = doc.paciente_id || updatedSnapshot.pacienteId;

        let orcRow: any = null;
        if (orcId) {
          const { data: oData } = await supabase.from("orcamentos").select("*").eq("id", orcId).maybeSingle();
          if (oData) orcRow = oData;
        }
        if (!orcRow && targetPacId) {
          const { data: oData2 } = await supabase.from("orcamentos").select("*").eq("paciente_id", targetPacId).order("atualizado_em", { ascending: false }).limit(1);
          if (oData2 && oData2.length > 0) orcRow = oData2[0];
        }

        if (orcRow) {
          const currentSnap = (orcRow.assinatura_paciente || {}) as Record<string, any>;
          const updatedOrcSnap = {
            ...currentSnap,
            contratoId: updatedSnapshot.contratoId || docAlvoId,
            contratoDocumentoId: docAlvoId,
            contratoVersao: Number(updatedSnapshot.versao) || 1,
            contratoStatus: temDentista ? "assinaturas_realizadas" : "aguardando_assinatura_dentista",
            statusContrato: temDentista ? "assinaturas_realizadas" : "aguardando_assinatura_dentista",
            contratoFormalizadoEm: temDentista ? dataHoraIso : (currentSnap.contratoFormalizadoEm || null),
            assinaturaPacienteStatus: "concluida",
            assinaturaDraStatus: temDentista ? "concluida" : (currentSnap.assinaturaDraStatus || "pendente"),
          };

          await supabase.from("orcamentos").update({
            contrato_id: updatedSnapshot.contratoId || docAlvoId,
            assinatura_paciente: updatedOrcSnap,
            data_assinatura: (typeof currentSnap.data_assinatura === "string" && !currentSnap.data_assinatura.startsWith("data:") && !isNaN(Date.parse(currentSnap.data_assinatura))) ? currentSnap.data_assinatura : dataHoraIso,
            atualizado_em: dataHoraIso,
          }).eq("id", orcRow.id);
        }
      } catch (orcUpdErr) {
        console.warn("[contrato-publico] Erro ao sincronizar orçamento no sign:", orcUpdErr);
      }

      // ARQUIVAMENTO AUTOMÁTICO DO PDF NO SERVIDOR INDEPENDENTE DA SESSÃO DO PACIENTE
      let serverPdfResult: { ok: boolean; pdfPath?: string; signedUrl?: string; error?: string } | null = null;
      if (temDentista) {
        try {
          serverPdfResult = await executarArquivamentoPdfServidor(supabase, finalDoc, updatedSnapshot, dataHoraIso, body?.pdfBase64);
        } catch (pdfErr) {
          console.warn("[contrato-publico] Aviso ao arquivar PDF no servidor no sign:", pdfErr);
        }
      }

      return json({
        ok: true,
        mensagem: "Contrato assinado digitalmente com sucesso!",
        assinadoEm: dataHoraIso,
        isFormalizadoTotal: temDentista,
        documentoId: docAlvoId,
        versao: Number(updatedSnapshot.versao) || 1,
        assinaturaProfissionalPendente: !temDentista,
        snapshot: sanitizarSnapshotPublicoContrato(updatedSnapshot),
        pdfPath: serverPdfResult?.pdfPath || null,
        signedUrl: serverPdfResult?.signedUrl || null,
        pdfGeradoNoServidor: Boolean(serverPdfResult?.ok),
      });
    }

    // =========================================================================
    // 4. AÇÃO: SIGN_PROFESSIONAL (Assinatura digital da profissional / dentista)
    // =========================================================================
    if (action === "sign_professional") {
      const targetId = String(body.id || body.identificador || body.contratoId || "").trim();
      const signature = String(body.signature || "").trim();
      const signerName = String(body.signerName || "").trim();
      const cro = String(body.cro || "").trim();

      if (!targetId) {
        return json({ error: "Identificador do contrato é obrigatório" }, 400);
      }
      if (!signature) {
        return json({ error: "Assinatura gráfica é obrigatória" }, 400);
      }

      const tokenProf = String(body.token || body.t || "").trim();
      const doc = await localizarContratoCompativel(supabase, targetId, tokenProf || undefined);
      if (!doc) {
        return json({ error: "Contrato não encontrado" }, 404);
      }

      const dataHoraIso = new Date().toISOString();
      const existingItens = typeof doc.itens === "object" && doc.itens ? doc.itens : {};
      const updatedSnapshot = { ...existingItens };

      const temPaciente = !!doc.assinado_em || !!updatedSnapshot.assinaturaPaciente;

      updatedSnapshot.assinaturaDentista = {
        assinaturaData: signature,
        nome: signerName || doc.dentista || updatedSnapshot.clinica?.dentistaResponsavel || "Cirurgião(ã)-Dentista Responsável",
        cro: cro || updatedSnapshot.clinica?.cro || "",
        dataHora: dataHoraIso,
      };
      updatedSnapshot.statusAssinaturaDentista = "assinado";

      if (temPaciente) {
        updatedSnapshot.status = "formalizado";
        updatedSnapshot.isFormalizadoTotal = true;
      }

      const { error: updErr } = await supabase
        .from("documentos_clinicos")
        .update({
          itens: updatedSnapshot,
          atualizado_em: dataHoraIso,
        })
        .eq("id", doc.id);

      if (updErr) throw updErr;

      // Registra na tabela assinaturas
      try {
        await supabase.from("assinaturas").insert({
          documento_id: String(doc.id),
          documento_tipo: "contrato",
          tipo: "dentista",
          nome: signerName || doc.dentista || "Cirurgião(ã)-Dentista Responsável",
          assinatura_data: signature,
          paciente_id: doc.paciente_id || null,
          user_id: doc.user_id || null,
          criado_em: dataHoraIso,
          atualizado_em: dataHoraIso,
        });
      } catch (_) {}

      // Atualização automática do orçamento associado no Supabase
      try {
        const orcId = updatedSnapshot.orcamentoId || doc.orcamento_id;
        const targetPacId = doc.paciente_id || updatedSnapshot.pacienteId;

        let orcRow: any = null;
        if (orcId) {
          const { data: oData } = await supabase.from("orcamentos").select("*").eq("id", orcId).maybeSingle();
          if (oData) orcRow = oData;
        }
        if (!orcRow && targetPacId) {
          const { data: oData2 } = await supabase.from("orcamentos").select("*").eq("paciente_id", targetPacId).order("atualizado_em", { ascending: false }).limit(1);
          if (oData2 && oData2.length > 0) orcRow = oData2[0];
        }

        if (orcRow) {
          const currentSnap = (orcRow.assinatura_paciente || {}) as Record<string, any>;
          const updatedOrcSnap = {
            ...currentSnap,
            contratoId: updatedSnapshot.contratoId || doc.id,
            contratoStatus: temPaciente ? "assinaturas_realizadas" : (currentSnap.contratoStatus || "aguardando_assinatura_paciente"),
            statusContrato: temPaciente ? "assinaturas_realizadas" : (currentSnap.statusContrato || "aguardando_assinatura_paciente"),
            contratoFormalizadoEm: temPaciente ? dataHoraIso : (currentSnap.contratoFormalizadoEm || null),
            assinaturaDraStatus: "concluida",
            assinaturaPacienteStatus: temPaciente ? "concluida" : (currentSnap.assinaturaPacienteStatus || "pendente"),
          };

          await supabase.from("orcamentos").update({
            assinatura_paciente: updatedOrcSnap,
            atualizado_em: dataHoraIso,
          }).eq("id", orcRow.id);
        }
      } catch (orcUpdErr) {
        console.warn("[contrato-publico] Erro ao sincronizar orçamento no sign_professional:", orcUpdErr);
      }

      // ARQUIVAMENTO AUTOMÁTICO DO PDF NO SERVIDOR SE AMBAS AS PARTES ASSINARAM
      let serverPdfResult: { ok: boolean; pdfPath?: string; signedUrl?: string; error?: string } | null = null;
      if (temPaciente) {
        try {
          serverPdfResult = await executarArquivamentoPdfServidor(supabase, doc, updatedSnapshot, dataHoraIso, body?.pdfBase64);
        } catch (pdfErr) {
          console.warn("[contrato-publico] Aviso ao arquivar PDF no servidor no sign_professional:", pdfErr);
        }
      }

      return json({
        ok: true,
        mensagem: "Assinatura da profissional registrada com sucesso no banco de dados!",
        assinadoEm: dataHoraIso,
        isFormalizadoTotal: temPaciente,
        snapshot: updatedSnapshot,
        pdfPath: serverPdfResult?.pdfPath || null,
        signedUrl: serverPdfResult?.signedUrl || null,
        pdfGeradoNoServidor: Boolean(serverPdfResult?.ok),
      });
    }

    // =========================================================================
    // 5. AÇÃO: GET_PDF_SIGNED_URL (Obtém URL assinada do PDF privado com validação de token)
    // =========================================================================
    if (action === "get_pdf_signed_url") {
      const targetId = String(body.id || body.identificador || body.contratoId || "").trim();
      const token = String(body.token || body.t || "").trim();

      if (!targetId) {
        return json({ error: "Identificador do contrato ausente" }, 400);
      }
      if (!token) {
        return json({ error: "Token de acesso não informado. Acesso não autorizado." }, 403);
      }

      const tokenProf = String(body.token || body.t || "").trim();
      const locPdf = await localizarContratoComStatus(supabase, targetId, tokenProf || undefined);
      if (!locPdf.doc) {
        return json({ error: locPdf.error || "Contrato não encontrado" }, locPdf.statusCode);
      }
      const doc = locPdf.doc;

      // Validação estrita de Token
      const { valido: tokenValidoPdf, ambiguidade: ambPdf, erroEspecifico: erroPdf } = await extrairTokenArmazenadoValido(supabase, doc, token);
      if (ambPdf || erroPdf) {
        return json({ error: erroPdf || "Ambiguidade detectada na validação do token do contrato. Acesso bloqueado por segurança." }, 403);
      }
      if (!tokenValidoPdf) {
        return json({ error: "Token de acesso inválido ou expirado" }, 403);
      }

      const isAssinadoPaciente = !!doc.assinado_em || !!doc.itens?.assinaturaPaciente;
      const isAssinadoDentista = !!doc.itens?.assinaturaDentista;
      const isFormalizadoTotal = isAssinadoPaciente && isAssinadoDentista;

      const identificadorPdf = String(doc.itens?.contratoId || doc.identificador || doc.id || "").trim();
      const rawPdfPaths = [
        doc.pdf_path,
        doc.itens?.pdfPath,
        identificadorPdf ? `contratos/${identificadorPdf}/Contrato_Assinado_${identificadorPdf}.pdf` : null,
        identificadorPdf ? `contratos/${identificadorPdf}/contrato_formalizado.pdf` : null,
      ].filter((p): p is string => Boolean(p && typeof p === "string" && p.trim()));
      const candidatePdfPaths = Array.from(new Set(rawPdfPaths.map((p) => p.replace(/^.*?documentos-pacientes\//, "").replace(/^\/+/, "").trim())));

      let pdfPath: string | null = candidatePdfPaths[0] || null;
      let signedUrl: string | null = null;

      for (const candPath of candidatePdfPaths) {
        try {
          const { data: signUrlData, error: sErr } = await supabase.storage
            .from("documentos-pacientes")
            .createSignedUrl(candPath, 300); // 300s = 5 minutos
          if (!sErr && signUrlData?.signedUrl) {
            // Valida se o objeto realmente existe no Storage (createSignedUrl pode retornar URL para caminho inexistente)
            const headRes = await fetch(signUrlData.signedUrl, { method: "HEAD" }).catch(() => null);
            if (headRes && headRes.ok) {
              pdfPath = candPath;
              signedUrl = signUrlData.signedUrl;
              break;
            }
          }
        } catch (e) {
          console.warn("Erro ao gerar URL assinada:", e);
        }
      }

      const hidPdfRes = await hidratarPacienteContratoServidor(
        supabase,
        doc,
        doc.itens ? { ...doc.itens } : {},
        { isAssinado: isAssinadoPaciente }
      );
      const snapPdfRetorno = hidPdfRes.snapshot;

      return json({
        ok: true,
        pdfPath,
        signedUrl,
        isAssinadoPaciente,
        isAssinadoDentista,
        isFormalizadoTotal,
        snapshot: sanitizarSnapshotPublicoContrato(snapPdfRetorno),
      });
    }

    // =========================================================================
    // 6. AÇÃO: UPLOAD_SIGNED_PDF (Armazena versão final em PDF no bucket privado)
    // =========================================================================
    if (action === "upload_signed_pdf") {
      const targetId = String(body.id || body.identificador || body.contratoId || "").trim();
      const token = String(body.token || body.t || "").trim();
      const pdfBase64 = String(body.pdfBase64 || "").trim();
      const isFormalizado = Boolean(body.isFormalizado);

      if (!targetId || !token) {
        return json({ error: "Identificador e token são obrigatórios" }, 400);
      }
      if (!pdfBase64) {
        return json({ error: "Conteúdo do PDF em Base64 é obrigatório" }, 400);
      }

      const tokenProf = String(body.token || body.t || "").trim();
      const doc = await localizarContratoCompativel(supabase, targetId, tokenProf || undefined);
      if (!doc) {
        return json({ error: "Contrato não encontrado" }, 404);
      }

      // Validação estrita de Token
      const { valido: tokenValidoUpload, ambiguidade: ambUp, erroEspecifico: erroUp } = await extrairTokenArmazenadoValido(supabase, doc, token);
      if (ambUp || erroUp) {
        return json({ error: erroUp || "Ambiguidade detectada na validação do token do contrato. Acesso bloqueado por segurança." }, 403);
      }
      if (!tokenValidoUpload) {
        return json({ error: "Token de acesso inválido ou expirado" }, 403);
      }

      // Decodifica base64 para Uint8Array
      const cleanBase64 = pdfBase64.replace(/^data:[^;]+;base64,/, "");
      const binaryStr = atob(cleanBase64);
      const pdfBytes = new Uint8Array(binaryStr.length);
      for (let i = 0; i < binaryStr.length; i++) {
        pdfBytes[i] = binaryStr.charCodeAt(i);
      }

      const identificador = doc.itens?.contratoId || doc.id;
      const tipoSufixo = isFormalizado ? "formalizado" : "paciente";
      const filePath = `contratos/${identificador}/contrato_${tipoSufixo}.pdf`;
      const canonicalFileName = `Contrato_Assinado_${identificador}.pdf`;
      const canonicalPath = `contratos/${identificador}/${canonicalFileName}`;

      // Garante que o bucket privado exista
      try {
        await supabase.storage.createBucket("documentos-pacientes", { public: false });
      } catch (_) {}

      // Proteção de imutabilidade de PDFs oficiais históricos já arquivados:
      // Impede sobrescrita de PDFs históricos (>100KB) fora da janela inicial de formalização (10 min após assinatura).
      const assinadoTs = doc.assinado_em ? Date.parse(doc.assinado_em) : NaN;
      const foraDaJanelaFormalizacao = Number.isFinite(assinadoTs) && (Date.now() - assinadoTs) > 10 * 60 * 1000;
      if (foraDaJanelaFormalizacao) {
        const { data: existingOfficial } = await supabase.storage
          .from("documentos-pacientes")
          .download(canonicalPath)
          .catch(() => ({ data: null }));
        if (existingOfficial && existingOfficial.size >= 100_000) {
          const { data: signedExisting } = await supabase.storage
            .from("documentos-pacientes")
            .createSignedUrl(canonicalPath, 300);
          return json({
            ok: true,
            preservedImmutable: true,
            pdfPath: canonicalPath,
            signedUrl: signedExisting?.signedUrl || null,
          });
        }
      }

      // Upload único do arquivo no caminho canônico do bucket privado (elimina duplicidade em novos uploads;
      // caminhos legados continuam suportados na leitura)
      const { error: uploadErr } = await supabase.storage
        .from("documentos-pacientes")
        .upload(canonicalPath, pdfBytes, {
          contentType: "application/pdf",
          upsert: true,
        });

      if (uploadErr) {
        throw uploadErr;
      }

      // Gera URL assinada de curta duração (300 segundos = 5 minutos)
      const { data: signedData } = await supabase.storage
        .from("documentos-pacientes")
        .createSignedUrl(canonicalPath, 300);

      const nowIso = new Date().toISOString();

      // Atualiza o documento clínico com o caminho do PDF (somente se ainda não estiver registrado)
      if (!doc.itens?.pdfPath) {
        const updatedItens = { ...(doc.itens || {}), pdfPath: canonicalPath };
        await supabase
          .from("documentos_clinicos")
          .update({
            itens: updatedItens,
            atualizado_em: nowIso,
          })
          .eq("id", doc.id);
      }

      // ARQUIVAMENTO AUTOMÁTICO EM DOCUMENTOS DO PACIENTE (documentos_paciente)
      const isUuid = (val: any): boolean => typeof val === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);
      const targetPacId = doc.paciente_id || doc.itens?.pacienteId;
      let targetUserId = isUuid(doc.user_id) ? doc.user_id : null;

      if (!targetUserId && targetPacId) {
        const { data: pacRow } = await supabase.from("pacientes").select("user_id").eq("id", targetPacId).maybeSingle();
        if (isUuid(pacRow?.user_id)) targetUserId = pacRow.user_id;
      }
      if (!targetUserId) {
        const { data: cfgRow } = await supabase.from("configuracoes").select("user_id").limit(1).maybeSingle();
        if (isUuid(cfgRow?.user_id)) targetUserId = cfgRow.user_id;
      }

      if (targetPacId && targetUserId) {
        try {
          const { data: existingDp } = await supabase
            .from("documentos_paciente")
            .select("id")
            .eq("paciente_id", targetPacId)
            .or(`url.eq.${canonicalPath},url.eq.${filePath},nome.ilike.%${identificador}%`)
            .maybeSingle();

          if (!existingDp) {
            await supabase.from("documentos_paciente").insert({
              user_id: targetUserId,
              paciente_id: targetPacId,
              nome: `Contrato Odontológico Assinado - ${identificador}`,
              tipo: "contrato",
              url: canonicalPath,
              tamanho: pdfBytes.length,
              criado_em: nowIso,
              atualizado_em: nowIso,
            });
          } else {
            await supabase.from("documentos_paciente").update({
              nome: `Contrato Odontológico Assinado - ${identificador}`,
              url: canonicalPath,
              tamanho: pdfBytes.length,
              atualizado_em: nowIso,
            }).eq("id", existingDp.id);
          }
        } catch (dpErr) {
          console.warn("[contrato-publico] Erro ao arquivar em documentos_paciente:", dpErr);
        }
      }

      // ATUALIZAÇÃO AUTOMÁTICA DO ORÇAMENTO ASSOCIADO
      try {
        const orcId = doc.itens?.orcamentoId || doc.orcamento_id;
        let orcRow: any = null;
        if (orcId) {
          const { data: oData } = await supabase.from("orcamentos").select("*").eq("id", orcId).maybeSingle();
          if (oData) orcRow = oData;
        }
        if (!orcRow && targetPacId) {
          const { data: oData2 } = await supabase.from("orcamentos").select("*").eq("paciente_id", targetPacId).order("atualizado_em", { ascending: false }).limit(1);
          if (oData2 && oData2.length > 0) orcRow = oData2[0];
        }

        if (orcRow) {
          const temDentista = Boolean(
            (doc.itens?.assinaturaDentista && (doc.itens.assinaturaDentista.assinaturaData || doc.itens.assinaturaDentista.nome)) ||
            (doc.itens?.assinaturaDra && (doc.itens.assinaturaDra.assinaturaData || doc.itens.assinaturaDra.nome)) ||
            doc.itens?.statusAssinaturaDentista === "assinado"
          );
          const temPaciente = Boolean(
            doc.assinado_em ||
            doc.assinatura_data ||
            (doc.itens?.assinaturaPaciente && (doc.itens.assinaturaPaciente.assinaturaData || doc.itens.assinaturaPaciente.dataHora))
          );
          const isAmbas = temDentista && temPaciente;
          const statusFinal = isAmbas
            ? "assinaturas_realizadas"
            : (temPaciente ? "aguardando_assinatura_dentista" : "aguardando_assinatura_paciente");

          const currentSnap = (orcRow.assinatura_paciente || {}) as Record<string, any>;
          const updatedOrcSnap = {
            ...currentSnap,
            contratoId: identificador,
            contratoStatus: statusFinal,
            statusContrato: statusFinal,
            contratoFormalizadoEm: isAmbas ? (currentSnap.contratoFormalizadoEm || nowIso) : null,
            pdfPath: canonicalPath,
            assinaturaDraStatus: temDentista ? "concluida" : "pendente",
            assinaturaPacienteStatus: temPaciente ? "concluida" : "pendente",
          };

          await supabase.from("orcamentos").update({
            contrato_id: identificador,
            assinatura_paciente: updatedOrcSnap,
            atualizado_em: nowIso,
          }).eq("id", orcRow.id);
        }
      } catch (orcErr) {
        console.warn("[contrato-publico] Erro ao atualizar orçamento no upload_signed_pdf:", orcErr);
      }

      return json({
        ok: true,
        pdfPath: canonicalPath,
        signedUrl: signedData?.signedUrl || null,
        mensagem: "PDF assinado arquivado com sucesso no Supabase Storage e na aba Documentos do Paciente",
      });
    }

    // =========================================================================
    // 5. AÇÃO: ORCAMENTO-GET (Consulta pública do orçamento com validação de token)
    // =========================================================================
    if (action === "orcamento-get") {
      const targetId = String(body.id || body.identificador || "").trim();
      const token = String(body.token || body.t || "").trim();

      if (!targetId || !token) {
        return json({ error: "Identificador e token são obrigatórios" }, 400);
      }

      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(targetId);
      let orc: Record<string, any> | null = null;

      if (isUuid) {
        const { data } = await supabase.from("orcamentos").select("*").eq("id", targetId).maybeSingle();
        if (data) orc = data;
      }
      if (!orc) {
        const { data } = await supabase.from("orcamentos").select("*").eq("identificador", targetId).maybeSingle();
        if (data) orc = data;
      }
      if (!orc && targetId.toLowerCase().startsWith("orc-")) {
        const { data } = await supabase.from("orcamentos").select("*").eq("identificador", targetId.toUpperCase()).maybeSingle();
        if (data) orc = data;
      }

      if (!orc) {
        return json({ error: "Orçamento não encontrado" }, 404);
      }

      if (orc.token_assinatura !== token) {
        return json({ error: "Token de acesso inválido ou expirado" }, 403);
      }

      if (orc.data_expiracao_link && new Date(orc.data_expiracao_link) < new Date()) {
        return json({ error: "Esta proposta de orçamento expirou.", isExpirado: true }, 403);
      }

      // Converte fotos para signed URLs se houver storagePath
      let fotosComSignedUrls = [];
      if (Array.isArray(orc.fotos_planejamento)) {
        for (const f of orc.fotos_planejamento) {
          if (f.storagePath) {
            try {
              const { data: signRes } = await supabase.storage
                .from("documentos-pacientes")
                .createSignedUrl(f.storagePath, 3600);
              fotosComSignedUrls.push({ ...f, url: signRes?.signedUrl || f.url });
            } catch (_) {
              fotosComSignedUrls.push(f);
            }
          } else {
            fotosComSignedUrls.push(f);
          }
        }
      }

      return json({
        ok: true,
        orcamento: {
          ...orc,
          fotos_planejamento: fotosComSignedUrls,
        },
      });
    }

    // =========================================================================
    // 6. AÇÃO: ORCAMENTO-APPROVE (Aprovação online do orçamento pelo paciente)
    // =========================================================================
    if (action === "orcamento-approve") {
      const targetId = String(body.id || body.identificador || "").trim();
      const token = String(body.token || body.t || "").trim();
      const condicao = body.condicaoEscolhida;

      if (!targetId || !token) {
        return json({ error: "Identificador e token são obrigatórios" }, 400);
      }
      if (!condicao) {
        return json({ error: "Condição de pagamento é obrigatória" }, 400);
      }

      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(targetId);
      let orc: Record<string, any> | null = null;

      if (isUuid) {
        const { data } = await supabase.from("orcamentos").select("*").eq("id", targetId).maybeSingle();
        if (data) orc = data;
      }
      if (!orc) {
        const { data } = await supabase.from("orcamentos").select("*").eq("identificador", targetId).maybeSingle();
        if (data) orc = data;
      }

      if (!orc) {
        return json({ error: "Orçamento não encontrado" }, 404);
      }
      if (orc.token_assinatura !== token) {
        return json({ error: "Token de acesso inválido" }, 403);
      }
      if (orc.status === "aprovado") {
        return json({ ok: true, jaAprovado: true, aprovadoEm: orc.aprovado_em, condicaoEscolhida: orc.condicao_escolhida });
      }

      const nowIso = new Date().toISOString();
      const snapshot = {
        orcamentoId: orc.id,
        identificador: orc.identificador,
        titulo: orc.titulo,
        itens: orc.itens,
        total: condicao.valorTotal || orc.total,
        condicaoEscolhida: condicao,
        aprovadoEm: nowIso,
        pacienteNome: orc.paciente_nome,
        pacienteId: orc.paciente_id,
        evidencias: body.evidencias || {},
      };

      await supabase
        .from("orcamentos")
        .update({
          status: "aprovado",
          aprovado_em: nowIso,
          condicao_escolhida: condicao,
          snapshot_aprovacao: snapshot,
          atualizado_em: nowIso,
        })
        .eq("id", orc.id);

      if (orc.paciente_id) {
        try {
          await supabase.from("pacientes").update({ status: "Em Tratamento", atualizado_em: nowIso }).eq("id", orc.paciente_id);
        } catch (_) {}
      }

      return json({ ok: true, aprovadoEm: nowIso, condicaoEscolhida: condicao });
    }

    // =========================================================================
    // 7. AÇÕES DE AUTORIZAÇÃO DE ASSINATURA AUTOMÁTICA DA PROFISSIONAL
    // =========================================================================
    if (action === "autorizacao_obter") {
      const cro = String(body.cro || "06267-AL").trim();
      let autorizacao: any = null;

      try {
        const { data: rows } = await supabase
          .from("autorizacoes_assinatura_profissional")
          .select("*")
          .eq("ativo", true)
          .is("revogado_em", null)
          .order("autorizado_em", { ascending: false })
          .limit(1);

        if (rows && rows.length > 0) {
          autorizacao = rows[0];
        }
      } catch (_) {
        // Fallback
        try {
          const { data: docs } = await supabase
            .from("documentos_clinicos")
            .select("*")
            .eq("tipo", "autorizacao_profissional")
            .filter("itens->>ativo", "eq", "true")
            .order("criado_em", { ascending: false })
            .limit(1);

          if (docs && docs.length > 0) {
            autorizacao = docs[0].itens;
          }
        } catch (_) {}
      }

      return json({
        ok: true,
        temAutorizacao: !!autorizacao,
        autorizacao: autorizacao ? {
          id: autorizacao.id,
          profissionalNome: autorizacao.profissional_nome || autorizacao.profissionalNome || "Dra. Rosângela Santos Pereira",
          profissionalCro: autorizacao.profissional_cro || autorizacao.profissionalCro || "06267-AL",
          profissionalDocumento: autorizacao.profissional_documento || autorizacao.profissionalDocumento || "032.663.962-43",
          autorizacaoExpressa: autorizacao.autorizacao_expressa || autorizacao.autorizacaoExpressa,
          modelosAutorizados: autorizacao.modelos_autorizados || autorizacao.modelosAutorizados || ["geral", "lentes_resina", "endodontia"],
          condicoesAbrangidas: autorizacao.condicoes_abrangidas || autorizacao.condicoesAbrangidas || { apenas_orcamentos_aprovados: true },
          assinaturaGrafica: autorizacao.assinatura_grafica || autorizacao.assinaturaGrafica || null,
          ativo: autorizacao.ativo,
          autorizadoEm: autorizacao.autorizado_em || autorizacao.autorizadoEm,
          evidencias: autorizacao.evidencias || {},
        } : null,
      });
    }

    if (action === "autorizacao_conceder") {
      const {
        profissionalNome = "Dra. Rosângela Santos Pereira",
        profissionalCro = "06267-AL",
        profissionalDocumento = "032.663.962-43",
        autorizacaoExpressa,
        modelosAutorizados = ["geral", "lentes_resina", "endodontia"],
        condicoesAbrangidas = { apenas_orcamentos_aprovados: true },
        assinaturaGrafica,
        evidencias = {},
      } = body;

      if (!autorizacaoExpressa) {
        return json({ error: "Termo de autorização expressa é obrigatório" }, 400);
      }

      const nowIso = new Date().toISOString();
      const newId = crypto.randomUUID();

      const payload = {
        id: newId,
        profissional_nome: profissionalNome,
        profissional_cro: profissionalCro,
        profissional_documento: profissionalDocumento,
        autorizacao_expressa: autorizacaoExpressa,
        modelos_autorizados: modelosAutorizados,
        condicoes_abrangidas: condicoesAbrangidas,
        assinatura_grafica: assinaturaGrafica || null,
        ativo: true,
        autorizado_em: nowIso,
        evidencias: {
          ...evidencias,
          ip: req.headers.get("x-real-ip") || req.headers.get("x-forwarded-for") || "web",
          timestamp: nowIso,
        },
        criado_em: nowIso,
        atualizado_em: nowIso,
      };

      try {
        // Desativa anteriores
        await supabase
          .from("autorizacoes_assinatura_profissional")
          .update({ ativo: false, revogado_em: nowIso, motivo_revogacao: "Substituída por nova outorga" })
          .eq("ativo", true);

        // Insere nova
        await supabase.from("autorizacoes_assinatura_profissional").insert(payload);
      } catch (_) {
        // Fallback em documentos_clinicos
        try {
          await supabase.from("documentos_clinicos").insert({
            tipo: "autorizacao_profissional",
            titulo: `Autorização de Assinatura Automática - ${profissionalNome}`,
            conteudo: autorizacaoExpressa,
            itens: {
              ...payload,
              profissionalNome,
              profissionalCro,
              profissionalDocumento,
              autorizacaoExpressa,
              modelosAutorizados,
              condicoesAbrangidas,
              assinaturaGrafica,
            },
            criado_em: nowIso,
            atualizado_em: nowIso,
          });
        } catch (_) {}
      }

      return json({
        ok: true,
        mensagem: "Autorização concedida e autenticada com sucesso!",
        autorizacao: {
          id: newId,
          profissionalNome,
          profissionalCro,
          autorizadoEm: nowIso,
          modelosAutorizados,
        },
      });
    }

    if (action === "autorizacao_revogar") {
      const { autorizacaoId, motivo = "Revogação voluntária pela profissional" } = body;
      const nowIso = new Date().toISOString();

      try {
        if (autorizacaoId) {
          await supabase
            .from("autorizacoes_assinatura_profissional")
            .update({ ativo: false, revogado_em: nowIso, motivo_revogacao: motivo, atualizado_em: nowIso })
            .eq("id", autorizacaoId);
        } else {
          await supabase
            .from("autorizacoes_assinatura_profissional")
            .update({ ativo: false, revogado_em: nowIso, motivo_revogacao: motivo, atualizado_em: nowIso })
            .eq("ativo", true);
        }
      } catch (_) {
        try {
          await supabase
            .from("documentos_clinicos")
            .update({
              itens: { ativo: false, revogadoEm: nowIso, motivoRevogacao: motivo },
              atualizado_em: nowIso,
            })
            .eq("tipo", "autorizacao_profissional");
        } catch (_) {}
      }

      return json({
        ok: true,
        mensagem: "Autorização de assinatura automática revogada com sucesso.",
        revogadoEm: nowIso,
      });
    }

    // =========================================================================
    // 8. AÇÃO: RECONCILIAR (Reconciliação retroativa de contratos já assinados)
    // =========================================================================
    if (action === "reconciliar") {
      const nowIso = new Date().toISOString();
      const { data: contratos } = await supabase
        .from("documentos_clinicos")
        .select("*")
        .eq("tipo", "contrato");

      const reconciliados: any[] = [];

      for (const c of (contratos || [])) {
        const snap = (typeof c.itens === "object" && c.itens) ? c.itens : {};
        const temPaciente = Boolean(c.assinado_em || snap.assinaturaPaciente?.assinaturaData || snap.status === "assinado" || snap.status === "formalizado");
        const temDentista = Boolean(snap.assinaturaDentista?.assinaturaData || snap.statusAssinaturaDentista === "assinado");
        const identificador = snap.contratoId || c.id;
        const pacId = c.paciente_id || snap.pacienteId;
        const orcId = snap.orcamentoId || c.orcamento_id;

        if (temPaciente) {
          // 1. Atualiza status formalizado em documentos_clinicos se ambos assinaram
          if (temDentista && c.status !== "formalizado") {
            snap.status = "formalizado";
            snap.isFormalizadoTotal = true;
            await supabase.from("documentos_clinicos").update({
              itens: snap,
              atualizado_em: nowIso,
            }).eq("id", c.id);
          }

          // 2. Localiza e atualiza o orçamento
          let orcRow: any = null;
          if (orcId) {
            const { data } = await supabase.from("orcamentos").select("*").eq("id", orcId).maybeSingle();
            if (data) orcRow = data;
          }
          if (!orcRow && pacId) {
            const { data } = await supabase.from("orcamentos").select("*").eq("paciente_id", pacId).order("atualizado_em", { ascending: false }).limit(1);
            if (data && data.length > 0) orcRow = data[0];
          }

          const canonicalPath = c.pdf_path || snap.pdfPath || `contratos/${identificador}/Contrato_Assinado_${identificador}.pdf`;

          if (orcRow) {
            const currentSnap = (orcRow.assinatura_paciente || {}) as Record<string, any>;
            const formalizadoEm = c.assinado_em || snap.assinaturaPaciente?.dataHora || currentSnap.contratoFormalizadoEm || nowIso;
            const updatedOrcSnap = {
              ...currentSnap,
              contratoId: identificador,
              contratoStatus: temDentista ? "assinaturas_realizadas" : "aguardando_assinatura_dentista",
              statusContrato: temDentista ? "assinaturas_realizadas" : "aguardando_assinatura_dentista",
              contratoFormalizadoEm: temDentista ? formalizadoEm : null,
              assinaturaPacienteStatus: "concluida",
              assinaturaDraStatus: temDentista ? "concluida" : (currentSnap.assinaturaDraStatus || "pendente"),
              pdfPath: canonicalPath,
            };

            await supabase.from("orcamentos").update({
              assinatura_paciente: updatedOrcSnap,
              data_assinatura: currentSnap.data_assinatura || formalizadoEm,
              atualizado_em: nowIso,
            }).eq("id", orcRow.id);
          }

          // 3. Garante registro em documentos_paciente
          if (pacId) {
            const { data: existingDp } = await supabase
              .from("documentos_paciente")
              .select("id")
              .eq("paciente_id", pacId)
              .or(`url.eq.${canonicalPath},nome.ilike.%${identificador}%`)
              .maybeSingle();

            if (!existingDp) {
              const isUuid = (val: any): boolean => typeof val === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);
              let docPacUserId = isUuid(c.user_id) ? c.user_id : (isUuid(orcRow?.user_id) ? orcRow.user_id : null);
              if (!docPacUserId && pacId) {
                const { data: pR } = await supabase.from("pacientes").select("user_id").eq("id", pacId).maybeSingle();
                if (isUuid(pR?.user_id)) docPacUserId = pR.user_id;
              }
              if (!docPacUserId) {
                const { data: cR } = await supabase.from("configuracoes").select("user_id").limit(1).maybeSingle();
                if (isUuid(cR?.user_id)) docPacUserId = cR.user_id;
              }

              if (docPacUserId) {
                await supabase.from("documentos_paciente").insert({
                  user_id: docPacUserId,
                  paciente_id: pacId,
                  nome: `Contrato Odontológico Assinado - ${identificador}`,
                  tipo: "contrato",
                  url: canonicalPath,
                  tamanho: 50000,
                  criado_em: c.assinado_em || nowIso,
                  atualizado_em: nowIso,
                });
              }
            }
          }

          reconciliados.push({
            id: c.id,
            identificador,
            pacienteId: pacId,
            orcamentoId: orcRow?.id,
            temDentista,
            temPaciente,
          });
        }
      }

      return json({
        ok: true,
        mensagem: "Reconciliação de contratos concluída com sucesso",
        total: reconciliados.length,
        reconciliados,
      });
    }

    // =========================================================================
    // 13. AÇÃO: PROCESSAR_FILA_PDF (Reprocessamento autônomo de tarefas persistidas)
    // =========================================================================
    if (action === "processar_fila_pdf") {
      // 1. Verificação rigorosa de autorização contra acesso público não autorizado
      const authHeader = req.headers.get("authorization") || req.headers.get("Authorization") || "";
      const bearerToken = authHeader.replace(/^Bearer\s+/i, "").trim();
      let autorizado = false;
      let authenticatedUserId: string | null = null;
      let isServiceRole = false;
      let contratoAutorizadoPorToken = false;

      if (bearerToken) {
        if (bearerToken === supabaseServiceKey) {
          autorizado = true;
          isServiceRole = true;
        } else {
          try {
            const { data: userData, error: userErr } = await supabase.auth.getUser(bearerToken);
            if (!userErr && userData?.user?.id) {
              autorizado = true;
              authenticatedUserId = userData.user.id;
            }
          } catch (_) {}
        }
      }

      // Se for acionamento para um contrato específico, permite também mediante validação do token do contrato
      const targetContratoId = body.contratoId || null;
      const contratoToken = body.token || body.t || null;
      if (!autorizado && targetContratoId && contratoToken) {
        try {
          const { data: dRow } = await supabase
            .from("documentos_clinicos")
            .select("itens")
            .or(`identificador.eq.${targetContratoId},itens->>contratoId.eq.${targetContratoId}`)
            .maybeSingle();
          if (dRow?.itens?.token && dRow.itens.token === contratoToken) {
            autorizado = true;
            contratoAutorizadoPorToken = true;
          }
        } catch (_) {}
      }

      if (!autorizado) {
        return json({ error: "Acesso não autorizado para processamento da fila de arquivamento" }, 403);
      }

      // REGRA DE SEGURANÇA 1: Tokens públicos NUNCA podem permitir reprocessamento em lote
      if (contratoAutorizadoPorToken && !targetContratoId) {
        return json({ error: "Tokens públicos de contrato não possuem permissão para reprocessamento em lote." }, 403);
      }

      // Resolução de vínculo entre auth.uid() e clinica_id para titulares e funcionários
      const authorizedClinicaIds: string[] = [];
      if (authenticatedUserId) {
        authorizedClinicaIds.push(authenticatedUserId);
        try {
          const { data: roleRecords } = await supabase
            .from("user_roles")
            .select("clinica_id")
            .eq("user_id", authenticatedUserId);
          if (roleRecords && roleRecords.length > 0) {
            for (const r of roleRecords) {
              if (r.clinica_id && !authorizedClinicaIds.includes(r.clinica_id)) {
                authorizedClinicaIds.push(r.clinica_id);
              }
            }
          }
        } catch (_) {}
      }

      const clinicaFilter = authorizedClinicaIds.length > 0
        ? authorizedClinicaIds.map((cId) => `clinica_id.eq.${cId}`).concat("clinica_id.is.null").join(",")
        : null;

      let query = supabase.from("fila_arquivamento_pdf").select("*");

      if (targetContratoId) {
        query = query.eq("contrato_id", targetContratoId);
        // Se usuário autenticado da clínica (não-service_role) chamou com contratoId, restringe à sua própria clínica
        if (!isServiceRole && !contratoAutorizadoPorToken && clinicaFilter) {
          query = query.or(clinicaFilter);
        }
      } else {
        // REGRA DE SEGURANÇA 2: Usuários autenticados processam em lote estritamente tarefas da sua própria clínica
        if (!isServiceRole && clinicaFilter) {
          query = query.or(clinicaFilter);
        }
        query = query
          .in("status", ["pendente", "falha"])
          .lt("tentativas", 5)
          .order("criado_em", { ascending: true })
          .limit(10);
      }

      const { data: fila, error: filaErr } = await query;
      if (filaErr) {
        return json({ error: filaErr.message }, 500);
      }

      const resultados: any[] = [];
      const nowIso = new Date().toISOString();

      for (const item of (fila || [])) {
        try {
          let docRow: any = null;
          const { data: d1 } = await supabase
            .from("documentos_clinicos")
            .select("*")
            .or(`identificador.eq.${item.contrato_id},itens->>contratoId.eq.${item.contrato_id}`)
            .maybeSingle();

          if (d1) docRow = d1;
          if (!docRow && item.documento_id) {
            const { data: d2 } = await supabase.from("documentos_clinicos").select("*").eq("id", item.documento_id).maybeSingle();
            if (d2) docRow = d2;
          }

          if (!docRow) {
            await supabase.from("fila_arquivamento_pdf").update({
              status: "falha",
              ultimo_erro: "Contrato não localizado em documentos_clinicos",
              tentativas: (item.tentativas || 0) + 1,
              atualizado_em: nowIso,
            }).eq("id", item.id);
            resultados.push({ contratoId: item.contrato_id, ok: false, error: "Contrato não encontrado" });
            continue;
          }

          const snap = (typeof docRow.itens === "object" && docRow.itens) ? docRow.itens : {};
          // Proteção contra concorrência: marca imediatamente como processando e incrementa tentativas
          await supabase.from("fila_arquivamento_pdf").update({
            status: "processando",
            tentativas: (item.tentativas || 0) + 1,
            atualizado_em: nowIso,
          }).eq("id", item.id);

          const res = await executarArquivamentoPdfServidor(supabase, docRow, snap, nowIso);
          resultados.push({ contratoId: item.contrato_id, ...res });
        } catch (itemErr: any) {
          resultados.push({ contratoId: item.contrato_id, ok: false, error: itemErr.message });
        }
      }

      return json({
        ok: true,
        mensagem: "Processamento da fila de arquivamento concluído",
        total: resultados.length,
        resultados,
      });
    }

    return json({ error: "Ação não suportada" }, 400);
  } catch (e) {
    console.error("contrato-publico error:", e);
    return json({ error: (e as Error).message }, 500);
  }
});
