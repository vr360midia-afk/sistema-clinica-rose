import jsPDF from 'jspdf';
import {
  DECLARACAO_CIENCIA_ORIENTACOES_OFICIAL,
  type OrientacaoPosDocumento,
} from '@/utils/orientacoesPosEngine';
import { formatarDataBrMaceio, formatarDataHoraBrMaceio } from '@/utils/dateMaceio';

/**
 * Formata registro CRO sem duplicar prefixo (ex.: "CRO-AL 2925" -> "CRO-AL 2925", "2925" -> "CRO 2925").
 */
export function formatarCroSemDuplicacao(cro?: string | null): string {
  const limpo = String(cro || '').trim();
  if (!limpo) return '';
  if (/^CRO\b/i.test(limpo)) {
    return limpo.replace(/^cro\s*:?\s*/i, 'CRO');
  }
  return `CRO ${limpo}`;
}

/**
 * V4.4.0 — GERADOR DE PDF OFICIAL DE ORIENTAÇÕES PÓS-PROCEDIMENTO (Seções 5 e 10)
 *
 * - Margens adequadas e controle rigoroso de quebra de página
 * - Identidade visual Dra. Rosângela (bege/champagne/dourado suave)
 * - Numeração de páginas (Página X de Y) e rodapé com código + versão + hash
 * - Assinaturas visíveis (profissional + paciente ou representante legal)
 */

const formatarDataBR = (iso?: string | null): string => formatarDataBrMaceio(iso);

const formatarDataHoraBR = (iso?: string | null): string => formatarDataHoraBrMaceio(iso);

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

  // Cabeçalho institucional boutique Dra. Rosângela (altura dinâmica anti-sobreposição)
  const rightColW = 54;
  const leftMaxW = Math.max(80, contentW - rightColW - 10);
  const clinicaNome = docData.clinicaSnapshot?.nomeClinica || 'Dra. Rosângela Duracenski — Odontologia';

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(12);
  const nomeLinhas = pdf.splitTextToSize(clinicaNome, leftMaxW).slice(0, 2);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8);
  const contatoLinha = [
    docData.clinicaSnapshot?.telefone ? `Tel/WhatsApp: ${docData.clinicaSnapshot.telefone}` : null,
    docData.clinicaSnapshot?.endereco || null,
  ]
    .filter(Boolean)
    .join('  •  ');
  const linhasContato = contatoLinha ? pdf.splitTextToSize(contatoLinha, leftMaxW).slice(0, 2) : [];

  const sloganYOffset = 7 + nomeLinhas.length * 5.2 + 1;
  const contatoYOffset = sloganYOffset + 5.2;
  const headerH = Math.max(28, contatoYOffset + linhasContato.length * 3.8 + 4);

  pdf.setFillColor(250, 246, 238); // #FAF6EE
  pdf.setDrawColor(218, 198, 162); // #DAC6A2
  pdf.roundedRect(marginX, y, contentW, headerH, 3, 3, 'FD');

  pdf.setTextColor(35, 30, 24);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(12);
  pdf.text(nomeLinhas, marginX + 5, y + 7.5);

  pdf.setFont('helvetica', 'italic');
  pdf.setFontSize(9);
  pdf.setTextColor(140, 111, 62);
  pdf.text('Lapidando sorrisos.', marginX + 5, y + sloganYOffset);

  if (linhasContato.length > 0) {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(94, 84, 71);
    pdf.text(linhasContato, marginX + 5, y + contatoYOffset);
  }

  // Selo de código e versão no canto superior direito (isolado na coluna direita)
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.5);
  pdf.setTextColor(35, 30, 24);
  const codigoLinhas = pdf.splitTextToSize(`${docData.codigoDocumento} • v${docData.versao || 1}`, rightColW).slice(0, 2);
  pdf.text(codigoLinhas, pageW - marginX - 5, y + 7.5, {
    align: 'right',
  });
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.setTextColor(115, 102, 86);
  pdf.text(
    `Emissão: ${formatarDataBR(docData.criadoEm || new Date().toISOString())}`,
    pageW - marginX - 5,
    y + 7.5 + codigoLinhas.length * 4.4 + 1.5,
    { align: 'right' }
  );

  y += headerH + 6;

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

  // Bloco de Identificação (com quebra controlada e CRO normalizado sem duplicação)
  pdf.setFillColor(253, 251, 247);
  pdf.setDrawColor(230, 218, 199);
  const procsTexto =
    (docData.procedimentosRealizados || []).map((p) => p.nome).filter(Boolean).join(', ') ||
    'Procedimento odontológico realizado';
  pdf.setFontSize(8.8);
  const procsLinhas = pdf.splitTextToSize(`Procedimentos realizados: ${procsTexto}`, contentW - 10);
  const croFormatado = formatarCroSemDuplicacao(docData.profissionalCro);
  const profTxt = `${docData.profissionalNome || '—'}${croFormatado ? ` • ${croFormatado}` : ''}`;
  const halfLeftW = pageW / 2 - marginX - 28;
  pdf.setFontSize(9);
  const pacLinhas = pdf.splitTextToSize(docData.pacienteNome || '—', Math.max(48, halfLeftW)).slice(0, 2);
  const profLinhas = pdf.splitTextToSize(profTxt, Math.max(48, halfLeftW)).slice(0, 2);
  const row1H = Math.max(6, pacLinhas.length * 4.4 + 2);
  const row2H = Math.max(6, profLinhas.length * 4.4 + 2);
  const procsYOffset = 6.5 + row1H + row2H + 1.5;
  const infoBoxH = procsYOffset + procsLinhas.length * 4.4 + 3.5;
  ensureSpace(infoBoxH + 4);
  pdf.roundedRect(marginX, y, contentW, infoBoxH, 2.5, 2.5, 'FD');

  pdf.setFontSize(9);
  pdf.setTextColor(35, 30, 24);
  pdf.setFont('helvetica', 'bold');
  pdf.text('Paciente:', marginX + 5, y + 6.5);
  pdf.setFont('helvetica', 'normal');
  pdf.text(pacLinhas, marginX + 22, y + 6.5);

  pdf.setFont('helvetica', 'bold');
  pdf.text('Data do atendimento:', pageW / 2 + 4, y + 6.5);
  pdf.setFont('helvetica', 'normal');
  pdf.text(formatarDataBR(docData.dataProcedimento), pageW / 2 + 39, y + 6.5);

  const row2Y = y + 6.5 + row1H;
  pdf.setFont('helvetica', 'bold');
  pdf.text('Profissional:', marginX + 5, row2Y);
  pdf.setFont('helvetica', 'normal');
  pdf.text(profLinhas, marginX + 26, row2Y);

  if (docData.dataRetorno) {
    pdf.setFont('helvetica', 'bold');
    pdf.text('Retorno previsto:', pageW / 2 + 4, row2Y);
    pdf.setFont('helvetica', 'normal');
    pdf.text(formatarDataBR(docData.dataRetorno), pageW / 2 + 34, row2Y);
  }

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.8);
  pdf.text(procsLinhas, marginX + 5, y + procsYOffset);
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
    croFormatado || 'Cirurgiã-Dentista',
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

export async function baixarOrientacoesPosPdf(docData: OrientacaoPosDocumento): Promise<OrientacaoPdfResultado> {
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
