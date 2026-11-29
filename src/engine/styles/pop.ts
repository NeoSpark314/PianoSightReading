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
  createPitch,
  getChordTonesInRange,
  getClosestChordTone,
  getKeyInfo,
  getScaleDegreePitch,
  stepOffsetToPitch
} from '../pitchUtils';

// Strict hand separation: LH stays <= B3 (59), RH stays >= C4 (60)
const LH_BASS_MIN_MIDI = 36; // C2
const LH_BASS_MAX_MIDI = 47; // B2 (guarantees root + octave <= B3 = 59)
const LH_CHORD_MIN_MIDI = 45; // A2 (gives voiceClosePosition a clean 15-semitone window up to B3)
const LH_MAX_MIDI = 59; // B3
const RH_MIN_MIDI = 60; // C4

type PopLhTexture =
  | 'quarterPulse'
  | 'balladRoll'
  | 'blockPulse'
  | 'popGroove'
  | 'tresilloPulse';

interface PopMotifCell {
  duration: NoteDuration;
  isRest?: boolean;
  tieStart?: boolean;
  tieStop?: boolean;
  motion: 'chordAnchor' | 'repeat' | 'chordStep' | 'scaleStep' | 'pentatonicStep';
  delta?: number;
  articulations?: ArticulationType[];
  harmonize?: boolean; // Optional 3rd/6th dyad on strong beats during chorus lift (L2-3)
}

interface PopMotif {
  id: string;
  minDifficulty: DifficultyLevel;
  cells: PopMotifCell[];
}

