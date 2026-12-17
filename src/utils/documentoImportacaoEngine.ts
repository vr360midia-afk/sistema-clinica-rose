/**
 * V5.2 — MOTOR LOCAL DE IMPORTAÇÃO DE DOCUMENTOS (.DOCX, .PDF, .TXT, .MD, .HTML)
 *
 * 100% local no navegador (ZERO envio a APIs externas / ZERO IA externa).
 * Converte arquivos existentes da clínica em texto estruturado seguro e editável
 * no Editor Visual da Central de Documentos Clínicos, sem jamais expor HTML bruto.
 */

export interface ResultadoImportacaoDocumento {
  tituloSugerido: string;
  conteudoEstruturado: string;
  formatoOrigem: 'docx' | 'pdf' | 'txt' | 'md' | 'html';
  totalParagrafos: number;
  avisos: string[];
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
 * Converte HTML seguro (ex.: colado ou importado de .html) em nosso formato estruturado
 * sem nenhuma tag HTML exposta ao usuário comum.
 */
export function converterHtmlParaTextoEstruturado(html: string): string {
  let s = String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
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

  s = decodificarEntidadesXml(s)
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

  // Processa tabelas e parágrafos em ordem de aparição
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

    // Parágrafo Word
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

  return blocos.join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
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

/**
 * Leitor ZIP minimalista e seguro para extrair exclusivamente `word/document.xml` de arquivos .DOCX.
 */
export async function extrairDocumentXmlDeDocxBuffer(buffer: ArrayBuffer): Promise<string> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  // Localiza End of Central Directory (assinatura 0x06054b50)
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

async function extrairTextoDePdfBuffer(buffer: ArrayBuffer): Promise<string> {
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

  return paginas.join('\n\n---QUEBRA-DE-PAGINA---\n\n').trim();
}

/**
 * Importa localmente um arquivo (.docx, .pdf, .txt, .md, .html) e devolve
 * título sugerido + conteúdo estruturado seguro para o editor visual.
 */
export async function importarArquivoParaDocumentoClinico(
  file: File
): Promise<ResultadoImportacaoDocumento> {
  const nome = file.name || 'documento.txt';
  const ext = (nome.split('.').pop() || '').toLowerCase();
  const avisos: string[] = [];
  let conteudo = '';
  let formatoOrigem: ResultadoImportacaoDocumento['formatoOrigem'] = 'txt';

  if (ext === 'txt' || ext === 'md') {
    formatoOrigem = ext === 'md' ? 'md' : 'txt';
    conteudo = (await file.text())
      .replace(/\r\n/g, '\n')
      .replace(/^#\s+(.+)$/gm, '[$1]')
      .replace(/^##\s+(.+)$/gm, '[SUB:$1]')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  } else if (ext === 'html' || ext === 'htm') {
    formatoOrigem = 'html';
    conteudo = converterHtmlParaTextoEstruturado(await file.text());
    avisos.push('Códigos HTML foram convertidos automaticamente para formatação visual segura.');
  } else if (ext === 'docx') {
    formatoOrigem = 'docx';
    const buf = await file.arrayBuffer();
    const xml = await extrairDocumentXmlDeDocxBuffer(buf);
    conteudo = extrairTextoEstruturadoDeDocumentXml(xml);
  } else if (ext === 'pdf') {
    formatoOrigem = 'pdf';
    const buf = await file.arrayBuffer();
    conteudo = await extrairTextoDePdfBuffer(buf);
    if (!conteudo) {
      avisos.push('O PDF parece ser composto apenas por imagens digitalizadas (sem camada de texto selecionável).');
    }
  } else {
    throw new Error('Formato não suportado. Utilize arquivos .docx, .pdf, .txt, .md ou .html.');
  }

  if (!conteudo.trim()) {
    throw new Error('Não foi possível extrair texto legível do arquivo selecionado.');
  }

  const linhasNaoVazias = conteudo.split('\n').map((l) => l.trim()).filter(Boolean);
  const primeiraLinhaLimpa = (linhasNaoVazias[0] || '')
    .replace(/^\[(?:SUB:)?|\]$/g, '')
    .replace(/^\*\*|\*\*$/g, '')
    .trim();

  const tituloSugerido =
    primeiraLinhaLimpa.length >= 4 && primeiraLinhaLimpa.length <= 90
      ? primeiraLinhaLimpa
      : extrairTituloDoNomeArquivo(nome);

  return {
    tituloSugerido,
    conteudoEstruturado: conteudo,
    formatoOrigem,
    totalParagrafos: linhasNaoVazias.length,
    avisos,
  };
}
