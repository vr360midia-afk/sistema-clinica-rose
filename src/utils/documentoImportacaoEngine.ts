/**
 * V5.2 — MOTOR LOCAL DE IMPORTAÇÃO SEGURA DE DOCUMENTOS (.DOCX, .PDF, .TXT, .MD, .HTML)
 *
 * - 100% local no navegador (ZERO IA externa / ZERO envio a APIs de terceiros).
 * - Validação estrita de upload (extensão, tamanho, magic bytes, bloqueio de executáveis/SVG/macros).
 * - Sanitização anti-XSS rigorosa (remove <script>, <iframe>, on*=, javascript:, vbscript:, data:text/html).
 * - DOCX / TXT: conversão para conteúdo editável com detecção explícita de eventuais perdas de formatação.
 * - PDF: detecta assinatura digital prévia (/ByteRange, /SubFilter, /Type /Sig) e BLOQUEIA modificação
 *   de PDFs previamente assinados; quando compatível, PRESERVA o arquivo PDF original (upload em Storage
 *   privado, sem Base64 desnecessário no banco) e permite posicionamento de campos de assinatura.
 */

export interface PosicaoAssinaturaPdf {
  id: string;
  papel: string;
  pagina: number;
  xPercent: number;
  yPercent: number;
  larguraPercent: number;
}

export interface ResultadoImportacaoDocumento {
  tituloSugerido: string;
  conteudoEstruturado: string;
  formatoOrigem: 'docx' | 'pdf' | 'txt' | 'md' | 'html';
  totalParagrafos: number;
  avisos: string[];
  avisosPerdaFormatacao: string[];
  /** Para PDFs compatíveis (não assinados digitalmente), preserva o arquivo original + metadados */
  pdfOriginalPreservado?: {
    nomeArquivo: string;
    tamanhoBytes: number;
    totalPaginas: number;
    assinadoDigitalmente: boolean;
    posicoesAssinatura: PosicaoAssinaturaPdf[];
  } | null;
}

export const TAMANHO_MAXIMO_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB

const EXTENSOES_PERMITIDAS = new Set(['docx', 'pdf', 'txt', 'md', 'html', 'htm']);
const EXTENSOES_PROIBIDAS = new Set([
  'exe', 'dll', 'bat', 'cmd', 'ps1', 'sh', 'js', 'mjs', 'cjs', 'vbs', 'svg', 'docm', 'xlsm', 'php', 'jar', 'msi',
]);

export function sanitizarConteudoContraXss(texto: string): string {
  return String(texto || '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<(?:iframe|object|embed|applet|svg|math|form|meta|link|base)[\s\S]*?(?:<\/(?:iframe|object|embed|applet|svg|math|form)>|\/?>)/gi, '')
    .replace(/\bon[a-z]{2,20}\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\b(?:javascript|vbscript)\s*:/gi, '')
    .replace(/data\s*:\s*text\/html/gi, '')
    .replace(/<[^>]+>/g, '');
}

/**
 * Valida nome, extensão, tamanho e magic bytes do arquivo antes de processar.
 */
export function validarArquivoUploadDocumento(params: {
  nomeArquivo: string;
  tamanhoBytes: number;
  bytesIniciais?: Uint8Array;
}): { valido: boolean; extensao: string; erro?: string } {
  const nome = String(params.nomeArquivo || '').trim();
  const ext = (nome.split('.').pop() || '').toLowerCase();

  if (!ext || EXTENSOES_PROIBIDAS.has(ext) || !EXTENSOES_PERMITIDAS.has(ext)) {
    return {
      valido: false,
      extensao: ext,
      erro: 'Formato de arquivo não permitido por segurança. Utilize apenas .docx, .pdf, .txt, .md ou .html.',
    };
  }

  if (params.tamanhoBytes <= 0) {
    return { valido: false, extensao: ext, erro: 'O arquivo selecionado está vazio.' };
  }

  if (params.tamanhoBytes > TAMANHO_MAXIMO_UPLOAD_BYTES) {
    return {
      valido: false,
      extensao: ext,
      erro: 'Arquivo excede o limite máximo de 15 MB.',
    };
  }

  if (params.bytesIniciais && params.bytesIniciais.length >= 4) {
    const b = params.bytesIniciais;
    if (ext === 'pdf') {
      const isPdfMagic = b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46; // %PDF
      if (!isPdfMagic) {
        return {
          valido: false,
          extensao: ext,
          erro: 'Assinatura binária inválida: o arquivo não corresponde a um PDF legítimo (%PDF).',
        };
      }
    }
    if (ext === 'docx') {
      const isZipMagic = b[0] === 0x50 && b[1] === 0x4b && (b[2] === 0x03 || b[2] === 0x05); // PK\x03\x04
      if (!isZipMagic) {
        return {
          valido: false,
          extensao: ext,
          erro: 'Assinatura binária inválida: o arquivo não corresponde a um documento .docx válido.',
        };
      }
    }
  }

  return { valido: true, extensao: ext };
}

function decodificarNomesPdfHex(texto: string): string {
  // PDF Name objects permitem escape hexadecimal #XX (ex.: /ETSI#2ECAdES#2Edetached)
  return texto.replace(/#([0-9a-fA-F]{2})/g, (_, hex) => {
    const code = parseInt(hex, 16);
    return code >= 32 && code <= 126 ? String.fromCharCode(code) : _;
  });
}

