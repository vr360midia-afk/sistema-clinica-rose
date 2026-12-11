
import React, { useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Layout from '@/components/layout/Layout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import BloqueiosManager from '@/components/configuracoes/BloqueiosManager';
import { Switch } from '@/components/ui/switch';
import { CompactToggleRow } from '@/components/mobile/MobileDesignSystem';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { Settings, Wifi, Bell, Shield, Database, MessageSquare, UserCog, Upload, Trash2, Image as ImageIcon, Handshake, ShieldCheck, Pill, Users, Calendar, FileSignature, Bot, Sparkles, CheckCircle2, AlertCircle, Eye, EyeOff, ExternalLink, CreditCard, Megaphone, Menu, RefreshCw } from 'lucide-react';
import DentistasManager from '@/components/configuracoes/DentistasManager';
import CertificadoDigitalManager from '@/components/configuracoes/CertificadoDigitalManager';
import ParceirosManager from '@/components/configuracoes/ParceirosManager';
import MedicamentosManager from '@/components/configuracoes/MedicamentosManager';
import EquipeManager from '@/components/configuracoes/EquipeManager';
import ConfiguracoesAgenda from '@/components/configuracoes/ConfiguracoesAgenda';
import ConfiguracaoContratoManager from '@/components/configuracoes/ConfiguracaoContratoManager';
import ConfiguracaoMenuManager from '@/components/configuracoes/ConfiguracaoMenuManager';
import MaquinasCartaoManager from '@/components/configuracoes/MaquinasCartaoManager';
import OrigensLeadManager from '@/components/configuracoes/OrigensLeadManager';
import ContasBancariasManager from '@/components/configuracoes/ContasBancariasManager';
import { Building2, Sun, Moon } from 'lucide-react';
import { useConfiguracoes } from '@/hooks/useConfiguracoes';
import { useTheme } from '@/context/ThemeContext';
import { Loader2 } from 'lucide-react';
import { downloadBackupCompleto, lerArquivoBackup, restaurarBackup, type ProgressoBackup } from '@/utils/backup';
import BackupProgress from '@/components/common/BackupProgress';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { testarOpenAiKey } from '@/services/chatgptService';
import { testarGeminiKey, listarModelosGemini, type GeminiModelInfo } from '@/services/geminiService';
import ComandosWhatsappCard from '@/components/configuracoes/ComandosWhatsappCard';
import CentralMensagensWhatsappCard from '@/components/configuracoes/CentralMensagensWhatsappCard';
import CentralIntegridadeAuditoria from '@/components/configuracoes/CentralIntegridadeAuditoria';
import ModelosOrientacoesManager from '@/components/configuracoes/ModelosOrientacoesManager';
import CentralBibliotecaModelosClinicos from '@/components/configuracoes/CentralBibliotecaModelosClinicos';
import { BookOpen } from 'lucide-react';


const formatCnpjCpf = (value: string) => {
  const digits = value.replace(/\D/g, '').slice(0, 14);
  if (digits.length <= 11) {
    return digits
      .replace(/^(\d{3})(\d)/, '$1.$2')
      .replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
      .replace(/\.(\d{3})(\d{1,2})$/, '.$1-$2');
  }
  return digits
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d{1,2})$/, '$1-$2');
};

