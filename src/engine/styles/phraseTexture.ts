import { DURATION_SPECS, makeChord, makeNote, makeRest, sumDivisions } from '../durationUtils';
import type { DifficultyLevel, HarmonicMeasure, MeasureData, NoteData, NoteDuration, ResolvedStyleType, TimeSignature } from '../types';
import { shapeAccompaniment } from './accompaniment';
import { getChordTonesInRange } from '../pitchUtils';
import profiles from './profiles.json';

function attacks(notes: NoteData[]) {
  const times = new Set<number>();
  let time = 0;
  for (const note of notes) {
    if (!note.isRest && note.tie !== 'stop' && note.tie !== 'continue') times.add(time);
    time += DURATION_SPECS[note.duration].divisions;
  }
  return times;
}

function sound(note: NoteData, duration: NoteDuration) {
  return note.pitches ? makeChord(note.pitches, duration) : makeNote(note.pitch!, duration);
}

function supportLowerMelody(bar: MeasureData, hm: HarmonicMeasure, level: DifficultyLevel) {
  const treble = bar.trebleNotes;
  // Hold a repeated offbeat chord through an active lower line. Only join
  // identical attacks within the same harmony, never across a bass change.
  if (level === 3 && hm.blueprint.phrasePos !== 1) return bar;
  for (let i = treble.length - 2; i >= 0; i--) {
    const a = treble[i], b = treble[i + 1];
    if (a.duration !== 'quarter' || b.duration !== 'quarter' || a.tie || b.tie ||
        !a.pitches || !b.pitches || a.pitches.length !== b.pitches.length ||
        !a.pitches.every((p, j) => p.midi === b.pitches![j].midi)) continue;
    const start = sumDivisions(treble.slice(0, i));
    if (hm.events.some(e => e.beatStart * 12 > start && e.beatStart * 12 < start + 24)) continue;
    const quiet = treble.slice();
    quiet.splice(i, 2, sound(a, 'half'));
    return { ...bar, trebleNotes: quiet };
  }
  return bar;
}

// Vary the rhythm of the original voicing without importing pitches or
// carrying a chord over a change of harmony.
function variation(b: NoteData[], style: ResolvedStyleType, level: DifficultyLevel, split: boolean) {
  if (b.some(n => n.tie || n.isRest || !n.pitch)) return;
  if (b.every(n => n.duration === 'eighth')) {
    if ((style === 'barcarolle' || style === 'alberti') && b.length === 6) {
      // Answer the initial sweep with a long-short rocking pulse.
      return [sound(b[0], 'quarter'), b[2], b[3], b[4], b[5]];
    }
    if (b.length === 8 && (style === 'alberti' || style === 'pop')) {
      return [sound(b[0], 'quarter'), b[2], b[3], sound(b[4], 'quarter'), b[6], b[7]];
    }
    if (b.length === 4 && style === 'alberti') return [sound(b[0], 'quarter'), b[2], b[3]];
  }
  if (!b.every(n => n.duration === 'quarter')) return;
  if (style === 'waltz' && b.length === 3 && b[1].pitches && level > 1) {
    const chord = b[1].pitches;
    return [b[0], makeNote(chord[0], 'eighth'), makeNote(chord[1], 'eighth'), b[2]];
  }
  if (b.length !== 4) return;
  if (style === 'pop' && level > 1 && !split) {
    return [sound(b[0], 'dotted-quarter'), sound(b[1], 'eighth'), b[2], b[3]];
  }
  if (style === 'blues') {
    // Two-feel with a walk into the next bar. Keep the written approach.
    return [sound(b[0], 'half'), b[2], b[3]];
  }
  if (style === 'pop' || style === 'alberti') return [b[0], b[1], sound(b[2], 'half')];
}

