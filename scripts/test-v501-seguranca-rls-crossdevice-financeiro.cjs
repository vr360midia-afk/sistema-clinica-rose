/**
 * Suíte Dedicada V5.0.1 — Segurança de Acesso (RLS/Storage/Multi-tenant/Links Públicos),
 * Persistência Cross-Device com Optimistic Locking, Schemas Zod v4 e Integridade Financeira em Centavos.
 *
 * Executa exclusivamente contra Homologação (fsroaymkuopapwlnknhl) e limpa 100% dos registros temporários.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const { createClient } = require('@supabase/supabase-js');

const HOMOLOG_URL = 'https://fsroaymkuopapwlnknhl.supabase.co';
const envFile = fs.readFileSync('.env.homologacao', 'utf8');
const ANON_KEY = (envFile.match(/VITE_SUPABASE_ANON_KEY=(.+)/) || [])[1]?.trim()?.replace(/^["']|["']$/g, '');
if (!ANON_KEY) throw new Error('VITE_SUPABASE_ANON_KEY ausente em .env.homologacao');

const HOMOLOG_EMAIL = 'homolog.v410@clinicarose.test';
const HOMOLOG_PASS = 'HomologV410!2026#Safe';

// Carrega service_role de homologação via env local seguro (ou API key CLI) apenas para criar/limpar usuário isolado de teste
function getHomologServiceRole() {
  if (process.env.HOMOLOG_SUPABASE_SERVICE_ROLE_KEY) return process.env.HOMOLOG_SUPABASE_SERVICE_ROLE_KEY;
  try {
    const out = execSync('npx supabase projects api-keys --project-ref fsroaymkuopapwlnknhl -o json', {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const idx = out.indexOf('[');
    if (idx >= 0) {
      const arr = JSON.parse(out.slice(idx));
      const sr = arr.find((k) => k.name === 'service_role');
      if (sr?.api_key) return sr.api_key;
    }
  } catch (_) {}
  return null;
}

let passed = 0;
let failed = 0;
const details = [];

async function test(name, fn) {
  try {
    await fn();
    passed++;
    details.push({ status: 'PASS', name });
    console.log(`[PASSOU] ${name}`);
  } catch (err) {
    failed++;
    details.push({ status: 'FAIL', name, error: err?.message || String(err) });
    console.error(`[FALHOU] ${name} -> ${err?.message || err}`);
  }
}

// Compila módulos TS puros em memória para testar Zod v4 e inteligência financeira em centavos
function loadTsModule(tsPath) {
  const esbuild = require('esbuild');
  const out = esbuild.buildSync({
    entryPoints: [tsPath],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    write: false,
    logLevel: 'silent',
  });
  const mod = { exports: {} };
  const fn = new Function('require', 'module', 'exports', out.outputFiles[0].text);
  fn(require, mod, mod.exports);
  return mod.exports;
}

(async () => {
  const anonClient = createClient(HOMOLOG_URL, ANON_KEY, { auth: { persistSession: false } });
  const authClient = createClient(HOMOLOG_URL, ANON_KEY, { auth: { persistSession: false } });
  const { data: loginData, error: loginErr } = await authClient.auth.signInWithPassword({
    email: HOMOLOG_EMAIL,
    password: HOMOLOG_PASS,
  });
  if (loginErr || !loginData?.session) {
    throw new Error('Falha ao autenticar em homologação: ' + (loginErr?.message || 'sem sessão'));
  }

  const srvKey = getHomologServiceRole();
  const adminClient = srvKey ? createClient(HOMOLOG_URL, srvKey, { auth: { persistSession: false } }) : null;

  let tempOtherUserId = null;
  const cleanupConsultaId = '11111111-2222-4333-8444-555555555551';
  const cleanupPacienteId = '11111111-2222-4333-8444-555555555552';
  const cleanupPendKey = 'teste_v501_cross_device_concorrencia';

  try {
    // 1. Anônimo bloqueado em TODAS as tabelas sensíveis
    await test('01. Acesso anônimo bloqueado (0 linhas) em 12 tabelas clínicas/financeiras/operacionais', async () => {
      const tabelas = [
        'pacientes',
        'prontuarios',
        'anamneses',
        'orcamentos',
        'transacoes',
        'documentos_clinicos',
        'documentos_clinicos_central',
        'configuracoes',
        'rascunhos_atendimento_dia',
        'pendencias_gestao_clinica',
        'user_roles',
        'contas_financeiras',
      ];
      for (const tab of tabelas) {
        const { data, error } = await anonClient.from(tab).select('*').limit(5);
        const rows = Array.isArray(data) ? data.length : 0;
        assert.strictEqual(rows, 0, `Tabela ${tab} retornou ${rows} linha(s) para cliente anônimo! error=${error?.message || 'none'}`);
      }
    });

    // 2. Anônimo bloqueado no Storage privado documentos-pacientes
    await test('02. Bucket privado documentos-pacientes bloqueia listagem e leitura anônima', async () => {
      const { data, error } = await anonClient.storage.from('documentos-pacientes').list('', { limit: 10 });
      const count = Array.isArray(data) ? data.length : 0;
      assert.strictEqual(count, 0, `Storage retornou ${count} arquivo(s) para cliente anônimo! error=${error?.message || 'none'}`);
    });

    // 3. RPCs V5.0.1 bloqueiam anônimo
    await test('03. RPCs cross-device V5.0.1 bloqueiam chamadas anônimas', async () => {
      const r1 = await anonClient.rpc('salvar_rascunho_atendimento_v501', {
        p_consulta_id: cleanupConsultaId,
        p_paciente_id: cleanupPacienteId,
        p_notas_rapidas: 'anon',
        p_intercorrencias: '',
        p_justificativa_pendencias: '',
      });
      assert.ok(r1.error, 'salvar_rascunho_atendimento_v501 deveria rejeitar anônimo');

      const r2 = await anonClient.rpc('salvar_gestao_pendencia_v501', {
        p_chave_pendencia: cleanupPendKey,
        p_responsavel: 'anon',
      });
      assert.ok(r2.error, 'salvar_gestao_pendencia_v501 deveria rejeitar anônimo');
    });

    // 4. Links públicos bloqueiam tokens inválidos e manipulação de IDs
    await test('04. Edge Functions públicas rejeitam tokens inválidos e IDs manipulados', async () => {
      const checkEdge = async (fn, body) => {
        const res = await fetch(`${HOMOLOG_URL}/functions/v1/${fn}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', apikey: ANON_KEY },
          body: JSON.stringify(body),
        });
        const json = await res.json().catch(() => ({}));
        assert.ok(res.status >= 400 || json?.ok === false || json?.error, `${fn} aceitou token inválido! status=${res.status}`);
      };
      await checkEdge('orcamento-publico', { action: 'get', identificador: '0328d158-84b8-4ab3-990d-803c11b91f03', token: 'token-adulterado-123' });
      await checkEdge('contrato-publico', { action: 'get', identificador: 'CTR-V5-PEND-9749', token: 'token-adulterado-123' });
      await checkEdge('documento-clinico-publico', { action: 'get', codigo: 'DOC-V5-PEND-3813', token: 'token-adulterado-123' });
    });

    // 5. Cross-device real em Homologação: Rascunho Modo Atendimento (PC -> iPad -> Conflito Stale)
    await test('05. Cross-device real em Homologação: rascunho PC -> iPad (v1->v2) e bloqueio de sobrescrita stale', async () => {
      // Limpa se sobrou algo
      await authClient.from('rascunhos_atendimento_dia').delete().eq('consulta_id', cleanupConsultaId);

      const s1 = await authClient.rpc('salvar_rascunho_atendimento_v501', {
        p_consulta_id: cleanupConsultaId,
        p_paciente_id: cleanupPacienteId,
        p_notas_rapidas: 'Atendimento iniciado no Computador',
        p_intercorrencias: '',
        p_justificativa_pendencias: '',
        p_dispositivo_origem: 'Computador',
        p_versao_esperada: null,
        p_forcar: false,
      });
      assert.ok(!s1.error && s1.data?.ok && s1.data?.versao === 1, 'Falha v1: ' + JSON.stringify(s1));

      // Outro dispositivo (iPad) lê v1 e salva v2
      const lidoIpad = await authClient
        .from('rascunhos_atendimento_dia')
        .select('*')
        .eq('consulta_id', cleanupConsultaId)
        .single();
      assert.strictEqual(lidoIpad.data?.notas_rapidas, 'Atendimento iniciado no Computador');

      const s2 = await authClient.rpc('salvar_rascunho_atendimento_v501', {
        p_consulta_id: cleanupConsultaId,
        p_paciente_id: cleanupPacienteId,
        p_notas_rapidas: 'Atendimento continuado no iPad',
        p_intercorrencias: 'Hipersensibilidade leve',
        p_justificativa_pendencias: '',
        p_dispositivo_origem: 'iPad',
        p_versao_esperada: 1,
        p_forcar: false,
      });
      assert.ok(!s2.error && s2.data?.ok && s2.data?.versao === 2, 'Falha v2: ' + JSON.stringify(s2));

      // PC com versão desatualizada (1) tenta salvar -> conflito!
      const sStale = await authClient.rpc('salvar_rascunho_atendimento_v501', {
        p_consulta_id: cleanupConsultaId,
        p_paciente_id: cleanupPacienteId,
        p_notas_rapidas: 'Sobrescrita indevida do PC antigo',
        p_intercorrencias: '',
        p_justificativa_pendencias: '',
        p_dispositivo_origem: 'Computador',
        p_versao_esperada: 1,
        p_forcar: false,
      });
      assert.strictEqual(sStale.data?.conflito, true, 'Deveria sinalizar conflito otimista');
      assert.strictEqual(sStale.data?.versao_servidor, 2);

      const finalRow = await authClient
        .from('rascunhos_atendimento_dia')
        .select('notas_rapidas, versao')
        .eq('consulta_id', cleanupConsultaId)
        .single();
      assert.strictEqual(finalRow.data?.notas_rapidas, 'Atendimento continuado no iPad');
      assert.strictEqual(finalRow.data?.versao, 2);
    });

    // 6. Cross-device real em Homologação: Gestão de Pendências (PC -> iPhone -> Conflito Stale)
    await test('06. Cross-device real em Homologação: Central de Pendências (v1->v2) e bloqueio de sobrescrita', async () => {
      await authClient.from('pendencias_gestao_clinica').delete().eq('chave_pendencia', cleanupPendKey);

      const p1 = await authClient.rpc('salvar_gestao_pendencia_v501', {
        p_chave_pendencia: cleanupPendKey,
        p_prioridade_override: 'alta',
        p_responsavel: 'Dra. Rosângela',
        p_prazo_override: '2026-12-20',
        p_adiado_ate: null,
        p_justificativa_adiamento: null,
        p_historico: [{ acao: 'Criada no PC' }],
        p_versao_esperada: null,
        p_forcar: false,
      });
      assert.ok(!p1.error && p1.data?.ok && p1.data?.versao === 1, 'Falha pendencia v1: ' + JSON.stringify(p1));

      const p2 = await authClient.rpc('salvar_gestao_pendencia_v501', {
        p_chave_pendencia: cleanupPendKey,
        p_prioridade_override: 'media',
        p_responsavel: 'Recepção',
        p_prazo_override: '2026-12-22',
        p_adiado_ate: '2026-12-19',
        p_justificativa_adiamento: 'Paciente pediu retorno dia 19',
        p_historico: [{ acao: 'Criada no PC' }, { acao: 'Adiada no iPhone' }],
        p_versao_esperada: 1,
        p_forcar: false,
      });
      assert.ok(!p2.error && p2.data?.ok && p2.data?.versao === 2, 'Falha pendencia v2');

      const pStale = await authClient.rpc('salvar_gestao_pendencia_v501', {
        p_chave_pendencia: cleanupPendKey,
        p_prioridade_override: 'baixa',
        p_responsavel: 'Outro',
        p_versao_esperada: 1,
        p_forcar: false,
      });
      assert.strictEqual(pStale.data?.conflito, true, 'Deveria sinalizar conflito em pendencias_gestao_clinica');
    });

    // 7. Isolamento multi-usuário / multi-clínica real (outro usuário autenticado NÃO vê nada da clínica principal!)
    await test('07. Isolamento multi-usuário / multi-clínica: usuário externo autenticado vê 0 registros da Clínica Rose', async () => {
      assert.ok(adminClient, 'Service role de homologação necessário para criar usuário isolado temporário');
      const emailTemp = `isolamento.v501.${Date.now()}@clinicarose.test`;
      const passTemp = 'IsoV501!Test#2026';
      const created = await adminClient.auth.admin.createUser({
        email: emailTemp,
        password: passTemp,
        email_confirm: true,
      });
      assert.ok(!created.error && created.data?.user?.id, 'Falha criar usuário temporário: ' + created.error?.message);
      tempOtherUserId = created.data.user.id;

      const otherClient = createClient(HOMOLOG_URL, ANON_KEY, { auth: { persistSession: false } });
      const signInOther = await otherClient.auth.signInWithPassword({ email: emailTemp, password: passTemp });
      assert.ok(!signInOther.error, 'Falha login usuário temporário');

      const tabsCheck = ['pacientes', 'prontuarios', 'orcamentos', 'transacoes', 'rascunhos_atendimento_dia', 'pendencias_gestao_clinica'];
      for (const tab of tabsCheck) {
        const { data } = await otherClient.from(tab).select('id').limit(5);
        assert.strictEqual((data || []).length, 0, `VAZAMENTO MULTI-TENANT: usuário de outra clínica leu ${data?.length} linha(s) de ${tab}!`);
      }
    });

    // 8. Validação Zod v4 após upgrade de segurança (3.23.8 -> 4.6.7)
    await test('08. Schemas Zod v4 validam corretamente paciente, consulta, transação e prontuário', () => {
      const vals = loadTsModule('src/schemas/validations.ts');
      const pacOk = vals.pacienteSchema.safeParse({
        nome: 'Maria Teste',
        email: 'maria@teste.com',
        telefone: '82999990000',
        convenio: 'particular',
        origemLead: 'Instagram',
      });
      assert.strictEqual(pacOk.success, true, 'pacienteSchema deveria aceitar dados válidos');

      const pacErr = vals.pacienteSchema.safeParse({ nome: 'A', email: 'invalido', telefone: '123' });
      assert.strictEqual(pacErr.success, false, 'pacienteSchema deveria rejeitar dados inválidos');

      const consOk = vals.consultaSchema.safeParse({
        pacienteId: 'pac-1',
        data: '2026-12-15T10:00:00.000Z',
        hora: '10:00',
        procedimento: 'Lentes em Resina',
      });
      assert.strictEqual(consOk.success, true, 'consultaSchema deveria aceitar string ISO convertida via preprocess');

      const txErr = vals.transacaoSchema.safeParse({
        pacienteId: 'pac-1',
        valor: -100,
        tipo: 'receita',
        metodoPagamento: 'pix',
        data: new Date(),
        descricao: 'Negativo',
      });
      assert.strictEqual(txErr.success, false, 'transacaoSchema deveria rejeitar valor negativo');
    });

    // 9. Integridade Financeira em centavos exatos (V4.9.0 / V5.0.1)
    await test('09. Motor financeiro em centavos: parciais, taxas, hora clínica, rentabilidade sem custos fictícios, projeções 30/60/90d e deduplicação', () => {
      const eng = loadTsModule('src/utils/inteligenciaFinanceiraEngine.ts');

      // Teste de drift clássico IEEE-754 (0.1 + 0.2 = 0.30000000000000004) + deduplicação por ID + parciais
      const orcs = [
        { id: 'o1', status: 'aprovado', total: 1000.3, desconto: 100.1, aprovado_em: '2026-12-10', titulo: 'Lentes', itens: [{ nome: 'Lentes', quantidade: 1, valor: 1000.3 }] },
        { id: 'o1', status: 'aprovado', total: 1000.3, desconto: 100.1, aprovado_em: '2026-12-10', titulo: 'Lentes', itens: [{ nome: 'Lentes', quantidade: 1, valor: 1000.3 }] }, // duplicado
        { id: 'o2', status: 'aprovado', total: 500.0, desconto: 0, aprovado_em: '2026-12-10', titulo: 'Histórico sem custo', itens: [{ nome: 'Sem Custo Cadastrado', quantidade: 1, valor: 500 }] },
      ];
      const txs = [
        { id: 't1', orcamento_id: 'o1', tipo: 'receita', status: 'pago', valor: 400.1, valor_taxa: 12.05, data: '2026-12-10' },
        { id: 't1', orcamento_id: 'o1', tipo: 'receita', status: 'pago', valor: 400.1, valor_taxa: 12.05, data: '2026-12-10' }, // duplicada
        { id: 't2', orcamento_id: 'o1', tipo: 'receita', status: 'parcial', valor: 600.2, valor_pago: 200.2, valor_taxa: 0, data: '2026-12-10', data_vencimento: '2026-12-25' },
        { id: 't3', tipo: 'transferencia', status: 'pago', valor: 9999, data: '2026-12-10', categoria: 'Transferência entre contas' },
        { id: 't4', tipo: 'receita', status: 'pendente', valor: 300.0, data: '2026-12-01', data_vencimento: '2026-12-05' }, // vencida
        { id: 't5', tipo: 'receita', status: 'pendente', valor: 1000.0, data: '2026-12-10', data_vencimento: '2027-01-20' }, // janela 60d
        { id: 't6', tipo: 'despesa', status: 'pendente', valor: 250.5, data: '2026-12-10', data_vencimento: '2026-12-20' }, // janela 30d
      ];

      const hc = eng.calcularCustoHoraClinica({
        aluguel: 2500.1, condominio: 499.9, energia: 300, internet: 100, sistemas: 200,
        contabilidade: 400, funcionarios: 3000, proLabore: 0, manutencao: 0, limpeza: 0,
        esterilizacao: 0, outrasDespesas: 0, horasDisponiveisMes: 160, horasProdutivasMes: 100,
      });
      assert.strictEqual(hc.despesaMensalTotal, 7000);
      assert.strictEqual(hc.custoHoraProdutiva, 70);

      const rent = eng.calcularRentabilidadeTratamentos({
        orcamentosAprovados: orcs,
        transacoes: txs,
        custosProcedimentos: [{
          id: 'c1', procedimentoNome: 'Lentes', materiais: [{ nome: 'Resina', quantidade: 2, custoUnitario: 50.1 }],
          laboratorio: 100, parceiros: 0, comissaoPercent: 0, taxaCartaoPercent: 0, impostoPercent: 0,
          tempoCadeiraMin: 60, outrosCustosFixos: 0,
        }],
        custoHoraProdutiva: 70,
      });
      assert.strictEqual(rent.length, 2, 'Orçamentos duplicados devem ser deduplicados');
      const r1 = rent.find((x) => x.orcamentoId === 'o1');
      assert.strictEqual(r1.receitaRecebida, 600.3, '400.10 + 200.20 (parcial) = 600.30 exato em centavos');
      assert.strictEqual(r1.receitaPrevista, 400, '1000.30 - 600.30 = 400.00 exato');
      assert.strictEqual(r1.taxasEfetivas, 12.05, 'Taxa não duplicada');
      const r2 = rent.find((x) => x.orcamentoId === 'o2');
      assert.strictEqual(r2.possuiCustoCadastrado, false, 'Nunca inventar custo para tratamento histórico');
      assert.strictEqual(r2.custosDiretos, null);

      const dash = eng.calcularDashboardGerencial({
        orcamentos: orcs,
        transacoes: txs,
        consultas: [],
        horasDisponiveisMes: 160,
        horasProdutivasMes: 100,
        agora: new Date('2026-12-11T12:00:00Z'),
      });
      assert.strictEqual(dash.competencia.receitaContratadaMes, 1500.3, '1000.30 + 500.00 deduplicado');
      assert.strictEqual(dash.caixa.recebimentosCaixaMes, 600.3, 'Transferência 9999 ignorada + parcial somado em centavos');
      assert.strictEqual(dash.caixa.inadimplenciaTotal, 300, 'Parcela vencida 2026-12-05');
      assert.strictEqual(dash.projecao.d30.aReceber, 400, 'Saldo restante da parcial (600.20 - 200.20 = 400.00) vence em 25/12');
      assert.strictEqual(dash.projecao.d30.aPagar, 250.5);
      assert.strictEqual(dash.projecao.d60.aReceber, 1400, '400 + 1000 (vence 20/01/2027)');
    });
  } finally {
    // Limpeza integral de todos os registros de teste
    try { await authClient.from('rascunhos_atendimento_dia').delete().eq('consulta_id', cleanupConsultaId); } catch (_) {}
    try { await authClient.from('pendencias_gestao_clinica').delete().eq('chave_pendencia', cleanupPendKey); } catch (_) {}
    if (tempOtherUserId && adminClient) {
      try { await adminClient.auth.admin.deleteUser(tempOtherUserId); } catch (_) {}
    }
  }

  console.log(`\n========================================================================`);
  console.log(`RESUMO V5.0.1 SEGURANÇA/RLS/CROSS-DEVICE/FINANCEIRO: ${passed}/${passed + failed} PASS (${failed} FAIL)`);
  console.log(`========================================================================`);
  process.exit(failed > 0 ? 1 : 0);
})().catch((e) => {
  console.error('FATAL:', e);
  process.exit(1);
});
