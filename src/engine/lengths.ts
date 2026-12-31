import type { LengthOption, LengthPreset, ResolvedBarCount, ResolvedStyleType, StyleType } from './types';

// Each entry represents a complete form. Favor the familiar study lengths.
const studies = {
  short: [8, 8, 12],
  standard: [12, 16, 16, 16, 20],
  extended: [24, 28, 32, 32, 36]
} as const;
const blues = {
  short: studies.short,
  standard: [12, 12, 12, 16],
  extended: [24, 24, 36]
} as const;

export function lengthChoices(preset: LengthPreset, style: StyleType): readonly ResolvedBarCount[] {
  return (style === 'blues' ? blues : studies)[preset];
}

export function resolveBarCount(length: LengthOption, style: ResolvedStyleType): ResolvedBarCount {
  if (typeof length === 'number') return length;
  const choices = lengthChoices(length === 'random' ? 'standard' : length, style);
  return choices[Math.floor(Math.random() * choices.length)];
}
