#!/usr/bin/env node
/**
 * Testes automatizados — Conta Bancária ou Cartão Obrigatório (Sem Pré-Seleção)
 * Valida regras puras de validação e garante ausência de pré-seleções ou baixas silenciosas.
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const ts = require('typescript');

const ROOT = path.resolve(__dirname, '..');

function loadTsModule(relPath) {
  const abs = path.join(ROOT, relPath);
  const src = fs.readFileSync(abs, 'utf8');
  const transpiled = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  });
  const mod = { exports: {} };
  const fn = new Function('exports', 'require', 'module', transpiled.outputText);
  fn(mod.exports, require, mod);
  return mod.exports;
}

const {
  validarSelecaoContaPagamento,
  validarSelecaoPagamentoMisto,
  validarFormasSplitPagamento,
} = loadTsModule('src/utils/validacaoContaPagamento.ts');

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  [PASS] ${name}`);
}

console.log('=== Suite: Conta Bancaria ou Cartao Obrigatorio ===');

test('1. Bloqueia receita PIX sem conta bancaria ou cartao', () => {
  const r = validarSelecaoContaPagamento({ contaId: '', metodo: 'pix', tipo: 'receita' });
  assert.equal(r.valido, false);
  assert.match(r.erro, /conta bancária ou cartão/i);
});

test('2. Bloqueia despesa sem conta bancaria ou cartao', () => {
  const r = validarSelecaoContaPagamento({ contaId: '   ', metodo: 'boleto', tipo: 'despesa' });
  assert.equal(r.valido, false);
  assert.match(r.erro, /conta bancária ou cartão/i);
});

test('3. Bloqueia receita Cartao sem maquina/operadora mesmo com conta selecionada', () => {
  const r = validarSelecaoContaPagamento({
    contaId: 'infinitepay',
    metodo: 'cartao',
    tipo: 'receita',
    operadoraCartaoId: '',
  });
  assert.equal(r.valido, false);
  assert.match(r.erro, /máquina|operadora/i);
});

test('4. Aceita receita Cartao quando conta e maquina estao selecionadas', () => {
  const r = validarSelecaoContaPagamento({
    contaId: 'infinitepay',
    metodo: 'cartao',
    tipo: 'receita',
    operadoraCartaoId: 'infinitepay',
  });
  assert.equal(r.valido, true);
});

test('5. Aceita despesa paga no cartao quando conta/cartao de origem esta selecionado (sem exigir maquininha)', () => {
  const r = validarSelecaoContaPagamento({
    contaId: 'cartao_nubank',
    metodo: 'cartao',
    tipo: 'despesa',
    operadoraCartaoId: '',
  });
  assert.equal(r.valido, true);
});

test('6. Pagamento misto bloqueia PIX sem conta, Cartao sem conta e Cartao sem maquina', () => {
  assert.equal(
    validarSelecaoPagamentoMisto({
      valorPix: 500,
      contaPixId: '',
      valorCartao: 1000,
      contaCartaoId: 'infinitepay',
      operadoraCartaoId: 'infinitepay',
    }).valido,
    false
  );
  assert.equal(
    validarSelecaoPagamentoMisto({
      valorPix: 500,
      contaPixId: 'inter',
      valorCartao: 1000,
      contaCartaoId: '',
      operadoraCartaoId: 'infinitepay',
    }).valido,
    false
  );
  assert.equal(
    validarSelecaoPagamentoMisto({
      valorPix: 500,
      contaPixId: 'inter',
      valorCartao: 1000,
      contaCartaoId: 'infinitepay',
      operadoraCartaoId: '',
    }).valido,
    false
  );
  assert.equal(
    validarSelecaoPagamentoMisto({
      valorPix: 500,
      contaPixId: 'inter',
      valorCartao: 1000,
      contaCartaoId: 'infinitepay',
      operadoraCartaoId: 'infinitepay',
    }).valido,
    true
  );
});

test('7. Multiplas formas (split) exige conta bancaria/cartao em cada forma ativa', () => {
  const rFaltaConta = validarFormasSplitPagamento(
    [
      { rotulo: 'Entrada PIX', metodo: 'pix', valor: '500', contaBancaria: 'inter' },
      { rotulo: 'Restante Cartao', metodo: 'cartao', valor: '1000', contaBancaria: '', operadoraCartaoId: 'pagbank' },
    ],
    'receita'
  );
  assert.equal(rFaltaConta.valido, false);
  assert.match(rFaltaConta.erro, /Restante Cartao/);

  const rFaltaMaquina = validarFormasSplitPagamento(
    [
      { rotulo: 'Entrada PIX', metodo: 'pix', valor: '500', contaBancaria: 'inter' },
      { rotulo: 'Restante Cartao', metodo: 'cartao', valor: '1000', contaBancaria: 'pagbank', operadoraCartaoId: '' },
    ],
    'receita'
  );
  assert.equal(rFaltaMaquina.valido, false);
  assert.match(rFaltaMaquina.erro, /máquina/i);

  const rOk = validarFormasSplitPagamento(
    [
      { rotulo: 'Entrada PIX', metodo: 'pix', valor: '500', contaBancaria: 'inter' },
      { rotulo: 'Restante Cartao', metodo: 'cartao', valor: '1000', contaBancaria: 'pagbank', operadoraCartaoId: 'pagbank' },
    ],
    'receita'
  );
  assert.equal(rOk.valido, true);
});

test('8. Auditoria estatica: zero pre-selecao e zero baixa silenciosa nos componentes', () => {
  const modalReceber = fs.readFileSync(path.join(ROOT, 'src/components/financeiro/ModalReceberPagamento.tsx'), 'utf8');
  const txForm = fs.readFileSync(path.join(ROOT, 'src/components/financeiro/TransactionForm.tsx'), 'utf8');
  const scanner = fs.readFileSync(path.join(ROOT, 'src/components/financeiro/ModalScannerDespesa.tsx'), 'utf8');
  const financeiro = fs.readFileSync(path.join(ROOT, 'src/pages/Financeiro.tsx'), 'utf8');
  const lembretes = fs.readFileSync(path.join(ROOT, 'src/components/dashboard/LembretesPix.tsx'), 'utf8');

  for (const [name, src] of [
    ['ModalReceberPagamento', modalReceber],
    ['TransactionForm', txForm],
    ['ModalScannerDespesa', scanner],
  ]) {
    assert.equal(
      src.includes('obterContaSugeridaParaMetodo'),
      false,
      `${name} ainda chama obterContaSugeridaParaMetodo`
    );
    assert.equal(
      src.includes('validarSelecaoContaPagamento'),
      true,
      `${name} deve usar validarSelecaoContaPagamento`
    );
  }

  assert.equal(/useState<string>\('inter'\)/.test(modalReceber), false, 'ModalReceberPagamento nao pode pre-selecionar inter');
  assert.equal(/useState<string>\('infinitepay'\)/.test(modalReceber), false, 'ModalReceberPagamento nao pode pre-selecionar infinitepay');
  assert.equal(/useState<string>\('infinitepay'\)/.test(txForm), false, 'TransactionForm nao pode pre-selecionar infinitepay');
  assert.equal(/contaBancaria:\s*'inter'/.test(txForm), false, 'TransactionForm split nao pode pre-selecionar inter');
  assert.equal(/contaBancaria:\s*'infinitepay'/.test(txForm), false, 'TransactionForm split nao pode pre-selecionar infinitepay');
  assert.equal(
    /updateTransacao\([^)]*status:\s*'pago'/.test(financeiro),
    false,
    'Financeiro.tsx nao pode dar baixa silenciosa sem abrir o modal de conta/cartao'
  );
  assert.equal(
    /updateTransacao\([^)]*status:\s*'pago'/.test(lembretes),
    false,
    'LembretesPix.tsx nao pode dar baixa silenciosa sem abrir o modal de conta/cartao'
  );
});

console.log(`\nTodos os ${passed} testes passaram com sucesso!`);