function bytesParaLatin1(bytes: Uint8Array): string {
  let text = '';
  const step = 32768;
  for (let i = 0; i < bytes.length; i += step) {
    text += String.fromCharCode(...bytes.subarray(i, Math.min(bytes.length, i + step)));
  }
  return text;
}

function inspecionarTextoEstruturasAssinaturaPdf(textoBruto: string): {
  assinadoDigitalmente: boolean;
  tipoDetectado?: string;
  motivo?: string;
} {
  const text = decodificarNomesPdfHex(textoBruto);

  const temByteRange = /\/ByteRange\s*\[\s*\d+\s+\d+\s+\d+\s+\d+\s*\]/.test(text);
  const matchSubFilter = text.match(
    /\/SubFilter\s*\/(adbe\.pkcs7\.(?:detached|sha1)|adbe\.x509\.rsa_sha1|ETSI\.CAdES\.detached|ETSI\.RFC3161)/i
  );
  const temTypeSig = /\/Type\s*\/Sig\b/.test(text);
  const temDocTimeStamp = /\/Type\s*\/DocTimeStamp\b/i.test(text);
  const temContentsHexOuBinario =
    /\/Contents\s*<[0-9a-fA-F\s]{32,}>/.test(text) || /\/Contents\s*\([^)]{16,}\)/.test(text);
  const temDocMdpOuFieldMdp =
    /\/TransformMethod\s*\/(?:DocMDP|FieldMDP|UR3)\b/i.test(text) ||
    (/\/Perms\s*<<[\s\S]{0,400}\/(?:DocMDP|UR3)\b/i.test(text));
  const temPadesLtvDss =
    /\/DSS\b/.test(text) && /\/(?:VRI|Certs|OCSPs|CRLs)\b/.test(text);
  const matchSigFlags = text.match(/\/SigFlags\s+(\d+)/);
  const sigFlagsTemAssinatura = matchSigFlags ? (parseInt(matchSigFlags[1], 10) & 1) === 1 : false;
  const temCampoSigPreenchido =
    /\/FT\s*\/Sig\b[\s\S]{0,600}\/V\s+(?:\d+\s+\d+\s+R|<<)/.test(text) ||
    /\/V\s+(?:\d+\s+\d+\s+R|<<)[\s\S]{0,600}\/FT\s*\/Sig\b/.test(text);

  if (temDocTimeStamp || (matchSubFilter && /ETSI\.RFC3161/i.test(matchSubFilter[1]))) {
    return {
      assinadoDigitalmente: true,
      tipoDetectado: 'DOC_TIMESTAMP_RFC3161',
      motivo:
        'PDF com carimbo de tempo criptográfico (PAdES-T / RFC 3161 /DocTimeStamp) detectado. Arquivos selados não podem ser modificados.',
    };
  }

  if (matchSubFilter) {
    const sf = matchSubFilter[1];
    const isCades = /ETSI\.CAdES/i.test(sf);
    return {
      assinadoDigitalmente: true,
      tipoDetectado: isCades ? 'PADES_CADES' : 'PKCS7_ADBE',
      motivo: `PDF previamente assinado digitalmente detectado (/SubFilter /${sf}${temByteRange ? ' + /ByteRange' : ''}). Por integridade documental, PDFs assinados não podem ser modificados.`,
    };
  }

  if (temByteRange && (temTypeSig || temContentsHexOuBinario)) {
    return {
      assinadoDigitalmente: true,
      tipoDetectado: 'BYTERANGE_CRYPTO_SIG',
      motivo:
        'PDF previamente assinado digitalmente detectado (/ByteRange + bloco criptográfico). Por integridade documental, PDFs assinados não podem ser modificados.',
    };
  }

  if (temDocMdpOuFieldMdp) {
    return {
      assinadoDigitalmente: true,
      tipoDetectado: 'CERTIFICATION_DOCMDP',
      motivo:
        'PDF com assinatura de certificação ou bloqueio de integridade (/DocMDP / /FieldMDP / /Perms) detectado. Não é permitido modificar arquivos certificados.',
    };
  }

  if (temPadesLtvDss) {
    return {
      assinadoDigitalmente: true,
      tipoDetectado: 'PADES_LTV_DSS',
      motivo:
        'PDF com validação de longo prazo PAdES-LTV (/DSS / /VRI / certificados embutidos) detectado. Por integridade documental, não pode ser modificado.',
    };
  }

  if ((sigFlagsTemAssinatura && temCampoSigPreenchido) || (temTypeSig && temContentsHexOuBinario)) {
    return {
      assinadoDigitalmente: true,
      tipoDetectado: 'ACROFORM_SIGNED_FIELD',
      motivo:
        'PDF com campo de assinatura digital preenchido (/AcroForm /SigFlags + /FT /Sig /V) detectado. Arquivos assinados não podem ser modificados.',
    };
  }

  return { assinadoDigitalmente: false };
}

