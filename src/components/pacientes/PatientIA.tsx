import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Sparkles, BrainCircuit, Loader2 } from 'lucide-react';
import { useDentalSystem } from '@/context/DentalSystemContext';
import { useConfiguracoes } from '@/hooks/useConfiguracoes';
import { toast } from 'sonner';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { traduzirErroGemini } from '@/services/geminiService';

export const PatientIA = ({ patient }: { patient: any }) => {
  const { anamneses, consultas, prontuarios } = useDentalSystem();
  const { configuracoes } = useConfiguracoes();
  const [loading, setLoading] = useState(false);
  const [resumo, setResumo] = useState('');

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
      
      Se houver doenças base como Diabetes ou Hipertensão, coloque um alerta no topo do resumo!`;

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

      setResumo(response.text());
      toast.success('Resumo gerado com sucesso!');
    } catch (error: any) {
      const diag = traduzirErroGemini(error, undefined, modelTentado);
      toast.error('Erro ao gerar resumo da IA', { description: diag.error });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card className="border-border bg-gradient-to-br from-indigo-50/50 to-purple-50/50 dark:from-indigo-950/20 dark:to-purple-950/20">
      <CardHeader className="pb-2 flex flex-row items-center justify-between">
        <div>
          <CardTitle className="text-md flex items-center gap-2 text-indigo-700 dark:text-indigo-400">
            <BrainCircuit className="h-5 w-5" />
            Assistente IA de Prontuário
          </CardTitle>
          <CardDescription>Análise inteligente do histórico do paciente</CardDescription>
        </div>
        <Button 
          onClick={gerarResumoIA} 
          disabled={loading}
          className="bg-indigo-600 hover:bg-indigo-700 text-white"
        >
          {loading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Sparkles className="w-4 h-4 mr-2" />}
          {resumo ? 'Gerar Novamente' : 'Analisar Paciente'}
        </Button>
      </CardHeader>
      <CardContent>
        {resumo ? (
          <div className="mt-4 p-4 rounded-lg bg-white/60 dark:bg-black/20 border border-indigo-100 dark:border-indigo-900/50 text-sm leading-relaxed prose prose-sm dark:prose-invert">
            {resumo.split('\n').map((line, i) => (
              <p key={i} className="mb-2">{line}</p>
            ))}
          </div>
        ) : (
          <div className="text-center py-6">
            <p className="text-sm text-muted-foreground">
              Clique no botão para usar a Inteligência Artificial e ler todo o histórico do paciente em segundos.
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
};
