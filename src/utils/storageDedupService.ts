/**
 * V5.1 Experimental — Deduplicação Lógica e Idempotência de Novos Uploads (Frente B, Item 3)
 *
 * Princípios de segurança e conformidade:
 * 1. Hash criptográfico SHA-256 calculado sobre o conteúdo binário do arquivo antes do upload.
 * 2. Isolamento ESTRITO por `clinica_id` (jamais compartilha objetos físicos entre clínicas).
 * 3. Opacidade por paciente: o cliente/usuário NUNCA recebe confirmação de que outro paciente
 *    possui o mesmo arquivo (sempre retorna `refId` opaco vinculado ao próprio `pacienteId`).
 * 4. Controle de referências (`ref_count`) + política de retenção mínima (20 anos para prontuário/contratos):
 *    um objeto físico só pode ser elegível a descarte quando `ref_count === 0` E `retencao_ate < now()`.
 * 5. NUNCA exclui duplicatas históricas já armazenadas no Storage de produção/homologação.
 */

export interface RegistroObjetoStorageDedup {
  id: string;
  clinicaId: string;
  sha256: string;
  storagePath: string;
  mimeType: string;
  sizeBytes: number;
  refCount: number;
  retencaoMinimaAteUtc: string | null;
  criadoEmUtc: string;
}

export interface VinculoArquivoPacienteDedup {
  refId: string;
  clinicaId: string;
  pacienteId: string;
  objetoId: string;
  categoria: 'contrato_pdf' | 'foto_clinica' | 'documento_clinico' | 'receita_cfo' | 'comprovante';
  nomeOriginal: string;
  criadoEmUtc: string;
  removidoEmUtc: string | null;
}

export interface ResultadoUploadDedup {
  refId: string;
  storagePath: string;
  sha256: string;
  sizeBytes: number;
  uploadFisicoExecutado: boolean;
  bytesEconomizadosNoUpload: number;
  // Nota de segurança: `dedupInterno` é métrica agregada de telemetria e NÃO expõe dados de outro paciente!
}

export async function calcularSha256Hex(dados: Uint8Array | ArrayBuffer): Promise<string> {
  const bytes = dados instanceof Uint8Array ? dados : new Uint8Array(dados);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hashBuf = await crypto.subtle.digest('SHA-256', bytes as BufferSource);
    return Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback Node (ambiente de testes)
  const nodeCrypto = await import('crypto');
  return nodeCrypto.createHash('sha256').update(bytes).digest('hex');
}

/**
 * Repositório em memória / adaptador para simular e testar a lógica completa de deduplicação
 * com isolamento por clínica, opacidade entre pacientes e trava de retenção legal.
 */
export class StorageDedupCoordinator {
  private objetos = new Map<string, RegistroObjetoStorageDedup>(); // key = `${clinicaId}:${sha256}`
  private vinculos = new Map<string, VinculoArquivoPacienteDedup>(); // key = refId

