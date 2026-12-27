import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { parseMidi } from 'midi-file';

const root = new URL('../references/', import.meta.url);
const catalog = JSON.parse(readFileSync(new URL('catalog.json', root)));

// Keep one outer pitch at each attack. MIDI tracks are staff proxies and
// may include inner voices. Avoid assuming that tick zero is a downbeat.
function attacks(track, outer) {
  let tick = 0;
  const result = [];
  for (const event of track) {
    tick += event.deltaTime;
    if (event.type !== 'noteOn' || !event.velocity) continue;
    const last = result.at(-1);
    if (last?.tick === tick) last.pitch = outer(last.pitch, event.noteNumber);
    else result.push({ tick, pitch: event.noteNumber });
  }
  return result;
}

function extract(notes, ppq) {
  const cells = new Map();
  for (let i = 0; i + 3 < notes.length; i++) {
    const intervals = [], gaps = [];
    for (let j = i; j < i + 3; j++) {
      intervals.push(notes[j + 1].pitch - notes[j].pitch);
      gaps.push(Math.round(12 * (notes[j + 1].tick - notes[j].tick) / ppq));
    }
    if (gaps.some(g => g < 1 || g > 24)) continue;
    const key = intervals.join(',') + '/' + gaps.join(',');
    const cell = cells.get(key) ?? { intervals, gaps, count: 0, firstTick: notes[i].tick };
    cell.count++;
    cells.set(key, cell);
  }
  const repeated = [...cells.values()].filter(c => c.count > 1).sort((a, b) => b.count - a.count);
  return { attacks: notes.length, distinct: cells.size, repeated };
}

const works = catalog.works.map(work => {
  const file = work.files.find(f => f.format === 'midi');
  const bytes = readFileSync(new URL(work.id + '/' + file.name, root));
  if (createHash('sha256').update(bytes).digest('hex') !== file.sha256) throw Error(work.id + ': MIDI changed');
  const { header, tracks } = parseMidi(bytes);
  const ppq = header.ticksPerBeat;
  const parts = tracks.filter(t => t.some(e => e.type === 'noteOn' && e.velocity));
  if (!ppq || parts.length !== 2) throw Error(work.id + ': review timing or staff assignment');
  return {
    id: work.id, sha256: file.sha256, ppq,
    upper: extract(attacks(parts[0], Math.max), ppq),
    lower: extract(attacks(parts[1], Math.min), ppq)
  };
});

const output = new URL('analysis.json', root);
const report = { schemaVersion: 1, unitsPerQuarter: 12, works };
if (process.argv.includes('--check')) {
  const saved = JSON.parse(readFileSync(output));
  if (JSON.stringify(saved) !== JSON.stringify(report)) throw Error('Stale analysis. Run npm run analyze.');
} else {
  writeFileSync(output, JSON.stringify(report, null, 2)
    .replace(/\[\s*(-?\d+),\s*(-?\d+),\s*(-?\d+)\s*\]/g, '[$1, $2, $3]') + '\n');
}
for (const part of ['upper', 'lower']) {
  const total = works.reduce((n, w) => n + w[part].repeated.length, 0);
  console.log(works.length, 'works,', total, 'recurring four-attack patterns across', part, 'parts');
}
