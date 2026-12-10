import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
      "X-Robots-Tag": "noindex, nofollow, noarchive",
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

function sanitizePublicOrientacao(row: any) {
  return {
    id: row.id,
    codigoDocumento: row.codigo_documento,
    versao: row.versao,
    status: row.status,
    dataProcedimento: row.data_procedimento,
    dataRetorno: row.data_retorno,
    profissionalNome: row.profissional_nome,
    profissionalCro: row.profissional_cro,
    pacienteNome: row.paciente_nome,
    pacienteSnapshot: {
      nome: row.paciente_snapshot?.nome || row.paciente_nome,
      primeiroNome: String(row.paciente_snapshot?.nome || row.paciente_nome || "").trim().split(/\s+/)[0] || "Paciente",
    },
    clinicaSnapshot: row.clinica_snapshot || {},
    procedimentosRealizados: Array.isArray(row.procedimentos_realizados) ? row.procedimentos_realizados : [],
    conteudoEstruturado: row.conteudo_estruturado || {},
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
    hashIntegridade: row.hash_integridade || null,
    pdfDisponivel: Boolean(row.pdf_storage_path),
    visualizadoPacienteEm: row.visualizado_paciente_em || null,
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

    // Proteção contra enumeração: exige código e token com comprimento mínimo seguro
    if (!codigo || !token || token.length < 16) {
      return json(
        { ok: false, code: "ACCESS_DENIED", error: "Link de orientações inválido ou expirado." },
        403
      );
    }

    // Busca documento pelo código (ou UUID)
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(codigo);
    let query = supabase.from("orientacoes_pos_procedimento").select("*");
    query = isUuid ? query.eq("id", codigo) : query.eq("codigo_documento", codigo.toUpperCase());

    const { data: row, error: fetchErr } = await query.maybeSingle();

    if (fetchErr || !row || !row.token_publico || !timingSafeEqualStr(String(row.token_publico), token)) {
      return json(
        { ok: false, code: "ACCESS_DENIED", error: "Link de orientações inválido ou expirado." },
        403
      );
    }

    if (row.token_expira_em && new Date(row.token_expira_em).getTime() < Date.now() && row.status !== "assinaturas_concluidas") {
      return json(
        { ok: false, code: "TOKEN_EXPIRED", error: "Este link expirou. Solicite um novo link à clínica." },
        403
      );
    }

    if (row.status === "rascunho" || row.status === "aguardando_assinatura_profissional") {
      return json(
        { ok: false, code: "DOCUMENT_NOT_READY", error: "Este documento ainda está em revisão pela profissional." },
        403
      );
    }

    const nowIso = new Date().toISOString();
    const clientIp = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null;
    const userAgent = req.headers.get("user-agent") || null;

    // -------------------------------------------------------------------------
    // ACTION: GET — Leitura pública autenticada por token + registro real de visualização
    // -------------------------------------------------------------------------
    if (action === "get") {
      let updatedRow = row;
      if (!row.visualizado_paciente_em) {
        const hist = Array.isArray(row.historico_eventos) ? row.historico_eventos : [];
        const novoHist = [
          ...hist,
          { tipo: "visualizado_paciente", dataHora: nowIso, canal: "link_publico" },
        ];
        const { data: upd } = await supabase
          .from("orientacoes_pos_procedimento")
          .update({
            visualizado_paciente_em: nowIso,
            historico_eventos: novoHist,
          })
          .eq("id", row.id)
          .select("*")
          .maybeSingle();
        if (upd) updatedRow = upd;
      }

      return json({
        ok: true,
        documento: sanitizePublicOrientacao(updatedRow),
      });
    }

    // -------------------------------------------------------------------------
    // ACTION: SIGN_PATIENT — Assinatura digital do paciente ou representante legal
    // -------------------------------------------------------------------------
    if (action === "sign_patient") {
      if (row.status === "cancelado") {
        return json({ ok: false, code: "DOCUMENT_CANCELED", error: "Este documento foi cancelado pela clínica." }, 409);
      }
      if (row.status === "substituido") {
        return json(
          { ok: false, code: "DOCUMENT_SUPERSEDED", error: "Este documento foi substituído por uma versão mais recente. Solicite o novo link à clínica." },
          409
        );
      }

      // Idempotência: se já concluído, retorna documento assinado sem duplicar nem falhar
      if (row.status === "assinaturas_concluidas" && row.assinado_paciente_em) {
        return json({
          ok: true,
          jaAssinado: true,
          documento: sanitizePublicOrientacao(row),
        });
      }

      if (!row.assinatura_profissional || !row.assinado_profissional_em) {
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
          { ok: false, code: "DECLARATION_REQUIRED", error: "Confirme a leitura e o recebimento das orientações antes de assinar." },
          400
        );
      }
      if (!assinaturaData.startsWith("data:image/") || assinaturaData.length < 200) {
        return json(
          { ok: false, code: "INVALID_SIGNATURE", error: "Assinatura inválida. Desenhe sua assinatura no campo indicado." },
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
        dataHora: nowIso,
        canal: "remoto_link",
        ip: clientIp,
        userAgent,
      };

      const canonicalHashInput = JSON.stringify({
        codigo: row.codigo_documento,
        versao: row.versao,
        pacienteId: row.paciente_id,
        dataProcedimento: row.data_procedimento,
        procedimentosRealizados: row.procedimentos_realizados,
        conteudoEstruturado: row.conteudo_estruturado,
        assinadoProfissionalEm: row.assinado_profissional_em,
        assinantePaciente: assinanteNome,
        tipoAssinante,
        assinadoPacienteEm: nowIso,
      });
      const hashIntegridade = await sha256Hex(canonicalHashInput);

      const hist = Array.isArray(row.historico_eventos) ? row.historico_eventos : [];
      const novoHist = [
        ...hist,
        {
          tipo: "assinado_paciente",
          dataHora: nowIso,
          canal: "remoto_link",
          tipoAssinante,
          hashIntegridade,
        },
      ];

      // Proteção contra concorrência: só conclui se ainda estiver exatamente em 'aguardando_assinatura_paciente'
      const { data: updated, error: updErr } = await supabase
        .from("orientacoes_pos_procedimento")
        .update({
          status: "assinaturas_concluidas",
          assinatura_paciente: assinaturaPacObj,
          assinado_paciente_em: nowIso,
          hash_integridade: hashIntegridade,
          historico_eventos: novoHist,
        })
        .eq("id", row.id)
        .eq("status", "aguardando_assinatura_paciente")
        .select("*")
        .maybeSingle();

      if (updErr) {
        return json(
          { ok: false, code: "SIGN_PERSIST_ERROR", error: "Não foi possível registrar sua assinatura no servidor. Tente novamente." },
          500
        );
      }

      if (!updated) {
        // Releitura idempotente em caso de clique simultâneo
        const { data: latest } = await supabase
          .from("orientacoes_pos_procedimento")
          .select("*")
          .eq("id", row.id)
          .maybeSingle();
        if (latest?.status === "assinaturas_concluidas") {
          return json({ ok: true, jaAssinado: true, documento: sanitizePublicOrientacao(latest) });
        }
        return json(
          { ok: false, code: "CONCURRENT_STATE_CONFLICT", error: "O documento mudou de estado durante o envio. Recarregue a página." },
          409
        );
      }

      return json({
        ok: true,
        jaAssinado: false,
        documento: sanitizePublicOrientacao(updated),
      });
    }

    // -------------------------------------------------------------------------
    // ACTION: ARCHIVE_PDF — Arquivamento único e imutável do PDF definitivo no Storage privado
    // -------------------------------------------------------------------------
    if (action === "archive_pdf") {
      if (row.status !== "assinaturas_concluidas") {
        return json(
          { ok: false, code: "NOT_FULLY_SIGNED", error: "O PDF definitivo só pode ser arquivado após ambas as assinaturas." },
          409
        );
      }

      if (row.pdf_storage_path) {
        return json({
          ok: true,
          jaArquivado: true,
          pdfStoragePath: row.pdf_storage_path,
        });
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
      const storagePath = `orientacoes/${safeCode}/Orientacoes_Assinadas_${safeCode}_v${row.versao || 1}.pdf`;

      const { error: upErr } = await supabase.storage
        .from("documentos-pacientes")
        .upload(storagePath, bytes, {
          contentType: "application/pdf",
          upsert: false,
        });

      if (upErr && !String(upErr.message || "").toLowerCase().includes("already exists")) {
        return json({ ok: false, code: "STORAGE_UPLOAD_ERROR", error: "Falha ao arquivar PDF definitivo." }, 500);
      }

      // Arquiva referência nos documentos clínicos do paciente (categoria independente de contrato)
      let docClinicoId = row.documento_clinico_arquivado_id || null;
      if (!docClinicoId) {
        const { data: docIns } = await supabase
          .from("documentos_clinicos")
          .insert({
            user_id: row.user_id,
            paciente_id: row.paciente_id,
            paciente_nome: row.paciente_nome,
            tipo: "orientacao_pos_procedimento",
            titulo: `Termo de Ciência e Orientações Pós-Procedimento (${row.codigo_documento} v${row.versao})`,
            identificador: row.codigo_documento,
            dentista: row.profissional_nome,
            assinado_em: row.assinado_paciente_em,
            assinante_nome: row.assinatura_paciente?.assinanteNome || row.paciente_nome,
            hash_integridade: row.hash_integridade,
            itens: {
              categoria: "orientacao_pos_procedimento",
              orientacaoId: row.id,
              codigoDocumento: row.codigo_documento,
              versao: row.versao,
              pdfPath: storagePath,
              procedimentosRealizados: row.procedimentos_realizados,
            },
          })
          .select("id")
          .maybeSingle();
        if (docIns?.id) docClinicoId = docIns.id;
      }

      const hist = Array.isArray(row.historico_eventos) ? row.historico_eventos : [];
      const { error: updErr } = await supabase
        .from("orientacoes_pos_procedimento")
        .update({
          pdf_storage_path: storagePath,
          documento_clinico_arquivado_id: docClinicoId,
          historico_eventos: [
            ...hist,
            { tipo: "pdf_arquivado", dataHora: nowIso, pdfStoragePath: storagePath },
          ],
        })
        .eq("id", row.id)
        .is("pdf_storage_path", null);

      if (updErr) {
        return json({ ok: false, code: "ARCHIVE_LINK_ERROR", error: "Falha ao vincular PDF arquivado." }, 500);
      }

      return json({
        ok: true,
        jaArquivado: false,
        pdfStoragePath: storagePath,
        documentoClinicoId: docClinicoId,
      });
    }

    // -------------------------------------------------------------------------
    // ACTION: DOWNLOAD_PDF — URL assinada efêmera (120s) somente após assinaturas concluídas
    // -------------------------------------------------------------------------
    if (action === "download_pdf") {
      if (row.status !== "assinaturas_concluidas" || !row.pdf_storage_path) {
        return json({ ok: false, code: "PDF_UNAVAILABLE", error: "PDF definitivo ainda não arquivado." }, 404);
      }
      const { data: signed, error: signErr } = await supabase.storage
        .from("documentos-pacientes")
        .createSignedUrl(row.pdf_storage_path, 120);
      if (signErr || !signed?.signedUrl) {
        return json({ ok: false, code: "SIGNED_URL_ERROR", error: "Não foi possível gerar link temporário do PDF." }, 500);
      }
      return json({ ok: true, signedUrl: signed.signedUrl });
    }

    return json({ ok: false, code: "UNKNOWN_ACTION", error: "Ação inválida." }, 400);
  } catch (err: any) {
    console.error("[orientacoes-publico] Erro:", err?.message || err);
    return json({ ok: false, code: "INTERNAL_ERROR", error: "Erro interno ao processar solicitação." }, 500);
  }
});
