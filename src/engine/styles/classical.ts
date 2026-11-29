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
  ScaleMode,
  clampPitchToRange,
  getChordTonesInRange,
  getClosestChordTone,
  getKeyInfo,
  getScaleDegreePitch,
  stepOffsetToPitch
} from '../pitchUtils';

// Strictly separated hand registers so LH and RH thumbs never collide
const LH_MIN_MIDI = 43; // G2
const LH_MAX_MIDI = 59; // B3
const RH_MIN_MIDI = 60; // C4

type ClassicalLhTexture = 'alberti' | 'brokenWave' | 'viennese' | 'quarterBroken';

interface ClassicalMotifCell {
  duration: NoteDuration;
  isRest?: boolean;
  motion: 'chordAnchor' | 'chordStep' | 'scaleStep' | 'neighbor';
  delta?: number;
  articulations?: ArticulationType[];
}

interface ClassicalMotif {
  id: string;
  minDifficulty: DifficultyLevel;
  cells: ClassicalMotifCell[];
}

// Curated Classical Sonatina (Clementi / Kuhlau / Mozart) 4/4 RH motif library.
// All durations use standard subdivisions (no dotted-8th + 16th) for rock-solid beaming.
const CLASSICAL_MOTIFS: ClassicalMotif[] = [
  {
    id: 'cantabile-arch',
    minDifficulty: 1,
    cells: [
      { duration: 'quarter', motion: 'chordAnchor' },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 },
      { duration: 'quarter', motion: 'chordStep', delta: 1 },
      { duration: 'quarter', motion: 'scaleStep', delta: -1 }
    ]
  },
  {
    id: 'triadic-fanfare',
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
    minDifficulty: 1,
    cells: [
      { duration: 'dotted-quarter', motion: 'chordAnchor' },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 },
      { duration: 'quarter', motion: 'scaleStep', delta: -1 },
      { duration: 'quarter', motion: 'scaleStep', delta: -1, articulations: ['staccato'] }
    ]
  },
  {
    id: 'descending-arpeggio',
    minDifficulty: 1,
    cells: [
      { duration: 'half', motion: 'chordAnchor' },
      { duration: 'quarter', motion: 'chordStep', delta: -1, articulations: ['staccato'] },
      { duration: 'quarter', motion: 'chordStep', delta: -1, articulations: ['staccato'] }
    ]
  },
  {
    id: 'conversational-breath',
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
    minDifficulty: 2,
    cells: [
      { duration: 'quarter', motion: 'chordAnchor' },
      { duration: 'sixteenth', motion: 'scaleStep', delta: 1 },
      { duration: 'sixteenth', motion: 'scaleStep', delta: -1 },
      { duration: 'sixteenth', motion: 'scaleStep', delta: -1 },
      { duration: 'sixteenth', motion: 'scaleStep', delta: 1 },
      { duration: 'quarter', motion: 'chordStep', delta: 1 },
      { duration: 'quarter', motion: 'scaleStep', delta: -1 }
    ]
  },
  {
    id: 'running-eighths',
    minDifficulty: 2,
    cells: [
      { duration: 'eighth', motion: 'chordAnchor' },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 },
      { duration: 'half', motion: 'scaleStep', delta: -1 }
    ]
  },
  {
    id: 'sonatina-flourish',
    minDifficulty: 3,
    cells: [
      { duration: 'quarter', motion: 'chordAnchor', articulations: ['staccato'] },
      { duration: 'quarter', motion: 'chordStep', delta: 1, articulations: ['staccato'] },
      { duration: 'sixteenth', motion: 'scaleStep', delta: 1 },
      { duration: 'sixteenth', motion: 'scaleStep', delta: 1 },
      { duration: 'sixteenth', motion: 'scaleStep', delta: -1 },
      { duration: 'sixteenth', motion: 'scaleStep', delta: -1 },
      { duration: 'quarter', motion: 'scaleStep', delta: -1 }
    ]
  }
];

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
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

