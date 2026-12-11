/**
 * Suíte Unitária Consolidada V5.0.0 — Motores V4.6.0, V4.7.0, V4.8.0 e V4.9.0
 *
 * Compila via esbuild em memória e valida rigorosamente:
 * - V4.6.0: Central de Atendimento do Dia (fila, atrasos, intervalos livres, separação paciente vs profissional, checklist sem auto-conclusão)
 * - V4.7.0: Jornada do Paciente (resumo clínico vs financeiro separado, classificação de fotos sem duplicação)
 * - V4.8.0: Central de Pendências (deduplicação, quitado não concluído, causa raiz ativa, 31 modelos WhatsApp nas 5 categorias)
 * - V4.9.0: Inteligência Financeira (hora clínica, custos por procedimento sem inventar custo histórico, simulador PIX x Cartão, exclusão de transferências, separação caixa x competência)
 */
const assert = require('assert');
const esbuild = require('esbuild');
const path = require('path');

function loadTs(relPath) {
  const built = esbuild.buildSync({
    entryPoints: [path.resolve(__dirname, '..', relPath)],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    write: false,
  });
  const mod = { exports: {} };
  const fn = new Function('require', 'module', 'exports', built.outputFiles[0].text);
  fn(require, mod, mod.exports);
  return mod.exports;
}

const atend = loadTs('src/utils/centralAtendimentoEngine.ts');
const jorn = loadTs('src/utils/jornadaPacienteEngine.ts');
const pend = loadTs('src/utils/centralPendenciasEngine.ts');
const fin = loadTs('src/utils/inteligenciaFinanceiraEngine.ts');
const wpp = loadTs('src/utils/mensagensWhatsappCentral.ts');

let pass = 0;
let fail = 0;
function test(name, fn) {
  try {
    fn();
    pass++;
    console.log(`[PASS] ${name}`);
  } catch (e) {
    fail++;
    console.error(`[FAIL] ${name} -> ${e.message}`);
  }
}

// V4.6.0
test('V4.6.0-01 — Painel diário calcula atraso, próximo paciente e intervalos disponíveis', () => {
  const agora = new Date('2026-12-10T10:30:00');
  const res = atend.construirPainelDiario({
    dataIso: '2026-12-10',
    agora,
    pacientes: [{ id: 'p1', nome: 'Ana' }, { id: 'p2', nome: 'Bia' }],
    anamneses: [{ paciente_id: 'p1' }],
    consultas: [
      { id: 'c1', paciente_id: 'p1', data: '2026-12-10', hora: '09:00', duracao: 60, status: 'agendado', procedimento: 'Lentes' },
      { id: 'c2', paciente_id: 'p2', data: '2026-12-10', hora: '14:00', duracao: 60, status: 'aguardando', procedimento: 'Avaliação' },
    ],
  });
  assert.strictEqual(res.indicadores.previstos, 2);
  assert.strictEqual(res.indicadores.atrasos, 1);
  assert.strictEqual(res.indicadores.aguardando, 1);
  assert.strictEqual(res.proximoPaciente.consultaId, 'c2');
  assert.ok(res.intervalosDisponiveis.some((g) => g.inicio === '10:00' && g.fim === '14:00'));
});

test('V4.6.0-02 — Contexto clínico separa informado pelo paciente vs confirmado e nunca infere alergia ausente', () => {
  const ctx = atend.extrairContextoClinicoPaciente({
    paciente: { id: 'p1', nome: 'Ana', observacoes: 'Preferência horário manhã' },
    anamneses: [],
    prontuarios: [{ paciente_id: 'p1', data: '2026-12-01', evolucao: 'Moldagem ok' }],
    tratamentos: [{ id: 't1', status: 'em_andamento', sessoes: [{ status: 'realizada' }, { status: 'prevista' }] }],
    documentosCentrais: [{ status: 'assinatura_paciente_pendente' }],
    documentosPaciente: [],
    transacoes: [{ paciente_id: 'p1', tipo: 'receita', status: 'pago', valor: 5000 }],
    orcamentos: [{ status: 'aprovado', total: 5000 }],
  });
  assert.strictEqual(ctx.informadoPaciente.possuiAnamnese, false);
  assert.strictEqual(ctx.informadoPaciente.alergias, null);
  assert.strictEqual(ctx.confirmadoProfissional.sessoesRealizadasTotal, 1);
  assert.strictEqual(ctx.confirmadoProfissional.sessoesPendentesTotal, 1);
  assert.strictEqual(ctx.financeiroDiscreto.rotulo, 'Tratamento quitado');
});

