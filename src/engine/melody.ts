import type { MeasureBlueprint, MeasureData, ResolvedStyleType } from './types';

// Soft penalties only. Preserve intentional repeated hooks and assess each
// phrase independently so a change of hand or register isn't a melodic leap.
export function melodyCost(
  bars: MeasureData[], plan: Pick<MeasureBlueprint, 'phrasePos' | 'handRole'>[], style: ResolvedStyleType
): number {
  const repeatLimit = style === 'pop' || style === 'blues' ? 6 : 4;
  let cost = 0, repeats = 0, interval = 0;
  let previous: number | undefined;
  for (const bar of bars) {
    if (bar.isPickup) continue;
    const { phrasePos, handRole } = plan[bar.measureNumber - 1];
    // Independent voices and hymn settings have their own voice-leading rules.
    if (handRole === 'contrapuntal' || handRole === 'homophonic') continue;
    if (phrasePos === 0) previous = undefined;
    const notes = handRole === 'lh-melody' ? bar.bassNotes : bar.trebleNotes;
    for (const note of notes) {
      if (note.isRest) {
        previous = undefined;
        continue;
      }
      if (note.tie === 'stop' || note.tie === 'continue') continue;
      const pitch = note.pitch ?? note.pitches?.[note.pitches.length - 1];
      if (!pitch) continue;
      const step = previous === undefined ? 0 : pitch.midi - previous;
      repeats = previous === pitch.midi ? repeats + 1 : 1;
      if (repeats > repeatLimit) cost++;
      // Successive wide leaps or continuing upwards/downwards after a
      // large skip are less singable than a small step back.
      if (previous !== undefined && Math.abs(interval) >= 7 &&
          (interval * step > 0 || Math.abs(step) >= 7)) cost++;
      interval = step;
      previous = pitch.midi;
    }
  }
  return cost;
}
