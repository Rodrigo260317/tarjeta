/*
Genera un MIDI (.mid) ambiental navideño (>60s) con estilo elegante:
- Piano (ch 1): arpegios suaves
- Cuerdas (ch 2): pad sostenido
- Glockenspiel (ch 3): acentos ligeros

Uso (Windows / PowerShell, desde esta carpeta):
  node .\generate_midi.js

Salida:
  navidad_ambiental_rodrigo.mid
*/

const fs = require('fs');
const path = require('path');

// --- MIDI helpers ---
function u16be(n) {
  return [(n >> 8) & 0xff, n & 0xff];
}

function u32be(n) {
  return [(n >> 24) & 0xff, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
}

function ascii(str) {
  return Array.from(Buffer.from(str, 'ascii'));
}

function varLen(value) {
  // Variable length quantity
  let buffer = value & 0x7f;
  const bytes = [];
  while ((value >>= 7)) {
    buffer <<= 8;
    buffer |= (value & 0x7f) | 0x80;
  }
  while (true) {
    bytes.push(buffer & 0xff);
    if (buffer & 0x80) buffer >>= 8;
    else break;
  }
  return bytes;
}

function chunk(type, dataBytes) {
  return [...ascii(type), ...u32be(dataBytes.length), ...dataBytes];
}

function metaEvent(delta, type, data) {
  return [...varLen(delta), 0xff, type, ...varLen(data.length), ...data];
}

function midiEvent(delta, status, data) {
  return [...varLen(delta), status, ...data];
}

function noteNumber(note) {
  // note: e.g. "C4", "F#4", "Bb3"
  const m = /^([A-Ga-g])([#b]?)(-?\d+)$/.exec(note.trim());
  if (!m) throw new Error(`Nota inválida: ${note}`);
  const letter = m[1].toUpperCase();
  const accidental = m[2];
  const octave = Number(m[3]);

  const base = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[letter];
  const acc = accidental === '#' ? 1 : accidental === 'b' ? -1 : 0;
  // MIDI: C4 = 60
  return 12 * (octave + 1) + base + acc;
}

function buildTrack(eventsAbs) {
  // eventsAbs: [{ tick, bytes }] with bytes NOT including delta
  const sorted = [...eventsAbs].sort((a, b) => a.tick - b.tick);
  const out = [];
  let lastTick = 0;
  for (const ev of sorted) {
    const delta = ev.tick - lastTick;
    out.push(...varLen(delta), ...ev.bytes);
    lastTick = ev.tick;
  }
  // End of track
  out.push(...varLen(0), 0xff, 0x2f, 0x00);
  return out;
}

function addProgramChange(events, tick, channel0, program0) {
  events.push({ tick, bytes: [0xc0 | (channel0 & 0x0f), program0 & 0x7f] });
}

function addControlChange(events, tick, channel0, cc, value) {
  events.push({ tick, bytes: [0xb0 | (channel0 & 0x0f), cc & 0x7f, value & 0x7f] });
}

function addNote(events, tick, channel0, note, durationTicks, velocity) {
  const nn = typeof note === 'number' ? note : noteNumber(note);
  const ch = channel0 & 0x0f;
  const vel = Math.max(1, Math.min(127, velocity));
  events.push({ tick, bytes: [0x90 | ch, nn & 0x7f, vel] });
  events.push({ tick: tick + durationTicks, bytes: [0x80 | ch, nn & 0x7f, 0x00] });
}

// --- Composition ---
const TPB = 480; // ticks per beat
const BPM = 58;  // lento, lobby elegante
const TEMPO_US_PER_QN = Math.round(60_000_000 / BPM);

// 16 compases * 4 beats = 64 beats; a ~58 bpm => ~66s
const BARS = 16;
const BEATS_PER_BAR = 4;

function ticks(beats) {
  return Math.round(beats * TPB);
}

// Progresión suave (en C mayor para evitar accidentales):
// | C | G | Am | F | C | G | F | G |
// | C | G | Am | F | Dm | G | C | C |
const chords = [
  ['C4', 'E4', 'G4'],
  ['G3', 'B3', 'D4'],
  ['A3', 'C4', 'E4'],
  ['F3', 'A3', 'C4'],
  ['C4', 'E4', 'G4'],
  ['G3', 'B3', 'D4'],
  ['F3', 'A3', 'C4'],
  ['G3', 'B3', 'D4'],
  ['C4', 'E4', 'G4'],
  ['G3', 'B3', 'D4'],
  ['A3', 'C4', 'E4'],
  ['F3', 'A3', 'C4'],
  ['D3', 'F3', 'A3'],
  ['G3', 'B3', 'D4'],
  ['C4', 'E4', 'G4'],
  ['C4', 'E4', 'G4'],
];

// Motivos (inspiración navideña: feeling "Noche de Paz" / "Noel")
// Nota: arreglo original/propio (evita copiar literal compases completos).
const bellMotif = [
  // 8 compases: motivo A (sereno)
  { bar: 0, seq: [['G5', 1.5], ['A5', 0.5], ['G5', 1], ['E5', 1]] },
  { bar: 1, seq: [['G5', 1.5], ['A5', 0.5], ['G5', 1], ['E5', 1]] },
  { bar: 2, seq: [['D6', 2], ['D6', 1], ['B5', 1]] },
  { bar: 3, seq: [['C6', 2], ['C6', 1], ['G5', 1]] },
  { bar: 4, seq: [['A5', 2], ['A5', 1], ['C6', 1]] },
  { bar: 5, seq: [['B5', 1.5], ['A5', 0.5], ['G5', 2]] },
  { bar: 6, seq: [['A5', 2], ['G5', 1], ['E5', 1]] },
  { bar: 7, seq: [['G5', 2], ['E5', 1], ['C5', 1]] },

  // 8 compases: motivo B (cierre elegante)
  { bar: 8, seq: [['E5', 1], ['F5', 1], ['G5', 2]] },
  { bar: 9, seq: [['G5', 1], ['A5', 1], ['G5', 2]] },
  { bar: 10, seq: [['E5', 1], ['D5', 1], ['C5', 2]] },
  { bar: 11, seq: [['D5', 1], ['E5', 1], ['G5', 2]] },
  { bar: 12, seq: [['A5', 2], ['G5', 1], ['E5', 1]] },
  { bar: 13, seq: [['F5', 2], ['E5', 1], ['D5', 1]] },
  { bar: 14, seq: [['E5', 2], ['D5', 1], ['C5', 1]] },
  { bar: 15, seq: [['C5', 4]] },
];

function compose() {
  // Track 0: meta
  const meta = [];
  // Track name
  meta.push({ tick: 0, bytes: [0xff, 0x03, ...varLen(ascii('Navidad Ambiental (Rodrigo)').length), ...ascii('Navidad Ambiental (Rodrigo)')] });
  // Tempo
  meta.push({ tick: 0, bytes: [0xff, 0x51, 0x03, (TEMPO_US_PER_QN >> 16) & 0xff, (TEMPO_US_PER_QN >> 8) & 0xff, TEMPO_US_PER_QN & 0xff] });
  // Time signature 4/4
  meta.push({ tick: 0, bytes: [0xff, 0x58, 0x04, 0x04, 0x02, 0x18, 0x08] });
  // Key signature C major
  meta.push({ tick: 0, bytes: [0xff, 0x59, 0x02, 0x00, 0x00] });

  // Track 1: Piano (ch 0)
  const piano = [];
  addProgramChange(piano, 0, 0, 0); // Acoustic Grand
  // Volumen bajo, un poco de reverb vía CC91, y sustain moderado
  addControlChange(piano, 0, 0, 7, 70);
  addControlChange(piano, 0, 0, 91, 40);
  addControlChange(piano, 0, 0, 64, 50);

  // Track 2: Strings (ch 1)
  const strings = [];
  addProgramChange(strings, 0, 1, 48); // String Ensemble 1
  addControlChange(strings, 0, 1, 7, 55);
  addControlChange(strings, 0, 1, 91, 55);

  // Track 3: Glockenspiel (ch 2)
  const bells = [];
  addProgramChange(bells, 0, 2, 9); // Glockenspiel
  addControlChange(bells, 0, 2, 7, 60);
  addControlChange(bells, 0, 2, 91, 35);

  for (let bar = 0; bar < BARS; bar++) {
    const barStart = ticks(bar * BEATS_PER_BAR);
    const chord = chords[bar % chords.length];

    // Strings: acorde sostenido 1 compás completo (muy suave)
    for (const n of chord) {
      addNote(strings, barStart, 1, n, ticks(4), 34);
    }

    // Piano: arpegio (8avos) + bajo suave
    // Bajo en el primer beat (octava abajo)
    const root = chord[0];
    const rootNum = noteNumber(root) - 12;
    addNote(piano, barStart, 0, rootNum, ticks(1.25), 42);

    // Arpegios en 8avos con variación
    const arp = [chord[0], chord[1], chord[2], chord[1]];
    for (let i = 0; i < 8; i++) {
      const t = barStart + ticks(i * 0.5);
      const note = arp[i % arp.length];
      addNote(piano, t, 0, note, ticks(0.45), 48);
    }

    // Glockenspiel: acentos según motivo
    const motif = bellMotif.find((m) => m.bar === bar);
    if (motif) {
      let local = 0;
      for (const [n, beats] of motif.seq) {
        addNote(bells, barStart + ticks(local), 2, n, ticks(Math.min(0.9, beats)), 58);
        local += beats;
      }
    }
  }

  return { meta, piano, strings, bells };
}

function buildMidi() {
  const { meta, piano, strings, bells } = compose();

  const header = chunk('MThd', [
    ...u16be(1), // format 1
    ...u16be(4), // tracks
    ...u16be(TPB),
  ]);

  const track0 = chunk('MTrk', buildTrack(meta));
  const track1 = chunk('MTrk', buildTrack(piano));
  const track2 = chunk('MTrk', buildTrack(strings));
  const track3 = chunk('MTrk', buildTrack(bells));

  return Buffer.from([...header, ...track0, ...track1, ...track2, ...track3]);
}

function main() {
  const out = buildMidi();
  const outPath = path.join(__dirname, 'navidad_ambiental_rodrigo.mid');
  fs.writeFileSync(outPath, out);
  console.log('OK ->', outPath);
  console.log('Duración aprox:', `${Math.round((BARS * BEATS_PER_BAR) * (60 / BPM))}s`, `(BPM=${BPM}, compases=${BARS})`);
  console.log('Sugerencia web: reprodúcelo en loop con SoundFont y volumen bajo.');
}

main();
