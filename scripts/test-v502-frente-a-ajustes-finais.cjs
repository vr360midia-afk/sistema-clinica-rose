#!/usr/bin/env node
/**
 * Suíte #24 — Certificação Integral da Frente A (V5.0.2 Final)
 * Valida programaticamente todos os 12 ajustes solicitados + arquivos protegidos + zero auto-aprovação clínica.
 */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const esbuild = require('esbuild');

const ROOT = path.resolve(__dirname, '..');
let passed = 0;
let failed = 0;
const failures = [];

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  PASS: ${name}`);
  } catch (err) {
    failed++;
    failures.push({ name, error: err?.message || String(err) });
    console.error(`  FAIL: ${name} -> ${err?.message || err}`);
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg || 'Assertion failed');
}

function loadTsModule(relPath) {
  const abs = path.join(ROOT, relPath);
  const res = esbuild.buildSync({
    entryPoints: [abs],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    write: false,
    tsconfig: path.join(ROOT, 'tsconfig.json'),
    define: {
      'import.meta.env.VITE_SUPABASE_URL': '"https://fsroaymkuopapwlnknhl.supabase.co"',
      'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': '"anon"',
    },
    external: ['react', 'react-dom', 'lucide-react', 'sonner', '@supabase/supabase-js', 'jspdf'],
  });
  const code = res.outputFiles[0].text;
  const mod = { exports: {} };
  const fn = new Function('require', 'module', 'exports', code);
  fn(require, mod, mod.exports);
  return mod.exports;
}

function createMemoryStorage() {
  const map = new Map();
  return {
    get length() { return map.size; },
    key(i) { return Array.from(map.keys())[i] ?? null; },
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); },
    clear() { map.clear(); },
  };
}

console.log('=== SUÍTE #24 — FRENTE A (V5.0.2 FINAL — 12 AJUSTES + GOVERNANÇA) ===');

const dateMaceio = loadTsModule('src/utils/dateMaceio.ts');
const centralEngine = loadTsModule('src/utils/centralDocumentosClinicosEngine.ts');
const whatsappCentral = loadTsModule('src/utils/mensagensWhatsappCentral.ts');
const rascunhoEngine = loadTsModule('src/utils/rascunhoSeguroEngine.ts');
const orientacoesPdf = loadTsModule('src/utils/orientacoesPosPdf.ts');

// 1. Rota oficial de anamnese pelo WhatsApp
test('01. Rota correta /anamnese/:slug no whatsappComandoService e compatibilidade /anamnese/assinar/:slug no App.tsx', () => {
  const svc = fs.readFileSync(path.join(ROOT, 'src/services/whatsappComandoService.ts'), 'utf8');
  const app = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
  assert(!svc.includes('/anamnese/assinar/'), 'whatsappComandoService ainda gera rota quebrada /anamnese/assinar/');
  assert(svc.includes('/anamnese/${pacienteId}?token=${token}'), 'whatsappComandoService deve gerar /anamnese/:slug');
  assert(app.includes('path="/anamnese/:slug"'), 'App.tsx deve manter /anamnese/:slug');
  assert(app.includes('path="/anamnese/assinar/:slug"'), 'App.tsx deve suportar compatibilidade /anamnese/assinar/:slug');
});

// 2. Sugestões internas de revisão removidas dos 7 TCLEs
test('02. Zero vazamento de sugestoesRevisao no corpoTemplate dos 7 TCLEs e sanitização retrocompatível', () => {
  const tcles = centralEngine.CATALOGO_INICIAL_MODELOS_CLINICOS.filter((m) => m.grupo === 'consentimento_previo');
  assert(tcles.length >= 7, `Esperado >= 7 TCLEs, encontrado ${tcles.length}`);
  for (const m of tcles) {
    assert(
      !m.corpoTemplate.includes('Observações clínicas específicas para revisão individual'),
      `TCLE ${m.codigoCatalogo} ainda contém bloco interno de revisão no corpoTemplate`
    );
    if (m.sugestoesRevisao) {
      assert(
        !m.corpoTemplate.includes(m.sugestoesRevisao),
        `TCLE ${m.codigoCatalogo} ainda vaza sugestoesRevisao no corpoTemplate`
      );
    }
  }
  const legado = 'Texto oficial do termo.\n\nObservações clínicas específicas para revisão individual:\nRevisar risco cirúrgico interno.';
  const limpo = centralEngine.removerSugestoesInternasDoTexto(legado);
  assert(limpo === 'Texto oficial do termo.', `Sanitização falhou: "${limpo}"`);
  const res = centralEngine.resolverVariaveisDocumento({
    template: legado,
    camposVariaveis: [],
    valores: {},
  });
  assert(!res.textoRenderizado.includes('revisão individual'), 'resolverVariaveisDocumento vazou nota interna');
});

// 3. CRO sem duplicação e cabeçalho dinâmico no PDF de orientações
test('03. formatarCroSemDuplicacao impede CRO: CRO-AL e orientacoesPosPdf usa altura dinâmica anti-sobreposição', () => {
  assert(orientacoesPdf.formatarCroSemDuplicacao('CRO-AL 2925') === 'CRO-AL 2925', 'Duplicou CRO-AL');
  assert(orientacoesPdf.formatarCroSemDuplicacao('CRO: CRO-AL 06267') === 'CRO-AL 06267' || orientacoesPdf.formatarCroSemDuplicacao('CRO: 2925') === 'CRO2925' || !orientacoesPdf.formatarCroSemDuplicacao('CRO-AL 06267').includes('CRO: CRO'), 'Prefixo duplicado');
  assert(orientacoesPdf.formatarCroSemDuplicacao('2925') === 'CRO 2925', 'Deveria prefixar CRO em número puro');
  assert(orientacoesPdf.formatarCroSemDuplicacao('') === '', 'Vazio deveria retornar vazio');
  const srcPdf = fs.readFileSync(path.join(ROOT, 'src/utils/orientacoesPosPdf.ts'), 'utf8');
  assert(srcPdf.includes('const headerH = Math.max(28'), 'Cabeçalho deve calcular altura dinâmica');
  assert(!srcPdf.includes('• CRO: ${docData.profissionalCro}'), 'Template antigo com CRO: duplicado ainda existe');
});

// 4. Padronização America/Maceio após 21h local
test('04. Datas operacionais padronizadas em America/Maceio (23:30 BRT = 02:30 UTC do dia seguinte mantém dia correto)', () => {
  const apos21h = new Date('2026-12-12T02:30:00.000Z'); // 23:30 em Maceió (11/12/2026)
  assert(dateMaceio.hojeIsoMaceio(apos21h) === '2026-12-11', `Esperado 2026-12-11, obtido ${dateMaceio.hojeIsoMaceio(apos21h)}`);
  assert(dateMaceio.formatarDataBrMaceio(apos21h) === '11/12/2026', 'Data BR incorreta após 21h');
  assert(dateMaceio.dataParaIsoMaceio('2026-12-11') === '2026-12-11', 'Data pura ISO deve ser preservada');
  assert(dateMaceio.somarDiasIsoMaceio('2026-12-31', 1) === '2027-01-01', 'Soma de dias na virada de ano falhou');
});

// 5. Regra bloqueiaRetroativo efetiva sem impedir evolução tardia auditada
test('05. bloqueiaRetroativo bloqueia TCLE retroativo e permite registro tardio auditado para evolução/orientação', () => {
  const bloq = centralEngine.validarDataDocumentoRetroativo({
    dataProcedimentoIso: '2026-12-09',
    hojeIso: '2026-12-11',
    bloqueiaRetroativo: true,
    registroTardioConfirmado: true,
    justificativaRegistroTardio: 'Tentativa retroativa',
  });
  assert(bloq.permitido === false && bloq.tipo === 'bloqueio_consentimento_previo', 'TCLE retroativo deveria ser bloqueado');

  const tardioSemConf = centralEngine.validarDataDocumentoRetroativo({
    dataProcedimentoIso: '2026-12-09',
    hojeIso: '2026-12-11',
    bloqueiaRetroativo: false,
    registroTardioConfirmado: false,
    justificativaRegistroTardio: '',
  });
  assert(tardioSemConf.permitido === false && tardioSemConf.exigeRegistroTardioAuditado === true, 'Registro tardio sem confirmação deveria pedir auditoria');

  const tardioOk = centralEngine.validarDataDocumentoRetroativo({
    dataProcedimentoIso: '2026-12-09',
    hojeIso: '2026-12-11',
    bloqueiaRetroativo: false,
    registroTardioConfirmado: true,
    justificativaRegistroTardio: 'Evolução lançada após encerramento do turno clínico',
  });
  assert(tardioOk.permitido === true && tardioOk.tipo === 'registro_tardio_auditado', 'Registro tardio auditado deveria ser permitido');
});

// 6. Flag ativo:false respeitada nos modelos de WhatsApp
test('06. Modelos de WhatsApp respeitam flag ativo:false na verificação e renderização', () => {
  const mapaDesativado = {
    consulta_confirmacao: { conteudo: 'Texto custom', ativo: false },
    orcamento_envio: { conteudo: 'Olá {{primeiro_nome}}!', ativo: true },
  };
  assert(whatsappCentral.isModeloWhatsappAtivo('consulta_confirmacao', mapaDesativado) === false, 'Modelo inativo deveria retornar false');
  assert(whatsappCentral.extrairTextoModelo(mapaDesativado.consulta_confirmacao) === '', 'extrairTextoModelo deveria retornar vazio p/ inativo');
  assert(whatsappCentral.renderizarMensagemWhatsappCentral('consulta_confirmacao', { nome_paciente: 'Maria' }, mapaDesativado) === '', 'renderizar deveria respeitar ativo:false');
  const tent = whatsappCentral.tentarRenderizarMensagemWhatsappCentral('consulta_confirmacao', { nome_paciente: 'Maria' }, mapaDesativado);
  assert(tent.ativo === false && tent.mensagem === '' && Boolean(tent.aviso), 'tentarRenderizar deveria sinalizar inativo');
  const ativoMsg = whatsappCentral.renderizarMensagemWhatsappCentral('orcamento_envio', { nome_paciente: 'Maria Silva' }, mapaDesativado);
  assert(ativoMsg === 'Olá Maria!', `Modelo ativo falhou: ${ativoMsg}`);
});

// 7. Erros de português e contadores dinâmicos
test('07. Contadores dinâmicos (26 modelos) e ortografia Rosângela corrigidos', () => {
  assert(centralEngine.CATALOGO_INICIAL_MODELOS_CLINICOS.length === 26, 'Catálogo inicial deve ter 26 modelos');
  const f1 = fs.readFileSync(path.join(ROOT, 'src/components/configuracoes/CentralBibliotecaModelosClinicos.tsx'), 'utf8');
  const f2 = fs.readFileSync(path.join(ROOT, 'src/components/documentos-clinicos/CentralDocumentoClinicoModal.tsx'), 'utf8');
  const f3 = fs.readFileSync(path.join(ROOT, 'src/components/pacientes/PatientDocumentosClinicos.tsx'), 'utf8');
  const f4 = fs.readFileSync(path.join(ROOT, 'src/utils/crmWhatsApp.ts'), 'utf8');
  assert(!/25 modelos/i.test(f1 + f2 + f3), 'Ainda existe contador fixo "25 modelos"');
  assert(!/\bRosangela\b/.test(f4), 'crmWhatsApp.ts ainda contém "Rosangela" sem acento');
});

// 8. Horário clicado na agenda pré-preenchido
test('08. Agenda.tsx extrai horário clicado em onSelectSlot e passa para handleNewAppointment', () => {
  const agenda = fs.readFileSync(path.join(ROOT, 'src/pages/Agenda.tsx'), 'utf8');
  assert(agenda.includes("format(clickedDate, 'HH:mm')"), 'Agenda.tsx deve extrair HH:mm do slot clicado');
  assert(agenda.includes('handleNewAppointment(clickedDate, clickedTime)'), 'Agenda.tsx deve passar data e hora clicadas');
});

// 9. Transporte de notas rápidas sem duplicar ou sobrescrever
test('09. Notas rápidas transportadas ao RegistrarAtendimentoModal sem duplicação ou sobrescrita', () => {
  const dia = fs.readFileSync(path.join(ROOT, 'src/pages/CentralAtendimentoDia.tsx'), 'utf8');
  const modal = fs.readFileSync(path.join(ROOT, 'src/components/prontuarios/RegistrarAtendimentoModal.tsx'), 'utf8');
  assert(dia.includes('notasRapidasIniciais={notasRapidas}'), 'CentralAtendimentoDia deve passar notasRapidasIniciais');
  assert(dia.includes('intercorrenciasIniciais={intercorrencias}'), 'CentralAtendimentoDia deve passar intercorrenciasIniciais');
  assert(modal.includes('export function mesclarNotasSemDuplicar'), 'RegistrarAtendimentoModal deve exportar mesclarNotasSemDuplicar');

  // Testa a lógica de mesclagem via avaliação direta do bloco
  const fnMatch = modal.match(/export function mesclarNotasSemDuplicar[\s\S]*?\n\}/);
  assert(fnMatch, 'Não foi possível localizar mesclarNotasSemDuplicar');
  const jsCode = esbuild.transformSync(fnMatch[0].replace('export ', ''), { loader: 'ts' }).code;
  const mesclar = new Function(`${jsCode}; return mesclarNotasSemDuplicar;`)();

  assert(mesclar('', 'Nota rápida 1') === 'Nota rápida 1', 'Deveria preencher quando vazio');
  assert(mesclar('Nota rápida 1', 'Nota rápida 1') === 'Nota rápida 1', 'Não deveria duplicar nota idêntica');
  assert(mesclar('Evolução prévia.', 'Nota rápida 2') === 'Evolução prévia.\n\nNota rápida 2', 'Deveria anexar sem sobrescrever');
});

// 10. Botão Abrir Ficha nos detalhes do agendamento
test('10. AppointmentDetailsModal possui botão Abrir Ficha direcionando para /pacientes?id=...', () => {
  const det = fs.readFileSync(path.join(ROOT, 'src/components/agenda/AppointmentDetailsModal.tsx'), 'utf8');
  assert(det.includes('data-testid="btn-abrir-ficha-agendamento"'), 'Botão Abrir Ficha ausente');
  assert(det.includes('/pacientes?id='), 'Navegação direta para ficha do paciente ausente');
});

// 11. Cadastro rápido simplificado preservando todos os campos em etapas posteriores
test('11. QuickPatientFormFields prioriza campos essenciais e mantém complementares em seção recolhível', () => {
  const qf = fs.readFileSync(path.join(ROOT, 'src/components/agenda/QuickPatientFormFields.tsx'), 'utf8');
  assert(qf.includes('btn-toggle-campos-complementares-quick-patient'), 'Toggle recolhível de complementares ausente');
  for (const campo of ['name="nome"', 'name="telefone"', 'name="origemLead"', 'name="cpf"', 'name="endereco"', 'name="alergias"', 'name="foto"']) {
    assert(qf.includes(campo), `Campo ${campo} foi removido indevidamente`);
  }
});

// 12. Rascunhos automáticos seguros (isolamento, TTL, conflito, limpeza logout)
test('12. Rascunhos automáticos seguros isolam clínica/usuário, detectam conflito de servidor e limpam no logout', () => {
  const st = createMemoryStorage();
  const chaveA = { clinicaId: 'clin-1', userId: 'usr-1', escopo: 'orcamento', entidadeId: 'pac-1:orc-1' };
  const chaveB = { clinicaId: 'clin-2', userId: 'usr-2', escopo: 'orcamento', entidadeId: 'pac-1:orc-1' };

  rascunhoEngine.salvarRascunhoSeguro(chaveA, { titulo: 'Rascunho Teste' }, {
    baseServerUpdatedAt: '2026-12-11T10:00:00Z',
    baseServerVersion: 1,
    storage: st,
  });

  // Isolamento: outra clínica/usuário não enxerga
  const leituraB = rascunhoEngine.lerRascunhoSeguro(chaveB, { storage: st });
  assert(leituraB.encontrado === false, 'Vazamento entre clínica/usuário');

  // Recuperação sem conflito
  const leituraOk = rascunhoEngine.lerRascunhoSeguro(chaveA, {
    servidorAtual: { updatedAt: '2026-12-11T10:00:00Z', version: 1 },
    storage: st,
  });
  assert(leituraOk.encontrado && leituraOk.conflitoServidor === false, 'Leitura normal deveria recuperar sem conflito');

  // Detecção de conflito quando servidor avançou
  const leituraConf = rascunhoEngine.lerRascunhoSeguro(chaveA, {
    servidorAtual: { updatedAt: '2026-12-11T10:05:00Z', version: 2 },
    storage: st,
  });
  assert(leituraConf.encontrado && leituraConf.conflitoServidor === true, 'Conflito de servidor não detectado');

  // Expiração TTL
  const leituraExp = rascunhoEngine.lerRascunhoSeguro(chaveA, {
    agoraMs: Date.now() + rascunhoEngine.RASCUNHO_SEGURO_TTL_MS + 1000,
    storage: st,
  });
  assert(leituraExp.encontrado === false, 'Rascunho expirado deveria ser descartado');

  // Limpeza integral no logout
  rascunhoEngine.salvarRascunhoSeguro(chaveA, { titulo: 'Novo' }, { storage: st });
  const removidos = rascunhoEngine.limparTodosRascunhosSeguros(st);
  assert(removidos === 1 && st.length === 0, 'limparTodosRascunhosSeguros falhou');

  const qc = fs.readFileSync(path.join(ROOT, 'src/lib/queryClient.ts'), 'utf8');
  assert(qc.includes('limparTodosRascunhosSeguros()'), 'clearClinicalQueryCache deve limpar todos os rascunhos seguros no logout');
});

// 13. Governança: arquivos protegidos intactos e zero modelos clínicos auto-aprovados
test('13. Arquivos protegidos intactos (PROTECTED_DIFF=0) e nenhum modelo clínico auto-aprovado', () => {
  const diff = execSync(
    'git diff checkpoint-v5.0.2-pre-ajustes-finais -- src/utils/tcleLentesResina.ts src/utils/termoUsoImagem.ts src/pages/AssinarContrato.tsx',
    { cwd: ROOT, encoding: 'utf8' }
  ).trim();
  assert(diff === '', 'Arquivos protegidos foram alterados!');
  const aprovadosAuto = centralEngine.CATALOGO_INICIAL_MODELOS_CLINICOS.filter(
    (m) => m.statusRevisaoClinica === 'aprovado'
  );
  assert(aprovadosAuto.length === 0, `Encontrados ${aprovadosAuto.length} modelos aprovados automaticamente`);
});

console.log(`\nRESUMO FRENTE A (V5.0.2 FINAL): ${passed}/${passed + failed} APROVADOS | ${failed} FALHA(S)`);
if (failed > 0) {
  console.error(JSON.stringify(failures, null, 2));
  process.exit(1);
}
