import jsPDF from 'jspdf';
import {
  DECLARACAO_CIENCIA_ORIENTACOES_OFICIAL,
  type OrientacaoPosDocumento,
} from '@/utils/orientacoesPosEngine';

/**
 * V4.4.0 — GERADOR DE PDF OFICIAL DE ORIENTAÇÕES PÓS-PROCEDIMENTO (Seções 5 e 10)
 *
 * - Margens adequadas e controle rigoroso de quebra de página
 * - Identidade visual Dra. Rosângela (bege/champagne/dourado suave)
 * - Numeração de páginas (Página X de Y) e rodapé com código + versão + hash
 * - Assinaturas visíveis (profissional + paciente ou representante legal)
 */

const formatarDataBR = (iso?: string | null): string => {
  if (!iso) return '—';
  try {
    const clean = String(iso).includes('T') ? String(iso) : `${iso}T12:00:00`;
    const d = new Date(clean);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString('pt-BR');
  } catch {
    return String(iso);
  }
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

export interface OrientacaoPdfResultado {
  blob: Blob;
  base64: string;
  filename: string;
  pageCount: number;
}

export async function gerarOrientacoesPosPdf(
  docData: Partial<OrientacaoPosDocumento> & {
    codigoDocumento: string;
    versao: number;
    pacienteNome: string;
    profissionalNome: string;
    dataProcedimento: string;
    procedimentosRealizados: Array<{ nome: string; dataRealizacao?: string }>;
    conteudoEstruturado: OrientacaoPosDocumento['conteudoEstruturado'];
    clinicaSnapshot?: OrientacaoPosDocumento['clinicaSnapshot'];
  }
): Promise<OrientacaoPdfResultado> {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const marginX = 16;
  const contentW = pageW - marginX * 2;
  const bottomLimit = pageH - 22;
  let y = 16;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > bottomLimit) {
      pdf.addPage();
      y = 18;
    }
  };

  // Cabeçalho institucional boutique Dra. Rosângela
  pdf.setFillColor(250, 246, 238); // #FAF6EE
  pdf.setDrawColor(218, 198, 162); // #DAC6A2
  pdf.roundedRect(marginX, y, contentW, 28, 3, 3, 'FD');

  const clinicaNome = docData.clinicaSnapshot?.nomeClinica || 'Dra. Rosângela Duracenski — Odontologia';
  pdf.setTextColor(35, 30, 24);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(13);
  pdf.text(clinicaNome, marginX + 5, y + 9);

  pdf.setFont('helvetica', 'italic');
  pdf.setFontSize(9);
  pdf.setTextColor(140, 111, 62);
  pdf.text('Lapidando sorrisos.', marginX + 5, y + 14.5);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8);
  pdf.setTextColor(94, 84, 71);
  const contatoLinha = [
    docData.clinicaSnapshot?.telefone ? `Tel/WhatsApp: ${docData.clinicaSnapshot.telefone}` : null,
    docData.clinicaSnapshot?.endereco || null,
  ]
    .filter(Boolean)
    .join('  •  ');
  if (contatoLinha) {
    const linhasContato = pdf.splitTextToSize(contatoLinha, contentW - 55);
    pdf.text(linhasContato.slice(0, 2), marginX + 5, y + 20.5);
  }

  // Selo de código e versão no canto superior direito
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.5);
  pdf.setTextColor(35, 30, 24);
  pdf.text(`${docData.codigoDocumento} • v${docData.versao || 1}`, pageW - marginX - 5, y + 9, {
    align: 'right',
  });
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.setTextColor(115, 102, 86);
  pdf.text(`Emissão: ${formatarDataBR(docData.criadoEm || new Date().toISOString())}`, pageW - marginX - 5, y + 14.5, {
    align: 'right',
  });

  y += 34;

  // Título Oficial (Seção 5)
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(13);
  pdf.setTextColor(35, 30, 24);
  const tituloLinhas = pdf.splitTextToSize(
    'TERMO DE CIÊNCIA E RECEBIMENTO DAS ORIENTAÇÕES PÓS-PROCEDIMENTO',
    contentW
  );
  pdf.text(tituloLinhas, pageW / 2, y, { align: 'center' });
  y += tituloLinhas.length * 5.8 + 3;

  // Bloco de Identificação
  pdf.setFillColor(253, 251, 247);
  pdf.setDrawColor(230, 218, 199);
  const procsTexto =
    (docData.procedimentosRealizados || []).map((p) => p.nome).filter(Boolean).join(', ') ||
    'Procedimento odontológico realizado';
  const procsLinhas = pdf.splitTextToSize(`Procedimentos realizados: ${procsTexto}`, contentW - 10);
  const infoBoxH = 22 + procsLinhas.length * 4.5;
  ensureSpace(infoBoxH + 4);
  pdf.roundedRect(marginX, y, contentW, infoBoxH, 2.5, 2.5, 'FD');

  pdf.setFontSize(9);
  pdf.setTextColor(35, 30, 24);
  pdf.setFont('helvetica', 'bold');
  pdf.text('Paciente:', marginX + 5, y + 6.5);
  pdf.setFont('helvetica', 'normal');
  pdf.text(docData.pacienteNome || '—', marginX + 22, y + 6.5);

  pdf.setFont('helvetica', 'bold');
  pdf.text('Data do atendimento:', pageW / 2 + 4, y + 6.5);
  pdf.setFont('helvetica', 'normal');
  pdf.text(formatarDataBR(docData.dataProcedimento), pageW / 2 + 39, y + 6.5);

  pdf.setFont('helvetica', 'bold');
  pdf.text('Profissional:', marginX + 5, y + 12.5);
  pdf.setFont('helvetica', 'normal');
  const profTxt = `${docData.profissionalNome || '—'}${docData.profissionalCro ? ` • CRO: ${docData.profissionalCro}` : ''}`;
  pdf.text(profTxt, marginX + 26, y + 12.5);

  if (docData.dataRetorno) {
    pdf.setFont('helvetica', 'bold');
    pdf.text('Retorno previsto:', pageW / 2 + 4, y + 12.5);
    pdf.setFont('helvetica', 'normal');
    pdf.text(formatarDataBR(docData.dataRetorno), pageW / 2 + 34, y + 12.5);
  }

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.8);
  pdf.text(procsLinhas, marginX + 5, y + 19);
  y += infoBoxH + 6;

  // Helper para renderizar seções com controle de quebra de página
  const renderSecaoLista = (titulo: string, itens: string[], corDestaque?: [number, number, number]) => {
    const validos = (itens || []).map((i) => String(i || '').trim()).filter(Boolean);
    if (validos.length === 0) return;

    ensureSpace(14);
    if (corDestaque) {
      pdf.setTextColor(corDestaque[0], corDestaque[1], corDestaque[2]);
    } else {
      pdf.setTextColor(122, 95, 48);
    }
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10);
    pdf.text(titulo.toUpperCase(), marginX, y);
    y += 2;
    pdf.setDrawColor(228, 215, 193);
    pdf.line(marginX, y, pageW - marginX, y);
    y += 5;

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9.2);
    pdf.setTextColor(42, 36, 30);

    for (const item of validos) {
      const wrapped = pdf.splitTextToSize(`• ${item}`, contentW - 4);
      ensureSpace(wrapped.length * 4.6 + 2);
      pdf.text(wrapped, marginX + 2, y);
      y += wrapped.length * 4.6 + 1.5;
    }
    y += 3;
  };

  const c = docData.conteudoEstruturado;
  renderSecaoLista('1. Orientações Gerais', c.orientacoesGerais);
  renderSecaoLista('2. Cuidados com a Alimentação', c.cuidadosAlimentacao);
  renderSecaoLista('3. Cuidados com a Higiene Oral', c.cuidadosHigiene);
  renderSecaoLista('4. Restrições Específicas', c.restricoesEspecificas);
  renderSecaoLista('5. Sinais de Alerta', c.sinaisAlerta, [168, 42, 42]);
  renderSecaoLista('6. Quando Entrar em Contato com a Clínica', c.quandoContatarClinica);

  for (const tp of c.topicosPersonalizados || []) {
    if (tp.titulo?.trim() && tp.itens?.length > 0) {
      renderSecaoLista(tp.titulo.trim(), tp.itens);
    }
  }

  if (c.observacoesProfissional?.trim()) {
    renderSecaoLista('Observações Personalizadas da Profissional', [c.observacoesProfissional.trim()]);
  }

  // Declaração de Ciência e Recebimento (Seção 5)
  const declLinhas = pdf.splitTextToSize(DECLARACAO_CIENCIA_ORIENTACOES_OFICIAL, contentW - 10);
  const declH = 12 + declLinhas.length * 4.4;
  ensureSpace(declH + 46);
  pdf.setFillColor(250, 246, 238);
  pdf.setDrawColor(214, 194, 158);
  pdf.roundedRect(marginX, y, contentW, declH, 2.5, 2.5, 'FD');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9.2);
  pdf.setTextColor(35, 30, 24);
  pdf.text('DECLARAÇÃO DE CIÊNCIA E RECEBIMENTO', marginX + 5, y + 6);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.setTextColor(65, 56, 46);
  pdf.text(declLinhas, marginX + 5, y + 11);
  y += declH + 8;

  // Bloco de Assinaturas (lado a lado)
  ensureSpace(44);
  const colW = (contentW - 8) / 2;
  const drawSignatureBox = (
    x: number,
    tituloPapel: string,
    nome: string,
    subtitulo: string,
    dataHora?: string | null,
    sigDataUrl?: string | null
  ) => {
    pdf.setDrawColor(220, 210, 195);
    pdf.setFillColor(255, 255, 255);
    pdf.roundedRect(x, y, colW, 38, 2, 2, 'FD');

    if (sigDataUrl && sigDataUrl.startsWith('data:image/')) {
      try {
        const fmt = sigDataUrl.includes('image/jpeg') ? 'JPEG' : 'PNG';
        pdf.addImage(sigDataUrl, fmt, x + 8, y + 3, colW - 16, 17, undefined, 'FAST');
      } catch {
        // fallback textual se imagem inválida
      }
    } else {
      pdf.setFont('helvetica', 'italic');
      pdf.setFontSize(8);
      pdf.setTextColor(150, 140, 130);
      pdf.text('Aguardando assinatura', x + colW / 2, y + 13, { align: 'center' });
    }

    pdf.setDrawColor(160, 148, 132);
    pdf.line(x + 6, y + 22, x + colW - 6, y + 22);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.5);
    pdf.setTextColor(35, 30, 24);
    pdf.text(nome || '—', x + colW / 2, y + 26.5, { align: 'center', maxWidth: colW - 8 });

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.5);
    pdf.setTextColor(100, 90, 78);
    pdf.text(tituloPapel, x + colW / 2, y + 30.5, { align: 'center', maxWidth: colW - 8 });
    pdf.text(
      dataHora ? `${subtitulo} • ${formatarDataHoraBR(dataHora)}` : subtitulo,
      x + colW / 2,
      y + 34.5,
      { align: 'center', maxWidth: colW - 8 }
    );
  };

  drawSignatureBox(
    marginX,
    'Profissional Responsável',
    docData.assinaturaProfissional?.assinanteNome || docData.profissionalNome,
    docData.profissionalCro ? `CRO ${docData.profissionalCro}` : 'Cirurgiã-Dentista',
    docData.assinadoProfissionalEm || docData.assinaturaProfissional?.dataHora,
    docData.assinaturaProfissional?.assinaturaData
  );

  const pacSig = docData.assinaturaPaciente;
  const papelPac =
    pacSig?.tipoAssinante === 'representante_legal'
      ? `Representante Legal${pacSig.representanteParentesco ? ` (${pacSig.representanteParentesco})` : ''}`
      : 'Paciente';

  drawSignatureBox(
    marginX + colW + 8,
    papelPac,
    pacSig?.assinanteNome || docData.pacienteNome,
    pacSig?.canal === 'presencial' ? 'Assinatura presencial' : 'Assinatura digital',
    docData.assinadoPacienteEm || pacSig?.dataHora,
    pacSig?.assinaturaData
  );

  // Rodapé com numeração de páginas e código de integridade em TODAS as páginas
  const totalPages = pdf.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    pdf.setPage(p);
    pdf.setDrawColor(232, 222, 205);
    pdf.line(marginX, pageH - 14, pageW - marginX, pageH - 14);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.2);
    pdf.setTextColor(120, 110, 98);
    const hashCurto = docData.hashIntegridade ? ` • SHA-256: ${docData.hashIntegridade.slice(0, 16)}...` : '';
    pdf.text(
      `Documento ${docData.codigoDocumento} (v${docData.versao || 1})${hashCurto}`,
      marginX,
      pageH - 9
    );
    pdf.text(`Página ${p} de ${totalPages}`, pageW - marginX, pageH - 9, { align: 'right' });
  }

  const blob = pdf.output('blob');
  const dataUri = pdf.output('datauristring');
  const base64 = dataUri.includes(',') ? dataUri.split(',')[1] : dataUri;
  const safeCode = String(docData.codigoDocumento || 'ORI').replace(/[^A-Za-z0-9_-]/g, '');

  return {
    blob,
    base64,
    filename: `Orientacoes_Pos_Procedimento_${safeCode}_v${docData.versao || 1}.pdf`,
    pageCount: totalPages,
  };
}

export async function baixarOrientacoesPosPdf(docData: OrientacaoPosDocumento): Promise<GerarOrientacoesPdfResultado> {
  const res = await gerarOrientacoesPosPdf(docData);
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
