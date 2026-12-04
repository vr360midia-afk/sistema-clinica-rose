import { MetodoPagamento, TipoTransacao } from '@/types/shared';

export interface ResultadoValidacaoConta {
  valido: boolean;
  erro?: string;
}

export interface ParamsValidacaoContaSimples {
  contaId?: string | null;
  metodo?: MetodoPagamento | string | null;
  tipo?: TipoTransacao | string | null;
  operadoraCartaoId?: string | null;
}

export function validarSelecaoContaPagamento(
  params: ParamsValidacaoContaSimples
): ResultadoValidacaoConta {
  const contaLimpa = (params.contaId || '').trim();
  if (!contaLimpa) {
    return {
      valido: false,
      erro: 'Selecione de qual conta bancária ou cartão foi o pagamento.',
    };
  }

  const isReceita = (params.tipo || 'receita') === 'receita';
  if (isReceita && params.metodo === 'cartao') {
    const opLimpa = (params.operadoraCartaoId || '').trim();
    if (!opLimpa) {
      return {
        valido: false,
        erro: 'Selecione a máquina / operadora do cartão.',
      };
    }
  }

  return { valido: true };
}

export interface ParamsValidacaoMisto {
  valorPix: number;
  contaPixId?: string | null;
  valorCartao: number;
  contaCartaoId?: string | null;
  operadoraCartaoId?: string | null;
}

export function validarSelecaoPagamentoMisto(
  params: ParamsValidacaoMisto
): ResultadoValidacaoConta {
  if (params.valorPix > 0 && !(params.contaPixId || '').trim()) {
    return {
      valido: false,
      erro: 'Selecione a conta bancária ou cartão da parte em PIX.',
    };
  }

  if (params.valorCartao > 0 && !(params.contaCartaoId || '').trim()) {
    return {
      valido: false,
      erro: 'Selecione a conta bancária ou cartão da parte em Cartão.',
    };
  }

  if (params.valorCartao > 0 && !(params.operadoraCartaoId || '').trim()) {
    return {
      valido: false,
      erro: 'Selecione a máquina / operadora da parte em Cartão.',
    };
  }

  return { valido: true };
}

export interface FormaSplitValidavel {
  rotulo?: string;
  metodo: MetodoPagamento | string;
  valor: string | number;
  contaBancaria?: string | null;
  operadoraCartaoId?: string | null;
}

export function validarFormasSplitPagamento(
  formas: FormaSplitValidavel[],
  tipo: TipoTransacao = 'receita'
): ResultadoValidacaoConta {
  const formasAtivas = formas.filter((f) => Number(f.valor) > 0);
  if (formasAtivas.length === 0) {
    return {
      valido: false,
      erro: 'Informe o valor de pelo menos uma forma de pagamento.',
    };
  }

  for (let i = 0; i < formasAtivas.length; i += 1) {
    const forma = formasAtivas[i];
    const nomeForma = forma.rotulo?.trim() || `Forma ${i + 1}`;
    if (!(forma.contaBancaria || '').trim()) {
      return {
        valido: false,
        erro: `Selecione a conta bancária ou cartão em "${nomeForma}".`,
      };
    }
    if (tipo === 'receita' && forma.metodo === 'cartao' && !(forma.operadoraCartaoId || '').trim()) {
      return {
        valido: false,
        erro: `Selecione a máquina / operadora do cartão em "${nomeForma}".`,
      };
    }
  }

  return { valido: true };
}
