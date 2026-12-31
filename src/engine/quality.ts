import { DIVISIONS_PER_QUARTER, DURATION_SPECS } from './durationUtils';
import { musicalMetrics, readingMetrics, type ReadingStaff } from './readingMetrics';
import limits from './readingLimits.json';
import type { DifficultyLevel, MeasureData, NoteData } from './types';

function summarize(notes: NoteData[], upper: boolean) {
  const staff: ReadingStaff = { onsets: [], line: [], maxSpan: 0 };
  let ticks = 0;
  for (const n of notes) {
    if (!n.isRest && n.tie !== 'stop' && n.tie !== 'continue') {
      const pitches = n.pitches ?? (n.pitch ? [n.pitch] : []);
      if (pitches.length) {
        const bottom = pitches[0].midi, top = pitches[pitches.length - 1].midi;
        staff.onsets.push(ticks);
        staff.line.push(upper ? top : bottom);
        staff.maxSpan = Math.max(staff.maxSpan, top - bottom);
      }
    }
    ticks += DURATION_SPECS[n.duration].divisions;
  }
  return { staff, ticks };
}

export type ReadingIssue = 'density' | 'switches' | 'reach' | 'span' | 'spike';

export function assessQuality(measures: MeasureData[], level: DifficultyLevel) {
  const reference = limits[level];
  const complete = measures.filter(m => !m.isPickup && m.expectedQuarterBeats === undefined);
  const rows = readingMetrics(complete.map(m => {
    const { staff: upper, ticks } = summarize(m.trebleNotes, true);
    return { number: m.measureNumber, ticks, upper, lower: summarize(m.bassNotes, false).staff };
  }), DIVISIONS_PER_QUARTER);
  const musical = musicalMetrics(rows);
  const sorted = rows.map(r => r.density).sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
  const flags = rows.map(row => {
    const reasons: ReadingIssue[] = [];
    // Round-off tolerance for stored percentiles (e.g. seven attacks in 3/4).
    if (row.density > reference.density + 0.0001) reasons.push('density');
    // A single hand-off is useful practice even in a short Level I measure.
    if (row.switches > reference.switches + 0.0001 && row.switchCount > 1) reasons.push('switches');
    // The full reference pieces include some big stretches. Keep the
    // introductory level closer to the engine's compact-position target.
    if (row.reach > (level === 1 ? Math.min(9, reference.reach) : reference.reach)) reasons.push('reach');
    if (row.span > (level === 1 ? Math.min(7, reference.span) : reference.span)) reasons.push('span');
    if (row.density >= 2 && row.density >= median * 1.75 && row.density > reference.density * 0.8)
      reasons.push('spike');
    return { ...row, reasons };
  }).filter(row => row.reasons.length);
  const sparseRecall = musical.recall !== null && musical.recall + 0.0001 < reference.recall;
  const wideMelody = musical.leaps !== null && musical.leaps > reference.leaps + 0.0001;
  const reading = flags.reduce((sum, f) => sum + f.reasons.length ** 2, 0);
  // Concentrated problems outweigh isolated exceptions. Musical checks
  // only nudge ranking, so a repeated riff cannot excuse an awkward jump.
  const penalty = reading * (level === 1 ? 2 : 0.5) + Number(sparseRecall) + Number(wideMelody);
  return { bars: rows.length, flags, ...musical, sparseRecall, wideMelody, penalty };
}
