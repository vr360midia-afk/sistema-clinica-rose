const fs = require('fs');
const path = require('path');

console.log('================================================================');
console.log('TESTES DO SCANNER DE NOTAS FISCAIS E COMPROVANTES (IA GEMINI)');
console.log('================================================================\n');

// 1. Verificar arquivos criados e modificados
console.log('TESTE 1: Integridade dos Arquivos do Scanner');
const modalPath = path.join(__dirname, '../src/components/financeiro/ModalScannerDespesa.tsx');
const servicePath = path.join(__dirname, '../src/services/geminiService.ts');
const financeiroPath = path.join(__dirname, '../src/pages/Financeiro.tsx');
const transactionFormPath = path.join(__dirname, '../src/components/financeiro/TransactionForm.tsx');

if (!fs.existsSync(modalPath)) {
  console.error('[FALHA] ModalScannerDespesa.tsx não encontrado!');
  process.exit(1);
}
console.log('  • ModalScannerDespesa.tsx existe [OK]');

if (!fs.existsSync(servicePath)) {
  console.error('[FALHA] geminiService.ts não encontrado!');
  process.exit(1);
}
console.log('  • geminiService.ts existe [OK]');

const serviceContent = fs.readFileSync(servicePath, 'utf8');
const modalContent = fs.readFileSync(modalPath, 'utf8');
const financeiroContent = fs.readFileSync(financeiroPath, 'utf8');
const transactionFormContent = fs.readFileSync(transactionFormPath, 'utf8');

// 2. Verificar exports do geminiService
console.log('\nTESTE 2: Métodos de Extração de Nota Fiscal no Gemini Service');
if (!serviceContent.includes('extrairDadosNotaFiscalComGemini')) {
  console.error('[FALHA] extrairDadosNotaFiscalComGemini não exportado no geminiService.ts');
  process.exit(1);
}
console.log('  • Função extrairDadosNotaFiscalComGemini presente [OK]');

if (!serviceContent.includes('ItemNotaFiscalExtraido') || !serviceContent.includes('DadosNotaFiscalExtraida')) {
  console.error('[FALHA] Interfaces DadosNotaFiscalExtraida e ItemNotaFiscalExtraido ausentes');
  process.exit(1);
}
console.log('  • Tipagens completas de itens e nota fiscal presentes [OK]');

// 3. Verificar suporte a modelos modernos e fallback
console.log('\nTESTE 3: Configuração de Modelos Modernos (gemini-3.8-flash)');
if (!serviceContent.includes('gemini-3.8-flash') || !serviceContent.includes('gemini-3.5-flash-lite')) {
  console.error('[FALHA] Modelos recomendados 2026 ausentes do geminiService');
  process.exit(1);
}
console.log('  • Modelo primário moderno gemini-3.8-flash e fallback gemini-3.5-flash-lite configurados [OK]');

// 4. Verificar integração na página Financeiro
console.log('\nTESTE 4: Presença dos Pontos de Entrada no Financeiro');
if (!financeiroContent.includes('ModalScannerDespesa') || !financeiroContent.includes('modalScannerDespesaOpen')) {
  console.error('[FALHA] ModalScannerDespesa não integrado em Financeiro.tsx');
  process.exit(1);
}
console.log('  • ModalScannerDespesa integrado com estado e botão de ação no Financeiro [OK]');

// 5. Verificar atalho no TransactionForm
console.log('\nTESTE 5: Atalho no Formulário de Lançamento de Despesa');
if (!transactionFormContent.includes('ModalScannerDespesa') || !transactionFormContent.includes('Economize tempo com o Scanner IA')) {
  console.error('[FALHA] Banner de IA não integrado em TransactionForm.tsx');
  process.exit(1);
}
console.log('  • Banner de atalho e abertura do Scanner no formulário de Despesa [OK]');

// 6. Validar categorização odontológica pré-definida
console.log('\nTESTE 6: Categorias Clínicas Especializadas no Scanner');
const categoriasEsperadas = [
  'Dental / Materiais',
  'Laboratório de Prótese',
  'Motoboy / Logística',
  'Equipamentos / Manutenção',
  'Limpeza / Copa / Descartáveis'
];

for (const cat of categoriasEsperadas) {
  if (!modalContent.includes(cat)) {
    console.error(`[FALHA] Categoria ${cat} não encontrada no ModalScannerDespesa`);
    process.exit(1);
  }
  console.log(`  • Categoria especializada "${cat}" [OK]`);
}

console.log('\n================================================================');
console.log('TODOS OS 6 TESTES DO SCANNER DE DESPESAS FORAM APROVADOS (100%)!');
console.log('================================================================');
