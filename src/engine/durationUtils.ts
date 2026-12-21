import { ArticulationType, NoteData, NoteDuration, NotePitch, TimeSignature } from './types';

// 12 divisions per quarter note: cleanly divisible by 2, 3 (triplets!), 4 (16ths), and 6
export const DIVISIONS_PER_QUARTER = 12;

export interface DurationSpec {
  quarterBeats: number;
  divisions: number;
  xmlType: 'whole' | 'half' | 'quarter' | 'eighth' | '16th';
  hasDot: boolean;
  isTriplet?: boolean;
}

export const DURATION_SPECS: Record<NoteDuration, DurationSpec> = {
  whole: { quarterBeats: 4.0, divisions: 48, xmlType: 'whole', hasDot: false },
  'dotted-half': { quarterBeats: 3.0, divisions: 36, xmlType: 'half', hasDot: true },
  half: { quarterBeats: 2.0, divisions: 24, xmlType: 'half', hasDot: false },
  'dotted-quarter': { quarterBeats: 1.5, divisions: 18, xmlType: 'quarter', hasDot: true },
  quarter: { quarterBeats: 1.0, divisions: 12, xmlType: 'quarter', hasDot: false },
  'dotted-eighth': { quarterBeats: 0.75, divisions: 9, xmlType: 'eighth', hasDot: true },
  eighth: { quarterBeats: 0.5, divisions: 6, xmlType: 'eighth', hasDot: false },
  'eighth-triplet': { quarterBeats: 1 / 3, divisions: 4, xmlType: 'eighth', hasDot: false, isTriplet: true },
  sixteenth: { quarterBeats: 0.25, divisions: 3, xmlType: '16th', hasDot: false }
};

export function getExpectedMeasureQuarterBeats(timeSignature: TimeSignature): number {
  return timeSignature.beats * (4 / timeSignature.beatType);
}

export function getExpectedMeasureDivisions(timeSignature: TimeSignature): number {
  return Math.round(getExpectedMeasureQuarterBeats(timeSignature) * DIVISIONS_PER_QUARTER);
}

export function sumQuarterBeats(notes: NoteData[]): number {
  return notes.reduce((sum, n) => sum + DURATION_SPECS[n.duration].quarterBeats, 0);
}

export function sumDivisions(notes: NoteData[]): number {
  return notes.reduce((sum, n) => sum + DURATION_SPECS[n.duration].divisions, 0);
}

export function assertMeasureDuration(
  notes: NoteData[],
  timeSignature: TimeSignature,
  context: string,
  expectedQuarterBeatsOverride?: number
): void {
  const expectedQB = expectedQuarterBeatsOverride ?? getExpectedMeasureQuarterBeats(timeSignature);
  const expectedDivs = Math.round(expectedQB * DIVISIONS_PER_QUARTER);
  const actualDivs = sumDivisions(notes);
  if (actualDivs !== expectedDivs) {
    throw new Error(
      `Invalid measure duration in ${context}: expected ${expectedDivs} divisions (${expectedQB} qb, ${timeSignature.name}), got ${actualDivs} divisions`
    );
  }
}

export function makeNote(
  pitch: NotePitch,
  duration: NoteDuration,
  opts?: {
    tie?: NoteData['tie'];
    tuplet?: NoteData['tuplet'];
    slurStart?: boolean;
    slurStop?: boolean;
    articulations?: ArticulationType[];
  }
): NoteData {
  return {
    pitch,
    duration,
    durationInQuarterNotes: DURATION_SPECS[duration].quarterBeats,
    ...opts
  };
}

export function makeChord(
  pitches: NotePitch[],
  duration: NoteDuration,
  opts?: {
    tie?: NoteData['tie'];
    tuplet?: NoteData['tuplet'];
    slurStart?: boolean;
    slurStop?: boolean;
    articulations?: ArticulationType[];
  }
): NoteData {
  // Deduplicate by MIDI and sort ascending (lowest to highest)
  const uniqueMap = new Map<number, NotePitch>();
  for (const p of pitches) {
    if (!uniqueMap.has(p.midi)) {
      uniqueMap.set(p.midi, p);
    }
  }
  const sorted = Array.from(uniqueMap.values()).sort((a, b) => a.midi - b.midi);

  if (sorted.length === 1) {
    return makeNote(sorted[0], duration, opts);
  }

  return {
    pitch: sorted[sorted.length - 1], // Top voice for convenient melodic tracking
    pitches: sorted,
    duration,
    durationInQuarterNotes: DURATION_SPECS[duration].quarterBeats,
    ...opts
  };
}

