import { chooseReturn, waltzPhrases, phraseBar } from './phrases';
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
  getChordTonesInRange,
  getChromaticLowerNeighbor,
  getClosestChordTone,
  stepScaleForEvent
} from '../pitchUtils';

type WaltzLhTexture = 'oomPahPah' | 'brokenWaltz';

interface WaltzMotifCell {
  duration: NoteDuration;
  isRest?: boolean;
  isTripletBeat?: boolean;
  motion: 'chordAnchor' | 'chordStep' | 'scaleStep' | 'chromaticApproach';
  delta?: number;
  articulations?: ArticulationType[];
  harmonize?: boolean;
}

interface WaltzMotif {
  id: string;
  minDifficulty: DifficultyLevel;
  cells: WaltzMotifCell[];
  answer?: WaltzMotifCell[];
}

// Curated Romantic Waltz (Chopin / Brahms / Schubert / Tchaikovsky) 3/4 RH motif library.
const WALTZ_MOTIFS: WaltzMotif[] = [
  ...waltzPhrases,
  // Level 1: singing, accessible 3/4 waltz phrases
  {
    id: 'waltz-cantabile',
    minDifficulty: 1,
    cells: [
      { duration: 'dotted-quarter', motion: 'chordAnchor', harmonize: true },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 },
      { duration: 'quarter', motion: 'chordStep', delta: 1 }
    ]
  },
  {
    id: 'lyric-sigh',
    minDifficulty: 1,
    cells: [
      { duration: 'half', motion: 'chordAnchor', articulations: ['tenuto'], harmonize: true },
      { duration: 'quarter', motion: 'scaleStep', delta: -1 }
    ]
  },
  {
    id: 'triadic-dance',
    minDifficulty: 1,
    cells: [
      { duration: 'quarter', motion: 'chordAnchor', harmonize: true },
      { duration: 'quarter', motion: 'chordStep', delta: 1, articulations: ['staccato'] },
      { duration: 'quarter', motion: 'chordStep', delta: 1, articulations: ['staccato'] }
    ]
  },
  {
    id: 'gentle-arch',
    minDifficulty: 1,
    cells: [
      { duration: 'quarter', motion: 'chordAnchor', harmonize: true },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 },
      { duration: 'quarter', motion: 'scaleStep', delta: -1 }
    ]
  },

  // Level 2: soaring Romantic leaps, triplets & flowing 8th-note waltz lines
  {
    id: 'romantic-leap',
    minDifficulty: 2,
    cells: [
      { duration: 'quarter', motion: 'chordAnchor', articulations: ['tenuto'], harmonize: true },
      { duration: 'dotted-quarter', motion: 'chordStep', delta: 2 },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 }
    ]
  },
  {
    id: 'chopin-triplet-lilt',
    minDifficulty: 2,
    cells: [
      { duration: 'quarter', motion: 'chordAnchor', harmonize: true },
      { duration: 'quarter', isTripletBeat: true, motion: 'scaleStep', delta: 1 },
      { duration: 'quarter', motion: 'scaleStep', delta: -1, articulations: ['tenuto'] }
    ]
  },
  {
    id: 'flowing-eighths',
    minDifficulty: 2,
    cells: [
      { duration: 'eighth', motion: 'chordAnchor' },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 },
      { duration: 'quarter', motion: 'scaleStep', delta: -1, articulations: ['tenuto'], harmonize: true }
    ]
  },
  {
    id: 'waltz-turn',
    minDifficulty: 2,
    cells: [
      { duration: 'quarter', motion: 'chordAnchor', harmonize: true },
      { duration: 'quarter', motion: 'scaleStep', delta: 1 },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 }
    ]
  },

  // Level 3: Chopinesque turns, chromatic sighs, triplets & harmonized waltz melodies
  {
    id: 'chopin-ornament',
    minDifficulty: 3,
    cells: [
      { duration: 'quarter', motion: 'chordAnchor', harmonize: true },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 },
      { duration: 'sixteenth', motion: 'scaleStep', delta: 1 },
      { duration: 'sixteenth', motion: 'scaleStep', delta: -1 },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 }
    ]
  },
  {
    id: 'chromatic-valse-sigh',
    minDifficulty: 3,
    cells: [
      { duration: 'quarter', motion: 'chordAnchor', harmonize: true },
      { duration: 'eighth', motion: 'chromaticApproach' },
      { duration: 'eighth', motion: 'chordAnchor' },
      { duration: 'quarter', motion: 'chordStep', delta: 1, harmonize: true }
    ]
  },
  {
    id: 'soaring-dyads',
    minDifficulty: 3,
    cells: [
      { duration: 'dotted-quarter', motion: 'chordAnchor', harmonize: true },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 },
      { duration: 'quarter', motion: 'chordStep', delta: 1, harmonize: true }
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

/**
 * Optionally adds a consonant 3rd/6th dyad (or warm 3-note Romantic chord at L3 climax)
 * strictly inside [rhMinMidi, melody - 3] with span <= 9 semitones.
 */
function maybeHarmonizeWaltzNote(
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

// Keep a full octave of bass choices. Prefer closer inversions on beat two
// while leaving at least twelve chromatic pitches available for the chord.
const bassRanges = { 1: [43, 54], 2: [40, 51], 3: [33, 47] } as const;

function chordCeiling(bass: NotePitch, max: number, level: DifficultyLevel) {
  if (level === 3) return max;
  return Math.min(max, Math.max(56, bass.midi + (level === 1 ? 12 : 15)));
}

function buildFinalWaltzBass(
  chord: ChordDefinition,
  prevBassMidi: number | null,
  prevChordVoicing: NotePitch[] | null,
  lhChordMax: number,
  difficulty: DifficultyLevel
): NoteData[] {
  const [bassMin, bassMax] = bassRanges[difficulty];
  const root = chooseBassNote(chord, prevBassMidi, bassMin, bassMax, false);

  if (difficulty === 1) {
    const fifth = chord.pitches[2]
      ? getChordTonesInRange([chord.pitches[2]], root.midi + 5, Math.min(lhChordMax, root.midi + 8))[0]
      : undefined;
    return fifth ? [makeChord([root, fifth], 'dotted-half')] : [makeNote(root, 'dotted-half')];
  }

  const tonicChord = voiceClosePosition(chord, prevChordVoicing, 45, chordCeiling(root, lhChordMax, difficulty), 3, false);
  return [
    makeNote(root, 'quarter', { articulations: ['tenuto'] }),
    makeChord(tonicChord, 'half')
  ];
}

function realizeWaltzLhMeasure(
  hm: HarmonicMeasure,
  prevBassMidi: number | null,
  prevChordVoicing: NotePitch[] | null,
  texture: WaltzLhTexture,
  lhChordMax: number,
  difficulty: DifficultyLevel
): { notes: NoteData[]; nextBassMidi: number; nextVoicing: NotePitch[] | null } {
  const { blueprint, events } = hm;
  const chordSize = difficulty === 1 ? 2 : 3;
  const [bassMin, bassMax] = bassRanges[difficulty];
  const chordMin = 45;

  if (blueprint.isFinal) {
    const notes = buildFinalWaltzBass(events[0].chord, prevBassMidi, prevChordVoicing, lhChordMax, difficulty);
    const rootMidi = notes[0].pitches?.[0].midi ?? notes[0].pitch?.midi ?? prevBassMidi ?? 48;
    return { notes, nextBassMidi: rootMidi, nextVoicing: prevChordVoicing };
  }

  if (events.length === 2) {
    const b1 = chooseBassNote(events[0].chord, prevBassMidi, bassMin, bassMax, false);
    const c1 = voiceClosePosition(events[0].chord, prevChordVoicing, chordMin, chordCeiling(b1, lhChordMax, difficulty), chordSize, false);
    const c2 = voiceClosePosition(events[1].chord, c1, chordMin, lhChordMax, chordSize, true);
    return {
      notes: [
        makeNote(b1, 'quarter'),
        makeChord(c1, 'quarter', { articulations: ['staccato'] }),
        makeChord(c2, 'quarter', { articulations: ['staccato'] })
      ],
      nextBassMidi: b1.midi,
      nextVoicing: c2
    };
  }

  const chord = events[0].chord;
  const bassNote = chooseBassNote(
    chord,
    prevBassMidi,
    bassMin,
    bassMax,
    blueprint.phrasePos === 2 && difficulty >= 2
  );
  const chordVoicing = voiceClosePosition(
    chord,
    prevChordVoicing,
    chordMin,
    chordCeiling(bassNote, lhChordMax, difficulty),
    chordSize,
    false
  );

  if (blueprint.motivicRole === 'cadence' && blueprint.cadenceType === 'half') {
    return {
      notes: [
        makeNote(bassNote, 'quarter'),
        makeChord(chordVoicing, 'quarter', { articulations: ['staccato'] }),
        makeRest('quarter')
      ],
      nextBassMidi: bassNote.midi,
      nextVoicing: chordVoicing
    };
  }

  if (texture === 'brokenWaltz') {
    const mid = chordVoicing[0];
    const high = chordVoicing[chordVoicing.length - 1];
    if (difficulty >= 3 && chordVoicing.length >= 3) {
      const [vLow, vMid, vHigh] = [chordVoicing[0], chordVoicing[1], chordVoicing[2]];
      return {
        notes: [
          makeNote(bassNote, 'quarter', { articulations: ['tenuto'] }),
          makeNote(vLow, 'eighth'),
          makeNote(vMid, 'eighth'),
          makeNote(vHigh, 'eighth'),
          makeNote(vMid, 'eighth')
        ],
        nextBassMidi: bassNote.midi,
        nextVoicing: chordVoicing
      };
    }
    return {
      notes: [makeNote(bassNote, 'quarter'), makeNote(mid, 'quarter'), makeNote(high, 'quarter')],
      nextBassMidi: bassNote.midi,
      nextVoicing: chordVoicing
    };
  }

  return {
    notes: [
      makeNote(bassNote, 'quarter', { articulations: ['tenuto'] }),
      makeChord(chordVoicing, 'quarter', { articulations: ['staccato'] }),
      makeChord(chordVoicing, 'quarter', { articulations: ['staccato'] })
    ],
    nextBassMidi: bassNote.midi,
    nextVoicing: chordVoicing
  };
}

/**
 * Romantic Waltz Section B with expressive cello-like LH melody (G2–E4)
 * accompanied by delicate RH off-beat waltz chords strictly above the LH line.
 */
function realizeWaltzLhMelodyBar(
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
  const lhMin = 45; // A2
  const lhMax = 64; // E4 (expressive upper bass ledger lines!)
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
      makeNote(goal, 'half')
    ];
  } else if (blueprint.motivicRole === 'continuation') {
    const p2 = stepScaleForEvent(p1, dir, keyKey, ev1, lhMin, lhMax);
    const p3 = stepScaleForEvent(p2, dir, keyKey, ev1, lhMin, lhMax);
    const p4 = getClosestChordTone(p3.midi - dir, ev2.chord.pitches, lhMin, lhMax);
    bassNotes = [
      makeNote(p1, 'quarter', { articulations: ['tenuto'] }),
      makeNote(p2, 'eighth'),
      makeNote(p3, 'eighth'),
      makeNote(p4, 'quarter')
    ];
  } else {
    const p2 = stepScaleForEvent(p1, dir, keyKey, ev1, lhMin, lhMax);
    const p3 = getClosestChordTone(p2.midi + dir, ev2.chord.pitches, lhMin, lhMax);
    bassNotes = [
      makeNote(p1, 'dotted-quarter', { articulations: ['tenuto'] }),
      makeNote(p2, 'eighth'),
      makeNote(p3, 'quarter')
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
      ? [makeRest('quarter'), makeChord(v2, 'quarter', { articulations: ['staccato'] }), makeRest('quarter')]
      : [
          makeRest('quarter'),
          makeChord(v1, 'quarter', { articulations: ['staccato'] }),
          makeChord(v2, 'quarter', { articulations: ['staccato'] })
        ];

  return {
    bassNotes,
    trebleNotes,
    nextLhMelPitch: getLastPitch(bassNotes),
    nextRhAccomp: v2
  };
}

function realizeWaltzContinuationRh(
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

  const centerMidi = 69 + Math.round((blueprint.energy - 0.5) * 9);
  const startTarget = prevRhPitch ? prevRhPitch.midi + (blueprint.energy > 0.6 ? 2 : 0) : centerMidi;
  const p1 = getClosestChordTone(startTarget, ev1.chord.pitches, rhMinMidi, maxMidi);
  const variant = (hm.measureNumber + blueprint.phraseIndex) % 3;

  if (variant === 0) {
    const dir = p1.midi > maxMidi - 5 ? -1 : 1;
    if (difficulty >= 2 && blueprint.energy >= 0.7) {
      const notes: NoteData[] = [makeNote(p1, 'eighth')];
      let curr = p1;
      for (let s = 1; s < 6; s++) {
        const ev = getActiveHarmonicEvent(events, s * 0.5);
        const stepDir = s < 4 ? dir : -dir;
        curr = stepScaleForEvent(curr, stepDir, keyKey, ev, rhMinMidi, maxMidi);
        notes.push(makeNote(curr, 'eighth'));
      }
      return notes;
    }

    const p2 = stepScaleForEvent(p1, dir, keyKey, ev1, rhMinMidi, maxMidi);
    const p3 = stepScaleForEvent(p2, dir, keyKey, ev1, rhMinMidi, maxMidi);
    const p4 = stepScaleForEvent(p3, -dir, keyKey, ev1, rhMinMidi, maxMidi);
    const p5 = getClosestChordTone(p4.midi - dir, ev2.chord.pitches, rhMinMidi, maxMidi);
    return [
      makeNote(p1, 'eighth'),
      makeNote(p2, 'eighth'),
      makeNote(p3, 'eighth'),
      makeNote(p4, 'eighth'),
      enableRhDyads ? maybeHarmonizeWaltzNote(p5, ev2.chord, 'quarter', rhMinMidi) : makeNote(p5, 'quarter')
    ];
  }

  if (variant === 1) {
    const p2 = stepChordTone(p1, ev1.chord.pitches, 1, rhMinMidi, maxMidi);
    const p3 = getClosestChordTone(p2.midi - 2, ev2.chord.pitches, rhMinMidi, maxMidi);
    return [
      enableRhDyads
        ? maybeHarmonizeWaltzNote(p1, ev1.chord, 'quarter', rhMinMidi, difficulty >= 3 && blueprint.energy >= 0.8)
        : makeNote(p1, 'quarter'),
      makeNote(p2, 'quarter', { articulations: ['tenuto'] }),
      enableRhDyads ? maybeHarmonizeWaltzNote(p3, ev2.chord, 'quarter', rhMinMidi) : makeNote(p3, 'quarter')
    ];
  }

  const p2 = stepScaleForEvent(p1, -1, keyKey, ev1, rhMinMidi, maxMidi);
  const p3 = getClosestChordTone(p2.midi - 1, ev2.chord.pitches, rhMinMidi, maxMidi);
  return [
    enableRhDyads
      ? maybeHarmonizeWaltzNote(p1, ev1.chord, 'dotted-quarter', rhMinMidi)
      : makeNote(p1, 'dotted-quarter'),
    makeNote(p2, 'eighth'),
    makeNote(p3, 'quarter', { articulations: ['tenuto'] })
  ];
}

function realizeWaltzCadenceRh(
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

    const buildFinalNote = (dur: NoteDuration): NoteData =>
      difficulty >= 2
        ? maybeHarmonizeWaltzNote(tonic, lastEvent.chord, dur, rhMinMidi, difficulty >= 3)
        : makeNote(tonic, dur);

    if (difficulty >= 2 && Math.random() < 0.5) {
      const appogDir = prevRhPitch && prevRhPitch.midi < tonic.midi ? -1 : 1;
      const appog = stepScaleForEvent(tonic, appogDir, keyKey, lastEvent, rhMinMidi, maxMidi);
      if (appog.midi !== tonic.midi) {
        return [makeNote(appog, 'quarter', { articulations: ['tenuto'] }), buildFinalNote('half')];
      }
    }

    return [buildFinalNote('dotted-half')];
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

  if (blueprint.cadenceType === 'half') {
    if (difficulty >= 2 && Math.random() < 0.35) {
      // Flowing pickup lead-in on beat 3 into next phrase instead of always resting
      const leadIn = stepScaleForEvent(goal, 1, keyKey, lastEvent, rhMinMidi, maxMidi);
      return [
        maybeHarmonizeWaltzNote(goal, lastEvent.chord, 'half', rhMinMidi),
        makeNote(leadIn, 'quarter')
      ];
    }
    if (difficulty >= 2 && Math.random() < 0.5) {
      const appogDir = prevRhPitch && prevRhPitch.midi > goal.midi ? 1 : -1;
      const appog = stepScaleForEvent(goal, appogDir, keyKey, lastEvent, rhMinMidi, maxMidi);
      return [
        makeNote(appog, 'quarter', { articulations: ['tenuto'] }),
        makeNote(goal, 'quarter'),
        makeRest('quarter')
      ];
    }
    return [
      difficulty >= 2 ? maybeHarmonizeWaltzNote(goal, lastEvent.chord, 'half', rhMinMidi) : makeNote(goal, 'half'),
      makeRest('quarter')
    ];
  }

  const approach = stepScaleForEvent(
    goal,
    prevRhPitch && prevRhPitch.midi > goal.midi ? 1 : -1,
    keyKey,
    lastEvent,
    rhMinMidi,
    maxMidi
  );
  return [
    makeNote(approach, 'quarter', { articulations: ['tenuto'] }),
    difficulty >= 2 ? maybeHarmonizeWaltzNote(goal, lastEvent.chord, 'half', rhMinMidi) : makeNote(goal, 'half')
  ];
}

function realizeWaltzMotifRh(
  cells: WaltzMotifCell[],
  hm: HarmonicMeasure,
  keyKey: string,
  prevRhPitch: NotePitch | null,
  phrase1OpeningMidi: number | null,
  difficulty: DifficultyLevel,
  rhMinMidi: number,
  maxMidi: number,
  enableRhDyads: boolean,
  registerLiftSemitones: number
): NoteData[] {
  const { blueprint, events } = hm;
  const centerMidi = 69 + Math.round((blueprint.energy - 0.5) * 9) + registerLiftSemitones;

  let anchorTarget = prevRhPitch ? prevRhPitch.midi : centerMidi;
  if (blueprint.sectionId === "A'" && blueprint.phrasePos === 0 && phrase1OpeningMidi !== null) {
    anchorTarget = Math.min(maxMidi - 4, phrase1OpeningMidi + registerLiftSemitones);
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

    if (enableRhDyads && cell.harmonize && difficulty >= 2) {
      const wantTriad = difficulty >= 3 && i === 0 && blueprint.energy >= 0.78;
      notes.push(
        maybeHarmonizeWaltzNote(nextPitch, activeEvent.chord, cell.duration, rhMinMidi, wantTriad, {
          articulations: cell.articulations
        })
      );
    } else {
      notes.push(makeNote(nextPitch, cell.duration, { articulations: cell.articulations }));
    }

    lastSounded = nextPitch;
    beatOffset += durBeats;
  }

  return notes;
}

export const waltzStyle: StyleRealizer = {
  id: 'waltz',
  displayName: 'Romantic Waltz (3/4 Oom-Pah-Pah)',
  shortLabel: 'Romantic Waltz',
  titlePrefix: 'Lyrical Waltz',
  tempoText: 'Tempo di Valse',
  tempoByDifficulty: { 1: 100, 2: 116, 3: 130 },
  timeSignature: { beats: 3, beatType: 4, name: '3/4' },
  pedagogicalTags: ['3/4 Oom-Pah-Pah & Broken', 'LH Leaps & Pedal', 'Soaring Romantic Phrasing'],

  getPickupQuarterBeats(_timeSignature: TimeSignature, difficulty: DifficultyLevel): number {
    if (difficulty === 1) return 0;
    return Math.random() < 0.45 ? 1.0 : 0;
  },

  realizePiece(
    harmonicMeasures: HarmonicMeasure[],
    timeSignature: TimeSignature,
    keyKey: string,
    difficulty: DifficultyLevel
  ): MeasureData[] {
    const measures: MeasureData[] = [];
    const lhChordMax = difficulty === 1 ? 59 : difficulty === 2 ? 60 : 62;
    const baseRhMin = difficulty === 1 ? 60 : 58;
    const rhMaxMidi = difficulty === 1 ? 78 : difficulty === 2 ? 82 : 84;

    const eligibleMotifs = WALTZ_MOTIFS.filter(m => m.minDifficulty <= difficulty);
    const primaryPool =
      difficulty >= 2
        ? eligibleMotifs.filter(m => m.minDifficulty >= 2)
        : eligibleMotifs;
    const motifA = pick(primaryPool.length > 0 ? primaryPool : eligibleMotifs);
    const contrastPool = eligibleMotifs.filter(m => m.id !== motifA.id);
    const motifB = contrastPool.length > 0 ? pick(contrastPool) : motifA;
    const motifAprime = chooseReturn(motifA, motifB, contrastPool);

    const useAprimeBrokenContrast = Math.random() < 0.6;
    const useRegisterLift = difficulty >= 3 && Math.random() < 0.5;

    let prevBassMidi: number | null = null;
    let prevChordVoicing: NotePitch[] | null = null;
    let prevRhPitch: NotePitch | null = null;
    let prevLhMelPitch: NotePitch | null = null;
    let prevRhAccomp: NotePitch[] | null = null;
    let phrase1OpeningMidi: number | null = null;

    for (let i = 0; i < harmonicMeasures.length; i++) {
      const hm = harmonicMeasures[i];
      const { blueprint } = hm;

      // Expressive LH-melody Section B (Chopin / Brahms style)
      if (blueprint.handRole === 'lh-melody') {
        const res = realizeWaltzLhMelodyBar(hm, keyKey, prevLhMelPitch, prevRhAccomp, difficulty);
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
      const useBrokenLh =
        blueprint.sectionId === 'B' ||
        (isShortPiece &&
          useAprimeBrokenContrast &&
          blueprint.sectionId === "A'" &&
          blueprint.phrasePos < 2);

      const lhTexture: WaltzLhTexture = useBrokenLh ? 'brokenWaltz' : 'oomPahPah';
      const enableRhDyads =
        difficulty >= 2 && (blueprint.sectionId === 'B' || blueprint.sectionId === "A'" || blueprint.sectionId === "A''");

      const lhResult = realizeWaltzLhMeasure(
        hm,
        prevBassMidi,
        prevChordVoicing,
        lhTexture,
        lhChordMax,
        difficulty
      );
      prevBassMidi = lhResult.nextBassMidi;
      prevChordVoicing = lhResult.nextVoicing;

      const lhHighest = getMaxMidi(lhResult.notes);
      const dynamicRhMin = Math.max(baseRhMin, lhHighest + 2);
      const registerLift =
        useRegisterLift && (blueprint.sectionId === "A'" || blueprint.sectionId === "A''") ? 5 : 0;

      let trebleNotes: NoteData[];
      if (blueprint.isFinal || blueprint.motivicRole === 'cadence') {
        trebleNotes = realizeWaltzCadenceRh(hm, keyKey, prevRhPitch, difficulty, dynamicRhMin, rhMaxMidi);
      } else if (blueprint.motivicRole === 'continuation') {
        trebleNotes = realizeWaltzContinuationRh(
          hm,
          keyKey,
          prevRhPitch,
          difficulty,
          dynamicRhMin,
          rhMaxMidi,
          enableRhDyads
        );
      } else {
        const activeMotif =
          blueprint.sectionId === 'B'
            ? motifB
            : blueprint.sectionId === "A'" && blueprint.phrasePos === 1 && difficulty >= 2
              ? motifAprime
              : motifA;
        trebleNotes = realizeWaltzMotifRh(
          phraseBar(activeMotif, blueprint.phrasePos),
          hm,
          keyKey,
          prevRhPitch,
          phrase1OpeningMidi,
          difficulty,
          dynamicRhMin,
          rhMaxMidi,
          enableRhDyads,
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
