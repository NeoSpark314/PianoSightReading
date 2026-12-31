import type { DifficultyLevel, MeasureBlueprint, NoteDuration, TimeSignature } from '../types';
import { DURATION_SPECS } from '../durationUtils';

// Each pair occupies the first two bars of a phrase. Pitches are relative to
// the local harmony so a return can keep its rhythm even over different chords.
function pair<M extends TimeSignature['name'], C, A>(
  id: string, meter: M, minDifficulty: DifficultyLevel, cells: C[], answer: A[]
) {
  return { id, meter, minDifficulty, cells, answer };
}

function note<M extends string>(motion: M, duration: NoteDuration, delta = 1) {
  return { motion, duration, delta };
}

const anchor = (d: NoteDuration) => note('chordAnchor', d);
const land = (d: NoteDuration) => note('anchor', d);
const up = (d: NoteDuration) => note('scaleStep', d);
const down = (d: NoteDuration) => note('scaleStep', d, -1);
const rise = (d: NoteDuration) => note('chordStep', d);
const fall = (d: NoteDuration) => note('chordStep', d, -1);
const repeat = (d: NoteDuration) => note('repeat', d);
const rest = (d: NoteDuration) => ({ ...anchor(d), isRest: true });

export const classicalPhrases = [
  pair('sincerity', '4/4', 2,
    [anchor('eighth'), fall('eighth'), down('eighth'), down('eighth'),
      rise('eighth'), fall('eighth'), down('eighth'), down('eighth')],
    [anchor('eighth'), fall('eighth'), down('eighth'), down('eighth'), anchor('half')]),
  pair('op68-melody', '4/4', 1,
    [anchor('quarter'), down('quarter'), down('quarter'), down('quarter')],
    [anchor('eighth'), rise('eighth'), down('eighth'), rise('eighth'), anchor('quarter'), fall('quarter')]),
  pair('wagtail', '2/4', 2,
    [anchor('sixteenth'), fall('sixteenth'), fall('eighth'), rise('sixteenth'), fall('sixteenth'), fall('eighth')],
    [anchor('sixteenth'), fall('sixteenth'), fall('eighth'), anchor('quarter')]),
  pair('old-french-song', '2/4', 2,
    [anchor('eighth'), up('eighth'), up('eighth'), up('eighth')],
    [anchor('dotted-quarter'), anchor('eighth')]),
  // Source passages and transformations are indexed in references/catalog.json.
  pair('k545-opening', '4/4', 1,
    [anchor('half'), rise('quarter'), rise('quarter')],
    [anchor('quarter'), up('eighth'), down('eighth'), anchor('quarter'), rest('quarter')]),
  pair('k545-scale-wave', '4/4', 3,
    [anchor('eighth'), up('eighth'), up('eighth'), up('eighth'),
      anchor('eighth'), down('eighth'), down('eighth'), down('eighth')],
    [anchor('eighth'), up('eighth'), up('eighth'), up('eighth'),
      anchor('quarter'), down('eighth'), down('eighth')]),
  pair('question-and-release', '4/4', 1,
    [anchor('quarter'), up('eighth'), down('eighth'), rise('quarter'), fall('quarter')],
    [anchor('quarter'), down('eighth'), up('eighth'), anchor('half')]),
  pair('sonatina-broken-thirds', '4/4', 2,
    [anchor('eighth'), rise('eighth'), down('quarter'), anchor('eighth'), rise('eighth'), down('quarter')],
    [anchor('eighth'), fall('eighth'), up('eighth'), down('eighth'), anchor('quarter'), rest('quarter')]),
  pair('minuet-bow', '3/4', 1,
    [anchor('quarter'), rise('quarter'), fall('quarter')],
    [anchor('half'), rest('quarter')]),
  pair('minuet-echo', '3/4', 2,
    [anchor('quarter'), up('eighth'), down('eighth'), rise('eighth'), fall('eighth')],
    [anchor('quarter'), down('eighth'), up('eighth'), anchor('quarter')]),
  pair('allegretto-answer', '2/4', 2,
    [anchor('eighth'), up('sixteenth'), down('sixteenth'), rise('eighth'), fall('eighth')],
    [anchor('eighth'), down('sixteenth'), up('sixteenth'), anchor('quarter')])
];

