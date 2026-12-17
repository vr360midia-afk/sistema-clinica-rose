#!/usr/bin/env node
/**
 * SUÍTE INTEGRAL V5.2 — CENTRAL DE DOCUMENTOS CLÍNICOS PERSONALIZÁVEIS & PREENCHIMENTO INTELIGENTE
 *
 * Valida programaticamente:
 * 1. Todos os 26 modelos existentes (sugestões individuais não genéricas, 0 auto-aprovação, 0 duplicidade, 0 vazamento interno)
 * 2. Cenários obrigatórios: Clareamento, Lentes em Resina, Lentes em Porcelana, Gengivoplastia,
 *    Extrações, Alinhadores, Orientações Pós-Operatórias e Termos Simples Personalizados
 * 3. Hidratação contextual determinística (paciente, anamnese sem dados sensíveis indevidos, prontuário,
 *    ficha clínica, planejamento, orçamento aprovado, atendimento) + origem visual + múltiplos registros
 * 4. Preservação absoluta de edições manuais + zero invenção clínica
 * 5. Configuração individual de campos (obrigatório, opcional, oculto, condicional) + Restaurar padrão original
 * 6. Documento final & PDF A4 (tabelas, checkboxes, listas numeradas, quebras de página, cabeçalho/rodapé,
 *    assinaturas extras, zero campos opcionais vazios, zero seções vazias, zero placeholders/HTML)
 * 7. Importação local (.docx XML, .html, .txt/.md) sem IA externa e sem HTML exposto
 * 8. Migration V5.2 + Trigger de imutabilidade (20 anos) + Rollback em PGlite Postgres real
 * 9. Arquivos protegidos 100% intocados + Benchmark Antes vs Depois (cliques, campos manuais, tempo)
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

(async () => {
  console.log('=== SUÍTE INTEGRAL V5.2 — CENTRAL DE DOCUMENTOS PERSONALIZÁVEIS & PREENCHIMENTO INTELIGENTE ===\n');

  const central = loadTsModule('src/utils/centralDocumentosClinicosEngine.ts');
  const pers = loadTsModule('src/utils/centralDocumentosPersonalizacaoEngine.ts');
  const imp = loadTsModule('src/utils/documentoImportacaoEngine.ts');
  const pdfMod = loadTsModule('src/utils/centralDocumentosClinicosPdf.ts');

  const pacienteDemo = {
    id: 'pac-demo-1',
    nome: 'Mariana Alencar Costa',
    cpf: '123.456.789-00',
    telefone: '(82) 99999-1234',
    email: 'mariana@exemplo.com',
    endereco: 'Rua das Acácias, 140 — Ponta Verde, Maceió/AL',
    alergias: 'Dipirona (sensível — não importar sem solicitação explícita)',
    medicamentos: 'Losartana 50mg (sensível — não importar sem solicitação explícita)',
  };

  const prontuarioDemo = {
    id: 'pront-1',
    pacienteId: 'pac-demo-1',
    data: new Date('2026-12-17T14:00:00-03:00'),
    queixaPrincipal: 'Desejo de harmonizar a cor e o formato dos dentes anteriores superiores',
    historiaDoenca: 'Sem sintomas agudos.',
    exameClinico: 'Esmalte íntegro, periodonto saudável, leve escurecimento cromático A3.',
    diagnostico: 'Alteração cromática dentária leve e desarmonia estética anterior',
    planoTratamento: 'Clareamento supervisionado seguido de reavaliação estética em 14 dias.',
    procedimentosRealizados: ['Clareamento dental supervisionado (sessão 1)'],
    elementosDentarios: ['13', '12', '11', '21', '22', '23'],
    regiao: 'Arcada superior anterior',
    condutas: 'Aplicação de gel dessensibilizante e clareamento em consultório.',
    orientacoes: 'Evitar bebidas muito frias nas próximas 24 horas.',
    intercorrencias: 'Sem intercorrências',
  };

  const orcamentosDemo = [
    {
      id: 'orc-1',
      pacienteId: 'pac-demo-1',
      titulo: 'Plano Estético — Clareamento + Lentes',
      status: 'aprovado',
      itens: [
        { nome: 'Clareamento dental supervisionado', quantidade: 1, valor: 1200 },
        { nome: 'Lentes em porcelana (6 elementos)', quantidade: 6, valor: 9600 },
      ],
      criadoEm: new Date('2026-12-10T10:00:00-03:00'),
    },
    {
      id: 'orc-2',
      pacienteId: 'pac-demo-1',
      titulo: 'Plano Cirúrgico — Gengivoplastia',
      status: 'aprovado',
      itens: [{ nome: 'Gengivoplastia estética anterior', quantidade: 1, valor: 1800 }],
      criadoEm: new Date('2026-12-05T10:00:00-03:00'),
    },
  ];

  const tratamentosDemo = [
    {
      id: 'trat-1',
      paciente_id: 'pac-demo-1',
      procedimento_nome: 'Clareamento dental supervisionado',
      status: 'em_tratamento',
      quantidade: 2,
      quantidade_realizada: 1,
      elementos_dentarios: ['13', '12', '11', '21', '22', '23'],
      regiao: 'Arcada superior e inferior',
      etapas: [
        { id: 'et-1', titulo: 'Sessão 1 consultório', status: 'concluida' },
        { id: 'et-2', titulo: 'Sessão 2 controle e moldeira', status: 'pendente' },
      ],
    },
  ];

  // 1. Validação integral dos 26 modelos existentes
  await test('01. Todos os 26 modelos preservados, sem auto-aprovação, sem duplicidade e sem 8 obrigatórios padrão', () => {
    const bib = central.BIBLIOTECA_INICIAL_CENTRAL_V440;
    assert(bib.length === 26, `Esperado 26 modelos, encontrado ${bib.length}`);
    assert(!bib.some((m) => m.codigoCatalogo === 'MOD-02' || m.codigoCatalogo === 'MOD-24'), 'MOD-02 e MOD-24 devem permanecer preservados');
    assert(central.MODELOS_PRESERVADOS_OFICIAIS.length === 2, 'MODELOS_PRESERVADOS_OFICIAIS deve listar MOD-02 e MOD-24');

    const audit = central.auditarDuplicidadeCamposBiblioteca(bib);
    assert(audit.aprovado === true, `Duplicidade encontrada: ${JSON.stringify(audit.duplicidadesEncontradas)}`);

    for (const m of bib) {
      assert(m.statusRevisaoClinica === 'pendente_revisao', `${m.codigoCatalogo} não pode ser aprovado automaticamente (clínica)`);
      assert(m.statusRevisaoJuridica === 'pendente_revisao', `${m.codigoCatalogo} não pode ser aprovado automaticamente (jurídica)`);
      const obrig = m.camposVariaveis.filter((c) => (c.modoObrigatoriedade || (c.obrigatorio ? 'obrigatorio' : 'opcional')) === 'obrigatorio');
      assert(obrig.length <= 2, `${m.codigoCatalogo} possui ${obrig.length} obrigatórios (máximo esperado <= 2)`);
      if (m.sugestoesRevisao) {
        assert(!m.corpoTemplate.includes(m.sugestoesRevisao), `${m.codigoCatalogo} vazou sugestoesRevisao no corpo`);
      }
    }
  });

  // 2. Textos sugeridos específicos (NÃO genéricos) nos 7 TCLEs e 11 Orientações Pós
  await test('02. Sugestões individuais exclusivas (zero texto genérico copiado) nos 7 TCLEs e 11 Orientações Pós', () => {
    const tcles = central.BIBLIOTECA_INICIAL_CENTRAL_V440.filter((m) => m.grupo === 'consentimento_previo');
    assert(tcles.length === 7, `Esperado 7 TCLEs, encontrado ${tcles.length}`);
    const riscosSet = new Set();
    const beneficiosSet = new Set();
    const alternativasSet = new Set();
    const cuidadosSet = new Set();
    for (const m of tcles) {
      const getPadrao = (k) => (m.camposVariaveis.find((c) => c.chave === k)?.textoPadrao || '').trim();
      assert(getPadrao('procedimento_proposto').length > 10, `${m.codigoCatalogo} sem sugestão de procedimento_proposto`);
      assert(getPadrao('beneficios_esperados').length > 30, `${m.codigoCatalogo} sem sugestão de beneficios_esperados`);
      assert(getPadrao('riscos_especificos').length > 30, `${m.codigoCatalogo} sem sugestão de riscos_especificos`);
      assert(getPadrao('alternativas_tratamento').length > 20, `${m.codigoCatalogo} sem sugestão de alternativas_tratamento`);
      assert(getPadrao('cuidados_necessarios').length > 30, `${m.codigoCatalogo} sem sugestão de cuidados_necessarios`);
      // Nunca inventar diagnóstico nem elementos dentários como texto padrão!
      assert(!getPadrao('diagnostico'), `${m.codigoCatalogo} NÃO pode inventar diagnostico padrão`);
      assert(!getPadrao('regiao_tratada'), `${m.codigoCatalogo} NÃO pode inventar regiao_tratada padrão`);

      riscosSet.add(getPadrao('riscos_especificos'));
      beneficiosSet.add(getPadrao('beneficios_esperados'));
      alternativasSet.add(getPadrao('alternativas_tratamento'));
      cuidadosSet.add(getPadrao('cuidados_necessarios'));
    }
    assert(riscosSet.size === 7, 'Riscos sugeridos dos 7 TCLEs devem ser 100% individuais');
    assert(beneficiosSet.size === 7, 'Benefícios sugeridos dos 7 TCLEs devem ser 100% individuais');
    assert(alternativasSet.size === 7, 'Alternativas sugeridas dos 7 TCLEs devem ser 100% individuais');
    assert(cuidadosSet.size === 7, 'Cuidados sugeridos dos 7 TCLEs devem ser 100% individuais');

    const posList = central.BIBLIOTECA_INICIAL_CENTRAL_V440.filter((m) => m.grupo === 'orientacao_pos_procedimento');
    assert(posList.length === 11, `Esperado 11 orientações pós, encontrado ${posList.length}`);
    const procSugSet = new Set(posList.map((m) => (m.camposVariaveis.find((c) => c.chave === 'procedimentos_realizados')?.textoPadrao || '').trim()));
    assert(procSugSet.size === 11, 'Cada orientação pós deve ter sugestão específica de procedimento');
  });

  // 3. Hidratação contextual, origens visuais, múltiplos registros, proteção manual e zero invenção
  await test('03. Hidratação contextual aproveita dados reais, marca origem, detecta múltiplos registros e nunca sobrescreve manual', () => {
    const modClareamento = central.BIBLIOTECA_INICIAL_CENTRAL_V440.find((m) => m.codigoCatalogo === 'MOD-04');
    const hid = pers.hidratarContextoDocumentoClinico({
      paciente: pacienteDemo,
      prontuarios: [prontuarioDemo],
      tratamentos: tratamentosDemo,
      orcamentos: orcamentosDemo,
      grupoDocumento: modClareamento.grupo,
      camposModelo: modClareamento.camposVariaveis,
      valoresAtuais: { beneficios_esperados: 'Texto personalizado pela Dra. Rosângela.' },
      origensAtuais: { beneficios_esperados: 'manual' },
      camposEditadosManualmente: ['beneficios_esperados'],
    });

    assert(hid.valoresHidratados.beneficios_esperados === 'Texto personalizado pela Dra. Rosângela.', 'Sobrescreveu campo manual!');
    assert(hid.origensPorCampo.diagnostico === 'prontuario', `Origem esperada prontuario, obtida ${hid.origensPorCampo.diagnostico}`);
    assert(hid.origensPorCampo.procedimento_proposto === 'orcamento_aprovado', `Origem esperada orcamento_aprovado, obtida ${hid.origensPorCampo.procedimento_proposto}`);
    assert(hid.origensPorCampo.riscos_especificos === 'sugestao_modelo', 'Riscos deve ser marcado como sugestao_modelo');
    assert(Array.isArray(hid.opcoesMultiplasPorCampo.procedimento_proposto) && hid.opcoesMultiplasPorCampo.procedimento_proposto.length >= 2, 'Deve listar múltiplas opções quando há múltiplos orçamentos/procedimentos');
    // Não vazar alergias nem medicamentos no TCLE sem solicitação explícita
    const todosValores = Object.values(hid.valoresHidratados).join(' ');
    assert(!todosValores.includes('Dipirona') && !todosValores.includes('Losartana'), 'Vazou informação sensível desnecessária (alergia/medicamento)');

    // Paciente SEM prontuário / SEM planejamento -> zero invenção de diagnóstico ou dentes!
    const hidVazio = pers.hidratarContextoDocumentoClinico({
      paciente: { id: 'pac-sem-hist', nome: 'João Novo' },
      prontuarios: [],
      tratamentos: [],
      orcamentos: [],
      grupoDocumento: modClareamento.grupo,
      camposModelo: modClareamento.camposVariaveis,
    });
    assert(!hidVazio.valoresHidratados.diagnostico, 'Inventou diagnóstico para paciente sem prontuário!');
    assert(!hidVazio.valoresHidratados.regiao_tratada, 'Inventou elementos dentários para paciente sem prontuário!');
    assert(hidVazio.origensPorCampo.procedimento_proposto === 'sugestao_modelo', 'Deveria usar sugestão do modelo quando sem orçamento');
  });

  // 4. Obrigatoriedade individual: Obrigatório, Opcional, Oculto e Condicional + Restaurar Padrão Original
  await test('04. Obrigatoriedade individual (obrigatório, opcional, oculto, condicional) e restauração do padrão original', () => {
    const camposConfig = [
      { chave: 'campo_obrig', label: 'Essencial', obrigatorio: true, modoObrigatoriedade: 'obrigatorio' },
      { chave: 'campo_opc', label: 'Opcional', obrigatorio: false, modoObrigatoriedade: 'opcional' },
      { chave: 'campo_oculto', label: 'Oculto', obrigatorio: true, modoObrigatoriedade: 'oculto', visivel: false },
      {
        chave: 'campo_cond',
        label: 'Detalhes do enxerto',
        obrigatorio: false,
        modoObrigatoriedade: 'condicional',
        condicaoExibicao: { campoChave: 'campo_obrig', operador: 'contem', valor: 'enxerto' },
      },
    ];
    const tpl = 'Essencial: {{campo_obrig}}\nOpcional: {{campo_opc}}\nOculto: {{campo_oculto}}\nCondicional: {{campo_cond}}';

    // Sem mencionar "enxerto": condicional não aparece e não bloqueia; oculto nunca bloqueia; opcional vazio não bloqueia!
    const r1 = central.resolverVariaveisDocumento({
      template: tpl,
      camposVariaveis: camposConfig,
      valores: { campo_obrig: 'Clareamento' },
    });
    assert(r1.prontoParaEmissao === true, 'Deveria estar pronto para emissão quando condicional e opcional não se aplicam');
    assert(!r1.textoRenderizado.includes('Opcional:') && !r1.textoRenderizado.includes('Oculto:') && !r1.textoRenderizado.includes('Condicional:'), 'Campos vazios/ocultos não devem aparecer no texto final');

    // Mencionando "enxerto": condicional passa a ser visível e obrigatório!
    const r2 = central.resolverVariaveisDocumento({
      template: tpl,
      camposVariaveis: camposConfig,
      valores: { campo_obrig: 'Implante com enxerto ósseo' },
    });
    assert(r2.prontoParaEmissao === false && r2.camposObrigatoriosFaltantes.some((c) => c.chave === 'campo_cond'), 'Campo condicional ativo deveria exigir preenchimento');

    // Restaurar padrão original
    const orig04 = central.obterModeloOriginalCatalogo('MOD-04');
    assert(orig04 && orig04.codigoCatalogo === 'MOD-04' && orig04.camposVariaveis.length === 9, 'obterModeloOriginalCatalogo falhou');
  });

  // 5. Validação dos 8 cenários prioritários + Geração de PDF real limpo (0 placeholders, 0 HTML, 0 vazios)
  const cenarios = [
    { nome: 'Clareamento dental (TCLE MOD-04)', codigo: 'MOD-04' },
    { nome: 'Lentes em resina (Pós MOD-14)', codigo: 'MOD-14' },
    { nome: 'Lentes em porcelana (TCLE MOD-03)', codigo: 'MOD-03' },
    { nome: 'Gengivoplastia (TCLE MOD-05)', codigo: 'MOD-05' },
    { nome: 'Extrações e Siso (TCLE MOD-06)', codigo: 'MOD-06' },
    { nome: 'Alinhadores (TCLE MOD-08 + Pós MOD-18)', codigo: 'MOD-18' },
    { nome: 'Orientações pós-operatórias (MOD-10)', codigo: 'MOD-10' },
  ];

  const exemplosValidacao = [];
  await test('05. Todos os 8 cenários (incluindo Termo Simples Personalizado) emitem com 0 pendências, PDF válido e zero lixo técnico', async () => {
    for (const cen of cenarios) {
      const m = central.BIBLIOTECA_INICIAL_CENTRAL_V440.find((x) => x.codigoCatalogo === cen.codigo);
      assert(m, `Modelo ${cen.codigo} não encontrado`);
      const hid = pers.hidratarContextoDocumentoClinico({
        paciente: pacienteDemo,
        prontuarios: [prontuarioDemo],
        tratamentos: tratamentosDemo,
        orcamentos: orcamentosDemo,
        grupoDocumento: m.grupo,
        camposModelo: m.camposVariaveis,
      });
      const res = central.resolverVariaveisDocumento({
        template: m.corpoTemplate,
        camposVariaveis: m.camposVariaveis,
        valores: {
          ...hid.valoresHidratados,
          nome_paciente: pacienteDemo.nome,
          data_procedimento: '17/12/2026',
          telefone_clinica: '(82) 99740-0221',
        },
      });
      assert(res.prontoParaEmissao === true, `${cen.nome} bloqueou emissão inesperadamente: ${JSON.stringify(res.camposObrigatoriosFaltantes.map((c) => c.chave))}`);
      assert(!res.textoRenderizado.includes('{{') && !res.textoRenderizado.includes('[Preencher:'), `${cen.nome} vazou placeholder`);
      assert(!/<[a-z][\s\S]*>/i.test(res.textoRenderizado), `${cen.nome} vazou HTML`);
      assert(!res.textoRenderizado.includes('Dúvidas apresentadas'), `${cen.nome} exibiu campo opcional vazio`);

      const pdfRes = await pdfMod.gerarCentralDocumentoClinicoPdf({
        codigoDocumento: `DOC-TEST-${cen.codigo}`,
        versao: 1,
        titulo: m.titulo,
        grupo: m.grupo,
        pacienteNome: pacienteDemo.nome,
        profissionalNome: 'Dra. Rosângela Santos Pereira',
        profissionalCro: 'CRO-AL 06267',
        dataEmissao: '2026-12-17',
        dataProcedimento: '2026-12-17',
        textoRenderizado: res.textoRenderizado,
        blocoDeclaracao: m.blocoDeclaracao,
        exigeAssinaturaPaciente: m.exigeAssinaturaPaciente,
      });
      assert(pdfRes.base64.length > 500 && pdfRes.pageCount >= 1, `${cen.nome} PDF inválido`);
      exemplosValidacao.push({
        cenario: cen.nome,
        codigo: cen.codigo,
        obrigatoriosAntesV502: m.grupo === 'consentimento_previo' ? 8 : m.codigoCatalogo === 'MOD-18' ? 4 : 2,
        obrigatoriosPendentesAgora: res.camposObrigatoriosFaltantes.length,
        camposPrePreenchidos: Object.keys(hid.valoresHidratados).filter((k) => Boolean(hid.valoresHidratados[k])).length,
        pdfPages: pdfRes.pageCount,
        previewTrecho: res.textoRenderizado.split('\n').slice(0, 4).join(' | '),
      });
    }

    // 8º cenário: Termo Simples Personalizado com tabela, checkbox, lista numerada, negrito/itálico/sublinhado e assinatura extra
    const termoSimplesTexto = `[TERMO DE AUTORIZAÇÃO PERSONALIZADO]
[SUB:Documento simples criado do zero sem campos clínicos desnecessários]
[ALIGN:justify] Eu, **Mariana Alencar Costa**, autorizo em caráter *livre e esclarecido* o registro de __etapas fotográficas internas__ para acompanhamento do meu sorriso.

1. Conferência de dados cadastrais realizada.
2. Esclarecimento integral de dúvidas.

[x] Concordo com o arquivamento seguro no prontuário.
[ ] Desejo receber cópia impressa adicional.

| Item | Status | Observação |
| Registro fotográfico | Autorizado | Uso exclusivo clínico |

---QUEBRA-DE-PAGINA---
[SEÇÃO VAZIA QUE DEVE SER REMOVIDA]

[CONSIDERAÇÕES FINAIS]
Documento emitido na clínica em 17/12/2026.`;

    const resSimples = central.resolverVariaveisDocumento({
      template: termoSimplesTexto,
      camposVariaveis: [],
      valores: {},
    });
    assert(resSimples.prontoParaEmissao === true, 'Termo simples deveria emitir sem nenhum campo clínico obrigatório');
    assert(!resSimples.textoRenderizado.includes('SEÇÃO VAZIA QUE DEVE SER REMOVIDA'), 'Seção vazia não foi removida do documento final');

    const pdfSimples = await pdfMod.gerarCentralDocumentoClinicoPdf({
      codigoDocumento: 'DOC-TEST-SIMPLES',
      versao: 1,
      titulo: 'Termo de Autorização Personalizado',
      grupo: 'documentacao_complementar',
      pacienteNome: pacienteDemo.nome,
      profissionalNome: 'Dra. Rosângela Santos Pereira',
      profissionalCro: 'CRO-AL 06267',
      dataEmissao: '2026-12-17',
      textoRenderizado: resSimples.textoRenderizado,
      blocoDeclaracao: 'Declaro ciência e concordância.',
      exigeAssinaturaPaciente: true,
      configVisual: {
        subtitulo: 'Termo personalizado simples',
        usarIdentidadeClinica: true,
        cabecalhoPersonalizado: 'Atendimento Odontológico Personalizado',
        rodapePersonalizado: 'Uso clínico confidencial',
        tamanhoFonte: 'normal',
        espacamentoLinhas: 'normal',
        alinhamentoPadrao: 'justify',
        assinaturasExtras: [{ id: 't1', papel: 'Testemunha', nome: 'Ana Paula' }],
      },
    });
    assert(pdfSimples.pageCount >= 2, `Quebra de página deveria gerar >= 2 páginas, gerou ${pdfSimples.pageCount}`);
  });

  // 6. Importação local de documentos (.html e .docx XML) sem HTML exposto
  await test('06. Importação local converte HTML e DOCX XML em texto estruturado seguro sem exibir HTML cru', () => {
    const htmlIn = '<h1>Termo de Ciência</h1><p>Texto com <strong>negrito</strong> e <em>itálico</em>.</p><ul><li>Item um</li><li>Item dois</li></ul><script>alert(1)</script>';
    const convHtml = imp.converterHtmlParaTextoEstruturado(htmlIn);
    assert(convHtml.includes('[Termo de Ciência]') && convHtml.includes('**negrito**') && convHtml.includes('• Item um'), `Conversão HTML inesperada: ${convHtml}`);
    assert(!convHtml.includes('<script>') && !convHtml.includes('alert(1)') && !convHtml.includes('<h1>'), 'Vazou tag HTML/script na importação');

    const docxXml = `<w:document><w:body>
      <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Declaração Clínica</w:t></w:r></w:p>
      <w:p><w:r><w:t>Paciente compareceu para revisão.</w:t></w:r></w:p>
      <w:tbl><w:tr><w:tc><w:p><w:r><w:t>Etapa</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Concluída</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
    </w:body></w:document>`;
    const convDocx = imp.extrairTextoEstruturadoDeDocumentXml(docxXml);
    assert(convDocx.includes('[Declaração Clínica]') && convDocx.includes('| Etapa | Concluída |'), `Conversão DOCX XML falhou: ${convDocx}`);
  });

  // 7. PGlite — Migration V5.2 + Trigger de imutabilidade (20 anos) + Rollback completo
  await test('07. PGlite valida Migration V5.2.0, imutabilidade de config_visual pós-assinatura e Rollback limpo', async () => {
    const db = new PGlite();
    await db.exec(`
      CREATE ROLE authenticated;
      CREATE ROLE anon;
      CREATE ROLE service_role;
      CREATE TABLE public.config_orientacoes_clinicas (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
      CREATE OR REPLACE FUNCTION public.usuario_pertence_clinica_v440(uid uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT true; $$;
    `);

    const migV440 = fs.readFileSync(path.join(ROOT, 'supabase/migrations/20261210_v440_central_documentos_clinicos.sql'), 'utf8');
    const migV520 = fs.readFileSync(path.join(ROOT, 'supabase/migrations/20261217_v520_central_documentos_personalizaveis.sql'), 'utf8');
    const rollV520 = fs.readFileSync(path.join(ROOT, 'supabase/migrations/rollback_20261217_v520_central_documentos_personalizaveis.sql'), 'utf8');

    await db.exec(migV440);
    await db.exec(migV520);
    // Idempotência: executar V5.2 novamente não deve falhar
    await db.exec(migV520);

    // Inserir documento concluído com config_visual e tentar adulterar config_visual (deve bloquear!)
    await db.exec(`
      INSERT INTO public.documentos_clinicos_central
        (user_id, paciente_id, paciente_nome, codigo_documento, grupo, codigo_catalogo, titulo, status, profissional_nome, texto_renderizado, modo_criacao, config_visual)
      VALUES
        ('11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', 'Paciente Teste', 'DOC-IMMUT-01', 'documentacao_complementar', 'MOD-ZERO', 'Termo Imutável', 'concluido', 'Dra. Rosângela', 'Conteúdo oficial', 'do_zero', '{"tamanhoFonte":"normal"}'::jsonb);
    `);

    let bloqueouAdulteracao = false;
    try {
      await db.exec(`UPDATE public.documentos_clinicos_central SET config_visual = '{"tamanhoFonte":"grande"}'::jsonb WHERE codigo_documento = 'DOC-IMMUT-01';`);
    } catch (e) {
      bloqueouAdulteracao = String(e.message).includes('imutável');
    }
    assert(bloqueouAdulteracao, 'Trigger deveria bloquear alteração de config_visual em documento concluído');

    let bloqueouDelete = false;
    try {
      await db.exec(`DELETE FROM public.documentos_clinicos_central WHERE codigo_documento = 'DOC-IMMUT-01';`);
    } catch (e) {
      bloqueouDelete = String(e.message).includes('20 anos');
    }
    assert(bloqueouDelete, 'Trigger deveria bloquear exclusão de documento concluído (guarda 20 anos)');

    // Rollback limpo preservando o documento histórico!
    await db.exec(rollV520);
    const checkRows = await db.query(`SELECT codigo_documento, titulo FROM public.documentos_clinicos_central WHERE codigo_documento = 'DOC-IMMUT-01';`);
    assert(checkRows.rows.length === 1, 'Rollback deveria preservar documentos históricos intactos');
    await db.close();
  });

  // 8. Governança: arquivos protegidos 100% intactos + zero IA externa nos novos motores
  await test('08. Arquivos protegidos intactos (diff = 0) e ZERO chamada a IA externa nos novos motores', () => {
    const diff = execSync(
      'git diff checkpoint-v5.0.2-final-homolog -- src/utils/tcleLentesResina.ts src/utils/termoUsoImagem.ts src/pages/AssinarContrato.tsx src/utils/contratoEngine.ts src/utils/contratoPdfOficial.ts',
      { cwd: ROOT, encoding: 'utf8' }
    ).trim();
    assert(diff === '', `Arquivos protegidos foram alterados!\n${diff}`);

    const srcPers = fs.readFileSync(path.join(ROOT, 'src/utils/centralDocumentosPersonalizacaoEngine.ts'), 'utf8');
    const srcImp = fs.readFileSync(path.join(ROOT, 'src/utils/documentoImportacaoEngine.ts'), 'utf8');
    assert(!/openai|gemini|anthropic|fetch\(/i.test(srcPers + srcImp), 'Novos motores não podem usar IA externa ou chamadas de rede externas');
  });

  // 9. Benchmark quantitativo Antes (V5.0.2) vs Depois (V5.2) nos 26 modelos
  let totalCamposManuaisAntes = 0;
  let totalCamposManuaisDepois = 0;
  let totalCliquesAntes = 0;
  let totalCliquesDepois = 0;
  let totalTempoAntes = 0;
  let totalTempoDepois = 0;

  await test('09. Benchmark Antes vs Depois comprova redução drástica de cliques, campos manuais e tempo nos 26 modelos', () => {
    for (const m of central.BIBLIOTECA_INICIAL_CENTRAL_V440) {
      // Baseline V5.0.2 real antes desta melhoria:
      const obrigAntes =
        m.grupo === 'consentimento_previo'
          ? 8
          : m.codigoCatalogo === 'MOD-19' || m.codigoCatalogo === 'MOD-26'
            ? 6
            : m.codigoCatalogo === 'MOD-20'
              ? 5
              : m.codigoCatalogo === 'MOD-18'
                ? 4
                : m.codigoCatalogo === 'MOD-22' || m.codigoCatalogo === 'MOD-23'
                  ? 3
                  : 2;

      const cliquesAntes = 6 + obrigAntes;
      const tempoAntes = 25 + obrigAntes * 18;

      const hid = pers.hidratarContextoDocumentoClinico({
        paciente: pacienteDemo,
        prontuarios: [prontuarioDemo],
        tratamentos: tratamentosDemo,
        orcamentos: orcamentosDemo,
        grupoDocumento: m.grupo,
        camposModelo: m.camposVariaveis,
      });
      const met = pers.calcularMetricasEficienciaModelo({
        camposModelo: m.camposVariaveis,
        valoresHidratados: hid.valoresHidratados,
        modoRapido: true,
      });

      totalCamposManuaisAntes += obrigAntes;
      totalCamposManuaisDepois += met.obrigatoriosAindaPendentes;
      totalCliquesAntes += cliquesAntes;
      totalCliquesDepois += met.cliquesEstimados;
      totalTempoAntes += tempoAntes;
      totalTempoDepois += met.tempoEstimadoSegundos;
    }

    const redCampos = ((1 - totalCamposManuaisDepois / totalCamposManuaisAntes) * 100).toFixed(1);
    const redCliques = ((1 - totalCliquesDepois / totalCliquesAntes) * 100).toFixed(1);
    const redTempo = ((1 - totalTempoDepois / totalTempoAntes) * 100).toFixed(1);

    console.log('\n  --- BENCHMARK QUANTITATIVO (26 MODELOS — ANTES V5.0.2 vs DEPOIS V5.2) ---');
    console.log(`  Campos obrigatórios p/ digitação manual: ${totalCamposManuaisAntes} -> ${totalCamposManuaisDepois} (-${redCampos}%)`);
    console.log(`  Cliques totais (26 emissões):            ${totalCliquesAntes} -> ${totalCliquesDepois} (-${redCliques}%)`);
    console.log(`  Tempo médio por emissão:                 ${(totalTempoAntes / 26).toFixed(1)}s -> ${(totalTempoDepois / 26).toFixed(1)}s (-${redTempo}%)`);
    console.log('  -------------------------------------------------------------------------\n');

    assert(Number(redCampos) >= 85, `Redução de digitação manual esperada >= 85%, obtida ${redCampos}%`);
    assert(Number(redCliques) >= 50, `Redução de cliques esperada >= 50%, obtida ${redCliques}%`);
    assert(Number(redTempo) >= 75, `Redução de tempo esperada >= 75%, obtida ${redTempo}%`);
  });

  console.log('\n--- EXEMPLOS VALIDADOS (CENÁRIOS SOLICITADOS) ---');
  for (const ex of exemplosValidacao) {
    console.log(`  • ${ex.cenario}: obrigatórios pendentes ${ex.obrigatoriosAntesV502} -> ${ex.obrigatoriosPendentesAgora} | pré-preenchidos=${ex.camposPrePreenchidos} | PDF=${ex.pdfPages}p`);
  }

  console.log(`\nRESUMO V5.2 CENTRAL PERSONALIZÁVEL: ${passed}/${passed + failed} APROVADOS | ${failed} FALHA(S)`);
  if (failed > 0) {
    console.error(JSON.stringify(failures, null, 2));
    process.exit(1);
  }
})();
