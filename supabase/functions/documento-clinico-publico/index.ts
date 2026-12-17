import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

/**
 * Edge Function Pública — Central de Documentos Clínicos V4.4.0
 *
 * Controles de segurança implementados:
 * - Token criptográfico validado em tempo constante (timingSafeEqualStr)
 * - Expiração e revogação explícita (token_revogado_em)
 * - Rate limit em memória por IP + código (429 em abuso)
 * - Anti-enumeração (respostas 403 uniformes)
 * - Verificação proporcional de identidade (4 últimos dígitos do CPF quando presente)
 * - X-Robots-Tag: noindex, nofollow, noarchive
 * - Classificação honesta de assinatura conforme Lei 14.063/2020 (nunca alega ICP-Brasil sem certificado)
 * - Concorrência atômica (.eq('status', 'assinatura_paciente_pendente')) e idempotência
 * - Arquivamento único de PDF no bucket privado documentos-pacientes + referência em documentos_clinicos
 */

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const rateLimitMap = new Map<string, { count: number; resetAt: number }>();
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQ = 45;

function checkRateLimit(key: string): boolean {
  const now = Date.now();
  const entry = rateLimitMap.get(key);
  if (!entry || now > entry.resetAt) {
    rateLimitMap.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }
  entry.count += 1;
  return entry.count <= RATE_LIMIT_MAX_REQ;
}

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
      "X-Robots-Tag": "noindex, nofollow, noarchive",
      "Referrer-Policy": "no-referrer",
    },
  });
}

