/**
 * V5.1 Experimental — Motor da Central de Saúde do Sistema (Frente E)
 *
 * Regras obrigatórias:
 * - Execução 100% SOB DEMANDA (ZERO polling contínuo / ZERO setInterval para evitar egress!).
 * - ZERO credenciais administrativas ou tokens de API expostos no frontend.
 * - Dados fictícios no protótipo + especificação das APIs oficiais para implementação futura via Edge Function Admin.
 * - Alertas automáticos de capacidade em 50% (atenção), 75% (alerta) e 90% (crítico).
 */

export type NivelAlertaCapacidade = 'ok' | 'atencao_50' | 'alerta_75' | 'critico_90';

export interface MetricaCapacidade {
  id: 'banco' | 'storage' | 'egress';
  nome: string;
  atualValor: number;
  limiteGratuito: number;
  unidade: 'MiB' | 'GB';
  percentual: number;
  nivel: NivelAlertaCapacidade;
  observacao: string;
}

export interface DiagnosticoSaudeSistema {
  geradoEmUtc: string;
  modo: 'prototipo_ficticio_sob_demanda';
  pollingAtivo: false;
  credenciaisExpostasNoFrontend: false;
  versoes: {
    producao: string;
    homologacaoV502: string;
    laboratorioV51: string;
  };
  capacidade: MetricaCapacidade[];
  crescimentoMensal: Array<{ mes: string; dbMiB: number; storageMiB: number; egressGB: number }>;
  tabelasPesadas: Array<{ tabela: string; tamanhoMiB: number; percentualDb: number; destaque: string }>;
  backups: {
    ultimoSnapshot: string;
    criptografia: string;
    integridadeSha256: 'verificada' | 'pendente';
    destino: string;
    dedupFisicaBackup: string;
  };
  ultimaVerificacaoIntegridade: {
    dataHoraBr: string;
    status: 'aprovada';
    contratosAssinadosIntactos: number;
    divergenciasBloqueantes: number;
  };
  segurancaBuckets: Array<{
    bucket: string;
    privado: boolean;
    politicasRlsMultitenant: number;
    chamadasGetPublicUrl: number;
    status: 'protegido' | 'revisar';
  }>;
  integracoes: Array<{
    nome: string;
    status: 'operacional' | 'assistido' | 'simulado';
    latenciaMs: number | null;
    apiFutura: string;
  }>;
}

export function avaliarNivelCapacidade(percentual: number): NivelAlertaCapacidade {
  if (percentual >= 90) return 'critico_90';
  if (percentual >= 75) return 'alerta_75';
  if (percentual >= 50) return 'atencao_50';
  return 'ok';
}

