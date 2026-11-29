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
import { chooseBassNote } from '../voiceLeading';
import {
  clampPitchToRange,
  getChordTonesInRange,
  getClosestChordTone,
  getKeyInfo,
  midiToPitch
} from '../pitchUtils';

// Strict hand separation: LH stays <= B3 (59), RH stays >= C4 (60)
const LH_BASS_MIN_MIDI = 36; // C2
const LH_BASS_MAX_MIDI = 48; // C3
const LH_SHELL_MIN_MIDI = 48; // C3 (guide-tone shells stay crisp, never muddy)
const LH_MAX_MIDI = 59; // B3
const RH_MIN_MIDI = 60; // C4

type BluesLhTexture = 'boogieWalk' | 'shuffleComp' | 'walkingBass' | 'shellComp';

interface BluesMotifCell {
  duration: NoteDuration;
  isRest?: boolean;
  tieStart?: boolean;
  tieStop?: boolean;
  motion: 'chordAnchor' | 'repeat' | 'chordStep' | 'chordScaleStep' | 'blueNote';
  delta?: number;
  articulations?: ArticulationType[];
  harmonize?: boolean; // Optional RH blues dyad on strong beats at L3
}

interface BluesMotif {
  id: string;
  minDifficulty: DifficultyLevel;
  cells: BluesMotifCell[];
}

