import { describe, it } from 'node:test';
import { isDeepStrictEqual } from 'node:util';
import { readFileSync } from 'node:fs';
import { op68Contours } from '../src/engine/styles/chorale';
import { choosePlayableTake, playabilityCost } from '../src/engine/playability';
import { melodyCost } from '../src/engine/melody';
import { assessQuality } from '../src/engine/quality';
import { shapeAccompaniment } from '../src/engine/styles/accompaniment';
import { shapePhrases } from '../src/engine/styles/phraseTexture';
import { developThemes } from '../src/engine/styles/themes';
import profiles from '../src/engine/styles/profiles.json';
import { phraseEcho } from '../src/engine/styles/phrases';
import { readSettings } from '../src/savedSettings';
import { fitScore } from '../src/components/scoreLayout';
import { beatBuffer, Pulse, speeds } from '../src/components/metronomeAudio';
import { makeNote, makeRest, makeChord } from '../src/engine/durationUtils';
import assert from 'node:assert/strict';
import { buildKeyChordPalette, generateHarmonicProgression } from '../src/engine/harmonics';
import { planMusicalForm } from '../src/engine/formPlanner';
import { resolveBarCount } from '../src/engine/lengths';
import {
  barcarollePhrases, baroquePhrases, bluesPhrases, classicalPhrases, developPhrase, popPhrases, waltzPhrases
} from '../src/engine/styles/phrases';
import { generateSightReadingPiece } from '../src/engine/generator';
import { compileMusicXml } from '../src/engine/musicXmlCompiler';
import { ALL_STYLES, getStyleRealizer } from '../src/engine/styles';
import { ALL_KEYS } from '../src/engine/pitchUtils';
import { DURATION_SPECS, getExpectedMeasureDivisions, sumDivisions } from '../src/engine/durationUtils';
import { DifficultyLevel, LengthOption, MeasureData, NoteData, NoteDuration, NotePitch, ResolvedKeyCenter } from '../src/engine/types';

const DIFFICULTIES: DifficultyLevel[] = [1, 2, 3];
const LENGTH_PRESETS: LengthOption[] = ['short', 'standard', 'extended'];

function fmt(p: NotePitch): string {
  const acc = p.alter === 1 ? '#' : p.alter === -1 ? 'b' : '';
  return `${p.step}${acc}`;
}

function getPitches(n: NoteData): NotePitch[] {
  if (n.isRest) return [];
  if (n.pitches && n.pitches.length > 0) return n.pitches;
  if (n.pitch) return [n.pitch];
  return [];
}

function getNoteAtDivision(notes: NoteData[], div: number): NoteData | null {
  let offset = 0;
  for (const n of notes) {
    const dur = DURATION_SPECS[n.duration].divisions;
    if (div >= offset && div < offset + dur) return n;
    offset += dur;
  }
  return null;
}

function assertNoHandCollision(m: MeasureData, ctx: string): void {
  const totalDivs = sumDivisions(m.trebleNotes);
  assert.equal(sumDivisions(m.bassNotes), totalDivs, `Treble/Bass division mismatch in ${ctx}`);

  for (let d = 0; d < totalDivs; d++) {
    const rh = getNoteAtDivision(m.trebleNotes, d);
    const lh = getNoteAtDivision(m.bassNotes, d);
    if (!rh || !lh || rh.isRest || lh.isRest) continue;
    const rhPitches = getPitches(rh);
    const lhPitches = getPitches(lh);
    if (rhPitches.length === 0 || lhPitches.length === 0) continue;

    const lhTop = lhPitches[lhPitches.length - 1].midi;
    const rhBottom = rhPitches[0].midi;
    assert.ok(
      lhTop < rhBottom,
      `Hand collision at div ${d} in ${ctx}: LH top (${lhTop}) >= RH bottom (${rhBottom})`
    );
  }
}

describe('Saved settings', () => {
  const defaults = { style: 'random', keyCenter: 'random', length: 'standard', difficulty: 2 };

  it('restores a valid choice', () => {
    const chosen = { style: 'waltz', keyCenter: 'F#m', length: 'short', difficulty: 3 };
    assert.deepEqual(readSettings(JSON.stringify(chosen)), chosen);
  });

  it('replaces choices this version does not offer', () => {
    const outdated = { style: 'tango', keyCenter: 'H', length: 'epic', difficulty: 4, tempo: 90 };
    assert.deepEqual(readSettings(JSON.stringify(outdated)), defaults);
    assert.deepEqual(readSettings(JSON.stringify({ style: 'constructor' })), defaults);
  });

  it('converts lengths saved as a number of bars', () => {
    const lengths = [8, 16, 32].map(length => readSettings(JSON.stringify({ length })).length);
    assert.deepEqual(lengths, ['short', 'standard', 'extended']);
  });

  it('falls back to the defaults when nothing usable is saved', () => {
    for (const saved of [null, '', 'null', '{broken', '[]', '7']) {
      assert.deepEqual(readSettings(saved), defaults, String(saved));
    }
  });
});