// Place a short shell on the backbeat (or its upbeat) in the space left by
// the riff. Keep the walking line and two-chord turnarounds separate.
function bluesReply(bar: MeasureData, upper: Set<number>, level: DifficultyLevel) {
  const [chord, hit, rest] = bar.bassNotes;
  if (level === 1 || !chord.pitches || chord.duration !== 'dotted-quarter' ||
      hit?.duration !== 'eighth' || !rest?.isRest || rest.duration !== 'half') return;
  const offset = level === 2 ? 36 : 30;
  if ([...upper].some(t => Math.abs(offset - t) < 6)) return;
  const reply = makeChord(chord.pitches, 'eighth', { articulations: ['staccato'] });
  return { ...bar, bassNotes: level === 2
    ? [chord, hit, makeRest('quarter'), reply, makeRest('eighth')]
    : [chord, hit, makeRest('eighth'), reply, makeRest('quarter')] };
}

// Use an unaccompanied upbeat to lead into a related phrase. It must
// belong to the outgoing chord and resolve by step into the next melody.
function leadIn(bar: MeasureData, next: MeasureData, hm: HarmonicMeasure, level: DifficultyLevel) {
  const melody = bar.trebleNotes, rest = melody[melody.length - 1];
  const bass = bar.bassNotes[bar.bassNotes.length - 1];
  const from = melody[melody.length - 2]?.pitch, to = next.trebleNotes[0]?.pitch;
  if (!rest.isRest || !bass.isRest || !from || !to ||
      bass.durationInQuarterNotes < rest.durationInQuarterNotes ||
      (rest.duration !== 'quarter' && rest.duration !== 'eighth')) return;
  const chord = hm.events[hm.events.length - 1].chord;
  const approach = getChordTonesInRange(chord.pitches, Math.max(60, to.midi - 2), Math.min(84, to.midi + 2))
    .filter(p => p.midi !== to.midi && p.midi !== from.midi &&
      Math.abs(p.midi - from.midi) <= 2 + level * 2)
    .sort((a, b) => Math.abs(a.midi - from.midi) - Math.abs(b.midi - from.midi))[0];
  if (!approach) return;
  return { ...bar, trebleNotes: [...melody.slice(0, -1), makeNote(approach, rest.duration)] };
}

function release(notes: NoteData[], compound: boolean) {
  const tail = notes[notes.length - 1];
  if (tail.isRest || tail.tie || tail.tuplet) return notes;
  const shorter = compound
    ? tail.duration === 'dotted-quarter' ? 'quarter' : undefined
    : ({ whole: 'dotted-half', 'dotted-half': 'half', half: 'quarter' } as Partial<Record<NoteDuration, NoteDuration>>)[tail.duration];
  if (!shorter) return notes;
  return [...notes.slice(0, -1), sound(tail, shorter), makeRest(compound ? 'eighth' : 'quarter')];
}

// A change of register or a transfer of the melody can need preparation.
// Keep short pickups, existing rests, ties and the final cadence intact.
function transition(bar: MeasureData, next: MeasureData, exchange: boolean, level: DifficultyLevel,
  compound: boolean, breath: number) {
  function prepare(notes: NoteData[], upcoming: NoteData[]) {
    const last = notes[notes.length - 1], first = upcoming[0];
    if (!last.pitch || !first.pitch || first.tie === 'stop' || first.tie === 'continue') return notes;
    const span = Math.max(Math.abs(first.pitch.midi - last.pitch.midi),
      Math.abs((first.pitches?.[0] ?? first.pitch).midi - (last.pitches?.[0] ?? last.pitch).midi));
    if (span < 5 + level * 2 && !(exchange && span >= 4)) return notes;
    return exchange || Math.random() < 0.4 + breath ? release(notes, compound) : notes;
  }
  return { ...bar, bassNotes: prepare(bar.bassNotes, next.bassNotes),
    trebleNotes: prepare(bar.trebleNotes, next.trebleNotes) };
}

