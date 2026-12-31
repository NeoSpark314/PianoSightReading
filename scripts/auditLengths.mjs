// The first random draw from adjacent audit seeds is correlated. Cycle
// through every form per key, keeping the original study in trial zero.
export function auditLength(engine, style, preset, trial) {
  const choices = engine.lengthChoices(preset, style);
  const original = preset === 'short' ? 8 : preset === 'standard'
    ? (style === 'blues' ? 12 : 16) : (style === 'blues' ? 24 : 32);
  return choices[(choices.indexOf(original) + trial) % choices.length];
}