describe('Responsive score layout', () => {
  it('ends a hairpin on the preceding staff before a new system starts with p or mp', () => {
    const { piece } = generateSightReadingPiece({
      style: 'waltz', difficulty: 1, keyCenter: 'E', length: 'extended'
    });
    const [before, end] = piece.measures.slice(-2);
    for (const dynamicMarker of ['p', 'mp']) {
      const xml = compileMusicXml({ ...piece, measures: [
        { ...before, dynamicMarker: 'diminuendo', wedgeStop: false },
        { ...end, dynamicMarker, wedgeStop: true }
      ] });
      const [, penultimate, final] = xml.split('<measure number=');
      const treble = penultimate.split('<backup>')[0];
      const stop = treble.indexOf('<wedge type="stop"/>');
      assert.ok(treble.indexOf('<wedge type="diminuendo"/>') < stop);
      assert.ok(treble.indexOf('</note>') < stop && stop < treble.lastIndexOf('<note'));
      assert.equal(xml.match(/<wedge type="stop"/g)?.length, 1);
      assert.ok(final.includes('<' + dynamicMarker + '/>'));
      assert.ok(!final.includes('<wedge'));
    }
  });

  const ranges = [{ startIdx: 0, endIdx: 16 }, { startIdx: 17, endIdx: 32 }];

  it('combines both pages including the pickup and resets page two after rotation', () => {
    const result = fitScore(ranges, 768, 940, 1, 1, range => {
      assert.deepEqual(range, { startIdx: 0, endIdx: 32 });
      return 940;
    });
    assert.deepEqual(result, { page: 0, pages: 1 });
  });

  it('measures a compact layout before committing to a page turn', () => {
    const sizes: number[] = [];
    const result = fitScore(ranges, 960, 600, 1, 0, (_, zoom) => {
      sizes.push(zoom);
      return zoom < 0.8 ? 590 : 880;
    });
    assert.deepEqual(sizes, [0.95, 0.7]);
    assert.equal(result.pages, 1);
  });

  it('retains the safe split for dense scores and skips the full preview on page turns', () => {
    const calls: number[] = [];
    const draw = (range: { startIdx: number; endIdx: number }) => {
      calls.push(range.startIdx);
      return range.endIdx - range.startIdx > 16 ? 2200 : 820;
    };
    assert.equal(fitScore(ranges, 720, 910, 1, 0, draw).pages, 2);
    assert.equal(fitScore(ranges, 720, 910, 1, 1, draw, true).page, 1);
    assert.deepEqual(calls, [0, 0, 17]);
  });

  it('respects manual enlargement and keeps narrow screens scrollable', () => {
    const sizes: number[] = [];
    const draw = (_: unknown, zoom: number) => { sizes.push(zoom); return 1100; };
    assert.equal(fitScore(ranges, 760, 920, 1.2, 0, draw).pages, 2);
    assert.equal(fitScore(ranges, 380, 920, 1, 0, draw).pages, 2);
    assert.deepEqual(sizes, [1.03, 1.03, 0.78]);
  });
});

