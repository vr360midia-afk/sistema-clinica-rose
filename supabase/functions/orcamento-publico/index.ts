
function formatarDataBr(isoStr?: string | null): string {
  if (!isoStr) return "";
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) return String(isoStr);
  const dia = String(d.getDate()).padStart(2, "0");
  const mes = String(d.getMonth() + 1).padStart(2, "0");
  const ano = d.getFullYear();
  return `${dia}/${mes}/${ano}`;
}

function somarMeses(baseIso: string | Date, qtdMeses: number, diaFixo = 10): string {
  const d = new Date(baseIso);
  d.setMonth(d.getMonth() + qtdMeses);
  d.setDate(diaFixo);
  return formatarDataBr(d.toISOString());
}


function validarChavePixServidor(chave?: string | null, tipo?: string): boolean {
  if (!chave || !String(chave).trim()) return false;
  const str = String(chave).trim();
  const apenasDig = str.replace(/\D/g, '');
  if (
    str === '12345678000190' ||
    str === '12.345.678/0001-90' ||
    apenasDig === '12345678000190' ||
    apenasDig === '00000000000' ||
    apenasDig === '11111111111' ||
    apenasDig === '00000000000000' ||
    /exemplo|teste|padrao|ficticio|consulta/i.test(str)
  ) {
    return false;
  }
  if (tipo === 'email' || str.includes('@')) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str.toLowerCase());
  }
  if (tipo === 'aleatoria' || /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str)) {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str);
  }
  if (tipo === 'cnpj' || apenasDig.length === 14) {
    return apenasDig.length === 14 && !/^(\d)\1{13}$/.test(apenasDig);
  }
  if (tipo === 'cpf' || apenasDig.length === 11) {
    return apenasDig.length === 11 && !/^(\d)\1{10}$/.test(apenasDig);
  }
  if (tipo === 'telefone' || (apenasDig.length >= 10 && apenasDig.length <= 13)) {
    return true;
  }
  return false;
}

function centenaPorExtensoServidor(n: number): string {
  const c = Math.floor(n / 100);
  const d = Math.floor((n % 100) / 10);
  const u = n % 10;
  if (n === 100) return 'cem';
  const cMap = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];
  const dMap = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
  const d10Map = ['dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
  const uMap = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove'];
  const res: string[] = [];
  if (c > 0) res.push(cMap[c]);
  if (d === 1) {
    res.push(d10Map[u]);
  } else {
    if (d > 1) res.push(dMap[d]);
    if (u > 0) res.push(uMap[u]);
  }
  return res.join(' e ');
}

function valorPorExtensoServidor(val: number): string {
  const v = Math.round(Number(val || 0) * 100) / 100;
  const inteiro = Math.floor(v);
  const centavos = Math.round((v - inteiro) * 100);
  if (inteiro === 0 && centavos === 0) return 'zero real';
  const partes: string[] = [];
  const milhoes = Math.floor(inteiro / 1000000);
  const milhares = Math.floor((inteiro % 1000000) / 1000);
  const unidadesResto = inteiro % 1000;
  if (milhoes > 0) partes.push(milhoes === 1 ? 'um milhão' : `${centenaPorExtensoServidor(milhoes)} milhões`);
  if (milhares > 0) partes.push(milhares === 1 ? 'mil' : `${centenaPorExtensoServidor(milhares)} mil`);
  if (unidadesResto > 0) partes.push(centenaPorExtensoServidor(unidadesResto));
  let textoReais = '';
  if (inteiro > 0) {
    if (partes.length === 1) textoReais = partes[0];
    else if (partes.length === 2) textoReais = partes.join(' e ');
    else textoReais = partes.slice(0, -1).join(', ') + ' e ' + partes[partes.length - 1];
    textoReais += (inteiro === 1 ? ' real' : ' reais');
  }
  let textoCentavos = '';
  if (centavos > 0) {
    textoCentavos = `${centenaPorExtensoServidor(centavos)} ${centavos === 1 ? 'centavo' : 'centavos'}`;
  }
  if (textoReais && textoCentavos) return `${textoReais} e ${textoCentavos}`;
  return textoReais || textoCentavos || 'zero real';
}

const CHAVES_INTERNAS_SERVIDOR = new Set([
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
]);

function sanitizarTextoPublicoServidor(texto?: string | null): string {
  if (!texto) return "";
  return String(texto)
    .replace(/\s*\[\s*taxa\s*:[^\]]*\]/gi, "")
    .replace(/\s*\(\s*taxa[^)]*\)/gi, "")
    .replace(/\s*-\s*taxa[^\n,;+\[\]]*/gi, "")
    .replace(/\s*\(\s*(?:PagBank|PagSeguro|InfinitePay|Infinite\s*Pay|Stone|Cielo|Rede|Getnet|SumUp|SafraPay|Moderninha|Ton|Mercado\s*Pago)\s*\)/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function sanitizarObjetoPublicoServidor<T>(input: T): T {
  if (input === null || input === undefined) return input;
  if (typeof input === "string") {
    return sanitizarTextoPublicoServidor(input) as unknown as T;
  }
  if (Array.isArray(input)) {
    return input.map((item) => sanitizarObjetoPublicoServidor(item)) as unknown as T;
  }
  if (typeof input === "object") {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(input as Record<string, any>)) {
      if (CHAVES_INTERNAS_SERVIDOR.has(k)) continue;
      out[k] = sanitizarObjetoPublicoServidor(v);
    }
    return out as T;
  }
  return input;
}

function sanitizarFormasPagamentoRawServidor(raw: any): any {
  if (!raw) return raw;
  if (typeof raw === "string") {
    const t = raw.trim();
    if (t.startsWith("{") || t.startsWith("[")) {
      try {
        const parsed = JSON.parse(t);
        return JSON.stringify(sanitizarObjetoPublicoServidor(parsed));
      } catch (_) { }
    }
    return sanitizarTextoPublicoServidor(raw);
  }
  return sanitizarObjetoPublicoServidor(raw);
}

function distribuirCentavosServidor(totalCentavos: number, qtd: number): number[] {
  const tot = Math.max(0, Math.round(totalCentavos));
  const q = Math.max(1, Math.round(qtd));
  const base = Math.floor(tot / q);
  const resto = tot - base * q;
  const res: number[] = [];
  for (let i = 0; i < q; i++) res.push(base + (i < resto ? 1 : 0));
  return res;
}

