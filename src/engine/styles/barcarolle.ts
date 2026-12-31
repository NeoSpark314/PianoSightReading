import { barcarollePhrases, developPhrase, phraseEcho } from './phrases';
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
import { DURATION_SPECS, makeChord, makeNote, makeRest } from '../durationUtils';
import { chooseBassNote, voiceClosePosition } from '../voiceLeading';
import {
  getChordTonesInRange,
  getChromaticLowerNeighbor,
  getClosestChordTone,
  getKeyInfo,
  getScaleDegreePitch,
  stepScaleForEvent
} from '../pitchUtils';

type BarcarolleLhTexture = 'sweep' | 'boatSway';

interface BarcarolleMotifCell {
  duration: NoteDuration;
  isRest?: boolean;
  tieStart?: boolean;
  tieStop?: boolean;
  motion: 'anchor' | 'chordStep' | 'scaleStep' | 'chromaticApproach';
  delta?: number;
  allowDyad?: boolean;
  articulations?: ArticulationType[];
}

interface BarcarolleMotif {
  id: string;
  minDifficulty: DifficultyLevel;
  maxDifficulty?: DifficultyLevel;
  cells: BarcarolleMotifCell[];
  answer?: BarcarolleMotifCell[];
}

const BARCAROLLE_MOTIFS: BarcarolleMotif[] = [
  ...barcarollePhrases,
  // Level 1
  {
    id: 'venetian-sway',
    minDifficulty: 1,
    maxDifficulty: 2,
    cells: [
      { duration: 'quarter', motion: 'anchor' },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 },
      { duration: 'quarter', motion: 'anchor' },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 }
    ]
  },
  {
    id: 'lyrical-arch',
    minDifficulty: 1,
    maxDifficulty: 2,
    cells: [
      { duration: 'dotted-quarter', motion: 'anchor' },
      { duration: 'quarter', motion: 'chordStep', delta: 1 },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 }
    ]
  },
  {
    id: 'gentle-wave',
    minDifficulty: 1,
    maxDifficulty: 2,
    cells: [
      { duration: 'eighth', motion: 'anchor' },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 },
      { duration: 'dotted-quarter', motion: 'anchor' }
    ]
  },
  {
    id: 'boat-lullaby',
    minDifficulty: 1,
    maxDifficulty: 2,
    cells: [
      { duration: 'dotted-quarter', motion: 'anchor' },
      { duration: 'eighth', motion: 'chordStep', delta: 1 },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 }
    ]
  },

  // Level 2
  {
    id: 'tied-cantabile',
    minDifficulty: 2,
    cells: [
      { duration: 'dotted-quarter', motion: 'anchor', tieStart: true },
      { duration: 'eighth', motion: 'scaleStep', delta: 0, tieStop: true },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 }
    ]
  },
  {
    id: 'offenbach-lilt',
    minDifficulty: 2,
    cells: [
      { duration: 'quarter', motion: 'anchor', allowDyad: true, articulations: ['tenuto'] },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 },
      { duration: 'dotted-quarter', motion: 'anchor', allowDyad: true }
    ]
  },
  {
    id: 'flowing-barcarolle',
    minDifficulty: 2,
    cells: [
      { duration: 'eighth', motion: 'anchor' },
      { duration: 'eighth', motion: 'chordStep', delta: 1 },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 },
      { duration: 'quarter', motion: 'anchor', allowDyad: true },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 }
    ]
  },

  // Level 3
  {
    id: 'siciliano-lilt',
    minDifficulty: 3,
    cells: [
      { duration: 'dotted-eighth', motion: 'anchor', articulations: ['tenuto'] },
      { duration: 'sixteenth', motion: 'scaleStep', delta: 1 },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 },
      { duration: 'quarter', motion: 'anchor', allowDyad: true },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 }
    ]
  },
  {
    id: 'chromatic-nocturne-sigh',
    minDifficulty: 3,
    cells: [
      { duration: 'quarter', motion: 'anchor', allowDyad: true, articulations: ['tenuto'] },
      { duration: 'eighth', motion: 'chromaticApproach' },
      { duration: 'quarter', motion: 'anchor', allowDyad: true },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 }
    ]
  },
  {
    id: 'nocturne-turn',
    minDifficulty: 3,
    cells: [
      { duration: 'quarter', motion: 'anchor', allowDyad: true },
      { duration: 'sixteenth', motion: 'scaleStep', delta: 1 },
      { duration: 'sixteenth', motion: 'scaleStep', delta: -1 },
      { duration: 'quarter', motion: 'anchor' },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 }
    ]
  },
  {
    id: 'venetian-duet',
    minDifficulty: 3,
    cells: [
      { duration: 'dotted-quarter', motion: 'anchor', allowDyad: true, articulations: ['tenuto'] },
      { duration: 'eighth', motion: 'chordStep', delta: 1 },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 }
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

function stepChordToneBounded(
  current: NotePitch,
  chordPitches: NotePitch[],
  stepDir: number,
  minMidi: number,
  maxMidi: number
): NotePitch {
  const tones = getChordTonesInRange(chordPitches, minMidi, maxMidi);
  if (tones.length === 0) return current;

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

function makeCantabileNoteOrDyad(
  topPitch: NotePitch,
  chord: ChordDefinition,
  duration: NoteDuration,
  allowDyad: boolean,
  rhMinMidi: number,
  difficulty: DifficultyLevel,
  preferTriad: boolean = false,
  opts?: { tie?: NoteData['tie']; articulations?: ArticulationType[] }
): NoteData {
  if (!allowDyad || difficulty < 2 || opts?.tie) {
    return makeNote(topPitch, duration, opts);
  }

  const belowCandidates = getChordTonesInRange(
    chord.pitches,
    Math.max(rhMinMidi, topPitch.midi - 9),
    topPitch.midi - 3
  );
  if (belowCandidates.length === 0) {
    return makeNote(topPitch, duration, opts);
  }

  if (preferTriad && difficulty >= 3 && belowCandidates.length >= 2) {
    const low = belowCandidates[belowCandidates.length - 2];
    const mid = belowCandidates[belowCandidates.length - 1];
    if (topPitch.midi - low.midi <= 9) {
      return makeChord([low, mid, topPitch], duration, opts);
    }
  }

  const preferred = belowCandidates.reduce((best, c) => {
    const dCurr = topPitch.midi - c.midi;
    const dBest = topPitch.midi - best.midi;
    const scoreCurr = dCurr === 3 || dCurr === 4 ? 0 : dCurr === 8 || dCurr === 9 ? 1 : 2;
    const scoreBest = dBest === 3 || dBest === 4 ? 0 : dBest === 8 || dBest === 9 ? 1 : 2;
    return scoreCurr < scoreBest ? c : best;
  });

  return makeChord([preferred, topPitch], duration, opts);
}

function buildOpenSweepPitches(
  chord: ChordDefinition,
  prevBassMidi: number | null,
  lhBassMin: number,
  lhMax: number,
  difficulty: DifficultyLevel
): { pattern: NotePitch[]; bassMidi: number } {
  const respectInversion = difficulty >= 2;
  const bassMax = difficulty === 3 ? 45 : 46;
  const bass = chooseBassNote(chord, prevBassMidi, lhBassMin, bassMax, respectInversion);

  const fifthPitchClass = chord.pitches[2] || chord.pitches[1] || chord.pitches[0];
  const thirdPitchClass = chord.pitches[1] || chord.pitches[0];
  const rootPitchClass = chord.pitches[0];

  const fifthCandidates = getChordTonesInRange([fifthPitchClass], bass.midi + 3, lhMax);
  const mid =
    fifthCandidates[0] ||
    getChordTonesInRange(chord.pitches, bass.midi + 3, lhMax)[0] ||
    bass;

  const upperPool = getChordTonesInRange(
    [rootPitchClass, thirdPitchClass, fifthPitchClass],
    mid.midi + 2,
    lhMax
  );
  const octaveOfBass = getChordTonesInRange([bass], bass.midi + 12, lhMax)[0];
  const high = octaveOfBass || upperPool[0] || mid;

  if (difficulty === 3) {
    const tenthCandidates = getChordTonesInRange([thirdPitchClass], high.midi + 2, lhMax);
    const tenth = tenthCandidates[0];
    if (tenth && tenth.midi - bass.midi <= 17) {
      return { pattern: [bass, mid, high, tenth, high, mid], bassMidi: bass.midi };
    }

    const altTop = upperPool[upperPool.length - 1] || high;
    if (altTop.midi > high.midi) {
      return { pattern: [bass, mid, high, altTop, high, mid], bassMidi: bass.midi };
    }
  }

  return { pattern: [bass, mid, high, mid, high, mid], bassMidi: bass.midi };
}

function realizeBarcarolleLhMeasure(
  hm: HarmonicMeasure,
  prevBassMidi: number | null,
  prevVoicing: NotePitch[] | null,
  texture: BarcarolleLhTexture,
  lhBassMin: number,
  lhMax: number,
  difficulty: DifficultyLevel
): { notes: NoteData[]; nextBassMidi: number | null; nextVoicing: NotePitch[] | null } {
  const { blueprint, events } = hm;
  const respectInversion = difficulty >= 2;

  if (blueprint.isFinal) {
    const chord = events[0].chord;
    const root = chooseBassNote(chord, prevBassMidi, lhBassMin, 48, false);
    const fifthPitchClass = chord.pitches[2] || chord.pitches[1];
    const fifth = fifthPitchClass
      ? getChordTonesInRange([fifthPitchClass], root.midi + 5, Math.min(lhMax, root.midi + 7))[0]
      : undefined;

    return {
      notes: fifth ? [makeChord([root, fifth], 'dotted-half')] : [makeNote(root, 'dotted-half')],
      nextBassMidi: root.midi,
      nextVoicing: prevVoicing
    };
  }

  if (blueprint.motivicRole === 'cadence') {
    const chord = events[0].chord;
    if (difficulty === 1) {
      const v = voiceClosePosition(chord, prevVoicing, 43, lhMax, 3, false);
      const [low, mid, high] = [v[0], v[1] || v[0], v[2] || v[1] || v[0]];
      return {
        notes: [
          makeNote(low, 'eighth'),
          makeNote(mid, 'eighth'),
          makeNote(high, 'eighth'),
          makeNote(low, 'quarter'),
          makeRest('eighth')
        ],
        nextBassMidi: low.midi,
        nextVoicing: v
      };
    }

    const { pattern, bassMidi } = buildOpenSweepPitches(chord, prevBassMidi, lhBassMin, lhMax, difficulty);
    return {
      notes: [
        makeNote(pattern[0], 'eighth'),
        makeNote(pattern[1], 'eighth'),
        makeNote(pattern[2], 'eighth'),
        makeNote(pattern[0], 'quarter'),
        makeRest('eighth')
      ],
      nextBassMidi: bassMidi,
      nextVoicing: prevVoicing
    };
  }

  if (events.length === 2) {
    const v1 = voiceClosePosition(events[0].chord, prevVoicing, 43, lhMax, 3, respectInversion);
    const v2 = voiceClosePosition(events[1].chord, v1, 43, lhMax, 3, respectInversion);
    const notes = [
      v1[0],
      v1[1] || v1[0],
      v1[2] || v1[1] || v1[0],
      v2[0],
      v2[1] || v2[0],
      v2[2] || v2[1] || v2[0]
    ].map(p => makeNote(p, 'eighth'));

    return { notes, nextBassMidi: v2[0].midi, nextVoicing: v2 };
  }

  const chord = events[0].chord;

  if (texture === 'boatSway') {
    const v = voiceClosePosition(chord, prevVoicing, 43, lhMax, 3, respectInversion);
    const [low, mid, high] = [v[0], v[1] || v[0], v[2] || v[1] || v[0]];
    const dyad = high.midi - mid.midi <= 9 ? [mid, high] : [mid];
    return {
      notes: [
        makeNote(low, 'quarter'),
        makeChord(dyad, 'eighth'),
        makeNote(low, 'quarter'),
        makeChord(dyad, 'eighth')
      ],
      nextBassMidi: low.midi,
      nextVoicing: v
    };
  }

  if (difficulty === 1) {
    const v = voiceClosePosition(chord, prevVoicing, 43, lhMax, 3, false);
    const [l, m, h] = [v[0], v[1] || v[0], v[2] || v[1] || v[0]];
    return {
      notes: [l, m, h, m, h, m].map(p => makeNote(p, 'eighth')),
      nextBassMidi: l.midi,
      nextVoicing: v
    };
  }

  const { pattern, bassMidi } = buildOpenSweepPitches(chord, prevBassMidi, lhBassMin, lhMax, difficulty);
  return {
    notes: pattern.map(p => makeNote(p, 'eighth')),
    nextBassMidi: bassMidi,
    nextVoicing: prevVoicing
  };
}

/**
 * Venetian Barcarolle Section B with warm baritone/tenor LH melody (G2–E4)
 * and shimmering 6/8 RH broken-chord accompaniment strictly above the LH line!
 */
function realizeBarcarolleLhMelodyBar(
  hm: HarmonicMeasure,
  keyKey: string,
  prevLhMelPitch: NotePitch | null,
  prevRhAccomp: NotePitch[] | null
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
    bassNotes = [
      makeNote(p1, 'dotted-quarter', { articulations: ['tenuto'] }),
      makeNote(goal, 'quarter'),
      makeRest('eighth')
    ];
  } else {
    const p2 = stepScaleForEvent(p1, dir, keyKey, ev1, lhMin, lhMax);
    const p3 = getClosestChordTone(p2.midi + dir, ev2.chord.pitches, lhMin, lhMax);
    const p4 = stepScaleForEvent(p3, -dir, keyKey, ev2, lhMin, lhMax);
    bassNotes = [
      makeNote(p1, 'quarter', { articulations: ['tenuto'] }),
      makeNote(p2, 'eighth'),
      makeNote(p3, 'quarter'),
      makeNote(p4, 'eighth')
    ];
  }

  const lhHighest = getMaxMidi(bassNotes);
  const rhMin = Math.max(66, lhHighest + 2);
  const rhMax = Math.min(82, rhMin + 13);
  const v1 = voiceClosePosition(ev1.chord, prevRhAccomp, rhMin, rhMax, 3, false);
  const v2 = voiceClosePosition(ev2.chord, v1, rhMin, rhMax, 3, false);
  const [a1, b1, c1] = [v1[0], v1[1] || v1[0], v1[2] || v1[1] || v1[0]];
  const [a2, b2, c2] = [v2[0], v2[1] || v2[0], v2[2] || v2[1] || v2[0]];

  const trebleNotes: NoteData[] =
    blueprint.motivicRole === 'cadence'
      ? [
          makeRest('eighth'),
          makeChord([b1, c1], 'quarter'),
          makeRest('eighth'),
          makeChord([b2, c2], 'eighth'),
          makeRest('eighth')
        ]
      : [
          makeNote(a1, 'eighth'),
          makeNote(b1, 'eighth'),
          makeNote(c1, 'eighth'),
          makeNote(a2, 'eighth'),
          makeNote(b2, 'eighth'),
          makeNote(c2, 'eighth')
        ];

  return {
    bassNotes,
    trebleNotes,
    nextLhMelPitch: getLastPitch(bassNotes),
    nextRhAccomp: v2
  };
}

function realizeBarcarolleContinuationRh(
  hm: HarmonicMeasure,
  keyKey: string,
  prevRhPitch: NotePitch | null,
  difficulty: DifficultyLevel,
  rhMinMidi: number,
  maxMidi: number,
  isPreFinalDrive: boolean
): NoteData[] {
  const { blueprint, events } = hm;
  const keyInfo = getKeyInfo(keyKey);
  const ev1 = getActiveHarmonicEvent(events, 0);
  const ev2 = getActiveHarmonicEvent(events, 1.5);
  const centerMidi = 69 + Math.round((blueprint.energy - 0.5) * 7);
  const startTarget = prevRhPitch ? prevRhPitch.midi + (blueprint.energy > 0.65 ? 2 : 0) : centerMidi;

  const n1 = getClosestChordTone(startTarget, ev1.chord.pitches, rhMinMidi, maxMidi);
  const dir: 1 | -1 = n1.midi > maxMidi - 5 ? -1 : 1;

  if (isPreFinalDrive) {
    const leadingToneBase = getScaleDegreePitch(
      keyKey,
      7,
      4,
      keyInfo.isMinor ? 'harmonic' : 'natural'
    );
    const leadingTone = getClosestChordTone(n1.midi, [leadingToneBase], rhMinMidi, maxMidi - 2);
    const n4 = getClosestChordTone(leadingTone.midi + 2, ev2.chord.pitches, rhMinMidi, maxMidi);

    if (difficulty === 1) {
      const n2 = stepScaleForEvent(n1, dir, keyKey, ev1, rhMinMidi, maxMidi);
      return [
        makeNote(n1, 'quarter'),
        makeNote(n2, 'eighth'),
        makeNote(n4, 'quarter'),
        makeNote(leadingTone, 'eighth')
      ];
    }

    const n2 = stepScaleForEvent(n1, dir, keyKey, ev1, rhMinMidi, maxMidi);
    const n3 = stepScaleForEvent(n2, -dir, keyKey, ev1, rhMinMidi, maxMidi);
    const n5 = stepScaleForEvent(n4, -1, keyKey, ev2, rhMinMidi, maxMidi);

    if (difficulty === 3) {
      return [
        makeNote(n1, 'dotted-eighth', { articulations: ['tenuto'] }),
        makeNote(n2, 'sixteenth'),
        makeNote(n3, 'eighth'),
        makeNote(n4, 'eighth'),
        makeNote(n5, 'eighth'),
        makeNote(leadingTone, 'eighth')
      ];
    }

    return [
      makeNote(n1, 'eighth'),
      makeNote(n2, 'eighth'),
      makeNote(n3, 'eighth'),
      makeNote(n4, 'eighth'),
      makeNote(n5, 'eighth'),
      makeNote(leadingTone, 'eighth')
    ];
  }

  const n2 = stepScaleForEvent(n1, dir, keyKey, ev1, rhMinMidi, maxMidi);
  const n3 = stepScaleForEvent(n2, dir, keyKey, ev1, rhMinMidi, maxMidi);
  const n4 = getClosestChordTone(n3.midi, ev2.chord.pitches, rhMinMidi, maxMidi);
  const n5 = stepScaleForEvent(n4, -dir, keyKey, ev2, rhMinMidi, maxMidi);

  if (difficulty === 1) {
    return [
      makeNote(n1, 'eighth'),
      makeNote(n2, 'eighth'),
      makeNote(n3, 'eighth'),
      makeNote(n4, 'quarter'),
      makeNote(n5, 'eighth')
    ];
  }

  const n6 = stepScaleForEvent(n5, -dir, keyKey, ev2, rhMinMidi, maxMidi);
  return [
    makeNote(n1, 'eighth'),
    makeNote(n2, 'eighth'),
    makeNote(n3, 'eighth'),
    makeNote(n4, 'eighth'),
    makeNote(n5, 'eighth'),
    makeNote(n6, 'eighth')
  ];
}

function realizeBarcarolleCadenceRh(
  hm: HarmonicMeasure,
  keyKey: string,
  prevRhPitch: NotePitch | null,
  difficulty: DifficultyLevel,
  rhMinMidi: number,
  maxMidi: number
): NoteData[] {
  const { blueprint, events } = hm;
  const ev = events[events.length - 1];
  const chord = ev.chord;
  const centerMidi = 68 + Math.round((blueprint.energy - 0.5) * 6);

  if (blueprint.isFinal) {
    const tonicBase = getScaleDegreePitch(keyKey, 1, 5, 'natural');
    const goalTonic = prevRhPitch
      ? getClosestChordTone(prevRhPitch.midi, [chord.pitches[0]], rhMinMidi, maxMidi)
      : getClosestChordTone(tonicBase.midi, [chord.pitches[0]], rhMinMidi, maxMidi);

    return [
      makeCantabileNoteOrDyad(
        goalTonic,
        chord,
        'dotted-half',
        difficulty >= 2,
        rhMinMidi,
        difficulty,
        difficulty >= 3
      )
    ];
  }

  const goalToneClass =
    blueprint.cadenceType === 'half' ? chord.pitches[1] || chord.pitches[0] : chord.pitches[0];

  const goalPitch = getClosestChordTone(
    prevRhPitch ? prevRhPitch.midi : centerMidi,
    [goalToneClass],
    rhMinMidi,
    maxMidi
  );

  const beat1ChordTone = getClosestChordTone(
    prevRhPitch ? prevRhPitch.midi : goalPitch.midi + 3,
    chord.pitches,
    rhMinMidi,
    maxMidi
  );

  if (difficulty === 1) {
    return [
      makeNote(beat1ChordTone, 'dotted-quarter'),
      makeNote(goalPitch, 'quarter'),
      makeRest('eighth')
    ];
  }

  const stepDir = goalPitch.midi > beat1ChordTone.midi ? 1 : -1;
  const passing = stepScaleForEvent(beat1ChordTone, stepDir, keyKey, ev, rhMinMidi, maxMidi);

  return [
    makeCantabileNoteOrDyad(beat1ChordTone, chord, 'quarter', difficulty >= 3, rhMinMidi, difficulty, false, {
      articulations: ['tenuto']
    }),
    makeNote(passing, 'eighth'),
    makeCantabileNoteOrDyad(goalPitch, chord, 'quarter', difficulty >= 2, rhMinMidi, difficulty),
    makeRest('eighth')
  ];
}

function realizeBarcarolleMotifRh(
  cells: BarcarolleMotifCell[],
  hm: HarmonicMeasure,
  keyKey: string,
  prevRhPitch: NotePitch | null,
  phrase1OpeningMidi: number | null,
  difficulty: DifficultyLevel,
  rhMinMidi: number,
  maxMidi: number,
  encourageDyads: boolean
): NoteData[] {
  const { blueprint, events } = hm;
  const centerMidi = 68 + Math.round((blueprint.energy - 0.5) * 9);

  let anchorTarget = prevRhPitch ? prevRhPitch.midi : centerMidi;
  if (blueprint.sectionId === "A'" && blueprint.phrasePos === 0 && phrase1OpeningMidi !== null) {
    anchorTarget = Math.min(maxMidi - 4, phrase1OpeningMidi + (difficulty >= 3 ? 5 : 0));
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
    const ev = getActiveHarmonicEvent(events, beatOffset);

    if (cell.isRest) {
      notes.push(makeRest(cell.duration));
      beatOffset += durBeats;
      continue;
    }

    let nextPitch: NotePitch;
    if (cell.tieStop) {
      nextPitch = lastSounded;
    } else if (i === 0) {
      nextPitch = lastSounded;
    } else if (needsRecovery) {
      nextPitch = stepScaleForEvent(lastSounded, recoveryDir, keyKey, ev, rhMinMidi, maxMidi);
      needsRecovery = false;
    } else if (cell.motion === 'chromaticApproach' && difficulty >= 3) {
      const chrom = getChromaticLowerNeighbor(lastSounded, keyKey, rhMinMidi, maxMidi);
      nextPitch = chrom || stepScaleForEvent(lastSounded, -1, keyKey, ev, rhMinMidi, maxMidi);
    } else if (cell.motion === 'anchor') {
      nextPitch = getClosestChordTone(lastSounded.midi, ev.chord.pitches, rhMinMidi, maxMidi);
    } else if (cell.motion === 'chordStep') {
      nextPitch = stepChordToneBounded(lastSounded, ev.chord.pitches, cell.delta ?? 1, rhMinMidi, maxMidi);
    } else {
      nextPitch = stepScaleForEvent(lastSounded, cell.delta ?? 1, keyKey, ev, rhMinMidi, maxMidi);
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

    const useDyad = Boolean(cell.allowDyad || (encourageDyads && i === 0 && !tie));
    const wantTriad = difficulty >= 3 && i === 0 && blueprint.energy >= 0.8;
    notes.push(
      makeCantabileNoteOrDyad(nextPitch, ev.chord, cell.duration, useDyad, rhMinMidi, difficulty, wantTriad, {
        tie,
        articulations: cell.articulations
      })
    );

    lastSounded = nextPitch;
    beatOffset += durBeats;
  }

  return notes;
}

export const barcarolleStyle: StyleRealizer = {
  id: 'barcarolle',
  displayName: 'Lyrical 6/8 Barcarolle / Nocturne',
  shortLabel: '6/8 Barcarolle',
  titlePrefix: 'Barcarolle Nocturne',
  tempoText: 'Andante cantabile',
  tempoByDifficulty: { 1: 48, 2: 56, 3: 64 },
  timeSignature: { beats: 6, beatType: 8, name: '6/8' },
  pedagogicalTags: ['Compound 6/8 Meter', 'Sweeping LH & Pedal', 'Cantabile Ledger Lines'],

  getPickupQuarterBeats(_timeSignature: TimeSignature, difficulty: DifficultyLevel): number {
    if (difficulty === 1) return 0;
    return Math.random() < 0.4 ? 0.5 : 0;
  },

  realizePiece(
    harmonicMeasures: HarmonicMeasure[],
    timeSignature: TimeSignature,
    keyKey: string,
    difficulty: DifficultyLevel
  ): MeasureData[] {
    const measures: MeasureData[] = [];
    const lhBassMin = difficulty === 1 ? 43 : difficulty === 2 ? 36 : 33;
    const lhMax = difficulty === 1 ? 59 : difficulty === 2 ? 60 : 62;
    const baseRhMin = difficulty === 1 ? 60 : 58;
    const rhMaxMidi = difficulty === 1 ? 78 : difficulty === 2 ? 82 : 84;

    const eligibleMotifs = BARCAROLLE_MOTIFS.filter(
      m => m.minDifficulty <= difficulty && (m.maxDifficulty === undefined || difficulty <= m.maxDifficulty)
    );
    const motifA = pick(eligibleMotifs);
    const altMotifs = eligibleMotifs.filter(m => m.id !== motifA.id);
    const motifB = altMotifs.length > 0 ? pick(altMotifs) : motifA;

    const usePhrase2BoatSway = Math.random() < 0.55;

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
        const res = realizeBarcarolleLhMelodyBar(hm, keyKey, prevLhMelPitch, prevRhAccomp);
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

      let lhTexture: BarcarolleLhTexture = 'sweep';
      if (blueprint.sectionId === 'B') {
        lhTexture = 'boatSway';
      } else if (
        blueprint.sectionId === "A'" &&
        usePhrase2BoatSway &&
        (blueprint.phrasePos === 0 || blueprint.phrasePos === 1)
      ) {
        lhTexture = 'boatSway';
      }

      const lhResult = realizeBarcarolleLhMeasure(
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

      const activeMotif = blueprint.sectionId === 'B' ? motifB : motifA;
      const echo = phraseEcho(activeMotif, blueprint, timeSignature);
      let trebleNotes: NoteData[];
      if (blueprint.isFinal || blueprint.motivicRole === 'cadence') {
        trebleNotes = realizeBarcarolleCadenceRh(hm, keyKey, prevRhPitch, difficulty, dynamicRhMin, rhMaxMidi);
      } else if (blueprint.motivicRole === 'continuation' && !echo) {
        const isPreFinalDrive = i === harmonicMeasures.length - 2;
        trebleNotes = realizeBarcarolleContinuationRh(
          hm,
          keyKey,
          prevRhPitch,
          difficulty,
          dynamicRhMin,
          rhMaxMidi,
          isPreFinalDrive
        );
      } else {
        const encourageDyads =
          difficulty >= 2 && (blueprint.sectionId === "A'" || blueprint.sectionId === 'B' || blueprint.sectionId === "A''");
        trebleNotes = realizeBarcarolleMotifRh(
          echo ?? developPhrase(activeMotif, blueprint, timeSignature),
          hm,
          keyKey,
          prevRhPitch,
          phrase1OpeningMidi,
          difficulty,
          dynamicRhMin,
          rhMaxMidi,
          encourageDyads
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