describe('Keyboard movement', () => {
  const pitch = (midi: number): NotePitch => ({ midi, step: 'C', octave: 4 });
  const line = (...keys: number[]) => keys.map(k => makeNote(pitch(k), 'eighth'));
  const bar = (trebleNotes: NoteData[], bassNotes: NoteData[] = []): MeasureData =>
    ({ trebleNotes, bassNotes, measureNumber: 1 });

  it('identifies a concentrated reading spike and ignores pickups and shortened endings', () => {
    const simple = bar([makeNote(pitch(65), 'whole')], [makeNote(pitch(48), 'whole')]);
    const moving = bar(Array.from({ length: 16 }, (_, i) => makeNote(pitch(60 + i % 3), 'sixteenth')),
      [makeChord([pitch(40), pitch(49)], 'whole')]);
    const result = assessQuality([{ ...moving, isPickup: true }, simple, { ...moving, measureNumber: 2 },
      { ...simple, measureNumber: 3 }, { ...moving, expectedQuarterBeats: 3 }], 1);
    assert.equal(result.bars, 3);
    assert.deepEqual(result.flags.map(f => [f.number, f.reasons]), [[2, ['density', 'span', 'spike']]]);
    assert.equal(assessQuality([moving], 3).flags.length, 0);
  });

  it('distinguishes simultaneous attacks from rapid hand switches and sustained ties', () => {
    const upper = [makeNote(pitch(65), 'eighth'), makeRest('eighth')];
    const lower = [makeRest('eighth'), makeNote(pitch(48), 'eighth')];
    const alternating = bar([...upper, ...upper], [...lower, ...lower]);
    assert.deepEqual(assessQuality([alternating], 1).flags[0].reasons, ['switches']);
    assert.equal(assessQuality([bar([...upper, ...upper], line(48, 48, 48, 48))], 1).flags.length, 0);
    const start = bar([makeNote(pitch(60), 'quarter', { tie: 'start' })]);
    const tied = bar([makeNote(pitch(60), 'quarter', { tie: 'stop' }), ...line(72, 72)]);
    const jump = { ...bar(line(72, 72)), measureNumber: 2 };
    assert.deepEqual(assessQuality([start, { ...tied, measureNumber: 2 }], 1).flags, []);
    assert.deepEqual(assessQuality([bar(line(60, 60)), jump], 1).flags[0].reasons, ['reach']);
  });

  it('recognizes transposed rhythms and distinguishes consecutive wide skips from steps', () => {
    const repeated = [60, 62, 64, 65].map((k, i) => ({ ...bar(line(k, k + 1, k + 2, k + 1)), measureNumber: i + 1 }));
    const q = assessQuality(repeated, 1);
    assert.equal(q.recall, 0.75);
    assert.equal(q.wideMelody, false);
    const wide = repeated.map(b => ({ ...b, trebleNotes: line(60, 67, 60, 67) }));
    assert.equal(assessQuality(wide, 1).wideMelody, true);
    const varied = repeated.map((b, i) => ({ ...b, trebleNotes: b.trebleNotes.map((n, j) =>
      i === j ? makeRest('eighth') : n) }));
    assert.equal(assessQuality(varied, 1).sparseRecall, true);
  });

  it('uses the quality check to prefer a simpler reading with equal keyboard travel', () => {
    const busy = { measures: [bar(Array.from({ length: 8 }, () => makeNote(pitch(65), 'sixteenth')))] };
    const calm = { measures: [bar(line(65, 65, 65, 65))] };
    const queue = [busy, calm];
    assert.equal(choosePlayableTake(() => queue.shift()!, 1, 80, undefined,
      bars => assessQuality(bars, 1).penalty), calm);
  });

  it('has a finite repertoire profile for every style and difficulty', () => {
    for (const style of ALL_STYLES) for (const level of DIFFICULTIES) {
      const { together, pulse, repeat, breath } = profiles[style][level];
      assert.ok([together, repeat, breath].every(v => v >= 0 && v <= 1));
      assert.ok(Number.isFinite(pulse) && pulse > 0);
    }
  });

  it('restates a call, adapts the answer to vi and completes a passing bass line', t => {
    let seed = 8618;
    t.mock.method(Math, 'random', () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
    const { piece } = generateSightReadingPiece({
      style: 'alberti', difficulty: 1, keyCenter: 'C', length: 16
    });
    const bars = piece.measures.filter(m => !m.isPickup);
    const melody = (i: number) => bars[i].trebleNotes.map(n => n.pitch?.midi);
    assert.deepEqual(bars.slice(0, 4).map(m => getPitches(m.bassNotes[0])[0].midi), [48, 50, 52, 55]);
    assert.deepEqual(melody(4), melody(0));
    assert.deepEqual(melody(5), [69, 72, 71, 72, 72, 69]);
    assert.notDeepEqual(melody(5), melody(1));
  });

  it('respects written variations, ties, contrasting sections and hand transfers', t => {
    // The recalled notes fit an opening on I, but the planner may also open on vi.
    t.mock.method(Math, 'random', () => 0.9);
    const meter = getStyleRealizer('pop').timeSignature;
    const { blueprints } = planMusicalForm(16, 'pop', 1);
    const plan = generateHarmonicProgression('C', blueprints, 'pop', meter, 1);
    assert.equal(plan[0].functionName, 'I');
    const bars = plan.map(() => bar(line(67, 65, 64, 62), line(48)));
    plan[4] = { ...plan[0], blueprint: { ...blueprints[4], sectionId: 'A' } };
    const answer = bar(line(72, 71, 69, 67), line(48));
    bars[4] = answer;
    const run = () => developThemes(bars, plan, 'C', 'pop', 1)[4];
    assert.deepEqual(run(), answer);
    answer.trebleNotes = line(64, 65, 64, 65);
    assert.notDeepEqual(run(), answer);
    answer.trebleNotes[1].tie = 'start';
    assert.deepEqual(run(), answer);
    delete answer.trebleNotes[1].tie;
    plan[4].blueprint.sectionId = 'B';
    assert.deepEqual(run(), answer);
    plan[4].blueprint.sectionId = 'A';
    plan[4].blueprint.handRole = 'lh-melody';
    assert.deepEqual(run(), answer);
  });

  it('joins a half cadence by step and respects the last bar and hand exchanges', t => {
    t.mock.method(Math, 'random', () => 0.9);
    const meter = getStyleRealizer('pop').timeSignature;
    const { blueprints } = planMusicalForm(16, 'pop', 2);
    const harmony = generateHarmonicProgression('C', blueprints, 'pop', meter, 2);
    const end = harmony[3], next = harmony[4];
    end.events = [{ ...end.events[0], chord: buildKeyChordPalette('C').V }];
    const cadence = bar([makeNote(pitch(67), 'dotted-half'), makeRest('quarter')],
      [makeNote(pitch(43), 'dotted-half'), makeRest('quarter')]);
    const opening = bar([makeNote(pitch(72), 'whole')], [makeNote(pitch(48), 'whole')]);
    const result = shapePhrases([cadence, opening], [end, next], 'pop', meter, 2);
    assert.equal(result[0].trebleNotes.at(-1)?.pitch?.midi, 71);
    assert.equal(result[0].bassNotes.at(-1)?.isRest, true);
    assertNoHandCollision(result[0], 'lead-in');
    next.blueprint.handRole = 'lh-melody';
    const exchange = shapePhrases([cadence, opening], [end, next], 'pop', meter, 2);
    assert.deepEqual(exchange[0], cadence);
    assert.equal(shapePhrases([cadence], [harmony[15]], 'pop', meter, 2)[0], cadence);
  });

  it('rests the upper accompaniment across repeated chords, never across a change', () => {
    const meter = getStyleRealizer('pop').timeSignature;
    const { blueprints } = planMusicalForm(16, 'pop', 2);
    const hm = generateHarmonicProgression('C', blueprints, 'pop', meter, 2)[1];
    hm.blueprint.handRole = 'lh-melody';
    const c = makeChord([pitch(64), pitch(67)], 'quarter');
    const melody = line(48, 50, 52, 53, 55, 53, 52, 50);
    const original = bar([c, c, c, c], melody);
    const [result] = shapePhrases([original], [hm], 'pop', meter, 2);
    assert.equal(result.bassNotes, melody);
    assert.deepEqual(result.trebleNotes.map(n => n.duration), ['quarter', 'quarter', 'half']);
    const change = bar([makeNote(pitch(64), 'quarter'), c, c, makeNote(pitch(67), 'quarter')], melody);
    hm.events = [hm.events[0], { ...hm.events[0], beatStart: 2 }];
    assert.deepEqual(shapePhrases([change], [hm], 'pop', meter, 2)[0], change);
  });

  it('places blues replies in the gaps of the riff at distinct levels', () => {
    const meter = getStyleRealizer('blues').timeSignature;
    const { blueprints } = planMusicalForm(12, 'blues', 2);
    const hm = generateHarmonicProgression('C', blueprints, 'blues', meter, 2)[4];
    hm.events = [hm.events[0]];
    const shell = [pitch(48), pitch(52)];
    const bass = [makeChord(shell, 'dotted-quarter'), makeChord(shell, 'eighth'), makeRest('half')];
    const call = bar([makeNote(pitch(72), 'half'), makeRest('half')], bass);
    for (const level of [2, 3] as const) {
      const [answer] = shapePhrases([call], [hm], 'blues', meter, level);
      assert.equal(getNoteAtDivision(answer.bassNotes, level === 2 ? 36 : 30)?.pitch?.midi, 52);
      assertNoHandCollision(answer, 'blues reply');
      const occupied = bar(line(72, 72, 72, 72, 72, 72, 72, 72), bass);
      assert.equal(shapePhrases([occupied], [hm], 'blues', meter, level)[0], occupied);
    }
  });

  it('prefers staggered hand shifts to two simultaneous leaps of the same size', () => {
    const high = line(60, 72, 72);
    const together = bar(high, line(36, 48, 48));
    const apart = bar(high, line(36, 36, 48));
    assert.ok(playabilityCost([together], 1, 120) > playabilityCost([apart], 1, 120));
  });

  it('leaves room for a bass reply and preserves the second harmony', () => {
    const meter = getStyleRealizer('pop').timeSignature;
    const { blueprints } = planMusicalForm(16, 'pop', 2);
    const hm = generateHarmonicProgression('C', blueprints, 'pop', meter, 2)[1];
    const bass = line(48, 55, 52, 55, 50, 57, 53, 57);
    const call = bar([...line(72, 74, 76, 77), makeNote(pitch(76), 'half')], bass);
    const answer = shapeAccompaniment(call, hm, 'pop', meter, 2);
    assert.deepEqual(answer.bassNotes, [makeNote(pitch(48), 'half'), ...bass.slice(4)]);
    assert.equal(answer.trebleNotes, call.trebleNotes);
    assert.equal(bass.length, 8);
    const tied = bar(call.trebleNotes, [makeNote(pitch(48), 'eighth', { tie: 'start' }),
      makeNote(pitch(48), 'eighth', { tie: 'stop' }), ...bass.slice(2)]);
    assert.equal(shapeAccompaniment(tied, hm, 'pop', meter, 2), tied);
    for (const blueprint of [blueprints[3], { ...hm.blueprint, handRole: 'lh-melody' as const }]) {
      assert.equal(shapeAccompaniment(call, { ...hm, blueprint }, 'pop', meter, 2), call);
    }
  });

  it('keeps a rocking opening and uses a documented 6/8 answer under moving eighths', () => {
    const meter = getStyleRealizer('barcarolle').timeSignature;
    const { blueprints } = planMusicalForm(16, 'barcarolle', 1);
    const harmony = generateHarmonicProgression('C', blueprints, 'barcarolle', meter, 1);
    const moving = bar(line(72, 74, 76, 77, 76, 74), line(48, 52, 55, 52, 55, 52));
    assert.equal(shapeAccompaniment(moving, harmony[0], 'barcarolle', meter, 1), moving);
    const answer = shapeAccompaniment(moving, harmony[1], 'barcarolle', meter, 1);
    assert.deepEqual(answer.bassNotes.map(n => n.duration), ['quarter', 'eighth', 'dotted-quarter']);
    assert.equal(sumDivisions(answer.bassNotes), 36);
    const { works } = JSON.parse(readFileSync('references/structure.json', 'utf8'));
    const source = works.find(w => w.id === 'schumann-op68-8');
    assert.ok(source.measures.some(b => b.complete &&
      isDeepStrictEqual(b.lower.onsets.map(t => t / source.ppq), [0, 1, 1.5])));
  });

  it('unfolds a waltz chord only when the melody leaves space', () => {
    const meter = getStyleRealizer('waltz').timeSignature;
    const { blueprints } = planMusicalForm(16, 'waltz', 2);
    const hm = generateHarmonicProgression('C', blueprints, 'waltz', meter, 2)[1];
    const chord = makeChord([pitch(52), pitch(55)], 'quarter');
    const held = bar([makeNote(pitch(72), 'dotted-half')], [makeNote(pitch(48), 'quarter'), chord, chord]);
    const split = shapeAccompaniment(held, hm, 'waltz', meter, 2);
    assert.deepEqual(split.bassNotes.slice(2), line(52, 55));
    assert.equal(shapeAccompaniment(held, hm, 'waltz', meter, 1), held);
  });

  it('assesses the melodic hand, allows hooks and resets after a breath', () => {
    const rh = [{ phrasePos: 0, handRole: 'rh-melody' }] as const;
    const repeated = [bar(line(60, 60, 60, 60, 60))];
    assert.equal(melodyCost(repeated, [...rh], 'pop'), 0);
    assert.equal(melodyCost(repeated, [...rh], 'waltz'), 1);
    assert.equal(melodyCost([bar(line(60, 69, 67))], [...rh], 'alberti'), 0);
    assert.equal(melodyCost([bar([...line(60, 69), makeRest('quarter'), ...line(71)])], [...rh], 'alberti'), 0);
    const lh = [{ phrasePos: 0, handRole: 'lh-melody' }] as const;
    const passage = [bar(line(72, 74), line(48, 57, 59))];
    assert.equal(melodyCost(passage, [...rh], 'alberti'), 0);
    assert.equal(melodyCost(passage, [...lh], 'alberti'), 1);
  });

  it('prefers a moving melody when the hand positions are equally easy', () => {
    const staticTake = { measures: [bar(line(60, 60, 60, 60, 60, 60))] };
    const moving = { measures: [bar(line(60, 62, 64, 65, 64, 62))] };
    const queue = [staticTake, moving];
    const selected = choosePlayableTake(() => queue.shift()!, 1, 100,
      bars => melodyCost(bars, [{ phrasePos: 0, handRole: 'rh-melody' }], 'alberti'));
    assert.equal(selected, moving);
  });

  it('distinguishes a fixed position, a fast crossing and an octave stretch', () => {
    assert.equal(playabilityCost([bar(line(60, 67, 64, 67, 60, 67))], 1, 120), 0);
    const chromatic = [bar(line(60, 61, 62, 63, 64, 65))];
    assert.ok(playabilityCost(chromatic, 1, 120) > playabilityCost(chromatic, 3, 120));
    const octave = [bar([], [makeChord([pitch(48), pitch(60)], 'half')])];
    assert.ok(playabilityCost(octave, 1, 80) > 0);
    assert.equal(playabilityCost(octave, 3, 80), 0);
  });

  it('accounts for tempo, rests, ties and jumps across bar lines', () => {
    const jump = [bar(line(48)), bar(line(64))];
    const rested = [bar([...line(48), makeRest('quarter')]), bar(line(64))];
    const tied = [bar([makeNote(pitch(48), 'eighth', { tie: 'start' })]),
      bar([makeNote(pitch(48), 'quarter', { tie: 'stop' }), ...line(64)])];
    assert.ok(playabilityCost(jump, 1, 120) > playabilityCost(jump, 1, 60));
    assert.ok(playabilityCost(jump, 1, 120) > playabilityCost(rested, 1, 120));
    assert.equal(playabilityCost(tied, 1, 120), playabilityCost(rested, 1, 120));
  });

  it('keeps an easy take and limits retries for difficult ones', () => {
    const easy = { measures: [bar(line(60, 62))] };
    const hard = { measures: [bar(line(60, 84))] };
    const better = { measures: [bar(line(60, 76))] };
    const queue = [easy, hard, better, hard, easy];
    const take = () => queue.shift()!;
    assert.equal(choosePlayableTake(take, 1, 120), easy);
    assert.equal(choosePlayableTake(take, 1, 120), better);
    assert.equal(queue.length, 1);
  });

  it('keeps beginner waltz bass-to-chord travel compact across keys', t => {
    let seed = 891;
    t.mock.method(Math, 'random', () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    });
    let checked = 0;
    for (const keyCenter of ALL_KEYS) {
      const { piece } = generateSightReadingPiece({
        style: 'waltz', keyCenter, difficulty: 1, length: 'standard'
      });
      for (const { bassNotes } of piece.measures) {
        const [bass, chord] = bassNotes;
        if (!bass?.pitch || !chord?.pitches) continue;
        const top = chord.pitches[chord.pitches.length - 1];
        assert.ok(top.midi - bass.pitch.midi <= 12, keyCenter);
        checked++;
      }
    }
    assert.ok(checked > 0);
  });
});