/**
 * Detecta se um PDF possui assinatura digital embutida em múltiplas estruturas criptográficas:
 * PKCS#7 (adbe.pkcs7.detached/sha1, x509), PAdES/CAdES (ETSI.CAdES.detached), ICP-Brasil,
 * Carimbo de Tempo (RFC3161 / /DocTimeStamp), Certificação (/DocMDP / /FieldMDP / /Perms),
 * PAdES-LTV (/DSS + /VRI|/Certs), e AcroForm assinado (/SigFlags + /FT /Sig /V), inclusive nomes #XX.
 * Regra obrigatória: NUNCA modificar PDFs previamente assinados digitalmente (0 bytes alterados).
 */
export function detectarAssinaturaDigitalEmPdf(buffer: ArrayBuffer | Uint8Array): {
  assinadoDigitalmente: boolean;
  tipoDetectado?: string;
  motivo?: string;
} {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const text = bytesParaLatin1(bytes);
  return inspecionarTextoEstruturasAssinaturaPdf(text);
}

async function inflarZlibStream(compressed: Uint8Array): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === 'undefined') return null;
  for (const format of ['deflate', 'deflate-raw'] as const) {
    try {
      const ds = new DecompressionStream(format);
      const writer = ds.writable.getWriter();
      await writer.write(compressed as unknown as BufferSource);
      await writer.close();
      const reader = ds.readable.getReader();
      const chunks: Uint8Array[] = [];
      let totalLen = 0;
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          totalLen += value.length;
        }
      }
      const merged = new Uint8Array(totalLen);
      let offset = 0;
      for (const c of chunks) {
        merged.set(c, offset);
        offset += c.length;
      }
      return merged;
    } catch {
      // tenta próximo formato
    }
  }
  return null;
}

/**
 * Inspeção profunda assíncrona: além da varredura direta, descomprime Object Streams
 * FlateDecode (/ObjStm) de PDFs 1.5+ para detectar assinaturas/certificações compactadas
 * sem alterar um único byte do arquivo original.
 */