  async registrarUploadIdempotente(params: {
    clinicaId: string;
    pacienteId: string;
    categoria: VinculoArquivoPacienteDedup['categoria'];
    nomeOriginal: string;
    mimeType: string;
    bytes: Uint8Array;
    retencaoAnos?: number;
    executarUploadFisico: (storagePath: string, bytes: Uint8Array) => Promise<void>;
  }): Promise<ResultadoUploadDedup> {
    if (!params.clinicaId || !params.pacienteId) {
      throw new Error('clinicaId e pacienteId são obrigatórios para upload deduplicado.');
    }

    const sha256 = await calcularSha256Hex(params.bytes);
    const chaveClinicaHash = `${params.clinicaId}:${sha256}`;

    // 1. Idempotência exata para o MESMO paciente + mesma categoria + mesmo hash
    for (const v of this.vinculos.values()) {
      if (
        !v.removidoEmUtc &&
        v.clinicaId === params.clinicaId &&
        v.pacienteId === params.pacienteId &&
        v.categoria === params.categoria
      ) {
        const obj = this.objetos.get(chaveClinicaHash);
        if (obj && obj.id === v.objetoId) {
          return {
            refId: v.refId,
            storagePath: obj.storagePath,
            sha256,
            sizeBytes: obj.sizeBytes,
            uploadFisicoExecutado: false,
            bytesEconomizadosNoUpload: params.bytes.byteLength,
          };
        }
      }
    }

    const agora = new Date();
    const retencaoAnos = params.retencaoAnos ?? (params.categoria === 'comprovante' ? 5 : 20);
    const retencaoDate = new Date(agora);
    retencaoDate.setUTCFullYear(retencaoDate.getUTCFullYear() + retencaoAnos);
    const retencaoIso = retencaoDate.toISOString();

    let objeto = this.objetos.get(chaveClinicaHash);
    let uploadFisicoExecutado = false;

    if (!objeto) {
      const ext = params.mimeType.includes('pdf')
        ? 'pdf'
        : params.mimeType.includes('png')
          ? 'png'
          : params.mimeType.includes('webp')
            ? 'webp'
            : 'jpg';
      const storagePath = `clinicas/${params.clinicaId}/pool-sha256/${sha256.slice(0, 2)}/${sha256}.${ext}`;
      await params.executarUploadFisico(storagePath, params.bytes);
      uploadFisicoExecutado = true;

      objeto = {
        id: `obj_${params.clinicaId.slice(0, 8)}_${sha256.slice(0, 12)}`,
        clinicaId: params.clinicaId,
        sha256,
        storagePath,
        mimeType: params.mimeType,
        sizeBytes: params.bytes.byteLength,
        refCount: 0,
        retencaoMinimaAteUtc: retencaoIso,
        criadoEmUtc: agora.toISOString(),
      };
      this.objetos.set(chaveClinicaHash, objeto);
    } else if (!objeto.retencaoMinimaAteUtc || retencaoIso > objeto.retencaoMinimaAteUtc) {
      objeto.retencaoMinimaAteUtc = retencaoIso;
    }

    objeto.refCount += 1;
    const refId = `ref_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    this.vinculos.set(refId, {
      refId,
      clinicaId: params.clinicaId,
      pacienteId: params.pacienteId,
      objetoId: objeto.id,
      categoria: params.categoria,
      nomeOriginal: params.nomeOriginal,
      criadoEmUtc: agora.toISOString(),
      removidoEmUtc: null,
    });

    return {
      refId,
      storagePath: objeto.storagePath,
      sha256,
      sizeBytes: objeto.sizeBytes,
      uploadFisicoExecutado,
      bytesEconomizadosNoUpload: uploadFisicoExecutado ? 0 : params.bytes.byteLength,
    };
  }

  /**
   * Lista APENAS os vínculos pertencentes ao paciente solicitado dentro da clínica autorizada.
   * Jamais expõe metadados ou existência de arquivos de outros pacientes ou clínicas.
   */
  listarArquivosPaciente(clinicaId: string, pacienteId: string): VinculoArquivoPacienteDedup[] {
    return Array.from(this.vinculos.values()).filter(
      (v) => !v.removidoEmUtc && v.clinicaId === clinicaId && v.pacienteId === pacienteId
    );
  }

  /**
   * Remove referência lógica de um paciente e avalia se o objeto físico está elegível para GC.
   * Bloqueia remoção física enquanto `refCount > 0` OU período de retenção legal estiver vigente.
   */
  desvincularReferencia(params: {
    clinicaId: string;
    refId: string;
    agoraUtc?: string;
  }): { desvinculado: boolean; elegivelExclusaoFisica: boolean; motivoBloqueio?: string } {
    const v = this.vinculos.get(params.refId);
    if (!v || v.clinicaId !== params.clinicaId || v.removidoEmUtc) {
      return { desvinculado: false, elegivelExclusaoFisica: false, motivoBloqueio: 'Referência não encontrada.' };
    }

    const agoraIso = params.agoraUtc || new Date().toISOString();
    v.removidoEmUtc = agoraIso;

    const objeto = Array.from(this.objetos.values()).find((o) => o.id === v.objetoId && o.clinicaId === params.clinicaId);
    if (!objeto) {
      return { desvinculado: true, elegivelExclusaoFisica: false };
    }

    objeto.refCount = Math.max(0, objeto.refCount - 1);
    if (objeto.refCount > 0) {
      return {
        desvinculado: true,
        elegivelExclusaoFisica: false,
        motivoBloqueio: `Objeto físico preservado: ainda possui ${objeto.refCount} referência(s) ativa(s).`,
      };
    }

    if (objeto.retencaoMinimaAteUtc && agoraIso < objeto.retencaoMinimaAteUtc) {
      return {
        desvinculado: true,
        elegivelExclusaoFisica: false,
        motivoBloqueio: `Objeto físico protegido por retenção legal até ${objeto.retencaoMinimaAteUtc}.`,
      };
    }

    return { desvinculado: true, elegivelExclusaoFisica: true };
  }

  getResumoTelemetria(clinicaId: string) {
    const objs = Array.from(this.objetos.values()).filter((o) => o.clinicaId === clinicaId);
    const vincs = Array.from(this.vinculos.values()).filter((v) => v.clinicaId === clinicaId && !v.removidoEmUtc);
    const bytesFisicos = objs.reduce((s, o) => s + o.sizeBytes, 0);
    const bytesLogicos = vincs.reduce((s, v) => {
      const o = objs.find((x) => x.id === v.objetoId);
      return s + (o?.sizeBytes || 0);
    }, 0);
    return {
      objetosFisicos: objs.length,
      referenciasAtivas: vincs.length,
      bytesFisicos,
      bytesLogicos,
      bytesEconomizados: Math.max(0, bytesLogicos - bytesFisicos),
    };
  }
}