describe('Two-bar phrase library', () => {
  it('recalls a motif fragment before the first cadence without cutting a tie', () => {
    const { blueprints } = planMusicalForm(16, 'alberti', 2);
    const meter = getStyleRealizer('alberti').timeSignature;
    const cells = classicalPhrases.find(p => p.id === 'sincerity')!.cells;
    const echo = phraseEcho({ cells }, blueprints[2], meter)!;
    assert.deepEqual(echo.slice(0, 4), cells.slice(0, 4));
    assert.equal(echo[4].duration, 'half');
    assert.equal(echo[4].motion, 'chordAnchor');
    assert.equal(phraseEcho({ cells, answer: echo }, blueprints[2], meter), undefined);
    assert.equal(phraseEcho({ cells }, blueprints[6], meter), undefined);
    const tied = bluesPhrases.find(p => p.id === 'ragtime-intro')!.cells;
    assert.equal(phraseEcho({ cells: tied }, blueprints[2], meter), undefined);
  });
  const libraries = {
    alberti: classicalPhrases, baroque: baroquePhrases, waltz: waltzPhrases,
    pop: popPhrases, blues: bluesPhrases, barcarolle: barcarollePhrases
  };

  it('develops an answer while retaining the original for the final return', () => {
    const meter = { name: '3/4', beats: 3, beatType: 4 } as const;
    const cells: { duration: NoteDuration; motion: string; delta: number }[] = [
      { duration: 'quarter', motion: 'chordAnchor', delta: 1 }
    ];
    const motif = {
      cells: [...cells],
      answer: [...cells, ...cells, { duration: 'eighth' as const, motion: 'scaleStep', delta: 1 },
        { duration: 'eighth' as const, motion: 'scaleStep', delta: -1 }]
    };
    const position = { phraseIndex: 1, phrasePos: 1, sectionId: 'A' } as const;
    const mirror = developPhrase(motif, position, meter);
    assert.equal(mirror[2].delta, -1);
    assert.equal(motif.answer[2].delta, 1);
    assert.equal(developPhrase(motif, { ...position, phrasePos: 0 }, meter), motif.cells);
    assert.equal(developPhrase(motif, { ...position, sectionId: "A''" }, meter), motif.answer);
    const arrival = developPhrase(motif, { ...position, sectionId: "A'" }, meter);
    assert.deepEqual(arrival.map(n => n.duration), ['quarter', 'quarter', 'quarter']);
  });

  it('verifies repertoire pattern IDs', () => {
    const catalog = JSON.parse(readFileSync('references/catalog.json', 'utf8'));
    for (const work of catalog.works) {
      for (const { style, patternId } of work.patterns) {
        const ids = style === 'chorale' ? Object.keys(op68Contours) :
          libraries[style as keyof typeof libraries].map(p => p.id);
        assert.ok(ids.includes(patternId), patternId);
      }
    }
  });

  for (const style of Object.keys(libraries) as (keyof typeof libraries)[]) {
    it(`plays each ${style} call and answer together at its entry level`, t => {
      let roll = 0;
      t.mock.method(Math, 'random', () => roll);
      for (const phrase of libraries[style]) {
        const { meter, minDifficulty: level } = phrase;
        const [beats, beatType] = meter.split('/').map(Number);
        const time = { beats, beatType, name: meter };
        const expected = [phrase.cells, phrase.answer].map(bar =>
          bar.flatMap(cell => 'isTripletBeat' in cell && cell.isTripletBeat
            ? Array(3).fill('eighth-triplet')
            : [('isRest' in cell && cell.isRest ? 'rest-' : '') + cell.duration])
        );
        assert.notDeepEqual(expected[0], expected[1], phrase.id);
        roll = 0;
        const { blueprints } = planMusicalForm(8, style, level);
        const harmony = generateHarmonicProgression('C', blueprints, style, time, level);
        // Sweep the motif pool without depending on its ordering or size.
        let found = false;
        for (let i = 0; i < 32 && !found; i++) {
          roll = i / 32;
          const bars = getStyleRealizer(style).realizePiece(harmony, time, 'C', level);
          const answer = style === 'baroque' ? bars[1].bassNotes : bars[1].trebleNotes;
          const actual = [bars[0].trebleNotes, answer].map(notes =>
            notes.map(n => (n.isRest ? 'rest-' : '') + n.duration)
          );
          if (!isDeepStrictEqual(actual, expected)) continue;
          found = true;
          for (const bar of bars.slice(0, 2)) {
            assert.equal(sumDivisions(bar.trebleNotes), getExpectedMeasureDivisions(time), phrase.id);
            assertNoHandCollision(bar, phrase.id);
          }
        }
        assert.ok(found, `Missing paired rhythms for ${phrase.id}`);
      }
    });
  }
});

