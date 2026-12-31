import { ChordDefinition, NotePitch } from './types';
import { createPitch, getChordTonesInRange } from './pitchUtils';

export interface SATBVoicing {
  bass: NotePitch;
  tenor: NotePitch;
  alto: NotePitch;
  soprano: NotePitch;
}

/**
 * Finds the smoothest close-position piano voicing (2, 3, or 4 notes) for a chord
 * within [minMidi, maxMidi], minimizing total finger movement from prevVoicing.
 */
export function voiceClosePosition(
  chord: ChordDefinition,
  prevVoicing: NotePitch[] | null,
  minMidi: number = 45, // A2
  maxMidi: number = 64, // E4
  noteCount: number = 3,
  respectBassPitch: boolean = false,
  maxSpan: number = 12
): NotePitch[] {
  // Select core chord tones (for 7th chords with noteCount=3, keep root, 3rd, 7th)
  let baseTones = chord.pitches;
  if (baseTones.length >= 4 && noteCount === 3) {
    // Classic piano 3-note dominant/7th voicing: omit 5th (keep root, 3rd, 7th)
    baseTones = [baseTones[0], baseTones[1], baseTones[3]];
  } else if (baseTones.length >= 3 && noteCount === 2) {
    // Dyad: keep root + 3rd (or 3rd + 7th for dom7)
    baseTones =
      chord.quality === 'dominant7' && chord.pitches.length >= 4
        ? [chord.pitches[1], chord.pitches[3]]
        : [baseTones[0], baseTones[1]];
  } else {
    baseTones = baseTones.slice(0, noteCount);
  }

  const targetCenter = prevVoicing
    ? prevVoicing.reduce((acc, p) => acc + p.midi, 0) / prevVoicing.length
    : (minMidi + maxMidi) / 2;

  const candidates: NotePitch[][] = [];

  // Build every inversion stacked upwards from each base tone across octaves 1..6
  for (let inv = 0; inv < baseTones.length; inv++) {
    for (let startOct = 1; startOct <= 6; startOct++) {
      const voicing: NotePitch[] = [];
      let prevMidi = -1;
      for (let i = 0; i < baseTones.length; i++) {
        const tone = baseTones[(inv + i) % baseTones.length];
        let oct = startOct;
        let p = createPitch(tone.step, tone.alter || 0, oct);
        while (p.midi <= prevMidi) {
          oct++;
          p = createPitch(tone.step, tone.alter || 0, oct);
        }
        voicing.push(p);
        prevMidi = p.midi;
      }

      const low = voicing[0].midi;
      const high = voicing[voicing.length - 1].midi;
      const span = high - low;
      if (low >= minMidi && high <= maxMidi && span <= maxSpan) {
        candidates.push(voicing);
      }
    }
  }

  // A root and third may only fit as a wide sixth in this register.
  // Try a neighboring chord tone before exceeding a compact dyad limit.
  if (!candidates.length && noteCount === 2) {
    const tones = getChordTonesInRange(chord.pitches, minMidi, maxMidi);
    for (let i = 1; i < tones.length; i++) {
      if (tones[i].midi - tones[i - 1].midi <= maxSpan) candidates.push([tones[i - 1], tones[i]]);
    }
  }
  if (candidates.length === 0) {
    // Fallback: clamp root position into range
    const fallback = baseTones.map((t, idx) => {
      let oct = Math.floor(minMidi / 12) - 1;
      let p = createPitch(t.step, t.alter || 0, oct);
      while (p.midi < minMidi) {
        oct++;
        p = createPitch(t.step, t.alter || 0, oct);
      }
      if (idx > 0 && p.midi <= minMidi) {
        p = createPitch(t.step, t.alter || 0, oct + 1);
      }
      return p;
    });
    return fallback.sort((a, b) => a.midi - b.midi);
  }

  let pool = candidates;
  if (respectBassPitch && chord.bassPitch) {
    const bp = chord.bassPitch;
    const invMatches = candidates.filter(
      c => c[0].step === bp.step && (c[0].alter || 0) === (bp.alter || 0)
    );
    if (invMatches.length > 0) {
      pool = invMatches;
    }
  }

  let best = pool[0];
  let bestScore = Infinity;

  for (const cand of pool) {
    let score = 0;
    const candCenter = cand.reduce((acc, p) => acc + p.midi, 0) / cand.length;

    if (prevVoicing && prevVoicing.length > 0) {
      // Voice-leading distance between matching sorted voices
      const len = Math.min(cand.length, prevVoicing.length);
      for (let i = 0; i < len; i++) {
        const diff = Math.abs(cand[i].midi - prevVoicing[i].midi);
        score += diff;
        if (diff === 0) score -= 0.75; // Reward common-tone retention
      }
      // Small penalty for drifting too far from register center
      score += Math.abs(candCenter - (minMidi + maxMidi) / 2) * 0.15;
    } else {
      // Opening chord: prefer root position near center
      score = Math.abs(candCenter - targetCenter);
      if (cand[0].step === chord.rootStep) score -= 3;
    }

    if (score < bestScore) {
      bestScore = score;
      best = cand;
    }
  }

  return best;
}

