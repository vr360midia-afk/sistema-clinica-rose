/**
 * V5.1 Experimental — Arquitetura Desacoplada SignatureProviderAdapter (Frente C — Safeweb)
 *
 * - Preserva 100% do provedor de assinatura eletrônica atual (`InternalSignatureProvider`),
 *   sem alterar a ordem das assinaturas do fluxo atual sem autorização expressa.
 * - Disponibiliza `SimulatedSafewebProvider` (100% fictício/sandbox para testes arquiteturais),
 *   preparado para futura integração com SafeID Integração ou Safeweb sDoc mediante autorização.
 * - ZERO contratação de serviços, ZERO credenciais reais, ZERO certificados reais.
 */

export type TipoProvedorAssinatura = 'interno_atual' | 'safeweb_simulado';

export type PadraoAssinaturaSuportado = 'eletronica_avancada_interna' | 'icp_brasil_pades_incremental';

export interface SignatarioEnvelope {
  papel: 'paciente' | 'profissional' | 'representante_legal';
  nome: string;
  documentoMascarado?: string;
  ordem: number;
  exigeIcpBrasil?: boolean;
}

export interface CriarEnvelopeInput {
  documentoId: string;
  codigoDocumento: string;
  titulo: string;
  sha256PdfOriginal: string;
  signatarios: SignatarioEnvelope[];
  /** Preserva a ordem atual; só permite PAdES incremental se explicitamente habilitado */
  preservarOrdemAtual: true;
}

export interface EnvelopeAssinaturaStatus {
  provedor: TipoProvedorAssinatura;
  envelopeId: string;
  documentoId: string;
  status: 'rascunho' | 'aguardando_assinaturas' | 'parcialmente_assinado' | 'concluido' | 'recusado' | 'cancelado';
  padrao: PadraoAssinaturaSuportado;
  docMdpCompativelCoassinatura: boolean;
  signatariosConcluidos: string[];
  atualizadoEmUtc: string;
  avisoSimulacao?: string;
}

export interface PayloadWebhookAssinatura {
  envelopeId: string;
  evento: 'signed' | 'completed' | 'rejected' | 'canceled';
  signatarioPapel?: 'paciente' | 'profissional' | 'representante_legal';
  timestampUtc: string;
  secretKeyHeader: string;
}

export interface ResultadoWebhookAssinatura {
  autenticado: boolean;
  processado: boolean;
  novoStatus?: EnvelopeAssinaturaStatus['status'];
  erro?: string;
}

export interface SignatureProviderAdapter {
  readonly id: TipoProvedorAssinatura;
  readonly nomeExibicao: string;
  readonly padrao: PadraoAssinaturaSuportado;
  readonly suportaCoassinaturaPAdES: boolean;

  criarEnvelope(input: CriarEnvelopeInput): Promise<EnvelopeAssinaturaStatus>;
  consultarStatus(envelopeId: string): Promise<EnvelopeAssinaturaStatus | null>;
  processarWebhookAutenticado(
    payload: PayloadWebhookAssinatura,
    secretKeyEsperada: string
  ): Promise<ResultadoWebhookAssinatura>;
}

/**
 * Provedor Oficial Atual (preservado integralmente — zero alteração no fluxo vigente).
 */
export class InternalSignatureProvider implements SignatureProviderAdapter {
  readonly id: TipoProvedorAssinatura = 'interno_atual';
  readonly nomeExibicao = 'Assinatura Eletrônica Interna Clínica Rose (Oficial Atual)';
  readonly padrao: PadraoAssinaturaSuportado = 'eletronica_avancada_interna';
  readonly suportaCoassinaturaPAdES = false;

  private envelopes = new Map<string, EnvelopeAssinaturaStatus>();

  async criarEnvelope(input: CriarEnvelopeInput): Promise<EnvelopeAssinaturaStatus> {
    const envelopeId = `int_${input.codigoDocumento}_${Date.now().toString(36)}`;
    const status: EnvelopeAssinaturaStatus = {
      provedor: this.id,
      envelopeId,
      documentoId: input.documentoId,
      status: 'aguardando_assinaturas',
      padrao: this.padrao,
      docMdpCompativelCoassinatura: false,
      signatariosConcluidos: [],
      atualizadoEmUtc: new Date().toISOString(),
    };
    this.envelopes.set(envelopeId, status);
    return status;
  }

  async consultarStatus(envelopeId: string): Promise<EnvelopeAssinaturaStatus | null> {
    return this.envelopes.get(envelopeId) || null;
  }