// Curated Modern Pop / Piano Ballad 4/4 RH motif library.
// Every pattern sums to 4.0 quarter beats, respects the beat-3 midpoint for clean
// sight-reading notation, and guarantees tied syncopations land on chord tones.
const POP_MOTIFS: PopMotif[] = [
  // Level 1: accessible, idiomatic pop phrasing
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

  // Level 2: signature pop syncopation & pentatonic vocal hooks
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

  // Level 3: fuller pop anthem syncopations & vocal turns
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

function getPentatonicPitchesInRange(
  keyKey: string,
  minMidi: number,
  maxMidi: number
): NotePitch[] {
  const keyInfo = getKeyInfo(keyKey);
  // Major pentatonic: 1, 2, 3, 5, 6; Minor pentatonic: 1, 3, 4, 5, 7 (natural minor)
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

/**
 * Optionally adds a consonant lower harmony tone (3rd or 6th below melody)
 * strictly inside [RH_MIN_MIDI, melody.midi - 3] for pop chorus fullness.
 */
function maybeHarmonizeMelodyNote(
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
    // Prefer closest 3rd/4th/6th below melody (uppermost candidate)
    const lower = lowerCandidates[lowerCandidates.length - 1];
    return makeChord([lower, melody], duration, opts);
  }
  return makeNote(melody, duration, opts);
}

/**
 * Builds a strictly diatonic, chord-accurate pop ballad arpeggio tone set
 * [bass, mid, high, color] with all notes strictly <= LH_MAX_MIDI (B3).
 * Respects slash-chord bass notes (e.g., G/B, C/E) and never introduces
 * out-of-key chromatic 9ths.
 */
function buildDiatonicBalladTones(
  chord: ChordDefinition,
  prevBassMidi: number | null
): { bass: NotePitch; mid: NotePitch; high: NotePitch; color: NotePitch } {
  // Choose bass in [C2..B2] so bass + octave is always <= B3 (59)
  const bass = chooseBassNote(chord, prevBassMidi, LH_BASS_MIN_MIDI, LH_BASS_MAX_MIDI, false);

  // Slash chord / inverted bass (e.g., V6 = G/B, I6 = C/E):
  // Roll cleanly through chord tones above the inverted bass note
  if (chord.bassPitch) {
    const upper = getChordTonesInRange(chord.pitches, bass.midi + 2, LH_MAX_MIDI);
    const mid = upper[0] || createPitch(chord.rootStep, chord.rootAlter, bass.octave + 1);
    const high = upper[1] || mid;
    const color = upper[2] || high;
    return { bass, mid, high, color };
  }

  // Root-position chord: use actual chord 5th (handles dim/major/minor cleanly)
  const fifthCandidates = chord.pitches[2]
    ? getChordTonesInRange([chord.pitches[2]], bass.midi + 5, Math.min(LH_MAX_MIDI, bass.midi + 8))
    : [];
  const mid = fifthCandidates[0] || getChordTonesInRange(chord.pitches, bass.midi + 3, LH_MAX_MIDI)[0] || bass;

  const octave = createPitch(bass.step, bass.alter || 0, bass.octave + 1);
  const high = octave.midi <= LH_MAX_MIDI ? octave : mid;

  // Color tone (4th note of L3 1-5-8-X roll):
  // - sus4: chord's 4th (pitches[1])
  // - add9: chord's 9th (pitches[3]) if <= B3, else 10th/3rd
  // - standard triad/7th: diatonic 10th (chord's 3rd above octave) if <= B3,
  //   otherwise the chord's 3rd in the middle register so major/minor quality is always clear!
  let color: NotePitch | undefined;
  if (chord.quality === 'sus4' && chord.pitches[1]) {
    const sus4High = getChordTonesInRange([chord.pitches[1]], high.midi + 3, LH_MAX_MIDI);
    const sus4Mid = getChordTonesInRange([chord.pitches[1]], bass.midi + 4, high.midi - 1);
    color = sus4High[0] || sus4Mid[0];
  } else if (chord.quality === 'add9' && chord.pitches[3]) {
    const ninthHigh = getChordTonesInRange([chord.pitches[3]], high.midi + 1, LH_MAX_MIDI);
    const ninthMid = getChordTonesInRange([chord.pitches[3]], bass.midi + 2, high.midi - 1);
    color = ninthHigh[0] || ninthMid[0];
  } else if (chord.pitches[1]) {
    // Prefer classic pop piano 10th (root -> 5th -> 8ve -> 10th) when it fits <= B3
    const tenth = getChordTonesInRange([chord.pitches[1]], high.midi + 2, LH_MAX_MIDI);
    if (tenth.length > 0) {
      color = tenth[0];
    } else {
      // Otherwise use the 3rd below the octave (or 7th if 7th chord and fits)
      const seventh =
        chord.pitches[3]
          ? getChordTonesInRange([chord.pitches[3]], mid.midi + 2, LH_MAX_MIDI)
          : [];
      const innerThird = getChordTonesInRange([chord.pitches[1]], bass.midi + 3, LH_MAX_MIDI);
      color = seventh[0] || innerThird[innerThird.length - 1];
    }
  }

  return { bass, mid, high, color: color || mid };
}

/**
 * Builds a compact 2-note power/pop dyad (bass + upper chord tone, span <= 8 semitones)
 * strictly <= B3 for punchy groove textures without low-register muddiness.
 */
function buildPopPowerDyad(chord: ChordDefinition, prevBassMidi: number | null): NotePitch[] {
  const bass = chooseBassNote(chord, prevBassMidi, 40, 50, false); // E2..D3
  // Prefer 5th (or 3rd/root for slash chords) within a comfortable 7-8 semitone span
  const preferredTone = chord.bassPitch
    ? chord.pitches[0]
    : chord.pitches[2] || chord.pitches[1] || chord.pitches[0];
  const upper = getChordTonesInRange(
    [preferredTone],
    bass.midi + 3,
    Math.min(LH_MAX_MIDI, bass.midi + 8)
  );
  if (upper.length > 0) {
    return [bass, upper[0]];
  }
  const anyUpper = getChordTonesInRange(
    chord.pitches,
    bass.midi + 3,
    Math.min(LH_MAX_MIDI, bass.midi + 8)
  );
  return anyUpper.length > 0 ? [bass, anyUpper[0]] : [bass];
}

function buildFinalPopBass(
  chord: ChordDefinition,
  prevBassMidi: number | null,
  difficulty: DifficultyLevel
): NoteData[] {
  const root = chooseBassNote(chord, prevBassMidi, LH_BASS_MIN_MIDI, LH_BASS_MAX_MIDI, false);
  if (difficulty === 1) {
    return [makeNote(root, 'whole')];
  }
  const fifthCandidates = chord.pitches[2]
    ? getChordTonesInRange([chord.pitches[2]], root.midi + 5, Math.min(LH_MAX_MIDI, root.midi + 8))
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
  difficulty: DifficultyLevel
): { notes: NoteData[]; nextBassMidi: number; nextVoicing: NotePitch[] | null } {
  const { blueprint, events } = hm;

  if (blueprint.isFinal) {
    const notes = buildFinalPopBass(events[0].chord, prevBassMidi, difficulty);
    const rootMidi = notes[0].pitches?.[0].midi ?? notes[0].pitch?.midi ?? prevBassMidi ?? 48;
    return { notes, nextBassMidi: rootMidi, nextVoicing: prevVoicing };
  }

  // Split-harmony bar (e.g., Vsus4 | V, IV | iv, vi | IV):
  // Clearly articulate each chord's 3rd/4th so suspension & borrowed-minor colors shine!
  if (events.length === 2) {
    const c1 = events[0].chord;
    const c2 = events[1].chord;
    const b1 = chooseBassNote(c1, prevBassMidi, 38, 48, false);
    const b2 = chooseBassNote(c2, b1.midi, 38, 48, false);

    // Choose upper dyads in C3..B3 containing the characteristic 3rd/4th of each chord
    const v1 = voiceClosePosition(c1, prevVoicing, LH_CHORD_MIN_MIDI, LH_MAX_MIDI, 2, false);
    const v2 = voiceClosePosition(c2, v1, LH_CHORD_MIN_MIDI, LH_MAX_MIDI, 2, false);

    if (texture === 'balladRoll' && difficulty >= 2) {
      const t1 = buildDiatonicBalladTones(c1, prevBassMidi);
      const t2 = buildDiatonicBalladTones(c2, t1.bass.midi);
      // Include color (3rd/4th) on beat 2 and beat 4 so Vsus4->V and IV->iv are clearly heard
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

  // Internal phrase cadence bar (e.g. bar 4): let the phrase settle and breathe on beat 4
  if (blueprint.motivicRole === 'cadence') {
    const tones = buildDiatonicBalladTones(chord, prevBassMidi);
    if (difficulty === 1) {
      return {
        notes: [
          makeNote(tones.bass, 'half'),
          makeNote(tones.mid, 'quarter'),
          makeRest('quarter')
        ],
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
    const v = voiceClosePosition(chord, prevVoicing, LH_CHORD_MIN_MIDI, LH_MAX_MIDI, difficulty >= 3 ? 3 : 2, true);
    return {
      notes: [
        makeChord(v, 'half'),
        makeNote(tones.bass, 'quarter'),
        makeRest('quarter')
      ],
      nextBassMidi: tones.bass.midi,
      nextVoicing: v
    };
  }

  // Standard 1-chord measure realized according to active LH pop texture
  if (texture === 'blockPulse') {
    const v = voiceClosePosition(
      chord,
      prevVoicing,
      LH_CHORD_MIN_MIDI,
      LH_MAX_MIDI,
      difficulty === 1 ? 2 : 3,
      true
    );
    return {
      notes: [
        makeChord(v, 'quarter'),
        makeChord(v, 'quarter'),
        makeChord(v, 'quarter'),
        makeChord(v, 'quarter')
      ],
      nextBassMidi: v[0].midi,
      nextVoicing: v
    };
  }

  if (texture === 'popGroove') {
    // Driving pop pulse: dotted-quarter chord + 8th bass pickup + half chord
    const v = voiceClosePosition(
      chord,
      prevVoicing,
      LH_CHORD_MIN_MIDI,
      LH_MAX_MIDI,
      difficulty === 1 ? 2 : 3,
      true
    );
    const bass = chooseBassNote(chord, prevBassMidi, 40, 52, false);
    return {
      notes: [
        makeChord(v, 'dotted-quarter'),
        makeNote(bass, 'eighth'),
        makeChord(v, 'half')
      ],
      nextBassMidi: bass.midi,
      nextVoicing: v
    };
  }

  if (texture === 'tresilloPulse') {
    // Iconic modern pop 3+3+2 groove notated cleanly across beat 3:
    // dotted-quarter (1.5) + eighth tied to quarter (0.5 + 1.0) + quarter (1.0)
    const dyad = buildPopPowerDyad(chord, prevBassMidi);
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
    // Clean Level 1-2 ballad quarter-note broken pattern (respects slash chords)
    const tones = buildDiatonicBalladTones(chord, prevBassMidi);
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

  // Default: 'balladRoll' — signature rolling 8th-note pop ballad arpeggio
  // Level 2: 1-5-8-5-1-5-8-5 (or slash-chord roll)
  // Level 3: 1-5-8-10(color)-8-5-8-5 — strictly diatonic and <= B3!
  const tones = buildDiatonicBalladTones(chord, prevBassMidi);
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
 * Idiomatic Pop continuation bar (bar 3 of a 4-bar phrase):
 * keeps the pop feel alive (syncopation, repeated-note push, or pentatonic lift)
 * instead of reverting to a classical scalar run.
 */
function realizePopContinuationRh(
  hm: HarmonicMeasure,
  keyKey: string,
  prevRhPitch: NotePitch | null,
  difficulty: DifficultyLevel,
  maxMidi: number,
  enableChorusDyads: boolean
): NoteData[] {
  const { blueprint, events } = hm;
  const keyInfo = getKeyInfo(keyKey);
  const ev1 = events[0];
  const ev2 = events[events.length - 1];
  const mode1 = getModeForChord(ev1.functionName, keyInfo.isMinor);
  const mode2 = getModeForChord(ev2.functionName, keyInfo.isMinor);

  const centerMidi = 68 + Math.round((blueprint.energy - 0.5) * 8);
  const startTarget = prevRhPitch ? prevRhPitch.midi + (blueprint.energy > 0.6 ? 2 : 0) : centerMidi;
  const p1 = getClosestChordTone(startTarget, ev1.chord.pitches, RH_MIN_MIDI, maxMidi);

  const variant = (hm.measureNumber + blueprint.phraseIndex) % 3;

  // Variant 0: Syncopated pop build into beat 3 (tie-safe across split harmonies!)
  if (variant === 0 && difficulty >= 2) {
    const p2 = stepWithinRange(p1, 1, keyKey, mode1, RH_MIN_MIDI, maxMidi);
    // Beat 2.5 ties into beat 3 -> MUST be a chord tone of ev2!
    const p3 = getClosestChordTone(p2.midi + 1, ev2.chord.pitches, RH_MIN_MIDI, maxMidi);
    const p4 = stepWithinRange(p3, -1, keyKey, mode2, RH_MIN_MIDI, maxMidi);
    const p5 = stepWithinRange(p4, -1, keyKey, mode2, RH_MIN_MIDI, maxMidi);

    return [
      enableChorusDyads ? maybeHarmonizeMelodyNote(p1, ev1.chord, 'quarter') : makeNote(p1, 'quarter'),
      makeNote(p2, 'eighth'),
      makeNote(p3, 'eighth', { tie: 'start', articulations: ['accent'] }),
      makeNote(p3, 'quarter', { tie: 'stop' }),
      makeNote(p4, 'eighth'),
      makeNote(p5, 'eighth')
    ];
  }

  // Variant 1: Repeated-note vocal pop push + pentatonic lift
  if (variant === 1) {
    const p2 = p1;
    const p3 = stepPentatonic(p1, 1, keyKey, RH_MIN_MIDI, maxMidi);
    const p4 = getClosestChordTone(p3.midi, ev2.chord.pitches, RH_MIN_MIDI, maxMidi);
    const p5 = stepWithinRange(p4, -1, keyKey, mode2, RH_MIN_MIDI, maxMidi);

    return [
      enableChorusDyads ? maybeHarmonizeMelodyNote(p1, ev1.chord, 'quarter') : makeNote(p1, 'quarter'),
      makeNote(p2, 'eighth'),
      makeNote(p3, 'eighth'),
      enableChorusDyads ? maybeHarmonizeMelodyNote(p4, ev2.chord, 'quarter') : makeNote(p4, 'quarter'),
      makeNote(p5, 'quarter')
    ];
  }

  // Variant 2: Dotted-quarter lyric lift + chordal arrival on beat 3
  const dir = p1.midi > maxMidi - 5 ? -1 : 1;
  const p2 = stepWithinRange(p1, dir, keyKey, mode1, RH_MIN_MIDI, maxMidi);
  const p3 = getClosestChordTone(p2.midi + dir, ev2.chord.pitches, RH_MIN_MIDI, maxMidi);
  const p4 = stepWithinRange(p3, -dir, keyKey, mode2, RH_MIN_MIDI, maxMidi);

  return [
    enableChorusDyads ? maybeHarmonizeMelodyNote(p1, ev1.chord, 'dotted-quarter') : makeNote(p1, 'dotted-quarter'),
    makeNote(p2, 'eighth'),
    enableChorusDyads ? maybeHarmonizeMelodyNote(p3, ev2.chord, 'quarter') : makeNote(p3, 'quarter'),
    makeNote(p4, 'quarter')
  ];
}

/**
 * Chord-aware Pop cadence bar:
 * ALWAYS resolves to a chord tone of the actual harmony on that bar
 * (fixes IV / vi / VII half-cadence clashes!).
 */
function realizePopCadenceRh(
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

  // Final authentic / plagal resolution (bar 8 / 16 / 32)
  if (blueprint.isFinal) {
    const tonicPitch = lastEvent.chord.pitches[0];
    const goalTonic = getClosestChordTone(
      prevRhPitch ? prevRhPitch.midi : centerMidi,
      [tonicPitch],
      RH_MIN_MIDI,
      maxMidi
    );

    const buildFinalNote = (dur: NoteDuration): NoteData => {
      if (difficulty >= 2) {
        return maybeHarmonizeMelodyNote(goalTonic, lastEvent.chord, dur);
      }
      return makeNote(goalTonic, dur);
    };

    // Level 2-3: 45% gentle pop suspension/appoggiatura (beat 1 -> dotted-half tonic)
    if (difficulty >= 2 && Math.random() < 0.45) {
      const appogDir = prevRhPitch && prevRhPitch.midi < goalTonic.midi ? -1 : 1;
      const appog = stepWithinRange(goalTonic, appogDir, keyKey, 'natural', RH_MIN_MIDI, maxMidi);
      if (appog.midi !== goalTonic.midi) {
        return [
          makeNote(appog, 'quarter', { articulations: ['tenuto'] }),
          buildFinalNote('dotted-half')
        ];
      }
    }

    return [buildFinalNote('whole')];
  }

  // Internal cadence (bar 4, 8, 12...): ALWAYS land on a chord tone of lastEvent.chord!
  // For half/open cadences, prefer the 3rd or 5th of the actual chord (warm pop arrival);
  // for authentic cadences, prefer the root.
  const targetPitches =
    blueprint.cadenceType === 'authentic'
      ? [lastEvent.chord.pitches[0]]
      : lastEvent.chord.pitches.length >= 3
        ? [lastEvent.chord.pitches[1], lastEvent.chord.pitches[2]]
        : lastEvent.chord.pitches;

  const goalPitch = getClosestChordTone(
    prevRhPitch ? prevRhPitch.midi : centerMidi,
    targetPitches,
    RH_MIN_MIDI,
    maxMidi
  );

  // If bar 4 is a split bar (e.g. Vsus4 | V), sound the sus4 resolution cleanly on beats 1-2 -> beat 3!
  if (events.length === 2) {
    const ev1 = events[0];
    const p1 = getClosestChordTone(
      goalPitch.midi + 1,
      ev1.chord.pitches,
      RH_MIN_MIDI,
      maxMidi
    );
    return [
      makeNote(p1, 'half', { articulations: ['tenuto'] }),
      difficulty >= 2
        ? maybeHarmonizeMelodyNote(goalPitch, lastEvent.chord, 'quarter')
        : makeNote(goalPitch, 'quarter'),
      makeRest('quarter')
    ];
  }

  const approachDir = prevRhPitch && prevRhPitch.midi > goalPitch.midi ? 1 : -1;
  const approachPitch = stepWithinRange(goalPitch, approachDir, keyKey, mode, RH_MIN_MIDI, maxMidi);

  if (difficulty >= 2 && Math.random() < 0.45) {
    const actualDir = approachPitch.midi >= goalPitch.midi ? 1 : -1;
    const leadIn = stepWithinRange(approachPitch, actualDir, keyKey, mode, RH_MIN_MIDI, maxMidi);
    return [
      makeNote(leadIn, 'eighth'),
      makeNote(approachPitch, 'eighth'),
      maybeHarmonizeMelodyNote(goalPitch, lastEvent.chord, 'half'),
      makeRest('quarter')
    ];
  }

  return [
    makeNote(approachPitch, 'quarter'),
    makeNote(goalPitch, 'half'),
    makeRest('quarter')
  ];
}

function realizePopMotifRh(
  motif: PopMotif,
  hm: HarmonicMeasure,
  keyKey: string,
  prevRhPitch: NotePitch | null,
  phrase1OpeningMidi: number | null,
  difficulty: DifficultyLevel,
  maxMidi: number,
  enableChorusDyads: boolean
): NoteData[] {
  const { blueprint, events } = hm;
  const keyInfo = getKeyInfo(keyKey);
  const centerMidi = 67 + Math.round((blueprint.energy - 0.5) * 8);

  // Choose beat-1 melodic anchor with phrase-level contour
  let anchorTarget = prevRhPitch ? prevRhPitch.midi : centerMidi;
  if (blueprint.sectionId === "A'" && blueprint.phrasePos === 0 && phrase1OpeningMidi !== null) {
    // Mini-chorus lift on bar 5: recall bar 1 or lift a 3rd higher for chorus energy
    anchorTarget = Math.min(maxMidi - 4, phrase1OpeningMidi + 3);
  } else if (blueprint.motivicRole === 'sequence') {
    const shift = blueprint.energy >= 0.6 ? 3 : 2;
    anchorTarget =
      (prevRhPitch ? prevRhPitch.midi : centerMidi) + (anchorTarget > maxMidi - 6 ? -shift : shift);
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

    if (cell.tieStop) {
      // Tied continuation MUST repeat the exact same pitch
      nextPitch = lastSounded;
    } else if (cell.tieStart) {
      // Critical pop harmonic rule: any note tied across beat 3 MUST be a chord tone
      // of the harmony active at the destination beat (beatOffset + durBeats)!
      const nextBeatOffset = beatOffset + durBeats;
      const targetEvent = getActiveHarmonicEvent(events, nextBeatOffset);
      nextPitch = stepChordTone(
        lastSounded,
        targetEvent.chord.pitches,
        cell.delta ?? 1,
        RH_MIN_MIDI,
        maxMidi
      );
    } else if (i === 0 && !motif.cells[0].isRest) {
      nextPitch = lastSounded;
    } else if (needsRecovery) {
      nextPitch = stepWithinRange(lastSounded, recoveryDir, keyKey, mode, RH_MIN_MIDI, maxMidi);
      needsRecovery = false;
    } else if (cell.motion === 'repeat') {
      // Vocal hook repetition: keep pitch if it's consonant, otherwise gently snap to chord tone
      nextPitch = lastSounded;
    } else if (cell.motion === 'chordAnchor') {
      nextPitch = getClosestChordTone(
        lastSounded.midi,
        activeEvent.chord.pitches,
        RH_MIN_MIDI,
        maxMidi
      );
    } else if (cell.motion === 'chordStep') {
      nextPitch = stepChordTone(
        lastSounded,
        activeEvent.chord.pitches,
        cell.delta ?? 1,
        RH_MIN_MIDI,
        maxMidi
      );
    } else if (cell.motion === 'pentatonicStep') {
      nextPitch = stepPentatonic(lastSounded, cell.delta ?? 1, keyKey, RH_MIN_MIDI, maxMidi);
    } else {
      nextPitch = stepWithinRange(lastSounded, cell.delta ?? 1, keyKey, mode, RH_MIN_MIDI, maxMidi);
    }

    // Track large leaps (>= 5th) for natural stepwise vocal recovery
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

    // Add consonant 3rd/6th dyad on marked strong beats during Chorus Lift (never on tied notes)
    if (enableChorusDyads && cell.harmonize && !tie && difficulty >= 2) {
      notes.push(
        maybeHarmonizeMelodyNote(nextPitch, activeEvent.chord, cell.duration, {
          articulations: cell.articulations
        })
      );
    } else {
      notes.push(
        makeNote(nextPitch, cell.duration, {
          tie,
          articulations: cell.articulations
        })
      );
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
  tempoByDifficulty: { 1: 86, 2: 94, 3: 104 },
  timeSignature: { beats: 4, beatType: 4, name: '4/4' },
  pedagogicalTags: ['Syncopated Ties', 'Pop Ballad & Groove LH', 'Slash Chords & Hooks'],

  realizePiece(
    harmonicMeasures: HarmonicMeasure[],
    timeSignature: TimeSignature,
    keyKey: string,
    difficulty: DifficultyLevel
  ): MeasureData[] {
    const measures: MeasureData[] = [];
    const rhMaxMidi = difficulty === 1 ? 76 : 81;

    // Pick distinct Verse (A) and Chorus/Bridge (B) pop motifs for this difficulty
    const eligibleMotifs = POP_MOTIFS.filter(m => m.minDifficulty <= difficulty);
    // Prefer difficulty-appropriate motifs so L2/L3 showcase syncopation
    const primaryPool =
      difficulty >= 2
        ? eligibleMotifs.filter(m => m.minDifficulty >= 2)
        : eligibleMotifs;
    const motifA = pick(primaryPool.length > 0 ? primaryPool : eligibleMotifs);
    const contrastPool = eligibleMotifs.filter(m => m.id !== motifA.id);
    const motifB = contrastPool.length > 0 ? pick(contrastPool) : motifA;

    // Plan Verse vs. Chorus/Bridge LH textures so even 8-bar pieces have a clear Verse -> Mini-Chorus arc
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
    let phrase1OpeningMidi: number | null = null;

    for (let i = 0; i < harmonicMeasures.length; i++) {
      const hm = harmonicMeasures[i];
      const { blueprint } = hm;

      // In 8-bar pieces (A + A'), treat A' (bars 5-8) as a Mini-Chorus lift.
      // In 16/32-bar pieces, B is the Bridge/Chorus lift and A'/A'' brings fuller energy.
      const isShortPiece = harmonicMeasures.length === 8;
      const isChorusLift =
        blueprint.sectionId === 'B' ||
        (isShortPiece && blueprint.sectionId === "A'");

      const lhTexture: PopLhTexture = isChorusLift ? chorusLh : verseLh;
      const enableChorusDyads = difficulty >= 2 && isChorusLift;

      // Realize Left Hand
      const lhResult = realizePopLhMeasure(hm, prevBassMidi, prevVoicing, lhTexture, difficulty);
      prevBassMidi = lhResult.nextBassMidi;
      prevVoicing = lhResult.nextVoicing;

      // Realize Right Hand
      let trebleNotes: NoteData[];
      if (blueprint.isFinal || blueprint.motivicRole === 'cadence') {
        trebleNotes = realizePopCadenceRh(hm, keyKey, prevRhPitch, difficulty, rhMaxMidi);
      } else if (blueprint.motivicRole === 'continuation') {
        trebleNotes = realizePopContinuationRh(
          hm,
          keyKey,
          prevRhPitch,
          difficulty,
          rhMaxMidi,
          enableChorusDyads
        );
      } else {
        const activeMotif = isChorusLift ? motifB : motifA;
        trebleNotes = realizePopMotifRh(
          activeMotif,
          hm,
          keyKey,
          prevRhPitch,
          phrase1OpeningMidi,
          difficulty,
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
