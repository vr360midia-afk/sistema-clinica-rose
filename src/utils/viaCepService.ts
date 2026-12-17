/**
 * V5.1 Experimental — Integração ViaCEP (Frente C)
 *
 * Regras de privacidade e resiliência:
 * - Envia EXCLUSIVAMENTE os 8 dígitos numéricos do CEP na URL pública do ViaCEP.
 * - NUNCA envia nome, CPF, telefone, e-mail ou qualquer dado pessoal do paciente.
 * - Timeout de 5s e fallback automático para preenchimento manual caso o serviço esteja indisponível.
 */

export interface EnderecoViaCep {
  cep: string;
  logradouro: string;
  complemento: string;
  bairro: string;
  localidade: string;
  uf: string;
  enderecoFormatado: string;
}

export interface ResultadoConsultaViaCep {
  ok: boolean;
  endereco?: EnderecoViaCep;
  motivo?: string;
  permiteManual: true;
}

export function normalizarCep(raw: string): string {
  return String(raw || '').replace(/\D/g, '').slice(0, 8);
}

export function formatarCepVisual(raw: string): string {
  const digits = normalizarCep(raw);
  if (digits.length <= 5) return digits;
  return `${digits.slice(0, 5)}-${digits.slice(5)}`;
}

export function montarEnderecoFormatado(dados: {
  logradouro?: string;
  numero?: string;
  complemento?: string;
  bairro?: string;
  localidade?: string;
  uf?: string;
  cep?: string;
}): string {
  const partes: string[] = [];
  if (dados.logradouro?.trim()) {
    partes.push(dados.numero?.trim() ? `${dados.logradouro.trim()}, ${dados.numero.trim()}` : dados.logradouro.trim());
  }
  if (dados.complemento?.trim()) partes.push(dados.complemento.trim());
  if (dados.bairro?.trim()) partes.push(dados.bairro.trim());
  if (dados.localidade?.trim() && dados.uf?.trim()) {
    partes.push(`${dados.localidade.trim()} - ${dados.uf.trim().toUpperCase()}`);
  } else if (dados.localidade?.trim()) {
    partes.push(dados.localidade.trim());
  }
  if (dados.cep?.trim()) {
    partes.push(`CEP ${formatarCepVisual(dados.cep)}`);
  }
  return partes.join(', ');
}

export async function consultarViaCep(
  cepRaw: string,
  fetchImpl: typeof fetch = fetch
): Promise<ResultadoConsultaViaCep> {
  const cep = normalizarCep(cepRaw);
  if (cep.length !== 8) {
    return {
      ok: false,
      motivo: 'Informe um CEP válido com 8 dígitos ou preencha o endereço manualmente.',
      permiteManual: true,
    };
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeout = controller ? setTimeout(() => controller.abort(), 5000) : null;

  try {
    // Somente os 8 dígitos do CEP são enviados — ZERO PII do paciente.
    const url = `https://viacep.com.br/ws/${cep}/json/`;
    const resp = await fetchImpl(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller?.signal,
    });

    if (!resp.ok) {
      return {
        ok: false,
        motivo: `Serviço ViaCEP indisponível (HTTP ${resp.status}). Preencha o endereço manualmente.`,
        permiteManual: true,
      };
    }

    const data = await resp.json();
    if (!data || data.erro) {
      return {
        ok: false,
        motivo: 'CEP não encontrado na base ViaCEP. Preencha o endereço manualmente.',
        permiteManual: true,
      };
    }

    const endereco: EnderecoViaCep = {
      cep: formatarCepVisual(data.cep || cep),
      logradouro: String(data.logradouro || '').trim(),
      complemento: String(data.complemento || '').trim(),
      bairro: String(data.bairro || '').trim(),
      localidade: String(data.localidade || '').trim(),
      uf: String(data.uf || '').trim().toUpperCase(),
      enderecoFormatado: montarEnderecoFormatado({
        logradouro: data.logradouro,
        complemento: data.complemento,
        bairro: data.bairro,
        localidade: data.localidade,
        uf: data.uf,
        cep: data.cep || cep,
      }),
    };

    return { ok: true, endereco, permiteManual: true };
  } catch {
    return {
      ok: false,
      motivo: 'Não foi possível consultar o ViaCEP agora. O preenchimento manual permanece liberado.',
      permiteManual: true,
    };
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}
