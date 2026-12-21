import {
  ChordDefinition,
  ChordQuality,
  DifficultyLevel,
  HarmonicEvent,
  HarmonicMeasure,
  MeasureBlueprint,
  NotePitch,
  ResolvedStyleType,
  TimeSignature
} from './types';
import { STEP_MIDI_OFFSET, createPitch, getKeyInfo, pitchToMidi } from './pitchUtils';
import { getExpectedMeasureQuarterBeats } from './durationUtils';

const DIATONIC_STEPS: NotePitch['step'][] = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];

function formatRootName(step: NotePitch['step'], alter: number): string {
  if (alter === 1) return `${step}#`;
  if (alter === -1) return `${step}b`;
  return step;
}

/**
 * Computes an exact enharmonically spelled chord tone from a root letter,
 * semitone offset, and diatonic letter offset (e.g. 3rd = +2, 5th = +4, 7th = +6).
 */
function buildIntervalPitch(
  rootStep: NotePitch['step'],
  rootMidi: number,
  semitones: number,
  diatonicOffset: number
): NotePitch {
  const targetMidi = rootMidi + semitones;
  const rootIdx = DIATONIC_STEPS.indexOf(rootStep);
  const step = DIATONIC_STEPS[(rootIdx + diatonicOffset) % 7];
  const naturalPc = STEP_MIDI_OFFSET[step];
  const targetPc = ((targetMidi % 12) + 12) % 12;

  let alter = targetPc - naturalPc;
  if (alter > 6) alter -= 12;
  if (alter < -6) alter += 12;

  const octave = Math.round((targetMidi - naturalPc - alter) / 12) - 1;
  return createPitch(step, alter, octave);
}

function buildChord(
  name: string,
  rootStep: NotePitch['step'],
  rootAlter: number,
  quality: ChordQuality,
  bassOctave: number = 3,
  inversion: 0 | 1 | 2 | 3 = 0
): ChordDefinition {
  const rootMidi = pitchToMidi({ step: rootStep, alter: rootAlter, octave: bassOctave });

  // Each entry is [semitonesFromRoot, diatonicLetterOffset]
  let chordStructure: Array<[number, number]>;
  switch (quality) {
    case 'minor':
      chordStructure = [
        [0, 0],
        [3, 2],
        [7, 4]
      ];
      break;
    case 'diminished':
      chordStructure = [
        [0, 0],
        [3, 2],
        [6, 4]
      ];
      break;
    case 'augmented':
      chordStructure = [
        [0, 0],
        [4, 2],
        [8, 4]
      ];
      break;
    case 'dominant7':
      chordStructure = [
        [0, 0],
        [4, 2],
        [7, 4],
        [10, 6]
      ];
      break;
    case 'major7':
      chordStructure = [
        [0, 0],
        [4, 2],
        [7, 4],
        [11, 6]
      ];
      break;
    case 'minor7':
      chordStructure = [
        [0, 0],
        [3, 2],
        [7, 4],
        [10, 6]
      ];
      break;
    case 'halfDim7':
      chordStructure = [
        [0, 0],
        [3, 2],
        [6, 4],
        [10, 6]
      ];
      break;
    case 'sus4':
      chordStructure = [
        [0, 0],
        [5, 3],
        [7, 4]
      ];
      break;
    case 'add9':
      chordStructure = [
        [0, 0],
        [4, 2],
        [7, 4],
        [14, 1]
      ];
      break;
    default:
      chordStructure = [
        [0, 0],
        [4, 2],
        [7, 4]
      ];
  }

  const pitches: NotePitch[] = chordStructure.map(([semitones, diatonicOffset]) =>
    buildIntervalPitch(rootStep, rootMidi, semitones, diatonicOffset)
  );

  // Ensure root pitch preserves exact spelling
  pitches[0] = createPitch(rootStep, rootAlter, bassOctave);

  const bassPitch = inversion > 0 && pitches[inversion] ? pitches[inversion] : undefined;

  return {
    name,
    rootMidi,
    rootStep,
    rootAlter,
    quality,
    pitches,
    bassPitch,
    inversion
  };
}

