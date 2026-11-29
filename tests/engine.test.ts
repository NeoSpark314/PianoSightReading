import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildKeyChordPalette } from '../src/engine/harmonics';
import { generateSightReadingPiece } from '../src/engine/generator';
import { ALL_STYLES } from '../src/engine/styles';
import { DifficultyLevel, NotePitch, ResolvedKeyCenter } from '../src/engine/types';

const ALL_KEYS: ResolvedKeyCenter[] = [
  'C',
  'Am',
  'G',
  'Em',
  'F',
  'Dm',
  'D',
  'Bm',
  'Bb',
  'Gm',
  'A',
  'F#m',
  'Eb',
  'Cm'
];

const DIFFICULTIES: DifficultyLevel[] = [1, 2, 3];
const LENGTHS: (8 | 16 | 32)[] = [8, 16, 32];

function fmt(p: NotePitch): string {
  const acc = p.alter === 1 ? '#' : p.alter === -1 ? 'b' : '';
  return `${p.step}${acc}`;
}

describe('Harmonics & Enharmonic Spelling', () => {
  it('spells secondary dominants and borrowed chords with textbook enharmonics', () => {
    const cPal = buildKeyChordPalette('C');
    assert.deepEqual(cPal['V/V'].pitches.map(fmt), ['D', 'F#', 'A', 'C']);
    assert.deepEqual(cPal['V/vi'].pitches.map(fmt), ['E', 'G#', 'B', 'D']);
    assert.deepEqual(cPal.VI7.pitches.map(fmt), ['A', 'C#', 'E', 'G']);
    assert.deepEqual(cPal.iv.pitches.map(fmt), ['F', 'Ab', 'C']);

    const gPal = buildKeyChordPalette('G');
    assert.deepEqual(gPal.iv.pitches.map(fmt), ['C', 'Eb', 'G']);

    const bbPal = buildKeyChordPalette('Bb');
    assert.equal(bbPal.I.name, 'Bbmaj');
    assert.deepEqual(bbPal.I7.pitches.map(fmt), ['Bb', 'D', 'F', 'Ab']);

    const fsmPal = buildKeyChordPalette('F#m');
    assert.equal(fsmPal.i.name, 'F#m');
    assert.deepEqual(fsmPal['vii°'].pitches.map(fmt), ['E#', 'G#', 'B']);
  });

  it('builds every palette chord with accurate semitone intervals across all 14 keys', () => {
    const expectedIntervals: Record<string, number[]> = {
      major: [0, 4, 7],
      minor: [0, 3, 7],
      diminished: [0, 3, 6],
      augmented: [0, 4, 8],
      dominant7: [0, 4, 7, 10],
      major7: [0, 4, 7, 11],
      minor7: [0, 3, 7, 10],
      halfDim7: [0, 3, 6, 10],
      sus4: [0, 5, 7],
      add9: [0, 4, 7, 14]
    };

    for (const key of ALL_KEYS) {
      const palette = buildKeyChordPalette(key);
      for (const [symbol, chord] of Object.entries(palette)) {
        const actual = chord.pitches.map(p => p.midi - chord.rootMidi);
        assert.deepEqual(
          actual,
          expectedIntervals[chord.quality],
          `Unexpected intervals for ${symbol} (${chord.name}) in ${key}`
        );
      }
    }
  });
});

describe('All Styles Generation Integrity', () => {
  it('generates valid measures, balanced ties, and MusicXML across all styles, difficulties, and lengths', () => {
    const sampleKeys: ResolvedKeyCenter[] = ['C', 'Am', 'G', 'Dm', 'Bb', 'F#m'];

    for (const style of ALL_STYLES) {
      for (const difficulty of DIFFICULTIES) {
        for (const length of LENGTHS) {
          const keyCenter = sampleKeys[(difficulty + length) % sampleKeys.length];
          const { piece, musicXml } = generateSightReadingPiece({
            style,
            keyCenter,
            length,
            difficulty
          });

          assert.equal(piece.measures.length, length, `${style} L${difficulty} expected ${length} bars`);
          assert.ok(musicXml.includes('<score-partwise'), `${style} should emit MusicXML`);

          for (const m of piece.measures) {
            for (const staff of [m.trebleNotes, m.bassNotes]) {
              for (let i = 0; i < staff.length; i++) {
                const n = staff[i];
                if (n.tie === 'start') {
                  const next = staff[i + 1];
                  assert.ok(
                    next && (next.tie === 'stop' || next.tie === 'continue'),
                    `Unclosed tie in ${style} bar ${m.measureNumber}`
                  );
                  assert.equal(
                    next.pitch?.midi,
                    n.pitch?.midi,
                    `Tied pitch mismatch in ${style} bar ${m.measureNumber}`
                  );
                }
              }
            }
          }
        }
      }
    }
  });
});