function gerarParcelasServidor(cond: any, total: number, dataIso = new Date().toISOString()): any[] {
  if (!cond) return [];

  // FONTE ÚNICA CANÔNICA V3: usa composição estruturada sem re-parsing de texto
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
        // Cartão SEMPRE agrupado em 1 única linha por transação (Req 10)
        const dist = distribuirCentavosServidor(valCent, qtd);
        const valPrim = (dist[0] / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
        linhas.push({
          numero: linhas.length + 1,
          descricao: qtd > 1 ? `${meioNome} — ${qtd}x de ${valPrim}` : meioNome,
          vencimento: f.meio === "cartao_debito" ? (f.dataPrevista ? formatarDataBr(f.dataPrevista) : "Débito à vista") : "Fatura do cartão",
          valor: Number((valCent / 100).toFixed(2)),
          metodo: meioNome,
          status: sitLabel,
          agrupado: true,
          meioCanonico: f.meio,
          situacaoCanonica: f.situacao,
          permiteQrCodePix: false,
          obrigacaoId: f.obrigacaoId,
        });
      } else if ((f.meio === "pix_parcelado" || f.meio === "boleto_parcelado") && Array.isArray(f.parcelas) && f.parcelas.length > 0) {
        for (const p of f.parcelas) {
          const vP = Number(((p.valorCentavos ?? Math.round((Number(p.valor) || 0) * 100)) / 100).toFixed(2));
          linhas.push({
            numero: linhas.length + 1,
            descricao: `${meioNome} — Parcela ${p.numero}/${p.totalParcelas || f.parcelas.length}`,
            vencimento: p.dataVencimento ? formatarDataBr(p.dataVencimento) : formatarDataBr(dataIso),
            valor: vP,
            metodo: meioNome,
            status: labelsSit[p.situacao] || sitLabel,
            meioCanonico: f.meio,
            situacaoCanonica: p.situacao || f.situacao,
            permiteQrCodePix: f.meio === "pix_parcelado" && p.situacao !== "recebido" && p.situacao !== "cancelado",
            obrigacaoId: p.obrigacaoId,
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
                ? (f.prazoCumprimento ? formatarDataBr(f.prazoCumprimento) : "Conforme acordo de parceria")
                : (f.dataPrevista ? formatarDataBr(f.dataPrevista) : formatarDataBr(dataIso)),
          valor: Number((valCent / 100).toFixed(2)),
          metodo: meioNome,
          status: sitLabel,
          meioCanonico: f.meio,
          situacaoCanonica: f.situacao,
          permiteQrCodePix: f.meio === "pix" && f.situacao !== "recebido" && f.situacao !== "cancelado",
          obrigacaoId: f.obrigacaoId,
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
    const venc = cond.dataEntrada ? formatarDataBr(cond.dataEntrada) : formatarDataBr(dataIso);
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
      const matchEnt = descTexto.match(/entrada[^\d\n\r]*?(?:de|:)?\s*(?:r\$)?\s*([\d.,]+)/i);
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
        vencimento: isCartaoEnt ? 'Fatura do Cartão' : (cond.dataEntrada ? formatarDataBr(cond.dataEntrada) : formatarDataBr(dataIso)),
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
      const venc = isCartaoSaldo ? 'Fatura do Cartão' : somarMeses(hoje, i + 1, diaPadrao);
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
        vencimento: cond.dataEntrada ? formatarDataBr(cond.dataEntrada) : formatarDataBr(dataIso),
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
      const venc = cond.dataPrimeiroVencimento && i === 0 ? formatarDataBr(cond.dataPrimeiroVencimento) : somarMeses(hoje, i + 1, diaPadrao);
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
        const venc = isCart ? 'Fatura do Cartão' : somarMeses(hoje, j + 1, diaPadrao);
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
      vencimento: formatarDataBr(dataIso),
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

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function resolverOriginPublico(req: Request): string {
  const reqOrigin = (req.headers.get("origin") || "").trim().replace(/\/+$/, "");
  if (
    reqOrigin &&
    /^https?:\/\/(localhost(:\d+)?|127\.0\.0\.1(:\d+)?|192\.168\.\d+\.\d+(:\d+)?|[a-z0-9.-]+\.pages\.dev|[a-z0-9.-]*lentesemresinamaceio\.com\.br)$/i.test(
      reqOrigin
    )
  ) {
    return reqOrigin;
  }
  return "https://app.lentesemresinamaceio.com.br";
}

function isUuidServidor(val?: string | null): boolean {
  return Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(val).trim()));
}

async function buscarContratoPorIdentificadorServidor(
  supabase: any,
  contratoId?: string | null,
  orcamentoId?: string | null
): Promise<any | null> {
  const cid = String(contratoId || "").trim();
  const oid = String(orcamentoId || "").trim();
  if (!cid && !oid) return null;
  const clauses: string[] = [];
  if (cid) {
    if (isUuidServidor(cid)) clauses.push(`id.eq.${cid}`);
    clauses.push(`identificador.eq.${cid}`);
    clauses.push(`identificador.eq.${cid.toUpperCase()}`);
    clauses.push(`identificador.eq.${cid.toLowerCase()}`);
    clauses.push(`itens->>contratoId.eq.${cid}`);
    clauses.push(`itens->>contratoId.eq.${cid.toUpperCase()}`);
  }
  if (oid) {
    clauses.push(`itens->>orcamentoId.eq.${oid}`);
  }
  if (clauses.length === 0) return null;
  const { data } = await supabase
    .from("documentos_clinicos")
    .select("*")
    .eq("tipo", "contrato")
    .or(clauses.join(","))
    .order("criado_em", { ascending: false })
    .limit(1);
  return Array.isArray(data) && data.length > 0 ? data[0] : null;
}

async function garantirObrigacoesFinanceirasAprovacaoServidor(params: {
  supabase: any;
  row: any;
  condicaoAprovada: any;
  parcelasGeradas: any[];
  contratoId: string;
  nowIso: string;
}) {
  const { supabase, row, condicaoAprovada, parcelasGeradas, contratoId, nowIso } = params;
  if (!row?.id || !row?.user_id) return;

  try {
    const hojeIso = nowIso.slice(0, 10);
    const { data: existentes } = await supabase
      .from("transacoes")
      .select("id, obrigacao_id, observacoes")
      .eq("orcamento_id", row.id);

    const obrExistentes = new Set<string>();
    for (const tx of existentes || []) {
      if (tx?.obrigacao_id) obrExistentes.add(String(tx.obrigacao_id));
      const m = String(tx?.observacoes || "").match(/\[obr:([^\]]+)\]/);
      if (m?.[1]) obrExistentes.add(m[1]);
    }

    const obrigacoes: Array<{
      obrigacaoId: string;
      descricao: string;
      valor: number;
      data: string;
      vencimento: string;
      metodo: string;
      status: string;
      categoria: string;
      categoriaFinanceira: string;
      parcelas: number;
      valorParcela: number;
      contaFinanceiraId?: string | null;
    }> = [];

    const propV3 = condicaoAprovada?.propostaV3;
    if (propV3 && Array.isArray(propV3.formas) && propV3.formas.length > 0) {
      for (const f of propV3.formas) {
        const valorForma = Number(f.valor ?? (Number(f.valorCentavos || 0) / 100));
        if (!(valorForma > 0)) continue;
        const meio = String(f.meio || "pix").toLowerCase();
        const sit = String(f.situacao || "").toLowerCase();
        const qtd = Math.max(1, Number(f.quantidadeParcelas || 1));

        if (meio === "cartao_credito" || meio === "cartao_debito") {
          const obrId = String(f.obrigacaoId || `obr_${f.id || "cartao"}`);
          const stTx = sit === "autorizado" && f.transacaoConfirmada ? "autorizado" : "pendente";
          obrigacoes.push({
            obrigacaoId: obrId,
            descricao: `${row.titulo || "Tratamento"} — ${meio === "cartao_debito" ? "Cartão de débito" : `Cartão de crédito (${qtd}x)`}`,
            valor: Number(valorForma.toFixed(2)),
            data: f.dataPrevista || hojeIso,
            vencimento: f.dataPrevista || hojeIso,
            metodo: meio,
            status: stTx,
            categoria: "tratamento",
            categoriaFinanceira: stTx === "autorizado" ? "cartao_autorizado" : "receber_paciente",
            parcelas: qtd,
            valorParcela: Number((valorForma / qtd).toFixed(2)),
          });
        } else if (meio === "financiamento_capim") {
          const obrId = String(f.obrigacaoId || `obr_${f.id || "capim"}`);
          obrigacoes.push({
            obrigacaoId: obrId,
            descricao: `${row.titulo || "Tratamento"} — Financiamento Capim (${qtd}x)`,
            valor: Number(valorForma.toFixed(2)),
            data: f.previsaoRepasse || f.dataPrevista || hojeIso,
            vencimento: f.previsaoRepasse || f.dataPrevista || hojeIso,
            metodo: "financiamento_capim",
            status: "aguardando_repasse",
            categoria: "financiamento",
            categoriaFinanceira: "receber_financeira",
            parcelas: qtd,
            valorParcela: Number((valorForma / qtd).toFixed(2)),
          });
        } else if (meio === "parceria") {
          const obrId = String(f.obrigacaoId || `obr_${f.id || "parceria"}`);
          obrigacoes.push({
            obrigacaoId: obrId,
            descricao: `${row.titulo || "Tratamento"} — Parceria${f.parceiroIdentificacao ? ` (${f.parceiroIdentificacao})` : ""}`,
            valor: Number(valorForma.toFixed(2)),
            data: f.prazoCumprimento || f.dataPrevista || hojeIso,
            vencimento: f.prazoCumprimento || f.dataPrevista || hojeIso,
            metodo: "parceria",
            status: "parceria",
            categoria: "parceria",
            categoriaFinanceira: "compensacao_parceria",
            parcelas: 1,
            valorParcela: Number(valorForma.toFixed(2)),
          });
        } else if ((meio === "pix_parcelado" || meio === "boleto_parcelado") && Array.isArray(f.parcelas) && f.parcelas.length > 0) {
          for (const p of f.parcelas) {
            const valP = Number(p.valor ?? (Number(p.valorCentavos || 0) / 100));
            if (!(valP > 0)) continue;
            const obrId = String(p.obrigacaoId || `obr_${f.id || meio}-p${p.numero}`);
            obrigacoes.push({
              obrigacaoId: obrId,
              descricao: `${row.titulo || "Tratamento"} — ${meio === "boleto_parcelado" ? "Boleto" : "PIX Parcelado"} (${p.numero}/${p.totalParcelas || qtd})`,
              valor: Number(valP.toFixed(2)),
              data: p.dataVencimento || f.dataPrevista || hojeIso,
              vencimento: p.dataVencimento || f.dataPrevista || hojeIso,
              metodo: meio,
              status: "pendente",
              categoria: "tratamento",
              categoriaFinanceira: "receber_paciente",
              parcelas: qtd,
              valorParcela: Number(valP.toFixed(2)),
            });
          }
        } else {
          const obrId = String(f.parcelas?.[0]?.obrigacaoId || f.obrigacaoId || `obr_${f.id || meio}-p1`);
          // REGRA ESTRITA (Seção 5): aprovação pública NUNCA confirma recebimento de dinheiro
          // automaticamente sem confirmação financeira explícita (`confirmadoFinanceiramente === true`).
          const confirmadoFin = Boolean(f.confirmadoFinanceiramente === true);
          const isRecebidoForma = confirmadoFin && sit === "recebido";
          const isParcialForma = confirmadoFin && sit === "recebido_parcialmente";
          const valRecForma = isParcialForma
            ? Number(((Number(f.valorRecebidoCentavos || 0)) / 100).toFixed(2))
            : isRecebidoForma
              ? Number(valorForma.toFixed(2))
              : 0;
          const contaFinId = f.contaFinanceiraId || null;

          if (isParcialForma && valRecForma > 0 && valRecForma < valorForma) {
            const saldoRest = Number((valorForma - valRecForma).toFixed(2));
            obrigacoes.push({
              obrigacaoId: `${obrId}_rec`,
              descricao: `${row.titulo || "Tratamento"} — ${meio === "dinheiro" ? "Dinheiro" : "PIX"} (Recebido parcialmente)`,
              valor: valRecForma,
              data: f.dataRecebimento || f.dataPrevista || hojeIso,
              vencimento: f.dataRecebimento || f.dataPrevista || hojeIso,
              metodo: meio,
              status: "pago",
              categoria: "tratamento",
              categoriaFinanceira: "recebido_efetivo",
              parcelas: 1,
              valorParcela: valRecForma,
              contaFinanceiraId: contaFinId,
            });
            obrigacoes.push({
              obrigacaoId: `${obrId}_saldo`,
              descricao: `${row.titulo || "Tratamento"} — ${meio === "dinheiro" ? "Dinheiro" : "PIX"} (Saldo restante)`,
              valor: saldoRest,
              data: f.dataPrevista || hojeIso,
              vencimento: f.dataPrevista || hojeIso,
              metodo: meio,
              status: "pendente",
              categoria: "tratamento",
              categoriaFinanceira: "receber_paciente",
              parcelas: 1,
              valorParcela: saldoRest,
              contaFinanceiraId: contaFinId,
            });
          } else {
            obrigacoes.push({
              obrigacaoId: obrId,
              descricao: `${row.titulo || "Tratamento"} — ${meio === "dinheiro" ? "Dinheiro" : "PIX"}${f.finalidade === "entrada" ? " (Entrada)" : ""}`,
              valor: Number(valorForma.toFixed(2)),
              data: isRecebidoForma ? (f.dataRecebimento || f.dataPrevista || hojeIso) : (f.dataPrevista || hojeIso),
              vencimento: f.dataPrevista || hojeIso,
              metodo: meio,
              status: isRecebidoForma ? "pago" : sit === "vencido" ? "vencido" : "pendente",
              categoria: "tratamento",
              categoriaFinanceira: isRecebidoForma ? "recebido_efetivo" : "receber_paciente",
              parcelas: 1,
              valorParcela: Number(valorForma.toFixed(2)),
              contaFinanceiraId: contaFinId,
            });
          }
        }
      }
    } else if (Array.isArray(parcelasGeradas) && parcelasGeradas.length > 0) {
      parcelasGeradas.forEach((p: any, idx: number) => {
        const val = Number(p.valor || 0);
        if (!(val > 0)) return;
        const obrId = String(p.obrigacaoId || `obr_aprov_${row.id.slice(0, 8)}_p${idx + 1}`);
        const met = String(p.meioCanonico || p.metodo || "pix").toLowerCase();
        const isCart = met.includes("cart");
        obrigacoes.push({
          obrigacaoId: obrId,
          descricao: `${row.titulo || "Tratamento"} — ${p.descricao || `Parcela ${idx + 1}`}`,
          valor: Number(val.toFixed(2)),
          data: hojeIso,
          vencimento: hojeIso,
          metodo: isCart ? "cartao_credito" : "pix",
          status: "pendente",
          categoria: "tratamento",
          categoriaFinanceira: "receber_paciente",
          parcelas: 1,
          valorParcela: Number(val.toFixed(2)),
        });
      });
    }

    for (const ob of obrigacoes) {
      if (obrExistentes.has(ob.obrigacaoId)) continue;
      const obsTag = `[obr:${ob.obrigacaoId}] [cat_fin:${ob.categoriaFinanceira}] [ctr:${contratoId}]`;
      const { error: txErr } = await supabase.from("transacoes").insert({
        user_id: row.user_id,
        tipo: "receita",
        descricao: ob.descricao,
        valor: ob.valor,
        categoria: ob.categoria,
        data: ob.data,
        vencimento: ob.vencimento,
        paciente_id: row.paciente_id || null,
        paciente_nome: row.paciente_nome || "Paciente",
        status: ob.status,
        metodo_pagamento: ob.metodo,
        observacoes: obsTag,
        orcamento_id: row.id,
        obrigacao_id: ob.obrigacaoId,
        categoria_financeira: ob.categoriaFinanceira,
        parcelas: ob.parcelas,
        valor_parcela: ob.valorParcela,
        ...(ob.contaFinanceiraId ? { conta_financeira_id: ob.contaFinanceiraId } : {}),
        conciliado: false,
      });
      if (!txErr) {
        obrExistentes.add(ob.obrigacaoId);
      }
    }
  } catch (finErr) {
    console.error("[orcamento-publico] Aviso ao sincronizar obrigações financeiras da aprovação:", finErr);
  }
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

/**
 * Normaliza qualquer código de identificação pública:
 * Remove espaços, converte maiúsculas, extrai código hexadecimal de 8 chars se houver prefixo CTR- ou ORC-
 */
function normalizarIdentificador(input?: string | null): {
  raw: string;
  upper: string;
  code8: string | null;
  isUuid: boolean;
  withOrc: string;
  withCtr: string;
} {
  const raw = String(input || "").trim();
  const upper = raw.toUpperCase();
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(raw);

  let code8: string | null = null;
  if (isUuid) {
    code8 = raw.slice(0, 8).toUpperCase();
  } else if (/^(ORC|CTR)-[0-9A-F]{8}$/i.test(raw)) {
    code8 = raw.slice(4, 12).toUpperCase();
  } else if (/^[0-9A-F]{8}$/i.test(raw)) {
    code8 = upper;
  }

  const withOrc = code8 ? `ORC-${code8}` : upper.startsWith("ORC-") ? upper : `ORC-${upper}`;
  const withCtr = code8 ? `CTR-${code8}` : upper.startsWith("CTR-") ? upper : `CTR-${upper}`;

  return { raw, upper, code8, isUuid, withOrc, withCtr };
}

function formatarEnderecoCompleto(input?: any): string {
  if (!input) return "";
  if (typeof input === "string") {
    const s = input.trim();
    if (!s || s.toLowerCase() === "não informado" || s.toLowerCase() === "nao informado") return "";
    if (s.startsWith("{") && s.endsWith("}")) {
      try {
        return formatarEnderecoCompleto(JSON.parse(s));
      } catch (_) { }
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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !supabaseServiceKey) {
      console.error("[orcamento-publico] Configuração do servidor incompleta (service_role ausente)");
      return json({ ok: false, error: "Erro de configuração do servidor backend", code: "INTERNAL_ERROR" }, 500);
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey);
    const body = await req.json().catch(() => ({}));
    const action = String(body.action || "").trim();

    if (!action) {
      return json({ ok: false, error: "Parâmetro 'action' é obrigatório", code: "INVALID_PARAM" }, 400);
    }

    // Helper: Localiza orçamento no Supabase de forma abrangente com service_role
    async function localizarOrcamento(targetId: string) {
      const norm = normalizarIdentificador(targetId);
      let row: any = null;

      // 1. Busca por UUID exato
      if (norm.isUuid) {
        const { data } = await supabase.from("orcamentos").select("*").eq("id", norm.raw).maybeSingle();
        if (data) row = data;
      }

      // 2. Busca por prefixo de 8 caracteres do UUID (ex: 3327cc94 -> id LIKE 3327cc94-%)
      if (!row && norm.code8) {
        const prefixLower = norm.code8.toLowerCase();
        const { data: rowsLike } = await supabase
          .from("orcamentos")
          .select("*")
          .ilike("id", `${prefixLower}-%`)
          .order("criado_em", { ascending: false })
          .limit(1);
        if (rowsLike && rowsLike.length > 0) row = rowsLike[0];
      }

      // 3. Busca por identificador na coluna identificador (se existir)
      if (!row) {
        try {
          const { data: rowsIdCol } = await supabase
            .from("orcamentos")
            .select("*")
            .or(`identificador.eq.${norm.upper},identificador.eq.${norm.withOrc},identificador.eq.${norm.withCtr}`)
            .order("criado_em", { ascending: false })
            .limit(1);
          if (rowsIdCol && rowsIdCol.length > 0) row = rowsIdCol[0];
        } catch (_) {
          // Coluna pode não existir no schema
        }
      }

      // 4. Busca por identificador dentro de assinatura_paciente (JSONB)
      if (!row) {
        try {
          const queries = [norm.upper, norm.withOrc, norm.withCtr];
          if (norm.code8) queries.push(norm.code8);

          for (const q of queries) {
            const { data: rowsJson } = await supabase
              .from("orcamentos")
              .select("*")
              .filter("assinatura_paciente->>identificador", "eq", q)
              .order("criado_em", { ascending: false })
              .limit(1);
            if (rowsJson && rowsJson.length > 0) {
              row = rowsJson[0];
              break;
            }
          }
        } catch (_) { }
      }

      return { row, norm };
    }

    // =========================================================================
    // 1. AÇÃO: GET — Recuperação pública com validação estrita de token e permissões
    // =========================================================================
    if (action === "get") {
      const targetId = String(body.identificador || body.id || body.orcamentoId || body.ctr || "").trim();
      const token = String(body.token || body.t || "").trim();

      if (!targetId || !token) {
        return json({
          ok: false,
          error: "Identificador e token de acesso são obrigatórios para consulta pública.",
          code: "INVALID_PARAM"
        }, 400);
      }

      const { row, norm } = await localizarOrcamento(targetId);

      // Fallback: busca por token direto caso identificador tenha variado
      let finalRow = row;
      if (!finalRow) {
        const { data: rowsByToken } = await supabase
          .from("orcamentos")
          .select("*")
          .eq("token_assinatura", token)
          .order("criado_em", { ascending: false })
          .limit(1);
        if (rowsByToken && rowsByToken.length > 0) {
          finalRow = rowsByToken[0];
        }
      }

      if (!finalRow) {
        console.warn(`[orcamento-publico] Orçamento não encontrado para ref: ${targetId}`);
        // Mensagem segura que não revela se o registro existe para visitantes não autorizados
        return json({
          ok: false,
          error: "Orçamento não encontrado. Verifique o link ou solicite um novo à clínica.",
          code: "NOT_FOUND"
        }, 404);
      }

      const snap = (finalRow.assinatura_paciente || {}) as Record<string, any>;
      const tokenSalvo = finalRow.token_assinatura || snap.token || snap.tokenAssinatura;

      // Validação estrita do token de acesso
      if (!tokenSalvo || tokenSalvo !== token) {
        console.warn(`[orcamento-publico] Token inválido para orçamento id=${finalRow.id}`);
        return json({
          ok: false,
          error: "Token de segurança inválido. Acesso não autorizado.",
          code: "INVALID_TOKEN"
        }, 403);
      }

      // Validação de expiração
      const expiraEm = finalRow.data_expiracao_link || snap.dataExpiracaoLink;
      if (expiraEm && new Date(expiraEm) < new Date()) {
        return json({
          ok: false,
          error: "Esta proposta de orçamento expirou. Solicite um novo link à clínica.",
          code: "EXPIRED_TOKEN",
          isExpirado: true
        }, 410);
      }

      // Dados complementares: Clínica
      let clinicaInfo: Record<string, any> = {
        nome: "Clínica Odontológica",
        logoUrl: null,
        telefone: null,
        email: null,
        dentistaResponsavel: null,
        cro: null,
        chavePix: null,
        favorecidoPix: null,
      };
      try {
        const { data: cfg } = await supabase.from("configuracoes").select("*").limit(1).maybeSingle();
        if (cfg) {
          const chaveCand = cfg.chave_pix || cfg.chavePix || null;
          const chaveOk = chaveCand && validarChavePixServidor(chaveCand, cfg.tipo_chave_pix || cfg.tipoChavePix);
          clinicaInfo = {
            nome: cfg.nome_clinica || "Clínica Odontológica",
            logoUrl: cfg.logo_url || null,
            telefone: cfg.telefone || cfg.whatsapp_numero || null,
            email: cfg.email || null,
            dentistaResponsavel: cfg.dentista_responsavel || null,
            cro: cfg.cro || null,
            chavePix: chaveOk ? chaveCand : null,
            favorecidoPix: cfg.favorecido_pix || cfg.favorecidoPix || cfg.nome_clinica || null,
          };
        }
      } catch (_) { }

      // Dados complementares: Paciente
      let pacienteNome = finalRow.paciente_nome || snap.pacienteNome || "Paciente";
      if (finalRow.paciente_id && (!finalRow.paciente_nome || finalRow.paciente_nome === "Paciente")) {
        try {
          const { data: pac } = await supabase.from("pacientes").select("nome").eq("id", finalRow.paciente_id).maybeSingle();
          if (pac?.nome) pacienteNome = pac.nome;
        } catch (_) { }
      }

      // Dados do Contrato (se já houver contrato gerado e orçamento estiver aprovado)
      let contratoLink: string | null = null;
      let contratoStatus: string | null = null;
      let contratoIdentificador: string | null = null;

      const effectiveContratoId = finalRow.contrato_id || snap.contratoId;
      const effectiveContratoToken = finalRow.contrato_token || snap.contratoToken;

      if (effectiveContratoId) {
        try {
          const docContrato = await buscarContratoPorIdentificadorServidor(supabase, effectiveContratoId, finalRow.id);

          if (docContrato) {
            const snapC = (docContrato.itens || {}) as any;
            contratoIdentificador = docContrato.identificador || snapC.contratoId || docContrato.id;
            contratoStatus = snapC.status || "pendente";
            const tokC = snapC.token || effectiveContratoToken;
            if (tokC) {
              const origin = resolverOriginPublico(req);
              contratoLink = `${origin}/contrato/${contratoIdentificador}?token=${encodeURIComponent(tokC)}`;
            }
          }
        } catch (_) { }
      }

      const identificadorOficial =
        snap.identificador ||
        finalRow.identificador ||
        (norm.code8 ? `ORC-${norm.code8}` : `ORC-${String(finalRow.id).slice(0, 8).toUpperCase()}`);

      const versaoAtual = Number(finalRow.versao || snap.versao || 1);
      const subtotal = (Array.isArray(finalRow.itens) ? finalRow.itens : []).reduce(
        (acc: number, i: any) => acc + (i?.bonus ? 0 : Number(i.valor || 0) * Number(i.quantidade || 1)),
        0
      );

      return json({
        ok: true,
        orcamento: {
          id: finalRow.id,
          identificador: identificadorOficial,
          titulo: finalRow.titulo || "Plano de Tratamento Odontológico",
          itens: Array.isArray(finalRow.itens) ? finalRow.itens : [],
          subtotal,
          desconto: Number(finalRow.desconto || 0),
          total: Number(finalRow.total || 0),
          status: finalRow.status || snap.status || "enviado",
          versao: versaoAtual,
          validade: finalRow.validade || null,
          observacoes: finalRow.observacoes || null,
          ocultarValorTotal: Boolean(finalRow.ocultar_valor_total ?? snap.ocultarValorTotal ?? false),
          formasPagamentoRaw: sanitizarFormasPagamentoRawServidor(finalRow.formas_pagamento),
          condicaoEscolhida: sanitizarObjetoPublicoServidor(finalRow.condicao_escolhida || snap.condicaoEscolhida || null),
          aprovadoEm: finalRow.aprovado_em || finalRow.data_assinatura || snap.aprovadoEm || null,
          solicitacoesAjuste: Array.isArray(finalRow.solicitacoes_ajuste) ? finalRow.solicitacoes_ajuste : (Array.isArray(snap.solicitacoesAjuste) ? snap.solicitacoesAjuste : []),
          historicoVersoes: Array.isArray(finalRow.historico_versoes) ? finalRow.historico_versoes : (Array.isArray(snap.historicoVersoes) ? snap.historicoVersoes : []),
          fotosPlanejamento: Array.isArray(finalRow.fotos_planejamento) ? finalRow.fotos_planejamento : (Array.isArray(snap.fotosPlanejamento) ? snap.fotosPlanejamento : []),
          pacienteId: finalRow.paciente_id || null,
          pacienteNome,
          contratoId: effectiveContratoId || null,
          contratoToken: effectiveContratoToken || null,
          contratoStatus,
          contratoIdentificador,
          contratoLink,
          clinica: clinicaInfo,
        },
      });
    }

    // =========================================================================
    // 2. AÇÃO: APPROVE — Registro de aprovação do paciente com bloqueio atômico
    //                    e geração automática do contrato com assinatura autorizada
    // =========================================================================
    if (action === "approve" || action === "aprovar") {
      const targetId = String(body.identificador || body.id || body.orcamentoId || "").trim();
      const token = String(body.token || body.t || "").trim();
      const condicaoClienteRaw = body.condicaoEscolhida || body.condicao;
      let condicaoEscolhida = condicaoClienteRaw;
      const versaoAprovada = body.versaoAprovada ? Number(body.versaoAprovada) : null;
      const evidencias = body.evidencias || {};

      if (!targetId || !token) {
        return json({ ok: false, error: "Identificador e token são obrigatórios", code: "INVALID_PARAM" }, 400);
      }
      if (!condicaoClienteRaw) {
        return json({ ok: false, error: "Condição de pagamento deve ser selecionada para aprovação.", code: "INVALID_PARAM" }, 400);
      }

      const { row, norm } = await localizarOrcamento(targetId);
      if (!row) {
        return json({ ok: false, error: "Orçamento não encontrado", code: "NOT_FOUND" }, 404);
      }

      const snap = (row.assinatura_paciente || {}) as Record<string, any>;
      const tokenSalvo = row.token_assinatura || snap.token || snap.tokenAssinatura;

      if (!tokenSalvo || tokenSalvo !== token) {
        return json({ ok: false, error: "Token de acesso inválido", code: "INVALID_TOKEN" }, 403);
      }

      const origin = resolverOriginPublico(req);
      const nowIso = new Date().toISOString();

      // 1. Se já está aprovado E já possui contrato persistido válido, retorna confirmação idempotente.
      //    Caso tenha ficado aprovado sem contrato por falha anterior, prossegue para recuperação idempotente segura!
      const jaEstavaAprovado = Boolean(row.status === "aprovado" || snap.status === "aprovado");
      if (jaEstavaAprovado) {
        const existingContratoId = row.contrato_id || snap.contratoId;
        const existingContratoToken = row.contrato_token || snap.contratoToken;
        let existingContratoStatus = "pendente";
        let existingDraStatus = "pendente";
        let existingContratoLink: string | null = null;
        let exDocFound: any = null;

        if (existingContratoId || row.id) {
          try {
            exDocFound = await buscarContratoPorIdentificadorServidor(supabase, existingContratoId, row.id);

            if (exDocFound) {
              const cSnap = (exDocFound.itens || {}) as any;
              const cIdReal = exDocFound.identificador || cSnap.contratoId || existingContratoId || exDocFound.id;
              existingContratoStatus = cSnap.status || "pendente";
              existingDraStatus = cSnap.statusAssinaturaDentista === "assinado" ? "concluida" : "pendente";
              const tok = cSnap.token || existingContratoToken;
              existingContratoLink = tok
                ? `${origin}/contrato/${cIdReal}?token=${encodeURIComponent(tok)}`
                : null;
              if (existingContratoLink) {
                return json({
                  ok: true,
                  jaAprovado: true,
                  id: row.id,
                  identificador: snap.identificador || row.identificador || targetId,
                  status: "aprovado",
                  aprovadoEm: row.aprovado_em || row.data_assinatura || snap.aprovadoEm,
                  condicaoEscolhida: sanitizarObjetoPublicoServidor(row.condicao_escolhida || snap.condicaoEscolhida),
                  contratoId: cIdReal,
                  contratoToken: tok,
                  contratoStatus: existingContratoStatus,
                  contratoLink: existingContratoLink,
                  contratoVerificado: true,
                  assinaturaDraStatus: existingDraStatus,
                });
              }
            }
          } catch (_) { }
        }
        // =========================================================================
        // V4.3.2 — PORTAS ESTRITAS DE RECUPERAÇÃO IDEMPOTENTE (SEÇÃO 9)
        // A recuperação de orçamento já aprovado sem contrato localizado NÃO pode
        // ser executada indiscriminadamente sobre registros históricos legados.
        // Exige todos os critérios obrigatórios; caso contrário retorna 409
        // HUMAN_REVIEW_REQUIRED para análise humana na Central de Integridade.
        // =========================================================================
        const motivosRevisaoHumana: string[] = [];

        // Porta 1: Proposta escolhida estruturada e válida
        const condSalva = row.condicao_escolhida || snap.condicaoEscolhida;
        const temPropostaValida = Boolean(
          condSalva &&
          typeof condSalva === "object" &&
          (condSalva.id || condSalva.propostaV3?.id) &&
          (Number(condSalva.valorTotal || condSalva.propostaV3?.valorFinal || 0) > 0 || Boolean(row.ocultar_valor_total))
        );
        if (!temPropostaValida) {
          motivosRevisaoHumana.push("Proposta escolhida estruturada ausente ou incompleta (possível registro histórico legado).");
        }

        // Porta 2: Evidência suficiente de aprovação formal
        const temEvidenciaAprovacao = Boolean(
          row.aprovado_em ||
          row.data_assinatura ||
          snap.aprovadoEm ||
          row.snapshot_aprovacao ||
          (temPropostaValida && Boolean(row.token_assinatura))
        );
        if (!temEvidenciaAprovacao) {
          motivosRevisaoHumana.push("Evidência insuficiente da aprovação do orçamento.");
        }

        // Porta 3: Identificação inequívoca do paciente no banco
        let pacienteConfirmado = false;
        if (row.paciente_id) {
          try {
            const { data: pacRow } = await supabase
              .from("pacientes")
              .select("id")
              .eq("id", row.paciente_id)
              .maybeSingle();
            pacienteConfirmado = Boolean(pacRow?.id);
          } catch (_) {
            pacienteConfirmado = false;
          }
        }
        if (!pacienteConfirmado) {
          motivosRevisaoHumana.push("Paciente não identificado de forma inequívoca na base cadastral.");
        }

        // Porta 4 & 6: Conflito documental — contrato_id já referenciado no orçamento porém ausente em documentos_clinicos
        // (ex.: caso histórico CTR-C35AD588) ou múltiplos documentos conflitantes
        if (existingContratoId && !exDocFound) {
          motivosRevisaoHumana.push(`Referência contratual ${existingContratoId} existe no orçamento, mas o documento não foi localizado em documentos_clinicos.`);
        }

        // Porta 5: Verificação de versões arquivadas no Storage (nunca sobrescrever ou recriar se houver PDF arquivado)
        if (existingContratoId) {
          try {
            const { data: storageList } = await supabase.storage
              .from("documentos-pacientes")
              .list(`contratos/${existingContratoId}`, { limit: 10 });
            if (Array.isArray(storageList) && storageList.length > 0) {
              motivosRevisaoHumana.push(`Arquivo(s) já localizado(s) no Storage para ${existingContratoId}; recuperação automática bloqueada para preservar versão arquivada.`);
            }
          } catch (_) { }
        }

        // Porta 7: Verificação de conflito/duplicidade nas obrigações financeiras já existentes
        try {
          const { data: txsExistentes } = await supabase
            .from("transacoes")
            .select("id, tipo, status, valor")
            .eq("orcamento_id", row.id)
            .neq("status", "cancelado");
          const recsExist = (txsExistentes || []).filter((t: any) => t.tipo === "receita");
          if (recsExist.length > 0) {
            const somaRecs = Number(recsExist.reduce((s: number, t: any) => s + Number(t.valor || 0), 0).toFixed(2));
            const totalEsperadoRec = Number((condSalva?.valorTotal ?? row.total ?? 0));
            if (totalEsperadoRec > 0 && somaRecs > totalEsperadoRec + 0.05) {
              motivosRevisaoHumana.push(`Obrigações financeiras existentes (R$ ${somaRecs.toFixed(2)}) excedem o valor contratado (R$ ${totalEsperadoRec.toFixed(2)}), indicando possível duplicidade prévia.`);
            }
          }
        } catch (_) { }

        if (motivosRevisaoHumana.length > 0) {
          return json({
            ok: false,
            code: "HUMAN_REVIEW_REQUIRED",
            error: "Recuperação automática bloqueada por segurança: este registro requer análise humana na Central de Integridade antes de emitir ou vincular contrato.",
            motivos: motivosRevisaoHumana,
            requerRevisaoHumana: true,
          }, 409);
        }

        // Somente quando todas as portas foram aprovadas, utiliza a condição aprovada salva no banco
        condicaoEscolhida = condSalva;
      }

      const versaoAtual = Number(row.versao || snap.versao || 1);

      if (versaoAprovada !== null && versaoAprovada !== versaoAtual) {
        return json({
          ok: false,
          error: `Este orçamento já possui uma proposta mais recente (v${versaoAtual}). Recarregue a página para analisar os novos valores.`,
          code: "OUTDATED_VERSION",
        }, 409);
      }

      // =========================================================================
      // VALIDAÇÃO FINANCEIRA ESTRITA NO BACKEND (BUG-004 — FONTE ÚNICA DO BANCO)
      // - NUNCA confia nos valores financeiros ou confirmações enviados pelo navegador!
      // - Carrega a proposta/condição EXCLUSIVAMENTE a partir de `row.formas_pagamento`
      //   persistido no banco de dados e bloqueia qualquer manipulação pelo cliente.
      // =========================================================================
      const ocultarValorTotalOrc = Boolean(row.ocultar_valor_total ?? snap.ocultarValorTotal ?? false);
      const subtotalCentavosOrc = (row.itens || []).reduce((acc: number, it: any) => {
        if (it?.bonus === true) return acc;
        const q = Math.max(1, Number(it?.quantidade) || 1);
        const unitCent = Math.round((Number(it?.valorUnitario ?? it?.valor ?? 0)) * 100);
        const totItem = typeof it?.valorTotal === "number" && it.valorTotal > 0 && unitCent === 0
          ? Math.round(it.valorTotal * 100)
          : unitCent * q;
        return acc + Math.max(0, totItem);
      }, 0);
      const descontoGeralCentavosOrc = Math.round((Number(row.desconto) || 0) * 100);
      if (descontoGeralCentavosOrc < 0 || (!ocultarValorTotalOrc && subtotalCentavosOrc > 0 && descontoGeralCentavosOrc > subtotalCentavosOrc)) {
        return json({
          ok: false,
          error: "Inconsistência financeira: desconto geral do orçamento inválido.",
          code: "FINANCIAL_INCONSISTENCY",
        }, 400);
      }
      const totalColunaCentavos = Math.round((Number(row.total) || 0) * 100);
      const valorFinalOrcamentoCentavos = ocultarValorTotalOrc
        ? totalColunaCentavos
        : Math.max(0, subtotalCentavosOrc > 0 ? subtotalCentavosOrc - descontoGeralCentavosOrc : totalColunaCentavos);

      // Carrega propostas/condições persistidas no banco como referência única autoritativa
      let parsedFormasBanco: any = null;
      if (typeof row.formas_pagamento === "string" && row.formas_pagamento.trim().startsWith("{")) {
        try {
          parsedFormasBanco = JSON.parse(row.formas_pagamento);
        } catch (_) {
          parsedFormasBanco = null;
        }
      } else if (row.formas_pagamento && typeof row.formas_pagamento === "object") {
        parsedFormasBanco = row.formas_pagamento;
      }

      const negV3Banco = parsedFormasBanco?.negociacaoV3?.schemaVersion === 3
        ? parsedFormasBanco.negociacaoV3
        : parsedFormasBanco?.schemaVersion === 3
          ? parsedFormasBanco
          : null;

      let propV3Aprov: any = null;
      const idCliente = String(condicaoClienteRaw?.id || condicaoClienteRaw?.propostaV3?.id || "").trim();
      const tituloCliente = String(condicaoClienteRaw?.titulo || condicaoClienteRaw?.propostaV3?.titulo || "").trim();

      if (negV3Banco && Array.isArray(negV3Banco.propostas) && negV3Banco.propostas.length > 0) {
        const normTit = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
        const idPropV3Cliente = String(condicaoClienteRaw?.propostaV3?.id || "").trim();
        // Resolve a proposta EXCLUSIVAMENTE no conjunto persistido no banco
        const encontrada =
          negV3Banco.propostas.find((p: any) => idCliente && String(p?.id || "") === idCliente) ||
          negV3Banco.propostas.find((p: any) => idPropV3Cliente && String(p?.id || "") === idPropV3Cliente) ||
          negV3Banco.propostas.find((p: any) => tituloCliente && normTit(String(p?.titulo || "")) === normTit(tituloCliente)) ||
          (negV3Banco.propostas.length === 1 && !idCliente ? negV3Banco.propostas[0] : null);

        if (!encontrada) {
          return json({
            ok: false,
            error: "Divergência financeira bloqueada: proposta selecionada não corresponde às condições oficiais persistidas no banco.",
            code: "FINANCIAL_INCONSISTENCY",
          }, 400);
        }

        // Detecta tentativa de manipulação pelo navegador (valores, desconto ou flag de confirmação)
        const propCliente = condicaoClienteRaw?.propostaV3;
        if (propCliente && typeof propCliente === "object") {
          const cliFinal = propCliente.valorFinalCentavos !== undefined ? Math.round(Number(propCliente.valorFinalCentavos)) : null;
          const cliBase = propCliente.valorBaseCentavos !== undefined ? Math.round(Number(propCliente.valorBaseCentavos)) : null;
          const cliDesc = propCliente.descontoCentavos !== undefined ? Math.round(Number(propCliente.descontoCentavos)) : null;
          const dbFinal = Math.round(Number(encontrada.valorFinalCentavos));
          const dbBase = Math.round(Number(encontrada.valorBaseCentavos));
          const dbDesc = Math.round(Number(encontrada.descontoCentavos ?? 0));
          if (
            (cliFinal !== null && cliFinal !== dbFinal) ||
            (cliBase !== null && cliBase !== dbBase) ||
            (cliDesc !== null && cliDesc !== dbDesc) ||
            (Boolean(propCliente.descontoElevadoConfirmado) && !Boolean(encontrada.descontoElevadoConfirmado))
          ) {
            return json({
              ok: false,
              error: "Divergência financeira bloqueada: os valores enviados pelo navegador divergem dos valores oficiais persistidos no banco.",
              code: "FINANCIAL_INCONSISTENCY",
            }, 400);
          }
        }
        if (typeof condicaoClienteRaw?.valorTotal === "number") {
          const cliTotalCent = Math.round(condicaoClienteRaw.valorTotal * 100);
          const dbFinalCent = Math.round(Number(encontrada.valorFinalCentavos));
          if (Math.abs(cliTotalCent - dbFinalCent) > 1) {
            return json({
              ok: false,
              error: "Divergência financeira bloqueada: valor total enviado pelo navegador diverge da proposta oficial no banco.",
              code: "FINANCIAL_INCONSISTENCY",
            }, 400);
          }
        }

        propV3Aprov = encontrada;
        const condCompativelBanco = Array.isArray(parsedFormasBanco?.condicoes)
          ? parsedFormasBanco.condicoes.find((c: any) => String(c?.id || "") === String(encontrada.id))
          : null;
        // Substitui integralmente `condicaoEscolhida` pelo objeto oficial vindo do BANCO
        condicaoEscolhida = {
          ...(condCompativelBanco || {}),
          id: encontrada.id,
          titulo: encontrada.titulo,
          valorTotal: Number((Math.round(Number(encontrada.valorFinalCentavos)) / 100).toFixed(2)),
          descontoValor: Number((Math.round(Number(encontrada.descontoCentavos || 0)) / 100).toFixed(2)),
          descricao: condCompativelBanco?.descricao || encontrada.titulo,
          propostaV3: encontrada,
          resumoContratual: condCompativelBanco?.resumoContratual || undefined,
          selecionada: true,
        };
      } else if (Array.isArray(parsedFormasBanco?.condicoes) && parsedFormasBanco.condicoes.length > 0) {
        // Legado v2: resolve contra `condicoes` persistidas no banco
        const condBanco =
          parsedFormasBanco.condicoes.find((c: any) => idCliente && String(c?.id || "") === idCliente) ||
          parsedFormasBanco.condicoes.find((c: any) => tituloCliente && String(c?.titulo || "").trim() === tituloCliente) ||
          (parsedFormasBanco.condicoes.length === 1 ? parsedFormasBanco.condicoes[0] : null);
        if (!condBanco) {
          return json({
            ok: false,
            error: "Divergência financeira bloqueada: condição selecionada não existe no orçamento salvo.",
            code: "FINANCIAL_INCONSISTENCY",
          }, 400);
        }
        if (typeof condicaoClienteRaw?.valorTotal === "number" && typeof condBanco.valorTotal === "number") {
          if (Math.abs(Math.round(condicaoClienteRaw.valorTotal * 100) - Math.round(condBanco.valorTotal * 100)) > 1) {
            return json({
              ok: false,
              error: "Divergência financeira bloqueada: valor enviado pelo navegador diverge do banco.",
              code: "FINANCIAL_INCONSISTENCY",
            }, 400);
          }
        }
        condicaoEscolhida = { ...condBanco, selecionada: true };
        propV3Aprov = condBanco.propostaV3 || null;
      } else {
        // Texto livre legado v1: usa valor persistido em row.total / row.desconto (nunca confia em valorTotal menor do navegador)
        const totalBancoCent = Math.round((Number(row.total) || 0) * 100);
        if (typeof condicaoClienteRaw?.valorTotal === "number" && totalBancoCent > 0) {
          if (Math.abs(Math.round(condicaoClienteRaw.valorTotal * 100) - totalBancoCent) > 1) {
            return json({
              ok: false,
              error: "Divergência financeira bloqueada: valor enviado pelo navegador diverge do total oficial do orçamento.",
              code: "FINANCIAL_INCONSISTENCY",
            }, 400);
          }
        }
        condicaoEscolhida = {
          ...condicaoClienteRaw,
          valorTotal: Number((totalBancoCent / 100).toFixed(2)),
          descontoValor: Number(row.desconto || 0),
          propostaV3: undefined,
        };
        propV3Aprov = null;
      }

      if (propV3Aprov && typeof propV3Aprov === "object") {
        const pBase = Math.round(Number(propV3Aprov.valorBaseCentavos));
        const pDesc = Math.round(Number(propV3Aprov.descontoCentavos ?? 0));
        const pAcr = Math.round(Number(propV3Aprov.acrescimoCentavos ?? 0));
        const pFinal = Math.round(Number(propV3Aprov.valorFinalCentavos));

        if (!Number.isFinite(pBase) || pBase < 0 || !Number.isFinite(pDesc) || pDesc < 0 || !Number.isFinite(pAcr) || pAcr < 0 || !Number.isFinite(pFinal) || pFinal <= 0) {
          return json({
            ok: false,
            error: "Inconsistência financeira: valores negativos ou zerados na proposta comercial.",
            code: "FINANCIAL_INCONSISTENCY",
          }, 400);
        }
        if (
          !ocultarValorTotalOrc &&
          valorFinalOrcamentoCentavos > 0 &&
          Math.abs(pBase - valorFinalOrcamentoCentavos) > 1 &&
          !(totalColunaCentavos > 0 && Math.abs(pBase - totalColunaCentavos) <= 1)
        ) {
          return json({
            ok: false,
            error: `Divergência financeira bloqueada: valor base da proposta (R$ ${(pBase / 100).toFixed(2)}) difere do valor final do orçamento (R$ ${(valorFinalOrcamentoCentavos / 100).toFixed(2)}).`,
            code: "FINANCIAL_INCONSISTENCY",
          }, 400);
        }
        if (pDesc > pBase) {
          return json({
            ok: false,
            error: "Inconsistência financeira: desconto da proposta excede o valor do orçamento.",
            code: "FINANCIAL_INCONSISTENCY",
          }, 400);
        }
        const pEsperado = Math.max(0, pBase - pDesc + pAcr);
        if (pFinal !== pEsperado) {
          return json({
            ok: false,
            error: `Divergência financeira bloqueada: valor final da proposta (R$ ${(pFinal / 100).toFixed(2)}) não corresponde à fórmula (base - desconto + acréscimo = R$ ${(pEsperado / 100).toFixed(2)}).`,
            code: "FINANCIAL_INCONSISTENCY",
          }, 400);
        }
        // Desconto elevado (>= 30%) exige confirmação explícita persistida no BANCO e válida para o valor exato
        if (pBase > 0 && pDesc * 100 >= pBase * 30) {
          const confSnapshotValida =
            Boolean(propV3Aprov.descontoElevadoConfirmado) &&
            (propV3Aprov.descontoElevadoValorOriginalCentavos == null || Math.round(Number(propV3Aprov.descontoElevadoValorOriginalCentavos)) === pBase) &&
            (propV3Aprov.descontoElevadoValorNegociadoCentavos == null || Math.round(Number(propV3Aprov.descontoElevadoValorNegociadoCentavos)) === pFinal);
          if (!confSnapshotValida) {
            return json({
              ok: false,
              error: `Desconto elevado de ${((pDesc / pBase) * 100).toFixed(1)}% exige confirmação válida da clínica registrada no backend antes da aprovação.`,
              code: "HIGH_DISCOUNT_UNCONFIRMED",
            }, 400);
          }
          // Verifica também a tabela de auditoria no backend (se houver registro para este orçamento/proposta, deve estar válido)
          try {
            const { data: confRows } = await supabase
              .from("orcamento_descontos_confirmacoes")
              .select("id, valido, valor_original_centavos, valor_negociado_centavos")
              .eq("orcamento_id", row.id)
              .eq("proposta_id", String(propV3Aprov.id || ""))
              .order("confirmado_em", { ascending: false })
              .limit(1);
            if (Array.isArray(confRows) && confRows.length > 0) {
              const confDb = confRows[0];
              if (!confDb.valido || Number(confDb.valor_original_centavos) !== pBase || Number(confDb.valor_negociado_centavos) !== pFinal) {
                return json({
                  ok: false,
                  error: "Desconto elevado sem registro de auditoria válido no backend para o valor negociado atual.",
                  code: "HIGH_DISCOUNT_UNCONFIRMED",
                }, 400);
              }
            }
          } catch (_) {
            // Se tabela ainda não existir em ambiente legado, mantém validação da snapshot do banco acima
          }
        }
        const formasV3 = Array.isArray(propV3Aprov.formas) ? propV3Aprov.formas : [];
        if (formasV3.length === 0) {
          return json({
            ok: false,
            error: "Inconsistência financeira: proposta sem formas de pagamento válidas.",
            code: "FINANCIAL_INCONSISTENCY",
          }, 400);
        }
        let somaFormasCent = 0;
        for (const f of formasV3) {
          const fc = Math.round(Number(f?.valorCentavos));
          if (!Number.isFinite(fc) || fc <= 0) {
            return json({
              ok: false,
              error: "Inconsistência financeira: forma de pagamento com valor inválido ou zerado.",
              code: "FINANCIAL_INCONSISTENCY",
            }, 400);
          }
          somaFormasCent += fc;
          if ((f.meio === "pix_parcelado" || f.meio === "boleto_parcelado") && Array.isArray(f.parcelas) && f.parcelas.length > 0) {
            const somaP = f.parcelas.reduce((acc: number, p: any) => acc + Math.round(Number(p?.valorCentavos ?? 0)), 0);
            if (somaP !== fc) {
              return json({
                ok: false,
                error: "Inconsistência financeira: soma das parcelas diverge do valor da forma de pagamento.",
                code: "FINANCIAL_INCONSISTENCY",
              }, 400);
            }
          }
        }
        if (somaFormasCent !== pFinal) {
          return json({
            ok: false,
            error: `Divergência financeira bloqueada: soma dos meios de pagamento (R$ ${(somaFormasCent / 100).toFixed(2)}) diverge do valor final da proposta (R$ ${(pFinal / 100).toFixed(2)}).`,
            code: "FINANCIAL_INCONSISTENCY",
          }, 400);
        }
      }

      const descontoFinal = propV3Aprov
        ? Number(((descontoGeralCentavosOrc + Math.round(Number(propV3Aprov.descontoCentavos || 0))) / 100).toFixed(2))
        : Number(condicaoEscolhida.descontoValor ?? condicaoEscolhida.valorDesconto ?? row.desconto ?? 0);
      const somaItensCalc = subtotalCentavosOrc / 100;
      const subtotalFinal = somaItensCalc > 0 ? somaItensCalc : Number(row.subtotal || 0);

      let totalFinal = propV3Aprov
        ? Number((Math.round(Number(propV3Aprov.valorFinalCentavos)) / 100).toFixed(2))
        : Number(condicaoEscolhida.valorTotal || row.total || 0);
      if (!propV3Aprov && descontoFinal > 0 && subtotalFinal > 0) {
        const totalEsperado = Math.max(0, subtotalFinal - descontoFinal);
        if (Math.abs(totalFinal - totalEsperado) > 0.05) {
          totalFinal = totalEsperado;
        }
      }
      if (!Number.isFinite(totalFinal) || totalFinal <= 0) {
        return json({
          ok: false,
          error: "Inconsistência financeira: valor final para aprovação deve ser maior que R$ 0,00.",
          code: "FINANCIAL_INCONSISTENCY",
        }, 400);
      }

      // Regra de integridade financeira (Seção 5): aprovação pública pelo paciente NUNCA confirma recebimento
      // efetivo de dinheiro sem evidência/confirmação financeira autorizada pela clínica.
      if (condicaoEscolhida?.propostaV3 && Array.isArray(condicaoEscolhida.propostaV3.formas)) {
        const formasNorm = condicaoEscolhida.propostaV3.formas.map((f: any) => {
          const sit = String(f?.situacao || "").toLowerCase();
          if ((sit === "recebido" || sit === "parcialmente_recebido") && f?.confirmadoFinanceiramente !== true) {
            return {
              ...f,
              situacao: "a_vencer",
              valorRecebido: 0,
              valorRecebidoCentavos: 0,
              dataRecebimento: null,
              parcelas: Array.isArray(f.parcelas)
                ? f.parcelas.map((p: any) =>
                    String(p?.situacao || "").toLowerCase() === "recebido" && p?.confirmadoFinanceiramente !== true
                      ? { ...p, situacao: "a_vencer", valorRecebido: 0, valorRecebidoCentavos: 0, dataRecebimento: null }
                      : p
                  )
                : f.parcelas,
            };
          }
          return f;
        });
        condicaoEscolhida = {
          ...condicaoEscolhida,
          propostaV3: {
            ...condicaoEscolhida.propostaV3,
            formas: formasNorm,
          },
        };
      }

      // 2. Busca dados contratuais complementares do paciente EXCLUSIVAMENTE por UUID confiável com checagem de mesma clínica (LGPD)
      // NUNCA vincula paciente por nome!
      let pacienteDados: any = { id: row.paciente_id, nome: row.paciente_nome || snap.pacienteNome || "Paciente" };
      const COLUNAS_PACIENTE_CONTRATO = "id, user_id, nome, cpf, rg, telefone, email, endereco, data_nascimento, idade, profissao, estado_civil";
      const isPacUuidOrc = Boolean(row.paciente_id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(row.paciente_id)));
      if (isPacUuidOrc) {
        try {
          const { data: pRow } = await supabase.from("pacientes").select(COLUNAS_PACIENTE_CONTRATO).eq("id", row.paciente_id).maybeSingle();
          if (pRow && (!row.user_id || !pRow.user_id || String(row.user_id) === String(pRow.user_id))) {
            pacienteDados = { ...pacienteDados, ...pRow };
          }
        } catch (_) { }
      }

      let clinicaDados: any = {
        nome: "Duracenski Odontologia",
        dentistaResponsavel: "Dra. Rosângela Santos Pereira",
        cro: "CRO-AL 06267",
        cnpj: "",
        documento: "",
        endereco: "",
        telefone: "",
        email: "",
        chavePix: "",
        tipoChavePix: "cnpj",
        favorecidoPix: "Duracenski Odontologia",
        bancoPix: "",
        instrucoesPix: "Pague via QR Code ou Copia e Cola no app do seu banco",
      };
      try {
        const { data: cRow } = await supabase.from("configuracoes").select("*").limit(1).maybeSingle();
        if (cRow) {
          clinicaDados = {
            ...clinicaDados,
            nome: cRow.nome_clinica || cRow.nomeClinica || clinicaDados.nome,
            dentistaResponsavel: cRow.dentista_responsavel || cRow.dentistaResponsavel || clinicaDados.dentistaResponsavel,
            cro: cRow.cro || cRow.cro_responsavel || clinicaDados.cro,
            cnpj: cRow.cnpj || clinicaDados.cnpj,
            documento: cRow.cnpj || cRow.cpf || clinicaDados.documento,
            endereco: cRow.endereco || clinicaDados.endereco,
            telefone: cRow.telefone || cRow.whatsapp_numero || clinicaDados.telefone,
            email: cRow.email || clinicaDados.email,
            chavePix: cRow.chave_pix || cRow.chavePix || clinicaDados.chavePix,
            favorecidoPix: cRow.favorecido_pix || cRow.favorecidoPix || clinicaDados.favorecidoPix,
            bancoPix: cRow.banco_pix || cRow.bancoPix || clinicaDados.bancoPix,
            tipoChavePix: cRow.tipo_chave_pix || cRow.tipoChavePix || clinicaDados.tipoChavePix,
          };
        }
      } catch (_) { }

      // Se a chave PIX obtida for fictícia ou inválida, anula para impedir cobranças indevidas
      if (clinicaDados.chavePix && !validarChavePixServidor(clinicaDados.chavePix, clinicaDados.tipoChavePix)) {
        clinicaDados.chavePix = "";
      }

      // 3. Avalia autorização prévia da profissional (Dra. Rosângela Santos Pereira — CRO 06267-AL)
      let autorizacaoAtiva: any = null;
      try {
        const { data: authRows } = await supabase
          .from("autorizacoes_assinatura_profissional")
          .select("*")
          .eq("ativo", true)
          .is("revogado_em", null)
          .order("autorizado_em", { ascending: false })
          .limit(1);

        if (authRows && authRows.length > 0) {
          autorizacaoAtiva = authRows[0];
        }
      } catch (_) {
        try {
          const { data: authDoc } = await supabase
            .from("documentos_clinicos")
            .select("*")
            .eq("tipo", "autorizacao_profissional")
            .filter("itens->>ativo", "eq", "true")
            .order("criado_em", { ascending: false })
            .limit(1);

          if (authDoc && authDoc.length > 0) {
            autorizacaoAtiva = authDoc[0].itens;
          }
        } catch (_) { }
      }

      // 4. Geração do Contrato correspondente vinculado (COM IDEMPOTÊNCIA ESTRITA E RESISTÊNCIA A CONCORRÊNCIA - GARANTIA 2)
      // Se o orçamento já possui contrato_id persistido ou se já existe contrato vinculado a este orçamento,
      // preserva a identidade do contrato existente em vez de gerar um novo código aleatório e duplicata.
      const codeDeterministic = norm.code8 || String(row.id).replace(/[^a-zA-Z0-9]/g, "").slice(0, 8).toUpperCase();
      let contratoId = (row.contrato_id || snap.contratoId || ("CTR-" + codeDeterministic)).trim().toUpperCase();
      let contratoToken = (row.contrato_token || snap.contratoToken || snap.token || "").trim();
      let contratoExistente: any = null;

      try {
        const { data: exDocs } = await supabase
          .from("documentos_clinicos")
          .select("*")
          .eq("tipo", "contrato")
          .or("identificador.eq." + contratoId + ",identificador.eq." + contratoId.toLowerCase() + ",itens->>contratoId.eq." + contratoId + ",itens->>orcamentoId.eq." + row.id)
          .order("criado_em", { ascending: false })
          .limit(1);
        if (exDocs && exDocs.length > 0) {
          contratoExistente = exDocs[0];
          contratoId = contratoExistente.identificador || contratoExistente.itens?.contratoId || contratoId;
          contratoToken = contratoExistente.itens?.token || contratoExistente.itens?.contratoToken || contratoToken;
        }
      } catch (_) { }

      // TRAVA DE CONCORRÊNCIA ATÔMICA (GARANTIA 2):
      // Se nenhum contrato existe ainda, tenta marcar atomicamente o orçamento para aprovação.
      // Em caso de requisições simultâneas concorrentes, apenas UMA conclui com sucesso a transição.
      if (!contratoExistente && !jaEstavaAprovado) {
        const { data: winRow } = await supabase
          .from("orcamentos")
          .update({
            status: "aprovado",
            atualizado_em: nowIso,
          })
          .eq("id", row.id)
          .neq("status", "aprovado")
          .select("*");

        if (!winRow || winRow.length === 0) {
          // Outro processo simultâneo já assumiu a aprovação deste orçamento (ex.: duplo clique).
          // Faz polling seguro até 5 tentativas para retornar exatamente o contrato gerado, sem duplicar.
          for (let tentativa = 0; tentativa < 5; tentativa++) {
            await new Promise((r) => setTimeout(r, 400));
            try {
              const docWin = await buscarContratoPorIdentificadorServidor(supabase, contratoId, row.id);
              if (docWin) {
                const cIdWin = docWin.identificador || docWin.itens?.contratoId || contratoId;
                const tokWin = docWin.itens?.token || docWin.itens?.contratoToken || contratoToken;
                if (tokWin) {
                  return json({
                    ok: true,
                    jaAprovado: true,
                    id: row.id,
                    status: "aprovado",
                    aprovadoEm: nowIso,
                    condicaoEscolhida: sanitizarObjetoPublicoServidor(condicaoEscolhida),
                    contratoId: cIdWin,
                    contratoToken: tokWin,
                    contratoStatus: docWin.itens?.status || "pendente",
                    contratoLink: origin + "/contrato/" + cIdWin + "?token=" + encodeURIComponent(tokWin),
                    contratoVerificado: true,
                    assinaturaDraStatus: docWin.itens?.statusAssinaturaDentista === "assinado" ? "concluida" : "pendente",
                    message: "Orçamento aprovado simultaneamente com sucesso e idempotência garantida.",
                  });
                }
              }
            } catch (_) { }
          }
          return json({
            ok: false,
            code: "CONTRACT_PREPARING",
            error: "Estamos preparando seu contrato. Aguarde alguns instantes e tente novamente.",
          }, 409);
        }
      }

      if (!contratoToken || contratoToken.length < 16) {
        const rawTokenBytes = new Uint8Array(24);
        crypto.getRandomValues(rawTokenBytes);
        contratoToken = Array.from(rawTokenBytes, (b) => b.toString(16).padStart(2, "0")).join("");
      }
      const contratoLink = origin + "/contrato/" + contratoId + "?token=" + contratoToken;

      let statusContrato = "pendente";
      let statusAssinaturaDentista = "pendente";
      let assinaturaDentistaObj: any = null;
      let assinaturaDraStatus = "pendente";

      const isCroValido = autorizacaoAtiva && (
        autorizacaoAtiva.profissional_cro === "06267-AL" ||
        autorizacaoAtiva.profissionalCro === "06267-AL" ||
        String(autorizacaoAtiva.profissional_cro || autorizacaoAtiva.profissionalCro || "").replace(/[^0-9]/g, "") === "06267"
      );

      if (autorizacaoAtiva && isCroValido && autorizacaoAtiva.ativo !== false && !autorizacaoAtiva.revogado_em) {
        statusContrato = "aguardando_assinatura_paciente";
        statusAssinaturaDentista = "assinado";
        assinaturaDraStatus = "concluida";

        assinaturaDentistaObj = {
          nome: autorizacaoAtiva.profissional_nome || autorizacaoAtiva.profissionalNome || clinicaDados.dentistaResponsavel,
          cro: autorizacaoAtiva.profissional_cro || autorizacaoAtiva.profissionalCro || clinicaDados.cro,
          documento: autorizacaoAtiva.profissional_documento || autorizacaoAtiva.profissionalDocumento || clinicaDados.documento,
          dataHora: nowIso,
          metodo: "assinatura_automatica_autorizada",
          autorizacaoId: autorizacaoAtiva.id,
          autorizadoEm: autorizacaoAtiva.autorizado_em || autorizacaoAtiva.autorizadoEm,
          autorizacaoExpressa: autorizacaoAtiva.autorizacao_expressa || autorizacaoAtiva.autorizacaoExpressa,
          assinaturaData: autorizacaoAtiva.assinatura_grafica || autorizacaoAtiva.assinaturaGrafica || "",
          versaoContrato: "1.0",
        };
      }

/**
 * Recalcula no servidor (em centavos exatos) o resumo contratual a partir das formas
 * financeiras confiáveis já normalizadas (bloqueando autodeclaração de pagamento pelo paciente).
 */
function recalcularResumoContratualServidor(
  condicao: any,
  totalFinal: number,
  parcelasGeradas: any[]
): Record<string, any> {
  const totalContratadoCentavos = Math.round(Number(totalFinal || 0) * 100);
  let valorAutorizadoCartaoCentavos = 0;
  let valorLiquidadoCartaoCentavos = 0;
  let valorAguardandoCartaoCentavos = 0;
  let valorFinanciamentoExternoCentavos = 0;
  let valorRepasseCapimRecebidoCentavos = 0;
  let valorParceriaCentavos = 0;
  let valorRecebidoEfetivoCentavos = 0;
  let saldoDiretoClinicaCentavos = 0;
  let valorAReceberOperadorasCentavos = 0;
  let valorAReceberFinanceirasCentavos = 0;

  const formas = Array.isArray(condicao?.propostaV3?.formas) ? condicao.propostaV3.formas : [];

  if (formas.length > 0) {
    for (const f of formas) {
      const fc = Math.round(Number(f?.valorCentavos ?? Math.round(Number(f?.valor || 0) * 100)));
      if (!Number.isFinite(fc) || fc <= 0) continue;
      const meio = String(f?.meio || "").toLowerCase();
      const sit = String(f?.situacao || "").toLowerCase();
      const conf = f?.confirmadoFinanceiramente === true;

      if (meio === "cartao_credito" || meio === "cartao_debito") {
        if (sit === "autorizado" && conf) {
          valorAutorizadoCartaoCentavos += fc;
          valorAReceberOperadorasCentavos += fc;
        } else if (sit === "liquidado_operadora" && conf) {
          valorLiquidadoCartaoCentavos += fc;
          valorRecebidoEfetivoCentavos += fc;
        } else {
          valorAguardandoCartaoCentavos += fc;
        }
      } else if (meio === "financiamento_capim") {
        if (sit !== "recusado") valorFinanciamentoExternoCentavos += fc;
        if (sit === "repasse_recebido" && conf) {
          const rep = Math.round(Number(f?.repasseRecebidoCentavos || fc));
          valorRepasseCapimRecebidoCentavos += rep;
          valorRecebidoEfetivoCentavos += rep;
        } else if (sit === "aprovado" || sit === "formalizado") {
          valorAReceberFinanceirasCentavos += fc;
        }
      } else if (meio === "parceria") {
        valorParceriaCentavos += fc;
      } else {
        const parcs = Array.isArray(f?.parcelas) && f.parcelas.length > 0 ? f.parcelas : null;
        if (parcs) {
          for (const p of parcs) {
            const pc = Math.round(Number(p?.valorCentavos ?? Math.round(Number(p?.valor || 0) * 100)));
            if (!Number.isFinite(pc) || pc <= 0) continue;
            const psit = String(p?.situacao || "").toLowerCase();
            if (psit === "cancelado") continue;
            const pConf = p?.confirmadoFinanceiramente === true || conf;
            if (psit === "recebido" && pConf) {
              valorRecebidoEfetivoCentavos += pc;
            } else if ((psit === "recebido_parcialmente" || psit === "parcialmente_recebido") && pConf) {
              const rec = Math.max(0, Math.min(pc, Math.round(Number(p?.valorRecebidoCentavos || 0))));
              valorRecebidoEfetivoCentavos += rec;
              saldoDiretoClinicaCentavos += pc - rec;
            } else {
              saldoDiretoClinicaCentavos += pc;
            }
          }
        } else {
          if (sit === "recebido" && conf) {
            valorRecebidoEfetivoCentavos += fc;
          } else if ((sit === "recebido_parcialmente" || sit === "parcialmente_recebido") && conf) {
            const rec = Math.max(0, Math.min(fc, Math.round(Number(f?.valorRecebidoCentavos || 0))));
            valorRecebidoEfetivoCentavos += rec;
            saldoDiretoClinicaCentavos += fc - rec;
          } else {
            saldoDiretoClinicaCentavos += fc;
          }
        }
      }
    }
  } else {
    for (const p of parcelasGeradas || []) {
      const pc = Math.round(Number(p?.valor || 0) * 100);
      if (pc <= 0) continue;
      const met = String(p?.metodo || "").toLowerCase();
      const st = String(p?.status || "").toLowerCase();
      if (/cart[aã]o/.test(met)) {
        if (st === "autorizado") {
          valorAutorizadoCartaoCentavos += pc;
          valorAReceberOperadorasCentavos += pc;
        } else if (st === "quitada") {
          valorLiquidadoCartaoCentavos += pc;
          valorRecebidoEfetivoCentavos += pc;
        } else {
          valorAguardandoCartaoCentavos += pc;
        }
      } else if (met.includes("parceria")) {
        valorParceriaCentavos += pc;
      } else if (met.includes("capim")) {
        valorFinanciamentoExternoCentavos += pc;
      } else if (st === "quitada" && p?.confirmadoFinanceiramente === true) {
        valorRecebidoEfetivoCentavos += pc;
      } else {
        saldoDiretoClinicaCentavos += pc;
      }
    }
  }

  const c2r = (c: number) => Number((c / 100).toFixed(2));
  const anterior = condicao?.resumoContratual && typeof condicao.resumoContratual === "object"
    ? condicao.resumoContratual
    : {};

  // Normaliza rótulos de blocos/cronograma para não exibir "Recebido" em autodeclaração não confirmada
  const blocosNormalizados = Array.isArray(anterior.blocos)
    ? anterior.blocos.map((b: any) =>
        valorRecebidoEfetivoCentavos === 0 && /recebid|quitad/i.test(String(b?.situacaoLabel || ""))
          ? { ...b, situacaoLabel: "A vencer (aguardando confirmação)" }
          : b
      )
    : [];
  const cronogramaNormalizado = Array.isArray(anterior.cronograma)
    ? anterior.cronograma.map((c: any) =>
        valorRecebidoEfetivoCentavos === 0 && /recebid|quitad/i.test(String(c?.situacaoLabel || ""))
          ? { ...c, situacaoLabel: "A vencer" }
          : c
      )
    : [];

  return {
    ...anterior,
    blocos: blocosNormalizados,
    cronograma: cronogramaNormalizado,
    totalContratadoCentavos,
    totalContratado: c2r(totalContratadoCentavos),
    valorAutorizadoCartaoCentavos,
    valorAutorizadoCartao: c2r(valorAutorizadoCartaoCentavos),
    valorLiquidadoCartaoCentavos,
    valorLiquidadoCartao: c2r(valorLiquidadoCartaoCentavos),
    valorAguardandoCartaoCentavos,
    valorAguardandoCartao: c2r(valorAguardandoCartaoCentavos),
    valorFinanciamentoExternoCentavos,
    valorFinanciamentoExterno: c2r(valorFinanciamentoExternoCentavos),
    valorRepasseCapimRecebidoCentavos,
    valorRepasseCapimRecebido: c2r(valorRepasseCapimRecebidoCentavos),
    valorParceriaCentavos,
    valorParceria: c2r(valorParceriaCentavos),
    valorRecebidoEfetivoCentavos,
    valorRecebidoEfetivo: c2r(valorRecebidoEfetivoCentavos),
    saldoDiretoClinicaCentavos,
    saldoDiretoClinica: c2r(saldoDiretoClinicaCentavos),
    valorAReceberOperadorasCentavos,
    valorAReceberOperadoras: c2r(valorAReceberOperadorasCentavos),
    valorAReceberFinanceirasCentavos,
    valorAReceberFinanceiras: c2r(valorAReceberFinanceirasCentavos),
    recalculadoNoServidor: true,
  };
}

      // Snapshot contratual imutável com UNICAMENTE a condição de pagamento aprovada
      const snapshotContrato = {
        contratoId,
        token: contratoToken,
        orcamentoId: row.id,
        pacienteId: row.paciente_id || null,
        pacienteNome: pacienteDados.nome,
        versao: "1.0",
        status: statusContrato,
        statusAssinaturaDentista,
        statusAssinaturaPaciente: "pendente",
        isFormalizadoTotal: false,
        emitidoEm: nowIso,
        assinaturaDentista: assinaturaDentistaObj,
        assinaturaPaciente: null,
        financeiro: (() => {
          const condicaoPublica = sanitizarObjetoPublicoServidor(condicaoEscolhida);
          const parcelasGeradas = gerarParcelasServidor(condicaoPublica, totalFinal, nowIso);
          const resumoServidor = recalcularResumoContratualServidor(condicaoPublica, totalFinal, parcelasGeradas);
          return {
            total: totalFinal,
            valorTotal: totalFinal,
            subtotal: subtotalFinal,
            desconto: descontoFinal,
            valorDesconto: descontoFinal,
            totalExtenso: valorPorExtensoServidor(totalFinal),
            condicaoEscolhida: { ...condicaoPublica, resumoContratual: resumoServidor },
            propostaV3: condicaoPublica?.propostaV3 || undefined,
            resumoContratual: resumoServidor,
            formaPagamento: sanitizarTextoPublicoServidor(condicaoPublica.descricao || condicaoPublica.titulo || "Conforme aprovado"),
            detalhes: sanitizarTextoPublicoServidor(condicaoPublica.descricao),
            parcelas: parcelasGeradas,
            quantidadeParcelas: parcelasGeradas.length,
            valorParcela: parcelasGeradas[0]?.valor || totalFinal,
          };
        })(),
        orcamento: {
          id: row.id,
          titulo: row.titulo || "Plano de Tratamento",
          subtotal: subtotalFinal,
          desconto: descontoFinal,
          total: totalFinal,
          itens: (row.itens || []).map((it: any) => {
            const q = Number(it.quantidade) || 1;
            const vu = Number(it.valorUnitario ?? it.valor ?? (it.valorTotal ? it.valorTotal / q : 0));
            const vt = Number(it.valorTotal ?? (vu * q));
            return {
              ...it,
              quantidade: q,
              valor: vu,
              valorUnitario: vu,
              valorTotal: vt,
            };
          }),
          formasPagamento: sanitizarTextoPublicoServidor(condicaoEscolhida.titulo || condicaoEscolhida.descricao || ""),
        },
        paciente: (() => {
          const formatarDocOrc = (v?: string | null) => {
            if (!v) return null;
            const d = String(v).replace(/\D/g, "").slice(0, 14);
            if (!d) return null;
            if (d.length <= 11) return d.replace(/^(\d{3})(\d)/, "$1.$2").replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3").replace(/\.(\d{3})(\d{1,2})$/, ".$1-$2");
            return d.replace(/^(\d{2})(\d)/, "$1.$2").replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3").replace(/\.(\d{3})(\d)/, ".$1/$2").replace(/(\d{4})(\d{1,2})$/, "$1-$2");
          };
          const formatarTelOrc = (v?: string | null) => {
            if (!v) return null;
            const d = String(v).replace(/\D/g, "");
            if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
            if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
            return String(v).trim() || null;
          };
          const formatarDataNascOrc = (v?: string | null) => {
            if (!v) return null;
            const s = String(v).trim();
            const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
            return m ? `${m[3]}/${m[2]}/${m[1]}` : s;
          };
          const respRaw = snap?.responsavelLegal || snap?.paciente?.responsavelLegal || null;
          const responsavelLegal = respRaw && typeof respRaw === "object" && String(respRaw.nome || "").trim()
            ? {
                nome: String(respRaw.nome).trim(),
                ...(respRaw.cpf ? { cpf: formatarDocOrc(respRaw.cpf) || String(respRaw.cpf).trim() } : {}),
                ...(respRaw.rg ? { rg: String(respRaw.rg).trim() } : {}),
                ...(respRaw.vinculo ? { vinculo: String(respRaw.vinculo).trim() } : {}),
              }
            : undefined;
          return {
            id: pacienteDados.id || row.paciente_id || null,
            nome: pacienteDados.nome,
            cpf: formatarDocOrc(pacienteDados.cpf),
            rg: pacienteDados.rg ? String(pacienteDados.rg).trim() : null,
            email: pacienteDados.email ? String(pacienteDados.email).trim() : null,
            telefone: formatarTelOrc(pacienteDados.telefone),
            endereco: formatarEnderecoCompleto(pacienteDados) || (pacienteDados.endereco ? String(pacienteDados.endereco).trim() : null),
            dataNascimento: formatarDataNascOrc(pacienteDados.data_nascimento || pacienteDados.dataNascimento),
            idade: pacienteDados.idade ? `${pacienteDados.idade} anos` : null,
            profissao: pacienteDados.profissao ? String(pacienteDados.profissao).trim() : null,
            estadoCivil: pacienteDados.estado_civil || pacienteDados.estadoCivil || null,
            ...(responsavelLegal ? { responsavelLegal } : {}),
          };
        })(),
        clinica: clinicaDados,
      };

      // 5. Persiste o contrato em documentos_clinicos (COM VERIFICAÇÃO REAL DE GRAVAÇÃO E LEITURA)
      let contratoPersistidoDoc: any = contratoExistente || null;
      try {
        if (contratoExistente?.id) {
          const isJaAssinadoPac = Boolean(contratoExistente.assinado_em || contratoExistente.itens?.assinaturaPaciente?.assinaturaData);
          if (!isJaAssinadoPac) {
            const { data: updDoc, error: updDocErr } = await supabase
              .from("documentos_clinicos")
              .update({
                user_id: contratoExistente.user_id || row.user_id || null,
                paciente_id: row.paciente_id || null,
                paciente_nome: pacienteDados.nome,
                titulo: "Contrato Odontológico - " + pacienteDados.nome + " (" + contratoId + ")",
                itens: snapshotContrato,
                dentista: clinicaDados.dentistaResponsavel,
                atualizado_em: nowIso,
              })
              .eq("id", contratoExistente.id)
              .select("id, identificador, itens")
              .single();
            if (updDocErr) throw updDocErr;
            contratoPersistidoDoc = updDoc;
          }
        } else {
          const { data: insDoc, error: insDocErr } = await supabase
            .from("documentos_clinicos")
            .insert({
              user_id: row.user_id || null,
              identificador: contratoId,
              paciente_id: row.paciente_id || null,
              paciente_nome: pacienteDados.nome,
              tipo: "contrato",
              titulo: "Contrato Odontológico - " + pacienteDados.nome + " (" + contratoId + ")",
              conteudo: "",
              itens: snapshotContrato,
              dentista: clinicaDados.dentistaResponsavel,
              criado_em: nowIso,
              atualizado_em: nowIso,
            })
            .select("id, identificador, itens")
            .single();
          if (insDocErr) throw insDocErr;
          contratoPersistidoDoc = insDoc;
        }

        // Confirmação de leitura pós-gravação: garante que o contrato está consultável publicamente antes de aprovar
        const verificadoDoc = await buscarContratoPorIdentificadorServidor(supabase, contratoId, row.id);
        if (!verificadoDoc || !(verificadoDoc.itens?.token || contratoToken)) {
          throw new Error("Contrato gravado não pôde ser confirmado na leitura de verificação.");
        }
        contratoPersistidoDoc = verificadoDoc;

        if (assinaturaDentistaObj) {
          try {
            await supabase.from("assinaturas").insert({
              documento_id: contratoId,
              documento_tipo: "contrato",
              tipo: "dentista",
              nome: assinaturaDentistaObj.nome,
              assinatura_data: assinaturaDentistaObj.assinaturaData || "RUBRICA_DIGITAL_AUTORIZADA",
              paciente_id: row.paciente_id || null,
              user_id: row.user_id || null,
              evidencias: {
                autorizacaoId: assinaturaDentistaObj.autorizacaoId,
                autorizadoEm: assinaturaDentistaObj.autorizadoEm,
                metodo: "assinatura_automatica_autorizada",
                cro: assinaturaDentistaObj.cro,
                aplicadaEm: nowIso,
              },
              criado_em: nowIso,
              atualizado_em: nowIso,
            });
          } catch (_) { }
        }
      } catch (cErr: any) {
        console.error("[orcamento-publico] ERRO CRÍTICO ao persistir/confirmar contrato:", cErr);
        // Reverte trava de aprovação para permitir recuperação segura sem duplicar
        if (!contratoExistente && !jaEstavaAprovado) {
          try {
            await supabase.from("orcamentos").update({
              status: row.status || "enviado",
              atualizado_em: nowIso,
            }).eq("id", row.id);
          } catch (_) { }
        }
        return json({
          ok: false,
          code: "CONTRACT_PERSISTENCE_FAILED",
          error: "Não foi possível preparar o contrato neste momento. Tente novamente em alguns instantes.",
        }, 500);
      }

      // 6. Atualiza o orçamento com a aprovação e vincula o contrato
      // Preserva as propostas não aprovadas no histórico (Item 6 — Múltiplas Propostas)
      let formasPagamentoAtualizadas = row.formas_pagamento;
      try {
        const rawFp = typeof row.formas_pagamento === "string"
          ? JSON.parse(row.formas_pagamento)
          : row.formas_pagamento;
        if (rawFp && typeof rawFp === "object") {
          const idAprovada = String(condicaoEscolhida?.id || "").trim();
          const cloned = JSON.parse(JSON.stringify(rawFp));
          if (cloned.negociacaoV3 && Array.isArray(cloned.negociacaoV3.propostas)) {
            const aprovadaV3 = cloned.negociacaoV3.propostas.find((p: any) => p.id === idAprovada) || cloned.negociacaoV3.propostas[0];
            const historicoV3 = cloned.negociacaoV3.propostas
              .filter((p: any) => p.id !== aprovadaV3?.id)
              .map((p: any) => ({ ...p, aprovada: false }));
            if (aprovadaV3) {
              cloned.negociacaoV3.propostaAprovadaId = aprovadaV3.id;
              cloned.negociacaoV3.propostaPadraoId = aprovadaV3.id;
              cloned.negociacaoV3.propostas = [{ ...aprovadaV3, aprovada: true, padrao: true, aprovadaEm: nowIso }];
              cloned.negociacaoV3.historicoPropostas = [
                ...(Array.isArray(cloned.negociacaoV3.historicoPropostas) ? cloned.negociacaoV3.historicoPropostas : []),
                ...historicoV3,
              ];
            }
          }
          if (Array.isArray(cloned.condicoes)) {
            const outras = cloned.condicoes.filter((c: any) => c.id !== idAprovada);
            cloned.condicoes = [{ ...condicaoEscolhida, selecionada: true, aprovada: true }];
            cloned.condicaoAtivaId = idAprovada || condicaoEscolhida?.id;
            cloned.historicoPropostas = [
              ...(Array.isArray(cloned.historicoPropostas) ? cloned.historicoPropostas : []),
              ...outras,
            ];
          }
          formasPagamentoAtualizadas = JSON.stringify(cloned);
        }
      } catch (_) { }

      const condicaoEscolhidaPublica = sanitizarObjetoPublicoServidor(condicaoEscolhida);

      const snapshotAprovacao = {
        condicao: condicaoEscolhidaPublica,
        aprovadoEm: nowIso,
        versao: versaoAtual,
        contratoId,
        contratoToken,
        evidencias: {
          ...evidencias,
          ip: req.headers.get("x-real-ip") || req.headers.get("x-forwarded-for") || undefined,
          timestamp: nowIso,
        },
      };

      const updatedSnap = {
        ...snap,
        status: "aprovado",
        aprovadoEm: nowIso,
        condicaoEscolhida: condicaoEscolhidaPublica,
        contratoId,
        contratoToken,
        contratoStatus: statusContrato,
        snapshotAprovacao,
        versaoAprovada: versaoAtual,
      };

      const updPayload: Record<string, any> = {
        status: "aprovado",
        desconto: descontoFinal,
        total: totalFinal,
        formas_pagamento: formasPagamentoAtualizadas,
        condicao_escolhida: condicaoEscolhidaPublica,
        snapshot_aprovacao: snapshotAprovacao,
        aprovado_em: nowIso,
        contrato_id: contratoId,
        contrato_token: contratoToken,
        assinatura_paciente: updatedSnap,
        data_assinatura: nowIso,
        atualizado_em: nowIso,
      };

      const { error: updErr } = await supabase.from("orcamentos").update(updPayload).eq("id", row.id);
      if (updErr) {
        console.error("[orcamento-publico] Erro ao aprovar orçamento no banco:", updErr);
        throw updErr;
      }

      // 7. Gera obrigações financeiras idempotentes EXCLUSIVAMENTE para a proposta aprovada (nunca auto-quitadas)
      await garantirObrigacoesFinanceirasAprovacaoServidor({
        supabase,
        row,
        condicaoAprovada: condicaoEscolhidaPublica,
        parcelasGeradas: snapshotContrato.financeiro?.parcelas || [],
        contratoId,
        nowIso,
      });

      // Atualiza status do paciente para 'Em Tratamento'
      if (row.paciente_id) {
        try {
          await supabase.from("pacientes").update({
            status: "Em Tratamento",
            atualizado_em: nowIso,
          }).eq("id", row.paciente_id);
        } catch (_) { }
      }

      console.log(`[orcamento-publico] Orçamento id=${row.id} aprovado com contrato verificado ${contratoId}`);

      return json({
        ok: true,
        id: row.id,
        identificador: snap.identificador || row.identificador || targetId,
        status: "aprovado",
        aprovadoEm: nowIso,
        condicaoEscolhida: condicaoEscolhidaPublica,
        contratoId,
        contratoToken,
        contratoStatus: statusContrato,
        contratoLink,
        contratoVerificado: true,
        assinaturaDraStatus,
      });
    }

    // =========================================================================
    // 3. AÇÃO: REQUEST_ADJUSTMENT — Solicitação de ajuste pelo paciente
    // =========================================================================
    if (action === "request_adjustment") {
      const targetId = String(body.identificador || body.id || body.orcamentoId || "").trim();
      const token = String(body.token || body.t || "").trim();
      const motivo = String(body.motivo || "").trim();
      const mensagem = body.mensagem ? String(body.mensagem).trim() : null;

      if (!targetId || !token) {
        return json({ ok: false, error: "Identificador e token são obrigatórios", code: "INVALID_PARAM" }, 400);
      }
      if (!motivo) {
        return json({ ok: false, error: "Informe o motivo do ajuste.", code: "INVALID_PARAM" }, 400);
      }

      const { row } = await localizarOrcamento(targetId);
      if (!row) {
        return json({ ok: false, error: "Orçamento não encontrado", code: "NOT_FOUND" }, 404);
      }

      const snap = (row.assinatura_paciente || {}) as Record<string, any>;
      const tokenSalvo = row.token_assinatura || snap.token || snap.tokenAssinatura;

      if (!tokenSalvo || tokenSalvo !== token) {
        return json({ ok: false, error: "Token de acesso inválido", code: "INVALID_TOKEN" }, 403);
      }

      if (row.status === "aprovado" || snap.status === "aprovado") {
        return json({
          ok: false,
          error: "Este orçamento já foi aprovado e não pode mais receber solicitações de ajuste.",
          code: "ALREADY_APPROVED"
        }, 400);
      }

      const nowIso = new Date().toISOString();
      const versaoAtual = Number(row.versao || snap.versao || 1);

      const novaSolicitacao = {
        id: `ajuste-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        orcamentoId: row.id,
        pacienteId: row.paciente_id,
        pacienteNome: row.paciente_nome,
        versaoOrcamento: versaoAtual,
        motivo,
        mensagem: mensagem || null,
        solicitadaEm: nowIso,
        atendida: false,
      };

      const solicitacoesExistentes = Array.isArray(snap.solicitacoesAjuste)
        ? snap.solicitacoesAjuste
        : (Array.isArray(row.solicitacoes_ajuste) ? row.solicitacoes_ajuste : []);

      const novasSolicitacoes = [...solicitacoesExistentes, novaSolicitacao];

      const updatedSnap = {
        ...snap,
        status: "ajuste_solicitado",
        solicitacoesAjuste: novasSolicitacoes,
      };

      const updPayload: Record<string, any> = {
        status: "ajuste_solicitado",
        assinatura_paciente: updatedSnap,
        atualizado_em: nowIso,
      };

      const { error: updErr } = await supabase.from("orcamentos").update(updPayload).eq("id", row.id);
      if (updErr) {
        console.error("[orcamento-publico] Erro ao registrar solicitação de ajuste:", updErr);
        throw updErr;
      }

      console.log(`[orcamento-publico] Solicitação de ajuste registrada para id=${row.id}`);

      return json({
        ok: true,
        id: row.id,
        identificador: snap.identificador || row.identificador || targetId,
        status: "ajuste_solicitado",
        solicitacao: novaSolicitacao,
      });
    }

    // Observação de segurança: esta função é pública (verify_jwt = false).
    // Ela NÃO expõe ação de gravação livre; a emissão/edição do orçamento
    // continua sendo feita pela área administrativa autenticada (RLS normal).

    return json({ ok: false, error: `Ação '${action}' desconhecida`, code: "UNKNOWN_ACTION" }, 400);
  } catch (err: any) {
    console.error("[orcamento-publico] Erro interno:", err);
    return json({
      ok: false,
      error: "Ocorreu um erro interno no servidor ao processar a solicitação.",
      code: "INTERNAL_ERROR",
    }, 500);
  }
});

