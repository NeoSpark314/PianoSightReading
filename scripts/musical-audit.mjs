import { build } from 'esbuild';
import { auditLength } from './auditLengths.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const references = JSON.parse(readFileSync('references/structure.json')).works;
// Expose the exact harmonic plan of the selected take in the offline bundle only.
const bundle = await build({ stdin: { resolveDir: process.cwd(), contents: `
  export { generateSightReadingPiece } from './src/engine/generator';
  export { lengthChoices } from './src/engine/lengths';
  export { KEYS_BY_DIFFICULTY } from './src/engine/pitchUtils';
  export { ALL_STYLES } from './src/engine/styles';
` }, plugins: [{ name: 'inspect-plan', setup(build) {
  build.onLoad({ filter: /[/\\]generator\.ts$/ }, ({ path }) => {
    const source = readFileSync(path, 'utf8');
    const contents = source.replace(/return\s*\{\s*piece,\s*musicXml\s*\}/, 'return { piece, musicXml, harmonicProgression }');
    assert.notEqual(contents, source, 'Review generator return shape');
    return { contents, loader: 'ts' };
  });
} }], bundle: true, write: false, format: 'esm' });
const engine = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));

function staff(notes, upper) {
  let tick = 0;
  const line = [], onsets = [];
  for (const n of notes) {
    if (!n.isRest && n.tie !== 'stop' && n.tie !== 'continue') {
      line.push((upper ? n.pitch : n.pitches?.[0] ?? n.pitch).midi);
      onsets.push(tick);
    }
    tick += Math.round(n.durationInQuarterNotes * 96);
  }
  return { line, onsets, ticks: tick };
}

const mean = xs => xs.length ? xs.reduce((a,b) => a+b, 0) / xs.length : null;
const rate = (xs, fn) => mean(xs.map(x => Number(fn(x))));
const changes = xs => xs.slice(1).map((x,i) => x - xs[i]);

function inspect(score, ppq) {
  const bars = score.filter(b => b.complete !== false).slice(0,7);
  // Fixed horizon so long works do not have more opportunities for a return.
  assert.equal(bars.length, 7);
  const upper = bars.flatMap((b,i) => b.upper.line.map((pitch,j) =>
    ({ pitch, bar: i, time: Math.round((b.start + b.upper.onsets[j]) * 96 / ppq) })));
  const cells = [];
  for (let i = 0; i + 3 < upper.length; i++) {
    const notes = upper.slice(i,i+4);
    const gaps = changes(notes.map(n => n.time));
    const steps = changes(notes.map(n => n.pitch));
    if (gaps.some(g => g <= 0 || g > 192) || steps.every(s => !s)) continue;
    const shape = steps.map(Math.sign).join(',') + '/' + gaps.join(',');
    const exact = steps.join(',') + '/' + gaps.join(',');
    const prior = cells.filter(c => c.i + 4 <= i && c.bar < notes[0].bar);
    cells.push({ i, bar: notes[0].bar, shape, exact,
      returns: prior.some(c => c.shape === shape), strict: prior.some(c => c.exact === exact) });
  }
  const bass = bars.map(b => b.lower.onsets[0] === 0 ? b.lower.line[0] : null);
  const moves = bass.flatMap((p,i) => p == null || bass[i-1] == null ? [] : [Math.abs(p - bass[i-1])]);
  const intervals = changes(upper.map(n => n.pitch)).map(Math.abs);
  const opening = cells[0];
  // Compare written endings without inferring the key from the last pitch.
  const active = score.filter(b => b.upper.line.length || b.lower.line.length);
  const [before, end] = active.slice(-2);
  const bassGap = before.lower.onsets[0] === 0 && end.lower.onsets[0] === 0
    ? Math.abs(end.lower.line[0] - before.lower.line[0]) % 12 : null;
  const closing = active.flatMap(b => b.upper.line).slice(-2);
  const gap = Math.abs(closing[1]-closing[0]);
  return {
    fifthClose: bassGap == null ? null : [5,7].includes(bassGap),
    stillClose: bassGap == null ? null : bassGap === 0,
    stepClose: closing.length === 2 ? [1,2].includes(gap) : null,
    repeatClose: closing.length === 2 ? gap === 0 : null,
    hook: opening && cells.some(c => c.i >= opening.i + 4 && c.bar > opening.bar && c.shape === opening.shape),
    shape: rate(cells, c => c.returns), exact: rate(cells, c => c.strict),
    step: rate(intervals, d => d === 1 || d === 2), repeat: rate(intervals, d => !d),
    bassStep: rate(moves, d => d === 1 || d === 2), bassHold: rate(moves, d => !d),
    bassFifth: rate(moves, d => [5,7].includes(d % 12))
  };
}