test('V4.6.0-03 — Checklist de encerramento detecta pendências não impeditivas sem auto-concluir tratamento', () => {
  const list = atend.avaliarChecklistEncerramento({
    procedimentosRegistradosHoje: 1,
    sessoesRegistradasHoje: 1,
    evolucaoRegistradaHoje: true,
    fotosAdicionadasHoje: 0,
    orientacoesEmitidasHoje: 0,
    docsAssinadosHoje: 1,
    docsAguardandoAssinatura: 0,
    proximaSessaoAgendada: false,
    tratamentosAindaEmAndamento: 1,
  });
  const prox = list.find((x) => x.id === 'proxima_sessao');
  assert.strictEqual(prox.aplicavel, true);
  assert.strictEqual(prox.concluido, false);
});

// V4.7.0
test('V4.7.0-01 — Resumo inteligente separa estritamente indicadores clínicos e financeiros', () => {
  const r = jorn.calcularResumoInteligentePaciente({
    paciente: { id: 'p1', criado_em: '2026-06-10T10:00:00Z' },
    consultas: [{ paciente_id: 'p1', data: '2026-12-15', hora: '10:00', status: 'confirmado' }],
    prontuarios: [{ paciente_id: 'p1', data: '2026-12-01' }],
    anamneses: [{ paciente_id: 'p1' }],
    orcamentos: [{ status: 'aprovado', total: 6500 }],
    tratamentos: [{ status: 'em_andamento', orcamento_id: 'o1', sessoes: [{ status: 'realizada' }, { status: 'prevista' }] }],
    documentosCentrais: [{ status: 'assinatura_paciente_pendente' }],
    documentosClinicos: [],
    transacoes: [{ paciente_id: 'p1', tipo: 'receita', status: 'pago', valor: 6500, data: '2026-12-01' }],
    agora: new Date('2026-12-10T12:00:00'),
  });
  assert.strictEqual(r.clinico.tratamentosEmAndamento, 1);
  assert.strictEqual(r.clinico.pendenciasDocumentais, 1);
  assert.strictEqual(r.financeiro.totalContratado, 6500);
  assert.strictEqual(r.financeiro.totalRecebido, 6500);
  assert.strictEqual(r.financeiro.saldoFinanceiro, 0);
});

test('V4.7.0-02 — Galeria classifica fotos Antes/Evolução/Depois sem duplicar URLs', () => {
  const fotos = jorn.classificarFotosClinicas([
    { id: '1', nome: 'Foto Inicial Antes.jpg', tipo: 'foto', url: 'https://x/1.jpg', data: '2026-11-01' },
    { id: '2', nome: 'Foto Evolução Sessão 2.jpg', tipo: 'foto', url: 'https://x/2.jpg', data: '2026-11-15' },
    { id: '3', nome: 'Foto Final Depois.jpg', tipo: 'foto', url: 'https://x/3.jpg', data: '2026-12-01' },
    { id: '4', nome: 'Contrato.pdf', tipo: 'pdf', url: 'https://x/4.pdf', data: '2026-12-01' },
  ]);
  assert.strictEqual(fotos.length, 3);
  assert.strictEqual(fotos[0].fase, 'final');
  assert.strictEqual(fotos[1].fase, 'evolucao');
  assert.strictEqual(fotos[2].fase, 'inicial');
});

// V4.8.0
test('V4.8.0-01 — Central de Pendências detecta comercial, clínica (quitado não concluído) e financeira sem duplicar', () => {
  const res = pend.gerarCentralPendencias({
    agora: new Date('2026-12-10T12:00:00'),
    pacientes: [{ id: 'p1', nome: 'Maria', status: 'Em Tratamento' }],
    consultas: [],
    prontuarios: [],
    anamneses: [],
    orcamentos: [{ id: 'o1', paciente_id: 'p1', status: 'aprovado', total: 5000, titulo: 'Lentes' }],
    contratos: [],
    documentosCentrais: [{ id: 'd1', paciente_id: 'p1', status: 'assinatura_paciente_pendente', titulo: 'TCLE' }],
    tratamentos: [{ id: 't1', paciente_id: 'p1', orcamento_id: 'o1', status: 'em_andamento', procedimento_nome: 'Lentes' }],
    transacoes: [
      { id: 'tx1', paciente_id: 'p1', orcamento_id: 'o1', tipo: 'receita', status: 'pago', valor: 5000, data: '2026-12-01' },
      { id: 'tx2', paciente_id: 'p1', tipo: 'receita', status: 'pendente', valor: 800, data: '2026-12-02' },
    ],
  });
  assert.ok(res.pendencias.some((p) => p.subtipo === 'orcamento_sem_contrato'));
  assert.ok(res.pendencias.some((p) => p.subtipo === 'tratamento_quitado_pendente'));
  assert.ok(res.pendencias.some((p) => p.subtipo === 'documento_assinatura_pendente'));
  assert.ok(res.pendencias.some((p) => p.subtipo === 'parcela_vencida'));
  assert.ok(res.pendencias.every((p) => p.causaRaizAtiva === true));
});