export function gerarDiagnosticoSaudeFicticio(simularCenario: 'atual' | 'alerta_50' | 'alerta_75' | 'critico_90' = 'atual'): DiagnosticoSaudeSistema {
  const presets = {
    atual: { dbMiB: 38.4, storageMiB: 132.12, egressGB: 0.92 },
    alerta_50: { dbMiB: 265.0, storageMiB: 540.0, egressGB: 2.75 },
    alerta_75: { dbMiB: 392.0, storageMiB: 790.0, egressGB: 3.95 },
    critico_90: { dbMiB: 468.0, storageMiB: 955.0, egressGB: 4.65 },
  }[simularCenario];

  const dbPct = Number(((presets.dbMiB / 500) * 100).toFixed(1));
  const stPct = Number(((presets.storageMiB / 1024) * 100).toFixed(1));
  const egPct = Number(((presets.egressGB / 5) * 100).toFixed(1));

  return {
    geradoEmUtc: new Date().toISOString(),
    modo: 'prototipo_ficticio_sob_demanda',
    pollingAtivo: false,
    credenciaisExpostasNoFrontend: false,
    versoes: {
      producao: 'V4.0.3-hotfix-seguranca (74f2d35)',
      homologacaoV502: 'V5.0.2-final (6ef122c — 443/443 PASS)',
      laboratorioV51: 'V5.1-experimental (laboratório isolado)',
    },
    capacidade: [
      {
        id: 'banco',
        nome: 'Banco de Dados PostgreSQL',
        atualValor: presets.dbMiB,
        limiteGratuito: 500,
        unidade: 'MiB',
        percentual: dbPct,
        nivel: avaliarNivelCapacidade(dbPct),
        observacao: 'Franquia Supabase Free: 500 MB. Base64 de logo em documentos_clinicos é o principal foco de economia em novos registros.',
      },
      {
        id: 'storage',
        nome: 'Supabase Storage (Cobrança Física Real)',
        atualValor: presets.storageMiB,
        limiteGratuito: 1024,
        unidade: 'MiB',
        percentual: stPct,
        nivel: avaliarNivelCapacidade(stPct),
        observacao: 'Franquia Supabase Free: 1 GB (sem deduplicação nativa). PDF vetorial reduz novos contratos em > 90%.',
      },
      {
        id: 'egress',
        nome: 'Tráfego de Saída (Egress Mensal)',
        atualValor: presets.egressGB,
        limiteGratuito: 5,
        unidade: 'GB',
        percentual: egPct,
        nivel: avaliarNivelCapacidade(egPct),
        observacao: 'Franquia Supabase Free: 5 GB/mês. Central de Saúde opera sob demanda (zero polling contínuo).',
      },
    ],
    crescimentoMensal: [
      { mes: '2026-08', dbMiB: 18.2, storageMiB: 24.5, egressGB: 0.65 },
      { mes: '2026-09', dbMiB: 22.8, storageMiB: 48.1, egressGB: 0.78 },
      { mes: '2026-10', dbMiB: 29.4, storageMiB: 86.4, egressGB: 1.12 },
      { mes: '2026-11', dbMiB: 35.9, storageMiB: 121.8, egressGB: 1.05 },
      { mes: '2026-12', dbMiB: presets.dbMiB, storageMiB: presets.storageMiB, egressGB: presets.egressGB },
    ],
    tabelasPesadas: [
      { tabela: 'documentos_clinicos (TOAST + dados)', tamanhoMiB: 19.69, percentualDb: 52.8, destaque: 'Logo Base64 repetida em registros legados; novos registros usam referência versionada' },
      { tabela: 'lixeira', tamanhoMiB: 0.41, percentualDb: 1.1, destaque: 'Retenção temporária segura' },
      { tabela: 'orcamentos', tamanhoMiB: 0.32, percentualDb: 0.9, destaque: 'Propostas estruturadas JSONB enxutas' },
      { tabela: 'documentos_paciente', tamanhoMiB: 0.30, percentualDb: 0.8, destaque: 'Metadados de anexos no Storage' },
      { tabela: 'transacoes', tamanhoMiB: 0.23, percentualDb: 0.6, destaque: 'Movimentações financeiras V4' },
    ],
    backups: {
      ultimoSnapshot: '2026-12-11T10-44-57-918Z (Fictício/Referência)',
      criptografia: 'AES-256-GCM (chave externa no cofre)',
      integridadeSha256: 'verificada',
      destino: 'Cópia local criptografada (ACL restrita — zero envio externo de dados reais)',
      dedupFisicaBackup: 'Ativa apenas no pool criptografado de backup (não reduz cobrança do Supabase Storage)',
    },
    ultimaVerificacaoIntegridade: {
      dataHoraBr: '11/12/2026 11:32 BRT',
      status: 'aprovada',
      contratosAssinadosIntactos: 35,
      divergenciasBloqueantes: 0,
    },
    segurancaBuckets: [
      {
        bucket: 'documentos-pacientes',
        privado: true,
        politicasRlsMultitenant: 4,
        chamadasGetPublicUrl: 0,
        status: 'protegido',
      },
    ],
    integracoes: [
      { nome: 'Supabase Auth / REST / Storage', status: 'operacional', latenciaMs: 99, apiFutura: 'RPC interna leve + Supabase Management API via Edge Function Admin' },
      { nome: 'Cloudflare Pages (Frontend SPA)', status: 'operacional', latenciaMs: 42, apiFutura: 'Cloudflare API v4 (read-only token em Secret de Edge Function)' },
      { nome: 'ViaCEP (CEP sem PII)', status: 'operacional', latenciaMs: 118, apiFutura: 'Consulta direta pública sob demanda (fallback manual)' },
      { nome: 'Portal Oficial CFO + ITI VALIDAR', status: 'assistido', latenciaMs: null, apiFutura: 'Fluxo assistido oficial sem scraping/credenciais' },
      { nome: 'Safeweb SignatureProviderAdapter', status: 'simulado', latenciaMs: 12, apiFutura: 'SafeID Integração / sDoc API via Edge Function + Webhook SecretKey' },
    ],
  };
}