export async function detectarAssinaturaDigitalEmPdfProfunda(
  buffer: ArrayBuffer | Uint8Array
): Promise<{
  assinadoDigitalmente: boolean;
  tipoDetectado?: string;
  motivo?: string;
}> {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const direta = detectarAssinaturaDigitalEmPdf(bytes);
  if (direta.assinadoDigitalmente) return direta;

  const rawText = bytesParaLatin1(bytes);
  if (!/\/ObjStm\b/.test(rawText) && !/\/FlateDecode\b/.test(rawText)) {
    return { assinadoDigitalmente: false };
  }

  // Varre streams FlateDecode (limitado a até 24 streams de até 512 KB cada para segurança de memória)
  const streamRegex = /<<[\s\S]{0,600}\/FlateDecode[\s\S]{0,400}>>\s*stream\r?\n/g;
  let match: RegExpExecArray | null;
  let inspecionados = 0;
  let textoDescomprimido = '';

  while ((match = streamRegex.exec(rawText)) !== null && inspecionados < 24) {
    const startIdx = match.index + match[0].length;
    const endIdx = rawText.indexOf('endstream', startIdx);
    if (endIdx <= startIdx) continue;
    let sliceEnd = endIdx;
    while (sliceEnd > startIdx && (bytes[sliceEnd - 1] === 0x0a || bytes[sliceEnd - 1] === 0x0d)) {
      sliceEnd--;
    }
    const len = sliceEnd - startIdx;
    if (len <= 2 || len > 512 * 1024) continue;
    inspecionados++;
    const inflated = await inflarZlibStream(bytes.subarray(startIdx, sliceEnd));
    if (inflated && inflated.length > 0) {
      textoDescomprimido += '\n' + bytesParaLatin1(inflated);
    }
  }

  if (textoDescomprimido) {
    const det = inspecionarTextoEstruturasAssinaturaPdf(rawText + '\n' + textoDescomprimido);
    if (det.assinadoDigitalmente) {
      return {
        ...det,
        tipoDetectado: det.tipoDetectado ? `OBJSTM_${det.tipoDetectado}` : 'OBJSTM_COMPRESSED_SIG',
      };
    }
  }

  return { assinadoDigitalmente: false };
}

/**
 * Analisa o XML de um DOCX para alertar transparentemente sobre eventuais perdas de formatação
 * (ex.: desenhos flutuantes, caixas de texto, múltiplas colunas, notas de rodapé, macros/objetos).
 */
export function detectarPerdasFormatacaoDocx(xml: string): string[] {
  const perdas: string[] = [];
  if (/<w:drawing\b|<v:shape\b|<w:pict\b/.test(xml)) {
    perdas.push('Imagens ou formas flutuantes do Word podem precisar ser reinseridas pelo botão de imagem do editor.');
  }
  if (/<w:cols\s+[^>]*w:num="(?:[2-9]|\d{2,})"/.test(xml)) {
    perdas.push('Layout em múltiplas colunas foi convertido para fluxo vertical linear.');
  }
  if (/<w:footnoteReference\b|<w:endnoteReference\b/.test(xml)) {
    perdas.push('Notas de rodapé/fim do documento original não são migradas automaticamente.');
  }
  if (/<w:object\b|<w:oleObject\b/.test(xml)) {
    perdas.push('Objetos incorporados (OLE/gráficos externos) foram ignorados por segurança.');
  }
  if (/<w:txbxContent\b/.test(xml)) {
    perdas.push('Caixas de texto flutuantes podem perder posicionamento absoluto.');
  }
  return perdas;
}

function extrairTituloDoNomeArquivo(nomeArquivo: string): string {
  const semExt = String(nomeArquivo || 'Documento Importado')
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!semExt) return 'Documento Importado';
  return semExt.charAt(0).toUpperCase() + semExt.slice(1);
}

