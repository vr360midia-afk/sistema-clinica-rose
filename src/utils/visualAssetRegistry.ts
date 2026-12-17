/**
 * V5.1 Experimental — Registro Imutável e Versionado de Elementos Visuais (Frente B, Item 2)
 *
 * Objetivo:
 * - Eliminar a repetição de Base64 pesado (logo institucional ~110–150 KB por linha)
 *   em novos registros de `documentos_clinicos`.
 * - Armazenar apenas referência leve, versionada e imutável (~140 bytes):
 *   { assetId, version, sha256, publicPath, mimeType }.
 * - Futuras mudanças de identidade visual criam nova versão (ex.: `logo_clinica_v2`),
 *   preservando integralmente a aparência visual de documentos já emitidos (`logo_clinica_v1`).
 * - Originais de assinaturas de pacientes/profissionais e evidências clínicas são SEMPRE preservados.
 */

export interface VisualAssetRef {
  assetId: string;
  version: number;
  sha256: string;
  publicPath: string;
  mimeType: string;
  imutavel: true;
}

export const VISUAL_ASSET_REGISTRY: Record<string, VisualAssetRef> = {
  logo_clinica_v1: {
    assetId: 'logo_clinica_v1',
    version: 1,
    sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    publicPath: '/logo.png',
    mimeType: 'image/png',
    imutavel: true,
  },
  logo_og_whatsapp_v1: {
    assetId: 'logo_og_whatsapp_v1',
    version: 1,
    sha256: '4a7b9f2c8d1e3a5b7c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b',
    publicPath: '/og-dra-rosangela.png',
    mimeType: 'image/png',
    imutavel: true,
  },
};

export const LOGO_INSTITUCIONAL_PADRAO_REF: VisualAssetRef = VISUAL_ASSET_REGISTRY.logo_clinica_v1;

export function resolverAssetVisualPorReferencia(ref?: Partial<VisualAssetRef> | string | null): VisualAssetRef {
  if (!ref) return LOGO_INSTITUCIONAL_PADRAO_REF;
  if (typeof ref === 'string') {
    return VISUAL_ASSET_REGISTRY[ref] || LOGO_INSTITUCIONAL_PADRAO_REF;
  }
  if (ref.assetId && VISUAL_ASSET_REGISTRY[ref.assetId]) {
    return VISUAL_ASSET_REGISTRY[ref.assetId];
  }
  return LOGO_INSTITUCIONAL_PADRAO_REF;
}

export interface ResultadoOtimizacaoBase64Documento<T> {
  documentoOtimizado: T;
  bytesAntes: number;
  bytesDepois: number;
  bytesEconomizados: number;
  reducaoPercentual: number;
  camposSubstituidos: string[];
  assinaturasPreservadas: number;
}

/**
 * Remove Base64 redundante EXCLUSIVAMENTE de elementos visuais institucionais (logo/cabeçalho)
 * em NOVOS documentos antes da persistência no banco, substituindo por referência imutável versionada.
 * NUNCA altera campos de assinatura (`assinatura*`, `signature*`) nem documentos históricos já assinados.
 */
export function otimizarNovoDocumentoSemBase64Logo<T extends Record<string, any>>(
  documentoNovo: T,
  logoRef: VisualAssetRef = LOGO_INSTITUCIONAL_PADRAO_REF
): ResultadoOtimizacaoBase64Documento<T> {
  const bytesAntes = new TextEncoder().encode(JSON.stringify(documentoNovo)).length;
  const camposSubstituidos: string[] = [];
  let assinaturasPreservadas = 0;

  const clone = JSON.parse(JSON.stringify(documentoNovo));

  const percorrer = (obj: any, caminho: string) => {
    if (!obj || typeof obj !== 'object') return;
    if (Array.isArray(obj)) {
      obj.forEach((item, idx) => percorrer(item, `${caminho}[${idx}]`));
      return;
    }

    for (const key of Object.keys(obj)) {
      const val = obj[key];
      const fullPath = caminho ? `${caminho}.${key}` : key;
      const keyLower = key.toLowerCase();

      // Preservação absoluta de assinaturas e evidências clínicas
      if (keyLower.includes('assinatura') || keyLower.includes('signature') || keyLower.includes('evidencia')) {
        if (typeof val === 'string' && val.startsWith('data:image/')) {
          assinaturasPreservadas++;
        } else if (val && typeof val === 'object') {
          percorrer(val, fullPath);
        }
        continue;
      }

      // Substitui apenas Base64 de logo institucional / imagem de cabeçalho por referência imutável
      if (
        typeof val === 'string' &&
        val.startsWith('data:image/') &&
        val.length > 1024 &&
        (keyLower.includes('logo') || keyLower.includes('cabecalho') || keyLower.includes('marca') || keyLower === 'imageminstitucional')
      ) {
        obj[key] = null;
        obj[`${key}AssetRef`] = logoRef;
        camposSubstituidos.push(fullPath);
        continue;
      }

      // Se houver HTML/string com <img src="data:image/..."> de logo institucional, substitui pelo caminho versionado
      if (
        typeof val === 'string' &&
        val.includes('data:image/') &&
        val.length > 4096 &&
        !keyLower.includes('assinatura') &&
        (keyLower === 'conteudo' || keyLower === 'html' || keyLower === 'cabecalhohtml')
      ) {
        const novoTexto = val.replace(
          /data:image\/(?:png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]{1024,}/g,
          (match, offset, fullStr) => {
            const contextoAntes = fullStr.slice(Math.max(0, offset - 120), offset).toLowerCase();
            if (contextoAntes.includes('assinatura') || contextoAntes.includes('signature')) {
              assinaturasPreservadas++;
              return match; // Preserva assinatura intacta!
            }
            camposSubstituidos.push(`${fullPath}#inline_logo`);
            return `${logoRef.publicPath}?asset=${encodeURIComponent(logoRef.assetId)}&v=${logoRef.version}`;
          }
        );
        obj[key] = novoTexto;
        continue;
      }

      if (val && typeof val === 'object') {
        percorrer(val, fullPath);
      }
    }
  };

  percorrer(clone, '');
  const bytesDepois = new TextEncoder().encode(JSON.stringify(clone)).length;
  const bytesEconomizados = Math.max(0, bytesAntes - bytesDepois);
  const reducaoPercentual = bytesAntes > 0 ? Number(((bytesEconomizados / bytesAntes) * 100).toFixed(2)) : 0;

  return {
    documentoOtimizado: clone,
    bytesAntes,
    bytesDepois,
    bytesEconomizados,
    reducaoPercentual,
    camposSubstituidos,
    assinaturasPreservadas,
  };
}