export function buildKeyChordPalette(keyKey: string): Record<string, ChordDefinition> {
  const key = getKeyInfo(keyKey);
  const s = key.scaleSteps;
  const a = key.scaleAlters;
  const ha = key.harmonicAlters;
  const r = (i: number) => formatRootName(s[i], a[i]);
  const hr = (i: number) => formatRootName(s[i], ha[i]);

  if (!key.isMinor) {
    const domI7 = buildChord(`${r(0)}7`, s[0], a[0], 'dominant7', 3);
    const domVI7 = buildChord(`${r(5)}7`, s[5], a[5], 'dominant7', 3);
    return {
      I: buildChord(`${r(0)}maj`, s[0], a[0], 'major', 3),
      I6: buildChord(`${r(0)}maj/3`, s[0], a[0], 'major', 3, 1),
      I64: buildChord(`${r(0)}maj/5`, s[0], a[0], 'major', 3, 2),
      Imaj7: buildChord(`${r(0)}maj7`, s[0], a[0], 'major7', 3),
      I7: domI7,
      'V/IV': domI7,
      Iadd9: buildChord(`${r(0)}add9`, s[0], a[0], 'add9', 3),
      ii: buildChord(`${r(1)}m`, s[1], a[1], 'minor', 3),
      ii6: buildChord(`${r(1)}m/3`, s[1], a[1], 'minor', 3, 1),
      ii7: buildChord(`${r(1)}m7`, s[1], a[1], 'minor7', 3),
      'V/V': buildChord(`${r(1)}7`, s[1], a[1], 'dominant7', 3),
      iii: buildChord(`${r(2)}m`, s[2], a[2], 'minor', 3),
      iii6: buildChord(`${r(2)}m/3`, s[2], a[2], 'minor', 3, 1),
      'V/vi': buildChord(`${r(2)}7`, s[2], a[2], 'dominant7', 3),
      IV: buildChord(`${r(3)}maj`, s[3], a[3], 'major', 3),
      IVmaj7: buildChord(`${r(3)}maj7`, s[3], a[3], 'major7', 3),
      IV7: buildChord(`${r(3)}7`, s[3], a[3], 'dominant7', 3),
      iv: buildChord(`${r(3)}m`, s[3], a[3], 'minor', 3), // Borrowed minor iv
      V: buildChord(`${r(4)}maj`, s[4], a[4], 'major', 3),
      V6: buildChord(`${r(4)}maj/3`, s[4], a[4], 'major', 3, 1),
      V7: buildChord(`${r(4)}7`, s[4], a[4], 'dominant7', 3),
      Vsus4: buildChord(`${r(4)}sus4`, s[4], a[4], 'sus4', 3),
      vi: buildChord(`${r(5)}m`, s[5], a[5], 'minor', 3),
      vi7: buildChord(`${r(5)}m7`, s[5], a[5], 'minor7', 3),
      VI7: domVI7,
      'V/ii': domVI7,
      'vii°': buildChord(`${r(6)}dim`, s[6], a[6], 'diminished', 3),
      'vii°6': buildChord(`${r(6)}dim/3`, s[6], a[6], 'diminished', 3, 1)
    };
  }

  // Minor key: Natural minor for i, III, iv, VI, VII, V/III; Harmonic minor for V, V7, vii°
  return {
    i: buildChord(`${r(0)}m`, s[0], a[0], 'minor', 3),
    i6: buildChord(`${r(0)}m/3`, s[0], a[0], 'minor', 3, 1),
    i64: buildChord(`${r(0)}m/5`, s[0], a[0], 'minor', 3, 2),
    i7: buildChord(`${r(0)}m7`, s[0], a[0], 'minor7', 3),
    'ii°': buildChord(`${r(1)}dim`, s[1], a[1], 'diminished', 3),
    'ii°6': buildChord(`${r(1)}dim/3`, s[1], a[1], 'diminished', 3, 1),
    ii7: buildChord(`${r(1)}m7b5`, s[1], a[1], 'halfDim7', 3),
    'V/V': buildChord(`${r(1)}7`, s[1], a[1], 'dominant7', 3),
    III: buildChord(`${r(2)}maj`, s[2], a[2], 'major', 3),
    III6: buildChord(`${r(2)}maj/3`, s[2], a[2], 'major', 3, 1),
    iv: buildChord(`${r(3)}m`, s[3], a[3], 'minor', 3),
    iv7: buildChord(`${r(3)}m7`, s[3], a[3], 'minor7', 3),
    V: buildChord(`${r(4)}maj`, s[4], a[4], 'major', 3),
    V6: buildChord(`${r(4)}maj/3`, s[4], a[4], 'major', 3, 1),
    V7: buildChord(`${r(4)}7`, s[4], a[4], 'dominant7', 3),
    Vsus4: buildChord(`${r(4)}sus4`, s[4], a[4], 'sus4', 3),
    VI: buildChord(`${r(5)}maj`, s[5], a[5], 'major', 3),
    VII: buildChord(`${r(6)}maj`, s[6], a[6], 'major', 3),
    'V/III': buildChord(`${r(6)}7`, s[6], a[6], 'dominant7', 3), // Tonicizes relative major III!
    'vii°': buildChord(`${hr(6)}dim`, s[6], ha[6], 'diminished', 3),
    'vii°6': buildChord(`${hr(6)}dim/3`, s[6], ha[6], 'diminished', 3, 1)
  };
}

