import { classicalPhrases, developPhrase, phraseEcho } from './phrases';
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
import {
  DURATION_SPECS,
  getFullMeasureDuration,
  makeChord,
  makeNote,
  makeRest,
  makeTriplet
} from '../durationUtils';
import { chooseBassNote, voiceClosePosition } from '../voiceLeading';
import {
  clampPitchToRange,
  getChordTonesInRange,
  getChromaticLowerNeighbor,
  getClosestChordTone,
  getKeyInfo,
  getScaleDegreePitch,
  stepScaleForEvent
} from '../pitchUtils';

type ClassicalLhTexture = 'alberti' | 'brokenWave' | 'viennese' | 'quarterBroken';

interface ClassicalMotifCell {
  duration: NoteDuration;
  isRest?: boolean;
  isTripletBeat?: boolean; // Expands to a 3-note eighth-triplet covering 1 quarter beat
  motion: 'chordAnchor' | 'chordStep' | 'scaleStep' | 'neighbor' | 'chromaticApproach';
  delta?: number;
  articulations?: ArticulationType[];
  harmonize?: boolean;
}

interface ClassicalMotif {
  id: string;
  meter: '4/4' | '3/4' | '2/4';
  minDifficulty: DifficultyLevel;
  cells: ClassicalMotifCell[];
  answer?: ClassicalMotifCell[];
}

