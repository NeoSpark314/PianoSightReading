// MIDI has no pickup marker. Offsets in quarter notes from the archived
// LilyPond editions, applied to the checksum-verified playback timeline.
const pickups = {
  'notebook-anh120': 1,
  'notebook-anh127': 1,
  'burgmuller-op100-09': 0.5,
  'burgmuller-op100-12': 1.5,
  'burgmuller-op100-14': 43 / 384, // leading slashed grace, not a written upbeat
  'schumann-op68-5': 3,
  'schumann-op68-6': 0.5,
  'schumann-op68-7': 0.5,
  'schumann-op68-8': 0.5,
  'schumann-op68-10': 0.5,
  'schumann-op68-11': 0.5,
  'schumann-op68-16': 0.5,
  'schumann-op68-36': 0.5,
  'tchaikovsky-op39-16': 0.5
};

function timeline(track) {
  let tick = 0;
  return track.map(event => ({ ...event, tick: tick += event.deltaTime }));
}

function noteSpans(events) {
  const active = new Map(), notes = [];
  for (const { type, tick, velocity, channel, noteNumber: pitch } of events) {
    if (type !== 'noteOn' && type !== 'noteOff') continue;
    const key = channel * 128 + pitch;
    if (type === 'noteOn' && velocity) {
      const note = { tick, pitch };
      notes.push(note);
      if (!active.has(key)) active.set(key, []);
      active.get(key).push(note);
    } else {
      const note = active.get(key)?.shift();
      if (!note) throw Error('Unmatched note release at ' + tick);
      note.end = tick;
    }
  }
  if (notes.some(note => note.end === undefined)) throw Error('Missing note release');
  return notes;
}

function hand(notes, start, end, outer) {
  const sounding = notes.filter(n => n.tick < end && n.end > start);
  const attacks = new Map();
  for (const { tick, pitch } of sounding) {
    if (tick < start) continue;
    if (!attacks.has(tick)) attacks.set(tick, []);
    attacks.get(tick).push(pitch);
  }
  const chords = [...attacks.values()];
  const pitches = sounding.map(n => n.pitch);
  const line = chords.map(chord => outer(...chord));
  const data = {
    onsets: [...attacks.keys()].map(t => t - start),
    line,
    range: pitches.length ? [Math.min(...pitches), Math.max(...pitches)] : [],
    chords: chords.filter(c => c.length > 1).length,
    maxSpan: Math.max(0, ...chords.map(c => Math.max(...c) - Math.min(...c))),
    carry: sounding.filter(n => n.tick < start).length,
    trailingRest: end - Math.min(end, Math.max(start, ...sounding.map(n => n.end)))
  };
  return { data, sounding };
}

function coordination(upper, lower, start) {
  const u = upper.data.onsets, l = lower.data.onsets;
  const together = u.filter(t => l.includes(t)).length;
  const held = (offset, part) => part.sounding.some(n => n.tick < start + offset && n.end > start + offset);
  const solo = [...u.filter(t => !l.includes(t)).map(t => [t, 1]),
    ...l.filter(t => !u.includes(t)).map(t => [t, 0])].sort((a, b) => a[0] - b[0]);
  return {
    together, upperOnly: u.length - together, lowerOnly: l.length - together,
    upperOverHeld: solo.filter(([t, side]) => side === 1 && held(t, lower)).length,
    lowerOverHeld: solo.filter(([t, side]) => side === 0 && held(t, upper)).length,
    switches: solo.filter(([, side], i) => i && side !== solo[i - 1][1]).length
  };
}

function signature(bars) {
  // Retain cross-bar intervals while allowing each staff to transpose.
  return ['upper', 'lower'].map(side => {
    const origin = bars.find(b => b[side].line.length)?.[side].line[0];
    return bars.map(b => [b[side].onsets, b[side].line.map(p => p - origin)]);
  });
}

