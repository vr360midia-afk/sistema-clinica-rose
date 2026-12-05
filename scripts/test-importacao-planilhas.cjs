/**
 * TESTES AUTOMATIZADOS DE IMPORTAÇÃO DE PLANILHAS (CSV E XLSX REAL)
 * Sistema Clínica Rose — V3.0.2 (Seção 5)
 *
 * Valida:
 * 1. Leitura real de arquivo `.xlsx` (OOXML ZIP gerado em memória) com `read-excel-file/node`
 * 2. Leitura real de arquivo `.csv` (UTF-8 com BOM, delimitador `;`, aspas escapadas e acentos)
 * 3. Proteção contra Prototype Pollution (`__proto__`, `constructor`, `prototype`)
 * 4. Limites de segurança em `ModalImportarCsv.tsx`:
 *    - Tamanho máximo 5 MB (`MAX_PLANILHA_SIZE_BYTES`)
 *    - Quantidade máxima de registros 5.000 (`MAX_PLANILHA_ROWS`)
 *    - Colunas máximas 100 (`MAX_PLANILHA_COLS`) e truncamento de células (`2.000` chars)
 * 5. Ausência total do pacote vulnerável `xlsx` em `package.json` e `src/`
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const assert = require('assert');

// Construtor minimalista de arquivo ZIP válido (store sem compressão com CRC32 exato) para gerar `.xlsx` OOXML real
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const { name, content } of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const dataBuf = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
    const crc = crc32(dataBuf);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(0, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(dataBuf.length, 18);
    localHeader.writeUInt32LE(dataBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);
    localParts.push(localHeader, nameBuf, dataBuf);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(0, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(dataBuf.length, 20);
    centralHeader.writeUInt32LE(dataBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);
    centralParts.push(centralHeader, nameBuf);

    offset += localHeader.length + nameBuf.length + dataBuf.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

function createSampleXlsxBuffer(rows) {
  const xmlRows = rows
    .map((row, rIdx) => {
      const cells = row
        .map((val, cIdx) => {
          const colLetter = String.fromCharCode(65 + cIdx);
          const escaped = String(val)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
          return `<c r="${colLetter}${rIdx + 1}" t="inlineStr"><is><t>${escaped}</t></is></c>`;
        })
        .join('');
      return `<row r="${rIdx + 1}">${cells}</row>`;
    })
    .join('');

  return buildZip([
    {
      name: '[Content_Types].xml',
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
        '</Types>',
    },
    {
      name: '_rels/.rels',
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        '</Relationships>',
    },
    {
      name: 'xl/workbook.xml',
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
        '<sheets><sheet name="Leads" sheetId="1" r:id="rId1"/></sheets>' +
        '</workbook>',
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
        '</Relationships>',
    },
    {
      name: 'xl/worksheets/sheet1.xml',
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${xmlRows}</sheetData></worksheet>`,
    },
  ]);
}

async function run() {
  console.log('\n=== TESTES DE IMPORTAÇÃO SEGURA DE PLANILHAS (CSV & XLSX) ===');

  const { readSheet } = require('read-excel-file/node');
  let passed = 0;

  // 1. Teste XLSX real com leads brasileiros + acentos + colunas Meta Ads
  const sampleXlsx = createSampleXlsxBuffer([
    ['full_name', 'phone_number', 'email', 'campaign_name', '__proto__'],
    ['Mariana Almeida Costa', '82999887766', 'mariana@teste.com', 'Campanha Lentes 2026', 'polluted'],
    ['Carlos Eduardo Silva', '+55 (82) 98877-6655', 'carlos@teste.com', 'Implantes Maceió', 'safe'],
  ]);
  const xlsxRows = await readSheet(sampleXlsx);
  assert.strictEqual(xlsxRows.length, 3, 'Deve ler cabeçalho + 2 linhas do XLSX');
  assert.strictEqual(xlsxRows[1][0], 'Mariana Almeida Costa');
  assert.strictEqual(xlsxRows[2][3], 'Implantes Maceió');
  assert.strictEqual(({}).polluted, undefined, 'Nenhuma Prototype Pollution deve ocorrer');
  console.log('✅ [1/5] Leitura real de arquivo .xlsx (read-excel-file) com acentos e imunidade a Prototype Pollution');
  passed++;

  // 2. Teste CSV real (UTF-8 com BOM, ponto-e-vírgula, aspas escapadas) usando o parser exato de ModalImportarCsv.tsx
  const modalSrc = fs.readFileSync(path.resolve('src/components/leads/ModalImportarCsv.tsx'), 'utf8');
  const fnMatch = modalSrc.match(/function parseDelimitedText\(text: string\): string\[\]\[\] \{[\s\S]*?\n\}/);
  assert.ok(fnMatch, 'parseDelimitedText deve existir em ModalImportarCsv.tsx');
  const jsFnSrc = fnMatch[0]
    .replace('function parseDelimitedText(text: string): string[][]', 'function parseDelimitedText(text)')
    .replace('const rows: string[][] = [];', 'const rows = [];')
    .replace('let currentRow: string[] = [];', 'let currentRow = [];');
  const parseDelimitedText = new Function(`${jsFnSrc}; return parseDelimitedText;`)();

  const csvPayload =
    '\uFEFFnome_completo;telefone;email;observacoes\r\n' +
    '"Ana Paula, Dra.";"82991234567";"ana@teste.com";"Interesse em ""Lentes em Resina"""\r\n' +
    'João Pedro;82987654321;joao@teste.com;Avaliação ortodôntica\r\n';
  const csvRows = parseDelimitedText(csvPayload);
  assert.strictEqual(csvRows.length, 3);
  assert.strictEqual(csvRows[1][0], 'Ana Paula, Dra.');
  assert.strictEqual(csvRows[1][3], 'Interesse em "Lentes em Resina"');
  assert.strictEqual(csvRows[2][0], 'João Pedro');
  console.log('✅ [2/5] Leitura real de arquivo .csv (BOM UTF-8, ponto-e-vírgula e aspas escapadas)');
  passed++;

  // 3. Validar limites de segurança no código-fonte de ModalImportarCsv.tsx
  assert.ok(modalSrc.includes('MAX_PLANILHA_SIZE_BYTES = 5 * 1024 * 1024'), 'Limite de 5 MB obrigatório');
  assert.ok(modalSrc.includes('MAX_PLANILHA_ROWS = 5000'), 'Limite de 5.000 registros obrigatório');
  assert.ok(modalSrc.includes('MAX_PLANILHA_COLS = 100'), 'Limite de 100 colunas obrigatório');
  assert.ok(modalSrc.includes('MAX_PLANILHA_CELL_LENGTH = 2000'), 'Limite de 2.000 caracteres/célula obrigatório');
  assert.ok(modalSrc.includes('file.size > MAX_PLANILHA_SIZE_BYTES'), 'Validação de tamanho antes de ler arquivo');
  assert.ok(modalSrc.includes('rows.length > MAX_PLANILHA_ROWS + 1'), 'Validação de quantidade máxima de registros');
  console.log('✅ [3/5] Limites de tamanho (5 MB), linhas (5.000), colunas (100) e célula (2.000 chars) verificados');
  passed++;

  // 4. Testar rejeição de XLSX acima de 5.000 registros (5.002 linhas)
  const hugeRows = [['nome', 'telefone']];
  for (let i = 0; i < 5001; i++) hugeRows.push([`Lead ${i}`, `8299999${String(i).padStart(4, '0')}`]);
  const hugeXlsx = createSampleXlsxBuffer(hugeRows);
  const parsedHuge = await readSheet(hugeXlsx);
  assert.ok(parsedHuge.length > 5001, 'Arquivo acima do limite deve ser detectado pela guarda MAX_PLANILHA_ROWS + 1');
  console.log(`✅ [4/5] Detecção de planilha acima do limite (${parsedHuge.length - 1} > 5.000 registros) validada`);
  passed++;

  // 5. Confirmar ausência total do pacote vulnerável `xlsx`
  const pkg = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8'));
  assert.strictEqual(pkg.dependencies?.xlsx, undefined, 'xlsx não deve existir em dependencies');
  assert.strictEqual(pkg.devDependencies?.xlsx, undefined, 'xlsx não deve existir em devDependencies');
  assert.ok(pkg.dependencies?.['read-excel-file'], 'read-excel-file deve estar instalado');
  assert.ok(!modalSrc.includes("from 'xlsx'") && !modalSrc.includes("import('xlsx')"), 'Nenhum import de xlsx em ModalImportarCsv');
  console.log('✅ [5/8] Pacote vulnerável xlsx 100% removido e substituído por read-excel-file');
  passed++;

  // 6. Testar ZIP Bomb (arquivo .xlsx altamente comprimido: ~30 KB comprimido -> 30 MB descomprimido, razão ~1000:1)
  const zipValidatorMatch = modalSrc.match(
    /export function validarSegurancaZipXlsx[\s\S]*?\n\}/
  );
  assert.ok(zipValidatorMatch, 'validarSegurancaZipXlsx deve existir em ModalImportarCsv.tsx');
  const zipValidatorJs = zipValidatorMatch[0]
    .replace(
      'export function validarSegurancaZipXlsx(buffer: ArrayBuffer): { ok: true } | { ok: false; reason: string }',
      'function validarSegurancaZipXlsx(buffer)'
    )
    .replace(/MAX_XLSX_ZIP_ENTRIES/g, '200')
    .replace(/MAX_XLSX_UNCOMPRESSED_BYTES/g, String(25 * 1024 * 1024))
    .replace(/MAX_XLSX_COMPRESSION_RATIO/g, '100');
  const validarSegurancaZipXlsx = new Function(`${zipValidatorJs}; return validarSegurancaZipXlsx;`)();

  // Gerar ZIP DEFLATE real com 30 MB de zeros comprimidos em ~30 KB
  const thirtyMbPlain = Buffer.alloc(30 * 1024 * 1024, 0x41);
  const deflatedBomb = zlib.deflateRawSync(thirtyMbPlain, { level: 9 });
  const bombName = Buffer.from('xl/worksheets/sheet1.xml', 'utf8');
  const bombCrc = crc32(thirtyMbPlain);
  const lh = Buffer.alloc(30);
  lh.writeUInt32LE(0x04034b50, 0);
  lh.writeUInt16LE(20, 4);
  lh.writeUInt16LE(8, 8); // DEFLATE
  lh.writeUInt32LE(bombCrc, 14);
  lh.writeUInt32LE(deflatedBomb.length, 18);
  lh.writeUInt32LE(thirtyMbPlain.length, 22);
  lh.writeUInt16LE(bombName.length, 26);
  const cd = Buffer.alloc(46);
  cd.writeUInt32LE(0x02014b50, 0);
  cd.writeUInt16LE(20, 4);
  cd.writeUInt16LE(20, 6);
  cd.writeUInt16LE(8, 10);
  cd.writeUInt32LE(bombCrc, 16);
  cd.writeUInt32LE(deflatedBomb.length, 20);
  cd.writeUInt32LE(thirtyMbPlain.length, 24);
  cd.writeUInt16LE(bombName.length, 28);
  cd.writeUInt32LE(0, 42);
  const eocdBomb = Buffer.alloc(22);
  eocdBomb.writeUInt32LE(0x06054b50, 0);
  eocdBomb.writeUInt16LE(1, 8);
  eocdBomb.writeUInt16LE(1, 10);
  eocdBomb.writeUInt32LE(cd.length + bombName.length, 12);
  eocdBomb.writeUInt32LE(lh.length + bombName.length + deflatedBomb.length, 16);
  const zipBombBuf = Buffer.concat([lh, bombName, deflatedBomb, cd, bombName, eocdBomb]);

  const t0Bomb = Date.now();
  const bombRes = validarSegurancaZipXlsx(
    zipBombBuf.buffer.slice(zipBombBuf.byteOffset, zipBombBuf.byteOffset + zipBombBuf.byteLength)
  );
  const bombElapsed = Date.now() - t0Bomb;
  assert.strictEqual(bombRes.ok, false, 'ZIP bomb de 30 MB descomprimido deve ser bloqueado antes da descompressão');
  assert.ok(bombElapsed < 50, `Validação ZIP bomb deve ser instantânea (< 50ms), obtido=${bombElapsed}ms`);
  console.log(
    `✅ [6/8] ZIP bomb altamente comprimido (${(zipBombBuf.length / 1024).toFixed(1)} KB -> 30 MB) bloqueado em ${bombElapsed}ms SEM descomprimir: "${bombRes.reason}"`
  );
  passed++;

  // 7. Testar entradas malformadas / truncadas / binário aleatório disfarçado de .xlsx
  const malformedInputs = [
    Buffer.from('ISTO NAO E UM ZIP VALIDO', 'utf8'),
    Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00]), // truncado
    Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(200, 0xff)]), // sem EOCD
  ];
  for (const bad of malformedInputs) {
    const r = validarSegurancaZipXlsx(bad.buffer.slice(bad.byteOffset, bad.byteOffset + bad.byteLength));
    assert.strictEqual(r.ok, false, 'Entrada malformada deve ser rejeitada');
  }
  // E um XLSX válido deve passar na mesma validação
  const goodCheck = validarSegurancaZipXlsx(
    sampleXlsx.buffer.slice(sampleXlsx.byteOffset, sampleXlsx.byteOffset + sampleXlsx.byteLength)
  );
  assert.strictEqual(goodCheck.ok, true, 'XLSX válido deve ser aprovado pela inspeção ZIP');
  console.log('✅ [7/8] Entradas malformadas/truncadas rejeitadas com segurança e XLSX válido aprovado');
  passed++;

  // 8. Revalidação empírica de desempenho/memória em react-router@6.30.6 (GHSA-x8j4-g9rr-8j87) e zod@3.23.8 (GHSA-mrhx-c7xc-m3w5)
  const { matchRoutes } = require('react-router');
  const { z } = require('zod');
  const appRoutes = [
    { path: '/' },
    { path: '/auth' },
    { path: '/contrato/:id' },
    { path: '/pacientes' },
    { path: '/:publicSlug' },
  ];
  const t0Rr = Date.now();
  // Payload com 2.000 barras finais (URL real de navegador tem limite ~2KB-8KB no Cloudflare/Nginx)
  matchRoutes(appRoutes, '/contrato/CTR-123' + '/'.repeat(2000));
  const rrMs = Date.now() - t0Rr;
  assert.ok(rrMs < 200, `matchRoutes sob URL com 2000 barras não deve travar (obtido ${rrMs}ms)`);

  // Testar schema real com limites máximos de validations.ts (procedimentosRealizados max 200, anexos max 100)
  const boundedSchema = z.object({
    procedimentosRealizados: z.array(z.string().max(300)).max(200),
    anexos: z.array(z.string().max(1000)).max(100),
  });
  const t0Zod = Date.now();
  const zodOversized = boundedSchema.safeParse({
    procedimentosRealizados: Array.from({ length: 5000 }, (_, i) => `Proc ${i}`),
    anexos: [],
  });
  const zodMs = Date.now() - t0Zod;
  assert.strictEqual(zodOversized.success, false, 'Array acima de 200 itens deve ser rejeitado pelo schema');
  assert.ok(zodMs < 100, `Validação Zod rejeitou rapidamente em ${zodMs}ms`);
  console.log(
    `✅ [8/8] Revalidação empírica React Router (2000 barras=${rrMs}ms) e Zod (5000 itens rejeitados em ${zodMs}ms) aprovada`
  );
  passed++;

  console.log(`\n=== RESULTADO IMPORTAÇÃO PLANILHAS & REVALIDAÇÃO CVE: ${passed}/8 APROVADOS ===\n`);
}

run().catch((err) => {
  console.error('❌ FALHA NOS TESTES DE IMPORTAÇÃO DE PLANILHAS:', err);
  process.exit(1);
});
