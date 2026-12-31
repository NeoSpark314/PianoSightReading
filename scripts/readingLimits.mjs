import { build } from 'esbuild';

// Bundle the same metric functions used in the browser, without loading
// generated limits or requiring an existing reference report.
const bundle = await build({ entryPoints: ['src/engine/readingMetrics.ts'],
  bundle: true, write: false, format: 'esm' });
const { readingMetrics, musicalMetrics } =
  await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));

function percentile(samples, fraction) {
  const target = fraction * samples.reduce((sum, s) => sum + s.weight, 0);
  let cumulative = 0;
  for (const { value, weight } of samples.sort((a, b) => a.value - b.value)) {
    cumulative += weight;
    if (cumulative >= target - 1e-10) return +value.toFixed(4);
  }
  throw Error('Missing reading observations');
}

export function readingLimits(works) {
  const result = {};
  for (const level of [1, 2, 3]) {
    const scores = works.filter(w => w.level === level).map(w =>
      readingMetrics(w.measures.filter(b => b.complete), w.ppq));
    const limits = { works: scores.length };
    // Each work contributes one vote, spread across its complete bars.
    for (const key of ['density', 'switches', 'reach', 'span']) {
      const samples = scores.flatMap(rows => rows.map(row =>
        ({ value: row[key], weight: 1 / rows.length })));
      limits[key] = percentile(samples, key === 'span' ? 0.95 : 0.9);
    }
    const musical = scores.map(musicalMetrics);
    for (const key of ['recall', 'leaps']) {
      limits[key] = percentile(musical.filter(m => m[key] !== null)
        .map(m => ({ value: m[key], weight: 1 })), key === 'recall' ? 0.1 : 0.9);
    }
    result[level] = limits;
  }
  return result;
}
