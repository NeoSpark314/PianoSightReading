import { bluesPhrases, developPhrase, phraseEcho } from './phrases';
import {
  ArticulationType,
  ChordDefinition,
  DifficultyLevel,
  HarmonicEvent,
  HarmonicMeasure,
  MeasureData,
  NoteData,
  NoteDuration,
  NotePitch,
  TimeSignature
} from '../types';
import { StyleRealizer } from './types';
import { DURATION_SPECS, makeChord, makeNote, makeRest, makeTriplet } from '../durationUtils';
import { chooseBassNote } from '../voiceLeading';
import {
  clampPitchToRange,
  getChordTonesInRange,
  getClosestChordTone,
  getKeyInfo,
  midiToPitch
} from '../pitchUtils';

type BluesLhTexture = 'boogieWalk' | 'shuffleComp' | 'walkingBass' | 'shellComp';

interface BluesMotifCell {
  duration: NoteDuration;
  isRest?: boolean;
  isTripletBeat?: boolean;
  tieStart?: boolean;
  tieStop?: boolean;
  motion: 'chordAnchor' | 'repeat' | 'chordStep' | 'chordScaleStep' | 'blueNote';
  delta?: number;
  articulations?: ArticulationType[];
  harmonize?: boolean;
}

interface BluesMotif {
  id: string;
  minDifficulty: DifficultyLevel;
  cells: BluesMotifCell[];
  answer?: BluesMotifCell[];
}

const BLUES_MOTIFS: BluesMotif[] = [
  ...bluesPhrases,
  // Level 1
  {
    id: 'blues-call',
    minDifficulty: 1,
    cells: [
      { duration: 'quarter', isRest: true, motion: 'chordAnchor' },
      { duration: 'quarter', motion: 'chordAnchor' },
      { duration: 'quarter', motion: 'chordScaleStep', delta: 1 },
      { duration: 'quarter', motion: 'chordAnchor', articulations: ['staccato'] }
    ]
  },
  {
    id: 'swing-dotted',
    minDifficulty: 1,
    cells: [
      { duration: 'dotted-quarter', motion: 'chordAnchor' },
      { duration: 'eighth', motion: 'chordStep', delta: 1, articulations: ['accent'] },
      { duration: 'half', motion: 'chordScaleStep', delta: -1 }
    ]
  },
  {
    id: 'riff-repeat',
    minDifficulty: 1,
    cells: [
      { duration: 'quarter', motion: 'chordAnchor' },
      { duration: 'quarter', motion: 'repeat' },
      { duration: 'eighth', motion: 'chordScaleStep', delta: 1 },
      { duration: 'eighth', motion: 'chordScaleStep', delta: -1 },
      { duration: 'quarter', isRest: true, motion: 'chordAnchor' }
    ]
  },

  // Level 2
  {
    id: 'charleston-blues',
    minDifficulty: 2,
    cells: [
      { duration: 'dotted-quarter', motion: 'chordAnchor', harmonize: true },
      {
        duration: 'eighth',
        motion: 'chordStep',
        delta: 1,
        tieStart: true,
        articulations: ['accent']
      },
      { duration: 'quarter', motion: 'repeat', tieStop: true },
      { duration: 'quarter', isRest: true, motion: 'chordAnchor' }
    ]
  },
  {
    id: 'swing-triplet-riff',
    minDifficulty: 2,
    cells: [
      { duration: 'quarter', isRest: true, motion: 'chordAnchor' },
      { duration: 'quarter', isTripletBeat: true, motion: 'chordScaleStep', delta: 1 },
      { duration: 'quarter', motion: 'chordAnchor', harmonize: true, articulations: ['accent'] },
      { duration: 'quarter', motion: 'chordScaleStep', delta: -1, articulations: ['staccato'] }
    ]
  },
  {
    id: 'blue-note-riff',
    minDifficulty: 2,
    cells: [
      { duration: 'quarter', isRest: true, motion: 'chordAnchor' },
      { duration: 'eighth', motion: 'chordAnchor' },
      { duration: 'eighth', motion: 'blueNote' },
      { duration: 'quarter', motion: 'chordStep', delta: 1, articulations: ['accent'] },
      { duration: 'quarter', motion: 'chordScaleStep', delta: -1, articulations: ['staccato'] }
    ]
  },
  {
    id: 'offbeat-swing',
    minDifficulty: 2,
    cells: [
      { duration: 'eighth', motion: 'chordAnchor' },
      { duration: 'eighth', motion: 'chordScaleStep', delta: 1 },
      { duration: 'quarter', motion: 'chordStep', delta: 1, articulations: ['accent'] },
      { duration: 'eighth', isRest: true, motion: 'chordAnchor' },
      { duration: 'eighth', motion: 'chordScaleStep', delta: -1 },
      { duration: 'quarter', motion: 'chordAnchor', harmonize: true }
    ]
  },

  // Level 3
  {
    id: 'bebop-syncopation',
    minDifficulty: 3,
    cells: [
      { duration: 'eighth', motion: 'chordAnchor', harmonize: true },
      { duration: 'eighth', motion: 'chordScaleStep', delta: 1 },
      { duration: 'eighth', motion: 'blueNote' },
      {
        duration: 'eighth',
        motion: 'chordStep',
        delta: 1,
        tieStart: true,
        articulations: ['accent']
      },
      { duration: 'quarter', motion: 'repeat', tieStop: true },
      { duration: 'eighth', motion: 'chordScaleStep', delta: -1 },
      { duration: 'eighth', motion: 'chordScaleStep', delta: -1 }
    ]
  },
  {
    id: 'bebop-triplet-punch',
    minDifficulty: 3,
    cells: [
      { duration: 'quarter', motion: 'chordAnchor', harmonize: true, articulations: ['accent'] },
      { duration: 'quarter', isTripletBeat: true, motion: 'chordScaleStep', delta: 1 },
      { duration: 'eighth', motion: 'blueNote' },
      { duration: 'eighth', motion: 'chordAnchor' },
      { duration: 'quarter', motion: 'chordAnchor', harmonize: true, articulations: ['staccato'] }
    ]
  },
  {
    id: 'swing-punch',
    minDifficulty: 3,
    cells: [
      { duration: 'quarter', motion: 'chordAnchor', harmonize: true },
      { duration: 'eighth', isRest: true, motion: 'chordAnchor' },
      { duration: 'eighth', motion: 'chordStep', delta: 1, articulations: ['accent'] },
      { duration: 'eighth', motion: 'chordScaleStep', delta: -1 },
      { duration: 'eighth', motion: 'blueNote' },
      { duration: 'quarter', motion: 'chordAnchor', harmonize: true, articulations: ['staccato'] }
    ]
  }
];

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function getMaxMidi(notes: NoteData[]): number {
  let max = -1;
  for (const n of notes) {
    if (n.isRest) continue;
    const ps = n.pitches || (n.pitch ? [n.pitch] : []);
    for (const p of ps) {
      if (p.midi > max) max = p.midi;
    }
  }
  return max;
}

