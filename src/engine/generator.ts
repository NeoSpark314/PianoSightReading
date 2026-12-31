import {
  DifficultyLevel,
  GenerationConfig,
  HarmonicMeasure,
  LengthOption,
  MeasureData,
  MusicPiece,
  NoteData,
  NotePitch,
  PageRange,
  ResolvedBarCount,
  ResolvedKeyCenter,
  ResolvedStyleType,
  TimeSignature
} from './types';
import {
  getClosestChordTone,
  getKeyInfo,
  getScaleDegreePitch,
  KEYS_BY_DIFFICULTY,
  stepScaleForEvent
} from './pitchUtils';
import { planMusicalForm } from './formPlanner';
import { choosePlayableTake } from './playability';
import { shapePhrases } from './styles/phraseTexture';
import { developThemes } from './styles/themes';
import { melodyCost } from './melody';
import { assessQuality } from './quality';
import { generateHarmonicProgression } from './harmonics';
import { ALL_STYLES, getStyleRealizer } from './styles';
import { applyExpressiveMarkers } from './expressive';
import { compileMusicXml } from './musicXmlCompiler';
import {
  assertMeasureDuration,
  getExpectedMeasureQuarterBeats,
  makeNote,
  makeRest,
  makeSustainedDuration
} from './durationUtils';

export interface GeneratedResult {
  piece: MusicPiece;
  musicXml: string;
}

export function resolveBarCount(
  length: LengthOption,
  style: ResolvedStyleType
): ResolvedBarCount {
  if (length === 'short') return 8;
  if (length === 'standard' || length === 'random') {
    return style === 'blues' ? 12 : 16;
  }
  if (length === 'extended') {
    return style === 'blues' ? 24 : 32;
  }
  if (length === 12 || length === 24) {
    return style === 'blues' ? length : length === 12 ? 16 : 32;
  }
  return length;
}

function getPitchesOfNote(note: NoteData): NotePitch[] {
  if (note.isRest) return [];
  if (note.pitches && note.pitches.length > 0) return note.pitches;
  if (note.pitch) return [note.pitch];
  return [];
}

