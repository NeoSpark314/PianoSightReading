# Piano repertoire archive

[catalog.json](catalog.json) is the offline index. Each work has a stable folder ID and three original Mutopia files. Open the PDF to read the score, use LilyPond for written pitches, voices and rhythms, and use MIDI for playback or event analysis. The Chopin source is a multi-file LilyPond ZIP. Its opening right-hand part is in `sec1.ly`.

| Work | Passages | Study |
| --- | --- | --- |
| [Mozart, K. 545 I](mozart-k545-i/K545-1-a4.pdf) | 1–2, 5–6 | Triadic opening and scale waves |
| [Petzold, Minuet in G](petzold-anh114/anna-magdalena-04-a4.pdf) | 1–2, 5–6 | Leap and stepwise recovery, descending sequence |
| [Chopin, Op. 64 No. 1](chopin-op64-1/chopin_valse_op64_no1-a4.pdf) | 1–2, 9–10 | Circling eighths and a falling answer |
| [Joplin, The Entertainer](joplin-entertainer/entertainer-a4.pdf) | 1–2, 5–6 | Ragtime syncopation adapted to 4/4 for blues and pop |
| [Schumann, Op. 68 No. 4](schumann-op68-4/schumann-op68-04-choral-a4.pdf) | 1–4, 5–8 | Two soprano contours for a four-part hymn |
| [Mendelssohn, Op. 19 No. 6](mendelssohn-op19-6/Lieder-ohne-Worte-Venetianisches-Gondellied-Op19-No6-a4.pdf) | 3–5, 12–13 | Sustained line and descending dyads in 6/8 |

## Processing conventions

- Read `works[].files[]` relative to `references/<id>/`. Append the filename to `edition.sourceDirectory` for the upstream URL. Keep the edition credit and license with each work. The original files are unmodified. Copyright notices and edition details are also embedded in the scores.
- Each `patterns[].measures` pair is an inclusive range of written bars, starting at 1 before unfolding repeats. MIDI may expand repeats or realize ornaments. Use the engraved score to resolve ambiguities.
- Join `patternId` to [phrases.ts](../src/engine/styles/phrases.ts) or [chorale.ts](../src/engine/styles/chorale.ts). These adaptations describe the underlying musical gestures. The generator supplies fresh pitches, accompaniment and harmony. Earlier original patterns have no source attribution.
- Store future analyses separately, keyed by work ID, source SHA-256 and written measure range. Keep the archive outside the app bundle. Run `npm test` from the project root to verify the files and pattern links offline.
