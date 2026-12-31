import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyzeGrid, analyzeStructure } from '../scripts/structure.mjs';
import { readMusicXml } from '../scripts/musicxml.mjs';
import { build } from 'esbuild';

const load = name => JSON.parse(readFileSync(new URL('../references/' + name, import.meta.url))).works;
const works = load('structure.json');

test('all levels include both sources and have a practice focus', () => {
  const catalog = load('catalog.json');
  assert.equal(new Set(catalog.map(w => w.id)).size, catalog.length);
  assert.deepEqual(works.map(w => w.level), catalog.map(w => w.level));
  assert.ok(catalog.every(w => [1, 2, 3].includes(w.level) && w.focus && w.edition.license));
  for (const level of [1, 2, 3]) {
    for (const format of ['midi', 'mxl']) assert.ok(works.some(w => w.level === level && w.format === format));
  }
  const elise = works.find(w => w.id === 'beethoven-woo59');
  assert.equal(elise.measures[0].writtenNumber, '0');
  assert.equal(elise.measures[0].ticks, elise.ppq / 2);
  assert.equal(elise.measures[1].ticks, elise.ppq * 1.5);
});

test('MusicXML preserves written bars, voices, ties, chords and changes of divisions', async () => {
  const xml = Buffer.from(`<score-partwise><part id="P1"><measure number="0">
    <attributes><divisions>2</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
    <note><grace/><pitch><step>D</step><octave>4</octave></pitch></note>
    <note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><tie type="start"/></note>
    <note><chord/><pitch><step>E</step><alter>-1</alter><octave>4</octave></pitch><duration>1</duration></note>
    </measure><measure number="1">
    <attributes><divisions>3</divisions><time><beats>2</beats><beat-type>4</beat-type></time></attributes>
    <note><pitch><step>C</step><octave>4</octave></pitch><duration>3</duration><tie type="stop"/></note>
    <note><rest/><duration>3</duration></note>
    <backup><duration>6</duration></backup><forward><duration>1</duration></forward>
    <note><pitch><step>G</step><octave>3</octave></pitch><duration>5</duration><voice>2</voice><staff>2</staff></note>
    </measure></part></score-partwise>`);
  const { grid, notes, ppq } = await readMusicXml(xml);
  const [a, b] = analyzeGrid(grid, notes, ppq).measures;
  assert.equal(a.complete, false);
  assert.equal(a.upper.chords, 1);
  assert.deepEqual(a.upper.line, [63]);
  assert.equal(b.complete, true);
  assert.equal(b.upper.carry, 1);
  assert.deepEqual(b.upper.onsets, []);
  assert.equal(b.upper.trailingRest, ppq);
  assert.deepEqual(b.lower.onsets, [ppq / 3]);
  assert.equal(b.hands.lowerOverHeld, 1);
  await assert.rejects(readMusicXml(Buffer.from(xml.toString().replace('type="start"', 'type="stop"'))), /Unmatched tie/);
  await assert.rejects(readMusicXml(Buffer.from('<score-timewise/>')), /score-partwise/);
});