function buildPickupAndShortenFinal(
  rawMeasures: MeasureData[],
  harmonicProgression: HarmonicMeasure[],
  timeSignature: TimeSignature,
  keyKey: string,
  pickupQB: number,
  difficulty: DifficultyLevel
): { measures: MeasureData[]; hasPickup: boolean } {
  if (pickupQB <= 0 || rawMeasures.length < 2) {
    return { measures: rawMeasures, hasPickup: false };
  }

  // Only create a pickup when Measure 1 begins on a sounding RH note (not a rest!)
  const firstRhNote = rawMeasures[0].trebleNotes[0];
  if (!firstRhNote || firstRhNote.isRest) {
    return { measures: rawMeasures, hasPickup: false };
  }
  const firstRhPitches = getPitchesOfNote(firstRhNote);
  if (firstRhPitches.length === 0) {
    return { measures: rawMeasures, hasPickup: false };
  }
  const targetPitch = firstRhPitches[firstRhPitches.length - 1];
  const minPickupMidi = Math.max(58, targetPitch.midi - 7);
  const maxPickupMidi = Math.min(82, targetPitch.midi + 2);
  const ev1 = harmonicProgression[0].events[0];

  // Choose an idiomatic upbeat leading smoothly into Measure 1's opening note
  let pickupTreble: NoteData[];
  let pickupBass: NoteData[];

  const domPitchBase = getScaleDegreePitch(keyKey, 5, 4, 'natural');
  const domApproach = getClosestChordTone(
    targetPitch.midi - 4,
    [domPitchBase],
    minPickupMidi,
    maxPickupMidi
  );
  const stepBelow = stepScaleForEvent(targetPitch, -1, keyKey, ev1, minPickupMidi, maxPickupMidi);

  if (Math.abs(pickupQB - 0.5) < 1e-6) {
    const upbeatPitch = Math.random() < 0.55 ? domApproach : stepBelow;
    pickupTreble = [makeNote(upbeatPitch, 'eighth')];
    pickupBass = [makeRest('eighth')];
  } else {
    // 1.0 quarter beat pickup: single quarter or two-eighth scalar lead-in
    if (difficulty >= 2 && Math.random() < 0.45) {
      const p2 = stepBelow;
      const p1 = stepScaleForEvent(p2, -1, keyKey, ev1, minPickupMidi, maxPickupMidi);
      pickupTreble = [makeNote(p1, 'eighth'), makeNote(p2, 'eighth')];
    } else {
      const upbeatPitch = Math.random() < 0.6 ? domApproach : stepBelow;
      pickupTreble = [makeNote(upbeatPitch, 'quarter')];
    }
    pickupBass = [makeRest('quarter')];
  }

  const pickupMeasure: MeasureData = {
    measureNumber: 0,
    isPickup: true,
    expectedQuarterBeats: pickupQB,
    trebleNotes: pickupTreble,
    bassNotes: pickupBass,
    timeSignature
  };

  // Clone measures, clear timeSignature from bar 1, and shorten final bar by pickupQB
  const updatedMeasures = rawMeasures.map((m, idx) =>
    idx === 0 ? { ...m, timeSignature: undefined } : { ...m }
  );

  const fullQB = getExpectedMeasureQuarterBeats(timeSignature);
  const finalTargetQB = fullQB - pickupQB;
  const lastIdx = updatedMeasures.length - 1;
  const lastBar = updatedMeasures[lastIdx];

  const lastRhSounding = [...lastBar.trebleNotes].reverse().find(n => !n.isRest);
  const lastLhSounding = [...lastBar.bassNotes].reverse().find(n => !n.isRest);
  const finalRhPitches = lastRhSounding ? getPitchesOfNote(lastRhSounding) : [targetPitch];
  const finalLhPitches = lastLhSounding ? getPitchesOfNote(lastLhSounding) : [];

  // Preserve beat-1 appoggiatura quarter if present and >= 2.0 beats remain
  let shortenedTreble: NoteData[];
  if (
    finalTargetQB >= 2.0 &&
    lastBar.trebleNotes.length === 2 &&
    !lastBar.trebleNotes[0].isRest &&
    lastBar.trebleNotes[0].duration === 'quarter'
  ) {
    shortenedTreble = [
      lastBar.trebleNotes[0],
      ...makeSustainedDuration(finalRhPitches, finalTargetQB - 1.0)
    ];
  } else {
    shortenedTreble = makeSustainedDuration(finalRhPitches, finalTargetQB);
  }

  // Preserve 2-part final bass (e.g. waltz quarter bass + half chord -> quarter + quarter) when appropriate
  let shortenedBass: NoteData[];
  if (
    finalTargetQB >= 2.0 &&
    lastBar.bassNotes.length === 2 &&
    !lastBar.bassNotes[0].isRest &&
    lastBar.bassNotes[0].duration === 'quarter' &&
    finalLhPitches.length > 0
  ) {
    shortenedBass = [
      lastBar.bassNotes[0],
      ...makeSustainedDuration(finalLhPitches, finalTargetQB - 1.0)
    ];
  } else if (finalLhPitches.length > 0) {
    shortenedBass = makeSustainedDuration(finalLhPitches, finalTargetQB);
  } else {
    shortenedBass = [makeRest('half')];
  }

  updatedMeasures[lastIdx] = {
    ...lastBar,
    trebleNotes: shortenedTreble,
    bassNotes: shortenedBass,
    expectedQuarterBeats: finalTargetQB
  };

  return {
    measures: [pickupMeasure, ...updatedMeasures],
    hasPickup: true
  };
}

function computePageRanges(
  measures: MeasureData[],
  barCount: ResolvedBarCount,
  hasPickup: boolean
): PageRange[] {
  const total = measures.length;
  if (barCount <= 16) {
    return [{ startIdx: 0, endIdx: total - 1 }];
  }
  // 24-bar Blues -> 2 pages of 12 bars; 32-bar Study -> 2 pages of 16 bars
  const firstPageFullBars = barCount === 24 ? 12 : 16;
  const page1EndIdx = firstPageFullBars - 1 + (hasPickup ? 1 : 0);
  if (page1EndIdx >= total - 1) {
    return [{ startIdx: 0, endIdx: total - 1 }];
  }
  return [
    { startIdx: 0, endIdx: page1EndIdx },
    { startIdx: page1EndIdx + 1, endIdx: total - 1 }
  ];
}

