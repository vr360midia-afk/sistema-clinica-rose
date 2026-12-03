import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/context/AuthContext';
import { toast } from 'sonner';
import {
  ConfiguracoesMaquinasCartao,
  OperadoraCartao,
  ResultadoCalculoTaxaCartao,
} from '@/types/maquinasCartao';

const STORAGE_KEY_PREFIX = 'sistema_clinica_maquinas_cartao_';

export const getStorageKey = (clinicaId?: string | null): string => {
  return `${STORAGE_KEY_PREFIX}${clinicaId || 'padrao'}`;
};

export const OPERADORAS_PADRAO: OperadoraCartao[] = [
  {
    id: 'infinitepay',
    nome: 'InfinitePay',
    ativa: true,
    padrao: true,
    cor: '#00D084',
    taxas: {
      debito: 1.38,
      creditoAVista: 3.15,
      parcelado: {
        2: 5.39,
        3: 6.44,
        4: 7.48,
        5: 8.52,
        6: 9.55,
        7: 10.57,
        8: 11.59,
        9: 12.60,
        10: 13.60,
        11: 14.59,
        12: 15.58,
        18: 18.90,
      },
      taxaFixaTransacao: 0,
    },
    observacoes: 'Recebimento no dia útil seguinte / na hora conforme plano InfinitePay.',
  },
  {
    id: 'pagbank',
    nome: 'PagBank',
    ativa: true,
    padrao: false,
    cor: '#00A868',
    taxas: {
      debito: 1.99,
      creditoAVista: 3.19,
      parcelado: {
        2: 5.49,
        3: 6.79,
        4: 7.99,
        5: 9.29,
        6: 10.49,
        7: 11.79,
        8: 12.99,
        9: 14.19,
        10: 15.39,
        11: 16.59,
        12: 17.89,
        18: 22.49,
      },
      taxaFixaTransacao: 0,
    },
    observacoes: 'Taxas padrão PagBank / PagSeguro com recebimento na hora ou 30 dias.',
  },
];

export const getDefaultConfigMaquinas = (): ConfiguracoesMaquinasCartao => {
  return {
    operadoraPadraoId: 'infinitepay',
    lancarTaxaComoDespesa: true,
    categoriaDespesaPadrao: 'Taxas de Cartão',
    operadoras: OPERADORAS_PADRAO,
  };
};

export const carregarConfiguracoesMaquinasSync = (
  clinicaId?: string | null
): ConfiguracoesMaquinasCartao => {
  const padrao = getDefaultConfigMaquinas();
  try {
    const key = getStorageKey(clinicaId);
    const salvo =
      localStorage.getItem(key) ||
      localStorage.getItem(STORAGE_KEY_PREFIX + 'padrao');
    if (salvo) {
      const parsed = JSON.parse(salvo);
      // Garante mesclagem com operadoras novas se houver
      const operadorasSalvas: OperadoraCartao[] = Array.isArray(parsed.operadoras)
        ? parsed.operadoras
        : [];

      // Garante que pelo menos PagBank e InfinitePay existam
      const operadorasFinais = [...operadorasSalvas];
      for (const opPadrao of OPERADORAS_PADRAO) {
        if (!operadorasFinais.some((o) => o.id === opPadrao.id)) {
          operadorasFinais.push(opPadrao);
        }
      }

      return {
        ...padrao,
        ...parsed,
        operadoras: operadorasFinais,
      };
    }
  } catch (err) {
    console.error('Erro ao ler configuracoes de maquinas do localStorage:', err);
  }
  return padrao;
};

/**
 * Calcula a taxa de cartão e o valor líquido baseado na operadora, parcelas e valor bruto.
 */
