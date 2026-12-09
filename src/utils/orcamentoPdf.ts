import { downloadHtmlAsPdf } from './pdfDownload';
import { identificarTipoDocumento } from './documentoFormat';
import { parseCondicoesPagamento, sanitizarTextoPublicoCondicao } from './orcamentoCondicoes';
import {
  gerarDescricaoEstruturadaProposta,
  sanitizarPropostaParaPublico,
  formatarCentavos,
  reaisParaCentavos,
  distribuirParcelasCentavos,
  resumirDistribuicaoParcelas,
} from './composicaoFinanceira';

interface ClinicaInfo {
  nomeClinica?: string;
  logoUrl?: string;
  cnpj?: string;
  endereco?: string;
  telefone?: string;
  email?: string;
}

interface OrcamentoItemPdf {
  nome: string;
  procedimento?: string;
  descricao?: string | null;
  quantidade: number;
  valor: number;
  valorUnitario?: number;
  preco?: number;
  bonus?: boolean;
}

export interface OrcamentoPdf {
  titulo: string;
  pacienteNome?: string | null;
  pacienteCpf?: string | null;
  itens: OrcamentoItemPdf[];
  desconto: number;
  total: number;
  observacoes?: string | null;
  formasPagamento?: string | null;
  validade?: string | null;
  criadoEm?: Date | string;
  dentistaNome?: string | null;
  dentistaCro?: string | null;
  status?: string | null;
  condicaoEscolhida?: any;
  aprovadoEm?: Date | string | null;
  snapshotAprovacao?: any;
  contratoId?: string | null;
  identificador?: string | null;
  versao?: number;
  ocultarValorTotal?: boolean;
}