function phrases(bars, ppq) {
  const seen = new Map();
  const openings = bars.map((bar, i) => {
    const key = JSON.stringify(signature(bars.slice(i, i + 2)));
    const previous = seen.get(key);
    if (bar.upper.line.length >= 2 && previous === undefined) seen.set(key, i);
    return previous !== undefined && i - previous >= 2;
  });
  const cues = bars.map((bar, i) => {
    const reasons = [];
    if (Math.min(bar.upper.trailingRest, bar.lower.trailingRest) >= ppq / 2) reasons.push('rest');
    const last = bar.upper.onsets.at(-1);
    if (last !== undefined && bar.ticks - last >= bar.ticks / 2) reasons.push('upper pause');
    if (openings[i + 1]) reasons.push('return');
    return reasons;
  });

  // Find the best partition of this uninterrupted meter section. A weak
  // preference for four bars lets audible breaks shift the boundaries.
  const best = [{ score: 0 }];
  for (let end = 1; end <= bars.length; end++) {
    for (let length = 2; length <= Math.min(8, end); length++) {
      const start = end - length;
      if (!best[start]) continue;
      const evidence = end === bars.length ? 0 : cues[end - 1].length;
      const score = best[start].score + evidence - 0.55 - 0.35 * Math.abs(length - 4);
      if (!best[end] || score > best[end].score) best[end] = { score, start };
    }
  }
  const result = [];
  for (let end = bars.length; end > 0;) {
    const start = best[end]?.start ?? 0;
    const group = bars.slice(start, end);
    const joint = group.reduce((n, b) => n + b.hands.together, 0);
    const counts = ['upper', 'lower'].map(side => group.reduce((n, b) => n + b[side].line.length, 0));
    result.unshift({
      from: group[0].number, to: group.at(-1).number,
      endCues: end === bars.length ? [...cues[end - 1], 'section end'] : cues[end - 1],
      upperAttacks: counts[0], lowerAttacks: counts[1], together: joint,
      shape: signature(group)
    });
    end = start;
  }
  return result;
}

export function analyzeStructure(id, tracks, parts, ppq) {
  const meters = new Map();
  for (const track of tracks) {
    for (const e of timeline(track)) {
      if (e.type === 'timeSignature') meters.set(e.tick, e.numerator + '/' + e.denominator);
    }
  }
  if (!meters.has(0)) throw Error(id + ': missing initial meter');
  const [upper, lower] = parts.map(t => noteSpans(timeline(t)));
  const finish = Math.max(...upper.concat(lower).map(n => n.end));
  const breaks = [...meters.keys(), finish];
  if (pickups[id]) breaks.push(pickups[id] * ppq);
  // Op. 68 no. 11 repeats the second strain with another eighth pickup
  // after the full first ending. The next 2/4 section starts at quarter 121.
  if (id === 'schumann-op68-11') breaks.push(72.5 * ppq, 73 * ppq);
  const boundaries = [...new Set(breaks)].sort((a, b) => a - b);
  const grid = [];
  let meter;
  for (let i = 0; i < boundaries.length - 1; i++) {
    const begin = boundaries[i], limit = boundaries[i + 1];
    meter = meters.get(begin) ?? meter;
    const [n, d] = meter.split('/').map(Number);
    const size = ppq * 4 * n / d;
    for (let start = begin; start < limit; start += size) {
      const end = Math.min(start + size, limit);
      grid.push({ start, ticks: end - start, meter, complete: end - start === size });
    }
  }
  return analyzeGrid(grid, [upper, lower], ppq);
}

export function analyzeGrid(grid, [upper, lower], ppq) {
  const measures = grid.map((entry, index) => {
    const { start, ticks } = entry;
    const high = hand(upper, start, start + ticks, Math.max);
    const low = hand(lower, start, start + ticks, Math.min);
    return { number: index + 1, ...entry,
      upper: high.data, lower: low.data, hands: coordination(high, low, start) };
  });
  const candidates = [], shapes = new Map();
  for (let i = 0; i < measures.length;) {
    if (!measures[i].complete) { i++; continue; }
    const { meter } = measures[i];
    const start = i;
    while (measures[i]?.complete && measures[i].meter === meter) i++;
    for (const { shape, ...candidate } of phrases(measures.slice(start, i), ppq)) {
      const key = JSON.stringify([meter, shape]);
      if (shapes.has(key)) candidate.repeatsFrom = shapes.get(key);
      else shapes.set(key, candidate.from);
      candidates.push(candidate);
    }
  }
  return { measures, phrases: candidates };
}
