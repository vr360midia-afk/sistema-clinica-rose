import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import DigitalSignature, { type SignatureData } from '@/components/signature/DigitalSignature';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Download,
  HeartPulse,
  Loader2,
  Lock,
  MessageCircle,
  PhoneCall,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Utensils,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  DECLARACAO_CIENCIA_ORIENTACOES_OFICIAL,
  type ConteudoOrientacoesEstruturado,
  type OrientacaoPosDocumento,
  type ProcedimentoRealizadoItem,
} from '@/utils/orientacoesPosEngine';
import { baixarOrientacoesPosPdf, gerarOrientacoesPosPdf } from '@/utils/orientacoesPosPdf';

interface DocumentoPublicoOrientacao {
  id: string;
  codigoDocumento: string;
  versao: number;
  status: string;
  dataProcedimento: string;
  dataRetorno?: string | null;
  profissionalNome: string;
  profissionalCro?: string | null;
  pacienteNome: string;
  pacienteSnapshot: {
    nome: string;
    primeiroNome: string;
  };
  clinicaSnapshot: {
    nomeClinica?: string;
    logoUrl?: string;
    cnpj?: string;
    telefone?: string;
    endereco?: string;
    email?: string;
  };
  procedimentosRealizados: ProcedimentoRealizadoItem[];
  conteudoEstruturado: ConteudoOrientacoesEstruturado;
  assinaturaProfissional?: {
    assinaturaData: string;
    assinanteNome: string;
    cro?: string | null;
    dataHora: string;
  } | null;
  assinadoProfissionalEm?: string | null;
  assinaturaPaciente?: {
    assinaturaData: string;
    assinanteNome: string;
    tipoAssinante: 'paciente' | 'representante_legal';
    representanteParentesco?: string | null;
    dataHora: string;
    canal?: string;
  } | null;
  assinadoPacienteEm?: string | null;
  hashIntegridade?: string | null;
  pdfDisponivel?: boolean;
  visualizadoPacienteEm?: string | null;
  criadoEm?: string;
}

const formatarDataBr = (iso?: string | null): string => {
  if (!iso) return '—';
  const parte = String(iso).slice(0, 10);
  const [y, m, d] = parte.split('-');
  if (y && m && d) return `${d}/${m}/${y}`;
  return iso;
};

