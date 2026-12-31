import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { PreparedScore } from './PreparedScore';
import { Metronome } from './Metronome';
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
  /** Pieces one tap away, engraved in advance. */
  nearbyPieces: GeneratedResult[];
  onGenerateNext: () => void;
  onGeneratePrev: () => void;
  onExit: () => void;
  historyIndex: number;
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

// Runs one step per idle period, so a tap never waits for more than one.
function runWhenIdle(steps: (() => void)[]) {
  let cancelled = false;
  const next = () => {
    if (cancelled) return;
    try {
      steps.shift()?.();
    } catch (err) {
      // The page is engraved again, and any error shown, once it is needed.
      console.warn('Could not prepare a score:', err);
    }
    schedule(50);
  };
  // Safari has no requestIdleCallback.
  const schedule = (delay: number) => {
    if (steps.length === 0) return;
    window.setTimeout(() => {
      if (cancelled) return;
      if ('requestIdleCallback' in window) window.requestIdleCallback(next, { timeout: 1000 });
      else next();
    }, delay);
  };
  schedule(300);
  return () => {
    cancelled = true;
  };
}

export const ReadingView: React.FC<ReadingViewProps> = ({
  currentPieceResult,
  nearbyPieces,
  onGenerateNext,
  onGeneratePrev,
  onExit,
  historyIndex
}) => {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const engravingRef = useRef<HTMLDivElement>(null);
  const scoresRef = useRef(new Map<GeneratedResult, PreparedScore>());
  const cancelPreparationRef = useRef(() => {});
  const isNavigatingRef = useRef<boolean>(false);
  const titleRef = useRef<HTMLElement>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const [leftTouchFlash, setLeftTouchFlash] = useState(false);
  const [rightTouchFlash, setRightTouchFlash] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(!!document.fullscreenElement);
  const [showToolbar, setShowToolbar] = useState(true);
  const [zoomScale, setZoomScale] = useState<number>(getInitialZoomScale);
  const [view, setView] = useState({
    piece: currentPieceResult, page: 0, pages: currentPieceResult.piece.pageRanges.length
  });

  // A new piece starts on its first page.
  const { page: safePage, pages: totalPages } = view.piece === currentPieceResult
    ? view : { page: 0, pages: currentPieceResult.piece.pageRanges.length };
  const setCurrentPage = useCallback((page: number) => {
    setView({ piece: currentPieceResult, page, pages: totalPages });
  }, [currentPieceResult, totalPages]);

  const canGoLeft = safePage > 0 || historyIndex > 0;
  const hasNextPage = safePage < totalPages - 1;

  const getScore = useCallback((piece: GeneratedResult) => {
    let score = scoresRef.current.get(piece);
    if (!score) {
      score = new PreparedScore(piece);
      scoresRef.current.set(piece, score);
    }
    return score;
  }, []);

  // 1. Put the current page on the stand, then engrave what one tap can reach
  const showPage = useCallback(() => {
    const host = engravingRef.current;
    const viewport = scrollContainerRef.current;
    const title = titleRef.current;
    const paper = host?.parentElement;
    const score = getScore(currentPieceResult);
    if (!host || !viewport || !title || !paper || !score.ready) return;

    const width = host.clientWidth;
    const height = viewport.clientHeight - verticalInsets(viewport) - verticalInsets(paper) - title.offsetHeight;
    if (width <= 0) return;
    const size = { width, height, scale: zoomScale };

    cancelPreparationRef.current();
    const { element, page, pages } = score.getPage(safePage, size, host);
    if (host.firstChild !== element) host.replaceChildren(element);
    setView(previous => previous.piece === currentPieceResult && previous.page === page && previous.pages === pages
      ? previous : { piece: currentPieceResult, page, pages });

    const steps: (() => void)[] = [];
    if (page + 1 < pages) steps.push(() => score.getPage(page + 1, size, host));
    for (const piece of nearbyPieces) {
      if (piece === currentPieceResult) continue;
      steps.push(() => { getScore(piece).loaded.catch(() => {}); });
      steps.push(() => {
        const nearby = getScore(piece);
        if (nearby.ready) nearby.getPage(0, size, host);
      });
    }
    cancelPreparationRef.current = runWhenIdle(steps);
  }, [currentPieceResult, nearbyPieces, zoomScale, safePage, getScore]);

  useLayoutEffect(() => {
    let cancelled = false;
    const present = () => {
      if (cancelled) return;
      try {
        showPage();
      } catch (err) {
        reportFailure(err);
      }
      if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = 0;
      }
      isNavigatingRef.current = false;
    };
    const reportFailure = (err: unknown) => {
      if (cancelled) return;
      console.error('Error rendering MusicXML in OSMD:', err);
      isNavigatingRef.current = false;
    };
    const score = getScore(currentPieceResult);
    if (score.ready) present();
    else score.loaded.then(present, reportFailure);
    return () => {
      cancelled = true;
    };
  }, [currentPieceResult, showPage, getScore]);

  // 2. Forget pieces that are more than one tap away
  useEffect(() => {
    for (const piece of scoresRef.current.keys()) {
      if (piece !== currentPieceResult && !nearbyPieces.includes(piece)) scoresRef.current.delete(piece);
    }
  }, [currentPieceResult, nearbyPieces]);

  useEffect(() => () => {
    cancelPreparationRef.current();
    scoresRef.current.clear();
  }, []);

  // 3. Remember the staff size
  useEffect(() => {
    try {
      localStorage.setItem(ZOOM_STORAGE_KEY, String(zoomScale));
    } catch {
      // Ignore storage errors
    }
  }, [zoomScale]);

  // Observe the viewport and title, never the height of the rendered score.
  useEffect(() => {
    const viewport = scrollContainerRef.current;
    const title = titleRef.current;
    if (!viewport || !title) return;
    let timer: number | undefined;
    const observer = new ResizeObserver(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(showPage, 120);
    });
    observer.observe(viewport);
    observer.observe(title);

    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
    };
  }, [showPage]);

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
  }, [canGoLeft, safePage, setCurrentPage, onGeneratePrev]);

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
  }, [hasNextPage, safePage, setCurrentPage, onGenerateNext]);

  const adjustZoom = useCallback((delta: number) => {
    setZoomScale(prev => {
      const next = Math.round((prev + delta) * 10) / 10;
      return Math.max(MIN_ZOOM_SCALE, Math.min(MAX_ZOOM_SCALE, next));
    });
  }, []);

  // 8. Keyboard navigation shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Leave browser shortcuts such as Ctrl and + to the browser
      if (e.ctrlKey || e.metaKey || e.altKey) return;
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

        <div ref={engravingRef} className="score-engraving" />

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
