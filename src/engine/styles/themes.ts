import { getChordTonesInRange, getDiatonicScalePitches } from '../pitchUtils';
import type { DifficultyLevel, HarmonicMeasure, MeasureData, NoteData, NotePitch, ResolvedStyleType } from '../types';

function edge(notes: NoteData[], last = false) {
  const sounding = notes.filter(n => n.pitch);
  return sounding[last ? sounding.length - 1 : 0]?.pitch?.midi;
}

// Keep the rhythm and the style's own articulations. A changed answer can
// borrow the opening intervals only where the new harmony supports them.
function recall(source: NoteData[], target: NoteData[], hm: HarmonicMeasure,
  scale: NotePitch[], min: number, max: number, before?: number, after?: number) {
  if (source.length !== target.length || source.some((n,i) =>
    n.duration !== target[i].duration || !!n.isRest !== !!target[i].isRest ||
    n.pitches || target[i].pitches || n.tie || target[i].tie || n.tuplet || target[i].tuplet)) return target;
  const line = source.filter(n => n.pitch).map(n => n.pitch!);
  const old = target.filter(n => n.pitch).map(n => n.pitch!);
  if (line.length < 2 || line.every(p => p.midi === line[0].midi)) return target;
  // A sequence that already answers the call at another height is worth
  // keeping. Save the stronger literal restatement for the reprise.
  if (hm.blueprint.sectionId === 'A' && line[0].midi !== old[0].midi &&
      line.every((p,i) => !i || Math.sign(p.midi - line[i-1].midi) ===
        Math.sign(old[i].midi - old[i-1].midi))) return target;
  const tones = hm.chord.pitches.map(p => p.midi % 12);
  const inChord = (p: NotePitch) => tones.includes(p.midi % 12);
  const indices = line.map(p => scale.findIndex(s => s.midi === p.midi));
  let best = old, cost = Infinity;
  for (const first of getChordTonesInRange(hm.chord.pitches, min, max)) {
    const shift = scale.findIndex(s => s.midi === first.midi) - indices[0];
    const literal = first.midi === line[0].midi;
    if (!literal && (indices.includes(-1) || !scale.some(s => s.midi === first.midi))) continue;
    const candidate = literal ? line : indices.map(i => scale[i + shift]);
    if (candidate.some((p,i) => !p || p.midi < min || p.midi > max ||
      (inChord(old[i]) && !inChord(p)) ||
      (i && Math.abs(p.midi - candidate[i-1].midi) > 7))) continue;
    const end = candidate.length - 1;
    const entry = before == null ? 0 : Math.abs(first.midi - before);
    const exit = after == null ? 0 : Math.abs(candidate[end].midi - after);
    if (entry > 7 || exit > 7) continue;
    // Keep a deliberate register change on a reprise. Favor a literal
    // return otherwise, especially at the head of the phrase.
    const distance = candidate.reduce((s,p,i) => s + Math.abs(p.midi-old[i].midi),0) / line.length;
    const score = distance + (entry + exit) * 0.3 - (literal ? 4 : 0);
    if (score < cost && distance <= 7) {
      cost = score;
      best = candidate;
    }
  }
  if (best === old) return target;
  let j = 0;
  return target.map(n => n.pitch ? { ...n, pitch: best[j++] } : n);
}

// In a broken chord the planned bass can already be under the fingers.
// Exchange two tones instead of moving the whole hand to a new octave.
function turnBass(bar: MeasureData, hm: HarmonicMeasure, previous: MeasureData) {
  const notes = bar.bassNotes;
  const bass = hm.chord.bassPitch;
  if (!bass || notes.some(n => !n.pitch || n.pitches || n.tie)) return bar;
  const low = notes[0].pitch!;
  const pivot = notes.find(n => n.pitch!.midi % 12 === bass.midi % 12)?.pitch;
  if (!pivot || pivot.midi === low.midi) return bar;
  const swapped = notes.map(n => n.pitch!.midi === low.midi ? { ...n, pitch: pivot }
    : n.pitch!.midi === pivot.midi ? { ...n, pitch: low } : n);
  const from = edge(previous.bassNotes, true);
  if (from != null && Math.abs(from - pivot.midi) > 7) return bar;
  if (swapped.some((n,i) => i && Math.abs(n.pitch!.midi - swapped[i-1].pitch!.midi) > 7)) return bar;
  return { ...bar, bassNotes: swapped };
}