export function shapePhrases(bars: MeasureData[], harmony: HarmonicMeasure[],
  style: ResolvedStyleType, meter: TimeSignature, level: DifficultyLevel) {
  const profile = profiles[style][level];
  const beats = meter.beats * 4 / meter.beatType;
  const opening = new Map<number, string>();
  let previous = '';
  return bars.map((bar, i) => {
    const hm = harmony[i], bp = hm.blueprint;
    if (bp.isFinal) return bar;
    if (bp.motivicRole === 'cadence' && bars[i + 1]) {
      previous = '';
      const next = harmony[i + 1].blueprint;
      if (bp.cadenceType === 'half' && bp.handRole === 'rh-melody' && next.handRole === bp.handRole &&
          next.sectionId !== 'B' && bp.phraseIndex % 2 === 0 && Math.random() > profile.breath + 0.15) {
        const joined = leadIn(bar, bars[i + 1], hm, level);
        if (joined) return joined;
      }
      return transition(bar, bars[i + 1], bp.handRole !== next.handRole,
        level, meter.name === '6/8', profile.breath);
    }
    if (bp.handRole === 'lh-melody') return supportLowerMelody(bar, hm, level);
    // Counterpoint and hymn voices make their choices during voice leading.
    if (bp.handRole !== 'rh-melody') return bar;
    const shaped = shapeAccompaniment(bar, hm, style, meter, level);
    const upper = attacks(bar.trebleNotes);
    const options = [shaped];
    const busy = upper.size > beats * 1.5 || upper.size >= 5;
    if (shaped !== bar && level > 1 && !busy) options.push(bar);
    if (busy && bp.phrasePos !== 0 && shaped.bassNotes.length >= 5 &&
        !(upper.size === bar.bassNotes.length && bar.bassNotes.every((_, j) => upper.has(j * 6))) &&
        bar.bassNotes.every(n => n.duration === 'eighth' && n.pitch && !n.tie)) {
      const b = bar.bassNotes;
      if (b.length === 8 && (style === 'alberti' || style === 'pop')) {
        options.push({ ...bar, bassNotes: [sound(b[0], 'quarter'), sound(b[2], 'quarter'),
          sound(b[4], 'quarter'), sound(b[6], 'quarter')] });
      } else if (style === 'barcarolle' && b.length === 6) {
        options.push({ ...bar, bassNotes: [sound(b[0], 'quarter'), b[2], sound(b[3], 'quarter'), b[5]] });
      }
    }
    if (style === 'blues' && hm.events.length === 1) {
      const reply = bluesReply(bar, upper, level);
      if (reply) {
        const tail = bar.trebleNotes[bar.trebleNotes.length - 1];
        // An explicit half-bar rest is a call for an answer. Under a held
        // melody note the regular profile can still favor the quieter take.
        if (tail.isRest && tail.duration === 'half') options[0] = reply;
        else options.push(reply);
      }
    }
    const alt = variation(bar.bassNotes, style, level, hm.events.length > 1);
    if (alt && bp.phrasePos !== 0 && sumDivisions(alt) === beats * 12 &&
        !(alt.length > shaped.bassNotes.length && busy)) {
      options.push({ ...bar, bassNotes: alt });
    }

    // Prefer a recognizable bass rhythm on returns, but let a busy melodic
    // gesture outweigh that preference. Score attacks in exact divisions.
    const recall = bp.sectionId.startsWith("A'") ? opening.get(bp.phrasePos) : undefined;
    let best = shaped, bestScore = Infinity, rhythm = '';
    for (const option of options) {
      const lower = attacks(option.bassNotes);
      const key = [...lower].join(',');
      let joint = 0;
      for (const onset of lower) if (upper.has(onset)) joint++;
      const share = joint / Math.max(1, upper.size + lower.size - joint);
      const target = profile.together + (level === 1 ? 0.1 : 0);
      const independent = upper.size + lower.size - 2 * joint;
      const overload = busy && lower.size >= 5 && independent >= 2 ? 0.25 * (4 - level) : 0;
      const cost = Math.abs(share - target) + 0.5 * Math.abs(lower.size / beats - profile.pulse)
        + overload
        - (key === previous ? profile.repeat * 0.22 : 0)
        - (key === recall ? profile.repeat * 0.6 : 0)
        - (option === shaped ? 0.12 : 0);
      if (cost < bestScore) {
        bestScore = cost;
        best = option;
        rhythm = key;
      }
    }
    if (bp.phraseIndex === 0) opening.set(bp.phrasePos, rhythm);
    previous = rhythm;
    return best;
  });
}