const money = (v: number) =>
  Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const escapeHtml = (s: unknown) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const resolverLogoPdf = (logoUrl?: string | null): string => {
  const raw = String(logoUrl || '').trim();
  const ehGenerico =
    !raw ||
    raw.toLowerCase().endsWith('/logo.png') ||
    raw.toLowerCase() === 'logo.png' ||
    raw.toLowerCase().includes('placeholder.svg') ||
    raw.toLowerCase().includes('dental-angel');
  if (!ehGenerico) return raw;
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/logo-dra-rosangela-oficial.png`;
  }
  return '/logo-dra-rosangela-oficial.png';
};

export const construirHtmlOrcamento = (o: OrcamentoPdf, clinica: ClinicaInfo = {}): string => {
  const emissor = clinica.nomeClinica || 'Dra. Rosângela Duracenski — Odontologia Estética';
  const data = o.criadoEm ? new Date(o.criadoEm) : new Date();
  const dataFmt = isNaN(data.getTime()) ? new Date().toLocaleDateString('pt-BR') : data.toLocaleDateString('pt-BR');
  const itensNorm = (o.itens || []).map((i) => {
    const nome = String(i.nome || i.procedimento || '').trim() || String(i.descricao || '').trim() || 'Procedimento';
    const descRaw = String(i.descricao || '').trim();
    const descricao = descRaw && descRaw !== nome ? descRaw : null;
    const quantidade = Math.max(1, Number(i.quantidade || 1));
    const unitario = Number(i.valor ?? i.valorUnitario ?? i.preco ?? 0);
    const bonus = Boolean(i.bonus);
    return { nome, descricao, quantidade, unitario, totalItem: bonus ? 0 : unitario * quantidade, bonus };
  });
  const subtotalCalculado = itensNorm.reduce((s, i) => s + i.totalItem, 0);
  const subtotal = subtotalCalculado > 0 ? subtotalCalculado : Number(o.total || 0) + Number(o.desconto || 0);
  const responsavel = o.dentistaNome || emissor;
  const logoSrc = resolverLogoPdf(clinica.logoUrl);

  const isAprovado = Boolean(
    o.status === 'aprovado' ||
      o.status === 'concluido' ||
      o.aprovadoEm ||
      o.snapshotAprovacao?.aprovadoEm ||
      o.condicaoEscolhida
  );

  const condicoes = parseCondicoesPagamento(o.formasPagamento, o.total);

  // Determina a condição escolhida pelo paciente quando já aprovado
  const condicaoEscolhidaAtiva = (() => {
    if (!isAprovado) return null;
    if (o.condicaoEscolhida && typeof o.condicaoEscolhida === 'object') {
      return o.condicaoEscolhida;
    }
    if (o.snapshotAprovacao?.condicaoEscolhida && typeof o.snapshotAprovacao.condicaoEscolhida === 'object') {
      return o.snapshotAprovacao.condicaoEscolhida;
    }
    return condicoes.find((c) => c.selecionada) || condicoes[0] || null;
  })();

  const formatarDescricaoLimpaPdf = (c: any): string => {
    if (c?.propostaV3) {
      return gerarDescricaoEstruturadaProposta(sanitizarPropostaParaPublico(c.propostaV3));
    }
    return sanitizarTextoPublicoCondicao(c?.descricao || '');
  };

  const renderCartaoPropostaPdf = (c: any, idx: number, aprovadaFlag = false): string => {
    const limpa = c?.propostaV3 ? sanitizarPropostaParaPublico(c.propostaV3) : null;
    const titulo = sanitizarTextoPublicoCondicao(limpa?.titulo || c?.titulo || `Opção ${idx + 1}`);
    const recomendada = Boolean(limpa?.recomendada || c?.destaque);
    const valorFinalCentavos = limpa
      ? Math.max(0, Math.round(limpa.valorFinalCentavos))
      : reaisParaCentavos(typeof c?.valorTotal === 'number' && c.valorTotal > 0 ? c.valorTotal : o.total);
    const valorBaseCentavos = limpa
      ? Math.max(valorFinalCentavos, Math.round(limpa.valorBaseCentavos || reaisParaCentavos(o.total)))
      : Math.max(valorFinalCentavos, reaisParaCentavos(o.total));
    const economiaCentavos = limpa
      ? Math.max(0, Math.round(limpa.descontoCentavos || Math.max(0, valorBaseCentavos - valorFinalCentavos)))
      : c?.descontoValor && c.descontoValor > 0
        ? reaisParaCentavos(c.descontoValor)
        : Math.max(0, valorBaseCentavos - valorFinalCentavos);

    let destaqueValor = formatarCentavos(valorFinalCentavos);
    let subtituloValor = economiaCentavos > 0 ? `Economia de ${formatarCentavos(economiaCentavos)}` : '';

    if (limpa && limpa.formas.length === 1 && (limpa.formas[0].quantidadeParcelas || 1) > 1) {
      const f0 = limpa.formas[0];
      const dist = f0.parcelas?.length
        ? f0.parcelas.map((p) => p.valorCentavos)
        : distribuirParcelasCentavos(f0.valorCentavos, f0.quantidadeParcelas);
      destaqueValor = resumirDistribuicaoParcelas(dist);
      subtituloValor = `Total: ${formatarCentavos(valorFinalCentavos)}`;
    } else if (
      limpa &&
      limpa.formas.length === 2 &&
      (limpa.formas[0].finalidade === 'entrada' || limpa.formas[0].finalidade === 'sinal')
    ) {
      const fEnt = limpa.formas[0];
      const fRest = limpa.formas[1];
      const qtdRest = Math.max(1, fRest.quantidadeParcelas || 1);
      const distRest = fRest.parcelas?.length
        ? fRest.parcelas.map((p) => p.valorCentavos)
        : distribuirParcelasCentavos(fRest.valorCentavos, qtdRest);
      destaqueValor = `${formatarCentavos(fEnt.valorCentavos)} de entrada + ${qtdRest > 1 ? resumirDistribuicaoParcelas(distRest) : formatarCentavos(fRest.valorCentavos)}`;
      subtituloValor = `Total: ${formatarCentavos(valorFinalCentavos)}`;
    }

    const descricaoCanonica = formatarDescricaoLimpaPdf(c);

    return `
      <div class="proposta-card ${aprovadaFlag ? 'proposta-aprovada' : recomendada ? 'proposta-recomendada' : ''}">
        <div class="proposta-topo">
          <div>
            ${aprovadaFlag ? '<span class="pill pill-verde">Condição Aprovada</span>' : recomendada ? '<span class="pill pill-dourada">Condição recomendada</span>' : ''}
            ${economiaCentavos > 0 ? `<span class="pill pill-verde">Economia de ${escapeHtml(formatarCentavos(economiaCentavos))}</span>` : ''}
            <div class="proposta-titulo">${escapeHtml(titulo)}</div>
          </div>
          <div class="proposta-valor-box">
            <div class="proposta-destaque">${escapeHtml(destaqueValor)}</div>
            ${subtituloValor ? `<div class="proposta-sub">${escapeHtml(subtituloValor)}</div>` : ''}
          </div>
        </div>
        ${descricaoCanonica ? `<div class="proposta-detalhe">${escapeHtml(descricaoCanonica)}</div>` : ''}
      </div>
    `;
  };

  const blocoFormasPagamentoHtml = (() => {
    if (!o.formasPagamento || condicoes.length === 0) return '';

    if (isAprovado && condicaoEscolhidaAtiva) {
      return `
        <div class="secao">
          <div class="secao-kicker">Condição de pagamento aprovada</div>
          <h3 class="secao-titulo">Opção escolhida para o tratamento</h3>
          ${renderCartaoPropostaPdf(condicaoEscolhidaAtiva, 0, true)}
        </div>
      `;
    }

    return `
      <div class="secao">
        <div class="secao-kicker">Condições de pagamento</div>
        <h3 class="secao-titulo">Escolha a melhor condição para você</h3>
        <div class="propostas-lista">
          ${condicoes.map((c, idx) => renderCartaoPropostaPdf(c, idx, false)).join('')}
        </div>
      </div>
    `;
  })();

  const dataAprovacaoRaw = o.aprovadoEm || o.snapshotAprovacao?.aprovadoEm || o.snapshotAprovacao?.dataHora;
  const dataAprovacaoFmt = dataAprovacaoRaw ? new Date(dataAprovacaoRaw).toLocaleString('pt-BR') : dataFmt;

  const blocoAssinaturasHtml = isAprovado
    ? `
      <div class="bloco-aprovacao-oficial">
        <div class="aprovacao-topo">
          <span class="aprovacao-titulo">Registro Oficial de Aprovação Eletrônica</span>
          <span class="pill pill-verde">✓ Aceite Registrado</span>
        </div>
        <div class="aprovacao-grid">
          <div><strong>Paciente:</strong> ${escapeHtml(o.pacienteNome || 'Paciente')}</div>
          <div><strong>CPF:</strong> ${escapeHtml(o.pacienteCpf || 'Registrado no cadastro')}</div>
          <div><strong>Data/Hora do Aceite:</strong> ${escapeHtml(dataAprovacaoFmt)}</div>
          <div><strong>Referência:</strong> ${escapeHtml(o.identificador || o.titulo || 'ORC-APROVADO')}${o.versao ? ` (v${o.versao})` : ''}</div>
          <div><strong>Condição Aprovada:</strong> ${escapeHtml(sanitizarTextoPublicoCondicao(condicaoEscolhidaAtiva?.titulo || 'Opção selecionada'))}</div>
          ${o.contratoId ? `<div><strong>Contrato Vinculado:</strong> #${escapeHtml(o.contratoId)}</div>` : ''}
          ${o.snapshotAprovacao?.ip ? `<div><strong>IP de Registro:</strong> ${escapeHtml(o.snapshotAprovacao.ip)}</div>` : ''}
        </div>
        <div class="aprovacao-nota">
          Documento aprovado eletronicamente pelo paciente via link seguro integrado. Os termos legais, direitos e obrigações são formalizados no Contrato Odontológico Bilateral.
        </div>
      </div>

      <div class="assinaturas" style="margin-top: 22px;">
        <div style="margin-left: auto; max-width: 300px; width: 100%;">
          <div class="linha"></div>
          <div class="nome">${escapeHtml(responsavel)}</div>
          ${o.dentistaCro ? `<div class="doc-id">Cirurgião(ã)-Dentista • ${escapeHtml(o.dentistaCro)}</div>` : ''}
          <div class="doc-id">${escapeHtml(emissor)}</div>
        </div>
      </div>
    `
    : `
      <div class="assinaturas">
        <div>
          <div class="linha"></div>
          <div class="nome">${escapeHtml(o.pacienteNome || 'Paciente')}</div>
          ${o.pacienteCpf ? `<div class="doc-id">CPF: ${escapeHtml(o.pacienteCpf)}</div>` : ''}
        </div>
        <div>
          <div class="linha"></div>
          <div class="nome">${escapeHtml(responsavel)}</div>
          ${o.dentistaCro ? `<div class="doc-id">${escapeHtml(o.dentistaCro)}</div>` : ''}
        </div>
      </div>
    `;

  const html = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8" />
<title>${escapeHtml(o.titulo)} - ${escapeHtml(o.pacienteNome || 'Paciente')}</title>
<style>
  @page { size: A4; margin: 12mm 14mm 14mm 14mm; }
  * { box-sizing: border-box; }
  body {
    font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif;
    margin: 0;
    padding: 18px 22px;
    color: #231E18;
    background: #FFFFFF;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .doc { max-width: 100%; margin: 0 auto; }

  /* Cabeçalho Boutique Champagne & Ouro Suave */
  .topo-boutique {
    background: #FAF6EE;
    border: 1px solid #DFD2BC;
    border-radius: 14px;
    padding: 18px 22px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 20px;
    page-break-inside: avoid;
    break-inside: avoid;
  }
  .brand { display: flex; align-items: center; gap: 16px; }
  .brand img { max-height: 54px; max-width: 210px; object-fit: contain; display: block; }
  .clinica-info { border-left: 1px solid #DFD2BC; padding-left: 14px; }
  .clinica-info h1 {
    font-family: Georgia, 'Times New Roman', serif;
    font-size: 16px;
    font-weight: 600;
    margin: 0 0 2px;
    color: #211C16;
  }
  .slogan {
    font-family: Georgia, 'Times New Roman', serif;
    font-style: italic;
    font-size: 11px;
    color: #8E7142;
    margin: 0 0 4px;
  }
  .clinica-info p { margin: 1.5px 0; font-size: 9.5px; color: #6B5F50; line-height: 1.4; }
  .meta { text-align: right; font-size: 10px; color: #6B5F50; line-height: 1.55; white-space: nowrap; }
  .meta strong { color: #211C16; font-size: 11px; }

  /* Faixa editorial de título e paciente */
  .hero-proposta {
    margin: 20px 0 18px;
    padding-bottom: 14px;
    border-bottom: 1px solid #E6DAC7;
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    gap: 16px;
    page-break-inside: avoid;
    break-inside: avoid;
  }
  .hero-kicker {
    font-size: 9px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 2px;
    color: #9D7F4C;
    margin-bottom: 4px;
  }
  .hero-titulo {
    font-family: Georgia, 'Times New Roman', serif;
    font-size: 22px;
    font-weight: 600;
    margin: 0;
    color: #211C16;
    line-height: 1.15;
  }
  .hero-sub { font-size: 11.5px; color: #5E5447; margin: 4px 0 0; }
  .paciente-box {
    text-align: right;
    background: #FAF6EE;
    border: 1px solid #EAE0CE;
    border-radius: 10px;
    padding: 8px 14px;
    font-size: 10.5px;
    color: #5E5447;
  }
  .paciente-box strong { display: block; font-size: 12px; color: #211C16; margin-top: 1px; }

  /* Seções */
  .secao { margin-top: 18px; }
  .secao-kicker {
    font-size: 9px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 1.8px;
    color: #9D7F4C;
    margin-bottom: 2px;
  }
  .secao-titulo {
    font-family: Georgia, 'Times New Roman', serif;
    font-size: 16px;
    font-weight: 600;
    color: #211C16;
    margin: 0 0 10px;
  }

  /* Tabela de procedimentos */
  table { width: 100%; font-size: 11.5px; border-collapse: collapse; border: 1px solid #E6DAC7; border-radius: 10px; overflow: hidden; }
  thead th {
    text-align: left;
    font-size: 9px;
    text-transform: uppercase;
    letter-spacing: 1.4px;
    color: #7D6B53;
    background: #FAF6EE;
    border-bottom: 1px solid #DFD2BC;
    padding: 9px 10px;
  }
  td { padding: 9px 10px; border-bottom: 1px solid #EFE7DA; color: #2B241D; vertical-align: top; }
  tbody tr:last-child td { border-bottom: none; }
  tbody tr { page-break-inside: avoid; break-inside: avoid; }
  th:last-child, td:last-child, th:nth-child(2), td:nth-child(2) { text-align: right; white-space: nowrap; }
  .proc-desc { font-size: 9.5px; color: #766959; margin-top: 2px; line-height: 1.35; }
  .badge-bonus {
    display: inline-block;
    background: #ECFDF5;
    border: 1px solid #A7F3D0;
    color: #065F46;
    font-size: 9.5px;
    font-weight: 700;
    padding: 2px 8px;
    border-radius: 999px;
  }

  /* Resumo de investimento */
  .investimento-box {
    margin-top: 14px;
    background: #FAF6EE;
    border: 1px solid #DFD2BC;
    border-radius: 12px;
    padding: 12px 16px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 16px;
    page-break-inside: avoid;
    break-inside: avoid;
  }
  .investimento-linhas { font-size: 10.5px; color: #5E5447; line-height: 1.6; }
  .investimento-total { text-align: right; }
  .investimento-total span { display: block; font-size: 9px; text-transform: uppercase; letter-spacing: 1.4px; color: #8E7142; }
  .investimento-total strong { font-size: 20px; font-weight: 700; color: #211C16; white-space: nowrap; }

  /* Cartões de propostas comerciais */
  .propostas-lista { display: flex; flex-direction: column; gap: 10px; }
  .proposta-card {
    background: #FFFDF9;
    border: 1px solid #E4D7C1;
    border-radius: 12px;
    padding: 12px 15px;
    page-break-inside: avoid;
    break-inside: avoid;
  }
  .proposta-recomendada { background: #FBF6EB; border-color: #B5935A; }
  .proposta-aprovada { background: #F4FAF6; border-color: #86EFAC; }
  .proposta-topo { display: flex; justify-content: space-between; align-items: flex-start; gap: 14px; }
  .proposta-titulo { font-size: 12.5px; font-weight: 700; color: #211C16; margin-top: 4px; }
  .proposta-valor-box { text-align: right; white-space: nowrap; }
  .proposta-destaque { font-size: 14.5px; font-weight: 700; color: #211C16; }
  .proposta-sub { font-size: 10px; color: #6B5F50; margin-top: 2px; }
  .proposta-detalhe {
    margin-top: 8px;
    padding-top: 7px;
    border-top: 1px solid #EFE6D7;
    font-size: 10.5px;
    color: #4E4438;
    line-height: 1.45;
  }

  .pill {
    display: inline-block;
    font-size: 8.5px;
    font-weight: 700;
    padding: 2px 8px;
    border-radius: 999px;
    margin-right: 4px;
    letter-spacing: 0.4px;
  }
  .pill-dourada { background: #F3E6C9; color: #7D6031; border: 1px solid #D8BE8C; }
  .pill-verde { background: #ECFDF5; color: #065F46; border: 1px solid #A7F3D0; }

  .bloco-obs {
    margin-top: 16px;
    background: #FAF6EE;
    border-left: 3px solid #B5935A;
    border-radius: 0 10px 10px 0;
    padding: 10px 14px;
    font-size: 10.5px;
    color: #4E4438;
    line-height: 1.55;
    page-break-inside: avoid;
    break-inside: avoid;
  }
  .bloco-obs h4 { margin: 0 0 4px; font-size: 9.5px; text-transform: uppercase; letter-spacing: 1.4px; color: #8E7142; }

  .bloco-aprovacao-oficial {
    margin-top: 20px;
    border: 1px solid #A7F3D0;
    background: #F4FAF6;
    border-radius: 12px;
    padding: 14px 16px;
    page-break-inside: avoid;
    break-inside: avoid;
  }
  .aprovacao-topo { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #D1FAE5; padding-bottom: 7px; margin-bottom: 9px; }
  .aprovacao-titulo { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.8px; color: #064E3B; }
  .aprovacao-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 14px; font-size: 10px; color: #1F2937; line-height: 1.5; }
  .aprovacao-nota { margin-top: 9px; padding-top: 6px; border-top: 1px dashed #A7F3D0; font-size: 9px; color: #4B5563; font-style: italic; }

  .assinaturas { display: flex; gap: 44px; margin-top: 38px; page-break-inside: avoid; break-inside: avoid; }
  .assinaturas > div { flex: 1; text-align: center; }
  .linha { border-top: 1px solid #B5935A; margin-bottom: 7px; }
  .assinaturas .nome { font-size: 11px; font-weight: 700; color: #211C16; }
  .assinaturas .doc-id { font-size: 9.5px; color: #6B5F50; margin-top: 2px; }

  .rodape {
    margin-top: 24px;
    padding-top: 10px;
    border-top: 1px solid #E6DAC7;
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 8.5px;
    color: #8A7D6B;
    page-break-inside: avoid;
    break-inside: avoid;
  }
  .rodape-slogan { font-family: Georgia, 'Times New Roman', serif; font-style: italic; font-size: 10px; color: #8E7142; }
  @media print { body { padding: 0; } }
</style></head>
<body>
  <div class="doc">
    <div class="topo-boutique">
      <div class="brand">
        <img src="${escapeHtml(logoSrc)}" alt="Logotipo oficial da clínica" />
        <div class="clinica-info">
          <h1>${escapeHtml(emissor)}</h1>
          <div class="slogan">Lapidando sorrisos.</div>
          ${o.dentistaNome ? `<p>${escapeHtml(o.dentistaNome)}${o.dentistaCro ? ` • ${escapeHtml(o.dentistaCro)}` : ''}</p>` : o.dentistaCro ? `<p>${escapeHtml(o.dentistaCro)}</p>` : ''}
          ${clinica.cnpj ? `<p>${identificarTipoDocumento(clinica.cnpj) === 'cpf' ? 'CPF' : 'CNPJ'}: ${escapeHtml(clinica.cnpj)}</p>` : ''}
          ${clinica.endereco ? `<p>${escapeHtml(clinica.endereco)}</p>` : ''}
          ${clinica.telefone || clinica.email ? `<p>${[clinica.telefone ? `Tel: ${clinica.telefone}` : '', clinica.email || ''].filter(Boolean).map(escapeHtml).join(' • ')}</p>` : ''}
        </div>
      </div>
      <div class="meta">
        Emitido em<br/><strong>${escapeHtml(dataFmt)}</strong>
        ${o.validade ? `<div style="margin-top:6px">Válido até<br/><strong>${escapeHtml(new Date(o.validade).toLocaleDateString('pt-BR'))}</strong></div>` : ''}
        ${o.versao && o.versao > 1 ? `<div style="margin-top:4px;color:#8E7142;font-weight:600;">Versão ${o.versao}</div>` : ''}
      </div>
    </div>

    <div class="hero-proposta">
      <div>
        <div class="hero-kicker">${isAprovado ? 'Proposta comercial aprovada' : 'Seu novo sorriso começa aqui'}</div>
        <h2 class="hero-titulo">${escapeHtml(o.titulo || 'Plano de Tratamento')}</h2>
        <p class="hero-sub">Cada detalhe foi planejado para valorizar sua beleza e respeitar sua individualidade.</p>
      </div>
      ${o.pacienteNome ? `<div class="paciente-box"><span>Paciente</span><strong>${escapeHtml(o.pacienteNome)}</strong>${o.pacienteCpf ? `<div>CPF: ${escapeHtml(o.pacienteCpf)}</div>` : ''}</div>` : ''}
    </div>

    <div class="secao">
      <div class="secao-kicker">Seu plano de tratamento</div>
      <h3 class="secao-titulo">Procedimentos planejados</h3>
      <table>
        <thead><tr><th>Procedimento</th><th>Qtd</th><th>Valor</th></tr></thead>
        <tbody>
          ${itensNorm
            .map(
              (i) =>
                `<tr><td><strong>${escapeHtml(i.nome)}</strong>${i.descricao ? `<div class="proc-desc">${escapeHtml(i.descricao)}</div>` : ''}</td><td>${i.quantidade}x</td><td>${
                  i.bonus
                    ? '<span class="badge-bonus">Cortesia / Bônus</span>'
                    : escapeHtml(money(i.totalItem))
                }</td></tr>`
            )
            .join('')}
        </tbody>
      </table>
    </div>

    ${
      o.ocultarValorTotal
        ? `
      <div class="bloco-obs">
        <h4>Proposta com opções alternativas de tratamento</h4>
        Este orçamento apresenta opções terapêuticas alternativas para o mesmo protocolo clínico. Os valores estão discriminados individualmente acima para sua livre decisão, sem soma cumulativa de opções excludentes.
      </div>
    `
        : `
      <div class="investimento-box">
        <div class="investimento-linhas">
          <div><strong>Subtotal dos procedimentos:</strong> ${escapeHtml(money(subtotal))}</div>
          ${o.desconto > 0 ? `<div style="color:#065F46;"><strong>Desconto aplicado:</strong> - ${escapeHtml(money(o.desconto))}</div>` : ''}
        </div>
        <div class="investimento-total">
          <span>Investimento base</span>
          <strong>${escapeHtml(money(o.total))}</strong>
        </div>
      </div>
    `
    }

    ${blocoFormasPagamentoHtml}
    ${o.observacoes ? `<div class="bloco-obs"><h4>Orientações e informações importantes</h4>${escapeHtml(o.observacoes).replace(/\n/g, '<br/>')}</div>` : ''}

    ${blocoAssinaturasHtml}

    <div class="rodape">
      <span class="rodape-slogan">Lapidando sorrisos.</span>
      <span>${escapeHtml(emissor)} • Gerado eletronicamente em ${escapeHtml(new Date().toLocaleString('pt-BR'))}</span>
    </div>
  </div>
</body></html>`;

  return html;
};

export const gerarOrcamentoPdf = async (o: OrcamentoPdf, clinica: ClinicaInfo = {}) => {
  const data = o.criadoEm ? new Date(o.criadoEm) : new Date();
  const dataFmt = isNaN(data.getTime()) ? new Date().toLocaleDateString('pt-BR') : data.toLocaleDateString('pt-BR');
  const html = construirHtmlOrcamento(o, clinica);
  return downloadHtmlAsPdf(html, `orcamento-${o.pacienteNome || 'paciente'}-${dataFmt.replace(/\//g, '-')}`);
};
