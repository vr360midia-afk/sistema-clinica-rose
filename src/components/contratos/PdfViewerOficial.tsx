import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import {
  Download,
  Loader2,
  Maximize2,
  Minimize2,
  ZoomIn,
  ZoomOut,
  Scan,
  ShieldCheck,
  AlertCircle,
  RefreshCw,
  FileCheck2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import {
  CachedOfficialPdf,
  fetchOfficialPdfOnce,
} from '@/utils/pdfSessionCache';

export interface PdfViewerOficialProps {
  /** Chave única de cache em memória para reutilizar o mesmo PDF entre inline, tela cheia e download */
  cacheKey: string;
  /** Bytes já carregados em memória (quando disponíveis, evita qualquer nova requisição) */
  initialPdf?: CachedOfficialPdf | null;
  /** URL assinada temporária do PDF oficial arquivado no Storage */
  signedUrl?: string | null;
  /** Caminho canônico no Storage (metadado informativo) */
  pdfPath?: string | null;
  /** Callback para renovar URL temporária se expirar */
  onRefreshSignedUrl?: () => Promise<string | null>;
  /** Callback invocado quando o PDF oficial foi carregado e seu SHA-256 calculado */
  onPdfReady?: (pdf: CachedOfficialPdf, numPages: number) => void;
  /** Título exibido na barra superior */
  title?: string;
  /** Subtítulo exibido na barra superior (ex: paciente • valor) */
  subtitle?: string;
  /** Controla se o visualizador está em modo tela cheia */
  isFullScreen?: boolean;
  /** Alterna modo tela cheia */
  onToggleFullScreen?: () => void;
  /** Aciona download do documento (reutilizando exatamente os mesmos bytes) */
  onDownload?: () => void;
  /** Indica estado de download em andamento */
  downloading?: boolean;
  /** Classe extra para o container em modo embutido */
  className?: string;
  /** Ações extras opcionais na barra (ex: Fechar modal) */
  extraActions?: React.ReactNode;
}

// Cache do módulo pdfjs-dist carregado sob demanda (lazy)
let pdfjsModulePromise: Promise<typeof import('pdfjs-dist')> | null = null;

async function loadPdfJs() {
  if (!pdfjsModulePromise) {
    pdfjsModulePromise = Promise.all([
      import('pdfjs-dist'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    ]).then(([pdfjsLib, workerUrlMod]) => {
      if (pdfjsLib.GlobalWorkerOptions) {
        pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrlMod.default;
      }
      return pdfjsLib;
    });
  }
  return pdfjsModulePromise;
}

interface PageCanvasProps {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  displayWidth: number;
  aspectRatio: number;
  shouldRender: boolean;
  onBecomeVisible: (pageNumber: number, ratio: number) => void;
}

/**
 * Página individual renderizada progressivamente sob demanda (IntersectionObserver),
 * com fundo branco preservado e limite seguro de memória canvas para Safari no iPhone.
 */
const PdfPageSheet: React.FC<PageCanvasProps> = React.memo(
  ({ pdfDoc, pageNumber, displayWidth, aspectRatio, shouldRender, onBecomeVisible }) => {
    const wrapperRef = useRef<HTMLDivElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const [rendered, setRendered] = useState(false);
    const [inView, setInView] = useState(shouldRender || pageNumber <= 2);

    const safeWidth = Math.max(220, Math.floor(displayWidth));
    const safeHeight = Math.max(260, Math.round(safeWidth * aspectRatio));

    // Observa entrada próxima à viewport para renderização progressiva e atualização do indicador de página
    useEffect(() => {
      const el = wrapperRef.current;
      if (!el || typeof IntersectionObserver === 'undefined') {
        setInView(true);
        return;
      }

      const preloadObs = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) {
              setInView(true);
            }
          }
        },
        { rootMargin: '550px 0px' }
      );

      const activeObs = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            onBecomeVisible(pageNumber, entry.isIntersecting ? entry.intersectionRatio : 0);
          }
        },
        { threshold: [0, 0.15, 0.4, 0.65, 0.9] }
      );

      preloadObs.observe(el);
      activeObs.observe(el);

      return () => {
        preloadObs.disconnect();
        activeObs.disconnect();
      };
    }, [pageNumber, onBecomeVisible]);

    useEffect(() => {
      if (!inView && !shouldRender) return;
      let cancelled = false;
      let renderTask: RenderTask | null = null;

      (async () => {
        try {
          const page = await pdfDoc.getPage(pageNumber);
          if (cancelled) return;

          const baseViewport = page.getViewport({ scale: 1 });
          const cssScale = safeWidth / baseViewport.width;
          const viewport = page.getViewport({ scale: cssScale });

          // Proteção Safari iOS: limita DPR a 2x e área máxima do canvas para evitar estouro de memória WebKit
          const rawDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
          let dpr = Math.min(rawDpr, 2);
          const maxPixels = 10_000_000; // < 16M px limite seguro do Safari iOS
          while (viewport.width * dpr * viewport.height * dpr > maxPixels && dpr > 1) {
            dpr = Math.max(1, dpr - 0.25);
          }

          const canvas = canvasRef.current;
          if (!canvas || cancelled) return;

          const ctx = canvas.getContext('2d', { alpha: false });
          if (!ctx) return;

          const targetW = Math.max(1, Math.floor(viewport.width * dpr));
          const targetH = Math.max(1, Math.floor(viewport.height * dpr));

          canvas.width = targetW;
          canvas.height = targetH;
          canvas.style.width = `${Math.floor(viewport.width)}px`;
          canvas.style.height = `${Math.floor(viewport.height)}px`;

          // Fundo branco oficial garantido (mesmo em modo escuro da interface)
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, targetW, targetH);

          const renderViewport = page.getViewport({ scale: cssScale * dpr });
          renderTask = page.render({
            canvasContext: ctx,
            viewport: renderViewport,
            background: '#ffffff',
          });

          await renderTask.promise;
          if (!cancelled) {
            setRendered(true);
          }
        } catch (err: any) {
          if (err?.name !== 'RenderingCancelledException') {
            console.warn(`[PdfViewerOficial] Aviso ao renderizar página ${pageNumber}:`, err);
          }
        }
      })();

      return () => {
        cancelled = true;
        if (renderTask) {
          try {
            renderTask.cancel();
          } catch (_) {}
        }
        // Libera buffers de memória canvas imediatamente (proteção Safari iOS e troca de contrato)
        const c = canvasRef.current;
        if (c) {
          c.width = 0;
          c.height = 0;
        }
      };
    }, [pdfDoc, pageNumber, safeWidth, inView, shouldRender]);

    return (
      <div
        ref={wrapperRef}
        data-pdf-page={pageNumber}
        className="relative mx-auto bg-white shadow-lg rounded-sm border border-slate-300/90 dark:border-slate-700 overflow-hidden shrink-0"
        style={{
          width: `${safeWidth}px`,
          minHeight: `${safeHeight}px`,
          backgroundColor: '#ffffff',
        }}
      >
        <canvas
          ref={canvasRef}
          className="block mx-auto bg-white"
          style={{ display: 'block', backgroundColor: '#ffffff' }}
          aria-label={`Página ${pageNumber} do contrato oficial`}
        />
        {!rendered && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-white text-slate-500 gap-2">
            <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
            <span className="text-[11px] font-medium">Carregando página {pageNumber}...</span>
          </div>
        )}
        <div className="absolute bottom-1.5 right-2 px-1.5 py-0.5 rounded bg-slate-900/65 text-white text-[10px] font-medium pointer-events-none select-none">
          {pageNumber}
        </div>
      </div>
    );
  }
);