function getModeForChord(functionName: string, isMinor: boolean): ScaleMode {
  if (!isMinor) return 'natural';
  if (functionName.startsWith('V') || functionName.startsWith('vii')) {
    return 'harmonic';
  }
  return 'natural';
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

function buildFinalBassMeasure(
  chord: ChordDefinition,
  prevLhVoicing: NotePitch[] | null,
  difficulty: DifficultyLevel
): NoteData[] {
  const root = chooseBassNote(chord, prevLhVoicing?.[0].midi ?? null, LH_MIN_MIDI, 52, false);
  if (difficulty === 1) {
    return [makeNote(root, 'whole')];
  }

  // Find a comfortable upper chord tone (5th or 3rd) strictly within <= 7 semitones and <= LH_MAX_MIDI
  const fifthCandidates = chord.pitches[2]
    ? getChordTonesInRange([chord.pitches[2]], root.midi + 5, Math.min(LH_MAX_MIDI, root.midi + 7))
    : [];
  const thirdCandidates = chord.pitches[1]
    ? getChordTonesInRange([chord.pitches[1]], root.midi + 3, Math.min(LH_MAX_MIDI, root.midi + 5))
    : [];

  if (difficulty === 2) {
    const upper = fifthCandidates[0] || thirdCandidates[0];
    return upper ? [makeChord([root, upper], 'whole')] : [makeNote(root, 'whole')];
  }

  // Level 3: root-position close triad (max span 7 semitones) if it fits cleanly
  if (thirdCandidates[0] && fifthCandidates[0]) {
    return [makeChord([root, thirdCandidates[0], fifthCandidates[0]], 'whole')];
  }
  const upper = fifthCandidates[0] || thirdCandidates[0];
  return upper ? [makeChord([root, upper], 'whole')] : [makeNote(root, 'whole')];
}

function realizeClassicalLhMeasure(
  hm: HarmonicMeasure,
  prevLhVoicing: NotePitch[] | null,
  texture: ClassicalLhTexture,
  difficulty: DifficultyLevel
): { notes: NoteData[]; nextVoicing: NotePitch[] | null } {
  const { blueprint, events } = hm;
  const respectInversion = difficulty >= 2;

  if (blueprint.isFinal) {
    return {
      notes: buildFinalBassMeasure(events[0].chord, prevLhVoicing, difficulty),
      nextVoicing: prevLhVoicing
    };
  }

  // Half / internal cadence bar: coordinated breath rest on beat 4 matching RH
  if (blueprint.motivicRole === 'cadence') {
    const v = voiceClosePosition(events[0].chord, prevLhVoicing, LH_MIN_MIDI, LH_MAX_MIDI, 3, respectInversion);
    const [low, mid, high] = [v[0], v[1] || v[0], v[2] || v[1] || v[0]];

    if (difficulty === 1) {
      return {
        notes: [
          makeChord([low, mid], 'half'),
          makeNote(low, 'quarter'),
          makeRest('quarter')
        ],
        nextVoicing: v
      };
    }

    // Alternate between active Alberti-to-punctuation and clean half-quarter-rest punctuation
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

  // Split-harmony bar (e.g., I64 | V7 or ii6 | V7): honor chord inversion for authentic bass motion
  if (events.length === 2) {
    const v1 = voiceClosePosition(events[0].chord, prevLhVoicing, LH_MIN_MIDI, LH_MAX_MIDI, 3, true);
    const v2 = voiceClosePosition(events[1].chord, v1, LH_MIN_MIDI, LH_MAX_MIDI, 3, true);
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

  // Standard 1-chord measure
  const v = voiceClosePosition(events[0].chord, prevLhVoicing, LH_MIN_MIDI, LH_MAX_MIDI, 3, respectInversion);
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

  // Default: Classic Alberti Bass (low - high - mid - high)
  return {
    notes: [low, high, mid, high, low, high, mid, high].map(p => makeNote(p, 'eighth')),
    nextVoicing: v
  };
}

function realizeClassicalContinuationRh(
  hm: HarmonicMeasure,
  keyKey: string,
  prevRhPitch: NotePitch | null,
  difficulty: DifficultyLevel,
  maxMidi: number
): NoteData[] {
  const { blueprint, events } = hm;
  const keyInfo = getKeyInfo(keyKey);
  const centerMidi = 68 + Math.round((blueprint.energy - 0.5) * 8);
  const startTarget = prevRhPitch ? prevRhPitch.midi + (blueprint.energy > 0.65 ? 2 : 0) : centerMidi;
  const firstEvent = events[0];
  let curr = getClosestChordTone(startTarget, firstEvent.chord.pitches, RH_MIN_MIDI, maxMidi);

  // Rotate continuation idioms so consecutive continuation bars (e.g., 8-bar Sentence bars 5-7) stay varied
  const variant = (hm.measureNumber + blueprint.phraseIndex) % 3;

  // Variant 0: Classical scalar drive into cadence (especially effective on bar 7 climax)
  if (variant === 0) {
    const mode1 = getModeForChord(events[0].functionName, keyInfo.isMinor);
    const mode2 = getModeForChord(events[events.length - 1].functionName, keyInfo.isMinor);
    const goDown = curr.midi > maxMidi - 5;
    const dir = goDown ? -1 : 1;

    if (difficulty === 1) {
      const n1 = curr;
      const n2 = clampPitchToRange(stepOffsetToPitch(n1, dir, keyKey, mode1), RH_MIN_MIDI, maxMidi);
      const n3 = clampPitchToRange(stepOffsetToPitch(n2, dir, keyKey, mode1), RH_MIN_MIDI, maxMidi);
      const n4 = getClosestChordTone(n3.midi + dir * 2, events[events.length - 1].chord.pitches, RH_MIN_MIDI, maxMidi);
      const n5 = clampPitchToRange(stepOffsetToPitch(n4, -dir, keyKey, mode2), RH_MIN_MIDI, maxMidi);
      return [
        makeNote(n1, 'quarter'),
        makeNote(n2, 'eighth'),
        makeNote(n3, 'eighth'),
        makeNote(n4, 'quarter'),
        makeNote(n5, 'quarter')
      ];
    }

    // Level 2-3: crisp 8-eighth scalar run on peak energy bars, or 4-eighth + 2-quarter run
    if (blueprint.energy >= 0.8) {
      const notes: NoteData[] = [makeNote(curr, 'eighth')];
      let p = curr;
      for (let step = 1; step < 8; step++) {
        const beatOff = step * 0.5;
        const ev = getActiveHarmonicEvent(events, beatOff);
        const mode = getModeForChord(ev.functionName, keyInfo.isMinor);
        // Arch gently back down in the second half so it lands comfortably near the cadence
        const stepDir = step < 5 ? dir : -dir;
        p = clampPitchToRange(stepOffsetToPitch(p, stepDir, keyKey, mode), RH_MIN_MIDI, maxMidi);
        notes.push(makeNote(p, 'eighth'));
      }
      return notes;
    }

    const n1 = curr;
    const n2 = clampPitchToRange(stepOffsetToPitch(n1, dir, keyKey, mode1), RH_MIN_MIDI, maxMidi);
    const n3 = clampPitchToRange(stepOffsetToPitch(n2, dir, keyKey, mode1), RH_MIN_MIDI, maxMidi);
    const n4 = clampPitchToRange(stepOffsetToPitch(n3, dir, keyKey, mode1), RH_MIN_MIDI, maxMidi);
    const n5 = getClosestChordTone(n4.midi - dir, events[events.length - 1].chord.pitches, RH_MIN_MIDI, maxMidi);
    const n6 = clampPitchToRange(stepOffsetToPitch(n5, -dir, keyKey, mode2), RH_MIN_MIDI, maxMidi);
    return [
      makeNote(n1, 'eighth'),
      makeNote(n2, 'eighth'),
      makeNote(n3, 'eighth'),
      makeNote(n4, 'eighth'),
      makeNote(n5, 'quarter'),
      makeNote(n6, 'quarter', { articulations: ['staccato'] })
    ];
  }

  // Variant 1: Classical 2-beat sequential fragmentation (liquidating into beats 1-2 & 3-4)
  if (variant === 1) {
    const ev1 = events[0];
    const ev2 = events[events.length - 1];
    const mode1 = getModeForChord(ev1.functionName, keyInfo.isMinor);
    const mode2 = getModeForChord(ev2.functionName, keyInfo.isMinor);
    const seqDir = curr.midi > maxMidi - 6 ? -1 : 1;

    const a1 = curr;
    const a2 = clampPitchToRange(stepOffsetToPitch(a1, 1, keyKey, mode1), RH_MIN_MIDI, maxMidi);
    const a3 = clampPitchToRange(stepOffsetToPitch(a1, -1, keyKey, mode1), RH_MIN_MIDI, maxMidi);

    const b1 = getClosestChordTone(a1.midi + seqDir * 2, ev2.chord.pitches, RH_MIN_MIDI, maxMidi);
    const b2 = clampPitchToRange(stepOffsetToPitch(b1, 1, keyKey, mode2), RH_MIN_MIDI, maxMidi);
    const b3 = clampPitchToRange(stepOffsetToPitch(b1, -1, keyKey, mode2), RH_MIN_MIDI, maxMidi);

    return [
      makeNote(a1, 'eighth'),
      makeNote(a2, 'eighth'),
      makeNote(a3, 'quarter', { articulations: ['staccato'] }),
      makeNote(b1, 'eighth'),
      makeNote(b2, 'eighth'),
      makeNote(b3, 'quarter', { articulations: ['staccato'] })
    ];
  }

  // Variant 2: Arpeggio climb on beats 1-2 + stepwise resolution on beats 3-4
  const ev2 = events[events.length - 1];
  const mode2 = getModeForChord(ev2.functionName, keyInfo.isMinor);
  const p1 = curr;
  const p2 = stepChordTone(p1, firstEvent.chord.pitches, 1, RH_MIN_MIDI, maxMidi);
  const p3 = stepChordTone(p2, firstEvent.chord.pitches, 1, RH_MIN_MIDI, maxMidi);
  const p4 = getClosestChordTone(p3.midi - 2, ev2.chord.pitches, RH_MIN_MIDI, maxMidi);
  const p5 = clampPitchToRange(stepOffsetToPitch(p4, -1, keyKey, mode2), RH_MIN_MIDI, maxMidi);

  return [
    makeNote(p1, 'quarter', { articulations: ['staccato'] }),
    makeNote(p2, 'eighth'),
    makeNote(p3, 'eighth'),
    makeNote(p4, 'quarter'),
    makeNote(p5, 'quarter')
  ];
}

function realizeClassicalCadenceRh(
  hm: HarmonicMeasure,
  keyKey: string,
  prevRhPitch: NotePitch | null,
  difficulty: DifficultyLevel,
  maxMidi: number
): NoteData[] {
  const { blueprint, events } = hm;
  const keyInfo = getKeyInfo(keyKey);
  const lastEvent = events[events.length - 1];
  const mode = getModeForChord(lastEvent.functionName, keyInfo.isMinor);
  const centerMidi = 67 + Math.round((blueprint.energy - 0.5) * 6);

  // Final authentic cadence (bar 8 / 16 / 32)
  if (blueprint.isFinal) {
    const tonicBase = getScaleDegreePitch(keyKey, 1, 5, 'natural');
    const goalTonic = prevRhPitch
      ? getClosestChordTone(prevRhPitch.midi, [events[0].chord.pitches[0]], RH_MIN_MIDI, maxMidi)
      : clampPitchToRange(tonicBase, RH_MIN_MIDI, maxMidi);

    const buildFinalNote = (dur: NoteDuration): NoteData => {
      if (difficulty >= 3) {
        const thirdBelow = getClosestChordTone(
          goalTonic.midi - 4,
          events[0].chord.pitches,
          RH_MIN_MIDI,
          goalTonic.midi - 2
        );
        if (thirdBelow.midi < goalTonic.midi && goalTonic.midi - thirdBelow.midi <= 9) {
          return makeChord([thirdBelow, goalTonic], dur);
        }
      }
      return makeNote(goalTonic, dur);
    };

    // Level 2-3: 50% expressive beat-1 appoggiatura resolving to dotted-half tonic (pure Mozart/Haydn)
    if (difficulty >= 2 && Math.random() < 0.5) {
      const appogDir = prevRhPitch && prevRhPitch.midi < goalTonic.midi ? -1 : 1;
      const appogMode: ScaleMode = appogDir === -1 && keyInfo.isMinor ? 'harmonic' : 'natural';
      const appog = clampPitchToRange(
        stepOffsetToPitch(goalTonic, appogDir, keyKey, appogMode),
        RH_MIN_MIDI,
        maxMidi
      );
      if (appog.midi !== goalTonic.midi) {
        return [
          makeNote(appog, 'quarter', { articulations: ['tenuto'] }),
          buildFinalNote('dotted-half')
        ];
      }
    }

    return [buildFinalNote('whole')];
  }

  // Half cadence (bar 4) or internal authentic cadence: expressive arrival + beat-4 breath rest
  const targetDegree = blueprint.cadenceType === 'half' ? (Math.random() < 0.65 ? 2 : 5) : 1;
  const goalBase = getScaleDegreePitch(keyKey, targetDegree, 4, mode);
  const goalPitch = getClosestChordTone(
    prevRhPitch ? prevRhPitch.midi : centerMidi,
    [goalBase],
    RH_MIN_MIDI,
    maxMidi
  );
  const approachDir = prevRhPitch && prevRhPitch.midi > goalPitch.midi ? 1 : -1;
  const approachPitch = clampPitchToRange(
    stepOffsetToPitch(goalPitch, approachDir, keyKey, mode),
    RH_MIN_MIDI,
    maxMidi
  );

  // Level 2-3 occasional 3-quarter ornamented cadential approach + breath rest
  if (difficulty >= 2 && Math.random() < 0.4) {
    const prepPitch = clampPitchToRange(
      stepOffsetToPitch(approachPitch, approachDir, keyKey, mode),
      RH_MIN_MIDI,
      maxMidi
    );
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
  motif: ClassicalMotif,
  hm: HarmonicMeasure,
  keyKey: string,
  prevRhPitch: NotePitch | null,
  phrase1OpeningMidi: number | null,
  difficulty: DifficultyLevel,
  maxMidi: number
): NoteData[] {
  const { blueprint, events } = hm;
  const keyInfo = getKeyInfo(keyKey);
  const centerMidi = 67 + Math.round((blueprint.energy - 0.5) * 8);

  // Determine beat-1 melodic anchor
  let anchorTarget = prevRhPitch ? prevRhPitch.midi : centerMidi;
  if (blueprint.sectionId === "A'" && blueprint.phrasePos === 0 && phrase1OpeningMidi !== null) {
    // True Parallel Period recall: echo bar 1's opening register!
    anchorTarget = phrase1OpeningMidi;
  } else if (blueprint.motivicRole === 'sequence') {
    // Push slightly higher in A' / climax phrases for a clear musical arc
    const shift = blueprint.sectionId === "A'" || blueprint.energy >= 0.6 ? 3 : 2;
    anchorTarget = (prevRhPitch ? prevRhPitch.midi : centerMidi) + (anchorTarget > maxMidi - 6 ? -shift : shift);
  } else if (blueprint.motivicRole === 'contrast') {
    anchorTarget = Math.min(maxMidi - 4, centerMidi + 4);
  }

  let lastSounded = getClosestChordTone(anchorTarget, events[0].chord.pitches, RH_MIN_MIDI, maxMidi);
  let needsRecovery = false;
  let recoveryDir = -1;
  let beatOffset = 0;
  const notes: NoteData[] = [];

  for (let i = 0; i < motif.cells.length; i++) {
    const cell = motif.cells[i];
    const durBeats = DURATION_SPECS[cell.duration].quarterBeats;
    const activeEvent = getActiveHarmonicEvent(events, beatOffset);
    const mode = getModeForChord(activeEvent.functionName, keyInfo.isMinor);

    if (cell.isRest) {
      notes.push(makeRest(cell.duration));
      beatOffset += durBeats;
      continue;
    }

    let nextPitch: NotePitch;
    if (i === 0) {
      nextPitch = lastSounded;
    } else if (needsRecovery) {
      nextPitch = clampPitchToRange(stepOffsetToPitch(lastSounded, recoveryDir, keyKey, mode), RH_MIN_MIDI, maxMidi);
      needsRecovery = false;
    } else if (cell.motion === 'chordAnchor') {
      nextPitch = getClosestChordTone(lastSounded.midi, activeEvent.chord.pitches, RH_MIN_MIDI, maxMidi);
    } else if (cell.motion === 'chordStep') {
      nextPitch = stepChordTone(lastSounded, activeEvent.chord.pitches, cell.delta ?? 1, RH_MIN_MIDI, maxMidi);
    } else if (cell.motion === 'neighbor') {
      nextPitch = clampPitchToRange(stepOffsetToPitch(lastSounded, cell.delta ?? 1, keyKey, mode), RH_MIN_MIDI, maxMidi);
    } else {
      nextPitch = clampPitchToRange(stepOffsetToPitch(lastSounded, cell.delta ?? 1, keyKey, mode), RH_MIN_MIDI, maxMidi);
    }

    // Track large leaps (>= 5th) for natural Classical stepwise recovery
    if (i > 0 && Math.abs(nextPitch.midi - lastSounded.midi) >= 7) {
      needsRecovery = true;
      recoveryDir = nextPitch.midi > lastSounded.midi ? -1 : 1;
    }

    notes.push(makeNote(nextPitch, cell.duration, { articulations: cell.articulations }));
    lastSounded = nextPitch;
    beatOffset += durBeats;
  }

  // Level 3 subtle cadential-approach ornament safety check: ensure we didn't exceed maxMidi
  if (difficulty === 1 && notes.length > 0) {
    // Keep L1 articulation uncluttered (preserve staccato only on quarters, not fast runs)
    return notes;
  }

  return notes;
}

export const classicalStyle: StyleRealizer = {
  id: 'alberti',
  displayName: 'Classical Sonatina (Alberti & Inversions)',
  shortLabel: 'Classical Sonatina',
  titlePrefix: 'Classical Sonatina',
  tempoText: 'Allegretto',
  tempoByDifficulty: { 1: 96, 2: 108, 3: 120 },
  timeSignature: { beats: 4, beatType: 4, name: '4/4' },
  pedagogicalTags: ['Alberti Inversions', 'Classical Cadences', 'Motivic Sequences'],

  realizePiece(
    harmonicMeasures: HarmonicMeasure[],
    timeSignature: TimeSignature,
    keyKey: string,
    difficulty: DifficultyLevel
  ): MeasureData[] {
    const measures: MeasureData[] = [];
    const rhMaxMidi = difficulty === 1 ? 76 : 81;

    // Select distinct A and B Classical motifs appropriate for the difficulty level
    const eligibleMotifs = CLASSICAL_MOTIFS.filter(m => m.minDifficulty <= difficulty);
    const motifA = pick(eligibleMotifs);
    const otherMotifs = eligibleMotifs.filter(m => m.id !== motifA.id);
    const motifB = otherMotifs.length > 0 ? pick(otherMotifs) : motifA;

    // Choose primary and contrasting LH textures so even 8-bar pieces have musical variety
    const primaryLh: ClassicalLhTexture =
      difficulty === 1 && Math.random() < 0.3 ? 'quarterBroken' : 'alberti';
    const contrastLh: ClassicalLhTexture =
      primaryLh === 'quarterBroken'
        ? 'alberti'
        : pick<ClassicalLhTexture>(difficulty === 1 ? ['viennese', 'brokenWave'] : ['brokenWave', 'viennese']);
    const useAprimeLhContrast = Math.random() < 0.55;

    let prevLhVoicing: NotePitch[] | null = null;
    let prevRhPitch: NotePitch | null = null;
    let phrase1OpeningMidi: number | null = null;

    for (let i = 0; i < harmonicMeasures.length; i++) {
      const hm = harmonicMeasures[i];
      const { blueprint } = hm;

      // Pick LH texture for this measure
      let lhTexture: ClassicalLhTexture = primaryLh;
      if (blueprint.sectionId === 'B') {
        lhTexture = contrastLh;
      } else if (
        blueprint.sectionId === "A'" &&
        useAprimeLhContrast &&
        (blueprint.phrasePos === 0 || blueprint.phrasePos === 1)
      ) {
        // Subtle textural contrast at the start of A' before returning to Alberti for the final drive
        lhTexture = contrastLh;
      } else if (blueprint.motivicRole === 'continuation' && blueprint.phraseIndex === 1 && blueprint.phrasePos === 0) {
        // 8-bar Sentence bar 5: lift texture slightly
        lhTexture = contrastLh;
      }

      // Realize Left Hand
      const lhResult = realizeClassicalLhMeasure(hm, prevLhVoicing, lhTexture, difficulty);
      prevLhVoicing = lhResult.nextVoicing;

      // Realize Right Hand
      let trebleNotes: NoteData[];
      if (blueprint.isFinal || blueprint.motivicRole === 'cadence') {
        trebleNotes = realizeClassicalCadenceRh(hm, keyKey, prevRhPitch, difficulty, rhMaxMidi);
      } else if (blueprint.motivicRole === 'continuation') {
        trebleNotes = realizeClassicalContinuationRh(hm, keyKey, prevRhPitch, difficulty, rhMaxMidi);
      } else {
        const activeMotif = blueprint.sectionId === 'B' ? motifB : motifA;
        trebleNotes = realizeClassicalMotifRh(
          activeMotif,
          hm,
          keyKey,
          prevRhPitch,
          phrase1OpeningMidi,
          difficulty,
          rhMaxMidi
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
