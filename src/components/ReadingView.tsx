import React, { useCallback, useEffect, useRef, useState } from 'react';
import { OpenSheetMusicDisplay } from 'opensheetmusicdisplay';
import { fitScore } from './scoreLayout';
import { Metronome } from './Metronome';
import type { PageRange } from '../engine/types';
import { GeneratedResult } from '../engine/generator';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
  ZoomIn,
  ZoomOut
} from 'lucide-react';

interface ReadingViewProps {
  currentPieceResult: GeneratedResult;
  onGenerateNext: () => void;
  onGeneratePrev: () => void;
  onExit: () => void;
  historyIndex: number;
  historyCount: number;
}

const ZOOM_STORAGE_KEY = 'piano_sight_reading_zoom_scale';
const MIN_ZOOM_SCALE = 0.7;
const MAX_ZOOM_SCALE = 1.4;

function getInitialZoomScale(): number {
  try {
    const saved = localStorage.getItem(ZOOM_STORAGE_KEY);
    if (saved) {
      const parsed = parseFloat(saved);
      if (!Number.isNaN(parsed) && parsed >= MIN_ZOOM_SCALE && parsed <= MAX_ZOOM_SCALE) {
        return parsed;
      }
    }
  } catch {
    // Ignore storage access errors
  }
  return 1.0;
}

function verticalInsets(element: HTMLElement) {
  const css = getComputedStyle(element);
  return parseFloat(css.paddingTop) + parseFloat(css.paddingBottom) +
    parseFloat(css.borderTopWidth) + parseFloat(css.borderBottomWidth);
}

