/**
 * Suíte Unitária — Motor de Estados Independentes da Ficha Clínica, Elegibilidade de Orçamento
 * e Agrupamento Unificado de Atendimento (V4.5.0 — Seções 1, 2, 3, 4, 7, 10, 11 e 15)
 */
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const modCache = new Map();
function loadTsModule(relPath, mocks = {}) {
  const fullPath = path.resolve(__dirname, '..', relPath);
  if (modCache.has(fullPath)) return modCache.get(fullPath).exports;
  const mod = { exports: {} };
  modCache.set(fullPath, mod);
  const src = fs.readFileSync(fullPath, 'utf8');
  const transpiled = ts
    .transpileModule(src, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020,
        jsx: ts.JsxEmit.React,
        esModuleInterop: true,
      },
    })
    .outputText.replace(/\bimport\.meta\b/g, '({ env: {} })');

  const customRequire = (id) => {
    if (mocks[id]) return mocks[id];
    let target = null;
    if (id.startsWith('@/')) {
      target = path.resolve(__dirname, '..', 'src', id.slice(2));
    } else if (id.startsWith('./') || id.startsWith('../')) {
      target = path.resolve(path.dirname(fullPath), id);
    }
    if (target) {
      const candidate = fs.existsSync(target + '.ts')
        ? target + '.ts'
        : fs.existsSync(target + '.tsx')
          ? target + '.tsx'
          : fs.existsSync(path.join(target, 'index.ts'))
            ? path.join(target, 'index.ts')
            : target;
      if (candidate.endsWith('.ts') || candidate.endsWith('.tsx')) {
        return loadTsModule(path.relative(path.resolve(__dirname, '..'), candidate), mocks);
      }
    }
    return require(id);
  };
  const fn = new Function('require', 'module', 'exports', transpiled);
  fn(customRequire, mod, mod.exports);
  return mod.exports;
}

const engine = loadTsModule('src/utils/fichaClinicaEstadosEngine.ts', {
  '@/integrations/supabase/client': { supabase: {} },
  '@/context/AuthContext': {},
  '@/hooks/useOrcamentos': {},
  '@/hooks/useDocumentosClinicos': {},
  '@/utils/centralDocumentosClinicosEngine': {},
});

let pass = 0;
let fail = 0;
function test(name, cond, info = '') {
  if (cond) {
    pass++;
    console.log(`[PASS] ${name}${info ? ' — ' + info : ''}`);
  } else {
    fail++;
    console.error(`[FAIL] ${name}${info ? ' — ' + info : ''}`);
  }
}

// 1. Cenário principal (Seção 14): orçamento R$ 6.500 aprovado + contrato assinado + quitado -> clínica 'a_realizar', comercial 'contratado', financeiro 'quitado', NÃO elegível p/ novo orçamento!
{
  const procLentes = {
    id: 'p1',
    orcamento_id: 'o1',
    contrato_id: 'c1',
    procedimento_nome: 'Lentes em Resina Superior',
    quantidade: 10,
    valor_aprovado: 6500,
    tipo_valor: 'contratado',
    status: 'nao_iniciado',
    elementos_dentarios: ['15', '14', '13', '12', '11', '21', '22', '23', '24', '25'],
    sessoes: [],
  };
  const orc = { id: 'o1', status: 'aprovado', total: 6500, contratoId: 'c1', pacienteId: 'pac1' };
  const contrato = {
    id: 'c1',
    tipo: 'contrato',
    orcamentoId: 'o1',
    status: 'assinado',
    assinadoEm: new Date('2026-12-10T10:00:00Z'),
    itens: { status: 'assinado', assinaturaPaciente: { dataHora: '2026-12-10T10:00:00Z' }, assinaturaClinica: { dataHora: '2026-12-10T09:50:00Z' } },
  };
  const trans = [{ id: 't1', tipo: 'receita', orcamentoId: 'o1', valor: 6500, status: 'pago', pacienteId: 'pac1' }];

  const map = engine.calcularEstadosProcedimentosClinicos({
    procedimentos: [procLentes],
    orcamentos: [orc],
    contratos: [contrato],
    transacoes: trans,
    documentosCentral: [],
    hojeIso: '2026-12-10',
  });
  const e = map.get('p1');
  const resumo = engine.calcularResumoComercialFichaClinica({
    procedimentos: [procLentes],
    estadosPorProc: map,
    orcamentos: [orc],
    transacoes: trans,
  });

  test('Seção 1/14 — Quitado mas clinicamente "A realizar" (independência clínica × financeira)', e.situacaoClinica === 'a_realizar' && e.situacaoFinanceira === 'quitado');
  test('Seção 1 — Situação comercial "Contratado"', e.situacaoComercial === 'contratado');
  test('Seção 2 — Procedimento contratado NÃO é elegível para novo orçamento', e.elegivelNovoOrcamento === false && resumo.deveExibirBotaoGerarOrcamento === false);
  test('Seção 2 — Resumo discreto exibe "Tratamento contratado e quitado"', resumo.resumoFinanceiroDiscreto?.texto === 'Tratamento contratado e quitado');
}

