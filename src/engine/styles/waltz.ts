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
  stepOffsetToPitch
} from '../pitchUtils';

// Strict hand separation: LH stays <= B3 (59), RH stays >= C4 (60)
const LH_CHORD_MIN_MIDI = 45; // A2 (15-semitone window up to B3 for smooth voice leading)
const LH_MAX_MIDI = 59; // B3
const RH_MIN_MIDI = 60; // C4
const RH_MELODY_MIN_MIDI = 62; // D4

type WaltzLhTexture = 'oomPahPah' | 'brokenWaltz';

interface WaltzMotifCell {
  duration: NoteDuration;
  isRest?: boolean;
  motion: 'chordAnchor' | 'chordStep' | 'scaleStep';
  delta?: number;
  articulations?: ArticulationType[];
  harmonize?: boolean; // Warm Brahms/Chopin 3rd/6th dyad on expressive beats (L2-3)
}

interface WaltzMotif {
  id: string;
  minDifficulty: DifficultyLevel;
  cells: WaltzMotifCell[];
}

// Curated Romantic Waltz (Chopin / Brahms / Schubert / Tchaikovsky) 3/4 RH motif library.
// Every pattern sums to 3.0 quarter beats with clean beat-aligned beaming.
const WALTZ_MOTIFS: WaltzMotif[] = [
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

  // Level 2: soaring Romantic leaps & flowing 8th-note waltz lines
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

  // Level 3: Chopinesque turns & Brahmsian harmonized waltz melodies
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

function stepWithinRange(
  pitch: NotePitch,
  dir: number,
  keyKey: string,
  mode: ScaleMode,
  minMidi: number,
  maxMidi: number
): NotePitch {
  const candidate = stepOffsetToPitch(pitch, dir, keyKey, mode);
  if (candidate.midi >= minMidi && candidate.midi <= maxMidi) {
    return candidate;
  }
  const flipped = stepOffsetToPitch(pitch, -dir, keyKey, mode);
  if (flipped.midi >= minMidi && flipped.midi <= maxMidi) {
    return flipped;
  }
  return clampPitchToRange(candidate, minMidi, maxMidi);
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
 * Optionally adds a consonant 3rd or 6th below the melody strictly inside [C4, melody - 3].
 */
function maybeHarmonizeWaltzNote(
  melody: NotePitch,
  chord: ChordDefinition,
  duration: NoteDuration,
  opts?: { articulations?: ArticulationType[] }
): NoteData {
  const lowerCandidates = getChordTonesInRange(
    chord.pitches,
    Math.max(RH_MIN_MIDI, melody.midi - 9),
    melody.midi - 3
  );
  if (lowerCandidates.length > 0) {
    const lower = lowerCandidates[lowerCandidates.length - 1];
    return makeChord([lower, melody], duration, opts);
  }
  return makeNote(melody, duration, opts);
}

function buildFinalWaltzBass(
  chord: ChordDefinition,
  prevBassMidi: number | null,
  prevChordVoicing: NotePitch[] | null,
  difficulty: DifficultyLevel
): NoteData[] {
  const bassMin = difficulty === 1 ? 41 : 36;
  const bassMax = difficulty === 1 ? 52 : 47;
  const root = chooseBassNote(chord, prevBassMidi, bassMin, bassMax, false);

  if (difficulty === 1) {
    const fifth = chord.pitches[2]
      ? getChordTonesInRange([chord.pitches[2]], root.midi + 5, Math.min(LH_MAX_MIDI, root.midi + 8))[0]
      : undefined;
    return fifth ? [makeChord([root, fifth], 'dotted-half')] : [makeNote(root, 'dotted-half')];
  }

  // Level 2-3: classic warm waltz ending (bass quarter -> resonant tonic chord half)
  const tonicChord = voiceClosePosition(chord, prevChordVoicing, LH_CHORD_MIN_MIDI, LH_MAX_MIDI, 3, false);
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
  difficulty: DifficultyLevel
): { notes: NoteData[]; nextBassMidi: number; nextVoicing: NotePitch[] | null } {
  const { blueprint, events } = hm;
  const chordSize = difficulty === 1 ? 2 : 3;
  // Compact bass range at L1 (max ~1 octave jump); full Romantic range at L2-3
  const bassMin = difficulty === 1 ? 41 : 36;
  const bassMax = difficulty === 1 ? 52 : 47;

  if (blueprint.isFinal) {
    const notes = buildFinalWaltzBass(events[0].chord, prevBassMidi, prevChordVoicing, difficulty);
    const rootMidi = notes[0].pitches?.[0].midi ?? notes[0].pitch?.midi ?? prevBassMidi ?? 48;
    return { notes, nextBassMidi: rootMidi, nextVoicing: prevChordVoicing };
  }

  // Split-harmony bar (in 3/4: beat 1-2 = events[0], beat 3 = events[1], e.g. I64 | V7 or ii6 | V7)
  if (events.length === 2) {
    const b1 = chooseBassNote(events[0].chord, prevBassMidi, bassMin, bassMax, false);
    const c1 = voiceClosePosition(events[0].chord, prevChordVoicing, LH_CHORD_MIN_MIDI, LH_MAX_MIDI, chordSize, false);
    // On beat 3, respect root/inversion of events[1] so V7 resolution is unmistakable
    const c2 = voiceClosePosition(events[1].chord, c1, LH_CHORD_MIN_MIDI, LH_MAX_MIDI, chordSize, true);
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
    LH_CHORD_MIN_MIDI,
    LH_MAX_MIDI,
    chordSize,
    false
  );

  // Internal half-cadence bar (e.g. bar 4): coordinate beat-3 breath rest with RH!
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

  // Contrasting lyrical broken waltz texture (legato arpeggio instead of staccato oom-pah-pah)
  if (texture === 'brokenWaltz') {
    const mid = chordVoicing[0];
    const high = chordVoicing[chordVoicing.length - 1];
    if (difficulty >= 3 && chordVoicing.length >= 3) {
      // Chopin lyrical broken waltz: bass (quarter) + flowing 8ths (low - mid - high - mid)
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
      notes: [
        makeNote(bassNote, 'quarter'),
        makeNote(mid, 'quarter'),
        makeNote(high, 'quarter')
      ],
      nextBassMidi: bassNote.midi,
      nextVoicing: chordVoicing
    };
  }

  // Signature Romantic Waltz Oom-Pah-Pah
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

function realizeWaltzContinuationRh(
  hm: HarmonicMeasure,
  keyKey: string,
  prevRhPitch: NotePitch | null,
  difficulty: DifficultyLevel,
  maxMidi: number,
  enableRhDyads: boolean
): NoteData[] {
  const { blueprint, events } = hm;
  const keyInfo = getKeyInfo(keyKey);
  const ev1 = events[0];
  const ev2 = events[events.length - 1];
  const mode1 = getModeForChord(ev1.functionName, keyInfo.isMinor);

  const centerMidi = 69 + Math.round((blueprint.energy - 0.5) * 8);
  const startTarget = prevRhPitch ? prevRhPitch.midi + (blueprint.energy > 0.6 ? 2 : 0) : centerMidi;
  const p1 = getClosestChordTone(startTarget, ev1.chord.pitches, RH_MELODY_MIN_MIDI, maxMidi);
  const variant = (hm.measureNumber + blueprint.phraseIndex) % 3;

  // Variant 0: Graceful Chopin 6-eighth waltz run (L2-3) or 4-eighth + quarter (L1)
  if (variant === 0) {
    const dir = p1.midi > maxMidi - 5 ? -1 : 1;
    if (difficulty >= 2 && blueprint.energy >= 0.7) {
      const notes: NoteData[] = [makeNote(p1, 'eighth')];
      let curr = p1;
      for (let s = 1; s < 6; s++) {
        const ev = getActiveHarmonicEvent(events, s * 0.5);
        const mode = getModeForChord(ev.functionName, keyInfo.isMinor);
        const stepDir = s < 4 ? dir : -dir;
        curr = stepWithinRange(curr, stepDir, keyKey, mode, RH_MELODY_MIN_MIDI, maxMidi);
        notes.push(makeNote(curr, 'eighth'));
      }
      return notes;
    }

    const p2 = stepWithinRange(p1, dir, keyKey, mode1, RH_MELODY_MIN_MIDI, maxMidi);
    const p3 = stepWithinRange(p2, dir, keyKey, mode1, RH_MELODY_MIN_MIDI, maxMidi);
    const p4 = stepWithinRange(p3, -dir, keyKey, mode1, RH_MELODY_MIN_MIDI, maxMidi);
    const p5 = getClosestChordTone(p4.midi - dir, ev2.chord.pitches, RH_MELODY_MIN_MIDI, maxMidi);
    return [
      makeNote(p1, 'eighth'),
      makeNote(p2, 'eighth'),
      makeNote(p3, 'eighth'),
      makeNote(p4, 'eighth'),
      enableRhDyads ? maybeHarmonizeWaltzNote(p5, ev2.chord, 'quarter') : makeNote(p5, 'quarter')
    ];
  }

  // Variant 1: Romantic expressive quarter-note chordal climb into cadence
  if (variant === 1) {
    const p2 = stepChordTone(p1, ev1.chord.pitches, 1, RH_MELODY_MIN_MIDI, maxMidi);
    const p3 = getClosestChordTone(p2.midi - 2, ev2.chord.pitches, RH_MELODY_MIN_MIDI, maxMidi);
    return [
      enableRhDyads ? maybeHarmonizeWaltzNote(p1, ev1.chord, 'quarter') : makeNote(p1, 'quarter'),
      makeNote(p2, 'quarter', { articulations: ['tenuto'] }),
      enableRhDyads ? maybeHarmonizeWaltzNote(p3, ev2.chord, 'quarter') : makeNote(p3, 'quarter')
    ];
  }

  // Variant 2: Dotted-quarter sigh descending smoothly into beat 3
  const p2 = stepWithinRange(p1, -1, keyKey, mode1, RH_MELODY_MIN_MIDI, maxMidi);
  const p3 = getClosestChordTone(p2.midi - 1, ev2.chord.pitches, RH_MELODY_MIN_MIDI, maxMidi);
  return [
    enableRhDyads
      ? maybeHarmonizeWaltzNote(p1, ev1.chord, 'dotted-quarter')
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
  maxMidi: number
): NoteData[] {
  const { blueprint, events } = hm;
  const keyInfo = getKeyInfo(keyKey);
  const lastEvent = events[events.length - 1];
  const mode = getModeForChord(lastEvent.functionName, keyInfo.isMinor);
  const centerMidi = 68 + Math.round((blueprint.energy - 0.5) * 6);

  // Final tonic resolution (bar 8 / 16 / 32)
  if (blueprint.isFinal) {
    const tonic = getClosestChordTone(
      prevRhPitch ? prevRhPitch.midi : centerMidi,
      [lastEvent.chord.pitches[0]],
      RH_MELODY_MIN_MIDI,
      maxMidi
    );

    const buildFinalNote = (dur: NoteDuration): NoteData =>
      difficulty >= 2
        ? maybeHarmonizeWaltzNote(tonic, lastEvent.chord, dur)
        : makeNote(tonic, dur);

    // Level 2-3: 50% Romantic appoggiatura sigh (quarter tenuto -> half tonic dyad)
    if (difficulty >= 2 && Math.random() < 0.5) {
      const appogDir = prevRhPitch && prevRhPitch.midi < tonic.midi ? -1 : 1;
      const appogMode: ScaleMode = appogDir === -1 && keyInfo.isMinor ? 'harmonic' : 'natural';
      const appog = stepWithinRange(tonic, appogDir, keyKey, appogMode, RH_MELODY_MIN_MIDI, maxMidi);
      if (appog.midi !== tonic.midi) {
        return [
          makeNote(appog, 'quarter', { articulations: ['tenuto'] }),
          buildFinalNote('half')
        ];
      }
    }

    return [buildFinalNote('dotted-half')];
  }

  // Internal cadence (bar 4, 8, 12...): chord-accurate landing + beat-3 breath rest on half cadence
  const targetPitches =
    blueprint.cadenceType === 'authentic'
      ? [lastEvent.chord.pitches[0]]
      : lastEvent.chord.pitches.length >= 3
        ? [lastEvent.chord.pitches[1], lastEvent.chord.pitches[2]]
        : lastEvent.chord.pitches;

  const goal = getClosestChordTone(
    prevRhPitch ? prevRhPitch.midi : centerMidi,
    targetPitches,
    RH_MELODY_MIN_MIDI,
    maxMidi
  );

  if (blueprint.cadenceType === 'half') {
    if (difficulty >= 2 && Math.random() < 0.5) {
      const appogDir = prevRhPitch && prevRhPitch.midi > goal.midi ? 1 : -1;
      const appog = stepWithinRange(goal, appogDir, keyKey, mode, RH_MELODY_MIN_MIDI, maxMidi);
      return [
        makeNote(appog, 'quarter', { articulations: ['tenuto'] }),
        makeNote(goal, 'quarter'),
        makeRest('quarter')
      ];
    }
    return [
      difficulty >= 2 ? maybeHarmonizeWaltzNote(goal, lastEvent.chord, 'half') : makeNote(goal, 'half'),
      makeRest('quarter')
    ];
  }

  const approach = stepWithinRange(
    goal,
    prevRhPitch && prevRhPitch.midi > goal.midi ? 1 : -1,
    keyKey,
    mode,
    RH_MELODY_MIN_MIDI,
    maxMidi
  );
  return [
    makeNote(approach, 'quarter', { articulations: ['tenuto'] }),
    difficulty >= 2 ? maybeHarmonizeWaltzNote(goal, lastEvent.chord, 'half') : makeNote(goal, 'half')
  ];
}

function realizeWaltzMotifRh(
  motif: WaltzMotif,
  hm: HarmonicMeasure,
  keyKey: string,
  prevRhPitch: NotePitch | null,
  phrase1OpeningMidi: number | null,
  difficulty: DifficultyLevel,
  maxMidi: number,
  enableRhDyads: boolean
): NoteData[] {
  const { blueprint, events } = hm;
  const keyInfo = getKeyInfo(keyKey);
  const centerMidi = 68 + Math.round((blueprint.energy - 0.5) * 8);

  let anchorTarget = prevRhPitch ? prevRhPitch.midi : centerMidi;
  if (blueprint.sectionId === "A'" && blueprint.phrasePos === 0 && phrase1OpeningMidi !== null) {
    // True Parallel Period recall (echo bar 1's opening register or lift gently)
    anchorTarget = phrase1OpeningMidi;
  } else if (blueprint.motivicRole === 'sequence') {
    const shift = blueprint.energy >= 0.6 ? 3 : 2;
    anchorTarget =
      (prevRhPitch ? prevRhPitch.midi : centerMidi) + (anchorTarget > maxMidi - 6 ? -shift : shift);
  } else if (blueprint.motivicRole === 'contrast') {
    anchorTarget = Math.min(maxMidi - 4, centerMidi + 4);
  }

  let lastSounded = getClosestChordTone(anchorTarget, events[0].chord.pitches, RH_MELODY_MIN_MIDI, maxMidi);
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
      nextPitch = stepWithinRange(lastSounded, recoveryDir, keyKey, mode, RH_MELODY_MIN_MIDI, maxMidi);
      needsRecovery = false;
    } else if (cell.motion === 'chordAnchor') {
      nextPitch = getClosestChordTone(
        lastSounded.midi,
        activeEvent.chord.pitches,
        RH_MELODY_MIN_MIDI,
        maxMidi
      );
    } else if (cell.motion === 'chordStep') {
      nextPitch = stepChordTone(
        lastSounded,
        activeEvent.chord.pitches,
        cell.delta ?? 1,
        RH_MELODY_MIN_MIDI,
        maxMidi
      );
    } else {
      nextPitch = stepWithinRange(
        lastSounded,
        cell.delta ?? 1,
        keyKey,
        mode,
        RH_MELODY_MIN_MIDI,
        maxMidi
      );
    }

    // Track large Romantic leaps (>= 5th) for graceful stepwise recovery
    if (i > 0 && Math.abs(nextPitch.midi - lastSounded.midi) >= 7) {
      needsRecovery = true;
      recoveryDir = nextPitch.midi > lastSounded.midi ? -1 : 1;
    }

    if (enableRhDyads && cell.harmonize && difficulty >= 2) {
      notes.push(
        maybeHarmonizeWaltzNote(nextPitch, activeEvent.chord, cell.duration, {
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
  tempoByDifficulty: { 1: 102, 2: 116, 3: 128 },
  timeSignature: { beats: 3, beatType: 4, name: '3/4' },
  pedagogicalTags: ['Oom-Pah-Pah & Broken 3/4', 'LH Bass Leaps', 'Romantic Expressive Phrasing'],

  realizePiece(
    harmonicMeasures: HarmonicMeasure[],
    timeSignature: TimeSignature,
    keyKey: string,
    difficulty: DifficultyLevel
  ): MeasureData[] {
    const measures: MeasureData[] = [];
    const rhMaxMidi = difficulty === 1 ? 77 : 83;

    const eligibleMotifs = WALTZ_MOTIFS.filter(m => m.minDifficulty <= difficulty);
    const primaryPool =
      difficulty >= 2
        ? eligibleMotifs.filter(m => m.minDifficulty >= 2)
        : eligibleMotifs;
    const motifA = pick(primaryPool.length > 0 ? primaryPool : eligibleMotifs);
    const contrastPool = eligibleMotifs.filter(m => m.id !== motifA.id);
    const motifB = contrastPool.length > 0 ? pick(contrastPool) : motifA;

    const useAprimeBrokenContrast = Math.random() < 0.6;

    let prevBassMidi: number | null = null;
    let prevChordVoicing: NotePitch[] | null = null;
    let prevRhPitch: NotePitch | null = null;
    let phrase1OpeningMidi: number | null = null;

    for (let i = 0; i < harmonicMeasures.length; i++) {
      const hm = harmonicMeasures[i];
      const { blueprint } = hm;

      // Give 8-bar pieces a lyrical broken-waltz contrast at the start of A' (bars 5-6)
      // before returning to crisp oom-pah-pah for the bar 7-8 cadence; 16/32-bar pieces contrast in B
      const isShortPiece = harmonicMeasures.length === 8;
      const useBrokenLh =
        blueprint.sectionId === 'B' ||
        (isShortPiece &&
          useAprimeBrokenContrast &&
          blueprint.sectionId === "A'" &&
          blueprint.phrasePos < 2);

      const lhTexture: WaltzLhTexture = useBrokenLh ? 'brokenWaltz' : 'oomPahPah';
      const enableRhDyads =
        difficulty >= 2 && (blueprint.sectionId === 'B' || blueprint.sectionId === "A'");

      // Realize Left Hand
      const lhResult = realizeWaltzLhMeasure(
        hm,
        prevBassMidi,
        prevChordVoicing,
        lhTexture,
        difficulty
      );
      prevBassMidi = lhResult.nextBassMidi;
      prevChordVoicing = lhResult.nextVoicing;

      // Realize Right Hand
      let trebleNotes: NoteData[];
      if (blueprint.isFinal || blueprint.motivicRole === 'cadence') {
        trebleNotes = realizeWaltzCadenceRh(hm, keyKey, prevRhPitch, difficulty, rhMaxMidi);
      } else if (blueprint.motivicRole === 'continuation') {
        trebleNotes = realizeWaltzContinuationRh(
          hm,
          keyKey,
          prevRhPitch,
          difficulty,
          rhMaxMidi,
          enableRhDyads
        );
      } else {
        const activeMotif = blueprint.sectionId === 'B' ? motifB : motifA;
        trebleNotes = realizeWaltzMotifRh(
          activeMotif,
          hm,
          keyKey,
          prevRhPitch,
          phrase1OpeningMidi,
          difficulty,
          rhMaxMidi,
          enableRhDyads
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
