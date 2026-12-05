import type jsPDF from 'jspdf';

const loadPdfDeps = async () => {
  const [{ default: JsPDF }, { default: html2canvas }] = await Promise.all([
    import('jspdf'),
    import('html2canvas'),
  ]);
  return { JsPDF, html2canvas };
};

const sanitizeFilename = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9-_ ]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .toLowerCase() || 'documento';

const waitForImages = async (doc: Document) => {
  const imgs = Array.from(doc.images || []);
  await Promise.all(
    imgs.map(
      (img) =>
        new Promise<void>((resolve) => {
          const finish = () => {
            if (typeof img.decode === 'function') {
              img.decode().then(() => resolve()).catch(() => resolve());
            } else {
              resolve();
            }
          };
          if (img.complete && img.naturalWidth > 0) return finish();
          img.addEventListener('load', finish, { once: true });
          img.addEventListener('error', () => resolve(), { once: true });
          setTimeout(resolve, 4000);
        })
    )
  );
};

/**
 * Pré-rasteriza imagens SVG (ex.: data:image/svg+xml de assinaturas profissionais)
 * para PNG em alta resolução (3x) via canvas offscreen antes do html2canvas,
 * prevenindo renderização em branco no Safari iOS, Android Chrome e iframes ocultos.
 */