export const waltzPhrases = [
  pair('sigh-and-settle', '3/4', 1,
    [anchor('half'), down('quarter')],
    [anchor('quarter'), fall('half')]),
  pair('arch-and-breath', '3/4', 1,
    [anchor('quarter'), up('eighth'), up('eighth'), down('quarter')],
    [anchor('quarter'), down('quarter'), anchor('eighth'), rest('eighth')]),
  pair('morning-prayer', '3/4', 1,
    [anchor('quarter'), anchor('dotted-quarter'), down('eighth')],
    [anchor('quarter'), fall('half')]),
  pair('innocence', '3/4', 2,
    [anchor('eighth'), down('eighth'), down('eighth'), down('eighth'), up('eighth'), down('eighth')],
    [anchor('eighth'), down('eighth'), anchor('quarter'), rest('quarter')]),
  pair('styrian-dance', '3/4', 1,
    [anchor('quarter'), down('eighth'), up('eighth'), rise('quarter')],
    [anchor('quarter'), rest('quarter'), fall('quarter')]),
  pair('op64-circling', '3/4', 2,
    [anchor('quarter'), down('eighth'), up('eighth'), rise('eighth'), down('eighth')],
    [anchor('eighth'), up('eighth'), rise('eighth'), down('eighth'), down('eighth'), up('eighth')]),
  pair('op64-falling-line', '3/4', 2,
    [anchor('dotted-quarter'), down('eighth'), down('eighth'), down('eighth')],
    [anchor('eighth'), down('eighth'), anchor('eighth'), down('eighth'), up('quarter')]),
  pair('waltz-rise-and-settle', '3/4', 1,
    [anchor('half'), rise('quarter')],
    [anchor('quarter'), down('eighth'), up('eighth'), anchor('quarter')]),
  pair('valse-delayed-echo', '3/4', 2,
    [anchor('dotted-quarter'), up('eighth'), down('quarter')],
    [rest('quarter'), anchor('eighth'), down('eighth'), anchor('quarter')]),
  pair('valse-turn-and-sigh', '3/4', 3,
    [anchor('quarter'), up('sixteenth'), down('sixteenth'), down('sixteenth'), up('sixteenth'), rise('quarter')],
    [anchor('dotted-quarter'), down('eighth'), anchor('quarter')])
];

export const barcarollePhrases = [
  pair('pastorale', '6/8', 2,
    [land('eighth'), rise('eighth'), up('eighth'), up('eighth'), fall('eighth'), rise('eighth')],
    [land('quarter'), rise('eighth'), land('eighth'), down('eighth'), up('eighth')]),
  pair('op19-sustained-song', '6/8', 1,
    [land('dotted-quarter'), rise('dotted-quarter')],
    [land('dotted-quarter'), down('quarter'), { ...land('eighth'), isRest: true }]),
  pair('op19-cantabile', '6/8', 2,
    [{ ...land('quarter'), allowDyad: true }, down('eighth'), down('quarter'), rise('eighth')],
    [{ ...land('quarter'), allowDyad: true }, down('eighth'), land('eighth'), up('eighth'), down('eighth')]),
  pair('rocking-echo', '6/8', 1,
    [land('quarter'), up('eighth'), land('quarter'), down('eighth')],
    [land('quarter'), down('eighth'), land('dotted-quarter')]),
  pair('siciliana-answer', '6/8', 2,
    [land('dotted-eighth'), up('sixteenth'), down('eighth'), rise('quarter'), fall('eighth')],
    [land('dotted-eighth'), down('sixteenth'), up('eighth'), land('dotted-quarter')]),
  pair('rippling-thirds', '6/8', 2,
    [land('eighth'), rise('eighth'), down('eighth'), land('eighth'), rise('eighth'), down('eighth')],
    [land('eighth'), fall('eighth'), up('eighth'), land('quarter'), down('eighth')])
];

