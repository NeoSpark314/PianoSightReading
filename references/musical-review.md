# What makes the tune worth playing twice?

Phase 5 · Score review of 71 reference works and 4,284 generated pieces. [Current tables by style and level](musical-data.md)

## After the first generator revision

The comparison below used fixed lengths. The current tables cycle through the flexible lengths for each preset. Trial zero retains the original examples.

The [theme and bass treatment](../src/engine/styles/themes.ts) revisits the opening two bars on related phrases. It can repeat a gesture or move it through the scale when the harmony supports it. It leaves contrasting sections, hand transfers, counterpoint and chorale writing alone. Level I Alberti and barcarolle figures can exchange chord tones within the hand, and the Alberti bass can continue to a nearby dominant at a half cadence.

| Same Level I sample | Original | Revised |
| --- | ---: | ---: |
| Opening gesture returns | 54.1% | 59.7% |
| Four-note contour and rhythm returns | 10.2% | 13.5% |
| Exact interval and rhythm returns | 4.4% | 6.2% |
| Planned inversion on Alberti downbeats | 41/180 | 96/180 |
| Planned inversion on barcarolle downbeats | 31/158 | 123/158 |
| Flagged complete bars | 545/13,680 | 528/13,680 |

The Alberti example now gives C–D–E–G in the bass and restores G–F–E–D at bar 5. The A minor barcarolle keeps its opening pedal. These figures measure written patterns. They don't establish listener preference.

## Original assessment

The following observations describe the pre-revision scores. Running the excerpt command now shows the current versions for comparison.

**My first choice for improvement is the second phrase.** Give the player enough of the first phrase to recognize it, then let a different bass line or ending change its meaning. The best examples here already do this with ordinary chords. I would keep the three settings and the present chord vocabulary for the first experiment.

This is a reading of the written notes and harmonic plans. I haven't heard performances or tested what a player remembers. The judgments below are editorial. The measurements help locate passages to inspect.

## What stays in the ear

| First seven complete bars | Level I references | Level I generated |
| --- | ---: | ---: |
| Opening four-note gesture returns | 70.0% | 54.1% |
| Four-note windows recalling earlier rhythm and direction | 33.5% | 10.2% |
| Windows also preserving exact intervals | 21.8% | 4.4% |
| Adjacent upper notes on the same pitch | 6.9% | 20.1% |
| Adjacent upper notes a semitone or tone apart | 65.6% | 58.9% |

The distinction I care about is between repeating **a note** and repeating **an idea**. Even at Level III, where the generated opening returns about as often as in the archive, exact interval-and-rhythm returns average 7.2% against 21.9%. Some repertoire has literal written repeats, and some of these patterns are figuration. I wouldn't turn these percentages into quotas.

Three useful models from the Level I archive illustrate different ways of building recognition.

- **Schumann, Op. 68 No. 1, bars 1–8.** The descent E–D–C–B leads to an answer that reaches up and turns back. In this edition the outer lines of the first four bars recur in bars 5–8. The player gets a second chance to shape an entire sentence.
- **Petzold, Minuet in G, Anh. 114, bars 1–6.** D–G–A–B–C becomes E–C–D–E–F♯. The opening drop shrinks while the climb keeps its rhythm. Then bars 5–6 move a small turn down a step. This is my favorite model for variation that is immediately legible.
- **Burgmüller, Op. 100 No. 1, bars 1–6.** G–E–D–C becomes C–A–G–F over the same low C. The melody makes the change of color clear even while the bass stays put. A little later G–F–E–D answers with F–E–D–C.

## What the harmony actually does

Across the opening bars, Level I bass steps are already reasonably close to the archive average (41.2% versus 38.2%). The larger difference comes at the close. A fourth or fifth separates the last two bass downbeats in 67.2% of generated scores versus 5 of 18 eligible references. A repeated bass pitch class occurs in 12.6% versus 7 of 18. A piece can arrive home early and linger there. The small reference sample and different styles make this a possibility to explore, not a rule for cadences.

There is a second, more actionable difference. In [Alberti](../src/engine/styles/classical.ts) and [barcarolle](../src/engine/styles/barcarolle.ts), Level I deliberately relaxes inversions for hand comfort. Only 41 of 180 and 31 of 158 marked inversion downbeats respectively use the planned bass pitch class. Waltz realizes 158 of 158. This is sometimes lovely, sometimes costly. Listen for whether the bass still leads somewhere.

### Three passages I'd use as a piano test

**1. Keep the A minor barcarolle, seed 31799.** Bars 1–4 outline Am–F–Dm–E. The bass downbeats are A–A–A–G♯. Above them A–C–B–A becomes C–F–E–D with the same long opening and three shorter notes. Bar 5 restores the first idea. At the end, D–C–B–G♯ rises home to A. I like how the anchored opening makes that small bass movement feel consequential. Forcing every root into the bass would sacrifice the effect.