export const ReadingView: React.FC<ReadingViewProps> = ({
  currentPieceResult,
  onGenerateNext,
  onGeneratePrev,
  onExit,
  historyIndex
}) => {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const osmdContainerRef = useRef<HTMLDivElement>(null);
  const osmdInstanceRef = useRef<OpenSheetMusicDisplay | null>(null);
  const isLoadedRef = useRef<boolean>(false);
  const isNavigatingRef = useRef<boolean>(false);
  const titleRef = useRef<HTMLElement>(null);
  const layoutRef = useRef<{
    width: number; height: number; scale: number; page: number;
    pages: number;
  } | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const [leftTouchFlash, setLeftTouchFlash] = useState(false);
  const [rightTouchFlash, setRightTouchFlash] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(!!document.fullscreenElement);
  const [showToolbar, setShowToolbar] = useState(true);
  const [zoomScale, setZoomScale] = useState<number>(getInitialZoomScale);
  const [currentPage, setCurrentPage] = useState<number>(0);

  const { pageRanges } = currentPieceResult.piece;
  const [totalPages, setTotalPages] = useState(pageRanges.length);
  const safePage = Math.min(currentPage, totalPages - 1);

  const canGoLeft = safePage > 0 || historyIndex > 0;
  const hasNextPage = safePage < totalPages - 1;

  // Apply responsive layout & page slice on the existing OSMD instance
  const applyLayoutAndRender = useCallback(
    (scale: number, pageIdx: number) => {
      const osmd = osmdInstanceRef.current;
      const container = osmdContainerRef.current;
      const viewport = scrollContainerRef.current;
      const title = titleRef.current;
      const paper = container?.parentElement;
      if (!osmd || !container || !viewport || !title || !paper || !isLoadedRef.current) return;

      const width = container.clientWidth;
      const height = viewport.clientHeight - verticalInsets(viewport) - verticalInsets(paper) - title.offsetHeight;
      if (width <= 0) return;

      const previous = layoutRef.current;
      const sameSize = previous && previous.width === width && previous.height === height && previous.scale === scale;
      if (sameSize && previous.page === pageIdx) return;

      const rules = osmd.EngravingRules;
      rules.RenderXMeasuresPerLineAkaSystem = width < 560 ? 2 : 0;
      // Use zero-based indices even for pieces with a pickup.
      rules.MinMeasureToDrawNumber = 0;
      rules.MaxMeasureToDrawNumber = 0;
      const draw = (range: PageRange, zoom: number) => {
        rules.MinMeasureToDrawIndex = range.startIdx;
        rules.MaxMeasureToDrawIndex = range.endIdx;
        const compact = zoom < 0.8 && width >= 560;
        rules.MinimumDistanceBetweenSystems = compact ? 5 : 7.5;
        rules.PageBottomMargin = compact ? 1.5 : 3.5;
        osmd.zoom = zoom;
        osmd.render();
        return container.offsetHeight;
      };

      const { page, pages } = fitScore(pageRanges, width, height, scale, pageIdx, draw,
        Boolean(sameSize && previous.pages > 1));
      layoutRef.current = { width, height, scale, page, pages };
      setTotalPages(pages);
      if (page !== pageIdx) setCurrentPage(page);
    },
    [pageRanges]
  );

  // 1. Create OSMD instance ONCE on mount and clean up on unmount
  useEffect(() => {
    const container = osmdContainerRef.current;
    if (!container) return;

    const osmd = new OpenSheetMusicDisplay(container, {
      autoResize: false,
      drawTitle: false,
      drawSubtitle: false,
      drawComposer: false,
      drawCredits: false,
      drawPartNames: false,
      drawMetronomeMarks: true,
      backend: 'svg',
      pageFormat: 'Endless',
      stretchLastSystemLine: false,
      spacingFactorSoftmax: 8,
      pageBackgroundColor: '#fdfcf8',
      defaultFontFamily: "'Playfair Display', Georgia, 'Times New Roman', serif"
    });

    const rules = osmd.EngravingRules;
    rules.PageBackgroundColor = '#fdfcf8';
    rules.DefaultFontFamily = "'Playfair Display', Georgia, 'Times New Roman', serif";
    rules.PageTopMargin = 2.2;
    rules.PageBottomMargin = 3.5;
    rules.PageLeftMargin = 2.2;
    rules.PageRightMargin = 2.2;
    rules.TitleTopDistance = 1.8;
    rules.TitleBottomDistance = 1.5;
    rules.StaffDistance = 6.5;
    rules.BetweenStaffDistance = 5.5;
    // OSMD gates long-slur flattening on the starting tangent alone. A
    // shallow start with a steep end can otherwise push the bass staff down.
    rules.SlurHeightFlattenLongSlursCutoffAngle = rules.SlurTangentMinAngle - 1;
    rules.SlurHeightFlattenLongSlursFactorByWidth = 1.2;
    rules.MinimumDistanceBetweenSystems = 7.5;
    rules.MinNoteDistance = 2.2;
    rules.StretchLastSystemLine = false;
    rules.LastSystemMaxScalingFactor = 1.4;
    rules.RenderMeasureNumbersOnlyAtSystemStart = true;
    rules.MetronomeMarkXShift = 0;
    rules.MetronomeMarkYShift = -3.2;
    rules.TempoYSpacing = 1.5;

    osmdInstanceRef.current = osmd;

    return () => {
      isLoadedRef.current = false;
      try {
        osmd.clear();
      } catch {
        // Ignore cleanup errors if container is already detached
      }
      osmdInstanceRef.current = null;
    };
  }, []);

  // 2. Load new MusicXML whenever the piece changes (resetting to Page 1)
  useEffect(() => {
    const osmd = osmdInstanceRef.current;
    if (!osmd) return;

    let cancelled = false;
    isLoadedRef.current = false;
    layoutRef.current = null;
    setCurrentPage(0);

    osmd
      .load(currentPieceResult.musicXml)
      .then(() => {
        if (cancelled) return;
        isLoadedRef.current = true;
        applyLayoutAndRender(zoomScale, 0);
        if (scrollContainerRef.current) {
          scrollContainerRef.current.scrollTop = 0;
        }
        isNavigatingRef.current = false;
      })
      .catch(err => {
        if (cancelled) return;
        console.error('Error rendering MusicXML in OSMD:', err);
        isNavigatingRef.current = false;
      });

    return () => {
      cancelled = true;
    };
    // Intentionally exclude zoomScale so zoom adjustments re-render without reloading XML
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPieceResult]);

  // 3. Re-render when user turns a page or adjusts zoom scale
  useEffect(() => {
    try {
      localStorage.setItem(ZOOM_STORAGE_KEY, String(zoomScale));
    } catch {
      // Ignore storage errors
    }
    if (isLoadedRef.current) {
      applyLayoutAndRender(zoomScale, safePage);
      if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = 0;
      }
      isNavigatingRef.current = false;
    }
  }, [zoomScale, safePage, applyLayoutAndRender]);

  // Observe the viewport and title, never the height of the rendered score.
  useEffect(() => {
    const viewport = scrollContainerRef.current;
    const title = titleRef.current;
    if (!viewport || !title) return;
    let timer: number | undefined;
    const observer = new ResizeObserver(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => applyLayoutAndRender(zoomScale, safePage), 120);
    });
    observer.observe(viewport);
    observer.observe(title);

    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
    };
  }, [zoomScale, safePage, applyLayoutAndRender]);

  // 5. Screen Wake Lock so the tablet stays awake on a music stand
  useEffect(() => {
    let wakeLock: WakeLockSentinel | null = null;
    let released = false;

    const requestWakeLock = async () => {
      if (released || !('wakeLock' in navigator)) return;
      try {
        wakeLock = await navigator.wakeLock.request('screen');
      } catch {
        // Wake lock may be unavailable or denied in background tabs
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        requestWakeLock();
      }
    };

    requestWakeLock();
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      released = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (wakeLock) {
        wakeLock.release().catch(() => {});
      }
    };
  }, []);

  // 6. Auto-hide toolbar shortly after opening ReadingView
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setShowToolbar(false);
    }, 3500);
    return () => window.clearTimeout(timer);
  }, []);

  // 7. Fullscreen state listener
  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  const triggerLeftAction = useCallback(() => {
    if (!canGoLeft || isNavigatingRef.current) return;
    isNavigatingRef.current = true;

    setLeftTouchFlash(true);
    window.setTimeout(() => setLeftTouchFlash(false), 180);

    if (safePage > 0) {
      setCurrentPage(safePage - 1);
    } else {
      onGeneratePrev();
    }
  }, [canGoLeft, safePage, onGeneratePrev]);

  const triggerRightAction = useCallback(() => {
    if (isNavigatingRef.current) return;
    isNavigatingRef.current = true;

    setRightTouchFlash(true);
    window.setTimeout(() => setRightTouchFlash(false), 180);

    if (hasNextPage) {
      setCurrentPage(safePage + 1);
    } else {
      onGenerateNext();
    }
  }, [hasNextPage, safePage, onGenerateNext]);

  const adjustZoom = useCallback((delta: number) => {
    setZoomScale(prev => {
      const next = Math.round((prev + delta) * 10) / 10;
      return Math.max(MIN_ZOOM_SCALE, Math.min(MAX_ZOOM_SCALE, next));
    });
  }, []);

  // 8. Keyboard navigation shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === ' ' && e.target instanceof HTMLButtonElement) return;
      if (e.key === 'ArrowRight' || e.key === ' ') {
        e.preventDefault();
        triggerRightAction();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        triggerLeftAction();
      } else if (e.key === 'Escape') {
        onExit();
      } else if (e.key === '+' || e.key === '=') {
        adjustZoom(0.1);
      } else if (e.key === '-') {
        adjustZoom(-0.1);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [triggerLeftAction, triggerRightAction, onExit, adjustZoom]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  // Horizontal swipe gesture (doesn't interfere with vertical scrolling)
  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    touchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY
    };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!touchStartRef.current || e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - touchStartRef.current.x;
    const dy = e.changedTouches[0].clientY - touchStartRef.current.y;
    touchStartRef.current = null;

    if (Math.abs(dx) > 75 && Math.abs(dx) > Math.abs(dy) * 1.8) {
      if (dx < 0) {
        triggerRightAction();
      } else {
        triggerLeftAction();
      }
    }
  };

  return (
    <>
    <Metronome piece={currentPieceResult.piece} />
    <div
      ref={scrollContainerRef}
      className="sheet-music-container"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* Edge Touch Zones (Single-tap page turns & piece navigation) */}
      <div
        className={`touch-zone-left ${leftTouchFlash ? 'touch-flash' : ''} ${!canGoLeft ? 'touch-zone-disabled' : ''}`}
        onClick={triggerLeftAction}
        title={
          safePage > 0
            ? 'Tap left edge for previous page'
            : canGoLeft
              ? 'Tap left edge for previous piece'
              : undefined
        }
        aria-label={safePage > 0 ? 'Previous page' : 'Previous piece'}
      />
      <div
        className={`touch-zone-right ${rightTouchFlash ? 'touch-flash' : ''}`}
        onClick={triggerRightAction}
        title={hasNextPage ? 'Tap right edge to turn page' : 'Tap right edge for next piece'}
        aria-label={hasNextPage ? 'Next page' : 'Next piece'}
      />

      {/* Auto-Hiding Floating Control Bar */}
      <nav className={`reading-overlay-bar ${showToolbar ? '' : 'reading-overlay-bar--hidden'}`}>
        <button className="icon-btn" onClick={onExit} title="Back to Settings" aria-label="Back to Settings">
          <ArrowLeft size={19} />
        </button>

        <div className="reading-bar-divider" />

        <button
          className="icon-btn"
          onClick={triggerLeftAction}
          disabled={!canGoLeft}
          title={safePage > 0 ? 'Previous Page' : 'Previous Piece'}
          aria-label={safePage > 0 ? 'Previous Page' : 'Previous Piece'}
        >
          <ChevronLeft size={19} />
        </button>

        <span
          className="reading-bar-meta"
          title={currentPieceResult.piece.pedagogicalTags.join(' · ')}
        >
          #{historyIndex + 1} · {currentPieceResult.piece.keyName} · L{currentPieceResult.piece.difficulty}
          {totalPages > 1 ? ` · p. ${safePage + 1}/${totalPages}` : ''}
        </span>

        <button
          className="icon-btn"
          onClick={triggerRightAction}
          title={hasNextPage ? 'Turn Page' : 'Next Piece'}
          aria-label={hasNextPage ? 'Turn Page' : 'Next Piece'}
        >
          <ChevronRight size={19} />
        </button>

        <div className="reading-bar-divider" />

        <button
          className="icon-btn"
          onClick={() => adjustZoom(-0.1)}
          disabled={zoomScale <= MIN_ZOOM_SCALE}
          title="Decrease Staff Size"
          aria-label="Decrease Staff Size"
        >
          <ZoomOut size={17} />
        </button>

        <button
          className="icon-btn"
          onClick={() => adjustZoom(0.1)}
          disabled={zoomScale >= MAX_ZOOM_SCALE}
          title="Increase Staff Size"
          aria-label="Increase Staff Size"
        >
          <ZoomIn size={17} />
        </button>

        <div className="reading-bar-divider" />

        <button
          className="icon-btn"
          onClick={toggleFullscreen}
          title="Toggle Fullscreen Mode"
          aria-label="Toggle Fullscreen Mode"
        >
          {isFullscreen ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
        </button>
      </nav>

      {/* OSMD Paper Sheet Canvas (Tap center to toggle controls) */}
      <div
        className="osmd-paper-sheet"
        onClick={() => setShowToolbar(prev => !prev)}
      >
        <div aria-hidden={safePage !== 0} style={safePage ? { height: 0, overflow: 'hidden' } : undefined}>
          <header ref={titleRef} className="score-header">
            <h1 className="score-title">{currentPieceResult.piece.title}</h1>
            <p className="score-subtitle">{currentPieceResult.piece.composer}</p>
          </header>
        </div>
        {safePage > 0 && (
          <header className="score-running-header">
            <span>{currentPieceResult.piece.title}</span>
            <span>Page {safePage + 1} of {totalPages}</span>
          </header>
        )}

        <div ref={osmdContainerRef} className="score-engraving" />

        {totalPages > 1 && (
          <footer className="score-page-footer">
            <span>
              Page {safePage + 1} of {totalPages}
              {hasNextPage ? ' · Tap right margin to turn page' : ' · Tap right margin for next study'}
            </span>
          </footer>
        )}
      </div>
    </div>
    </>
  );
};
