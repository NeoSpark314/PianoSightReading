import {
  ArticulationType,
  DifficultyLevel,
  HarmonicMeasure,
  MeasureData,
  NoteData,
  NoteDuration,
  NotePitch,
  TimeSignature
} from '../types';
import { StyleRealizer } from './types';
import { makeChord, makeNote, makeRest } from '../durationUtils';
import { SATBVoicing, voiceFourPartChorale } from '../voiceLeading';
import {
  ScaleMode,
  getClosestChordTone,
  getKeyInfo,
  stepOffsetToPitch
} from '../pitchUtils';

function getModeForChord(functionName: string, isMinor: boolean): ScaleMode {
  if (!isMinor) return 'natural';
  if (functionName.startsWith('V') || functionName.startsWith('vii')) {
    return 'harmonic';
  }
  return 'natural';
}

function makeRh(
  satb: SATBVoicing,
  duration: NoteDuration,
  opts?: { articulations?: ArticulationType[] }
): NoteData {
  return makeChord([satb.alto, satb.soprano], duration, opts);
}

function makeLh(
  satb: SATBVoicing,
  duration: NoteDuration,
  difficulty: DifficultyLevel,
  opts?: { articulations?: ArticulationType[] }
): NoteData {
  return difficulty === 1
    ? makeNote(satb.bass, duration, opts)
    : makeChord([satb.bass, satb.tenor], duration, opts);
}

/**
 * Computes a mode-accurate soprano passing/neighbor tone that strictly avoids
 * crossing the alto or exceeding a comfortable 9-semitone RH span.
 */
function safeSopranoStep(
  soprano: NotePitch,
  alto: NotePitch,
  dir: number,
  keyKey: string,
  mode: ScaleMode
): NotePitch | null {
  const cand = stepOffsetToPitch(soprano, dir, keyKey, mode);
  if (cand.midi <= alto.midi + 1) return null;
  if (cand.midi - alto.midi > 9) return null;
  if (cand.midi > 77) return null;
  return cand;
}

/**
 * Computes a mode-accurate bass passing tone that strictly avoids crossing
 * the tenor or exceeding a comfortable 10-semitone LH span.
 */
function safeBassStep(
  bass: NotePitch,
  tenor: NotePitch,
  dir: number,
  keyKey: string,
  mode: ScaleMode
): NotePitch | null {
  const cand = stepOffsetToPitch(bass, dir, keyKey, mode);
  if (cand.midi < 38) return null;
  if (cand.midi >= tenor.midi - 1) return null;
  if (tenor.midi - cand.midi > 10) return null;
  return cand;
}

/**
 * Attempts to build a Bach-style 4-3 or 9-8 suspension on beat 1 in the soprano
 * (a diatonic step above `satb.soprano` resolving downward cleanly on beat 2).
 */
function tryBuildSopranoSuspension(
  satb: SATBVoicing,
  keyKey: string,
  mode: ScaleMode
): NotePitch | null {
  return safeSopranoStep(satb.soprano, satb.alto, 1, keyKey, mode);
}

