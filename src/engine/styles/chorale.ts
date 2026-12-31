import {
  ArticulationType,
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
import profiles from './profiles.json';
import { getFullMeasureDuration, makeChord, makeNote, makeRest } from '../durationUtils';
import { SATBVoicing, voiceFourPartChorale } from '../voiceLeading';
import { getClosestChordTone, stepScaleForEvent } from '../pitchUtils';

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

function safeSopranoStep(
  soprano: NotePitch,
  alto: NotePitch,
  dir: number,
  keyKey: string,
  ev: HarmonicEvent,
  sopMax: number
): NotePitch | null {
  const cand = stepScaleForEvent(soprano, dir, keyKey, ev, alto.midi + 2, sopMax);
  if (cand.midi === soprano.midi) return null;
  if (cand.midi <= alto.midi + 1) return null;
  if (cand.midi - alto.midi > 9) return null;
  if (cand.midi > sopMax) return null;
  return cand;
}

function safeAltoStep(
  alto: NotePitch,
  soprano: NotePitch,
  tenor: NotePitch,
  dir: number,
  keyKey: string,
  ev: HarmonicEvent
): NotePitch | null {
  const minAlto = Math.max(tenor.midi + 1, soprano.midi - 9);
  const maxAlto = soprano.midi - 2;
  if (minAlto > maxAlto) return null;
  const cand = stepScaleForEvent(alto, dir, keyKey, ev, minAlto, maxAlto);
  if (cand.midi === alto.midi) return null;
  if (cand.midi <= tenor.midi || cand.midi >= soprano.midi - 1) return null;
  if (soprano.midi - cand.midi > 9) return null;
  return cand;
}

function safeBassStep(
  bass: NotePitch,
  tenor: NotePitch,
  dir: number,
  keyKey: string,
  ev: HarmonicEvent,
  bassMin: number
): NotePitch | null {
  const minB = Math.max(bassMin, tenor.midi - 10);
  const maxB = tenor.midi - 2;
  if (minB > maxB) return null;
  const cand = stepScaleForEvent(bass, dir, keyKey, ev, minB, maxB);
  if (cand.midi === bass.midi) return null;
  if (cand.midi < bassMin || cand.midi >= tenor.midi - 1) return null;
  if (tenor.midi - cand.midi > 10) return null;
  return cand;
}

function tryBuildSopranoSuspension(
  satb: SATBVoicing,
  keyKey: string,
  ev: HarmonicEvent,
  sopMax: number
): NotePitch | null {
  return safeSopranoStep(satb.soprano, satb.alto, 1, keyKey, ev, sopMax);
}

// Semitone offsets for the soprano target, one per bar. The voicer can
// prefer a closer chord tone to preserve spacing and smooth inner voices.
const sopranoContours = [
  [0, 0, 0, 0],   // follow the form's register curve
  [-2, 2, 1, -1], // early arch
  [3, 1, -2, -2], // descending line
  [0, -2, 3, 0]   // dip before the high point
];

// Schumann Op. 68 No. 4, mm. 1–4 and 5–8. Half-note targets relative
// to the opening register. Cadence bars retain the form's own resolution.
export const op68Contours = {
  'op68-descent': [[0, 2], [4, 2], [0, -1]],
  'op68-arch': [[0, 2], [4, 5], [4, 2]]
};

export const choraleStyle: StyleRealizer = {
  id: 'chorale',
  displayName: 'Chorale (4-Part Voice Leading)',
  shortLabel: 'Chorale Harmony',
  titlePrefix: 'Sacred Chorale',
  tempoText: 'Andante religioso',
  tempoByDifficulty: { 1: 66, 2: 74, 3: 82 },
  timeSignature: { beats: 4, beatType: 4, name: '4/4' },
  pedagogicalTags: ['4-Part SATB Reading', '4/4 & 3/4 Hymns', 'Suspensions & Inner Passing Tones'],

  chooseTimeSignature(): TimeSignature {
    return Math.random() < 0.75
      ? { beats: 4, beatType: 4, name: '4/4' }
      : { beats: 3, beatType: 4, name: '3/4' };
  },

  realizePiece(
    harmonicMeasures: HarmonicMeasure[],
    timeSignature: TimeSignature,
    keyKey: string,
    difficulty: DifficultyLevel
  ): MeasureData[] {
    const measures: MeasureData[] = [];
    const bassMin = difficulty === 1 ? 41 : difficulty === 2 ? 38 : 36;
    const bassMax = difficulty === 1 ? 54 : 56;
    const sopMax = difficulty === 1 ? 76 : difficulty === 2 ? 79 : 81;
    const voiceOptsBase = { bassMinMidi: bassMin, bassMaxMidi: bassMax, sopranoMaxMidi: sopMax,
      rightHandSpan: difficulty === 1 ? 7 : 9 };
    const fullDur = getFullMeasureDuration(timeSignature);
    const theme = Math.floor(Math.random() * sopranoContours.length);
    const contrast = (theme + 1 + Math.floor(Math.random() * (sopranoContours.length - 1))) % sopranoContours.length;
    const profile = profiles.chorale[difficulty];
    const hymn = timeSignature.name === '4/4' && Math.random() < profile.repeat * (1.25 - difficulty * 0.25);

    let prevSatb: SATBVoicing | null = null;

    for (let i = 0; i < harmonicMeasures.length; i++) {
      const hm = harmonicMeasures[i];
      const { blueprint, events } = hm;
      const contour = sopranoContours[blueprint.sectionId === 'B' ? contrast : theme];
      const line = blueprint.phraseIndex % 2 ? op68Contours['op68-arch'] : op68Contours['op68-descent'];
      const targets = hymn ? line[blueprint.phrasePos] : undefined;
      const targetSop = targets ? 67 + targets[0] :
        68 + Math.round((blueprint.energy - 0.45) * 9) + contour[blueprint.phrasePos];

      const trebleNotes: NoteData[] = [];
      const bassNotes: NoteData[] = [];

      // 1. Final Authentic Cadence: guaranteed Root-Position PAC
      if (blueprint.isFinal) {
        const tonicPitch = events[0].chord.pitches[0];
        const preferredTonicSop = getClosestChordTone(
          prevSatb ? prevSatb.soprano.midi : 72,
          [tonicPitch],
          62,
          sopMax
        );
        const satb = voiceFourPartChorale(events[0].chord, prevSatb, undefined, {
          ...voiceOptsBase,
          forceRootBass: true,
          preferredSopranoPitch: preferredTonicSop
        });
        prevSatb = satb;

        const susp =
          difficulty >= 3 ? tryBuildSopranoSuspension(satb, keyKey, events[0], sopMax) : null;
        if (susp) {
          trebleNotes.push(
            makeChord([satb.alto, susp], 'quarter', { articulations: ['tenuto'] }),
            makeRh(satb, timeSignature.name === '3/4' ? 'half' : 'dotted-half')
          );
          bassNotes.push(makeLh(satb, fullDur, difficulty));
        } else {
          trebleNotes.push(makeRh(satb, fullDur));
          bassNotes.push(makeLh(satb, fullDur, difficulty));
        }
      }
      // 2. Internal Phrase Cadence
      else if (blueprint.motivicRole === 'cadence' && events.length === 1) {
        const satb = voiceFourPartChorale(events[0].chord, prevSatb, targetSop - 1, {
          ...voiceOptsBase,
          forceRootBass: true
        });
        prevSatb = satb;

        const susp =
          difficulty >= 3 ? tryBuildSopranoSuspension(satb, keyKey, events[0], sopMax) : null;

        if (timeSignature.name === '3/4') {
          if (susp) {
            trebleNotes.push(
              makeChord([satb.alto, susp], 'quarter', { articulations: ['tenuto'] }),
              makeRh(satb, 'quarter'),
              makeRest('quarter')
            );
            bassNotes.push(makeLh(satb, 'half', difficulty), makeRest('quarter'));
          } else {
            trebleNotes.push(makeRh(satb, 'half'), makeRest('quarter'));
            bassNotes.push(makeLh(satb, 'half', difficulty), makeRest('quarter'));
          }
        } else if (susp) {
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
      // 3. Split-Harmony Measure (4/4: 2+2, 3/4: 2+1)
      else if (events.length === 2) {
        const forceRoot2 = events[1].functionName === 'V7' || events[1].functionName === 'V';
        const s1 = voiceFourPartChorale(events[0].chord, prevSatb, targetSop, {
          ...voiceOptsBase,
          forceRootBass: i === 0
        });
        const s2 = voiceFourPartChorale(
          events[1].chord,
          s1,
          targets ? 67 + targets[1] : targetSop + (blueprint.phrasePos === 2 ? 2 : -1),
          { ...voiceOptsBase, forceRootBass: forceRoot2 }
        );
        prevSatb = s2;

        const sopInterval = s2.soprano.midi - s1.soprano.midi;
        const bassInterval = s2.bass.midi - s1.bass.midi;
        const d2: NoteDuration = timeSignature.name === '3/4' ? 'quarter' : 'half';

        if (targets) {
          trebleNotes.push(makeRh(s1, 'half'), makeRh(s2, 'half'));
        } else if (difficulty >= 2 && (Math.abs(sopInterval) === 3 || Math.abs(sopInterval) === 4)) {
          const dir = sopInterval > 0 ? 1 : -1;
          const passing = safeSopranoStep(s1.soprano, s1.alto, dir, keyKey, events[0], sopMax);
          if (passing && passing.midi !== s2.soprano.midi) {
            if (difficulty >= 3 && hm.measureNumber % 2 === 0) {
              trebleNotes.push(
                makeRh(s1, 'quarter'),
                makeRh(s1, 'eighth'),
                makeChord([s1.alto, passing], 'eighth'),
                makeRh(s2, d2)
              );
            } else {
              trebleNotes.push(
                makeRh(s1, 'quarter'),
                makeChord([s1.alto, passing], 'quarter'),
                makeRh(s2, d2)
              );
            }
          } else {
            trebleNotes.push(makeRh(s1, 'half'), makeRh(s2, d2));
          }
        } else {
          trebleNotes.push(makeRh(s1, 'half'), makeRh(s2, d2));
        }

        if (difficulty >= 2 && (Math.abs(bassInterval) === 3 || Math.abs(bassInterval) === 4)) {
          const dir = bassInterval > 0 ? 1 : -1;
          const bassPassing = safeBassStep(s1.bass, s1.tenor, dir, keyKey, events[0], bassMin);
          if (bassPassing && bassPassing.midi !== s2.bass.midi) {
            bassNotes.push(
              makeLh(s1, 'quarter', difficulty),
              makeChord([bassPassing, s1.tenor], 'quarter'),
              makeLh(s2, d2, difficulty)
            );
          } else {
            bassNotes.push(makeLh(s1, 'half', difficulty), makeLh(s2, d2, difficulty));
          }
        } else {
          bassNotes.push(makeLh(s1, 'half', difficulty), makeLh(s2, d2, difficulty));
        }
      }
      // 4. Single-Chord Measure (4/4 or 3/4)
      else {
        const satb = voiceFourPartChorale(events[0].chord, prevSatb, targetSop, {
          ...voiceOptsBase,
          forceRootBass: i === 0
        });
        const altTarget = targets ? 67 + targets[1] :
          satb.soprano.midi >= sopMax - 4 ? satb.soprano.midi - 3 : satb.soprano.midi + 3;
        const altSatb = voiceFourPartChorale(events[0].chord, satb, altTarget, voiceOptsBase);
        prevSatb = altSatb;

        const sopDir = altSatb.soprano.midi >= satb.soprano.midi ? 1 : -1;
        const passingSop = safeSopranoStep(satb.soprano, satb.alto, sopDir, keyKey, events[0], sopMax);

        if (targets) {
          trebleNotes.push(makeRh(satb, 'half'), makeRh(altSatb, 'half'));
          bassNotes.push(makeLh(satb, 'half', difficulty), makeLh(altSatb, 'half', difficulty));
        } else if (timeSignature.name === '3/4') {
          if (difficulty >= 2 && passingSop && passingSop.midi !== altSatb.soprano.midi) {
            trebleNotes.push(
              makeRh(satb, 'quarter'),
              makeChord([satb.alto, passingSop], 'quarter'),
              makeRh(altSatb, 'quarter')
            );
          } else {
            trebleNotes.push(makeRh(satb, 'half'), makeRh(altSatb, 'quarter'));
          }
          bassNotes.push(makeLh(satb, 'half', difficulty), makeLh(altSatb, 'quarter', difficulty));
        } else if (difficulty === 1) {
          if (passingSop && passingSop.midi - satb.alto.midi <= 7 &&
              passingSop.midi !== altSatb.soprano.midi && hm.measureNumber % 2 === 0) {
            trebleNotes.push(
              makeRh(satb, 'half'),
              makeChord([satb.alto, passingSop], 'quarter'),
              makeRh(altSatb, 'quarter')
            );
          } else {
            trebleNotes.push(makeRh(satb, 'half'), makeRh(altSatb, 'half'));
          }
          bassNotes.push(makeLh(satb, 'half', difficulty), makeLh(altSatb, 'half', difficulty));
        } else if (difficulty === 3 && (blueprint.phrasePos === 1 || blueprint.phrasePos === 2)) {
          // L3: Inner-voice (alto) passing tone OR soprano eighth-note passing ornament
          const altoPass = safeAltoStep(satb.alto, satb.soprano, satb.tenor, -sopDir, keyKey, events[0]);
          if (altoPass && hm.measureNumber % 2 === 1) {
            trebleNotes.push(
              makeRh(satb, 'quarter'),
              makeChord([altoPass, satb.soprano], 'quarter'),
              makeRh(altSatb, 'half')
            );
          } else if (passingSop) {
            const neighborBack = safeSopranoStep(passingSop, satb.alto, -sopDir, keyKey, events[0], sopMax);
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
          } else {
            trebleNotes.push(makeRh(satb, 'half'), makeRh(altSatb, 'half'));
          }

          const bassStep = safeBassStep(satb.bass, satb.tenor, -sopDir, keyKey, events[0], bassMin);
          if (bassStep && bassStep.midi !== altSatb.bass.midi) {
            bassNotes.push(
              makeLh(satb, 'quarter', difficulty),
              makeChord([bassStep, satb.tenor], 'quarter'),
              makeLh(altSatb, 'half', difficulty)
            );
          } else {
            bassNotes.push(makeLh(satb, 'half', difficulty), makeLh(altSatb, 'half', difficulty));
          }
        } else {
          if (passingSop && passingSop.midi !== altSatb.soprano.midi) {
            trebleNotes.push(
              makeRh(satb, 'half'),
              makeChord([satb.alto, passingSop], 'quarter'),
              makeRh(altSatb, 'quarter')
            );
          } else {
            trebleNotes.push(makeRh(satb, 'half'), makeRh(altSatb, 'half'));
          }

          const bassStep = safeBassStep(satb.bass, satb.tenor, -sopDir, keyKey, events[0], bassMin);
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

      // When the bass stays on the same key, let it ring through the
      // answering soprano instead of asking the student to strike it again.
      if (difficulty === 1 && events.length === 1 && blueprint.phrasePos === 1 &&
          bassNotes.length === 2 && bassNotes[0].pitch?.midi === bassNotes[1].pitch?.midi) {
        bassNotes.splice(0, 2, makeLh(prevSatb, fullDur, difficulty));
      }

      // Avoid simultaneous ornamentation in the outer voices. Preserve
      // the original SATB voicing at both harmonic arrivals.
      if (!blueprint.isFinal && blueprint.motivicRole !== 'cadence' &&
          trebleNotes.length > 2 && bassNotes.length === 3 &&
          bassNotes[0].duration === 'quarter' && bassNotes[1].duration === 'quarter') {
        const opening = bassNotes[0];
        bassNotes.splice(0, 2, opening.pitches
          ? makeChord(opening.pitches, 'half') : makeNote(opening.pitch!, 'half'));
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
