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
  createPitch,
  getChordTonesInRange,
  getClosestChordTone,
  getKeyInfo,
  getScaleDegreePitch,
  stepOffsetToPitch
} from '../pitchUtils';

// Strict hand separation: LH never exceeds B3, RH never dips below C4
const LH_MAX_MIDI = 59; // B3
const RH_MIN_MIDI = 60; // C4

type BarcarolleLhTexture = 'sweep' | 'boatSway';

interface BarcarolleMotifCell {
  duration: NoteDuration;
  isRest?: boolean;
  tieStart?: boolean;
  tieStop?: boolean;
  motion: 'anchor' | 'chordStep' | 'scaleStep';
  delta?: number;
  allowDyad?: boolean;
  articulations?: ArticulationType[];
}

interface BarcarolleMotif {
  id: string;
  minDifficulty: DifficultyLevel;
  maxDifficulty?: DifficultyLevel;
  cells: BarcarolleMotifCell[];
}

// Curated 6/8 Barcarolle & Nocturne RH motifs (Mendelssohn / Chopin / Offenbach).
// Every motif sums to exactly 3.0 quarter beats (6 eighth notes) and anchors macro-beats 1 (0.0) and 2 (1.5).
const BARCAROLLE_MOTIFS: BarcarolleMotif[] = [
  // --- Level 1: Cantabile 6/8 Foundations ---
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

  // --- Level 2: Lyrical Ties, Flowing 6/8 & Warm Venetian Dyads ---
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

  // --- Level 3: Siciliano Dotted-8th+16th, Nocturne Turns & Duet 3rds/6ths ---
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

function getScaleModeForBarcarolle(
  functionName: string,
  isMinor: boolean,
  stepDir: number
): ScaleMode {
  if (!isMinor) return 'natural';
  if (functionName.startsWith('V') || functionName.startsWith('vii')) {
    return stepDir > 0 ? 'melodic' : 'harmonic';
  }
  return 'natural';
}

/**
 * Steps diatonically within [minMidi, maxMidi] without octave-teleporting,
 * avoids augmented 2nds in minor keys, and preserves secondary-dominant / borrowed-chord accidentals.
 */
function stepBarcarolleScale(
  current: NotePitch,
  stepDelta: number,
  keyKey: string,
  ev: HarmonicEvent,
  minMidi: number,
  maxMidi: number
): NotePitch {
  if (stepDelta === 0) return current;
  const keyInfo = getKeyInfo(keyKey);
  const mode = getScaleModeForBarcarolle(ev.functionName, keyInfo.isMinor, stepDelta);

  let next = stepOffsetToPitch(current, stepDelta, keyKey, mode);

  // Avoid melodic augmented 2nd (3 semitones for a single diatonic step in minor)
  if (keyInfo.isMinor && Math.abs(stepDelta) === 1 && Math.abs(next.midi - current.midi) === 3) {
    const altMode: ScaleMode = stepDelta > 0 ? 'melodic' : 'natural';
    next = stepOffsetToPitch(current, stepDelta, keyKey, altMode);
  }

  // Reflect direction if crossing range bounds instead of octave-wrapping
  if (next.midi < minMidi || next.midi > maxMidi) {
    const altMode = getScaleModeForBarcarolle(ev.functionName, keyInfo.isMinor, -stepDelta);
    const reflected = stepOffsetToPitch(current, -stepDelta, keyKey, altMode);
    if (reflected.midi >= minMidi && reflected.midi <= maxMidi) {
      return reflected;
    }
    return current;
  }

  // Preserve chromatic chord tones (e.g. F# in V/V, G# in V/vi, Ab in borrowed minor iv)
  if (ev.functionName.includes('/') || ev.functionName === 'iv') {
    const matchingChordTone = ev.chord.pitches.find(cp => cp.step === next.step);
    if (matchingChordTone && (matchingChordTone.alter || 0) !== (next.alter || 0)) {
      const adjusted = createPitch(next.step, matchingChordTone.alter || 0, next.octave);
      if (adjusted.midi >= minMidi && adjusted.midi <= maxMidi) {
        return adjusted;
      }
    }
  }

  return next;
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

/**
 * Optionally enriches a cantabile RH note with a warm Barcarolle 3rd or 6th below it,
 * strictly keeping both notes >= RH_MIN_MIDI (C4) and span <= 9 semitones.
 */
function makeCantabileNoteOrDyad(
  topPitch: NotePitch,
  chord: ChordDefinition,
  duration: NoteDuration,
  allowDyad: boolean,
  difficulty: DifficultyLevel,
  opts?: { tie?: NoteData['tie']; articulations?: ArticulationType[] }
): NoteData {
  if (!allowDyad || difficulty < 2 || opts?.tie) {
    return makeNote(topPitch, duration, opts);
  }

  const belowCandidates = getChordTonesInRange(
    chord.pitches,
    Math.max(RH_MIN_MIDI, topPitch.midi - 9),
    topPitch.midi - 3
  );
  if (belowCandidates.length === 0) {
    return makeNote(topPitch, duration, opts);
  }

  // Prefer a warm 3rd or 4th/6th below the melody
  const preferred = belowCandidates.reduce((best, c) => {
    const dCurr = topPitch.midi - c.midi;
    const dBest = topPitch.midi - best.midi;
    const scoreCurr = dCurr === 3 || dCurr === 4 ? 0 : dCurr === 8 || dCurr === 9 ? 1 : 2;
    const scoreBest = dBest === 3 || dBest === 4 ? 0 : dBest === 8 || dBest === 9 ? 1 : 2;
    return scoreCurr < scoreBest ? c : best;
  });

  return makeChord([preferred, topPitch], duration, opts);
}

/**
 * Builds an accurate, strictly LH-bounded (<= B3) 6/8 Barcarolle arpeggio using exact chord tones
 * (fixing the diminished-5th bug and eliminating LH/RH thumb collisions).
 */
function buildOpenSweepPitches(
  chord: ChordDefinition,
  prevBassMidi: number | null,
  difficulty: DifficultyLevel
): { pattern: NotePitch[]; bassMidi: number } {
  const respectInversion = difficulty >= 2;
  // Choose bass in C2..G#2 for L3 10th sweeps, or D2..A2 for L2 octave sweeps
  const bassMax = difficulty === 3 ? 44 : 46;
  const bass = chooseBassNote(chord, prevBassMidi, 36, bassMax, respectInversion);

  // Collect exact chord tones strictly above bass and <= LH_MAX_MIDI (59 = B3)
  const fifthPitchClass = chord.pitches[2] || chord.pitches[1] || chord.pitches[0];
  const thirdPitchClass = chord.pitches[1] || chord.pitches[0];
  const rootPitchClass = chord.pitches[0];

  // Pick the chord's true 5th (diminished for ii°/vii°, perfect for major/minor) above bass
  const fifthCandidates = getChordTonesInRange([fifthPitchClass], bass.midi + 3, LH_MAX_MIDI);
  const mid =
    fifthCandidates[0] ||
    getChordTonesInRange(chord.pitches, bass.midi + 3, LH_MAX_MIDI)[0] ||
    bass;

  // Next tone above mid (octave of bass or root/3rd) strictly <= B3
  const upperPool = getChordTonesInRange(
    [rootPitchClass, thirdPitchClass, fifthPitchClass],
    mid.midi + 2,
    LH_MAX_MIDI
  );
  const octaveOfBass = getChordTonesInRange([bass], bass.midi + 12, LH_MAX_MIDI)[0];
  const high = octaveOfBass || upperPool[0] || mid;

  if (difficulty === 3) {
    // Classic Chopin/Mendelssohn Nocturne 10th sweep: 1 - 5 - 8 - 10 - 8 - 5 (strictly <= B3!)
    const tenthCandidates = getChordTonesInRange([thirdPitchClass], high.midi + 2, LH_MAX_MIDI);
    const tenth = tenthCandidates[0];
    if (tenth && tenth.midi - bass.midi <= 17) {
      return {
        pattern: [bass, mid, high, tenth, high, mid],
        bassMidi: bass.midi
      };
    }

    // Fallback when 10th would exceed B3: rich 4-tone Nocturne wave staying strictly <= B3
    const altTop = upperPool[upperPool.length - 1] || high;
    if (altTop.midi > high.midi) {
      return {
        pattern: [bass, mid, high, altTop, high, mid],
        bassMidi: bass.midi
      };
    }
  }

  // L2 (and L3 fallback): sweeping 1 - 5 - 8 - 5 - 8 - 5 rocking wave
  return {
    pattern: [bass, mid, high, mid, high, mid],
    bassMidi: bass.midi
  };
}

function realizeBarcarolleLhMeasure(
  hm: HarmonicMeasure,
  prevBassMidi: number | null,
  prevVoicing: NotePitch[] | null,
  texture: BarcarolleLhTexture,
  difficulty: DifficultyLevel
): { notes: NoteData[]; nextBassMidi: number | null; nextVoicing: NotePitch[] | null } {
  const { blueprint, events } = hm;
  const lhMinMidi = difficulty === 1 ? 43 : 36;
  const respectInversion = difficulty >= 2;

  // --- Final Bar: warm root + true fifth dotted-half chord (strictly <= B3) ---
  if (blueprint.isFinal) {
    const chord = events[0].chord;
    const root = chooseBassNote(chord, prevBassMidi, lhMinMidi, 48, false);
    const fifthPitchClass = chord.pitches[2] || chord.pitches[1];
    const fifth = fifthPitchClass
      ? getChordTonesInRange([fifthPitchClass], root.midi + 5, Math.min(LH_MAX_MIDI, root.midi + 7))[0]
      : undefined;

    return {
      notes: fifth ? [makeChord([root, fifth], 'dotted-half')] : [makeNote(root, 'dotted-half')],
      nextBassMidi: root.midi,
      nextVoicing: prevVoicing
    };
  }

  // --- Internal Cadence Bar (bar 4, 12...): coordinated breath rest on 6th eighth ---
  if (blueprint.motivicRole === 'cadence') {
    const chord = events[0].chord;
    if (difficulty === 1) {
      const v = voiceClosePosition(chord, prevVoicing, 43, LH_MAX_MIDI, 3, false);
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

    const { pattern, bassMidi } = buildOpenSweepPitches(chord, prevBassMidi, difficulty);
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

  // --- Split-Harmony 6/8 Bar (e.g. ii6|V7, I64|V7): 3 eighths on chord 1 + 3 eighths on chord 2 ---
  if (events.length === 2) {
    const v1 = voiceClosePosition(events[0].chord, prevVoicing, 43, LH_MAX_MIDI, 3, respectInversion);
    const v2 = voiceClosePosition(events[1].chord, v1, 43, LH_MAX_MIDI, 3, respectInversion);
    const notes = [
      v1[0],
      v1[1] || v1[0],
      v1[2] || v1[1] || v1[0],
      v2[0],
      v2[1] || v2[0],
      v2[2] || v2[1] || v2[0]
    ].map(p => makeNote(p, 'eighth'));

    return {
      notes,
      nextBassMidi: v2[0].midi,
      nextVoicing: v2
    };
  }

  // --- Standard 1-Chord 6/8 Bar ---
  const chord = events[0].chord;

  // Venetian Boat-Sway contrast texture (quarter bass + eighth upper dyad, twice per bar)
  if (texture === 'boatSway') {
    const v = voiceClosePosition(chord, prevVoicing, 43, LH_MAX_MIDI, 3, respectInversion);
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

  // L1 primary texture: comfortable close-position rocking 6/8 strictly <= B3
  if (difficulty === 1) {
    const v = voiceClosePosition(chord, prevVoicing, 43, LH_MAX_MIDI, 3, false);
    const [l, m, h] = [v[0], v[1] || v[0], v[2] || v[1] || v[0]];
    return {
      notes: [l, m, h, m, h, m].map(p => makeNote(p, 'eighth')),
      nextBassMidi: l.midi,
      nextVoicing: v
    };
  }

  // L2 & L3 primary texture: sweeping open-position Barcarolle / Nocturne arpeggio
  const { pattern, bassMidi } = buildOpenSweepPitches(chord, prevBassMidi, difficulty);
  return {
    notes: pattern.map(p => makeNote(p, 'eighth')),
    nextBassMidi: bassMidi,
    nextVoicing: prevVoicing
  };
}

/**
 * Realizes a lyrical 6/8 continuation bar (bar 3 / bar 7) with gentle rhythmic momentum
 * and proper split-harmony & leading-tone cadential drive.
 */
function realizeBarcarolleContinuationRh(
  hm: HarmonicMeasure,
  keyKey: string,
  prevRhPitch: NotePitch | null,
  difficulty: DifficultyLevel,
  maxMidi: number,
  isPreFinalDrive: boolean
): NoteData[] {
  const { blueprint, events } = hm;
  const keyInfo = getKeyInfo(keyKey);
  const ev1 = getActiveHarmonicEvent(events, 0);
  const ev2 = getActiveHarmonicEvent(events, 1.5);
  const centerMidi = 68 + Math.round((blueprint.energy - 0.5) * 6);
  const startTarget = prevRhPitch ? prevRhPitch.midi + (blueprint.energy > 0.65 ? 2 : 0) : centerMidi;

  const n1 = getClosestChordTone(startTarget, ev1.chord.pitches, RH_MIN_MIDI, maxMidi);
  const dir: 1 | -1 = n1.midi > maxMidi - 5 ? -1 : 1;

  // Pre-final drive (bar 7 / 15 / 31): flow smoothly into the leading tone on the 6th eighth!
  if (isPreFinalDrive) {
    const leadingToneBase = getScaleDegreePitch(
      keyKey,
      7,
      4,
      keyInfo.isMinor ? 'harmonic' : 'natural'
    );
    const leadingTone = getClosestChordTone(n1.midi, [leadingToneBase], RH_MIN_MIDI, maxMidi - 2);
    const n4 = getClosestChordTone(
      leadingTone.midi + 2,
      ev2.chord.pitches,
      RH_MIN_MIDI,
      maxMidi
    );

    if (difficulty === 1) {
      const n2 = stepBarcarolleScale(n1, dir, keyKey, ev1, RH_MIN_MIDI, maxMidi);
      return [
        makeNote(n1, 'quarter'),
        makeNote(n2, 'eighth'),
        makeNote(n4, 'quarter'),
        makeNote(leadingTone, 'eighth')
      ];
    }

    const n2 = stepBarcarolleScale(n1, dir, keyKey, ev1, RH_MIN_MIDI, maxMidi);
    const n3 = stepBarcarolleScale(n2, -dir, keyKey, ev1, RH_MIN_MIDI, maxMidi);
    const n5 = stepBarcarolleScale(n4, -1, keyKey, ev2, RH_MIN_MIDI, maxMidi);

    if (difficulty === 3) {
      // Expressive Siciliano pre-cadential sigh into leading tone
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

  // Standard bar 3 continuation: lyrical 6/8 arch over beats 1-3 & 4-6
  const n2 = stepBarcarolleScale(n1, dir, keyKey, ev1, RH_MIN_MIDI, maxMidi);
  const n3 = stepBarcarolleScale(n2, dir, keyKey, ev1, RH_MIN_MIDI, maxMidi);
  const n4 = getClosestChordTone(n3.midi, ev2.chord.pitches, RH_MIN_MIDI, maxMidi);
  const n5 = stepBarcarolleScale(n4, -dir, keyKey, ev2, RH_MIN_MIDI, maxMidi);

  if (difficulty === 1) {
    return [
      makeNote(n1, 'eighth'),
      makeNote(n2, 'eighth'),
      makeNote(n3, 'eighth'),
      makeNote(n4, 'quarter'),
      makeNote(n5, 'eighth')
    ];
  }

  const n6 = stepBarcarolleScale(n5, -dir, keyKey, ev2, RH_MIN_MIDI, maxMidi);
  return [
    makeNote(n1, 'eighth'),
    makeNote(n2, 'eighth'),
    makeNote(n3, 'eighth'),
    makeNote(n4, 'eighth'),
    makeNote(n5, 'eighth'),
    makeNote(n6, 'eighth')
  ];
}

/**
 * Realizes a clean, consonant 6/8 Barcarolle cadence bar (internal HC/AC or final PAC).
 * Fixes the unresolved dotted-quarter dissonance on beat 1!
 */
function realizeBarcarolleCadenceRh(
  hm: HarmonicMeasure,
  keyKey: string,
  prevRhPitch: NotePitch | null,
  difficulty: DifficultyLevel,
  maxMidi: number
): NoteData[] {
  const { blueprint, events } = hm;
  const ev = events[events.length - 1];
  const chord = ev.chord;
  const centerMidi = 67 + Math.round((blueprint.energy - 0.5) * 6);

  // --- Final Measure: clean tonic dotted-half (with warm 3rd/6th dyad at L2-L3) ---
  if (blueprint.isFinal) {
    const tonicBase = getScaleDegreePitch(keyKey, 1, 5, 'natural');
    const goalTonic = prevRhPitch
      ? getClosestChordTone(prevRhPitch.midi, [chord.pitches[0]], RH_MIN_MIDI, maxMidi)
      : getClosestChordTone(tonicBase.midi, [chord.pitches[0]], RH_MIN_MIDI, maxMidi);

    return [
      makeCantabileNoteOrDyad(goalTonic, chord, 'dotted-half', difficulty >= 2, difficulty)
    ];
  }

  // --- Internal Half Cadence (V) or Internal Authentic Cadence (I / i) ---
  // Both macro-beat 1 and macro-beat 2 land on consonant chord tones of the cadence chord!
  const goalToneClass =
    blueprint.cadenceType === 'half'
      ? chord.pitches[1] || chord.pitches[0] // 3rd (leading tone) or root of V
      : chord.pitches[0]; // tonic

  const goalPitch = getClosestChordTone(
    prevRhPitch ? prevRhPitch.midi : centerMidi,
    [goalToneClass],
    RH_MIN_MIDI,
    maxMidi
  );

  // Start beat 1 on a neighboring chord tone (or 1 step above goal if consonant) and resolve cleanly to goalPitch on beat 4
  const beat1ChordTone = getClosestChordTone(
    prevRhPitch ? prevRhPitch.midi : goalPitch.midi + 3,
    chord.pitches,
    RH_MIN_MIDI,
    maxMidi
  );

  if (difficulty === 1) {
    return [
      makeNote(beat1ChordTone, 'dotted-quarter'),
      makeNote(goalPitch, 'quarter'),
      makeRest('eighth')
    ];
  }

  // L2-L3: lyrical 6/8 sigh (quarter chord tone -> eighth passing tone -> quarter cadence goal -> eighth breath rest)
  const stepDir = goalPitch.midi > beat1ChordTone.midi ? 1 : -1;
  const passing = stepBarcarolleScale(beat1ChordTone, stepDir, keyKey, ev, RH_MIN_MIDI, maxMidi);

  return [
    makeCantabileNoteOrDyad(beat1ChordTone, chord, 'quarter', difficulty >= 3, difficulty, {
      articulations: ['tenuto']
    }),
    makeNote(passing, 'eighth'),
    makeCantabileNoteOrDyad(goalPitch, chord, 'quarter', difficulty >= 2, difficulty),
    makeRest('eighth')
  ];
}

function realizeBarcarolleMotifRh(
  motif: BarcarolleMotif,
  hm: HarmonicMeasure,
  keyKey: string,
  prevRhPitch: NotePitch | null,
  phrase1OpeningMidi: number | null,
  difficulty: DifficultyLevel,
  maxMidi: number,
  encourageDyads: boolean
): NoteData[] {
  const { blueprint, events } = hm;
  const centerMidi = 67 + Math.round((blueprint.energy - 0.5) * 8);

  let anchorTarget = prevRhPitch ? prevRhPitch.midi : centerMidi;
  if (blueprint.sectionId === "A'" && blueprint.phrasePos === 0 && phrase1OpeningMidi !== null) {
    // Parallel Period echo in Phrase 2 (lifted gently by a 3rd if high energy)
    anchorTarget = phrase1OpeningMidi;
  } else if (blueprint.motivicRole === 'sequence') {
    const shift = blueprint.energy >= 0.6 ? 3 : 2;
    anchorTarget =
      (prevRhPitch ? prevRhPitch.midi : centerMidi) +
      (anchorTarget > maxMidi - 6 ? -shift : shift);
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
      nextPitch = stepBarcarolleScale(lastSounded, recoveryDir, keyKey, ev, RH_MIN_MIDI, maxMidi);
      needsRecovery = false;
    } else if (cell.motion === 'anchor') {
      nextPitch = getClosestChordTone(lastSounded.midi, ev.chord.pitches, RH_MIN_MIDI, maxMidi);
    } else if (cell.motion === 'chordStep') {
      nextPitch = stepChordToneBounded(
        lastSounded,
        ev.chord.pitches,
        cell.delta ?? 1,
        RH_MIN_MIDI,
        maxMidi
      );
    } else {
      nextPitch = stepBarcarolleScale(
        lastSounded,
        cell.delta ?? 1,
        keyKey,
        ev,
        RH_MIN_MIDI,
        maxMidi
      );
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
    notes.push(
      makeCantabileNoteOrDyad(nextPitch, ev.chord, cell.duration, useDyad, difficulty, {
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
  tempoByDifficulty: { 1: 48, 2: 56, 3: 64 }, // Dotted-quarter BPM in 6/8
  timeSignature: { beats: 6, beatType: 8, name: '6/8' },
  pedagogicalTags: ['Compound 6/8 Meter', 'Sweeping LH Arpeggios', 'Cantabile Phrasing'],

  realizePiece(
    harmonicMeasures: HarmonicMeasure[],
    timeSignature: TimeSignature,
    keyKey: string,
    difficulty: DifficultyLevel
  ): MeasureData[] {
    const measures: MeasureData[] = [];
    const rhMaxMidi = difficulty === 1 ? 76 : 82;

    const eligibleMotifs = BARCAROLLE_MOTIFS.filter(
      m => m.minDifficulty <= difficulty && (m.maxDifficulty === undefined || difficulty <= m.maxDifficulty)
    );
    const motifA = pick(eligibleMotifs);
    const altMotifs = eligibleMotifs.filter(m => m.id !== motifA.id);
    const motifB = altMotifs.length > 0 ? pick(altMotifs) : motifA;

    // Subtle Phrase 2 LH textural contrast so even 8-bar pieces breathe and evolve
    const usePhrase2BoatSway = Math.random() < 0.55;

    let prevBassMidi: number | null = null;
    let prevVoicing: NotePitch[] | null = null;
    let prevRhPitch: NotePitch | null = null;
    let phrase1OpeningMidi: number | null = null;

    for (let i = 0; i < harmonicMeasures.length; i++) {
      const hm = harmonicMeasures[i];
      const { blueprint } = hm;

      // Choose LH texture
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

      // Realize LH
      const lhResult = realizeBarcarolleLhMeasure(hm, prevBassMidi, prevVoicing, lhTexture, difficulty);
      prevBassMidi = lhResult.nextBassMidi;
      prevVoicing = lhResult.nextVoicing;

      // Realize RH
      let trebleNotes: NoteData[];
      if (blueprint.isFinal || blueprint.motivicRole === 'cadence') {
        trebleNotes = realizeBarcarolleCadenceRh(hm, keyKey, prevRhPitch, difficulty, rhMaxMidi);
      } else if (blueprint.motivicRole === 'continuation') {
        const isPreFinalDrive = i === harmonicMeasures.length - 2;
        trebleNotes = realizeBarcarolleContinuationRh(
          hm,
          keyKey,
          prevRhPitch,
          difficulty,
          rhMaxMidi,
          isPreFinalDrive
        );
      } else {
        const activeMotif = blueprint.sectionId === 'B' ? motifB : motifA;
        const encourageDyads = difficulty >= 2 && (blueprint.sectionId === "A'" || blueprint.sectionId === 'B');
        trebleNotes = realizeBarcarolleMotifRh(
          activeMotif,
          hm,
          keyKey,
          prevRhPitch,
          phrase1OpeningMidi,
          difficulty,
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