function getLastPitch(notes: NoteData[]): NotePitch | null {
  for (let i = notes.length - 1; i >= 0; i--) {
    if (!notes[i].isRest && notes[i].pitch) return notes[i].pitch!;
  }
  return null;
}

function getActiveHarmonicEvent(events: HarmonicEvent[], beatOffset: number): HarmonicEvent {
  for (let i = events.length - 1; i >= 0; i--) {
    if (beatOffset >= events[i].beatStart - 1e-5) {
      return events[i];
    }
  }
  return events[0];
}

function getChordScaleInRange(
  chord: ChordDefinition,
  keyKey: string,
  minMidi: number,
  maxMidi: number
): NotePitch[] {
  let offsets: number[];
  switch (chord.quality) {
    case 'dominant7':
      offsets = [0, 2, 4, 5, 7, 9, 10]; // Mixolydian
      break;
    case 'minor7':
    case 'minor':
      offsets = [0, 2, 3, 5, 7, 9, 10]; // Dorian
      break;
    case 'halfDim7':
    case 'diminished':
      offsets = [0, 2, 3, 5, 6, 8, 10]; // Locrian
      break;
    default:
      offsets = [0, 2, 4, 5, 7, 9, 11]; // Major
  }

  const rootPc = ((chord.rootMidi % 12) + 12) % 12;
  const preferFlats =
    chord.quality === 'dominant7' ||
    chord.quality === 'minor7' ||
    chord.quality === 'minor' ||
    chord.quality === 'halfDim7';

  const chordToneByPc = new Map<number, NotePitch>();
  for (const cp of chord.pitches) {
    chordToneByPc.set(((cp.midi % 12) + 12) % 12, cp);
  }

  const results: NotePitch[] = [];
  const seen = new Set<number>();

  for (let midi = minMidi; midi <= maxMidi; midi++) {
    const pc = ((midi % 12) + 12) % 12;
    const rel = (pc - rootPc + 12) % 12;
    if (!offsets.includes(rel) || seen.has(midi)) continue;
    seen.add(midi);

    const exact = chordToneByPc.get(pc);
    if (exact) {
      const oct = Math.floor((midi - (exact.midi - (exact.octave + 1) * 12)) / 12) - 1;
      results.push({ step: exact.step, alter: exact.alter, octave: oct, midi });
    } else {
      results.push(midiToPitch(midi, keyKey, preferFlats));
    }
  }

  return results.sort((a, b) => a.midi - b.midi);
}

function stepInChordScale(
  current: NotePitch,
  stepDir: number,
  chord: ChordDefinition,
  keyKey: string,
  minMidi: number,
  maxMidi: number
): NotePitch {
  const scale = getChordScaleInRange(chord, keyKey, minMidi, maxMidi);
  if (scale.length === 0) return clampPitchToRange(current, minMidi, maxMidi);

  let closestIdx = 0;
  let closestDist = Infinity;
  for (let i = 0; i < scale.length; i++) {
    const d = Math.abs(scale[i].midi - current.midi);
    if (d < closestDist) {
      closestDist = d;
      closestIdx = i;
    }
  }

  let targetIdx = closestIdx + stepDir;
  if (targetIdx < 0) targetIdx = Math.min(scale.length - 1, closestIdx + Math.abs(stepDir));
  if (targetIdx >= scale.length) targetIdx = Math.max(0, closestIdx - Math.abs(stepDir));
  return scale[targetIdx];
}

