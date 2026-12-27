import type { DifficultyLevel, NoteDuration, TimeSignature } from '../types';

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

// Only standalone motifs may be substituted in bar two of the reprise.
export function chooseReturn<T extends { id: string; answer?: unknown[] }>(
  theme: T, contrast: T, alternatives: T[]
): T {
  if (theme.answer) return theme;
  const options = alternatives.filter(m => !m.answer && m.id !== contrast.id);
  return options.length ? options[Math.floor(Math.random() * options.length)] : theme;
}