// Curated Classical Sonatina (Clementi / Kuhlau / Mozart / Haydn) motifs across 4/4, 3/4, and 2/4
const CLASSICAL_MOTIFS: ClassicalMotif[] = [
  ...classicalPhrases,
  // --- 4/4 Motifs ---
  {
    id: 'cantabile-arch',
    meter: '4/4',
    minDifficulty: 1,
    cells: [
      { duration: 'quarter', motion: 'chordAnchor', harmonize: true },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 },
      { duration: 'quarter', motion: 'chordStep', delta: 1 },
      { duration: 'quarter', motion: 'scaleStep', delta: -1 }
    ]
  },
  {
    id: 'triadic-fanfare',
    meter: '4/4',
    minDifficulty: 1,
    cells: [
      { duration: 'quarter', motion: 'chordAnchor', articulations: ['staccato'] },
      { duration: 'quarter', motion: 'chordStep', delta: 1, articulations: ['staccato'] },
      { duration: 'quarter', motion: 'chordStep', delta: 1 },
      { duration: 'quarter', motion: 'scaleStep', delta: -1 }
    ]
  },
  {
    id: 'dotted-lyric',
    meter: '4/4',
    minDifficulty: 1,
    cells: [
      { duration: 'dotted-quarter', motion: 'chordAnchor', harmonize: true },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 },
      { duration: 'quarter', motion: 'scaleStep', delta: -1 },
      { duration: 'quarter', motion: 'scaleStep', delta: -1, articulations: ['staccato'] }
    ]
  },
  {
    id: 'descending-arpeggio',
    meter: '4/4',
    minDifficulty: 1,
    cells: [
      { duration: 'half', motion: 'chordAnchor', harmonize: true },
      { duration: 'quarter', motion: 'chordStep', delta: -1, articulations: ['staccato'] },
      { duration: 'quarter', motion: 'chordStep', delta: -1, articulations: ['staccato'] }
    ]
  },
  {
    id: 'conversational-breath',
    meter: '4/4',
    minDifficulty: 2,
    cells: [
      { duration: 'quarter', motion: 'chordAnchor', articulations: ['staccato'] },
      { duration: 'quarter', isRest: true, motion: 'chordAnchor' },
      { duration: 'eighth', motion: 'chordStep', delta: 1 },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 },
      { duration: 'quarter', motion: 'scaleStep', delta: -1 }
    ]
  },
  {
    id: 'classical-turn',
    meter: '4/4',
    minDifficulty: 2,
    cells: [
      { duration: 'quarter', motion: 'chordAnchor', harmonize: true },
      { duration: 'sixteenth', motion: 'scaleStep', delta: 1 },
      { duration: 'sixteenth', motion: 'scaleStep', delta: -1 },
      { duration: 'sixteenth', motion: 'scaleStep', delta: -1 },
      { duration: 'sixteenth', motion: 'scaleStep', delta: 1 },
      { duration: 'quarter', motion: 'chordStep', delta: 1 },
      { duration: 'quarter', motion: 'scaleStep', delta: -1 }
    ]
  },
  {
    id: 'mozart-triplet-grace',
    meter: '4/4',
    minDifficulty: 2,
    cells: [
      { duration: 'quarter', motion: 'chordAnchor', harmonize: true },
      { duration: 'quarter', isTripletBeat: true, motion: 'scaleStep', delta: 1 },
      { duration: 'quarter', motion: 'chordStep', delta: 1, articulations: ['tenuto'] },
      { duration: 'quarter', motion: 'scaleStep', delta: -1 }
    ]
  },
  {
    id: 'sonatina-flourish',
    meter: '4/4',
    minDifficulty: 3,
    cells: [
      { duration: 'quarter', motion: 'chordAnchor', harmonize: true, articulations: ['staccato'] },
      { duration: 'quarter', motion: 'chordStep', delta: 1, articulations: ['staccato'] },
      { duration: 'sixteenth', motion: 'scaleStep', delta: 1 },
      { duration: 'sixteenth', motion: 'scaleStep', delta: 1 },
      { duration: 'sixteenth', motion: 'scaleStep', delta: -1 },
      { duration: 'sixteenth', motion: 'scaleStep', delta: -1 },
      { duration: 'quarter', motion: 'scaleStep', delta: -1 }
    ]
  },
  {
    id: 'chromatic-turn-44',
    meter: '4/4',
    minDifficulty: 3,
    cells: [
      { duration: 'quarter', motion: 'chordAnchor', harmonize: true },
      { duration: 'eighth', motion: 'chromaticApproach' },
      { duration: 'eighth', motion: 'chordAnchor' },
      { duration: 'quarter', isTripletBeat: true, motion: 'scaleStep', delta: 1 },
      { duration: 'quarter', motion: 'scaleStep', delta: -1, articulations: ['staccato'] }
    ]
  },

  // --- 3/4 Classical Minuet / Sonatina Motifs ---
  {
    id: 'minuet-classic',
    meter: '3/4',
    minDifficulty: 1,
    cells: [
      { duration: 'quarter', motion: 'chordAnchor', harmonize: true },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 },
      { duration: 'quarter', motion: 'chordStep', delta: -1 }
    ]
  },
  {
    id: 'minuet-dotted',
    meter: '3/4',
    minDifficulty: 1,
    cells: [
      { duration: 'dotted-quarter', motion: 'chordAnchor', harmonize: true },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 },
      { duration: 'quarter', motion: 'scaleStep', delta: -1, articulations: ['staccato'] }
    ]
  },
  {
    id: 'minuet-triplet',
    meter: '3/4',
    minDifficulty: 2,
    cells: [
      { duration: 'quarter', motion: 'chordAnchor', harmonize: true },
      { duration: 'quarter', isTripletBeat: true, motion: 'scaleStep', delta: 1 },
      { duration: 'quarter', motion: 'scaleStep', delta: -1 }
    ]
  },
  {
    id: 'minuet-turn-34',
    meter: '3/4',
    minDifficulty: 3,
    cells: [
      { duration: 'quarter', motion: 'chordAnchor', harmonize: true },
      { duration: 'sixteenth', motion: 'scaleStep', delta: 1 },
      { duration: 'sixteenth', motion: 'scaleStep', delta: -1 },
      { duration: 'sixteenth', motion: 'scaleStep', delta: -1 },
      { duration: 'sixteenth', motion: 'scaleStep', delta: 1 },
      { duration: 'quarter', motion: 'chordStep', delta: 1 }
    ]
  },

  // --- 2/4 Classical Allegretto Motifs ---
  {
    id: 'allegretto-crisp',
    meter: '2/4',
    minDifficulty: 1,
    cells: [
      { duration: 'eighth', motion: 'chordAnchor' },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 },
      { duration: 'quarter', motion: 'chordStep', delta: 1, articulations: ['staccato'] }
    ]
  },
  {
    id: 'allegretto-sigh',
    meter: '2/4',
    minDifficulty: 1,
    cells: [
      { duration: 'quarter', motion: 'chordAnchor', harmonize: true },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 }
    ]
  },
  {
    id: 'allegretto-dotted',
    meter: '2/4',
    minDifficulty: 2,
    cells: [
      { duration: 'dotted-eighth', motion: 'chordAnchor' },
      { duration: 'sixteenth', motion: 'scaleStep', delta: 1 },
      { duration: 'eighth', motion: 'chordStep', delta: 1 },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 }
    ]
  },
  {
    id: 'allegretto-triplet',
    meter: '2/4',
    minDifficulty: 2,
    cells: [
      { duration: 'quarter', isTripletBeat: true, motion: 'scaleStep', delta: 1 },
      { duration: 'quarter', motion: 'chordStep', delta: -1, harmonize: true }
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

function maybeHarmonizeClassicalRh(
  topPitch: NotePitch,
  chord: ChordDefinition,
  duration: NoteDuration,
  rhMinMidi: number,
  difficulty: DifficultyLevel,
  preferTriad: boolean = false,
  opts?: { articulations?: ArticulationType[] }
): NoteData {
  if (difficulty < 3) return makeNote(topPitch, duration, opts);

  const below = getChordTonesInRange(
    chord.pitches,
    Math.max(rhMinMidi, topPitch.midi - 9),
    topPitch.midi - 3
  );
  if (below.length === 0) return makeNote(topPitch, duration, opts);

  if (preferTriad && below.length >= 2) {
    const low = below[below.length - 2];
    const mid = below[below.length - 1];
    if (topPitch.midi - low.midi <= 9) {
      return makeChord([low, mid, topPitch], duration, opts);
    }
  }
  return makeChord([below[below.length - 1], topPitch], duration, opts);
}

function buildFinalBassMeasure(
  chord: ChordDefinition,
  prevLhVoicing: NotePitch[] | null,
  timeSignature: TimeSignature,
  lhMin: number,
  lhMax: number,
  difficulty: DifficultyLevel
): NoteData[] {
  const fullDur = getFullMeasureDuration(timeSignature);
  const root = chooseBassNote(chord, prevLhVoicing?.[0].midi ?? null, lhMin, Math.min(52, lhMax - 7), false);
  if (difficulty === 1) {
    return [makeNote(root, fullDur)];
  }

  const fifthCandidates = chord.pitches[2]
    ? getChordTonesInRange([chord.pitches[2]], root.midi + 5, Math.min(lhMax, root.midi + 7))
    : [];
  const thirdCandidates = chord.pitches[1]
    ? getChordTonesInRange([chord.pitches[1]], root.midi + 3, Math.min(lhMax, root.midi + 5))
    : [];

  if (difficulty === 2) {
    const upper = fifthCandidates[0] || thirdCandidates[0];
    return upper ? [makeChord([root, upper], fullDur)] : [makeNote(root, fullDur)];
  }

  if (thirdCandidates[0] && fifthCandidates[0] && root.midi >= 43) {
    return [makeChord([root, thirdCandidates[0], fifthCandidates[0]], fullDur)];
  }
  const upper = fifthCandidates[0] || thirdCandidates[0];
  return upper ? [makeChord([root, upper], fullDur)] : [makeNote(root, fullDur)];
}

function realizeClassicalLhMeasure(
  hm: HarmonicMeasure,
  prevLhVoicing: NotePitch[] | null,
  texture: ClassicalLhTexture,
  timeSignature: TimeSignature,
  lhMin: number,
  lhMax: number,
  difficulty: DifficultyLevel
): { notes: NoteData[]; nextVoicing: NotePitch[] | null } {
  const { blueprint, events } = hm;
  const respectInversion = difficulty >= 2;
  const voiceMin = Math.max(43, lhMin);

  if (blueprint.isFinal) {
    return {
      notes: buildFinalBassMeasure(events[0].chord, prevLhVoicing, timeSignature, lhMin, lhMax, difficulty),
      nextVoicing: prevLhVoicing
    };
  }

  // --- 3/4 Meter LH Accompaniment ---
  if (timeSignature.name === '3/4') {
    if (blueprint.motivicRole === 'cadence') {
      const v = voiceClosePosition(events[0].chord, prevLhVoicing, voiceMin, lhMax, 3, respectInversion);
      const [low, mid, high] = [v[0], v[1] || v[0], v[2] || v[1] || v[0]];
      return {
        notes: [
          makeChord(difficulty === 1 ? [low, mid] : [low, mid, high], 'half'),
          makeRest('quarter')
        ],
        nextVoicing: v
      };
    }
    if (events.length === 2) {
      const v1 = voiceClosePosition(events[0].chord, prevLhVoicing, voiceMin, lhMax, 3, true);
      const v2 = voiceClosePosition(events[1].chord, v1, voiceMin, lhMax, 3, true);
      return {
        notes: [
          makeNote(v1[0], 'quarter'),
          makeChord(v1.slice(1), 'quarter', { articulations: ['staccato'] }),
          makeChord(v2, 'quarter', { articulations: ['staccato'] })
        ],
        nextVoicing: v2
      };
    }
    const v = voiceClosePosition(events[0].chord, prevLhVoicing, voiceMin, lhMax, 3, respectInversion);
    const [low, mid, high] = [v[0], v[1] || v[0], v[2] || v[1] || v[0]];
    if (texture === 'viennese' || texture === 'quarterBroken') {
      return {
        notes: [
          makeNote(low, 'quarter'),
          makeChord([mid, high], 'quarter', { articulations: ['staccato'] }),
          makeChord([mid, high], 'quarter', { articulations: ['staccato'] })
        ],
        nextVoicing: v
      };
    }
    // 3/4 Alberti / broken-chord eighth accompaniment (6 eighths)
    return {
      notes: [low, high, mid, high, mid, high].map(p => makeNote(p, 'eighth')),
      nextVoicing: v
    };
  }

  // --- 2/4 Meter LH Accompaniment ---
  if (timeSignature.name === '2/4') {
    const v = voiceClosePosition(events[0].chord, prevLhVoicing, voiceMin, lhMax, 3, respectInversion);
    const [low, mid, high] = [v[0], v[1] || v[0], v[2] || v[1] || v[0]];
    if (blueprint.motivicRole === 'cadence') {
      return {
        notes: [makeChord(difficulty === 1 ? [low, mid] : v, 'quarter'), makeRest('quarter')],
        nextVoicing: v
      };
    }
    if (events.length === 2) {
      const v1 = voiceClosePosition(events[0].chord, prevLhVoicing, voiceMin, lhMax, 3, true);
      const v2 = voiceClosePosition(events[1].chord, v1, voiceMin, lhMax, 3, true);
      return {
        notes: [
          makeNote(v1[0], 'eighth'),
          makeChord(v1.slice(1), 'eighth', { articulations: ['staccato'] }),
          makeNote(v2[0], 'eighth'),
          makeChord(v2.slice(1), 'eighth', { articulations: ['staccato'] })
        ],
        nextVoicing: v2
      };
    }
    if (texture === 'viennese' || texture === 'quarterBroken') {
      return {
        notes: [
          makeNote(low, 'quarter'),
          makeChord([mid, high], 'quarter', { articulations: ['staccato'] })
        ],
        nextVoicing: v
      };
    }
    return {
      notes: [low, high, mid, high].map(p => makeNote(p, 'eighth')),
      nextVoicing: v
    };
  }

  // --- 4/4 Meter LH Accompaniment ---
  if (blueprint.motivicRole === 'cadence') {
    const v = voiceClosePosition(events[0].chord, prevLhVoicing, voiceMin, lhMax, 3, respectInversion);
    const [low, mid, high] = [v[0], v[1] || v[0], v[2] || v[1] || v[0]];

    if (difficulty === 1) {
      return {
        notes: [makeChord([low, mid], 'half'), makeNote(low, 'quarter'), makeRest('quarter')],
        nextVoicing: v
      };
    }

    if (blueprint.phraseIndex % 2 === 0) {
      return {
        notes: [
          makeNote(low, 'eighth'),
          makeNote(high, 'eighth'),
          makeNote(mid, 'eighth'),
          makeNote(high, 'eighth'),
          makeChord([low, mid, high], 'quarter', { articulations: ['staccato'] }),
          makeRest('quarter')
        ],
        nextVoicing: v
      };
    }

    return {
      notes: [
        makeChord([low, mid, high], 'half'),
        makeNote(low, 'quarter', { articulations: ['staccato'] }),
        makeRest('quarter')
      ],
      nextVoicing: v
    };
  }

  if (events.length === 2) {
    const v1 = voiceClosePosition(events[0].chord, prevLhVoicing, voiceMin, lhMax, 3, true);
    const v2 = voiceClosePosition(events[1].chord, v1, voiceMin, lhMax, 3, true);
    const [l1, m1, h1] = [v1[0], v1[1] || v1[0], v1[2] || v1[1] || v1[0]];
    const [l2, m2, h2] = [v2[0], v2[1] || v2[0], v2[2] || v2[1] || v2[0]];

    if (texture === 'viennese') {
      return {
        notes: [
          makeNote(l1, 'quarter'),
          makeChord([m1, h1], 'quarter', { articulations: ['staccato'] }),
          makeNote(l2, 'quarter'),
          makeChord([m2, h2], 'quarter', { articulations: ['staccato'] })
        ],
        nextVoicing: v2
      };
    }

    return {
      notes: [l1, h1, m1, h1, l2, h2, m2, h2].map(p => makeNote(p, 'eighth')),
      nextVoicing: v2
    };
  }

  const v = voiceClosePosition(events[0].chord, prevLhVoicing, voiceMin, lhMax, 3, respectInversion);
  const [low, mid, high] = [v[0], v[1] || v[0], v[2] || v[1] || v[0]];

  if (texture === 'quarterBroken') {
    return {
      notes: [low, high, mid, high].map(p => makeNote(p, 'quarter')),
      nextVoicing: v
    };
  }

  if (texture === 'viennese') {
    const dyad = [mid, high];
    return {
      notes: [
        makeNote(low, 'quarter'),
        makeChord(dyad, 'quarter', { articulations: ['staccato'] }),
        makeNote(low, 'quarter'),
        makeChord(dyad, 'quarter', { articulations: ['staccato'] })
      ],
      nextVoicing: v
    };
  }

  if (texture === 'brokenWave') {
    return {
      notes: [low, mid, high, mid, low, mid, high, mid].map(p => makeNote(p, 'eighth')),
      nextVoicing: v
    };
  }

  return {
    notes: [low, high, mid, high, low, high, mid, high].map(p => makeNote(p, 'eighth')),
    nextVoicing: v
  };
}

/**
 * Realizes a Section-B measure where the Left Hand sings a cantabile Classical melody
 * in the tenor/baritone register (C3–E4) while the Right Hand plays light accompaniment strictly above it.
 */
function realizeClassicalLhMelodyBar(
  hm: HarmonicMeasure,
  timeSignature: TimeSignature,
  keyKey: string,
  prevLhMelodyPitch: NotePitch | null,
  prevRhAccomp: NotePitch[] | null,
  difficulty: DifficultyLevel
): {
  bassNotes: NoteData[];
  trebleNotes: NoteData[];
  nextLhMelodyPitch: NotePitch | null;
  nextRhAccomp: NotePitch[] | null;
} {
  const { blueprint, events } = hm;
  const lhMelMin = 46; // Bb2
  const lhMelMax = 64; // E4 (genuine upper bass-clef ledger lines!)
  const ev1 = events[0];
  const ev2 = events[events.length - 1];

  const targetStart = prevLhMelodyPitch ? prevLhMelodyPitch.midi : 57; // A3 warm tenor center
  const p1 = getClosestChordTone(targetStart, ev1.chord.pitches, lhMelMin, lhMelMax);
  const dir = p1.midi > lhMelMax - 4 ? -1 : 1;

  let bassNotes: NoteData[];
  if (timeSignature.name === '3/4') {
    if (blueprint.motivicRole === 'cadence') {
      const goal = getClosestChordTone(p1.midi, [ev2.chord.pitches[0], ev2.chord.pitches[1] || ev2.chord.pitches[0]], lhMelMin, lhMelMax);
      const app = stepScaleForEvent(goal, 1, keyKey, ev2, lhMelMin, lhMelMax);
      bassNotes = [makeNote(app, 'quarter', { articulations: ['tenuto'] }), makeNote(goal, 'half')];
    } else {
      const p2 = stepScaleForEvent(p1, dir, keyKey, ev1, lhMelMin, lhMelMax);
      const p3 = getClosestChordTone(p2.midi + dir, ev2.chord.pitches, lhMelMin, lhMelMax);
      bassNotes = [makeNote(p1, 'dotted-quarter'), makeNote(p2, 'eighth'), makeNote(p3, 'quarter')];
    }
  } else if (timeSignature.name === '2/4') {
    const p2 = stepScaleForEvent(p1, dir, keyKey, ev1, lhMelMin, lhMelMax);
    const p3 = getClosestChordTone(p2.midi, ev2.chord.pitches, lhMelMin, lhMelMax);
    bassNotes =
      blueprint.motivicRole === 'cadence'
        ? [makeNote(p1, 'quarter'), makeNote(p3, 'quarter')]
        : [makeNote(p1, 'eighth'), makeNote(p2, 'eighth'), makeNote(p3, 'quarter')];
  } else {
    // 4/4 lyrical tenor/baritone phrase
    if (blueprint.motivicRole === 'cadence') {
      const goal = getClosestChordTone(p1.midi, ev2.chord.pitches, lhMelMin, lhMelMax);
      const app = stepScaleForEvent(goal, 1, keyKey, ev2, lhMelMin, lhMelMax);
      bassNotes = [
        makeNote(app, 'quarter', { articulations: ['tenuto'] }),
        makeNote(goal, 'half'),
        makeRest('quarter')
      ];
    } else {
      const p2 = stepScaleForEvent(p1, dir, keyKey, ev1, lhMelMin, lhMelMax);
      const p3 = stepScaleForEvent(p2, dir, keyKey, ev1, lhMelMin, lhMelMax);
      const p4 = getClosestChordTone(p3.midi - dir, ev2.chord.pitches, lhMelMin, lhMelMax);
      const p5 = stepScaleForEvent(p4, -dir, keyKey, ev2, lhMelMin, lhMelMax);
      bassNotes = [
        makeNote(p1, 'quarter', { articulations: ['tenuto'] }),
        makeNote(p2, 'eighth'),
        makeNote(p3, 'eighth'),
        makeNote(p4, 'quarter'),
        makeNote(p5, 'quarter')
      ];
    }
  }

  // Right Hand light accompaniment strictly above LH melody (zero collision!)
  const lhHighest = getMaxMidi(bassNotes);
  const rhAccompMin = Math.max(66, lhHighest + 2);
  const rhAccompMax = Math.min(82, rhAccompMin + 13);
  const chordSize = difficulty >= 3 ? 3 : 2;
  const v1 = voiceClosePosition(ev1.chord, prevRhAccomp, rhAccompMin, rhAccompMax, chordSize, false, 9);
  const v2 = voiceClosePosition(ev2.chord, v1, rhAccompMin, rhAccompMax, chordSize, false, 9);

  let trebleNotes: NoteData[];
  if (timeSignature.name === '3/4') {
    trebleNotes =
      blueprint.motivicRole === 'cadence'
        ? [makeRest('quarter'), makeChord(v2, 'quarter', { articulations: ['staccato'] }), makeRest('quarter')]
        : [
            makeRest('quarter'),
            makeChord(v1, 'quarter', { articulations: ['staccato'] }),
            makeChord(v2, 'quarter', { articulations: ['staccato'] })
          ];
  } else if (timeSignature.name === '2/4') {
    trebleNotes = [
      makeRest('eighth'),
      makeChord(v1, 'eighth', { articulations: ['staccato'] }),
      makeRest('eighth'),
      makeChord(v2, 'eighth', { articulations: ['staccato'] })
    ];
  } else {
    // 4/4 delicate RH offbeat chords or broken wave
    if (blueprint.motivicRole === 'cadence') {
      trebleNotes = [
        makeRest('quarter'),
        makeChord(v1, 'quarter', { articulations: ['staccato'] }),
        makeChord(v2, 'quarter', { articulations: ['staccato'] }),
        makeRest('quarter')
      ];
    } else {
      trebleNotes = [
        makeRest('quarter'),
        makeChord(v1, 'quarter', { articulations: ['staccato'] }),
        makeRest('quarter'),
        makeChord(v2, 'quarter', { articulations: ['staccato'] })
      ];
    }
  }

  return {
    bassNotes,
    trebleNotes,
    nextLhMelodyPitch: getLastPitch(bassNotes),
    nextRhAccomp: v2
  };
}

function realizeClassicalContinuationRh(
  hm: HarmonicMeasure,
  timeSignature: TimeSignature,
  keyKey: string,
  prevRhPitch: NotePitch | null,
  difficulty: DifficultyLevel,
  rhMinMidi: number,
  maxMidi: number
): NoteData[] {
  const { blueprint, events } = hm;
  const centerMidi = 69 + Math.round((blueprint.energy - 0.5) * 9);
  const startTarget = prevRhPitch ? prevRhPitch.midi + (blueprint.energy > 0.65 ? 2 : 0) : centerMidi;
  const ev1 = events[0];
  const ev2 = events[events.length - 1];
  const curr = getClosestChordTone(startTarget, ev1.chord.pitches, rhMinMidi, maxMidi);
  const dir = curr.midi > maxMidi - 5 ? -1 : 1;

  if (timeSignature.name === '3/4') {
    if (difficulty >= 2 && hm.measureNumber % 2 === 1) {
      const t2 = stepScaleForEvent(curr, dir, keyKey, ev1, rhMinMidi, maxMidi);
      const t3 = stepScaleForEvent(t2, dir, keyKey, ev1, rhMinMidi, maxMidi);
      const b2 = getClosestChordTone(t3.midi, ev1.chord.pitches, rhMinMidi, maxMidi);
      const b3 = getClosestChordTone(b2.midi - dir, ev2.chord.pitches, rhMinMidi, maxMidi);
      return [
        ...makeTriplet([curr, t2, t3]),
        makeNote(b2, 'quarter'),
        makeNote(b3, 'quarter', { articulations: ['staccato'] })
      ];
    }
    const p2 = stepScaleForEvent(curr, dir, keyKey, ev1, rhMinMidi, maxMidi);
    const p3 = stepScaleForEvent(p2, dir, keyKey, ev1, rhMinMidi, maxMidi);
    const p4 = stepScaleForEvent(p3, -dir, keyKey, ev1, rhMinMidi, maxMidi);
    const p5 = getClosestChordTone(p4.midi - dir, ev2.chord.pitches, rhMinMidi, maxMidi);
    return [
      makeNote(curr, 'eighth'),
      makeNote(p2, 'eighth'),
      makeNote(p3, 'eighth'),
      makeNote(p4, 'eighth'),
      makeNote(p5, 'quarter')
    ];
  }

  if (timeSignature.name === '2/4') {
    const p2 = stepScaleForEvent(curr, dir, keyKey, ev1, rhMinMidi, maxMidi);
    const p3 = stepScaleForEvent(p2, dir, keyKey, ev2, rhMinMidi, maxMidi);
    const p4 = stepScaleForEvent(p3, -dir, keyKey, ev2, rhMinMidi, maxMidi);
    return [
      makeNote(curr, 'eighth'),
      makeNote(p2, 'eighth'),
      makeNote(p3, 'eighth'),
      makeNote(p4, 'eighth')
    ];
  }

  // 4/4 Continuation variants
  const variant = (hm.measureNumber + blueprint.phraseIndex) % 3;

  if (variant === 0) {
    if (difficulty === 1) {
      const n2 = stepScaleForEvent(curr, dir, keyKey, ev1, rhMinMidi, maxMidi);
      const n3 = stepScaleForEvent(n2, dir, keyKey, ev1, rhMinMidi, maxMidi);
      const n4 = getClosestChordTone(n3.midi + dir * 2, ev2.chord.pitches, rhMinMidi, maxMidi);
      const n5 = stepScaleForEvent(n4, -dir, keyKey, ev2, rhMinMidi, maxMidi);
      return [
        makeNote(curr, 'quarter'),
        makeNote(n2, 'eighth'),
        makeNote(n3, 'eighth'),
        makeNote(n4, 'quarter'),
        makeNote(n5, 'quarter')
      ];
    }

    if (blueprint.energy >= 0.8) {
      const notes: NoteData[] = [makeNote(curr, 'eighth')];
      let p = curr;
      for (let step = 1; step < 8; step++) {
        const ev = getActiveHarmonicEvent(events, step * 0.5);
        const stepDir = step < 5 ? dir : -dir;
        p = stepScaleForEvent(p, stepDir, keyKey, ev, rhMinMidi, maxMidi);
        notes.push(makeNote(p, 'eighth'));
      }
      return notes;
    }

    const n2 = stepScaleForEvent(curr, dir, keyKey, ev1, rhMinMidi, maxMidi);
    const n3 = stepScaleForEvent(n2, dir, keyKey, ev1, rhMinMidi, maxMidi);
    const n4 = stepScaleForEvent(n3, dir, keyKey, ev1, rhMinMidi, maxMidi);
    const n5 = getClosestChordTone(n4.midi - dir, ev2.chord.pitches, rhMinMidi, maxMidi);
    const n6 = stepScaleForEvent(n5, -dir, keyKey, ev2, rhMinMidi, maxMidi);
    return [
      makeNote(curr, 'eighth'),
      makeNote(n2, 'eighth'),
      makeNote(n3, 'eighth'),
      makeNote(n4, 'eighth'),
      makeNote(n5, 'quarter'),
      makeNote(n6, 'quarter', { articulations: ['staccato'] })
    ];
  }

  if (variant === 1) {
    // Triplet flourish at L2-3 or sequential fragmentation
    if (difficulty >= 2 && Math.random() < 0.5) {
      const t2 = stepScaleForEvent(curr, dir, keyKey, ev1, rhMinMidi, maxMidi);
      const t3 = stepScaleForEvent(t2, dir, keyKey, ev1, rhMinMidi, maxMidi);
      const b2 = stepScaleForEvent(t3, -dir, keyKey, ev1, rhMinMidi, maxMidi);
      const b3 = getClosestChordTone(b2.midi + dir * 2, ev2.chord.pitches, rhMinMidi, maxMidi);
      const b4 = stepScaleForEvent(b3, -dir, keyKey, ev2, rhMinMidi, maxMidi);
      return [
        ...makeTriplet([curr, t2, t3]),
        makeNote(b2, 'quarter', { articulations: ['staccato'] }),
        makeNote(b3, 'quarter'),
        makeNote(b4, 'quarter', { articulations: ['staccato'] })
      ];
    }

    const seqDir = curr.midi > maxMidi - 6 ? -1 : 1;
    const a2 = stepScaleForEvent(curr, 1, keyKey, ev1, rhMinMidi, maxMidi);
    const a3 = stepScaleForEvent(curr, -1, keyKey, ev1, rhMinMidi, maxMidi);
    const b1 = getClosestChordTone(curr.midi + seqDir * 2, ev2.chord.pitches, rhMinMidi, maxMidi);
    const b2 = stepScaleForEvent(b1, 1, keyKey, ev2, rhMinMidi, maxMidi);
    const b3 = stepScaleForEvent(b1, -1, keyKey, ev2, rhMinMidi, maxMidi);

    return [
      makeNote(curr, 'eighth'),
      makeNote(a2, 'eighth'),
      makeNote(a3, 'quarter', { articulations: ['staccato'] }),
      makeNote(b1, 'eighth'),
      makeNote(b2, 'eighth'),
      makeNote(b3, 'quarter', { articulations: ['staccato'] })
    ];
  }

  const p2 = stepChordTone(curr, ev1.chord.pitches, 1, rhMinMidi, maxMidi);
  const p3 = stepChordTone(p2, ev1.chord.pitches, 1, rhMinMidi, maxMidi);
  const p4 = getClosestChordTone(p3.midi - 2, ev2.chord.pitches, rhMinMidi, maxMidi);
  const p5 = stepScaleForEvent(p4, -1, keyKey, ev2, rhMinMidi, maxMidi);

  return [
    makeNote(curr, 'quarter', { articulations: ['staccato'] }),
    makeNote(p2, 'eighth'),
    makeNote(p3, 'eighth'),
    makeNote(p4, 'quarter'),
    makeNote(p5, 'quarter')
  ];
}

function realizeClassicalCadenceRh(
  hm: HarmonicMeasure,
  timeSignature: TimeSignature,
  keyKey: string,
  prevRhPitch: NotePitch | null,
  difficulty: DifficultyLevel,
  rhMinMidi: number,
  maxMidi: number
): NoteData[] {
  const { blueprint, events } = hm;
  const lastEvent = events[events.length - 1];
  const centerMidi = 68 + Math.round((blueprint.energy - 0.5) * 6);
  const fullDur = getFullMeasureDuration(timeSignature);

  // Final authentic cadence
  if (blueprint.isFinal) {
    const tonicBase = getScaleDegreePitch(keyKey, 1, 5, 'natural');
    const goalTonic = prevRhPitch
      ? getClosestChordTone(prevRhPitch.midi, [events[0].chord.pitches[0]], rhMinMidi, maxMidi)
      : clampPitchToRange(tonicBase, rhMinMidi, maxMidi);

    const buildFinalNote = (dur: NoteDuration): NoteData =>
      maybeHarmonizeClassicalRh(goalTonic, events[0].chord, dur, rhMinMidi, difficulty, true);

    if (difficulty >= 2 && timeSignature.name !== '2/4' && Math.random() < 0.5) {
      const appogDir = prevRhPitch && prevRhPitch.midi < goalTonic.midi ? -1 : 1;
      const appog = stepScaleForEvent(goalTonic, appogDir, keyKey, events[0], rhMinMidi, maxMidi);
      if (appog.midi !== goalTonic.midi) {
        return [
          makeNote(appog, 'quarter', { articulations: ['tenuto'] }),
          buildFinalNote(timeSignature.name === '3/4' ? 'half' : 'dotted-half')
        ];
      }
    }

    return [buildFinalNote(fullDur)];
  }

  // Internal cadence (HC or internal AC)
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
  const approachDir = prevRhPitch && prevRhPitch.midi > goalPitch.midi ? 1 : -1;
  const approachPitch = stepScaleForEvent(goalPitch, approachDir, keyKey, lastEvent, rhMinMidi, maxMidi);

  if (timeSignature.name === '2/4') {
    return [makeNote(goalPitch, 'quarter', { articulations: ['staccato'] }), makeRest('quarter')];
  }

  if (timeSignature.name === '3/4') {
    if (difficulty >= 2 && Math.random() < 0.45) {
      return [
        makeNote(approachPitch, 'quarter', { articulations: ['tenuto'] }),
        makeNote(goalPitch, 'quarter', { articulations: ['staccato'] }),
        makeRest('quarter')
      ];
    }
    return [makeNote(goalPitch, 'half'), makeRest('quarter')];
  }

  // 4/4 internal cadence — vary between classic breath rest and flowing pickup lead-in into next phrase!
  if (difficulty >= 2 && Math.random() < 0.3) {
    const leadIn = stepScaleForEvent(goalPitch, 1, keyKey, lastEvent, rhMinMidi, maxMidi);
    return [
      makeNote(approachPitch, 'quarter', { articulations: ['tenuto'] }),
      makeNote(goalPitch, 'half'),
      makeNote(leadIn, 'quarter')
    ];
  }

  if (difficulty >= 2 && Math.random() < 0.4) {
    const prepPitch = stepScaleForEvent(approachPitch, approachDir, keyKey, lastEvent, rhMinMidi, maxMidi);
    return [
      makeNote(prepPitch, 'quarter'),
      makeNote(approachPitch, 'quarter', { articulations: ['tenuto'] }),
      makeNote(goalPitch, 'quarter', { articulations: ['staccato'] }),
      makeRest('quarter')
    ];
  }

  return [
    makeNote(approachPitch, 'quarter', { articulations: ['tenuto'] }),
    makeNote(goalPitch, 'half'),
    makeRest('quarter')
  ];
}

function realizeClassicalMotifRh(
  cells: ClassicalMotifCell[],
  hm: HarmonicMeasure,
  keyKey: string,
  prevRhPitch: NotePitch | null,
  phrase1OpeningMidi: number | null,
  difficulty: DifficultyLevel,
  rhMinMidi: number,
  maxMidi: number,
  registerLiftSemitones: number
): NoteData[] {
  const { blueprint, events } = hm;
  const centerMidi = 68 + Math.round((blueprint.energy - 0.5) * 9) + registerLiftSemitones;

  let anchorTarget = prevRhPitch ? prevRhPitch.midi : centerMidi;
  if (blueprint.sectionId === "A'" && blueprint.phrasePos === 0 && phrase1OpeningMidi !== null) {
    // True Parallel Period recall (with optional octave/register lift at L3 on A'' for spatial reading!)
    anchorTarget = Math.min(maxMidi - 4, phrase1OpeningMidi + registerLiftSemitones);
  } else if (blueprint.motivicRole === 'sequence') {
    const shift = blueprint.sectionId === "A'" || blueprint.energy >= 0.6 ? 3 : 2;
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

    // Triplet beat expansion (3 notes × eighth-triplet = 1.0 quarter beat)
    if (cell.isTripletBeat) {
      const dir = lastSounded.midi > maxMidi - 5 ? -1 : (cell.delta ?? 1);
      const t1 = i === 0 ? lastSounded : stepScaleForEvent(lastSounded, dir, keyKey, activeEvent, rhMinMidi, maxMidi);
      const t2 = stepScaleForEvent(t1, dir, keyKey, activeEvent, rhMinMidi, maxMidi);
      const t3 = stepScaleForEvent(t2, -dir, keyKey, activeEvent, rhMinMidi, maxMidi);
      notes.push(...makeTriplet([t1, t2, t3]));
      lastSounded = t3;
      beatOffset += 1.0;
      continue;
    }

    let nextPitch: NotePitch;
    if (i === 0) {
      nextPitch = lastSounded;
    } else if (needsRecovery) {
      nextPitch = stepScaleForEvent(lastSounded, recoveryDir, keyKey, activeEvent, rhMinMidi, maxMidi);
      needsRecovery = false;
    } else if (cell.motion === 'chromaticApproach' && difficulty >= 3) {
      const chrom = getChromaticLowerNeighbor(lastSounded, keyKey, rhMinMidi, maxMidi);
      nextPitch = chrom || stepScaleForEvent(lastSounded, -1, keyKey, activeEvent, rhMinMidi, maxMidi);
    } else if (cell.motion === 'chordAnchor') {
      nextPitch = getClosestChordTone(lastSounded.midi, activeEvent.chord.pitches, rhMinMidi, maxMidi);
    } else if (cell.motion === 'chordStep') {
      nextPitch = stepChordTone(lastSounded, activeEvent.chord.pitches, cell.delta ?? 1, rhMinMidi, maxMidi);
    } else {
      nextPitch = stepScaleForEvent(lastSounded, cell.delta ?? 1, keyKey, activeEvent, rhMinMidi, maxMidi);
    }

    if (i > 0 && Math.abs(nextPitch.midi - lastSounded.midi) >= 7) {
      needsRecovery = true;
      recoveryDir = nextPitch.midi > lastSounded.midi ? -1 : 1;
    }

    const useDyad = Boolean(cell.harmonize && difficulty >= 3 && (blueprint.sectionId === "A'" || blueprint.sectionId === "A''"));
    notes.push(
      useDyad
        ? maybeHarmonizeClassicalRh(nextPitch, activeEvent.chord, cell.duration, rhMinMidi, difficulty, false, {
            articulations: cell.articulations
          })
        : makeNote(nextPitch, cell.duration, { articulations: cell.articulations })
    );
    lastSounded = nextPitch;
    beatOffset += durBeats;
  }

  return notes;
}

export const classicalStyle: StyleRealizer = {
  id: 'alberti',
  displayName: 'Classical Sonatina (Alberti & Inversions)',
  shortLabel: 'Classical Sonatina',
  titlePrefix: 'Classical Sonatina',
  tempoText: 'Allegretto',
  tempoByDifficulty: { 1: 94, 2: 108, 3: 120 },
  timeSignature: { beats: 4, beatType: 4, name: '4/4' },
  pedagogicalTags: ['Alberti & Inversions', '4/4, 3/4 & 2/4', 'Ledger Lines & Shifts'],

  chooseTimeSignature(difficulty: DifficultyLevel): TimeSignature {
    const r = Math.random();
    if (difficulty === 1) {
      return r < 0.7 ? { beats: 4, beatType: 4, name: '4/4' } : { beats: 3, beatType: 4, name: '3/4' };
    }
    if (r < 0.58) return { beats: 4, beatType: 4, name: '4/4' };
    if (r < 0.84) return { beats: 3, beatType: 4, name: '3/4' };
    return { beats: 2, beatType: 4, name: '2/4' };
  },

  getTitlePrefix(timeSignature: TimeSignature): string {
    if (timeSignature.name === '3/4') return 'Classical Minuet';
    if (timeSignature.name === '2/4') return 'Sonatina Allegretto';
    return 'Classical Sonatina';
  },

  getPickupQuarterBeats(timeSignature: TimeSignature, difficulty: DifficultyLevel): number {
    if (difficulty === 1) return 0;
    if (Math.random() > 0.35) return 0;
    return timeSignature.name === '2/4' ? 0.5 : 1.0;
  },

  realizePiece(
    harmonicMeasures: HarmonicMeasure[],
    timeSignature: TimeSignature,
    keyKey: string,
    difficulty: DifficultyLevel
  ): MeasureData[] {
    const measures: MeasureData[] = [];
    const keyInfo = getKeyInfo(keyKey);
    void keyInfo;

    // Level-scaled register geography (real ledger lines at L2 & L3, dynamic separation prevents collisions!)
    const lhMin = difficulty === 1 ? 41 : difficulty === 2 ? 38 : 36;
    const lhMax = difficulty === 1 ? 59 : difficulty === 2 ? 60 : 62;
    const baseRhMin = difficulty === 1 ? 60 : 57; // L2-3 can dip to A3/B3 when LH is lower!
    const rhMaxMidi = difficulty === 1 ? 79 : difficulty === 2 ? 81 : 84; // Up to C6 ledger lines at L3!

    const meterKey = timeSignature.name === '3/4' ? '3/4' : timeSignature.name === '2/4' ? '2/4' : '4/4';
    const eligibleMotifs = CLASSICAL_MOTIFS.filter(
      m => m.meter === meterKey && m.minDifficulty <= difficulty
    );
    const primaryPool =
      difficulty >= 2
        ? eligibleMotifs.filter(m => m.minDifficulty >= 2)
        : eligibleMotifs;
    const motifA = pick(primaryPool.length > 0 ? primaryPool : eligibleMotifs);
    const otherMotifs = eligibleMotifs.filter(m => m.id !== motifA.id);
    const motifB = otherMotifs.length > 0 ? pick(otherMotifs) : motifA;

    const primaryLh: ClassicalLhTexture =
      difficulty === 1 && Math.random() < 0.3 ? 'quarterBroken' : 'alberti';
    const contrastLh: ClassicalLhTexture =
      primaryLh === 'quarterBroken'
        ? 'alberti'
        : pick<ClassicalLhTexture>(['brokenWave', 'viennese']);
    const useAprimeLhContrast = Math.random() < 0.55;
    const useRegisterLiftOnAprime = difficulty >= 3 && Math.random() < 0.5;

    let prevLhVoicing: NotePitch[] | null = null;
    let prevRhPitch: NotePitch | null = null;
    let prevLhMelodyPitch: NotePitch | null = null;
    let prevRhAccomp: NotePitch[] | null = null;
    let phrase1OpeningMidi: number | null = null;

    for (let i = 0; i < harmonicMeasures.length; i++) {
      const hm = harmonicMeasures[i];
      const { blueprint } = hm;

      // Dedicated LH-melody / RH-accompaniment Section B (L2-3 hand independence!)
      if (blueprint.handRole === 'lh-melody') {
        const res = realizeClassicalLhMelodyBar(
          hm,
          timeSignature,
          keyKey,
          prevLhMelodyPitch,
          prevRhAccomp,
          difficulty
        );
        prevLhMelodyPitch = res.nextLhMelodyPitch;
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

      // Standard RH-melody bar: realize LH first, then bound RH dynamically above LH!
      let lhTexture: ClassicalLhTexture = primaryLh;
      if (blueprint.sectionId === 'B') {
        lhTexture = contrastLh;
      } else if (
        blueprint.sectionId === "A'" &&
        useAprimeLhContrast &&
        (blueprint.phrasePos === 0 || blueprint.phrasePos === 1)
      ) {
        lhTexture = contrastLh;
      }

      const lhResult = realizeClassicalLhMeasure(
        hm,
        prevLhVoicing,
        lhTexture,
        timeSignature,
        lhMin,
        lhMax,
        difficulty
      );
      prevLhVoicing = lhResult.nextVoicing;

      // The tonic can be available in two octaves. Approach it from the
      // last sounding bass note rather than the bottom of its entire chord.
      if (difficulty === 1 && blueprint.isFinal && i > 0) {
        const last = getLastPitch(measures[i - 1].bassNotes);
        const tonic = lhResult.notes[0];
        if (last && tonic.pitch && Math.abs(last.midi - tonic.pitch.midi) > 9) {
          const closer = getClosestChordTone(last.midi, [tonic.pitch], lhMin, lhMax);
          lhResult.notes = [makeNote(closer, tonic.duration)];
        }
      }

      const lhHighest = getMaxMidi(lhResult.notes);
      const dynamicRhMin = Math.max(baseRhMin, lhHighest + 2);
      const registerLift =
        useRegisterLiftOnAprime && (blueprint.sectionId === "A'" || blueprint.sectionId === "A''")
          ? 5
          : 0;

      const activeMotif = blueprint.sectionId === 'B' ? motifB : motifA;
      const echo = phraseEcho(activeMotif, blueprint, timeSignature);
      let trebleNotes: NoteData[];
      if (blueprint.isFinal || blueprint.motivicRole === 'cadence') {
        trebleNotes = realizeClassicalCadenceRh(
          hm,
          timeSignature,
          keyKey,
          prevRhPitch,
          difficulty,
          dynamicRhMin,
          rhMaxMidi
        );
      } else if (blueprint.motivicRole === 'continuation' && !echo) {
        trebleNotes = realizeClassicalContinuationRh(
          hm,
          timeSignature,
          keyKey,
          prevRhPitch,
          difficulty,
          dynamicRhMin,
          rhMaxMidi
        );
      } else {
        trebleNotes = realizeClassicalMotifRh(
          echo ?? developPhrase(activeMotif, blueprint, timeSignature),
          hm,
          keyKey,
          prevRhPitch,
          phrase1OpeningMidi,
          difficulty,
          dynamicRhMin,
          rhMaxMidi,
          registerLift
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