export const popPhrases = [
  pair('vocal-echo', '4/4', 1,
    [anchor('quarter'), repeat('eighth'), up('eighth'), anchor('half')],
    [rest('quarter'), anchor('eighth'), down('eighth'), anchor('half')]),
  pair('long-short-hook', '4/4', 1,
    [anchor('half'), rise('eighth'), repeat('eighth'), fall('quarter')],
    [anchor('quarter'), repeat('quarter'), note('pentatonicStep', 'half', -1)]),
  pair('ragtime-hook', '4/4', 2,
    [anchor('eighth'), rise('quarter'), fall('eighth'), rise('quarter'), fall('eighth'), rise('eighth')],
    [anchor('half'), repeat('eighth'), up('eighth'), up('eighth'), anchor('eighth')]),
  pair('hook-and-breath', '4/4', 1,
    [anchor('quarter'), repeat('eighth'), repeat('eighth'), rise('half')],
    [anchor('quarter'), repeat('eighth'), repeat('eighth'), fall('quarter'), rest('quarter')]),
  pair('anticipated-chorus', '4/4', 2,
    [anchor('quarter'), repeat('eighth'), { ...rise('eighth'), tieStart: true },
      { ...repeat('quarter'), tieStop: true }, repeat('quarter')],
    [anchor('quarter'), repeat('eighth'), note('pentatonicStep', 'eighth', -1), anchor('half')]),
  pair('offbeat-refrain', '4/4', 2,
    [rest('eighth'), anchor('eighth'), repeat('quarter'), rest('eighth'), rise('eighth'), repeat('quarter')],
    [rest('eighth'), anchor('eighth'), repeat('eighth'), fall('eighth'), anchor('half')])
];

export const bluesPhrases = [
  pair('backbeat-answer', '4/4', 1,
    [anchor('quarter'), rise('quarter'), rest('quarter'), repeat('quarter')],
    [rest('quarter'), anchor('quarter'), note('chordScaleStep', 'quarter', -1), anchor('quarter')]),
  pair('short-riff-release', '4/4', 1,
    [anchor('eighth'), repeat('eighth'), rise('quarter'), fall('half')],
    [anchor('eighth'), repeat('eighth'), rise('quarter'), fall('quarter'), rest('quarter')]),
  pair('ragtime-intro', '4/4', 2,
    [anchor('eighth'), note('chordScaleStep', 'eighth'), fall('eighth'),
      { ...fall('eighth'), tieStart: true }, { ...repeat('eighth'), tieStop: true },
      note('chordScaleStep', 'eighth'), anchor('quarter')],
    [anchor('eighth'), note('chordScaleStep', 'eighth'), fall('eighth'), fall('eighth'),
      anchor('quarter'), rest('quarter')]),
  pair('stop-time-answer', '4/4', 1,
    [anchor('quarter'), repeat('quarter'), rise('quarter'), rest('quarter')],
    [rest('quarter'), anchor('quarter'), fall('half')]),
  pair('blue-note-response', '4/4', 2,
    [anchor('quarter'), note('blueNote', 'eighth'), anchor('eighth'), repeat('quarter'), rest('quarter')],
    [rest('quarter'), anchor('eighth'), note('blueNote', 'eighth'), anchor('half')]),
  pair('triplet-trade', '4/4', 2,
    [anchor('quarter'), { ...repeat('quarter'), isTripletBeat: true }, anchor('quarter'), rest('quarter')],
    [rest('quarter'), anchor('quarter'), { ...repeat('quarter'), isTripletBeat: true }, anchor('quarter')])
];

// Imitation changes hands. Keep the head of the subject intact in the answer.
export const baroquePhrases = [
  pair('anh115-minuet', '3/4', 1,
    [land('quarter'), fall('eighth'), up('eighth'), up('eighth'), up('eighth')],
    [land('dotted-half')]),
  pair('anh114-minuet', '3/4', 1,
    [land('quarter'), fall('eighth'), up('eighth'), up('eighth'), up('eighth')],
    [land('quarter'), fall('quarter'), land('quarter')]),
  pair('anh114-descending', '3/4', 2,
    [land('quarter'), up('eighth'), down('eighth'), down('eighth'), down('eighth')],
    [land('quarter'), up('eighth'), down('eighth'), down('quarter')]),
  pair('gavotte-answer', '4/4', 1,
    [land('quarter'), up('eighth'), down('eighth'), rise('quarter'), fall('quarter')],
    [land('quarter'), up('eighth'), down('eighth'), land('half')]),
  pair('invention-tail', '4/4', 2,
    [land('eighth'), up('eighth'), down('eighth'), down('eighth'), land('quarter'), rise('quarter')],
    [land('eighth'), up('eighth'), down('eighth'), down('eighth'), land('eighth'), up('eighth'), land('quarter')]),
  pair('dance-imitation', '3/4', 1,
    [land('quarter'), rise('quarter'), fall('quarter')],
    [land('quarter'), rise('quarter'), down('eighth'), up('eighth')]),
  pair('minuet-division', '3/4', 2,
    [land('eighth'), down('eighth'), land('quarter'), rise('quarter')],
    [land('eighth'), down('eighth'), land('eighth'), up('eighth'), land('quarter')])
];