function timingSafeEqualStr(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function maskCpf(raw?: string | null): string | null {
  const digits = String(raw || "").replace(/\D/g, "");
  if (digits.length === 11) {
    return `***.***.${digits.slice(6, 9)}-${digits.slice(9, 11)}`;
  }
  return raw ? String(raw) : null;
}

function sanitizePublicDocumento(row: any, identidadeVerificada: boolean) {
  const exigeVerificacao = Boolean(row.verificacao_identidade_hash);
  const nomePaciente = String(row.paciente_snapshot?.nome || row.paciente_nome || "Paciente");
  const primeiroNome = nomePaciente.trim().split(/\s+/)[0] || "Paciente";

  if (exigeVerificacao && !identidadeVerificada) {
    return {
      id: row.id,
      codigoDocumento: row.codigo_documento,
      versao: row.versao,
      grupo: row.grupo,
      titulo: row.titulo,
      status: row.status,
      requerVerificacaoIdentidade: true,
      identidadeVerificada: false,
      pacienteSnapshot: { primeiroNome },
      clinicaSnapshot: {
        nomeClinica: row.clinica_snapshot?.nomeClinica || "Dra. Rosângela — Duracenski Odontologia",
        logoUrl: row.clinica_snapshot?.logoUrl || "/logo-dra-rosangela-oficial.png",
        telefone: row.clinica_snapshot?.telefone || "",
      },
    };
  }

  return {
    id: row.id,
    codigoDocumento: row.codigo_documento,
    versao: row.versao,
    grupo: row.grupo,
    codigoCatalogo: row.codigo_catalogo,
    titulo: row.titulo,
    status: row.status,
    requerVerificacaoIdentidade: exigeVerificacao,
    identidadeVerificada: true,
    dataEmissao: row.data_emissao,
    dataProcedimento: row.data_procedimento,
    dataRetorno: row.data_retorno,
    profissionalNome: row.profissional_nome,
    profissionalCro: row.profissional_cro,
    pacienteNome: row.paciente_nome,
    pacienteSnapshot: {
      nome: nomePaciente,
      primeiroNome,
      cpfMascarado: maskCpf(row.paciente_snapshot?.cpf),
      dataNascimento: row.paciente_snapshot?.dataNascimento || null,
      telefone: row.paciente_snapshot?.telefone || null,
      endereco: row.paciente_snapshot?.endereco || null,
      email: row.paciente_snapshot?.email || null,
    },
    clinicaSnapshot: row.clinica_snapshot || {},
    configVisual:
      (row.config_visual && Object.keys(row.config_visual).length > 0
        ? row.config_visual
        : (() => {
            try {
              const raw = row.variaveis_preenchidas?.__visual_doc;
              if (typeof raw === "string") return JSON.parse(raw);
              if (raw && typeof raw === "object") return raw;
            } catch {}
            return null;
          })()) || null,
    procedimentosVinculados: Array.isArray(row.procedimentos_vinculados) ? row.procedimentos_vinculados : [],
    textoRenderizado: row.texto_renderizado || "",
    blocoDeclaracao: row.bloco_declaracao || "",
    exigeAssinaturaPaciente: Boolean(row.exige_assinatura_paciente),
    permiteRecusaSemAssinatura: Boolean(row.permite_recusa_sem_assinatura),
    nivelAssinaturaTecnico: row.nivel_assinatura_tecnico || "simples_com_trilha_auditoria",
    assinaturaProfissional: row.assinatura_profissional
      ? {
          assinaturaData: row.assinatura_profissional.assinaturaData,
          assinanteNome: row.assinatura_profissional.assinanteNome,
          cro: row.assinatura_profissional.cro || row.profissional_cro || null,
          dataHora: row.assinatura_profissional.dataHora || row.assinado_profissional_em,
        }
      : null,
    assinadoProfissionalEm: row.assinado_profissional_em,
    assinaturaPaciente: row.assinatura_paciente
      ? {
          assinaturaData: row.assinatura_paciente.assinaturaData,
          assinanteNome: row.assinatura_paciente.assinanteNome,
          tipoAssinante: row.assinatura_paciente.tipoAssinante || "paciente",
          representanteParentesco: row.assinatura_paciente.representanteParentesco || null,
          dataHora: row.assinatura_paciente.dataHora || row.assinado_paciente_em,
          canal: row.assinatura_paciente.canal || "remoto_link",
        }
      : null,
    assinadoPacienteEm: row.assinado_paciente_em,
    recusaRegistro: row.recusa_registro || null,
    hashIntegridade: row.hash_integridade || null,
    pdfDisponivel: Boolean(row.pdf_storage_path),
    visualizadoPacienteEm: row.visualizado_paciente_em || null,
    retencaoMinimaAte: row.retencao_minima_ate || null,
    criadoEm: row.criado_em,
  };
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return json({ ok: false, code: "METHOD_NOT_ALLOWED", error: "Método não suportado." }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!supabaseUrl || !serviceKey) {
    return json({ ok: false, code: "SERVER_MISCONFIGURED", error: "Configuração do servidor ausente." }, 500);
  }

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || "get").trim();
    const codigo = String(body?.codigo || body?.identificador || "").trim();
    const token = String(body?.token || "").trim();
    const clientIp = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    const userAgent = req.headers.get("user-agent") || null;

    if (!checkRateLimit(`${clientIp}:${codigo.slice(0, 16)}`)) {
      return json(
        { ok: false, code: "RATE_LIMITED", error: "Muitas tentativas em curto intervalo. Aguarde um minuto." },
        429
      );
    }

    if (!codigo || !token || token.length < 16) {
      return json(
        { ok: false, code: "ACCESS_DENIED", error: "Link do documento inválido, revogado ou expirado." },
        403
      );
    }

    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(codigo);
    let query = supabase.from("documentos_clinicos_central").select("*");
    query = isUuid ? query.eq("id", codigo) : query.eq("codigo_documento", codigo.toUpperCase());

    const { data: row, error: fetchErr } = await query.maybeSingle();

    if (fetchErr || !row || !row.token_publico || !timingSafeEqualStr(String(row.token_publico), token)) {
      return json(
        { ok: false, code: "ACCESS_DENIED", error: "Link do documento inválido, revogado ou expirado." },
        403
      );
    }

    if (row.token_revogado_em) {
      return json(
        { ok: false, code: "ACCESS_DENIED", error: "Link do documento inválido, revogado ou expirado." },
        403
      );
    }

    if (
      row.token_expira_em &&
      new Date(row.token_expira_em).getTime() < Date.now() &&
      row.status !== "concluido"
    ) {
      return json(
        { ok: false, code: "TOKEN_EXPIRED", error: "Este link expirou. Solicite um novo acesso à clínica." },
        403
      );
    }

    if (
      row.status === "rascunho" ||
      row.status === "revisao_pendente" ||
      row.status === "assinatura_profissional_pendente"
    ) {
      return json(
        { ok: false, code: "DOCUMENT_NOT_READY", error: "Este documento ainda está em revisão pela profissional." },
        403
      );
    }

    // Verificação proporcional de identidade (4 últimos dígitos do CPF quando configurado no documento)
    const digitosInformados = String(body?.verificacaoCpfUltimos4 || "").replace(/\D/g, "").slice(-4);
    let identidadeVerificada = !row.verificacao_identidade_hash;
    if (row.verificacao_identidade_hash && digitosInformados.length === 4) {
      const hashInformado = await sha256Hex(`${row.codigo_documento}:${digitosInformados}`);
      identidadeVerificada = timingSafeEqualStr(String(row.verificacao_identidade_hash), hashInformado);
      if (!identidadeVerificada && action !== "get") {
        return json(
          { ok: false, code: "IDENTITY_VERIFICATION_FAILED", error: "Os 4 últimos dígitos informados não conferem com o cadastro." },
          403
        );
      }
    }

    const nowIso = new Date().toISOString();

    if (action === "get") {
      let updatedRow = row;
      if (identidadeVerificada && !row.visualizado_paciente_em) {
        const hist = Array.isArray(row.historico_eventos) ? row.historico_eventos : [];
        const { data: upd } = await supabase
          .from("documentos_clinicos_central")
          .update({
            visualizado_paciente_em: nowIso,
            historico_eventos: [
              ...hist,
              {
                tipo: "visualizado_paciente",
                dataHora: nowIso,
                canal: "link_publico",
                identidadeVerificada,
              },
            ],
          })
          .eq("id", row.id)
          .select("*")
          .maybeSingle();
        if (upd) updatedRow = upd;
      }

      const erroIdentidade =
        Boolean(row.verificacao_identidade_hash) && digitosInformados.length === 4 && !identidadeVerificada;

      return json({
        ok: true,
        erroVerificacaoIdentidade: erroIdentidade,
        documento: sanitizePublicDocumento(updatedRow, identidadeVerificada),
      });
    }

    if (action === "sign_patient") {
      if (row.verificacao_identidade_hash && !identidadeVerificada) {
        return json(
          { ok: false, code: "IDENTITY_REQUIRED", error: "Confirme os 4 últimos dígitos do CPF antes de assinar." },
          403
        );
      }
      if (row.status === "cancelado") {
        return json({ ok: false, code: "DOCUMENT_CANCELED", error: "Este documento foi cancelado pela clínica." }, 409);
      }
      if (row.status === "substituido") {
        return json(
          { ok: false, code: "DOCUMENT_SUPERSEDED", error: "Este documento foi substituído por uma versão mais recente." },
          409
        );
      }
      if (row.status === "recusa_registrada") {
        return json(
          { ok: false, code: "REFUSAL_RECORDED", error: "Este documento possui registro formal de recusa encerrado." },
          409
        );
      }

      if (row.status === "concluido" && row.assinado_paciente_em) {
        return json({
          ok: true,
          jaAssinado: true,
          documento: sanitizePublicDocumento(row, true),
        });
      }

      const cfgVisualRow =
        row.config_visual && Object.keys(row.config_visual).length > 0
          ? row.config_visual
          : (() => {
              try {
                const raw = row.variaveis_preenchidas?.__visual_doc;
                if (typeof raw === "string") return JSON.parse(raw);
                if (raw && typeof raw === "object") return raw;
              } catch {}
              return null;
            })();
      const modoAssinaturaCfg = cfgVisualRow?.configAssinatura?.modo;
      const exigeProfissionalCfg =
        cfgVisualRow?.configAssinatura?.exigeAssinaturaProfissional !== false &&
        modoAssinaturaCfg !== "somente_paciente";

      if (exigeProfissionalCfg && (!row.assinatura_profissional || !row.assinado_profissional_em)) {
        return json(
          { ok: false, code: "MISSING_PROFESSIONAL_SIGNATURE", error: "Este documento aguarda assinatura da profissional responsável." },
          409
        );
      }

      const cienciaDeclarada = Boolean(body?.cienciaDeclarada === true);
      const assinaturaData = String(body?.assinaturaData || "").trim();
      const assinanteNome = String(body?.assinanteNome || "").trim();
      const tipoAssinante = body?.tipoAssinante === "representante_legal" ? "representante_legal" : "paciente";
      const representanteParentesco = body?.representanteParentesco
        ? String(body.representanteParentesco).trim().slice(0, 80)
        : null;
      const documentoNumero = body?.documentoNumero
        ? String(body.documentoNumero).trim().slice(0, 40)
        : null;

      if (!cienciaDeclarada) {
        return json(
          { ok: false, code: "DECLARATION_REQUIRED", error: "Confirme a declaração antes de assinar." },
          400
        );
      }
      if (!assinaturaData.startsWith("data:image/") || assinaturaData.length < 200) {
        return json(
          { ok: false, code: "INVALID_SIGNATURE", error: "Assinatura inválida. Desenhe sua assinatura no quadro indicado." },
          400
        );
      }
      if (assinanteNome.length < 3) {
        return json(
          { ok: false, code: "INVALID_SIGNER_NAME", error: "Informe o nome completo de quem está assinando." },
          400
        );
      }
      if (tipoAssinante === "representante_legal" && !representanteParentesco) {
        return json(
          { ok: false, code: "REPRESENTATIVE_RELATION_REQUIRED", error: "Informe o vínculo/parentesco do representante legal." },
          400
        );
      }

      const assinaturaPacObj = {
        assinaturaData,
        assinanteNome,
        tipoAssinante,
        representanteParentesco,
        documentoNumero,
        cienciaDeclarada: true,
        identidadeVerificadaPorCpf: Boolean(row.verificacao_identidade_hash),
        nivelAssinaturaTecnico: "simples_com_trilha_auditoria",
        dataHora: nowIso,
        canal: "remoto_link",
        ip: clientIp,
        userAgent,
      };

      const hashIntegridade = await sha256Hex(
        JSON.stringify({
          codigo: row.codigo_documento,
          versao: row.versao,
          grupo: row.grupo,
          pacienteId: row.paciente_id,
          textoRenderizado: row.texto_renderizado,
          blocoDeclaracao: row.bloco_declaracao,
          assinadoProfissionalEm: row.assinado_profissional_em,
          assinantePaciente: assinanteNome,
          tipoAssinante,
          assinadoPacienteEm: nowIso,
        })
      );

      const hist = Array.isArray(row.historico_eventos) ? row.historico_eventos : [];
      const { data: updated, error: updErr } = await supabase
        .from("documentos_clinicos_central")
        .update({
          status: "concluido",
          assinatura_paciente: assinaturaPacObj,
          assinado_paciente_em: nowIso,
          hash_integridade: hashIntegridade,
          historico_eventos: [
            ...hist,
            {
              tipo: "assinado_paciente",
              dataHora: nowIso,
              canal: "remoto_link",
              tipoAssinante,
              nivelTecnico: "simples_com_trilha_auditoria",
              hashIntegridade,
            },
          ],
        })
        .eq("id", row.id)
        .eq("status", "assinatura_paciente_pendente")
        .select("*")
        .maybeSingle();

      if (updErr) {
        return json(
          { ok: false, code: "SIGN_PERSIST_ERROR", error: "Não foi possível confirmar sua assinatura no servidor." },
          500
        );
      }

      if (!updated) {
        const { data: latest } = await supabase
          .from("documentos_clinicos_central")
          .select("*")
          .eq("id", row.id)
          .maybeSingle();
        if (latest?.status === "concluido") {
          return json({ ok: true, jaAssinado: true, documento: sanitizePublicDocumento(latest, true) });
        }
        return json(
          { ok: false, code: "CONCURRENT_STATE_CONFLICT", error: "O documento mudou de estado durante o envio. Recarregue a página." },
          409
        );
      }

      // V4.5.0: Sincroniza automaticamente todas as sessões vinculadas ao documento unificado assinado remotamente
      try {
        const sessoesIds = Array.from(
          new Set([
            ...(Array.isArray(updated.sessoes_ids) ? updated.sessoes_ids : []),
            ...(updated.sessao_id ? [updated.sessao_id] : []),
          ].filter(Boolean))
        );
        if (sessoesIds.length > 0) {
          await supabase
            .from("tratamento_sessoes")
            .update({
              documento_ciencia_id: updated.id,
              status_assinatura_doc: "ciencia_assinada",
              atualizado_em: nowIso,
            })
            .in("id", sessoesIds);
        } else {
          await supabase
            .from("tratamento_sessoes")
            .update({
              status_assinatura_doc: "ciencia_assinada",
              atualizado_em: nowIso,
            })
            .eq("documento_ciencia_id", updated.id);
        }
        if (updated.prontuario_id) {
          await supabase
            .from("prontuarios")
            .update({ documento_ciencia_id: updated.id })
            .eq("id", updated.prontuario_id);
        }
      } catch (syncErr) {
        console.warn("[documento-clinico-publico] Sincronização não bloqueante de sessões:", syncErr);
      }

      return json({
        ok: true,
        jaAssinado: false,
        documento: sanitizePublicDocumento(updated, true),
      });
    }

    if (action === "archive_pdf") {
      if (row.status !== "concluido") {
        return json(
          { ok: false, code: "NOT_CONCLUDED", error: "O PDF definitivo só pode ser arquivado após conclusão das assinaturas." },
          409
        );
      }
      if (row.pdf_storage_path) {
        return json({ ok: true, jaArquivado: true, pdfStoragePath: row.pdf_storage_path });
      }

      const pdfBase64 = String(body?.pdfBase64 || "").trim();
      const rawB64 = pdfBase64.includes(",") ? pdfBase64.split(",")[1] : pdfBase64;
      if (!rawB64 || rawB64.length < 200) {
        return json({ ok: false, code: "INVALID_PDF", error: "PDF inválido para arquivamento." }, 400);
      }

      const binaryStr = atob(rawB64);
      const bytes = new Uint8Array(binaryStr.length);
      for (let i = 0; i < binaryStr.length; i++) {
        bytes[i] = binaryStr.charCodeAt(i);
      }

      const safeCode = String(row.codigo_documento).replace(/[^A-Za-z0-9_-]/g, "");
      const storagePath = `central-clinica/${safeCode}/Documento_Clinico_${safeCode}_v${row.versao || 1}.pdf`;

      const { error: upErr } = await supabase.storage
        .from("documentos-pacientes")
        .upload(storagePath, bytes, { contentType: "application/pdf", upsert: false });

      if (upErr && !String(upErr.message || "").toLowerCase().includes("already exists")) {
        return json({ ok: false, code: "STORAGE_UPLOAD_ERROR", error: "Falha ao arquivar PDF definitivo." }, 500);
      }

      let docClinicoId = row.documento_clinico_arquivado_id || null;
      if (!docClinicoId) {
        const { data: docIns } = await supabase
          .from("documentos_clinicos")
          .insert({
            user_id: row.user_id,
            paciente_id: row.paciente_id,
            paciente_nome: row.paciente_nome,
            tipo: "documento_clinico_central",
            titulo: `${row.titulo} (${row.codigo_documento} v${row.versao || 1})`,
            identificador: row.codigo_documento,
            dentista: row.profissional_nome,
            assinado_em: row.assinado_paciente_em || row.assinado_profissional_em,
            assinante_nome: row.assinatura_paciente?.assinanteNome || row.paciente_nome,
            hash_integridade: row.hash_integridade,
            itens: {
              categoria: "documento_clinico_central",
              centralDocumentoId: row.id,
              grupo: row.grupo,
              codigoCatalogo: row.codigo_catalogo,
              codigoDocumento: row.codigo_documento,
              versao: row.versao || 1,
              pdfPath: storagePath,
              retencaoMinimaAte: row.retencao_minima_ate,
            },
          })
          .select("id")
          .maybeSingle();
        if (docIns?.id) docClinicoId = docIns.id;
      }

      const hist = Array.isArray(row.historico_eventos) ? row.historico_eventos : [];
      await supabase
        .from("documentos_clinicos_central")
        .update({
          pdf_storage_path: storagePath,
          documento_clinico_arquivado_id: docClinicoId,
          historico_eventos: [
            ...hist,
            { tipo: "pdf_arquivado", dataHora: nowIso, pdfStoragePath: storagePath },
          ],
        })
        .eq("id", row.id);

      return json({
        ok: true,
        jaArquivado: false,
        pdfStoragePath: storagePath,
        documentoClinicoArquivadoId: docClinicoId,
      });
    }

    return json({ ok: false, code: "UNKNOWN_ACTION", error: "Ação desconhecida." }, 400);
  } catch (err) {
    console.error("[documento-clinico-publico] Erro interno:", err);
    return json({ ok: false, code: "INTERNAL_ERROR", error: "Erro interno ao processar o documento." }, 500);
  }
});
