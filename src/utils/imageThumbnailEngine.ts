/**
 * V5.1 Experimental — Gerador de Miniaturas Otimizadas Preservando Originais (Frente B, Item 4)
 *
 * - Gera miniatura leve (WebP/JPEG max 480px, qualidade 0.78, ~18–40 KB) para listagens e galerias.
 * - NUNCA sobrescreve, recomprime ou descarta a fotografia clínica original de alta resolução.
 */

export interface ResultadoMiniaturaOtimizada {
  originalFile: File;
  thumbnailBlob: Blob | null;
  originalBytes: number;
  thumbnailBytes: number;
  reducaoPercentual: number;
  larguraOriginal: number;
  alturaOriginal: number;
  larguraMiniatura: number;
  alturaMiniatura: number;
}

export async function gerarMiniaturaPreservandoOriginal(
  arquivoOriginal: File,
  opcoes?: { maxDimensaoPx?: number; qualidade?: number }
): Promise<ResultadoMiniaturaOtimizada> {
  const maxDim = opcoes?.maxDimensaoPx ?? 480;
  const qualidade = opcoes?.qualidade ?? 0.78;

  if (
    typeof window === 'undefined' ||
    typeof document === 'undefined' ||
    !arquivoOriginal.type.startsWith('image/')
  ) {
    return {
      originalFile: arquivoOriginal,
      thumbnailBlob: null,
      originalBytes: arquivoOriginal.size,
      thumbnailBytes: 0,
      reducaoPercentual: 0,
      larguraOriginal: 0,
      alturaOriginal: 0,
      larguraMiniatura: 0,
      alturaMiniatura: 0,
    };
  }

  return new Promise((resolve) => {
    const url = URL.createObjectURL(arquivoOriginal);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const wOrig = img.naturalWidth || img.width;
      const hOrig = img.naturalHeight || img.height;
      const ratio = Math.min(1, maxDim / Math.max(wOrig, hOrig, 1));
      const wThumb = Math.max(1, Math.round(wOrig * ratio));
      const hThumb = Math.max(1, Math.round(hOrig * ratio));

      const canvas = document.createElement('canvas');
      canvas.width = wThumb;
      canvas.height = hThumb;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve({
          originalFile: arquivoOriginal,
          thumbnailBlob: null,
          originalBytes: arquivoOriginal.size,
          thumbnailBytes: 0,
          reducaoPercentual: 0,
          larguraOriginal: wOrig,
          alturaOriginal: hOrig,
          larguraMiniatura: 0,
          alturaMiniatura: 0,
        });
        return;
      }

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, wThumb, hThumb);

      const mime = 'image/webp';
      canvas.toBlob(
        (blob) => {
          const thumbBytes = blob?.size || 0;
          const reducao =
            arquivoOriginal.size > 0 && thumbBytes > 0
              ? Number((((arquivoOriginal.size - thumbBytes) / arquivoOriginal.size) * 100).toFixed(2))
              : 0;
          resolve({
            originalFile: arquivoOriginal,
            thumbnailBlob: blob,
            originalBytes: arquivoOriginal.size,
            thumbnailBytes: thumbBytes,
            reducaoPercentual: Math.max(0, reducao),
            larguraOriginal: wOrig,
            alturaOriginal: hOrig,
            larguraMiniatura: wThumb,
            alturaMiniatura: hThumb,
          });
        },
        mime,
        qualidade
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({
        originalFile: arquivoOriginal,
        thumbnailBlob: null,
        originalBytes: arquivoOriginal.size,
        thumbnailBytes: 0,
        reducaoPercentual: 0,
        larguraOriginal: 0,
        alturaOriginal: 0,
        larguraMiniatura: 0,
        alturaMiniatura: 0,
      });
    };
    img.src = url;
  });
}
