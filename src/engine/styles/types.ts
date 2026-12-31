import {
  DifficultyLevel,
  HarmonicMeasure,
  MeasureData,
  ResolvedStyleType,
  TimeSignature
} from '../types';

export interface StyleRealizer {
  id: ResolvedStyleType;
  displayName: string;
  titlePrefix: string;
  tempoText: string;
  tempoByDifficulty: Record<DifficultyLevel, number>;
  timeSignature: TimeSignature;
  /** Optional idiomatic meter chooser (e.g. 4/4, 3/4, 2/4 for Classical; 4/4, 3/4 for Baroque/Chorale). */
  chooseTimeSignature?: (difficulty: DifficultyLevel) => TimeSignature;
  /** Optional style-specific title generator based on chosen time signature/form. */
  getTitlePrefix?: (timeSignature: TimeSignature, barCount: number) => string;
  /** Optional pickup duration (in quarter beats) when anacrusis is active for this style/meter. */
  getPickupQuarterBeats?: (timeSignature: TimeSignature, difficulty: DifficultyLevel) => number;
  pedagogicalTags: string[];
  realizePiece(
    harmonicMeasures: HarmonicMeasure[],
    timeSignature: TimeSignature,
    keyKey: string,
    difficulty: DifficultyLevel
  ): MeasureData[];
}