PdfPageSheet.displayName = 'PdfPageSheet';

const MIN_ZOOM = 0.6;
const MAX_ZOOM = 3.0;
const ZOOM_STEP = 0.25;

export const PdfViewerOficial: React.FC<PdfViewerOficialProps> = ({
  cacheKey,
  initialPdf,
  signedUrl,
  pdfPath,
  onRefreshSignedUrl,
  onPdfReady,
  title = 'Contrato Oficial Assinado (PDF)',
  subtitle,
  isFullScreen = false,
  onToggleFullScreen,
  onDownload,
  downloading = false,
  className,
  extraActions,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const initialPdfRef = useRef<CachedOfficialPdf | null>(initialPdf || null);
  initialPdfRef.current = initialPdf || null;
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState<number>(0);
  const [pageRatios, setPageRatios] = useState<number[]>([]);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [loadingPdf, setLoadingPdf] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [sha256Hash, setSha256Hash] = useState<string>(initialPdf?.sha256 || '');
  const [retryCounter, setRetryCounter] = useState<number>(0);

  // Largura medida do container para ajuste perfeito (fit-to-width) em iPhone, Android, Tablet e Desktop
  const [containerWidth, setContainerWidth] = useState<number>(360);
  // zoomFactor = 1.0 significa exatamente ajustado à largura disponível (fit-to-width)
  const [zoomFactor, setZoomFactor] = useState<number>(1.0);
  const [pinchPreviewScale, setPinchPreviewScale] = useState<number>(1.0);

  const visibilityRatiosRef = useRef<Map<number, number>>(new Map());
  const pinchStateRef = useRef<{
    active: boolean;
    initialDist: number;
    startZoom: number;
    lastPreview: number;
  }>({ active: false, initialDist: 0, startZoom: 1, lastPreview: 1 });

  // Medição contínua da largura útil (responde a rotação do iPhone e alternância de tela cheia)
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;

    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0) {
        setContainerWidth(rect.width);
      }
    };
    measure();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [isFullScreen]);

  // Bloqueia scroll da página ao fundo e habilita ESC quando em modo tela cheia
  useEffect(() => {
    if (!isFullScreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && onToggleFullScreen) {
        e.preventDefault();
        onToggleFullScreen();
      }
    };
    window.addEventListener('keydown', onKey, true);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey, true);
    };
  }, [isFullScreen, onToggleFullScreen]);

  // Carrega PDF oficial sob demanda (lazy PDF.js + reutilização segura em RAM + cancelamento imediato na troca)
  useEffect(() => {
    let cancelled = false;
    let loadedDoc: PDFDocumentProxy | null = null;
    const abortController = new AbortController();

    // Limpa estado anterior imediatamente para impedir qualquer exibição transitória de PDF de outro paciente
    setPdfDoc(null);
    setNumPages(0);
    setPageRatios([]);
    setCurrentPage(1);
    setSha256Hash('');
    visibilityRatiosRef.current.clear();

    (async () => {
      setLoadingPdf(true);
      setErrorMsg(null);
      try {
        let cached: CachedOfficialPdf | null = initialPdfRef.current || null;

        if (!cached) {
          if (!signedUrl) {
            throw new Error('URL temporária do PDF oficial indisponível no momento.');
          }
          cached = await fetchOfficialPdfOnce(cacheKey, signedUrl, {
            path: pdfPath,
            signal: abortController.signal,
            onRefreshUrl: onRefreshSignedUrl,
          });
        }

        if (cancelled || abortController.signal.aborted) return;
        setSha256Hash(cached.sha256 || '');

        const pdfjsLib = await loadPdfJs();
        if (cancelled || abortController.signal.aborted) return;

        // Passa cópia segura dos bytes porque PDF.js transfere o ArrayBuffer ao Web Worker
        const bytesCopy = new Uint8Array(cached.bytes.byteLength);
        bytesCopy.set(cached.bytes);

        const loadingTask = pdfjsLib.getDocument({
          data: bytesCopy,
          isEvalSupported: false,
          useSystemFonts: true,
        });
        loadedDoc = await loadingTask.promise;
        if (cancelled || abortController.signal.aborted) {
          await loadedDoc.destroy().catch(() => {});
          return;
        }

        const total = loadedDoc.numPages;
        // Lê a proporção da página 1 imediatamente
        const ratios: number[] = new Array(total).fill(1.4142); // A4 padrão
        try {
          const p1 = await loadedDoc.getPage(1);
          const vp1 = p1.getViewport({ scale: 1 });
          const r1 = vp1.height / vp1.width;
          ratios.fill(r1);
        } catch (_) {}

        if (cancelled || abortController.signal.aborted) {
          await loadedDoc.destroy().catch(() => {});
          return;
        }

        setPdfDoc(loadedDoc);
        setNumPages(total);
        setPageRatios(ratios);
        setCurrentPage(1);
        setLoadingPdf(false);

        if (onPdfReady && cached) {
          onPdfReady(cached, total);
        }
      } catch (err: any) {
        if (!cancelled && err?.name !== 'AbortError') {
          console.error('[PdfViewerOficial] Erro ao abrir PDF oficial:', err);
          setErrorMsg(err?.message || 'Não foi possível carregar o PDF oficial do contrato.');
          setLoadingPdf(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      abortController.abort();
      if (loadedDoc) {
        loadedDoc.destroy().catch(() => {});
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cacheKey, signedUrl, retryCounter]);

  // Atualiza indicador da página visível conforme rolagem contínua
  const handlePageVisible = useCallback((pageNum: number, ratio: number) => {
    visibilityRatiosRef.current.set(pageNum, ratio);
    let bestPage = pageNum;
    let bestRatio = -1;
    visibilityRatiosRef.current.forEach((r, p) => {
      if (r > bestRatio) {
        bestRatio = r;
        bestPage = p;
      }
    });
    setCurrentPage(bestPage);
  }, []);

  // Gesto de pinça (pinch-to-zoom) nativo com 2 dedos no iPhone Safari e Android Chrome
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;

    const getTouchDist = (t1: Touch, t2: Touch) =>
      Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        pinchStateRef.current = {
          active: true,
          initialDist: getTouchDist(e.touches[0], e.touches[1]),
          startZoom: zoomFactor,
          lastPreview: 1,
        };
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!pinchStateRef.current.active || e.touches.length !== 2) return;
      e.preventDefault();
      const dist = getTouchDist(e.touches[0], e.touches[1]);
      if (pinchStateRef.current.initialDist <= 0) return;
      const ratio = dist / pinchStateRef.current.initialDist;
      const targetZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, pinchStateRef.current.startZoom * ratio));
      const preview = targetZoom / zoomFactor;
      pinchStateRef.current.lastPreview = preview;
      setPinchPreviewScale(preview);
    };

    const onTouchEnd = () => {
      if (!pinchStateRef.current.active) return;
      const nextZoom = Math.min(
        MAX_ZOOM,
        Math.max(MIN_ZOOM, Number((zoomFactor * pinchStateRef.current.lastPreview).toFixed(2)))
      );
      pinchStateRef.current.active = false;
      setPinchPreviewScale(1);
      if (Math.abs(nextZoom - zoomFactor) > 0.03) {
        setZoomFactor(nextZoom);
      }
    };

    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });

    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [zoomFactor]);

  const handleZoomIn = () => setZoomFactor((z) => Math.min(MAX_ZOOM, Number((z + ZOOM_STEP).toFixed(2))));
  const handleZoomOut = () => setZoomFactor((z) => Math.max(MIN_ZOOM, Number((z - ZOOM_STEP).toFixed(2))));
  const handleFitWidth = () => setZoomFactor(1.0);

  // Calcula largura ideal da folha A4 ajustada à largura útil (sem cortes laterais no iPhone!)
  const isCompactMobile = containerWidth < 520;
  const horizontalPadding = isCompactMobile ? 16 : 36;
  const maxFitWidth = isFullScreen ? 960 : 820;
  const fitWidth = Math.max(240, Math.min(containerWidth - horizontalPadding, maxFitWidth));
  const renderedPageWidth = Math.round(fitWidth * zoomFactor);
  const zoomPercent = Math.round(zoomFactor * 100);

  const viewerChrome = (
    <div
      data-testid="pdf-viewer-oficial"
      data-pdf-sha256={sha256Hash}
      data-pdf-pages={numPages}
      className={cn(
        'flex flex-col bg-card text-foreground overflow-hidden',
        isFullScreen
          ? 'fixed inset-0 z-[9999] w-screen h-[100dvh] rounded-none border-0 shadow-none'
          : 'rounded-xl border border-border shadow-sm w-full',
        className
      )}
      style={
        isFullScreen
          ? {
              paddingTop: 'env(safe-area-inset-top, 0px)',
              paddingBottom: 'env(safe-area-inset-bottom, 0px)',
            }
          : undefined
      }
    >
      {/* Barra Superior Responsiva (Suporte Claro e Escuro) */}
      <div className="bg-slate-100 dark:bg-slate-900 border-b border-border px-2.5 sm:px-4 py-2.5 flex flex-col gap-2 shrink-0">
        {/* Linha 1: Título + Ações Principais */}
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="p-1.5 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 shrink-0">
              <FileCheck2 className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h4 className="font-bold text-xs sm:text-sm text-foreground truncate">{title}</h4>
                <Badge
                  variant="outline"
                  className="hidden sm:inline-flex text-[10px] bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 shrink-0"
                >
                  PDF Oficial Arquivado
                </Badge>
              </div>
              {subtitle && (
                <p className="text-[11px] text-muted-foreground truncate">{subtitle}</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onDownload && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 px-2.5 text-xs gap-1.5 border-border bg-background hover:bg-muted text-foreground"
                onClick={onDownload}
                disabled={downloading}
                title="Baixar PDF Oficial Assinado"
              >
                {downloading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                ) : (
                  <Download className="h-3.5 w-3.5 text-primary" />
                )}
                <span className="hidden xs:inline sm:inline">Baixar PDF</span>
              </Button>
            )}

            {onToggleFullScreen && (
              <Button
                type="button"
                size="sm"
                variant={isFullScreen ? 'secondary' : 'default'}
                className={cn(
                  'h-8 px-2.5 text-xs gap-1.5 font-semibold',
                  !isFullScreen && 'bg-blue-600 hover:bg-blue-700 text-white shadow-xs'
                )}
                onClick={onToggleFullScreen}
                title={isFullScreen ? 'Sair da tela cheia (ESC)' : 'Abrir em modo tela cheia'}
              >
                {isFullScreen ? (
                  <>
                    <Minimize2 className="h-3.5 w-3.5" />
                    <span>Fechar</span>
                  </>
                ) : (
                  <>
                    <Maximize2 className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Tela Cheia</span>
                  </>
                )}
              </Button>
            )}

            {extraActions}
          </div>
        </div>

        {/* Linha 2: Controles de Zoom, Ajustar à Largura e Indicador de Página */}
        <div className="flex items-center justify-between gap-2 flex-wrap border-t border-border/60 pt-2">
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 w-7 p-0 bg-background"
              onClick={handleZoomOut}
              disabled={loadingPdf || zoomFactor <= MIN_ZOOM}
              aria-label="Reduzir zoom"
              title="Reduzir zoom"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </Button>

            <span
              className="text-[11px] font-mono font-semibold text-foreground min-w-[44px] text-center select-none"
              data-testid="pdf-zoom-indicator"
            >
              {zoomPercent}%
            </span>

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 w-7 p-0 bg-background"
              onClick={handleZoomIn}
              disabled={loadingPdf || zoomFactor >= MAX_ZOOM}
              aria-label="Ampliar zoom"
              title="Ampliar zoom"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </Button>

            <Button
              type="button"
              variant={Math.abs(zoomFactor - 1.0) < 0.02 ? 'secondary' : 'outline'}
              size="sm"
              className="h-7 px-2 text-[11px] gap-1 ml-1 bg-background"
              onClick={handleFitWidth}
              disabled={loadingPdf}
              title="Ajustar páginas à largura da tela"
            >
              <Scan className="h-3.5 w-3.5" />
              <span>Ajustar</span>
            </Button>
          </div>

          <div className="flex items-center gap-2">
            {numPages > 0 && (
              <span
                className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-background border border-border text-foreground select-none"
                data-testid="pdf-page-indicator"
              >
                Página {currentPage} de {numPages}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Área de Rolagem Contínua das Páginas Oficiais (Fundo Branco nas Folhas) */}
      <div
        ref={scrollContainerRef}
        className={cn(
          'relative bg-slate-200/85 dark:bg-slate-950 overflow-y-auto w-full',
          zoomFactor > 1.02 ? 'overflow-x-auto' : 'overflow-x-hidden',
          isFullScreen ? 'flex-1 min-h-0' : 'h-[70vh] sm:h-[78vh] min-h-[460px]'
        )}
        style={{
          WebkitOverflowScrolling: 'touch',
          touchAction: zoomFactor > 1.02 ? 'pan-x pan-y' : 'pan-y',
        }}
      >
        {loadingPdf ? (
          <div className="h-full min-h-[360px] flex flex-col items-center justify-center p-6 text-center gap-3">
            <Loader2 className="h-8 w-8 animate-spin text-blue-600 dark:text-blue-400" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-foreground">
                Carregando documento oficial assinado...
              </p>
              <p className="text-xs text-muted-foreground max-w-xs mx-auto">
                Exibindo exatamente o PDF oficial arquivado com todas as páginas, cláusulas, assinaturas, TCLE e termos.
              </p>
            </div>
          </div>
        ) : errorMsg ? (
          <div className="h-full min-h-[340px] flex flex-col items-center justify-center p-6 text-center gap-3">
            <AlertCircle className="h-8 w-8 text-amber-600 dark:text-amber-400" />
            <div className="space-y-1 max-w-sm">
              <p className="text-sm font-semibold text-foreground">
                Não foi possível exibir o PDF oficial nesta tela
              </p>
              <p className="text-xs text-muted-foreground">{errorMsg}</p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setRetryCounter((c) => c + 1)}
                className="gap-1.5 text-xs"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Tentar novamente
              </Button>
              {onDownload && (
                <Button
                  type="button"
                  size="sm"
                  onClick={onDownload}
                  disabled={downloading}
                  className="gap-1.5 text-xs bg-blue-600 hover:bg-blue-700 text-white"
                >
                  <Download className="h-3.5 w-3.5" /> Baixar PDF Oficial
                </Button>
              )}
            </div>
          </div>
        ) : (
          <div
            className={cn(
              'flex flex-col items-center gap-3 sm:gap-4 py-3 sm:py-5',
              isCompactMobile ? 'px-2' : 'px-4'
            )}
            style={{
              minWidth: zoomFactor > 1.02 ? `${renderedPageWidth + horizontalPadding}px` : '100%',
              transform: pinchPreviewScale !== 1 ? `scale(${pinchPreviewScale})` : undefined,
              transformOrigin: 'top center',
            }}
          >
            {pdfDoc &&
              Array.from({ length: numPages }, (_, idx) => {
                const pageNum = idx + 1;
                return (
                  <PdfPageSheet
                    key={`${cacheKey}-p${pageNum}`}
                    pdfDoc={pdfDoc}
                    pageNumber={pageNum}
                    displayWidth={renderedPageWidth}
                    aspectRatio={pageRatios[idx] || 1.4142}
                    shouldRender={pageNum <= 2}
                    onBecomeVisible={handlePageVisible}
                  />
                );
              })}
          </div>
        )}
      </div>

      {/* Rodapé de Integridade Criptográfica e Dica Mobile */}
      <div className="bg-slate-50 dark:bg-slate-900/90 px-3 sm:px-4 py-2 border-t border-border flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground shrink-0">
        <span className="flex items-center gap-1.5 min-w-0">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span className="truncate">
            Documento oficial idêntico ao arquivo para download
            {sha256Hash ? ` • SHA-256: ${sha256Hash.slice(0, 12)}...` : ''}
          </span>
        </span>
        <span className="hidden sm:inline text-[10px] text-muted-foreground">
          Use os botões +/- ou gesto de pinça para ampliar
        </span>
      </div>
    </div>
  );

  if (isFullScreen && typeof document !== 'undefined') {
    return createPortal(viewerChrome, document.body);
  }

  return viewerChrome;
};

export default PdfViewerOficial;
