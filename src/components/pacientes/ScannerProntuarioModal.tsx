import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Camera, Upload, Loader2, FileImage, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { traduzirErroGemini } from '@/services/geminiService';

interface ScannerProntuarioModalProps {
  isOpen: boolean;
  onClose: () => void;
  geminiApiKey: string;
  geminiModel?: string;
  openaiApiKey?: string;
  onExtraido: (dados: any) => void;
}

export const ScannerProntuarioModal = ({ isOpen, onClose, geminiApiKey, geminiModel, openaiApiKey, onExtraido }: ScannerProntuarioModalProps) => {
  
  const [loading, setLoading] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      setSelectedFile(file);
      
      const reader = new FileReader();
      reader.onloadend = () => {
        setPreview(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const processarImagem = async () => {
    if (!selectedFile) return;
    if (!openaiApiKey && !geminiApiKey) {
      toast.error("Nenhuma chave de IA configurada. Configure o ChatGPT ou Gemini em Configurações > APIs.");
      return;
    }

    setLoading(true);
    try {
      // 1. Converter imagem para base64
      const base64String = preview?.split(',')[1];
      if (!base64String) throw new Error("Erro ao ler a imagem");

      const prompt = `Você é um assistente médico especializado em extrair dados de fichas e prontuários odontológicos/médicos escritos à mão ou digitados.
Extraia as informações da imagem e retorne APENAS um JSON válido com os seguintes campos (use null se não encontrar a informação):
{
  "nome": "Nome do Paciente",
  "telefone": "Telefone ou celular (apenas números ou formatado)",
  "cpf": "CPF",
  "dataNascimento": "YYYY-MM-DD",
  "endereco": "Endereço completo",
  "historicoMedico": "Histórico médico resumido, doenças prévias",
  "alergias": "Alergias relatadas",
  "medicamentos": "Medicamentos em uso",
  "observacoes": "Outras observações clínicas, queixa principal"
}`;

      let dadosExtraidos: any = null;

      // Prioridade 1: Se tiver chave OpenAI (ChatGPT GPT-4o-mini ou GPT-4o Vision)
      if (openaiApiKey) {
        const mime = selectedFile.type || 'image/jpeg';
        const res = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${openaiApiKey}`,
          },
          body: JSON.stringify({
            model: 'gpt-4o-mini',
            messages: [
              {
                role: 'user',
                content: [
                  { type: 'text', text: prompt },
                  { type: 'image_url', image_url: { url: `data:${mime};base64,${base64String}` } },
                ],
              },
            ],
          }),
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData?.error?.message || `Erro da OpenAI [${res.status}]`);
        }

        const data = await res.json();
        let text = data?.choices?.[0]?.message?.content || '{}';
        text = text.replace(/```json|```/g, '').trim();
        dadosExtraidos = JSON.parse(text);
      } else {
        // Prioridade 2: Google Gemini (utiliza o modelo configurado pelo administrador)
        const rawModel = (geminiModel || '').replace(/^models\//, '');
        const activeModel = !rawModel || /1\.5|2\.0|2\.5-flash/i.test(rawModel) ? 'gemini-3.8-flash' : rawModel;
        const genAI = new GoogleGenerativeAI(geminiApiKey.trim());
        const imageParts = [
          {
            inlineData: {
              data: base64String,
              mimeType: selectedFile.type,
            },
          },
        ];

        let response;
        try {
          const modelInstance = genAI.getGenerativeModel({ model: activeModel });
          const result = await modelInstance.generateContent([prompt, ...imageParts]);
          response = await result.response;
        } catch (errPrimario: any) {
          console.warn(`Falha no modelo principal (${activeModel}), tentando fallback resiliente:`, errPrimario);
          // Fallback resiliente caso o modelo ativo tenha oscilação temporária
          const fallbackModel = activeModel !== 'gemini-3.8-flash' ? 'gemini-3.8-flash' : 'gemini-3.5-flash-lite';
          try {
            const modelFallback = genAI.getGenerativeModel({ model: fallbackModel });
            const resultFallback = await modelFallback.generateContent([prompt, ...imageParts]);
            response = await resultFallback.response;
          } catch (errFallback: any) {
            const diag = traduzirErroGemini(errFallback || errPrimario, undefined, activeModel);
            throw new Error(diag.error);
          }
        }

        let text = response.text() || '';
        if (text.includes('```json')) {
          text = text.replace(/```json/g, '').replace(/```/g, '');
        }

        dadosExtraidos = JSON.parse(text.trim());
      }
      
      toast.success("Dados do prontuário extraídos com sucesso pela IA!");
      onExtraido(dadosExtraidos);
      handleClose();

    } catch (error: any) {
      console.error("AI Error:", error);
      const errorMessage = error?.message || "Erro desconhecido";
      toast.error(`Erro na IA: ${errorMessage}`);
    } finally {
      setLoading(false);
    }
  };

  const handleClose = () => {
    setSelectedFile(null);
    setPreview(null);
    onClose();
  };

  return (
    <Dialog open={isOpen} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-indigo-700">
            <Sparkles className="w-5 h-5" />
            Scanner Inteligente (IA)
          </DialogTitle>
          <DialogDescription>
            Envie uma foto de uma ficha de papel. A IA irá ler a caligrafia e criar o cadastro automaticamente.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {!preview ? (
            <div className="border-2 border-dashed border-indigo-200 rounded-xl p-8 text-center flex flex-col items-center justify-center bg-indigo-50/30 hover:bg-indigo-50/50 transition-colors cursor-pointer relative">
              <input 
                type="file" 
                accept="image/*" 
                capture="environment"
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                onChange={handleFileChange}
              />
              <div className="bg-indigo-100 p-4 rounded-full mb-4">
                <Camera className="w-8 h-8 text-indigo-600" />
              </div>
              <p className="font-medium text-slate-700">Tirar foto ou anexar ficha</p>
              <p className="text-sm text-slate-500 mt-1">Clique aqui para abrir a câmera ou galeria</p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="relative rounded-xl overflow-hidden border border-slate-200 bg-black/5 aspect-[4/3] flex items-center justify-center">
                <img src={preview} alt="Ficha" className="max-w-full max-h-full object-contain" />
                {!loading && (
                  <Button 
                    size="sm" 
                    variant="destructive" 
                    className="absolute top-2 right-2"
                    onClick={() => {
                      setPreview(null);
                      setSelectedFile(null);
                    }}
                  >
                    Remover
                  </Button>
                )}
              </div>
              
              <Button 
                className="w-full bg-indigo-600 hover:bg-indigo-700 h-12 text-md" 
                onClick={processarImagem}
                disabled={loading}
              >
                {loading ? (
                  <>
                    <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                    A IA está lendo a ficha...
                  </>
                ) : (
                  <>
                    <Sparkles className="mr-2 h-5 w-5" />
                    Processar Ficha com IA
                  </>
                )}
              </Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};