function generate(style, difficulty, keyCenter, length, seed) {
  let state = seed;
  const random = Math.random;
  Math.random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  try {
    return engine.generateSightReadingPiece({ style, difficulty, keyCenter, length });
  } finally { Math.random = random; }
}
function excerpt(bars, ppq, plan) {
  const names = 'C C# D Eb E F F# G G# A Bb B'.split(' ');
  const line = s => s.line.map((n,j) =>
    names[n%12] + (Math.floor(n/12)-1) + '@' + +(s.onsets[j]/ppq).toFixed(3)).join(' ');
  return bars.map((b,i) => [b.number, plan?.[i].events.map(e => e.functionName).join(' + '),
    line(b.upper), line(b.lower)].join('  ')).join('\n');
}
const sample = [];
for (const level of [1,2,3]) {
  for (const w of references.filter(w => w.level === level)) {
    sample.push({ level, style: 'reference', ...inspect(w.measures, w.ppq) });
    if (process.argv.includes(w.id)) console.log(w.id, excerpt(w.measures.slice(0,9),w.ppq));
  }
  for (const style of engine.ALL_STYLES) {
    let count = 0;
    for (let trial = 0; trial < 6; trial++) for (const key of engine.KEYS_BY_DIFFICULTY[level]) {
      for (const preset of ['short','standard','extended']) {
        const length = auditLength(engine, style, preset, trial);
        const seed = 891 + count++ * 7727;
        const {piece, harmonicProgression: plan} = generate(style, level, key, length, seed);
        let start = 0;
        const bars = piece.measures.filter(m => !m.isPickup).map(m => {
          const upper = staff(m.trebleNotes,true), lower = staff(m.bassNotes,false);
          const bar = { number:m.measureNumber, start, upper, lower };
          start += upper.ticks;
          return bar;
        });
        assert.equal(plan.length, bars.length);
        const chords = plan.map(p => p.events.map(e => e.functionName).join('|'));
        const final = plan.flatMap(p => p.events).slice(-2).map(e => e.functionName).join(' → ');
        const inversions = plan.flatMap((p,i) => {
          const c = p.events[0].chord, l = bars[i].lower;
          return c.bassPitch && l.onsets[0] === 0 ? [l.line[0]%12 === c.bassPitch.midi%12] : [];
        });
        const id = [level,style,seed].join('-');
        if (process.argv.includes(id)) console.log(id, key, length, '\n' + excerpt(bars,96,plan));
        sample.push({level, style, final, inversions, opening: chords.slice(0,4).join(' '),
          ...inspect(bars,96) });
      }
    }
  }
}

const pct = n => n == null ? '—' : (n*100).toFixed(1)+'%';
const groups = [];
for (const level of [1,2,3]) {
  const scores = sample.filter(s => s.level === level);
  for (const style of ['reference','generated', ...engine.ALL_STYLES]) {
    const rows = scores.filter(s => style === 'generated' ? s.style !== 'reference' : s.style === style);
    groups.push({ level, style, rows });
  }
}
const metrics = ['hook','shape','exact','step','repeat','bassStep','bassHold','bassFifth'];
const report = ['# Musical audit data', '', 'Run `npm run audit:music` to refresh. See the [musical review](musical-review.md) for definitions and interpretation.', '',
  '| Level | Source | Scores | Opening return | Contour returns | Exact returns | Steps | Repeated pitch | Bass steps | Same bass | Bass 4th/5th |',
  '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |'];
for (const {level,style,rows} of groups) {
  report.push('| '+[level,style,rows.length,...metrics.map(k => pct(mean(rows.map(r => r[k]).filter(x => x != null))))].join(' | ')+' |');
}
report.push('', '## Written endings', '',
  '| Level | Source | Bass pairs | Bass 4th/5th | Same bass class | Upper step | Upper repeat |',
  '| --- | --- | ---: | ---: | ---: | ---: | ---: |');
for (const {level,style,rows} of groups) {
  const values = ['fifthClose','stillClose','stepClose','repeatClose'].map(k => rows.map(r => r[k]).filter(x => x != null));
  report.push('| '+[level,style,values[0].length,...values.map(xs => pct(mean(xs)))].join(' | ')+' |');
}
report.push('', '## Planned harmony and realized bass', '',
  '| Level | Style | Distinct openings | Most frequent opening | Share | Most frequent final pair | Share | Inversions played as planned |',
  '| --- | --- | ---: | --- | ---: | --- | ---: | ---: |');
for (const level of [1,2,3]) for (const style of engine.ALL_STYLES) {
  const rows = sample.filter(s => s.level === level && s.style === style);
  function counts(k) {
    const map = new Map();
    for (const row of rows) map.set(row[k], (map.get(row[k]) ?? 0)+1);
    return [...map.entries()].sort((a,b) => b[1]-a[1]);
  }
  const openings = counts('opening'), [[first,n]] = openings, [[last,m]] = counts('final');
  const bass = rows.flatMap(r => r.inversions);
  report.push('| '+[level,style,openings.length,first.replaceAll('|',' + '),pct(n/rows.length),last,pct(m/rows.length),
    bass.length ? bass.filter(Boolean).length+'/'+bass.length : '—'].join(' | ')+' |');
}
writeFileSync('references/musical-data.md',report.join('\n')+'\n');