/**
 * Builds an exact 1-quarter-beat eighth-note triplet (3 notes × 4 divisions = 12 divisions)
 * with proper MusicXML tuplet start/stop markers.
 */
export function makeTriplet(
  pitches: [NotePitch, NotePitch, NotePitch],
  opts?: { firstArticulation?: ArticulationType[] }
): NoteData[] {
  return [
    makeNote(pitches[0], 'eighth-triplet', {
      tuplet: 'start',
      articulations: opts?.firstArticulation
    }),
    makeNote(pitches[1], 'eighth-triplet'),
    makeNote(pitches[2], 'eighth-triplet', { tuplet: 'stop' })
  ];
}

export function makeRest(duration: NoteDuration): NoteData {
  return {
    isRest: true,
    duration,
    durationInQuarterNotes: DURATION_SPECS[duration].quarterBeats
  };
}

export function getFullMeasureDuration(timeSignature: TimeSignature): NoteDuration {
  const qb = getExpectedMeasureQuarterBeats(timeSignature);
  if (Math.abs(qb - 4.0) < 1e-6) return 'whole';
  if (Math.abs(qb - 3.0) < 1e-6) return 'dotted-half';
  if (Math.abs(qb - 2.0) < 1e-6) return 'half';
  return 'whole';
}

/**
 * Returns the exact NoteDuration for a shortened final bar given expected quarter beats.
 * Supports 4/4 (3.0 -> dotted-half, 3.5 -> half + dotted-quarter not needed, we use 1-beat or 0.5-beat pickups).
 */
export function getDurationForQuarterBeats(qb: number): NoteDuration | null {
  if (Math.abs(qb - 4.0) < 1e-6) return 'whole';
  if (Math.abs(qb - 3.0) < 1e-6) return 'dotted-half';
  if (Math.abs(qb - 2.0) < 1e-6) return 'half';
  if (Math.abs(qb - 1.5) < 1e-6) return 'dotted-quarter';
  if (Math.abs(qb - 1.0) < 1e-6) return 'quarter';
  if (Math.abs(qb - 0.75) < 1e-6) return 'dotted-eighth';
  if (Math.abs(qb - 0.5) < 1e-6) return 'eighth';
  if (Math.abs(qb - 0.25) < 1e-6) return 'sixteenth';
  return null;
}

/**
 * Splits a target quarter-beat length (e.g., 2.5 beats in a shortened 6/8 final bar!)
 * into cleanly tied NoteData elements of the same pitch/chord.
 */
export function makeSustainedDuration(
  pitches: NotePitch[],
  quarterBeats: number,
  opts?: { articulations?: ArticulationType[] }
): NoteData[] {
  const exact = getDurationForQuarterBeats(quarterBeats);
  if (exact) {
    return [pitches.length > 1 ? makeChord(pitches, exact, opts) : makeNote(pitches[0], exact, opts)];
  }
  // Handle 2.5 quarter beats (e.g., 6/8 shortened by 1 eighth pickup -> dotted-quarter tied to quarter)
  if (Math.abs(quarterBeats - 2.5) < 1e-6) {
    const first =
      pitches.length > 1
        ? makeChord(pitches, 'dotted-quarter', { tie: 'start', articulations: opts?.articulations })
        : makeNote(pitches[0], 'dotted-quarter', { tie: 'start', articulations: opts?.articulations });
    const second =
      pitches.length > 1
        ? makeChord(pitches, 'quarter', { tie: 'stop' })
        : makeNote(pitches[0], 'quarter', { tie: 'stop' });
    return [first, second];
  }
  // Handle 3.5 quarter beats (e.g., 4/4 shortened by 1 eighth pickup -> half tied to dotted-quarter)
  if (Math.abs(quarterBeats - 3.5) < 1e-6) {
    const first =
      pitches.length > 1
        ? makeChord(pitches, 'half', { tie: 'start', articulations: opts?.articulations })
        : makeNote(pitches[0], 'half', { tie: 'start', articulations: opts?.articulations });
    const second =
      pitches.length > 1
        ? makeChord(pitches, 'dotted-quarter', { tie: 'stop' })
        : makeNote(pitches[0], 'dotted-quarter', { tie: 'stop' });
    return [first, second];
  }
  // Fallback
  return [pitches.length > 1 ? makeChord(pitches, 'half', opts) : makeNote(pitches[0], 'half', opts)];
}
