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
import { DURATION_SPECS, makeNote, makeRest } from '../durationUtils';
import { chooseBassNote } from '../voiceLeading';
import {
  ScaleMode,
  createPitch,
  getChordTonesInRange,
  getClosestChordTone,
  getKeyInfo,
  getScaleDegreePitch,
  stepOffsetToPitch
} from '../pitchUtils';

// Strict hand separation: LH never crosses above B3, RH never dips below C4
const LH_MAX_MIDI = 59; // B3
const RH_MIN_MIDI = 60; // C4

interface BaroqueSubjectCell {
  duration: NoteDuration;
  isRest?: boolean;
  /**
   * 'anchor'     : chord tone near target register (beats 1 & 3)
   * 'chordStep'  : move by delta chord tones
   * 'scaleStep'  : move by delta diatonic steps (bounded without octave-wrapping)
   * 'returnAnchor': return to the initial beat-1 anchor pitch (bariolage / mordent)
   */
  motion: 'anchor' | 'chordStep' | 'scaleStep' | 'returnAnchor';
  delta?: number;
}

interface BaroqueSubject {
  id: string;
  minDifficulty: DifficultyLevel;
  maxDifficulty?: DifficultyLevel;
  cells: BaroqueSubjectCell[];
}

// Curated idiomatic Baroque 4/4 subjects (Anna Magdalena -> Little Preludes -> Two-Part Inventions).
// Every subject sums to exactly 4.0 quarter beats and anchors beat 3 (offset 2.0) to a chord tone.
const BAROQUE_SUBJECTS: BaroqueSubject[] = [
  // --- Level 1: Anna Magdalena / Easy Canon ---
  {
    id: 'canon-walk',
    minDifficulty: 1,
    maxDifficulty: 2,
    cells: [
      { duration: 'quarter', motion: 'anchor' },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 },
      { duration: 'quarter', motion: 'anchor' },
      { duration: 'quarter', motion: 'chordStep', delta: -1 }
    ]
  },
  {
    id: 'rest-entry-canon',
    minDifficulty: 1,
    maxDifficulty: 2,
    cells: [
      { duration: 'quarter', isRest: true, motion: 'anchor' },
      { duration: 'quarter', motion: 'anchor' },
      { duration: 'eighth', motion: 'anchor' },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 },
      { duration: 'quarter', motion: 'chordStep', delta: -1 }
    ]
  },
  {
    id: 'triadic-minuet',
    minDifficulty: 1,
    maxDifficulty: 2,
    cells: [
      { duration: 'quarter', motion: 'anchor' },
      { duration: 'quarter', motion: 'chordStep', delta: 1 },
      { duration: 'eighth', motion: 'anchor' },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 },
      { duration: 'quarter', motion: 'chordStep', delta: -1 }
    ]
  },
  {
    id: 'dotted-baroque',
    minDifficulty: 1,
    maxDifficulty: 2,
    cells: [
      { duration: 'dotted-quarter', motion: 'anchor' },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 },
      { duration: 'quarter', motion: 'anchor' },
      { duration: 'quarter', motion: 'scaleStep', delta: -1 }
    ]
  },

  // --- Level 2: Little Preludes / Easy Two-Part Inventions ---
  {
    id: 'invention-rest-eighths',
    minDifficulty: 2,
    cells: [
      { duration: 'eighth', isRest: true, motion: 'anchor' },
      { duration: 'eighth', motion: 'anchor' },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 },
      { duration: 'eighth', motion: 'anchor' },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 }
    ]
  },
  {
    id: 'arpeggio-wave',
    minDifficulty: 2,
    cells: [
      { duration: 'eighth', motion: 'anchor' },
      { duration: 'eighth', motion: 'chordStep', delta: 1 },
      { duration: 'eighth', motion: 'chordStep', delta: 1 },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 },
      { duration: 'eighth', motion: 'anchor' },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 }
    ]
  },
  {
    id: 'dotted-imitation',
    minDifficulty: 2,
    cells: [
      { duration: 'dotted-quarter', motion: 'anchor' },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 },
      { duration: 'eighth', motion: 'anchor' },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 }
    ]
  },
  {
    id: 'bariolage-figure',
    minDifficulty: 2,
    cells: [
      { duration: 'eighth', motion: 'anchor' },
      { duration: 'eighth', motion: 'chordStep', delta: 1 },
      { duration: 'eighth', motion: 'returnAnchor' },
      { duration: 'eighth', motion: 'chordStep', delta: -1 },
      { duration: 'eighth', motion: 'anchor' },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 }
    ]
  },

  // --- Level 3: Two-Part Inventions (16ths, Mordents, Turns, Dotted-8th+16th) ---
  {
    id: 'invention-mordent-entry',
    minDifficulty: 3,
    cells: [
      { duration: 'eighth', isRest: true, motion: 'anchor' },
      { duration: 'sixteenth', motion: 'anchor' },
      { duration: 'sixteenth', motion: 'scaleStep', delta: 1 },
      { duration: 'eighth', motion: 'returnAnchor' },
      { duration: 'eighth', motion: 'chordStep', delta: 1 },
      { duration: 'eighth', motion: 'anchor' },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 }
    ]
  },
  {
    id: 'invention-sixteenth-run',
    minDifficulty: 3,
    cells: [
      { duration: 'quarter', motion: 'anchor' },
      { duration: 'sixteenth', motion: 'scaleStep', delta: 1 },
      { duration: 'sixteenth', motion: 'scaleStep', delta: 1 },
      { duration: 'sixteenth', motion: 'scaleStep', delta: 1 },
      { duration: 'sixteenth', motion: 'scaleStep', delta: 1 },
      { duration: 'eighth', motion: 'anchor' },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 },
      { duration: 'quarter', motion: 'chordStep', delta: -1 }
    ]
  },
  {
    id: 'french-dotted-invention',
    minDifficulty: 3,
    cells: [
      { duration: 'dotted-eighth', motion: 'anchor' },
      { duration: 'sixteenth', motion: 'scaleStep', delta: 1 },
      { duration: 'eighth', motion: 'chordStep', delta: 1 },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 },
      { duration: 'dotted-quarter', motion: 'anchor' },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 }
    ]
  },
  {
    id: 'bach-turn-subject',
    minDifficulty: 3,
    cells: [
      { duration: 'quarter', motion: 'anchor' },
      { duration: 'sixteenth', motion: 'scaleStep', delta: 1 },
      { duration: 'sixteenth', motion: 'scaleStep', delta: -1 },
      { duration: 'sixteenth', motion: 'scaleStep', delta: -1 },
      { duration: 'sixteenth', motion: 'scaleStep', delta: 1 },
      { duration: 'eighth', motion: 'anchor' },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 }
    ]
  }
];

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function getActiveHarmonicEvent(events: HarmonicEvent[], beatOffset: number): HarmonicEvent {
  for (let i = events.length - 1; i >= 0; i--) {
    if (beatOffset >= events[i].beatStart - 1e-5) {
      return events[i];
    }
  }
  return events[0];
}

