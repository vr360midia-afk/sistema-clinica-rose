import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Sparkles, BrainCircuit, Loader2, Save, Check, Copy, Trash2, Clock, FilePlus2 } from 'lucide-react';
import { useDentalSystem } from '@/context/DentalSystemContext';
import { useConfiguracoes } from '@/hooks/useConfiguracoes';
import { toast } from 'sonner';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { traduzirErroGemini } from '@/services/geminiService';

interface ResumoIaSalvo {
  texto: string;
  data: string;
  modelo?: string;
}

export const PatientIA = ({ patient }: { patient: any }) => {
  const { anamneses, consultas, prontuarios, addProntuario } = useDentalSystem();
  const { configuracoes } = useConfiguracoes();
  const [loading, setLoading] = useState(false);
  const [salvandoProntuario, setSalvandoProntuario] = useState(false);
  const [salvoNoProntuario, setSalvoNoProntuario] = useState(false);

  const storageKey = patient?.id ? `resumo_ia_paciente_${patient.id}` : null;

  const [resumoData, setResumoData] = useState<ResumoIaSalvo | null>(() => {
    if (!patient?.id) return null;
    try {
      const cached = localStorage.getItem(`resumo_ia_paciente_${patient.id}`);
      if (cached) return JSON.parse(cached);
    } catch {}
    return null;
  });

  useEffect(() => {
    if (!patient?.id) {
      setResumoData(null);
      return;
    }
    try {
      const cached = localStorage.getItem(`resumo_ia_paciente_${patient.id}`);
      if (cached) {
        setResumoData(JSON.parse(cached));
      } else {
        setResumoData(null);
      }
    } catch {
      setResumoData(null);
    }
    setSalvoNoProntuario(false);
  }, [patient?.id]);

  const gerarResumoIA = async () => {
    const apiKey = (configuracoes?.geminiApiKey || import.meta.env.VITE_GEMINI_API_KEY || '').trim();
    
    if (!apiKey) {
      toast.error('Chave da API do Gemini não configurada.', { 
        description: 'Configure sua chave do Google Gemini em Configurações > APIs.' 
      });
      return;
    }

    setLoading(true);
    let modelTentado = 'gemini-3.8-flash';
    try {
      const rawModel = (configuracoes?.geminiModel || '').replace(/^models\//, '');
      const activeModel = !rawModel || /1\.5|2\.0|2\.5-flash/i.test(rawModel) ? 'gemini-3.8-flash' : rawModel;
      modelTentado = activeModel;

      const genAI = new GoogleGenerativeAI(apiKey);

      const pacienteAnamnese = anamneses.filter(a => a.pacienteId === patient.id);
      const pacienteConsultas = consultas.filter(c => c.pacienteId === patient.id);
      const pacienteProntuarios = prontuarios.filter(p => p.pacienteId === patient.id);

      const prompt = `Você é um dentista especialista avaliando o prontuário de um paciente chamado ${patient.nome}.
Com base nos seguintes dados clínicos, gere um resumo profissional e conciso (máximo 15 linhas) sobre a saúde bucal dele e sugira os próximos passos de tratamento de forma amigável.

Dados de Anamnese: ${JSON.stringify(pacienteAnamnese)}
Histórico de Consultas: ${JSON.stringify(pacienteConsultas)}
Anotações de Prontuário: ${JSON.stringify(pacienteProntuarios)}

Se houver doenças base como Diabetes ou Hipertensão, coloque um alerta em destaque no topo do resumo!`;

      let response;
      try {
        const model = genAI.getGenerativeModel({ model: activeModel });
        const result = await model.generateContent(prompt);
        response = await result.response;
      } catch (errPrimario: any) {
        console.warn(`Falha no modelo principal (${activeModel}), tentando fallback resiliente...`, errPrimario);
        const fallbackModel = activeModel !== 'gemini-3.8-flash' ? 'gemini-3.8-flash' : 'gemini-3.5-flash-lite';
        modelTentado = fallbackModel;
        const modelFallback = genAI.getGenerativeModel({ model: fallbackModel });
        const resultFallback = await modelFallback.generateContent(prompt);
        response = await resultFallback.response;
      }

      const novoTexto = response.text() || '';
      const novoRegistro: ResumoIaSalvo = {
        texto: novoTexto,
        data: new Date().toISOString(),
        modelo: modelTentado,
      };

      setResumoData(novoRegistro);
      setSalvoNoProntuario(false);

      if (storageKey) {
        try {
          localStorage.setItem(storageKey, JSON.stringify(novoRegistro));
        } catch {}
      }

      toast.success('Resumo gerado e preservado no histórico do paciente!');
    } catch (error: any) {
      const diag = traduzirErroGemini(error, undefined, modelTentado);
      toast.error('Erro ao gerar resumo da IA', { description: diag.error });
    } finally {
      setLoading(false);
    }
  };

  const salvarNoProntuario = async () => {
    if (!resumoData?.texto || !patient?.id) return;

    setSalvandoProntuario(true);
    try {
      await addProntuario({
        pacienteId: patient.id,
        data: new Date(),
        queixaPrincipal: 'Resumo Clínico & Avaliação IA (Gemini)',
        historiaDoenca: 'Síntese inteligente gerada a partir do histórico clínico pregressa e anamnese.',
        exameClinico: resumoData.texto,
        diagnostico: 'Avaliação Preliminar Consolidada por IA',
        planoTratamento: 'Ver condutas e recomendações sugeridas no resumo da IA.',
        observacoes: `Gerado automaticamente via Google Gemini (${resumoData.modelo || 'gemini-3.8-flash'}) em ${new Date().toLocaleDateString('pt-BR')} às ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}.`,
        procedimentosRealizados: [],
      });
      setSalvoNoProntuario(true);
      toast.success('Análise salva como evolução no prontuário do paciente com sucesso!');
    } catch (err: any) {
      toast.error('Erro ao salvar no prontuário', { description: err.message || 'Falha ao registrar' });
    } finally {
      setSalvandoProntuario(false);
    }
  };

  const copiarResumo = () => {
    if (!resumoData?.texto) return;
    navigator.clipboard.writeText(resumoData.texto);
    toast.success('Resumo copiado para a área de transferência!');
  };

  const descartarResumo = () => {
    setResumoData(null);
    setSalvoNoProntuario(false);
    if (storageKey) {
      try {
        localStorage.removeItem(storageKey);
      } catch {}
    }
    toast.info('Análise removida. Você pode gerar uma nova a qualquer momento.');
  };

  const dataFormatada = resumoData?.data
    ? new Date(resumoData.data).toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  return (
    <Card className="border-border bg-gradient-to-br from-indigo-50/50 to-purple-50/50 dark:from-indigo-950/20 dark:to-purple-950/20">
      <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <CardTitle className="text-md flex items-center gap-2 text-indigo-700 dark:text-indigo-400">
              <BrainCircuit className="h-5 w-5" />
              Assistente IA de Prontuário
            </CardTitle>
            {resumoData && (
              <Badge variant="secondary" className="text-[10px] bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-300">
                Salvo no histórico
              </Badge>
            )}
          </div>
          <CardDescription className="text-xs mt-0.5">
            {dataFormatada ? (
              <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
                <Clock className="h-3 w-3 inline" /> Última análise em {dataFormatada} {resumoData?.modelo ? `(${resumoData.modelo})` : ''}
              </span>
            ) : (
              'Análise inteligente e síntese do histórico do paciente'
            )}
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {resumoData && (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={copiarResumo}
                className="text-xs h-8 gap-1.5 border-indigo-200 text-indigo-700 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                title="Copiar texto do resumo"
              >
                <Copy className="h-3.5 w-3.5" />
                Copiar
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={salvarNoProntuario}
                disabled={salvandoProntuario || salvoNoProntuario}
                className={`text-xs h-8 gap-1.5 ${
                  salvoNoProntuario
                    ? 'border-emerald-300 text-emerald-700 bg-emerald-50 dark:bg-emerald-950/30'
                    : 'border-indigo-300 text-indigo-800 hover:bg-indigo-100 dark:text-indigo-300 dark:hover:bg-indigo-900/40'
                }`}
                title="Salvar análise como registro na linha do tempo de prontuários"
              >
                {salvandoProntuario ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : salvoNoProntuario ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <FilePlus2 className="h-3.5 w-3.5" />
                )}
                {salvoNoProntuario ? 'Salvo no Prontuário' : 'Salvar no Prontuário'}
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={descartarResumo}
                className="h-8 w-8 text-muted-foreground hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                title="Descartar análise salva"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </>
          )}
          <Button 
            onClick={gerarResumoIA} 
            disabled={loading}
            size="sm"
            className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs h-8 gap-1.5"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            {resumoData ? 'Atualizar Análise' : 'Analisar Paciente'}
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {resumoData?.texto ? (
          <div className="mt-2 p-4 rounded-lg bg-white/80 dark:bg-black/30 border border-indigo-100 dark:border-indigo-900/50 text-sm leading-relaxed prose prose-sm dark:prose-invert shadow-sm">
            {resumoData.texto.split('\n').map((line, i) => (
              <p key={i} className="mb-2 last:mb-0">{line}</p>
            ))}
          </div>
        ) : (
          <div className="text-center py-6">
            <p className="text-sm text-muted-foreground">
              Clique no botão para usar a Inteligência Artificial (Gemini 3.8 Flash) e ler todo o histórico do paciente em segundos.
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
};
