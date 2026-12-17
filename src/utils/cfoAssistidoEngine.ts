import { calcularSha256Hex } from '@/utils/storageDedupService';
import { hojeIsoMaceio } from '@/utils/dateMaceio';

/**
 * V5.1 Experimental — Fluxo Assistido Oficial do Portal CFO (Frente C)
 *
 * - ZERO scraping, ZERO armazenamento de credenciais/certificados da profissional.
 * - Direciona para o Portal Oficial de Prescrição Eletrônica do CFO (https://prescricao.cfo.org.br/).
 * - Permite importar o PDF original assinado emitido no CFO, preservando 100% dos bytes originais
 *   e calculando o SHA-256 para vínculo imutável ao prontuário.
 * - Registra código e link de validação + acesso direto ao verificador oficial ITI VALIDAR.
 */

export const URL_PORTAL_CFO_OFICIAL = 'https://prescricao.cfo.org.br/';
export const URL_ITI_VALIDAR_OFICIAL = 'https://validar.iti.gov.br/';

export type TipoDocumentoCfo = 'receita_simples' | 'receita_controle_especial' | 'atestado' | 'relatorio_odontologico';

export interface RegistroDocumentoCfoAssistido {
  id: string;
  pacienteId: string;
  tipo: TipoDocumentoCfo;
  dataEmissaoOperacional: string; // America/Maceio YYYY-MM-DD
  codigoValidacaoCfo: string;
  linkValidacaoCfo: string;
  nomeArquivoPdfOriginal: string;
  tamanhoBytesPdfOriginal: number;
  sha256PdfOriginal: string;
  observacoesClinicas: string;
  importadoEmUtc: string;
  origem: 'portal_oficial_cfo';
  bytesAlterados: false;
}

export function validarLinkCfoSeguro(urlRaw: string): { valido: boolean; urlNormalizada: string; erro?: string } {
  const limpo = String(urlRaw || '').trim();
  if (!limpo) return { valido: true, urlNormalizada: '' };
  try {
    const u = new URL(limpo);
    if (u.protocol !== 'https:') {
      return { valido: false, urlNormalizada: '', erro: 'Use apenas links HTTPS oficiais.' };
    }
    return { valido: true, urlNormalizada: u.toString() };
  } catch {
    return { valido: false, urlNormalizada: '', erro: 'URL de validação inválida.' };
  }
}

export async function prepararVinculoDocumentoCfo(params: {
  pacienteId: string;
  tipo: TipoDocumentoCfo;
  codigoValidacaoCfo: string;
  linkValidacaoCfo?: string;
  observacoesClinicas?: string;
  arquivoPdfBytes: Uint8Array;
  nomeArquivoPdf: string;
  dataEmissaoOperacional?: string;
}): Promise<RegistroDocumentoCfoAssistido> {
  if (!params.pacienteId) throw new Error('Paciente é obrigatório para vincular documento CFO.');
  if (!params.arquivoPdfBytes || params.arquivoPdfBytes.byteLength < 5) {
    throw new Error('Selecione o arquivo PDF original emitido no Portal Oficial do CFO.');
  }

  // Valida assinatura mágica %PDF sem modificar 1 único byte do documento assinado
  const header = String.fromCharCode(
    params.arquivoPdfBytes[0],
    params.arquivoPdfBytes[1],
    params.arquivoPdfBytes[2],
    params.arquivoPdfBytes[3]
  );
  if (header !== '%PDF') {
    throw new Error('O arquivo selecionado não possui assinatura válida de PDF (%PDF).');
  }

  const linkCheck = validarLinkCfoSeguro(params.linkValidacaoCfo || '');
  if (!linkCheck.valido) {
    throw new Error(linkCheck.erro || 'Link de validação CFO inválido.');
  }

  const sha256PdfOriginal = await calcularSha256Hex(params.arquivoPdfBytes);

  return {
    id: `cfo_${Date.now().toString(36)}_${sha256PdfOriginal.slice(0, 8)}`,
    pacienteId: params.pacienteId,
    tipo: params.tipo,
    dataEmissaoOperacional: params.dataEmissaoOperacional || hojeIsoMaceio(),
    codigoValidacaoCfo: String(params.codigoValidacaoCfo || '').trim(),
    linkValidacaoCfo: linkCheck.urlNormalizada,
    nomeArquivoPdfOriginal: params.nomeArquivoPdf,
    tamanhoBytesPdfOriginal: params.arquivoPdfBytes.byteLength,
    sha256PdfOriginal,
    observacoesClinicas: String(params.observacoesClinicas || '').trim(),
    importadoEmUtc: new Date().toISOString(),
    origem: 'portal_oficial_cfo',
    bytesAlterados: false,
  };
}
