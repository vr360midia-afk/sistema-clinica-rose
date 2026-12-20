import { hojeIsoMaceio } from '@/utils/dateMaceio';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import DigitalSignature, { type SignatureData } from '@/components/signature/DigitalSignature';
import DocumentoClinicoTextoFormatado from '@/components/documentos-clinicos/DocumentoClinicoTextoFormatado';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Download,
  Edit3,
  KeyRound,
  Loader2,
  Lock,
  MessageCircle,
  Share2,
  ShieldCheck,
  Stethoscope,
  UserCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  LABELS_GRUPO_DOCUMENTO,
  LABELS_NIVEL_ASSINATURA,
  type DocumentoClinicoCentral,
  type GrupoDocumentoClinico,
} from '@/utils/centralDocumentosClinicosEngine';
import {
  baixarCentralDocumentoClinicoPdf,
  gerarCentralDocumentoClinicoPdf,
} from '@/utils/centralDocumentosClinicosPdf';

const formatarDataBr = (iso?: string | null): string => {
  if (!iso) return '—';
  const [y, m, d] = String(iso).slice(0, 10).split('-');
  return y && m && d ? `${d}/${m}/${y}` : iso;
};

const limparTel = (tel?: string | null): string => {
  const d = String(tel || '').replace(/\D/g, '');
  return d ? (d.startsWith('55') ? d : `55${d}`) : '';
};

