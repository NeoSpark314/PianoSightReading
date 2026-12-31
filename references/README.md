# Piano repertoire archive

[Browse the repertoire by level](structure.md#reading-references-by-level) or open the [offline catalog](catalog.json) for file checksums and edition details. The 71 works include 61 [Mutopia](https://www.mutopiaproject.org/) editions with PDF, LilyPond and MIDI files, and 10 compressed MusicXML scores from the [MuseTrainer library](https://github.com/musetrainer/library). MuseTrainer describes the collection as public domain. The catalog records that designation separately from licenses stated by individual Mutopia editors. The LilyPond source for Chopin Op. 64 No. 1 is a ZIP with the opening right-hand part in `sec1.ly`.

The expansion adds 11 notebook pieces, eight Czerny Op. 821 exercises and ten MusicXML editions to the original 42 works. An empty `patterns` array means the work is available for analysis without a hand-authored adaptation yet.

## Reading levels

The `level` field is an editorial estimate for the gesture described by `focus` at a comfortable reading tempo. A whole score can demand more, particularly at concert tempo. Level I emphasizes a clear pulse and simple support. Level II adds independent lines, compound rhythms and moving accompaniments. Level III covers rapid subdivisions, wider position changes and richer voicing. Summary percentages pool all complete measures of works in each group, so longer works carry more weight. These are exploratory comparisons, not grading thresholds.

| Selected work | Passages | Study |
| --- | --- | --- |
| [Mozart, K. 545 I](mozart-k545-i/K545-1-a4.pdf) | 1–2, 5–6 | Triadic opening and scale waves |
| [Petzold, Minuet in G](petzold-anh114/anna-magdalena-04-a4.pdf) | 1–2, 5–6 | Leap and stepwise recovery, descending sequence |
| [Chopin, Op. 64 No. 1](chopin-op64-1/chopin_valse_op64_no1-a4.pdf) | 1–2, 9–10 | Circling eighths and a falling answer |
| [Joplin, The Entertainer](joplin-entertainer/entertainer-a4.pdf) | 1–2, 5–6 | Ragtime syncopation adapted to 4/4 for blues and pop |
| [Schumann, Op. 68 No. 4](schumann-op68-4/schumann-op68-04-choral-a4.pdf) | 1–4, 5–8 | Two soprano contours for a four-part hymn |
| [Mendelssohn, Op. 19 No. 6](mendelssohn-op19-6/Lieder-ohne-Worte-Venetianisches-Gondellied-Op19-No6-a4.pdf) | 3–5, 12–13 | Sustained line and descending dyads in 6/8 |

## Offline analysis

Run `npm run analyze` to rebuild [analysis.json](analysis.json) locally. The analyzer verifies the selected file checksum and prefers MusicXML when available. MIDI requires two sounding tracks. Both paths use the uppermost pitch on staff one and the lowest on staff two to extract overlapping groups of four attacks. These approximate outer voices. Cross-staff writing and playback ornaments can affect the result.

Each work records the source format and hash, pulses per quarter (`ppq`) and statistics per staff. Each recurring figure stores three signed semitone intervals, three onset gaps rounded to twelfths of a quarter, its occurrence count and first tick. Gaps include rests. Figures with a rounded gap outside 1–24 units are excluded. Counts can overlap. They describe the individual work, so totals across works can include the same figure several times.

### Adding MusicXML

Place the unmodified score in its own folder under `references/`. Follow the `beethoven-woo59` catalog entry for metadata, using `musicxml` or `xml` for plain UTF-8 XML and `mxl` for compressed files. Record byte length and lowercase SHA-256, then run `npm run analyze` and `npm test`. No downloads are required after dependency installation.

The [reader](../scripts/musicxml.mjs) accepts score-partwise piano notation with a single part and two sounding staves. It follows the MXL container's rootfile, written barlines, simple numeric meters, changing divisions, rests, chords, voice backups and forwards. It joins playback ties by staff, voice and pitch. Grace notes, pedal and performance directions are ignored. Repeats and alternate endings are read in written order once. Separate parts, score-timewise files, additive meters and unresolved ties are unsupported. Short bars are retained as partial segments. Check these against the edition before treating them as pickups.

For example, the opening figure in Burgmüller Op. 100 No. 1 has intervals `[-3, -2, -2]` and gaps `[6, 6, 6]`. The `sincerity` pattern uses a descending chord step and two scale steps so the generator can adapt the figure to local harmony. Review new candidates against the notation before adding them to the compact runtime library.

Run `npm run benchmark` for a seeded Node benchmark of the minified browser engine, including MusicXML generation. It excludes engraving, UI updates and offline processing.

## Measures and phrases

Open [the comparison table](structure.md) or [structure.json](structure.json) for individual measures and phrase candidates. Both are rebuilt with `npm run analyze` and checked by `npm test`. They are offline research files and do not change generation.

Each work repeats the catalog ID, source SHA-256 and ticks per quarter note (`ppq`). Times are integer ticks. Sequential measure numbers start at 1, including partial segments. MusicXML also preserves the edition's `writtenNumber`. MIDI follows playback order and includes performed repeats.

- **Grid.** Each measure covers `[start, start + ticks)`. Meter events set the bar length. The [analyzer](../scripts/structure.mjs) records pickup lengths from the editions, the opening grace offset in Burgmüller No. 14 and an extra pickup in Schumann No. 11. The timeline ends at the last note release. A short final segment can mean omitted trailing silence. Incomplete segments remain in the data with `complete: false` and are excluded from phrase and summary calculations.
- **Staff activity.** Each staff stores relative `onsets` and corresponding outer MIDI pitches in `line`. The sounding `range` includes notes held across the barline (`carry` counts them). `chords` counts multi-note attacks, `maxSpan` measures the widest simultaneous attack in semitones and `trailingRest` measures silence after the final release, capped at the bar length.
- **Coordination.** Count each onset once as `together`, `upperOnly` or `lowerOnly`. Of the independent attacks, `upperOverHeld` and `lowerOverHeld` count those with a note still sounding on the other staff. `switches` counts changes of staff between successive independent attacks within the bar, ignoring joint attacks. For example, Mozart K. 545 opens with three shared attacks and five lower-only attacks, all five under held upper notes.
- **Phrase estimates.** Within each continuous grid section, dynamic programming partitions full bars into groups of 2–8 (a lone bar stands alone). The score favors four bars and rewards a shared trailing rest of at least an eighth note, no new upper attack in the second half after an earlier attack, or the return of a two-bar opening with at least two upper attacks in its first bar. An empty `endCues` means the grouping has no such supporting cue. `from` and `to` are inclusive. `repeatsFrom` points to the first earlier phrase with matching meter, onset offsets and outer pitch intervals, allowing independent transposition of each staff. Inner voices and note lengths can differ.

Treat these as playback observations. Tracks can differ from actual hand assignments. Exact onset matching can separate rolled chords and ornaments. Note releases ignore pedal. Repeats and irregular bar lengths can shift the playback grid. Check the engraved score before adapting a pattern. Phrase lengths reflect the grouping preference and should not be used as independent evidence of typical phrase length.

## Processing conventions

- Read `works[].files[]` relative to `references/<id>/`. Append the filename to `edition.sourceDirectory` for the upstream URL. Keep the edition credit and license with each work. The original files are unmodified. Copyright notices and edition details are also embedded in the scores.
- Each `patterns[].measures` pair is an inclusive range of written bars, starting at 1 before unfolding repeats. MIDI may expand repeats or realize ornaments. Use the engraved score to resolve ambiguities.
- Join `patternId` to [phrases.ts](../src/engine/styles/phrases.ts) or [chorale.ts](../src/engine/styles/chorale.ts). These adaptations describe the underlying musical gestures. The generator supplies fresh pitches, accompaniment and harmony. Earlier original patterns have no source attribution.
- Store future analyses separately, keyed by work ID, source SHA-256 and written measure range. Keep the archive outside the app bundle. Run `npm test` from the project root to verify the files and pattern links offline.
