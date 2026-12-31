import { MusicPiece, NoteData, NotePitch, TimeSignature } from './types';
import { DIVISIONS_PER_QUARTER, DURATION_SPECS } from './durationUtils';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// Compute key-signature default alteration for each diatonic step (C..B)
const SHARP_ORDER: NotePitch['step'][] = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
const FLAT_ORDER: NotePitch['step'][] = ['B', 'E', 'A', 'D', 'G', 'C', 'F'];

function getKeySigStepAlter(step: NotePitch['step'], fifths: number): number {
  if (fifths > 0) {
    return SHARP_ORDER.slice(0, fifths).includes(step) ? 1 : 0;
  }
  if (fifths < 0) {
    return FLAT_ORDER.slice(0, Math.abs(fifths)).includes(step) ? -1 : 0;
  }
  return 0;
}

function alterToAccidentalName(alter: number): string {
  if (alter === 1) return 'sharp';
  if (alter === -1) return 'flat';
  if (alter === 2) return 'double-sharp';
  if (alter === -2) return 'flat-flat';
  return 'natural';
}

function isRegularBeamable(note: NoteData): boolean {
  return (
    !note.isRest &&
    (note.duration === 'eighth' ||
      note.duration === 'sixteenth' ||
      note.duration === 'dotted-eighth')
  );
}

/**
 * Dynamically computes standard musical beam groupings for 4/4, 3/4, 2/4, and 6/8,
 * keeping eighth-note triplets strictly beamed within their own 3-note tuplet group.
 */
function applyAutomaticBeaming(
  rawNotes: NoteData[],
  timeSignature: TimeSignature,
  isPickup: boolean = false
): NoteData[] {
  const notes = rawNotes.map(n => ({ ...n, beam: undefined as NoteData['beam'] }));

  // 1. Beam triplet groups strictly as self-contained 3-note units
  let iTriplet = 0;
  while (iTriplet < notes.length) {
    if (notes[iTriplet].duration === 'eighth-triplet') {
      const start = iTriplet;
      while (iTriplet < notes.length && notes[iTriplet].duration === 'eighth-triplet') {
        iTriplet++;
      }
      const len = iTriplet - start;
      // Group in chunks of 3 (each chunk = 1 quarter beat)
      for (let chunk = 0; chunk + 2 < len; chunk += 3) {
        const a = start + chunk;
        const b = a + 1;
        const c = a + 2;
        if (!notes[a].isRest && !notes[b].isRest && !notes[c].isRest) {
          notes[a].beam = [{ number: 1, value: 'begin' }];
          notes[b].beam = [{ number: 1, value: 'continue' }];
          notes[c].beam = [{ number: 1, value: 'end' }];
        }
      }
    } else {
      iTriplet++;
    }
  }

  // 2. Beam regular subdivisions within metric beat groups
  let currentOffset = 0;
  const offsets = notes.map(n => {
    const start = currentOffset;
    const end = start + DURATION_SPECS[n.duration].quarterBeats;
    currentOffset = end;
    return { start, end };
  });

  if (isPickup) {
    // Pickup bar: beam contiguous regular beamable notes (e.g. two pickup eighths)
    const run: number[] = [];
    for (let i = 0; i < notes.length; i++) {
      if (isRegularBeamable(notes[i])) run.push(i);
    }
    if (run.length >= 2) {
      run.forEach((noteIdx, pos) => {
        const val: 'begin' | 'continue' | 'end' =
          pos === 0 ? 'begin' : pos === run.length - 1 ? 'end' : 'continue';
        notes[noteIdx].beam = [{ number: 1, value: val }];
      });
    }
    return notes;
  }

  let groupSize = 1.0;
  if (timeSignature.name === '6/8') {
    groupSize = 1.5;
  } else if (timeSignature.name === '4/4') {
    groupSize = 2.0;
  }

  const totalQuarterBeats = timeSignature.beats * (4 / timeSignature.beatType);
  const numGroups = Math.round(totalQuarterBeats / groupSize);
  const EPS = 1e-4;

  for (let g = 0; g < numGroups; g++) {
    const gStart = g * groupSize;
    const gEnd = (g + 1) * groupSize;

    let run: number[] = [];
    const flushRun = () => {
      if (run.length >= 2) {
        run.forEach((noteIdx, pos) => {
          const val: 'begin' | 'continue' | 'end' =
            pos === 0 ? 'begin' : pos === run.length - 1 ? 'end' : 'continue';
          notes[noteIdx].beam = [{ number: 1, value: val }];
        });

        let subRun: number[] = [];
        const flushSubRun = () => {
          if (subRun.length >= 2) {
            subRun.forEach((noteIdx, pos) => {
              const val: 'begin' | 'continue' | 'end' =
                pos === 0 ? 'begin' : pos === subRun.length - 1 ? 'end' : 'continue';
              notes[noteIdx].beam = [...(notes[noteIdx].beam || []), { number: 2, value: val }];
            });
          } else if (subRun.length === 1) {
            const idx = subRun[0];
            const posInRun = run.indexOf(idx);
            if (posInRun > 0 && notes[run[posInRun - 1]].duration === 'dotted-eighth') {
              notes[idx].beam = [...(notes[idx].beam || []), { number: 2, value: 'end' }];
            }
          }
          subRun = [];
        };

        for (const noteIdx of run) {
          if (notes[noteIdx].duration === 'sixteenth') {
            subRun.push(noteIdx);
          } else {
            flushSubRun();
          }
        }
        flushSubRun();
      }
      run = [];
    };

    for (let i = 0; i < notes.length; i++) {
      const off = offsets[i];
      const insideGroup = off.start >= gStart - EPS && off.end <= gEnd + EPS;
      if (insideGroup && isRegularBeamable(notes[i])) {
        run.push(i);
      } else {
        flushRun();
      }
    }
    flushRun();
  }

  return notes;
}

