import React, { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { FileText, Plus, Trash2, PenTool, Printer, MessageCircle, ShieldCheck, ExternalLink, FileSignature, Link as LinkIcon, Copy, Download, Search, Loader2, ClipboardCheck, BookOpen } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import OrientacaoPosModal from '@/components/orientacoes/OrientacaoPosModal';
import CentralDocumentoClinicoModal from '@/components/documentos-clinicos/CentralDocumentoClinicoModal';
import { useDocumentosClinicos, DocumentoClinico, DocumentoClinicoItem, DocumentoClinicoTipo } from '@/hooks/useDocumentosClinicos';
import { useConfiguracoes } from '@/hooks/useConfiguracoes';
import { useDentistas } from '@/hooks/useDentistas';
import { useMedicamentos } from '@/hooks/useMedicamentos';
import { useSignatures } from '@/hooks/useSignatures';
import SignatureModal from '@/components/signature/SignatureModal';
import { gerarDocumentoClinicoPdf } from '@/utils/documentoClinicoPdf';
import { openWhatsApp } from '@/lib/whatsapp';
import { toast } from 'sonner';
import ContratoModal from '@/components/contratos/ContratoModal';
import { slugifyNome } from '@/utils/anamneseEngine';
import { gerarLinkAssinaturaContrato, emitirContratoPersistido } from '@/utils/contratoEngine';
import { copiarTextoParaClipboard } from '@/utils/clipboardHelper';
import { CATALOGO_INICIAL_MODELOS_CLINICOS } from '@/utils/centralDocumentosClinicosEngine';

interface Props {
  patient: any;
}

const PatientDocumentosClinicos = ({ patient }: Props) => {
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchInput), 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  const {
    documentos,
    isFetching,
    totalCount,
    loadedCount,
    hasMore,
    loadMore,
    carregarTodos,
    salvarDocumento,
    registrarAssinatura,
    registrarCfo,
    deleteDocumento,
  } = useDocumentosClinicos(patient?.id, { searchTerm: debouncedSearch });
  const { configuracoes } = useConfiguracoes();
  const { dentistas } = useDentistas();
  const { medicamentos } = useMedicamentos();
  const { saveSignature } = useSignatures();

  const [open, setOpen] = useState(false);
  const [tipo, setTipo] = useState<DocumentoClinicoTipo>('prescricao');
  const [titulo, setTitulo] = useState('');
  const [conteudo, setConteudo] = useState('');
  const [dentista, setDentista] = useState('');
  const [dias, setDias] = useState('');
  const [cid, setCid] = useState('');
  const [itens, setItens] = useState<DocumentoClinicoItem[]>([{ nome: '', quantidade: '', posologia: '' }]);
  const [assinandoDoc, setAssinandoDoc] = useState<DocumentoClinico | null>(null);
  const [cfoDoc, setCfoDoc] = useState<DocumentoClinico | null>(null);
  const [cfoLink, setCfoLink] = useState('');
  const [cfoCodigo, setCfoCodigo] = useState('');
  const [contratoModalOpen, setContratoModalOpen] = useState(false);
  const [orientacaoModalOpen, setOrientacaoModalOpen] = useState(false);
  const [centralClinicaOpen, setCentralClinicaOpen] = useState(false);

  const aplicarMedicamento = (id: string) => {
    const m = medicamentos.find((x) => x.id === id);
    if (!m) return;
    const nome = [m.nome, m.dosagem].filter(Boolean).join(' ');
    const posologia = [m.posologia, m.periodo].filter(Boolean).join(' — ');
    const novo = {
      nome,
      quantidade: m.quantidade || m.apresentacao || '',
      posologia,
    };
    setItens((prev) => {
      const vazio = prev.findIndex((i) => !i.nome.trim());
      if (vazio >= 0) return prev.map((it, i) => (i === vazio ? novo : it));
      return [...prev, novo];
    });
  };

  const resetForm = () => {
    setTipo('prescricao');
    setTitulo('');
    setConteudo('');
    setDentista('');
    setDias('');
    setCid('');
    setItens([{ nome: '', quantidade: '', posologia: '' }]);
  };

  const handleSalvar = async (e: React.FormEvent) => {
    e.preventDefault();
    await salvarDocumento({
      pacienteId: patient.id,
      pacienteNome: patient.nome,
      tipo,
      titulo: titulo || (tipo === 'atestado' ? 'Atestado odontológico' : 'Prescrição odontológica'),
      conteudo,
      itens: tipo === 'prescricao' ? itens.filter((i) => i.nome.trim()) : [],
      diasAfastamento: dias ? Number(dias) : null,
      cid: cid || null,
      dentista: dentista || null,
    });
    resetForm();
    setOpen(false);
  };

  const clinica = {
    nomeClinica: configuracoes.nomeClinica,
    logoUrl: configuracoes.logoUrl,
    cnpj: configuracoes.cnpj,
    endereco: configuracoes.endereco,
    telefone: configuracoes.telefone,
    email: configuracoes.email,
  };

  const handleAssinatura = async (doc: DocumentoClinico, data: any) => {
    const saved = await saveSignature(
      { ...data, documentType: doc.tipo },
      doc.id,
      patient.id
    );
    await registrarAssinatura(doc.id, {
      assinaturaData: data.signature,
      assinanteNome: data.signerName,
      assinaturaId: saved?.id || null,
    });
    setAssinandoDoc(null);
  };

  const handleWhatsApp = async (doc: DocumentoClinico) => {
    let tel = patient?.telefone?.trim() || '';
    if (!tel) {
      const inputTel = window.prompt('Informe o número de WhatsApp do paciente com DDD (ex: 82999998888):', '');
      if (!inputTel) {
        toast.info('Envio cancelado: telefone não informado.');
        return;
      }
      tel = inputTel.trim();
    }

    let snap: any = doc.itens && !Array.isArray(doc.itens) ? doc.itens : null;
    if (!snap) {
      snap = {
        contratoId: doc.id,
        pacienteId: doc.paciente_id || patient?.id,
        pacienteNome: doc.paciente_nome || patient?.nome || 'Paciente',
        paciente: {
          nome: doc.paciente_nome || patient?.nome || 'Paciente',
          cpf: patient?.cpf || '',
          telefone: patient?.telefone || '',
        },
        clinica: {
          nome: configuracoes?.nomeClinica || 'Clínica Odontológica',
          dentistaResponsavel: doc.dentista || 'Cirurgião-Dentista',
        },
        orcamento: {
          numeroIdentificador: (doc.id || '').slice(0, 8),
          titulo: doc.titulo,
          itens: [],
        },
        financeiro: {
          total: 0,
          formaPagamento: 'Conforme plano acordado',
        },
        conteudoHtmlPersonalizado: doc.conteudo,
      };
    }
    const resEmissao = await emitirContratoPersistido(snap, doc.id);
    const linkAssinatura = resEmissao.link;

    // Baixa o PDF do documento no computador para facilitar o anexo
    try {
      await gerarDocumentoClinicoPdf(doc, configuracoes);
    } catch (_) { }

    let msg = '';
    if (doc.tipo === 'contrato') {
      msg =
        `Olá, ${patient.nome}! Tudo bem?\n\n` +
        `Aqui está o seu *${doc.titulo}* emitido por *${configuracoes.nomeClinica || 'nossa clínica'}*.\n\n` +
        `✍️ *LINK PARA VISUALIZAR E ASSINAR O CONTRATO ONLINE:*\n` +
        `Acesse o link abaixo pelo seu celular para conferir os termos e assinar online agora:\n` +
        `👉 ${linkAssinatura}\n\n` +
        `Após assinar, você também poderá baixar a sua via oficial em PDF diretamente pela página.\n` +
        `Qualquer dúvida, nossa equipe está à sua inteira disposição!`;
    } else {
      msg = `Olá ${patient.nome}! Seu documento "${doc.titulo}" foi emitido${doc.assinadoEm ? ' e assinado digitalmente' : ''
        } por ${configuracoes.nomeClinica || 'nossa clínica'}.\n\n` +
        `👉 Para acessar seu documento online: ${linkAssinatura}`;
    }

    openWhatsApp(patient.telefone, msg);
    toast.info('Abrindo WhatsApp Web com o link!', {
      description: 'O PDF do documento também foi baixado caso deseje anexá-lo na conversa.',
    });
  };

  const textoCfo = (doc: DocumentoClinico) => {
    const linhas = [
      `Paciente: ${doc.pacienteNome || patient?.nome || ''}`,
      doc.dentista ? `Dentista: ${doc.dentista}` : '',
      '',
      doc.tipo === 'prescricao'
        ? doc.itens
          .map(
            (i) =>
              `${i.nome}${i.quantidade ? ` — ${i.quantidade}` : ''}${i.posologia ? ` — ${i.posologia}` : ''}`
          )
          .join('\n')
        : `${doc.diasAfastamento ? `${doc.diasAfastamento} dia(s) de afastamento` : ''}${doc.cid ? ` — CID ${doc.cid}` : ''
        }`,
      doc.conteudo ? `\n${doc.conteudo}` : '',
    ];
    return linhas.filter(Boolean).join('\n');
  };

  const abrirCfo = async (doc: DocumentoClinico) => {
    try {
      await navigator.clipboard.writeText(textoCfo(doc));
      toast.success('Conteúdo copiado. Cole no portal do CFO.');
    } catch {
      toast.info('Abra o portal do CFO e preencha a prescrição.');
    }
    window.open('https://prescricao.cfo.org.br/index', '_blank', 'noopener,noreferrer');
    setCfoDoc(doc);
    setCfoLink(doc.cfoLinkValidacao || '');
    setCfoCodigo(doc.cfoCodigoValidacao || '');
  };

  const salvarCfo = async () => {
    if (!cfoDoc) return;
    await registrarCfo(cfoDoc.id, { link: cfoLink.trim(), codigo: cfoCodigo.trim() });
    setCfoDoc(null);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h3 className="text-lg font-semibold flex items-center gap-2">
          <FileText className="h-5 w-5" /> Documentos clínicos e contratos
          {totalCount > 0 && (
            <Badge variant="secondary" className="text-xs font-normal">
              {totalCount} {totalCount === 1 ? 'documento' : 'documentos'}
            </Badge>
          )}
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={() => setCentralClinicaOpen(true)} data-testid="btn-central-clinica-menu-documentos">
            <BookOpen className="h-4 w-4 mr-2 text-amber-600" /> Central Clínica ({CATALOGO_INICIAL_MODELOS_CLINICOS.length} modelos)
          </Button>
          <Button variant="outline" onClick={() => setOrientacaoModalOpen(true)} data-testid="btn-orientacoes-menu-documentos">
            <ClipboardCheck className="h-4 w-4 mr-2 text-amber-600" /> Orientações Pós-Proc.
          </Button>
          <Button variant="outline" onClick={() => setContratoModalOpen(true)}>
            <FileSignature className="h-4 w-4 mr-2 text-primary" /> Gerar Contrato
          </Button>
          <Button onClick={() => setOpen(true)}>
            <Plus className="h-4 w-4 mr-2" /> Novo documento
          </Button>
        </div>
      </div>

      {(totalCount > 5 || searchInput) && (
        <div className="relative">
          <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Buscar documento clínico ou contrato por título ou identificador..."
            className="pl-9"
          />
        </div>
      )}

      {!documentos.length && (
        <Card>
          <CardContent className="py-8 text-center text-sm text-muted-foreground">
            {searchInput
              ? `Nenhum documento encontrado para "${searchInput}".`
              : 'Nenhum documento emitido para este paciente.'}
          </CardContent>
        </Card>
      )}

      <div className="grid gap-3">
        {documentos.map((doc) => (
          <Card key={doc.id}>
            <CardHeader className="pb-2">
              <CardTitle className="text-base flex items-center justify-between gap-2 flex-wrap">
                <span className="flex items-center gap-2">
                  {doc.titulo}
                  <Badge variant="outline">
                    {doc.tipo === 'atestado'
                      ? 'Atestado'
                      : doc.tipo === 'contrato'
                        ? 'Contrato'
                        : (doc.tipo as string) === 'orientacao_pos_procedimento'
                          ? 'Orientações Pós-Proc.'
                          : (doc.tipo as string) === 'documento_clinico_central'
                            ? 'Central Clínica V4.4'
                            : 'Prescrição'}
                  </Badge>
                  {doc.tipo === 'contrato' && (doc.versao || 1) > 1 && (
                    <Badge variant="outline">Versão {doc.versao} (vigente)</Badge>
                  )}
                  {doc.tipo === 'contrato' && doc.assinadoEm && !(doc.itens as any)?.isFormalizadoTotal ? (
                    <Badge className="bg-amber-500 hover:bg-amber-500">Aguardando assinatura da profissional</Badge>
                  ) : doc.tipo === 'contrato' && doc.assinadoEm ? (
                    <Badge className="bg-green-600 hover:bg-green-600">Assinaturas realizadas</Badge>
                  ) : doc.assinadoEm ? (
                    <Badge className="bg-green-600 hover:bg-green-600">Assinado</Badge>
                  ) : (
                    <Badge variant="secondary">Sem assinatura</Badge>
                  )}
                  {doc.cfoEmitidoEm && (
                    <Badge variant="outline" className="border-primary text-primary">CFO</Badge>
                  )}
                </span>
                <span className="text-xs font-normal text-muted-foreground">
                  {doc.criadoEm.toLocaleDateString('pt-BR')}
                </span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {doc.tipo === 'prescricao' && !!doc.itens.length && (
                <ul className="text-sm text-muted-foreground list-disc pl-5">
                  {doc.itens.map((i, idx) => (
                    <li key={idx}>
                      {i.nome} {i.quantidade ? `— ${i.quantidade}` : ''} {i.posologia ? `— ${i.posologia}` : ''}
                    </li>
                  ))}
                </ul>
              )}
              {doc.tipo === 'atestado' && (
                <p className="text-sm text-muted-foreground">
                  {doc.diasAfastamento ? `${doc.diasAfastamento} dia(s) de afastamento` : 'Sem afastamento'}
                  {doc.cid ? ` • CID ${doc.cid}` : ''}
                </p>
              )}
              {doc.tipo === 'contrato' && (
                <div className="text-sm text-muted-foreground bg-muted/40 p-2.5 rounded border border-border/60">
                  <p className="font-medium text-foreground">Contrato de Prestação de Serviços Odontológicos</p>
                  <p className="text-xs">Documento jurídico emitido com termos e valores arquivados imutavelmente.</p>
                  {!!doc.versoesAnteriores?.length && (
                    <details className="mt-2 text-xs">
                      <summary className="cursor-pointer text-foreground">
                        Histórico: {doc.versoesAnteriores.length} versão(ões) anterior(es) preservada(s)
                      </summary>
                      <ul className="mt-1 space-y-1 pl-4 list-disc">
                        {doc.versoesAnteriores.map((v) => (
                          <li key={v.id}>
                            Versão {v.versao || 1} — emitida em {v.criadoEm.toLocaleDateString('pt-BR')} —{' '}
                            {v.assinadoEm ? 'assinada pelo paciente' : 'sem assinatura do paciente'} (substituída, imutável)
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </div>
              )}
              {((doc.tipo as string) === 'orientacao_pos_procedimento' ||
                (doc.tipo as string) === 'documento_clinico_central') && (
                  <div className="text-sm text-muted-foreground bg-amber-50/60 dark:bg-amber-950/20 p-2.5 rounded border border-amber-500/30">
                    <p className="font-medium text-foreground">
                      {(doc.tipo as string) === 'documento_clinico_central'
                        ? 'Documento Formalizado na Central Clínica (V4.4.0)'
                        : 'Termo de Ciência e Recebimento das Orientações Pós-Procedimento'}
                    </p>
                    <p className="text-xs">
                      Documento arquivado imutavelmente com guarda mínima de 20 anos (Lei 13.787/2018).
                    </p>
                  </div>
                )}
              <div className="flex flex-wrap gap-2">
                {((doc.tipo as string) === 'orientacao_pos_procedimento' ||
                  (doc.tipo as string) === 'documento_clinico_central') ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={async () => {
                      const pdfPath = (doc.itens as any)?.pdfPath;
                      if (!pdfPath) {
                        toast.error('Arquivo PDF não localizado.');
                        return;
                      }
                      const { data, error } = await supabase.storage
                        .from('documentos-pacientes')
                        .createSignedUrl(pdfPath, 120);
                      if (error || !data?.signedUrl) {
                        toast.error('Não foi possível abrir o PDF arquivado.');
                        return;
                      }
                      window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
                    }}
                  >
                    <Download className="h-4 w-4 mr-2" /> Abrir PDF Assinado
                  </Button>
                ) : (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        const isContratoFormalizado = Boolean(
                          doc.tipo === 'contrato' &&
                          (doc.assinadoEm || (doc.itens as any)?.assinaturaPaciente || doc.status === 'formalizado' || doc.status === 'assinado')
                        );
                        const t = toast.loading(isContratoFormalizado ? 'Localizando PDF oficial assinado...' : 'Gerando PDF...');
                        const ok = await gerarDocumentoClinicoPdf(doc, clinica);
                        toast.dismiss(t);
                        if (ok) toast.success(isContratoFormalizado ? 'PDF oficial assinado baixado com sucesso!' : 'PDF baixado');
                        else toast.error('Não foi possível obter o PDF do documento');
                      }}
                    >
                      <Printer className="h-4 w-4 mr-2" /> PDF
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setAssinandoDoc(doc)}>
                      <PenTool className="h-4 w-4 mr-2" /> {doc.assinadoEm ? 'Reassinar' : 'Assinar'}
                    </Button>
                    {doc.tipo !== 'contrato' && (
                      <Button size="sm" variant="outline" onClick={() => abrirCfo(doc)}>
                        <ShieldCheck className="h-4 w-4 mr-2" /> Emitir no CFO
                      </Button>
                    )}
                  </>
                )}
                {doc.cfoLinkValidacao && (
                  <Button size="sm" variant="ghost" asChild>
                    <a href={doc.cfoLinkValidacao} target="_blank" rel="noopener noreferrer">
                      <ExternalLink className="h-4 w-4 mr-2" /> Validar
                    </a>
                  </Button>
                )}
                {(doc.tipo as string) !== 'orientacao_pos_procedimento' &&
                  (doc.tipo as string) !== 'documento_clinico_central' && (
                    <Button size="sm" variant="outline" onClick={() => handleWhatsApp(doc)}>
                      <MessageCircle className="h-4 w-4 mr-2" /> WhatsApp
                    </Button>
                  )}
                {doc.tipo === 'contrato' && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-blue-600 hover:text-blue-700 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/40"
                    onClick={async () => {
                      let snap: any = doc.itens && !Array.isArray(doc.itens) ? doc.itens : null;
                      if (!snap) {
                        snap = {
                          contratoId: doc.id,
                          pacienteId: doc.paciente_id || patient?.id,
                          pacienteNome: doc.paciente_nome || patient?.nome || 'Paciente',
                          paciente: {
                            nome: doc.paciente_nome || patient?.nome || 'Paciente',
                            cpf: patient?.cpf || '',
                            telefone: patient?.telefone || '',
                          },
                          clinica: {
                            nome: configuracoes?.nomeClinica || 'Clínica Odontológica',
                            dentistaResponsavel: doc.dentista || 'Cirurgião-Dentista',
                          },
                          orcamento: {
                            numeroIdentificador: (doc.id || '').slice(0, 8),
                            titulo: doc.titulo,
                            itens: [],
                          },
                          financeiro: {
                            total: 0,
                            formaPagamento: 'Conforme plano acordado',
                          },
                          conteudoHtmlPersonalizado: doc.conteudo,
                        };
                      }
                      const link = gerarLinkAssinaturaContrato(snap, doc.id);
                      const copiou = await copiarTextoParaClipboard(link);
                      if (copiou) {
                        toast.success('Link de assinatura copiado com sucesso!', {
                          description: 'Envie o link para o paciente assinar pelo celular.',
                        });
                      } else {
                        toast.error('Não foi possível copiar o link.');
                      }
                    }}
                    title="Copiar link de assinatura para o paciente"
                  >
                    <LinkIcon className="h-4 w-4 mr-2" /> Copiar Link
                  </Button>
                )}
                {(doc.tipo as string) !== 'orientacao_pos_procedimento' &&
                  (doc.tipo as string) !== 'documento_clinico_central' && (
                    <Button size="sm" variant="ghost" onClick={() => deleteDocumento(doc.id)}>
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  )}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {hasMore && (
        <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
          <Button variant="outline" size="sm" disabled={isFetching} onClick={loadMore}>
            {isFetching && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            Carregar mais documentos ({loadedCount} de {totalCount})
          </Button>
          <Button variant="ghost" size="sm" disabled={isFetching} onClick={carregarTodos}>
            Carregar todos ({totalCount})
          </Button>
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Novo documento clínico</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSalvar} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label>Tipo</Label>
                <Select value={tipo} onValueChange={(v) => setTipo(v as DocumentoClinicoTipo)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="prescricao">Prescrição</SelectItem>
                    <SelectItem value="atestado">Atestado</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Dentista</Label>
                <Select value={dentista} onValueChange={setDentista}>
                  <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                  <SelectContent>
                    {dentistas.filter((d) => d.ativo).map((d) => (
                      <SelectItem key={d.id} value={d.nome}>{d.nome}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div>
              <Label>Título</Label>
              <Input value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder={tipo === 'atestado' ? 'Atestado odontológico' : 'Prescrição odontológica'} />
            </div>

            {tipo === 'prescricao' ? (
              <div className="space-y-2">
                <Label>Medicamentos</Label>
                {!!medicamentos.filter((m) => m.ativo).length && (
                  <Select value="" onValueChange={aplicarMedicamento}>
                    <SelectTrigger>
                      <SelectValue placeholder="Usar medicamento pré-cadastrado" />
                    </SelectTrigger>
                    <SelectContent>
                      {medicamentos.filter((m) => m.ativo).map((m) => (
                        <SelectItem key={m.id} value={m.id}>
                          {m.nome}{m.dosagem ? ` — ${m.dosagem}` : ''}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
                {itens.map((item, idx) => (
                  <div key={idx} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <Input
                      placeholder="Medicamento"
                      value={item.nome}
                      onChange={(e) => setItens((prev) => prev.map((it, i) => (i === idx ? { ...it, nome: e.target.value } : it)))}
                    />
                    <Input
                      placeholder="Qtd."
                      value={item.quantidade || ''}
                      onChange={(e) => setItens((prev) => prev.map((it, i) => (i === idx ? { ...it, quantidade: e.target.value } : it)))}
                    />
                    <Input
                      placeholder="Posologia"
                      value={item.posologia || ''}
                      onChange={(e) => setItens((prev) => prev.map((it, i) => (i === idx ? { ...it, posologia: e.target.value } : it)))}
                    />
                  </div>
                ))}
                <Button type="button" variant="outline" size="sm" onClick={() => setItens((p) => [...p, { nome: '', quantidade: '', posologia: '' }])}>
                  <Plus className="h-4 w-4 mr-2" /> Adicionar item
                </Button>
              </div>

            ) : (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Dias de afastamento</Label>
                  <Input type="number" min={0} value={dias} onChange={(e) => setDias(e.target.value)} />
                </div>
                <div>
                  <Label>CID (opcional)</Label>
                  <Input value={cid} onChange={(e) => setCid(e.target.value)} />
                </div>
              </div>
            )}

            <div>
              <Label>Observações</Label>
              <Textarea rows={3} value={conteudo} onChange={(e) => setConteudo(e.target.value)} />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancelar</Button>
              <Button type="submit">Salvar</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!cfoDoc} onOpenChange={(v) => !v && setCfoDoc(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Prescrição Eletrônica CFO</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">
              O conteúdo do documento foi copiado. No portal do CFO, faça login com seu certificado
              digital, cole a prescrição e assine. Depois volte aqui e guarde o link/código de validação
              (QR Code) para ficar arquivado na ficha do paciente.
            </p>
            <div>
              <Label>Link de validação</Label>
              <Input
                value={cfoLink}
                onChange={(e) => setCfoLink(e.target.value)}
                placeholder="https://prescricao.cfo.org.br/validar/..."
              />
            </div>
            <div>
              <Label>Código de validação</Label>
              <Input value={cfoCodigo} onChange={(e) => setCfoCodigo(e.target.value)} placeholder="Código do QR Code" />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="outline" onClick={() => setCfoDoc(null)}>Fechar</Button>
              <Button onClick={salvarCfo}>Salvar</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {assinandoDoc && (
        <SignatureModal
          isOpen={!!assinandoDoc}
          onClose={() => setAssinandoDoc(null)}
          signerName={assinandoDoc.dentista || configuracoes.nomeClinica || 'Responsável'}
          signerRole="dentista"
          documentType={assinandoDoc.tipo}
          description="A assinatura é armazenada com segurança na nuvem e aplicada ao PDF do documento."
          onSignatureComplete={(data) => handleAssinatura(assinandoDoc, data)}
        />
      )}

      {contratoModalOpen && (
        <ContratoModal
          isOpen={contratoModalOpen}
          onClose={() => setContratoModalOpen(false)}
          patient={patient}
        />
      )}

      {orientacaoModalOpen && (
        <OrientacaoPosModal
          open={orientacaoModalOpen}
          onOpenChange={setOrientacaoModalOpen}
          paciente={patient}
        />
      )}

      {centralClinicaOpen && (
        <CentralDocumentoClinicoModal
          open={centralClinicaOpen}
          onOpenChange={setCentralClinicaOpen}
          paciente={patient}
        />
      )}
    </div>
  );
};

export default PatientDocumentosClinicos;