function decodificarEntidadesXml(texto: string): string {
  return texto
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

/**
 * Converte HTML em texto estruturado seguro sem expor HTML nem permitir XSS.
 */
export function converterHtmlParaTextoEstruturado(html: string): string {
  let s = String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<(?:iframe|object|embed|svg|math)[\s\S]*?(?:<\/(?:iframe|object|embed|svg|math)>|\/?>)/gi, '')
    .replace(/\bon[a-z]{2,20}\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\b(?:javascript|vbscript)\s*:/gi, '')
    .replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, (_, t) => `\n[${t.replace(/<[^>]+>/g, '').trim()}]\n`)
    .replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, (_, t) => `\n[SUB:${t.replace(/<[^>]+>/g, '').trim()}]\n`)
    .replace(/<h[3-6][^>]*>([\s\S]*?)<\/h[3-6]>/gi, (_, t) => `\n**${t.replace(/<[^>]+>/g, '').trim()}**\n`)
    .replace(/<(?:strong|b)[^>]*>([\s\S]*?)<\/(?:strong|b)>/gi, '**$1**')
    .replace(/<(?:em|i)[^>]*>([\s\S]*?)<\/(?:em|i)>/gi, '*$1*')
    .replace(/<u[^>]*>([\s\S]*?)<\/u>/gi, '__$1__')
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_, t) => `\n• ${t.replace(/<[^>]+>/g, '').trim()}`)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|tr|section|article)>/gi, '\n')
    .replace(/<\/(?:td|th)>/gi, ' | ')
    .replace(/<[^>]+>/g, '');

  s = sanitizarConteudoContraXss(decodificarEntidadesXml(s))
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return s;
}

/**
 * Converte XML interno (`word/document.xml`) de um arquivo .DOCX em texto estruturado
 * preservando títulos, parágrafos, listas e tabelas.
 */
export function extrairTextoEstruturadoDeDocumentXml(xml: string): string {
  const blocos: string[] = [];

  const tokenRegex = /<w:tbl\b[\s\S]*?<\/w:tbl>|<w:p\b[\s\S]*?<\/w:p>/g;
  let m: RegExpExecArray | null;
  while ((m = tokenRegex.exec(xml)) !== null) {
    const chunk = m[0];
    if (chunk.startsWith('<w:tbl')) {
      const linhasTbl: string[] = [];
      const rows = chunk.match(/<w:tr\b[\s\S]*?<\/w:tr>/g) || [];
      for (const row of rows) {
        const cells = row.match(/<w:tc\b[\s\S]*?<\/w:tc>/g) || [];
        const textos = cells.map((cell) => {
          const ts = Array.from(cell.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g))
            .map((x) => decodificarEntidadesXml(x[1]))
            .join('')
            .replace(/\s+/g, ' ')
            .trim();
          return ts || '—';
        });
        if (textos.length > 0) {
          linhasTbl.push(`| ${textos.join(' | ')} |`);
        }
      }
      if (linhasTbl.length > 0) {
        blocos.push(linhasTbl.join('\n'));
      }
      continue;
    }

    const isHeading = /<w:pStyle\s+[^>]*w:val="(?:Heading|T[ií]tulo|Title)[^"]*"/i.test(chunk);
    const isList = /<w:numPr\b/.test(chunk);
    const isBoldParagraph =
      /<w:b(?:\s+w:val="(?:1|true)")?\s*\/>/.test(chunk) && !/<w:b\s+w:val="(?:0|false)"/.test(chunk);

    const textoParagrafo = Array.from(chunk.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g))
      .map((x) => decodificarEntidadesXml(x[1]))
      .join('')
      .trim();

    if (!textoParagrafo) continue;

    if (isHeading) {
      blocos.push(`[${textoParagrafo}]`);
    } else if (isList) {
      blocos.push(`• ${textoParagrafo}`);
    } else if (isBoldParagraph && textoParagrafo.length <= 120) {
      blocos.push(`**${textoParagrafo}**`);
    } else {
      blocos.push(textoParagrafo);
    }
  }

  return sanitizarConteudoContraXss(blocos.join('\n\n').replace(/\n{3,}/g, '\n\n').trim());
}

async function inflarDeflateRaw(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream !== 'undefined') {
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    await writer.write(compressed as unknown as BufferSource);
    await writer.close();
    const reader = ds.readable.getReader();
    const chunks: Uint8Array[] = [];
    let totalLen = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        totalLen += value.length;
      }
    }
    const merged = new Uint8Array(totalLen);
    let offset = 0;
    for (const c of chunks) {
      merged.set(c, offset);
      offset += c.length;
    }
    return merged;
  }
  throw new Error('Navegador sem suporte a descompressão nativa para arquivos .docx.');
}

