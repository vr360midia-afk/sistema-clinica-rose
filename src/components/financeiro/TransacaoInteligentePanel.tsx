import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import {
  AlertTriangle,
  CheckCircle2,
  Mic,
  Pause,
  Play,
  Sparkles,
  Square,
  Trash2,
  Wand2,
} from 'lucide-react';
import { toast } from 'sonner';
import { useGravacaoAudioOrcamento } from '@/hooks/useGravacaoAudioOrcamento';
import { centavosParaReais } from '@/utils/contasFinanceirasEngine';
import {
  interpretarTransacaoInteligente,
  type ResultadoInterpretacaoTransacao,
} from '@/utils/transacaoInteligenteEngine';
import type { Transacao } from '@/types/shared';

interface TransacaoInteligentePanelProps {
  pacientes: Array<{ id: string; nome: string }>;
  orcamentos: any[];
  transacoes: Transacao[];
  contas: Array<{ id: string; nome: string; instituicao?: string; tipo?: string }>;
  operadoras: Array<{ id: string; nome: string }>;
  onAplicarInterpretacao: (resultado: ResultadoInterpretacaoTransacao) => void;
  onIrParaManual?: () => void;
}

const LABELS_OPERACAO = {
  recebimento: 'Recebimento',
  despesa: 'Despesa',
  conta_a_receber: 'Conta a receber',
  transferencia: 'Transferência entre contas',
} as const;

const brlCent = (cent: number | null) =>
  cent === null
    ? 'Não informado'
    : `R$ ${centavosParaReais(cent).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`;