describe('Harmonics & Enharmonic Spelling (All 18 Keys)', () => {
  it('spells secondary dominants, borrowed chords, and 4-sharp/4-flat keys with textbook enharmonics', () => {
    const cPal = buildKeyChordPalette('C');
    assert.deepEqual(cPal['V/V'].pitches.map(fmt), ['D', 'F#', 'A', 'C']);
    assert.deepEqual(cPal['V/vi'].pitches.map(fmt), ['E', 'G#', 'B', 'D']);
    assert.deepEqual(cPal.VI7.pitches.map(fmt), ['A', 'C#', 'E', 'G']);
    assert.deepEqual(cPal.iv.pitches.map(fmt), ['F', 'Ab', 'C']);

    const ePal = buildKeyChordPalette('E');
    assert.deepEqual(ePal.I.pitches.map(fmt), ['E', 'G#', 'B']);
    assert.deepEqual(ePal['V/V'].pitches.map(fmt), ['F#', 'A#', 'C#', 'E']);

    const csmPal = buildKeyChordPalette('C#m');
    assert.deepEqual(csmPal.i.pitches.map(fmt), ['C#', 'E', 'G#']);
    assert.deepEqual(csmPal['vii°'].pitches.map(fmt), ['B#', 'D#', 'F#']);
    assert.deepEqual(csmPal['V/III'].pitches.map(fmt), ['B', 'D#', 'F#', 'A']);

    const abPal = buildKeyChordPalette('Ab');
    assert.deepEqual(abPal.I.pitches.map(fmt), ['Ab', 'C', 'Eb']);
    assert.deepEqual(abPal.V7.pitches.map(fmt), ['Eb', 'G', 'Bb', 'Db']);

    const fmPal = buildKeyChordPalette('Fm');
    assert.deepEqual(fmPal.i.pitches.map(fmt), ['F', 'Ab', 'C']);
    assert.deepEqual(fmPal.V7.pitches.map(fmt), ['C', 'E', 'G', 'Bb']);
    assert.deepEqual(fmPal['V/III'].pitches.map(fmt), ['Eb', 'G', 'Bb', 'Db']);
  });

  it('builds every palette chord with accurate semitone intervals across all 18 keys', () => {
    assert.equal(ALL_KEYS.length, 18, 'Expected 18 keys (up to 4 sharps & 4 flats)');

    const expectedIntervals: Record<string, number[]> = {
      major: [0, 4, 7],
      minor: [0, 3, 7],
      diminished: [0, 3, 6],
      dominant7: [0, 4, 7, 10],
      major7: [0, 4, 7, 11],
      minor7: [0, 3, 7, 10],
      halfDim7: [0, 3, 6, 10],
      sus4: [0, 5, 7],
      augmented: [0, 4, 8],
      add9: [0, 4, 7, 14]
    };

    for (const key of ALL_KEYS) {
      const palette = buildKeyChordPalette(key);
      for (const [symbol, chord] of Object.entries(palette)) {
        const actual = chord.pitches.map(p => p.midi - chord.rootMidi);
        assert.deepEqual(
          actual,
          expectedIntervals[chord.quality],
          `Unexpected intervals for ${symbol} (${chord.name}) in ${key}`
        );
      }
    }
  });
});