describe('Pop Style Musical & Playability Invariants', () => {
  it('enforces hand separation, clean chord registers, and playable spans across all keys & levels', () => {
    for (const difficulty of DIFFICULTIES) {
      for (const keyCenter of ALL_KEYS) {
        for (const length of LENGTHS) {
          const { piece } = generateSightReadingPiece({
            style: 'pop',
            keyCenter,
            length,
            difficulty
          });

          for (const m of piece.measures) {
            for (const n of m.bassNotes) {
              if (n.isRest) continue;
              const ps = n.pitches || (n.pitch ? [n.pitch] : []);
              for (const p of ps) {
                assert.ok(
                  p.midi <= 59,
                  `Pop LH exceeded B3 (${p.midi}) in ${keyCenter} L${difficulty} bar ${m.measureNumber}`
                );
              }
              if (ps.length >= 3) {
                assert.ok(
                  ps[0].midi >= 45,
                  `Pop LH 3-note chord too low (${ps[0].midi}) in ${keyCenter} L${difficulty} bar ${m.measureNumber}`
                );
              }
              if (ps.length >= 2) {
                const span = ps[ps.length - 1].midi - ps[0].midi;
                assert.ok(span <= 12, `Pop LH chord span too wide (${span} semitones)`);
              }
            }

            for (const n of m.trebleNotes) {
              if (n.isRest) continue;
              const ps = n.pitches || (n.pitch ? [n.pitch] : []);
              for (const p of ps) {
                assert.ok(
                  p.midi >= 60,
                  `Pop RH dipped below C4 (${p.midi}) in ${keyCenter} L${difficulty} bar ${m.measureNumber}`
                );
              }
              if (ps.length >= 2) {
                const span = ps[ps.length - 1].midi - ps[0].midi;
                assert.ok(span <= 9, `Pop RH dyad span too wide (${span} semitones)`);
              }
            }
          }
        }
      }
    }
  });
});

describe('Blues / Jazz Style Musical & Playability Invariants', () => {
  it('enforces hand separation, comfortable shell spans (<= 9 semitones), and clean registers across all keys & levels', () => {
    for (const difficulty of DIFFICULTIES) {
      for (const keyCenter of ALL_KEYS) {
        for (const length of LENGTHS) {
          const { piece } = generateSightReadingPiece({
            style: 'blues',
            keyCenter,
            length,
            difficulty
          });

          for (const m of piece.measures) {
            for (const n of m.bassNotes) {
              if (n.isRest) continue;
              const ps = n.pitches || (n.pitch ? [n.pitch] : []);
              for (const p of ps) {
                assert.ok(
                  p.midi <= 59,
                  `Blues LH exceeded B3 (${p.midi}) in ${keyCenter} L${difficulty} bar ${m.measureNumber}`
                );
              }
              if (ps.length >= 2) {
                const span = ps[ps.length - 1].midi - ps[0].midi;
                assert.ok(
                  span <= 9,
                  `Blues LH chord span too wide (${span} semitones) in ${keyCenter} L${difficulty} bar ${m.measureNumber}`
                );
              }
            }

            for (const n of m.trebleNotes) {
              if (n.isRest) continue;
              const ps = n.pitches || (n.pitch ? [n.pitch] : []);
              for (const p of ps) {
                assert.ok(
                  p.midi >= 60,
                  `Blues RH dipped below C4 (${p.midi}) in ${keyCenter} L${difficulty} bar ${m.measureNumber}`
                );
              }
              if (ps.length >= 2) {
                const span = ps[ps.length - 1].midi - ps[0].midi;
                assert.ok(span <= 9, `Blues RH dyad span too wide (${span} semitones)`);
              }
            }
          }
        }
      }
    }
  });
});