function stepChordTone(
  current: NotePitch,
  chordPitches: NotePitch[],
  stepDir: number,
  minMidi: number,
  maxMidi: number
): NotePitch {
  const tones = getChordTonesInRange(chordPitches, minMidi, maxMidi);
  if (tones.length === 0) return clampPitchToRange(current, minMidi, maxMidi);

  let closestIdx = 0;
  let closestDist = Infinity;
  for (let i = 0; i < tones.length; i++) {
    const d = Math.abs(tones[i].midi - current.midi);
    if (d < closestDist) {
      closestDist = d;
      closestIdx = i;
    }
  }

  let targetIdx = closestIdx + stepDir;
  if (targetIdx < 0) targetIdx = Math.min(tones.length - 1, closestIdx + Math.abs(stepDir));
  if (targetIdx >= tones.length) targetIdx = Math.max(0, closestIdx - Math.abs(stepDir));
  return tones[targetIdx];
}

function pickBlueNoteNear(
  current: NotePitch,
  keyKey: string,
  minMidi: number,
  maxMidi: number
): NotePitch {
  const keyInfo = getKeyInfo(keyKey);
  const tonicPc = ((keyInfo.tonicMidi % 12) + 12) % 12;
  const blueOffsets = [3, 6, 10];
  const candidates: NotePitch[] = [];

  for (let midi = minMidi; midi <= maxMidi; midi++) {
    const rel = (((midi % 12) + 12) % 12 - tonicPc + 12) % 12;
    if (blueOffsets.includes(rel) && Math.abs(midi - current.midi) <= 4 && midi !== current.midi) {
      candidates.push(midiToPitch(midi, keyKey, true));
    }
  }

  if (candidates.length > 0) {
    candidates.sort((a, b) => Math.abs(a.midi - current.midi) - Math.abs(b.midi - current.midi));
    return candidates[0];
  }
  return current;
}

function maybeHarmonizeBluesNote(
  melody: NotePitch,
  chord: ChordDefinition,
  duration: NoteDuration,
  rhMinMidi: number,
  preferTriad: boolean = false,
  opts?: { articulations?: ArticulationType[] }
): NoteData {
  const lowerCandidates = getChordTonesInRange(
    chord.pitches,
    Math.max(rhMinMidi, melody.midi - 9),
    melody.midi - 3
  );
  if (lowerCandidates.length === 0) return makeNote(melody, duration, opts);

  if (preferTriad && lowerCandidates.length >= 2) {
    const low = lowerCandidates[lowerCandidates.length - 2];
    const mid = lowerCandidates[lowerCandidates.length - 1];
    if (melody.midi - low.midi <= 9) {
      return makeChord([low, mid, melody], duration, opts);
    }
  }

  const lower = lowerCandidates[lowerCandidates.length - 1];
  return makeChord([lower, melody], duration, opts);
}

function chooseWalkingApproach(
  beat3Midi: number,
  nextChord: ChordDefinition | undefined,
  keyKey: string,
  lhBassMin: number,
  lhMax: number
): NotePitch {
  if (!nextChord) {
    return midiToPitch(Math.min(lhMax, beat3Midi + 2), keyKey, true);
  }

  const nextRoots = getChordTonesInRange([nextChord.pitches[0]], lhBassMin, 48);
  const nextRoot =
    nextRoots.length > 0
      ? nextRoots.reduce((best, c) =>
          Math.abs(c.midi - beat3Midi) < Math.abs(best.midi - beat3Midi) ? c : best
        )
      : nextChord.pitches[0];

  const below = nextRoot.midi - 1;
  const above = nextRoot.midi + 1;

  const candidates = [below, above].filter(
    m => m >= lhBassMin && m <= lhMax && m !== beat3Midi
  );

  if (candidates.length > 0) {
    candidates.sort((a, b) => Math.abs(a - beat3Midi) - Math.abs(b - beat3Midi));
    const best = candidates[0];
    if (Math.abs(best - beat3Midi) <= 5) {
      const preferFlats = best > nextRoot.midi;
      return midiToPitch(best, keyKey, preferFlats);
    }
  }

  const midpoint = Math.round((beat3Midi + nextRoot.midi) / 2);
  const clamped = Math.max(lhBassMin, Math.min(lhMax, midpoint));
  return midiToPitch(clamped === beat3Midi ? Math.min(lhMax, clamped + 1) : clamped, keyKey, true);
}

function buildGuideToneShell(
  chord: ChordDefinition,
  prevShell: NotePitch[] | null,
  lhMax: number
): NotePitch[] {
  const shellMin = 48;
  const tones =
    chord.pitches.length >= 4
      ? [chord.pitches[1], chord.pitches[3]]
      : [chord.pitches[0], chord.pitches[1] || chord.pitches[0]];

  const candidates: NotePitch[][] = [];
  for (let inv = 0; inv < tones.length; inv++) {
    const lowTone = tones[inv];
    const highTone = tones[(inv + 1) % tones.length];
    const lows = getChordTonesInRange([lowTone], shellMin, lhMax - 2);
    for (const low of lows) {
      const highs = getChordTonesInRange(
        [highTone],
        low.midi + 2,
        Math.min(lhMax, low.midi + 9)
      );
      for (const high of highs) {
        candidates.push([low, high]);
      }
    }
  }

  if (candidates.length === 0) {
    const root = chooseBassNote(chord, null, shellMin, lhMax - 5, false);
    const upper = getChordTonesInRange(chord.pitches, root.midi + 3, Math.min(lhMax, root.midi + 7));
    return upper.length > 0 ? [root, upper[0]] : [root];
  }

  const targetCenter = prevShell
    ? prevShell.reduce((s, p) => s + p.midi, 0) / prevShell.length
    : 55;

  let best = candidates[0];
  let bestCost = Infinity;
  for (const cand of candidates) {
    let cost = 0;
    if (prevShell && prevShell.length === 2) {
      cost += Math.abs(cand[0].midi - prevShell[0].midi) + Math.abs(cand[1].midi - prevShell[1].midi);
    } else {
      const center = (cand[0].midi + cand[1].midi) / 2;
      cost += Math.abs(center - targetCenter);
    }
    if (cost < bestCost) {
      bestCost = cost;
      best = cand;
    }
  }
  return best;
}