test('the offline reader round-trips the app’s MusicXML across styles and levels', async t => {
  const bundle = await build({ stdin: { resolveDir: process.cwd(), contents: `
    export { generateSightReadingPiece } from './src/engine/generator';
    export { ALL_STYLES } from './src/engine/styles';
  ` }, bundle: true, write: false, format: 'esm' });
  const engine = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
  let seed = 891;
  t.mock.method(Math, 'random', () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  for (const style of engine.ALL_STYLES) for (const difficulty of [1, 2, 3]) {
    const { piece, musicXml } = engine.generateSightReadingPiece({ style, difficulty, keyCenter: 'G', length: 'standard' });
    const { grid, notes, ppq } = await readMusicXml(Buffer.from(musicXml));
    assert.equal(grid.length, piece.measures.length);
    for (const [i, side] of ['trebleNotes', 'bassNotes'].entries()) {
      let tick = 0;
      const expected = [];
      for (const bar of piece.measures) for (const n of bar[side]) {
        if (!n.isRest && n.tie !== 'stop' && n.tie !== 'continue') {
          for (const p of n.pitches ?? [n.pitch]) expected.push([tick, p.midi]);
        }
        tick += Math.round(n.durationInQuarterNotes * ppq);
      }
      assert.deepEqual(notes[i].map(n => [n.tick, n.pitch]), expected, style + ' ' + side);
    }
  }
});

test('chords, held notes, rests and independent attacks across a barline', () => {
  const meter = [{ deltaTime: 0, type: 'timeSignature', numerator: 4, denominator: 4 }];
  const on = (deltaTime, noteNumber, velocity = 80) => ({ deltaTime, noteNumber, velocity, type: 'noteOn' });
  const high = [on(0, 60), on(0, 67), on(4, 60, 0), on(4, 67, 0), on(0, 65), on(8, 65, 0)];
  const low = [on(0, 48), on(20, 48, 0), on(4, 50), on(8, 50, 0)];
  const { measures: [a, b] } = analyzeStructure('fixture', [meter], [high, low], 4);
  assert.deepEqual(a.upper.line, [67, 65]);
  assert.equal(a.upper.maxSpan, 7);
  assert.equal(a.upper.chords, 1);
  assert.equal(a.hands.together, 1);
  assert.equal(a.hands.upperOverHeld, 1);
  assert.equal(b.lower.carry, 1);
  assert.equal(b.upper.trailingRest, 16);
  assert.equal(b.hands.lowerOnly, 1);
  assert.equal(b.hands.lowerOverHeld, 0);
});

test('every attack is accounted for and phrase candidates partition complete measures', () => {
  const legacy = load('analysis.json');
  assert.deepEqual(works.map(w => w.id), legacy.map(w => w.id));
  for (const [i, work] of works.entries()) {
    const { measures, phrases } = work;
    let tick = 0;
    for (const bar of measures) {
      assert.equal(bar.start, tick);
      tick += bar.ticks;
      const { together, upperOnly, lowerOnly, upperOverHeld, lowerOverHeld } = bar.hands;
      assert.equal(together + upperOnly, bar.upper.onsets.length);
      assert.equal(together + lowerOnly, bar.lower.onsets.length);
      assert.ok(upperOverHeld <= upperOnly && lowerOverHeld <= lowerOnly);
    }
    for (const side of ['upper', 'lower']) {
      assert.equal(measures.flatMap(b => b[side].onsets).length, legacy[i][side].attacks, work.id);
    }
    const covered = phrases.flatMap(p => {
      const bars = measures.slice(p.from - 1, p.to);
      assert.equal(new Set(bars.map(b => b.meter)).size, 1);
      assert.equal(p.together, bars.reduce((n, b) => n + b.hands.together, 0));
      return bars.map(b => b.number);
    });
    assert.deepEqual(covered, measures.filter(b => b.complete).map(b => b.number));
  }
});

test('Schumann pickups and meter changes align to the playback grid', () => {
  const { measures, ppq } = works.find(w => w.id === 'schumann-op68-11');
  assert.deepEqual(measures.filter(b => !b.complete).map(b => b.start / ppq), [0, 72.5, 217]);
  assert.deepEqual(measures.filter(b => b.meter === '2/4').map(b => b.start / ppq),
    Array.from({ length: 12 }, (_, i) => 121 + 2 * i));
  assert.equal(measures.find(b => b.start === 145 * ppq).meter, '6/8');
});

test('a transposed phrase retains its shape but a different ending does not', () => {
  const meter = [{ deltaTime: 0, type: 'timeSignature', numerator: 4, denominator: 4 }];
  const track = base => [0, 2, 4, 5, 5, 7, 9, 10, 0, 2, 4, 7].flatMap(step => [
    { deltaTime: 0, type: 'noteOn', noteNumber: base + step, velocity: 80 },
    { deltaTime: 16, type: 'noteOff', noteNumber: base + step }
  ]);
  const { phrases } = analyzeStructure('fixture', [meter], [track(60), track(48)], 4);
  assert.deepEqual(phrases.map(p => p.repeatsFrom), [undefined, 1, undefined]);
});
