const esbuild = require('esbuild');
const path = require('path');

console.log('================================================================');
console.log('TESTES REAIS DE MOTOR DE CONTRATO: FORMAS COMPOSTAS E CLÁUSULA 3ª');
console.log('================================================================\n');

const testCode = `
  import {
    mapearDadosContrato,
    gerarHtmlContrato,
    validarIntegridadeOrcamentoContrato,
    validarCronogramaFinanceiroContrato,
  } from './src/utils/contratoEngine';
  import {
    extrairDetalhesCartaoDeTexto,
    sanitizarTaxaCartaoTransacao,
    OPERADORAS_PADRAO,
  } from './src/hooks/useMaquinasCartao';

  const paciente = {
    id: 'pac-1',
    nome: 'Maria Yasmin Nayara Domingos Silva',
    cpf: '123.456.789-00',
    telefone: '(82) 99999-9999',
    endereco: 'Maceió - AL',
  };

  const itens = [
    { nome: 'Lentes em Resina Superiores', quantidade: 1, valorUnitario: 4000, valorTotal: 4000 },
    { nome: 'Clareamento Dental Inferior', quantidade: 1, valorUnitario: 500, valorTotal: 500 },
    { nome: 'Remoção Aparelho Inferior', quantidade: 1, valorUnitario: 500, valorTotal: 500 },
  ];

  const cfgContrato = {
    chavePix: '69.890.045/0001-85',
    tipoChavePix: 'cnpj',
    favorecidoPix: 'Duracenski Odontologia',
    cidadeForoContrato: 'Maceió',
  };

  const descReal = 'Entrada: R$ 4.000,00 em 10x de R$ 400,00 no Cartão de Crédito [Autorizado] + Forma 2: R$ 1.000,00 via PIX [A vencer]';

  // CENÁRIO 1: JSON com formasCompostas + resíduos antigos de entrada_saldo (2500 / PIX / Quitada)
  const orc1 = {
    id: '507c247d-1111-2222-3333-444444444444',
    titulo: 'Plano de Tratamento - Maria Yasmin Nayara Domingos Silva',
    itens,
    subtotal: 5000,
    desconto: 0,
    total: 5000,
    status: 'aprovado',
    formasPagamento: JSON.stringify({
      versao: 2,
      selecionadaId: '1',
      condicoes: [{
        id: '1',
        titulo: 'Forma Pagamento',
        tipo: 'personalizado',
        valorTotal: 5000,
        valorEntrada: 2500,
        metodoEntrada: 'pix',
        situacaoEntrada: 'Quitada',
        saldoParcelas: 1,
        saldoMetodo: 'cartao',
        saldoValorParcela: 2500,
        formasCompostas: [
          { id: '1', rotulo: 'Entrada', metodo: 'cartao', tipoCartao: 'credito', valor: 4000, parcelas: 10, situacao: 'Autorizado', cartaoAutorizado: true },
          { id: '2', rotulo: 'Forma 2', metodo: 'pix', valor: 1000, parcelas: 1, situacao: 'A vencer' },
        ],
        descricao: descReal,
        selecionada: true,
      }],
    }),
  };

  // CENÁRIO 2: Texto puro (sem JSON / sem formasCompostas)
  const orc2 = {
    ...orc1,
    formasPagamento: descReal,
  };

  // CENÁRIO 3: JSON salvo com tipo='entrada_saldo' + resíduos 2500 + descrição composta (sem formasCompostas)
  const orc3 = {
    ...orc1,
    formasPagamento: JSON.stringify({
      versao: 2,
      selecionadaId: '1',
      condicoes: [{
        id: '1',
        titulo: 'Forma Pagamento',
        tipo: 'entrada_saldo',
        valorTotal: 5000,
        valorEntrada: 2500,
        metodoEntrada: 'pix',
        situacaoEntrada: 'Quitada',
        saldoParcelas: 1,
        saldoMetodo: 'cartao',
        saldoValorParcela: 2500,
        descricao: descReal,
        selecionada: true,
      }],
    }),
  };

  const cenarios = [
    { nome: 'CENÁRIO 1 (formasCompostas + resíduos 2500/PIX/Quitada)', orc: orc1 },
    { nome: 'CENÁRIO 2 (Texto puro sem JSON)', orc: orc2 },
    { nome: 'CENÁRIO 3 (tipo entrada_saldo legado + resíduos 2500 + texto composto)', orc: orc3 },
  ];

  for (const c of cenarios) {
    console.log('Testando ' + c.nome + '...');
    const snap = mapearDadosContrato({ patient: paciente, orcamento: c.orc, configuracoesContrato: cfgContrato });
    const valCrono = validarCronogramaFinanceiroContrato(snap);
    const valInt = validarIntegridadeOrcamentoContrato(c.orc, snap);
    const html = gerarHtmlContrato(snap);

    const soma = Number(snap.financeiro.parcelas.reduce((a, p) => a + p.valor, 0).toFixed(2));
    const tem2500 = html.includes('2.500,00');
    const temPixQuitado = html.includes('PAGAMENTO VIA PIX DEVIDAMENTE QUITADO');
    const temForma2 = html.includes('Forma 2');
    const qtdCartao = snap.financeiro.parcelas.filter(
      (p) =>
        p.metodo.toLowerCase() === 'cartão de crédito' &&
        p.valor === 4000 &&
        (p.status === 'Autorizado' || p.status === 'Aguardando transação') &&
        p.agrupado === true &&
        !p.payloadPix &&
        !p.qrCodePixUrl
    ).length;
    const qtdPix = snap.financeiro.parcelas.filter(
      (p) => p.metodo === 'PIX' && p.valor === 1000 && p.status === 'A vencer' && Boolean(p.payloadPix) && Boolean(p.qrCodePixUrl)
    ).length;
    const pixLinha = snap.financeiro.parcelas.find((p) => p.metodo === 'PIX');
    const temQr1000 = Boolean(pixLinha?.payloadPix && pixLinha.payloadPix.includes('1000.00'));
    const temQr4000 = snap.financeiro.parcelas.some((p) => String(p.payloadPix || '').includes('4000.00'));

    console.log('  • Parcelas: ' + snap.financeiro.parcelas.length + ' (1 bloco agrupado 10x R$400 = R$4.000 Cartão Autorizado + 1x R$1.000 PIX A vencer)');
    console.log('  • Soma: R$ ' + soma.toFixed(2) + ' | Entrada: R$ ' + snap.financeiro.entrada.toFixed(2));
    console.log('  • QR Code PIX configurado p/ R$ 1.000,00: ' + temQr1000 + ' (e NÃO 4.000: ' + !temQr4000 + ')');
    console.log('  • Sem R$ 2.500,00 indevido: ' + !tem2500 + ' | Sem falso PIX Quitado: ' + !temPixQuitado + ' | Sem "Forma 2": ' + !temForma2);
    console.log('  • Validação Cronograma: ' + valCrono.valido + ' | Validação Integridade: ' + valInt.valido);

    if (
      tem2500 ||
      temPixQuitado ||
      temForma2 ||
      !temQr1000 ||
      temQr4000 ||
      qtdCartao !== 1 ||
      qtdPix !== 1 ||
      Math.abs(soma - 5000) > 0.01 ||
      !valCrono.valido ||
      !valInt.valido
    ) {
      console.error('  [FALHA] Detalhes:', {
        valCrono,
        valInt,
        qtdCartao,
        qtdPix,
        tem2500,
        temPixQuitado,
        temForma2,
        temQr1000,
        temQr4000,
        parcelas: snap.financeiro.parcelas,
      });
      process.exit(1);
    }
    console.log('  [PASSOU]\\n');
  }

  // CENÁRIO 4: Regressão — Entrada + Saldo clássico (Entrada R$ 1.500 PIX + 5x R$ 700 Cartão = R$ 5.000)
  console.log('Testando CENÁRIO 4 (Regressão: Entrada R$ 1.500 PIX + 5x R$ 700 Cartão)...');
  const orcClassico = {
    ...orc1,
    formasPagamento: JSON.stringify({
      versao: 2,
      selecionadaId: '2',
      condicoes: [{
        id: '2',
        titulo: 'Entrada + 5x Cartão',
        tipo: 'entrada_saldo',
        valorTotal: 5000,
        valorEntrada: 1500,
        metodoEntrada: 'pix',
        saldoParcelas: 5,
        saldoMetodo: 'cartao',
        saldoValorParcela: 700,
        descricao: 'Entrada de R$ 1.500,00 (30%) via PIX + Saldo de R$ 3.500,00 (70%) em 5x de R$ 700,00 no Cartão',
        selecionada: true,
      }],
    }),
  };
  const snap4 = mapearDadosContrato({ patient: paciente, orcamento: orcClassico, configuracoesContrato: cfgContrato });
  const valInt4 = validarIntegridadeOrcamentoContrato(orcClassico, snap4);
  const html4 = gerarHtmlContrato(snap4);
  const soma4 = Number(snap4.financeiro.parcelas.reduce((a, p) => a + p.valor, 0).toFixed(2));
  const pix4 = snap4.financeiro.parcelas.find((p) => p.metodo === 'PIX');
  const cartao4 = snap4.financeiro.parcelas.find((p) => p.metodo.toLowerCase() === 'cartão de crédito');
  const temQr1500 = Boolean(pix4?.payloadPix && pix4.payloadPix.includes('1500.00'));
  if (snap4.financeiro.parcelas.length !== 2 || !cartao4?.agrupado || cartao4.valor !== 3500 || Math.abs(soma4 - 5000) > 0.01 || !valInt4.valido || !temQr1500) {
    console.error('  [FALHA] Cenário 4:', { len: snap4.financeiro.parcelas.length, soma4, valInt4, temQr1500, parcelas: snap4.financeiro.parcelas });
    process.exit(1);
  }
  console.log('  • 2 blocos agrupados (1x R$ 1.500 PIX c/ QR Code + 1 bloco 5x R$ 700 = R$ 3.500 Cartão) [PASSOU]\\n');

  // CENÁRIO 5: Taxa da maquininha InfinitePay 10x (13.6% não pode virar 136% nem R$ 544 por parcela!)
  console.log('Testando CENÁRIO 5 (Taxa Cartão 10x InfinitePay: 13.6% sobre R$ 400 = R$ 54,40 e NÃO R$ 544 / 136%)...');
  const infoTaxa = extrairDetalhesCartaoDeTexto(
    'Entrada: R$ 4.000,00 em 10x de R$ 400,00 no Cartão de Crédito (InfinitePay) [taxa: R$ 544,00 / 13.6%] [Autorizado]',
    OPERADORAS_PADRAO,
    'infinitepay'
  );
  if (infoTaxa.taxaPercentual !== 13.6 || infoTaxa.taxaValor !== 544 || infoTaxa.parcelas !== 10) {
    console.error('  [FALHA] extrairDetalhesCartaoDeTexto:', infoTaxa);
    process.exit(1);
  }
  console.log('  • Parse "[taxa: R$ 544,00 / 13.6%]" -> taxaPercentual=13.6%, taxaValor=544, parcelas=10 [OK]');

  // Sanitização de transação já salva no banco com a anomalia do print (valor=400, taxaCartaoValor=544, taxaCartaoPercentual=136)
  const txCorrompida = {
    valor: 400,
    metodoPagamento: 'cartao',
    tipo: 'receita',
    descricao: 'Plano de tratamento: Entrada (6/10 - Cartão de Crédito) (InfinitePay)',
    taxaCartaoValor: 544,
    taxaCartaoPercentual: 136,
    valorLiquido: 0,
  };
  const sanitizada = sanitizarTaxaCartaoTransacao(txCorrompida, OPERADORAS_PADRAO, OPERADORAS_PADRAO[0]);
  if (
    sanitizada.taxaPerc !== 13.6 ||
    sanitizada.taxaValor !== 54.4 ||
    sanitizada.valorLiquido !== 345.6 ||
    !sanitizada.anomaliaCorrigida
  ) {
    console.error('  [FALHA] sanitizarTaxaCartaoTransacao:', sanitizada);
    process.exit(1);
  }
  console.log('  • Transação corrompida (R$ 400 / taxa R$ 544 / 136%) -> Sanitizada p/ R$ 54,40 (13.6%) e Líquido R$ 345,60 [PASSOU]\\n');

  console.log('================================================================');
  console.log('TODOS OS 5 CENÁRIOS DE CONTRATO E CARTÃO FORAM APROVADOS (100%)!');
  console.log('================================================================');
`;

(async () => {
  const res = await esbuild.build({
    stdin: {
      contents: testCode,
      resolveDir: process.cwd(),
      loader: 'ts',
    },
    bundle: true,
    platform: 'node',
    write: false,
    alias: { '@': path.resolve(process.cwd(), 'src') },
    plugins: [
      {
        name: 'mock-supabase',
        setup(build) {
          build.onResolve({ filter: /integrations\/supabase\/client/ }, () => ({
            path: 'mock-supabase-client',
            namespace: 'mock',
          }));
          build.onLoad({ filter: /.*/, namespace: 'mock' }, () => ({
            contents: 'export const supabase = { from: () => ({ select: () => ({ maybeSingle: async () => ({ data: null }) }) }) };',
            loader: 'js',
          }));
        },
      },
    ],
    external: ['@supabase/supabase-js'],
    define: { 'import.meta.env': '{}' },
  });

  const fn = new Function('require', 'module', 'exports', res.outputFiles[0].text);
  const fakeRequire = (id) => {
    if (id === '@supabase/supabase-js') {
      return { createClient: () => ({}) };
    }
    return require(id);
  };
  fn(fakeRequire, { exports: {} }, {});
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