export async function extrairDocumentXmlDeDocxBuffer(buffer: ArrayBuffer): Promise<string> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65558); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('Arquivo .docx inválido ou corrompido.');
  }

  const cdEntries = view.getUint16(eocdOffset + 10, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);
  const decoder = new TextDecoder('utf-8');

  for (let i = 0; i < cdEntries; i++) {
    if (cdOffset + 46 > bytes.length || view.getUint32(cdOffset, true) !== 0x02014b50) break;
    const compressionMethod = view.getUint16(cdOffset + 10, true);
    const compressedSize = view.getUint32(cdOffset + 20, true);
    const fileNameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localHeaderOffset = view.getUint32(cdOffset + 42, true);
    const fileName = decoder.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + fileNameLen));

    cdOffset += 46 + fileNameLen + extraLen + commentLen;

    if (fileName === 'word/document.xml') {
      const localNameLen = view.getUint16(localHeaderOffset + 26, true);
      const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
      const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
      const rawSlice = bytes.subarray(dataStart, dataStart + compressedSize);
      if (compressionMethod === 0) {
        return decoder.decode(rawSlice);
      }
      if (compressionMethod === 8) {
        const inflated = await inflarDeflateRaw(rawSlice);
        return decoder.decode(inflated);
      }
      throw new Error(`Método de compressão ZIP não suportado (${compressionMethod}).`);
    }
  }

  throw new Error('Não foi possível encontrar o conteúdo principal dentro do arquivo .docx.');
}

async function extrairTextoEPaginasDePdfBuffer(buffer: ArrayBuffer): Promise<{
  texto: string;
  totalPaginas: number;
}> {
  const pdfjs = await import('pdfjs-dist');
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(buffer), useSystemFonts: true });
  const pdfDoc = await loadingTask.promise;
  const paginas: string[] = [];

  for (let p = 1; p <= pdfDoc.numPages; p++) {
    const page = await pdfDoc.getPage(p);
    const content = await page.getTextContent();
    let linhaAtual = '';
    const linhasPag: string[] = [];
    let ultimoY: number | null = null;

    for (const item of content.items as any[]) {
      const str = String(item?.str || '');
      const y = Array.isArray(item?.transform) ? Math.round(item.transform[5]) : ultimoY;
      if (ultimoY !== null && y !== null && Math.abs(y - ultimoY) > 4) {
        if (linhaAtual.trim()) linhasPag.push(linhaAtual.trim());
        linhaAtual = str;
      } else {
        linhaAtual += (linhaAtual && str && !linhaAtual.endsWith(' ') ? ' ' : '') + str;
      }
      ultimoY = y;
    }
    if (linhaAtual.trim()) linhasPag.push(linhaAtual.trim());
    if (linhasPag.length > 0) paginas.push(linhasPag.join('\n'));
  }

  return {
    texto: sanitizarConteudoContraXss(paginas.join('\n\n---QUEBRA-DE-PAGINA---\n\n').trim()),
    totalPaginas: pdfDoc.numPages,
  };
}

/**
 * Importa localmente um arquivo (.docx, .pdf, .txt, .md, .html) com validação de segurança,
 * detecção de assinatura digital em PDF, detecção de perdas de formatação em DOCX e sanitização anti-XSS.
 */
