import { jsPDF } from 'jspdf';
import {
  LABELS_GRUPO_DOCUMENTO,
  LABELS_NIVEL_ASSINATURA,
  parsearLinhasDocumentoClinico,
  sanitizarTextoFinalDocumento,
  type ConfigVisualDocumento,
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

function resolverConfigVisual(docData: Partial<DocumentoClinicoCentral>): ConfigVisualDocumento {
  if (docData.configVisual) return docData.configVisual;
  try {
    const raw = (docData.variaveisPreenchidas as any)?.__visual_doc;
    if (typeof raw === 'string') return JSON.parse(raw);
    if (raw && typeof raw === 'object') return raw;
  } catch {}
  return {};
}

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
  const visual = resolverConfigVisual(docData);
  const usarIdentidadeClinica = visual.usarIdentidadeClinica !== false;

  const baseFontSize =
    visual.tamanhoFonte === 'pequeno' ? 8.6 : visual.tamanhoFonte === 'grande' ? 10.8 : 9.5;
  const lineStep =
    visual.espacamentoLinhas === 'compacto'
      ? baseFontSize * 0.44
      : visual.espacamentoLinhas === 'amplo'
        ? baseFontSize * 0.62
        : baseFontSize * 0.51;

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

  // Cabeçalho institucional (identidade visual da clínica) ou cabeçalho personalizado limpo
  if (usarIdentidadeClinica) {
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
    pdf.text(visual.cabecalhoPersonalizado?.trim() || 'Lapidando sorrisos.', marginX + 5, y + 14.5);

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
  } else if (visual.cabecalhoPersonalizado?.trim()) {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.setTextColor(95, 85, 72);
    pdf.text(visual.cabecalhoPersonalizado.trim(), pageW / 2, y + 4, { align: 'center', maxWidth: contentW });
    pdf.setDrawColor(220, 210, 195);
    pdf.line(marginX, y + 8, pageW - marginX, y + 8);
    y += 14;
  }

  // Título e subtítulo do documento
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(13);
  pdf.setTextColor(35, 30, 24);
  const tituloLines = pdf.splitTextToSize(docData.titulo, contentW);
  pdf.text(tituloLines, pageW / 2, y, { align: 'center' });
  y += tituloLines.length * 5.8 + 1.5;

  if (visual.subtitulo?.trim()) {
    pdf.setFont('helvetica', 'italic');
    pdf.setFontSize(9.5);
    pdf.setTextColor(105, 92, 76);
    const subLines = pdf.splitTextToSize(visual.subtitulo.trim(), contentW);
    pdf.text(subLines, pageW / 2, y, { align: 'center' });
    y += subLines.length * 4.5 + 2.5;
  } else {
    y += 2;
  }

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

  // Corpo integral sanitizado (ZERO variáveis técnicas, ZERO sugestões internas, ZERO HTML, ZERO seções vazias)
  const textoLimpo = sanitizarTextoFinalDocumento(docData.textoRenderizado || '')
    .replace(/\{\{\s*[a-zA-Z0-9_]+\s*\}\}/g, '')
    .replace(/\[Preencher:\s*[^\]]+\]/g, '');

  const imagensMap = new Map((visual.imagens || []).map((img) => [img.id, img]));
  const alignPadrao = visual.alinhamentoPadrao || 'left';

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(baseFontSize);
  pdf.setTextColor(38, 33, 28);

  const blocos = parsearLinhasDocumentoClinico(textoLimpo);
  for (const bloco of blocos) {
    if (bloco.tipo === 'vazia') {
      y += 2.5;
      continue;
    }

    if (bloco.tipo === 'quebra_pagina') {
      pdf.addPage();
      y = 18;
      continue;
    }

    if (bloco.tipo === 'imagem') {
      const img = bloco.imagemId ? imagensMap.get(bloco.imagemId) : null;
      if (img && img.dataUrl && img.dataUrl.startsWith('data:image/')) {
        const wMm = Math.min(contentW, (contentW * Math.min(100, Math.max(25, img.larguraPercent || 65))) / 100);
        const hMm = Math.min(68, wMm * 0.56);
        ensureSpace(hMm + (img.legenda ? 8 : 4));
        const alignImg = img.alinhamento || bloco.alinhamento || 'center';
        const xImg =
          alignImg === 'left' ? marginX : alignImg === 'right' ? pageW - marginX - wMm : marginX + (contentW - wMm) / 2;
        try {
          const fmt = img.dataUrl.includes('image/jpeg') || img.dataUrl.includes('image/jpg') ? 'JPEG' : 'PNG';
          pdf.addImage(img.dataUrl, fmt, xImg, y, wMm, hMm, undefined, 'FAST');
          y += hMm + 2;
          if (img.legenda) {
            pdf.setFont('helvetica', 'italic');
            pdf.setFontSize(7.8);
            pdf.setTextColor(110, 98, 84);
            pdf.text(img.legenda, xImg + wMm / 2, y + 2, { align: 'center', maxWidth: wMm });
            y += 5;
            pdf.setFont('helvetica', 'normal');
            pdf.setFontSize(baseFontSize);
            pdf.setTextColor(38, 33, 28);
          }
        } catch {}
      }
      continue;
    }

    if (bloco.tipo === 'tabela' && bloco.linhasTabela && bloco.linhasTabela.length > 0) {
      const colCount = Math.max(1, bloco.linhasTabela[0].length);
      const colWidth = contentW / colCount;
      for (let rIdx = 0; rIdx < bloco.linhasTabela.length; rIdx++) {
        const row = bloco.linhasTabela[rIdx];
        const isHeader = rIdx === 0;
        const wrappedCells = Array.from({ length: colCount }, (_, cIdx) =>
          pdf.splitTextToSize(String(row[cIdx] || ''), colWidth - 4)
        );
        const maxLines = Math.max(1, ...wrappedCells.map((wc) => wc.length));
        const rowH = maxLines * 4.2 + 3.5;
        ensureSpace(rowH + 2);

        if (isHeader) {
          pdf.setFillColor(243, 234, 216);
        } else if (rIdx % 2 === 0) {
          pdf.setFillColor(250, 246, 238);
        } else {
          pdf.setFillColor(255, 255, 255);
        }
        pdf.setDrawColor(218, 202, 174);
        pdf.rect(marginX, y, contentW, rowH, 'FD');

        pdf.setFont('helvetica', isHeader ? 'bold' : 'normal');
        pdf.setFontSize(Math.max(8, baseFontSize - 0.8));
        pdf.setTextColor(isHeader ? 75 : 42, isHeader ? 60 : 36, isHeader ? 42 : 30);

        for (let cIdx = 0; cIdx < colCount; cIdx++) {
          const cx = marginX + cIdx * colWidth;
          if (cIdx > 0) pdf.line(cx, y, cx, y + rowH);
          pdf.text(wrappedCells[cIdx], cx + 2, y + 4.2);
        }
        y += rowH;
      }
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(baseFontSize);
      pdf.setTextColor(38, 33, 28);
      y += 3;
      continue;
    }

    const textoPlano = bloco.segmentos.map((s) => s.texto).join('');
    const temNegritoTotal = bloco.segmentos.every((s) => s.negrito) && bloco.segmentos.length > 0;
    const temItalicoTotal = bloco.segmentos.every((s) => s.italico) && bloco.segmentos.length > 0;
    const alignBloco = bloco.alinhamento || alignPadrao;

    if (bloco.tipo === 'titulo') {
      ensureSpace(9);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(baseFontSize + 0.6);
      pdf.setTextColor(120, 92, 46);
      const xPos = alignBloco === 'center' ? pageW / 2 : alignBloco === 'right' ? pageW - marginX : marginX;
      pdf.text(textoPlano, xPos, y, { align: alignBloco === 'justify' ? 'left' : alignBloco });
      y += 5.5;
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(baseFontSize);
      pdf.setTextColor(38, 33, 28);
      continue;
    }

    if (bloco.tipo === 'subtitulo') {
      ensureSpace(7);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(baseFontSize + 0.2);
      pdf.setTextColor(78, 64, 48);
      const xPos = alignBloco === 'center' ? pageW / 2 : alignBloco === 'right' ? pageW - marginX : marginX;
      pdf.text(textoPlano, xPos, y, { align: alignBloco === 'justify' ? 'left' : alignBloco });
      y += 5;
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(baseFontSize);
      pdf.setTextColor(38, 33, 28);
      continue;
    }

    const prefixo =
      bloco.tipo === 'lista'
        ? '• '
        : bloco.tipo === 'lista_numerada'
          ? `${bloco.numero}. `
          : bloco.tipo === 'checkbox'
            ? bloco.marcado
              ? '[X] '
              : '[ ] '
            : '';
    const indent = bloco.tipo === 'lista' || bloco.tipo === 'lista_numerada' || bloco.tipo === 'checkbox' ? 3.5 : 0;
    const fontStyle = temNegritoTotal ? 'bold' : temItalicoTotal ? 'italic' : 'normal';
    pdf.setFont('helvetica', fontStyle);
    const lines = pdf.splitTextToSize(`${prefixo}${textoPlano}`, contentW - indent);
    const xLine =
      alignBloco === 'center'
        ? pageW / 2
        : alignBloco === 'right'
          ? pageW - marginX
          : marginX + indent;
    const pdfAlign: 'left' | 'center' | 'right' | 'justify' =
      indent > 0 && alignBloco === 'justify' ? 'left' : alignBloco;

    for (const line of lines) {
      ensureSpace(lineStep + 1);
      if (pdfAlign === 'justify') {
        pdf.text(line, xLine, y, { align: 'justify', maxWidth: contentW - indent });
      } else {
        pdf.text(line, xLine, y, { align: pdfAlign });
      }
      y += lineStep;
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

  // Assinaturas principais respeitando os 7 modos configuráveis (Seção 6)
  const cfgAssin = visual.configAssinatura;
  const modoAssin = cfgAssin?.modo || (docData.exigeAssinaturaPaciente === false ? 'somente_profissional' : 'paciente_e_profissional');
  const exibirAssinProf = modoAssin !== 'sem_assinatura' && modoAssin !== 'somente_paciente';
  const exibirAssinPac = modoAssin !== 'sem_assinatura' && modoAssin !== 'somente_profissional' && docData.exigeAssinaturaPaciente !== false;

  if (modoAssin === 'sem_assinatura') {
    ensureSpace(14);
    pdf.setFillColor(250, 246, 238);
    pdf.setDrawColor(218, 204, 180);
    pdf.roundedRect(marginX, y, contentW, 11, 2, 2, 'FD');
    pdf.setFont('helvetica', 'italic');
    pdf.setFontSize(8.2);
    pdf.setTextColor(95, 86, 75);
    pdf.text(
      `Documento emitido em modo informativo (dispensa coleta de assinatura) • Responsável: ${docData.profissionalNome}`,
      pageW / 2,
      y + 6.8,
      { align: 'center', maxWidth: contentW - 8 }
    );
    y += 15;
  } else {
    ensureSpace(46);
    const colW = exibirAssinProf && exibirAssinPac ? (contentW - 8) / 2 : contentW;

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

    if (exibirAssinProf) {
      drawBox(
        marginX,
        colW,
        'Profissional Responsável',
        docData.assinaturaProfissional?.assinanteNome || docData.profissionalNome,
        docData.profissionalCro || 'Cirurgiã-Dentista',
        docData.assinadoProfissionalEm || docData.assinaturaProfissional?.dataHora,
        docData.assinaturaProfissional?.assinaturaData
      );
    }

    if (exibirAssinPac) {
      const pacSig = docData.assinaturaPaciente;
      const isRespLegal =
        pacSig?.tipoAssinante === 'representante_legal' ||
        modoAssin === 'responsavel_legal' ||
        Boolean(cfgAssin?.exigeResponsavelLegal);
      const vinculoResp = pacSig?.representanteParentesco || cfgAssin?.responsavelLegalParentesco || '';
      const papelPac = isRespLegal
        ? `Responsável Legal${vinculoResp ? ` (${vinculoResp})` : ''}`
        : 'Paciente / Destinatário';
      const nomePacBox =
        pacSig?.assinanteNome ||
        (isRespLegal && cfgAssin?.responsavelLegalNome ? cfgAssin.responsavelLegalNome : docData.pacienteNome);
      const subPacBox =
        isRespLegal && cfgAssin?.responsavelLegalCpf && !pacSig
          ? `CPF: ${cfgAssin.responsavelLegalCpf}`
          : pacSig?.canal === 'presencial'
            ? 'Assinatura presencial'
            : 'Assinatura eletrônica';

      drawBox(
        exibirAssinProf ? marginX + colW + 8 : marginX,
        colW,
        papelPac,
        nomePacBox,
        subPacBox,
        docData.assinadoPacienteEm || pacSig?.dataHora,
        pacSig?.assinaturaData
      );
    }

    y += 42;
  }

  // Testemunhas opcionais e múltiplos signatários configurados
  const extrasSig = [
    ...(visual.assinaturasExtras || []),
    ...(cfgAssin?.testemunhas || []).map((t) => ({
      id: t.id,
      papel: t.opcional ? 'Testemunha (opcional)' : 'Testemunha',
      nome: t.nome,
      documento: t.documento,
    })),
    ...(cfgAssin?.multiplosSignatarios || []).map((s) => ({
      id: s.id,
      papel: s.papel,
      nome: s.nome,
      documento: s.documento,
    })),
  ].filter((s) => s.papel?.trim());
  if (extrasSig.length > 0) {
    for (let i = 0; i < extrasSig.length; i += 2) {
      ensureSpace(32);
      const pair = extrasSig.slice(i, i + 2);
      const boxW = pair.length === 1 ? contentW : (contentW - 8) / 2;
      pair.forEach((sigItem, idx) => {
        const bx = marginX + idx * (boxW + 8);
        pdf.setDrawColor(218, 204, 180);
        pdf.setFillColor(255, 255, 255);
        pdf.roundedRect(bx, y, boxW, 26, 2, 2, 'FD');
        pdf.setDrawColor(165, 152, 136);
        pdf.line(bx + 6, y + 14, bx + boxW - 6, y + 14);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(8.2);
        pdf.setTextColor(35, 30, 24);
        pdf.text(sigItem.nome?.trim() || sigItem.papel, bx + boxW / 2, y + 18.5, {
          align: 'center',
          maxWidth: boxW - 8,
        });
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(7.4);
        pdf.setTextColor(95, 86, 75);
        pdf.text(
          sigItem.documento ? `${sigItem.papel} • ${sigItem.documento}` : sigItem.papel,
          bx + boxW / 2,
          y + 22.8,
          { align: 'center', maxWidth: boxW - 8 }
        );
      });
      y += 30;
    }
  }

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
    const rodapeEsq = visual.rodapePersonalizado?.trim()
      ? `${visual.rodapePersonalizado.trim()} • ${docData.codigoDocumento} (v${docData.versao || 1})`
      : `${docData.codigoDocumento} (v${docData.versao || 1})${hashCurto}`;
    pdf.text(rodapeEsq, marginX, pageH - 9);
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
