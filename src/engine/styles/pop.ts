import { popPhrases, developPhrase, phraseEcho } from './phrases';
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
import { chooseBassNote, voiceClosePosition } from '../voiceLeading';
import {
  clampPitchToRange,
  createPitch,
  getChordTonesInRange,
  getClosestChordTone,
  getKeyInfo,
  getScaleDegreePitch,
  stepScaleForEvent
} from '../pitchUtils';

type PopLhTexture =
  | 'quarterPulse'
  | 'balladRoll'
  | 'blockPulse'
  | 'popGroove'
  | 'tresilloPulse';

interface PopMotifCell {
  duration: NoteDuration;
  isRest?: boolean;
  isTripletBeat?: boolean;
  tieStart?: boolean;
  tieStop?: boolean;
  motion: 'chordAnchor' | 'repeat' | 'chordStep' | 'scaleStep' | 'pentatonicStep';
  delta?: number;
  articulations?: ArticulationType[];
  harmonize?: boolean;
}

interface PopMotif {
  id: string;
  minDifficulty: DifficultyLevel;
  cells: PopMotifCell[];
  answer?: PopMotifCell[];
}

const POP_MOTIFS: PopMotif[] = [
  ...popPhrases,
  // Level 1
  {
    id: 'ballad-dotted',
    minDifficulty: 1,
    cells: [
      { duration: 'dotted-quarter', motion: 'chordAnchor', harmonize: true },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 },
      { duration: 'quarter', motion: 'chordStep', delta: 1 },
      { duration: 'quarter', motion: 'scaleStep', delta: -1 }
    ]
  },
  {
    id: 'vocal-hook-repeat',
    minDifficulty: 1,
    cells: [
      { duration: 'quarter', motion: 'chordAnchor', harmonize: true },
      { duration: 'quarter', motion: 'repeat' },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 },
      { duration: 'quarter', motion: 'chordAnchor' }
    ]
  },
  {
    id: 'lyric-arch',
    minDifficulty: 1,
    cells: [
      { duration: 'half', motion: 'chordAnchor', harmonize: true },
      { duration: 'quarter', motion: 'pentatonicStep', delta: 1 },
      { duration: 'quarter', motion: 'scaleStep', delta: -1 }
    ]
  },
  {
    id: 'call-and-breath',
    minDifficulty: 1,
    cells: [
      { duration: 'quarter', motion: 'chordAnchor', harmonize: true },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 },
      { duration: 'quarter', motion: 'chordStep', delta: -1 },
      { duration: 'quarter', isRest: true, motion: 'chordAnchor' }
    ]
  },

  // Level 2
  {
    id: 'pop-syncopation',
    minDifficulty: 2,
    cells: [
      { duration: 'quarter', motion: 'chordAnchor', harmonize: true },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 },
      {
        duration: 'eighth',
        motion: 'chordStep',
        delta: 1,
        tieStart: true,
        articulations: ['accent']
      },
      { duration: 'quarter', motion: 'repeat', tieStop: true },
      { duration: 'quarter', motion: 'scaleStep', delta: -1 }
    ]
  },
  {
    id: 'tresillo-hook',
    minDifficulty: 2,
    cells: [
      { duration: 'dotted-quarter', motion: 'chordAnchor', harmonize: true },
      { duration: 'eighth', motion: 'chordStep', delta: 1, tieStart: true },
      { duration: 'quarter', motion: 'repeat', tieStop: true },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 }
    ]
  },
  {
    id: 'offbeat-bounce',
    minDifficulty: 2,
    cells: [
      { duration: 'quarter', motion: 'chordAnchor', harmonize: true },
      { duration: 'quarter', motion: 'repeat' },
      { duration: 'eighth', isRest: true, motion: 'chordAnchor' },
      { duration: 'eighth', motion: 'chordStep', delta: 1, articulations: ['accent'] },
      { duration: 'quarter', motion: 'scaleStep', delta: -1 }
    ]
  },
  {
    id: 'pentatonic-lift',
    minDifficulty: 2,
    cells: [
      { duration: 'eighth', motion: 'chordAnchor' },
      { duration: 'eighth', motion: 'repeat' },
      { duration: 'quarter', motion: 'pentatonicStep', delta: 1 },
      { duration: 'dotted-quarter', motion: 'chordAnchor', harmonize: true },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 }
    ]
  },

  // Level 3
  {
    id: 'anthem-syncopation',
    minDifficulty: 3,
    cells: [
      { duration: 'eighth', motion: 'chordAnchor', harmonize: true },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 },
      {
        duration: 'eighth',
        motion: 'chordStep',
        delta: 1,
        tieStart: true,
        articulations: ['accent']
      },
      { duration: 'quarter', motion: 'repeat', tieStop: true },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 }
    ]
  },
  {
    id: 'ballad-triplet-hook',
    minDifficulty: 3,
    cells: [
      { duration: 'quarter', motion: 'chordAnchor', harmonize: true },
      { duration: 'quarter', isTripletBeat: true, motion: 'scaleStep', delta: 1 },
      { duration: 'quarter', motion: 'chordAnchor', harmonize: true },
      { duration: 'quarter', motion: 'scaleStep', delta: -1 }
    ]
  },
  {
    id: 'vocal-sixteenths',
    minDifficulty: 3,
    cells: [
      { duration: 'quarter', motion: 'chordAnchor', harmonize: true },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 },
      { duration: 'sixteenth', motion: 'scaleStep', delta: 1 },
      { duration: 'sixteenth', motion: 'scaleStep', delta: -1 },
      { duration: 'quarter', motion: 'chordAnchor', harmonize: true },
      { duration: 'quarter', motion: 'scaleStep', delta: -1 }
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

function getFirstPitch(notes: NoteData[]): NotePitch | null {
  for (let i = 0; i < notes.length; i++) {
    if (!notes[i].isRest && notes[i].pitch) return notes[i].pitch!;
  }
  return null;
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

function getPentatonicPitchesInRange(
  keyKey: string,
  minMidi: number,
  maxMidi: number
): NotePitch[] {
  const keyInfo = getKeyInfo(keyKey);
  const degrees = keyInfo.isMinor ? [1, 3, 4, 5, 7] : [1, 2, 3, 5, 6];
  const results: NotePitch[] = [];
  const seen = new Set<number>();

  for (let oct = 3; oct <= 6; oct++) {
    for (const deg of degrees) {
      const p = getScaleDegreePitch(keyKey, deg, oct, 'natural');
      if (p.midi >= minMidi && p.midi <= maxMidi && !seen.has(p.midi)) {
        seen.add(p.midi);
        results.push(p);
      }
    }
  }
  return results.sort((a, b) => a.midi - b.midi);
}

function stepPentatonic(
  current: NotePitch,
  stepDir: number,
  keyKey: string,
  minMidi: number,
  maxMidi: number
): NotePitch {
  const pent = getPentatonicPitchesInRange(keyKey, minMidi, maxMidi);
  if (pent.length === 0) return clampPitchToRange(current, minMidi, maxMidi);

  let closestIdx = 0;
  let closestDist = Infinity;
  for (let i = 0; i < pent.length; i++) {
    const d = Math.abs(pent[i].midi - current.midi);
    if (d < closestDist) {
      closestDist = d;
      closestIdx = i;
    }
  }

  let targetIdx = closestIdx + stepDir;
  if (targetIdx < 0) targetIdx = Math.min(pent.length - 1, closestIdx + Math.abs(stepDir));
  if (targetIdx >= pent.length) targetIdx = Math.max(0, closestIdx - Math.abs(stepDir));
  return pent[targetIdx];
}

/**
 * Adds a warm dyad (L2) or 3-note pop chorus triad (L3) strictly within [rhMinMidi, melody - 3],
 * with max span <= 9 semitones.
 */
function maybeHarmonizeMelodyNote(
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

function buildDiatonicBalladTones(
  chord: ChordDefinition,
  prevBassMidi: number | null,
  lhBassMin: number,
  lhMax: number
): { bass: NotePitch; mid: NotePitch; high: NotePitch; color: NotePitch } {
  const bass = chooseBassNote(chord, prevBassMidi, lhBassMin, 47, false);

  if (chord.bassPitch) {
    const upper = getChordTonesInRange(chord.pitches, bass.midi + 2, lhMax);
    const mid = upper[0] || createPitch(chord.rootStep, chord.rootAlter, bass.octave + 1);
    const high = upper[1] || mid;
    const color = upper[2] || high;
    return { bass, mid, high, color };
  }

  const fifthCandidates = chord.pitches[2]
    ? getChordTonesInRange([chord.pitches[2]], bass.midi + 5, Math.min(lhMax, bass.midi + 8))
    : [];
  const mid =
    fifthCandidates[0] || getChordTonesInRange(chord.pitches, bass.midi + 3, lhMax)[0] || bass;

  const octave = createPitch(bass.step, bass.alter || 0, bass.octave + 1);
  const high = octave.midi <= lhMax ? octave : mid;

  let color: NotePitch | undefined;
  if (chord.quality === 'sus4' && chord.pitches[1]) {
    const sus4High = getChordTonesInRange([chord.pitches[1]], high.midi + 3, lhMax);
    const sus4Mid = getChordTonesInRange([chord.pitches[1]], bass.midi + 4, high.midi - 1);
    color = sus4High[0] || sus4Mid[0];
  } else if (chord.quality === 'add9' && chord.pitches[3]) {
    const ninthHigh = getChordTonesInRange([chord.pitches[3]], high.midi + 1, lhMax);
    const ninthMid = getChordTonesInRange([chord.pitches[3]], bass.midi + 2, high.midi - 1);
    color = ninthHigh[0] || ninthMid[0];
  } else if (chord.pitches[1]) {
    const tenth = getChordTonesInRange([chord.pitches[1]], high.midi + 2, lhMax);
    if (tenth.length > 0) {
      color = tenth[0];
    } else {
      const seventh =
        chord.pitches[3]
          ? getChordTonesInRange([chord.pitches[3]], mid.midi + 2, lhMax)
          : [];
      const innerThird = getChordTonesInRange([chord.pitches[1]], bass.midi + 3, lhMax);
      color = seventh[0] || innerThird[innerThird.length - 1];
    }
  }

  return { bass, mid, high, color: color || mid };
}

function buildPopPowerDyad(
  chord: ChordDefinition,
  prevBassMidi: number | null,
  lhMax: number
): NotePitch[] {
  const bass = chooseBassNote(chord, prevBassMidi, 40, 50, false);
  const preferredTone = chord.bassPitch
    ? chord.pitches[0]
    : chord.pitches[2] || chord.pitches[1] || chord.pitches[0];
  const upper = getChordTonesInRange(
    [preferredTone],
    bass.midi + 3,
    Math.min(lhMax, bass.midi + 8)
  );
  if (upper.length > 0) {
    return [bass, upper[0]];
  }
  const anyUpper = getChordTonesInRange(
    chord.pitches,
    bass.midi + 3,
    Math.min(lhMax, bass.midi + 8)
  );
  return anyUpper.length > 0 ? [bass, anyUpper[0]] : [bass];
}

function buildFinalPopBass(
  chord: ChordDefinition,
  prevBassMidi: number | null,
  lhBassMin: number,
  lhMax: number,
  difficulty: DifficultyLevel
): NoteData[] {
  const root = chooseBassNote(chord, prevBassMidi, lhBassMin, 47, false);
  if (difficulty === 1) {
    return [makeNote(root, 'whole')];
  }
  const fifthCandidates = chord.pitches[2]
    ? getChordTonesInRange([chord.pitches[2]], root.midi + 5, Math.min(lhMax, root.midi + 8))
    : [];
  const fifth = fifthCandidates[0];
  if (fifth) {
    return [makeChord([root, fifth], 'whole')];
  }
  return [makeNote(root, 'whole')];
}

function realizePopLhMeasure(
  hm: HarmonicMeasure,
  prevBassMidi: number | null,
  prevVoicing: NotePitch[] | null,
  texture: PopLhTexture,
  lhBassMin: number,
  lhMax: number,
  difficulty: DifficultyLevel
): { notes: NoteData[]; nextBassMidi: number; nextVoicing: NotePitch[] | null } {
  const { blueprint, events } = hm;
  const chordMin = 45;
  const maxSpan = difficulty === 1 ? 7 : 12;

  if (blueprint.isFinal) {
    const notes = buildFinalPopBass(events[0].chord, prevBassMidi, lhBassMin, lhMax, difficulty);
    const rootMidi = notes[0].pitches?.[0].midi ?? notes[0].pitch?.midi ?? prevBassMidi ?? 48;
    return { notes, nextBassMidi: rootMidi, nextVoicing: prevVoicing };
  }

  if (events.length === 2) {
    const c1 = events[0].chord;
    const c2 = events[1].chord;
    const b1 = chooseBassNote(c1, prevBassMidi, 38, 48, false);
    const b2 = chooseBassNote(c2, b1.midi, 38, 48, false);

    const v1 = voiceClosePosition(c1, prevVoicing, chordMin, lhMax, 2, false, maxSpan);
    const v2 = voiceClosePosition(c2, v1, chordMin, lhMax, 2, false, maxSpan);

    if (texture === 'balladRoll' && difficulty >= 2) {
      const t1 = buildDiatonicBalladTones(c1, prevBassMidi, lhBassMin, lhMax);
      const t2 = buildDiatonicBalladTones(c2, t1.bass.midi, lhBassMin, lhMax);
      return {
        notes: [
          makeNote(t1.bass, 'eighth'),
          makeNote(t1.mid, 'eighth'),
          makeNote(t1.color, 'eighth'),
          makeNote(t1.mid, 'eighth'),
          makeNote(t2.bass, 'eighth'),
          makeNote(t2.mid, 'eighth'),
          makeNote(t2.color, 'eighth'),
          makeNote(t2.mid, 'eighth')
        ],
        nextBassMidi: t2.bass.midi,
        nextVoicing: v2
      };
    }

    return {
      notes: [
        makeNote(b1, 'quarter'),
        makeChord(v1, 'quarter'),
        makeNote(b2, 'quarter'),
        makeChord(v2, 'quarter')
      ],
      nextBassMidi: b2.midi,
      nextVoicing: v2
    };
  }

  const chord = events[0].chord;

  if (blueprint.motivicRole === 'cadence') {
    const tones = buildDiatonicBalladTones(chord, prevBassMidi, lhBassMin, lhMax);
    if (difficulty === 1) {
      return {
        notes: [makeNote(tones.bass, 'half'), makeNote(tones.mid, 'quarter'), makeRest('quarter')],
        nextBassMidi: tones.bass.midi,
        nextVoicing: prevVoicing
      };
    }
    if (texture === 'balladRoll') {
      return {
        notes: [
          makeNote(tones.bass, 'eighth'),
          makeNote(tones.mid, 'eighth'),
          makeNote(tones.high, 'eighth'),
          makeNote(tones.color, 'eighth'),
          makeNote(tones.high, 'quarter', { articulations: ['tenuto'] }),
          makeRest('quarter')
        ],
        nextBassMidi: tones.bass.midi,
        nextVoicing: prevVoicing
      };
    }
    const v = voiceClosePosition(chord, prevVoicing, chordMin, lhMax, difficulty >= 3 ? 3 : 2, true);
    return {
      notes: [makeChord(v, 'half'), makeNote(tones.bass, 'quarter'), makeRest('quarter')],
      nextBassMidi: tones.bass.midi,
      nextVoicing: v
    };
  }

  if (texture === 'blockPulse') {
    const v = voiceClosePosition(chord, prevVoicing, chordMin, lhMax, difficulty === 1 ? 2 : 3, true, maxSpan);
    return {
      notes: [makeChord(v, 'quarter'), makeChord(v, 'quarter'), makeChord(v, 'quarter'), makeChord(v, 'quarter')],
      nextBassMidi: v[0].midi,
      nextVoicing: v
    };
  }

  if (texture === 'popGroove') {
    const v = voiceClosePosition(chord, prevVoicing, chordMin, lhMax, difficulty === 1 ? 2 : 3, true, maxSpan);
    const bass = chooseBassNote(chord, prevBassMidi, 40, 52, false);
    return {
      notes: [makeChord(v, 'dotted-quarter'), makeNote(bass, 'eighth'), makeChord(v, 'half')],
      nextBassMidi: bass.midi,
      nextVoicing: v
    };
  }

  if (texture === 'tresilloPulse') {
    const dyad = buildPopPowerDyad(chord, prevBassMidi, lhMax);
    return {
      notes: [
        makeChord(dyad, 'dotted-quarter'),
        makeChord(dyad, 'eighth', { tie: 'start' }),
        makeChord(dyad, 'quarter', { tie: 'stop' }),
        makeChord(dyad, 'quarter', { articulations: ['staccato'] })
      ],
      nextBassMidi: dyad[0].midi,
      nextVoicing: prevVoicing
    };
  }

  if (texture === 'quarterPulse') {
    const tones = buildDiatonicBalladTones(chord, prevBassMidi, lhBassMin, lhMax);
    if (difficulty === 1) {
      // A low–middle–high–middle arch fits the same pulse in one position.
      const nearby = getChordTonesInRange(chord.pitches, tones.bass.midi + 2,
        Math.min(lhMax, tones.bass.midi + 7));
      if (nearby.length >= 2) {
        return {
          notes: [tones.bass, nearby[0], nearby[1], nearby[0]].map(p => makeNote(p, 'quarter')),
          nextBassMidi: tones.bass.midi,
          nextVoicing: prevVoicing
        };
      }
    }
    return {
      notes: [
        makeNote(tones.bass, 'quarter'),
        makeNote(tones.mid, 'quarter'),
        makeNote(tones.high, 'quarter'),
        makeNote(tones.mid, 'quarter')
      ],
      nextBassMidi: tones.bass.midi,
      nextVoicing: prevVoicing
    };
  }

  const tones = buildDiatonicBalladTones(chord, prevBassMidi, lhBassMin, lhMax);
  const pattern =
    difficulty >= 3
      ? [tones.bass, tones.mid, tones.high, tones.color, tones.high, tones.mid, tones.high, tones.mid]
      : [tones.bass, tones.mid, tones.high, tones.mid, tones.bass, tones.mid, tones.high, tones.mid];

  return {
    notes: pattern.map(p => makeNote(p, 'eighth')),
    nextBassMidi: tones.bass.midi,
    nextVoicing: prevVoicing
  };
}

/**
 * Pop Ballad Bridge / Section B where LH carries a warm cello-like vocal melody (A2–E4)
 * while RH plays steady piano-ballad chord pulses strictly above LH!
 */
function realizePopLhMelodyBar(
  hm: HarmonicMeasure,
  keyKey: string,
  prevLhMelPitch: NotePitch | null,
  prevRhAccomp: NotePitch[] | null,
  difficulty: DifficultyLevel
): {
  bassNotes: NoteData[];
  trebleNotes: NoteData[];
  nextLhMelPitch: NotePitch | null;
  nextRhAccomp: NotePitch[] | null;
} {
  const { blueprint, events } = hm;
  const lhMin = 45;
  const lhMax = 64; // E4 (tenor ledger lines!)
  const ev1 = events[0];
  const ev2 = events[events.length - 1];

  const target = prevLhMelPitch ? prevLhMelPitch.midi : 56;
  const p1 = getClosestChordTone(target, ev1.chord.pitches, lhMin, lhMax);
  const dir = p1.midi > lhMax - 4 ? -1 : 1;

  let bassNotes: NoteData[];
  if (blueprint.motivicRole === 'cadence') {
    const goal = getClosestChordTone(p1.midi, ev2.chord.pitches, lhMin, lhMax);
    const app = stepScaleForEvent(goal, 1, keyKey, ev2, lhMin, lhMax);
    bassNotes = [
      makeNote(app, 'quarter', { articulations: ['tenuto'] }),
      makeNote(goal, 'half'),
      makeRest('quarter')
    ];
  } else {
    const p2 = stepScaleForEvent(p1, dir, keyKey, ev1, lhMin, lhMax);
    const p3 = getClosestChordTone(p2.midi + dir, ev2.chord.pitches, lhMin, lhMax);
    const p4 = stepScaleForEvent(p3, -dir, keyKey, ev2, lhMin, lhMax);
    bassNotes = [
      makeNote(p1, 'dotted-quarter', { articulations: ['tenuto'] }),
      makeNote(p2, 'eighth', { tie: 'start' }),
      makeNote(p2, 'quarter', { tie: 'stop' }),
      makeNote(p4, 'quarter')
    ];
  }

  const lhHighest = getMaxMidi(bassNotes);
  const rhMin = Math.max(66, lhHighest + 2);
  const rhMax = Math.min(82, rhMin + 13);
  const chordSize = difficulty >= 3 ? 3 : 2;
  const v1 = voiceClosePosition(ev1.chord, prevRhAccomp, rhMin, rhMax, chordSize, false, 9);
  const v2 = voiceClosePosition(ev2.chord, v1, rhMin, rhMax, chordSize, false, 9);

  const trebleNotes: NoteData[] =
    blueprint.motivicRole === 'cadence'
      ? [makeChord(v1, 'half'), makeChord(v2, 'quarter'), makeRest('quarter')]
      : [
          makeChord(v1, 'quarter'),
          makeChord(v1, 'quarter'),
          makeChord(v2, 'quarter'),
          makeChord(v2, 'quarter')
        ];

  return {
    bassNotes,
    trebleNotes,
    nextLhMelPitch: getLastPitch(bassNotes),
    nextRhAccomp: v2
  };
}

function realizePopContinuationRh(
  hm: HarmonicMeasure,
  keyKey: string,
  prevRhPitch: NotePitch | null,
  difficulty: DifficultyLevel,
  rhMinMidi: number,
  maxMidi: number,
  enableChorusDyads: boolean
): NoteData[] {
  const { blueprint, events } = hm;
  const ev1 = events[0];
  const ev2 = events[events.length - 1];

  const centerMidi = 69 + Math.round((blueprint.energy - 0.5) * 9);
  const startTarget = prevRhPitch ? prevRhPitch.midi + (blueprint.energy > 0.6 ? 2 : 0) : centerMidi;
  const p1 = getClosestChordTone(startTarget, ev1.chord.pitches, rhMinMidi, maxMidi);
  const variant = (hm.measureNumber + blueprint.phraseIndex) % 3;
  const wantTriad = difficulty >= 3 && enableChorusDyads && blueprint.energy >= 0.78;

  if (variant === 0 && difficulty >= 2) {
    const p2 = stepScaleForEvent(p1, 1, keyKey, ev1, rhMinMidi, maxMidi);
    const p3 = getClosestChordTone(p2.midi + 1, ev2.chord.pitches, rhMinMidi, maxMidi);
    const p4 = stepScaleForEvent(p3, -1, keyKey, ev2, rhMinMidi, maxMidi);
    const p5 = stepScaleForEvent(p4, -1, keyKey, ev2, rhMinMidi, maxMidi);

    return [
      enableChorusDyads
        ? maybeHarmonizeMelodyNote(p1, ev1.chord, 'quarter', rhMinMidi, wantTriad)
        : makeNote(p1, 'quarter'),
      makeNote(p2, 'eighth'),
      makeNote(p3, 'eighth', { tie: 'start', articulations: ['accent'] }),
      makeNote(p3, 'quarter', { tie: 'stop' }),
      makeNote(p4, 'eighth'),
      makeNote(p5, 'eighth')
    ];
  }

  if (variant === 1) {
    const p2 = p1;
    const p3 = stepPentatonic(p1, 1, keyKey, rhMinMidi, maxMidi);
    const p4 = getClosestChordTone(p3.midi, ev2.chord.pitches, rhMinMidi, maxMidi);
    const p5 = stepScaleForEvent(p4, -1, keyKey, ev2, rhMinMidi, maxMidi);

    return [
      enableChorusDyads
        ? maybeHarmonizeMelodyNote(p1, ev1.chord, 'quarter', rhMinMidi, wantTriad)
        : makeNote(p1, 'quarter'),
      makeNote(p2, 'eighth'),
      makeNote(p3, 'eighth'),
      enableChorusDyads
        ? maybeHarmonizeMelodyNote(p4, ev2.chord, 'quarter', rhMinMidi)
        : makeNote(p4, 'quarter'),
      makeNote(p5, 'quarter')
    ];
  }

  const dir = p1.midi > maxMidi - 5 ? -1 : 1;
  const p2 = stepScaleForEvent(p1, dir, keyKey, ev1, rhMinMidi, maxMidi);
  const p3 = getClosestChordTone(p2.midi + dir, ev2.chord.pitches, rhMinMidi, maxMidi);
  const p4 = stepScaleForEvent(p3, -dir, keyKey, ev2, rhMinMidi, maxMidi);

  return [
    enableChorusDyads
      ? maybeHarmonizeMelodyNote(p1, ev1.chord, 'dotted-quarter', rhMinMidi, wantTriad)
      : makeNote(p1, 'dotted-quarter'),
    makeNote(p2, 'eighth'),
    enableChorusDyads
      ? maybeHarmonizeMelodyNote(p3, ev2.chord, 'quarter', rhMinMidi)
      : makeNote(p3, 'quarter'),
    makeNote(p4, 'quarter')
  ];
}

function realizePopCadenceRh(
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
    const tonicPitch = lastEvent.chord.pitches[0];
    const goalTonic = getClosestChordTone(
      prevRhPitch ? prevRhPitch.midi : centerMidi,
      [tonicPitch],
      rhMinMidi,
      maxMidi
    );

    const buildFinalNote = (dur: NoteDuration): NoteData => {
      if (difficulty >= 2) {
        return maybeHarmonizeMelodyNote(goalTonic, lastEvent.chord, dur, rhMinMidi, difficulty >= 3);
      }
      return makeNote(goalTonic, dur);
    };

    if (difficulty >= 2 && Math.random() < 0.45) {
      const appogDir = prevRhPitch && prevRhPitch.midi < goalTonic.midi ? -1 : 1;
      const appog = stepScaleForEvent(goalTonic, appogDir, keyKey, lastEvent, rhMinMidi, maxMidi);
      if (appog.midi !== goalTonic.midi) {
        return [makeNote(appog, 'quarter', { articulations: ['tenuto'] }), buildFinalNote('dotted-half')];
      }
    }

    return [buildFinalNote('whole')];
  }

  const targetPitches =
    blueprint.cadenceType === 'authentic'
      ? [lastEvent.chord.pitches[0]]
      : lastEvent.chord.pitches.length >= 3
        ? [lastEvent.chord.pitches[1], lastEvent.chord.pitches[2]]
        : lastEvent.chord.pitches;

  const goalPitch = getClosestChordTone(
    prevRhPitch ? prevRhPitch.midi : centerMidi,
    targetPitches,
    rhMinMidi,
    maxMidi
  );

  if (events.length === 2) {
    const ev1 = events[0];
    const p1 = getClosestChordTone(goalPitch.midi + 1, ev1.chord.pitches, rhMinMidi, maxMidi);
    return [
      makeNote(p1, 'half', { articulations: ['tenuto'] }),
      difficulty >= 2
        ? maybeHarmonizeMelodyNote(goalPitch, lastEvent.chord, 'quarter', rhMinMidi)
        : makeNote(goalPitch, 'quarter'),
      makeRest('quarter')
    ];
  }

  const approachDir = prevRhPitch && prevRhPitch.midi > goalPitch.midi ? 1 : -1;
  const approachPitch = stepScaleForEvent(goalPitch, approachDir, keyKey, lastEvent, rhMinMidi, maxMidi);

  if (difficulty >= 2 && Math.random() < 0.45) {
    const actualDir = approachPitch.midi >= goalPitch.midi ? 1 : -1;
    const leadIn = stepScaleForEvent(approachPitch, actualDir, keyKey, lastEvent, rhMinMidi, maxMidi);
    return [
      makeNote(leadIn, 'eighth'),
      makeNote(approachPitch, 'eighth'),
      maybeHarmonizeMelodyNote(goalPitch, lastEvent.chord, 'half', rhMinMidi),
      makeRest('quarter')
    ];
  }

  return [makeNote(approachPitch, 'quarter'), makeNote(goalPitch, 'half'), makeRest('quarter')];
}

function realizePopMotifRh(
  cells: PopMotifCell[],
  hm: HarmonicMeasure,
  keyKey: string,
  prevRhPitch: NotePitch | null,
  phrase1OpeningMidi: number | null,
  difficulty: DifficultyLevel,
  rhMinMidi: number,
  maxMidi: number,
  enableChorusDyads: boolean
): NoteData[] {
  const { blueprint, events } = hm;
  const centerMidi = 68 + Math.round((blueprint.energy - 0.5) * 9);

  let anchorTarget = prevRhPitch ? prevRhPitch.midi : centerMidi;
  if (blueprint.sectionId === "A'" && blueprint.phrasePos === 0 && phrase1OpeningMidi !== null) {
    anchorTarget = Math.min(maxMidi - 4, phrase1OpeningMidi + (difficulty >= 3 ? 5 : 3));
  } else if (blueprint.motivicRole === 'sequence') {
    const shift = blueprint.energy >= 0.6 ? 3 : 2;
    anchorTarget =
      (prevRhPitch ? prevRhPitch.midi : centerMidi) +
      (anchorTarget > maxMidi - 6 ? -shift : shift);
  } else if (blueprint.motivicRole === 'contrast') {
    anchorTarget = Math.min(maxMidi - 4, centerMidi + 4);
  }

  let lastSounded = getClosestChordTone(anchorTarget, events[0].chord.pitches, rhMinMidi, maxMidi);
  let needsRecovery = false;
  let recoveryDir = -1;
  let beatOffset = 0;
  const notes: NoteData[] = [];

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
      const dir = lastSounded.midi > maxMidi - 5 ? -1 : (cell.delta ?? 1);
      const t1 = stepScaleForEvent(lastSounded, dir, keyKey, activeEvent, rhMinMidi, maxMidi);
      const t2 = stepScaleForEvent(t1, dir, keyKey, activeEvent, rhMinMidi, maxMidi);
      const t3 = stepScaleForEvent(t2, -dir, keyKey, activeEvent, rhMinMidi, maxMidi);
      notes.push(...makeTriplet([t1, t2, t3]));
      lastSounded = t3;
      beatOffset += 1.0;
      continue;
    }

    let nextPitch: NotePitch;
    if (cell.tieStop) {
      nextPitch = lastSounded;
    } else if (cell.tieStart) {
      const targetEvent = getActiveHarmonicEvent(events, beatOffset + durBeats);
      nextPitch = stepChordTone(
        lastSounded,
        targetEvent.chord.pitches,
        cell.delta ?? 1,
        rhMinMidi,
        maxMidi
      );
    } else if (i === 0 && !cells[0].isRest) {
      nextPitch = lastSounded;
    } else if (needsRecovery) {
      nextPitch = stepScaleForEvent(lastSounded, recoveryDir, keyKey, activeEvent, rhMinMidi, maxMidi);
      needsRecovery = false;
    } else if (cell.motion === 'repeat') {
      nextPitch = lastSounded;
    } else if (cell.motion === 'chordAnchor') {
      nextPitch = getClosestChordTone(lastSounded.midi, activeEvent.chord.pitches, rhMinMidi, maxMidi);
    } else if (cell.motion === 'chordStep') {
      nextPitch = stepChordTone(lastSounded, activeEvent.chord.pitches, cell.delta ?? 1, rhMinMidi, maxMidi);
    } else if (cell.motion === 'pentatonicStep') {
      nextPitch = stepPentatonic(lastSounded, cell.delta ?? 1, keyKey, rhMinMidi, maxMidi);
    } else {
      nextPitch = stepScaleForEvent(lastSounded, cell.delta ?? 1, keyKey, activeEvent, rhMinMidi, maxMidi);
    }

    if (!cell.tieStop && i > 0 && Math.abs(nextPitch.midi - lastSounded.midi) >= 7) {
      needsRecovery = true;
      recoveryDir = nextPitch.midi > lastSounded.midi ? -1 : 1;
    }

    const tie =
      cell.tieStart && cell.tieStop
        ? 'continue'
        : cell.tieStart
          ? 'start'
          : cell.tieStop
            ? 'stop'
            : undefined;

    if (enableChorusDyads && cell.harmonize && !tie && difficulty >= 2) {
      const wantTriad = difficulty >= 3 && i === 0 && blueprint.energy >= 0.72;
      notes.push(
        maybeHarmonizeMelodyNote(nextPitch, activeEvent.chord, cell.duration, rhMinMidi, wantTriad, {
          articulations: cell.articulations
        })
      );
    } else {
      notes.push(makeNote(nextPitch, cell.duration, { tie, articulations: cell.articulations }));
    }

    lastSounded = nextPitch;
    beatOffset += durBeats;
  }

  return notes;
}

