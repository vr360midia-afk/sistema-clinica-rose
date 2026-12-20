import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  Eraser,
  Info,
  Loader2,
  MapPin,
  MessageSquareText,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  calcularPlanoAplicacaoImportacao,
  CampoCadastroImportavel,
  ConflitoSobrescritaCampo,
  detectarPossiveisDuplicados,
  interpretarTextoCadastroWhatsapp,
  OrigemOpcaoResumo,
  PacienteResumoDuplicidade,
  PossivelDuplicadoPaciente,
  ResultadoInterpretacaoWhatsapp,
  ROTULOS_CAMPOS_CADASTRO,
} from '@/utils/cadastroInteligenteWhatsappEngine';
import { consultarViaCep } from '@/utils/viaCepService';

interface ImportarDadosWhatsappCardProps {
  valoresAtuais: Partial<Record<CampoCadastroImportavel, string>>;
  origensDisponiveis: OrigemOpcaoResumo[];
  pacientesExistentes: PacienteResumoDuplicidade[];
  ignorarPacienteId?: string;
  onAplicarCampos: (
    campos: Partial<Record<CampoCadastroImportavel, string>>,
    meta: { abrirComplementares: boolean; cepIdentificado?: string }
  ) => void;
  compacto?: boolean;
}

export const ImportarDadosWhatsappCard: React.FC<ImportarDadosWhatsappCardProps> = ({
  valoresAtuais,
  origensDisponiveis,
  pacientesExistentes,
  ignorarPacienteId,
  onAplicarCampos,
  compacto = false,
}) => {
  // Texto original mantido exclusivamente em memória efêmera (nunca gravado em logs, storage ou banco)
  const [textoWhatsapp, setTextoWhatsapp] = useState('');
  const [resultado, setResultado] = useState<ResultadoInterpretacaoWhatsapp | null>(null);
  const [conflitosPendentes, setConflitosPendentes] = useState<ConflitoSobrescritaCampo[]>([]);
  const [duplicadosEncontrados, setDuplicadosEncontrados] = useState<PossivelDuplicadoPaciente[]>([]);
  const [consultandoViaCep, setConsultandoViaCep] = useState(false);

  const handleIdentificarEPreencher = () => {
    const limpo = textoWhatsapp.trim();
    if (!limpo) {
      toast.info('Cole a mensagem recebida do paciente pelo WhatsApp antes de identificar.');
      return;
    }

    // Interpretação 100% local e determinística — zero envio externo
    const parsed = interpretarTextoCadastroWhatsapp(limpo, { origensDisponiveis });
    const plano = calcularPlanoAplicacaoImportacao(valoresAtuais, parsed.campos);

    const candidatoDuplicidade = {
      nome: parsed.campos.nome || valoresAtuais.nome,
      cpf: parsed.campos.cpf || valoresAtuais.cpf,
      telefone: parsed.campos.telefone || valoresAtuais.telefone,
      email: parsed.campos.email || valoresAtuais.email,
    };
    const duplicados = detectarPossiveisDuplicados(
      candidatoDuplicidade,
      pacientesExistentes,
      ignorarPacienteId
    );

    setResultado(parsed);
    setConflitosPendentes(plano.conflitos);
    setDuplicadosEncontrados(duplicados);

    const qtdDireto = Object.keys(plano.aplicarDireto).length;
    if (qtdDireto > 0) {
      onAplicarCampos(plano.aplicarDireto, {
        abrirComplementares: parsed.possuiCamposComplementares,
        cepIdentificado: parsed.cepIdentificado,
      });
    } else if (parsed.cepIdentificado) {
      onAplicarCampos({}, { abrirComplementares: parsed.possuiCamposComplementares, cepIdentificado: parsed.cepIdentificado });
    }

    if (qtdDireto > 0 && plano.conflitos.length === 0) {
      toast.success(
        `${qtdDireto} campo(s) preenchido(s) automaticamente. Revise todos os dados antes de cadastrar.`
      );
    } else if (qtdDireto > 0 && plano.conflitos.length > 0) {
      toast.info(
        `${qtdDireto} campo(s) vazio(s) preenchido(s). ${plano.conflitos.length} campo(s) já preenchido(s) aguardam sua confirmação.`
      );
    } else if (plano.conflitos.length > 0) {
      toast.info(
        `${plano.conflitos.length} campo(s) já preenchido(s) possuem valor diferente — confirme se deseja sobrescrever.`
      );
    } else if (parsed.identificados.length > 0) {
      toast.info('Todos os campos identificados já estavam preenchidos com os mesmos dados.');
    } else {
      toast.warning(
        'Não foi possível identificar campos estruturados com segurança. Verifique os alertas abaixo ou preencha manualmente.'
      );
    }
  };

  const handleConfirmarSobrescritaCampo = (conflito: ConflitoSobrescritaCampo) => {
    onAplicarCampos(
      { [conflito.campo]: conflito.valorImportado },
      {
        abrirComplementares: true,
        cepIdentificado: conflito.campo === 'cep' ? conflito.valorImportado : undefined,
      }
    );
    setConflitosPendentes((prev) => prev.filter((c) => c.campo !== conflito.campo));
    toast.success(`Campo "${conflito.rotulo}" atualizado conforme sua confirmação.`);
  };

  const handleManterCampoAtual = (campo: CampoCadastroImportavel) => {
    setConflitosPendentes((prev) => prev.filter((c) => c.campo !== campo));
  };

  const handleConfirmarTodosConflitos = () => {
    const patch: Partial<Record<CampoCadastroImportavel, string>> = {};
    for (const c of conflitosPendentes) {
      patch[c.campo] = c.valorImportado;
    }
    onAplicarCampos(patch, {
      abrirComplementares: true,
      cepIdentificado: patch.cep,
    });
    const total = conflitosPendentes.length;
    setConflitosPendentes([]);
    toast.success(`${total} campo(s) sobrescrito(s) após sua confirmação.`);
  };

  const handleConsultarViaCepSobDemanda = async () => {
    const cep = resultado?.cepIdentificado || valoresAtuais.cep;
    if (!cep) return;
    setConsultandoViaCep(true);
    try {
      const res = await consultarViaCep(cep);
      if (res.ok && res.endereco) {
        const enderecoAtual = (valoresAtuais.endereco || '').trim();
        if (enderecoAtual && enderecoAtual.toLowerCase() !== res.endereco.enderecoFormatado.toLowerCase()) {
          // Protege contra sobrescrita silenciosa do endereço já preenchido
          setConflitosPendentes((prev) => {
            const semAntigo = prev.filter((c) => c.campo !== 'endereco');
            return [
              ...semAntigo,
              {
                campo: 'endereco',
                rotulo: `${ROTULOS_CAMPOS_CADASTRO.endereco} (ViaCEP)`,
                valorAtual: enderecoAtual,
                valorImportado: res.endereco!.enderecoFormatado,
              },
            ];
          });
          toast.info('ViaCEP retornou o endereço. Confirme abaixo se deseja substituir o endereço atual.');
        } else {
          onAplicarCampos(
            { endereco: res.endereco.enderecoFormatado, cep: res.endereco.cep },
            { abrirComplementares: true, cepIdentificado: res.endereco.cep }
          );
          toast.success('Endereço preenchido via ViaCEP (complemente o número se necessário).');
        }
      } else {
        toast.info(res.motivo || 'Não foi possível consultar o ViaCEP agora. Preencha manualmente.');
      }
    } finally {
      setConsultandoViaCep(false);
    }
  };

  const handleLimpar = () => {
    setTextoWhatsapp('');
    setResultado(null);
    setConflitosPendentes([]);
    setDuplicadosEncontrados([]);
  };

  return (
    <Card
      className="shadow-sm border-emerald-500/30 bg-emerald-50/30 dark:bg-emerald-950/15 min-w-0"
      data-testid="card-importar-whatsapp"
    >
      <CardHeader className={compacto ? 'pb-2.5 pt-3.5 px-3.5 sm:px-5' : 'pb-3'}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-sm sm:text-base font-semibold text-foreground flex items-center gap-2 min-w-0">
            <MessageSquareText className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className="truncate">Importar dados do WhatsApp</span>
          </CardTitle>
          <Badge
            variant="outline"
            className="text-[11px] font-medium border-emerald-500/40 text-emerald-700 dark:text-emerald-300 bg-background/80 gap-1 shrink-0"
          >
            <ShieldCheck className="h-3 w-3" />
            100% local • sem IA externa
          </Badge>
        </div>
        <p className="text-xs text-muted-foreground leading-relaxed">
          Cole a mensagem enviada pelo paciente (com ou sem emojis, em qualquer ordem). Os dados serão
          identificados localmente para sua revisão — nada é salvo automaticamente.
        </p>
      </CardHeader>

      <CardContent className={compacto ? 'space-y-3 px-3.5 sm:px-5 pb-4' : 'space-y-3.5'}>
        <Textarea
          value={textoWhatsapp}
          onChange={(e) => setTextoWhatsapp(e.target.value)}
          data-testid="textarea-importar-whatsapp"
          rows={compacto ? 4 : 5}
          placeholder={
            'Cole aqui a mensagem completa do WhatsApp. Exemplo:\n' +
            '📝 Nome completo: Maria Clara Santos\n' +
            '🪪 CPF: 000.000.000-00\n' +
            '🎂 Data de nascimento: 15/03/1992\n' +
            '📧 E-mail: maria@exemplo.com\n' +
            '📍 Endereço completo: Rua ..., Bairro, Cidade - AL\n' +
            '🦷 Quando foi sua última visita ao dentista?: Há 6 meses'
          }
          className="bg-background text-sm leading-relaxed resize-y min-h-[104px]"
        />

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <Button
            type="button"
            onClick={handleIdentificarEPreencher}
            data-testid="btn-identificar-preencher-whatsapp"
            className="h-10 sm:h-9 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold gap-2 flex-1 sm:flex-initial"
          >
            <Sparkles className="h-4 w-4 shrink-0" />
            Identificar e Preencher Dados
          </Button>

          {resultado?.cepIdentificado && (
            <Button
              type="button"
              variant="outline"
              onClick={handleConsultarViaCepSobDemanda}
              disabled={consultandoViaCep}
              data-testid="btn-viacep-importacao-whatsapp"
              className="h-10 sm:h-9 gap-1.5 text-xs bg-background"
            >
              {consultandoViaCep ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <MapPin className="h-3.5 w-3.5 text-primary" />
              )}
              Consultar ViaCEP ({resultado.cepIdentificado})
            </Button>
          )}

          {(textoWhatsapp || resultado) && (
            <Button
              type="button"
              variant="ghost"
              onClick={handleLimpar}
              data-testid="btn-limpar-importacao-whatsapp"
              className="h-10 sm:h-9 text-xs text-muted-foreground gap-1.5 sm:ml-auto"
            >
              <Eraser className="h-3.5 w-3.5" />
              Limpar texto
            </Button>
          )}
        </div>

        {/* ALERTA DE POSSÍVEL DUPLICIDADE */}
        {duplicadosEncontrados.length > 0 && (
          <div
            className="rounded-lg border border-amber-500/50 bg-amber-50/90 dark:bg-amber-950/35 p-3 space-y-1.5"
            data-testid="alerta-duplicidade-whatsapp"
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
              <Users className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              Possível paciente duplicado encontrado ({duplicadosEncontrados.length})
            </div>
            <ul className="space-y-1 text-xs text-amber-900/90 dark:text-amber-200/90">
              {duplicadosEncontrados.slice(0, 3).map((dup) => (
                <li key={dup.pacienteId} className="break-words">
                  <strong>{dup.nome}</strong>
                  {dup.telefone ? ` • ${dup.telefone}` : ''}
                  {dup.cpf ? ` • CPF ${dup.cpf}` : ''}
                  {dup.status ? ` (${dup.status})` : ''} —{' '}
                  <span className="underline">{dup.motivos.join(', ')}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* PROTEÇÃO CONTRA SOBRESCRITA DE DADOS EXISTENTES */}
        {conflitosPendentes.length > 0 && (
          <div
            className="rounded-lg border border-blue-500/40 bg-blue-50/80 dark:bg-blue-950/30 p-3 space-y-2.5"
            data-testid="painel-conflitos-sobrescrita"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-900 dark:text-blue-200">
                <RefreshCw className="h-3.5 w-3.5 shrink-0" />
                Campos já preenchidos não foram sobrescritos ({conflitosPendentes.length})
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setConflitosPendentes([])}
                  className="h-7 text-[11px] px-2 bg-background"
                >
                  Manter atuais
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleConfirmarTodosConflitos}
                  data-testid="btn-confirmar-todos-conflitos"
                  className="h-7 text-[11px] px-2.5 bg-blue-600 hover:bg-blue-700 text-white"
                >
                  Sobrescrever todos
                </Button>
              </div>
            </div>

            <div className="space-y-2">
              {conflitosPendentes.map((c) => (
                <div
                  key={c.campo}
                  className="rounded-md bg-background/90 border border-border/70 p-2 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="min-w-0 space-y-0.5 break-words">
                    <div className="font-semibold text-foreground">{c.rotulo}</div>
                    <div className="text-muted-foreground">
                      Atual: <span className="text-foreground">{c.valorAtual}</span>
                    </div>
                    <div className="text-emerald-700 dark:text-emerald-400">
                      Importado: <span className="font-medium">{c.valorImportado}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => handleManterCampoAtual(c.campo)}
                      className="h-7 text-[11px] px-2"
                    >
                      Manter
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleConfirmarSobrescritaCampo(c)}
                      data-testid={`btn-sobrescrever-${c.campo}`}
                      className="h-7 text-[11px] px-2.5 border-blue-500/50 text-blue-700 dark:text-blue-300"
                    >
                      Sobrescrever
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* RESUMO ESTRUTURADO: IDENTIFICADOS / AMBÍGUOS / AUSENTES */}
        {resultado && (
          <div
            className="rounded-lg border border-border bg-background/90 p-3 space-y-3"
            data-testid="resumo-importacao-whatsapp"
          >
            {/* Identificados */}
            {resultado.identificados.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  Dados identificados ({resultado.identificados.length})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {resultado.identificados.map((item) => (
                    <Badge
                      key={item.campo}
                      variant="secondary"
                      className="text-[11px] font-normal bg-emerald-100/80 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200 border border-emerald-500/30 max-w-full whitespace-normal text-left py-1 px-2"
                    >
                      <strong className="mr-1">{item.rotulo}:</strong>
                      <span className="break-words">{item.valorExibicao}</span>
                    </Badge>
                  ))}
                </div>
              </div>
            )}

            {/* Atenção / Inválidos / Ambíguos */}
            {resultado.alertas.length > 0 && (
              <div className="space-y-1.5" data-testid="alertas-importacao-whatsapp">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  Atenção / Informações ambíguas ou inválidas ({resultado.alertas.length})
                </div>
                <div className="space-y-1">
                  {resultado.alertas.map((alerta, idx) => (
                    <div
                      key={`${alerta.rotulo}-${idx}`}
                      className="text-xs rounded-md bg-amber-50 dark:bg-amber-950/30 border border-amber-500/30 px-2.5 py-1.5 text-amber-900 dark:text-amber-200 break-words"
                    >
                      <strong>{alerta.rotulo}:</strong> "{alerta.valorBruto}" — {alerta.motivo}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Ausentes (transparência: nada foi inventado) */}
            {resultado.ausentes.length > 0 && (
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                  <ClipboardPaste className="h-3 w-3 shrink-0" />
                  Não informados na mensagem (deixados em branco):
                </div>
                <div className="flex flex-wrap gap-1">
                  {resultado.ausentes.map((c) => (
                    <Badge
                      key={c}
                      variant="outline"
                      className="text-[11px] font-normal text-muted-foreground"
                    >
                      {ROTULOS_CAMPOS_CADASTRO[c]}
                    </Badge>
                  ))}
                </div>
              </div>
            )}

            {/* Aviso de Integração Clínica da Última Visita */}
            {resultado.possuiUltimaVisitaRelatada && (
              <div
                className="flex items-start gap-2 rounded-md bg-sky-50 dark:bg-sky-950/30 border border-sky-500/30 p-2.5 text-xs text-sky-900 dark:text-sky-200"
                data-testid="aviso-integracao-clinica-relato"
              >
                <Info className="h-4 w-4 shrink-0 mt-0.5 text-sky-600 dark:text-sky-400" />
                <span>
                  <strong>Integração clínica:</strong> a última visita ao dentista foi vinculada ao
                  histórico clínico como <strong>informação relatada pelo paciente</strong> (não
                  confirmada pela profissional). Nenhuma anamnese assinada é gerada automaticamente.
                </span>
              </div>
            )}

            <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground pt-1 border-t border-border/60">
              <UserCheck className="h-3.5 w-3.5 shrink-0 text-primary" />
              Revise e edite os campos preenchidos antes de clicar em Cadastrar Paciente.
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default ImportarDadosWhatsappCard;