// Each bar entry is either a single chord symbol ("I") or a 2-chord split ("ii6|V7")
type PhraseTemplate = string[];

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

/**
 * Generates authentic 12-bar or 24-bar Blues progressions (standard, quick-change, and jazz-blues).
 */
function buildBluesChorusSpecs(
  isMinor: boolean,
  difficulty: DifficultyLevel,
  isFinalChorus: boolean
): string[] {
  const quickChange = Math.random() < 0.55;

  if (!isMinor) {
    // Bars 1-4: I7 - (IV7 or I7) - I7 - I7
    const phrase1 = quickChange ? ['I7', 'IV7', 'I7', 'I7'] : ['I7', 'I7', 'I7', 'I7'];
    // Bars 5-8: IV7 - IV7 - I7 - (I7 or VI7 at L2-3)
    const phrase2 =
      difficulty === 1
        ? ['IV7', 'IV7', 'I7', 'I7']
        : difficulty === 2
          ? pick([
              ['IV7', 'IV7', 'I7', 'I7'],
              ['IV7', 'IV7', 'I7', 'VI7']
            ])
          : pick([
              ['IV7', 'IV7', 'I7', 'VI7'],
              ['IV7', 'IV7', 'I7|VI7', 'ii7|V7']
            ]);

    // Bars 9-12: V7/ii7-V7 turnaround; final chorus ends firmly on I7, chorus 1 ends with turnaround into chorus 2
    let phrase3: string[];
    if (isFinalChorus) {
      if (difficulty === 1) {
        phrase3 = ['V7', 'IV7', 'I7', 'I7'];
      } else if (difficulty === 2) {
        phrase3 = pick([
          ['V7', 'IV7', 'I7|V7', 'I7'],
          ['ii7', 'V7', 'I7', 'I7']
        ]);
      } else {
        phrase3 = pick([
          ['ii7', 'V7', 'I7|VI7', 'I7'],
          ['ii7', 'V7', 'ii7|V7', 'I7'],
          ['V7', 'IV7', 'ii7|V7', 'I7']
        ]);
      }
    } else {
      // Chorus 1 ends with a turnaround leading directly into Chorus 2 bar 13 (I7)
      phrase3 =
        difficulty === 1
          ? ['V7', 'IV7', 'I7', 'V7']
          : difficulty === 2
            ? ['ii7', 'V7', 'I7', 'V7']
            : ['ii7', 'V7', 'I7|VI7', 'ii7|V7'];
    }

    return [...phrase1, ...phrase2, ...phrase3];
  }

  // Minor 12-Bar Blues
  const phrase1 = quickChange ? ['i7', 'iv7', 'i7', 'i7'] : ['i7', 'i7', 'i7', 'i7'];
  const phrase2 =
    difficulty === 1
      ? ['iv7', 'iv7', 'i7', 'i7']
      : pick([
          ['iv7', 'iv7', 'i7', 'i7'],
          ['iv7', 'iv7', 'i7', 'V7']
        ]);

  let phrase3: string[];
  if (isFinalChorus) {
    if (difficulty === 1) {
      phrase3 = ['VI', 'V7', 'i7', 'i7'];
    } else if (difficulty === 2) {
      phrase3 = pick([
        ['VI', 'V7', 'i7', 'i7'],
        ['ii7', 'V7', 'i7', 'i7']
      ]);
    } else {
      phrase3 = pick([
        ['VI', 'ii7|V7', 'i7|V7', 'i7'],
        ['ii7', 'V7', 'i7|V7', 'i7']
      ]);
    }
  } else {
    phrase3 =
      difficulty === 1
        ? ['VI', 'V7', 'i7', 'V7']
        : ['ii7', 'V7', 'i7', 'V7'];
  }

  return [...phrase1, ...phrase2, ...phrase3];
}