function buildFinalBluesBass(
  chord: ChordDefinition,
  prevBassMidi: number | null,
  lhBassMin: number,
  lhMax: number,
  difficulty: DifficultyLevel
): NoteData[] {
  const root = chooseBassNote(chord, prevBassMidi, lhBassMin, 47, false);
  const fifth = chord.pitches[2]
    ? getChordTonesInRange([chord.pitches[2]], root.midi + 5, Math.min(lhMax, root.midi + 8))[0]
    : undefined;
  const third = chord.pitches[1]
    ? getChordTonesInRange([chord.pitches[1]], root.midi + 3, Math.min(lhMax, root.midi + 5))[0]
    : undefined;

  if (difficulty === 1) {
    return fifth ? [makeChord([root, fifth], 'whole')] : [makeNote(root, 'whole')];
  }

  if (difficulty >= 3 && root.midi >= 45 && third && fifth) {
    return [makeChord([root, third, fifth], 'whole')];
  }
  return fifth ? [makeChord([root, fifth], 'whole')] : [makeNote(root, 'whole')];
}

function realizeBluesLhMeasure(
  hm: HarmonicMeasure,
  prevHm: HarmonicMeasure | undefined,
  nextHm: HarmonicMeasure | undefined,
  prevBassMidi: number | null,
  prevShell: NotePitch[] | null,
  texture: BluesLhTexture,
  keyKey: string,
  lhBassMin: number,
  lhMax: number,
  difficulty: DifficultyLevel
): { notes: NoteData[]; nextBassMidi: number; nextShell: NotePitch[] | null } {
  const { blueprint, events } = hm;

  if (blueprint.isFinal) {
    const notes = buildFinalBluesBass(events[0].chord, prevBassMidi, lhBassMin, lhMax, difficulty);
    const rootMidi = notes[0].pitches?.[0].midi ?? notes[0].pitch?.midi ?? prevBassMidi ?? 40;
    return { notes, nextBassMidi: rootMidi, nextShell: prevShell };
  }

  if (events.length === 2) {
    const c1 = events[0].chord;
    const c2 = events[1].chord;

    if (texture === 'shellComp') {
      const s1 = buildGuideToneShell(c1, prevShell, lhMax);
      const s2 = buildGuideToneShell(c2, s1, lhMax);
      return {
        notes: [
          makeChord(s1, 'half', { articulations: ['tenuto'] }),
          makeChord(s2, 'half', { articulations: ['staccato'] })
        ],
        nextBassMidi: s2[0].midi,
        nextShell: s2
      };
    }

    const r1 = chooseBassNote(c1, prevBassMidi, lhBassMin, 48, false);
    const r2 = chooseBassNote(c2, r1.midi, lhBassMin, 48, false);
    const b2 =
      c1.pitches[1]
        ? getChordTonesInRange([c1.pitches[1]], r1.midi + 2, Math.min(lhMax, r1.midi + 5))[0] ||
          chooseWalkingApproach(r1.midi, c2, keyKey, lhBassMin, lhMax)
        : chooseWalkingApproach(r1.midi, c2, keyKey, lhBassMin, lhMax);
    const b4 = chooseWalkingApproach(r2.midi, nextHm?.events[0].chord, keyKey, lhBassMin, lhMax);

    return {
      notes: [makeNote(r1, 'quarter'), makeNote(b2, 'quarter'), makeNote(r2, 'quarter'), makeNote(b4, 'quarter')],
      nextBassMidi: r2.midi,
      nextShell: prevShell
    };
  }

  const chord = events[0].chord;

  if (texture === 'shuffleComp') {
    const root = chooseBassNote(chord, prevBassMidi, lhBassMin, 47, false);
    const fifth = chord.pitches[2]
      ? getChordTonesInRange([chord.pitches[2]], root.midi + 5, Math.min(lhMax, root.midi + 8))[0]
      : undefined;
    const sixthMidi = root.midi + (chord.quality === 'minor7' || chord.quality === 'minor' ? 8 : 9);
    const sixth =
      sixthMidi <= lhMax ? midiToPitch(sixthMidi, keyKey, chord.quality === 'minor7') : fifth;

    const dyad5 = fifth ? [root, fifth] : [root];
    // Keep the shuffle's moving top voice. Bring the thumb and little
    // finger closer by moving the bottom note to the third on the sixth.
    const third = getChordTonesInRange([chord.pitches[1]], root.midi + 3, root.midi + 4)[0];
    const dyad6 = sixth ? [difficulty === 1 && third ? third : root, sixth] : dyad5;

    return {
      notes: [makeChord(dyad5, 'quarter'), makeChord(dyad6, 'quarter'), makeChord(dyad5, 'quarter'), makeChord(dyad6, 'quarter')],
      nextBassMidi: root.midi,
      nextShell: prevShell
    };
  }

  if (texture === 'shellComp') {
    const shell = buildGuideToneShell(chord, prevShell, lhMax);
    if (hm.measureNumber % 2 === 1) {
      return {
        notes: [
          makeChord(shell, 'dotted-quarter', { articulations: ['tenuto'] }),
          makeChord(shell, 'eighth', { articulations: ['staccato'] }),
          makeRest('half')
        ],
        nextBassMidi: shell[0].midi,
        nextShell: shell
      };
    }
    return {
      notes: [
        makeChord(shell, 'quarter', { articulations: ['tenuto'] }),
        makeRest('quarter'),
        makeRest('eighth'),
        makeChord(shell, 'eighth', { articulations: ['accent'] }),
        makeRest('quarter')
      ],
      nextBassMidi: shell[0].midi,
      nextShell: shell
    };
  }

  if (texture === 'boogieWalk') {
    const root = chooseBassNote(chord, prevBassMidi, lhBassMin, 47, false);
    const third = getClosestChordTone(
      root.midi + 4,
      [chord.pitches[1] || chord.pitches[0]],
      root.midi + 2,
      Math.min(lhMax, root.midi + 6)
    );
    const fifth = getClosestChordTone(
      root.midi + 7,
      [chord.pitches[2] || chord.pitches[0]],
      root.midi + 5,
      Math.min(lhMax, root.midi + 9)
    );
    const isMinorLike =
      chord.quality === 'minor7' || chord.quality === 'minor' || chord.quality === 'halfDim7';
    const topInterval = isMinorLike ? 10 : 9;
    const topMidi = Math.min(lhMax, root.midi + topInterval);
    // Turn the line back towards the next bass rather than making a
    // beginner jump down an octave immediately after the high point.
    const landing = nextHm && chooseBassNote(nextHm.chord, root.midi, lhBassMin,
      nextHm.events.length > 1 ? 48 : 47, false);
    const beat4 = difficulty === 1 && landing && topMidi - landing.midi > 9
      ? third.midi - landing.midi <= 9 ? third : root
      : midiToPitch(topMidi, keyKey, isMinorLike);

    return {
      notes: [makeNote(root, 'quarter'), makeNote(third, 'quarter'), makeNote(fifth, 'quarter'), makeNote(beat4, 'quarter')],
      nextBassMidi: root.midi,
      nextShell: prevShell
    };
  }

  // Smooth Jazz Walking Bass
  const root = chooseBassNote(chord, prevBassMidi, lhBassMin, 47, false);
  const third = getClosestChordTone(
    root.midi + 4,
    [chord.pitches[1] || chord.pitches[0]],
    root.midi + 2,
    Math.min(lhMax, root.midi + 6)
  );
  const fifth = getClosestChordTone(
    root.midi + 7,
    [chord.pitches[2] || chord.pitches[0]],
    root.midi + 5,
    Math.min(lhMax, root.midi + 9)
  );

  const isSameAsPrev =
    prevHm &&
    prevHm.events.length === 1 &&
    prevHm.events[0].functionName === events[0].functionName;

  if (isSameAsPrev && difficulty >= 2 && root.midi + 10 <= lhMax) {
    const b7 = chord.pitches[3]
      ? getClosestChordTone(root.midi + 10, [chord.pitches[3]], root.midi + 9, lhMax)
      : midiToPitch(root.midi + 10, keyKey, true);
    const sixth = midiToPitch(Math.min(lhMax, root.midi + 9), keyKey, false);
    const approach = chooseWalkingApproach(fifth.midi, nextHm?.events[0].chord, keyKey, lhBassMin, lhMax);
    return {
      notes: [makeNote(b7, 'quarter'), makeNote(sixth, 'quarter'), makeNote(fifth, 'quarter'), makeNote(approach, 'quarter')],
      nextBassMidi: root.midi,
      nextShell: prevShell
    };
  }

  const isSameAsNext =
    nextHm &&
    nextHm.events.length === 1 &&
    nextHm.events[0].functionName === events[0].functionName;
  if (isSameAsNext && root.midi + 9 <= lhMax) {
    const sixth = midiToPitch(root.midi + 9, keyKey, false);
    return {
      notes: [makeNote(root, 'quarter'), makeNote(third, 'quarter'), makeNote(fifth, 'quarter'), makeNote(sixth, 'quarter')],
      nextBassMidi: root.midi,
      nextShell: prevShell
    };
  }

  const useScalarWalk = hm.measureNumber % 3 === 0;
  const beat2 = useScalarWalk
    ? midiToPitch(Math.min(lhMax, root.midi + 2), keyKey, false)
    : third;
  const beat3 = useScalarWalk ? third : fifth;
  const beat4 = chooseWalkingApproach(beat3.midi, nextHm?.events[0].chord, keyKey, lhBassMin, lhMax);

  return {
    notes: [makeNote(root, 'quarter'), makeNote(beat2, 'quarter'), makeNote(beat3, 'quarter'), makeNote(beat4, 'quarter')],
    nextBassMidi: root.midi,
    nextShell: prevShell
  };
}