export const popStyle: StyleRealizer = {
  id: 'pop',
  displayName: 'Modern Pop / Piano Ballad',
  shortLabel: 'Pop / Ballad',
  titlePrefix: 'Modern Piano Ballad',
  tempoText: 'Moderato con moto',
  tempoByDifficulty: { 1: 84, 2: 94, 3: 106 },
  timeSignature: { beats: 4, beatType: 4, name: '4/4' },
  pedagogicalTags: ['Syncopated Ties', 'Ballad & Groove LH', 'Chorus Voicings & Pedal'],

  getPickupQuarterBeats(_timeSignature: TimeSignature, difficulty: DifficultyLevel): number {
    if (difficulty === 1) return 0;
    return Math.random() < 0.3 ? 1.0 : 0;
  },

  realizePiece(
    harmonicMeasures: HarmonicMeasure[],
    timeSignature: TimeSignature,
    keyKey: string,
    difficulty: DifficultyLevel
  ): MeasureData[] {
    const measures: MeasureData[] = [];
    const lhBassMin = difficulty === 1 ? 40 : difficulty === 2 ? 36 : 33;
    const lhMax = difficulty === 1 ? 59 : difficulty === 2 ? 60 : 62;
    const baseRhMin = difficulty === 1 ? 60 : 58;
    const rhMaxMidi = difficulty === 1 ? 78 : difficulty === 2 ? 81 : 84;

    const eligibleMotifs = POP_MOTIFS.filter(m => m.minDifficulty <= difficulty);
    const primaryPool =
      difficulty >= 2
        ? eligibleMotifs.filter(m => m.minDifficulty >= 2)
        : eligibleMotifs;
    const motifA = pick(primaryPool.length > 0 ? primaryPool : eligibleMotifs);
    const contrastPool = eligibleMotifs.filter(m => m.id !== motifA.id);
    const motifB = contrastPool.length > 0 ? pick(contrastPool) : motifA;

    const verseLh: PopLhTexture =
      difficulty === 1
        ? pick<PopLhTexture>(['quarterPulse', 'blockPulse'])
        : pick<PopLhTexture>(['balladRoll', 'balladRoll', 'quarterPulse']);

    const chorusLh: PopLhTexture =
      difficulty === 1
        ? verseLh === 'blockPulse'
          ? 'popGroove'
          : pick<PopLhTexture>(['popGroove', 'blockPulse'])
        : pick<PopLhTexture>(['popGroove', 'tresilloPulse', 'blockPulse']);

    let prevBassMidi: number | null = null;
    let prevVoicing: NotePitch[] | null = null;
    let prevRhPitch: NotePitch | null = null;
    let prevLhMelPitch: NotePitch | null = null;
    let prevRhAccomp: NotePitch[] | null = null;
    let phrase1OpeningMidi: number | null = null;

    for (let i = 0; i < harmonicMeasures.length; i++) {
      const hm = harmonicMeasures[i];
      const { blueprint } = hm;

      if (blueprint.handRole === 'lh-melody') {
        const res = realizePopLhMelodyBar(hm, keyKey, prevLhMelPitch, prevRhAccomp, difficulty);
        prevLhMelPitch = res.nextLhMelPitch;
        prevRhAccomp = res.nextRhAccomp;
        prevRhPitch = getLastPitch(res.trebleNotes) || prevRhPitch;

        measures.push({
          measureNumber: hm.measureNumber,
          trebleNotes: res.trebleNotes,
          bassNotes: res.bassNotes,
          timeSignature: i === 0 ? timeSignature : undefined
        });
        continue;
      }

      const isShortPiece = harmonicMeasures.length === 8;
      const isChorusLift =
        blueprint.sectionId === 'B' ||
        (isShortPiece && blueprint.sectionId === "A'");

      const lhTexture: PopLhTexture = isChorusLift ? chorusLh : verseLh;
      const enableChorusDyads = difficulty >= 2 && (isChorusLift || blueprint.sectionId === "A''");

      const lhResult = realizePopLhMeasure(
        hm,
        prevBassMidi,
        prevVoicing,
        lhTexture,
        lhBassMin,
        lhMax,
        difficulty
      );
      prevBassMidi = lhResult.nextBassMidi;
      prevVoicing = lhResult.nextVoicing;

      const lhHighest = getMaxMidi(lhResult.notes);
      const dynamicRhMin = Math.max(baseRhMin, lhHighest + 2);

      const activeMotif = isChorusLift ? motifB : motifA;
      const echo = phraseEcho(activeMotif, blueprint, timeSignature);
      let trebleNotes: NoteData[];
      if (blueprint.isFinal || blueprint.motivicRole === 'cadence') {
        trebleNotes = realizePopCadenceRh(hm, keyKey, prevRhPitch, difficulty, dynamicRhMin, rhMaxMidi);
      } else if (blueprint.motivicRole === 'continuation' && !echo) {
        trebleNotes = realizePopContinuationRh(
          hm,
          keyKey,
          prevRhPitch,
          difficulty,
          dynamicRhMin,
          rhMaxMidi,
          enableChorusDyads
        );
      } else {
        trebleNotes = realizePopMotifRh(
          echo ?? developPhrase(activeMotif, blueprint, timeSignature),
          hm,
          keyKey,
          prevRhPitch,
          phrase1OpeningMidi,
          difficulty,
          dynamicRhMin,
          rhMaxMidi,
          enableChorusDyads
        );
      }

      if (i === 0) {
        phrase1OpeningMidi = getFirstPitch(trebleNotes)?.midi ?? null;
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