export const TransacaoInteligentePanel: React.FC<TransacaoInteligentePanelProps> = ({
  pacientes,
  orcamentos,
  transacoes,
  contas,
  operadoras,
  onAplicarInterpretacao,
  onIrParaManual,
}) => {
  const [texto, setTexto] = useState('');
  const [resultado, setResultado] = useState<ResultadoInterpretacaoTransacao | null>(null);

  // Política estrita de privacidade: bloqueia envio de áudio a servidores externos (webkitSpeechRecognition em nuvem).
  // Motor de interpretação de texto opera 100% localmente no navegador.
  const audio = useGravacaoAudioOrcamento(
    (transcricao) => {
      setTexto(transcricao);
    },
    { politicaPrivacidade: 'clinico_estrito' }
  );

  const handleInterpretar = () => {
    if (!texto.trim()) {
      toast.info('Digite ou dite a transação financeira antes de interpretar.');
      return;
    }
    const res = interpretarTransacaoInteligente({
      textoBruto: texto,
      pacientes,
      orcamentos,
      transacoes,
      contas,
      operadoras,
    });
    setResultado(res);
  };

  const handleLimpar = () => {
    setTexto('');
    setResultado(null);
    audio.cancelarGravacao();
  };

  return (
    <div
      className="rounded-xl border border-primary/30 bg-primary/5 p-3.5 space-y-3"
      data-testid="panel-transacao-inteligente"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-primary shrink-0" />
          <div>
            <p className="text-xs font-semibold text-foreground">
              Preenchimento inteligente (motor de texto local)
            </p>
            <p className="text-[11px] text-muted-foreground">
              {audio.reconhecimentoVozNuvemBloqueado
                ? 'Reconhecimento de voz em nuvem desabilitado por privacidade. Digite ou cole o texto abaixo — nada é salvo sem sua revisão.'
                : 'Processamento local — nada é salvo sem sua revisão e confirmação.'}
            </p>
          </div>
        </div>
        {onIrParaManual && (
          <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={onIrParaManual}>
            Editar manualmente
          </Button>
        )}
      </div>

      {/* Controles locais de ditado / gravação */}
      <div className="flex flex-wrap items-center gap-2">
        {audio.estado === 'ocioso' && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 text-xs gap-1.5"
            onClick={() => audio.iniciarGravacao()}
            data-testid="btn-ditar-transacao"
          >
            <Mic className="h-3.5 w-3.5 text-primary" />
            {audio.reconhecimentoVozNuvemBloqueado ? 'Gravar áudio (reprodução local)' : 'Ditar transação'}
          </Button>
        )}
        {audio.estado === 'gravando' && (
          <>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 text-xs gap-1.5"
              onClick={() => audio.pausarGravacao()}
            >
              <Pause className="h-3.5 w-3.5" />
              Pausar ({audio.tempoFormatado})
            </Button>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              className="h-8 text-xs gap-1.5"
              onClick={() => audio.finalizarGravacao()}
            >
              <Square className="h-3.5 w-3.5" />
              Finalizar ditado
            </Button>
          </>
        )}
        {audio.estado === 'pausado' && (
          <>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 text-xs gap-1.5"
              onClick={() => audio.retomarGravacao()}
            >
              <Play className="h-3.5 w-3.5" />
              Retomar
            </Button>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              className="h-8 text-xs gap-1.5"
              onClick={() => audio.finalizarGravacao()}
            >
              <Square className="h-3.5 w-3.5" />
              Finalizar
            </Button>
          </>
        )}
        {texto.trim().length > 0 && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-8 text-xs text-muted-foreground"
            onClick={handleLimpar}
          >
            <Trash2 className="h-3.5 w-3.5 mr-1" />
            Limpar
          </Button>
        )}
      </div>

      <Textarea
        rows={3}
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        placeholder='Ex: "Recebi hoje R$ 1.500 da Maria Clara referente às lentes em resina, sendo R$ 1.000 no PIX da InfinitePay e R$ 500 no cartão da Ton em 3 vezes." ou "Paguei R$ 350 de materiais odontológicos hoje pelo PIX da Caixa."'
        className="text-xs sm:text-sm bg-background"
        data-testid="textarea-transacao-inteligente"
      />

      <div className="flex justify-end">
        <Button
          type="button"
          size="sm"
          onClick={handleInterpretar}
          className="h-8 text-xs gap-1.5"
          data-testid="btn-interpretar-transacao"
        >
          <Wand2 className="h-3.5 w-3.5" />
          Interpretar e revisar
        </Button>
      </div>

      {resultado && (
        <div
          className="rounded-lg border bg-background p-3 space-y-2.5 text-xs"
          data-testid="previa-transacao-inteligente"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-foreground flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
              Prévia para revisão ({LABELS_OPERACAO[resultado.operacao]})
            </span>
            <Badge variant="outline" className="text-[10px]">
              {resultado.status === 'pago' ? 'Liquidado / Pago' : 'Pendente / A vencer'}
            </Badge>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-muted-foreground">
            <div>
              <strong>Valor total:</strong>{' '}
              <span className="text-foreground font-semibold">{brlCent(resultado.valorTotalCentavos)}</span>
            </div>
            <div>
              <strong>Data:</strong>{' '}
              <span className="text-foreground">{resultado.dataIso || resultado.vencimentoIso || 'Hoje (padrão)'}</span>
            </div>
            {resultado.pacienteNome && (
              <div>
                <strong>Paciente:</strong> <span className="text-foreground">{resultado.pacienteNome}</span>
              </div>
            )}
            {resultado.orcamentoTitulo && (
              <div>
                <strong>Tratamento / Orçamento:</strong>{' '}
                <span className="text-foreground">{resultado.orcamentoTitulo}</span>
              </div>
            )}
            {resultado.operacao === 'despesa' && (
              <div>
                <strong>Categoria:</strong> <span className="text-foreground">{resultado.categoriaSugerida}</span>
              </div>
            )}
            {resultado.descricaoSugerida && (
              <div className="sm:col-span-2">
                <strong>Descrição:</strong> <span className="text-foreground">{resultado.descricaoSugerida}</span>
              </div>
            )}
            {resultado.operacao === 'transferencia' && (
              <div className="sm:col-span-2">
                <strong>Transferência:</strong>{' '}
                <span className="text-foreground">
                  {resultado.contaOrigemNome || '(selecione origem)'} →{' '}
                  {resultado.contaDestinoNome || '(selecione destino)'}
                </span>
              </div>
            )}
          </div>

          {resultado.formas.length > 0 && (
            <div className="space-y-1 pt-1 border-t">
              <span className="text-[11px] font-medium text-muted-foreground">
                Forma(s) de pagamento identificada(s):
              </span>
              {resultado.formas.map((f, idx) => (
                <div
                  key={idx}
                  className="flex flex-wrap items-center justify-between gap-1 rounded-md bg-muted/40 px-2.5 py-1.5"
                >
                  <span className="font-medium text-foreground">
                    {f.modalidade.replace(/_/g, ' ').toUpperCase()}
                    {f.parcelas > 1 ? ` (${f.parcelas}x)` : ''}
                    {f.contaNome ? ` • ${f.contaNome}` : ''}
                    {f.operadoraNome ? ` • ${f.operadoraNome}` : ''}
                  </span>
                  <span className="font-semibold text-foreground">{brlCent(f.valorCentavos)}</span>
                </div>
              ))}
            </div>
          )}

          {resultado.ambiguidades.length > 0 && (
            <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-2 space-y-1 text-amber-800 dark:text-amber-300">
              {resultado.ambiguidades.map((amb, i) => (
                <p key={i} className="flex items-start gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                  <span>{amb}</span>
                </p>
              ))}
            </div>
          )}

          {resultado.alertas.length > 0 && (
            <div className="text-[11px] text-muted-foreground space-y-0.5">
              {resultado.alertas.map((al, i) => (
                <p key={i}>• {al}</p>
              ))}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" size="sm" variant="ghost" className="h-8 text-xs" onClick={() => setResultado(null)}>
              Descartar
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
              onClick={() => onAplicarInterpretacao(resultado)}
              data-testid="btn-aplicar-transacao-inteligente"
            >
              Aplicar ao formulário para conferência
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};

export default TransacaoInteligentePanel;