function realizeBluesContinuationRh(
  hm: HarmonicMeasure,
  keyKey: string,
  prevRhPitch: NotePitch | null,
  difficulty: DifficultyLevel,
  rhMinMidi: number,
  maxMidi: number,
  enableRhDyads: boolean
): NoteData[] {
  const { blueprint, events } = hm;
  const ev1 = events[0];
  const ev2 = events[events.length - 1];
  const centerMidi = 69 + Math.round((blueprint.energy - 0.5) * 7);
  const startTarget = prevRhPitch ? prevRhPitch.midi + (blueprint.energy > 0.6 ? 2 : 0) : centerMidi;
  const p1 = getClosestChordTone(startTarget, ev1.chord.pitches, rhMinMidi, maxMidi);

  if (difficulty === 1) {
    const p2 = stepInChordScale(p1, 1, ev1.chord, keyKey, rhMinMidi, maxMidi);
    const p3 = getClosestChordTone(p2.midi, ev2.chord.pitches, rhMinMidi, maxMidi);
    const p4 = stepInChordScale(p3, -1, ev2.chord, keyKey, rhMinMidi, maxMidi);
    return [
      makeNote(p1, 'quarter'),
      makeNote(p2, 'quarter'),
      makeNote(p3, 'quarter', { articulations: ['accent'] }),
      makeNote(p4, 'quarter', { articulations: ['staccato'] })
    ];
  }

  // L2-3 swing triplet turnaround option
  if (hm.measureNumber % 2 === 1) {
    const t2 = pickBlueNoteNear(p1, keyKey, rhMinMidi, maxMidi);
    const t3 = stepInChordScale(p1, 1, ev1.chord, keyKey, rhMinMidi, maxMidi);
    const b2 = getClosestChordTone(t3.midi, ev1.chord.pitches, rhMinMidi, maxMidi);
    const b3 = getClosestChordTone(b2.midi - 1, ev2.chord.pitches, rhMinMidi, maxMidi);
    const b4 = stepInChordScale(b3, -1, ev2.chord, keyKey, rhMinMidi, maxMidi);
    return [
      ...makeTriplet([p1, t2, t3]),
      makeNote(b2, 'quarter', { articulations: ['staccato'] }),
      enableRhDyads
        ? maybeHarmonizeBluesNote(b3, ev2.chord, 'quarter', rhMinMidi, difficulty >= 3, {
            articulations: ['accent']
          })
        : makeNote(b3, 'quarter', { articulations: ['accent'] }),
      makeNote(b4, 'quarter')
    ];
  }

  const p2 = pickBlueNoteNear(p1, keyKey, rhMinMidi, maxMidi);
  const p3 = getClosestChordTone(p2.midi + 1, ev2.chord.pitches, rhMinMidi, maxMidi);
  const p4 = stepInChordScale(p3, -1, ev2.chord, keyKey, rhMinMidi, maxMidi);
  const p5 = getClosestChordTone(p4.midi - 1, ev2.chord.pitches, rhMinMidi, maxMidi);

  return [
    enableRhDyads
      ? maybeHarmonizeBluesNote(p1, ev1.chord, 'quarter', rhMinMidi, difficulty >= 3)
      : makeNote(p1, 'quarter'),
    makeNote(p2, 'eighth'),
    makeNote(p3, 'eighth', { tie: 'start', articulations: ['accent'] }),
    makeNote(p3, 'quarter', { tie: 'stop' }),
    makeNote(p4, 'eighth'),
    makeNote(p5, 'eighth', { articulations: ['staccato'] })
  ];
}

