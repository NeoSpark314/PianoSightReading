import { useLayoutEffect, useRef, useState } from 'react';
import { Minus, Plus, Square } from 'lucide-react';
import type { MusicPiece } from '../engine/types';
import { Pulse, speeds, type Subdivision } from './metronomeAudio';

export function Metronome({ piece }: { piece: MusicPiece }) {
  const pulse = useRef<Pulse | null>(null);
  const [index, setIndex] = useState(speeds.length - 1);
  const [clicks, setClicks] = useState<Subdivision>(1);
  const [running, setRunning] = useState(false);
  const [failed, setFailed] = useState(false);
  // The printed number already counts dotted quarters in 6/8.
  const bpm = piece.tempo * speeds[index] / 100;

  function stop() {
    pulse.current?.close();
    pulse.current = null;
    setRunning(false);
  }

  useLayoutEffect(() => {
    const onVisibility = () => { if (document.hidden) stop(); };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', stop);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', stop);
      stop();
    };
  }, []);

  useLayoutEffect(() => {
    pulse.current?.setTempo(bpm, clicks);
  }, [bpm, clicks]);

  async function toggle() {
    if (pulse.current) return stop();
    setFailed(false);
    let active: Pulse | undefined;
    try {
      const context = new AudioContext();
      active = new Pulse(context);
      pulse.current = active;
      active.setTempo(bpm, clicks);
      setRunning(true);
      await context.resume();
    } catch {
      if (active && pulse.current !== active) return;
      stop();
      setFailed(true);
    }
  }

  return (
    <div className="metronome" role="group" aria-label="Metronome">
      <button type="button" aria-label="Metronome" aria-pressed={running}
        title={running ? 'Stop metronome' : 'Start metronome'} onClick={toggle}>
        {running ? <Square size={14} fill="currentColor" /> :
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 21 9 3h5l5 18Z M6 16h11 M11 16l9-13 M15 7l4 3" />
          </svg>}
      </button>
      <button type="button" aria-label="Slower" disabled={index === 0} onClick={() => setIndex(index - 1)}>
        <Minus size={16} />
      </button>
      <output aria-label="Practice tempo" title={bpm + ' beats per minute'}>
        {speeds[index]}%
        <span className="pulse-bpm">{Math.round(bpm)} bpm</span>
      </output>
      <button type="button" aria-label="Faster" disabled={index === speeds.length - 1} onClick={() => setIndex(index + 1)}>
        <Plus size={16} />
      </button>
      <button type="button" className="subdivision" title="Cycle through 1, 2 or 3 clicks per beat"
        aria-label={`Clicks per beat, currently ${clicks}`}
        onClick={() => setClicks(clicks === 1 ? 2 : clicks === 2 ? 3 : 1)}>
        {clicks}×
      </button>
      {failed && <span role="alert">Audio unavailable. Tap to retry.</span>}
    </div>
  );
}