/**
 * Picks an idiomatic bass pitch (typically octave 2-3) for LH root or inverted bass lines.
 */
export function chooseBassNote(
  chord: ChordDefinition,
  prevBassMidi: number | null,
  minMidi: number = 38, // D2
  maxMidi: number = 55, // G3
  allowInversion: boolean = false
): NotePitch {
  const rootTones = getChordTonesInRange([chord.pitches[0]], minMidi, maxMidi);
  const thirdTones =
    allowInversion && chord.pitches[1]
      ? getChordTonesInRange([chord.pitches[1]], minMidi, maxMidi)
      : [];

  const pool =
    chord.bassPitch
      ? getChordTonesInRange([chord.bassPitch], minMidi, maxMidi)
      : [...rootTones, ...thirdTones];

  const candidates = pool.length > 0 ? pool : rootTones;
  if (candidates.length === 0) {
    return createPitch(chord.rootStep, chord.rootAlter, 3);
  }

  if (prevBassMidi === null) {
    // Prefer closest to register center (capped near C3 = 48)
    const ideal = Math.min(48, Math.round((minMidi + maxMidi) / 2));
    return candidates.reduce((best, c) =>
      Math.abs(c.midi - ideal) < Math.abs(best.midi - ideal) ? c : best
    );
  }

  return candidates.reduce((best, c) => {
    const dBest = Math.abs(best.midi - prevBassMidi);
    const dCurr = Math.abs(c.midi - prevBassMidi);
    // Slight preference for root if distances are close
    const rootBonusCurr = c.step === chord.rootStep ? -1.5 : 0;
    const rootBonusBest = best.step === chord.rootStep ? -1.5 : 0;
    return dCurr + rootBonusCurr < dBest + rootBonusBest ? c : best;
  });
}

export interface ChoraleVoiceOptions {
  forceRootBass?: boolean;
  preferredSopranoPitch?: NotePitch;
  preferSeventh?: boolean;
  bassMinMidi?: number;
  bassMaxMidi?: number;
  sopranoMinMidi?: number;
  sopranoMaxMidi?: number;
  rightHandSpan?: number;
}

/**
 * Generates a playable 4-part piano chorale voicing (LH: Bass+Tenor, RH: Alto+Soprano)
 * with smooth voice leading, no voice crossings, and comfortable hand spans (<= 9-10 semitones/hand).
 */