describe('Chorale SATB Musical & Playability Invariants', () => {
  it('enforces playable hand spans, non-crossing SATB voices, and root-position final tonic', () => {
    for (const difficulty of DIFFICULTIES) {
      for (const keyCenter of ALL_KEYS) {
        for (const length of LENGTHS) {
          const { piece } = generateSightReadingPiece({
            style: 'chorale',
            keyCenter,
            length,
            difficulty
          });

          for (const m of piece.measures) {
            for (const n of m.bassNotes) {
              if (n.isRest) continue;
              const ps = n.pitches || (n.pitch ? [n.pitch] : []);
              if (ps.length >= 2) {
                const span = ps[ps.length - 1].midi - ps[0].midi;
                assert.ok(
                  span <= 10,
                  `Chorale LH span too wide (${span} semitones) in ${keyCenter} L${difficulty} bar ${m.measureNumber}`
                );
              }
            }

            for (const n of m.trebleNotes) {
              if (n.isRest) continue;
              const ps = n.pitches || (n.pitch ? [n.pitch] : []);
              if (ps.length >= 2) {
                const span = ps[ps.length - 1].midi - ps[0].midi;
                assert.ok(
                  span <= 9,
                  `Chorale RH span too wide (${span} semitones) in ${keyCenter} L${difficulty} bar ${m.measureNumber}`
                );
              }
            }

            // Check beat-1 non-crossing between LH top (tenor/bass) and RH bottom (alto)
            const firstLh = m.bassNotes[0];
            const firstRh = m.trebleNotes[0];
            if (firstLh && !firstLh.isRest && firstRh && !firstRh.isRest) {
              const lhPitches = firstLh.pitches || (firstLh.pitch ? [firstLh.pitch] : []);
              const rhPitches = firstRh.pitches || (firstRh.pitch ? [firstRh.pitch] : []);
              if (lhPitches.length > 0 && rhPitches.length > 0) {
                assert.ok(
                  lhPitches[lhPitches.length - 1].midi < rhPitches[0].midi,
                  `Chorale voice crossing on beat 1 in ${keyCenter} L${difficulty} bar ${m.measureNumber}`
                );
              }
            }
          }

          // Final bar must end on tonic root in bass and tonic in soprano (PAC)
          const finalBar = piece.measures[piece.measures.length - 1];
          const finalBassNote = finalBar.bassNotes[finalBar.bassNotes.length - 1];
          const finalTrebleNote = finalBar.trebleNotes[finalBar.trebleNotes.length - 1];
          const bassPitches = finalBassNote.pitches || (finalBassNote.pitch ? [finalBassNote.pitch] : []);
          const treblePitches = finalTrebleNote.pitches || (finalTrebleNote.pitch ? [finalTrebleNote.pitch] : []);
          const keyPalette = buildKeyChordPalette(keyCenter);
          const tonicChord = keyPalette.I || keyPalette.i;
          assert.equal(
            bassPitches[0].step,
            tonicChord.rootStep,
            `Chorale final bass not tonic root in ${keyCenter} L${difficulty}`
          );
          assert.equal(
            treblePitches[treblePitches.length - 1].step,
            tonicChord.rootStep,
            `Chorale final soprano not tonic in ${keyCenter} L${difficulty}`
          );
        }
      }
    }
  });
});