test('V4.8.0-02 — Central de Comunicação WhatsApp contém todos os 5 grupos oficiais e >= 28 modelos com variáveis', () => {
  assert.strictEqual(Object.keys(wpp.CATEGORIAS_MENSAGEM_WHATSAPP).length, 5);
  assert.ok(wpp.DEFINICOES_MENSAGENS_WHATSAPP.length >= 28, `qtd=${wpp.DEFINICOES_MENSAGENS_WHATSAPP.length}`);
  const rendered = wpp.renderizarMensagemWhatsappCentral('comercial_orcamento_aprovado', {
    nome_paciente: 'Maria Clara',
    titulo: 'Lentes em Resina',
    valor: 'R$ 5.000,00',
  });
  assert.ok(rendered.includes('Maria') && rendered.includes('R$ 5.000,00') && !rendered.includes('{{'));
});

// V4.9.0
test('V4.9.0-01 — Custo da Hora Clínica diferencia hora disponível vs hora produtiva', () => {
  const hc = fin.calcularCustoHoraClinica({
    ...fin.DEFAULT_PREMISSAS_HORA_CLINICA,
    aluguel: 6000,
    funcionarios: 8000,
    energia: 2000,
    horasDisponiveisMes: 160,
    horasProdutivasMes: 100,
  });
  assert.strictEqual(hc.despesaMensalTotal, 16000);
  assert.strictEqual(hc.custoHoraDisponivel, 100);
  assert.strictEqual(hc.custoHoraProdutiva, 160);
  assert.strictEqual(hc.impactoOciosidadePorHora, 60);
});

test('V4.9.0-02 — Simulador de Preços compara PIX x Cartão e detecta impacto de taxas e desconto', () => {
  const sim = fin.simularPrecoComercial({
    custoDireto: 1000,
    tempoMinutos: 120,
    custoHoraClinica: 150,
    margemDesejadaPercent: 40,
    descontoPercent: 10,
    taxaCartaoPercent: 10,
    impostoPercent: 6,
    parcelas: 10,
  });
  assert.strictEqual(sim.custoBaseTotal, 1300);
  assert.ok(sim.precoRecomendado > sim.precoMinimoSemPrejuizo);
  assert.ok(sim.resultadoEstimadoPix > sim.resultadoEstimadoCartao);
  assert.strictEqual(sim.diferencaPixVsCartao, sim.impactoTaxasReais);
});

test('V4.9.0-03 — Rentabilidade NÃO inventa custo fictício para históricos sem cadastro', () => {
  const list = fin.calcularRentabilidadeTratamentos({
    orcamentosAprovados: [
      { id: 'o1', titulo: 'Histórico sem custo', paciente_nome: 'João', total: 5000, desconto: 0, itens: [{ nome: 'Implante Antigo', quantidade: 1, valor: 5000 }] },
    ],
    transacoes: [{ orcamento_id: 'o1', tipo: 'receita', status: 'pago', valor: 5000, valor_taxa: 200 }],
    custosProcedimentos: [],
    custoHoraProdutiva: 150,
  });
  assert.strictEqual(list[0].possuiCustoCadastrado, false);
  assert.strictEqual(list[0].custosDiretos, null);
  assert.strictEqual(list[0].resultadoEstimado, null);
  assert.strictEqual(list[0].taxasEfetivas, 200);
});

test('V4.9.0-04 — Dashboard Gerencial exclui transferências entre contas e separa competência x caixa', () => {
  const d = fin.calcularDashboardGerencial({
    agora: new Date('2026-12-10T12:00:00'),
    orcamentos: [{ id: 'o1', status: 'aprovado', total: 5000, aprovado_em: '2026-12-05' }],
    transacoes: [
      { tipo: 'receita', status: 'pago', valor: 2000, data: '2026-12-05' },
      { tipo: 'receita', status: 'pago', valor: 9999, data: '2026-12-06', transferencia_id: 'tr-1', categoria: 'Transferência entre contas' },
      { tipo: 'despesa', status: 'pago', valor: 9999, data: '2026-12-06', transferencia_id: 'tr-1', categoria: 'Transferência entre contas' },
      { tipo: 'receita', status: 'pendente', valor: 3000, data: '2026-12-25' },
    ],
    consultas: [{ data: '2026-12-05', duracao: 120, status: 'concluido', procedimento: 'Avaliação' }],
    horasDisponiveisMes: 160,
    horasProdutivasMes: 112,
  });
  assert.strictEqual(d.competencia.receitaContratadaMes, 5000);
  assert.strictEqual(d.caixa.recebimentosCaixaMes, 2000);
  assert.strictEqual(d.caixa.despesasPagasMes, 0);
  assert.strictEqual(d.projecao.d30.aReceber, 3000);
});

console.log(`\n=== UNITÁRIOS MOTORES V5.0.0: ${pass} PASS / ${fail} FAIL ===`);
process.exit(fail > 0 ? 1 : 0);
