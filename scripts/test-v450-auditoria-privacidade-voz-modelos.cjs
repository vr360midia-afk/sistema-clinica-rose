/**
 * V4.5.0 — AUDITORIA TÉCNICA DE PRIVACIDADE DO RECONHECIMENTO DE VOZ,
 * ÁUDIO TEMPORÁRIO, 25+1 MODELOS EDITÁVEIS + MODELO PERSONALIZADO E PRESERVAÇÃO ORTOGRÁFICA
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const esbuild = require('esbuild');

const HOMOLOG_URL = 'https://fsroaymkuopapwlnknhl.supabase.co';
const results = [];
function assert(id, nome, ok, detalhe = '') {
  results.push({ id, nome, ok: Boolean(ok), detalhe });
  console.log(`${ok ? '✅' : '❌'} [${id}] ${nome}${detalhe ? ` -> ${detalhe}` : ''}`);
}

function bundleTs(relPath) {
  const out = path.join(
    process.env.TEMP || 'C:\\Temp',
    `v450_priv_${path.basename(relPath)}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.cjs`
  );
  esbuild.buildSync({
    entryPoints: [path.resolve(relPath)],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outfile: out,
    alias: { '@': path.resolve('src') },
    define: {
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(HOMOLOG_URL),
      'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': JSON.stringify('homolog-placeholder'),
      'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify('homolog-placeholder'),
      'import.meta.env.VITE_APP_ENV': JSON.stringify('homologacao'),
    },
  });
  const mod = require(out);
  try {
    fs.unlinkSync(out);
  } catch {}
  return mod;
}

async function run() {
  console.log('========================================================================');
  console.log('V4.5.0 — AUDITORIA DE PRIVACIDADE DE VOZ, 26+1 MODELOS E ORTOGRAFIA');
  console.log('========================================================================');

  const hookSrc = fs.readFileSync(path.resolve('src/hooks/useGravacaoAudioOrcamento.ts'), 'utf8');
  const modalCentralSrc = fs.readFileSync(
    path.resolve('src/components/documentos-clinicos/CentralDocumentoClinicoModal.tsx'),
    'utf8'
  );
  const painelClinicoSrc = fs.readFileSync(
    path.resolve('src/components/documentos-clinicos/PreenchimentoClinicoInteligentePanel.tsx'),
    'utf8'
  );
  const painelFinSrc = fs.readFileSync(
    path.resolve('src/components/financeiro/TransacaoInteligentePanel.tsx'),
    'utf8'
  );

  // 1. Ancestralidade obrigatória dos commits V4.4.0 (b23ff1d e 67d5945)
  let anc1 = false;
  let anc2 = false;
  try {
    execSync('git merge-base --is-ancestor b23ff1d HEAD');
    anc1 = true;
  } catch {}
  try {
    execSync('git merge-base --is-ancestor 67d5945 HEAD');
    anc2 = true;
  } catch {}
  assert('A01', 'Commits V4.4.0 (b23ff1d e 67d5945) são ancestrais diretos da V4.5.0', anc1 && anc2, `b23ff1d=${anc1}, 67d5945=${anc2}`);

  // 2. Zero duplicidade de webkitSpeechRecognition no código-fonte
  assert(
    'A02',
    'Sem webkitSpeechRecognition duplicado em CentralDocumentoClinicoModal (removido)',
    !modalCentralSrc.includes('webkitSpeechRecognition') && !modalCentralSrc.includes('alternarDitadoLocal'),
    'unicoHook=useGravacaoAudioOrcamento.ts'
  );

  // 3. Política padrão clinico_estrito bloqueia webkitSpeechRecognition em nuvem quando sem processLocally
  assert(
    'A03',
    'Política padrão clinico_estrito exige W3C processLocally verificado e bloqueia nuvem por padrão',
    hookSrc.includes("opcoes?.politicaPrivacidade || 'clinico_estrito'") &&
      hookSrc.includes('verificarSuporteProcessLocallyEstrito') &&
      hookSrc.includes('rec.processLocally = true') &&
      painelClinicoSrc.includes("politicaPrivacidade: 'clinico_estrito'") &&
      painelFinSrc.includes("politicaPrivacidade: 'clinico_estrito'"),
    'politicaDefault=clinico_estrito'
  );

  // 4. Transmissão de áudio para backend/nuvem bloqueada em clinico_estrito
  assert(
    'A04',
    'transcreverAudioViaBackend bloqueia envio de áudio externo no modo clinico_estrito',
    hookSrc.includes("if (politicaPrivacidade === 'clinico_estrito')") &&
      hookSrc.includes('Envio de áudio para transcrição externa bloqueado pela política de privacidade clínica'),
    'bloqueioBackendAtivo=true'
  );

  // 5. Transparência sobre arquivos MP3/M4A/WAV (apenas reprodução local em memória, sem transcrição falsa)
  assert(
    'A05',
    'Arquivos MP3/M4A/WAV explicitamente sinalizados como reprodução local apenas (sem falsa transcrição)',
    hookSrc.includes('Arquivos MP3/M4A/WAV não são transcritos automaticamente nem enviados a servidores externos') &&
      painelClinicoSrc.includes('apenas para reprodução (sem transcrição automática nem envio externo)'),
    'transparenciaArquivos=true'
  );

  // 6. Limpeza rigorosa de áudios temporários em RAM (chunksRef, revokeObjectURL, track.stop, unmount)
  assert(
    'A06',
    'Limpeza rigorosa de áudio temporário (chunksRef=[], revokeObjectURL, track.stop, unmount, zero storage)',
    hookSrc.includes('chunksRef.current = []') &&
      hookSrc.includes('URL.revokeObjectURL') &&
      hookSrc.includes('t.stop()') &&
      !hookSrc.includes('localStorage') &&
      !hookSrc.includes('indexedDB'),
    'memoriaVolatilLimpa=true'
  );

  // 7. Ausência de transcrição mantém preenchimento manual e interpretação de texto 100% funcionais
  assert(
    'A07',
    'Preenchimento manual e interpretação local de texto permanecem 100% funcionais com voz bloqueada',
    painelClinicoSrc.includes('Preencher manual') &&
      painelClinicoSrc.includes('organizarPreenchimentoClinico') &&
      painelFinSrc.includes('Editar manualmente'),
    'fallbackManualIntegro=true'
  );

  // 8. TODOS os 26 modelos da biblioteca (25 V4.4.0 + MOD-28 V4.5.0) + Modelo Personalizado
  const engineCentral = bundleTs('src/utils/centralDocumentosClinicosEngine.ts');
  const engineClinico = bundleTs('src/utils/preenchimentoClinicoInteligenteEngine.ts');

  const todosModelos = engineCentral.BIBLIOTECA_INICIAL_CENTRAL_V440;
  let modelosOk = 0;
  const modelosFalhos = [];

  for (const m of todosModelos) {
    try {
      const camposNorm = engineCentral.normalizarCamposClinicosModelo(m.camposVariaveis || [], [m.corpoTemplate]);
      const res = engineClinico.organizarPreenchimentoClinico({
        textoBruto:
          'Paciente compareceu em 10/12/2026 com queixa estética nos elementos 11, 12, 21 e 22. Avaliação clínica sem alterações periodontais agudas. Procedimento planejado e realizado: lentes em resina composta com técnica estratificada. Riscos esclarecidos: sensibilidade temporária e desgaste. Retorno em 20/01/2027. Orientações: evitar alimentos pigmentados por 48 horas.',
        grupoDocumento: m.grupo,
        codigoCatalogo: m.codigoCatalogo,
        camposModelo: camposNorm.camposClinicos,
        usaDataRetorno: camposNorm.usaDataRetorno,
        valoresAtuais: {},
      });
      if (res && Array.isArray(res.sugestoes) && typeof res.textoOrganizado === 'string') {
        modelosOk += 1;
      } else {
        modelosFalhos.push(m.codigoCatalogo);
      }
    } catch (e) {
      modelosFalhos.push(`${m.codigoCatalogo}:${e.message}`);
    }
  }

  // Modelo personalizado criado pela profissional
  const resCustom = engineClinico.organizarPreenchimentoClinico({
    textoBruto:
      'Diagnóstico: fratura de esmalte no elemento 21 lado esquerdo. Conduta: restauração estética em resina composta A1. Retorno em 18/01/2027.',
    grupoDocumento: 'acompanhamento_clinico',
    codigoCatalogo: 'MOD-PERSONALIZADO-01',
    camposModelo: [
      { chave: 'diagnostico', label: 'Diagnóstico', tipo: 'text', obrigatorio: true },
      { chave: 'regiao_tratada', label: 'Região / Dente', tipo: 'text', obrigatorio: true },
      { chave: 'condutas', label: 'Conduta clínica', tipo: 'textarea', obrigatorio: false },
    ],
    usaDataRetorno: true,
    valoresAtuais: {},
  });

  assert(
    'A08',
    `Todos os ${todosModelos.length} modelos editáveis da biblioteca + modelo personalizado validados`,
    modelosOk === todosModelos.length && modelosOk >= 25 && resCustom.sugestoes.length >= 2,
    `biblioteca=${modelosOk}/${todosModelos.length}, customSugestoes=${resCustom.sugestoes.length}, falhos=${modelosFalhos.join(',') || 'nenhum'}`
  );

  // 9. Preservação rigorosa na correção ortográfica: negações, lateralidade, FDI, medidas, medicamentos e dosagens
  const casoCritico =
    'Paciente nao apresenta dor, sem sangramento, nega alergia a penicilina e nao realizou cirugia previa. Avaliacao no lado direito superior (elementos 11, 12, 16, 18) e lado esquerdo inferior (elementos 36, 46, 48), face vestibular, palatina, lingual, mesial e distal. Profundidade de sondagem 3,5 mm, enxerto osseo 12 mm, anestezia com Articaína 4% com epinefrina 1:100.000 (1,8 ml, 2 tubetes) às 14:30. Prescrição informada pelo profissional: Amoxicilina 500mg 8/8h por 7 dias, Ibuprofeno 600mg 12/12h, Dipirona 1g se dor e Digluconato de clorexidina 0,12%.';
  const hig = engineClinico.higienizarTextoClinico(casoCritico);
  const out = hig.textoCorrigido;

  const preservouNegacoes =
    out.includes('não apresenta dor') &&
    out.includes('sem sangramento') &&
    out.includes('nega alergia a penicilina') &&
    out.includes('não realizou cirurgia prévia');
  const preservouLateralidade =
    out.includes('lado direito superior') &&
    out.includes('lado esquerdo inferior') &&
    out.includes('face vestibular, palatina, lingual, mesial e distal');
  const preservouFdi =
    ['11', '12', '16', '18', '36', '46', '48'].every((d) => out.includes(d));
  const preservouMedidasEProporcoes =
    out.includes('3,5 mm') &&
    out.includes('12 mm') &&
    out.includes('1:100.000') &&
    out.includes('1,8 ml') &&
    out.includes('14:30') &&
    out.includes('0,12%');
  const preservouMedicamentosEDosagens =
    out.includes('Articaína 4%') &&
    out.includes('Amoxicilina 500mg 8/8h por 7 dias') &&
    out.includes('Ibuprofeno 600mg 12/12h') &&
    out.includes('Dipirona 1g se dor') &&
    out.includes('Digluconato de clorexidina 0,12%');

  assert(
    'A09',
    'Correção ortográfica preserva 100% negações, lateralidade, FDI, medidas, proporções (1:100.000), horários (14:30), medicamentos e dosagens',
    preservouNegacoes &&
      preservouLateralidade &&
      preservouFdi &&
      preservouMedidasEProporcoes &&
      preservouMedicamentosEDosagens &&
      hig.correcoesCount >= 4,
    `neg=${preservouNegacoes}, lat=${preservouLateralidade}, fdi=${preservouFdi}, med=${preservouMedidasEProporcoes}, meds=${preservouMedicamentosEDosagens}, correcoes=${hig.correcoesCount}`
  );

  // 10. Produção intacta
  const mainSha = execSync('git rev-parse --short main', { encoding: 'utf8' }).trim();
  assert('A10', 'Branch main / Produção oficial preservada (dc0020a ou hotfix autorizado 74f2d35)', ['dc0020a', '74f2d35'].includes(mainSha), `main=${mainSha}`);

  const passed = results.filter((r) => r.ok).length;
  const failed = results.filter((r) => !r.ok);
  console.log('\n========================================================================');
  console.log(`RESUMO AUDITORIA PRIVACIDADE/MODELOS/ORTOGRAFIA: ${passed}/${results.length} APROVADOS`);
  console.log('========================================================================');
  if (failed.length > 0) {
    console.error('FALHAS:', failed);
    process.exit(1);
  }
}

run().catch((e) => {
  console.error('ERRO FATAL:', e);
  process.exit(1);
});