describe('Romantic Waltz Musical & Playability Invariants', () => {
  it('enforces hand separation, comfortable chord spans, and compact L1 bass leaps across all keys & levels', () => {
    for (const difficulty of DIFFICULTIES) {
      for (const keyCenter of ALL_KEYS) {
        for (const length of LENGTHS) {
          const { piece } = generateSightReadingPiece({
            style: 'waltz',
            keyCenter,
            length,
            difficulty
          });

          for (const m of piece.measures) {
            for (const n of m.bassNotes) {
              if (n.isRest) continue;
              const ps = n.pitches || (n.pitch ? [n.pitch] : []);
              for (const p of ps) {
                assert.ok(
                  p.midi <= 59,
                  `Waltz LH exceeded B3 (${p.midi}) in ${keyCenter} L${difficulty} bar ${m.measureNumber}`
                );
                if (difficulty === 1) {
                  assert.ok(
                    p.midi >= 41,
                    `Waltz L1 LH bass too low (${p.midi}) in ${keyCenter} bar ${m.measureNumber}`
                  );
                }
              }
              if (ps.length >= 2) {
                const span = ps[ps.length - 1].midi - ps[0].midi;
                assert.ok(span <= 12, `Waltz LH chord span too wide (${span} semitones)`);
              }
            }

            for (const n of m.trebleNotes) {
              if (n.isRest) continue;
              const ps = n.pitches || (n.pitch ? [n.pitch] : []);
              for (const p of ps) {
                assert.ok(
                  p.midi >= 60,
                  `Waltz RH dipped below C4 (${p.midi}) in ${keyCenter} L${difficulty} bar ${m.measureNumber}`
                );
              }
              if (ps.length >= 2) {
                const span = ps[ps.length - 1].midi - ps[0].midi;
                assert.ok(span <= 9, `Waltz RH dyad span too wide (${span} semitones)`);
              }
            }
          }
        }
      }
    }
  });
});

describe('Baroque Counterpoint & Playability Invariants', () => {
  const CONSONANT_MOD12 = new Set([0, 3, 4, 7, 8, 9]);

  function getNoteAtBeat(notes: { durationInQuarterNotes: number; isRest?: boolean; pitch?: NotePitch; tie?: string }[], beat: number) {
    let offset = 0;
    for (const n of notes) {
      if (beat >= offset - 1e-5 && beat < offset + n.durationInQuarterNotes - 1e-5) {
        return n;
      }
      offset += n.durationInQuarterNotes;
    }
    return null;
  }

  it('enforces hand separation, strong-beat consonance, and root-position final PAC across all keys & levels', () => {
    for (const difficulty of DIFFICULTIES) {
      for (const keyCenter of ALL_KEYS) {
        for (const length of LENGTHS) {
          const { piece } = generateSightReadingPiece({
            style: 'baroque',
            keyCenter,
            length,
            difficulty
          });

          for (const m of piece.measures) {
            for (const n of m.bassNotes) {
              if (n.isRest || !n.pitch) continue;
              assert.ok(
                n.pitch.midi <= 59,
                `Baroque LH exceeded B3 (${n.pitch.midi}) in ${keyCenter} L${difficulty} bar ${m.measureNumber}`
              );
              if (difficulty === 1) {
                assert.ok(
                  n.pitch.midi >= 43,
                  `Baroque L1 LH too low (${n.pitch.midi}) in ${keyCenter} bar ${m.measureNumber}`
                );
              }
            }

            for (const n of m.trebleNotes) {
              if (n.isRest || !n.pitch) continue;
              assert.ok(
                n.pitch.midi >= 60,
                `Baroque RH dipped below C4 (${n.pitch.midi}) in ${keyCenter} L${difficulty} bar ${m.measureNumber}`
              );
              if (difficulty === 1) {
                assert.ok(
                  n.pitch.midi <= 76,
                  `Baroque L1 RH too high (${n.pitch.midi}) in ${keyCenter} bar ${m.measureNumber}`
                );
              }
            }

            // Strong beats (beat 1 = 0.0, beat 3 = 2.0) must be consonant unless prepared as a tied suspension
            for (const beat of [0, 2]) {
              const rh = getNoteAtBeat(m.trebleNotes, beat);
              const lh = getNoteAtBeat(m.bassNotes, beat);
              if (
                rh &&
                lh &&
                !rh.isRest &&
                !lh.isRest &&
                rh.pitch &&
                lh.pitch &&
                rh.tie !== 'stop' &&
                lh.tie !== 'stop'
              ) {
                const iv = Math.abs(rh.pitch.midi - lh.pitch.midi) % 12;
                assert.ok(
                  CONSONANT_MOD12.has(iv),
                  `Baroque strong-beat dissonance (mod12=${iv}, RH=${rh.pitch.midi}, LH=${lh.pitch.midi}) on beat ${beat + 1} in ${keyCenter} L${difficulty} bar ${m.measureNumber}`
                );
              }
            }
          }

          // Final bar must end on root-position tonic in both hands (PAC)
          const finalBar = piece.measures[piece.measures.length - 1];
          const finalBass = finalBar.bassNotes[finalBar.bassNotes.length - 1];
          const finalTreble = finalBar.trebleNotes[finalBar.trebleNotes.length - 1];
          const palette = buildKeyChordPalette(keyCenter);
          const tonicChord = palette.I || palette.i;
          assert.equal(
            finalBass.pitch?.step,
            tonicChord.rootStep,
            `Baroque final bass not tonic root in ${keyCenter} L${difficulty}`
          );
          assert.equal(
            finalTreble.pitch?.step,
            tonicChord.rootStep,
            `Baroque final treble not tonic in ${keyCenter} L${difficulty}`
          );
        }
      }
    }
  });
});

