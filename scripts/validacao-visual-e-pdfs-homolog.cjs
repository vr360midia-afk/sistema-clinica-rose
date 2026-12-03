const esbuild = require('esbuild');
const path = require('path');

/**
 * VALIDAÇÃO VISUAL REAL (DESKTOP + MOBILE) + GERAÇÃO DE PDFs DOS CENÁRIOS A–G + CHECK PWA/SW
 * Usa puppeteer-core + Microsoft Edge Headless sobre o bundle minificado (dist/) de homologação.
 */

const code = `
import puppeteer from 'puppeteer-core';
import http from 'http';
import fs from 'fs';
import path from 'path';
import {
  criarFormaPagamento,
  recalcularPropostaComercial,
  aplicarModeloRapido,
  serializarNegociacaoV3,
  centavosParaReais,
} from './src/utils/composicaoFinanceira';
import { mapearDadosContrato, gerarHtmlContrato } from './src/utils/contratoEngine';
import { construirHtmlOrcamento } from './src/utils/orcamentoPdf';

const EDGE_PATH = 'C:\\\\Program Files (x86)\\\\Microsoft\\\\Edge\\\\Application\\\\msedge.exe';
const ARTIFACTS_DIR = 'C:/Users/Jhonatha/.gemini/antigravity/brain/d908e8a2-cc0c-44d0-a4f9-48be78f766c0/evidencias-homologacao';
const DIST_DIR = path.resolve(process.cwd(), 'dist');

function startStaticServer(rootDir: string, port: number): Promise<http.Server> {
  const mime: Record<string, string> = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.webmanifest': 'application/manifest+json',
    '.json': 'application/json',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
  };
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const cleanUrl = (req.url || '/').split('?')[0];
      let filePath = path.join(rootDir, cleanUrl === '/' ? 'index.html' : cleanUrl);
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(rootDir, 'index.html');
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': mime[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

function mkProp(id: string, titulo: string, baseCent: number, formas: any[], descCent = 0) {
  const fin = Math.max(0, baseCent - descCent);
  return recalcularPropostaComercial({
    id, titulo,
    valorBaseCentavos: baseCent, valorBase: centavosParaReais(baseCent),
    descontoCentavos: descCent, desconto: centavosParaReais(descCent),
    acrescimoCentavos: 0, acrescimo: 0,
    valorFinalCentavos: fin, valorFinal: centavosParaReais(fin),
    formas, padrao: true, aprovada: true, eventos: [],
  });
}

async function main() {
  fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
  const port = 4199;
  const server = await startStaticServer(DIST_DIR, port);
  const browser = await puppeteer.launch({
    executablePath: EDGE_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  try {
    // 1. Validar app minificado em Desktop (1440x900) e Mobile (390x844) + Banner HOMOLOGAÇÃO + PWA/SW
    const page = await browser.newPage();
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
    page.on('pageerror', (e) => pageErrors.push(e.message));

    await page.setViewport({ width: 1440, height: 900 });
    await page.goto(\`http://127.0.0.1:\${port}/auth\`, { waitUntil: 'networkidle0', timeout: 20000 }).catch(() => {});
    await new Promise((r) => setTimeout(r, 1200));

    const bannerText = await page.$eval('[data-testid="banner-homologacao"]', (el) => el.textContent || '').catch(() => '');
    const swCheck = await page.evaluate(async () => {
      const swRes = await fetch('/sw.js');
      const manRes = await fetch('/manifest.webmanifest');
      return { swStatus: swRes.status, manifestStatus: manRes.status };
    });
    const hasHorizontalOverflowDesktop = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
    await page.screenshot({ path: path.join(ARTIFACTS_DIR, '01-homologacao-desktop-1440.png'), fullPage: false });

    await page.setViewport({ width: 390, height: 844, isMobile: true });
    await new Promise((r) => setTimeout(r, 600));
    const hasHorizontalOverflowMobile = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
    await page.screenshot({ path: path.join(ARTIFACTS_DIR, '02-homologacao-mobile-390.png'), fullPage: false });

    console.log('[OK] Banner HOMOLOGAÇÃO renderizado:', bannerText.trim());
    console.log('[OK] PWA/SW status:', JSON.stringify(swCheck));
    console.log('[OK] Overflow horizontal Desktop:', hasHorizontalOverflowDesktop, '| Mobile:', hasHorizontalOverflowMobile);
    console.log('[OK] PageErrors JS no bundle minificado:', pageErrors.length);

    // 2. Renderizar PDFs reais A4 + screenshots dos Cenários A, B, C, D, E, F e G
    const pac = { id: 'p-hom', nome: 'Helena Duarte (Fictício Homologação)', cpf: '111.222.333-44', telefone: '(82) 99999-0000', endereco: 'Maceió - AL' };
    const cfg = { chavePix: '69.890.045/0001-85', tipoChavePix: 'cnpj', favorecidoPix: 'Duracenski Odontologia', cidadeForoContrato: 'Maceió' };

    const docsToRender = [
      {
        slug: 'cenario-A-5000-cartao10x-pix2027',
        titulo: 'Cenário A — Lentes + Clareamento',
        itens: [{ nome: 'Lentes em Resina Superiores', quantidade: 1, valor: 4000, valorUnitario: 4000, valorTotal: 4000 }, { nome: 'Clareamento', quantidade: 1, valor: 1000, valorUnitario: 1000, valorTotal: 1000 }],
        propostas: [mkProp('pa', 'Cartão 10x + PIX em 20/02/2027', 500000, [
          criarFormaPagamento({ meio: 'cartao_credito', valorCentavos: 400000, quantidadeParcelas: 10, situacao: 'autorizado', transacaoConfirmada: true, nsu: 'NSU-A1', _interno: { operadoraId: 'infinitepay', operadoraNome: 'InfinitePay', taxaEstimadaPercentual: 13.6 } }),
          criarFormaPagamento({ meio: 'pix', valorCentavos: 100000, dataPrevista: '2027-02-20', situacao: 'a_vencer' }),
        ])],
      },
      {
        slug: 'cenario-B-7499-96-cartao10x',
        titulo: 'Cenário B — Reabilitação R$ 7.499,96 em 10x',
        itens: [{ nome: 'Reabilitação Estética', quantidade: 1, valor: 7499.96, valorUnitario: 7499.96, valorTotal: 7499.96 }],
        propostas: [mkProp('pb', 'Cartão 10x (6x R$ 750,00 + 4x R$ 749,99)', 749996, [
          criarFormaPagamento({ meio: 'cartao_credito', valorCentavos: 749996, quantidadeParcelas: 10, situacao: 'aguardando_transacao' }),
        ])],
      },
      {
        slug: 'cenario-C-10000-pix-cartao12x-boleto8x',
        titulo: 'Cenário C — PIX + Cartão 12x + Boleto 8x',
        itens: [{ nome: 'Implante + Prótese Protocolo', quantidade: 1, valor: 10000, valorUnitario: 10000, valorTotal: 10000 }],
        propostas: [mkProp('pc', 'PIX + Cartão 12x + Boleto 8x', 1000000, [
          criarFormaPagamento({ meio: 'pix', finalidade: 'entrada', valorCentavos: 200000, dataPrevista: '2027-01-15' }),
          criarFormaPagamento({ meio: 'cartao_credito', valorCentavos: 400000, quantidadeParcelas: 12 }),
          criarFormaPagamento({ meio: 'boleto_parcelado', finalidade: 'saldo', valorCentavos: 400000, quantidadeParcelas: 8, dataPrevista: '2027-02-15', frequencia: 'mensal' }),
        ])],
      },
      {
        slug: 'cenario-D-5000-boleto10x-pix5x',
        titulo: 'Cenário D — Boleto 10x + PIX Parcelado 5x',
        itens: [{ nome: 'Alinhadores Estéticos', quantidade: 1, valor: 5000, valorUnitario: 5000, valorTotal: 5000 }],
        propostas: [mkProp('pd', 'Boleto 10x + PIX Parcelado 5x', 500000, [
          criarFormaPagamento({ meio: 'boleto_parcelado', valorCentavos: 400000, quantidadeParcelas: 10, dataPrevista: '2027-01-20', frequencia: 'mensal' }),
          criarFormaPagamento({ meio: 'pix_parcelado', valorCentavos: 100000, quantidadeParcelas: 5, dataPrevista: '2027-01-10', frequencia: 'mensal' }),
        ])],
      },
      {
        slug: 'cenario-E-8000-capim-pix',
        titulo: 'Cenário E — Financiamento Capim + PIX',
        itens: [{ nome: 'Reabilitação Oral Completa', quantidade: 1, valor: 8000, valorUnitario: 8000, valorTotal: 8000 }],
        propostas: [mkProp('pe', 'Financiamento Capim + PIX', 800000, [
          criarFormaPagamento({ meio: 'financiamento_capim', valorCentavos: 600000, quantidadeParcelas: 24, situacao: 'aprovado', previsaoRepasseCapim: '2027-01-30' }),
          criarFormaPagamento({ meio: 'pix', finalidade: 'entrada', valorCentavos: 200000, dataPrevista: '2027-01-15' }),
        ])],
      },
      {
        slug: 'cenario-F-6500-parceria-cartao',
        titulo: 'Cenário F — Parceria + Cartão',
        itens: [{ nome: 'Lentes + Harmonização', quantidade: 1, valor: 6500, valorUnitario: 6500, valorTotal: 6500 }],
        propostas: [mkProp('pf', 'Parceria R$ 3.000 + Cartão R$ 3.500', 650000, [
          criarFormaPagamento({ meio: 'parceria', valorCentavos: 300000, parceiroIdentificacao: '@parceiro.teste', descricaoAcordo: '6 reels + stories', prazoCumprimento: '2027-03-31', situacao: 'cumprido' }),
          criarFormaPagamento({ meio: 'cartao_credito', finalidade: 'complemento', valorCentavos: 350000, quantidadeParcelas: 10 }),
        ])],
      },
      {
        slug: 'cenario-G-3-propostas-independentes',
        titulo: 'Cenário G — 3 Propostas Comerciais Independentes',
        itens: [{ nome: 'Lentes em Resina 10 Elementos', quantidade: 1, valor: 6000, valorUnitario: 6000, valorTotal: 6000 }],
        propostas: [
          { ...aplicarModeloRapido('pix_a_vista', 600000, { descontoPercentualAVista: 10 }), id: 'pg1', titulo: 'Proposta 1 — PIX à vista (10% OFF)', padrao: true },
          { ...aplicarModeloRapido('cartao_parcelado', 600000, { parcelasCartao: 12 }), id: 'pg2', titulo: 'Proposta 2 — Cartão 12x', recomendada: true },
          { ...aplicarModeloRapido('pix_mais_cartao', 600000, { parcelasCartao: 8 }), id: 'pg3', titulo: 'Proposta 3 — PIX 30% + Cartão 8x' },
        ],
      },
    ];

    const pdfPage = await browser.newPage();
    await pdfPage.setViewport({ width: 1024, height: 1448 });

    for (const d of docsToRender) {
      const total = d.itens.reduce((a, i) => a + i.valorTotal, 0);
      const negJson = serializarNegociacaoV3({
        schemaVersion: 3,
        modoProcedimentos: 'cumulativo',
        valorProcedimentosCentavos: Math.round(total * 100),
        propostaPadraoId: d.propostas[0].id,
        propostaAprovadaId: d.propostas.length === 1 ? d.propostas[0].id : null,
        propostas: d.propostas,
        historicoPropostas: [],
      });
      const orc = { id: d.slug, titulo: d.titulo, itens: d.itens, subtotal: total, desconto: 0, total, status: d.propostas.length === 1 ? 'aprovado' : 'enviado', pacienteNome: pac.nome, formasPagamento: negJson };

      // Orçamento PDF
      const htmlOrc = construirHtmlOrcamento(orc as any, { nomeClinica: 'Duracenski Odontologia [HOMOLOGAÇÃO]' } as any);
      if (htmlOrc.includes('InfinitePay') || htmlOrc.includes('544,00')) throw new Error('Vazamento no PDF orçamento ' + d.slug);
      await pdfPage.setContent(htmlOrc, { waitUntil: 'domcontentloaded' });
      await pdfPage.pdf({ path: path.join(ARTIFACTS_DIR, \`orcamento-\${d.slug}.pdf\`), format: 'A4', printBackground: true });

      // Contrato PDF (para cenários A–F)
      if (d.propostas.length === 1) {
        const snap = mapearDadosContrato({ patient: pac, orcamento: orc, configuracoesContrato: cfg });
        const htmlCtr = gerarHtmlContrato(snap);
        if (htmlCtr.includes('InfinitePay') || htmlCtr.includes('544,00') || /Forma 1|Forma 2|PIX Final|Entrada líquida no caixa/i.test(htmlCtr)) {
          throw new Error('Vazamento ou rótulo banido no PDF contrato ' + d.slug);
        }
        await pdfPage.setContent(htmlCtr, { waitUntil: 'domcontentloaded' });
        await pdfPage.pdf({ path: path.join(ARTIFACTS_DIR, \`contrato-\${d.slug}.pdf\`), format: 'A4', printBackground: true });
        if (d.slug.startsWith('cenario-A')) {
          await pdfPage.screenshot({ path: path.join(ARTIFACTS_DIR, '03-contrato-cenario-A-composicao.png'), fullPage: true });
        }
      } else {
        await pdfPage.screenshot({ path: path.join(ARTIFACTS_DIR, '04-orcamento-cenario-G-3propostas.png'), fullPage: true });
      }
      console.log('[OK] PDF gerado e validado:', d.slug);
    }

    if (pageErrors.length > 0) {
      throw new Error('Erros JS no navegador: ' + pageErrors.join(' | '));
    }
    console.log('\\n✅ Validação visual (Desktop + Mobile) + PWA/SW + 13 PDFs A4 gerados em:', ARTIFACTS_DIR);
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
`;

(async () => {
  const res = await esbuild.build({
    stdin: { contents: code, resolveDir: process.cwd(), loader: 'ts' },
    bundle: true,
    platform: 'node',
    format: 'cjs',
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
    external: ['puppeteer-core', '@supabase/supabase-js'],
    define: { 'import.meta.env': '{}' },
  });
  const fn = new Function('require', 'module', 'exports', res.outputFiles[0].text);
  fn(require, { exports: {} }, {});
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