export const calcularTaxaCartao = (
  operadora: OperadoraCartao | null | undefined,
  parcelas: number,
  valorBruto: number,
  isDebito = false
): ResultadoCalculoTaxaCartao => {
  const qtdParcelas = Math.max(1, parcelas || 1);
  const nomeOperadora = operadora?.nome || 'Cartão';
  const opId = operadora?.id || 'manual';

  if (!operadora || valorBruto <= 0) {
    return {
      operadoraId: opId,
      operadoraNome: nomeOperadora,
      valorBruto,
      parcelas: qtdParcelas,
      taxaPercentual: 0,
      taxaValor: 0,
      valorLiquido: valorBruto,
      valorParcelaBruto: valorBruto / qtdParcelas,
      valorParcelaLiquido: valorBruto / qtdParcelas,
    };
  }

  let taxaPerc = 0;
  if (isDebito) {
    taxaPerc = Number(operadora.taxas?.debito || 0);
  } else if (qtdParcelas === 1) {
    taxaPerc = Number(operadora.taxas?.creditoAVista || 0);
  } else {
    const taxaConfigurada = operadora.taxas?.parcelado?.[qtdParcelas];
    if (taxaConfigurada !== undefined) {
      taxaPerc = Number(taxaConfigurada);
    } else {
      // Se não configurou a parcela específica, interpola ou usa taxa aproximada
      const chaves = Object.keys(operadora.taxas?.parcelado || {})
        .map(Number)
        .sort((a, b) => a - b);
      if (chaves.length > 0) {
        const maior = chaves[chaves.length - 1];
        taxaPerc = Number(operadora.taxas.parcelado[maior] || 0);
      }
    }
  }

  const taxaFixa = Number(operadora.taxas?.taxaFixaTransacao || 0);
  const taxaValor = Number(((valorBruto * (taxaPerc / 100)) + taxaFixa).toFixed(2));
  const valorLiquido = Math.max(0, Number((valorBruto - taxaValor).toFixed(2)));

  return {
    operadoraId: opId,
    operadoraNome: nomeOperadora,
    valorBruto,
    parcelas: qtdParcelas,
    taxaPercentual: taxaPerc,
    taxaValor,
    valorLiquido,
    valorParcelaBruto: Number((valorBruto / qtdParcelas).toFixed(2)),
    valorParcelaLiquido: Number((valorLiquido / qtdParcelas).toFixed(2)),
  };
};

/**
 * Identifica se um texto de orçamento ou descrição faz referência a PagBank, InfinitePay ou outra operadora.
 */
export const identificarOperadoraEmTexto = (
  texto: string,
  operadoras: OperadoraCartao[],
  operadoraPadraoId?: string
): OperadoraCartao | undefined => {
  const t = (texto || '').toLowerCase();
  if (t.includes('pagbank') || t.includes('pagseguro') || t.includes('pag bank')) {
    return operadoras.find((o) => o.id === 'pagbank');
  }
  if (
    t.includes('infinitepay') ||
    t.includes('infinity pay') ||
    t.includes('infinite pay') ||
    t.includes('infinity')
  ) {
    return operadoras.find((o) => o.id === 'infinitepay');
  }
  for (const op of operadoras) {
    if (t.includes(op.nome.toLowerCase())) {
      return op;
    }
  }
  return operadoras.find((o) => o.id === operadoraPadraoId) || operadoras[0];
};

/**
 * Converte string numérica aceitando tanto padrão brasileiro ("1.234,56", "13,6")
 * quanto padrão decimal com ponto ("13.6", "54.40", "2.5"), sem jamais apagar o ponto decimal!
 */
export const parseNumeroFlexivelCartao = (raw?: string | number | null): number => {
  if (typeof raw === 'number') return isNaN(raw) ? 0 : raw;
  if (!raw) return 0;
  const limpo = String(raw).trim().replace(/[^\d.,-]/g, '');
  if (!limpo) return 0;
  if (limpo.includes(',')) {
    return parseFloat(limpo.replace(/\./g, '').replace(',', '.')) || 0;
  }
  const partes = limpo.split('.');
  // Se houver vários pontos (ex: 1.000.000) ou exatamente 3 dígitos após um ponto (ex: 1.000), trata como separador de milhar
  if (partes.length > 2 || (partes.length === 2 && partes[1].length === 3)) {
    return parseFloat(limpo.replace(/\./g, '')) || 0;
  }
  // Caso contrário, o ponto é separador decimal (ex: "13.6", "2.5", "54.40")
  return parseFloat(limpo) || 0;
};

/**
 * Extrai detalhes da transação de cartão (operadora, parcelas, débito/crédito) de uma string de forma segura.
 */