function getPhraseCandidates(
  style: ResolvedStyleType,
  isMinor: boolean,
  sectionId: MeasureBlueprint['sectionId'],
  cadenceType: MeasureBlueprint['cadenceType'],
  difficulty: DifficultyLevel
): PhraseTemplate[] {
  const isHalf = cadenceType === 'half';

  if (style === 'blues') {
    if (!isMinor) {
      if (sectionId === 'B') {
        if (difficulty === 1) {
          return [
            ['IV7', 'IV7', 'I7', 'V7'],
            ['IV7', 'I7', 'V7', 'V7']
          ];
        }
        if (difficulty === 3) {
          return [
            ['IV7', 'IV7', 'I7|VI7', 'ii7|V7'],
            ['ii7', 'V7', 'I7|VI7', 'ii7|V7']
          ];
        }
        return [
          ['IV7', 'IV7', 'I7', 'VI7'],
          ['ii7', 'V7', 'I7', 'V7']
        ];
      }

      if (difficulty === 1) {
        return isHalf
          ? [
              ['I7', 'IV7', 'I7', 'V7'],
              ['I7', 'I7', 'IV7', 'IV7']
            ]
          : [
              ['IV7', 'IV7', 'V7', 'I7'],
              ['I7', 'V7', 'IV7', 'I7'],
              ['IV7', 'V7', 'I7', 'I7']
            ];
      }

      if (difficulty === 3) {
        return isHalf
          ? [
              ['I7', 'IV7', 'I7', 'VI7'],
              ['I7', 'IV7', 'I7|VI7', 'ii7|V7'],
              ['I7', 'I7', 'IV7', 'V7']
            ]
          : [
              ['IV7', 'ii7|V7', 'I7|V7', 'I7'],
              ['ii7', 'V7', 'I7|V7', 'I7'],
              ['IV7', 'IV7', 'ii7|V7', 'I7']
            ];
      }

      return isHalf
        ? [
            ['I7', 'IV7', 'I7', 'V7'],
            ['I7', 'I7', 'IV7', 'V7'],
            ['I7', 'IV7', 'I7', 'I7']
          ]
        : [
            ['IV7', 'IV7', 'I7|V7', 'I7'],
            ['IV7', 'ii7|V7', 'I7', 'I7'],
            ['IV7', 'V7', 'I7|V7', 'I7']
          ];
    } else {
      if (sectionId === 'B') {
        return [
          ['iv7', 'iv7', 'i7', 'V7'],
          ['VI', 'V7', 'i7', 'V7']
        ];
      }
      if (difficulty === 1) {
        return isHalf
          ? [
              ['i7', 'iv7', 'i7', 'V7'],
              ['i7', 'i7', 'iv7', 'V7']
            ]
          : [
              ['iv7', 'V7', 'i7', 'i7'],
              ['VI', 'V7', 'i7', 'i7']
            ];
      }
      return isHalf
        ? [
            ['i7', 'iv7', 'i7', 'V7'],
            ['i7', 'i7', 'iv7', 'V7'],
            ['i7', 'iv7', 'i7', 'i7']
          ]
        : [
            ['iv7', 'ii7|V7', 'i7', 'i7'],
            ['VI', 'ii7|V7', 'i7', 'i7'],
            ['iv7', 'V7', 'i7|V7', 'i7']
          ];
    }
  }

  if (style === 'pop') {
    if (!isMinor) {
      if (sectionId === 'B') {
        if (difficulty === 1) {
          return isHalf
            ? [
                ['IV', 'V', 'iii', 'vi'],
                ['ii', 'IV', 'vi', 'V'],
                ['IV', 'I', 'ii', 'V']
              ]
            : [
                ['IV', 'V', 'vi', 'I'],
                ['ii', 'IV', 'V', 'I']
              ];
        }
        if (difficulty === 3) {
          return isHalf
            ? [
                ['vi7', 'V/vi', 'vi', 'Vsus4|V'],
                ['IVmaj7', 'iv', 'I6', 'V'],
                ['ii7', 'V/V', 'V', 'Vsus4|V'],
                ['I7', 'IVmaj7', 'ii7', 'V']
              ]
            : [
                ['IVmaj7', 'iv', 'V', 'I'],
                ['ii7', 'V/V', 'V', 'I']
              ];
        }
        return isHalf
          ? [
              ['IV', 'V', 'iii', 'vi'],
              ['ii7', 'IV', 'vi', 'Vsus4|V'],
              ['IV', 'I6', 'ii7', 'V'],
              ['vi', 'IV', 'V/V', 'V']
            ]
          : [
              ['IV', 'V', 'vi7', 'I'],
              ['IV', 'iv', 'V', 'I']
            ];
      }

      if (difficulty === 1) {
        return isHalf
          ? [
              ['I', 'V', 'vi', 'IV'],
              ['I', 'iii', 'IV', 'V'],
              ['vi', 'IV', 'I', 'V'],
              ['I', 'vi', 'IV', 'V']
            ]
          : [
              ['I', 'IV', 'V', 'I'],
              ['vi', 'IV', 'V', 'I'],
              ['I', 'V', 'IV', 'I'],
              ['I', 'ii', 'V', 'I']
            ];
      }

      if (difficulty === 2) {
        return isHalf
          ? [
              ['I', 'V6', 'vi', 'IV'],
              ['I', 'V', 'vi', 'IV'],
              ['I', 'I6', 'IV', 'V'],
              ['vi', 'IV', 'I', 'V'],
              ['I', 'iii', 'IV', 'Vsus4|V']
            ]
          : [
              ['I', 'V6', 'vi|IV', 'I'],
              ['vi', 'IV', 'V', 'I'],
              ['I', 'IV', 'Vsus4|V', 'I'],
              ['I', 'I6', 'IV|V', 'I']
            ];
      }

      // Level 3: slash chords, add9/maj7 color, sus4 resolutions, borrowed minor iv plagal cadence
      return isHalf
        ? [
            ['Iadd9', 'V6', 'vi7', 'IV'],
            ['Imaj7', 'V6', 'vi', 'IVmaj7'],
            ['vi7', 'IV', 'I', 'Vsus4|V'],
            ['I', 'I6', 'IV', 'V']
          ]
        : [
            ['I', 'V6', 'IV|iv', 'I'],
            ['vi7', 'IV', 'Vsus4|V', 'I'],
            ['Iadd9', 'V6', 'vi|IV', 'I'],
            ['I', 'ii7', 'Vsus4|V', 'I']
          ];
    } else {
      if (sectionId === 'B') {
        if (difficulty >= 3) {
          return [
            ['III', 'V/III', 'III', 'V'],
            ['VI', 'V/III', 'III', 'Vsus4|V'],
            ['iv7', 'V/V', 'V', 'V7']
          ];
        }
        return difficulty >= 2
          ? [
              ['III', 'V/III', 'III', 'V'],
              ['VI', 'VII', 'i', 'Vsus4|V'],
              ['iv7', 'VI', 'III', 'V']
            ]
          : [
              ['VI', 'VII', 'i', 'V'],
              ['iv', 'VI', 'III', 'V']
            ];
      }

      if (difficulty === 1) {
        return isHalf
          ? [
              ['i', 'VI', 'III', 'VII'],
              ['i', 'iv', 'VI', 'V'],
              ['i', 'VII', 'VI', 'V']
            ]
          : [
              ['i', 'VI', 'VII', 'i'],
              ['i', 'iv', 'V', 'i'],
              ['VI', 'iv', 'V', 'i']
            ];
      }

      return isHalf
        ? [
            ['i', 'VI', 'III', 'VII'],
            ['i', 'VII', 'VI', 'Vsus4|V'],
            ['i', 'i6', 'iv', 'V'],
            ['i', 'iv7', 'VI', 'V']
          ]
        : [
            ['i', 'VI', 'iv|V', 'i'],
            ['i', 'VII', 'VI|V', 'i'],
            ['VI', 'III', 'VII', 'i'],
            ['i', 'iv7', 'Vsus4|V', 'i']
          ];
    }
  }

  if (style === 'baroque') {
    if (!isMinor) {
      if (sectionId === 'B') {
        if (!isHalf) {
          return [
            ['vi', 'ii', 'V7', 'I'],
            ['IV', 'ii6', 'V7', 'I']
          ];
        }
        if (difficulty === 1) {
          return [
            ['vi', 'IV', 'ii', 'V'],
            ['IV', 'I', 'ii', 'V']
          ];
        }
        if (difficulty === 3) {
          return [
            ['V', 'V/V', 'V', 'V7'],
            ['vi', 'V/vi', 'vi', 'V'],
            ['vi', 'ii6', 'V/V', 'V'],
            ['IV', 'V/ii', 'ii6', 'V']
          ];
        }
        return [
          ['vi', 'ii6', 'V/V', 'V'],
          ['IV', 'I6', 'ii6', 'V'],
          ['vi', 'iii', 'IV|ii6', 'V']
        ];
      }

      if (difficulty === 1) {
        return isHalf
          ? [
              ['I', 'V', 'vi', 'V'],
              ['I', 'IV', 'ii', 'V'],
              ['I', 'vi', 'IV', 'V']
            ]
          : [
              ['I', 'IV', 'V', 'I'],
              ['I', 'ii', 'V', 'I'],
              ['vi', 'IV', 'V', 'I']
            ];
      }

      if (difficulty === 3) {
        return isHalf
          ? [
              ['I', 'V6', 'vi|ii6', 'V'],
              ['I', 'IV', 'V/V', 'V'],
              ['I', 'vii°6', 'I6|ii6', 'V']
            ]
          : [
              ['I', 'IV', 'ii6|V7', 'I'],
              ['vi', 'ii6', 'I64|V7', 'I'],
              ['I', 'IV', 'V/V|V7', 'I'],
              ['I6', 'IV', 'ii6|V7', 'I']
            ];
      }

      return isHalf
        ? [
            ['I', 'V6', 'vi', 'V'],
            ['I', 'IV', 'ii6', 'V'],
            ['I', 'vii°6', 'I6', 'V'],
            ['I', 'vi', 'ii6', 'V']
          ]
        : [
            ['I', 'IV', 'ii6|V7', 'I'],
            ['vi', 'ii', 'V7', 'I'],
            ['I6', 'IV', 'ii6|V7', 'I'],
            ['I', 'vi', 'ii6|V7', 'I']
          ];
    } else {
      if (sectionId === 'B') {
        if (!isHalf) {
          return [
            ['III', 'VI', 'ii°6|V7', 'i'],
            ['iv', 'i6', 'V7', 'i']
          ];
        }
        if (difficulty === 1) {
          return [
            ['III', 'VI', 'iv', 'V'],
            ['iv', 'i', 'VI', 'V']
          ];
        }
        if (difficulty === 3) {
          return [
            ['III', 'V/III', 'III', 'V'],
            ['III', 'VI', 'V/V', 'V'],
            ['VI', 'iv', 'V/V', 'V'],
            ['iv', 'V/III', 'III|ii°6', 'V']
          ];
        }
        return [
          ['III', 'V/III', 'III', 'V'],
          ['III', 'VI', 'ii°6', 'V'],
          ['iv', 'i6', 'ii°6', 'V']
        ];
      }

      if (difficulty === 1) {
        return isHalf
          ? [
              ['i', 'iv', 'i', 'V'],
              ['i', 'VI', 'iv', 'V']
            ]
          : [
              ['i', 'iv', 'V', 'i'],
              ['i', 'VI', 'V', 'i'],
              ['i', 'iv', 'V7', 'i']
            ];
      }

      if (difficulty === 3) {
        return isHalf
          ? [
              ['i', 'V6', 'i|iv', 'V'],
              ['i', 'iv', 'V/V', 'V'],
              ['i', 'vii°6', 'i6|ii°6', 'V']
            ]
          : [
              ['i', 'iv', 'ii°6|V7', 'i'],
              ['i6', 'iv', 'i64|V7', 'i'],
              ['VI', 'ii°6', 'V/V|V7', 'i']
            ];
      }

      return isHalf
        ? [
            ['i', 'V6', 'i', 'V'],
            ['i', 'iv', 'i6', 'V'],
            ['i', 'vii°6', 'i6', 'V'],
            ['i', 'VI', 'ii°6', 'V']
          ]
        : [
            ['i', 'iv', 'ii°6|V7', 'i'],
            ['VI', 'ii°6', 'V7', 'i'],
            ['i6', 'iv', 'ii°6|V7', 'i']
          ];
    }
  }

  if (style === 'chorale') {
    if (!isMinor) {
      if (sectionId === 'B') {
        if (difficulty >= 3) {
          return [
            ['vi', 'V/vi', 'vi|ii6', 'V'],
            ['IV', 'V/V', 'V', 'V7'],
            ['I', 'V/IV', 'IV|ii6', 'V']
          ];
        }
        return difficulty >= 2
          ? [
              ['vi', 'ii6', 'V/V', 'V'],
              ['IV', 'I6', 'ii6', 'V']
            ]
          : [
              ['vi', 'IV', 'ii', 'V'],
              ['IV', 'I6', 'ii', 'V']
            ];
      }
      return isHalf
        ? [
            ['I', 'IV|I6', 'ii6', 'V'],
            ['I', 'V6|vi', 'IV', 'V']
          ]
        : [
            ['I', 'IV', 'ii6|V7', 'I'],
            ['I6', 'IV|ii', 'I64|V7', 'I']
          ];
    } else {
      if (sectionId === 'B') {
        if (difficulty >= 2) {
          return [
            ['III', 'V/III', 'III|ii°6', 'V'],
            ['III', 'iv', 'V/V', 'V'],
            ['VI', 'iv', 'ii°6', 'V']
          ];
        }
        return [
          ['III', 'iv', 'ii°6', 'V'],
          ['VI', 'iv', 'i6', 'V']
        ];
      }
      return isHalf
        ? [
            ['i', 'iv|i6', 'ii°6', 'V'],
            ['i', 'V6|i', 'iv', 'V']
          ]
        : [
            ['i', 'VI|iv', 'ii°6|V7', 'i'],
            ['i6', 'iv', 'i64|V7', 'i']
          ];
    }
  }

  // Classical (alberti), Romantic Waltz (waltz), Lyrical 6/8 Barcarolle (barcarolle)
  if (!isMinor) {
    if (sectionId === 'B') {
      if (difficulty >= 3) {
        return [
          ['vi', 'V/V', 'V', 'V7'],
          ['IV', 'iv', 'I64', 'V7'],
          ['vi', 'V/vi', 'vi', 'V'],
          ['I', 'V/IV', 'IV|ii6', 'V'],
          ['ii', 'V/V', 'V', 'V7']
        ];
      }
      if (difficulty === 2) {
        return [
          ['IV', 'I6', 'V/V', 'V'],
          ['vi', 'V/vi', 'vi', 'V'],
          ['IV', 'I', 'ii6', 'V'],
          ['vi', 'ii', 'V', 'V7']
        ];
      }
      return [
        ['IV', 'I', 'ii', 'V'],
        ['vi', 'ii', 'V', 'I'],
        ['IV', 'V', 'vi', 'V']
      ];
    }
    return isHalf
      ? [
          ['I', 'IV', 'I6', 'V'],
          ['I', 'V', 'vi', 'V'],
          ['I', 'ii', 'I6', 'V'],
          ['I', 'vi', 'IV', 'V']
        ]
      : [
          ['I', 'IV', 'ii6|V7', 'I'],
          ['I', 'vi', 'ii|V7', 'I'],
          ['I', 'IV', 'I64|V7', 'I'],
          ['I', 'ii', 'V7', 'I']
        ];
  } else {
    if (sectionId === 'B') {
      if (difficulty >= 3) {
        return [
          ['III', 'V/III', 'III', 'V7'],
          ['VI', 'V/III', 'III|ii°6', 'V'],
          ['iv', 'V/V', 'V', 'V7']
        ];
      }
      if (difficulty === 2) {
        return [
          ['III', 'V/III', 'III', 'V'],
          ['III', 'VI', 'ii°6', 'V7'],
          ['iv', 'i6', 'VI', 'V']
        ];
      }
      return [
        ['III', 'VI', 'ii°6', 'V7'],
        ['iv', 'i', 'VI', 'V']
      ];
    }
    return isHalf
      ? [
          ['i', 'iv', 'i6', 'V'],
          ['i', 'VI', 'iv', 'V'],
          ['i', 'V6', 'i6', 'V']
        ]
      : [
          ['i', 'iv', 'ii°6|V7', 'i'],
          ['i', 'VI', 'ii°|V7', 'i'],
          ['i', 'iv', 'V7', 'i']
        ];
  }
}