const Configuracoes = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab') || 'geral';
  const activeTab = rawTab === 'integridade' ? 'sistema' : rawTab;
  const { toast } = useToast();
  const { theme, setTheme } = useTheme();
  const { configuracoes, setConfiguracoes, loading, saving, saveConfiguracoes } = useConfiguracoes();
  const [tokens, setTokens] = useState({ whatsappToken: '', instagramToken: '', asaasToken: '' });
  const [mostrarOpenAiKey, setMostrarOpenAiKey] = useState(false);
  const [testandoOpenAi, setTestandoOpenAi] = useState(false);
  const [statusOpenAi, setStatusOpenAi] = useState<{ ok: boolean; msg: string } | null>(null);

  const [mostrarGeminiKey, setMostrarGeminiKey] = useState(false);
  const [testandoGemini, setTestandoGemini] = useState(false);
  const [carregandoModelos, setCarregandoModelos] = useState(false);
  const [modelosGemini, setModelosGemini] = useState<GeminiModelInfo[]>(() => {
    try {
      const cached = localStorage.getItem('gemini_modelos_disponiveis');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return [];
  });
  const [statusGemini, setStatusGemini] = useState<{ ok: boolean; msg: string } | null>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const [logoLoading, setLogoLoading] = useState(false);
  const restoreInputRef = useRef<HTMLInputElement>(null);
  const [backupLoading, setBackupLoading] = useState(false);
  const [restoreLoading, setRestoreLoading] = useState(false);
  const [progresso, setProgresso] = useState<ProgressoBackup | null>(null);
  const [resumoRestauracao, setResumoRestauracao] = useState<string | null>(null);

  const salvarConfiguracoes = async () => {
    await saveConfiguracoes(configuracoes);
  };

  const handleTestarOpenAi = async () => {
    if (!configuracoes.openaiApiKey) {
      toast({
        title: 'Chave não informada',
        description: 'Digite sua chave da OpenAI (sk-...) antes de testar.',
        variant: 'destructive',
      });
      return;
    }

    setTestandoOpenAi(true);
    setStatusOpenAi(null);

    try {
      const res = await testarOpenAiKey(
        configuracoes.openaiApiKey,
        configuracoes.openaiModel || 'gpt-4o-mini'
      );

      if (res.success) {
        setStatusOpenAi({
          ok: true,
          msg: `Conexão bem-sucedida com a OpenAI (${res.model || configuracoes.openaiModel})!`,
        });
        toast({
          title: 'OpenAI ChatGPT Conectado!',
          description: `API validada com sucesso com o modelo ${res.model || configuracoes.openaiModel}.`,
        });
      } else {
        setStatusOpenAi({
          ok: false,
          msg: res.error || 'Falha ao conectar à API da OpenAI.',
        });
        toast({
          title: 'Falha no Teste OpenAI',
          description: res.error || 'Verifique se a chave é válida e possui saldo ativo.',
          variant: 'destructive',
        });
      }
    } catch (err: any) {
      setStatusOpenAi({
        ok: false,
        msg: err.message || 'Erro inesperado na chamada.',
      });
    } finally {
      setTestandoOpenAi(false);
    }
  };

  const handleAtualizarModelos = async () => {
    if (!configuracoes.geminiApiKey) {
      toast({
        title: 'Chave não informada',
        description: 'Digite ou cole sua Chave de API do Google AI Studio antes de atualizar os modelos.',
        variant: 'destructive',
      });
      return;
    }

    setCarregandoModelos(true);
    try {
      const res = await listarModelosGemini(configuracoes.geminiApiKey);
      if (res.success && res.models.length > 0) {
        setModelosGemini(res.models);
        try {
          localStorage.setItem('gemini_modelos_disponiveis', JSON.stringify(res.models));
        } catch {}

        // Verifica se o modelo atual configurado é descontinuado ou vazio
        const modelAtual = configuracoes.geminiModel;
        const isDeprecated = !modelAtual || /1\.5|2\.0|2\.5-flash/i.test(modelAtual);
        const existeNaLista = res.models.some((m) => m.id === modelAtual);

        if (isDeprecated || !existeNaLista) {
          // Seleciona o melhor modelo moderno disponível (recomendado oficial pelo Google: 3.8-flash)
          const recomendado =
            res.models.find((m) => m.id === 'gemini-3.8-flash') ||
            res.models.find((m) => m.id === 'gemini-3.5-flash-lite') ||
            res.models.find((m) => m.id.includes('3.8')) ||
            res.models.find((m) => m.id.includes('3.5')) ||
            res.models[0];

          if (recomendado) {
            setConfiguracoes((prev) => ({ ...prev, geminiModel: recomendado.id }));
            toast({
              title: 'Modelos atualizados!',
              description: `${res.models.length} modelos disponíveis encontrados. Modelo ativo definido como "${recomendado.displayName || recomendado.id}".`,
            });
          }
        } else {
          // Mantém estritamente a escolha do administrador se não for descontinuada
          toast({
            title: 'Modelos atualizados!',
            description: `${res.models.length} modelos disponíveis carregados com sucesso. Seu modelo atual (${modelAtual}) foi preservado.`,
          });
        }
      } else {
        toast({
          title: 'Falha ao buscar modelos',
          description: res.error || 'Nenhum modelo compatível retornado pela API.',
          variant: 'destructive',
        });
      }
    } catch (err: any) {
      toast({
        title: 'Erro inesperado',
        description: err.message || 'Falha ao consultar modelos disponíveis no Google.',
        variant: 'destructive',
      });
    } finally {
      setCarregandoModelos(false);
    }
  };

  const handleTestarGemini = async () => {
    if (!configuracoes.geminiApiKey) {
      toast({
        title: 'Chave não informada',
        description: 'Digite sua chave do Google Gemini (AIzaSy... ou AQ...) antes de testar.',
        variant: 'destructive',
      });
      return;
    }

    const modeloParaTeste =
      (configuracoes.geminiModel && !/1\.5|2\.0|2\.5-flash/i.test(configuracoes.geminiModel))
        ? configuracoes.geminiModel
        : (modelosGemini[0]?.id || 'gemini-3.8-flash');

    setTestandoGemini(true);
    setStatusGemini(null);

    try {
      const res = await testarGeminiKey(
        configuracoes.geminiApiKey,
        modeloParaTeste
      );

      if (res.success) {
        setStatusGemini({
          ok: true,
          msg: res.message || `Conexão bem-sucedida com o Google Gemini (${res.model})!`,
        });
        toast({
          title: 'Google Gemini Conectado!',
          description: `API e modelo "${res.model}" validados com sucesso com requisição real.`,
        });
      } else {
        setStatusGemini({
          ok: false,
          msg: res.error || 'Falha ao conectar à API do Google Gemini.',
        });
        toast({
          title: 'Falha no Teste Gemini',
          description: res.error || 'Verifique se a chave é válida e se o faturamento está ativo.',
          variant: 'destructive',
        });
      }
    } catch (err: any) {
      const msg = err.message || 'Erro inesperado na chamada.';
      setStatusGemini({
        ok: false,
        msg,
      });
      toast({
        title: 'Erro de Comunicação',
        description: msg,
        variant: 'destructive',
      });
    } finally {
      setTestandoGemini(false);
    }
  };

  const handleBackupNow = async () => {
    setBackupLoading(true);
    setResumoRestauracao(null);
    setProgresso({ etapa: 'Iniciando backup', percentual: 0 });
    try {
      const total = await downloadBackupCompleto('backup-dental', true, setProgresso);
      toast({ title: 'Backup gerado (100%)', description: `${total} registros exportados.` });
    } catch (err) {
      toast({ title: 'Erro ao gerar backup', description: err instanceof Error ? err.message : 'Tente novamente.', variant: 'destructive' });
    } finally {
      setBackupLoading(false);
      window.setTimeout(() => setProgresso(null), 1500);
    }
  };

  const handleRestore = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setRestoreLoading(true);
    setResumoRestauracao(null);
    setProgresso({ etapa: 'Lendo arquivo', percentual: 0 });
    try {
      const payload = await lerArquivoBackup(file);
      const resultado = await restaurarBackup(payload, setProgresso);
      const detalhes = Object.entries(resultado.porTabela)
        .map(([tabela, qtd]) => `${tabela}: ${qtd}`)
        .join(' • ');
      setResumoRestauracao(
        `${resultado.inseridos} registros e ${resultado.arquivos} arquivo(s) restaurados.${detalhes ? ` ${detalhes}` : ''}`,
      );
      if (resultado.erros.length > 0) {
        toast({
          title: 'Restauração concluída parcialmente (100%)',
          description: `${resultado.inseridos} registros e ${resultado.arquivos} arquivo(s) importados. Falha em: ${resultado.erros.map(({ tabela, mensagem }) => `${tabela} (${mensagem})`).join(', ')}.`,
          variant: 'destructive',
        });
      } else {
        toast({ title: 'Backup restaurado (100%)', description: `${resultado.inseridos} registros e ${resultado.arquivos} arquivo(s) importados. Atualizando a página...` });
      }
      window.setTimeout(() => window.location.reload(), 2500);
    } catch (err) {
      toast({ title: 'Erro ao restaurar backup', description: err instanceof Error ? err.message : 'Arquivo inválido.', variant: 'destructive' });
      setProgresso(null);
    } finally {
      setRestoreLoading(false);
    }
  };



  const handleLogoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast({ title: 'Arquivo inválido', description: 'Envie uma imagem.', variant: 'destructive' });
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      toast({ title: 'Imagem muito grande', description: 'Use uma imagem de até 4MB.', variant: 'destructive' });
      return;
    }
    setLogoLoading(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });

      let finalUrl = dataUrl;
      if (file.type !== 'image/svg+xml') {
        finalUrl = await new Promise<string>((resolve) => {
          const img = new Image();
          img.onload = () => {
            const max = 600;
            const scale = Math.min(1, max / Math.max(img.width, img.height));
            const canvas = document.createElement('canvas');
            canvas.width = Math.round(img.width * scale);
            canvas.height = Math.round(img.height * scale);
            const ctx = canvas.getContext('2d');
            if (!ctx) return resolve(dataUrl);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            resolve(canvas.toDataURL('image/png'));
          };
          img.onerror = () => resolve(dataUrl);
          img.src = dataUrl;
        });
      }

      const novas = { ...configuracoes, logoUrl: finalUrl };
      setConfiguracoes(novas);
      await saveConfiguracoes(novas);
    } catch {
      toast({ title: 'Erro ao carregar a logo', variant: 'destructive' });
    } finally {
      setLogoLoading(false);
    }
  };


  const testarConexao = (api: string) => {
    console.log(`Testando conexão com ${api}`);
    toast({
      title: `Testando ${api}`,
      description: "Verificando conexão...",
    });
  };

  return (
    <Layout>
      <div className="space-y-6 pb-20 lg:pb-8">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-3">
            <Settings className="h-6 w-6 text-blue-600" />
            <h1 className="text-xl sm:text-2xl font-bold text-foreground">Configurações</h1>
          </div>
          <Button onClick={salvarConfiguracoes} disabled={saving || loading} className="bg-blue-600 hover:bg-blue-700 text-white">
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Salvar Configurações
          </Button>
        </div>

        <Tabs value={activeTab} onValueChange={(val) => setSearchParams({ tab: val })} className="space-y-6">
          <TabsList className="flex flex-wrap h-auto">
            <TabsTrigger value="geral">Geral</TabsTrigger>
            <TabsTrigger value="menus">
              <Menu className="h-4 w-4 mr-1 text-purple-600 dark:text-purple-400" />
              Menus do Sistema
            </TabsTrigger>
            <TabsTrigger value="contrato">
              <FileSignature className="h-4 w-4 mr-1 text-primary" />
              Contrato & PIX
            </TabsTrigger>
            <TabsTrigger value="orientacoes" data-testid="tab-config-orientacoes">
              <BookOpen className="h-4 w-4 mr-1 text-amber-600" />
              Modelos de Orientações Clínicas
            </TabsTrigger>
            <TabsTrigger value="mensagens" data-testid="tab-config-mensagens">
              <MessageSquare className="h-4 w-4 mr-1 text-emerald-600 dark:text-emerald-400" />
              Mensagens WhatsApp
            </TabsTrigger>
            <TabsTrigger value="maquinas">
              <CreditCard className="h-4 w-4 mr-1 text-emerald-500" />
              Máquinas de Cartão
            </TabsTrigger>
            <TabsTrigger value="contas">
              <Building2 className="h-4 w-4 mr-1 text-primary" />
              Contas Bancárias
            </TabsTrigger>
            <TabsTrigger value="origens">
              <Megaphone className="h-4 w-4 mr-1 text-indigo-400" />
              Origens do Lead
            </TabsTrigger>
            <TabsTrigger value="agenda"><Calendar className="h-4 w-4 mr-1" />Agenda (Sincronização)</TabsTrigger>
            <TabsTrigger value="equipe"><Users className="h-4 w-4 mr-1" />Equipe</TabsTrigger>
            <TabsTrigger value="dentistas"><UserCog className="h-4 w-4 mr-1" />Dentistas</TabsTrigger>
            <TabsTrigger value="parceiros"><Handshake className="h-4 w-4 mr-1" />Parceiros</TabsTrigger>
            <TabsTrigger value="medicamentos"><Pill className="h-4 w-4 mr-1" />Medicamentos</TabsTrigger>
            <TabsTrigger value="certificado"><ShieldCheck className="h-4 w-4 mr-1" />Certificado</TabsTrigger>
            <TabsTrigger value="bloqueios">Bloqueios</TabsTrigger>
            <TabsTrigger value="apis">APIs</TabsTrigger>
            <TabsTrigger value="notificacoes">Notificações</TabsTrigger>
            <TabsTrigger value="backup">Backup</TabsTrigger>
            <TabsTrigger value="sistema" data-testid="tab-config-sistema">
              <Shield className="h-4 w-4 mr-1 text-primary" />
              Sistema
            </TabsTrigger>
          </TabsList>

          <TabsContent value="menus">
            <ConfiguracaoMenuManager />
          </TabsContent>

          <TabsContent value="contrato">
            <ConfiguracaoContratoManager />
          </TabsContent>

          <TabsContent value="mensagens">
            <CentralMensagensWhatsappCard
              mensagens={configuracoes.mensagensWhatsappPadrao || {}}
              onChange={(novoMapa) =>
                setConfiguracoes({ ...configuracoes, mensagensWhatsappPadrao: novoMapa })
              }
              onSave={salvarConfiguracoes}
              saving={saving}
              nomeClinica={configuracoes.nomeClinica}
            />
          </TabsContent>

          <TabsContent value="orientacoes">
            {activeTab === 'orientacoes' && (
              <div className="space-y-8">
                <CentralBibliotecaModelosClinicos />
                <ModelosOrientacoesManager />
              </div>
            )}
          </TabsContent>

          <TabsContent value="maquinas">
            <MaquinasCartaoManager />
          </TabsContent>

          <TabsContent value="contas">
            <ContasBancariasManager />
          </TabsContent>

          <TabsContent value="origens">
            <OrigensLeadManager />
          </TabsContent>

          <TabsContent value="equipe">
            <EquipeManager />
          </TabsContent>

          <TabsContent value="dentistas">
            <DentistasManager />
          </TabsContent>

          <TabsContent value="parceiros">
            <ParceirosManager />
          </TabsContent>

          <TabsContent value="medicamentos">
            <MedicamentosManager />
          </TabsContent>

          <TabsContent value="certificado">
            <CertificadoDigitalManager />
          </TabsContent>

          <TabsContent value="sistema" className="space-y-4">
            {activeTab === 'sistema' && (
              <div className="space-y-3" data-testid="secao-sistema-integridade">
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span>Configurações</span>
                  <span>/</span>
                  <span>Sistema</span>
                  <span>/</span>
                  <strong className="text-foreground">Integridade e Auditoria</strong>
                </div>
                <CentralIntegridadeAuditoria />
              </div>
            )}
          </TabsContent>

          <TabsContent value="agenda">
            <ConfiguracoesAgenda />
          </TabsContent>

          <TabsContent value="geral" className="space-y-6">
            {/* Aparência e Tema do Sistema */}
            <Card className="border-border shadow-xs">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base font-bold">
                  {theme === 'dark' ? <Moon className="h-5 w-5 text-indigo-400" /> : <Sun className="h-5 w-5 text-amber-500" />}
                  <span>Aparência e Tema do Sistema</span>
                </CardTitle>
                <p className="text-xs text-muted-foreground">
                  Alterne entre a versão escura e a versão clara de todo o software conforme sua preferência.
                </p>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div
                    onClick={() => setTheme('light')}
                    className={`p-4 rounded-xl border-2 transition-all cursor-pointer flex items-start gap-3.5 ${
                      theme === 'light'
                        ? 'border-purple-600 bg-purple-50/50 dark:bg-purple-950/20 shadow-xs'
                        : 'border-border/80 hover:border-border hover:bg-muted/40'
                    }`}
                  >
                    <div className="p-2.5 rounded-lg bg-amber-100 text-amber-600 shrink-0">
                      <Sun className="h-5 w-5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-sm text-foreground">Versão Clara (Light Mode)</span>
                        {theme === 'light' && <CheckCircle2 className="h-4 w-4 text-purple-600 shrink-0" />}
                      </div>
                      <p className="text-xs text-muted-foreground mt-1">
                        Fundo branco nítido, alto contraste e visual leve para ambientes iluminados.
                      </p>
                    </div>
                  </div>

                  <div
                    onClick={() => setTheme('dark')}
                    className={`p-4 rounded-xl border-2 transition-all cursor-pointer flex items-start gap-3.5 ${
                      theme === 'dark'
                        ? 'border-purple-600 bg-purple-50/50 dark:bg-purple-950/20 shadow-xs'
                        : 'border-border/80 hover:border-border hover:bg-muted/40'
                    }`}
                  >
                    <div className="p-2.5 rounded-lg bg-indigo-100 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 shrink-0">
                      <Moon className="h-5 w-5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-sm text-foreground">Versão Escura (Dark Mode)</span>
                        {theme === 'dark' && <CheckCircle2 className="h-4 w-4 text-purple-600 shrink-0" />}
                      </div>
                      <p className="text-xs text-muted-foreground mt-1">
                        Tons escuros confortáveis para a visão, menor cansaço visual em longos turnos.
                      </p>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Informações da Clínica</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="nomeClinica">Nome da Clínica</Label>
                    <Input
                      id="nomeClinica"
                      value={configuracoes.nomeClinica}
                      onChange={(e) => setConfiguracoes({...configuracoes, nomeClinica: e.target.value})}
                    />
                  </div>
                  <div>
                    <Label htmlFor="cnpj">CNPJ ou CPF</Label>
                    <Input
                      id="cnpj"
                      inputMode="numeric"
                      placeholder="00.000.000/0000-00 ou 000.000.000-00"
                      value={configuracoes.cnpj}
                      onChange={(e) => setConfiguracoes({ ...configuracoes, cnpj: formatCnpjCpf(e.target.value) })}
                    />
                    <p className="text-xs text-muted-foreground mt-1">
                      Usado nos recibos e documentos gerados.
                    </p>
                  </div>
                  <div className="md:col-span-2">
                    <Label htmlFor="endereco">Endereço</Label>
                    <Input
                      id="endereco"
                      value={configuracoes.endereco}
                      onChange={(e) => setConfiguracoes({...configuracoes, endereco: e.target.value})}
                    />
                  </div>
                  <div>
                    <Label htmlFor="telefone">Telefone</Label>
                    <Input
                      id="telefone"
                      value={configuracoes.telefone}
                      onChange={(e) => setConfiguracoes({...configuracoes, telefone: e.target.value})}
                    />
                  </div>
                  <div>
                    <Label htmlFor="whatsappNumero">WhatsApp da clínica (API)</Label>
                    <Input
                      id="whatsappNumero"
                      placeholder="+55 11 99999-9999"
                      value={configuracoes.whatsappNumero}
                      onChange={(e) => setConfiguracoes({...configuracoes, whatsappNumero: e.target.value})}
                    />
                    <p className="text-xs text-muted-foreground mt-1">
                      Número conectado ao WhatsApp Business API, usado para enviar e receber mensagens.
                    </p>
                  </div>
                  <div>
                    <Label htmlFor="email">Email</Label>
                    <Input
                      id="email"
                      type="email"
                      value={configuracoes.email}
                      onChange={(e) => setConfiguracoes({...configuracoes, email: e.target.value})}
                    />
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t">
                  <Label>Logo da clínica</Label>
                  <p className="text-xs text-muted-foreground">
                    Usada em recibos, prontuários e demais documentos em PDF.
                  </p>
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="h-20 w-32 border rounded-md flex items-center justify-center bg-muted/30 overflow-hidden">
                      {configuracoes.logoUrl ? (
                        <img src={configuracoes.logoUrl} alt="Logo da clínica" className="max-h-full max-w-full object-contain" />
                      ) : (
                        <ImageIcon className="h-6 w-6 text-muted-foreground" />
                      )}
                    </div>
                    <input
                      ref={logoInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      className="hidden"
                      onChange={handleLogoChange}
                    />
                    <Button variant="outline" onClick={() => logoInputRef.current?.click()} disabled={logoLoading}>
                      {logoLoading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Upload className="h-4 w-4 mr-2" />}
                      {configuracoes.logoUrl ? 'Trocar logo' : 'Enviar logo'}
                    </Button>
                    {configuracoes.logoUrl && (
                      <Button
                        variant="ghost"
                        onClick={() => setConfiguracoes({ ...configuracoes, logoUrl: '' })}
                      >
                        <Trash2 className="h-4 w-4 mr-2" />
                        Remover
                      </Button>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>

          </TabsContent>

          <TabsContent value="bloqueios">
            <BloqueiosManager />
          </TabsContent>

          <TabsContent value="apis">
            <div className="space-y-6">
              {/* Card Destaque: OpenAI ChatGPT */}
              <Card className="border-emerald-500/40 shadow-lg bg-gradient-to-br from-slate-900/90 via-slate-900/70 to-emerald-950/20">
                <CardHeader className="border-b border-border/50 pb-4">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <CardTitle className="flex items-center gap-2.5 text-base sm:text-lg text-emerald-600 dark:text-emerald-400 font-bold">
                      <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400">
                        <Bot className="h-5 w-5" />
                      </div>
                      OpenAI ChatGPT (Copiloto CRM & Inteligência Artificial)
                    </CardTitle>
                    <span className="text-xs px-2.5 py-0.5 rounded-full font-medium bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center gap-1 w-fit">
                      <Sparkles className="h-3 w-3" /> GPT-4o & GPT-4o-mini
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    Alimenta o copiloto de atendimento do WhatsApp no CRM, sugestões automáticas de respostas persuasivas para leads, qualificação de pacientes e análise clínica.
                  </p>
                </CardHeader>
                <CardContent className="space-y-4 pt-4">
                  {/* Chave de API OpenAI */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="openaiApiKey" className="text-xs font-semibold">
                        Chave Secreta de API da OpenAI (API Key)
                      </Label>
                      <a
                        href="https://platform.openai.com/api-keys"
                        target="_blank"
                        rel="noreferrer"
                        className="text-[11px] text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1"
                      >
                        Obter chave na OpenAI <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <Input
                          id="openaiApiKey"
                          type={mostrarOpenAiKey ? 'text' : 'password'}
                          value={configuracoes.openaiApiKey || ''}
                          onChange={(e) =>
                            setConfiguracoes({ ...configuracoes, openaiApiKey: e.target.value })
                          }
                          placeholder="sk-proj-..."
                          className="font-mono text-xs pr-10"
                        />
                        <button
                          type="button"
                          onClick={() => setMostrarOpenAiKey(!mostrarOpenAiKey)}
                          className="absolute right-2.5 top-2.5 text-muted-foreground hover:text-foreground"
                          title={mostrarOpenAiKey ? 'Ocultar chave' : 'Mostrar chave'}
                        >
                          {mostrarOpenAiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>

                      <Button
                        type="button"
                        variant="outline"
                        onClick={handleTestarOpenAi}
                        disabled={testandoOpenAi || !configuracoes.openaiApiKey}
                        className="text-xs shrink-0 border-emerald-500/40 hover:bg-emerald-500/10 hover:text-emerald-400"
                      >
                        {testandoOpenAi ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin text-emerald-400" />
                            Testando...
                          </>
                        ) : (
                          <>
                            <Wifi className="h-3.5 w-3.5 mr-1.5 text-emerald-400" />
                            Testar Conexão
                          </>
                        )}
                      </Button>
                    </div>

                    {statusOpenAi && (
                      <div
                        className={`p-2.5 rounded-md text-xs flex items-center gap-2 border mt-2 ${
                          statusOpenAi.ok
                            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                            : 'bg-red-500/10 border-red-500/30 text-red-400'
                        }`}
                      >
                        {statusOpenAi.ok ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                        ) : (
                          <AlertCircle className="h-4 w-4 text-red-400 shrink-0" />
                        )}
                        <span className="font-medium">{statusOpenAi.msg}</span>
                      </div>
                    )}
                  </div>

                  {/* Modelo do ChatGPT */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                    <div className="space-y-1.5">
                      <Label htmlFor="openaiModel" className="text-xs font-semibold">
                        Modelo do ChatGPT
                      </Label>
                      <Select
                        value={configuracoes.openaiModel || 'gpt-4o-mini'}
                        onValueChange={(val) =>
                          setConfiguracoes({ ...configuracoes, openaiModel: val })
                        }
                      >
                        <SelectTrigger id="openaiModel" className="text-xs">
                          <SelectValue placeholder="Selecione o modelo" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="gpt-4o-mini" className="text-xs">
                            <span className="font-semibold text-emerald-400">gpt-4o-mini</span>{' '}
                            (Recomendado • Rápido e Econômico)
                          </SelectItem>
                          <SelectItem value="gpt-4o" className="text-xs">
                            <span className="font-semibold text-blue-400">gpt-4o</span>{' '}
                            (Mais Inteligente • Casos Clínicos Complexos)
                          </SelectItem>
                          <SelectItem value="gpt-3.5-turbo" className="text-xs">
                            <span>gpt-3.5-turbo</span> (Legado)
                          </SelectItem>
                        </SelectContent>
                      </Select>
                      <p className="text-[11px] text-muted-foreground">
                        O <strong>gpt-4o-mini</strong> é o modelo oficial da OpenAI mais recomendado para velocidade em chats de WhatsApp e custo reduzido.
                      </p>
                    </div>

                    {/* Instruções do Sistema / Personalidade da Clínica */}
                    <div className="space-y-1.5">
                      <Label htmlFor="openaiPrompt" className="text-xs font-semibold">
                        Instrução do Assistente (System Prompt)
                      </Label>
                      <Textarea
                        id="openaiPrompt"
                        rows={3}
                        value={configuracoes.openaiSystemPrompt || ''}
                        onChange={(e) =>
                          setConfiguracoes({
                            ...configuracoes,
                            openaiSystemPrompt: e.target.value,
                          })
                        }
                        placeholder="Ex: Você é a assistente de atendimento da clínica Dra. Rosangela Santos. Seja cordial, acolhedora, responda dúvidas sobre tratamentos e sempre convide o paciente para uma avaliação presencial no JTR."
                        className="text-xs resize-none"
                      />
                      <p className="text-[11px] text-muted-foreground">
                        Define o tom de voz e como o ChatGPT deve responder aos pacientes.
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Card Google Gemini AI */}
              <Card className="border-indigo-200 dark:border-indigo-900/40 shadow-sm">
                <CardHeader className="bg-indigo-50/50 dark:bg-indigo-950/20 py-3">
                  <div className="flex items-center justify-between">
                    <CardTitle className="flex items-center gap-2 text-indigo-700 dark:text-indigo-400 text-sm font-semibold">
                      <Sparkles className="h-4 w-4" />
                      Google Gemini AI (Importação, Scanner de Prontuários & Visão Multimodal)
                    </CardTitle>
                    <Badge variant="outline" className="text-[11px] border-indigo-300 text-indigo-700 dark:text-indigo-300">
                      Suporte a Gemini Pro
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4 pt-3">
                  <div>
                    <Label htmlFor="geminiApiKey" className="text-xs">Chave de API (Google AI Studio)</Label>
                    <p className="text-[11px] text-muted-foreground mb-1.5">
                      Chave oficial gerada no Google AI Studio (inicia com <code>AIzaSy...</code> ou <code>AQ...</code>). Usada para digitalização de prontuários antigos, leitura de receitas manuais e extração automática de dados.
                    </p>
                    <div className="flex gap-2">
                      <Input
                        id="geminiApiKey"
                        type={mostrarGeminiKey ? 'text' : 'password'}
                        value={configuracoes.geminiApiKey || ''}
                        onChange={(e) => setConfiguracoes({ ...configuracoes, geminiApiKey: e.target.value })}
                        placeholder="Ex: AIzaSy... ou AQ..."
                        className="text-xs font-mono"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="shrink-0"
                        onClick={() => setMostrarGeminiKey(!mostrarGeminiKey)}
                        title={mostrarGeminiKey ? 'Ocultar chave' : 'Mostrar chave'}
                      >
                        {mostrarGeminiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={handleTestarGemini}
                        disabled={testandoGemini || !configuracoes.geminiApiKey}
                        className="shrink-0 text-xs gap-1.5 border-indigo-200 text-indigo-700 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                      >
                        {testandoGemini ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Wifi className="h-3.5 w-3.5" />
                        )}
                        Testar Conexão
                      </Button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <Label htmlFor="geminiModel" className="text-xs">Modelo do Gemini</Label>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={handleAtualizarModelos}
                          disabled={carregandoModelos || !configuracoes.geminiApiKey}
                          className="h-6 px-2 text-[11px] text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300 gap-1 font-normal"
                        >
                          {carregandoModelos ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <RefreshCw className="h-3 w-3" />
                          )}
                          Atualizar modelos disponíveis
                        </Button>
                      </div>
                      <Select
                        value={
                          (configuracoes.geminiModel && !/1\.5|2\.0|2\.5-flash/i.test(configuracoes.geminiModel))
                            ? configuracoes.geminiModel
                            : (modelosGemini[0]?.id || 'gemini-3.8-flash')
                        }
                        onValueChange={(val) => setConfiguracoes({ ...configuracoes, geminiModel: val })}
                      >
                        <SelectTrigger id="geminiModel" className="text-xs h-9">
                          <SelectValue placeholder="Selecione um modelo disponível" />
                        </SelectTrigger>
                        <SelectContent className="max-h-[300px]">
                          {modelosGemini.length > 0 ? (
                            modelosGemini.map((m) => (
                              <SelectItem key={m.id} value={m.id} className="text-xs py-2">
                                <div className="flex flex-col gap-0.5 text-left">
                                  <div className="flex items-center gap-1.5 font-medium">
                                    <span>{m.displayName || m.id}</span>
                                    <Badge
                                      variant="secondary"
                                      className={`text-[9px] px-1.5 py-0 h-4 font-normal ${
                                        m.categoria === 'economico'
                                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-300'
                                          : m.categoria === 'alta_capacidade'
                                          ? 'bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300 border-purple-300'
                                          : 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300 border-blue-300'
                                      }`}
                                    >
                                      {m.badge}
                                    </Badge>
                                  </div>
                                  <span className="text-[10px] text-muted-foreground font-mono">
                                    {m.id}
                                  </span>
                                </div>
                              </SelectItem>
                            ))
                          ) : (
                            <>
                              <SelectItem value="gemini-3.8-flash" className="text-xs">
                                Gemini 3.8 Flash (Nova Geração / Ultra-rápido - Recomendado Oficial)
                              </SelectItem>
                              <SelectItem value="gemini-3.5-flash-lite" className="text-xs">
                                Gemini 3.5 Flash-Lite (Econômico / Ultra-rápido)
                              </SelectItem>
                              <SelectItem value="gemini-2.5-pro" className="text-xs">
                                Gemini 2.5 Pro (Maior Capacidade / Raciocínio Profundo)
                              </SelectItem>
                            </>
                          )}
                        </SelectContent>
                      </Select>
                      <p className="text-[10px] text-muted-foreground mt-1">
                        {modelosGemini.length > 0
                          ? `✓ ${modelosGemini.length} modelos disponíveis consultados na API oficial do Google para sua chave.`
                          : 'Clique em "Atualizar modelos disponíveis" para consultar a lista oficial de modelos liberados para sua conta.'}
                      </p>
                    </div>

                    <div className="flex flex-col justify-end">
                      {statusGemini && (
                        <div
                          className={`p-2.5 rounded-lg border text-xs flex items-start gap-2 ${
                            statusGemini.ok
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/30 dark:border-emerald-800 dark:text-emerald-300'
                              : 'bg-red-50 border-red-200 text-red-800 dark:bg-red-950/30 dark:border-red-800 dark:text-red-300'
                          }`}
                        >
                          {statusGemini.ok ? (
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
                          ) : (
                            <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
                          )}
                          <span className="leading-tight">{statusGemini.msg}</span>
                        </div>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Criação de Fichas via Comandos de WhatsApp */}
              <ComandosWhatsappCard />

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <MessageSquare className="h-5 w-5" />
                    WhatsApp Business API (Configurações Gerais)
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div>
                    <Label htmlFor="whatsappToken">Token do WhatsApp</Label>
                    <div className="flex gap-2">
                      <Input
                        id="whatsappToken"
                        type="password"
                        value={tokens.whatsappToken}
                        onChange={(e) => setTokens({ ...tokens, whatsappToken: e.target.value })}
                        placeholder="Digite o token do WhatsApp Business API"
                      />
                      <Button variant="outline" onClick={() => testarConexao('WhatsApp')}>
                        <Wifi className="h-4 w-4 mr-2" />
                        Testar
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Instagram API</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div>
                    <Label htmlFor="instagramToken">Token do Instagram</Label>
                    <div className="flex gap-2">
                      <Input
                        id="instagramToken"
                        type="password"
                        value={tokens.instagramToken}
                        onChange={(e) => setTokens({ ...tokens, instagramToken: e.target.value })}
                        placeholder="Digite o token do Instagram Graph API"
                      />
                      <Button variant="outline" onClick={() => testarConexao('Instagram')}>
                        <Wifi className="h-4 w-4 mr-2" />
                        Testar
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>ASAAS - Gateway de Pagamento</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div>
                    <Label htmlFor="asaasToken">Token ASAAS</Label>
                    <div className="flex gap-2">
                      <Input
                        id="asaasToken"
                        type="password"
                        value={tokens.asaasToken}
                        onChange={(e) => setTokens({ ...tokens, asaasToken: e.target.value })}
                        placeholder="Digite o token da API do ASAAS"
                      />
                      <Button variant="outline" onClick={() => testarConexao('ASAAS')}>
                        <Wifi className="h-4 w-4 mr-2" />
                        Testar
                      </Button>
                    </div>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    O ASAAS é usado para gerar boletos, cobranças via PIX e cartão de crédito.
                  </p>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          <TabsContent value="notificacoes">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Bell className="h-5 w-5" />
                  Configurações de Notificações
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2.5">
                <CompactToggleRow
                  id="emailNotificacoes"
                  testId="toggle-config-email"
                  title="Notificações por e-mail"
                  checked={configuracoes.emailNotificacoes}
                  onCheckedChange={(checked) => setConfiguracoes({...configuracoes, emailNotificacoes: checked})}
                  infoText="Receber notificações importantes da clínica por e-mail."
                />

                <CompactToggleRow
                  id="whatsappLembretes"
                  testId="toggle-config-whatsapp"
                  title="Lembretes via WhatsApp"
                  checked={configuracoes.whatsappLembretes}
                  onCheckedChange={(checked) => setConfiguracoes({...configuracoes, whatsappLembretes: checked})}
                  infoText="Habilita o envio de lembretes de consultas aos pacientes via WhatsApp."
                />

                <CompactToggleRow
                  id="lembrete24h"
                  testId="toggle-config-24h"
                  title="Lembrete 24 horas antes"
                  checked={configuracoes.lembrete24h}
                  onCheckedChange={(checked) => setConfiguracoes({...configuracoes, lembrete24h: checked})}
                  infoText="Dispara lembrete automático de consulta com 24 horas de antecedência."
                />

                <CompactToggleRow
                  id="lembrete2h"
                  testId="toggle-config-2h"
                  title="Lembrete 2 horas antes"
                  checked={configuracoes.lembrete2h}
                  onCheckedChange={(checked) => setConfiguracoes({...configuracoes, lembrete2h: checked})}
                  infoText="Dispara lembrete complementar com 2 horas de antecedência."
                />
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="backup">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Database className="h-5 w-5" />
                  Backup e Segurança
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-6">
                <CompactToggleRow
                  id="backupAutomatico"
                  testId="toggle-config-backup"
                  title="Backup automático no computador"
                  checked={configuracoes.backupAutomatico}
                  onCheckedChange={(checked) => setConfiguracoes({...configuracoes, backupAutomatico: checked})}
                  infoText="Gera download automático periódico dos dados apenas no computador. Em celulares e tablets, permanece inativo para não baixar arquivos indesejados."
                />

                <div className="space-y-2">
                  <Label>Frequência do Backup</Label>
                  <div className="flex gap-2">
                    {['diario', 'semanal', 'mensal'].map((freq) => (
                      <Button
                        key={freq}
                        variant={configuracoes.frequenciaBackup === freq ? 'default' : 'outline'}
                        onClick={() => setConfiguracoes({...configuracoes, frequenciaBackup: freq})}
                      >
                        {freq.charAt(0).toUpperCase() + freq.slice(1)}
                      </Button>
                    ))}
                  </div>
                </div>

                <div className="pt-4 border-t">
                  <input
                    ref={restoreInputRef}
                    type="file"
                    accept="application/json"
                    className="hidden"
                    onChange={handleRestore}
                  />
                  <Button variant="outline" className="mr-2" onClick={handleBackupNow} disabled={backupLoading || restoreLoading}>
                    {backupLoading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Database className="h-4 w-4 mr-2" />}
                    {backupLoading && progresso ? `Fazendo backup... ${progresso.percentual}%` : 'Fazer Backup Agora'}
                  </Button>
                  <Button variant="outline" onClick={() => restoreInputRef.current?.click()} disabled={restoreLoading || backupLoading}>
                    {restoreLoading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Shield className="h-4 w-4 mr-2" />}
                    {restoreLoading && progresso ? `Restaurando... ${progresso.percentual}%` : 'Restaurar Backup'}
                  </Button>

                  <div className="mt-4 space-y-2">
                    <BackupProgress progresso={progresso} titulo={restoreLoading ? 'Restauração' : backupLoading ? 'Backup' : undefined} />
                    {resumoRestauracao && (
                      <p className="text-sm text-muted-foreground">
                        Restauração concluída: {resumoRestauracao} Atualizando a página...
                      </p>
                    )}
                  </div>
                </div>


              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </Layout>
  );
};

export default Configuracoes;