function resolvePitchList(note: NoteData): NotePitch[] {
  if (note.isRest) return [];
  if (note.pitches && note.pitches.length > 0) {
    return [...note.pitches].sort((a, b) => a.midi - b.midi);
  }
  if (note.pitch) return [note.pitch];
  return [];
}

function compileSingleNoteElement(
  pitch: NotePitch | null,
  note: NoteData,
  voice: number,
  staff: number,
  isChordMember: boolean,
  accidentalState: Map<string, number>,
  prevBarAltered: Map<string, number>,
  currentBarAltered: Map<string, number>,
  keyFifths: number
): string {
  const { divisions, xmlType, hasDot, isTriplet } = DURATION_SPECS[note.duration];

  let xml = '      <note>\n';

  if (isChordMember) {
    xml += '        <chord/>\n';
  }

  let accidentalTag: { name: string; cautionary: boolean } | null = null;

  if (!pitch) {
    xml += '        <rest/>\n';
  } else {
    const alter = pitch.alter || 0;
    const stateKey = `${pitch.step}${pitch.octave}`;
    const keySigAlter = getKeySigStepAlter(pitch.step, keyFifths);
    const hasBarState = accidentalState.has(stateKey);
    const activeAlter = hasBarState ? accidentalState.get(stateKey)! : keySigAlter;

    if (alter !== activeAlter) {
      accidentalTag = { name: alterToAccidentalName(alter), cautionary: false };
      accidentalState.set(stateKey, alter);
    } else if (!hasBarState && alter === keySigAlter && prevBarAltered.has(stateKey)) {
      // Courtesy accidental: pitch returns to key signature in the measure immediately following an alteration
      accidentalTag = { name: alterToAccidentalName(alter), cautionary: true };
      accidentalState.set(stateKey, alter);
    }

    if (alter !== keySigAlter) {
      currentBarAltered.set(stateKey, alter);
    }

    xml += '        <pitch>\n';
    xml += `          <step>${pitch.step}</step>\n`;
    if (alter !== 0) {
      xml += `          <alter>${alter}</alter>\n`;
    }
    xml += `          <octave>${pitch.octave}</octave>\n`;
    xml += '        </pitch>\n';
  }

  xml += `        <duration>${divisions}</duration>\n`;

  // Tie playback markers (on all noteheads of a tied chord/note)
  if (pitch && note.tie) {
    if (note.tie === 'stop' || note.tie === 'continue') {
      xml += '        <tie type="stop"/>\n';
    }
    if (note.tie === 'start' || note.tie === 'continue') {
      xml += '        <tie type="start"/>\n';
    }
  }

  xml += `        <voice>${voice}</voice>\n`;
  xml += `        <type>${xmlType}</type>\n`;
  if (hasDot) {
    xml += '        <dot/>\n';
  }
  if (accidentalTag) {
    xml += accidentalTag.cautionary
      ? `        <accidental cautionary="yes">${accidentalTag.name}</accidental>\n`
      : `        <accidental>${accidentalTag.name}</accidental>\n`;
  }
  if (isTriplet) {
    xml += '        <time-modification>\n';
    xml += '          <actual-notes>3</actual-notes>\n';
    xml += '          <normal-notes>2</normal-notes>\n';
    xml += '        </time-modification>\n';
  }
  xml += `        <staff>${staff}</staff>\n`;

  // Beam markers (only on primary notehead of chord)
  if (!isChordMember && note.beam && note.beam.length > 0) {
    note.beam.forEach(b => {
      xml += `        <beam number="${b.number}">${b.value}</beam>\n`;
    });
  }

  // Notations: ties, slurs, tuplets, articulations
  const hasTieNotation = Boolean(pitch && note.tie);
  const hasSlurNotation = !isChordMember && Boolean(note.slurStart || note.slurStop);
  const hasTupletNotation = !isChordMember && Boolean(note.tuplet);
  const hasArticulations =
    !isChordMember && Boolean(note.articulations && note.articulations.length > 0);

  if (hasTieNotation || hasSlurNotation || hasTupletNotation || hasArticulations) {
    xml += '        <notations>\n';
    if (hasTieNotation) {
      if (note.tie === 'stop' || note.tie === 'continue') {
        xml += '          <tied type="stop"/>\n';
      }
      if (note.tie === 'start' || note.tie === 'continue') {
        xml += '          <tied type="start"/>\n';
      }
    }
    if (hasSlurNotation) {
      if (note.slurStart) xml += '          <slur type="start" number="1"/>\n';
      if (note.slurStop) xml += '          <slur type="stop" number="1"/>\n';
    }
    if (hasTupletNotation && note.tuplet) {
      xml +=
        note.tuplet === 'start'
          ? '          <tuplet type="start" bracket="no"/>\n'
          : '          <tuplet type="stop"/>\n';
    }
    if (hasArticulations && note.articulations) {
      xml += '          <articulations>\n';
      for (const art of note.articulations) {
        xml += `            <${art}/>\n`;
      }
      xml += '          </articulations>\n';
    }
    xml += '        </notations>\n';
  }

  xml += '      </note>\n';
  return xml;
}

