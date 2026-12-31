export const speeds = [50, 70, 85, 100] as const;
export type Subdivision = 1 | 2 | 3;

// One full beat, including the silence. The audio device repeats it even
// while the browser is busy engraving a page. No main-thread timer.
export function beatBuffer(context: AudioContext, bpm: number, clicks: Subdivision) {
  const rate = context.sampleRate;
  const buffer = context.createBuffer(1, Math.round(rate * 60 / bpm), rate);
  const samples = buffer.getChannelData(0);
  for (let beat = 0; beat < clicks; beat++) {
    const start = Math.round(samples.length * beat / clicks);
    const volume = beat === 0 ? 1 : 0.48;
    for (let i = 0; i < Math.min(samples.length / clicks, rate * 0.045); i++) {
      const t = i / rate;
      const envelope = Math.min(1, t * 1000) * Math.exp(-150 * t);
      samples[start + i] = volume * envelope * (0.32 * Math.sin(2 * Math.PI * 1050 * t) +
        0.1 * Math.sin(2 * Math.PI * 1670 * t));
    }
  }
  return buffer;
}

export class Pulse {
  private source?: AudioBufferSourceNode;
  private origin = 0;

  constructor(private context: AudioContext) {}

  setTempo(bpm: number, clicks: Subdivision) {
    const next = this.context.createBufferSource();
    next.buffer = beatBuffer(this.context, bpm, clicks);
    next.loop = true;
    next.connect(this.context.destination);
    const now = this.context.currentTime;
    // Keep the fraction of the beat already played when changing speed.
    const period = this.source?.buffer?.duration;
    const phase = period ? ((now - this.origin) / period) % 1 : 0;
    const offset = phase * next.buffer.duration;
    this.source?.stop(now);
    this.origin = now - offset;
    next.start(now, offset);
    this.source = next;
  }

  close() {
    this.source?.stop();
    this.source = undefined;
    void this.context.close().catch(() => {});
  }
}
