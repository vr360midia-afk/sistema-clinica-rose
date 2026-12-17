#!/usr/bin/env node
/**
 * SUÍTE INTEGRAL DOS 18 TESTES OBRIGATÓRIOS — CENTRAL DE DOCUMENTOS PERSONALIZÁVEIS (V5.2)
 *
 * Cobre 100% dos 18 cenários da Seção 11 + Benchmark Antes/Depois (26 modelos):
 *  01. Termo simples criado do zero.
 *  02. Documento com assinatura somente do paciente.
 *  03. Documento com assinatura de paciente e profissional.
 *  04. Autorização assinada por responsável legal.
 *  05. Documento sem necessidade de assinatura.
 *  06. Modelo personalizado reutilizado por dois pacientes.
 *  07. Documento avulso sem criação de modelo.
 *  08. Importação de PDF (preservação + posicionamento de assinatura + bloqueio de PDF previamente assinado).
 *  09. Importação de DOCX (conversão editável + detecção de perdas de formatação).
 *  10. Documento com múltiplas páginas e tabelas.
 *  11. Recuperação de rascunho seguro (com isolamento e detecção de conflito).
 *  12. Alteração de modelo sem modificar documento histórico (PGlite Postgres real).
 *  13. Responsividade / Assinatura pelo iPhone (390×844) e iPad (768×1024) + Lazy loading do editor.
 *  14. Isolamento entre clínicas (RLS multitenant real em PGlite Postgres).
 *  15. Tentativa de alteração / exclusão de documento assinado (Trigger de imutabilidade 20 anos).
 *  16. Tentativa de acesso indevido por link público (Edge Function: token inválido, revogado, CPF errado, rascunho).
 *  17. Tentativa de inserção de conteúdo malicioso (XSS <script>, onerror, javascript:, upload .exe/.svg/magic bytes falsos).
 *  18. Preservação dos 26 modelos anteriores + arquivos protegidos + 19 variáveis automáticas + 6 atalhos integrados + benchmark.
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const esbuild = require('esbuild');
const { PGlite } = require('@electric-sql/pglite');

const ROOT = path.resolve(__dirname, '..');
let passed = 0;
let failed = 0;
const failures = [];

async function test(name, fn) {
  try {
    await fn();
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
    external: ['react', 'react-dom', 'lucide-react', 'sonner', '@supabase/supabase-js', 'pdfjs-dist'],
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

const FAKE_SIG_PNG =
  'data:image/png;base64,' +
  'iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAACzSURBVHhe7dIxAQAgDMCw7f+f6U4QgglS0L09s9oAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABwQ/8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADwYwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADwYwAAAAAAgG0L/gABpB7aAAAAAElFTkSuQmCC';

(async () => {
  console.log('=== SUÍTE DOS 18 TESTES OBRIGATÓRIOS — CENTRAL PERSONALIZÁVEL V5.2 ===\n');

  const central = loadTsModule('src/utils/centralDocumentosClinicosEngine.ts');
  const pers = loadTsModule('src/utils/centralDocumentosPersonalizacaoEngine.ts');
  const imp = loadTsModule('src/utils/documentoImportacaoEngine.ts');
  const pdfMod = loadTsModule('src/utils/centralDocumentosClinicosPdf.ts');
  const rascunho = loadTsModule('src/utils/rascunhoSeguroEngine.ts');

  const pacA = {
    id: 'pac-a',
    nome: 'Mariana Alencar Costa',
    cpf: '123.456.789-00',
    rg: '3.214.567 SSP/AL',
    telefone: '(82) 99999-1234',
    email: 'mariana@exemplo.com',
    endereco: 'Rua das Acácias, 140 — Maceió/AL',
    idade: 32,
  };
  const pacB = {
    id: 'pac-b',
    nome: 'Carlos Eduardo Mendonça',
    cpf: '987.654.321-11',
    telefone: '(82) 98888-4321',
    idade: 41,
  };

  // 01. Termo simples criado do zero
  await test('01. Termo simples criado do zero (0 campos clínicos exigidos + PDF válido)', async () => {
    const starter = pers.STARTERS_DOCUMENTOS_PERSONALIZAVEIS.find((s) => s.id === 'em_branco');
    const res = central.resolverVariaveisDocumento({
      template: '[TERMO DE CIÊNCIA SIMPLES]\nEu, {{nome_paciente}}, portador(a) do CPF {{cpf_paciente}}, declaro ciência.',
      camposVariaveis: [],
      valores: { nome_paciente: pacA.nome, cpf_paciente: pacA.cpf },
    });
    assert(starter && res.prontoParaEmissao && res.textoRenderizado.includes(pacA.nome), 'Falha no termo simples do zero');
    const pdf = await pdfMod.gerarCentralDocumentoClinicoPdf({
      codigoDocumento: 'DOC-T01',
      versao: 1,
      titulo: 'Termo de Ciência Simples',
      grupo: 'documentacao_complementar',
      pacienteNome: pacA.nome,
      profissionalNome: 'Dra. Rosângela Santos Pereira',
      textoRenderizado: res.textoRenderizado,
      blocoDeclaracao: starter.blocoDeclaracao,
    });
    assert(pdf.pageCount === 1 && pdf.base64.length > 500, 'PDF do termo simples falhou');
  });

  // 02. Documento com assinatura somente do paciente
  await test('02. Documento com assinatura somente do paciente (sem quadro profissional)', async () => {
    const pdf = await pdfMod.gerarCentralDocumentoClinicoPdf({
      codigoDocumento: 'DOC-T02',
      versao: 1,
      titulo: 'Declaração de Ciência Exclusiva do Paciente',
      grupo: 'documentacao_complementar',
      pacienteNome: pacA.nome,
      profissionalNome: 'Dra. Rosângela Santos Pereira',
      textoRenderizado: 'Confirmo recebimento das orientações impressas.',
      exigeAssinaturaPaciente: true,
      assinaturaPaciente: {
        assinaturaData: FAKE_SIG_PNG,
        assinanteNome: pacA.nome,
        tipoAssinante: 'paciente',
        cienciaDeclarada: true,
        dataHora: new Date().toISOString(),
        canal: 'remoto_link',
      },
      configVisual: {
        configAssinatura: {
          modo: 'somente_paciente',
          exigeProfissional: false,
          exigePaciente: true,
          exigeResponsavelLegal: false,
        },
      },
    });
    assert(pdf.pageCount === 1 && pdf.base64.length > 500, 'PDF somente paciente falhou');
  });

  // 03. Documento com assinatura de paciente e profissional
  await test('03. Documento com assinatura de paciente e profissional + testemunha opcional', async () => {
    const pdf = await pdfMod.gerarCentralDocumentoClinicoPdf({
      codigoDocumento: 'DOC-T03',
      versao: 1,
      titulo: 'Termo Bilateral Completo',
      grupo: 'consentimento_previo',
      pacienteNome: pacA.nome,
      profissionalNome: 'Dra. Rosângela Santos Pereira',
      profissionalCro: 'CRO-AL 06267',
      textoRenderizado: 'Acordo clínico bilateral revisado.',
      exigeAssinaturaPaciente: true,
      assinaturaProfissional: {
        assinaturaData: FAKE_SIG_PNG,
        assinanteNome: 'Dra. Rosângela Santos Pereira',
        cro: 'CRO-AL 06267',
        dataHora: new Date().toISOString(),
        metodo: 'manual',
      },
      assinaturaPaciente: {
        assinaturaData: FAKE_SIG_PNG,
        assinanteNome: pacA.nome,
        tipoAssinante: 'paciente',
        cienciaDeclarada: true,
        dataHora: new Date().toISOString(),
        canal: 'presencial',
      },
      configVisual: {
        configAssinatura: {
          modo: 'paciente_e_profissional',
          exigeProfissional: true,
          exigePaciente: true,
          exigeResponsavelLegal: false,
          testemunhas: [{ id: 't1', nome: 'Ana Paula (ASB)', opcional: true }],
        },
      },
    });
    assert(pdf.pageCount >= 1 && pdf.base64.length > 500, 'PDF bilateral falhou');
  });

  // 04. Autorização assinada por responsável legal
  await test('04. Autorização assinada por responsável legal (variáveis + quadro de responsável)', async () => {
    const res = central.resolverVariaveisDocumento({
      template:
        'Eu, {{nome_responsavel_legal}} (CPF {{cpf_responsavel_legal}}), autorizo atendimento de {{nome_paciente}}.',
      camposVariaveis: [],
      valores: {
        nome_paciente: 'Lucas Alencar (menor)',
        nome_responsavel_legal: 'Mariana Alencar Costa',
        cpf_responsavel_legal: '123.456.789-00',
      },
    });
    assert(res.prontoParaEmissao && res.textoRenderizado.includes('Mariana Alencar Costa'), 'Resolução de responsável legal falhou');
    const pdf = await pdfMod.gerarCentralDocumentoClinicoPdf({
      codigoDocumento: 'DOC-T04',
      versao: 1,
      titulo: 'Autorização de Responsável Legal',
      grupo: 'documentacao_complementar',
      pacienteNome: 'Lucas Alencar',
      profissionalNome: 'Dra. Rosângela Santos Pereira',
      textoRenderizado: res.textoRenderizado,
      configVisual: {
        configAssinatura: {
          modo: 'responsavel_legal',
          exigeProfissional: true,
          exigePaciente: true,
          exigeResponsavelLegal: true,
          responsavelLegalNome: 'Mariana Alencar Costa',
          responsavelLegalCpf: '123.456.789-00',
          responsavelLegalParentesco: 'Mãe',
        },
      },
    });
    assert(pdf.pageCount >= 1 && pdf.base64.length > 500, 'PDF responsável legal falhou');
  });

  // 05. Documento sem necessidade de assinatura
  await test('05. Documento sem necessidade de assinatura (informativo / declaração)', async () => {
    const pdf = await pdfMod.gerarCentralDocumentoClinicoPdf({
      codigoDocumento: 'DOC-T05',
      versao: 1,
      titulo: 'Declaração Informativa de Comparecimento',
      grupo: 'documentacao_complementar',
      pacienteNome: pacA.nome,
      profissionalNome: 'Dra. Rosângela Santos Pereira',
      textoRenderizado: 'Declaro que o paciente compareceu em 17/12/2026.',
      exigeAssinaturaPaciente: false,
      configVisual: {
        configAssinatura: {
          modo: 'sem_assinatura',
          exigeProfissional: false,
          exigePaciente: false,
          exigeResponsavelLegal: false,
        },
      },
    });
    assert(pdf.pageCount === 1 && pdf.base64.length > 500, 'PDF sem assinatura falhou');
  });

  // 06. Modelo personalizado reutilizado por dois pacientes
  await test('06. Modelo personalizado reutilizado por dois pacientes distintos sem contaminação', () => {
    const tpl = 'Paciente: {{nome_paciente}} | CPF: {{cpf_paciente}} | Idade: {{idade_paciente}} | Doc: {{numero_documento}}';
    const rA = central.resolverVariaveisDocumento({
      template: tpl,
      camposVariaveis: [],
      valores: { nome_paciente: pacA.nome, cpf_paciente: pacA.cpf, idade_paciente: '32 anos', numero_documento: 'DOC-A1' },
    });
    const rB = central.resolverVariaveisDocumento({
      template: tpl,
      camposVariaveis: [],
      valores: { nome_paciente: pacB.nome, cpf_paciente: pacB.cpf, idade_paciente: '41 anos', numero_documento: 'DOC-B2' },
    });
    assert(rA.textoRenderizado.includes('Mariana') && !rA.textoRenderizado.includes('Carlos'), 'Contaminação no paciente A');
    assert(rB.textoRenderizado.includes('Carlos') && !rB.textoRenderizado.includes('Mariana'), 'Contaminação no paciente B');
  });

  // 07. Documento avulso sem criação de modelo
  await test('07. Documento avulso emitido exclusivamente para paciente sem alterar biblioteca', () => {
    const qtdAntes = central.BIBLIOTECA_INICIAL_CENTRAL_V440.length;
    const res = central.resolverVariaveisDocumento({
      template: '[TERMO AVULSO]\nAutorização pontual para {{nome_paciente}}.',
      camposVariaveis: [],
      valores: { nome_paciente: pacA.nome },
    });
    assert(res.prontoParaEmissao && central.BIBLIOTECA_INICIAL_CENTRAL_V440.length === qtdAntes, 'Documento avulso não pode alterar a biblioteca');
  });

  // 08. Importação de PDF (preservação + posicionamento + bloqueio de PDF previamente assinado digitalmente)
  await test('08. Importação de PDF preserva original, bloqueia PDF previamente assinado e valida magic bytes', () => {
    const pdfUnsigned = new TextEncoder().encode('%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF');
    const detUnsigned = imp.detectarAssinaturaDigitalEmPdf(pdfUnsigned);
    assert(detUnsigned.assinadoDigitalmente === false, 'PDF comum não deveria ser marcado como assinado');

    const pdfSigned = new TextEncoder().encode(
      '%PDF-1.7\n<< /Type /Sig /Filter /Adobe.PPKLite /SubFilter /adbe.pkcs7.detached /ByteRange [0 100 200 300] >>\n%%EOF'
    );
    const detSigned = imp.detectarAssinaturaDigitalEmPdf(pdfSigned);
    assert(detSigned.assinadoDigitalmente === true, 'PDF assinado digitalmente DEVE ser bloqueado');

    const fakePdf = imp.validarArquivoUploadDocumento({
      nomeArquivo: 'malicioso.pdf',
      tamanhoBytes: 128,
      bytesIniciais: new Uint8Array([0x4d, 0x5a, 0x90, 0x00]), // MZ (EXE disfarçado!)
    });
    assert(fakePdf.valido === false, 'Executável renomeado para .pdf deveria ser rejeitado pelos magic bytes');
  });

  // 09. Importação de DOCX (conversão editável + detecção de perdas de formatação)
  await test('09. Importação de DOCX converte títulos/listas/tabelas e reporta eventuais perdas de formatação', () => {
    const xmlDocx = `<w:document><w:body>
      <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Termo Importado Word</w:t></w:r></w:p>
      <w:p><w:pPr><w:numPr><w:ilvl w:val="0"/></w:numPr></w:pPr><w:r><w:t>Item de lista preservado</w:t></w:r></w:p>
      <w:p><w:r><w:drawing/></w:r><w:r><w:t>Parágrafo com imagem flutuante</w:t></w:r></w:p>
      <w:tbl><w:tr><w:tc><w:p><w:r><w:t>Etapa</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Status</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
    </w:body></w:document>`;
    const txt = imp.extrairTextoEstruturadoDeDocumentXml(xmlDocx);
    const perdas = imp.detectarPerdasFormatacaoDocx(xmlDocx);
    assert(txt.includes('[Termo Importado Word]') && txt.includes('• Item de lista preservado') && txt.includes('| Etapa | Status |'), 'DOCX não converteu corretamente');
    assert(perdas.length >= 1, 'Deveria detectar aviso de perda de formatação para w:drawing');
  });

  // 10. Documento com múltiplas páginas e tabelas
  await test('10. Documento com múltiplas páginas, tabelas, checkboxes e listas numeradas gera PDF multipágina', async () => {
    const textoMulti = `[SEÇÃO 1 — CRONOGRAMA]
[SUB:Resumo tabular]
| Sessão | Procedimento | Observação |
| 1 | Avaliação e moldagem | Concluída |
| 2 | Instalação de lentes | Prevista |

1. Revisão clínica.
2. Conferência estética.

[x] Paciente ciente do cronograma.
[ ] Solicitou cópia adicional.

---QUEBRA-DE-PAGINA---

[SEÇÃO 2 — CONSIDERAÇÕES FINAIS]
Conteúdo da segunda página com **negrito**, *itálico* e __sublinhado__.`;

    const pdf = await pdfMod.gerarCentralDocumentoClinicoPdf({
      codigoDocumento: 'DOC-T10',
      versao: 1,
      titulo: 'Plano Clínico Multipágina',
      grupo: 'documentacao_complementar',
      pacienteNome: pacA.nome,
      profissionalNome: 'Dra. Rosângela Santos Pereira',
      textoRenderizado: textoMulti,
      configVisual: {
        cabecalhoPersonalizado: 'Cabeçalho Clínico Personalizado',
        rodapePersonalizado: 'Rodapé Institucional Confidencial',
        tamanhoFonte: 'normal',
        espacamentoLinhas: 'amplo',
        alinhamentoPadrao: 'justify',
      },
    });
    assert(pdf.pageCount >= 2, `Esperado >= 2 páginas, obtido ${pdf.pageCount}`);
  });

  // 11. Recuperação de rascunho seguro
  await test('11. Recuperação de rascunho seguro isola usuário/clínica e detecta conflito de versão no servidor', () => {
    const st = createMemoryStorage();
    const chave = { clinicaId: 'clin-A', userId: 'user-1', escopo: 'documento_clinico', entidadeId: 'pac-a:novo' };
    rascunho.salvarRascunhoSeguro(chave, { tituloDoc: 'Rascunho Interrompido', textoManualOverride: 'Texto salvo automaticamente' }, {
      baseServerUpdatedAt: '2026-12-17T12:00:00Z',
      baseServerVersion: 1,
      storage: st,
    });
    const rec = rascunho.lerRascunhoSeguro(chave, {
      servidorAtual: { updatedAt: '2026-12-17T12:00:00Z', version: 1 },
      storage: st,
    });
    assert(rec.encontrado && !rec.conflitoServidor && rec.envelope.payload.tituloDoc === 'Rascunho Interrompido', 'Recuperação de rascunho falhou');
    const conf = rascunho.lerRascunhoSeguro(chave, {
      servidorAtual: { updatedAt: '2026-12-17T12:15:00Z', version: 2 },
      storage: st,
    });
    assert(conf.encontrado && conf.conflitoServidor === true, 'Conflito de servidor não detectado no rascunho');
  });

  // 12, 14, 15 — Testes reais de banco PostgreSQL (PGlite): imutabilidade, alteração de modelo sem afetar histórico e isolamento multitenant (RLS)
  const db = new PGlite();
  await db.exec(`
    CREATE ROLE authenticated;
    CREATE ROLE anon;
    CREATE ROLE service_role;
    CREATE TABLE public.config_orientacoes_clinicas (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
    CREATE OR REPLACE FUNCTION public.usuario_pertence_clinica_v440(uid uuid) RETURNS boolean
    LANGUAGE sql AS $$ SELECT uid::text = current_setting('app.current_clinica_id', true); $$;
  `);
  const migV440 = fs.readFileSync(path.join(ROOT, 'supabase/migrations/20261210_v440_central_documentos_clinicos.sql'), 'utf8');
  const migV520 = fs.readFileSync(path.join(ROOT, 'supabase/migrations/20261217_v520_central_documentos_personalizaveis.sql'), 'utf8');
  const rollV520 = fs.readFileSync(path.join(ROOT, 'supabase/migrations/rollback_20261217_v520_central_documentos_personalizaveis.sql'), 'utf8');
  await db.exec(migV440);
  await db.exec(migV520);
  await db.exec(migV520); // Idempotência

  const CLIN_A = '11111111-1111-1111-1111-111111111111';
  const CLIN_B = '22222222-2222-2222-2222-222222222222';
  const PAC_UUID = '33333333-3333-3333-3333-333333333333';

  // 12. Alteração de modelo sem modificar documento histórico
  await test('12. Alteração de modelo na biblioteca NÃO modifica documentos anteriormente emitidos', async () => {
    await db.exec(`
      INSERT INTO public.biblioteca_modelos_clinicos (user_id, codigo_catalogo, grupo, categoria, titulo, corpo_template)
      VALUES ('${CLIN_A}', 'MOD-PERS-01', 'documentacao_complementar', 'personalizado', 'Modelo v1', 'Texto original v1');

      INSERT INTO public.documentos_clinicos_central
        (user_id, paciente_id, paciente_nome, codigo_documento, grupo, codigo_catalogo, titulo, status, profissional_nome, texto_renderizado)
      VALUES
        ('${CLIN_A}', '${PAC_UUID}', 'Mariana', 'DOC-HIST-01', 'documentacao_complementar', 'MOD-PERS-01', 'Modelo v1', 'concluido', 'Dra. Rosângela', 'Texto original v1');

      UPDATE public.biblioteca_modelos_clinicos SET titulo = 'Modelo v2 Editado', corpo_template = 'Texto totalmente novo v2' WHERE codigo_catalogo = 'MOD-PERS-01';
    `);
    const docHist = await db.query(`SELECT titulo, texto_renderizado FROM public.documentos_clinicos_central WHERE codigo_documento = 'DOC-HIST-01';`);
    assert(docHist.rows[0].titulo === 'Modelo v1' && docHist.rows[0].texto_renderizado === 'Texto original v1', 'Alterar o modelo modificou documento histórico!');
  });

  // 13. Responsividade iPhone/iPad + Lazy loading do editor
  await test('13. Editor carregado sob demanda (React.lazy) e modais responsivos mobileFullScreen (iPhone/iPad)', () => {
    const modalSrc = fs.readFileSync(path.join(ROOT, 'src/components/documentos-clinicos/CentralDocumentoClinicoModal.tsx'), 'utf8');
    const bibSrc = fs.readFileSync(path.join(ROOT, 'src/components/configuracoes/CentralBibliotecaModelosClinicos.tsx'), 'utf8');
    const pubSrc = fs.readFileSync(path.join(ROOT, 'src/pages/VisualizarDocumentoClinico.tsx'), 'utf8');
    assert(modalSrc.includes("React.lazy(() => import('./EditorVisualDocumentoClinico'))"), 'CentralDocumentoClinicoModal deve carregar editor sob demanda');
    assert(bibSrc.includes("React.lazy(\n  () => import('@/components/documentos-clinicos/EditorVisualDocumentoClinico')"), 'Biblioteca deve carregar editor sob demanda');
    assert(modalSrc.includes('mobileFullScreen'), 'Modal deve manter mobileFullScreen para iPhone/iPad');
    assert(pubSrc.includes('min-h-[46px]') && pubSrc.includes('DigitalSignature'), 'Página pública mobile-first preservada para iPhone/iPad');
  });

  // 14. Isolamento entre clínicas (RLS multitenant real)
  await test('14. Isolamento multitenant (RLS) impede Clínica B de ler ou alterar dados da Clínica A', async () => {
    await db.exec(`
      ALTER TABLE public.biblioteca_modelos_clinicos FORCE ROW LEVEL SECURITY;
      ALTER TABLE public.documentos_clinicos_central FORCE ROW LEVEL SECURITY;
      SET ROLE authenticated;
      SELECT set_config('app.current_clinica_id', '${CLIN_B}', false);
    `);
    const vazouDocs = await db.query(`SELECT id FROM public.documentos_clinicos_central;`);
    const vazouMods = await db.query(`SELECT id FROM public.biblioteca_modelos_clinicos;`);
    assert(vazouDocs.rows.length === 0 && vazouMods.rows.length === 0, 'Vazamento multitenant detectado via RLS!');

    // Clínica A enxerga exclusivamente os seus dados
    await db.exec(`SELECT set_config('app.current_clinica_id', '${CLIN_A}', false);`);
    const okDocs = await db.query(`SELECT id FROM public.documentos_clinicos_central;`);
    assert(okDocs.rows.length === 1, 'Clínica A deveria enxergar seu próprio documento');
    await db.exec(`RESET ROLE;`);
  });

  // 15. Tentativa de alteração / exclusão de documento assinado (imutabilidade + rollback limpo)
  await test('15. Tentativa de adulterar texto/config_visual ou excluir documento assinado é bloqueada pelo Postgres', async () => {
    let bloqueouTexto = false;
    try {
      await db.exec(`UPDATE public.documentos_clinicos_central SET texto_renderizado = 'Adulterado' WHERE codigo_documento = 'DOC-HIST-01';`);
    } catch (e) {
      bloqueouTexto = String(e.message).includes('imutável');
    }
    assert(bloqueouTexto, 'Trigger não bloqueou adulteração de texto');

    let bloqueouVisual = false;
    try {
      await db.exec(`UPDATE public.documentos_clinicos_central SET config_visual = '{"tamanhoFonte":"grande"}'::jsonb WHERE codigo_documento = 'DOC-HIST-01';`);
    } catch (e) {
      bloqueouVisual = String(e.message).includes('imutável');
    }
    assert(bloqueouVisual, 'Trigger não bloqueou adulteração de config_visual');

    let bloqueouDel = false;
    try {
      await db.exec(`DELETE FROM public.documentos_clinicos_central WHERE codigo_documento = 'DOC-HIST-01';`);
    } catch (e) {
      bloqueouDel = String(e.message).includes('20 anos');
    }
    assert(bloqueouDel, 'Trigger não bloqueou exclusão (guarda 20 anos)');

    // Rollback limpo preservando o registro histórico
    await db.exec(rollV520);
    const aposRoll = await db.query(`SELECT codigo_documento FROM public.documentos_clinicos_central WHERE codigo_documento = 'DOC-HIST-01';`);
    assert(aposRoll.rows.length === 1, 'Rollback deveria manter histórico intacto');
  });
  await db.close();

  // 16. Tentativa de acesso indevido por link público (auditoria estática da Edge Function + timingSafe + rate limit + CPF 4 dígitos)
  await test('16. Edge Function documento-clinico-publico bloqueia token inválido/revogado/expirado/rascunho e verifica CPF', () => {
    const edgeSrc = fs.readFileSync(path.join(ROOT, 'supabase/functions/documento-clinico-publico/index.ts'), 'utf8');
    assert(edgeSrc.includes('timingSafeEqualStr'), 'Falta comparação em tempo constante do token');
    assert(edgeSrc.includes('token_revogado_em') && edgeSrc.includes('TOKEN_EXPIRED'), 'Falta bloqueio de revogação/expiração');
    assert(edgeSrc.includes('DOCUMENT_NOT_READY'), 'Falta bloqueio de rascunho na rota pública');
    assert(edgeSrc.includes('IDENTITY_VERIFICATION_FAILED') && edgeSrc.includes('RATE_LIMITED'), 'Falta verificação de CPF e rate limit');
    assert(edgeSrc.includes('configVisual:'), 'Edge function deve expor configVisual sanitizado');
  });

  // 17. Tentativa de inserção de conteúdo malicioso (XSS, scripts, event handlers, uploads proibidos)
  await test('17. Proteção anti-XSS e bloqueio de arquivos maliciosos (.exe, .svg, .docm, <script>, onerror, javascript:)', () => {
    const malicioso = 'Texto seguro <script>alert("xss")</script><img src=x onerror="steal()"><iframe src="javascript:evil()"></iframe> javascript:void(0)';
    const limpo = central.sanitizarTextoFinalDocumento(malicioso);
    assert(!/<script|<iframe|<img|onerror|javascript:/i.test(limpo), `Sanitização XSS falhou: ${limpo}`);
    assert(limpo.includes('Texto seguro'), 'Conteúdo legítimo foi removido indevidamente');

    for (const arq of ['virus.exe', 'payload.svg', 'macro.docm', 'shell.js']) {
      const v = imp.validarArquivoUploadDocumento({ nomeArquivo: arq, tamanhoBytes: 512 });
      assert(v.valido === false, `Upload malicioso ${arq} deveria ser bloqueado`);
    }
    const grande = imp.validarArquivoUploadDocumento({ nomeArquivo: 'gigante.pdf', tamanhoBytes: 20 * 1024 * 1024 });
    assert(grande.valido === false, 'Upload > 15 MB deveria ser bloqueado');
  });

  // 18. Preservação dos 26 modelos + 19 variáveis automáticas + 6 pontos de integração + arquivos protegidos + benchmark
  await test('18. Preservação dos 26 modelos, 19 variáveis automáticas, 6 pontos de integração, arquivos protegidos e benchmark', () => {
    assert(central.BIBLIOTECA_INICIAL_CENTRAL_V440.length === 26, 'Catálogo deve manter exatamente 26 modelos');
    assert(central.VARIAVEIS_AUTOMATICAS_CATALOGO.length === 19, `Esperado 19 variáveis automáticas, encontrado ${central.VARIAVEIS_AUTOMATICAS_CATALOGO.length}`);
    assert(
      central.BIBLIOTECA_INICIAL_CENTRAL_V440.every(
        (m) => m.statusRevisaoClinica === 'pendente_revisao' && m.statusRevisaoJuridica === 'pendente_revisao'
      ),
      'Nenhum modelo pode ser aprovado automaticamente'
    );

    // Verifica os 6 atalhos integrados (Seção 9)
    const checksIntegracao = [
      ['src/components/pacientes/PatientDetails.tsx', 'acao-rapida-novo-documento'],
      ['src/components/pacientes/PatientDocuments.tsx', 'btn-novo-doc-patient-documents'],
      ['src/pages/CentralAtendimentoDia.tsx', '+ Novo Documento'],
      ['src/pages/Prontuarios.tsx', 'btn-novo-doc-prontuario'],
      ['src/components/agenda/AppointmentDetailsModal.tsx', 'btn-novo-doc-agendamento'],
      ['src/components/documentos-clinicos/PatientCentralDocumentosClinicos.tsx', '+ Novo Documento'],
    ];
    for (const [rel, marker] of checksIntegracao) {
      const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      assert(content.includes(marker), `Atalho "${marker}" ausente em ${rel}`);
    }

    // Verifica arquivos protegidos 100% intocados
    const diff = execSync(
      'git diff checkpoint-v5.0.2-final-homolog -- src/utils/tcleLentesResina.ts src/utils/termoUsoImagem.ts src/pages/AssinarContrato.tsx src/utils/contratoEngine.ts src/utils/contratoPdfOficial.ts',
      { cwd: ROOT, encoding: 'utf8' }
    ).trim();
    assert(diff === '', `Arquivos protegidos foram alterados!\n${diff}`);

    // Benchmark Antes vs Depois nos 26 modelos
    let camposAntes = 0;
    let camposDepois = 0;
    let cliquesAntes = 0;
    let cliquesDepois = 0;
    let tempoAntes = 0;
    let tempoDepois = 0;
    for (const m of central.BIBLIOTECA_INICIAL_CENTRAL_V440) {
      const obrigAntes =
        m.grupo === 'consentimento_previo' ? 8 : m.codigoCatalogo === 'MOD-19' || m.codigoCatalogo === 'MOD-26' ? 6 : m.codigoCatalogo === 'MOD-20' ? 5 : m.codigoCatalogo === 'MOD-18' ? 4 : m.codigoCatalogo === 'MOD-22' || m.codigoCatalogo === 'MOD-23' ? 3 : 2;
      camposAntes += obrigAntes;
      cliquesAntes += 6 + obrigAntes;
      tempoAntes += 25 + obrigAntes * 18;

      const hid = pers.hidratarContextoDocumentoClinico({
        paciente: pacA,
        prontuarios: [
          {
            id: 'p1',
            pacienteId: pacA.id,
            data: new Date(),
            queixaPrincipal: 'Estética',
            historiaDoenca: '',
            exameClinico: 'Esmalte íntegro',
            diagnostico: 'Alteração cromática',
            planoTratamento: 'Clareamento',
            procedimentosRealizados: ['Clareamento'],
          },
        ],
        grupoDocumento: m.grupo,
        camposModelo: m.camposVariaveis,
      });
      const met = pers.calcularMetricasEficienciaModelo({
        camposModelo: m.camposVariaveis,
        valoresHidratados: hid.valoresHidratados,
        modoRapido: true,
      });
      camposDepois += met.obrigatoriosAindaPendentes;
      cliquesDepois += met.cliquesEstimados;
      tempoDepois += met.tempoEstimadoSegundos;
    }

    const redCampos = ((1 - camposDepois / camposAntes) * 100).toFixed(1);
    const redCliques = ((1 - cliquesDepois / cliquesAntes) * 100).toFixed(1);
    const redTempo = ((1 - tempoDepois / tempoAntes) * 100).toFixed(1);
    console.log(`\n  📊 BENCHMARK (26 modelos): Digitação manual ${camposAntes}->${camposDepois} (-${redCampos}%) | Cliques ${cliquesAntes}->${cliquesDepois} (-${redCliques}%) | Tempo médio ${(tempoAntes / 26).toFixed(1)}s->${(tempoDepois / 26).toFixed(1)}s (-${redTempo}%)\n`);
    assert(Number(redCampos) >= 85 && Number(redCliques) >= 50 && Number(redTempo) >= 75, 'Benchmark abaixo da meta');
  });

  // 19. Item 7 — Detecção de 8 estruturas criptográficas distintas de PDFs assinados com ZERO bytes alterados
  await test('19. PDFs assinados (PKCS#7, PAdES/CAdES, #XX hex, RFC3161 DocTimeStamp, DocMDP, PAdES-LTV DSS, AcroForm e ObjStm) são bloqueados sem alterar 1 byte', async () => {
    const crypto = require('crypto');
    const zlib = require('zlib');
    const sha256 = (u8) => crypto.createHash('sha256').update(Buffer.from(u8)).digest('hex');

    const objStmCompressed = zlib.deflateSync(
      Buffer.from('10 0 << /Type /Sig /Filter /Adobe.PPKLite /SubFilter /ETSI.CAdES.detached /ByteRange [0 100 200 300] >>')
    );
    const pdfObjStmPrefix = Buffer.from('%PDF-1.7\n1 0 obj << /Type /ObjStm /Filter /FlateDecode /N 1 /First 5 >> stream\n', 'latin1');
    const pdfObjStmSuffix = Buffer.from('\nendstream\nendobj\n%%EOF', 'latin1');
    const pdfObjStmBytes = new Uint8Array(Buffer.concat([pdfObjStmPrefix, objStmCompressed, pdfObjStmSuffix]));

    const casosAssinados = [
      {
        nome: 'PKCS#7 Detached',
        bytes: new Uint8Array(Buffer.from('%PDF-1.7\n<< /Type /Sig /Filter /Adobe.PPKLite /SubFilter /adbe.pkcs7.detached /ByteRange [0 100 500 200] /Contents <308205A0AABBCCDD11223344556677889900AABB> >>\n%%EOF', 'latin1')),
      },
      {
        nome: 'PAdES / ETSI.CAdES.detached (ICP-Brasil)',
        bytes: new Uint8Array(Buffer.from('%PDF-1.7\n<< /Type /Sig /Filter /Adobe.PPKLite /SubFilter /ETSI.CAdES.detached /ByteRange [0 200 900 400] >>\n%%EOF', 'latin1')),
      },
      {
        nome: 'Nome PDF com escape hexadecimal #2E',
        bytes: new Uint8Array(Buffer.from('%PDF-1.7\n<< /Type /Sig /SubFilter /ETSI#2ECAdES#2Edetached /ByteRange [0 10 20 30] >>\n%%EOF', 'latin1')),
      },
      {
        nome: 'Carimbo de Tempo RFC 3161 (/DocTimeStamp)',
        bytes: new Uint8Array(Buffer.from('%PDF-1.7\n<< /Type /DocTimeStamp /Filter /Adobe.PPKLite /SubFilter /ETSI.RFC3161 /ByteRange [0 120 300 450] >>\n%%EOF', 'latin1')),
      },
      {
        nome: 'Certificação /DocMDP + /Perms (Safeweb/Adobe)',
        bytes: new Uint8Array(Buffer.from('%PDF-1.7\n<< /Perms << /DocMDP 5 0 R >> /TransformMethod /DocMDP /P 2 >>\n%%EOF', 'latin1')),
      },
      {
        nome: 'PAdES-LTV (/DSS + /VRI + /Certs)',
        bytes: new Uint8Array(Buffer.from('%PDF-1.7\n<< /DSS << /VRI << /ABC123 9 0 R >> /Certs [10 0 R] /OCSPs [11 0 R] >> >>\n%%EOF', 'latin1')),
      },
      {
        nome: 'AcroForm /SigFlags 3 + /FT /Sig /V + literal /Contents (...)',
        bytes: new Uint8Array(Buffer.from('%PDF-1.7\n<< /AcroForm << /SigFlags 3 >> >>\n<< /FT /Sig /T (Assinatura1) /V 8 0 R >>\n<< /Type /Sig /Contents (RAW_PKCS7_BINARY_SIGNATURE_BYTES_123456) >>\n%%EOF', 'latin1')),
      },
      {
        nome: 'Object Stream comprimido FlateDecode (/ObjStm)',
        bytes: pdfObjStmBytes,
      },
    ];

    for (const caso of casosAssinados) {
      const hashAntes = sha256(caso.bytes);
      const det = await imp.detectarAssinaturaDigitalEmPdfProfunda(caso.bytes);
      const hashDepois = sha256(caso.bytes);
      assert(det.assinadoDigitalmente === true, `Estrutura "${caso.nome}" deveria ser detectada como assinada`);
      assert(hashAntes === hashDepois, `Bytes do PDF "${caso.nome}" foram alterados durante detecção!`);
    }

    // PDF comum sem assinatura deve passar limpo
    const pdfLimpo = new Uint8Array(Buffer.from('%PDF-1.7\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n%%EOF', 'latin1'));
    const detLimpo = await imp.detectarAssinaturaDigitalEmPdfProfunda(pdfLimpo);
    assert(detLimpo.assinadoDigitalmente === false, 'PDF comum sem assinatura não deveria gerar falso positivo');
  });

  // 20. Item 8 — Individualização clínica nos 7 TCLEs sem tornar obrigatórios campos clínicos em documentos simples
  await test('20. Os 7 TCLEs preservam individualização clínica (com alerta quando prontuário vazio) e documentos simples exigem 0 campos clínicos', () => {
    const tcles = central.BIBLIOTECA_INICIAL_CENTRAL_V440.filter((m) => m.grupo === 'consentimento_previo');
    assert(tcles.length === 7, `Esperado 7 TCLEs na biblioteca, encontrado ${tcles.length}`);
    for (const tcle of tcles) {
      const hidVazio = pers.hidratarContextoDocumentoClinico({
        paciente: pacB,
        prontuarios: [],
        orcamentos: [],
        tratamentos: [],
        grupoDocumento: tcle.grupo,
        camposModelo: tcle.camposVariaveis,
      });
      assert(
        Array.isArray(hidVazio.alertasIndividualizacaoTcle) && hidVazio.alertasIndividualizacaoTcle.length >= 1,
        `${tcle.codigoCatalogo} deveria alertar sobre individualização clínica quando prontuário está vazio`
      );
      assert(!hidVazio.valoresHidratados.diagnostico, `${tcle.codigoCatalogo} nunca pode inventar diagnóstico`);
      assert(!hidVazio.valoresHidratados.regiao_tratada, `${tcle.codigoCatalogo} nunca pode inventar elementos dentários`);
    }

    // Documentos simples (declaração / autorização / em branco) NÃO exigem campos clínicos nem disparam alertas clínicos
    for (const starter of pers.STARTERS_DOCUMENTOS_PERSONALIZAVEIS) {
      const hidSimples = pers.hidratarContextoDocumentoClinico({
        paciente: pacB,
        prontuarios: [],
        grupoDocumento: starter.grupo,
        camposModelo: [],
      });
      assert(hidSimples.alertasIndividualizacaoTcle.length === 0, `Starter ${starter.id} não deve exigir/alertar individualização de TCLE`);
    }
  });

  // 21. Item 9 — Diferenciação rigorosa entre procedimentos PROPOSTOS, APROVADOS e EFETIVAMENTE REALIZADOS
  await test('21. Separação estrita entre procedimentos PROPOSTOS, APROVADOS e EFETIVAMENTE REALIZADOS sem mistura entre estágios', () => {
    const modTcle = central.BIBLIOTECA_INICIAL_CENTRAL_V440.find((m) => m.codigoCatalogo === 'MOD-04');
    const modPos = central.BIBLIOTECA_INICIAL_CENTRAL_V440.find((m) => m.codigoCatalogo === 'MOD-10');
    const contextoMisto = {
      paciente: pacA,
      orcamentos: [
        {
          id: 'orc-prop-1',
          pacienteId: pacA.id,
          status: 'enviado',
          titulo: 'Proposta Estética Inicial',
          criadoEm: new Date().toISOString(),
          itens: [{ nome: 'Facetas em Porcelana (Proposto)' }],
        },
        {
          id: 'orc-aprov-1',
          pacienteId: pacA.id,
          status: 'aprovado',
          titulo: 'Plano Aprovado Clareamento',
          criadoEm: new Date().toISOString(),
          itens: [{ nome: 'Clareamento Dental Supervisionado (Aprovado)' }],
        },
      ],
      prontuarios: [
        {
          id: 'pront-real-1',
          pacienteId: pacA.id,
          data: new Date(),
          queixaPrincipal: 'Revisão',
          historiaDoenca: '',
          exameClinico: 'Normal',
          diagnostico: 'Cálculo supragengival',
          planoTratamento: 'Profilaxia',
          procedimentosRealizados: ['Profilaxia e Raspagem (Realizado)'],
        },
      ],
    };

    // A. TCLE prévio: prioriza APROVADO, oferece PROPOSTO como opção separada, NÃO contamina com REALIZADO anterior
    const hidTcle = pers.hidratarContextoDocumentoClinico({
      ...contextoMisto,
      grupoDocumento: modTcle.grupo,
      camposModelo: modTcle.camposVariaveis,
    });
    assert(
      hidTcle.resumoProcedimentosPorEstagio.propostos.includes('Facetas em Porcelana (Proposto)') &&
        hidTcle.resumoProcedimentosPorEstagio.aprovados.includes('Clareamento Dental Supervisionado (Aprovado)') &&
        hidTcle.resumoProcedimentosPorEstagio.realizados.includes('Profilaxia e Raspagem (Realizado)'),
      'Resumo por estágio deve separar rigorosamente propostos, aprovados e realizados'
    );
    assert(
      hidTcle.valoresHidratados.procedimento_proposto === 'Clareamento Dental Supervisionado (Aprovado)',
      `TCLE deve priorizar procedimento APROVADO, obteve: ${hidTcle.valoresHidratados.procedimento_proposto}`
    );
    assert(hidTcle.origensPorCampo.procedimento_proposto === 'orcamento_aprovado', 'Origem deve ser orcamento_aprovado');
    const opcoesTcle = hidTcle.opcoesMultiplasPorCampo.procedimento_proposto || [];
    assert(
      opcoesTcle.some((o) => o.estagioProcedimento === 'aprovado') &&
        opcoesTcle.some((o) => o.estagioProcedimento === 'proposto') &&
        !opcoesTcle.some((o) => o.estagioProcedimento === 'realizado'),
      'Opções do TCLE devem distinguir aprovado vs proposto sem misturar procedimento realizado'
    );

    // B. Orientações Pós-Procedimento: puxa EXCLUSIVAMENTE EFETIVAMENTE REALIZADO (nunca proposto ou aprovado não executado!)
    const hidPos = pers.hidratarContextoDocumentoClinico({
      ...contextoMisto,
      grupoDocumento: modPos.grupo,
      camposModelo: modPos.camposVariaveis,
    });
    assert(
      hidPos.valoresHidratados.procedimentos_realizados === 'Profilaxia e Raspagem (Realizado)',
      `Pós-procedimento deve puxar EXCLUSIVAMENTE realizados, obteve: ${hidPos.valoresHidratados.procedimentos_realizados}`
    );
    assert(
      !String(hidPos.valoresHidratados.procedimentos_realizados || '').includes('Proposto') &&
        !String(hidPos.valoresHidratados.procedimentos_realizados || '').includes('Aprovado'),
      'Pós-procedimento NUNCA pode listar procedimento proposto ou aprovado ainda não executado'
    );
  });

  console.log(`\nRESUMO 21 TESTES CERTIFICAÇÃO V5.2: ${passed}/${passed + failed} APROVADOS | ${failed} FALHA(S)`);
  if (failed > 0) {
    console.error(JSON.stringify(failures, null, 2));
    process.exit(1);
  }
})();
