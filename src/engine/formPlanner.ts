import {
  CadenceType,
  DifficultyLevel,
  HandRole,
  MeasureBlueprint,
  MotivicRole,
  ResolvedBarCount,
  ResolvedStyleType,
  SectionId
} from './types';

export interface FormPlan {
  formName: string;
  blueprints: MeasureBlueprint[];
}

function makeBlueprint(
  measureNumber: number,
  sectionId: SectionId,
  phraseIndex: number,
  phrasePos: number,
  motivicRole: MotivicRole,
  cadenceType: CadenceType,
  handRole: HandRole,
  energy: number,
  isFinal: boolean
): MeasureBlueprint {
  return {
    measureNumber,
    sectionId,
    phraseIndex,
    phrasePos,
    phraseLength: 4,
    motivicRole,
    cadenceType,
    handRole,
    energy,
    isFinal
  };
}

function defaultHandRoleForStyle(style: ResolvedStyleType): HandRole {
  if (style === 'baroque') return 'contrapuntal';
  if (style === 'chorale') return 'homophonic';
  return 'rh-melody';
}

function supportsLhMelodyContrast(style: ResolvedStyleType): boolean {
  return style === 'alberti' || style === 'waltz' || style === 'barcarolle' || style === 'pop';
}

export function planMusicalForm(
  length: ResolvedBarCount,
  style: ResolvedStyleType,
  difficulty: DifficultyLevel = 2
): FormPlan {
  const blueprints: MeasureBlueprint[] = [];
  const baseHandRole = defaultHandRoleForStyle(style);

  // Decide whether Section B features an idiomatic Left-Hand melody with Right-Hand accompaniment
  const useLhMelodyInB =
    length >= 16 &&
    supportsLhMelodyContrast(style) &&
    ((difficulty === 2 && Math.random() < 0.35) || (difficulty === 3 && Math.random() < 0.55));

  if (style === 'blues' && (length === 12 || length === 24 || length === 36)) {
    const choruses = length / 12;
    for (let i = 0; i < length; i++) {
      const chorus = Math.floor(i / 12);
      const phrase = Math.floor(i / 4);
      const pos = i % 4;
      const isFinal = i === length - 1;
      const section = phrase % 3 === 1 ? 'B' : phrase === 0 ? 'A'
        : phrase % 3 === 2 && chorus > 0 ? "A''" : "A'";
      // Each chorus builds from the tonic through IV to the turnaround.
      const energy = choruses === 1
        ? [0.4, 0.45, 0.52, 0.48, 0.62, 0.72, 0.65, 0.58, 0.85, 0.78, 0.65, 0.42]
        : chorus === choruses - 1
          ? [0.52, 0.58, 0.66, 0.6, 0.72, 0.82, 0.76, 0.68, 0.9, 0.82, 0.68, 0.42]
          : [0.38, 0.44, 0.5, 0.46, 0.58, 0.66, 0.6, 0.54, 0.74, 0.7, 0.62, 0.55];
      blueprints.push(makeBlueprint(i + 1, section, phrase, pos,
        phraseRole(section, pos), pos !== 3 ? 'none' : isFinal ? 'authentic' : 'half',
        baseHandRole, energy[i % 12] + (chorus === 1 && choruses === 3 ? 0.08 : 0), isFinal));
    }
    return { formName: length + '-Bar Blues (' + choruses + (choruses === 1 ? ' Chorus)' : ' Choruses)'), blueprints };
  }

  // --- 8-Bar Short Drill Form ---
  if (length === 8) {
    const useSentence = style !== 'blues' && Math.random() < 0.45;
    const formName =
      style === 'blues'
        ? '8-Bar Blues Form'
        : useSentence
          ? '8-Bar Musical Sentence'
          : 'Parallel Period (a – a′)';

    for (let i = 0; i < 8; i++) {
      const phraseIndex = Math.floor(i / 4);
      const phrasePos = i % 4;
      const isFinal = i === 7;
      const sectionId: SectionId = phraseIndex === 0 ? 'A' : "A'";

      let motivicRole: MotivicRole;
      let cadenceType: CadenceType = 'none';
      let energy: number;

      if (useSentence) {
        if (i === 0) motivicRole = 'statement';
        else if (i === 1) motivicRole = 'sequence';
        else if (i === 2) motivicRole = 'statement';
        else if (i === 3) {
          motivicRole = 'cadence';
          cadenceType = 'half';
        } else if (i === 4 || i === 5 || i === 6) motivicRole = 'continuation';
        else {
          motivicRole = 'cadence';
          cadenceType = 'authentic';
        }
        energy = [0.35, 0.45, 0.55, 0.5, 0.65, 0.8, 0.85, 0.4][i];
      } else {
        if (phrasePos === 0) motivicRole = 'statement';
        else if (phrasePos === 1) motivicRole = 'sequence';
        else if (phrasePos === 2) motivicRole = 'continuation';
        else {
          motivicRole = 'cadence';
          cadenceType = phraseIndex === 0 ? 'half' : 'authentic';
        }
        energy = [0.35, 0.45, 0.6, 0.5, 0.45, 0.65, 0.85, 0.4][i];
      }

      blueprints.push(
        makeBlueprint(
          i + 1,
          sectionId,
          phraseIndex,
          phrasePos,
          motivicRole,
          cadenceType,
          baseHandRole,
          energy,
          isFinal
        )
      );
    }

    return { formName, blueprints };
  }

  // --- 16-Bar Standard 1-Page Study ---
  if (length === 16) {
    // Always use Rounded Binary when LH-melody B contrast is active so Section B exists
    const useRoundedBinary = useLhMelodyInB || Math.random() < 0.72;
    const formName =
      style === 'blues'
        ? '16-Bar Blues / Turnaround'
        : useRoundedBinary
          ? 'Rounded Binary (A – B – A′)'
          : 'Double Period (A – A′)';

    for (let i = 0; i < 16; i++) {
      const phraseIndex = Math.floor(i / 4);
      const phrasePos = i % 4;
      const isFinal = i === 15;

      let sectionId: SectionId;
      if (useRoundedBinary) {
        sectionId = phraseIndex < 2 ? 'A' : phraseIndex === 2 ? 'B' : "A'";
      } else {
        sectionId = phraseIndex < 2 ? 'A' : "A'";
      }

      let motivicRole: MotivicRole;
      if (sectionId === 'B') {
        motivicRole =
          phrasePos === 0 ? 'contrast' : phrasePos === 1 ? 'sequence' : phrasePos === 2 ? 'continuation' : 'cadence';
      } else {
        motivicRole =
          phrasePos === 0 ? 'statement' : phrasePos === 1 ? 'sequence' : phrasePos === 2 ? 'continuation' : 'cadence';
      }

      let cadenceType: CadenceType = 'none';
      if (phrasePos === 3) {
        if (phraseIndex === 0) cadenceType = 'half';
        else if (phraseIndex === 1) cadenceType = useRoundedBinary ? 'authentic' : 'half';
        else if (phraseIndex === 2) cadenceType = 'half';
        else cadenceType = 'authentic';
      }

      const handRole: HandRole =
        sectionId === 'B' && useLhMelodyInB ? 'lh-melody' : baseHandRole;

      const energyMap = [
        0.35, 0.45, 0.55, 0.45, // Phrase 1 (A)
        0.45, 0.55, 0.7, 0.5, // Phrase 2 (A)
        0.65, 0.75, 0.9, 0.7, // Phrase 3 (B / contrast or climax)
        0.55, 0.65, 0.82, 0.4 // Phrase 4 (A' resolution)
      ];

      blueprints.push(
        makeBlueprint(
          i + 1,
          sectionId,
          phraseIndex,
          phrasePos,
          motivicRole,
          cadenceType,
          handRole,
          energyMap[i],
          isFinal
        )
      );
    }

    return { formName, blueprints };
  }

  // Each position is a four-bar phrase. Close the opening period before
  // contrasting material, then bring the theme home in full.
  const forms: Record<typeof length, { name: string; sections: SectionId[] }> = {
    12: { name: 'Miniature (A – B – A′)', sections: ['A', 'B', "A'"] },
    20: { name: 'Ternary (A – B – A′)', sections: ['A', 'A', 'B', "A'", "A'"] },
    24: { name: 'Ternary (A – B – A′)', sections: ['A', 'A', 'B', 'B', "A'", "A'"] },
    28: { name: 'Song Form with Short Bridge', sections: ['A', 'A', "A'", "A'", 'B', "A''", "A''"] },
    32: { name: 'Song Form (A – A′ – B – A″)', sections: ['A', 'A', "A'", "A'", 'B', 'B', "A''", "A''"] },
    36: { name: 'Song Form with Extended Return', sections: ['A', 'A', "A'", "A'", 'B', 'B', "A''", "A''", "A''"] }
  };
  const { name, sections } = forms[length];
  const bridge = sections.indexOf('B');
  for (let phrase = 0; phrase < sections.length; phrase++) {
    const section = sections[phrase];
    const finalPhrase = phrase === sections.length - 1;
    const close = finalPhrase || (phrase < bridge && phrase % 2 === 1);
    const hand = useLhMelodyInB && phrase === bridge ? 'lh-melody' : baseHandRole;
    const energy = finalPhrase ? [0.6, 0.72, 0.85, 0.4]
      : section === 'B' ? (sections[phrase + 1] === 'B' ? [0.65, 0.75, 0.85, 0.7] : [0.72, 0.82, 0.95, 0.75])
      : phrase === 0 ? [0.35, 0.42, 0.52, 0.45]
      : phrase < bridge ? [0.45, 0.55, 0.68, 0.5] : [0.55, 0.65, 0.75, 0.58];
    for (let pos = 0; pos < 4; pos++) {
      blueprints.push(makeBlueprint(phrase * 4 + pos + 1, section, phrase, pos,
        phraseRole(section, pos), pos !== 3 ? 'none' : close ? 'authentic' : 'half',
        hand, energy[pos], finalPhrase && pos === 3));
    }
  }
  return { formName: name, blueprints };
}

function phraseRole(section: SectionId, pos: number): MotivicRole {
  if (pos === 0) return section === 'B' ? 'contrast' : 'statement';
  return pos === 1 ? 'sequence' : pos === 2 ? 'continuation' : 'cadence';
}
