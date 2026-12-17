import React, { useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { ExternalLink, FileCheck2, ShieldCheck, Upload, CheckCircle2, FileText } from 'lucide-react';
import { toast } from 'sonner';
import {
  prepararVinculoDocumentoCfo,
  URL_ITI_VALIDAR_OFICIAL,
  URL_PORTAL_CFO_OFICIAL,
  type RegistroDocumentoCfoAssistido,
  type TipoDocumentoCfo,
} from '@/utils/cfoAssistidoEngine';
import { hojeIsoMaceio } from '@/utils/dateMaceio';

interface FluxoCfoAssistidoPanelProps {
  pacienteId: string;
  pacienteNome: string;
  onDocumentoVinculado?: (registro: RegistroDocumentoCfoAssistido) => void;
}

const LABELS_TIPO_CFO: Record<TipoDocumentoCfo, string> = {
  receita_simples: 'Receita Odontológica Simples',
  receita_controle_especial: 'Receita de Controle Especial (SNCR)',
  atestado: 'Atestado Odontológico',
  relatorio_odontologico: 'Relatório / Declaração Odontológica',
};

export const FluxoCfoAssistidoPanel: React.FC<FluxoCfoAssistidoPanelProps> = ({
  pacienteId,
  pacienteNome,
  onDocumentoVinculado,
}) => {
  const [tipo, setTipo] = useState<TipoDocumentoCfo>('receita_simples');
  const [dataEmissao, setDataEmissao] = useState(() => hojeIsoMaceio());
  const [codigoValidacao, setCodigoValidacao] = useState('');
  const [linkValidacao, setLinkValidacao] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [arquivoSelecionado, setArquivoSelecionado] = useState<File | null>(null);
  const [processando, setProcessando] = useState(false);
  const [registros, setRegistros] = useState<RegistroDocumentoCfoAssistido[]>([]);

  const handleImportarPdf = async () => {
    if (!arquivoSelecionado) {
      toast.error('Selecione o PDF original assinado emitido no Portal Oficial do CFO.');
      return;
    }
    setProcessando(true);
    try {
      const ab = await arquivoSelecionado.arrayBuffer();
      const registro = await prepararVinculoDocumentoCfo({
        pacienteId,
        tipo,
        codigoValidacaoCfo: codigoValidacao,
        linkValidacaoCfo: linkValidacao,
        observacoesClinicas: observacoes,
        arquivoPdfBytes: new Uint8Array(ab),
        nomeArquivoPdf: arquivoSelecionado.name,
        dataEmissaoOperacional: dataEmissao,
      });
      setRegistros((prev) => [registro, ...prev]);
      onDocumentoVinculado?.(registro);
      setCodigoValidacao('');
      setLinkValidacao('');
      setObservacoes('');
      setArquivoSelecionado(null);
      toast.success('PDF oficial do CFO validado (SHA-256 intacto) e vinculado ao prontuário!');
    } catch (err: any) {
      toast.error(err?.message || 'Não foi possível validar o PDF selecionado.');
    } finally {
      setProcessando(false);
    }
  };

  return (
    <Card className="border-primary/25 shadow-sm" data-testid="panel-fluxo-cfo-assistido">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-primary" />
              Prescrição &amp; Atestado Oficial CFO (Fluxo Assistido)
            </CardTitle>
            <CardDescription className="text-xs mt-0.5">
              Sem scraping e sem armazenamento de credenciais: emita no portal oficial do CFO, importe o PDF original intacto e valide no ITI.
            </CardDescription>
          </div>
          <Badge variant="outline" className="text-[10px]">
            V5.1 Experimental • Paciente: {pacienteNome}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Passo 1: Emitir no Portal Oficial */}
        <div className="rounded-xl border border-border/70 bg-muted/20 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="space-y-0.5">
            <p className="text-xs font-semibold text-foreground">1. Emitir documento no Portal Oficial do CFO</p>
            <p className="text-[11px] text-muted-foreground">
              Assine com seu certificado ICP-Brasil diretamente no portal oficial do Conselho Federal de Odontologia.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <Button
              type="button"
              size="sm"
              onClick={() => window.open(URL_PORTAL_CFO_OFICIAL, '_blank', 'noopener,noreferrer')}
              data-testid="btn-abrir-portal-cfo"
              className="h-8 text-xs gap-1.5"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Portal Oficial CFO
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => window.open(URL_ITI_VALIDAR_OFICIAL, '_blank', 'noopener,noreferrer')}
              data-testid="btn-abrir-iti-validar"
              className="h-8 text-xs gap-1.5"
            >
              <FileCheck2 className="h-3.5 w-3.5" />
              ITI VALIDAR
            </Button>
          </div>
        </div>

        {/* Passo 2: Importar PDF original + código e link de validação */}
        <div className="space-y-3 rounded-xl border border-border/70 p-3">
          <p className="text-xs font-semibold text-foreground">2. Importar PDF original e vincular ao prontuário</p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs">Tipo de documento</Label>
              <Select value={tipo} onValueChange={(v) => setTipo(v as TipoDocumentoCfo)}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(LABELS_TIPO_CFO).map(([k, label]) => (
                    <SelectItem key={k} value={k}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Data de emissão (America/Maceio)</Label>
              <Input
                type="date"
                value={dataEmissao}
                onChange={(e) => setDataEmissao(e.target.value)}
                className="h-9 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs">Código de validação CFO</Label>
              <Input
                value={codigoValidacao}
                onChange={(e) => setCodigoValidacao(e.target.value)}
                placeholder="Ex.: CFO-2026-98AB12CD"
                className="h-9 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Link oficial de validação (HTTPS)</Label>
              <Input
                value={linkValidacao}
                onChange={(e) => setLinkValidacao(e.target.value)}
                placeholder="https://prescricao.cfo.org.br/validar/..."
                className="h-9 text-xs"
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label className="text-xs">PDF original assinado (preservado byte a byte)</Label>
            <Input
              type="file"
              accept="application/pdf,.pdf"
              onChange={(e) => setArquivoSelecionado(e.target.files?.[0] || null)}
              className="h-9 text-xs"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-xs">Observação clínica no prontuário (opcional)</Label>
            <Textarea
              rows={2}
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              placeholder="Ex.: Prescrição pós-operatória entregue ao paciente após exodontia do elemento 48."
              className="text-xs"
            />
          </div>

          <div className="flex justify-end">
            <Button
              type="button"
              size="sm"
              disabled={processando || !arquivoSelecionado}
              onClick={handleImportarPdf}
              className="h-8 text-xs gap-1.5"
            >
              <Upload className="h-3.5 w-3.5" />
              {processando ? 'Calculando SHA-256...' : 'Vincular PDF Original ao Prontuário'}
            </Button>
          </div>
        </div>

        {registros.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-semibold text-foreground">Documentos CFO vinculados nesta sessão</p>
            {registros.map((r) => (
              <div
                key={r.id}
                className="rounded-lg border border-emerald-500/35 bg-emerald-500/[0.06] p-2.5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="font-semibold flex items-center gap-1.5 text-foreground">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                    <FileText className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{LABELS_TIPO_CFO[r.tipo]} — {r.nomeArquivoPdfOriginal}</span>
                  </p>
                  <p className="text-[11px] text-muted-foreground font-mono truncate">
                    Código: {r.codigoValidacaoCfo || '—'} • SHA-256: {r.sha256PdfOriginal.slice(0, 20)}...
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {r.linkValidacaoCfo && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 text-[11px]"
                      onClick={() => window.open(r.linkValidacaoCfo, '_blank', 'noopener,noreferrer')}
                    >
                      Validar CFO
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 text-[11px]"
                    onClick={() => window.open(URL_ITI_VALIDAR_OFICIAL, '_blank', 'noopener,noreferrer')}
                  >
                    ITI VALIDAR
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default FluxoCfoAssistidoPanel;