// 2. Cenários comerciais diversos (Seção 15): rascunho, enviado, aprovado sem contrato, contrato aguardando assinatura, parcial, vencido, gratuito, incluído, pré-existente
{
  const procs = [
    { id: 'p_rasc', orcamento_id: 'o_rasc', procedimento_nome: 'Canal', status: 'nao_iniciado', tipo_valor: 'nao_informado', sessoes: [] },
    { id: 'p_env', orcamento_id: 'o_env', procedimento_nome: 'Coroa', status: 'nao_iniciado', tipo_valor: 'nao_informado', sessoes: [] },
    { id: 'p_aprov_sem_ctr', orcamento_id: 'o_aprov_sem_ctr', procedimento_nome: 'Implante', status: 'nao_iniciado', tipo_valor: 'contratado', sessoes: [] },
    { id: 'p_ctr_pend', orcamento_id: 'o_ctr_pend', contrato_id: 'c_pend', procedimento_nome: 'Gengivoplastia', status: 'nao_iniciado', tipo_valor: 'contratado', sessoes: [] },
    { id: 'p_parc', orcamento_id: 'o_parc', contrato_id: 'c_parc', procedimento_nome: 'Clareamento', status: 'em_tratamento', tipo_valor: 'contratado', sessoes: [] },
    { id: 'p_venc', orcamento_id: 'o_venc', contrato_id: 'c_venc', procedimento_nome: 'Prótese', status: 'nao_iniciado', tipo_valor: 'contratado', sessoes: [] },
    { id: 'p_grat', procedimento_nome: 'Ajuste Oclusal', status: 'nao_iniciado', tipo_valor: 'gratuito', origem_clinica: 'ficha_clinica', sessoes: [] },
    { id: 'p_incl', procedimento_nome: 'Polimento incluso', status: 'nao_iniciado', tipo_valor: 'incluido_tratamento', origem_clinica: 'ficha_clinica', sessoes: [] },
    { id: 'p_pre', procedimento_nome: 'Resina antiga', status: 'pre_existente', tipo_valor: 'nao_informado', origem_clinica: 'pre_existente', sessoes: [] },
    { id: 'p_novo', procedimento_nome: 'Faceta dente 21', status: 'nao_iniciado', tipo_valor: 'nao_informado', origem_clinica: 'ficha_clinica', valor_aprovado: 1200, sessoes: [] },
  ];
  const orcs = [
    { id: 'o_rasc', status: 'rascunho', total: 800, pacienteId: 'p' },
    { id: 'o_env', status: 'enviado', total: 1500, pacienteId: 'p' },
    { id: 'o_aprov_sem_ctr', status: 'aprovado', total: 3000, pacienteId: 'p' },
    { id: 'o_ctr_pend', status: 'aprovado', total: 2000, contratoId: 'c_pend', pacienteId: 'p' },
    { id: 'o_parc', status: 'aprovado', total: 1000, contratoId: 'c_parc', pacienteId: 'p' },
    { id: 'o_venc', status: 'aprovado', total: 2000, contratoId: 'c_venc', pacienteId: 'p' },
  ];
  const contratos = [
    { id: 'c_pend', tipo: 'contrato', orcamentoId: 'o_ctr_pend', status: 'aguardando_assinatura', itens: { status: 'aguardando_assinatura' } },
    { id: 'c_parc', tipo: 'contrato', orcamentoId: 'o_parc', status: 'assinado', assinadoEm: new Date(), itens: { status: 'assinado', assinaturaPaciente: { dataHora: '2026-12-01' } } },
    { id: 'c_venc', tipo: 'contrato', orcamentoId: 'o_venc', status: 'assinado', assinadoEm: new Date(), itens: { status: 'assinado', assinaturaPaciente: { dataHora: '2026-12-01' } } },
  ];
  const transacoes = [
    { id: 'tp1', tipo: 'receita', orcamentoId: 'o_parc', valor: 400, status: 'pago', pacienteId: 'p' },
    { id: 'tp2', tipo: 'receita', orcamentoId: 'o_parc', valor: 600, status: 'pendente', dataVencimento: '2027-01-10', pacienteId: 'p' },
    { id: 'tv1', tipo: 'receita', orcamentoId: 'o_venc', valor: 1000, status: 'pendente', dataVencimento: '2026-11-01', pacienteId: 'p' },
  ];

  const map = engine.calcularEstadosProcedimentosClinicos({
    procedimentos: procs,
    orcamentos: orcs,
    contratos,
    transacoes,
    documentosCentral: [],
    hojeIso: '2026-12-10',
  });
  const resumo = engine.calcularResumoComercialFichaClinica({
    procedimentos: procs,
    estadosPorProc: map,
    orcamentos: orcs,
    transacoes,
  });

  test('Orçamento em elaboração', map.get('p_rasc').situacaoComercial === 'orcamento_elaboracao' && !map.get('p_rasc').elegivelNovoOrcamento);
  test('Orçamento enviado', map.get('p_env').situacaoComercial === 'orcamento_enviado' && !map.get('p_env').elegivelNovoOrcamento);
  test('Aprovado sem contrato', map.get('p_aprov_sem_ctr').situacaoComercial === 'aprovado_contrato_pendente' && !map.get('p_aprov_sem_ctr').elegivelNovoOrcamento);
  test('Contrato aguardando assinatura', map.get('p_ctr_pend').situacaoComercial === 'contrato_aguardando_assinatura' && !map.get('p_ctr_pend').elegivelNovoOrcamento);
  test('Parcialmente pago', map.get('p_parc').situacaoFinanceira === 'parcialmente_pago' && map.get('p_parc').saldoAbertoOrcamento === 600);
  test('Com parcelas vencidas', map.get('p_venc').situacaoFinanceira === 'com_parcelas_vencidas' && map.get('p_venc').parcelasVencidasQtd === 1);
  test('Gratuito / Sem cobrança excluído de orçamento', map.get('p_grat').situacaoComercial === 'sem_cobranca' && !map.get('p_grat').elegivelNovoOrcamento);
  test('Incluído no tratamento excluído de orçamento', map.get('p_incl').situacaoComercial === 'sem_cobranca' && !map.get('p_incl').elegivelNovoOrcamento);
  test('Pré-existente excluído de orçamento', map.get('p_pre').situacaoClinica === 'pre_existente' && !map.get('p_pre').elegivelNovoOrcamento);
  test('Somente item realmente novo entra em elegiveisParaOrcamento (1 item)', resumo.elegiveisParaOrcamento.length === 1 && resumo.elegiveisParaOrcamento[0].id === 'p_novo');
  test('Saldo em aberto discreto detectado', resumo.resumoFinanceiroDiscreto?.tipo === 'saldo_aberto');
}