describe('Lyrical 6/8 Barcarolle Musical & Playability Invariants', () => {
  it('enforces hand separation, playable spans, L1 registers, and root-position final PAC across all keys & levels', () => {
    for (const difficulty of DIFFICULTIES) {
      for (const keyCenter of ALL_KEYS) {
        for (const length of LENGTHS) {
          const { piece } = generateSightReadingPiece({
            style: 'barcarolle',
            keyCenter,
            length,
            difficulty
          });

          for (const m of piece.measures) {
            for (const n of m.bassNotes) {
              if (n.isRest) continue;
              const ps = n.pitches || (n.pitch ? [n.pitch] : []);
              for (const p of ps) {
                assert.ok(
                  p.midi <= 59,
                  `Barcarolle LH exceeded B3 (${p.midi}) in ${keyCenter} L${difficulty} bar ${m.measureNumber}`
                );
                if (difficulty === 1) {
                  assert.ok(
                    p.midi >= 43,
                    `Barcarolle L1 LH too low (${p.midi}) in ${keyCenter} bar ${m.measureNumber}`
                  );
                }
              }
              if (ps.length >= 2) {
                const span = ps[ps.length - 1].midi - ps[0].midi;
                assert.ok(
                  span <= 12,
                  `Barcarolle LH chord span too wide (${span} semitones) in ${keyCenter} L${difficulty} bar ${m.measureNumber}`
                );
              }
            }

            for (const n of m.trebleNotes) {
              if (n.isRest) continue;
              const ps = n.pitches || (n.pitch ? [n.pitch] : []);
              for (const p of ps) {
                assert.ok(
                  p.midi >= 60,
                  `Barcarolle RH dipped below C4 (${p.midi}) in ${keyCenter} L${difficulty} bar ${m.measureNumber}`
                );
                if (difficulty === 1) {
                  assert.ok(
                    p.midi <= 76,
                    `Barcarolle L1 RH too high (${p.midi}) in ${keyCenter} bar ${m.measureNumber}`
                  );
                }
              }
              if (ps.length >= 2) {
                const span = ps[ps.length - 1].midi - ps[0].midi;
                assert.ok(
                  span <= 9,
                  `Barcarolle RH dyad span too wide (${span} semitones) in ${keyCenter} L${difficulty} bar ${m.measureNumber}`
                );
              }
            }
          }

          // Final bar must end on root-position tonic in LH and tonic on top in RH
          const finalBar = piece.measures[piece.measures.length - 1];
          const finalBass = finalBar.bassNotes[finalBar.bassNotes.length - 1];
          const finalTreble = finalBar.trebleNotes[finalBar.trebleNotes.length - 1];
          const bassPitches = finalBass.pitches || (finalBass.pitch ? [finalBass.pitch] : []);
          const treblePitches = finalTreble.pitches || (finalTreble.pitch ? [finalTreble.pitch] : []);
          const palette = buildKeyChordPalette(keyCenter);
          const tonicChord = palette.I || palette.i;
          assert.equal(
            bassPitches[0].step,
            tonicChord.rootStep,
            `Barcarolle final bass not tonic root in ${keyCenter} L${difficulty}`
          );
          assert.equal(
            treblePitches[treblePitches.length - 1].step,
            tonicChord.rootStep,
            `Barcarolle final soprano not tonic in ${keyCenter} L${difficulty}`
          );
        }
      }
    }
  });
});
