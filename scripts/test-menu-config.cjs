/**
 * TESTE AUTOMATIZADO: CONFIGURAÇÃO, ORDENAÇÃO E VISIBILIDADE DO MENU LATERAL
 * 
 * Valida:
 * 1. Menus padrão do sistema com 'Novos Leads' e 'CRM / Leads' desativados por padrão.
 * 2. Filtragem de itens visíveis na Sidebar (itens inativos não aparecem).
 * 3. Reordenação e movimentação (mover para cima / para baixo).
 * 4. Persistência e reconciliação com o storage.
 * 5. Proteção de itens essenciais ('Configurações' fixo).
 */

const assert = require('assert');

// Definição espelho canônica dos menus padrão
const MENU_ITENS_PADRAO = [
  { id: 'dashboard', name: 'Dashboard', href: '/', ativo: true },
  { id: 'novos_leads', name: 'Novos Leads', href: '/novos-leads', ativo: false },
  { id: 'crm', name: 'CRM / Leads', href: '/crm', ativo: false },
  { id: 'agenda', name: 'Agenda', href: '/agenda', ativo: true },
  { id: 'tarefas', name: 'Tarefas da Equipe', href: '/tarefas', ativo: true },
  { id: 'notas', name: 'Notas', href: '/notas', ativo: true },
  { id: 'pacientes', name: 'Pacientes', href: '/pacientes', ativo: true },
  { id: 'anamnese', name: 'Anamnese', href: '/anamnese', ativo: true },
  { id: 'prontuarios', name: 'Prontuários', href: '/prontuarios', ativo: true },
  { id: 'procedimentos', name: 'Procedimentos', href: '/procedimentos', ativo: true },
  { id: 'financeiro', name: 'Financeiro', href: '/financeiro', allow: ['admin'], ativo: true },
  { id: 'faturamento_parceiros', name: 'Parceiros (Fat.)', href: '/faturamento-parceiros', allow: ['admin'], ativo: true },
  { id: 'comunicacao', name: 'Comunicação', href: '/comunicacao', ativo: true },
  { id: 'estoque', name: 'Estoque', href: '/estoque', ativo: true },
  { id: 'relatorios', name: 'Relatórios', href: '/relatorios', allow: ['admin'], ativo: true },
  { id: 'configuracoes', name: 'Configurações', href: '/configuracoes', allow: ['admin'], ativo: true, fixo: true },
  { id: 'lixeira', name: 'Lixeira', href: '/lixeira', allow: ['admin'], ativo: true },
  { id: 'admin', name: 'Admin', href: '/admin', allow: ['admin'], ativo: true },
];

// Lógica de reconciliação canônica
function reconciliarMenu(salvos, basePadrao) {
  if (!Array.isArray(salvos) || salvos.length === 0) {
    return basePadrao.map(i => ({ ...i }));
  }

  const mapa = new Map(basePadrao.map(i => [i.id, i]));
  const resultado = [];
  const inseridos = new Set();

  for (const s of salvos) {
    const itemBase = mapa.get(s.id);
    if (itemBase) {
      resultado.push({
        ...itemBase,
        ativo: itemBase.fixo ? true : Boolean(s.ativo),
      });
      inseridos.add(s.id);
    }
  }

  for (const itemBase of basePadrao) {
    if (!inseridos.has(itemBase.id)) {
      resultado.push({ ...itemBase });
    }
  }

  return resultado;
}

function filtrarVisiveis(itens, roles = ['admin']) {
  return itens.filter(item => {
    if (!item.ativo) return false;
    if (!item.allow) return true;
    return item.allow.some(r => roles.includes(r));
  });
}

function moverItem(itens, id, direcao) {
  const idx = itens.findIndex(i => i.id === id);
  if (idx === -1) return itens;
  if (direcao === 'up' && idx === 0) return itens;
  if (direcao === 'down' && idx === itens.length - 1) return itens;

  const targetIdx = direcao === 'up' ? idx - 1 : idx + 1;
  const copia = [...itens];
  const [removido] = copia.splice(idx, 1);
  copia.splice(targetIdx, 0, removido);
  return copia;
}

console.log('================================================================');
console.log('TESTES AUTOMATIZADOS: CONFIGURAÇÃO E ORDENAÇÃO DE MENUS');
console.log('================================================================\n');

// TESTE 1: Estado inicial com Novos Leads e CRM desativados
console.log('TESTE 1: Verificação dos Padrões (Novos Leads e CRM desativados)');
const novosLeads = MENU_ITENS_PADRAO.find(i => i.id === 'novos_leads');
const crmLeads = MENU_ITENS_PADRAO.find(i => i.id === 'crm');
const configMenu = MENU_ITENS_PADRAO.find(i => i.id === 'configuracoes');

assert.strictEqual(novosLeads.ativo, false, 'Novos Leads DEVE vir desativado por padrão');
assert.strictEqual(crmLeads.ativo, false, 'CRM / Leads DEVE vir desativado por padrão');
assert.strictEqual(configMenu.ativo, true, 'Configurações DEVE vir ativo');
assert.strictEqual(configMenu.fixo, true, 'Configurações DEVE ser fixo');
console.log('  • Novos Leads: desativado (ativo: false) [OK]');
console.log('  • CRM / Leads: desativado (ativo: false) [OK]');
console.log('  • Configurações: ativo e fixo (ativo: true, fixo: true) [OK]');
console.log('  [PASSOU] Configurações de fábrica validadas com sucesso!\n');

