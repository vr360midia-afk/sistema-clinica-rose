import { useCallback, useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { broadcastTableChange } from '@/lib/queryClient';
import { MapaMensagensWhatsapp, setCacheMensagensWhatsapp } from '@/utils/mensagensWhatsappCentral';
import { ConfigInteligenciaFinanceira } from '@/utils/inteligenciaFinanceiraEngine';

export interface ConfiguracoesGerais {
  nomeClinica: string;
  logoUrl: string;
  cnpj: string;
  endereco: string;
  telefone: string;
  whatsappNumero: string;
  email: string;
  emailNotificacoes: boolean;
  whatsappLembretes: boolean;
  lembrete24h: boolean;
  lembrete2h: boolean;
  backupAutomatico: boolean;
  frequenciaBackup: string;
  geminiApiKey: string;
  geminiModel?: string;
  openaiApiKey: string;
  openaiModel: string;
  openaiSystemPrompt: string;
  mensagensWhatsappPadrao?: MapaMensagensWhatsapp;
  inteligenciaFinanceiraConfig?: ConfigInteligenciaFinanceira;
}

export const defaultConfiguracoes: ConfiguracoesGerais = {
  nomeClinica: 'Duracenski Odontologia',
  logoUrl: '',
  cnpj: '69.890.045/0001-85',
  endereco: 'JTR - Edifício Espanha - R. Comerc. José Pontes de Magalhães, 70 - Sl 405 - Jatiúca, Maceió - AL, 57036-250',
  telefone: '(82) 99740-0221',
  whatsappNumero: '(82) 99740-0221',
  email: 'contato@duracenskiodontologia.com.br',
  emailNotificacoes: true,
  whatsappLembretes: true,
  lembrete24h: true,
  lembrete2h: true,
  backupAutomatico: true,
  frequenciaBackup: 'diario',
  geminiApiKey: '',
  geminiModel: '',
  openaiApiKey: '',
  openaiModel: 'gpt-4o-mini',
  openaiSystemPrompt: '',
  mensagensWhatsappPadrao: {},
};

// Armazenamento local de contingência para chaves de IA caso o banco não tenha as colunas migradas
const getLocalAiConfig = (clinicaId: string): Record<string, string> | null => {
  try {
    const raw = localStorage.getItem(`config_ia_${clinicaId}`);
    return raw ? (JSON.parse(raw) as Record<string, string>) : null;
  } catch {
    return null;
  }
};

const setLocalAiConfig = (
  clinicaId: string,
  values: {
    openaiApiKey?: string;
    openaiModel?: string;
    openaiSystemPrompt?: string;
    geminiApiKey?: string;
    geminiModel?: string;
  }
) => {
  try {
    localStorage.setItem(`config_ia_${clinicaId}`, JSON.stringify(values));
  } catch (e) {
    console.error('Erro ao salvar IA no localStorage:', e);
  }
};

export const useConfiguracoes = () => {
  const { clinicaId } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [localDraft, setLocalDraft] = useState<ConfiguracoesGerais | null>(null);
  const [saving, setSaving] = useState(false);

  const queryKey = ['configuracoes', clinicaId] as const;

  const { data: queryData, isLoading: loading, refetch } = useQuery<ConfiguracoesGerais>({
    queryKey,
    enabled: Boolean(clinicaId),
    staleTime: 10 * 60 * 1000, // 10 min em memória compartilhada entre todos os módulos
    gcTime: 15 * 60 * 1000,
    queryFn: async () => {
      if (!clinicaId) return defaultConfiguracoes;
      const { data, error } = await supabase
        .from('configuracoes')
        .select('*')
        .eq('user_id', clinicaId)
        .maybeSingle();

      const localAi = getLocalAiConfig(clinicaId) || {};

      if (error) {
        toast({ title: 'Erro ao carregar configurações', description: error.message, variant: 'destructive' });
        return defaultConfiguracoes;
      }
      if (data) {
        const row = data as Record<string, unknown>;
        const mensagensMap =
          row.mensagens_whatsapp_padrao && typeof row.mensagens_whatsapp_padrao === 'object'
            ? (row.mensagens_whatsapp_padrao as MapaMensagensWhatsapp)
            : {};
        setCacheMensagensWhatsapp(clinicaId, mensagensMap);
        return {
          nomeClinica: (row.nome_clinica as string) || defaultConfiguracoes.nomeClinica,
          logoUrl: (row.logo_url as string) || '',
          cnpj: (row.cnpj as string) || defaultConfiguracoes.cnpj,
          endereco: (row.endereco as string) || defaultConfiguracoes.endereco,
          telefone: (row.telefone as string) || defaultConfiguracoes.telefone,
          whatsappNumero: (row.whatsapp_numero as string) || defaultConfiguracoes.whatsappNumero,
          email: (row.email as string) || defaultConfiguracoes.email,
          emailNotificacoes: Boolean(row.email_notificacoes),
          whatsappLembretes: Boolean(row.whatsapp_lembretes),
          lembrete24h: Boolean(row.lembrete_24h),
          lembrete2h: Boolean(row.lembrete_2h),
          backupAutomatico: Boolean(row.backup_automatico),
          frequenciaBackup: (row.frequencia_backup as string) || 'diario',
          geminiApiKey: (row.gemini_api_key as string) || localAi.geminiApiKey || '',
          geminiModel: (row.gemini_model as string) || localAi.geminiModel || '',
          openaiApiKey: (row.openai_api_key as string) || localAi.openaiApiKey || '',
          openaiModel: (row.openai_model as string) || localAi.openaiModel || 'gpt-4o-mini',
          openaiSystemPrompt: (row.openai_system_prompt as string) || localAi.openaiSystemPrompt || '',
          mensagensWhatsappPadrao: mensagensMap,
          inteligenciaFinanceiraConfig:
            row.inteligencia_financeira_config && typeof row.inteligencia_financeira_config === 'object'
              ? (row.inteligencia_financeira_config as ConfigInteligenciaFinanceira)
              : undefined,
        };
      }
      if (localAi.openaiApiKey || localAi.geminiApiKey) {
        return {
          ...defaultConfiguracoes,
          geminiApiKey: localAi.geminiApiKey || '',
          geminiModel: localAi.geminiModel || '',
          openaiApiKey: localAi.openaiApiKey || '',
          openaiModel: localAi.openaiModel || 'gpt-4o-mini',
          openaiSystemPrompt: localAi.openaiSystemPrompt || '',
        };
      }
      return defaultConfiguracoes;
    },
  });

  // Limpa rascunho local quando troca de clínica
  useEffect(() => {
    setLocalDraft(null);
  }, [clinicaId]);

  const configuracoes = localDraft ?? queryData ?? defaultConfiguracoes;

  const setConfiguracoes: React.Dispatch<React.SetStateAction<ConfiguracoesGerais>> = useCallback(
    (updater) => {
      setLocalDraft((prev) => {
        const base = prev ?? queryData ?? defaultConfiguracoes;
        return typeof updater === 'function' ? updater(base) : updater;
      });
    },
    [queryData]
  );

  const fetchConfiguracoes = useCallback(async () => {
    setLocalDraft(null);
    await refetch();
  }, [refetch]);

  const saveConfiguracoes = async (values: ConfiguracoesGerais) => {
    try {
      if (!clinicaId) {
        toast({ title: 'Erro', description: 'ID da clínica não encontrado', variant: 'destructive' });
        return false;
      }
      setSaving(true);

      // Sempre persiste configurações de IA localmente como contingência
      setLocalAiConfig(clinicaId, {
        openaiApiKey: values.openaiApiKey,
        openaiModel: values.openaiModel,
        openaiSystemPrompt: values.openaiSystemPrompt,
        geminiApiKey: values.geminiApiKey,
        geminiModel: values.geminiModel,
      });

      setCacheMensagensWhatsapp(clinicaId, values.mensagensWhatsappPadrao || {});

      // Monta o payload inicial completo
      const payload: Record<string, unknown> = {
        user_id: clinicaId,
        nome_clinica: values.nomeClinica,
        logo_url: values.logoUrl || null,
        cnpj: values.cnpj,
        endereco: values.endereco,
        telefone: values.telefone,
        whatsapp_numero: values.whatsappNumero || null,
        email: values.email,
        email_notificacoes: values.emailNotificacoes,
        whatsapp_lembretes: values.whatsappLembretes,
        lembrete_24h: values.lembrete24h,
        lembrete_2h: values.lembrete2h,
        backup_automatico: values.backupAutomatico,
        frequencia_backup: values.frequenciaBackup,
        openai_api_key: values.openaiApiKey || null,
        openai_model: values.openaiModel || null,
        openai_system_prompt: values.openaiSystemPrompt || null,
        gemini_api_key: values.geminiApiKey || null,
        gemini_model: values.geminiModel || null,
        mensagens_whatsapp_padrao: values.mensagensWhatsappPadrao || {},
        ...(values.inteligenciaFinanceiraConfig
          ? { inteligencia_financeira_config: values.inteligenciaFinanceiraConfig }
          : {}),
      };

      // Verifica se já existe registro de configurações para a clínica (evita erro 42P10 quando não há UNIQUE(user_id))
      const { data: existingRow } = await supabase
        .from('configuracoes')
        .select('id')
        .eq('user_id', clinicaId)
        .order('criado_em', { ascending: true })
        .limit(1)
        .maybeSingle();

      let saveError: { message?: string } | null = null;
      let tentativas = 0;

      // Loop resiliente: caso o banco retorne que uma coluna não existe no schema cache, remove e tenta novamente
      while (tentativas < 8) {
        tentativas++;
        const { error } = existingRow?.id
          ? await supabase
              .from('configuracoes')
              .update(payload as never)
              .eq('id', existingRow.id)
          : await supabase
              .from('configuracoes')
              .insert(payload as never);

        if (!error) {
          saveError = null;
          break;
        }

        saveError = error;
        const msg = error.message || '';

        // Detecta coluna ausente no schema cache
        const match = msg.match(/'([^']+)' column/i) || msg.match(/column ["']?([^"'\s]+)["']?/i);
        const missingCol = match ? match[1] : null;

        if (missingCol && missingCol in payload) {
          console.warn(`Coluna '${missingCol}' não encontrada no banco. Removendo do payload e tentando salvar novamente.`);
          delete payload[missingCol];
          continue;
        }

        // Se falhou por colunas e o regex não pegou o nome exato, remove todas as de IA conhecidas
        const aiCols = ['openai_api_key', 'openai_model', 'openai_system_prompt', 'gemini_api_key', 'gemini_model'];
        let strippedAny = false;
        aiCols.forEach((col) => {
          if (col in payload) {
            delete payload[col];
            strippedAny = true;
          }
        });

        if (strippedAny) {
          continue;
        }

        // Outro erro qualquer (permissão, rede, etc.)
        break;
      }

      setSaving(false);

      if (saveError) {
        toast({ title: 'Erro ao salvar configurações', description: saveError.message || 'Erro desconhecido', variant: 'destructive' });
        return false;
      }

      toast({ title: 'Configurações salvas!', description: 'Suas preferências foram atualizadas com sucesso.' });
      setLocalDraft(null);
      qc.setQueryData(queryKey, values);
      broadcastTableChange('configuracoes', clinicaId);
      return true;
    } catch (err: unknown) {
      setSaving(false);
      const errMsg = err instanceof Error ? err.message : String(err);
      toast({ title: 'Erro inesperado', description: errMsg, variant: 'destructive' });
      return false;
    }
  };

  return { configuracoes, setConfiguracoes, loading, saving, saveConfiguracoes, refetch: fetchConfiguracoes };
};
