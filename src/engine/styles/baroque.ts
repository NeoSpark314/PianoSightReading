import { baroquePhrases, phraseBar } from './phrases';
import profiles from './profiles.json';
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
import { DURATION_SPECS, getFullMeasureDuration, makeNote, makeRest, makeTriplet } from '../durationUtils';
import { chooseBassNote } from '../voiceLeading';
import {
  getChordTonesInRange,
  getClosestChordTone,
  getKeyInfo,
  getScaleDegreePitch,
  stepScaleForEvent
} from '../pitchUtils';

interface BaroqueSubjectCell {
  duration: NoteDuration;
  isRest?: boolean;
  isTripletBeat?: boolean;
  motion: 'anchor' | 'chordStep' | 'scaleStep' | 'returnAnchor';
  delta?: number;
}

interface BaroqueSubject {
  id: string;
  meter: '4/4' | '3/4';
  minDifficulty: DifficultyLevel;
  maxDifficulty?: DifficultyLevel;
  cells: BaroqueSubjectCell[];
  answer?: BaroqueSubjectCell[];
}

// Curated idiomatic Baroque 4/4 & 3/4 subjects (Anna Magdalena -> Little Preludes -> Two-Part Inventions).
const BAROQUE_SUBJECTS: BaroqueSubject[] = [
  ...baroquePhrases,
  // --- 4/4 Level 1 ---
  {
    id: 'canon-walk',
    meter: '4/4',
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
    meter: '4/4',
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
    id: 'triadic-minuet-44',
    meter: '4/4',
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
    meter: '4/4',
    minDifficulty: 1,
    maxDifficulty: 2,
    cells: [
      { duration: 'dotted-quarter', motion: 'anchor' },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 },
      { duration: 'quarter', motion: 'anchor' },
      { duration: 'quarter', motion: 'scaleStep', delta: -1 }
    ]
  },

  // --- 4/4 Level 2 ---
  {
    id: 'invention-rest-eighths',
    meter: '4/4',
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
    meter: '4/4',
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
    id: 'bariolage-figure',
    meter: '4/4',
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

  // --- 4/4 Level 3 ---
  {
    id: 'invention-mordent-entry',
    meter: '4/4',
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
    id: 'invention-triplet-subject',
    meter: '4/4',
    minDifficulty: 3,
    cells: [
      { duration: 'quarter', motion: 'anchor' },
      { duration: 'quarter', isTripletBeat: true, motion: 'scaleStep', delta: 1 },
      { duration: 'eighth', motion: 'anchor' },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 },
      { duration: 'quarter', motion: 'chordStep', delta: -1 }
    ]
  },
  {
    id: 'french-dotted-invention',
    meter: '4/4',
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
    meter: '4/4',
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
  },

  // --- 3/4 Baroque Minuet / Dance Subjects ---
  {
    id: 'bach-minuet-step',
    meter: '3/4',
    minDifficulty: 1,
    maxDifficulty: 2,
    cells: [
      { duration: 'quarter', motion: 'anchor' },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 }
    ]
  },
  {
    id: 'bach-minuet-triad',
    meter: '3/4',
    minDifficulty: 1,
    maxDifficulty: 2,
    cells: [
      { duration: 'quarter', motion: 'anchor' },
      { duration: 'quarter', motion: 'chordStep', delta: 1 },
      { duration: 'quarter', motion: 'chordStep', delta: -1 }
    ]
  },
  {
    id: 'baroque-sarabande-34',
    meter: '3/4',
    minDifficulty: 2,
    cells: [
      { duration: 'dotted-quarter', motion: 'anchor' },
      { duration: 'eighth', motion: 'scaleStep', delta: 1 },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 }
    ]
  },
  {
    id: 'baroque-passepied-34',
    meter: '3/4',
    minDifficulty: 2,
    cells: [
      { duration: 'eighth', motion: 'anchor' },
      { duration: 'eighth', motion: 'chordStep', delta: 1 },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 },
      { duration: 'quarter', motion: 'chordStep', delta: -1 }
    ]
  },
  {
    id: 'invention-minuet-triplet',
    meter: '3/4',
    minDifficulty: 3,
    cells: [
      { duration: 'quarter', motion: 'anchor' },
      { duration: 'quarter', isTripletBeat: true, motion: 'scaleStep', delta: 1 },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 }
    ]
  },
  {
    id: 'polonaise-flourish-34',
    meter: '3/4',
    minDifficulty: 3,
    cells: [
      { duration: 'eighth', motion: 'anchor' },
      { duration: 'sixteenth', motion: 'scaleStep', delta: 1 },
      { duration: 'sixteenth', motion: 'scaleStep', delta: -1 },
      { duration: 'eighth', motion: 'chordStep', delta: 1 },
      { duration: 'eighth', motion: 'scaleStep', delta: -1 },
      { duration: 'quarter', motion: 'chordStep', delta: -1 }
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

function getMaxMidi(notes: NoteData[]): number {
  let max = -1;
  for (const n of notes) {
    if (!n.isRest && n.pitch && n.pitch.midi > max) max = n.pitch.midi;
  }
  return max;
}

function getMinMidi(notes: NoteData[]): number {
  let min = 999;
  for (const n of notes) {
    if (!n.isRest && n.pitch && n.pitch.midi < min) min = n.pitch.midi;
  }
  return min;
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
        score += 120;
      } else if (iv === 3 || iv === 4 || iv === 8 || iv === 9) {
        score -= 4.5;
      } else if (iv === 0) {
        score += 3.5;
      } else if (iv === 7) {
        score += 1.5;
      }

      if (prevSelfMidi !== null && prevOtherMidi !== null) {
        const pLow = Math.min(prevSelfMidi, prevOtherMidi);
        const pHigh = Math.max(prevSelfMidi, prevOtherMidi);
        const cLow = Math.min(cand.midi, otherPitch.midi);
        const cHigh = Math.max(cand.midi, otherPitch.midi);

        if (isParallelPerfect(pLow, pHigh, cLow, cHigh)) {
          score += 80;
        }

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

function realizeBaroqueSubject(
  cells: BaroqueSubjectCell[],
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

  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i];
    const durBeats = DURATION_SPECS[cell.duration].quarterBeats;
    const ev = getActiveHarmonicEvent(events, beatOffset);

    if (cell.isRest) {
      notes.push(makeRest(cell.duration));
      beatOffset += durBeats;
      continue;
    }

    if (cell.isTripletBeat) {
      const d = (cell.delta ?? 1) * dirSign;
      const t1 = !hasSounded
        ? curr
        : stepScaleForEvent(curr, d, keyKey, ev, minMidi, maxMidi);
      const t2 = stepScaleForEvent(t1, d, keyKey, ev, minMidi, maxMidi);
      const t3 = stepScaleForEvent(t2, -d, keyKey, ev, minMidi, maxMidi);
      notes.push(...makeTriplet([t1, t2, t3]));
      curr = t3;
      hasSounded = true;
      beatOffset += 1.0;
      continue;
    }

    let nextPitch: NotePitch;
    const triadTones = ev.chord.pitches.slice(0, 3);
    if (!hasSounded) {
      nextPitch = isBassVoice
        ? chooseBassNote(ev.chord, startTargetMidi, minMidi, maxMidi, true)
        : getClosestChordTone(startTargetMidi, triadTones, minMidi, maxMidi);
      initialAnchor = nextPitch;
      hasSounded = true;
    } else if (cell.motion === 'anchor') {
      nextPitch = getClosestChordTone(curr.midi, triadTones, minMidi, maxMidi);
    } else if (cell.motion === 'returnAnchor') {
      nextPitch = initialAnchor;
    } else if (cell.motion === 'chordStep') {
      const delta = (cell.delta ?? 1) * dirSign;
      nextPitch = stepChordToneBounded(curr, ev.chord.pitches, delta, minMidi, maxMidi);
    } else {
      const delta = (cell.delta ?? 1) * dirSign;
      nextPitch = stepScaleForEvent(curr, delta, keyKey, ev, minMidi, maxMidi);
    }

    notes.push(makeNote(nextPitch, cell.duration));
    curr = nextPitch;
    beatOffset += durBeats;
  }

  return applyBaroqueArticulation(notes);
}

function buildCompanionLine(
  activeVoice: NoteData[],
  events: HarmonicEvent[],
  timeSignature: TimeSignature,
  prevSelfMidi: number,
  prevOtherMidi: number | null,
  keyKey: string,
  minMidi: number,
  maxMidi: number,
  isBassVoice: boolean,
  difficulty: DifficultyLevel,
  styleVariant: 'foundation' | 'walking' | 'suspension' | 'restEntry'
): NoteData[] {
  // Let a running subject take the foreground in either hand. A sparse
  // subject can support a walking answer even at the first level.
  const profile = profiles.baroque[difficulty];
  const density = activeVoice.filter(n => !n.isRest && n.tie !== 'stop').length / timeSignature.beats;
  if (styleVariant !== 'restEntry') {
    if (density > profile.pulse + 0.15 * difficulty) styleVariant = 'foundation';
    else if (density <= profile.pulse && styleVariant === 'foundation') styleVariant = 'walking';
  }
  const ev1 = getActiveHarmonicEvent(events, 0);
  const activeBeat1 = getPitchAtBeat(activeVoice, 0);
  const activeBeat2 = getPitchAtBeat(activeVoice, 1.0);
  const activeBeat3 = getPitchAtBeat(activeVoice, 2.0);

  const b1 = pickConsonantChordTone(
    ev1.chord,
    prevSelfMidi,
    minMidi,
    maxMidi,
    activeBeat1,
    prevSelfMidi,
    prevOtherMidi,
    isBassVoice,
    isBassVoice
  );

  // --- 3/4 Meter Companion Line ---
  if (timeSignature.name === '3/4') {
    const ev3 = getActiveHarmonicEvent(events, 2.0);
    if (styleVariant === 'foundation' && difficulty === 1 && events.length === 1) {
      return [makeNote(b1, 'dotted-half')];
    }
    if (styleVariant === 'foundation') {
      const b3 = pickConsonantChordTone(
        ev3.chord,
        b1.midi + (b1.midi > (minMidi + maxMidi) / 2 ? -3 : 3),
        minMidi,
        maxMidi,
        activeBeat3,
        b1.midi,
        activeBeat1?.midi ?? prevOtherMidi,
        isBassVoice,
        isBassVoice && events.length === 2
      );
      return applyBaroqueArticulation([makeNote(b1, 'half'), makeNote(b3, 'quarter')]);
    }
    const dir = activeBeat1 && activeBeat3 ? -Math.sign(activeBeat3.midi - activeBeat1.midi) || 1 : 1;
    const b2 = stepScaleForEvent(b1, dir, keyKey, ev1, minMidi, maxMidi);
    const b3 = pickConsonantChordTone(
      ev3.chord,
      b2.midi + dir * 2,
      minMidi,
      maxMidi,
      activeBeat3,
      b2.midi,
      activeBeat2?.midi ?? null,
      isBassVoice,
      isBassVoice && events.length === 2
    );
    return applyBaroqueArticulation([makeNote(b1, 'quarter'), makeNote(b2, 'quarter'), makeNote(b3, 'quarter')]);
  }

  // --- 4/4 Meter Companion Line ---
  const ev3 = getActiveHarmonicEvent(events, 2.0);
  const activeBeat4 = getPitchAtBeat(activeVoice, 3.0);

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

  if (styleVariant === 'restEntry' && isBassVoice) {
    const b4 = stepScaleForEvent(
      b3,
      b3.midi > (minMidi + maxMidi) / 2 ? -1 : 1,
      keyKey,
      ev3,
      minMidi,
      maxMidi
    );
    return applyBaroqueArticulation([makeRest('half'), makeNote(b3, 'quarter'), makeNote(b4, 'quarter')]);
  }

  if (styleVariant === 'suspension' && !isBassVoice && difficulty >= 2) {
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
    const prepPitch = stepScaleForEvent(b4Target, 1, keyKey, ev1, minMidi, maxMidi);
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

  const stepDir12 = b3.midi > b1.midi ? 1 : b3.midi < b1.midi ? -1 : activeDir <= 0 ? 1 : -1;
  let b2 = stepScaleForEvent(b1, stepDir12, keyKey, ev1, minMidi, maxMidi);
  if (b2.midi === b1.midi) {
    b2 = stepChordToneBounded(b1, ev1.chord.pitches, stepDir12, minMidi, maxMidi);
  }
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

function realizeBaroqueSequenceBar(
  hm: HarmonicMeasure,
  timeSignature: TimeSignature,
  prevRhMidi: number,
  prevLhMidi: number,
  keyKey: string,
  difficulty: DifficultyLevel,
  lhMinMidi: number,
  lhMaxMidi: number,
  rhMinMidi: number,
  rhMaxMidi: number,
  isPreFinalDrive: boolean
): { trebleNotes: NoteData[]; bassNotes: NoteData[] } {
  const { events } = hm;
  const keyInfo = getKeyInfo(keyKey);
  const ev1 = getActiveHarmonicEvent(events, 0);
  const ev2 = getActiveHarmonicEvent(events, timeSignature.name === '3/4' ? 2.0 : 2.0);

  // --- 3/4 Meter Sequence / Pre-Cadential Bar ---
  if (timeSignature.name === '3/4') {
    const lh1 = chooseBassNote(ev1.chord, prevLhMidi, lhMinMidi, lhMaxMidi, true);
    const lh2 = stepScaleForEvent(lh1, lh1.midi > 52 ? -1 : 1, keyKey, ev1, lhMinMidi, lhMaxMidi);
    const lh3 = chooseBassNote(ev2.chord, lh2.midi, lhMinMidi, lhMaxMidi, false);
    const bassNotes = applyBaroqueArticulation([
      makeNote(lh1, 'quarter'),
      makeNote(lh2, 'quarter'),
      makeNote(lh3, 'quarter')
    ]);

    const dynamicRhMin = Math.max(rhMinMidi, getMaxMidi(bassNotes) + 2);
    const rh1 = pickConsonantChordTone(
      ev1.chord,
      prevRhMidi,
      dynamicRhMin,
      rhMaxMidi,
      lh1,
      prevRhMidi,
      prevLhMidi,
      false,
      false
    );
    const dir = rh1.midi > rhMaxMidi - 5 ? -1 : 1;

    if (isPreFinalDrive) {
      const ltBase = getScaleDegreePitch(keyKey, 7, 4, keyInfo.isMinor ? 'harmonic' : 'natural');
      const lt = getClosestChordTone(rh1.midi, [ltBase], dynamicRhMin, rhMaxMidi - 2);
      const rh1b = stepScaleForEvent(rh1, dir, keyKey, ev1, dynamicRhMin, rhMaxMidi);
      const rh2 = stepScaleForEvent(rh1b, -dir, keyKey, ev1, dynamicRhMin, rhMaxMidi);
      const rh2b = stepScaleForEvent(rh2, -1, keyKey, ev1, dynamicRhMin, rhMaxMidi);
      const trebleNotes =
        difficulty === 1
          ? [makeNote(rh1, 'quarter'), makeNote(rh2, 'quarter'), makeNote(lt, 'quarter')]
          : [
              makeNote(rh1, 'eighth'),
              makeNote(rh1b, 'eighth'),
              makeNote(rh2, 'eighth'),
              makeNote(rh2b, 'eighth'),
              makeNote(lt, 'quarter')
            ];
      return { trebleNotes, bassNotes };
    }

    const r2 = stepScaleForEvent(rh1, dir, keyKey, ev1, dynamicRhMin, rhMaxMidi);
    const r3 = stepScaleForEvent(r2, dir, keyKey, ev1, dynamicRhMin, rhMaxMidi);
    const r4 = stepScaleForEvent(r3, -dir, keyKey, ev1, dynamicRhMin, rhMaxMidi);
    const r5 = pickConsonantChordTone(ev2.chord, r4.midi, dynamicRhMin, rhMaxMidi, lh3, r4.midi, lh2.midi, false, false);
    const trebleNotes =
      difficulty === 1
        ? [makeNote(rh1, 'quarter'), makeNote(r2, 'eighth'), makeNote(r3, 'eighth'), makeNote(r5, 'quarter')]
        : [
            makeNote(rh1, 'eighth'),
            makeNote(r2, 'eighth'),
            makeNote(r3, 'eighth'),
            makeNote(r4, 'eighth'),
            makeNote(r5, 'quarter')
          ];
    return { trebleNotes, bassNotes };
  }

  // --- 4/4 Pre-final authentic cadence drive ---
  if (isPreFinalDrive) {
    const lh1 = chooseBassNote(ev1.chord, prevLhMidi, lhMinMidi, lhMaxMidi, true);
    const lh2 = stepScaleForEvent(lh1, lh1.midi > 52 ? -1 : 1, keyKey, ev1, lhMinMidi, lhMaxMidi);
    const domRootHigh = getClosestChordTone(55, [ev2.chord.pitches[0]], lhMinMidi, lhMaxMidi);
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
        : getClosestChordTone(lh3.midi + 4, ev2.chord.pitches, lhMinMidi, lhMaxMidi);

    const bassNotes = applyBaroqueArticulation([
      makeNote(lh1, 'quarter'),
      makeNote(lh2, 'quarter'),
      makeNote(lh3, 'quarter'),
      makeNote(lh4, 'quarter')
    ]);

    const dynamicRhMin = Math.max(rhMinMidi, getMaxMidi(bassNotes) + 2);
    const rh1 = pickConsonantChordTone(
      ev1.chord,
      prevRhMidi,
      dynamicRhMin,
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
      dynamicRhMin,
      rhMaxMidi - 2
    );
    const supertonic = stepScaleForEvent(leadingTone, 2, keyKey, ev2, dynamicRhMin, rhMaxMidi);
    const tonicAbove = stepScaleForEvent(leadingTone, 1, keyKey, ev2, dynamicRhMin, rhMaxMidi);

    const rh3 = pickConsonantChordTone(
      ev2.chord,
      supertonic.midi,
      dynamicRhMin,
      rhMaxMidi,
      lh3,
      rh1.midi,
      lh1.midi,
      false,
      false
    );

    let trebleNotes: NoteData[];
    if (difficulty === 1) {
      const rh2 = stepScaleForEvent(
        rh1,
        rh3.midi >= rh1.midi ? 1 : -1,
        keyKey,
        ev1,
        dynamicRhMin,
        rhMaxMidi
      );
      trebleNotes = [
        makeNote(rh1, 'quarter'),
        makeNote(rh2, 'quarter'),
        makeNote(rh3, 'quarter'),
        makeNote(leadingTone, 'quarter')
      ];
    } else if (difficulty === 3) {
      const rh1b = stepScaleForEvent(rh1, 1, keyKey, ev1, dynamicRhMin, rhMaxMidi);
      const rh1c = stepScaleForEvent(rh1b, -1, keyKey, ev1, dynamicRhMin, rhMaxMidi);
      const rh1d = stepScaleForEvent(rh1c, -1, keyKey, ev1, dynamicRhMin, rhMaxMidi);
      const upperAux = stepScaleForEvent(rh3, 1, keyKey, ev2, dynamicRhMin, rhMaxMidi);
      trebleNotes = [
        makeNote(rh1, 'eighth'),
        makeNote(rh1b, 'eighth'),
        makeNote(rh1c, 'eighth'),
        makeNote(rh1d, 'eighth'),
        makeNote(rh3, 'sixteenth'),
        makeNote(upperAux, 'sixteenth'),
        makeNote(rh3, 'sixteenth'),
        makeNote(upperAux, 'sixteenth'),
        makeNote(tonicAbove, 'eighth'),
        makeNote(leadingTone, 'eighth')
      ];
    } else {
      const rh1b = stepScaleForEvent(rh1, 1, keyKey, ev1, dynamicRhMin, rhMaxMidi);
      const rh1c = stepScaleForEvent(rh1b, -1, keyKey, ev1, dynamicRhMin, rhMaxMidi);
      const rh1d = stepScaleForEvent(rh1c, -1, keyKey, ev1, dynamicRhMin, rhMaxMidi);
      const rh3b = stepScaleForEvent(rh3, -1, keyKey, ev2, dynamicRhMin, rhMaxMidi);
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

  // --- 4/4 Standard Bar 3: 2-Beat Sequential Episode ---
  const seqDir: 1 | -1 = prevRhMidi > 72 ? -1 : 1;
  const safeRhMin = Math.max(rhMinMidi, 62);

  const rh1 = pickConsonantChordTone(
    ev1.chord,
    prevRhMidi,
    safeRhMin,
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
    safeRhMin,
    rhMaxMidi,
    ev2.chord.bassPitch ?? null,
    rh1.midi,
    prevLhMidi,
    false,
    false
  );

  let trebleNotes: NoteData[];
  if (difficulty === 1) {
    const rh1b = stepScaleForEvent(rh1, seqDir, keyKey, ev1, safeRhMin, rhMaxMidi);
    const rh1c = stepScaleForEvent(rh1b, -seqDir, keyKey, ev1, safeRhMin, rhMaxMidi);
    const rh3b = stepScaleForEvent(rh3, seqDir, keyKey, ev2, safeRhMin, rhMaxMidi);
    const rh3c = stepScaleForEvent(rh3b, -seqDir, keyKey, ev2, safeRhMin, rhMaxMidi);
    trebleNotes = [
      makeNote(rh1, 'quarter'),
      makeNote(rh1b, 'eighth'),
      makeNote(rh1c, 'eighth'),
      makeNote(rh3, 'quarter'),
      makeNote(rh3b, 'eighth'),
      makeNote(rh3c, 'eighth')
    ];
  } else if (difficulty === 3 && Math.random() < 0.5) {
    const a2 = stepScaleForEvent(rh1, 1, keyKey, ev1, safeRhMin, rhMaxMidi);
    const a3 = rh1;
    const a4 = stepScaleForEvent(rh1, -1, keyKey, ev1, safeRhMin, rhMaxMidi);
    const a5 = stepChordToneBounded(rh1, ev1.chord.pitches, seqDir, safeRhMin, rhMaxMidi);

    const b2 = stepScaleForEvent(rh3, 1, keyKey, ev2, safeRhMin, rhMaxMidi);
    const b3 = rh3;
    const b4 = stepScaleForEvent(rh3, -1, keyKey, ev2, safeRhMin, rhMaxMidi);
    const b5 = stepChordToneBounded(rh3, ev2.chord.pitches, seqDir, safeRhMin, rhMaxMidi);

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
    const a2 = stepScaleForEvent(rh1, seqDir, keyKey, ev1, safeRhMin, rhMaxMidi);
    const a3 = stepScaleForEvent(a2, seqDir, keyKey, ev1, safeRhMin, rhMaxMidi);
    const a4 = stepScaleForEvent(a3, -seqDir, keyKey, ev1, safeRhMin, rhMaxMidi);

    const b2 = stepScaleForEvent(rh3, seqDir, keyKey, ev2, safeRhMin, rhMaxMidi);
    const b3 = stepScaleForEvent(b2, seqDir, keyKey, ev2, safeRhMin, rhMaxMidi);
    const b4 = stepScaleForEvent(b3, -seqDir, keyKey, ev2, safeRhMin, rhMaxMidi);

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

  const dynamicLhMax = Math.min(lhMaxMidi, getMinMidi(trebleNotes) - 2);
  const bassNotes = buildCompanionLine(
    trebleNotes,
    events,
    timeSignature,
    prevLhMidi,
    prevRhMidi,
    keyKey,
    lhMinMidi,
    dynamicLhMax,
    true,
    difficulty,
    difficulty === 1 ? 'foundation' : 'walking'
  );

  return { trebleNotes, bassNotes };
}

function realizeBaroqueCadenceBar(
  hm: HarmonicMeasure,
  timeSignature: TimeSignature,
  prevRhMidi: number,
  prevLhMidi: number,
  keyKey: string,
  difficulty: DifficultyLevel,
  lhMinMidi: number,
  lhMaxMidi: number,
  rhMinMidi: number,
  rhMaxMidi: number
): { trebleNotes: NoteData[]; bassNotes: NoteData[] } {
  const { blueprint, events } = hm;
  const ev = events[events.length - 1];
  const chord = ev.chord;
  const fullDur = getFullMeasureDuration(timeSignature);

  if (blueprint.isFinal) {
    const lhTonic = chooseBassNote(chord, prevLhMidi, lhMinMidi, Math.min(52, lhMaxMidi), false);
    const dynamicRhMin = Math.max(rhMinMidi, lhTonic.midi + 2);
    const rhTonic = getClosestChordTone(prevRhMidi, [chord.pitches[0]], dynamicRhMin, rhMaxMidi);
    return {
      trebleNotes: [makeNote(rhTonic, fullDur)],
      bassNotes: [makeNote(lhTonic, fullDur)]
    };
  }

  const lhRoot = chooseBassNote(chord, prevLhMidi, lhMinMidi, lhMaxMidi, false);
  const dynamicRhMin = Math.max(rhMinMidi, lhRoot.midi + 2);

  const preferredGoalPitch =
    blueprint.cadenceType === 'half'
      ? chord.pitches[1] || chord.pitches[0]
      : chord.pitches[0];

  const rhGoal = pickConsonantChordTone(
    chord,
    getClosestChordTone(prevRhMidi, [preferredGoalPitch], dynamicRhMin, rhMaxMidi).midi,
    dynamicRhMin,
    rhMaxMidi,
    lhRoot,
    prevRhMidi,
    prevLhMidi,
    false,
    false
  );

  const rhBeat1 = pickConsonantChordTone(
    chord,
    prevRhMidi,
    dynamicRhMin,
    rhMaxMidi,
    lhRoot,
    prevRhMidi,
    prevLhMidi,
    false,
    false
  );

  if (timeSignature.name === '3/4') {
    const bassNotes = [makeNote(lhRoot, 'half'), makeRest('quarter')];
    const trebleNotes =
      difficulty === 1
        ? [makeNote(rhGoal, 'half'), makeRest('quarter')]
        : [
            makeNote(rhBeat1, 'quarter'),
            makeNote(rhGoal, 'quarter', { articulations: ['staccato'] }),
            makeRest('quarter')
          ];
    return { trebleNotes, bassNotes };
  }

  const lhLow = getClosestChordTone(lhRoot.midi - 12, [chord.pitches[0]], lhMinMidi, lhRoot.midi);
  const lhBeat3 =
    difficulty >= 2 && lhLow.midi < lhRoot.midi && lhLow.midi >= lhMinMidi ? lhLow : lhRoot;

  const bassNotes: NoteData[] = [
    makeNote(lhRoot, 'half'),
    makeNote(lhBeat3, 'quarter', { articulations: ['staccato'] }),
    makeRest('quarter')
  ];

  let trebleNotes: NoteData[];
  if (difficulty === 1) {
    trebleNotes = [makeNote(rhBeat1, 'quarter'), makeNote(rhGoal, 'half'), makeRest('quarter')];
  } else {
    const midStep = stepScaleForEvent(
      rhBeat1,
      rhGoal.midi >= rhBeat1.midi ? 1 : -1,
      keyKey,
      ev,
      dynamicRhMin,
      rhMaxMidi
    );
    trebleNotes = [
      makeNote(rhBeat1, 'quarter'),
      makeNote(midStep, 'eighth'),
      makeNote(
        stepScaleForEvent(midStep, rhGoal.midi >= midStep.midi ? 1 : -1, keyKey, ev, dynamicRhMin, rhMaxMidi),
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
  displayName: 'Baroque Two-Part Counterpoint',
  shortLabel: 'Baroque Counterpoint',
  titlePrefix: 'Two-Part Invention',
  tempoText: 'Allegro moderato',
  tempoByDifficulty: { 1: 82, 2: 96, 3: 108 },
  timeSignature: { beats: 4, beatType: 4, name: '4/4' },
  pedagogicalTags: ['Two-Part Imitation', '4/4 Invention & 3/4 Minuet', 'Contrary Motion'],

  chooseTimeSignature(): TimeSignature {
    return Math.random() < 0.62
      ? { beats: 4, beatType: 4, name: '4/4' }
      : { beats: 3, beatType: 4, name: '3/4' };
  },

  getTitlePrefix(timeSignature: TimeSignature): string {
    return timeSignature.name === '3/4' ? 'Baroque Minuet' : 'Two-Part Invention';
  },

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
    // Level-scaled register geography with dynamic non-crossing bounds
    const lhMinMidi = difficulty === 1 ? 43 : difficulty === 2 ? 40 : 36;
    const lhMaxMidi = difficulty === 1 ? 59 : difficulty === 2 ? 60 : 62;
    const rhMinMidi = difficulty === 1 ? 60 : 58;
    const rhMaxMidi = difficulty === 1 ? 77 : difficulty === 2 ? 81 : 83;

    const meterKey = timeSignature.name === '3/4' ? '3/4' : '4/4';
    const eligibleSubjects = BAROQUE_SUBJECTS.filter(
      s =>
        s.meter === meterKey &&
        s.minDifficulty <= difficulty &&
        (s.maxDifficulty === undefined || difficulty <= s.maxDifficulty)
    );
    const subjectA = pick(eligibleSubjects);
    const altSubjects = eligibleSubjects.filter(s => s.id !== subjectA.id);
    const subjectB = altSubjects.length > 0 ? pick(altSubjects) : subjectA;

    const useRestEntryOpening = timeSignature.name === '4/4' && difficulty >= 2 &&
      Math.random() > profiles.baroque[difficulty].together;

    let prevRhMidi = 67;
    let prevLhMidi = 48;

    for (let i = 0; i < harmonicMeasures.length; i++) {
      const hm = harmonicMeasures[i];
      const { blueprint, events } = hm;

      const isSectionB = blueprint.sectionId === 'B';
      const isSecondPhraseSwap = blueprint.phraseIndex % 2 === 1;
      const activeSubject = phraseBar(isSectionB ? subjectB : subjectA, blueprint.phrasePos);
      const invertContour =
        isSectionB || (difficulty >= 2 && isSecondPhraseSwap && blueprint.phrasePos === 1);

      let trebleNotes: NoteData[];
      let bassNotes: NoteData[];

      if (blueprint.isFinal || blueprint.phrasePos === 3) {
        const cad = realizeBaroqueCadenceBar(
          hm,
          timeSignature,
          prevRhMidi,
          prevLhMidi,
          keyKey,
          difficulty,
          lhMinMidi,
          lhMaxMidi,
          rhMinMidi,
          rhMaxMidi
        );
        trebleNotes = cad.trebleNotes;
        bassNotes = cad.bassNotes;
      } else if (blueprint.phrasePos === 2) {
        const isPreFinalDrive = i === harmonicMeasures.length - 2;
        const seq = realizeBaroqueSequenceBar(
          hm,
          timeSignature,
          prevRhMidi,
          prevLhMidi,
          keyKey,
          difficulty,
          lhMinMidi,
          lhMaxMidi,
          rhMinMidi,
          rhMaxMidi,
          isPreFinalDrive
        );
        trebleNotes = seq.trebleNotes;
        bassNotes = seq.bassNotes;
      } else if (blueprint.phrasePos === 0) {
        if (isSecondPhraseSwap) {
          // LH states the subject; RH plays companion strictly above LH!
          bassNotes = realizeBaroqueSubject(
            activeSubject,
            events,
            prevLhMidi,
            invertContour,
            keyKey,
            lhMinMidi,
            lhMaxMidi,
            true
          );
          const dynamicRhMin = Math.max(rhMinMidi, getMaxMidi(bassNotes) + 2);
          trebleNotes = buildCompanionLine(
            bassNotes,
            events,
            timeSignature,
            Math.max(prevRhMidi, dynamicRhMin + 2),
            prevLhMidi,
            keyKey,
            dynamicRhMin,
            rhMaxMidi,
            false,
            difficulty,
            difficulty >= 2 && timeSignature.name === '4/4' ? 'suspension' : 'walking'
          );
        } else {
          // RH states the subject; LH plays companion strictly below RH!
          trebleNotes = realizeBaroqueSubject(
            activeSubject,
            events,
            prevRhMidi,
            invertContour,
            keyKey,
            Math.max(rhMinMidi, 62),
            rhMaxMidi,
            false
          );
          const dynamicLhMax = Math.min(lhMaxMidi, getMinMidi(trebleNotes) - 2);
          const lhStyle =
            i === 0 && useRestEntryOpening
              ? 'restEntry'
              : difficulty === 1
                ? 'foundation'
                : 'walking';
          bassNotes = buildCompanionLine(
            trebleNotes,
            events,
            timeSignature,
            Math.min(prevLhMidi, dynamicLhMax - 2),
            prevRhMidi,
            keyKey,
            lhMinMidi,
            dynamicLhMax,
            true,
            difficulty,
            lhStyle
          );
        }
      } else {
        // phrasePos === 1: Imitation!
        if (isSecondPhraseSwap) {
          trebleNotes = realizeBaroqueSubject(
            activeSubject,
            events,
            prevRhMidi,
            invertContour,
            keyKey,
            Math.max(rhMinMidi, 62),
            rhMaxMidi,
            false
          );
          const dynamicLhMax = Math.min(lhMaxMidi, getMinMidi(trebleNotes) - 2);
          bassNotes = buildCompanionLine(
            trebleNotes,
            events,
            timeSignature,
            Math.min(prevLhMidi, dynamicLhMax - 2),
            prevRhMidi,
            keyKey,
            lhMinMidi,
            dynamicLhMax,
            true,
            difficulty,
            difficulty === 1 ? 'foundation' : 'walking'
          );
        } else {
          bassNotes = realizeBaroqueSubject(
            activeSubject,
            events,
            prevLhMidi,
            invertContour,
            keyKey,
            lhMinMidi,
            lhMaxMidi,
            true
          );
          const dynamicRhMin = Math.max(rhMinMidi, getMaxMidi(bassNotes) + 2);
          trebleNotes = buildCompanionLine(
            bassNotes,
            events,
            timeSignature,
            Math.max(prevRhMidi, dynamicRhMin + 2),
            prevLhMidi,
            keyKey,
            dynamicRhMin,
            rhMaxMidi,
            false,
            difficulty,
            difficulty >= 2 && timeSignature.name === '4/4' ? 'suspension' : 'walking'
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