function selectPhraseTemplate(
  style: ResolvedStyleType,
  isMinor: boolean,
  sectionId: MeasureBlueprint['sectionId'],
  cadenceType: MeasureBlueprint['cadenceType'],
  difficulty: DifficultyLevel,
  prevTemplateKey: string | null,
  prevLastChord: string | null
): PhraseTemplate {
  const candidates = getPhraseCandidates(style, isMinor, sectionId, cadenceType, difficulty);
  if (candidates.length <= 1) return candidates[0];

  const firstChordOf = (t: PhraseTemplate) => t[0].split('|')[0];
  const keyOf = (t: PhraseTemplate) => t.join(',');

  // Prefer avoiding both an identical back-to-back template AND a stagnant chord across the barline
  const bestPool = candidates.filter(
    t => keyOf(t) !== prevTemplateKey && firstChordOf(t) !== prevLastChord
  );
  if (bestPool.length > 0) return pick(bestPool);

  const noBoundaryRepeat = candidates.filter(t => firstChordOf(t) !== prevLastChord);
  if (noBoundaryRepeat.length > 0) return pick(noBoundaryRepeat);

  const noTemplateRepeat = candidates.filter(t => keyOf(t) !== prevTemplateKey);
  if (noTemplateRepeat.length > 0) return pick(noTemplateRepeat);

  return pick(candidates);
}

