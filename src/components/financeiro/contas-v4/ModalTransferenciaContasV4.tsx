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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ArrowRightLeft, ShieldCheck } from 'lucide-react';
import { ContaFinanceiraV4 } from '@/types/contasFinanceirasV4';
import { formatarCentavosBRL, reaisParaCentavos } from '@/utils/contasFinanceirasEngine';
import { toast } from 'sonner';

interface ModalTransferenciaContasV4Props {
  isOpen: boolean;
  onClose: () => void;
  contas: ContaFinanceiraV4[];
  contaOrigemInicialId?: string | null;
  onExecutarTransferencia: (params: {
    contaOrigemId: string;
    contaDestinoId: string;
    valorCentavos: number;
    dataTransferencia: string;
    descricao: string;
  }) => Promise<any>;
}

export const ModalTransferenciaContasV4: React.FC<ModalTransferenciaContasV4Props> = ({
  isOpen,
  onClose,
  contas,
  contaOrigemInicialId,
  onExecutarTransferencia,
}) => {
  const [origemId, setOrigemId] = useState('');
  const [destinoId, setDestinoId] = useState('');
  const [valor, setValor] = useState('');
  const [dataTransferencia, setDataTransferencia] = useState(() => new Date().toISOString().slice(0, 16));
  const [descricao, setDescricao] = useState('');
  const [salvando, setSalvando] = useState(false);

  const contasElegiveis = contas.filter(
    (c) => c.ativa && c.tipo !== 'cartao_credito_empresarial'
  );

  useEffect(() => {
    if (isOpen) {
      setOrigemId(contaOrigemInicialId || '');
      setDestinoId('');
      setValor('');
      setDataTransferencia(new Date().toISOString().slice(0, 16));
      setDescricao('');
    }
  }, [isOpen, contaOrigemInicialId]);

  const valorCent = reaisParaCentavos(valor);
  const contaOrigem = contasElegiveis.find((c) => c.id === origemId);
  const contaDestino = contasElegiveis.find((c) => c.id === destinoId);

  const handleConfirmar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!origemId || !destinoId) {
      toast.error('Selecione conta de origem e conta de destino.');
      return;
    }
    if (origemId === destinoId) {
      toast.error('Conta de origem e conta de destino devem ser diferentes.');
      return;
    }
    if (valorCent <= 0) {
      toast.error('Informe um valor maior que zero.');
      return;
    }

    setSalvando(true);
    try {
      const res = await onExecutarTransferencia({
        contaOrigemId: origemId,
        contaDestinoId: destinoId,
        valorCentavos: valorCent,
        dataTransferencia: new Date(dataTransferencia).toISOString(),
        descricao:
          descricao.trim() ||
          `Transferência ${contaOrigem?.nome || ''} -> ${contaDestino?.nome || ''}`,
      });
      if (res?.ok) onClose();
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <ArrowRightLeft className="h-5 w-5 text-primary" />
            Transferência Interna entre Contas
          </DialogTitle>
          <DialogDescription className="text-xs">
            Movimenta saldo entre contas da clínica (ex.: InfinitePay → Contabilizei) de forma atômica, sem contabilizar como nova receita ou despesa.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleConfirmar} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Conta de Origem (Saída) *</Label>
              <Select value={origemId} onValueChange={setOrigemId}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Selecione a origem..." />
                </SelectTrigger>
                <SelectContent>
                  {contasElegiveis.map((c) => (
                    <SelectItem key={c.id} value={c.id} className="text-xs">
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: c.cor }} />
                        <span>{c.nome}</span>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">Conta de Destino (Entrada) *</Label>
              <Select value={destinoId} onValueChange={setDestinoId}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Selecione o destino..." />
                </SelectTrigger>
                <SelectContent>
                  {contasElegiveis
                    .filter((c) => c.id !== origemId)
                    .map((c) => (
                      <SelectItem key={c.id} value={c.id} className="text-xs">
                        <div className="flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: c.cor }} />
                          <span>{c.nome}</span>
                        </div>
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Valor da Transferência (R$) *</Label>
              <Input
                type="number"
                step="0.01"
                min="0.01"
                placeholder="0.00"
                value={valor}
                onChange={(e) => setValor(e.target.value)}
                required
                className="h-9 text-xs font-bold"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">Data e Hora *</Label>
              <Input
                type="datetime-local"
                value={dataTransferencia}
                onChange={(e) => setDataTransferencia(e.target.value)}
                required
                className="h-9 text-xs"
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">Descrição / Referência</Label>
            <Input
              placeholder="Ex: Saque de recebíveis InfinitePay para Contabilizei"
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              className="h-9 text-xs"
            />
          </div>

          {contaOrigem && contaDestino && valorCent > 0 && (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 text-xs space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-emerald-700 dark:text-emerald-400">
                <ShieldCheck className="h-4 w-4" /> Prévia Atômica (Fora do DRE)
              </div>
              <p className="text-[11px]">
                • Saída em <strong>{contaOrigem.nome}</strong>: <span className="text-rose-600 font-semibold">-{formatarCentavosBRL(valorCent)}</span>
              </p>
              <p className="text-[11px]">
                • Entrada em <strong>{contaDestino.nome}</strong>: <span className="text-emerald-600 font-semibold">+{formatarCentavosBRL(valorCent)}</span>
              </p>
            </div>
          )}

          <DialogFooter className="pt-2 border-t">
            <Button type="button" variant="ghost" size="sm" onClick={onClose} className="text-xs">
              Cancelar
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={salvando || !origemId || !destinoId || valorCent <= 0}
              className="text-xs font-semibold gap-1.5"
            >
              <ArrowRightLeft className="h-3.5 w-3.5" />
              {salvando ? 'Transferindo...' : 'Confirmar Transferência'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