const limparTelefoneWhatsapp = (tel?: string | null): string => {
  const digits = String(tel || '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.startsWith('55') ? digits : `55${digits}`;
};

const toDocPdfModel = (doc: DocumentoPublicoOrientacao): OrientacaoPosDocumento => ({
  id: doc.id,
  userId: '',
  pacienteId: '',
  pacienteNome: doc.pacienteNome,
  codigoDocumento: doc.codigoDocumento,
  versao: doc.versao,
  status: doc.status as any,
  dataProcedimento: doc.dataProcedimento,
  dataRetorno: doc.dataRetorno || null,
  profissionalNome: doc.profissionalNome,
  profissionalCro: doc.profissionalCro || null,
  procedimentosRealizados: doc.procedimentosRealizados || [],
  modelosUtilizados: [],
  conteudoEstruturado: doc.conteudoEstruturado,
  clinicaSnapshot: {
    nomeClinica: doc.clinicaSnapshot?.nomeClinica || 'Dra. Rosângela — Duracenski Odontologia',
    logoUrl: doc.clinicaSnapshot?.logoUrl,
    cnpj: doc.clinicaSnapshot?.cnpj,
    telefone: doc.clinicaSnapshot?.telefone,
    endereco: doc.clinicaSnapshot?.endereco,
    email: doc.clinicaSnapshot?.email,
  },
  pacienteSnapshot: {
    nome: doc.pacienteNome,
  },
  revisadoPelaProfissional: true,
  assinaturaProfissional: doc.assinaturaProfissional
    ? { ...doc.assinaturaProfissional, metodo: 'manual' }
    : null,
  assinadoProfissionalEm: doc.assinadoProfissionalEm || null,
  assinaturaPaciente: doc.assinaturaPaciente
    ? {
        ...doc.assinaturaPaciente,
        cienciaDeclarada: true,
        canal: (doc.assinaturaPaciente.canal as any) || 'remoto_link',
      }
    : null,
  assinadoPacienteEm: doc.assinadoPacienteEm || null,
  hashIntegridade: doc.hashIntegridade || null,
  historicoEventos: [],
  criadoEm: doc.criadoEm || new Date().toISOString(),
  atualizadoEm: new Date().toISOString(),
});

const VisualizarOrientacoesPos: React.FC = () => {
  const params = useParams<{ codigo?: string; token?: string; identificador?: string }>();
  const [searchParams] = useSearchParams();

  const codigo = (params.codigo || params.identificador || searchParams.get('codigo') || '').trim();
  const token = (params.token || searchParams.get('token') || '').trim();

  const [loading, setLoading] = useState(true);
  const [erroAcesso, setErroAcesso] = useState<string | null>(null);
  const [documento, setDocumento] = useState<DocumentoPublicoOrientacao | null>(null);

  // Estado de assinatura (checkbox JAMAIS pré-marcado — Seção 7)
  const [tipoAssinante, setTipoAssinante] = useState<'paciente' | 'representante_legal'>('paciente');
  const [assinanteNome, setAssinanteNome] = useState('');
  const [parentesco, setParentesco] = useState('');
  const [documentoNumero, setDocumentoNumero] = useState('');
  const [cienciaDeclarada, setCienciaDeclarada] = useState(false);
  const [enviandoAssinatura, setEnviandoAssinatura] = useState(false);
  const [erroEnvio, setErroEnvio] = useState<string | null>(null);
  const [arquivandoPdf, setArquivandoPdf] = useState(false);
  const [baixandoPdf, setBaixandoPdf] = useState(false);

  // Garante noindex no HTML para motores de busca (Seção 7)
  useEffect(() => {
    document.title = 'Orientações Pós-Procedimento | Dra. Rosângela';
    let metaRobots = document.querySelector('meta[name="robots"]') as HTMLMetaElement | null;
    const criada = !metaRobots;
    if (!metaRobots) {
      metaRobots = document.createElement('meta');
      metaRobots.name = 'robots';
      document.head.appendChild(metaRobots);
    }
    const anterior = metaRobots.content;
    metaRobots.content = 'noindex, nofollow, noarchive';
    return () => {
      if (metaRobots) {
        if (criada) metaRobots.remove();
        else metaRobots.content = anterior;
      }
    };
  }, []);

  const carregarDocumento = useCallback(async () => {
    if (!codigo || !token) {
      setErroAcesso('Link de orientações inválido ou incompleto. Solicite um novo link à clínica.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setErroAcesso(null);
    try {
      const { data, error } = await supabase.functions.invoke('orientacoes-publico', {
        body: { action: 'get', codigo, token },
      });

      if (error || !data?.ok || !data?.documento) {
        setErroAcesso(
          data?.error || 'Link de orientações inválido, expirado ou ainda não liberado pela clínica.'
        );
        setDocumento(null);
        return;
      }

      const doc = data.documento as DocumentoPublicoOrientacao;
      setDocumento(doc);
      setAssinanteNome(doc.pacienteNome || '');
      setCienciaDeclarada(false);
    } catch {
      setErroAcesso('Não foi possível conectar ao servidor no momento. Tente novamente em instantes.');
      setDocumento(null);
    } finally {
      setLoading(false);
    }
  }, [codigo, token]);

  useEffect(() => {
    carregarDocumento();
  }, [carregarDocumento]);

  const arquivarPdfAposAssinatura = async (docAssinado: DocumentoPublicoOrientacao) => {
    setArquivandoPdf(true);
    try {
      const pdfModel = toDocPdfModel(docAssinado);
      const { base64 } = await gerarOrientacoesPosPdf(pdfModel);
      const { data } = await supabase.functions.invoke('orientacoes-publico', {
        body: {
          action: 'archive_pdf',
          codigo,
          token,
          pdfBase64: base64,
        },
      });
      if (data?.ok) {
        setDocumento((prev) => (prev ? { ...prev, pdfDisponivel: true } : prev));
      }
    } catch (err) {
      console.warn('[VisualizarOrientacoesPos] Arquivamento do PDF ficou pendente:', err);
    } finally {
      setArquivandoPdf(false);
    }
  };

  const handleAssinarPaciente = async (sigData: SignatureData) => {
    if (!documento || enviandoAssinatura) return;
    setErroEnvio(null);

    if (!cienciaDeclarada) {
      setErroEnvio('Marque a confirmação de leitura e recebimento das orientações antes de assinar.');
      return;
    }
    if (!assinanteNome.trim() || assinanteNome.trim().length < 3) {
      setErroEnvio('Informe o nome completo de quem está assinando.');
      return;
    }
    if (tipoAssinante === 'representante_legal' && !parentesco.trim()) {
      setErroEnvio('Informe o vínculo/parentesco do representante legal.');
      return;
    }

    setEnviandoAssinatura(true);
    try {
      const { data, error } = await supabase.functions.invoke('orientacoes-publico', {
        body: {
          action: 'sign_patient',
          codigo,
          token,
          cienciaDeclarada: true,
          assinaturaData: sigData.signature,
          assinanteNome: assinanteNome.trim(),
          tipoAssinante,
          representanteParentesco: tipoAssinante === 'representante_legal' ? parentesco.trim() : null,
          documentoNumero: documentoNumero.trim() || null,
        },
      });

      // Jamais exibir sucesso sem confirmação real persistida no servidor (Seção 6)
      if (error || !data?.ok || !data?.documento || data.documento.status !== 'assinaturas_concluidas') {
        const msg =
          data?.error ||
          'Não foi possível confirmar sua assinatura no servidor. Verifique sua conexão e tente novamente.';
        setErroEnvio(msg);
        toast.error(msg);
        return;
      }

      const docAtualizado = data.documento as DocumentoPublicoOrientacao;
      setDocumento(docAtualizado);
      toast.success('Recebimento e assinatura confirmados com sucesso!');

      // Gera e arquiva PDF definitivo no Storage privado da clínica
      await arquivarPdfAposAssinatura(docAtualizado);
    } catch {
      const msg = 'Falha de conexão ao registrar assinatura. Nenhuma assinatura foi perdida; tente novamente.';
      setErroEnvio(msg);
      toast.error(msg);
    } finally {
      setEnviandoAssinatura(false);
    }
  };

  const handleBaixarPdf = async () => {
    if (!documento) return;
    setBaixandoPdf(true);
    try {
      await baixarOrientacoesPosPdf(toDocPdfModel(documento));
      toast.success('PDF das orientações baixado.');
    } catch {
      toast.error('Não foi possível gerar o PDF neste momento.');
    } finally {
      setBaixandoPdf(false);
    }
  };

  const whatsappClinicaUrl = useMemo(() => {
    const tel = limparTelefoneWhatsapp(documento?.clinicaSnapshot?.telefone || '(82) 99740-0221');
    const txt = `Olá! Recebi minhas orientações pós-procedimento (${documento?.codigoDocumento || ''}) e gostaria de esclarecer uma dúvida.`;
    return tel
      ? `https://wa.me/${tel}?text=${encodeURIComponent(txt)}`
      : `https://wa.me/?text=${encodeURIComponent(txt)}`;
  }, [documento]);

  // Tema próprio luminoso e elegante independente do modo escuro administrativo (Seção 7)
  if (loading) {
    return (
      <div className="min-h-screen bg-[#FAF6EE] text-[#2F261C] flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <Loader2 className="h-8 w-8 animate-spin text-[#8C6F3E] mx-auto" />
          <p className="text-sm font-medium text-[#6B5A45]">Carregando suas orientações pós-procedimento...</p>
        </div>
      </div>
    );
  }

  if (erroAcesso || !documento) {
    return (
      <div
        className="min-h-screen bg-[#FAF6EE] text-[#2F261C] flex items-center justify-center p-5"
        data-testid="orientacoes-publico-erro"
      >
        <div className="max-w-md w-full rounded-3xl bg-[#FFFDF9] border border-[#E7DAC3] shadow-sm p-7 text-center space-y-4">
          <img
            src="/logo-dra-rosangela-oficial.png"
            alt="Dra. Rosângela"
            className="h-14 mx-auto object-contain"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).style.display = 'none';
            }}
          />
          <div className="h-12 w-12 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center mx-auto">
            <Lock className="h-6 w-6" />
          </div>
          <h1 className="text-lg font-semibold text-[#2F261C]">Documento indisponível</h1>
          <p className="text-sm text-[#6B5A45] leading-relaxed">
            {erroAcesso || 'Este link não está mais disponível. Entre em contato com a clínica para solicitar um novo acesso.'}
          </p>
        </div>
      </div>
    );
  }

  const c = documento.conteudoEstruturado || ({} as ConteudoOrientacoesEstruturado);
  const concluido = documento.status === 'assinaturas_concluidas';
  const substituido = documento.status === 'substituido';
  const cancelado = documento.status === 'cancelado';
  const rawLogo = documento.clinicaSnapshot?.logoUrl;
  const logoSrc =
    !rawLogo || rawLogo === '/logo-dra-rosangela.png'
      ? '/logo-dra-rosangela-oficial.png'
      : rawLogo;

  const secoesOrganizadas = [
    {
      chave: 'gerais',
      titulo: 'Orientações gerais',
      icone: Sparkles,
      itens: c.orientacoesGerais || [],
      destaque: 'neutro' as const,
    },
    {
      chave: 'alimentacao',
      titulo: 'Cuidados com alimentação',
      icone: Utensils,
      itens: c.cuidadosAlimentacao || [],
      destaque: 'neutro' as const,
    },
    {
      chave: 'higiene',
      titulo: 'Cuidados com higiene bucal',
      icone: HeartPulse,
      itens: c.cuidadosHigiene || [],
      destaque: 'neutro' as const,
    },
    {
      chave: 'restricoes',
      titulo: 'Restrições específicas',
      icone: ShieldAlert,
      itens: c.restricoesEspecificas || [],
      destaque: 'suave' as const,
    },
    {
      chave: 'alerta',
      titulo: 'Sinais de alerta',
      icone: AlertTriangle,
      itens: c.sinaisAlerta || [],
      destaque: 'alerta' as const,
    },
    {
      chave: 'contato',
      titulo: 'Quando entrar em contato com a clínica',
      icone: PhoneCall,
      itens: c.quandoContatarClinica || [],
      destaque: 'neutro' as const,
    },
  ].filter((s) => s.itens.length > 0);

  return (
    <div
      className="min-h-screen bg-[#FAF6EE] text-[#2F261C] py-6 px-4 sm:py-10 sm:px-6"
      data-testid="orientacoes-publico-page"
    >
      <div className="max-w-2xl mx-auto space-y-5">
        {/* Cabeçalho institucional premium */}
        <header className="rounded-3xl bg-[#FFFDF9] border border-[#E7DAC3] shadow-sm p-6 sm:p-8 text-center space-y-3">
          <img
            src={logoSrc}
            alt={documento.clinicaSnapshot?.nomeClinica || 'Dra. Rosângela'}
            className="h-16 sm:h-20 mx-auto object-contain"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).style.display = 'none';
            }}
          />
          <p className="text-xs uppercase tracking-[0.22em] text-[#9A7B47] font-medium">
            Lapidando sorrisos.
          </p>
          <div className="space-y-1.5 pt-1">
            <h1 className="text-xl sm:text-2xl font-serif font-semibold text-[#2F261C] leading-snug">
              Orientações Pós-Procedimento
            </h1>
            <p className="text-sm text-[#6B5A45]">
              Olá, <strong className="text-[#2F261C]">{documento.pacienteSnapshot?.primeiroNome || documento.pacienteNome}</strong>! Preparamos com todo carinho os cuidados para a sua recuperação.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <Badge className="bg-[#F3EAD8] text-[#755A2E] border-[#DFCCA8] font-mono text-xs hover:bg-[#F3EAD8]">
              {documento.codigoDocumento} • v{documento.versao}
            </Badge>
            {concluido && (
              <Badge
                className="bg-emerald-100 text-emerald-800 border-emerald-200 text-xs hover:bg-emerald-100"
                data-testid="badge-publico-assinado"
              >
                <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                Assinaturas concluídas
              </Badge>
            )}
          </div>
        </header>

        {/* Aviso caso documento tenha sido substituído ou cancelado */}
        {(substituido || cancelado) && (
          <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5 text-amber-700" />
            <p>
              {substituido
                ? 'Esta versão foi substituída por uma nova orientação mais recente emitida pela clínica. Entre em contato com a equipe para acessar a versão atualizada.'
                : 'Este documento foi cancelado pela clínica e não está mais ativo para assinatura.'}
            </p>
          </div>
        )}

        {/* Dados do atendimento e procedimentos realizados */}
        <section className="rounded-3xl bg-[#FFFDF9] border border-[#E7DAC3] p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#8C6F3E]">
            <Stethoscope className="h-4 w-4" />
            Resumo do seu atendimento
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <div className="rounded-2xl bg-[#FAF6EE] p-3">
              <p className="text-[11px] text-[#7D6A52]">Paciente</p>
              <p className="font-medium text-[#2F261C]">{documento.pacienteNome}</p>
            </div>
            <div className="rounded-2xl bg-[#FAF6EE] p-3">
              <p className="text-[11px] text-[#7D6A52]">Data do procedimento</p>
              <p className="font-medium text-[#2F261C]">{formatarDataBr(documento.dataProcedimento)}</p>
            </div>
            <div className="rounded-2xl bg-[#FAF6EE] p-3">
              <p className="text-[11px] text-[#7D6A52]">Profissional responsável</p>
              <p className="font-medium text-[#2F261C]">
                {documento.profissionalNome}
                {documento.profissionalCro ? ` • ${documento.profissionalCro}` : ''}
              </p>
            </div>
            <div className="rounded-2xl bg-[#FAF6EE] p-3">
              <p className="text-[11px] text-[#7D6A52]">Retorno orientado</p>
              <p className="font-medium text-[#2F261C] flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5 text-[#8C6F3E]" />
                {documento.dataRetorno ? formatarDataBr(documento.dataRetorno) : 'Conforme orientação da clínica'}
              </p>
            </div>
          </div>

          <div className="rounded-2xl bg-[#FAF6EE] p-3.5 space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#8C6F3E]">
              Procedimento(s) realizado(s)
            </p>
            <div className="flex flex-wrap gap-1.5">
              {(documento.procedimentosRealizados || []).map((p, i) => (
                <span
                  key={p.id || i}
                  className="inline-flex items-center rounded-full bg-white border border-[#E5D7BC] px-3 py-1 text-xs font-medium text-[#2F261C]"
                >
                  {p.nome}
                </span>
              ))}
            </div>
          </div>
        </section>

        {/* Seções de cuidados organizadas */}
        <div className="space-y-4">
          {secoesOrganizadas.map((sec) => {
            const Icon = sec.icone;
            const isAlerta = sec.destaque === 'alerta';
            return (
              <section
                key={sec.chave}
                className={`rounded-3xl border p-5 sm:p-6 space-y-3 ${
                  isAlerta
                    ? 'bg-[#FFF7F3] border-[#F0C8B8]'
                    : 'bg-[#FFFDF9] border-[#E7DAC3]'
                }`}
              >
                <h2
                  className={`text-sm font-semibold uppercase tracking-wide flex items-center gap-2 ${
                    isAlerta ? 'text-[#9F3A22]' : 'text-[#8C6F3E]'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {sec.titulo}
                </h2>
                <ul className="space-y-2.5 text-sm leading-relaxed text-[#3B3023]">
                  {sec.itens.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <span
                        className={`mt-2 h-1.5 w-1.5 rounded-full shrink-0 ${
                          isAlerta ? 'bg-[#C44D30]' : 'bg-[#B08D57]'
                        }`}
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}

          {(c.topicosPersonalizados || [])
            .filter((t) => t.titulo?.trim() && t.itens?.length > 0)
            .map((t) => (
              <section
                key={t.id}
                className="rounded-3xl bg-[#FFFDF9] border border-[#E7DAC3] p-5 sm:p-6 space-y-3"
              >
                <h2 className="text-sm font-semibold uppercase tracking-wide text-[#8C6F3E] flex items-center gap-2">
                  <ClipboardCheck className="h-4 w-4 shrink-0" />
                  {t.titulo}
                </h2>
                <ul className="space-y-2.5 text-sm leading-relaxed text-[#3B3023]">
                  {t.itens.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <span className="mt-2 h-1.5 w-1.5 rounded-full bg-[#B08D57] shrink-0" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}

          {c.observacoesProfissional?.trim() && (
            <section className="rounded-3xl bg-[#FFFDF9] border border-[#E7DAC3] p-5 sm:p-6 space-y-2">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-[#8C6F3E]">
                Observações da profissional
              </h2>
              <p className="text-sm leading-relaxed text-[#3B3023] whitespace-pre-wrap">
                {c.observacoesProfissional}
              </p>
            </section>
          )}
        </div>

        {/* Botão de contato rápido ANTES da assinatura para esclarecer dúvidas (Seção 7) */}
        <section className="rounded-3xl bg-[#F5EFE2] border border-[#E5D7BC] p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="space-y-0.5">
            <p className="text-sm font-semibold text-[#2F261C]">Ficou com alguma dúvida antes de assinar?</p>
            <p className="text-xs text-[#6B5A45]">
              Nossa equipe está à disposição para esclarecer qualquer orientação sobre sua recuperação.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            className="bg-white border-[#D6C29C] text-[#2F261C] hover:bg-[#FAF6EE] shrink-0 min-h-[44px]"
            onClick={() => window.open(whatsappClinicaUrl, '_blank', 'noopener,noreferrer')}
            data-testid="btn-contato-clinica-orientacoes"
          >
            <MessageCircle className="h-4 w-4 mr-2 text-emerald-700" />
            Esclarecer dúvidas
          </Button>
        </section>

        {/* Bloco de Termo de Ciência e Assinatura Digital */}
        <section
          className="rounded-3xl bg-[#FFFDF9] border border-[#DFCCA8] shadow-sm p-5 sm:p-7 space-y-5"
          data-testid="secao-assinatura-orientacoes"
        >
          <div className="space-y-1">
            <h2 className="text-base sm:text-lg font-serif font-semibold text-[#2F261C]">
              Termo de Ciência e Recebimento das Orientações Pós-Procedimento
            </h2>
            <p className="text-xs text-[#6B5A45] leading-relaxed">
              {DECLARACAO_CIENCIA_ORIENTACOES_OFICIAL}
            </p>
          </div>

          {/* Assinatura da profissional sempre visível */}
          {documento.assinaturaProfissional?.assinaturaData && (
            <div className="rounded-2xl bg-[#FAF6EE] border border-[#EADFCB] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-[11px] uppercase tracking-wider text-[#8C6F3E] font-semibold">
                  Assinatura da profissional responsável
                </p>
                <p className="text-sm font-medium text-[#2F261C]">
                  {documento.assinaturaProfissional.assinanteNome}
                </p>
                <p className="text-xs text-[#6B5A45]">
                  {documento.assinaturaProfissional.cro || documento.profissionalCro || ''}
                  {documento.assinadoProfissionalEm
                    ? ` • Emitido em ${new Date(documento.assinadoProfissionalEm).toLocaleString('pt-BR')}`
                    : ''}
                </p>
              </div>
              <img
                src={documento.assinaturaProfissional.assinaturaData}
                alt="Assinatura da profissional"
                className="h-14 max-w-[180px] object-contain bg-white rounded-xl border border-[#EADFCB] p-1.5"
              />
            </div>
          )}

          {/* Estado 1: Aguardando assinatura do paciente */}
          {!concluido && !substituido && !cancelado && (
            <div className="space-y-4 pt-2 border-t border-[#EADFCB]">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-[#5C4B36]">Quem está assinando?</Label>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant={tipoAssinante === 'paciente' ? 'default' : 'outline'}
                    className={
                      tipoAssinante === 'paciente'
                        ? 'bg-[#8C6F3E] hover:bg-[#755A2E] text-white min-h-[44px]'
                        : 'bg-white border-[#DFCCA8] text-[#2F261C] min-h-[44px]'
                    }
                    onClick={() => {
                      setTipoAssinante('paciente');
                      setAssinanteNome(documento.pacienteNome || '');
                    }}
                    data-testid="btn-tipo-assinante-paciente"
                  >
                    Paciente
                  </Button>
                  <Button
                    type="button"
                    variant={tipoAssinante === 'representante_legal' ? 'default' : 'outline'}
                    className={
                      tipoAssinante === 'representante_legal'
                        ? 'bg-[#8C6F3E] hover:bg-[#755A2E] text-white min-h-[44px]'
                        : 'bg-white border-[#DFCCA8] text-[#2F261C] min-h-[44px]'
                    }
                    onClick={() => {
                      setTipoAssinante('representante_legal');
                      setAssinanteNome('');
                    }}
                    data-testid="btn-tipo-assinante-representante"
                  >
                    Representante legal
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="publico-assinante-nome" className="text-xs text-[#5C4B36]">
                    Nome completo *
                  </Label>
                  <Input
                    id="publico-assinante-nome"
                    value={assinanteNome}
                    onChange={(e) => setAssinanteNome(e.target.value)}
                    placeholder="Seu nome completo"
                    className="bg-white border-[#DFCCA8] text-[#2F261C] min-h-[44px]"
                    data-testid="input-publico-assinante-nome"
                  />
                </div>
                {tipoAssinante === 'representante_legal' ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="publico-parentesco" className="text-xs text-[#5C4B36]">
                      Vínculo / parentesco com o paciente *
                    </Label>
                    <Input
                      id="publico-parentesco"
                      value={parentesco}
                      onChange={(e) => setParentesco(e.target.value)}
                      placeholder="Ex.: Mãe, Pai, Cônjuge, Responsável"
                      className="bg-white border-[#DFCCA8] text-[#2F261C] min-h-[44px]"
                      data-testid="input-publico-parentesco"
                    />
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <Label htmlFor="publico-doc-numero" className="text-xs text-[#5C4B36]">
                      CPF ou RG (opcional)
                    </Label>
                    <Input
                      id="publico-doc-numero"
                      value={documentoNumero}
                      onChange={(e) => setDocumentoNumero(e.target.value)}
                      placeholder="Opcional"
                      className="bg-white border-[#DFCCA8] text-[#2F261C] min-h-[44px]"
                    />
                  </div>
                )}
              </div>

              {/* Checkbox OBRIGATORIAMENTE desmarcado por padrão (Seção 7) */}
              <label
                className="flex items-start gap-3 rounded-2xl border border-[#DFCCA8] bg-[#FAF6EE] p-4 cursor-pointer"
                data-testid="label-publico-ciencia"
              >
                <Checkbox
                  checked={cienciaDeclarada}
                  onCheckedChange={(v) => setCienciaDeclarada(Boolean(v))}
                  className="mt-0.5 border-[#8C6F3E] data-[state=checked]:bg-[#8C6F3E]"
                  data-testid="checkbox-publico-ciencia"
                />
                <span className="text-xs sm:text-sm text-[#2F261C] leading-relaxed">
                  Confirmo que li e recebi as orientações pós-procedimento acima e tive a oportunidade de esclarecer minhas dúvidas com a clínica.
                </span>
              </label>

              {erroEnvio && (
                <div
                  className="rounded-2xl border border-rose-300 bg-rose-50 p-3.5 text-xs text-rose-900 flex items-start gap-2"
                  data-testid="erro-envio-assinatura-orientacoes"
                >
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
                  <span>{erroEnvio}</span>
                </div>
              )}

              {cienciaDeclarada ? (
                <div className="rounded-2xl border border-[#EADFCB] bg-white p-2 sm:p-4">
                  <DigitalSignature
                    title="Assine no quadro abaixo para confirmar o recebimento"
                    signerName={assinanteNome || documento.pacienteNome}
                    signerRole="paciente"
                    documentType="orientacao"
                    onSignatureComplete={handleAssinarPaciente}
                  />
                  {enviandoAssinatura && (
                    <div className="flex items-center justify-center gap-2 py-3 text-xs text-[#755A2E]">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Confirmando sua assinatura com segurança...
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-2xl border border-dashed border-[#DFCCA8] bg-[#FAF6EE]/60 p-4 text-center text-xs text-[#7D6A52]">
                  Marque a confirmação de ciência acima para liberar o campo de assinatura digital.
                </div>
              )}
            </div>
          )}

          {/* Estado 2: Assinaturas concluídas */}
          {concluido && (
            <div
              className="space-y-4 pt-2 border-t border-[#EADFCB]"
              data-testid="bloco-publico-concluido"
            >
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 sm:p-5 space-y-3">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="h-6 w-6 text-emerald-700 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <h3 className="text-sm sm:text-base font-semibold text-emerald-950">
                      Recebimento e ciência confirmados com sucesso!
                    </h3>
                    <p className="text-xs text-emerald-900/90 leading-relaxed">
                      Assinado por <strong>{documento.assinaturaPaciente?.assinanteNome}</strong>
                      {documento.assinaturaPaciente?.tipoAssinante === 'representante_legal'
                        ? ` (Representante legal — ${documento.assinaturaPaciente?.representanteParentesco || 'Responsável'})`
                        : ' (Paciente)'}
                      {documento.assinadoPacienteEm
                        ? ` em ${new Date(documento.assinadoPacienteEm).toLocaleString('pt-BR')}`
                        : ''}
                      .
                    </p>
                  </div>
                </div>

                {documento.assinaturaPaciente?.assinaturaData && (
                  <img
                    src={documento.assinaturaPaciente.assinaturaData}
                    alt="Assinatura do paciente"
                    className="h-14 max-w-[200px] object-contain bg-white rounded-xl border border-emerald-200 p-1.5"
                  />
                )}
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <Button
                  type="button"
                  className="bg-[#8C6F3E] hover:bg-[#755A2E] text-white min-h-[46px] flex-1"
                  onClick={handleBaixarPdf}
                  disabled={baixandoPdf}
                  data-testid="btn-publico-baixar-pdf"
                >
                  {baixandoPdf ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <Download className="h-4 w-4 mr-2" />
                  )}
                  Baixar PDF das orientações assinadas
                </Button>
                {arquivandoPdf && (
                  <span className="text-xs text-[#7D6A52] flex items-center justify-center gap-1.5">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Arquivando cópia...
                  </span>
                )}
              </div>

              {documento.hashIntegridade && (
                <p className="text-[11px] font-mono text-[#8A7760] break-all flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                  Integridade SHA-256: {documento.hashIntegridade}
                </p>
              )}
            </div>
          )}
        </section>

        {/* Rodapé institucional discreto */}
        <footer className="text-center text-xs text-[#8A7760] py-3 space-y-1">
          <p className="font-medium text-[#6B5A45]">
            {documento.clinicaSnapshot?.nomeClinica || 'Dra. Rosângela — Duracenski Odontologia'}
          </p>
          {documento.clinicaSnapshot?.endereco && <p>{documento.clinicaSnapshot.endereco}</p>}
          {documento.clinicaSnapshot?.telefone && <p>Contato: {documento.clinicaSnapshot.telefone}</p>}
        </footer>
      </div>
    </div>
  );
};

export default VisualizarOrientacoesPos;