function realizeBluesCadenceRh(
  hm: HarmonicMeasure,
  keyKey: string,
  prevRhPitch: NotePitch | null,
  difficulty: DifficultyLevel,
  rhMinMidi: number,
  maxMidi: number
): NoteData[] {
  const { blueprint, events } = hm;
  const lastEvent = events[events.length - 1];
  const centerMidi = 68 + Math.round((blueprint.energy - 0.5) * 6);

  if (blueprint.isFinal) {
    const tonic = getClosestChordTone(
      prevRhPitch ? prevRhPitch.midi : centerMidi,
      [lastEvent.chord.pitches[0]],
      rhMinMidi,
      maxMidi
    );

    const buildEnding = (dur: NoteDuration): NoteData =>
      difficulty >= 2
        ? maybeHarmonizeBluesNote(tonic, lastEvent.chord, dur, rhMinMidi, difficulty >= 3, {
            articulations: ['tenuto']
          })
        : makeNote(tonic, dur);

    if (difficulty >= 2 && Math.random() < 0.5) {
      const bluePickup = pickBlueNoteNear(tonic, keyKey, rhMinMidi, maxMidi);
      if (bluePickup.midi !== tonic.midi) {
        return [makeNote(bluePickup, 'quarter', { articulations: ['accent'] }), buildEnding('dotted-half')];
      }
    }

    return [buildEnding('whole')];
  }

  const targetPitches =
    blueprint.cadenceType === 'authentic'
      ? [lastEvent.chord.pitches[0]]
      : lastEvent.chord.pitches.length >= 3
        ? [lastEvent.chord.pitches[1], lastEvent.chord.pitches[2]]
        : lastEvent.chord.pitches;

  const goal = getClosestChordTone(
    prevRhPitch ? prevRhPitch.midi : centerMidi,
    targetPitches,
    rhMinMidi,
    maxMidi
  );

  if (events.length === 2) {
    const ev1 = events[0];
    const p1 = getClosestChordTone(goal.midi + 2, ev1.chord.pitches, rhMinMidi, maxMidi);
    return [
      makeNote(p1, 'half', { articulations: ['tenuto'] }),
      difficulty >= 2
        ? maybeHarmonizeBluesNote(goal, lastEvent.chord, 'quarter', rhMinMidi, false, {
            articulations: ['accent']
          })
        : makeNote(goal, 'quarter', { articulations: ['accent'] }),
      makeRest('quarter')
    ];
  }

  const approach =
    difficulty >= 2
      ? pickBlueNoteNear(goal, keyKey, rhMinMidi, maxMidi)
      : stepInChordScale(
          goal,
          prevRhPitch && prevRhPitch.midi > goal.midi ? 1 : -1,
          lastEvent.chord,
          keyKey,
          rhMinMidi,
          maxMidi
        );

  return [
    makeNote(approach, 'quarter'),
    difficulty >= 2 ? maybeHarmonizeBluesNote(goal, lastEvent.chord, 'half', rhMinMidi) : makeNote(goal, 'half'),
    makeRest('quarter')
  ];
}