const preRasterizeSvgImages = async (doc: Document) => {
  const imgs = Array.from(doc.images || []);
  const svgImgs = imgs.filter((img) => {
    const src = (img.getAttribute('src') || img.src || '').trim();
    return src.startsWith('data:image/svg+xml') || /\.svg(\?|$)/i.test(src);
  });

  if (svgImgs.length === 0) return;

  await Promise.all(
    svgImgs.map(
      (img) =>
        new Promise<void>((resolve) => {
          const src = (img.getAttribute('src') || img.src || '').trim();
          const loader = new Image();
          loader.crossOrigin = 'anonymous';
          const timer = setTimeout(resolve, 4000);

          loader.onload = () => {
            clearTimeout(timer);
            try {
              // Tenta extrair dimensões reais do SVG (naturalWidth/Height ou viewBox)
              let baseW = loader.naturalWidth || 0;
              let baseH = loader.naturalHeight || 0;
              if ((!baseW || !baseH) && src.startsWith('data:image/svg+xml')) {
                try {
                  const decoded = src.includes(';base64,')
                    ? atob(src.split(';base64,')[1] || '')
                    : decodeURIComponent(src.split(',')[1] || '');
                  const vb = decoded.match(/viewBox=["']?\s*[\d.-]+\s+[\d.-]+\s+([\d.]+)\s+([\d.]+)/i);
                  if (vb) {
                    baseW = parseFloat(vb[1]) || 380;
                    baseH = parseFloat(vb[2]) || 100;
                  }
                } catch {
                  /* noop */
                }
              }
              if (!baseW || !baseH) {
                const rect = img.getBoundingClientRect();
                baseW = rect.width > 10 ? rect.width : 380;
                baseH = rect.height > 10 ? rect.height : 100;
              }

              const dpiScale = 3;
              const canvas = document.createElement('canvas');
              canvas.width = Math.max(1, Math.round(baseW * dpiScale));
              canvas.height = Math.max(1, Math.round(baseH * dpiScale));
              const ctx = canvas.getContext('2d');
              if (ctx) {
                ctx.clearRect(0, 0, canvas.width, canvas.height);
                ctx.drawImage(loader, 0, 0, canvas.width, canvas.height);
                const pngDataUrl = canvas.toDataURL('image/png');
                if (pngDataUrl && pngDataUrl.startsWith('data:image/png;base64,') && pngDataUrl.length > 200) {
                  img.src = pngDataUrl;
                }
              }
            } catch {
              /* mantém src original caso navegador bloqueie canvas */
            }
            resolve();
          };

          loader.onerror = () => {
            clearTimeout(timer);
            resolve();
          };

          loader.src = src;
        })
    )
  );
};

/**
 * Renderiza um HTML completo em um iframe oculto e baixa como PDF (A4).
 * Blindado contra Text Size Inflation do iOS Safari / Android Chrome e com paginação A4 fiel.
 */
export const renderHtmlToPdf = async (html: string): Promise<jsPDF | null> => {
  const TARGET_WIDTH_PX = 820;
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.width = String(TARGET_WIDTH_PX);
  iframe.height = '1160';
  iframe.style.cssText =
    `position:fixed;left:-10000px;top:0;width:${TARGET_WIDTH_PX}px;min-width:${TARGET_WIDTH_PX}px;max-width:${TARGET_WIDTH_PX}px;height:1160px;border:0;opacity:0;pointer-events:none;`;
  document.body.appendChild(iframe);

  try {
    const idoc = iframe.contentDocument;
    if (!idoc) throw new Error('iframe indisponível');

    // Remove auto-print scripts e neutraliza viewport mobile / auto-detecção de telefone do iOS Safari
    let cleanHtml = html
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<meta[^>]*name=["']viewport["'][^>]*>/gi, '');

    const pdfNormalizationHead = `
      <meta name="viewport" content="width=${TARGET_WIDTH_PX}, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
      <meta name="format-detection" content="telephone=no, date=no, address=no, email=no" />
      <style id="pdf-a4-normalization">
        html, body, body * {
          -webkit-text-size-adjust: none !important;
          -moz-text-size-adjust: none !important;
          text-size-adjust: none !important;
        }
        html {
          width: ${TARGET_WIDTH_PX}px !important;
          min-width: ${TARGET_WIDTH_PX}px !important;
          max-width: ${TARGET_WIDTH_PX}px !important;
          margin: 0 !important;
          padding: 0 !important;
          background: #ffffff !important;
        }
        body {
          width: ${TARGET_WIDTH_PX}px !important;
          min-width: ${TARGET_WIDTH_PX}px !important;
          max-width: ${TARGET_WIDTH_PX}px !important;
          margin: 0 !important;
          padding: 12px 18px !important;
          background: #ffffff !important;
          box-sizing: border-box !important;
          overflow: visible !important;
        }
        a[href^="tel"], a[x-apple-data-detectors] {
          color: inherit !important;
          text-decoration: none !important;
          font-size: inherit !important;
          font-weight: inherit !important;
        }
      </style>
    `;

    if (/<head[^>]*>/i.test(cleanHtml)) {
      cleanHtml = cleanHtml.replace(/<head[^>]*>/i, (match) => `${match}${pdfNormalizationHead}`);
    } else {
      cleanHtml = `${pdfNormalizationHead}${cleanHtml}`;
    }

    idoc.open();
    idoc.write(cleanHtml);
    idoc.close();

    await new Promise((r) => setTimeout(r, 150));
    await preRasterizeSvgImages(idoc);
    await waitForImages(idoc);
    if ((idoc as any).fonts?.ready) {
      try {
        await (idoc as any).fonts.ready;
      } catch {
        /* noop */
      }
    }

    const body = idoc.body;
    body.style.background = '#ffffff';
    body.style.width = `${TARGET_WIDTH_PX}px`;
    body.style.minWidth = `${TARGET_WIDTH_PX}px`;
    body.style.maxWidth = `${TARGET_WIDTH_PX}px`;
    body.style.margin = '0';
    body.style.padding = '12px 18px';
    body.style.boxSizing = 'border-box';
    (body.style as any).webkitTextSizeAdjust = 'none';
    (body.style as any).textSizeAdjust = 'none';

    // Mapeia posições verticais de blocos que não devem ser cortados ao meio
    const avoidSelectors = [
      '.box-pix',
      '.evitar-corte',
      '[class*="box-pix"]',
      '[class*="evitar-corte"]',
      '.alerta-box',
      '.grid-assinaturas',
      '.bloco-assinaturas',
      '.assinaturas',
      '.assinatura',
      '.campo-assinatura',
      '.rodape-documento',
      '.data-local',
      '.totais-resumo',
      '.totais',
      '.cabecalho',
      '.topo',
      '.titulo-principal',
      '.paragrafo',
      'li',
      'tr',
      'thead',
      '.clausula-titulo',
      '.secao-titulo',
      'h1',
      'h2',
      'h3',
      'h4',
    ];

    const rawAvoidElements = Array.from(idoc.querySelectorAll(avoidSelectors.join(',')));
    const avoidElements = rawAvoidElements.filter((el) => {
      // Se algum elemento pai já está na lista de evitar corte,
      // ignora o elemento filho para manter o bloco pai 100% indivisível.
      let parent = el.parentElement;
      while (parent && parent !== body) {
        if (rawAvoidElements.includes(parent)) {
          return false;
        }
        parent = parent.parentElement;
      }
      return true;
    });

    const scrollY = idoc.defaultView?.scrollY || 0;
    const domAvoidRanges = avoidElements.map((el) => {
      const rect = el.getBoundingClientRect();
      const isHeader =
        /^(h1|h2|h3|h4)$/i.test(el.tagName) ||
        el.classList.contains('clausula-titulo') ||
        el.classList.contains('secao-titulo');
      return {
        top: rect.top + scrollY,
        bottom: rect.bottom + scrollY,
        isHeader,
      };
    });

    const forceBreakSelectors = [
      '.pagina-exclusiva',
      '.quebra-pagina-antes',
      '[style*="break-before: page"]',
      '[style*="page-break-before: always"]',
      '[style*="page-break-before:always"]',
      '[style*="break-before:page"]',
    ];
    const rawForceBreakElements = Array.from(idoc.querySelectorAll(forceBreakSelectors.join(',')));
    const domForceBreakTops = rawForceBreakElements.map((el) => {
      const rect = el.getBoundingClientRect();
      return rect.top + scrollY;
    });

    // Escala otimizada (1.45x ≈ 150 DPI A4) + compressão PDF nativa + JPEG 0.76:
    // reduz tamanho de novos PDFs em ~65-75% mantendo legibilidade jurídica, assinaturas, TCLE e termos nítidos
    const { JsPDF, html2canvas } = await loadPdfDeps();
    const scale = 1.45;
    const canvas = await html2canvas(body, {
      scale,
      backgroundColor: '#ffffff',
      useCORS: true,
      windowWidth: TARGET_WIDTH_PX,
      width: TARGET_WIDTH_PX,
      height: Math.max(body.scrollHeight, 200),
    });

    // Dimensões padrão A4 em pontos (pt): 595.28 x 841.89
    const pdf = new JsPDF({ unit: 'pt', format: 'a4', compress: true });
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();

    // Margens proporcionais de documento jurídico A4 (em pt)
    const marginLeft = 24;
    const marginRight = 24;
    const marginTop = 24;
    const marginBottom = 24;

    const printableW = pageW - marginLeft - marginRight;
    const printableH = pageH - marginTop - marginBottom;

    // Relação pixels do canvas para pontos do PDF
    const pxPerPt = canvas.width / printableW;
    const maxSliceH = Math.floor(printableH * pxPerPt);
    const fullHeight = canvas.height;

    // Converte os intervalos de elementos do DOM para coordenadas de pixel no canvas
    const domRatio = canvas.height / Math.max(body.scrollHeight, 1);
    const canvasAvoidRanges = domAvoidRanges.map((r) => ({
      top: Math.floor(r.top * domRatio),
      bottom: Math.ceil(r.bottom * domRatio),
      isHeader: r.isHeader,
    }));
    const canvasForceBreakTops = domForceBreakTops
      .map((top) => Math.floor(top * domRatio))
      .filter((top) => top > 30);

    if (fullHeight <= maxSliceH) {
      // Documento cabe integralmente em uma página
      const imgHInPt = fullHeight / pxPerPt;
      pdf.addImage(
        canvas.toDataURL('image/jpeg', 0.76),
        'JPEG',
        marginLeft,
        marginTop,
        printableW,
        imgHInPt,
        undefined,
        'MEDIUM'
      );
    } else {
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Não foi possível obter contexto 2D do canvas');

      let currentOffset = 0;
      let isFirstPage = true;

      while (currentOffset < fullHeight) {
        const remaining = fullHeight - currentOffset;

        if (remaining <= maxSliceH) {
          // Última fatia do documento
          const sliceCanvas = document.createElement('canvas');
          sliceCanvas.width = canvas.width;
          sliceCanvas.height = remaining;
          const sCtx = sliceCanvas.getContext('2d');
          if (sCtx) {
            sCtx.fillStyle = '#ffffff';
            sCtx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
            sCtx.drawImage(
              canvas,
              0,
              currentOffset,
              canvas.width,
              remaining,
              0,
              0,
              canvas.width,
              remaining
            );

            if (!isFirstPage) pdf.addPage();
            const sliceHInPt = remaining / pxPerPt;
            pdf.addImage(
              sliceCanvas.toDataURL('image/jpeg', 0.76),
              'JPEG',
              marginLeft,
              marginTop,
              printableW,
              sliceHInPt,
              undefined,
              'MEDIUM'
            );
          }
          break;
        }

        // Ponto máximo teórico onde a página terminaria
        let targetCut = currentOffset + maxSliceH;

        // 0. Verifica se há elemento com quebra forçada de página antes
        const nextForceBreak = canvasForceBreakTops
          .filter((fbTop) => fbTop > currentOffset + 30 && fbTop <= targetCut)
          .sort((a, b) => a - b)[0];

        if (nextForceBreak) {
          targetCut = nextForceBreak - 6;
        } else {
          // 1. Evita cortar no meio de caixas, parágrafos, tabelas, assinaturas, rodapés e cabeçalhos
          for (let pass = 0; pass < 2; pass++) {
            let moved = false;
            for (const range of canvasAvoidRanges) {
              const rangeHeight = range.bottom - range.top;
              if (rangeHeight < maxSliceH * 0.85 && range.top < targetCut && range.bottom > targetCut) {
                if (range.top > currentOffset + maxSliceH * 0.25) {
                  targetCut = range.top - 8;
                  moved = true;
                  break;
                }
              }
              if (range.isHeader && range.bottom <= targetCut && range.bottom > targetCut - 90) {
                if (range.top > currentOffset + maxSliceH * 0.25) {
                  targetCut = range.top - 8;
                  moved = true;
                  break;
                }
              }
            }
            if (!moved) break;
          }
        }

        // 2. Busca uma faixa horizontal de pelo menos 4px consecutivos livres de texto
        const searchMin = Math.max(currentOffset + Math.floor(maxSliceH * 0.65), targetCut - 140);
        const searchMax = Math.min(fullHeight - 1, targetCut);

        let bestCut = targetCut;
        let foundBlank = false;

        if (!nextForceBreak && searchMax > searchMin) {
          const stripH = searchMax - searchMin + 1;
          const imgData = ctx.getImageData(0, searchMin, canvas.width, stripH);
          const data = imgData.data;

          const marginScanX = Math.floor(canvas.width * 0.04);
          const endScanX = canvas.width - marginScanX;
          let consecutiveBlankRows = 0;

          // Varre de baixo para cima procurando 4 linhas horizontais consecutivas livres de texto
          for (let relY = stripH - 1; relY >= 0; relY--) {
            let darkPixelsCount = 0;
            const rowStart = relY * canvas.width * 4;

            for (let x = marginScanX; x < endScanX; x += 3) {
              const idx = rowStart + x * 4;
              const r = data[idx];
              const g = data[idx + 1];
              const b = data[idx + 2];
              const a = data[idx + 3];

              if (a > 70 && (r < 175 || g < 175 || b < 175)) {
                darkPixelsCount++;
                if (darkPixelsCount > 3) {
                  break;
                }
              }
            }

            if (darkPixelsCount <= 3) {
              consecutiveBlankRows++;
              if (consecutiveBlankRows >= 4) {
                bestCut = searchMin + relY + 2;
                foundBlank = true;
                break;
              }
            } else {
              consecutiveBlankRows = 0;
            }
          }
        }

        // Se encontrou quebra forçada, corta imediatamente nela; caso contrário, valida limite seguro
        if (nextForceBreak) {
          bestCut = targetCut;
        } else if (!foundBlank || bestCut <= currentOffset + maxSliceH * 0.4) {
          bestCut = targetCut;
        }

        const sliceH = Math.max(1, bestCut - currentOffset);
        const sliceCanvas = document.createElement('canvas');
        sliceCanvas.width = canvas.width;
        sliceCanvas.height = sliceH;
        const sCtx = sliceCanvas.getContext('2d');
        if (!sCtx) break;

        sCtx.fillStyle = '#ffffff';
        sCtx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
        sCtx.drawImage(
          canvas,
          0,
          currentOffset,
          canvas.width,
          sliceH,
          0,
          0,
          canvas.width,
          sliceH
        );

        if (!isFirstPage) pdf.addPage();
        const sliceHInPt = sliceH / pxPerPt;
        pdf.addImage(
          sliceCanvas.toDataURL('image/jpeg', 0.76),
          'JPEG',
          marginLeft,
          marginTop,
          printableW,
          sliceHInPt,
          undefined,
          'MEDIUM'
        );

        isFirstPage = false;
        currentOffset += sliceH;
      }
    }

    return pdf;
  } catch (e) {
    console.error('Falha ao renderizar PDF', e);
    return null;
  } finally {
    setTimeout(() => iframe.remove(), 300);
  }
};

/**
 * Renderiza um HTML completo em um iframe oculto e baixa como PDF (A4).
 */
export const downloadHtmlAsPdf = async (html: string, filename: string): Promise<boolean> => {
  try {
    const pdf = await renderHtmlToPdf(html);
    if (!pdf) return false;
    pdf.save(`${sanitizeFilename(filename)}.pdf`);
    return true;
  } catch (e) {
    console.error('Falha ao baixar PDF', e);
    return false;
  }
};

/**
 * Gera um Blob do documento PDF A4 a partir de uma string HTML.
 */
export const generateHtmlPdfBlob = async (html: string): Promise<Blob | null> => {
  try {
    const pdf = await renderHtmlToPdf(html);
    if (!pdf) return null;
    return pdf.output('blob');
  } catch (e) {
    console.error('Falha ao gerar Blob do PDF', e);
    return null;
  }
};

/**
 * Gera uma string Base64 do PDF A4 a partir de uma string HTML.
 */
export const generateHtmlPdfBase64 = async (html: string): Promise<string | null> => {
  try {
    const pdf = await renderHtmlToPdf(html);
    if (!pdf) return null;
    const dataUri = pdf.output('datauristring');
    const base64 = dataUri.split(',')[1] || null;
    return base64;
  } catch (e) {
    console.error('Falha ao gerar Base64 do PDF', e);
    return null;
  }
};
