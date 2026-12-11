import React, { useMemo, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Columns2, Download, Expand, Image as ImageIcon, Search, ShieldCheck, SlidersHorizontal, ZoomIn } from 'lucide-react';
import { classificarFotosClinicas, FaseFotoClinica, FotoClinicaCatalogada } from '@/utils/jornadaPacienteEngine';

interface GaleriaInteligenteFotosProps {
  documentosPaciente: any[];
  pacienteNome?: string;
}

const FASE_LABELS: Record<FaseFotoClinica, string> = {
  inicial: 'Inicial / Antes',
  evolucao: 'Evolução',
  final: 'Final / Depois',
  outras: 'Clínicas gerais',
};

export const GaleriaInteligenteFotos: React.FC<GaleriaInteligenteFotosProps> = ({
  documentosPaciente,
  pacienteNome,
}) => {
  const fotos = useMemo(() => classificarFotosClinicas(documentosPaciente), [documentosPaciente]);
  const [faseFiltro, setFaseFiltro] = useState<'todas' | FaseFotoClinica>('todas');
  const [busca, setBusca] = useState('');
  const [modo, setModo] = useState<'grade' | 'lado_a_lado' | 'antes_depois'>('grade');
  const [fotoEsquerdaId, setFotoEsquerdaId] = useState<string>('');
  const [fotoDireitaId, setFotoDireitaId] = useState<string>('');
  const [sliderPos, setSliderPos] = useState<number>(50);
  const [lightboxFoto, setLightboxFoto] = useState<FotoClinicaCatalogada | null>(null);
  const [zoomAtivo, setZoomAtivo] = useState(false);

  const fotosFiltradas = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return fotos.filter((f) => {
      if (faseFiltro !== 'todas' && f.fase !== faseFiltro) return false;
      if (!q) return true;
      return (
        f.nome.toLowerCase().includes(q) ||
        f.tratamentoLabel.toLowerCase().includes(q) ||
        f.procedimentoLabel.toLowerCase().includes(q) ||
        f.dataIso.includes(q)
      );
    });
  }, [fotos, faseFiltro, busca]);

  const fotoAntes = useMemo(() => {
    if (fotoEsquerdaId) return fotos.find((f) => f.id === fotoEsquerdaId) || fotos[fotos.length - 1] || null;
    return fotos.find((f) => f.fase === 'inicial') || fotos[fotos.length - 1] || null;
  }, [fotos, fotoEsquerdaId]);

  const fotoDepois = useMemo(() => {
    if (fotoDireitaId) return fotos.find((f) => f.id === fotoDireitaId) || fotos[0] || null;
    return fotos.find((f) => f.fase === 'final') || fotos[0] || null;
  }, [fotos, fotoDireitaId]);

  const handleDownloadAutorizado = (foto: FotoClinicaCatalogada) => {
    const a = document.createElement('a');
    a.href = foto.url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.download = foto.nome;
    a.click();
  };

  return (
    <div className="space-y-4" data-testid="galeria-inteligente-fotos-v470">
      <Card className="border-border/80">
        <CardHeader className="pb-3 space-y-2.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <CardTitle className="text-sm sm:text-base flex items-center gap-2">
                <ImageIcon className="h-4 w-4 text-primary" />
                Galeria Inteligente de Fotografias ({fotos.length})
              </CardTitle>
              <CardDescription className="text-xs">
                Organizada por data, fase clínica e procedimento. Reutiliza os arquivos originais do prontuário sem duplicação no Storage.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant={modo === 'grade' ? 'default' : 'outline'}
                onClick={() => setModo('grade')}
                className="h-8 text-xs"
              >
                Grade
              </Button>
              <Button
                type="button"
                size="sm"
                variant={modo === 'lado_a_lado' ? 'default' : 'outline'}
                onClick={() => setModo('lado_a_lado')}
                disabled={fotos.length < 2}
                className="h-8 text-xs gap-1"
              >
                <Columns2 className="h-3.5 w-3.5" />
                Lado a lado
              </Button>
              <Button
                type="button"
                size="sm"
                variant={modo === 'antes_depois' ? 'default' : 'outline'}
                onClick={() => setModo('antes_depois')}
                disabled={fotos.length < 2}
                className="h-8 text-xs gap-1"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Antes × Depois
              </Button>
            </div>
          </div>

          <div className="rounded-lg border border-border/70 bg-muted/30 px-3 py-2 text-[11px] text-muted-foreground flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
            <span>
              Originais preservados sem edição automática e sem diagnóstico automatizado por imagem. Uso externo/publicitário exige Termo de Autorização de Uso de Imagem assinado.
            </span>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Filtrar por procedimento, descrição ou data..."
                className="pl-8 h-9 text-xs"
              />
            </div>
            <div className="flex flex-wrap gap-1">
              {(['todas', 'inicial', 'evolucao', 'final', 'outras'] as const).map((fase) => (
                <button
                  key={fase}
                  type="button"
                  onClick={() => setFaseFiltro(fase)}
                  className={`h-8 min-h-0 px-2.5 rounded-lg text-xs font-medium border transition-colors ${
                    faseFiltro === fase
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-background text-muted-foreground border-border hover:text-foreground'
                  }`}
                >
                  {fase === 'todas' ? 'Todas' : FASE_LABELS[fase]}
                </button>
              ))}
            </div>
          </div>
        </CardHeader>

        <CardContent>
          {fotos.length === 0 ? (
            <div className="py-10 text-center space-y-1.5 text-muted-foreground">
              <ImageIcon className="h-8 w-8 mx-auto opacity-50" />
              <p className="text-sm font-medium text-foreground">Nenhuma fotografia clínica registrada</p>
              <p className="text-xs">
                As imagens adicionadas em Documentos e Fotos ou no Prontuário aparecerão automaticamente organizadas aqui.
              </p>
            </div>
          ) : modo === 'antes_depois' && fotoAntes && fotoDepois ? (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  value={fotoAntes.id}
                  onChange={(e) => setFotoEsquerdaId(e.target.value)}
                  className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs"
                  aria-label="Selecionar foto Antes"
                >
                  {fotos.map((f) => (
                    <option key={f.id} value={f.id}>
                      Antes: {f.nome} ({f.dataIso || 's/d'})
                    </option>
                  ))}
                </select>
                <select
                  value={fotoDepois.id}
                  onChange={(e) => setFotoDireitaId(e.target.value)}
                  className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs"
                  aria-label="Selecionar foto Depois"
                >
                  {fotos.map((f) => (
                    <option key={f.id} value={f.id}>
                      Depois: {f.nome} ({f.dataIso || 's/d'})
                    </option>
                  ))}
                </select>
              </div>

              <div className="relative w-full max-w-2xl mx-auto aspect-[4/3] rounded-2xl overflow-hidden border border-border bg-black select-none">
                <img
                  src={fotoDepois.url}
                  alt={`Depois - ${fotoDepois.nome}`}
                  className="absolute inset-0 w-full h-full object-contain"
                />
                <div
                  className="absolute inset-0 overflow-hidden"
                  style={{ clipPath: `inset(0 ${100 - sliderPos}% 0 0)` }}
                >
                  <img
                    src={fotoAntes.url}
                    alt={`Antes - ${fotoAntes.nome}`}
                    className="w-full h-full object-contain"
                  />
                </div>
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-white shadow-md pointer-events-none"
                  style={{ left: `${sliderPos}%` }}
                />
                <span className="absolute top-2.5 left-2.5 rounded-full bg-black/70 text-white text-[10px] font-semibold px-2.5 py-0.5">
                  ANTES ({fotoAntes.dataIso || 's/d'})
                </span>
                <span className="absolute top-2.5 right-2.5 rounded-full bg-black/70 text-white text-[10px] font-semibold px-2.5 py-0.5">
                  DEPOIS ({fotoDepois.dataIso || 's/d'})
                </span>
              </div>
              <div className="max-w-2xl mx-auto flex items-center gap-3">
                <span className="text-xs text-muted-foreground shrink-0">Antes</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={sliderPos}
                  onChange={(e) => setSliderPos(Number(e.target.value))}
                  className="w-full accent-primary"
                  aria-label="Comparador Antes e Depois"
                />
                <span className="text-xs text-muted-foreground shrink-0">Depois</span>
              </div>
            </div>
          ) : modo === 'lado_a_lado' && fotoAntes && fotoDepois ? (
            <div className="space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {[
                  { label: 'Imagem A', foto: fotoAntes, onChange: setFotoEsquerdaId },
                  { label: 'Imagem B', foto: fotoDepois, onChange: setFotoDireitaId },
                ].map((slot) => (
                  <div key={slot.label} className="space-y-2 rounded-xl border border-border p-2.5">
                    <select
                      value={slot.foto.id}
                      onChange={(e) => slot.onChange(e.target.value)}
                      className="w-full h-9 rounded-lg border border-border bg-background px-2.5 text-xs"
                    >
                      {fotos.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.nome} ({f.dataIso || 's/d'})
                        </option>
                      ))}
                    </select>
                    <div className="aspect-[4/3] rounded-lg overflow-hidden bg-black flex items-center justify-center">
                      <img
                        src={slot.foto.url}
                        alt={slot.foto.nome}
                        loading="lazy"
                        className="w-full h-full object-contain"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {fotosFiltradas.map((f) => (
                <div
                  key={f.id}
                  className="group rounded-xl border border-border overflow-hidden bg-card flex flex-col"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setZoomAtivo(false);
                      setLightboxFoto(f);
                    }}
                    className="relative aspect-square bg-muted overflow-hidden w-full"
                  >
                    <img
                      src={f.url}
                      alt={f.nome}
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                    />
                    <span className="absolute top-1.5 left-1.5 rounded-md bg-black/65 text-white text-[10px] px-1.5 py-0.5">
                      {FASE_LABELS[f.fase]}
                    </span>
                  </button>
                  <div className="p-2.5 space-y-1 flex-1 flex flex-col justify-between">
                    <div>
                      <p className="text-xs font-semibold text-foreground truncate" title={f.nome}>
                        {f.nome}
                      </p>
                      <p className="text-[10px] text-muted-foreground">
                        {f.dataIso || 'Data não informada'} • {f.procedimentoLabel}
                      </p>
                    </div>
                    <div className="flex items-center justify-end gap-1 pt-1">
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        onClick={() => {
                          setZoomAtivo(false);
                          setLightboxFoto(f);
                        }}
                        className="h-7 w-7"
                        title="Ampliar em tela cheia"
                      >
                        <Expand className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        onClick={() => handleDownloadAutorizado(f)}
                        className="h-7 w-7"
                        title="Download autorizado"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Lightbox Tela Cheia com Zoom */}
      <Dialog open={Boolean(lightboxFoto)} onOpenChange={(o) => !o && setLightboxFoto(null)}>
        <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between gap-2 pr-6 text-sm sm:text-base">
              <span className="truncate">
                {lightboxFoto?.nome} {pacienteNome ? `— ${pacienteNome}` : ''}
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setZoomAtivo((z) => !z)}
                  className="h-8 text-xs gap-1"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                  {zoomAtivo ? 'Ajustar' : 'Ampliar 1.6x'}
                </Button>
                {lightboxFoto && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => handleDownloadAutorizado(lightboxFoto)}
                    className="h-8 text-xs gap-1"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Baixar
                  </Button>
                )}
              </div>
            </DialogTitle>
          </DialogHeader>
          {lightboxFoto && (
            <div className="overflow-auto rounded-xl bg-black p-2 flex items-center justify-center max-h-[72vh]">
              <img
                src={lightboxFoto.url}
                alt={lightboxFoto.nome}
                className={`transition-transform duration-200 ${zoomAtivo ? 'scale-150 origin-top' : 'max-h-[68vh] object-contain'}`}
              />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default GaleriaInteligenteFotos;