function compileNoteDataXml(
  note: NoteData,
  voice: number,
  staff: number,
  accidentalState: Map<string, number>,
  prevBarAltered: Map<string, number>,
  currentBarAltered: Map<string, number>,
  keyFifths: number
): string {
  const pitches = resolvePitchList(note);
  if (pitches.length === 0) {
    return compileSingleNoteElement(
      null,
      note,
      voice,
      staff,
      false,
      accidentalState,
      prevBarAltered,
      currentBarAltered,
      keyFifths
    );
  }

  let xml = '';
  pitches.forEach((p, idx) => {
    xml += compileSingleNoteElement(
      p,
      note,
      voice,
      staff,
      idx > 0,
      accidentalState,
      prevBarAltered,
      currentBarAltered,
      keyFifths
    );
  });
  return xml;
}

export function compileMusicXml(piece: MusicPiece): string {
  let xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
  xml +=
    '<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">\n';
  xml += '<score-partwise version="3.1">\n';

  // Work Header
  xml += '  <work>\n';
  xml += `    <work-title>${escapeXml(piece.title)}</work-title>\n`;
  xml += '  </work>\n';
  xml += '  <identification>\n';
  xml += `    <creator type="composer">${escapeXml(piece.composer)}</creator>\n`;
  xml += '  </identification>\n';

  // Part List
  xml += '  <part-list>\n';
  xml += '    <score-part id="P1">\n';
  xml += '      <part-name>Piano</part-name>\n';
  xml += '    </score-part>\n';
  xml += '  </part-list>\n';

  // Part P1
  xml += '  <part id="P1">\n';

  const totalMeasures = piece.measures.length;
  let prevTrebleAltered = new Map<string, number>();
  let prevBassAltered = new Map<string, number>();

  piece.measures.forEach((measure, idx) => {
    const isFirst = idx === 0;
    const isLast = idx === totalMeasures - 1;
    const implicitAttr = measure.isPickup ? ' implicit="yes"' : '';
    xml += `    <measure number="${measure.measureNumber}"${implicitAttr}>\n`;

    if (measure.systemBreak && !isFirst) {
      xml += '      <print new-system="yes"/>\n';
    }

    // Measure attributes (First measure setup)
    if (isFirst) {
      xml += '      <attributes>\n';
      xml += `        <divisions>${DIVISIONS_PER_QUARTER}</divisions>\n`;
      xml += '        <key>\n';
      xml += `          <fifths>${piece.keyFifths}</fifths>\n`;
      xml += '        </key>\n';
      xml += '        <time>\n';
      xml += `          <beats>${piece.timeSignature.beats}</beats>\n`;
      xml += `          <beat-type>${piece.timeSignature.beatType}</beat-type>\n`;
      xml += '        </time>\n';
      xml += '        <staves>2</staves>\n';
      xml += '        <clef number="1">\n';
      xml += '          <sign>G</sign>\n';
      xml += '          <line>2</line>\n';
      xml += '        </clef>\n';
      xml += '        <clef number="2">\n';
      xml += '          <sign>F</sign>\n';
      xml += '          <line>4</line>\n';
      xml += '        </clef>\n';
      xml += '      </attributes>\n';
    }

    // Tempo expression text
    if (measure.tempoMarker) {
      xml += '      <direction placement="above">\n';
      xml += '        <direction-type>\n';
      xml += `          <words font-weight="bold">${escapeXml(measure.tempoMarker)}</words>\n`;
      xml += '        </direction-type>\n';
      xml += '        <staff>1</staff>\n';
      xml += '      </direction>\n';
    }

    // Metronome mark on the opening measure
    if (isFirst && piece.tempo) {
      xml += '      <direction placement="above">\n';
      xml += '        <direction-type>\n';
      xml += '          <metronome parentheses="yes">\n';
      xml += '            <beat-unit>quarter</beat-unit>\n';
      if (piece.timeSignature.name === '6/8') {
        xml += '            <beat-unit-dot/>\n';
      }
      xml += `            <per-minute>${piece.tempo}</per-minute>\n`;
      xml += '          </metronome>\n';
      xml += '        </direction-type>\n';
      xml += '        <staff>1</staff>\n';
      xml += `        <sound tempo="${piece.tempo}"/>\n`;
      xml += '      </direction>\n';
    }

    // Expressive italic text (e.g. rit., cantabile, espressivo)
    if (measure.expressionText) {
      xml += '      <direction placement="below">\n';
      xml += '        <direction-type>\n';
      xml += `          <words font-style="italic">${escapeXml(measure.expressionText)}</words>\n`;
      xml += '        </direction-type>\n';
      xml += '        <staff>1</staff>\n';
      xml += '      </direction>\n';
    }

    // Dynamic marker direction (placed between grand staves via staff 1 below)
    if (measure.dynamicMarker) {
      if (measure.dynamicMarker === 'crescendo' || measure.dynamicMarker === 'diminuendo') {
        xml += '      <direction placement="below">\n';
        xml += '        <direction-type>\n';
        xml += `          <wedge type="${measure.dynamicMarker}"/>\n`;
        xml += '        </direction-type>\n';
        xml += '        <staff>1</staff>\n';
        xml += '      </direction>\n';
      } else {
        xml += '      <direction placement="below">\n';
        xml += '        <direction-type>\n';
        xml += '          <dynamics>\n';
        xml += `            <${measure.dynamicMarker}/>\n`;
        xml += '          </dynamics>\n';
        xml += '        </direction-type>\n';
        xml += '        <staff>1</staff>\n';
        xml += '      </direction>\n';
      }
    }

    // Track accidentals independently per staff per measure (plus previous bar for courtesy accidentals)
    const trebleAccidentals = new Map<string, number>();
    const bassAccidentals = new Map<string, number>();
    const currTrebleAltered = new Map<string, number>();
    const currBassAltered = new Map<string, number>();

    // Apply automatic metric beaming to Treble Notes
    const beamedTrebleNotes = applyAutomaticBeaming(
      measure.trebleNotes,
      piece.timeSignature,
      Boolean(measure.isPickup)
    );

    // Treble Notes (Voice 1, Staff 1)
    let trebleTotalDivisions = 0;
    // OSMD draws a wedge through its stop note. End on the preceding
    // bar's last note so a line break cannot strand a wedge under p/mp.
    const closeHairpin = piece.measures[idx + 1]?.wedgeStop;
    beamedTrebleNotes.forEach((n, noteIndex) => {
      if (closeHairpin && noteIndex === beamedTrebleNotes.length - 1) {
        xml += '      <direction placement="below">\n';
        xml += '        <direction-type>\n';
        xml += '          <wedge type="stop"/>\n';
        xml += '        </direction-type>\n';
        xml += '        <staff>1</staff>\n';
        xml += '      </direction>\n';
      }
      const { divisions } = DURATION_SPECS[n.duration];
      trebleTotalDivisions += divisions;
      xml += compileNoteDataXml(
        n,
        1,
        1,
        trebleAccidentals,
        prevTrebleAltered,
        currTrebleAltered,
        piece.keyFifths
      );
    });

    // Backup to start of measure for Bass Clef
    xml += `      <backup>\n        <duration>${trebleTotalDivisions}</duration>\n      </backup>\n`;

    // Pedal start/change marker right at beat 1 of Staff 2
    if (measure.pedal === 'start' || measure.pedal === 'change') {
      xml += '      <direction placement="below">\n';
      xml += '        <direction-type>\n';
      xml += `          <pedal type="${measure.pedal}" line="yes"/>\n`;
      xml += '        </direction-type>\n';
      xml += '        <staff>2</staff>\n';
      xml += '      </direction>\n';
    }

    // Apply automatic metric beaming to Bass Notes
    const beamedBassNotes = applyAutomaticBeaming(
      measure.bassNotes,
      piece.timeSignature,
      Boolean(measure.isPickup)
    );

    // Bass Notes (Voice 2, Staff 2)
    beamedBassNotes.forEach(n => {
      xml += compileNoteDataXml(
        n,
        2,
        2,
        bassAccidentals,
        prevBassAltered,
        currBassAltered,
        piece.keyFifths
      );
    });

    // Pedal stop marker at the end of Staff 2 so the bracket covers the full measure
    if (measure.pedal === 'stop') {
      xml += '      <direction placement="below">\n';
      xml += '        <direction-type>\n';
      xml += '          <pedal type="stop" line="yes"/>\n';
      xml += '        </direction-type>\n';
      xml += '        <staff>2</staff>\n';
      xml += '      </direction>\n';
    }

    prevTrebleAltered = currTrebleAltered;
    prevBassAltered = currBassAltered;

    // Final double barline on last measure
    if (isLast) {
      xml += '      <barline location="right">\n';
      xml += '        <bar-style>light-heavy</bar-style>\n';
      xml += '      </barline>\n';
    }

    xml += '    </measure>\n';
  });

  xml += '  </part>\n';
  xml += '</score-partwise>\n';
  return xml;
}
