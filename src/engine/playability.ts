import type { DifficultyLevel, MeasureData } from './types';

// Soft practice targets in semitones, not anatomical limits.
const limits = {
  1: { position: 7, chord: 7 },
  2: { position: 9, chord: 10 },
  3: { position: 12, chord: 12 }
};

function handCost(bars: MeasureData[], staff: 'trebleNotes' | 'bassNotes',
  level: DifficultyLevel, quarterBpm: number, shifts: Map<number, number>) {
  const { position, chord } = limits[level];
  // Interval of possible keyboard positions (left edges) that cover all
  // attacks since the last shift. A broken chord can stay in one position.
  let low = -Infinity, high = Infinity;
  let time = 0, lastAttack = -Infinity, lastShift = -Infinity;
  let previous: number | undefined;
  let direction = 0, run = 0, cost = 0;
  for (const bar of bars) {
    for (const note of bar[staff]) {
      const onset = time;
      time += note.durationInQuarterNotes * 60 / quarterBpm;
      if (note.isRest || note.tie === 'stop' || note.tie === 'continue') continue;
      const pitches = note.pitches ?? (note.pitch ? [note.pitch] : []);
      if (!pitches.length) continue;
      const left = pitches[0].midi;
      const right = pitches[pitches.length - 1].midi;
      const span = right - left;
      cost += 5 * Math.max(0, span - chord) ** 2;
      const elapsed = onset - lastAttack;
      const urgency = Math.min(3, 0.45 / elapsed);
      const minEdge = right - Math.max(position, span);
      const distance = Math.max(0, low - left, minEdge - high);
      if (distance > 0) {
        // Both hands changing position at once leaves less opportunity to
        // watch each landing. Match in milliseconds across tuplets and ties.
        shifts.set(Math.round(onset * 1000), distance * urgency);
        cost += distance * urgency * (onset - lastShift < 1 ? 2 : 1);
        lastShift = onset;
        low = minEdge;
        high = left;
      } else {
        low = Math.max(low, minEdge);
        high = Math.min(high, left);
      }

      // A sixth consecutive key in one direction needs a crossing or a
      // reposition even when all six keys fit within the span.
      const single = span === 0;
      const step = single && previous !== undefined && elapsed < 0.6
        ? Math.sign(left - previous) : 0;
      run = step && step === direction ? run + 1 : step ? 2 : 1;
      if (run >= 6) cost += (4 - level) * urgency;
      direction = step;
      previous = single ? left : undefined;
      lastAttack = onset;
    }
  }
  return cost;
}

export function playabilityCost(bars: MeasureData[], level: DifficultyLevel, quarterBpm: number) {
  const upper = new Map<number, number>(), lower = new Map<number, number>();
  let cost = handCost(bars, 'trebleNotes', level, quarterBpm, upper) +
    handCost(bars, 'bassNotes', level, quarterBpm, lower);
  for (const [time, effort] of upper) {
    cost += Math.min(effort, lower.get(time) ?? 0) * (4 - level) / 3;
  }
  return cost;
}

// Keep complete musical takes. Never move individual notes out of their
// harmony, break ties, or splice unrelated phrases at the bar line.
export function choosePlayableTake<T extends { measures: MeasureData[] }>(
  realize: () => T, level: DifficultyLevel, quarterBpm: number,
  melodyCost?: (bars: MeasureData[]) => number,
  qualityPenalty?: (bars: MeasureData[]) => number
): T {
  // Limit the musical preference to a small fraction of the movement budget.
  // Preserve the same three-take ceiling regardless of the number of checks.
  let best = realize();
  const budget = best.measures.length * level;
  function evaluate({ measures }: T) {
    const movement = playabilityCost(measures, level, quarterBpm);
    const melody = melodyCost?.(measures) ?? 0;
    const quality = qualityPenalty?.(measures) ?? 0;
    return {
      cost: movement + Math.min(budget / 2, melody * 3) + Math.min(budget, quality),
      retry: movement > budget || melody >= Math.max(2, Math.ceil(measures.length / 4)) ||
        quality >= (level === 1 ? 1 : Math.max(2, measures.length / 4))
    };
  }
  let score = evaluate(best);
  for (let retry = 0; retry < 2 && score.retry; retry++) {
    const candidate = realize();
    const next = evaluate(candidate);
    if (next.cost < score.cost) {
      best = candidate;
      score = next;
    }
  }
  return best;
}