export const choraleStyle: StyleRealizer = {
  id: 'chorale',
  displayName: 'Chorale (4-Part Voice Leading)',
  shortLabel: 'Chorale Harmony',
  titlePrefix: 'Sacred Chorale',
  tempoText: 'Andante religioso',
  tempoByDifficulty: { 1: 68, 2: 74, 3: 80 },
  timeSignature: { beats: 4, beatType: 4, name: '4/4' },
  pedagogicalTags: ['4-Part SATB Reading', 'Smooth Voice Leading', 'Suspensions & Passing Tones'],

  realizePiece(
    harmonicMeasures: HarmonicMeasure[],
    timeSignature: TimeSignature,
    keyKey: string,
    difficulty: DifficultyLevel
  ): MeasureData[] {
    const measures: MeasureData[] = [];
    const keyInfo = getKeyInfo(keyKey);
    let prevSatb: SATBVoicing | null = null;

    for (let i = 0; i < harmonicMeasures.length; i++) {
      const hm = harmonicMeasures[i];
      const { blueprint, events } = hm;
      const targetSop = 67 + Math.round((blueprint.energy - 0.45) * 8);

      const trebleNotes: NoteData[] = [];
      const bassNotes: NoteData[] = [];

      // 1. Final Authentic Cadence: guaranteed Root-Position PAC (root in bass, tonic in soprano)
      if (blueprint.isFinal) {
        const tonicPitch = events[0].chord.pitches[0];
        const preferredTonicSop = getClosestChordTone(
          prevSatb ? prevSatb.soprano.midi : 72,
          [tonicPitch],
          62,
          76
        );
        const satb = voiceFourPartChorale(events[0].chord, prevSatb, undefined, {
          forceRootBass: true,
          preferredSopranoPitch: preferredTonicSop
        });
        prevSatb = satb;

        // Level 3: expressive 9-8 / appoggiatura suspension resolving to dotted-half PAC
        const mode = getModeForChord(events[0].functionName, keyInfo.isMinor);
        const susp = difficulty >= 3 ? tryBuildSopranoSuspension(satb, keyKey, mode) : null;
        if (susp) {
          trebleNotes.push(
            makeChord([satb.alto, susp], 'quarter', { articulations: ['tenuto'] }),
            makeRh(satb, 'dotted-half')
          );
          bassNotes.push(makeLh(satb, 'whole', difficulty));
        } else {
          trebleNotes.push(makeRh(satb, 'whole'));
          bassNotes.push(makeLh(satb, 'whole', difficulty));
        }
      }
      // 2. Internal Phrase Cadence (e.g. bar 4 half cadence): root-position arrival + beat-4 breath rest
      else if (blueprint.motivicRole === 'cadence' && events.length === 1) {
        const mode = getModeForChord(events[0].functionName, keyInfo.isMinor);
        const satb = voiceFourPartChorale(events[0].chord, prevSatb, targetSop - 1, {
          forceRootBass: true
        });
        prevSatb = satb;

        // Level 3: classic Bach 4-3 / soprano suspension resolving into the half-cadence arrival
        const susp = difficulty >= 3 ? tryBuildSopranoSuspension(satb, keyKey, mode) : null;
        if (susp) {
          trebleNotes.push(
            makeChord([satb.alto, susp], 'quarter', { articulations: ['tenuto'] }),
            makeRh(satb, 'half'),
            makeRest('quarter')
          );
          bassNotes.push(makeLh(satb, 'dotted-half', difficulty), makeRest('quarter'));
        } else {
          trebleNotes.push(makeRh(satb, 'dotted-half'), makeRest('quarter'));
          bassNotes.push(makeLh(satb, 'dotted-half', difficulty), makeRest('quarter'));
        }
      }
      // 3. Split-Harmony Measure (2 chords/bar, e.g. I64 | V7, ii6 | V7, IV | I6)
      else if (events.length === 2) {
        const mode1 = getModeForChord(events[0].functionName, keyInfo.isMinor);
        const forceRoot2 = events[1].functionName === 'V7' || events[1].functionName === 'V';
        const s1 = voiceFourPartChorale(events[0].chord, prevSatb, targetSop, {
          forceRootBass: i === 0
        });
        const s2 = voiceFourPartChorale(
          events[1].chord,
          s1,
          targetSop + (blueprint.phrasePos === 2 ? 2 : -1),
          { forceRootBass: forceRoot2 }
        );
        prevSatb = s2;

        const sopInterval = s2.soprano.midi - s1.soprano.midi;
        const bassInterval = s2.bass.midi - s1.bass.midi;

        // Level 2-3: bridge a 3rd in the soprano with a mode-accurate passing tone!
        if (difficulty >= 2 && (Math.abs(sopInterval) === 3 || Math.abs(sopInterval) === 4)) {
          const dir = sopInterval > 0 ? 1 : -1;
          const passing = safeSopranoStep(s1.soprano, s1.alto, dir, keyKey, mode1);
          if (passing && passing.midi !== s2.soprano.midi) {
            if (difficulty >= 3 && hm.measureNumber % 2 === 0) {
              // Level 3: gentle eighth-note passing pickup into beat 3
              trebleNotes.push(
                makeRh(s1, 'quarter'),
                makeRh(s1, 'eighth'),
                makeChord([s1.alto, passing], 'eighth'),
                makeRh(s2, 'half')
              );
            } else {
              trebleNotes.push(
                makeRh(s1, 'quarter'),
                makeChord([s1.alto, passing], 'quarter'),
                makeRh(s2, 'half')
              );
            }
          } else {
            trebleNotes.push(makeRh(s1, 'half'), makeRh(s2, 'half'));
          }
        } else {
          trebleNotes.push(makeRh(s1, 'half'), makeRh(s2, 'half'));
        }

        // Level 2-3: bridge a 3rd in the bass with a stepwise quarter passing tone!
        if (difficulty >= 2 && (Math.abs(bassInterval) === 3 || Math.abs(bassInterval) === 4)) {
          const dir = bassInterval > 0 ? 1 : -1;
          const bassPassing = safeBassStep(s1.bass, s1.tenor, dir, keyKey, mode1);
          if (bassPassing && bassPassing.midi !== s2.bass.midi) {
            bassNotes.push(
              makeLh(s1, 'quarter', difficulty),
              makeChord([bassPassing, s1.tenor], 'quarter'),
              makeLh(s2, 'half', difficulty)
            );
          } else {
            bassNotes.push(makeLh(s1, 'half', difficulty), makeLh(s2, 'half', difficulty));
          }
        } else {
          bassNotes.push(makeLh(s1, 'half', difficulty), makeLh(s2, 'half', difficulty));
        }
      }
      // 4. Single-Chord Measure: varied contrapuntal motion across Levels 1-3
      else {
        const mode = getModeForChord(events[0].functionName, keyInfo.isMinor);
        const satb = voiceFourPartChorale(events[0].chord, prevSatb, targetSop, {
          forceRootBass: i === 0
        });
        const altTarget =
          satb.soprano.midi >= 73 ? satb.soprano.midi - 3 : satb.soprano.midi + 3;
        const altSatb = voiceFourPartChorale(events[0].chord, satb, altTarget);
        prevSatb = altSatb;

        const sopDir = altSatb.soprano.midi >= satb.soprano.midi ? 1 : -1;
        const passingSop = safeSopranoStep(satb.soprano, satb.alto, sopDir, keyKey, mode);

        if (difficulty === 1) {
          // Level 1: clean half + half or half + safe quarter passing + quarter
          if (passingSop && passingSop.midi !== altSatb.soprano.midi && hm.measureNumber % 2 === 0) {
            trebleNotes.push(
              makeRh(satb, 'half'),
              makeChord([satb.alto, passingSop], 'quarter'),
              makeRh(altSatb, 'quarter')
            );
          } else {
            trebleNotes.push(makeRh(satb, 'half'), makeRh(altSatb, 'half'));
          }
          bassNotes.push(makeLh(satb, 'half', difficulty), makeLh(altSatb, 'half', difficulty));
        } else if (difficulty === 3 && passingSop && (blueprint.phrasePos === 1 || blueprint.phrasePos === 2)) {
          // Level 3: flowing Bach chorale eighth-note passing ornament on phrase-build bars
          const neighborBack = safeSopranoStep(passingSop, satb.alto, -sopDir, keyKey, mode);
          if (neighborBack) {
            trebleNotes.push(
              makeRh(satb, 'quarter'),
              makeChord([satb.alto, passingSop], 'eighth'),
              makeChord([satb.alto, neighborBack], 'eighth'),
              makeRh(altSatb, 'half')
            );
          } else {
            trebleNotes.push(
              makeRh(satb, 'half'),
              makeChord([satb.alto, passingSop], 'quarter'),
              makeRh(altSatb, 'quarter')
            );
          }
          bassNotes.push(makeLh(satb, 'half', difficulty), makeLh(altSatb, 'half', difficulty));
        } else {
          // Level 2 (and L3 opening/statement): balanced half + quarter + quarter with contrary bass motion
          if (passingSop && passingSop.midi !== altSatb.soprano.midi) {
            trebleNotes.push(
              makeRh(satb, 'half'),
              makeChord([satb.alto, passingSop], 'quarter'),
              makeRh(altSatb, 'quarter')
            );
          } else {
            trebleNotes.push(makeRh(satb, 'half'), makeRh(altSatb, 'half'));
          }

          const bassStep = safeBassStep(satb.bass, satb.tenor, -sopDir, keyKey, mode);
          if (bassStep && bassStep.midi !== altSatb.bass.midi && hm.measureNumber % 2 === 1) {
            bassNotes.push(
              makeLh(satb, 'quarter', difficulty),
              makeChord([bassStep, satb.tenor], 'quarter'),
              makeLh(altSatb, 'half', difficulty)
            );
          } else {
            bassNotes.push(makeLh(satb, 'half', difficulty), makeLh(altSatb, 'half', difficulty));
          }
        }
      }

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
