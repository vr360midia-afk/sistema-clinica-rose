import jsPDF from 'jspdf';
import {
  LABELS_GRUPO_DOCUMENTO,
  LABELS_NIVEL_ASSINATURA,
  parsearLinhasDocumentoClinico,
  type DocumentoClinicoCentral,
} from '@/utils/centralDocumentosClinicosEngine';

export interface CentralPdfResultado {
  blob: Blob;
  base64: string;
  filename: string;
  pageCount: number;
}

const formatarDataBR = (iso?: string | null): string => {
  if (!iso) return '—';
  const parte = String(iso).slice(0, 10);
  const [y, m, d] = parte.split('-');
  if (y && m && d) return `${d}/${m}/${y}`;
  return String(iso);
};

const formatarDataHoraBR = (iso?: string | null): string => {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleString('pt-BR');
  } catch {
    return String(iso);
  }
};

export async function gerarCentralDocumentoClinicoPdf(
  docData: Partial<DocumentoClinicoCentral> & {
    codigoDocumento: string;
    versao: number;
    titulo: string;
    grupo: DocumentoClinicoCentral['grupo'];
    pacienteNome: string;
    profissionalNome: string;
    textoRenderizado: string;
    blocoDeclaracao?: string;
  }
): Promise<CentralPdfResultado> {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const marginX = 16;
  const contentW = pageW - marginX * 2;
  const bottomLimit = pageH - 24;
  let y = 16;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > bottomLimit) {
      pdf.addPage();
      y = 18;
    }
  };

  // Cabeçalho boutique Dra. Rosângela
  pdf.setFillColor(250, 246, 238);
  pdf.setDrawColor(218, 198, 162);
  pdf.roundedRect(marginX, y, contentW, 28, 3, 3, 'FD');

  const clinicaNome = docData.clinicaSnapshot?.nomeClinica || 'Dra. Rosângela — Duracenski Odontologia';
  pdf.setTextColor(35, 30, 24);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(12.5);
  pdf.text(clinicaNome, marginX + 5, y + 9);

  pdf.setFont('helvetica', 'italic');
  pdf.setFontSize(8.5);
  pdf.setTextColor(140, 111, 62);
  pdf.text('Lapidando sorrisos.', marginX + 5, y + 14.5);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.8);
  pdf.setTextColor(95, 85, 72);
  const subLinha = [
    docData.clinicaSnapshot?.cnpj ? `CNPJ ${docData.clinicaSnapshot.cnpj}` : '',
    docData.clinicaSnapshot?.telefone || '',
  ]
    .filter(Boolean)
    .join(' • ');
  if (subLinha) pdf.text(subLinha, marginX + 5, y + 20.5);
  if (docData.clinicaSnapshot?.endereco) {
    pdf.text(docData.clinicaSnapshot.endereco.slice(0, 95), marginX + 5, y + 25);
  }

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.5);
  pdf.setTextColor(115, 90, 46);
  pdf.text(`${docData.codigoDocumento} • v${docData.versao || 1}`, pageW - marginX - 5, y + 9, { align: 'right' });
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.text(LABELS_GRUPO_DOCUMENTO[docData.grupo] || docData.grupo, pageW - marginX - 5, y + 14.5, {
    align: 'right',
  });

  y += 34;

  // Título do documento
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(13);
  pdf.setTextColor(35, 30, 24);
  const tituloLines = pdf.splitTextToSize(docData.titulo, contentW);
  pdf.text(tituloLines, pageW / 2, y, { align: 'center' });
  y += tituloLines.length * 5.8 + 3;

  // Identificação comum (Paciente, Profissional, CRO, Data do procedimento, Emissão)
  const dadosPacExtras = [
    docData.pacienteSnapshot?.dataNascimento ? `Nasc.: ${docData.pacienteSnapshot.dataNascimento}` : '',
    docData.pacienteSnapshot?.telefone ? `Tel.: ${docData.pacienteSnapshot.telefone}` : '',
    docData.pacienteSnapshot?.endereco ? `End.: ${docData.pacienteSnapshot.endereco.slice(0, 52)}` : '',
  ]
    .filter(Boolean)
    .join('  •  ');
  const boxIdH = dadosPacExtras ? 27 : 22;

  pdf.setFillColor(253, 251, 247);
  pdf.setDrawColor(232, 222, 205);
  pdf.roundedRect(marginX, y, contentW, boxIdH, 2, 2, 'FD');

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.setTextColor(45, 38, 30);
  pdf.text(`Paciente: ${docData.pacienteNome}`, marginX + 4, y + 6);
  pdf.text(`Data de emissão: ${formatarDataBR(docData.dataEmissao)}`, pageW - marginX - 4, y + 6, { align: 'right' });

  const profLinha = `Profissional: ${docData.profissionalNome}${docData.profissionalCro ? ` • ${docData.profissionalCro}` : ''}`;
  pdf.text(profLinha, marginX + 4, y + 12);
  if (docData.pacienteSnapshot?.cpf) {
    pdf.text(`CPF: ${docData.pacienteSnapshot.cpf}`, pageW - marginX - 4, y + 12, { align: 'right' });
  }
  const extraLinha = [
    docData.dataProcedimento ? `Data do procedimento: ${formatarDataBR(docData.dataProcedimento)}` : '',
    docData.dataRetorno ? `Retorno: ${formatarDataBR(docData.dataRetorno)}` : '',
  ]
    .filter(Boolean)
    .join('  |  ');
  if (extraLinha) pdf.text(extraLinha, marginX + 4, y + 18);
  if (dadosPacExtras) {
    pdf.setFontSize(7.6);
    pdf.setTextColor(95, 85, 72);
    pdf.text(dadosPacExtras, marginX + 4, y + 23.5);
  }

  y += boxIdH + 6;

  // Corpo integral renderizado (suporte fiel a títulos [Seção], listas • e **negrito**, zero {{...}} pendentes)
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9.5);
  pdf.setTextColor(38, 33, 28);
  const blocos = parsearLinhasDocumentoClinico(docData.textoRenderizado || '');
  for (const bloco of blocos) {
    if (bloco.tipo === 'vazia') {
      y += 2.5;
      continue;
    }
    const textoPlano = bloco.segmentos.map((s) => s.texto).join('');
    const temNegritoTotal = bloco.segmentos.every((s) => s.negrito) && bloco.segmentos.length > 0;

    if (bloco.tipo === 'titulo') {
      ensureSpace(9);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(10);
      pdf.setTextColor(120, 92, 46);
      pdf.text(textoPlano, marginX, y);
      y += 5.5;
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(9.5);
      pdf.setTextColor(38, 33, 28);
      continue;
    }

    const prefixo = bloco.tipo === 'lista' ? '• ' : '';
    const indent = bloco.tipo === 'lista' ? 3.5 : 0;
    pdf.setFont('helvetica', temNegritoTotal ? 'bold' : 'normal');
    const lines = pdf.splitTextToSize(`${prefixo}${textoPlano}`, contentW - indent);
    for (const line of lines) {
      ensureSpace(5.5);
      pdf.text(line, marginX + indent, y);
      y += 4.8;
    }
    pdf.setFont('helvetica', 'normal');
    y += 1.2;
  }

  // Declaração / Manifestação
  if (docData.blocoDeclaracao?.trim()) {
    const decLines = pdf.splitTextToSize(docData.blocoDeclaracao.trim(), contentW - 8);
    const boxH = decLines.length * 4.4 + 10;
    ensureSpace(boxH + 6);
    pdf.setFillColor(246, 239, 224);
    pdf.setDrawColor(220, 200, 165);
    pdf.roundedRect(marginX, y, contentW, boxH, 2, 2, 'FD');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.5);
    pdf.setTextColor(115, 88, 42);
    pdf.text('DECLARAÇÃO E MANIFESTAÇÃO DE VONTADE', marginX + 4, y + 5.5);

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.setTextColor(55, 45, 34);
    pdf.text(decLines, marginX + 4, y + 10);
    y += boxH + 6;
  }

  // Registro de Recusa Formal (se status === 'recusa_registrada')
  if (docData.status === 'recusa_registrada' && docData.recusaRegistro) {
    const recTxt = `RECUSA FORMAL REGISTRADA (sem assinatura simulada do paciente): ${docData.recusaRegistro.motivo}. Registrado por ${docData.recusaRegistro.registradoPor} em ${formatarDataHoraBR(docData.recusaRegistro.dataHora)}.`;
    const recLines = pdf.splitTextToSize(recTxt, contentW - 8);
    const recH = recLines.length * 4.5 + 8;
    ensureSpace(recH + 4);
    pdf.setFillColor(255, 243, 235);
    pdf.setDrawColor(232, 165, 130);
    pdf.roundedRect(marginX, y, contentW, recH, 2, 2, 'FD');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.5);
    pdf.setTextColor(150, 52, 28);
    pdf.text(recLines, marginX + 4, y + 5.5);
    y += recH + 6;
  }

  // Assinaturas
  ensureSpace(46);
  const colW = docData.exigeAssinaturaPaciente === false ? contentW : (contentW - 8) / 2;

  const drawBox = (
    x: number,
    w: number,
    papel: string,
    nome: string,
    sub: string,
    dataHora?: string | null,
    sigUrl?: string | null
  ) => {
    pdf.setDrawColor(218, 204, 180);
    pdf.setFillColor(255, 255, 255);
    pdf.roundedRect(x, y, w, 38, 2, 2, 'FD');

    if (sigUrl && sigUrl.startsWith('data:image/')) {
      try {
        const fmt = sigUrl.includes('image/jpeg') ? 'JPEG' : 'PNG';
        pdf.addImage(sigUrl, fmt, x + 8, y + 3, Math.min(w - 16, 65), 17, undefined, 'FAST');
      } catch {}
    } else {
      pdf.setFont('helvetica', 'italic');
      pdf.setFontSize(8);
      pdf.setTextColor(145, 135, 125);
      pdf.text(
        docData.status === 'recusa_registrada' ? 'Recusa registrada sem assinatura' : 'Aguardando assinatura',
        x + w / 2,
        y + 13,
        { align: 'center' }
      );
    }

    pdf.setDrawColor(165, 152, 136);
    pdf.line(x + 6, y + 22, x + w - 6, y + 22);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.5);
    pdf.setTextColor(35, 30, 24);
    pdf.text(nome || '—', x + w / 2, y + 26.5, { align: 'center', maxWidth: w - 8 });

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.5);
    pdf.setTextColor(95, 86, 75);
    pdf.text(papel, x + w / 2, y + 30.5, { align: 'center', maxWidth: w - 8 });
    pdf.text(dataHora ? `${sub} • ${formatarDataHoraBR(dataHora)}` : sub, x + w / 2, y + 34.5, {
      align: 'center',
      maxWidth: w - 8,
    });
  };

  drawBox(
    marginX,
    colW,
    'Profissional Responsável',
    docData.assinaturaProfissional?.assinanteNome || docData.profissionalNome,
    docData.profissionalCro || 'Cirurgiã-Dentista',
    docData.assinadoProfissionalEm || docData.assinaturaProfissional?.dataHora,
    docData.assinaturaProfissional?.assinaturaData
  );

  if (docData.exigeAssinaturaPaciente !== false) {
    const pacSig = docData.assinaturaPaciente;
    const papelPac =
      pacSig?.tipoAssinante === 'representante_legal'
        ? `Representante Legal${pacSig.representanteParentesco ? ` (${pacSig.representanteParentesco})` : ''}`
        : 'Paciente / Destinatário';
    drawBox(
      marginX + colW + 8,
      colW,
      papelPac,
      pacSig?.assinanteNome || docData.pacienteNome,
      pacSig?.canal === 'presencial' ? 'Assinatura presencial' : 'Assinatura eletrônica',
      docData.assinadoPacienteEm || pacSig?.dataHora,
      pacSig?.assinaturaData
    );
  }

  y += 42;

  // Nota técnica transparente sobre nível da assinatura + guarda 20 anos (Lei 14.063/2020 & Lei 13.787/2018)
  const nivelLabel =
    LABELS_NIVEL_ASSINATURA[docData.nivelAssinaturaTecnico || 'simples_com_trilha_auditoria'];
  const notaLegal = `Classificação técnica (Lei 14.063/2020): ${nivelLabel}. Guarda mínima de prontuário: 20 anos a partir do último registro (Lei 13.787/2018${docData.retencaoMinimaAte ? ` — retenção até ${formatarDataBR(docData.retencaoMinimaAte)}` : ''}).`;
  ensureSpace(12);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.2);
  pdf.setTextColor(115, 105, 92);
  pdf.text(pdf.splitTextToSize(notaLegal, contentW), marginX, y);

  // Rodapé em todas as páginas
  const totalPages = pdf.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    pdf.setPage(p);
    pdf.setDrawColor(232, 222, 205);
    pdf.line(marginX, pageH - 14, pageW - marginX, pageH - 14);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.2);
    pdf.setTextColor(120, 110, 98);
    const hashCurto = docData.hashIntegridade ? ` • SHA-256: ${docData.hashIntegridade.slice(0, 16)}...` : '';
    pdf.text(`${docData.codigoDocumento} (v${docData.versao || 1})${hashCurto}`, marginX, pageH - 9);
    pdf.text(`Página ${p} de ${totalPages}`, pageW - marginX, pageH - 9, { align: 'right' });
  }

  const blob = pdf.output('blob');
  const dataUri = pdf.output('datauristring');
  const base64 = dataUri.includes(',') ? dataUri.split(',')[1] : dataUri;
  const safeCode = String(docData.codigoDocumento || 'DOC').replace(/[^A-Za-z0-9_-]/g, '');

  return {
    blob,
    base64,
    filename: `Documento_Clinico_${safeCode}_v${docData.versao || 1}.pdf`,
    pageCount: totalPages,
  };
}

export async function baixarCentralDocumentoClinicoPdf(
  docData: DocumentoClinicoCentral
): Promise<CentralPdfResultado> {
  const res = await gerarCentralDocumentoClinicoPdf(docData);
  const url = URL.createObjectURL(res.blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = res.filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return res;
}
