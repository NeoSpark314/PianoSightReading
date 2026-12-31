import React, { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { GenerationConfig, LengthOption } from './engine/types';
import { generateSightReadingPiece, GeneratedResult } from './engine/generator';
import { SettingsScreen } from './components/SettingsScreen';

// The notation library is most of the app, so the start screen does not wait for it.
const loadReadingView = () => import('./components/ReadingView');
const ReadingView = lazy(() => loadReadingView().then(
  module => ({ default: module.ReadingView }),
  () => {
    // The file is gone after a new deployment. Reloading finds the current one.
    window.location.reload();
    return new Promise<never>(() => {});
  }
));

const STORAGE_KEY = 'piano_sight_reading_config';

const DEFAULT_CONFIG: GenerationConfig = {
  style: 'random',
  keyCenter: 'random',
  length: 'standard',
  difficulty: 2
};

function normalizeLength(raw: unknown): LengthOption {
  if (raw === 'short' || raw === 8) return 'short';
  if (raw === 'extended' || raw === 24 || raw === 28 || raw === 32 || raw === 36) return 'extended';
  return 'standard';
}

export const App: React.FC = () => {
  const [viewMode, setViewMode] = useState<'settings' | 'reading'>('settings');

  const [config, setConfig] = useState<GenerationConfig>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        return {
          ...DEFAULT_CONFIG,
          ...parsed,
          length: normalizeLength(parsed.length)
        };
      }
    } catch (err) {
      console.warn('Could not read saved settings from localStorage:', err);
    }
    return DEFAULT_CONFIG;
  });

  const [history, setHistory] = useState<GeneratedResult[]>([]);
  const [historyIndex, setHistoryIndex] = useState<number>(0);

  // Fetch it once the start screen is up, ready for the first tap.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      loadReadingView().catch(() => {});
    }, 200);
    return () => window.clearTimeout(timer);
  }, []);

  const nearbyPieces = useMemo(
    () => [historyIndex + 1, historyIndex - 1].flatMap(index => history[index] ?? []),
    [history, historyIndex]
  );

  const handleConfigChange = (newConfig: GenerationConfig) => {
    setConfig(newConfig);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(newConfig));
    } catch (err) {
      console.warn('Could not save settings to localStorage:', err);
    }
  };

  const handleStartReading = () => {
    // Stay one piece ahead so that it can be engraved while the pianist reads.
    setHistory([generateSightReadingPiece(config), generateSightReadingPiece(config)]);
    setHistoryIndex(0);
    setViewMode('reading');

    if (document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().catch(() => {
        // Fullscreen API may be blocked without direct user gesture in some browsers
      });
    }
  };

  const handleGenerateNext = () => {
    if (historyIndex + 2 >= history.length) {
      const newResult = generateSightReadingPiece(config);
      setHistory(prev => [...prev, newResult]);
    }
    setHistoryIndex(historyIndex + 1);
  };

  const handleGeneratePrev = () => {
    if (historyIndex > 0) {
      setHistoryIndex(historyIndex - 1);
    }
  };

  const handleExit = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    setViewMode('settings');
  };

  return (
    <div>
      {viewMode === 'settings' ? (
        <SettingsScreen
          config={config}
          onChangeConfig={handleConfigChange}
          onStartReading={handleStartReading}
        />
      ) : (
        <Suspense fallback={<div className="sheet-music-container" />}>
          <ReadingView
            currentPieceResult={history[historyIndex]}
            nearbyPieces={nearbyPieces}
            onGenerateNext={handleGenerateNext}
            onGeneratePrev={handleGeneratePrev}
            onExit={handleExit}
            historyIndex={historyIndex}
          />
        </Suspense>
      )}
    </div>
  );
};

export default App;
