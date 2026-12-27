# Piano repertoire archive

[catalog.json](catalog.json) is the offline index. Each work has a stable folder ID and three original Mutopia files. Open the PDF to read the score, use LilyPond for written pitches, voices and rhythms, and use MIDI for playback or event analysis. The Chopin source is a multi-file LilyPond ZIP. Its opening right-hand part is in `sec1.ly`.

The 42 works include Burgmüller’s Op. 100 Nos. 1–18, 15 pieces from Schumann’s Op. 68, three from Tchaikovsky’s Op. 39 and both G major and G minor minuets attributed to Petzold. The catalog lists every edition. An empty `patterns` array means the work is available for analysis without a hand-authored adaptation yet.

| Selected work | Passages | Study |
| --- | --- | --- |
| [Mozart, K. 545 I](mozart-k545-i/K545-1-a4.pdf) | 1–2, 5–6 | Triadic opening and scale waves |
| [Petzold, Minuet in G](petzold-anh114/anna-magdalena-04-a4.pdf) | 1–2, 5–6 | Leap and stepwise recovery, descending sequence |
| [Chopin, Op. 64 No. 1](chopin-op64-1/chopin_valse_op64_no1-a4.pdf) | 1–2, 9–10 | Circling eighths and a falling answer |
| [Joplin, The Entertainer](joplin-entertainer/entertainer-a4.pdf) | 1–2, 5–6 | Ragtime syncopation adapted to 4/4 for blues and pop |
| [Schumann, Op. 68 No. 4](schumann-op68-4/schumann-op68-04-choral-a4.pdf) | 1–4, 5–8 | Two soprano contours for a four-part hymn |
| [Mendelssohn, Op. 19 No. 6](mendelssohn-op19-6/Lieder-ohne-Worte-Venetianisches-Gondellied-Op19-No6-a4.pdf) | 3–5, 12–13 | Sustained line and descending dyads in 6/8 |

## Offline analysis

Run `npm run analyze` to rebuild [analysis.json](analysis.json) locally. The script verifies MIDI checksums, requires two sounding tracks and extracts overlapping groups of four attacks. At simultaneous onsets it keeps the top pitch on the first track and the bottom pitch on the second. Treat these as approximations of the outer voices. Cross-staff writing and playback ornaments can affect the result.

Each work records the MIDI hash, pulses per quarter (`ppq`) and statistics per track. Each recurring figure stores three signed semitone intervals, three onset gaps rounded to twelfths of a quarter, its occurrence count and first MIDI tick. Gaps include rests. Figures with a rounded gap outside 1–24 units are excluded. Counts include played repeats and can overlap. They describe the individual work, so totals across works can include the same figure several times.

For example, the opening figure in Burgmüller Op. 100 No. 1 has intervals `[-3, -2, -2]` and gaps `[6, 6, 6]`. The `sincerity` pattern uses a descending chord step and two scale steps so the generator can adapt the figure to local harmony. Review new candidates against the notation before adding them to the compact runtime library.

Run `npm run benchmark` for a seeded Node benchmark of the minified browser engine, including MusicXML generation. It excludes engraving, UI updates and offline processing.

## Processing conventions

- Read `works[].files[]` relative to `references/<id>/`. Append the filename to `edition.sourceDirectory` for the upstream URL. Keep the edition credit and license with each work. The original files are unmodified. Copyright notices and edition details are also embedded in the scores.
- Each `patterns[].measures` pair is an inclusive range of written bars, starting at 1 before unfolding repeats. MIDI may expand repeats or realize ornaments. Use the engraved score to resolve ambiguities.
- Join `patternId` to [phrases.ts](../src/engine/styles/phrases.ts) or [chorale.ts](../src/engine/styles/chorale.ts). These adaptations describe the underlying musical gestures. The generator supplies fresh pitches, accompaniment and harmony. Earlier original patterns have no source attribution.
- Store future analyses separately, keyed by work ID, source SHA-256 and written measure range. Keep the archive outside the app bundle. Run `npm test` from the project root to verify the files and pattern links offline.