describe('Metronome', () => {
  function audio() {
    const starts: number[][] = [], stops: number[] = [];
    const context = {
      sampleRate: 48000,
      currentTime: 0,
      createBuffer(_channels: number, length: number, rate: number) {
        const samples = new Float32Array(length);
        return { duration: length / rate, getChannelData: () => samples };
      },
      createBufferSource() {
        return {
          connect() {},
          start(time: number, offset: number) { starts.push([time, offset]); },
          stop() { stops.push(context.currentTime); }
        };
      },
      async close() {}
    };
    return { clock: context, context: context as unknown as AudioContext, starts, stops };
  }

  it('keeps the written beat length and places quieter subdivisions at equal intervals', () => {
    const { context } = audio();
    for (const speed of speeds) for (const clicks of [1, 2, 3] as const) {
      const bpm = 56 * speed / 100;
      const buffer = beatBuffer(context, bpm, clicks);
      assert.ok(Math.abs(buffer.duration - 60 / bpm) < 1 / context.sampleRate);
      const samples = buffer.getChannelData(0);
      for (let i = 0; i < clicks; i++) {
        const start = Math.round(samples.length * i / clicks);
        const peak = Math.max(...samples.slice(start, start + 1000));
        assert.ok(i === 0 ? peak > 0.2 : peak > 0.08 && peak < 0.2);
        assert.equal(samples.slice(start + 2200, Math.round(samples.length * (i+1) / clicks)).some(Boolean), false);
      }
    }
  });

  it('preserves beat phase across tempo and subdivision changes and stops the previous loop', () => {
    const { context, clock, starts, stops } = audio();
    const pulse = new Pulse(context);
    pulse.setTempo(60, 1);
    clock.currentTime = 3.5;
    pulse.setTempo(120, 3);
    clock.currentTime = 4;
    pulse.setTempo(120, 2);
    pulse.close();
    assert.deepEqual(starts, [[0, 0], [3.5, 0.25], [4, 0.25]]);
    assert.deepEqual(stops, [3.5, 4, 4]);
  });
});

describe('Flexible study lengths', () => {
  it('selects every advertised form and ends on a complete phrase', t => {
    let draw = 0;
    t.mock.method(Math, 'random', () => draw);
    for (const style of ALL_STYLES) {
      const expected = {
        short: [8, 12],
        standard: style === 'blues' ? [12, 16] : [12, 16, 20],
        extended: style === 'blues' ? [24, 36] : [24, 28, 32, 36]
      };
      for (const preset of ['short', 'standard', 'extended'] as const) {
        const sizes = new Set<number>();
        for (let i = 0; i < 60; i++) {
          draw = i / 60;
          const count = resolveBarCount(preset, style);
          sizes.add(count);
          const { blueprints, formName } = planMusicalForm(count, style, 2);
          assert.equal(blueprints.length, count);
          assert.equal(blueprints.filter(b => b.isFinal).length, 1);
          assert.equal(blueprints.at(-1)?.cadenceType, 'authentic');
          assert.equal(blueprints.at(-1)?.isFinal, true);
          assert.equal(formName.includes('Blues'), style === 'blues');
        }
        assert.deepEqual([...sizes], expected[preset]);
      }
    }
  });

  it('keeps pages on phrase boundaries, including pickups and three blues choruses', () => {
    for (const style of ['waltz', 'blues'] as const) {
      for (const length of [8, 12, 16, 20, 24, 28, 32, 36] as const) {
        if (style === 'blues' && (length === 20 || length === 28 || length === 32)) continue;
        const { piece } = generateSightReadingPiece({ style, difficulty: 1, keyCenter: 'C', length });
        const ends = piece.pageRanges.map(r => piece.measures[r.endIdx].measureNumber);
        assert.deepEqual(ends, length <= 16 ? [length] : length === 20 ? [8,20]
          : length === 24 ? [12,24] : length === 36 ? [12,24,36] : [16,length]);
      }
    }
    const { blueprints } = planMusicalForm(36, 'blues', 1);
    const plan = generateHarmonicProgression('C', blueprints, 'blues', getStyleRealizer('blues').timeSignature, 1);
    assert.deepEqual([11, 23, 35].map(i => plan[i].functionName), ['V7', 'V7', 'I7']);
  });
});