function realizeBluesMotifRh(
  cells: BluesMotifCell[],
  hm: HarmonicMeasure,
  keyKey: string,
  prevRhPitch: NotePitch | null,
  difficulty: DifficultyLevel,
  rhMinMidi: number,
  maxMidi: number,
  enableRhDyads: boolean
): NoteData[] {
  const { blueprint, events } = hm;
  const centerMidi = 68 + Math.round((blueprint.energy - 0.5) * 8);

  let anchorTarget = prevRhPitch ? prevRhPitch.midi : centerMidi;
  if (blueprint.motivicRole === 'sequence') {
    const shift = blueprint.energy >= 0.6 ? 3 : 2;
    anchorTarget =
      (prevRhPitch ? prevRhPitch.midi : centerMidi) +
      (anchorTarget > maxMidi - 6 ? -shift : shift);
  } else if (blueprint.motivicRole === 'contrast') {
    anchorTarget = Math.min(maxMidi - 4, centerMidi + 4);
  }

  let lastSounded = getClosestChordTone(anchorTarget, events[0].chord.pitches, rhMinMidi, maxMidi);
  let beatOffset = 0;
  const notes: NoteData[] = [];
  let hasSounded = false;

  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i];
    const durBeats = DURATION_SPECS[cell.duration].quarterBeats;
    const activeEvent = getActiveHarmonicEvent(events, beatOffset);

    if (cell.isRest) {
      notes.push(makeRest(cell.duration));
      beatOffset += durBeats;
      continue;
    }

    if (cell.isTripletBeat) {
      const t1 = !hasSounded
        ? getClosestChordTone(lastSounded.midi, activeEvent.chord.pitches, rhMinMidi, maxMidi)
        : stepInChordScale(lastSounded, cell.delta ?? 1, activeEvent.chord, keyKey, rhMinMidi, maxMidi);
      const t2 = pickBlueNoteNear(t1, keyKey, rhMinMidi, maxMidi);
      const t3 = stepInChordScale(t1, -(cell.delta ?? 1), activeEvent.chord, keyKey, rhMinMidi, maxMidi);
      notes.push(...makeTriplet([t1, t2, t3]));
      lastSounded = t3;
      hasSounded = true;
      beatOffset += 1.0;
      continue;
    }

    let nextPitch: NotePitch;
    if (cell.tieStop) {
      nextPitch = lastSounded;
    } else if (cell.tieStart) {
      const targetEvent = getActiveHarmonicEvent(events, beatOffset + durBeats);
      nextPitch = stepChordTone(lastSounded, targetEvent.chord.pitches, cell.delta ?? 1, rhMinMidi, maxMidi);
    } else if (!hasSounded) {
      nextPitch = getClosestChordTone(lastSounded.midi, activeEvent.chord.pitches, rhMinMidi, maxMidi);
    } else if (cell.motion === 'repeat') {
      nextPitch = lastSounded;
    } else if (cell.motion === 'chordAnchor') {
      nextPitch = getClosestChordTone(lastSounded.midi, activeEvent.chord.pitches, rhMinMidi, maxMidi);
    } else if (cell.motion === 'chordStep') {
      nextPitch = stepChordTone(lastSounded, activeEvent.chord.pitches, cell.delta ?? 1, rhMinMidi, maxMidi);
    } else if (cell.motion === 'blueNote') {
      nextPitch = pickBlueNoteNear(lastSounded, keyKey, rhMinMidi, maxMidi);
    } else {
      nextPitch = stepInChordScale(lastSounded, cell.delta ?? 1, activeEvent.chord, keyKey, rhMinMidi, maxMidi);
    }

    const tie =
      cell.tieStart && cell.tieStop
        ? 'continue'
        : cell.tieStart
          ? 'start'
          : cell.tieStop
            ? 'stop'
            : undefined;

    if (enableRhDyads && cell.harmonize && !tie && difficulty >= 3) {
      const wantTriad = i === 0 && blueprint.energy >= 0.75;
      notes.push(
        maybeHarmonizeBluesNote(nextPitch, activeEvent.chord, cell.duration, rhMinMidi, wantTriad, {
          articulations: cell.articulations
        })
      );
    } else {
      notes.push(makeNote(nextPitch, cell.duration, { tie, articulations: cell.articulations }));
    }

    lastSounded = nextPitch;
    hasSounded = true;
    beatOffset += durBeats;
  }

  return notes;
}