export function phraseBar<C>(motif: { cells: C[]; answer?: C[] }, position: number): C[] {
  return position === 1 && motif.answer ? motif.answer : motif.cells;
}

interface Gesture {
  duration: NoteDuration;
  motion: string;
  delta?: number;
  isRest?: boolean;
  isTripletBeat?: boolean;
  tieStart?: boolean;
  tieStop?: boolean;
}

// Recall the opening gesture before the first cadence, then give the
// accompaniment room to answer. Later continuations keep their style's
// original drive. Never cut a tie or a triplet to make a fragment fit.
export function phraseEcho<C extends Gesture>(
  { cells, answer }: { cells: C[]; answer?: C[] }, bp: MeasureBlueprint, meter: TimeSignature
): C[] | undefined {
  if (bp.motivicRole !== 'continuation' || bp.phraseIndex !== 0 || bp.phrasePos !== 2) return;
  const compound = meter.name === '6/8';
  const split = compound ? 18 : meter.name === '2/4' ? 12 : 24;
  let elapsed = 0;
  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i];
    if (cell.tieStart || cell.tieStop || cell.isRest) return;
    elapsed += cell.isTripletBeat ? 12 : DURATION_SPECS[cell.duration].divisions;
    if (elapsed < split) continue;
    if (elapsed !== split || (i === 0 && !cell.isTripletBeat)) return;
    const tail = cells[i + 1];
    if (!tail || tail.tieStop || tail.tieStart) return;
    const duration = compound ? 'dotted-quarter' : meter.name === '4/4' ? 'half' : 'quarter';
    const landing = { ...tail, duration, motion: compound ? 'anchor' : 'chordAnchor',
      isRest: false, isTripletBeat: false, tieStart: false, tieStop: false, articulations: undefined };
    const echo = [...cells.slice(0, i + 1), landing];
    const previous = answer ?? cells;
    if (previous.length === echo.length && previous.every((c, j) =>
      c.duration === echo[j].duration && c.motion === echo[j].motion &&
      !!c.isRest === !!echo[j].isRest && !!c.isTripletBeat === !!echo[j].isTripletBeat &&
      (c.delta ?? 1) === (echo[j].delta ?? 1))) return;
    return echo;
  }
}

// Keep the call intact. Vary only the answer before the style resolves its
// pitches against the current harmony. A'' restores the original ending.
export function developPhrase<C extends Gesture>(
  motif: { cells: C[]; answer?: C[] },
  { phrasePos, phraseIndex, sectionId }: Pick<MeasureBlueprint, 'phrasePos' | 'phraseIndex' | 'sectionId'>,
  meter: TimeSignature
): C[] {
  const cells = phraseBar(motif, phrasePos);
  if (phrasePos !== 1 || phraseIndex === 0 || sectionId === 'B' || sectionId === "A''") return cells;
  if (cells.some(c => c.tieStart || c.tieStop || c.isTripletBeat)) return cells;

  // Lengthen the arrival on the reprise, without crossing a beat group.
  if (sectionId === "A'" && cells.length >= 3) {
    const penult = cells[cells.length - 2], last = cells[cells.length - 1];
    const compound = meter.name === '6/8';
    const fits = compound
      ? penult.duration === 'quarter' && last.duration === 'eighth'
      : penult.duration === 'eighth' && last.duration === 'eighth';
    if (fits && !penult.isRest && !last.isRest) {
      return [...cells.slice(0, -2), {
        ...penult, motion: compound ? 'anchor' : 'chordAnchor',
        duration: compound ? 'dotted-quarter' : 'quarter'
      }];
    }
  }

  // Mirror the direction of later steps, preserving the entry and rhythm.
  return cells.map((cell, i) => {
    if (i === 0 || cell.isRest || !cell.motion.endsWith('Step')) return cell;
    return { ...cell, delta: -(cell.delta ?? 1) };
  });
}