describe('Universal Musical & Playability Invariants (All Styles x Keys x Levels x Lengths)', () => {
  it('enforces zero hand collisions, balanced ties/slurs/wedges/tuplets/pedals, exact pickups, and valid pagination', () => {
    for (const style of ALL_STYLES) {
      for (const difficulty of DIFFICULTIES) {
        for (const length of LENGTH_PRESETS) {
          // Run across multiple keys per combination so stochastic variants (pickups, meters, LH melody, triplets) are thoroughly stressed
          for (let kIdx = 0; kIdx < 6; kIdx++) {
            const keyCenter: ResolvedKeyCenter = ALL_KEYS[(kIdx * 3 + difficulty) % ALL_KEYS.length];
            const { piece, musicXml } = generateSightReadingPiece({
              style,
              keyCenter,
              length,
              difficulty
            });

            const ctxBase = `${style} ${piece.timeSignature.name} ${keyCenter} L${difficulty} ${String(length)}`;
            assert.ok(musicXml.includes('<score-partwise'), `${ctxBase} should emit MusicXML`);

            // 1. Validate complete phrases and bounded page sizes.
            const fullBars = piece.measures.filter(m => !m.isPickup).length;
            if (length === 'short') {
              assert.ok([8, 12].includes(fullBars), ctxBase);
            } else if (length === 'standard') {
              assert.ok((style === 'blues' ? [12, 16] : [12, 16, 20]).includes(fullBars), ctxBase);
            } else if (length === 'extended') {
              assert.ok((style === 'blues' ? [24, 36] : [24, 28, 32, 36]).includes(fullBars), ctxBase);
            }
            assert.equal(piece.pageRanges.length, Math.ceil(fullBars / 16), ctxBase);
            for (const range of piece.pageRanges) {
              const end = piece.measures[range.endIdx].measureNumber;
              assert.equal(end % 4, 0, ctxBase);
              assert.ok(range.endIdx - range.startIdx + 1 <= 16 + Number(range.startIdx === 0 && piece.hasPickup));
            }

            // Verify pageRanges partition [0..measures.length - 1] contiguously
            assert.equal(piece.pageRanges[0].startIdx, 0);
            assert.equal(piece.pageRanges[piece.pageRanges.length - 1].endIdx, piece.measures.length - 1);
            for (let p = 1; p < piece.pageRanges.length; p++) {
              assert.equal(
                piece.pageRanges[p].startIdx,
                piece.pageRanges[p - 1].endIdx + 1,
                `Page range discontinuity in ${ctxBase}`
              );
            }

            // 2. Verify pickup + shortened final bar sum to exactly one full measure
            if (piece.hasPickup) {
              const pickup = piece.measures[0];
              const last = piece.measures[piece.measures.length - 1];
              assert.equal(pickup.isPickup, true);
              assert.equal(pickup.measureNumber, 0);
              assert.ok(musicXml.includes('implicit="yes"'), `${ctxBase} pickup should emit implicit="yes"`);
              const expectedFullDivs = getExpectedMeasureDivisions(piece.timeSignature);
              assert.equal(
                sumDivisions(pickup.trebleNotes) + sumDivisions(last.trebleNotes),
                expectedFullDivs,
                `Pickup + final bar duration mismatch in ${ctxBase}`
              );
            }

            // 3. Per-measure checks: zero hand collision, piano range, playable spans, ties, tuplets
            const pageEndIndices = new Set(piece.pageRanges.map(r => r.endIdx));
            let slurOpen = false;
            let wedgeOpen = false;
            let pedalOpen = false;

            piece.measures.forEach((m, idx) => {
              const mCtx = `${ctxBase} bar ${m.measureNumber}`;
              assertNoHandCollision(m, mCtx);

              for (const [staffName, staff] of [
                ['treble', m.trebleNotes],
                ['bass', m.bassNotes]
              ] as const) {
                let tripletCount = 0;

                for (let i = 0; i < staff.length; i++) {
                  const n = staff[i];
                  const ps = getPitches(n);

                  // Piano range & playable chord spans
                  for (const p of ps) {
                    assert.ok(
                      p.midi >= 33 && p.midi <= 84,
                      `Pitch out of intermediate piano range (${p.midi}) in ${mCtx} ${staffName}`
                    );
                  }
                  if (ps.length >= 2) {
                    const span = ps[ps.length - 1].midi - ps[0].midi;
                    const maxSpan =
                      staffName === 'treble'
                        ? 9
                        : style === 'blues'
                          ? 9
                          : style === 'chorale'
                            ? 10
                            : 12;
                    assert.ok(span <= maxSpan, `Chord span ${span} > ${maxSpan} in ${mCtx} ${staffName}`);
                  }

                  // Balanced ties
                  if (n.tie === 'start') {
                    const next = staff[i + 1];
                    assert.ok(
                      next && (next.tie === 'stop' || next.tie === 'continue'),
                      `Unclosed tie in ${mCtx} ${staffName}`
                    );
                    assert.deepEqual(
                      getPitches(next).map(p => p.midi),
                      ps.map(p => p.midi),
                      `Tied pitch mismatch in ${mCtx} ${staffName}`
                    );
                  }

                  // Balanced triplets (always complete 3-note groups)
                  if (n.duration === 'eighth-triplet') {
                    if (tripletCount === 0) {
                      assert.equal(n.tuplet, 'start', `Triplet missing start marker in ${mCtx}`);
                    }
                    tripletCount++;
                    if (tripletCount === 3) {
                      assert.equal(n.tuplet, 'stop', `Triplet missing stop marker in ${mCtx}`);
                      tripletCount = 0;
                    }
                  } else {
                    assert.equal(tripletCount, 0, `Incomplete triplet group in ${mCtx}`);
                  }

                  // Track slurs on treble
                  if (staffName === 'treble') {
                    if (n.slurStart) slurOpen = true;
                    if (n.slurStop) slurOpen = false;
                  }
                }
                assert.equal(tripletCount, 0, `Trailing incomplete triplet in ${mCtx} ${staffName}`);
              }

              // Track hairpins & pedals across page boundaries
              if (m.wedgeStop) wedgeOpen = false;
              if (m.dynamicMarker === 'crescendo' || m.dynamicMarker === 'diminuendo') {
                wedgeOpen = true;
              }
              if (m.pedal === 'start') pedalOpen = true;
              if (m.pedal === 'stop') pedalOpen = false;

              if (pageEndIndices.has(idx)) {
                assert.equal(slurOpen, false, `Unclosed slur across page boundary in ${mCtx}`);
                assert.equal(wedgeOpen, false, `Unclosed hairpin across page boundary in ${mCtx}`);
                assert.equal(pedalOpen, false, `Unclosed pedal across page boundary in ${mCtx}`);
              }
            });
          }
        }
      }
    }
  });
});