export const bluesJazzStyle: StyleRealizer = {
  id: 'blues',
  displayName: 'Blues / Jazz Swing Etude',
  shortLabel: 'Blues / Jazz',
  titlePrefix: 'Swing Blues Etude',
  tempoText: 'Moderato swing',
  tempoByDifficulty: { 1: 92, 2: 108, 3: 124 },
  timeSignature: { beats: 4, beatType: 4, name: '4/4' },
  pedagogicalTags: ['Blues Forms', 'Walking Bass & Shells', 'Swing Triplets & Blue Notes'],

  getTitlePrefix(_timeSignature: TimeSignature, barCount: number): string {
    if (barCount === 12) return '12-Bar Swing Blues';
    if (barCount === 24) return 'Jazz Blues Etude';
    return 'Swing Blues Etude';
  },

  realizePiece(
    harmonicMeasures: HarmonicMeasure[],
    timeSignature: TimeSignature,
    keyKey: string,
    difficulty: DifficultyLevel
  ): MeasureData[] {
    const measures: MeasureData[] = [];
    const lhBassMin = difficulty === 1 ? 38 : 36;
    const lhMax = difficulty === 1 ? 59 : difficulty === 2 ? 60 : 62;
    const baseRhMin = difficulty === 1 ? 60 : 58;
    const rhMaxMidi = difficulty === 1 ? 76 : difficulty === 2 ? 81 : 83;

    const eligibleMotifs = BLUES_MOTIFS.filter(m => m.minDifficulty <= difficulty);
    const primaryPool =
      difficulty >= 2
        ? eligibleMotifs.filter(m => m.minDifficulty >= 2)
        : eligibleMotifs;
    const motifA = pick(primaryPool.length > 0 ? primaryPool : eligibleMotifs);
    const contrastPool = eligibleMotifs.filter(m => m.id !== motifA.id);
    const motifB = contrastPool.length > 0 ? pick(contrastPool) : motifA;

    const primaryLh: BluesLhTexture = difficulty === 1 ? 'boogieWalk' : 'walkingBass';
    const contrastLh: BluesLhTexture = difficulty === 1 ? 'shuffleComp' : 'shellComp';

    let prevBassMidi: number | null = null;
    let prevShell: NotePitch[] | null = null;
    let prevRhPitch: NotePitch | null = null;

    for (let i = 0; i < harmonicMeasures.length; i++) {
      const hm = harmonicMeasures[i];
      const prevHm = harmonicMeasures[i - 1];
      const nextHm = harmonicMeasures[i + 1];
      const { blueprint } = hm;

      const isShortPiece = harmonicMeasures.length === 8;
      const isCompingSection =
        blueprint.sectionId === 'B' ||
        (isShortPiece && blueprint.sectionId === "A'" && blueprint.phrasePos < 2);

      const lhTexture: BluesLhTexture = isCompingSection ? contrastLh : primaryLh;
      const enableRhDyads =
        difficulty >= 3 && (blueprint.sectionId === 'B' || blueprint.sectionId === "A'" || blueprint.sectionId === "A''");

      const lhResult = realizeBluesLhMeasure(
        hm,
        prevHm,
        nextHm,
        prevBassMidi,
        prevShell,
        lhTexture,
        keyKey,
        lhBassMin,
        lhMax,
        difficulty
      );
      prevBassMidi = lhResult.nextBassMidi;
      prevShell = lhResult.nextShell;

      const lhHighest = getMaxMidi(lhResult.notes);
      const dynamicRhMin = Math.max(baseRhMin, lhHighest + 2);

      const activeMotif = isCompingSection ? motifB : motifA;
      const echo = phraseEcho(activeMotif, blueprint, timeSignature);
      let trebleNotes: NoteData[];
      if (blueprint.isFinal || blueprint.motivicRole === 'cadence') {
        trebleNotes = realizeBluesCadenceRh(hm, keyKey, prevRhPitch, difficulty, dynamicRhMin, rhMaxMidi);
      } else if (blueprint.motivicRole === 'continuation' && !echo) {
        trebleNotes = realizeBluesContinuationRh(
          hm,
          keyKey,
          prevRhPitch,
          difficulty,
          dynamicRhMin,
          rhMaxMidi,
          enableRhDyads
        );
      } else {
        trebleNotes = realizeBluesMotifRh(
          echo ?? developPhrase(activeMotif, blueprint, timeSignature),
          hm,
          keyKey,
          prevRhPitch,
          difficulty,
          dynamicRhMin,
          rhMaxMidi,
          enableRhDyads
        );
      }

      prevRhPitch = getLastPitch(trebleNotes) || prevRhPitch;

      measures.push({
        measureNumber: hm.measureNumber,
        trebleNotes,
        bassNotes: lhResult.notes,
        timeSignature: i === 0 ? timeSignature : undefined
      });
    }

    return measures;
  }
};
