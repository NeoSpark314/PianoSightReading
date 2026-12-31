import { DURATION_SPECS, makeChord, makeNote, sumDivisions } from '../durationUtils';
import type { DifficultyLevel, HarmonicMeasure, MeasureData, NoteData, NoteDuration, ResolvedStyleType, TimeSignature } from '../types';

// Attack grids adapted from references/structure.json. Retain the style's
// voicing at each surviving onset and always respect the harmonic split.
export function shapeAccompaniment(
  bar: MeasureData, { blueprint: bp, events }: HarmonicMeasure,
  style: ResolvedStyleType, meter: TimeSignature, level: DifficultyLevel
): MeasureData {
  const { bassNotes: bass, trebleNotes: melody } = bar;
  if (bp.handRole !== 'rh-melody' || bp.isFinal || bp.motivicRole === 'cadence' ||
      bass.some(n => n.isRest || n.tie || n.duration === 'eighth-triplet') ||
      (style === 'blues' && level > 1)) return bar;

  const split = meter.name === '2/4' ? 12 : meter.name === '6/8' ? 18 : 24;
  const total = sumDivisions(bass);
  if (events.slice(1).some(e => e.beatStart * 12 !== split)) return bar;
  let time = 0;
  const pivot = bass.findIndex(n => {
    const start = time;
    time += DURATION_SPECS[n.duration].divisions;
    return start === split;
  });
  if (pivot < 1) return bar;

  // Count attacks in each beat group. A tie across the split leaves room
  // for a bass reply, while a triplet or quick turn needs a stable pulse.
  let first = 0, last = 0;
  const attacks = new Set<number>();
  time = 0;
  for (const n of melody) {
    if (!n.isRest && n.tie !== 'stop' && n.tie !== 'continue') {
      attacks.add(time);
      if (time < split) first++;
      else last++;
    }
    time += DURATION_SPECS[n.duration].divisions;
  }
  const answering = bp.phrasePos === 1 || bp.motivicRole === 'continuation';
  const busy = (count: number, length: number) =>
    count > length / 12 * (level === 1 ? 1 : 1.5);
  const openingBusy = busy(first, split);
  const endingBusy = busy(last, total - split);
  // Keep the characteristic opening pulse and comfortable parallel rhythms.
  // A turn or triplet against straight eighths still merits a lighter bass.
  if (!answering || (level > 1 && bp.motivicRole === 'continuation')) {
    let onset = 0;
    const aligned = bass.every(n => {
      const together = attacks.has(onset);
      onset += DURATION_SPECS[n.duration].divisions;
      return together;
    });
    if (aligned && attacks.size === bass.length) return bar;
  }
  if (!answering && !openingBusy && !endingBusy) return bar;

  // A light waltz reply: unfold the final offbeat chord under a long
  // melody note. Otherwise let beat two ring under a moving line.
  if (style === 'waltz') {
    const chord = bass[2]?.pitches;
    if (bass.length !== 3 || !bass.every(n => n.duration === 'quarter')) return bar;
    if (level > 1 && answering && !last && chord) {
      return { ...bar, bassNotes: [...bass.slice(0, 2),
        makeNote(chord[0], 'eighth'), makeNote(chord[chord.length - 1], 'eighth')] };
    }
    if (events.length === 1 && bass[1].pitches && (endingBusy || (openingBusy && answering))) {
      return { ...bar, bassNotes: [bass[0], makeChord(bass[1].pitches, 'half')] };
    }
    return bar;
  }

  function sustain(n: NoteData, duration: NoteDuration) {
    return [n.pitches ? makeChord(n.pitches, duration) : makeNote(n.pitch!, duration)];
  }
  const left = bass.slice(0, pivot), right = bass.slice(pivot);
  const duration = meter.name === '6/8' ? 'dotted-quarter' : 'half';
  if (meter.name === '2/4') {
    // Two light eighths settling onto a quarter, or the reverse.
    if (endingBusy || (answering && !openingBusy)) return { ...bar, bassNotes: [...left, ...sustain(right[0], 'quarter')] };
    if (openingBusy) return { ...bar, bassNotes: [...sustain(left[0], 'quarter'), ...right] };
    return bar;
  }
  if (meter.name === '3/4') {
    return openingBusy ? { ...bar, bassNotes: [...sustain(left[0], 'half'), ...right] } : bar;
  }

  // Burgmüller Op. 100 No. 1: held bass followed by a moving reply.
  // In 6/8 the same exchange happens in dotted-quarter groups.
  const holdFirst = openingBusy || (answering && first >= 2 && last === 0);
  const holdLast = endingBusy || (answering && last > first && !openingBusy);
  if (!holdFirst && !holdLast) return bar;
  if (meter.name === '6/8' && !holdFirst && holdLast && right.length === 3 && level > 1) {
    // Keep the last eighth as a pickup into the next rocking figure.
    return { ...bar, bassNotes: [...left, ...sustain(right[0], 'quarter'), right[2]] };
  }
  if (holdFirst && holdLast && bass.length === 4 && meter.name === '6/8') {
    return { ...bar, bassNotes: [...left, ...sustain(right[0], duration)] };
  }
  if (holdFirst && holdLast && bass.every(n => n.duration === 'eighth')) {
    // Keep an inner voice moving instead of repeating two identical roots.
    // 6/8: quarter, eighth, dotted quarter (Schumann Op. 68 No. 8).
    // 4/4: quarter, quarter, half (Mozart K. 545).
    return { ...bar, bassNotes: [
      ...sustain(left[0], 'quarter'),
      ...sustain(left[2], meter.name === '6/8' ? 'eighth' : 'quarter'),
      ...sustain(right[0], duration)
    ] };
  }
  return { ...bar, bassNotes: [
    ...(holdFirst ? sustain(left[0], duration) : left),
    ...(holdLast ? sustain(right[0], duration) : right)
  ] };
}
