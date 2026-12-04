import React, { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Archive, Building2, CreditCard, RotateCcw, Save } from 'lucide-react';
import {
  CartaoCreditoConfigV4,
  ContaFinanceiraV4,
  LABELS_TIPO_CONTA_V4,
  ReferenciaSaldoInicialV4,
  TipoContaFinanceiraV4,
} from '@/types/contasFinanceirasV4';
import { centavosParaReais, reaisParaCentavos } from '@/utils/contasFinanceirasEngine';

const CORES_V4 = [
  '#FF7A00',
  '#8A05BE',
  '#00D084',
  '#00A868',
  '#10B981',
  '#2563EB',
  '#0D9488',
  '#EC7000',
  '#CC0000',
  '#6366F1',
  '#475569',
];

const ICONES_V4 = [
  { id: 'building-2', label: 'Banco' },
  { id: 'wallet', label: 'Carteira / Pagamento' },
  { id: 'credit-card', label: 'Cartão / Maquininha' },
  { id: 'banknote', label: 'Caixa Físico' },
  { id: 'piggy-bank', label: 'Poupança / Reserva' },
  { id: 'trending-up', label: 'Investimentos' },
  { id: 'landmark', label: 'Financeira' },
];

interface ModalCadastroContaV4Props {
  isOpen: boolean;
  onClose: () => void;
  contaEdicao?: ContaFinanceiraV4 | null;
  cartaoConfigEdicao?: CartaoCreditoConfigV4 | null;
  contasDisponiveis: ContaFinanceiraV4[];
  onCriar: (dados: any) => Promise<any>;
  onAtualizar: (id: string, dados: any) => Promise<boolean>;
  onArquivar: (id: string, arquivar: boolean) => Promise<boolean>;
}