const VisualizarDocumentoClinico: React.FC = () => {
  const params = useParams<{ codigo?: string; token?: string }>();
  const [searchParams] = useSearchParams();

  const codigo = (params.codigo || searchParams.get('codigo') || '').trim();
  const token = (params.token || searchParams.get('token') || '').trim();

  const [loading, setLoading] = useState(true);
  const [erroAcesso, setErroAcesso] = useState<string | null>(null);
  const [doc, setDoc] = useState<any | null>(null);

  // Verificação proporcional de identidade (4 últimos dígitos do CPF quando configurado)
  const [cpfUltimos4, setCpfUltimos4] = useState('');
  const [erroIdentidade, setErroIdentidade] = useState<string | null>(null);
  const [verificandoId, setVerificandoId] = useState(false);

  // Assinatura simplificada: paciente NÃO redigita nome/CPF/endereço/telefone!
  const [tipoAssinante, setTipoAssinante] = useState<'paciente' | 'representante_legal'>('paciente');
  const [representanteNome, setRepresentanteNome] = useState('');
  const [parentesco, setParentesco] = useState('');
  const [cienciaDeclarada, setCienciaDeclarada] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erroEnvio, setErroEnvio] = useState<string | null>(null);
  const [baixandoPdf, setBaixandoPdf] = useState(false);

  useEffect(() => {
    document.title = 'Documento Clínico | Dra. Rosângela';
    let meta = document.querySelector('meta[name="robots"]') as HTMLMetaElement | null;
    const criada = !meta;
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'robots';
      document.head.appendChild(meta);
    }
    const prev = meta.content;
    meta.content = 'noindex, nofollow, noarchive';
    return () => {
      if (meta) {
        if (criada) meta.remove();
        else meta.content = prev;
      }
    };
  }, []);

  const carregar = useCallback(
    async (digitos?: string) => {
      if (!codigo || !token) {
        setErroAcesso('Link do documento inválido ou incompleto.');
        setLoading(false);
        return;
      }
      if (digitos) setVerificandoId(true);
      else setLoading(true);
      setErroAcesso(null);
      setErroIdentidade(null);
      try {
        const { data, error } = await supabase.functions.invoke('documento-clinico-publico', {
          body: {
            action: 'get',
            codigo,
            token,
            verificacaoCpfUltimos4: digitos || undefined,
          },
        });
        if (error || !data?.ok || !data?.documento) {
          setErroAcesso(data?.error || 'Link do documento inválido, revogado ou expirado.');
          setDoc(null);
          return;
        }
        if (data.erroVerificacaoIdentidade) {
          setErroIdentidade('Os 4 últimos dígitos informados não conferem com o cadastro.');
        }
        setDoc(data.documento);
        const cfgAssin = data.documento?.configVisual?.configAssinatura;
        if (cfgAssin?.exigeResponsavelLegal || cfgAssin?.modo === 'responsavel_legal') {
          setTipoAssinante('representante_legal');
          if (cfgAssin.responsavelLegalNome) setRepresentanteNome(cfgAssin.responsavelLegalNome);
          if (cfgAssin.responsavelLegalParentesco) setParentesco(cfgAssin.responsavelLegalParentesco);
        }
      } catch {
        setErroAcesso('Não foi possível conectar ao servidor neste momento.');
        setDoc(null);
      } finally {
        setLoading(false);
        setVerificandoId(false);
      }
    },
    [codigo, token]
  );

  useEffect(() => {
    carregar();
  }, [carregar]);

  const toPdfModel = (d: any): DocumentoClinicoCentral => ({
    id: d.id,
    userId: '',
    pacienteId: '',
    pacienteNome: d.pacienteNome || d.pacienteSnapshot?.nome || 'Paciente',
    codigoDocumento: d.codigoDocumento,
    versao: d.versao || 1,
    grupo: d.grupo as GrupoDocumentoClinico,
    codigoCatalogo: d.codigoCatalogo || '',
    titulo: d.titulo,
    modelosUtilizados: [],
    status: d.status,
    dataEmissao: d.dataEmissao || hojeIsoMaceio(),
    dataProcedimento: d.dataProcedimento || null,
    dataRetorno: d.dataRetorno || null,
    profissionalNome: d.profissionalNome,
    profissionalCro: d.profissionalCro || null,
    procedimentosVinculados: d.procedimentosVinculados || [],
    variaveisPreenchidas: {},
    textoRenderizado: d.textoRenderizado || '',
    blocoDeclaracao: d.blocoDeclaracao || '',
    clinicaSnapshot: d.clinicaSnapshot || { nomeClinica: 'Dra. Rosângela — Duracenski Odontologia' },
    configVisual: d.configVisual || null,
    pacienteSnapshot: {
      nome: d.pacienteSnapshot?.nome || d.pacienteNome || 'Paciente',
      cpf: d.pacienteSnapshot?.cpfMascarado || '',
      telefone: d.pacienteSnapshot?.telefone || '',
      dataNascimento: d.pacienteSnapshot?.dataNascimento || '',
      endereco: d.pacienteSnapshot?.endereco || '',
      email: d.pacienteSnapshot?.email || '',
    },
    exigeAssinaturaPaciente: d.exigeAssinaturaPaciente ?? true,
    permiteRecusaSemAssinatura: Boolean(d.permiteRecusaSemAssinatura),
    revisaoClinicaConfirmada: true,
    assinaturaProfissional: d.assinaturaProfissional || null,
    assinadoProfissionalEm: d.assinadoProfissionalEm || null,
    assinaturaPaciente: d.assinaturaPaciente || null,
    assinadoPacienteEm: d.assinadoPacienteEm || null,
    nivelAssinaturaTecnico: d.nivelAssinaturaTecnico || 'simples_com_trilha_auditoria',
    recusaRegistro: d.recusaRegistro || null,
    hashIntegridade: d.hashIntegridade || null,
    retencaoMinimaAte: d.retencaoMinimaAte || null,
    historicoEventos: [],
    criadoEm: d.criadoEm || new Date().toISOString(),
    atualizadoEm: new Date().toISOString(),
  });

  const handleAssinar = async (sigData: SignatureData) => {
    if (!doc || enviando) return;
    setErroEnvio(null);
    if (!cienciaDeclarada) {
      setErroEnvio('Confirme a declaração antes de assinar.');
      return;
    }

    const assinanteNomeEfetivo =
      tipoAssinante === 'paciente'
        ? String(doc.pacienteSnapshot?.nome || doc.pacienteNome || '').trim()
        : representanteNome.trim();

    if (assinanteNomeEfetivo.length < 3) {
      setErroEnvio('Informe o nome completo do representante legal.');
      return;
    }
    if (tipoAssinante === 'representante_legal' && !parentesco.trim()) {
      setErroEnvio('Informe o vínculo/parentesco do representante legal.');
      return;
    }

    setEnviando(true);
    try {
      const { data, error } = await supabase.functions.invoke('documento-clinico-publico', {
        body: {
          action: 'sign_patient',
          codigo,
          token,
          verificacaoCpfUltimos4: cpfUltimos4 || undefined,
          cienciaDeclarada: true,
          assinaturaData: sigData.signature,
          assinanteNome: assinanteNomeEfetivo,
          tipoAssinante,
          representanteParentesco: tipoAssinante === 'representante_legal' ? parentesco.trim() : null,
        },
      });
      if (error || !data?.ok || !data?.documento || data.documento.status !== 'concluido') {
        const msg = data?.error || 'Não foi possível confirmar sua assinatura no servidor. Tente novamente.';
        setErroEnvio(msg);
        toast.error(msg);
        return;
      }

      const atualizado = data.documento;
      setDoc(atualizado);
      toast.success('Assinaturas concluídas com sucesso!');

      // Arquiva PDF definitivo no Storage privado (idempotente)
      try {
        const pdf = await gerarCentralDocumentoClinicoPdf(toPdfModel(atualizado));
        await supabase.functions.invoke('documento-clinico-publico', {
          body: {
            action: 'archive_pdf',
            codigo,
            token,
            verificacaoCpfUltimos4: cpfUltimos4 || undefined,
            pdfBase64: pdf.base64,
          },
        });
      } catch {}
    } catch {
      const msg = 'Falha de conexão ao registrar assinatura. Tente novamente.';
      setErroEnvio(msg);
      toast.error(msg);
    } finally {
      setEnviando(false);
    }
  };

  const whatsappClinicaUrl = useMemo(() => {
    const tel = limparTel(doc?.clinicaSnapshot?.telefone || '(82) 99740-0221');
    const txt = `Olá! Recebi o documento clínico ${doc?.codigoDocumento || ''} e gostaria de esclarecer uma dúvida.`;
    return tel ? `https://wa.me/${tel}?text=${encodeURIComponent(txt)}` : `https://wa.me/?text=${encodeURIComponent(txt)}`;
  }, [doc]);

  const whatsappSolicitarCorrecaoUrl = useMemo(() => {
    const tel = limparTel(doc?.clinicaSnapshot?.telefone || '(82) 99740-0221');
    const txt = `Olá! Conferi o documento clínico ${doc?.codigoDocumento || ''} (v${doc?.versao || 1}) e identifiquei um dado que precisa de correção antes da minha assinatura. Poderiam emitir uma nova versão corrigida?`;
    return tel ? `https://wa.me/${tel}?text=${encodeURIComponent(txt)}` : `https://wa.me/?text=${encodeURIComponent(txt)}`;
  }, [doc]);

  const handleCompartilharDefinitivo = async () => {
    if (!doc) return;
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({
          title: doc.titulo,
          text: `Documento clínico ${doc.codigoDocumento} — Dra. Rosângela`,
          url,
        });
        return;
      } catch {}
    }
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Link do documento copiado!');
    } catch {}
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FAF6EE] text-[#2F261C] flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <Loader2 className="h-8 w-8 animate-spin text-[#8C6F3E] mx-auto" />
          <p className="text-sm text-[#6B5A45]">Carregando documento clínico...</p>
        </div>
      </div>
    );
  }

  if (erroAcesso || !doc) {
    return (
      <div className="min-h-screen bg-[#FAF6EE] text-[#2F261C] flex items-center justify-center p-5" data-testid="doc-clinico-publico-erro">
        <div className="max-w-md w-full rounded-3xl bg-[#FFFDF9] border border-[#E7DAC3] p-7 text-center space-y-4">
          <img src="/logo-dra-rosangela-oficial.png" alt="Dra. Rosângela" className="h-14 mx-auto object-contain" />
          <div className="h-12 w-12 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center mx-auto">
            <Lock className="h-6 w-6" />
          </div>
          <h1 className="text-lg font-semibold">Documento indisponível</h1>
          <p className="text-sm text-[#6B5A45]">{erroAcesso}</p>
        </div>
      </div>
    );
  }

  const rawLogo = doc.clinicaSnapshot?.logoUrl;
  const logoSrc = !rawLogo || rawLogo === '/logo-dra-rosangela.png' ? '/logo-dra-rosangela-oficial.png' : rawLogo;

  // Passo 1 — Verificação proporcional de identidade (LGPD)
  if (doc.requerVerificacaoIdentidade && !doc.identidadeVerificada) {
    return (
      <div className="min-h-screen bg-[#FAF6EE] text-[#2F261C] flex items-center justify-center p-5" data-testid="doc-clinico-verificacao-identidade">
        <div className="max-w-md w-full rounded-3xl bg-[#FFFDF9] border border-[#E7DAC3] shadow-sm p-6 sm:p-8 space-y-5 text-center">
          <img src={logoSrc} alt="Dra. Rosângela" className="h-16 mx-auto object-contain" />
          <div className="h-12 w-12 rounded-2xl bg-[#F3EAD8] text-[#8C6F3E] flex items-center justify-center mx-auto">
            <KeyRound className="h-6 w-6" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-lg font-serif font-semibold">Verificação de Privacidade</h1>
            <p className="text-xs text-[#6B5A45] leading-relaxed">
              Olá, <strong>{doc.pacienteSnapshot?.primeiroNome}</strong>! Para proteger seus dados clínicos (LGPD), informe os{' '}
              <strong>4 últimos dígitos do seu CPF</strong> para abrir o documento <strong>{doc.codigoDocumento}</strong>.
            </p>
          </div>
          <div className="space-y-2.5 text-left">
            <Input
              value={cpfUltimos4}
              onChange={(e) => setCpfUltimos4(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="Ex.: 8900"
              inputMode="numeric"
              maxLength={4}
              className="text-center text-lg tracking-[0.4em] font-mono bg-white border-[#DFCCA8] min-h-[48px]"
              data-testid="input-cpf-ultimos-4"
            />
            {erroIdentidade && <p className="text-xs text-rose-700 text-center">{erroIdentidade}</p>}
            <Button
              type="button"
              className="w-full bg-[#8C6F3E] hover:bg-[#755A2E] text-white min-h-[46px]"
              disabled={verificandoId || cpfUltimos4.length !== 4}
              onClick={() => carregar(cpfUltimos4)}
              data-testid="btn-confirmar-identidade-cpf"
            >
              {verificandoId && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Confirmar e abrir documento
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const concluido = doc.status === 'concluido';
  const bloqueado = doc.status === 'substituido' || doc.status === 'cancelado' || doc.status === 'recusa_registrada';
  const pacInfo = doc.pacienteSnapshot || {};
  const procs = Array.isArray(doc.procedimentosVinculados) ? doc.procedimentosVinculados : [];

  return (
    <div className="min-h-screen bg-[#FAF6EE] text-[#2F261C] py-6 px-4 sm:py-10 sm:px-6" data-testid="doc-clinico-publico-page">
      <div className="max-w-2xl mx-auto space-y-5">
        {/* Cabeçalho institucional */}
        <header className="rounded-3xl bg-[#FFFDF9] border border-[#E7DAC3] shadow-sm p-6 sm:p-8 text-center space-y-3">
          <img src={logoSrc} alt="Dra. Rosângela" className="h-16 sm:h-20 mx-auto object-contain" />
          <p className="text-xs uppercase tracking-[0.22em] text-[#9A7B47] font-medium">Lapidando sorrisos.</p>
          <div className="space-y-1">
            <p className="text-[11px] uppercase tracking-wider text-[#8C6F3E] font-semibold">
              {LABELS_GRUPO_DOCUMENTO[doc.grupo as GrupoDocumentoClinico] || doc.grupo}
            </p>
            <h1 className="text-xl sm:text-2xl font-serif font-semibold leading-snug">{doc.titulo}</h1>
            {doc.configVisual?.subtitulo && (
              <p className="text-xs italic text-[#6B5A45]">{doc.configVisual.subtitulo}</p>
            )}
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <Badge className="bg-[#F3EAD8] text-[#755A2E] border-[#DFCCA8] font-mono text-xs hover:bg-[#F3EAD8]">
              {doc.codigoDocumento} • v{doc.versao}
            </Badge>
            {concluido ? (
              <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200 text-xs hover:bg-emerald-100" data-testid="badge-publico-concluido">
                <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                Assinaturas concluídas
              </Badge>
            ) : (
              doc.assinadoProfissionalEm && (
                <Badge className="bg-amber-100 text-amber-900 border-amber-200 text-xs hover:bg-amber-100">
                  Assinado pela profissional — Aguardando sua assinatura
                </Badge>
              )
            )}
          </div>
        </header>

        {/* Passo 2 — Leitura e conferência dos dados já preenchidos + orientações */}
        <section className="rounded-3xl bg-[#FFFDF9] border border-[#E7DAC3] p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#8C6F3E]">
              <Stethoscope className="h-4 w-4" />
              Dados já preenchidos para conferência
            </div>
            {!concluido && !bloqueado && (
              <button
                type="button"
                onClick={() => window.open(whatsappSolicitarCorrecaoUrl, '_blank', 'noopener,noreferrer')}
                className="text-xs font-medium text-[#8C6F3E] hover:underline inline-flex items-center gap-1"
                data-testid="btn-solicitar-correcao-clinica"
              >
                <Edit3 className="h-3.5 w-3.5" />
                Solicitar correção à clínica
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-sm" data-testid="publico-dados-preenchidos">
            <div className="rounded-2xl bg-[#FAF6EE] p-3">
              <p className="text-[11px] text-[#7D6A52]">Paciente</p>
              <p className="font-medium">{pacInfo.nome || doc.pacienteNome}</p>
              {pacInfo.cpfMascarado && <p className="text-xs text-[#6B5A45] mt-0.5">CPF: {pacInfo.cpfMascarado}</p>}
            </div>
            <div className="rounded-2xl bg-[#FAF6EE] p-3">
              <p className="text-[11px] text-[#7D6A52]">Datas</p>
              {doc.dataProcedimento && (
                <p className="font-medium flex items-center gap-1.5 text-xs">
                  <Calendar className="h-3.5 w-3.5 text-[#8C6F3E]" />
                  Procedimento: {formatarDataBr(doc.dataProcedimento)}
                </p>
              )}
              <p className="text-xs text-[#6B5A45] mt-0.5">Emissão: {formatarDataBr(doc.dataEmissao)}</p>
            </div>
            {(pacInfo.telefone || pacInfo.dataNascimento || pacInfo.endereco) && (
              <div className="rounded-2xl bg-[#FAF6EE] p-3 sm:col-span-2 text-xs text-[#5C4B36] space-y-0.5">
                {pacInfo.dataNascimento && <p><strong>Nascimento:</strong> {pacInfo.dataNascimento}</p>}
                {pacInfo.telefone && <p><strong>Telefone:</strong> {pacInfo.telefone}</p>}
                {pacInfo.endereco && <p><strong>Endereço:</strong> {pacInfo.endereco}</p>}
              </div>
            )}
            <div className="rounded-2xl bg-[#FAF6EE] p-3 sm:col-span-2">
              <p className="text-[11px] text-[#7D6A52]">Profissional responsável e clínica</p>
              <p className="font-medium">
                {doc.profissionalNome}
                {doc.profissionalCro ? ` • ${doc.profissionalCro}` : ''}
              </p>
              <p className="text-xs text-[#6B5A45] mt-0.5">
                {doc.clinicaSnapshot?.nomeClinica}
                {doc.clinicaSnapshot?.cnpj ? ` • CNPJ ${doc.clinicaSnapshot.cnpj}` : ''}
                {doc.clinicaSnapshot?.telefone ? ` • ${doc.clinicaSnapshot.telefone}` : ''}
              </p>
            </div>
          </div>

          {procs.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-[#7D6A52] mr-1">Procedimento(s):</span>
              {procs.map((p: any, i: number) => (
                <Badge key={p.id || i} variant="outline" className="bg-[#FAF6EE] border-[#DFCCA8] text-[#4B3D2C] text-xs">
                  {p.nome}
                </Badge>
              ))}
            </div>
          )}

          {/* Texto integral revisado (com suporte a negrito e listas idêntico ao PDF) */}
          <div
            className="pt-3 border-t border-[#EADFCB] text-sm text-[#33291E]"
            data-testid="publico-texto-documento"
          >
            <DocumentoClinicoTextoFormatado texto={doc.textoRenderizado} configVisual={doc.configVisual} />
          </div>
        </section>

        {/* Suporte & Solicitação de correção (paciente nunca altera o doc diretamente!) */}
        {!concluido && !bloqueado && (
          <section className="rounded-3xl bg-[#F5EFE2] border border-[#E5D7BC] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="space-y-0.5">
              <p className="text-sm font-semibold">Alguma dúvida ou dado incorreto?</p>
              <p className="text-xs text-[#6B5A45]">
                Fale conosco pelo WhatsApp antes de assinar — eventuais ajustes são emitidos em nova versão pela clínica.
              </p>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="bg-white border-[#D6C29C] text-[#2F261C] min-h-[42px]"
                onClick={() => window.open(whatsappClinicaUrl, '_blank', 'noopener,noreferrer')}
              >
                <MessageCircle className="h-4 w-4 mr-1.5 text-emerald-700" />
                Tirar dúvida
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="bg-white border-[#D6C29C] text-[#2F261C] min-h-[42px]"
                onClick={() => window.open(whatsappSolicitarCorrecaoUrl, '_blank', 'noopener,noreferrer')}
              >
                <Edit3 className="h-4 w-4 mr-1.5 text-[#8C6F3E]" />
                Solicitar correção
              </Button>
            </div>
          </section>
        )}

        {/* Passo 3 & 4 — Assinatura da Dra. já realizada + Declaração + Assinatura direta do paciente */}
        <section className="rounded-3xl bg-[#FFFDF9] border border-[#DFCCA8] shadow-sm p-5 sm:p-7 space-y-5">
          {doc.blocoDeclaracao && (
            <div className="space-y-1">
              <h2 className="text-base font-serif font-semibold">Declaração e Manifestação de Vontade</h2>
              <p className="text-xs text-[#5C4B36] leading-relaxed">{doc.blocoDeclaracao}</p>
            </div>
          )}

          {/* Assinatura já realizada pela Dra. Rosângela */}
          {doc.assinaturaProfissional?.assinaturaData && (
            <div
              className="rounded-2xl bg-[#FAF6EE] border border-[#EADFCB] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              data-testid="publico-assinatura-profissional"
            >
              <div className="space-y-0.5">
                <p className="text-[11px] uppercase tracking-wider text-emerald-700 font-semibold flex items-center gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Já assinado pela profissional responsável
                </p>
                <p className="text-sm font-medium">{doc.assinaturaProfissional.assinanteNome}</p>
                <p className="text-xs text-[#6B5A45]">
                  {doc.assinaturaProfissional.cro || doc.profissionalCro}
                  {doc.assinadoProfissionalEm
                    ? ` • ${new Date(doc.assinadoProfissionalEm).toLocaleString('pt-BR')}`
                    : ''}
                </p>
              </div>
              <img
                src={doc.assinaturaProfissional.assinaturaData}
                alt="Assinatura da profissional responsável"
                className="h-14 max-w-[180px] object-contain bg-white rounded-xl border border-[#EADFCB] p-1.5"
              />
            </div>
          )}

          {/* Testemunhas / Co-signatários configurados no documento */}
          {Array.isArray(doc.configVisual?.configAssinatura?.testemunhas) &&
            doc.configVisual.configAssinatura.testemunhas.length > 0 && (
              <div
                className="rounded-2xl bg-[#FAF6EE] border border-[#EADFCB] p-3.5 space-y-1.5"
                data-testid="publico-testemunhas-lista"
              >
                <p className="text-[11px] uppercase tracking-wider text-[#7D6A52] font-semibold">
                  Testemunhas / Co-signatários vinculados
                </p>
                <div className="flex flex-wrap gap-2">
                  {doc.configVisual.configAssinatura.testemunhas.map((t: any, idx: number) => (
                    <span
                      key={t.id || idx}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-white border border-[#DFCCA8] px-2.5 py-1 text-xs text-[#2F261C]"
                    >
                      <span className="font-medium">{t.nome}</span>
                      {t.cpf && <span className="text-[#7D6A52]">• CPF {t.cpf}</span>}
                    </span>
                  ))}
                </div>
              </div>
            )}

          {!concluido && !bloqueado && doc.exigeAssinaturaPaciente !== false && (
            <div className="space-y-4 pt-2 border-t border-[#EADFCB]">
              {/* Identificação automática — ZERO redigitação para o paciente! */}
              <div className="rounded-2xl bg-[#FAF6EE] border border-[#E7DAC3] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <UserCheck className="h-4 w-4 text-[#8C6F3E] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-[11px] text-[#7D6A52]">
                      {tipoAssinante === 'paciente' ? 'Assinando como paciente cadastrado' : 'Assinando como representante legal'}
                    </p>
                    <p className="text-sm font-semibold truncate">
                      {tipoAssinante === 'paciente'
                        ? pacInfo.nome || doc.pacienteNome
                        : representanteNome || 'Informe o nome abaixo'}
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="text-xs text-[#8C6F3E] hover:bg-[#F3EAD8] shrink-0 self-start sm:self-center"
                  onClick={() =>
                    setTipoAssinante((prev) => (prev === 'paciente' ? 'representante_legal' : 'paciente'))
                  }
                  data-testid="btn-alternar-representante"
                >
                  {tipoAssinante === 'paciente' ? 'Sou representante legal' : 'Voltar para paciente'}
                </Button>
              </div>

              {tipoAssinante === 'representante_legal' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs text-[#5C4B36]">Nome do representante legal *</Label>
                    <Input
                      value={representanteNome}
                      onChange={(e) => setRepresentanteNome(e.target.value)}
                      placeholder="Nome completo"
                      className="bg-white border-[#DFCCA8] min-h-[44px]"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-[#5C4B36]">Vínculo / parentesco *</Label>
                    <Input
                      value={parentesco}
                      onChange={(e) => setParentesco(e.target.value)}
                      placeholder="Ex.: Mãe, Pai, Responsável"
                      className="bg-white border-[#DFCCA8] min-h-[44px]"
                    />
                  </div>
                </div>
              )}

              {/* Passo 3 — Checkbox de ciência/consentimento (NUNCA pré-marcado) */}
              <label className="flex items-start gap-3 rounded-2xl border border-[#DFCCA8] bg-[#FAF6EE] p-4 cursor-pointer">
                <Checkbox
                  checked={cienciaDeclarada}
                  onCheckedChange={(v) => setCienciaDeclarada(Boolean(v))}
                  className="mt-0.5 border-[#8C6F3E] data-[state=checked]:bg-[#8C6F3E]"
                  data-testid="checkbox-central-publico-ciencia"
                />
                <span className="text-xs sm:text-sm leading-relaxed">
                  Confirmo que li integralmente este documento, conferi meus dados já preenchidos, tive oportunidade de esclarecer minhas dúvidas e manifesto minha concordância livremente.
                </span>
              </label>

              {erroEnvio && (
                <div className="rounded-2xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-900 flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
                  <span>{erroEnvio}</span>
                </div>
              )}

              {/* Passo 4 — Assinatura direta */}
              {cienciaDeclarada ? (
                <div className="rounded-2xl border border-[#EADFCB] bg-white p-2 sm:p-4">
                  <DigitalSignature
                    title="Assine no quadro abaixo"
                    signerName={
                      tipoAssinante === 'paciente'
                        ? pacInfo.nome || doc.pacienteNome
                        : representanteNome || doc.pacienteNome
                    }
                    signerRole="paciente"
                    documentType="orientacao"
                    onSignatureComplete={handleAssinar}
                  />
                </div>
              ) : (
                <p className="text-xs text-center text-[#7D6A52]">
                  Marque a confirmação acima para liberar o quadro de assinatura.
                </p>
              )}
            </div>
          )}

          {/* Conclusão — Assinaturas concluídas + Download + Compartilhar */}
          {concluido && (
            <div className="space-y-4 pt-2 border-t border-[#EADFCB]" data-testid="bloco-central-publico-concluido">
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 space-y-2.5">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="h-5 w-5 text-emerald-700 shrink-0 mt-0.5" />
                  <div className="text-xs text-emerald-950 space-y-0.5">
                    <p className="text-sm font-semibold">Assinaturas concluídas com sucesso!</p>
                    {doc.assinaturaPaciente && (
                      <p>
                        Assinado por <strong>{doc.assinaturaPaciente.assinanteNome}</strong> em{' '}
                        {new Date(doc.assinadoPacienteEm).toLocaleString('pt-BR')}.
                      </p>
                    )}
                  </div>
                </div>
                {doc.assinaturaPaciente?.assinaturaData && (
                  <img
                    src={doc.assinaturaPaciente.assinaturaData}
                    alt="Assinatura paciente"
                    className="h-14 max-w-[200px] object-contain bg-white rounded-xl border border-emerald-200 p-1.5"
                  />
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <Button
                  type="button"
                  className="bg-[#8C6F3E] hover:bg-[#755A2E] text-white min-h-[46px]"
                  disabled={baixandoPdf}
                  onClick={async () => {
                    setBaixandoPdf(true);
                    try {
                      await baixarCentralDocumentoClinicoPdf(toPdfModel(doc));
                    } finally {
                      setBaixandoPdf(false);
                    }
                  }}
                >
                  {baixandoPdf ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Download className="h-4 w-4 mr-2" />}
                  Baixar PDF oficial
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="bg-white border-[#DFCCA8] text-[#2F261C] min-h-[46px]"
                  onClick={handleCompartilharDefinitivo}
                >
                  <Share2 className="h-4 w-4 mr-2 text-[#8C6F3E]" />
                  Compartilhar documento
                </Button>
              </div>

              {doc.hashIntegridade && (
                <p className="text-[11px] font-mono text-[#8A7760] break-all flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                  SHA-256: {doc.hashIntegridade}
                </p>
              )}
              <p className="text-[10px] text-[#8A7760]">
                {LABELS_NIVEL_ASSINATURA[(doc.nivelAssinaturaTecnico as any) || 'simples_com_trilha_auditoria']}.
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

export default VisualizarDocumentoClinico;