**2. Refine the C major waltz, seed 8618.** G–F–G–C over C becomes C–B–C–E in bar 5. The first phrase leaves us on G major, the second closes on C. Bar 13 restores the opening exactly. This is strong writing. The weak spot for my taste is bar 15. F–E–D–E–F over G7 leaps to C, leaving the chordal seventh hanging in the upper line. Try F–E–D–C–B into C with the same rhythm. The bass and the difficulty can stay put. Compare the decisive leap with the quieter leading-tone resolution.

**3. Reconsider the C major Alberti, seed 8618.** Bars 1–4 plan C–Dm–C/E–G. The actual bass downbeats C–D–C–B lose the planned ascent, and bar 4 puts C directly over B before moving to D. That exposed ninth draws attention away from the attractive G–F–E–D opening. Try a compact E–G–C figure in bar 3 and G under B–D in bar 4. Compare the resulting C–D–E–G bass with the original. Keep the return of the descending tune in bars 9 and 13.

### Other styles

In the C major standard examples with seed 8618, each style suggests a different treatment.

- **Pop.** The repeated Gs jumping to C are a clear hook. Bar 3 gives us four As, then another A starts bar 4. I'd keep the pulse and give the last A in bar 3 a lower neighbor to make the answer sing.
- **Blues.** The walking bass gives the first four bars momentum. A–G at the end of bars 4 and 8 ties the phrases together. I'd let the bar 5 response borrow more of the opening G–G–B♭ rhythm over IV7. Preserve the blues turnaround.
- **Baroque.** The little A–B–A turn passes through bars 2 and 3. Bar 5 opens with C5 falling to E4. I would try moving that turn to the lower voice as the upper line rests, so the player can follow it between hands.
- **Chorale.** The bass descends C–B–A under the first two bars while G stays above the first bass change. This is exactly where a repeated soprano note earns its place. Preserve that common tone.

## Next experiment

1. Retain the first two bars' rhythm and characteristic intervals in the answering phrase. Change the destination first. Leave room for contrast in the middle.
2. Compare two comfortable bass options across the entire phrase. Prefer a purposeful line or a sustained pedal. Check exposed dissonances for an audible resolution.
3. Give the last two bars a choice of approaches. In the 108 Level I samples per style, every barcarolle and no Alberti ended with a step in the upper voice. Try a step, a leap echoing the opening, or an earlier arrival with a short tonic extension.

For each change, play the old and new versions in shuffled order at the same tempo. After one pass, try singing the opening, then play the answer. Which ending feels earned? Which version would you voluntarily play again? Keep the existing reading checks as safeguards. A higher repetition rate alone would be a poor reason to ship a change.

## How to reproduce and interpret the tables

Run `npm run analyze` after archive changes, then `npm run audit:music`. To print the passages above, run

```sh
npm run audit:music -- 1-barcarolle-31799 1-waltz-8618 1-alberti-8618 1-pop-8618 1-blues-8618 1-baroque-8618 1-chorale-8618 schumann-op68-1 petzold-anh114 burgmuller-op100-01
```

The excerpt prints the bar, planned functions where available, then upper and lower attacks. A plus separates chords within a bar. @ gives the offset in quarter notes. Pitch spellings are simplified. The offline bundle exposes the plan without changing the app.

- The [audit](../scripts/musical-audit.mjs) uses the Phase 4 seeds, six samples per key, length and style at each level. It weights eligible scores equally. Level I has 20 reference works and 756 generated scores. The reference set isn't matched by style. The upper attack can be an inner voice or accompaniment, especially in counterpoint or when the melody changes hands.
- Seven complete bars fit even the shortest references. Use consecutive four-attack upper windows with some pitch movement and gaps of at most two quarters, rounded to 1/96 quarter. Match a nonoverlapping window starting in an earlier bar by the three attack gaps and directions, then by exact signed intervals for the stricter measure. Transpositions count. Opening return tests the first eligible window. Window rates include initial statements in the denominator. Blank metrics lack eligible observations.
- Opening bass motion uses consecutive attacked downbeats. Steps are one or two semitones, repeats are the identical pitch and fourths/fifths include octave equivalents. Endings use the last two active bars' attacked bass downbeats and the last two upper attacks. These describe motion and cannot identify chord roots or cadence types by themselves.
- The last table uses generated chord labels only. Openings cover four bars across major and minor, endings the last two chord events. Inversions compare explicitly specified bass pitches with attacked lower downbeats by pitch class over the whole score. A different voicing may be intentional.