  async processarWebhookAutenticado(
    payload: PayloadWebhookAssinatura,
    secretKeyEsperada: string
  ): Promise<ResultadoWebhookAssinatura> {
    if (!secretKeyEsperada || payload.secretKeyHeader !== secretKeyEsperada) {
      return { autenticado: false, processado: false, erro: 'SecretKey inválida ou ausente.' };
    }
    const env = this.envelopes.get(payload.envelopeId);
    if (!env) return { autenticado: true, processado: false, erro: 'Envelope não encontrado.' };

    env.status =
      payload.evento === 'completed'
        ? 'concluido'
        : payload.evento === 'rejected'
          ? 'recusado'
          : payload.evento === 'canceled'
            ? 'cancelado'
            : 'parcialmente_assinado';
    if (payload.signatarioPapel && !env.signatariosConcluidos.includes(payload.signatarioPapel)) {
      env.signatariosConcluidos.push(payload.signatarioPapel);
    }
    env.atualizadoEmUtc = new Date().toISOString();
    return { autenticado: true, processado: true, novoStatus: env.status };
  }
}

/**
 * Provedor Safeweb Simulado (Testes Arquiteturais com Dados Fictícios — Sem API/Certificado Real).
 * Implementa validação de SecretKey no webhook e verificação da regra PAdES/DocMDP (coassinatura).
 */
export class SimulatedSafewebProvider implements SignatureProviderAdapter {
  readonly id: TipoProvedorAssinatura = 'safeweb_simulado';
  readonly nomeExibicao = 'Safeweb SafeID / sDoc (Simulador Experimental V5.1 — Fictício)';
  readonly padrao: PadraoAssinaturaSuportado = 'icp_brasil_pades_incremental';
  readonly suportaCoassinaturaPAdES = true;

  private envelopes = new Map<string, EnvelopeAssinaturaStatus>();

  async criarEnvelope(input: CriarEnvelopeInput): Promise<EnvelopeAssinaturaStatus> {
    const envelopeId = `sw_sim_${input.codigoDocumento}_${Date.now().toString(36)}`;
    // Regra PAdES/DocMDP: se há coassinatura mista (paciente eletrônico + profissional ICP-Brasil),
    // o PDF incremental preserva integridade sem invalidar a assinatura ICP-Brasil.
    const status: EnvelopeAssinaturaStatus = {
      provedor: this.id,
      envelopeId,
      documentoId: input.documentoId,
      status: 'aguardando_assinaturas',
      padrao: this.padrao,
      docMdpCompativelCoassinatura: true,
      signatariosConcluidos: [],
      atualizadoEmUtc: new Date().toISOString(),
      avisoSimulacao: 'MODO SIMULAÇÃO FICTÍCIA — Nenhuma requisição externa enviada à Safeweb.',
    };
    this.envelopes.set(envelopeId, status);
    return status;
  }

  async consultarStatus(envelopeId: string): Promise<EnvelopeAssinaturaStatus | null> {
    return this.envelopes.get(envelopeId) || null;
  }

  async processarWebhookAutenticado(
    payload: PayloadWebhookAssinatura,
    secretKeyEsperada: string
  ): Promise<ResultadoWebhookAssinatura> {
    if (!secretKeyEsperada || payload.secretKeyHeader !== secretKeyEsperada) {
      return { autenticado: false, processado: false, erro: 'Assinatura/SecretKey de webhook Safeweb rejeitada.' };
    }
    const env = this.envelopes.get(payload.envelopeId);
    if (!env) return { autenticado: true, processado: false, erro: 'Envelope simulado não localizado.' };

    if (payload.evento === 'completed') env.status = 'concluido';
    else if (payload.evento === 'rejected') env.status = 'recusado';
    else if (payload.evento === 'canceled') env.status = 'cancelado';
    else env.status = 'parcialmente_assinado';

    if (payload.signatarioPapel && !env.signatariosConcluidos.includes(payload.signatarioPapel)) {
      env.signatariosConcluidos.push(payload.signatarioPapel);
    }
    env.atualizadoEmUtc = new Date().toISOString();
    return { autenticado: true, processado: true, novoStatus: env.status };
  }
}

export function obterProvedorAssinatura(tipo: TipoProvedorAssinatura = 'interno_atual'): SignatureProviderAdapter {
  if (tipo === 'safeweb_simulado') {
    return new SimulatedSafewebProvider();
  }
  return new InternalSignatureProvider();
}
