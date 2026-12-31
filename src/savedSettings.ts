import { ALL_KEYS } from './engine/pitchUtils';
import { ALL_STYLES } from './engine/styles';
import type { GenerationConfig, LengthPreset } from './engine/types';

const LEVELS = [1, 2, 3] as const;

// Earlier versions saved a number of bars.
function readLength(raw: unknown): LengthPreset {
  if (raw === 'short' || raw === 8) return 'short';
  if (raw === 'extended' || (typeof raw === 'number' && raw >= 24)) return 'extended';
  return 'standard';
}

/** Replaces any saved choice that this version does not offer with its default. */
export function readSettings(saved: string | null): GenerationConfig {
  let raw: Record<string, unknown> = {};
  try {
    raw = JSON.parse(saved ?? '{}') ?? {};
  } catch {
    // Start from the defaults if the saved text is damaged.
  }
  return {
    style: ALL_STYLES.find(style => style === raw.style) ?? 'random',
    keyCenter: ALL_KEYS.find(key => key === raw.keyCenter) ?? 'random',
    length: readLength(raw.length),
    difficulty: LEVELS.find(level => level === raw.difficulty) ?? 2
  };
}