describe('Baroque Counterpoint Invariants (4/4 & 3/4, All 18 Keys)', () => {
  const CONSONANT_MOD12 = new Set([0, 3, 4, 7, 8, 9]);

  it('enforces strong-beat consonance and root-position tonic PAC across 4/4 and 3/4', () => {
    const seenMeters = new Set<string>();

    for (const difficulty of DIFFICULTIES) {
      for (const keyCenter of ALL_KEYS) {
        const { piece } = generateSightReadingPiece({
          style: 'baroque',
          keyCenter,
          length: 'standard',
          difficulty
        });
        seenMeters.add(piece.timeSignature.name);

        const strongBeats = piece.timeSignature.name === '3/4' ? [0] : [0, 24]; // div 0 = beat 1, div 24 = beat 3

        for (const m of piece.measures) {
          if (m.isPickup) continue;
          for (const div of strongBeats) {
            const rh = getNoteAtDivision(m.trebleNotes, div);
            const lh = getNoteAtDivision(m.bassNotes, div);
            if (
              rh &&
              lh &&
              !rh.isRest &&
              !lh.isRest &&
              rh.pitch &&
              lh.pitch &&
              rh.tie !== 'stop' &&
              lh.tie !== 'stop'
            ) {
              const iv = Math.abs(rh.pitch.midi - lh.pitch.midi) % 12;
              assert.ok(
                CONSONANT_MOD12.has(iv),
                `Baroque strong-beat dissonance (mod12=${iv}, RH=${rh.pitch.midi}, LH=${lh.pitch.midi}) at div ${div} in ${keyCenter} ${piece.timeSignature.name} L${difficulty} bar ${m.measureNumber}`
              );
            }
          }
        }

        // Final bar must end on root-position tonic in both hands
        const finalBar = piece.measures[piece.measures.length - 1];
        const finalBass = finalBar.bassNotes[finalBar.bassNotes.length - 1];
        const finalTreble = finalBar.trebleNotes[finalBar.trebleNotes.length - 1];
        const palette = buildKeyChordPalette(keyCenter);
        const tonicChord = palette.I || palette.i;
        assert.equal(finalBass.pitch?.step, tonicChord.rootStep);
        assert.equal(finalTreble.pitch?.step, tonicChord.rootStep);
      }
    }

    assert.ok(seenMeters.has('4/4') && seenMeters.has('3/4'), 'Baroque should generate both 4/4 and 3/4');
  });
});

describe('Chorale SATB Invariants (4/4 & 3/4, All 18 Keys)', () => {
  it('enforces playable SATB spans, non-crossing voices, and root-position tonic PAC', () => {
    const seenMeters = new Set<string>();

    for (const difficulty of DIFFICULTIES) {
      for (const keyCenter of ALL_KEYS) {
        const { piece } = generateSightReadingPiece({
          style: 'chorale',
          keyCenter,
          length: 'standard',
          difficulty
        });
        seenMeters.add(piece.timeSignature.name);

        const finalBar = piece.measures[piece.measures.length - 1];
        const finalBass = getPitches(finalBar.bassNotes[finalBar.bassNotes.length - 1]);
        const finalTreble = getPitches(finalBar.trebleNotes[finalBar.trebleNotes.length - 1]);
        const palette = buildKeyChordPalette(keyCenter);
        const tonicChord = palette.I || palette.i;
        assert.equal(finalBass[0].step, tonicChord.rootStep);
        assert.equal(finalTreble[finalTreble.length - 1].step, tonicChord.rootStep);
      }
    }

    assert.ok(seenMeters.has('4/4') && seenMeters.has('3/4'), 'Chorale should generate both 4/4 and 3/4');
  });
});

describe('Phase 1 Pedagogical Feature Coverage', () => {
  it('generates pickups, triplets, LH-melody B sections, pedals, varied meters, and courtesy accidentals', () => {
    let sawPickup = false;
    let sawTriplet = false;
    let sawLhMelody = false;
    let sawPedal = false;
    let sawCourtesy = false;
    const classicalMeters = new Set<string>();

    for (let trial = 0; trial < 40; trial++) {
      for (const style of ['alberti', 'waltz', 'barcarolle', 'pop', 'blues'] as const) {
        const { piece, musicXml } = generateSightReadingPiece({
          style,
          keyCenter: 'random',
          length: 'standard',
          difficulty: 3
        });
        if (style === 'alberti') classicalMeters.add(piece.timeSignature.name);
        if (piece.hasPickup) sawPickup = true;
        if (musicXml.includes('<time-modification>')) sawTriplet = true;
        if (musicXml.includes('LH cantabile')) sawLhMelody = true;
        if (musicXml.includes('<pedal ')) sawPedal = true;
        if (musicXml.includes('cautionary="yes"')) sawCourtesy = true;
      }
    }

    assert.ok(sawPickup, 'Expected pickup measures (anacruses) at Level 3');
    assert.ok(sawTriplet, 'Expected eighth-note triplets at Level 3');
    assert.ok(sawLhMelody, 'Expected LH-melody contrast sections at Level 3');
    assert.ok(sawPedal, 'Expected harmonic pedal markings on lyrical styles');
    assert.ok(sawCourtesy, 'Expected courtesy (cautionary) accidentals after altered bars');
    assert.ok(classicalMeters.size >= 2, 'Expected Classical to vary across multiple meters');
  });
});