export const extrairDetalhesCartaoDeTexto = (
  texto: string,
  operadoras: OperadoraCartao[],
  operadoraPadraoId?: string
) => {
  const isDebito = /d[eé]bito/i.test(texto);
  const parcXMatch = texto.match(/(\d{1,2})\s*x\b/i);
  const parcBarraMatch = texto.match(/\(\s*\d{1,2}\s*\/\s*(\d{1,2})\b/);
  const parcelas = parcXMatch
    ? Math.max(1, parseInt(parcXMatch[1], 10))
    : (parcBarraMatch ? Math.max(1, parseInt(parcBarraMatch[1], 10)) : 1);
  const isCartao = /cart[aã]o|cr[eé]dito|d[eé]bito/i.test(texto);
  const operadora = identificarOperadoraEmTexto(texto, operadoras, operadoraPadraoId);

  // Extrai taxa manual em R$ ou % caso esteja gravada no texto (ex: [taxa: R$ 544,00 / 13.6%] ou [taxa: 2.5%])
  let taxaValor: number | undefined = undefined;
  let taxaPercentual: number | undefined = undefined;

  const taxaValMatch =
    texto.match(/\[taxa:\s*(?:r\$)?\s*([\d.,]+)(?:\s*\/\s*([\d.,]+)%)?\]/i) ||
    texto.match(/(?:taxa|tarifa):\s*(?:r\$)?\s*([\d.,]+)/i);
  if (taxaValMatch) {
    const numVal = parseNumeroFlexivelCartao(taxaValMatch[1]);
    if (!isNaN(numVal) && numVal >= 0) {
      taxaValor = numVal;
    }
    if (taxaValMatch[2]) {
      const numPerc = parseNumeroFlexivelCartao(taxaValMatch[2]);
      if (!isNaN(numPerc) && numPerc >= 0 && numPerc < 50) {
        taxaPercentual = numPerc;
      }
    }
  }

  if (taxaPercentual === undefined) {
    const taxaPercMatch = texto.match(/(?:taxa|tarifa):\s*([\d.,]+)%/i);
    if (taxaPercMatch) {
      const numPerc = parseNumeroFlexivelCartao(taxaPercMatch[1]);
      if (!isNaN(numPerc) && numPerc >= 0 && numPerc < 50) {
        taxaPercentual = numPerc;
      }
    }
  }

  return {
    isCartao,
    isDebito,
    parcelas,
    operadora,
    taxaValor,
    taxaPercentual,
  };
};

/**
 * Sanitiza e recalcula com segurança a taxa de cartão de uma transação individual,
 * corrigindo anomalias herdadas (ex: percentual 136% por perda de ponto decimal em 13.6%,
 * ou taxa total de 10x aplicada integralmente em uma única parcela de 1/10).
 */
export const sanitizarTaxaCartaoTransacao = (
  t: any,
  operadoras: OperadoraCartao[] = [],
  operadoraPadrao?: OperadoraCartao
): {
  valorBruto: number;
  parcelas: number;
  taxaPerc: number;
  taxaValor: number;
  valorLiquido: number;
  anomaliaCorrigida: boolean;
} => {
  const valorBruto = Number(t?.valor || 0);
  const desc = String(t?.descricao || '');
  const parcBarraMatch = desc.match(/\(\s*\d{1,2}\s*\/\s*(\d{1,2})\b/);
  const parcXMatch = desc.match(/(\d{1,2})\s*x\b/i);
  const parcelasDetectadas = Math.max(
    1,
    parseInt(t?.parcelas, 10) ||
      (parcBarraMatch ? parseInt(parcBarraMatch[1], 10) : 0) ||
      (parcXMatch ? parseInt(parcXMatch[1], 10) : 0) ||
      1
  );

  let taxaPerc = Number(t?.taxaCartaoPercentual || 0);
  let taxaValor = Number(t?.taxaCartaoValor || 0);
  let valorLiquido = Number(t?.valorLiquido || 0);
  let anomaliaCorrigida = false;

  const taxaPercAbsurda = taxaPerc >= 45;
  const taxaValorAbsurda = valorBruto > 0 && taxaValor >= valorBruto * 0.45;

  if (valorBruto > 0 && (taxaPercAbsurda || taxaValorAbsurda)) {
    anomaliaCorrigida = true;
    // 1. Tenta recuperar o percentual real se foi multiplicado por 10/100 por perda de ponto decimal (ex: 136 -> 13.6)
    let percRecuperado = 0;
    if (taxaPerc >= 45 && taxaPerc < 450) {
      percRecuperado = Number((taxaPerc / 10).toFixed(2));
    } else if (taxaPerc >= 450 && taxaPerc < 4500) {
      percRecuperado = Number((taxaPerc / 100).toFixed(2));
    } else if (taxaPerc > 0 && taxaPerc < 45) {
      percRecuperado = taxaPerc;
    }

    // 2. Se há parcela (i/N) e taxaValor parece ser a taxa total de N parcelas (ex: 544 / 10 = 54.40)
    if (parcBarraMatch && parcelasDetectadas > 1 && taxaValor > 0) {
      const taxaDividida = Number((taxaValor / parcelasDetectadas).toFixed(2));
      const percDividido = Number(((taxaDividida / valorBruto) * 100).toFixed(2));
      if (percDividido > 0 && percDividido < 45) {
        taxaValor = taxaDividida;
        taxaPerc = percRecuperado > 0 && Math.abs(percRecuperado - percDividido) <= 0.5 ? percRecuperado : percDividido;
        valorLiquido = Math.max(0, Number((valorBruto - taxaValor).toFixed(2)));
        return { valorBruto, parcelas: parcelasDetectadas, taxaPerc, taxaValor, valorLiquido, anomaliaCorrigida };
      }
    }

    // 3. Se recuperou um percentual válido (ex: 13.6%), aplica sobre o valor da parcela
    if (percRecuperado > 0 && percRecuperado < 45) {
      taxaPerc = percRecuperado;
      taxaValor = Number(((valorBruto * taxaPerc) / 100).toFixed(2));
      valorLiquido = Math.max(0, Number((valorBruto - taxaValor).toFixed(2)));
      return { valorBruto, parcelas: parcelasDetectadas, taxaPerc, taxaValor, valorLiquido, anomaliaCorrigida };
    }

    // 4. Fallback: recalcula pela tabela real da operadora
    const op = identificarOperadoraEmTexto(desc, operadoras, t?.operadoraCartao || operadoraPadrao?.id) || operadoraPadrao;
    const isDeb = /d[eé]bito/i.test(desc);
    const calc = calcularTaxaCartao(op, parcelasDetectadas, valorBruto, isDeb);
    taxaPerc = calc.taxaPercentual;
    taxaValor = calc.taxaValor;
    valorLiquido = calc.valorLiquido;
    return { valorBruto, parcelas: parcelasDetectadas, taxaPerc, taxaValor, valorLiquido, anomaliaCorrigida };
  }

  // Se não havia taxa salva, calcula dinamicamente pela operadora
  if (taxaValor <= 0 && valorBruto > 0) {
    const op = identificarOperadoraEmTexto(desc, operadoras, t?.operadoraCartao || operadoraPadrao?.id) || operadoraPadrao;
    const isDeb = /d[eé]bito/i.test(desc);
    const calc = calcularTaxaCartao(op, parcelasDetectadas, valorBruto, isDeb);
    taxaPerc = calc.taxaPercentual;
    taxaValor = calc.taxaValor;
    valorLiquido = calc.valorLiquido;
  } else {
    if (taxaPerc <= 0 && valorBruto > 0 && taxaValor > 0) {
      taxaPerc = Number(((taxaValor / valorBruto) * 100).toFixed(2));
    }
    if (valorLiquido <= 0 || Math.abs((valorBruto - taxaValor) - valorLiquido) > 0.05) {
      valorLiquido = Math.max(0, Number((valorBruto - taxaValor).toFixed(2)));
    }
  }

  return {
    valorBruto,
    parcelas: parcelasDetectadas,
    taxaPerc,
    taxaValor,
    valorLiquido,
    anomaliaCorrigida,
  };
};

export const useMaquinasCartao = () => {
  const { clinicaId } = useAuth();
  const [config, setConfig] = useState<ConfiguracoesMaquinasCartao>(() =>
    carregarConfiguracoesMaquinasSync(clinicaId)
  );
  const [loading, setLoading] = useState(true);
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(() => {
    setLoading(true);
    const dados = carregarConfiguracoesMaquinasSync(clinicaId);
    setConfig(dados);
    setLoading(false);
  }, [clinicaId]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  // Sincronização entre abas e componentes
  useEffect(() => {
    const handleStorageChange = () => carregar();
    window.addEventListener('maquinas-cartao-config-updated', handleStorageChange);
    return () =>
      window.removeEventListener('maquinas-cartao-config-updated', handleStorageChange);
  }, [carregar]);

  const salvarConfig = async (
    novosDados: Partial<ConfiguracoesMaquinasCartao>
  ): Promise<boolean> => {
    try {
      setSalvando(true);
      const atualizados: ConfiguracoesMaquinasCartao = {
        ...config,
        ...novosDados,
      };

      const key = getStorageKey(clinicaId);
      localStorage.setItem(key, JSON.stringify(atualizados));
      localStorage.setItem(
        STORAGE_KEY_PREFIX + 'padrao',
        JSON.stringify(atualizados)
      );

      setConfig(atualizados);
      window.dispatchEvent(new Event('maquinas-cartao-config-updated'));
      toast.success('Taxas e configurações das máquinas salvas com sucesso!');
      return true;
    } catch (err: any) {
      console.error('Erro ao salvar taxas de máquinas de cartão:', err);
      toast.error('Erro ao salvar taxas de cartão');
      return false;
    } finally {
      setSalvando(false);
    }
  };

  const atualizarTaxasOperadora = async (
    operadoraId: string,
    novasTaxas: Partial<OperadoraCartao['taxas']>,
    dadosExtras?: Partial<OperadoraCartao>
  ): Promise<boolean> => {
    const novasOperadoras = config.operadoras.map((op) => {
      if (op.id !== operadoraId) return op;
      return {
        ...op,
        ...dadosExtras,
        taxas: {
          ...op.taxas,
          ...novasTaxas,
          parcelado: {
            ...op.taxas.parcelado,
            ...(novasTaxas.parcelado || {}),
          },
        },
      };
    });

    return salvarConfig({ operadoras: novasOperadoras });
  };

  const adicionarOperadora = async (novaOp: OperadoraCartao): Promise<boolean> => {
    const idNormalizado = novaOp.id.trim().toLowerCase().replace(/\s+/g, '_');
    if (config.operadoras.some((o) => o.id.toLowerCase() === idNormalizado)) {
      toast.error('Já existe uma máquina com esse identificador ou nome.');
      return false;
    }
    const opFormatada: OperadoraCartao = {
      ...novaOp,
      id: idNormalizado,
      isCustom: true,
      ativa: novaOp.ativa !== false,
      cor: novaOp.cor || '#3b82f6',
      taxas: {
        debito: Number(novaOp.taxas?.debito || 0),
        creditoAVista: Number(novaOp.taxas?.creditoAVista || 0),
        parcelado: novaOp.taxas?.parcelado || {},
        taxaFixaTransacao: Number(novaOp.taxas?.taxaFixaTransacao || 0),
      },
    };
    const novas = [...config.operadoras, opFormatada];
    return salvarConfig({ operadoras: novas });
  };

  const removerOperadora = async (operadoraId: string): Promise<boolean> => {
    if (operadoraId === 'pagbank' || operadoraId === 'infinitepay') {
      toast.error('As operadoras PagBank e InfinitePay são padrão do sistema e não podem ser excluídas (você pode desativá-las).');
      return false;
    }
    const novas = config.operadoras.filter((o) => o.id !== operadoraId);
    let novaPadrao = config.operadoraPadraoId;
    if (novaPadrao === operadoraId) {
      novaPadrao = novas[0]?.id || 'infinitepay';
    }
    return salvarConfig({ operadoras: novas, operadoraPadraoId: novaPadrao });
  };

  const restaurarPadrao = async () => {
    const padrao = getDefaultConfigMaquinas();
    await salvarConfig(padrao);
    toast.info('Taxas redefinidas para os valores padrão de PagBank e InfinitePay.');
  };

  const operadorasAtivas = config.operadoras.filter((o) => o.ativa !== false);
  const operadoraPadrao =
    operadorasAtivas.find((o) => o.id === config.operadoraPadraoId) ||
    operadorasAtivas[0] ||
    config.operadoras[0];

  return {
    config,
    operadoras: config.operadoras,
    operadorasAtivas,
    operadoraPadrao,
    salvarConfig,
    atualizarTaxasOperadora,
    adicionarOperadora,
    removerOperadora,
    restaurarPadrao,
    calcularTaxa: (opId: string, parcelas: number, valor: number, isDebito?: boolean) => {
      const op = config.operadoras.find((o) => o.id === opId) || operadoraPadrao;
      return calcularTaxaCartao(op, parcelas, valor, isDebito);
    },
    loading,
    salvando,
  };
};

export default useMaquinasCartao;