// Curated Blues / Jazz Swing 4/4 RH motif library scaled across Levels 1-3.
// All patterns sum to 4.0 quarter beats and keep ties strictly chord-tone safe.
const BLUES_MOTIFS: BluesMotif[] = [
  // Level 1: punchy blues call-and-response riffs with clear rests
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

  // Level 2: tied swing anticipations & deliberate blue-note inflections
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

  // Level 3: bebop-inflected swing syncopation & RH blues punches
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

/**
 * Returns chord-compatible scale pitches (Mixolydian for dom7, Dorian for m7,
 * Locrian for halfDim7, Ionian for maj) so melodies NEVER clash (e.g. no B-natural over C7).
 */
function getChordScaleInRange(
  chord: ChordDefinition,
  keyKey: string,
  minMidi: number,
  maxMidi: number
): NotePitch[] {
  let offsets: number[];
  switch (chord.quality) {
    case 'dominant7':
      offsets = [0, 2, 4, 5, 7, 9, 10]; // Mixolydian (b7!)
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

  // Preserve exact chord-tone spelling for pitches already in chord.pitches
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
      results.push({
        step: exact.step,
        alter: exact.alter,
        octave: oct,
        midi
      });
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

/**
 * Picks a nearby blue note from the key's blues scale (b3, #4/b5, b7)
 * within a comfortable interval of `current`.
 */
function pickBlueNoteNear(
  current: NotePitch,
  keyKey: string,
  minMidi: number,
  maxMidi: number
): NotePitch {
  const keyInfo = getKeyInfo(keyKey);
  const tonicPc = ((keyInfo.tonicMidi % 12) + 12) % 12;
  // Characteristic blue notes: b3 (+3), b5/#4 (+6), b7 (+10)
  const blueOffsets = [3, 6, 10];
  const candidates: NotePitch[] = [];

  for (let midi = minMidi; midi <= maxMidi; midi++) {
    const rel = (((midi % 12) + 12) % 12 - tonicPc + 12) % 12;
    if (blueOffsets.includes(rel) && Math.abs(midi - current.midi) <= 4 && midi !== current.midi) {
      candidates.push(midiToPitch(midi, keyKey, true));
    }
  }

  if (candidates.length > 0) {
    // Prefer closest blue note to current pitch
    candidates.sort((a, b) => Math.abs(a.midi - current.midi) - Math.abs(b.midi - current.midi));
    return candidates[0];
  }
  return current;
}

/**
 * Optionally adds a consonant lower harmony tone (3rd or 6th below melody)
 * strictly inside [RH_MIN_MIDI, melody.midi - 3] for L3 jazz/blues punches.
 */
function maybeHarmonizeBluesNote(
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

/**
 * Computes a smooth chromatic or scalar approach tone on beat 4 leading into `nextRootMidi`.
 * Never duplicates `beat3Midi` and never leaps wildly across an octave.
 */
function chooseWalkingApproach(
  beat3Midi: number,
  nextChord: ChordDefinition | undefined,
  keyKey: string
): NotePitch {
  if (!nextChord) {
    return midiToPitch(Math.min(LH_MAX_MIDI, beat3Midi + 2), keyKey, true);
  }

  // Pick the octave of nextRoot in [36..48] closest to beat3
  const nextRoots = getChordTonesInRange([nextChord.pitches[0]], LH_BASS_MIN_MIDI, LH_BASS_MAX_MIDI);
  const nextRoot =
    nextRoots.length > 0
      ? nextRoots.reduce((best, c) =>
          Math.abs(c.midi - beat3Midi) < Math.abs(best.midi - beat3Midi) ? c : best
        )
      : nextChord.pitches[0];

  const below = nextRoot.midi - 1;
  const above = nextRoot.midi + 1;

  // Choose chromatic neighbor (below or above) that doesn't duplicate beat3 and is closest
  const candidates = [below, above].filter(
    m => m >= LH_BASS_MIN_MIDI && m <= LH_MAX_MIDI && m !== beat3Midi
  );

  if (candidates.length > 0) {
    candidates.sort((a, b) => Math.abs(a - beat3Midi) - Math.abs(b - beat3Midi));
    const best = candidates[0];
    // If chromatic approach is within a 4th (<= 5 semitones), use it for crisp swing pull!
    if (Math.abs(best - beat3Midi) <= 5) {
      const preferFlats = best > nextRoot.midi;
      return midiToPitch(best, keyKey, preferFlats);
    }
  }

  // Otherwise step smoothly halfway toward nextRoot so there is no awkward 7th leap
  const midpoint = Math.round((beat3Midi + nextRoot.midi) / 2);
  const clamped = Math.max(LH_BASS_MIN_MIDI, Math.min(LH_MAX_MIDI, midpoint));
  return midiToPitch(clamped === beat3Midi ? Math.min(LH_MAX_MIDI, clamped + 1) : clamped, keyKey, true);
}

/**
 * Builds an idiomatic jazz guide-tone shell voicing (3rd + 7th, span <= 7 semitones!)
 * in [C3..B3], voice-led smoothly from `prevShell`.
 */
function buildGuideToneShell(
  chord: ChordDefinition,
  prevShell: NotePitch[] | null
): NotePitch[] {
  // Prefer 3rd + 7th (classic jazz guide-tone tritone/3rd shell, 6 semitones on dom7!)
  const tones =
    chord.pitches.length >= 4
      ? [chord.pitches[1], chord.pitches[3]]
      : [chord.pitches[0], chord.pitches[1] || chord.pitches[0]];

  const candidates: NotePitch[][] = [];
  for (let inv = 0; inv < tones.length; inv++) {
    const lowTone = tones[inv];
    const highTone = tones[(inv + 1) % tones.length];
    const lows = getChordTonesInRange([lowTone], LH_SHELL_MIN_MIDI, LH_MAX_MIDI - 2);
    for (const low of lows) {
      const highs = getChordTonesInRange(
        [highTone],
        low.midi + 2,
        Math.min(LH_MAX_MIDI, low.midi + 9)
      );
      for (const high of highs) {
        candidates.push([low, high]);
      }
    }
  }

  if (candidates.length === 0) {
    const root = chooseBassNote(chord, null, LH_SHELL_MIN_MIDI, LH_MAX_MIDI - 5, false);
    const upper = getChordTonesInRange(chord.pitches, root.midi + 3, Math.min(LH_MAX_MIDI, root.midi + 7));
    return upper.length > 0 ? [root, upper[0]] : [root];
  }

  const targetCenter = prevShell
    ? prevShell.reduce((s, p) => s + p.midi, 0) / prevShell.length
    : 54; // F#3 center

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
  difficulty: DifficultyLevel
): NoteData[] {
  const root = chooseBassNote(chord, prevBassMidi, LH_BASS_MIN_MIDI, 47, false);
  const fifth = chord.pitches[2]
    ? getChordTonesInRange([chord.pitches[2]], root.midi + 5, Math.min(LH_MAX_MIDI, root.midi + 8))[0]
    : undefined;
  const third = chord.pitches[1]
    ? getChordTonesInRange([chord.pitches[1]], root.midi + 3, Math.min(LH_MAX_MIDI, root.midi + 5))[0]
    : undefined;

  if (difficulty === 1) {
    return fifth ? [makeChord([root, fifth], 'whole')] : [makeNote(root, 'whole')];
  }

  // L2-3: warm root + 5th (7 semitones) or compact close triad in C3..B3 (never a 10-semitone stretch!)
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
  difficulty: DifficultyLevel
): { notes: NoteData[]; nextBassMidi: number; nextShell: NotePitch[] | null } {
  const { blueprint, events } = hm;

  if (blueprint.isFinal) {
    const notes = buildFinalBluesBass(events[0].chord, prevBassMidi, difficulty);
    const rootMidi = notes[0].pitches?.[0].midi ?? notes[0].pitch?.midi ?? prevBassMidi ?? 40;
    return { notes, nextBassMidi: rootMidi, nextShell: prevShell };
  }

  // Split-harmony turnaround bar (e.g. ii7 | V7, I7 | V7, I7 | VI7):
  // ALWAYS honor BOTH chords in the Left Hand!
  if (events.length === 2) {
    const c1 = events[0].chord;
    const c2 = events[1].chord;

    if (texture === 'shellComp') {
      const s1 = buildGuideToneShell(c1, prevShell);
      const s2 = buildGuideToneShell(c2, s1);
      return {
        notes: [
          makeChord(s1, 'half', { articulations: ['tenuto'] }),
          makeChord(s2, 'half', { articulations: ['staccato'] })
        ],
        nextBassMidi: s2[0].midi,
        nextShell: s2
      };
    }

    // Split walking bass: root1 -> 3rd1/approach -> root2 -> smooth approach to next bar
    const r1 = chooseBassNote(c1, prevBassMidi, LH_BASS_MIN_MIDI, LH_BASS_MAX_MIDI, false);
    const r2 = chooseBassNote(c2, r1.midi, LH_BASS_MIN_MIDI, LH_BASS_MAX_MIDI, false);
    const b2 =
      c1.pitches[1]
        ? getChordTonesInRange([c1.pitches[1]], r1.midi + 2, Math.min(LH_MAX_MIDI, r1.midi + 5))[0] ||
          chooseWalkingApproach(r1.midi, c2, keyKey)
        : chooseWalkingApproach(r1.midi, c2, keyKey);
    const b4 = chooseWalkingApproach(r2.midi, nextHm?.events[0].chord, keyKey);

    return {
      notes: [
        makeNote(r1, 'quarter'),
        makeNote(b2, 'quarter'),
        makeNote(r2, 'quarter'),
        makeNote(b4, 'quarter')
      ],
      nextBassMidi: r2.midi,
      nextShell: prevShell
    };
  }

  const chord = events[0].chord;

  // Level 1 contrast: Classic Blues Shuffle Comping (Root+5th <-> Root+6th, span <= 9 semitones)
  if (texture === 'shuffleComp') {
    const root = chooseBassNote(chord, prevBassMidi, LH_BASS_MIN_MIDI, 47, false);
    const fifth = chord.pitches[2]
      ? getChordTonesInRange([chord.pitches[2]], root.midi + 5, Math.min(LH_MAX_MIDI, root.midi + 8))[0]
      : undefined;
    const sixthMidi = root.midi + (chord.quality === 'minor7' || chord.quality === 'minor' ? 8 : 9);
    const sixth =
      sixthMidi <= LH_MAX_MIDI ? midiToPitch(sixthMidi, keyKey, chord.quality === 'minor7') : fifth;

    const dyad5 = fifth ? [root, fifth] : [root];
    const dyad6 = sixth ? [root, sixth] : dyad5;

    return {
      notes: [
        makeChord(dyad5, 'quarter'),
        makeChord(dyad6, 'quarter'),
        makeChord(dyad5, 'quarter'),
        makeChord(dyad6, 'quarter')
      ],
      nextBassMidi: root.midi,
      nextShell: prevShell
    };
  }

  // Level 2-3 contrast: Authentic Jazz Guide-Tone Shell Comping (3rd + 7th in Charleston rhythm!)
  if (texture === 'shellComp') {
    const shell = buildGuideToneShell(chord, prevShell);
    // Alternate between classic Charleston (dotted-quarter + 8th + half-rest) and 2-hit swing comp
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

  // Level 1 primary: Diatonic Blues Boogie Walk (1 - 3 - 5 - 6, or 1 - b3 - 5 - b7 in minor)
  if (texture === 'boogieWalk') {
    const root = chooseBassNote(chord, prevBassMidi, LH_BASS_MIN_MIDI, 47, false);
    const third = getClosestChordTone(
      root.midi + 4,
      [chord.pitches[1] || chord.pitches[0]],
      root.midi + 2,
      Math.min(LH_MAX_MIDI, root.midi + 6)
    );
    const fifth = getClosestChordTone(
      root.midi + 7,
      [chord.pitches[2] || chord.pitches[0]],
      root.midi + 5,
      Math.min(LH_MAX_MIDI, root.midi + 9)
    );
    const isMinorLike = chord.quality === 'minor7' || chord.quality === 'minor' || chord.quality === 'halfDim7';
    const topInterval = isMinorLike ? 10 : 9; // b7 for minor blues, major 6th for major boogie!
    const topMidi = Math.min(LH_MAX_MIDI, root.midi + topInterval);
    const beat4 = midiToPitch(topMidi, keyKey, isMinorLike);

    return {
      notes: [
        makeNote(root, 'quarter'),
        makeNote(third, 'quarter'),
        makeNote(fifth, 'quarter'),
        makeNote(beat4, 'quarter')
      ],
      nextBassMidi: root.midi,
      nextShell: prevShell
    };
  }

  // Level 2-3 primary: Varied, Smooth Jazz Walking Bass
  const root = chooseBassNote(chord, prevBassMidi, LH_BASS_MIN_MIDI, 47, false);
  const third = getClosestChordTone(
    root.midi + 4,
    [chord.pitches[1] || chord.pitches[0]],
    root.midi + 2,
    Math.min(LH_MAX_MIDI, root.midi + 6)
  );
  const fifth = getClosestChordTone(
    root.midi + 7,
    [chord.pitches[2] || chord.pitches[0]],
    root.midi + 5,
    Math.min(LH_MAX_MIDI, root.midi + 9)
  );

  const isSameAsPrev =
    prevHm &&
    prevHm.events.length === 1 &&
    prevHm.events[0].functionName === events[0].functionName;

  // If this chord is the 2nd bar of a 2-bar chord (e.g. IV7 -> IV7), walk DOWN (b7 -> 6 -> 5 -> approach)
  // for an authentic 2-bar jazz walking line!
  if (isSameAsPrev && difficulty >= 2 && root.midi + 10 <= LH_MAX_MIDI) {
    const b7 = chord.pitches[3]
      ? getClosestChordTone(root.midi + 10, [chord.pitches[3]], root.midi + 9, LH_MAX_MIDI)
      : midiToPitch(root.midi + 10, keyKey, true);
    const sixth = midiToPitch(Math.min(LH_MAX_MIDI, root.midi + 9), keyKey, false);
    const approach = chooseWalkingApproach(fifth.midi, nextHm?.events[0].chord, keyKey);
    return {
      notes: [
        makeNote(b7, 'quarter'),
        makeNote(sixth, 'quarter'),
        makeNote(fifth, 'quarter'),
        makeNote(approach, 'quarter')
      ],
      nextBassMidi: root.midi,
      nextShell: prevShell
    };
  }

  // If next bar has the SAME chord, walk up 1 - 3 - 5 - 6 into bar 2's b7!
  const isSameAsNext =
    nextHm &&
    nextHm.events.length === 1 &&
    nextHm.events[0].functionName === events[0].functionName;
  if (isSameAsNext && root.midi + 9 <= LH_MAX_MIDI) {
    const sixth = midiToPitch(root.midi + 9, keyKey, false);
    return {
      notes: [
        makeNote(root, 'quarter'),
        makeNote(third, 'quarter'),
        makeNote(fifth, 'quarter'),
        makeNote(sixth, 'quarter')
      ],
      nextBassMidi: root.midi,
      nextShell: prevShell
    };
  }

  // Rotate walking contours (1-3-5-chr vs 1-2-3-chr) for natural musical variety
  const useScalarWalk = hm.measureNumber % 3 === 0;
  const beat2 = useScalarWalk
    ? midiToPitch(Math.min(LH_MAX_MIDI, root.midi + 2), keyKey, false)
    : third;
  const beat3 = useScalarWalk ? third : fifth;
  const beat4 = chooseWalkingApproach(beat3.midi, nextHm?.events[0].chord, keyKey);

  return {
    notes: [
      makeNote(root, 'quarter'),
      makeNote(beat2, 'quarter'),
      makeNote(beat3, 'quarter'),
      makeNote(beat4, 'quarter')
    ],
    nextBassMidi: root.midi,
    nextShell: prevShell
  };
}

function realizeBluesContinuationRh(
  hm: HarmonicMeasure,
  keyKey: string,
  prevRhPitch: NotePitch | null,
  difficulty: DifficultyLevel,
  maxMidi: number,
  enableRhDyads: boolean
): NoteData[] {
  const { blueprint, events } = hm;
  const ev1 = events[0];
  const ev2 = events[events.length - 1];
  const centerMidi = 68 + Math.round((blueprint.energy - 0.5) * 6);
  const startTarget = prevRhPitch ? prevRhPitch.midi + (blueprint.energy > 0.6 ? 2 : 0) : centerMidi;
  const p1 = getClosestChordTone(startTarget, ev1.chord.pitches, RH_MIN_MIDI, maxMidi);

  if (difficulty === 1) {
    const p2 = stepInChordScale(p1, 1, ev1.chord, keyKey, RH_MIN_MIDI, maxMidi);
    const p3 = getClosestChordTone(p2.midi, ev2.chord.pitches, RH_MIN_MIDI, maxMidi);
    const p4 = stepInChordScale(p3, -1, ev2.chord, keyKey, RH_MIN_MIDI, maxMidi);
    return [
      makeNote(p1, 'quarter'),
      makeNote(p2, 'quarter'),
      makeNote(p3, 'quarter', { articulations: ['accent'] }),
      makeNote(p4, 'quarter', { articulations: ['staccato'] })
    ];
  }

  // Level 2-3: Swing turnaround phrase (chord-tone safe across split bars like ii7 | V7!)
  const p2 = pickBlueNoteNear(p1, keyKey, RH_MIN_MIDI, maxMidi);
  // Beat 2.5 ties into beat 3 -> MUST be a chord tone of ev2!
  const p3 = getClosestChordTone(p2.midi + 1, ev2.chord.pitches, RH_MIN_MIDI, maxMidi);
  const p4 = stepInChordScale(p3, -1, ev2.chord, keyKey, RH_MIN_MIDI, maxMidi);
  const p5 = getClosestChordTone(p4.midi - 1, ev2.chord.pitches, RH_MIN_MIDI, maxMidi);

  return [
    enableRhDyads ? maybeHarmonizeBluesNote(p1, ev1.chord, 'quarter') : makeNote(p1, 'quarter'),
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
  maxMidi: number
): NoteData[] {
  const { blueprint, events } = hm;
  const lastEvent = events[events.length - 1];
  const centerMidi = 67 + Math.round((blueprint.energy - 0.5) * 6);

  // Final blues/jazz ending (bar 8 / 16 / 32)
  if (blueprint.isFinal) {
    const tonic = getClosestChordTone(
      prevRhPitch ? prevRhPitch.midi : centerMidi,
      [lastEvent.chord.pitches[0]],
      RH_MIN_MIDI,
      maxMidi
    );

    const buildEnding = (dur: NoteDuration): NoteData =>
      difficulty >= 2
        ? maybeHarmonizeBluesNote(tonic, lastEvent.chord, dur, { articulations: ['tenuto'] })
        : makeNote(tonic, dur);

    // Level 2-3: 50% classic blue-note pickup (b3 or b7 -> tonic) into dotted-half!
    if (difficulty >= 2 && Math.random() < 0.5) {
      const bluePickup = pickBlueNoteNear(tonic, keyKey, RH_MIN_MIDI, maxMidi);
      if (bluePickup.midi !== tonic.midi) {
        return [
          makeNote(bluePickup, 'quarter', { articulations: ['accent'] }),
          buildEnding('dotted-half')
        ];
      }
    }

    return [buildEnding('whole')];
  }

  // Internal cadence (bar 4, 8, 12...): chord-accurate blues landing + beat-4 breath rest
  const targetPitches =
    blueprint.cadenceType === 'authentic'
      ? [lastEvent.chord.pitches[0]]
      : lastEvent.chord.pitches.length >= 3
        ? [lastEvent.chord.pitches[1], lastEvent.chord.pitches[2]]
        : lastEvent.chord.pitches;

  const goal = getClosestChordTone(
    prevRhPitch ? prevRhPitch.midi : centerMidi,
    targetPitches,
    RH_MIN_MIDI,
    maxMidi
  );

  // Split bar cadence (e.g. ii7 | V7 on bar 4): articulate both chords cleanly
  if (events.length === 2) {
    const ev1 = events[0];
    const p1 = getClosestChordTone(goal.midi + 2, ev1.chord.pitches, RH_MIN_MIDI, maxMidi);
    return [
      makeNote(p1, 'half', { articulations: ['tenuto'] }),
      difficulty >= 2
        ? maybeHarmonizeBluesNote(goal, lastEvent.chord, 'quarter', { articulations: ['accent'] })
        : makeNote(goal, 'quarter', { articulations: ['accent'] }),
      makeRest('quarter')
    ];
  }

  const approach =
    difficulty >= 2
      ? pickBlueNoteNear(goal, keyKey, RH_MIN_MIDI, maxMidi)
      : stepInChordScale(goal, prevRhPitch && prevRhPitch.midi > goal.midi ? 1 : -1, lastEvent.chord, keyKey, RH_MIN_MIDI, maxMidi);

  return [
    makeNote(approach, 'quarter'),
    difficulty >= 2
      ? maybeHarmonizeBluesNote(goal, lastEvent.chord, 'half')
      : makeNote(goal, 'half'),
    makeRest('quarter')
  ];
}

function realizeBluesMotifRh(
  motif: BluesMotif,
  hm: HarmonicMeasure,
  keyKey: string,
  prevRhPitch: NotePitch | null,
  difficulty: DifficultyLevel,
  maxMidi: number,
  enableRhDyads: boolean
): NoteData[] {
  const { blueprint, events } = hm;
  const centerMidi = 67 + Math.round((blueprint.energy - 0.5) * 8);

  let anchorTarget = prevRhPitch ? prevRhPitch.midi : centerMidi;
  if (blueprint.motivicRole === 'sequence') {
    const shift = blueprint.energy >= 0.6 ? 3 : 2;
    anchorTarget =
      (prevRhPitch ? prevRhPitch.midi : centerMidi) + (anchorTarget > maxMidi - 6 ? -shift : shift);
  } else if (blueprint.motivicRole === 'contrast') {
    anchorTarget = Math.min(maxMidi - 4, centerMidi + 4);
  }

  let lastSounded = getClosestChordTone(anchorTarget, events[0].chord.pitches, RH_MIN_MIDI, maxMidi);
  let beatOffset = 0;
  const notes: NoteData[] = [];
  let hasSounded = false;

  for (let i = 0; i < motif.cells.length; i++) {
    const cell = motif.cells[i];
    const durBeats = DURATION_SPECS[cell.duration].quarterBeats;
    const activeEvent = getActiveHarmonicEvent(events, beatOffset);

    if (cell.isRest) {
      notes.push(makeRest(cell.duration));
      beatOffset += durBeats;
      continue;
    }

    let nextPitch: NotePitch;

    if (cell.tieStop) {
      nextPitch = lastSounded;
    } else if (cell.tieStart) {
      // Any swing anticipation tied across beat 3 MUST be a chord tone of the destination harmony!
      const targetEvent = getActiveHarmonicEvent(events, beatOffset + durBeats);
      nextPitch = stepChordTone(
        lastSounded,
        targetEvent.chord.pitches,
        cell.delta ?? 1,
        RH_MIN_MIDI,
        maxMidi
      );
    } else if (!hasSounded) {
      nextPitch = getClosestChordTone(
        lastSounded.midi,
        activeEvent.chord.pitches,
        RH_MIN_MIDI,
        maxMidi
      );
    } else if (cell.motion === 'repeat') {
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
    } else if (cell.motion === 'blueNote') {
      nextPitch = pickBlueNoteNear(lastSounded, keyKey, RH_MIN_MIDI, maxMidi);
    } else {
      nextPitch = stepInChordScale(
        lastSounded,
        cell.delta ?? 1,
        activeEvent.chord,
        keyKey,
        RH_MIN_MIDI,
        maxMidi
      );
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
      notes.push(
        maybeHarmonizeBluesNote(nextPitch, activeEvent.chord, cell.duration, {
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
  tempoByDifficulty: { 1: 92, 2: 108, 3: 122 },
  timeSignature: { beats: 4, beatType: 4, name: '4/4' },
  pedagogicalTags: ['Walking & Boogie Bass', 'Blue Notes & Mixolydian', 'Guide-Tone Shells'],

  realizePiece(
    harmonicMeasures: HarmonicMeasure[],
    timeSignature: TimeSignature,
    keyKey: string,
    difficulty: DifficultyLevel
  ): MeasureData[] {
    const measures: MeasureData[] = [];
    const rhMaxMidi = difficulty === 1 ? 75 : 80;

    // Select difficulty-appropriate A and B blues motifs
    const eligibleMotifs = BLUES_MOTIFS.filter(m => m.minDifficulty <= difficulty);
    const primaryPool =
      difficulty >= 2
        ? eligibleMotifs.filter(m => m.minDifficulty >= 2)
        : eligibleMotifs;
    const motifA = pick(primaryPool.length > 0 ? primaryPool : eligibleMotifs);
    const contrastPool = eligibleMotifs.filter(m => m.id !== motifA.id);
    const motifB = contrastPool.length > 0 ? pick(contrastPool) : motifA;

    // Primary vs. contrasting LH textures so even 8-bar pieces showcase both walking/boogie and comping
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

      // In 8-bar Blues, bars 5-6 (start of A') lift into comping shells/shuffle,
      // then bar 7 returns to walking bass to drive the turnaround into bar 8!
      const isShortPiece = harmonicMeasures.length === 8;
      const isCompingSection =
        blueprint.sectionId === 'B' ||
        (isShortPiece && blueprint.sectionId === "A'" && blueprint.phrasePos < 2);

      const lhTexture: BluesLhTexture = isCompingSection ? contrastLh : primaryLh;
      const enableRhDyads = difficulty >= 3 && (blueprint.sectionId === 'B' || blueprint.sectionId === "A'");

      // Realize Left Hand
      const lhResult = realizeBluesLhMeasure(
        hm,
        prevHm,
        nextHm,
        prevBassMidi,
        prevShell,
        lhTexture,
        keyKey,
        difficulty
      );
      prevBassMidi = lhResult.nextBassMidi;
      prevShell = lhResult.nextShell;

      // Realize Right Hand
      let trebleNotes: NoteData[];
      if (blueprint.isFinal || blueprint.motivicRole === 'cadence') {
        trebleNotes = realizeBluesCadenceRh(hm, keyKey, prevRhPitch, difficulty, rhMaxMidi);
      } else if (blueprint.motivicRole === 'continuation') {
        trebleNotes = realizeBluesContinuationRh(
          hm,
          keyKey,
          prevRhPitch,
          difficulty,
          rhMaxMidi,
          enableRhDyads
        );
      } else {
        const activeMotif = isCompingSection ? motifB : motifA;
        trebleNotes = realizeBluesMotifRh(
          activeMotif,
          hm,
          keyKey,
          prevRhPitch,
          difficulty,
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