function toDatetimeLocal(iso?: string | null): string {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 16);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const ModalCadastroContaV4: React.FC<ModalCadastroContaV4Props> = ({
  isOpen,
  onClose,
  contaEdicao,
  cartaoConfigEdicao,
  contasDisponiveis,
  onCriar,
  onAtualizar,
  onArquivar,
}) => {
  const [nome, setNome] = useState('');
  const [instituicao, setInstituicao] = useState('');
  const [tipo, setTipo] = useState<TipoContaFinanceiraV4>('conta_corrente');
  const [tipoPersonalizado, setTipoPersonalizado] = useState('');
  const [cor, setCor] = useState('#2563EB');
  const [icone, setIcone] = useState('building-2');
  const [saldoInicial, setSaldoInicial] = useState('0.00');
  const [dataSaldoInicial, setDataSaldoInicial] = useState(toDatetimeLocal());
  const [referenciaSaldoInicial, setReferenciaSaldoInicial] =
    useState<ReferenciaSaldoInicialV4>('abertura_dia');
  const [contaDestinoPadraoId, setContaDestinoPadraoId] = useState<string>('nenhuma');
  const [observacoes, setObservacoes] = useState('');
  const [chavePix, setChavePix] = useState('');
  const [agencia, setAgencia] = useState('');
  const [numeroConta, setNumeroConta] = useState('');

  // Campos de cartão de crédito empresarial
  const [limiteTotal, setLimiteTotal] = useState('0.00');
  const [diaFechamento, setDiaFechamento] = useState('5');
  const [diaVencimento, setDiaVencimento] = useState('12');
  const [contaPagamentoPadraoId, setContaPagamentoPadraoId] = useState<string>('nenhuma');
  const [bandeira, setBandeira] = useState('');
  const [ultimos4, setUltimos4] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (contaEdicao) {
      setNome(contaEdicao.nome);
      setInstituicao(contaEdicao.instituicao || '');
      setTipo(contaEdicao.tipo);
      setTipoPersonalizado(contaEdicao.tipoPersonalizado || '');
      setCor(contaEdicao.cor || '#2563EB');
      setIcone(contaEdicao.icone || 'building-2');
      setSaldoInicial(centavosParaReais(contaEdicao.saldoInicialCentavos).toFixed(2));
      setDataSaldoInicial(toDatetimeLocal(contaEdicao.dataSaldoInicial));
      setReferenciaSaldoInicial(contaEdicao.referenciaSaldoInicial || 'abertura_dia');
      setContaDestinoPadraoId(contaEdicao.contaDestinoPadraoId || 'nenhuma');
      setObservacoes(contaEdicao.observacoes || '');
      setChavePix(contaEdicao.chavePix || '');
      setAgencia(contaEdicao.agencia || '');
      setNumeroConta(contaEdicao.numeroConta || '');
      setLimiteTotal(
        cartaoConfigEdicao
          ? centavosParaReais(cartaoConfigEdicao.limiteTotalCentavos).toFixed(2)
          : '0.00'
      );
      setDiaFechamento(String(cartaoConfigEdicao?.diaFechamento || 5));
      setDiaVencimento(String(cartaoConfigEdicao?.diaVencimento || 12));
      setContaPagamentoPadraoId(cartaoConfigEdicao?.contaPagamentoPadraoId || 'nenhuma');
      setBandeira(cartaoConfigEdicao?.bandeira || '');
      setUltimos4(cartaoConfigEdicao?.ultimos4Digitos || '');
    } else {
      setNome('');
      setInstituicao('');
      setTipo('conta_corrente');
      setTipoPersonalizado('');
      setCor('#2563EB');
      setIcone('building-2');
      setSaldoInicial('0.00');
      setDataSaldoInicial(toDatetimeLocal());
      setReferenciaSaldoInicial('abertura_dia');
      setContaDestinoPadraoId('nenhuma');
      setObservacoes('');
      setChavePix('');
      setAgencia('');
      setNumeroConta('');
      setLimiteTotal('0.00');
      setDiaFechamento('5');
      setDiaVencimento('12');
      setContaPagamentoPadraoId('nenhuma');
      setBandeira('');
      setUltimos4('');
    }
  }, [isOpen, contaEdicao, cartaoConfigEdicao]);

  const contasBancariasLiquidas = contasDisponiveis.filter(
    (c) =>
      c.ativa &&
      c.id !== contaEdicao?.id &&
      (c.tipo === 'conta_corrente' || c.tipo === 'conta_pagamento' || c.tipo === 'caixa_fisico')
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nome.trim()) return;
    setSalvando(true);
    try {
      const isoRef = new Date(dataSaldoInicial).toISOString();
      const payload: any = {
        nome: nome.trim(),
        instituicao: (instituicao || nome).trim(),
        tipo,
        tipoPersonalizado: tipo === 'outros' ? tipoPersonalizado.trim() || null : null,
        cor,
        icone,
        saldoInicialCentavos:
          tipo === 'cartao_credito_empresarial' ? 0 : reaisParaCentavos(saldoInicial),
        dataSaldoInicial: isoRef,
        referenciaSaldoInicial,
        contaDestinoPadraoId:
          (tipo === 'operadora_cartao' || tipo === 'financeira_credito') &&
          contaDestinoPadraoId !== 'nenhuma'
            ? contaDestinoPadraoId
            : null,
        observacoes: observacoes.trim() || null,
        chavePix: chavePix.trim() || null,
        agencia: agencia.trim() || null,
        numeroConta: numeroConta.trim() || null,
      };

      if (tipo === 'cartao_credito_empresarial') {
        payload.cartaoConfig = {
          limiteTotalCentavos: reaisParaCentavos(limiteTotal),
          diaFechamento: Math.max(1, Math.min(31, parseInt(diaFechamento) || 5)),
          diaVencimento: Math.max(1, Math.min(31, parseInt(diaVencimento) || 12)),
          contaPagamentoPadraoId:
            contaPagamentoPadraoId !== 'nenhuma' ? contaPagamentoPadraoId : null,
          bandeira: bandeira.trim() || undefined,
          ultimos4Digitos: ultimos4.replace(/\D/g, '').slice(-4) || undefined,
        };
      }

      const ok = contaEdicao
        ? await onAtualizar(contaEdicao.id, payload)
        : Boolean(await onCriar(payload));

      if (ok) onClose();
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            {tipo === 'cartao_credito_empresarial' ? (
              <CreditCard className="h-5 w-5 text-primary" />
            ) : (
              <Building2 className="h-5 w-5 text-primary" />
            )}
            {contaEdicao ? `Editar Conta: ${contaEdicao.nome}` : 'Nova Conta Financeira'}
          </DialogTitle>
          <DialogDescription className="text-xs">
            Uma mesma instituição pode possuir múltiplas funções (ex.: conta corrente, operadora e cartão empresarial)
            ou mais de uma conta distinta sem duplicar saldos.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Nome da Conta *</Label>
              <Input
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder="Ex: Contabilizei PJ, InfinitePay, Cartão Nubank..."
                required
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">Instituição Financeira *</Label>
              <Input
                value={instituicao}
                onChange={(e) => setInstituicao(e.target.value)}
                placeholder="Ex: Banco Inter, Nubank, Ton, InfinitePay..."
                required
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">Tipo de Conta *</Label>
              <Select value={tipo} onValueChange={(v) => setTipo(v as TipoContaFinanceiraV4)}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(LABELS_TIPO_CONTA_V4).map(([key, label]) => (
                    <SelectItem key={key} value={key} className="text-xs">
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {tipo === 'outros' ? (
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Nome do Tipo Personalizado *</Label>
                <Input
                  value={tipoPersonalizado}
                  onChange={(e) => setTipoPersonalizado(e.target.value)}
                  placeholder="Ex: Fundo de Obras, Consórcio..."
                  required
                  className="h-9 text-xs"
                />
              </div>
            ) : (
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Ícone Visual</Label>
                <Select value={icone} onValueChange={setIcone}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ICONES_V4.map((ic) => (
                      <SelectItem key={ic.id} value={ic.id} className="text-xs">
                        {ic.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          {/* Cor visual */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Cor de Identificação</Label>
            <div className="flex flex-wrap gap-2">
              {CORES_V4.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setCor(hex)}
                  className={`w-6 h-6 rounded-full border-2 transition-transform ${
                    cor === hex ? 'scale-110 border-foreground ring-2 ring-primary/40' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: hex }}
                  title={hex}
                />
              ))}
            </div>
          </div>

          {/* Saldo Inicial e Data de Referência (não aplicável a limite de cartão empresarial) */}
          {tipo !== 'cartao_credito_empresarial' && (
            <div className="rounded-lg border p-3 bg-muted/20 space-y-3">
              <p className="text-xs font-bold text-foreground">
                Marco Zero — Saldo Inicial e Referência
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold">Saldo Inicial (R$)</Label>
                  <Input
                    type="number"
                    step="0.01"
                    value={saldoInicial}
                    onChange={(e) => setSaldoInicial(e.target.value)}
                    className="h-8 text-xs font-semibold"
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold">Data e Hora de Referência *</Label>
                  <Input
                    type="datetime-local"
                    value={dataSaldoInicial}
                    onChange={(e) => setDataSaldoInicial(e.target.value)}
                    required
                    className="h-8 text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold">Momento do Saldo *</Label>
                  <Select
                    value={referenciaSaldoInicial}
                    onValueChange={(v) => setReferenciaSaldoInicial(v as ReferenciaSaldoInicialV4)}
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="abertura_dia" className="text-xs">
                        Abertura do dia (antes das movs.)
                      </SelectItem>
                      <SelectItem value="encerramento_dia" className="text-xs">
                        Encerramento do dia (já inclui o dia)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
          )}

          {/* Conta de Destino de Repasse (Operadora / Financeira) */}
          {(tipo === 'operadora_cartao' || tipo === 'financeira_credito') && (
            <div className="rounded-lg border border-blue-500/30 bg-blue-500/5 p-3 space-y-2">
              <Label className="text-xs font-bold text-blue-700 dark:text-blue-400">
                Conta Bancária de Destino dos Repasses (Opcional)
              </Label>
              <Select value={contaDestinoPadraoId} onValueChange={setContaDestinoPadraoId}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Selecione onde o repasse cai..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="nenhuma" className="text-xs">
                    Definir manualmente em cada repasse
                  </SelectItem>
                  {contasBancariasLiquidas.map((c) => (
                    <SelectItem key={c.id} value={c.id} className="text-xs">
                      {c.nome} ({c.instituicao})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground">
                Vendas autorizadas nesta operadora ficam em Recebíveis de Cartão e só entram no saldo disponível ao serem liquidadas na conta de destino.
              </p>
            </div>
          )}

          {/* Configuração específica de Cartão de Crédito Empresarial */}
          {tipo === 'cartao_credito_empresarial' && (
            <div className="rounded-lg border border-purple-500/30 bg-purple-500/5 p-3 space-y-3">
              <p className="text-xs font-bold text-purple-700 dark:text-purple-400">
                Configuração do Cartão Empresarial (O limite nunca soma no saldo disponível)
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold">Limite Total (R$) *</Label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    value={limiteTotal}
                    onChange={(e) => setLimiteTotal(e.target.value)}
                    className="h-8 text-xs font-semibold"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold">Dia Fechamento *</Label>
                  <Input
                    type="number"
                    min="1"
                    max="31"
                    value={diaFechamento}
                    onChange={(e) => setDiaFechamento(e.target.value)}
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold">Dia Vencimento *</Label>
                  <Input
                    type="number"
                    min="1"
                    max="31"
                    value={diaVencimento}
                    onChange={(e) => setDiaVencimento(e.target.value)}
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold">Últimos 4 dígitos</Label>
                  <Input
                    maxLength={4}
                    placeholder="1234"
                    value={ultimos4}
                    onChange={(e) => setUltimos4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    className="h-8 text-xs font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold">Bandeira</Label>
                  <Input
                    placeholder="Visa, Mastercard, Elo..."
                    value={bandeira}
                    onChange={(e) => setBandeira(e.target.value)}
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold">Conta Bancária p/ Pagamento da Fatura</Label>
                  <Select value={contaPagamentoPadraoId} onValueChange={setContaPagamentoPadraoId}>
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="nenhuma" className="text-xs">
                        Escolher ao pagar a fatura
                      </SelectItem>
                      {contasBancariasLiquidas.map((c) => (
                        <SelectItem key={c.id} value={c.id} className="text-xs">
                          {c.nome}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
          )}

          {/* Dados bancários opcionais */}
          {(tipo === 'conta_corrente' || tipo === 'conta_pagamento' || tipo === 'poupanca_reserva') && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="space-y-1">
                <Label className="text-[11px]">Chave PIX (opcional)</Label>
                <Input value={chavePix} onChange={(e) => setChavePix(e.target.value)} className="h-8 text-xs" />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Agência (opcional)</Label>
                <Input value={agencia} onChange={(e) => setAgencia(e.target.value)} className="h-8 text-xs" />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Conta (opcional)</Label>
                <Input value={numeroConta} onChange={(e) => setNumeroConta(e.target.value)} className="h-8 text-xs" />
              </div>
            </div>
          )}

          <div className="space-y-1">
            <Label className="text-xs font-semibold">Observações</Label>
            <Textarea
              rows={2}
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              placeholder="Informações internas, titularidade ou finalidade da conta..."
              className="text-xs resize-none"
            />
          </div>

          <DialogFooter className="flex flex-col sm:flex-row items-center justify-between gap-2 pt-2 border-t">
            <div>
              {contaEdicao && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={async () => {
                    const ok = await onArquivar(contaEdicao.id, contaEdicao.ativa);
                    if (ok) onClose();
                  }}
                  className="text-xs gap-1.5 text-amber-600 border-amber-500/40 hover:bg-amber-500/10"
                >
                  {contaEdicao.ativa ? (
                    <>
                      <Archive className="h-3.5 w-3.5" /> Arquivar (Preserva Histórico)
                    </>
                  ) : (
                    <>
                      <RotateCcw className="h-3.5 w-3.5" /> Reativar Conta
                    </>
                  )}
                </Button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={onClose} className="text-xs">
                Cancelar
              </Button>
              <Button type="submit" size="sm" disabled={salvando || !nome.trim()} className="text-xs gap-1.5 font-semibold">
                <Save className="h-3.5 w-3.5" />
                {salvando ? 'Salvando...' : contaEdicao ? 'Salvar Alterações' : 'Cadastrar Conta'}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
