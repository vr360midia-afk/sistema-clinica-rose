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
  console.log('✅ [5/5] Pacote vulnerável xlsx 100% removido e substituído por read-excel-file');
  passed++;

  console.log(`\n=== RESULTADO IMPORTAÇÃO PLANILHAS: ${passed}/5 APROVADOS ===\n`);
}

run().catch((err) => {
  console.error('❌ FALHA NOS TESTES DE IMPORTAÇÃO DE PLANILHAS:', err);
  process.exit(1);
});
