# Generator follow-up

Keep the three levels and the simple reading screen. Judge changes first on a Level I piece someone would want to play again.

## Next listening and playing tests

1. **Shape the ending from the tune.** Try two endings for the C major waltz, seed 8618. Compare the existing leap with F–E–D–C–B leading into C. Try an earlier tonic arrival under a moving upper voice too. Check whether the lower voice prepares the arrival comfortably. The [audit](musical-data.md) shows a strong style bias in how often the last two upper notes move by step.
2. **Follow a theme through the whole form.** The current opening test stops at bar seven. A 12-bar miniature can bring back its opening at bar nine. Compare a 12-bar waltz (279063) with a 20-bar waltz (425876). Listen for recognizable rhythm and direction after the contrasting section. Check whether the final four bars of a 36-bar return add anything.
3. **Check what repeated notes contribute.** Try a neighbor note at the end of the repeated As in the pop study (8618). Keep common soprano tones over a moving chorale bass. Listen for a blues response that borrows the call's rhythm over IV.
4. **Review bass motion at the keyboard.** Preserve C–D–E–G in the Alberti study (8618) and the A pedal in the minor barcarolle (31799). Look at the preceding bar when checking [flagged jumps](quality.md). Favor a comfortable route through the whole phrase.

## How to compare

Print the outer voices and harmonic plans with the offline audit.

```sh
npm run audit:music -- 1-waltz-8618 1-waltz-279063 1-waltz-425876 1-pop-8618 1-alberti-8618 1-barcarolle-31799
```

Keep the seed, key, actual bar count and tempo fixed when comparing revisions. Play both versions in shuffled order. Can you sing the first idea after one pass? Does the answer feel related? Where did you lose the pulse? Which would you play again? Run the reading checks and record trade-offs in the [musical review](musical-review.md). Treat the small archive as a guide and keep these questions out of the practice UI.