function getLastPitch(notes: NoteData[]): NotePitch | null {
  for (let i = notes.length - 1; i >= 0; i--) {
    if (!notes[i].isRest && notes[i].pitch) return notes[i].pitch!;
  }
  return null;
}

function getPitchAtBeat(notes: NoteData[], targetBeat: number): NotePitch | null {
  let offset = 0;
  for (const n of notes) {
    const dur = DURATION_SPECS[n.duration].quarterBeats;
    if (targetBeat >= offset - 1e-5 && targetBeat < offset + dur - 1e-5) {
      return n.isRest ? null : (n.pitch ?? null);
    }
    offset += dur;
  }
  return null;
}

function getScaleModeForBaroque(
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
 * Steps diatonically within [minMidi, maxMidi] WITHOUT octave-teleporting.
 * Also avoids augmented 2nds in minor keys by switching to melodic/natural mode if a step spans 3 semitones.
 */
function stepBaroqueScale(
  current: NotePitch,
  stepDelta: number,
  keyKey: string,
  ev: HarmonicEvent,
  minMidi: number,
  maxMidi: number
): NotePitch {
  if (stepDelta === 0) return current;
  const keyInfo = getKeyInfo(keyKey);
  const mode = getScaleModeForBaroque(ev.functionName, keyInfo.isMinor, stepDelta);

  let next = stepOffsetToPitch(current, stepDelta, keyKey, mode);

  // Avoid melodic augmented 2nd (3 semitones for a single diatonic step in harmonic minor)
  if (keyInfo.isMinor && Math.abs(stepDelta) === 1 && Math.abs(next.midi - current.midi) === 3) {
    const altMode: ScaleMode = stepDelta > 0 ? 'melodic' : 'natural';
    next = stepOffsetToPitch(current, stepDelta, keyKey, altMode);
  }

  // If stepping out of range, reflect direction instead of wrapping by 12 semitones
  if (next.midi < minMidi || next.midi > maxMidi) {
    const altMode = getScaleModeForBaroque(ev.functionName, keyInfo.isMinor, -stepDelta);
    const reflected = stepOffsetToPitch(current, -stepDelta, keyKey, altMode);
    if (reflected.midi >= minMidi && reflected.midi <= maxMidi) {
      return reflected;
    }
    return current;
  }

  // Preserve secondary-dominant accidental if stepping onto the chord's altered degree (e.g. F# in V/V)
  if (ev.functionName.includes('/')) {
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

/**
 * Moves by delta chord tones strictly within [minMidi, maxMidi] without wrapping.
 */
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

// Consonant vertical intervals mod 12: unison/8ve (0), m3 (3), M3 (4), P5 (7), m6 (8), M6 (9)
function isConsonantInterval(midiA: number, midiB: number): boolean {
  const interval = Math.abs(midiA - midiB) % 12;
  return (
    interval === 0 ||
    interval === 3 ||
    interval === 4 ||
    interval === 7 ||
    interval === 8 ||
    interval === 9
  );
}

function isParallelPerfect(
  prevLow: number,
  prevHigh: number,
  currLow: number,
  currHigh: number
): boolean {
  if (prevLow === currLow && prevHigh === currHigh) return false;
  const prevInt = Math.abs(prevHigh - prevLow) % 12;
  const currInt = Math.abs(currHigh - currLow) % 12;
  if (currInt !== 0 && currInt !== 7) return false;
  if (prevInt !== currInt) return false;
  const lowDir = Math.sign(currLow - prevLow);
  const highDir = Math.sign(currHigh - prevHigh);
  return lowDir !== 0 && lowDir === highDir;
}

/**
 * Selects the best consonant chord tone for a voice against an optional other-voice pitch,
 * preferring imperfect consonances (3rds/6ths/10ths), smooth voice-leading, contrary motion,
 * and avoiding parallel 5ths/octaves.
 */
function pickConsonantChordTone(
  chord: ChordDefinition,
  targetMidi: number,
  minMidi: number,
  maxMidi: number,
  otherPitch: NotePitch | null,
  prevSelfMidi: number | null,
  prevOtherMidi: number | null,
  isBassVoice: boolean,
  preferBassPitch: boolean = false
): NotePitch {
  let candidates = getChordTonesInRange(chord.pitches, minMidi, maxMidi);
  if (candidates.length === 0) {
    return getClosestChordTone(targetMidi, chord.pitches, minMidi, maxMidi);
  }

  // On beat 1 for bass, strongly respect explicit chord inversions (e.g. ii6, V6, I64)
  // as long as at least one inverted bass candidate is consonant with the upper voice
  if (isBassVoice && preferBassPitch && chord.bassPitch) {
    const bp = chord.bassPitch;
    const invCandidates = candidates.filter(
      c => c.step === bp.step && (c.alter || 0) === (bp.alter || 0)
    );
    const consonantInv = otherPitch
      ? invCandidates.filter(c => isConsonantInterval(c.midi, otherPitch.midi))
      : invCandidates;
    if (consonantInv.length > 0) {
      candidates = consonantInv;
    }
  }

  let best = candidates[0];
  let bestScore = Infinity;

  for (const cand of candidates) {
    let score = Math.abs(cand.midi - targetMidi) * 1.1;

    if (isBassVoice) {
      if (chord.bassPitch && cand.step === chord.bassPitch.step) {
        score -= 4.0;
      } else if (!chord.bassPitch && cand.step === chord.rootStep) {
        score -= 2.5;
      }
    }

    if (otherPitch) {
      const iv = Math.abs(otherPitch.midi - cand.midi) % 12;
      if (!isConsonantInterval(cand.midi, otherPitch.midi)) {
        score += 120; // Hard avoidance of strong-beat dissonance
      } else if (iv === 3 || iv === 4 || iv === 8 || iv === 9) {
        score -= 4.5; // Reward rich Baroque 3rds, 6ths, and 10ths
      } else if (iv === 0) {
        score += 3.5; // Slight penalty for hollow octaves mid-phrase
      } else if (iv === 7) {
        score += 1.5; // Slight preference for 3rds/6ths over bare 5ths
      }

      if (prevSelfMidi !== null && prevOtherMidi !== null) {
        const pLow = Math.min(prevSelfMidi, prevOtherMidi);
        const pHigh = Math.max(prevSelfMidi, prevOtherMidi);
        const cLow = Math.min(cand.midi, otherPitch.midi);
        const cHigh = Math.max(cand.midi, otherPitch.midi);

        if (isParallelPerfect(pLow, pHigh, cLow, cHigh)) {
          score += 80; // Avoid parallel 5ths and octaves
        }

        // Reward contrary motion!
        const selfDir = Math.sign(cand.midi - prevSelfMidi);
        const otherDir = Math.sign(otherPitch.midi - prevOtherMidi);
        if (selfDir !== 0 && otherDir !== 0 && selfDir === -otherDir) {
          score -= 3.0;
        }
      }
    }

    if (score < bestScore) {
      bestScore = score;
      best = cand;
    }
  }

  return best;
}

/**
 * Applies idiomatic Baroque keyboard articulation:
 * detach quarter-note leaps (>= 3 semitones), keep stepwise runs legato.
 */
function applyBaroqueArticulation(notes: NoteData[]): NoteData[] {
  return notes.map((n, idx) => {
    if (n.isRest || n.tie || n.duration !== 'quarter') return n;
    const prev = idx > 0 ? notes[idx - 1] : null;
    const next = idx < notes.length - 1 ? notes[idx + 1] : null;
    const leapFromPrev =
      prev && !prev.isRest && prev.pitch && n.pitch
        ? Math.abs(n.pitch.midi - prev.pitch.midi) >= 3
        : false;
    const leapToNext =
      next && !next.isRest && next.pitch && n.pitch
        ? Math.abs(next.pitch.midi - n.pitch.midi) >= 3
        : false;

    if (leapFromPrev || leapToNext) {
      return { ...n, articulations: ['staccato' as ArticulationType] };
    }
    return n;
  });
}

/**
 * Realizes a 1-bar Baroque subject in either RH or LH, strictly honoring split-harmony events
 * and keeping strong beats anchored to chord tones.
 */
function realizeBaroqueSubject(
  subject: BaroqueSubject,
  events: HarmonicEvent[],
  startTargetMidi: number,
  invertContour: boolean,
  keyKey: string,
  minMidi: number,
  maxMidi: number,
  isBassVoice: boolean
): NoteData[] {
  const dirSign = invertContour ? -1 : 1;
  const firstEvent = events[0];
  let curr = isBassVoice
    ? chooseBassNote(firstEvent.chord, startTargetMidi, minMidi, maxMidi, true)
    : getClosestChordTone(startTargetMidi, firstEvent.chord.pitches, minMidi, maxMidi);

  let initialAnchor = curr;
  let hasSounded = false;
  let beatOffset = 0;
  const notes: NoteData[] = [];

  for (let i = 0; i < subject.cells.length; i++) {
    const cell = subject.cells[i];
    const durBeats = DURATION_SPECS[cell.duration].quarterBeats;
    const ev = getActiveHarmonicEvent(events, beatOffset);

    if (cell.isRest) {
      notes.push(makeRest(cell.duration));
      beatOffset += durBeats;
      continue;
    }

    let nextPitch: NotePitch;
    const triadTones = ev.chord.pitches.slice(0, 3);
    if (!hasSounded) {
      // First sounding note: anchor cleanly to active triad
      nextPitch = isBassVoice
        ? chooseBassNote(ev.chord, startTargetMidi, minMidi, maxMidi, true)
        : getClosestChordTone(startTargetMidi, triadTones, minMidi, maxMidi);
      initialAnchor = nextPitch;
      hasSounded = true;
    } else if (cell.motion === 'anchor') {
      // Strong-beat (e.g. beat 3) triad anchor: stay smoothly connected to previous note
      nextPitch = getClosestChordTone(curr.midi, triadTones, minMidi, maxMidi);
    } else if (cell.motion === 'returnAnchor') {
      nextPitch = initialAnchor;
    } else if (cell.motion === 'chordStep') {
      const delta = (cell.delta ?? 1) * dirSign;
      nextPitch = stepChordToneBounded(curr, ev.chord.pitches, delta, minMidi, maxMidi);
    } else {
      const delta = (cell.delta ?? 1) * dirSign;
      nextPitch = stepBaroqueScale(curr, delta, keyKey, ev, minMidi, maxMidi);
    }

    notes.push(makeNote(nextPitch, cell.duration));
    curr = nextPitch;
    beatOffset += durBeats;
  }

  return applyBaroqueArticulation(notes);
}

/**
 * Builds a counterpoint-checked companion voice (countersubject / bass foundation / suspension)
 * against an already-realized active subject voice.
 */
function buildCompanionLine(
  activeVoice: NoteData[],
  events: HarmonicEvent[],
  prevSelfMidi: number,
  prevOtherMidi: number | null,
  keyKey: string,
  minMidi: number,
  maxMidi: number,
  isBassVoice: boolean,
  difficulty: DifficultyLevel,
  styleVariant: 'foundation' | 'walking' | 'suspension' | 'restEntry'
): NoteData[] {
  const ev1 = getActiveHarmonicEvent(events, 0);
  const ev3 = getActiveHarmonicEvent(events, 2.0);
  const activeBeat1 = getPitchAtBeat(activeVoice, 0);
  const activeBeat2 = getPitchAtBeat(activeVoice, 1.0);
  const activeBeat3 = getPitchAtBeat(activeVoice, 2.0);
  const activeBeat4 = getPitchAtBeat(activeVoice, 3.0);

  // Beat 1 consonant chord tone
  const b1 = pickConsonantChordTone(
    ev1.chord,
    prevSelfMidi,
    minMidi,
    maxMidi,
    activeBeat1,
    prevSelfMidi,
    prevOtherMidi,
    isBassVoice,
    isBassVoice // respect chord inversions in bass
  );

  // Determine preferred contrary direction for beat 3
  const activeDir =
    activeBeat1 && activeBeat3 ? Math.sign(activeBeat3.midi - activeBeat1.midi) : 0;
  const targetBeat3Midi =
    activeDir !== 0 ? b1.midi - activeDir * 3 : b1.midi + (b1.midi > (minMidi + maxMidi) / 2 ? -3 : 3);

  const b3 = pickConsonantChordTone(
    ev3.chord,
    targetBeat3Midi,
    minMidi,
    maxMidi,
    activeBeat3,
    b1.midi,
    activeBeat1?.midi ?? prevOtherMidi,
    isBassVoice,
    isBassVoice && events.length === 2
  );

  // Variant 1: L1 clean half-note bass foundation (or half + two quarters)
  if (styleVariant === 'foundation') {
    if (difficulty === 1 && events.length === 1 && Math.random() < 0.55) {
      return [makeNote(b1, 'half'), makeNote(b3, 'half')];
    }
    const b4Target = b3.midi + (b3.midi > (minMidi + maxMidi) / 2 ? -2 : 2);
    const b4 = pickConsonantChordTone(
      ev3.chord,
      b4Target,
      minMidi,
      maxMidi,
      activeBeat4,
      b3.midi,
      activeBeat3?.midi ?? null,
      isBassVoice,
      false
    );
    return applyBaroqueArticulation([
      makeNote(b1, 'half'),
      makeNote(b3, 'quarter'),
      makeNote(b4, 'quarter')
    ]);
  }

  // Variant 2: Crisp Baroque rest-entry bass (half rest -> beat 3-4 pickup into bar 2 imitation)
  if (styleVariant === 'restEntry' && isBassVoice) {
    const b4 = stepBaroqueScale(
      b3,
      b3.midi > (minMidi + maxMidi) / 2 ? -1 : 1,
      keyKey,
      ev3,
      minMidi,
      maxMidi
    );
    return applyBaroqueArticulation([
      makeRest('half'),
      makeNote(b3, 'quarter'),
      makeNote(b4, 'quarter')
    ]);
  }

  // Variant 3: Prepared Baroque Suspension (beat 2 tied across beat 3, resolving down by step on beat 4)
  if (styleVariant === 'suspension' && !isBassVoice && difficulty >= 2) {
    // Pick a beat-2 pitch that is 1 step ABOVE a consonant beat-4 chord tone (classic 4-3 or 7-6 suspension)
    const b4Target = pickConsonantChordTone(
      ev3.chord,
      b1.midi - 2,
      minMidi,
      maxMidi,
      activeBeat4,
      b1.midi,
      activeBeat1?.midi ?? null,
      false,
      false
    );
    const prepPitch = stepBaroqueScale(b4Target, 1, keyKey, ev1, minMidi, maxMidi);
    const prepIsValid =
      prepPitch.midi > b4Target.midi &&
      prepPitch.midi <= maxMidi &&
      (!activeBeat2 || isConsonantInterval(prepPitch.midi, activeBeat2.midi));

    if (prepIsValid) {
      return [
        makeNote(b1, 'quarter'),
        makeNote(prepPitch, 'quarter', { tie: 'start' }),
        makeNote(prepPitch, 'quarter', { tie: 'stop' }),
        makeNote(b4Target, 'quarter')
      ];
    }
  }

  // Variant 4 (default): Smooth walking quarter-note countersubject in contrary motion
  const stepDir12 = b3.midi > b1.midi ? 1 : b3.midi < b1.midi ? -1 : activeDir <= 0 ? 1 : -1;
  let b2 = stepBaroqueScale(b1, stepDir12, keyKey, ev1, minMidi, maxMidi);
  // If beat 1 and beat 3 are the same pitch, use a neat neighbor or chord skip on beat 2
  if (b2.midi === b1.midi) {
    b2 = stepChordToneBounded(b1, ev1.chord.pitches, stepDir12, minMidi, maxMidi);
  }
  // Avoid parallel perfect intervals on beat 2 if both voices move
  if (
    activeBeat1 &&
    activeBeat2 &&
    isParallelPerfect(
      Math.min(b1.midi, activeBeat1.midi),
      Math.max(b1.midi, activeBeat1.midi),
      Math.min(b2.midi, activeBeat2.midi),
      Math.max(b2.midi, activeBeat2.midi)
    )
  ) {
    b2 = pickConsonantChordTone(
      ev1.chord,
      b1.midi - stepDir12 * 2,
      minMidi,
      maxMidi,
      activeBeat2,
      b1.midi,
      activeBeat1.midi,
      isBassVoice,
      false
    );
  }

  const stepDir34 =
    b3.midi > (minMidi + maxMidi) / 2 ? -1 : b3.midi < (minMidi + maxMidi) / 2 ? 1 : -stepDir12;
  const b4 = pickConsonantChordTone(
    ev3.chord,
    b3.midi + stepDir34 * 2,
    minMidi,
    maxMidi,
    activeBeat4,
    b3.midi,
    activeBeat3?.midi ?? null,
    isBassVoice,
    false
  );

  return applyBaroqueArticulation([
    makeNote(b1, 'quarter'),
    makeNote(b2, 'quarter'),
    makeNote(b3, 'quarter'),
    makeNote(b4, 'quarter')
  ]);
}

/**
 * Realizes a Baroque 2-beat sequential episode (Fortspinnung) on bar 3 (phrasePos === 2),
 * strictly honoring split chords (e.g. ii6|V7, I64|V7, V/V|V7) with interlocking counterpoint.
 */
function realizeBaroqueSequenceBar(
  hm: HarmonicMeasure,
  prevRhMidi: number,
  prevLhMidi: number,
  keyKey: string,
  difficulty: DifficultyLevel,
  lhMinMidi: number,
  rhMaxMidi: number,
  isPreFinalDrive: boolean
): { trebleNotes: NoteData[]; bassNotes: NoteData[] } {
  const { events } = hm;
  const keyInfo = getKeyInfo(keyKey);
  const ev1 = getActiveHarmonicEvent(events, 0);
  const ev2 = getActiveHarmonicEvent(events, 2.0);

  // --- Special case: Bar 7 (pre-final authentic cadence drive) ---
  if (isPreFinalDrive) {
    // LH plays crisp bass motion: beats 1-2 on ev1 (e.g. ii6 / IV / I64), beats 3-4 on V7/V with octave drop or stepwise dominant
    const lh1 = chooseBassNote(ev1.chord, prevLhMidi, lhMinMidi, LH_MAX_MIDI, true);
    const lh2 = stepBaroqueScale(lh1, lh1.midi > 52 ? -1 : 1, keyKey, ev1, lhMinMidi, LH_MAX_MIDI);

    // Dominant root on beat 3 (e.g., G3 -> G2 octave drop or G2 -> B2 leading motion)
    const domRootHigh = getClosestChordTone(55, [ev2.chord.pitches[0]], lhMinMidi, LH_MAX_MIDI);
    const domRootLow = getClosestChordTone(
      domRootHigh.midi - 12,
      [ev2.chord.pitches[0]],
      lhMinMidi,
      domRootHigh.midi
    );
    const lh3 = domRootHigh;
    const lh4 =
      domRootLow.midi < lh3.midi && domRootLow.midi >= lhMinMidi
        ? domRootLow
        : getClosestChordTone(lh3.midi + 4, ev2.chord.pitches, lhMinMidi, LH_MAX_MIDI);

    const bassNotes = applyBaroqueArticulation([
      makeNote(lh1, 'quarter'),
      makeNote(lh2, 'quarter'),
      makeNote(lh3, 'quarter'),
      makeNote(lh4, 'quarter')
    ]);

    // RH: beats 1-2 consonant approach over ev1; beats 3-4 idiomatic Baroque cadential formula ending on leading tone (scale degree 7)
    const rh1 = pickConsonantChordTone(
      ev1.chord,
      prevRhMidi,
      RH_MIN_MIDI,
      rhMaxMidi,
      lh1,
      prevRhMidi,
      prevLhMidi,
      false,
      false
    );

    const leadingToneBase = getScaleDegreePitch(
      keyKey,
      7,
      4,
      keyInfo.isMinor ? 'harmonic' : 'natural'
    );
    const leadingTone = getClosestChordTone(
      rh1.midi,
      [leadingToneBase],
      RH_MIN_MIDI,
      rhMaxMidi - 2
    );
    const supertonic = stepBaroqueScale(leadingTone, 2, keyKey, ev2, RH_MIN_MIDI, rhMaxMidi);
    const tonicAbove = stepBaroqueScale(leadingTone, 1, keyKey, ev2, RH_MIN_MIDI, rhMaxMidi);

    // Pick beat-3 RH pitch consonant with lh3 (dominant root -> supertonic 2 or dominant 5 or leading tone 7)
    const rh3 = pickConsonantChordTone(
      ev2.chord,
      supertonic.midi,
      RH_MIN_MIDI,
      rhMaxMidi,
      lh3,
      rh1.midi,
      lh1.midi,
      false,
      false
    );

    let trebleNotes: NoteData[];
    if (difficulty === 1) {
      // L1: clean quarter-note cadential drive ending on leading tone
      const rh2 = stepBaroqueScale(
        rh1,
        rh3.midi >= rh1.midi ? 1 : -1,
        keyKey,
        ev1,
        RH_MIN_MIDI,
        rhMaxMidi
      );
      trebleNotes = [
        makeNote(rh1, 'quarter'),
        makeNote(rh2, 'quarter'),
        makeNote(rh3, 'quarter'),
        makeNote(leadingTone, 'quarter')
      ];
    } else if (difficulty === 3) {
      // L3: Baroque written-out cadential trill/turn into the leading tone!
      const rh1b = stepBaroqueScale(rh1, 1, keyKey, ev1, RH_MIN_MIDI, rhMaxMidi);
      const rh1c = stepBaroqueScale(rh1b, -1, keyKey, ev1, RH_MIN_MIDI, rhMaxMidi);
      const rh1d = stepBaroqueScale(rh1c, -1, keyKey, ev1, RH_MIN_MIDI, rhMaxMidi);
      const upperAux = stepBaroqueScale(rh3, 1, keyKey, ev2, RH_MIN_MIDI, rhMaxMidi);
      trebleNotes = [
        makeNote(rh1, 'eighth'),
        makeNote(rh1b, 'eighth'),
        makeNote(rh1c, 'eighth'),
        makeNote(rh1d, 'eighth'),
        // Beat 3: written-out Baroque trill (four 16ths on rh3/upperAux) -> Beat 4: dotted-8th + 16th or two 8ths to leading tone
        makeNote(rh3, 'sixteenth'),
        makeNote(upperAux, 'sixteenth'),
        makeNote(rh3, 'sixteenth'),
        makeNote(upperAux, 'sixteenth'),
        makeNote(tonicAbove, 'eighth'),
        makeNote(leadingTone, 'eighth')
      ];
    } else {
      // L2: Flowing eighth-note Baroque cadential turn landing on leading tone
      const rh1b = stepBaroqueScale(rh1, 1, keyKey, ev1, RH_MIN_MIDI, rhMaxMidi);
      const rh1c = stepBaroqueScale(rh1b, -1, keyKey, ev1, RH_MIN_MIDI, rhMaxMidi);
      const rh1d = stepBaroqueScale(rh1c, -1, keyKey, ev1, RH_MIN_MIDI, rhMaxMidi);
      const rh3b = stepBaroqueScale(rh3, -1, keyKey, ev2, RH_MIN_MIDI, rhMaxMidi);
      trebleNotes = [
        makeNote(rh1, 'eighth'),
        makeNote(rh1b, 'eighth'),
        makeNote(rh1c, 'eighth'),
        makeNote(rh1d, 'eighth'),
        makeNote(rh3, 'eighth'),
        makeNote(rh3b, 'eighth'),
        makeNote(leadingTone, 'quarter')
      ];
    }

    return { trebleNotes, bassNotes };
  }

  // --- Standard Bar 3: 2-Beat Sequential Episode ---
  // Choose a direction for the 2-beat sequence (step down or up from beats 1-2 to beats 3-4)
  const seqDir: 1 | -1 = prevRhMidi > 71 ? -1 : 1;

  // Build RH 2-beat sequence first, keeping beats 1 & 3 consonant with any explicit bass inversion
  const rh1 = pickConsonantChordTone(
    ev1.chord,
    prevRhMidi,
    RH_MIN_MIDI,
    rhMaxMidi,
    ev1.chord.bassPitch ?? null,
    prevRhMidi,
    prevLhMidi,
    false,
    false
  );
  const rh3 = pickConsonantChordTone(
    ev2.chord,
    rh1.midi + seqDir * 2,
    RH_MIN_MIDI,
    rhMaxMidi,
    ev2.chord.bassPitch ?? null,
    rh1.midi,
    prevLhMidi,
    false,
    false
  );

  let trebleNotes: NoteData[];
  if (difficulty === 1) {
    // L1: quarter + eighth + eighth sequenced cleanly across beats 1-2 and 3-4
    const rh1b = stepBaroqueScale(rh1, seqDir, keyKey, ev1, RH_MIN_MIDI, rhMaxMidi);
    const rh1c = stepBaroqueScale(rh1b, -seqDir, keyKey, ev1, RH_MIN_MIDI, rhMaxMidi);
    const rh3b = stepBaroqueScale(rh3, seqDir, keyKey, ev2, RH_MIN_MIDI, rhMaxMidi);
    const rh3c = stepBaroqueScale(rh3b, -seqDir, keyKey, ev2, RH_MIN_MIDI, rhMaxMidi);
    trebleNotes = [
      makeNote(rh1, 'quarter'),
      makeNote(rh1b, 'eighth'),
      makeNote(rh1c, 'eighth'),
      makeNote(rh3, 'quarter'),
      makeNote(rh3b, 'eighth'),
      makeNote(rh3c, 'eighth')
    ];
  } else if (difficulty === 3 && Math.random() < 0.5) {
    // L3: 2-beat Baroque 16th-note sequential cell (eighth + 16th + 16th + eighth + eighth)
    const a2 = stepBaroqueScale(rh1, 1, keyKey, ev1, RH_MIN_MIDI, rhMaxMidi);
    const a3 = rh1;
    const a4 = stepBaroqueScale(rh1, -1, keyKey, ev1, RH_MIN_MIDI, rhMaxMidi);
    const a5 = stepChordToneBounded(rh1, ev1.chord.pitches, seqDir, RH_MIN_MIDI, rhMaxMidi);

    const b2 = stepBaroqueScale(rh3, 1, keyKey, ev2, RH_MIN_MIDI, rhMaxMidi);
    const b3 = rh3;
    const b4 = stepBaroqueScale(rh3, -1, keyKey, ev2, RH_MIN_MIDI, rhMaxMidi);
    const b5 = stepChordToneBounded(rh3, ev2.chord.pitches, seqDir, RH_MIN_MIDI, rhMaxMidi);

    trebleNotes = [
      makeNote(rh1, 'eighth'),
      makeNote(a2, 'sixteenth'),
      makeNote(a3, 'sixteenth'),
      makeNote(a4, 'eighth'),
      makeNote(a5, 'eighth'),
      makeNote(rh3, 'eighth'),
      makeNote(b2, 'sixteenth'),
      makeNote(b3, 'sixteenth'),
      makeNote(b4, 'eighth'),
      makeNote(b5, 'eighth')
    ];
  } else {
    // L2-L3: Classic 4-eighth Baroque neighbor/arpeggio sequence (beats 1-2 & 3-4)
    const a2 = stepBaroqueScale(rh1, seqDir, keyKey, ev1, RH_MIN_MIDI, rhMaxMidi);
    const a3 = stepBaroqueScale(a2, seqDir, keyKey, ev1, RH_MIN_MIDI, rhMaxMidi);
    const a4 = stepBaroqueScale(a3, -seqDir, keyKey, ev1, RH_MIN_MIDI, rhMaxMidi);

    const b2 = stepBaroqueScale(rh3, seqDir, keyKey, ev2, RH_MIN_MIDI, rhMaxMidi);
    const b3 = stepBaroqueScale(b2, seqDir, keyKey, ev2, RH_MIN_MIDI, rhMaxMidi);
    const b4 = stepBaroqueScale(b3, -seqDir, keyKey, ev2, RH_MIN_MIDI, rhMaxMidi);

    trebleNotes = [
      makeNote(rh1, 'eighth'),
      makeNote(a2, 'eighth'),
      makeNote(a3, 'eighth'),
      makeNote(a4, 'eighth'),
      makeNote(rh3, 'eighth'),
      makeNote(b2, 'eighth'),
      makeNote(b3, 'eighth'),
      makeNote(b4, 'eighth')
    ];
  }

  // Build LH in guaranteed contrary-motion consonance against RH
  const bassNotes = buildCompanionLine(
    trebleNotes,
    events,
    prevLhMidi,
    prevRhMidi,
    keyKey,
    lhMinMidi,
    LH_MAX_MIDI,
    true,
    difficulty,
    difficulty === 1 ? 'foundation' : 'walking'
  );

  return { trebleNotes, bassNotes };
}

/**
 * Realizes a clean, idiomatic Baroque cadence bar (internal Half/Authentic or Final PAC).
 * Never places an unresolved half-note 7th on beat 1!
 */
function realizeBaroqueCadenceBar(
  hm: HarmonicMeasure,
  prevRhMidi: number,
  prevLhMidi: number,
  keyKey: string,
  difficulty: DifficultyLevel,
  lhMinMidi: number,
  rhMaxMidi: number
): { trebleNotes: NoteData[]; bassNotes: NoteData[] } {
  const { blueprint, events } = hm;
  const ev = events[events.length - 1];
  const chord = ev.chord;

  // --- Final Bar (Root-position Perfect Authentic Cadence) ---
  if (blueprint.isFinal) {
    const lhTonic = chooseBassNote(chord, prevLhMidi, lhMinMidi, 52, false);
    const rhTonic = getClosestChordTone(prevRhMidi, [chord.pitches[0]], RH_MIN_MIDI, rhMaxMidi);
    return {
      trebleNotes: [makeNote(rhTonic, 'whole')],
      bassNotes: [makeNote(lhTonic, 'whole')]
    };
  }

  // --- Internal Half Cadence (V) or Internal Authentic Cadence (I / i) ---
  const lhRoot = chooseBassNote(chord, prevLhMidi, lhMinMidi, LH_MAX_MIDI, false);

  // Pick a consonant chord tone for beat 1 (preferring 3rd or 5th on HC, tonic or 3rd on internal AC)
  const preferredGoalPitch =
    blueprint.cadenceType === 'half'
      ? chord.pitches[1] || chord.pitches[0] // 3rd (leading tone) or root of V
      : chord.pitches[0]; // tonic

  const rhGoal = pickConsonantChordTone(
    chord,
    getClosestChordTone(prevRhMidi, [preferredGoalPitch], RH_MIN_MIDI, rhMaxMidi).midi,
    RH_MIN_MIDI,
    rhMaxMidi,
    lhRoot,
    prevRhMidi,
    prevLhMidi,
    false,
    false
  );

  // Beat 1 starts on a consonant chord tone (different from rhGoal if possible, or same with crisp ornament)
  const rhBeat1 = pickConsonantChordTone(
    chord,
    prevRhMidi,
    RH_MIN_MIDI,
    rhMaxMidi,
    lhRoot,
    prevRhMidi,
    prevLhMidi,
    false,
    false
  );

  // LH cadence punctuation: half + quarter + rest (or L2-L3 octave drop + breath rest)
  const lhLow = getClosestChordTone(lhRoot.midi - 12, [chord.pitches[0]], lhMinMidi, lhRoot.midi);
  const lhBeat3 =
    difficulty >= 2 && lhLow.midi < lhRoot.midi && lhLow.midi >= lhMinMidi ? lhLow : lhRoot;

  const bassNotes: NoteData[] = [
    makeNote(lhRoot, 'half'),
    makeNote(lhBeat3, 'quarter', { articulations: ['staccato'] }),
    makeRest('quarter')
  ];

  // RH cadence arrival + coordinated beat-4 breath rest (or L2-L3 clean 2-eighth pickup into next phrase)
  let trebleNotes: NoteData[];
  if (difficulty === 1) {
    trebleNotes = [
      makeNote(rhBeat1, 'quarter'),
      makeNote(rhGoal, 'half'),
      makeRest('quarter')
    ];
  } else {
    // Smooth stepwise/chordal Baroque cadence figure resolving onto beat 3, followed by beat-4 rest
    const midStep = stepBaroqueScale(
      rhBeat1,
      rhGoal.midi >= rhBeat1.midi ? 1 : -1,
      keyKey,
      ev,
      RH_MIN_MIDI,
      rhMaxMidi
    );
    trebleNotes = [
      makeNote(rhBeat1, 'quarter'),
      makeNote(midStep, 'eighth'),
      makeNote(
        stepBaroqueScale(midStep, rhGoal.midi >= midStep.midi ? 1 : -1, keyKey, ev, RH_MIN_MIDI, rhMaxMidi),
        'eighth'
      ),
      makeNote(rhGoal, 'quarter', { articulations: ['staccato'] }),
      makeRest('quarter')
    ];
  }

  return { trebleNotes, bassNotes };
}

export const baroqueStyle: StyleRealizer = {
  id: 'baroque',
  displayName: 'Baroque Two-Part Invention (Counterpoint)',
  shortLabel: 'Baroque Invention',
  titlePrefix: 'Two-Part Invention',
  tempoText: 'Allegro moderato',
  tempoByDifficulty: { 1: 84, 2: 96, 3: 108 },
  timeSignature: { beats: 4, beatType: 4, name: '4/4' },
  pedagogicalTags: ['Two-Part Imitation', 'Contrary Motion', 'Baroque Sequences'],

  realizePiece(
    harmonicMeasures: HarmonicMeasure[],
    timeSignature: TimeSignature,
    keyKey: string,
    difficulty: DifficultyLevel
  ): MeasureData[] {
    const measures: MeasureData[] = [];
    const lhMinMidi = difficulty === 1 ? 43 : 40; // L1: G2..B3 (compact), L2-L3: E2..B3
    const rhMaxMidi = difficulty === 1 ? 76 : 81; // L1: C4..E5, L2-L3: C4..A5

    // Pick primary subject appropriate for difficulty level
    const eligibleSubjects = BAROQUE_SUBJECTS.filter(
      s => s.minDifficulty <= difficulty && (s.maxDifficulty === undefined || difficulty <= s.maxDifficulty)
    );
    const subjectA = pick(eligibleSubjects);

    // Optional secondary subject for longer forms or B section contrast
    const altSubjects = eligibleSubjects.filter(s => s.id !== subjectA.id);
    const subjectB = altSubjects.length > 0 ? pick(altSubjects) : subjectA;

    // Decide whether Bar 1 uses a crisp rest-entry bass (classic Invention opening) at L2-L3
    const useRestEntryOpening = difficulty >= 2 && Math.random() < 0.45;

    let prevRhMidi = 67; // G4
    let prevLhMidi = 48; // C3

    for (let i = 0; i < harmonicMeasures.length; i++) {
      const hm = harmonicMeasures[i];
      const { blueprint, events } = hm;

      // Use inverted contour in Section B, or in Phrase 2 of an 8-bar piece for genuine variety
      const isSectionB = blueprint.sectionId === 'B';
      const isSecondPhraseSwap = blueprint.phraseIndex % 2 === 1;
      const activeSubject = isSectionB ? subjectB : subjectA;
      const invertContour = isSectionB || (difficulty >= 2 && isSecondPhraseSwap && blueprint.phrasePos === 1);

      let trebleNotes: NoteData[];
      let bassNotes: NoteData[];

      if (blueprint.isFinal || blueprint.phrasePos === 3) {
        const cad = realizeBaroqueCadenceBar(
          hm,
          prevRhMidi,
          prevLhMidi,
          keyKey,
          difficulty,
          lhMinMidi,
          rhMaxMidi
        );
        trebleNotes = cad.trebleNotes;
        bassNotes = cad.bassNotes;
      } else if (blueprint.phrasePos === 2) {
        const isPreFinalDrive = i === harmonicMeasures.length - 2;
        const seq = realizeBaroqueSequenceBar(
          hm,
          prevRhMidi,
          prevLhMidi,
          keyKey,
          difficulty,
          lhMinMidi,
          rhMaxMidi,
          isPreFinalDrive
        );
        trebleNotes = seq.trebleNotes;
        bassNotes = seq.bassNotes;
      } else if (blueprint.phrasePos === 0) {
        if (isSecondPhraseSwap) {
          // Phrase 2 / 4: Voice-swapped exposition! LH leads with the subject; RH plays countersubject (or suspension)
          bassNotes = realizeBaroqueSubject(
            activeSubject,
            events,
            prevLhMidi,
            invertContour,
            keyKey,
            lhMinMidi,
            LH_MAX_MIDI,
            true
          );
          trebleNotes = buildCompanionLine(
            bassNotes,
            events,
            prevRhMidi,
            prevLhMidi,
            keyKey,
            RH_MIN_MIDI,
            rhMaxMidi,
            false,
            difficulty,
            difficulty >= 2 ? 'suspension' : 'walking'
          );
        } else {
          // Phrase 1 / 3: RH states the subject; LH provides clean bass foundation or rest-entry pickup
          trebleNotes = realizeBaroqueSubject(
            activeSubject,
            events,
            prevRhMidi,
            invertContour,
            keyKey,
            RH_MIN_MIDI,
            rhMaxMidi,
            false
          );
          const lhStyle =
            i === 0 && useRestEntryOpening
              ? 'restEntry'
              : difficulty === 1
                ? 'foundation'
                : 'walking';
          bassNotes = buildCompanionLine(
            trebleNotes,
            events,
            prevLhMidi,
            prevRhMidi,
            keyKey,
            lhMinMidi,
            LH_MAX_MIDI,
            true,
            difficulty,
            lhStyle
          );
        }
      } else {
        // phrasePos === 1: TRUE IMITATION! The answering hand takes the subject
        if (isSecondPhraseSwap) {
          // RH answers LH's subject from bar 5
          trebleNotes = realizeBaroqueSubject(
            activeSubject,
            events,
            prevRhMidi,
            invertContour,
            keyKey,
            RH_MIN_MIDI,
            rhMaxMidi,
            false
          );
          bassNotes = buildCompanionLine(
            trebleNotes,
            events,
            prevLhMidi,
            prevRhMidi,
            keyKey,
            lhMinMidi,
            LH_MAX_MIDI,
            true,
            difficulty,
            difficulty === 1 ? 'foundation' : 'walking'
          );
        } else {
          // LH answers RH's subject from bar 1; RH plays countersubject (with suspension at L2-L3)
          bassNotes = realizeBaroqueSubject(
            activeSubject,
            events,
            prevLhMidi,
            invertContour,
            keyKey,
            lhMinMidi,
            LH_MAX_MIDI,
            true
          );
          trebleNotes = buildCompanionLine(
            bassNotes,
            events,
            prevRhMidi,
            prevLhMidi,
            keyKey,
            RH_MIN_MIDI,
            rhMaxMidi,
            false,
            difficulty,
            difficulty >= 2 ? 'suspension' : 'walking'
          );
        }
      }

      const lastRh = getLastPitch(trebleNotes);
      const lastLh = getLastPitch(bassNotes);
      if (lastRh) prevRhMidi = lastRh.midi;
      if (lastLh) prevLhMidi = lastLh.midi;

      measures.push({
        measureNumber: hm.measureNumber,
        trebleNotes,
        bassNotes,
        timeSignature: i === 0 ? timeSignature : undefined
      });
    }

    return measures;
  }
};