export async function importarArquivoParaDocumentoClinico(
  file: File
): Promise<ResultadoImportacaoDocumento> {
  const nome = file.name || 'documento.txt';
  const buf = await file.arrayBuffer();
  const bytesIniciais = new Uint8Array(buf.slice(0, 16));

  const validacao = validarArquivoUploadDocumento({
    nomeArquivo: nome,
    tamanhoBytes: file.size,
    bytesIniciais,
  });
  if (!validacao.valido) {
    throw new Error(validacao.erro || 'Arquivo inválido.');
  }

  const ext = validacao.extensao;
  const avisos: string[] = [];
  const avisosPerdaFormatacao: string[] = [];
  let conteudo = '';
  let formatoOrigem: ResultadoImportacaoDocumento['formatoOrigem'] = 'txt';
  let pdfOriginalPreservado: ResultadoImportacaoDocumento['pdfOriginalPreservado'] = null;

  if (ext === 'txt' || ext === 'md') {
    formatoOrigem = ext === 'md' ? 'md' : 'txt';
    const textoBruto = new TextDecoder('utf-8').decode(buf);
    conteudo = sanitizarConteudoContraXss(
      textoBruto
        .replace(/\r\n/g, '\n')
        .replace(/^#\s+(.+)$/gm, '[$1]')
        .replace(/^##\s+(.+)$/gm, '[SUB:$1]')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
    );
  } else if (ext === 'html' || ext === 'htm') {
    formatoOrigem = 'html';
    const htmlBruto = new TextDecoder('utf-8').decode(buf);
    conteudo = converterHtmlParaTextoEstruturado(htmlBruto);
    avisos.push('Códigos HTML foram convertidos para formatação visual segura (sanitização anti-XSS).');
  } else if (ext === 'docx') {
    formatoOrigem = 'docx';
    const xml = await extrairDocumentXmlDeDocxBuffer(buf);
    avisosPerdaFormatacao.push(...detectarPerdasFormatacaoDocx(xml));
    conteudo = extrairTextoEstruturadoDeDocumentXml(xml);
  } else if (ext === 'pdf') {
    formatoOrigem = 'pdf';
    // Regra obrigatória: verificar se o PDF já possui assinatura digital (inclusive /ObjStm) e impedir modificação!
    const detSig = await detectarAssinaturaDigitalEmPdfProfunda(buf);
    if (detSig.assinadoDigitalmente) {
      throw new Error(
        detSig.motivo ||
          'Este PDF já está assinado digitalmente e não pode ser modificado para preservar sua integridade.'
      );
    }

    let totalPaginas = 1;
    try {
      const extr = await extrairTextoEPaginasDePdfBuffer(buf);
      conteudo = extr.texto;
      totalPaginas = extr.totalPaginas;
    } catch {
      totalPaginas = 1;
    }

    if (!conteudo) {
      conteudo = `[DOCUMENTO PDF ORIGINAL PRESERVADO]\nArquivo original: ${nome}\nEste documento preserva o arquivo PDF original enviado pela clínica, com campos de assinatura posicionados para validação do paciente.`;
      avisos.push('PDF sem camada de texto selecionável: o arquivo PDF original foi preservado integralmente.');
    } else {
      avisos.push('Arquivo PDF original preservado com posicionamento configurável dos campos de assinatura.');
    }

    pdfOriginalPreservado = {
      nomeArquivo: nome,
      tamanhoBytes: file.size,
      totalPaginas,
      assinadoDigitalmente: false,
      posicoesAssinatura: [
        {
          id: 'sig-pdf-prof',
          papel: 'Profissional Responsável',
          pagina: totalPaginas,
          xPercent: 8,
          yPercent: 80,
          larguraPercent: 40,
        },
        {
          id: 'sig-pdf-pac',
          papel: 'Paciente / Responsável Legal',
          pagina: totalPaginas,
          xPercent: 52,
          yPercent: 80,
          larguraPercent: 40,
        },
      ],
    };
  }

  if (!conteudo.trim()) {
    throw new Error('Não foi possível extrair conteúdo legível do arquivo selecionado.');
  }

  const linhasNaoVazias = conteudo.split('\n').map((l) => l.trim()).filter(Boolean);
  const primeiraLinhaLimpa = (linhasNaoVazias[0] || '')
    .replace(/^\[(?:SUB:)?|\]$/g, '')
    .replace(/^\*\*|\*\*$/g, '')
    .trim();

  const tituloSugerido =
    primeiraLinhaLimpa.length >= 4 && primeiraLinhaLimpa.length <= 90 && formatoOrigem !== 'pdf'
      ? primeiraLinhaLimpa
      : extrairTituloDoNomeArquivo(nome);

  return {
    tituloSugerido,
    conteudoEstruturado: conteudo,
    formatoOrigem,
    totalParagrafos: linhasNaoVazias.length,
    avisos,
    avisosPerdaFormatacao,
    pdfOriginalPreservado,
  };
}