// 3. Agrupamento unificado de atendimento + dois atendimentos no mesmo dia + 5 estados de assinatura (Seções 7, 10, 11)
{
  const procs = [
    {
      id: 'pL',
      procedimento_nome: 'Lentes em Resina',
      status: 'em_tratamento',
      elementos_dentarios: ['11', '21'],
      sessoes: [
        { id: 's1', numero_sessao: 1, status: 'realizada', data_realizada: '2026-12-10', hora_realizada: '09:00', atendimento_grupo_id: 'grp_manha', profissional_nome: 'Dra. Rosângela', evolucao_clinica: 'Preparo inicial', status_assinatura_doc: 'documento_nao_emitido' },
        { id: 's2', numero_sessao: 2, status: 'realizada', data_realizada: '2026-12-10', hora_realizada: '15:00', atendimento_grupo_id: 'grp_tarde', profissional_nome: 'Dra. Rosângela', evolucao_clinica: 'Execução parcial', documento_ciencia_id: 'doc_tarde', status_assinatura_doc: 'ciencia_assinada' },
      ],
    },
    {
      id: 'pA',
      procedimento_nome: 'Ajuste Oclusal',
      status: 'concluido',
      sessoes: [
        { id: 's3', numero_sessao: 1, status: 'realizada', data_realizada: '2026-12-10', hora_realizada: '15:00', atendimento_grupo_id: 'grp_tarde', profissional_nome: 'Dra. Rosângela', evolucao_clinica: 'Ajuste fino sem cobrança', documento_ciencia_id: 'doc_tarde', status_assinatura_doc: 'ciencia_assinada' },
      ],
    },
    {
      id: 'pP',
      procedimento_nome: 'Polimento',
      status: 'concluido',
      sessoes: [
        { id: 's4', numero_sessao: 1, status: 'realizada', data_realizada: '2026-12-10', hora_realizada: '15:00', atendimento_grupo_id: 'grp_tarde', profissional_nome: 'Dra. Rosângela', evolucao_clinica: 'Polimento complementar', documento_ciencia_id: 'doc_tarde', status_assinatura_doc: 'ciencia_assinada' },
      ],
    },
    {
      id: 'pRec',
      procedimento_nome: 'Retorno Recusa',
      status: 'concluido',
      sessoes: [
        { id: 's5', numero_sessao: 1, status: 'realizada', data_realizada: '2026-12-09', atendimento_grupo_id: 'grp_rec', profissional_nome: 'Dra. Rosângela', documento_ciencia_id: 'doc_rec', status_assinatura_doc: 'recusa_registrada' },
      ],
    },
    {
      id: 'pInd',
      procedimento_nome: 'Retorno Indisponível',
      status: 'concluido',
      sessoes: [
        { id: 's6', numero_sessao: 1, status: 'realizada', data_realizada: '2026-12-08', atendimento_grupo_id: 'grp_ind', profissional_nome: 'Dra. Rosângela', justificativa_assinatura_indisponivel: 'Paciente saiu com urgência', status_assinatura_doc: 'assinatura_indisponivel' },
      ],
    },
  ];
  const docsCentral = [
    { id: 'doc_tarde', codigoDocumento: 'DOC-UNIF-01', status: 'concluido', sessoesIds: ['s2', 's3', 's4'], atendimentoGrupoId: 'grp_tarde' },
    { id: 'doc_rec', codigoDocumento: 'DOC-REC-01', status: 'recusa_registrada', sessoesIds: ['s5'], atendimentoGrupoId: 'grp_rec' },
  ];

  const grupos = engine.agruparSessoesPorAtendimento(procs, docsCentral);
  const gManha = grupos.find((g) => g.atendimentoGrupoId === 'grp_manha');
  const gTarde = grupos.find((g) => g.atendimentoGrupoId === 'grp_tarde');

  test('Seção 7 — Dois atendimentos no MESMO dia permanecem separados', Boolean(gManha) && Boolean(gTarde) && gManha.chaveGrupo !== gTarde.chaveGrupo);
  test('Seção 7/10 — 3 sessões de procedimentos distintos agrupadas no mesmo atendimento da tarde', gTarde.itens.length === 3 && gTarde.documentoUnificado?.id === 'doc_tarde');
  test('Seção 10 — Documento assinado é imutável (não permite emissão duplicada nem inclusão retroativa)', gTarde.possuiDocumentoAssinadoImutavel === true && gTarde.podeEmitirDocumentoUnificado === false);
  test('Seção 11 — Estado recusa_registrada reconhecido corretamente', engine.resolverSituacaoDocumentalSessao(procs[3].sessoes[0], docsCentral).situacao === 'recusa_registrada');
  test('Seção 11 — Estado assinatura_indisponivel reconhecido com justificativa', engine.resolverSituacaoDocumentalSessao(procs[4].sessoes[0], docsCentral).situacao === 'assinatura_indisponivel');

  const payload = engine.montarPayloadMod28AtendimentoUnificado({
    itens: [
      { procedimento: procs[0], sessao: procs[0].sessoes[1] },
      { procedimento: procs[1], sessao: procs[1].sessoes[0] },
      { procedimento: procs[2], sessao: procs[2].sessoes[0] },
    ],
    atendimentoGrupoId: 'grp_tarde',
  });
  test(
    'Seção 10 — Payload MOD-28 inclui todas as 3 sessoesIds e descrições completas',
    payload.sessoesIds.length === 3 &&
      payload.valoresPrePreenchidos.procedimentos_realizados.includes('Lentes em Resina — Sessão 2') &&
      payload.valoresPrePreenchidos.procedimentos_realizados.includes('Ajuste Oclusal — Sessão 1') &&
      payload.valoresPrePreenchidos.procedimentos_realizados.includes('Polimento — Sessão 1')
  );
}

console.log(`\n=== UNITÁRIOS FICHA CLÍNICA V4.5.0: ${pass}/${pass + fail} PASS ===`);
process.exit(fail > 0 ? 1 : 0);
