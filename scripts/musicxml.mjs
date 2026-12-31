import { DOMParser } from '@xmldom/xmldom';
import JSZip from 'jszip';

function documentRoot(xml, name) {
  if (/<!ENTITY/i.test(xml)) throw Error('Unsupported XML entity declarations');
  const root = new DOMParser({ onError: (_, message) => { throw Error(message); } })
    .parseFromString(xml, 'application/xml').documentElement;
  if (root.localName !== name) throw Error('Expected ' + name);
  return root;
}

const children = node => Array.from(node.childNodes).filter(n => n.nodeType === 1);
const child = (node, name) => children(node).find(n => n.localName === name);
const value = (node, name) => child(node, name)?.textContent.trim();
function positive(text) {
  const n = Number(text);
  if (!Number.isSafeInteger(n) || n < 1) throw Error('Invalid MusicXML timing: ' + text);
  return n;
}
const gcd = (a, b) => b ? gcd(b, a % b) : a;

export async function readMusicXml(bytes) {
  let xml;
  if (bytes[0] === 80 && bytes[1] === 75) {
    const zip = await JSZip.loadAsync(bytes);
    const manifest = await zip.file('META-INF/container.xml')?.async('string');
    if (!manifest) throw Error('Missing MXL container');
    const root = documentRoot(manifest, 'container');
    const path = root.getElementsByTagNameNS('*', 'rootfile')[0]?.getAttribute('full-path');
    if (!path || !zip.file(path)) throw Error('Missing MXL root score');
    xml = await zip.file(path).async('string');
  } else xml = bytes.toString('utf8');

  const root = documentRoot(xml, 'score-partwise');
  const parts = children(root).filter(n => n.localName === 'part');
  if (parts.length !== 1) throw Error('Expected a single two-staff piano part');
  // Use one integer clock even when the divisions change between measures.
  const ppq = Array.from(parts[0].getElementsByTagNameNS('*', 'divisions')).reduce((a, node) => {
    const b = positive(node.textContent);
    return positive(a / gcd(a, b) * b);
  }, 12);
  const grid = [], notes = [[], []], ties = new Map();
  let unit, meter, size, start = 0;
  for (const measure of children(parts[0]).filter(n => n.localName === 'measure')) {
    const writtenNumber = measure.getAttribute('number');
    let cursor = 0, ticks = 0, previous;
    for (const item of children(measure)) {
      const tag = item.localName;
      if (tag === 'attributes') {
        const divisions = value(item, 'divisions');
        if (divisions) unit = ppq / positive(divisions);
        const time = child(item, 'time');
        if (time) {
          if (cursor || children(time).filter(n => n.localName === 'beats').length !== 1)
            throw Error('Unsupported meter at ' + writtenNumber);
          const beats = positive(value(time, 'beats')), type = positive(value(time, 'beat-type'));
          meter = beats + '/' + type;
          size = positive(ppq * beats * 4 / type);
        }
        continue;
      }
      if (!['note', 'backup', 'forward'].includes(tag) || child(item, 'grace')) continue;
      const length = positive(positive(value(item, 'duration')) * unit);
      if (tag !== 'note') {
        cursor += tag === 'backup' ? -length : length;
        if (cursor < 0) throw Error('Backup before measure ' + writtenNumber);
        ticks = Math.max(ticks, cursor);
        previous = undefined;
        continue;
      }
      if (!child(item, 'chord')) {
        previous = cursor;
        cursor += length;
      }
      if (previous === undefined) throw Error('Orphan chord at ' + writtenNumber);
      ticks = Math.max(ticks, previous + length);
      if (child(item, 'rest')) continue;
      const staff = Number(value(item, 'staff') ?? 1);
      const p = child(item, 'pitch');
      if (!p || ![1, 2].includes(staff)) throw Error('Unsupported staff or note at ' + writtenNumber);
      const step = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[value(p, 'step')];
      const pitch = 12 * (Number(value(p, 'octave')) + 1) + step + Number(value(p, 'alter') ?? 0);
      if (!Number.isInteger(pitch) || pitch < 0 || pitch > 127) throw Error('Invalid pitch');
      const tick = start + previous, end = tick + length;
      const key = [staff, value(item, 'voice') ?? '1', pitch].join('/');
      const tie = children(item).filter(n => n.localName === 'tie').map(n => n.getAttribute('type'));
      let note = { tick, end, pitch };
      if (tie.includes('stop')) {
        note = ties.get(key);
        if (note?.end !== tick) throw Error('Unmatched tie at ' + writtenNumber);
        note.end = end;
        ties.delete(key);
      } else notes[staff - 1].push(note);
      if (tie.includes('start')) ties.set(key, note);
    }
    if (!meter || !ticks || ticks > size) throw Error('Invalid measure ' + writtenNumber + ': ' + ticks + '/' + size);
    grid.push({ start, ticks, meter, complete: ticks === size, writtenNumber });
    start += ticks;
  }
  if (ties.size || notes.some(staff => !staff.length)) throw Error('Unclosed ties or missing staff');
  for (const staff of notes) staff.sort((a, b) => a.tick - b.tick);
  return { grid, notes, ppq };
}
