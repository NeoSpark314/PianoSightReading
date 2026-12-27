import { build } from 'esbuild';

// Bundle only the browser engine. Exclude compilation and rendering from timings.
const bundle = await build({
  stdin: { resolveDir: process.cwd(), contents: `
    export { generateSightReadingPiece } from './src/engine/generator';
    export { ALL_KEYS } from './src/engine/pitchUtils';
    export { ALL_STYLES } from './src/engine/styles';
  ` },
  bundle: true, minify: true, write: false, format: 'esm'
});
const bytes = Buffer.from(bundle.outputFiles[0].contents);
const { generateSightReadingPiece, ALL_KEYS, ALL_STYLES } =
  await import('data:text/javascript;base64,' + bytes.toString('base64'));

let seed = 891;
Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
const lengths = ['short', 'standard', 'extended'];
const timings = Object.fromEntries(lengths.map(length => [length, []]));
for (const keyCenter of ['warmup', ...ALL_KEYS]) {
  for (const style of ALL_STYLES) for (const difficulty of [1, 2, 3]) for (const length of lengths) {
    const start = performance.now();
    generateSightReadingPiece({ style, difficulty, length, keyCenter: keyCenter === 'warmup' ? 'C' : keyCenter });
    if (keyCenter !== 'warmup') timings[length].push(performance.now() - start);
  }
}
console.log('Minified engine bytes:', bytes.length);
for (const [length, times] of Object.entries(timings)) {
  times.sort((a, b) => a - b);
  const ms = p => times[Math.floor(times.length * p)].toFixed(3);
  console.log(length, times.length, 'scores, median', ms(.5), 'ms, p95', ms(.95), 'ms');
}
