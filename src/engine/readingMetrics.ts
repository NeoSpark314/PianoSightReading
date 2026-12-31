// Both offline references and generated scores use the same outer voices
// and clock. Do not compare MIDI playback speed to a player's chosen tempo.
export interface ReadingStaff {
  onsets: number[];
  line: number[];
  maxSpan: number;
}

export interface ReadingBar {
  number: number;
  ticks: number;
  upper: ReadingStaff;
  lower: ReadingStaff;
}

export function readingMetrics(bars: ReadingBar[], ppq: number) {
  const rhythms = new Map<string, number>();
  return bars.map((bar, i) => {
    const prior = bars[i - 1];
    const adjacent = prior && prior.number + 1 === bar.number;
    const { upper, lower } = bar;
    const high = new Set(upper.onsets), low = new Set(lower.onsets);
    const times = [...new Set([...high, ...low])].sort((a, b) => a - b);
    let switches = 0, last = 0;
    for (const [j, t] of times.entries()) {
      const side = Number(high.has(t)) - Number(low.has(t));
      if (side * last < 0 && t - times[j - 1] <= ppq / 2) switches++;
      last = side;
    }
    let reach = 0;
    for (const hand of ['upper', 'lower'] as const) {
      const { line, onsets } = bar[hand];
      const prev = adjacent ? prior[hand] : undefined;
      const end = prev ? prev.line.length - 1 : -1;
      for (let j = 0; j < line.length; j++) {
        if (!j && end < 0) continue;
        const time = j ? onsets[j - 1] : prev!.onsets[end] - prior.ticks;
        const pitch = j ? line[j - 1] : prev!.line[end];
        if (onsets[j] - time <= ppq) reach = Math.max(reach, Math.abs(line[j] - pitch));
      }
    }
    // Measure rhythmic recall independently of key or transposition.
    const key = bar.ticks + ':' + upper.onsets.join(',');
    const eligible = upper.onsets.length >= 2;
    const familiar = eligible && bar.number - (rhythms.get(key) ?? -Infinity) <= 8;
    if (eligible) rhythms.set(key, bar.number);
    let leaps = 0, steps = 0;
    for (let j = 1; j < upper.line.length; j++) {
      if (upper.onsets[j] - upper.onsets[j - 1] > ppq) continue;
      if (Math.abs(upper.line[j] - upper.line[j - 1]) >= 7) leaps++;
      steps++;
    }
    const beats = bar.ticks / ppq;
    return {
      number: bar.number, density: times.length / beats, switches: switches / beats, switchCount: switches,
      reach, span: Math.max(upper.maxSpan, lower.maxSpan),
      eligible, familiar, leaps, steps
    };
  });
}

export function musicalMetrics(rows: ReturnType<typeof readingMetrics>) {
  let eligible = 0, familiar = 0, steps = 0, leaps = 0;
  for (const row of rows) {
    if (row.eligible) eligible++;
    if (row.familiar) familiar++;
    steps += row.steps;
    leaps += row.leaps;
  }
  return { recall: eligible >= 4 ? familiar / eligible : null,
    leaps: steps >= 8 ? leaps / steps : null };
}
