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

  // --- Authentic 12-Bar Blues Form (3 phrases x 4 bars) ---
  if (length === 12) {
    const formName = '12-Bar Blues Form';
    const energies = [
      0.4, 0.45, 0.52, 0.48, // Bars 1-4: I7 statement
      0.62, 0.72, 0.65, 0.58, // Bars 5-8: IV7 lift -> I7
      0.85, 0.78, 0.65, 0.42 // Bars 9-12: V7/ii-V turnaround -> tonic resolution
    ];
    for (let i = 0; i < 12; i++) {
      const phraseIndex = Math.floor(i / 4);
      const phrasePos = i % 4;
      const isFinal = i === 11;
      const sectionId: SectionId = phraseIndex === 0 ? 'A' : phraseIndex === 1 ? 'B' : "A'";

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
        cadenceType = isFinal ? 'authentic' : 'half';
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
          energies[i],
          isFinal
        )
      );
    }
    return { formName, blueprints };
  }

  // --- Authentic 24-Bar Blues Form (Two 12-Bar Choruses) ---
  if (length === 24) {
    const formName = '24-Bar Blues (Two Choruses)';
    const energies = [
      // Chorus 1 (Page 1: bars 1-12)
      0.38, 0.44, 0.5, 0.46,
      0.58, 0.66, 0.6, 0.54,
      0.74, 0.7, 0.62, 0.55,
      // Chorus 2 (Page 2: bars 13-24)
      0.52, 0.58, 0.66, 0.6,
      0.72, 0.82, 0.76, 0.68,
      0.9, 0.82, 0.68, 0.42
    ];
    const sectionByPhrase: SectionId[] = ['A', 'B', "A'", "A'", 'B', "A''"];
    for (let i = 0; i < 24; i++) {
      const phraseIndex = Math.floor(i / 4);
      const phrasePos = i % 4;
      const isFinal = i === 23;
      const sectionId = sectionByPhrase[phraseIndex];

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
        cadenceType = isFinal ? 'authentic' : 'half';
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
          energies[i],
          isFinal
        )
      );
    }
    return { formName, blueprints };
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

  // --- 32-Bar Extended 2-Page Study (A – A′ – B – A″) ---
  const formName = 'Song Form (A – A′ – B – A″)';
  const sectionByPhrase: SectionId[] = ['A', 'A', "A'", "A'", 'B', 'B', "A''", "A''"];
  const phraseEnergies = [
    [0.35, 0.42, 0.52, 0.45],
    [0.45, 0.55, 0.68, 0.5],
    [0.45, 0.55, 0.65, 0.52],
    [0.52, 0.62, 0.75, 0.55],
    [0.65, 0.75, 0.85, 0.7],
    [0.72, 0.82, 0.95, 0.75],
    [0.55, 0.65, 0.75, 0.58],
    [0.6, 0.72, 0.85, 0.4]
  ];

  for (let i = 0; i < 32; i++) {
    const phraseIndex = Math.floor(i / 4);
    const phrasePos = i % 4;
    const isFinal = i === 31;
    const sectionId = sectionByPhrase[phraseIndex];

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
      if (phraseIndex === 7) cadenceType = 'authentic';
      else if (phraseIndex === 1 || phraseIndex === 3) cadenceType = 'authentic';
      else cadenceType = 'half';
    }

    // In 32-bar form, optionally give the first 4-bar B phrase (bars 17-20, start of Page 2!) to LH melody
    const handRole: HandRole =
      useLhMelodyInB && phraseIndex === 4 ? 'lh-melody' : baseHandRole;

    blueprints.push(
      makeBlueprint(
        i + 1,
        sectionId,
        phraseIndex,
        phrasePos,
        motivicRole,
        cadenceType,
        handRole,
        phraseEnergies[phraseIndex][phrasePos],
        isFinal
      )
    );
  }

  return { formName, blueprints };
}
