# Piano Sight Reading

## Product goal

Keep the app a clean, simple tool for sight-reading at a real piano. A pianist should be able to open it, generate a fresh piece and start playing immediately.

- Prioritize music people want to play again. Favor memorable melodies, satisfying harmony, natural hand movement and clear, spacious notation.
- Keep three broad difficulty levels. Give Level I special attention and allow musical variety within each level.
- Keep technical complexity out of the practice session. Avoid playback, microphone or MIDI detection, automatic grading, practice tracking and extra configuration unless explicitly requested.
- Keep repertoire analysis offline. The app should work without accounts, connected instruments or a score download.

## Working practices

- Commit completed work locally in small, meaningful steps. Group a change with its tests and documentation, keep unrelated changes separate and explain the purpose in the commit message.
- Run relevant tests before committing. For generator changes run `npm test` and review the musical impact as well as playability. Run `npm run build` for app changes.
- Preserve unrelated work. Never push, publish or rewrite history without explicit permission.
- Keep original repertoire files in ignored folders under `references/<work-id>/`. Use `npm run references:download` to restore them. Review source permissions, attribution, checksums and derived material before adding new repertoire. See [the archive guide](references/README.md).