export function voiceFourPartChorale(
  chord: ChordDefinition,
  prev: SATBVoicing | null,
  targetSopranoMidi?: number,
  options: ChoraleVoiceOptions = {}
): SATBVoicing {
  const allowInversion = options.forceRootBass ? false : Boolean(prev);
  const bassMin = options.bassMinMidi ?? 40;
  const bassMax = options.bassMaxMidi ?? 55;
  const bass = chooseBassNote(chord, prev ? prev.bass.midi : null, bassMin, bassMax, allowInversion);

  const tenorCandidates = getChordTonesInRange(
    chord.pitches,
    bass.midi + 3,
    Math.min(64, bass.midi + 10)
  );
  const sopranoMin = options.sopranoMinMidi ?? 62; // D4
  const sopranoMax = options.sopranoMaxMidi ?? 77; // F5 (expanded up to A5 at L3)
  // For the final cadence the pitch class is fixed. Optimize the octave
  // and inner voices without trading away the tonic for less movement.
  const sopranoCandidates = getChordTonesInRange(
    options.preferredSopranoPitch ? [options.preferredSopranoPitch] : chord.pitches, sopranoMin, sopranoMax);
  const altoCandidates = getChordTonesInRange(chord.pitches, 55, Math.min(72, sopranoMax - 3));

  const desiredSop = options.preferredSopranoPitch
    ? options.preferredSopranoPitch.midi
    : targetSopranoMidi ?? (prev ? prev.soprano.midi : 69);

  const hasSeventh = chord.pitches.length >= 4;
  const preferSeventh = options.preferSeventh ?? hasSeventh;

  let best: SATBVoicing | null = null;
  let bestCost = Infinity;

  for (const soprano of sopranoCandidates) {
    for (const alto of altoCandidates) {
      if (alto.midi >= soprano.midi - 1) continue; // Keep at least a minor 2nd/3rd spacing
      if (soprano.midi - alto.midi > (options.rightHandSpan ?? 9)) continue;

      for (const tenor of tenorCandidates) {
        if (tenor.midi >= alto.midi) continue; // No voice crossing
        if (tenor.midi - bass.midi > 10) continue; // Comfortable LH span
        if (alto.midi - tenor.midi > 12) continue; // Avoid huge gap in middle

        // Check chord completeness (prefer having root, 3rd, and 7th when applicable)
        const stepsPresent = new Set([bass.step, tenor.step, alto.step, soprano.step]);
        let cost = 0;
        if (!stepsPresent.has(chord.pitches[0].step)) cost += 8;
        if (chord.pitches[1] && !stepsPresent.has(chord.pitches[1].step)) cost += 10;
        if (chord.pitches[2] && !stepsPresent.has(chord.pitches[2].step)) cost += hasSeventh ? 1 : 3;
        if (preferSeventh && hasSeventh && !stepsPresent.has(chord.pitches[3].step)) cost += 9;

        cost += Math.abs(soprano.midi - desiredSop) * (options.preferredSopranoPitch ? 1.2 : 1.1);

        if (prev) {
          cost += Math.abs(soprano.midi - prev.soprano.midi) * 1.0;
          cost += Math.abs(alto.midi - prev.alto.midi) * 1.2;
          cost += Math.abs(tenor.midi - prev.tenor.midi) * 1.2;

          // Penalize parallel 5ths and octaves across voice pairs
          const pairs: Array<[NotePitch, NotePitch, NotePitch, NotePitch, number]> = [
            [prev.bass, prev.soprano, bass, soprano, 14],
            [prev.bass, prev.alto, bass, alto, 8],
            [prev.bass, prev.tenor, bass, tenor, 8],
            [prev.tenor, prev.soprano, tenor, soprano, 8],
            [prev.alto, prev.soprano, alto, soprano, 8]
          ];
          for (const [pLow, pHigh, cLow, cHigh, penalty] of pairs) {
            if (cLow.midi === pLow.midi && cHigh.midi === pHigh.midi) continue;
            const prevInt = (((pHigh.midi - pLow.midi) % 12) + 12) % 12;
            const currInt = (((cHigh.midi - cLow.midi) % 12) + 12) % 12;
            if ((currInt === 0 || currInt === 7) && currInt === prevInt) {
              cost += penalty;
            }
          }
        }

        if (cost < bestCost) {
          bestCost = cost;
          best = { bass, tenor, alto, soprano };
        }
      }
    }
  }

  if (best) return best;

  // Safe non-crossing fallback within comfortable hand spans
  const fallbackTenor =
    tenorCandidates[0] ||
    createPitch(chord.pitches[1]?.step || chord.rootStep, chord.pitches[1]?.alter || 0, bass.octave + 1);
  const rhMin = Math.max(60, fallbackTenor.midi + 2);
  const fallbackRh = voiceClosePosition(chord, prev ? [prev.alto, prev.soprano] : null, rhMin, rhMin + 12, 2);
  const alto = fallbackRh[0];
  const soprano = fallbackRh[fallbackRh.length - 1];
  return {
    bass,
    tenor: fallbackTenor,
    alto,
    soprano: soprano.midi > alto.midi ? soprano : createPitch(soprano.step, soprano.alter || 0, soprano.octave + 1)
  };
}