// Complete a passing bass line on the dominant. Choose the octave from
// the actual broken figure and the next entry, not a theoretical root.
function halfCadence(bar: MeasureData, hm: HarmonicMeasure, previous: MeasureData, next: MeasureData) {
  const [chord] = bar.bassNotes;
  const from = edge(previous.bassNotes, true), to = next.bassNotes[0];
  const nextLow = (to.pitches?.[0] ?? to.pitch)?.midi;
  if (chord.pitches?.length !== 2 || from == null || nextLow == null ||
      bar.bassNotes.some(n => n.tie || (n.pitches && n !== chord))) return bar;
  const [root, third] = hm.chord.pitches;
  const bass = getChordTonesInRange([root], 43, 59 - (third.midi - root.midi))
    .filter(p => Math.abs(p.midi - from) <= 7 && Math.abs(p.midi - nextLow) <= 7)
    .sort((a,b) => Math.abs(a.midi - from) - Math.abs(b.midi - from))[0];
  if (!bass) return bar;
  const top = getChordTonesInRange([third], bass.midi, bass.midi + 4)[0];
  if (!top) return bar;
  // Leave the third out under a close suspension (e.g. C4 over G3–B3).
  const thin = bar.trebleNotes.some(n => (n.pitches?.[0] ?? n.pitch)?.midi === top.midi + 1);
  const bassNotes = bar.bassNotes.map(n => n === chord && !thin ? { ...n, pitch: top, pitches: [bass, top] }
    : n.pitch ? { ...n, pitch: bass, pitches: undefined } : n);
  return { ...bar, bassNotes };
}

export function developThemes(bars: MeasureData[], plan: HarmonicMeasure[], key: string,
  style: ResolvedStyleType, level: DifficultyLevel) {
  if (style === 'chorale' || style === 'baroque') return bars;
  const result = bars.slice();
  const scale = getDiatonicScalePitches(key,[3,4,5,6]);
  for (let i = 1; i < bars.length - 1; i++) {
    const hm = plan[i], bp = hm.blueprint;
    if (bp.handRole !== 'rh-melody' || hm.events.length !== 1 || bp.isFinal) continue;
    if (level === 1 && (style === 'alberti' || style === 'barcarolle') && hm.chord.bassPitch) {
      const turned = turnBass(result[i], hm, result[i-1]);
      const next = plan[i+1];
      const arrival = style === 'alberti' && next.blueprint.cadenceType === 'half' &&
        next.functionName === 'V' && next.events.length === 1 && result[i+2]
        ? halfCadence(result[i+1], next, turned, result[i+2]) : result[i+1];
      const downbeat = arrival.bassNotes[0];
      const low = (downbeat.pitches?.[0] ?? downbeat.pitch)?.midi;
      if (low == null || Math.abs(low - edge(turned.bassNotes, true)!) <= 7) {
        result[i] = turned;
        result[i+1] = arrival;
      }
    }
    if (bp.phraseIndex === 0 || bp.phrasePos > 1 || bp.sectionId === 'B') continue;
    const source = bp.phrasePos;
    if (plan[source].events.length !== 1) continue;
    // Keep blue notes and altered leading tones in their own harmony.
    if (plan[source].functionName !== hm.functionName && (style === 'blues' ||
        bars[source].trebleNotes.some(n => n.pitch && !scale.some(s => s.midi === n.pitch!.midi)))) continue;
    const bar = result[i];
    const min = Math.max(level === 1 ? 60 : 58, ...bar.bassNotes.map(n => (n.pitch?.midi ?? 0) + 2));
    const max = level === 1 ? (style === 'blues' ? 76 : 78) : level === 2 ? 81 : 83;
    const trebleNotes = recall(bars[source].trebleNotes, bar.trebleNotes, hm, scale, min, max,
      edge(result[i-1].trebleNotes, true), edge(bars[i+1].trebleNotes));
    result[i] = { ...bar, trebleNotes };
  }
  return result;
}
