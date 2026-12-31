import React, { useMemo, useState } from 'react';
import { GenerationConfig } from './engine/types';
import { generateSightReadingPiece, GeneratedResult } from './engine/generator';
import { readSettings } from './savedSettings';
import { SettingsScreen } from './components/SettingsScreen';
import { ReadingView } from './components/ReadingView';

const STORAGE_KEY = 'piano_sight_reading_config';

export const App: React.FC = () => {
  const [viewMode, setViewMode] = useState<'settings' | 'reading'>('settings');

  const [config, setConfig] = useState<GenerationConfig>(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(STORAGE_KEY);
    } catch (err) {
      console.warn('Could not read saved settings from localStorage:', err);
    }
    return readSettings(saved);
  });

  const [history, setHistory] = useState<GeneratedResult[]>([]);
  const [historyIndex, setHistoryIndex] = useState<number>(0);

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
        <ReadingView
          currentPieceResult={history[historyIndex]}
          nearbyPieces={nearbyPieces}
          onGenerateNext={handleGenerateNext}
          onGeneratePrev={handleGeneratePrev}
          onExit={handleExit}
          historyIndex={historyIndex}
        />
      )}
    </div>
  );
};

export default App;