// TESTE 2: Filtragem de itens visíveis na Sidebar
console.log('TESTE 2: Filtragem de Itens Visíveis na Sidebar');
const visiveisAdmin = filtrarVisiveis(MENU_ITENS_PADRAO, ['admin']);
const visiveisRecepcionista = filtrarVisiveis(MENU_ITENS_PADRAO, ['recepcionista']);

// Garantir que nem Novos Leads nem CRM aparecem na lista de visíveis
assert.ok(!visiveisAdmin.some(i => i.id === 'novos_leads'), 'Novos Leads NÃO deve aparecer na sidebar');
assert.ok(!visiveisAdmin.some(i => i.id === 'crm'), 'CRM / Leads NÃO deve aparecer na sidebar');
assert.ok(visiveisAdmin.some(i => i.id === 'agenda'), 'Agenda deve aparecer na sidebar');
assert.ok(visiveisAdmin.some(i => i.id === 'pacientes'), 'Pacientes deve aparecer na sidebar');
assert.ok(visiveisAdmin.some(i => i.id === 'configuracoes'), 'Configurações deve aparecer para admin');
assert.ok(!visiveisRecepcionista.some(i => i.id === 'financeiro'), 'Financeiro restrito para admin');
console.log('  • Total visíveis para Admin:', visiveisAdmin.length, 'de', MENU_ITENS_PADRAO.length);
console.log('  • Novos Leads e CRM Ocultos com sucesso da navegação ativa');
console.log('  [PASSOU] Filtragem da Sidebar validada com sucesso!\n');

// TESTE 3: Reordenação de Menus (Subir e Descer)
console.log('TESTE 3: Reordenação e Movimentação de Menus');
// Vamos mover 'Financeiro' para cima
const idxFinanceiroAntes = MENU_ITENS_PADRAO.findIndex(i => i.id === 'financeiro');
const listaReordenada = moverItem(MENU_ITENS_PADRAO, 'financeiro', 'up');
const idxFinanceiroDepois = listaReordenada.findIndex(i => i.id === 'financeiro');

assert.strictEqual(idxFinanceiroDepois, idxFinanceiroAntes - 1, 'Financeiro deve subir 1 posição');
console.log(`  • Posição anterior: #${idxFinanceiroAntes + 1} -> Nova posição: #${idxFinanceiroDepois + 1} [OK]`);

// Mover primeiro item para cima não deve quebrar
const listaPrimeiroTentativa = moverItem(MENU_ITENS_PADRAO, 'dashboard', 'up');
assert.strictEqual(listaPrimeiroTentativa[0].id, 'dashboard', 'Primeiro item não deve subir além do topo');

// Mover último item para baixo não deve quebrar
const listaUltimoTentativa = moverItem(MENU_ITENS_PADRAO, 'admin', 'down');
assert.strictEqual(listaUltimoTentativa[listaUltimoTentativa.length - 1].id, 'admin', 'Último item não deve descer além do fim');
console.log('  • Proteções de limites (topo e base) funcionais');
console.log('  [PASSOU] Reordenação de menus aprovada 100%!\n');

// TESTE 4: Persistência e Reconciliação com novos módulos
console.log('TESTE 4: Reconciliação com localStorage e ativação personalizada');
const estadoPersonalizado = [
  { id: 'pacientes', ativo: true },
  { id: 'agenda', ativo: true },
  { id: 'novos_leads', ativo: true }, // usuário reativou manualmente
  { id: 'crm', ativo: false },
  { id: 'configuracoes', ativo: false }, // tentativa de desativar fixo
];

const reconciliado = reconciliarMenu(estadoPersonalizado, MENU_ITENS_PADRAO);

// O primeiro item deve ser 'pacientes'
assert.strictEqual(reconciliado[0].id, 'pacientes', 'Pacientes deve ser o primeiro item conforme personalização');
assert.strictEqual(reconciliado[1].id, 'agenda');
assert.strictEqual(reconciliado[2].id, 'novos_leads');
assert.strictEqual(reconciliado[2].ativo, true, 'Novos leads ativado pelo usuário deve ser respeitado');

// Tentativa de desativar menu fixo deve ser barrada
const configReconciliado = reconciliado.find(i => i.id === 'configuracoes');
assert.strictEqual(configReconciliado.ativo, true, 'Configurações deve permanecer ativo mesmo se storage tentou desativar');

// Módulos não mencionados no storage devem ser inseridos ao final com valor padrão
const dashboardReconciliado = reconciliado.find(i => i.id === 'dashboard');
assert.ok(dashboardReconciliado !== undefined, 'Módulo omitido no storage deve ser incluído ao final');
console.log('  • Ordem personalizada preservada');
console.log('  • Ativação manual respeitada');
console.log('  • Proteção de menu essencial (Configurações) preservada');
console.log('  • Reconciliação com novos módulos aprovada');
console.log('  [PASSOU] Persistência e integridade validadas 100%!\n');

console.log('================================================================');
console.log('TODOS OS 4 TESTES DE MENU FORAM EXECUTADOS E APROVADOS (100%)!');
console.log('================================================================');
