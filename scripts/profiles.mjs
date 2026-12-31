// Group by transferable texture. Pop and blues borrow coordination from
// songs and syncopated studies only. Their harmonies and grooves stay local.
const groups = {
  alberti: /^(mozart|burgmuller|czerny|beethoven|bach-bwv846)/,
  waltz: /^(chopin|satie|greensleeves|happy-birthday|burgmuller-op100-(05|08|14)|carol-bells)/,
  baroque: /^(notebook|petzold|bach-bwv846)/,
  chorale: /^(schumann-op68-(4|9)|tchaikovsky-op39-1|ode-to-joy|happy-birthday)$/,
  pop: /^(canon|carol|greensleeves|happy-birthday|ode-to-joy|swan-lake|schumann-op68-(1|3|5|10|16)$|tchaikovsky-op39-16)/,
  barcarolle: /^(mendelssohn|burgmuller-op100-(03|09)|schumann-op68-(7|8|11|14|36)$|czerny-op821-4)/,
  blues: /^(joplin|schumann-op68-(2|6|12)$|tchaikovsky-op39-5|burgmuller-op100-(02|11|18))/
};

function observations(work) {
  let shared = 0, attacks = 0, repeats = 0, pairs = 0, lower = 0, beats = 0;
  for (const [i, b] of work.measures.entries()) {
    if (!b.complete) continue;
    const h = b.hands;
    shared += h.together;
    attacks += h.together + h.upperOnly + h.lowerOnly;
    lower += b.lower.onsets.length;
    beats += b.ticks / work.ppq;
    const prev = work.measures[i - 1];
    if (prev?.complete && prev.meter === b.meter && prev.lower.onsets.length) {
      pairs++;
      if (prev.lower.onsets.join() === b.lower.onsets.join()) repeats++;
    }
  }
  const breaks = work.phrases.filter(p => !p.endCues.includes('section end'));
  const breaths = breaks.filter(p => p.endCues.includes('rest')).length;
  return { id: work.id, level: work.level, together: shared / attacks,
    pulse: lower / beats, repeat: repeats / pairs, breath: breaths / breaks.length };
}

export function buildProfiles(works) {
  const rows = works.map(observations);
  const mean = (set, key) => {
    const values = set.map(w => w[key]).filter(Number.isFinite);
    return values.reduce((a, b) => a + b, 0) / values.length;
  };
  const result = {};
  for (const [style, pattern] of Object.entries(groups)) {
    const family = rows.filter(w => pattern.test(w.id));
    result[style] = {};
    for (const level of [1, 2, 3]) {
      const local = family.filter(w => w.level === level);
      const peers = rows.filter(w => w.level === level);
      const profile = { matches: local.length };
      for (const key of ['together', 'pulse', 'repeat', 'breath']) {
        // Equal work weights keep long sonatas from dominating. Smooth thin
        // groups with three style examples and one level-wide example.
        const values = local.filter(w => Number.isFinite(w[key]));
        const total = values.reduce((n, w) => n + w[key], 0);
        const estimate = (total + 3 * mean(family, key) + mean(peers, key)) / (values.length + 4);
        if (!Number.isFinite(estimate)) throw Error('Missing profile data for ' + style);
        profile[key] = Number(estimate.toFixed(3));
      }
      result[style][level] = profile;
    }
  }
  return result;
}