export function generateHarmonicProgression(
  keyKey: string,
  blueprints: MeasureBlueprint[],
  style: ResolvedStyleType,
  timeSignature: TimeSignature,
  difficulty: DifficultyLevel = 2
): HarmonicMeasure[] {
  const key = getKeyInfo(keyKey);
  const palette = buildKeyChordPalette(keyKey);
  const fallbackChord = key.isMinor ? palette.i : palette.I;
  const measureBeats = getExpectedMeasureQuarterBeats(timeSignature);

  const barSpecs: string[] = [];

  // Authentic 12-Bar and 24-Bar Blues progressions
  if (style === 'blues' && (blueprints.length === 12 || blueprints.length === 24)) {
    const numChoruses = blueprints.length / 12;
    for (let c = 0; c < numChoruses; c++) {
      const chorusSpecs = buildBluesChorusSpecs(key.isMinor, difficulty, c === numChoruses - 1);
      barSpecs.push(...chorusSpecs);
    }
  } else {
    // Build progressions 4-bar phrase by 4-bar phrase
    const totalPhrases = Math.ceil(blueprints.length / 4);
    let prevTemplateKey: string | null = null;
    let prevLastChord: string | null = null;

    for (let p = 0; p < totalPhrases; p++) {
      const phraseStartIdx = p * 4;
      const phraseEndIdx = Math.min(phraseStartIdx + 3, blueprints.length - 1);
      const startBp = blueprints[phraseStartIdx];
      const endBp = blueprints[phraseEndIdx];

      const template = selectPhraseTemplate(
        style,
        key.isMinor,
        startBp.sectionId,
        endBp.cadenceType,
        difficulty,
        prevTemplateKey,
        prevLastChord
      );

      prevTemplateKey = template.join(',');

      for (let k = 0; k < 4 && phraseStartIdx + k < blueprints.length; k++) {
        // At Level 1, keep 1 chord per measure except on Chorale for easier reading
        let spec = template[k];
        if (difficulty === 1 && spec.includes('|') && style !== 'chorale') {
          const parts = spec.split('|');
          spec = parts[parts.length - 1];
        }
        barSpecs.push(spec);
      }

      const lastSpec = barSpecs[barSpecs.length - 1];
      if (lastSpec) {
        const lastParts = lastSpec.split('|');
        prevLastChord = lastParts[lastParts.length - 1];
      }
    }
  }

  return blueprints.map((bp, idx) => {
    const spec = barSpecs[idx] || (key.isMinor ? 'i' : 'I');
    const parts = spec.split('|');

    const events: HarmonicEvent[] = [];
    if (parts.length === 2 && measureBeats >= 2.0) {
      // Split measure into two harmonic regions
      const firstHalf = timeSignature.name === '3/4' ? 2.0 : measureBeats / 2;
      const secondHalf = measureBeats - firstHalf;
      const c1 = palette[parts[0]] || fallbackChord;
      const c2 = palette[parts[1]] || fallbackChord;
      events.push(
        { chord: c1, functionName: parts[0], beatStart: 0, durationBeats: firstHalf },
        { chord: c2, functionName: parts[1], beatStart: firstHalf, durationBeats: secondHalf }
      );
    } else {
      const c = palette[parts[0]] || fallbackChord;
      events.push({ chord: c, functionName: parts[0], beatStart: 0, durationBeats: measureBeats });
    }

    return {
      measureNumber: bp.measureNumber,
      chord: events[0].chord,
      functionName: events[0].functionName,
      events,
      blueprint: bp
    };
  });
}
