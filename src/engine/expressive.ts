import { DifficultyLevel, MeasureBlueprint, MeasureData, NoteData, PageRange } from './types';
import { StyleRealizer } from './styles/types';

function findFirstSoundingIndex(notes: NoteData[]): number {
  return notes.findIndex(n => !n.isRest);
}

function findLastSoundingIndex(notes: NoteData[]): number {
  for (let i = notes.length - 1; i >= 0; i--) {
    if (!notes[i].isRest) return i;
  }
  return -1;
}

type DynamicProfile = 'arch' | 'contrast' | 'intimate' | 'terraced';

function chooseDynamicProfile(styleId: StyleRealizer['id']): DynamicProfile {
  if (styleId === 'baroque') return 'terraced';
  if (styleId === 'blues') return Math.random() < 0.5 ? 'arch' : 'contrast';
  const roll = Math.random();
  if (roll < 0.4) return 'arch';
  if (roll < 0.75) return 'contrast';
  return 'intimate';
}

export function applyExpressiveMarkers(
  measures: MeasureData[],
  styleRealizer: StyleRealizer,
  blueprints: MeasureBlueprint[],
  difficulty: DifficultyLevel,
  pageRanges: PageRange[]
): MeasureData[] {
  const totalMeasures = measures.length;
  const hasPickup = Boolean(measures[0]?.isPickup);
  const bpOffset = hasPickup ? 1 : 0;

  // Build set of indices that end a page so no slur, wedge, or pedal ever crosses a page turn!
  const pageEndIndices = new Set<number>(pageRanges.map(r => r.endIdx));

  // Find peak energy full-measure index for climax dynamic
  let climaxIdx = Math.floor(totalMeasures * 0.65);
  let maxEnergy = -1;
  blueprints.forEach((bp, bpIdx) => {
    const mIdx = bpIdx + bpOffset;
    if (bp.energy > maxEnergy && mIdx < totalMeasures - 1) {
      maxEnergy = bp.energy;
      climaxIdx = mIdx;
    }
  });

  const profile = chooseDynamicProfile(styleRealizer.id);
  const useLyricalPhraseSlurs =
    styleRealizer.id !== 'baroque' && styleRealizer.id !== 'blues';
  const supportsPedal =
    difficulty >= 2 &&
    (styleRealizer.id === 'waltz' ||
      styleRealizer.id === 'barcarolle' ||
      styleRealizer.id === 'pop');

  // Track open expressive spans so every start has a guaranteed matching stop
  let slurOpen = false;
  let wedgeOpen = false;
  let pedalOpen = false;

  // Decide which dynamic markings belong on each full measure
  const openingDynamic =
    profile === 'terraced'
      ? 'mf'
      : profile === 'intimate'
        ? 'p'
        : profile === 'contrast'
          ? 'mf'
          : styleRealizer.id === 'blues'
            ? 'mf'
            : 'mp';

  const result = measures.map((m, idx) => {
    const trebleNotes = m.trebleNotes.map(n => ({ ...n }));
    const bassNotes = m.bassNotes.map(n => ({ ...n }));
    const updated: MeasureData = { ...m, trebleNotes, bassNotes };
    const bp = idx >= bpOffset ? blueprints[idx - bpOffset] : undefined;
    const isPageEnd = pageEndIndices.has(idx);
    const isLastMeasure = idx === totalMeasures - 1;

    // 1. Opening tempo & dynamic on measure index 0 (pickup if present, else bar 1)
    if (idx === 0) {
      updated.tempoMarker = styleRealizer.tempoText;
      updated.dynamicMarker = openingDynamic;
    }

    // 2. Expressive text for LH-melody B section or lyrical final ritardando
    if (bp) {
      const prevBp = idx - bpOffset > 0 ? blueprints[idx - bpOffset - 1] : undefined;
      if (bp.handRole === 'lh-melody' && prevBp?.handRole !== 'lh-melody') {
        updated.expressionText = 'LH cantabile';
      } else if (
        bp.phraseIndex > 0 &&
        prevBp?.handRole === 'lh-melody' &&
        bp.handRole !== 'lh-melody'
      ) {
        updated.expressionText = 'a tempo';
      } else if (
        idx === totalMeasures - 2 &&
        totalMeasures >= 8 &&
        (styleRealizer.id === 'waltz' ||
          styleRealizer.id === 'barcarolle' ||
          styleRealizer.id === 'chorale' ||
          styleRealizer.id === 'pop') &&
        Math.random() < 0.65
      ) {
        updated.expressionText = 'rit.';
      }
    }

    // 3. Dynamic profile across the piece (strictly page-boundary safe!)
    if (bp && idx > 0) {
      if (profile === 'terraced') {
        // Baroque terraced dynamics at section starts (no hairpins!)
        const prevBp = idx - bpOffset > 0 ? blueprints[idx - bpOffset - 1] : undefined;
        if (prevBp && prevBp.sectionId !== bp.sectionId) {
          updated.dynamicMarker = bp.sectionId === 'B' ? 'p' : bp.sectionId === "A'" || bp.sectionId === "A''" ? 'f' : 'mf';
        }
      } else if (profile === 'contrast') {
        const prevBp = idx - bpOffset > 0 ? blueprints[idx - bpOffset - 1] : undefined;
        if (prevBp && prevBp.sectionId !== bp.sectionId) {
          if (wedgeOpen) {
            updated.wedgeStop = true;
            wedgeOpen = false;
          }
          if (bp.sectionId === 'B') {
            updated.dynamicMarker = 'p';
          } else if (bp.sectionId === "A'" || bp.sectionId === "A''") {
            updated.dynamicMarker = 'f';
          }
        } else if (
          bp.phrasePos === 2 &&
          bp.sectionId === 'B' &&
          !isPageEnd &&
          !wedgeOpen &&
          !updated.dynamicMarker
        ) {
          updated.dynamicMarker = 'crescendo';
          wedgeOpen = true;
        } else if (isLastMeasure) {
          if (wedgeOpen) {
            updated.wedgeStop = true;
            wedgeOpen = false;
          }
          updated.dynamicMarker = styleRealizer.id === 'blues' ? 'f' : 'mp';
        }
      } else {
        // 'arch' or 'intimate'
        const climaxDyn =
          profile === 'intimate' || styleRealizer.id === 'chorale' ? 'mf' : 'f';
        const endingDyn =
          profile === 'intimate' ? 'p' : styleRealizer.id === 'blues' ? 'mf' : 'mp';

        if (idx === climaxIdx - 1 && !isPageEnd && !wedgeOpen) {
          updated.dynamicMarker = 'crescendo';
          wedgeOpen = true;
        } else if (idx === climaxIdx) {
          if (wedgeOpen) {
            updated.wedgeStop = true;
            wedgeOpen = false;
          }
          updated.dynamicMarker = climaxDyn;
        } else if (idx === totalMeasures - 2 && idx > climaxIdx && !isPageEnd && !wedgeOpen) {
          updated.dynamicMarker = 'diminuendo';
          wedgeOpen = true;
        } else if (isLastMeasure && idx > climaxIdx) {
          if (wedgeOpen) {
            updated.wedgeStop = true;
            wedgeOpen = false;
          }
          updated.dynamicMarker = endingDyn;
        }
      }

      // Close any open wedge on a page boundary so Page 2 never inherits an unclosed hairpin
      if (isPageEnd && wedgeOpen && !updated.wedgeStop) {
        updated.wedgeStop = true;
        wedgeOpen = false;
      }
    }

    // 4. Clean phrase slurs (pickup-aware & page-boundary-safe; skipped on LH-melody RH accompaniment)
    if (useLyricalPhraseSlurs && trebleNotes.length > 0) {
      const firstSound = findFirstSoundingIndex(trebleNotes);
      const lastSound = findLastSoundingIndex(trebleNotes);

      if (m.isPickup && firstSound !== -1) {
        trebleNotes[firstSound] = { ...trebleNotes[firstSound], slurStart: true };
        slurOpen = true;
      } else if (bp) {
        const isRhMelody = bp.handRole !== 'lh-melody';
        if (isRhMelody && bp.phrasePos === 0 && !slurOpen && firstSound !== -1) {
          trebleNotes[firstSound] = { ...trebleNotes[firstSound], slurStart: true };
          slurOpen = true;
        }

        if (
          slurOpen &&
          (bp.phrasePos === 3 || bp.isFinal || isPageEnd || !isRhMelody) &&
          lastSound !== -1
        ) {
          if (!(trebleNotes[lastSound].slurStart && lastSound === firstSound)) {
            trebleNotes[lastSound] = { ...trebleNotes[lastSound], slurStop: true };
          } else {
            trebleNotes[lastSound] = { ...trebleNotes[lastSound], slurStart: false };
          }
          slurOpen = false;
        }
      }
    }

    // 5. Idiomatic harmonic pedal brackets for Waltz / Barcarolle / Pop Ballad (Phrase 1 only, clean & uncluttered)
    if (supportsPedal && bp && !m.isPickup) {
      const inPedalPhrase = bp.phraseIndex === 0 && !isPageEnd && !bp.isFinal;
      if (inPedalPhrase && bp.phrasePos === 0 && !pedalOpen) {
        updated.pedal = 'start';
        pedalOpen = true;
      } else if (inPedalPhrase && (bp.phrasePos === 1 || bp.phrasePos === 2) && pedalOpen) {
        updated.pedal = 'change';
      } else if (pedalOpen && (bp.phrasePos === 3 || isPageEnd || bp.isFinal)) {
        updated.pedal = 'stop';
        pedalOpen = false;
      }
    }

    return updated;
  });

  // Safety cleanup: if any slur was somehow left unclosed on the final measure, close or clear it
  if (slurOpen && result.length > 0) {
    const lastM = result[result.length - 1];
    const lastSound = findLastSoundingIndex(lastM.trebleNotes);
    if (lastSound !== -1 && !lastM.trebleNotes[lastSound].slurStart) {
      lastM.trebleNotes[lastSound] = { ...lastM.trebleNotes[lastSound], slurStop: true };
    }
  }

  return result;
}