export function generateSightReadingPiece(config: GenerationConfig): GeneratedResult {
  const difficulty: DifficultyLevel = config.difficulty || 2;

  // Resolve style
  const style: ResolvedStyleType =
    config.style === 'random'
      ? ALL_STYLES[Math.floor(Math.random() * ALL_STYLES.length)]
      : config.style;

  const styleRealizer = getStyleRealizer(style);

  // Resolve key center (scaled by difficulty when random)
  const keyKey: ResolvedKeyCenter =
    config.keyCenter === 'random'
      ? KEYS_BY_DIFFICULTY[difficulty][
          Math.floor(Math.random() * KEYS_BY_DIFFICULTY[difficulty].length)
        ]
      : config.keyCenter;

  // Resolve bar count decoupled from difficulty (16 bars standard, 12 for Blues)
  const barCount = resolveBarCount(config.length, style);

  const keyInfo = getKeyInfo(keyKey);
  const timeSignature: TimeSignature = styleRealizer.chooseTimeSignature
    ? styleRealizer.chooseTimeSignature(difficulty)
    : styleRealizer.timeSignature;

  // Stage 1: Form & Phrase Blueprint (including optional LH-melody B section at L2-3)
  const { formName, blueprints } = planMusicalForm(barCount, style, difficulty);

  // Stage 2: Style-Aware Harmony, Cadences & B-Section Tonicizations
  const harmonicProgression = generateHarmonicProgression(
    keyKey,
    blueprints,
    style,
    timeSignature,
    difficulty
  );

  // Stage 3 & 4: Motif & Coupled Style Realization
  const tempo = config.tempo || styleRealizer.tempoByDifficulty[difficulty];
  const quarterBpm = timeSignature.name === '6/8' ? tempo * 1.5 : tempo;
  const { measures: structuredMeasures, hasPickup } = choosePlayableTake(() => {
    const realized = styleRealizer.realizePiece(harmonicProgression, timeSignature, keyKey, difficulty);
    const themed = developThemes(realized, harmonicProgression, keyKey, style, difficulty);
    const raw = shapePhrases(themed, harmonicProgression, style, timeSignature, difficulty);
    const pickup = styleRealizer.getPickupQuarterBeats?.(timeSignature, difficulty) ?? 0;
    return buildPickupAndShortenFinal(raw, harmonicProgression, timeSignature, keyKey, pickup, difficulty);
  }, difficulty, quarterBpm, style === 'baroque' || style === 'chorale'
    ? undefined : bars => melodyCost(bars, blueprints, style),
  bars => assessQuality(bars, difficulty).penalty);

  // Validate rhythmic integrity of every generated measure (including pickup & shortened final bar)
  for (let i = 0; i < structuredMeasures.length; i++) {
    const m = structuredMeasures[i];
    assertMeasureDuration(
      m.bassNotes,
      timeSignature,
      `measure ${m.measureNumber} bass (${style}, ${timeSignature.name}, L${difficulty})`,
      m.expectedQuarterBeats
    );
    assertMeasureDuration(
      m.trebleNotes,
      timeSignature,
      `measure ${m.measureNumber} treble (${style}, ${timeSignature.name}, L${difficulty})`,
      m.expectedQuarterBeats
    );
  }

  // Compute realistic page boundaries (1 page <= 16 bars, 2 pages for 24/32 bars)
  const pageRanges = computePageRanges(structuredMeasures, barCount, hasPickup);

  // Stage 5: Expressive Markers, Dynamics, Slurs & Pedaling (strictly page-boundary safe!)
  const expressiveMeasures = applyExpressiveMarkers(
    structuredMeasures,
    styleRealizer,
    blueprints,
    difficulty,
    pageRanges
  );

  const titlePrefix = styleRealizer.getTitlePrefix
    ? styleRealizer.getTitlePrefix(timeSignature, barCount)
    : styleRealizer.titlePrefix;
  const title = config.title || `${titlePrefix} in ${keyInfo.name}`;

  const piece: MusicPiece = {
    title,
    composer: `${formName} · Level ${difficulty}`,
    style,
    difficulty,
    formName,
    pedagogicalTags: styleRealizer.pedagogicalTags,
    keyName: keyInfo.name,
    keyFifths: keyInfo.fifths,
    isMinor: keyInfo.isMinor,
    timeSignature,
    tempo,
    tempoText: styleRealizer.tempoText,
    measures: expressiveMeasures,
    pageRanges,
    hasPickup
  };

  // Stage 6: MusicXML Compilation
  const musicXml = compileMusicXml(piece);

  return {
    piece,
    musicXml
  };
}
