/**
 * Original chiptune compositions for Crimson Strike.
 *
 * Songs are described as a chord progression plus a hand-written lead line.
 * Arpeggios, bass lines and drums are generated from the chords using compact
 * 16-step patterns. Each bar is exactly sixteen 16th-note steps long.
 */

export type MusicId = 'title' | 'stage1' | 'stage2' | 'boss' | 'victory';
export type DrumName = 'kick' | 'snare' | 'hat' | 'openhat';
export type MusicWave = 'square' | 'triangle' | 'sawtooth' | 'sine' | 'noise';

export interface MusicEvent {
  step: number;
  duration: number; // in 16th-note steps
  freq?: number;
  drum?: DrumName;
}

export interface MusicChannelDef {
  wave: MusicWave;
  gain: number;
  events: MusicEvent[];
}

export interface MusicTrackDef {
  id: MusicId;
  bpm: number;
  steps: number;
  channels: MusicChannelDef[];
}

interface TrackSpec {
  id: MusicId;
  bpm: number;
  chords: string[];
  lead: string[];
  arp: string;
  bass: string;
  kick: string;
  snare: string;
  hats: string;
  openHats?: string;
  leadWave?: MusicWave;
  arpWave?: MusicWave;
  bassWave?: MusicWave;
  gains?: { lead?: number; arp?: number; bass?: number; drums?: number };
}

const NOTE_BASE: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

function midiOf(note: string): number {
  const match = /^([A-G])([#b]?)(-?\d+)$/.exec(note);
  if (!match) throw new Error(`Invalid note: ${note}`);
  const base = NOTE_BASE[match[1]];
  const accidental = match[2] === '#' ? 1 : match[2] === 'b' ? -1 : 0;
  return base + accidental + (Number(match[3]) + 1) * 12;
}

function freqOf(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

const QUALITIES: Record<string, number[]> = {
  '': [0, 4, 7],
  m: [0, 3, 7],
  '7': [0, 4, 7, 10],
  m7: [0, 3, 7, 10],
  maj7: [0, 4, 7, 11],
  sus4: [0, 5, 7],
  dim: [0, 3, 6],
};

interface ChordInfo {
  root: number;
  tones: number[];
}

function parseChord(symbol: string): ChordInfo {
  const match = /^([A-G][#b]?)(maj7|m7|sus4|dim|m|7)?$/.exec(symbol);
  if (!match) throw new Error(`Invalid chord: ${symbol}`);
  const quality = match[2] ?? '';
  const tones = QUALITIES[quality];
  if (!tones) throw new Error(`Unknown chord quality: ${symbol}`);
  return { root: midiOf(`${match[1]}3`), tones };
}

function tokensOf(text: string): string[] {
  return text.trim().split(/\s+/);
}

function degreeToMidi(chord: ChordInfo, degree: number, baseShift: number): number {
  const toneCount = chord.tones.length;
  const idx = ((degree % toneCount) + toneCount) % toneCount;
  const octave = Math.floor(degree / toneCount);
  return chord.root + baseShift + chord.tones[idx] + octave * 12;
}

const DRUM_CHARS: Record<string, DrumName> = {
  k: 'kick',
  s: 'snare',
  h: 'hat',
  o: 'openhat',
};

function parseDrumPattern(pattern: string, bar: number): MusicEvent[] {
  const tokens = tokensOf(pattern);
  if (tokens.length !== 16) throw new Error(`Drum pattern must have 16 steps, got ${tokens.length}`);
  const events: MusicEvent[] = [];
  tokens.forEach((token, i) => {
    if (token === '.') return;
    for (const char of token) {
      const drum = DRUM_CHARS[char];
      if (!drum) throw new Error(`Unknown drum character: ${char}`);
      events.push({ step: bar * 16 + i, duration: 1, drum });
    }
  });
  return events;
}

function parseLeadBar(barText: string, bar: number): MusicEvent[] {
  const tokens = tokensOf(barText);
  if (tokens.length !== 16) {
    throw new Error(`Lead bar ${bar + 1} must have 16 tokens, got ${tokens.length}: ${barText}`);
  }
  const events: MusicEvent[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token === '.' || token === '-') continue;
    let duration = 1;
    while (i + duration < tokens.length && tokens[i + duration] === '-') duration++;
    events.push({ step: bar * 16 + i, duration, freq: freqOf(midiOf(token)) });
    i += duration - 1;
  }
  return events;
}

function parseStepDegrees(
  pattern: string,
  bar: number,
  chord: ChordInfo,
  baseShift: number,
  allowSustain: boolean,
): MusicEvent[] {
  const tokens = tokensOf(pattern);
  if (tokens.length !== 16) throw new Error(`Pattern must have 16 tokens, got ${tokens.length}: ${pattern}`);
  const events: MusicEvent[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token === '.' || token === '-') continue;
    const degree = Number(token);
    if (!Number.isInteger(degree) || degree < 0) throw new Error(`Invalid degree token: ${token}`);
    let duration = 1;
    if (allowSustain) {
      while (i + duration < tokens.length && tokens[i + duration] === '-') duration++;
    }
    events.push({
      step: bar * 16 + i,
      duration,
      freq: freqOf(degreeToMidi(chord, degree, baseShift)),
    });
    if (allowSustain) i += duration - 1;
  }
  return events;
}

function buildTrack(spec: TrackSpec): MusicTrackDef {
  const bars = spec.chords.length;
  if (spec.lead.length !== bars) throw new Error(`${spec.id}: lead has ${spec.lead.length} bars, expected ${bars}`);
  const leadEvents: MusicEvent[] = [];
  const arpEvents: MusicEvent[] = [];
  const bassEvents: MusicEvent[] = [];
  const drumEvents: MusicEvent[] = [];

  spec.chords.forEach((chordSymbol, bar) => {
    const chord = parseChord(chordSymbol);
    leadEvents.push(...parseLeadBar(spec.lead[bar], bar));
    arpEvents.push(...parseStepDegrees(spec.arp, bar, chord, 12, false));
    bassEvents.push(...parseStepDegrees(spec.bass, bar, chord, -12, true));
    drumEvents.push(...parseDrumPattern(spec.kick, bar));
    drumEvents.push(...parseDrumPattern(spec.snare, bar));
    drumEvents.push(...parseDrumPattern(spec.hats, bar));
    if (spec.openHats) drumEvents.push(...parseDrumPattern(spec.openHats, bar));
  });

  const gains = {
    lead: spec.gains?.lead ?? 0.11,
    arp: spec.gains?.arp ?? 0.042,
    bass: spec.gains?.bass ?? 0.16,
    drums: spec.gains?.drums ?? 0.18,
  };

  return {
    id: spec.id,
    bpm: spec.bpm,
    steps: bars * 16,
    channels: [
      { wave: spec.leadWave ?? 'square', gain: gains.lead, events: leadEvents },
      { wave: spec.arpWave ?? 'square', gain: gains.arp, events: arpEvents },
      { wave: spec.bassWave ?? 'triangle', gain: gains.bass, events: bassEvents },
      { wave: 'noise', gain: gains.drums, events: drumEvents },
    ],
  };
}

/* ------------------------------------------------------------------ */
/*  Compositions                                                       */
/* ------------------------------------------------------------------ */

const titleSpec: TrackSpec = {
  id: 'title',
  bpm: 96,
  chords: ['Am', 'F', 'C', 'G', 'Am', 'F', 'E', 'Am'],
  lead: [
    'E4 - - -  A4 - - -  C5 - - -  B4 - A4 -',
    'A4 - - -  - - - -  F4 - - -  A4 - C5 -',
    'G4 - - -  E4 - - -  G4 - - -  C5 - B4 -',
    'B4 - - -  - - - -  D5 - - -  B4 - G4 -',
    'E5 - - -  D5 - - -  C5 - - -  A4 - - -',
    'A4 - - -  C5 - - -  F5 - - -  E5 - - -',
    'E5 - - -  D5 - - -  B4 - - -  G#4 - - -',
    'A4 - - -  - - - -  . . . .  . . . .',
  ],
  arp: '0 . 1 . 2 . 3 . 2 . 1 . 0 . 1 .',
  bass: '0 - - - 0 - - - 2 - - - 3 - - -',
  kick: 'k . . . . . . . k . . . . . . .',
  snare: '. . . . . . . . . . . . s . . .',
  hats: 'h . . . h . . . h . . . h . . .',
  openHats: '. . . . . . . . . . . . . . o .',
  gains: { lead: 0.1, arp: 0.04, bass: 0.15, drums: 0.12 },
};

const stage1Spec: TrackSpec = {
  id: 'stage1',
  bpm: 150,
  chords: ['Am', 'Am', 'F', 'G', 'Am', 'C', 'F', 'G', 'Dm', 'F', 'Am', 'E', 'F', 'G', 'Am', 'Am'],
  lead: [
    'A4 - - E5  - - D5 -  C5 - D5 -  E5 - - -',
    'E5 - - A4  - - C5 -  D5 - E5 -  G5 - - -',
    'F5 - - E5  - - D5 -  C5 - D5 -  A4 - - -',
    'G4 - - D5  - - E5 -  D5 - C5 -  B4 - D5 -',
    'A4 - - E5  - - D5 -  C5 - D5 -  E5 - G5 -',
    'G5 - E5 -  C5 - - E5  - D5 - C5  - D5 - -',
    'F5 - - E5  - - D5 -  C5 - A4 -  C5 - D5 -',
    'D5 - - B4  - - D5 -  E5 - D5 -  B4 - - -',
    'A4 - D5 -  F5 - - E5  - D5 - A4  - D5 - -',
    'C5 - E5 -  G5 - - F5  - E5 - C5  - D5 - -',
    'E5 - - A5  - - G5 -  E5 - D5 -  E5 - G5 -',
    'A4 - B4 -  C5 - D5 -  E5 - - B4  - - - -',
    'F5 - - E5  - - D5 -  C5 - A4 -  C5 - D5 -',
    'D5 - - E5  - - F5 -  G5 - F5 -  E5 - D5 -',
    'E5 - - A4  - - C5 -  E5 - D5 -  C5 - A4 -',
    'A5 - G5 -  E5 - C5 -  A4 - C5 -  E5 - - -',
  ],
  arp: '0 . 1 . 2 . 3 . 2 . 1 . 0 . 1 .',
  bass: '0 - - - 0 - - - 2 - - - 3 - - -',
  kick: 'k . . . k . . . k . . . k . . .',
  snare: '. . . . s . . . . . . . s . . .',
  hats: 'h . h . h . h . h . h . h . h .',
  openHats: '. . . . . . . . . . . . . . o .',
  gains: { lead: 0.115, arp: 0.04, bass: 0.16, drums: 0.17 },
};

const stage2Spec: TrackSpec = {
  id: 'stage2',
  bpm: 160,
  chords: ['Dm', 'Dm', 'Bb', 'C', 'Dm', 'F', 'Gm', 'A', 'Dm', 'Bb', 'C', 'Dm', 'F', 'Gm', 'A', 'Dm'],
  lead: [
    'D5 - - A4  - - D5 -  E5 - F5 -  E5 - D5 -',
    'D5 - - A4  - - C5 -  D5 - E5 -  D5 - A4 -',
    'Bb4 - - D5  - - F5 -  E5 - D5 -  C5 - D5 -',
    'E5 - - D5  - - C5 -  G4 - C5 -  E5 - G5 -',
    'A5 - - F5  - - D5 -  E5 - F5 -  A5 - G5 -',
    'F5 - - E5  - - D5 -  C5 - D5 -  A4 - - -',
    'G5 - - F5  - - D5 -  Bb4 - D5 -  G5 - F5 -',
    'E5 - - C#5  - - E5 -  A4 - - -  . . . .',
    'D5 - - A4  - - D5 -  F5 - A5 -  G5 - F5 -',
    'Bb5 - - A5  - - F5 -  D5 - F5 -  A5 - G5 -',
    'E5 - - G5  - - C5 -  E5 - G5 -  F5 - E5 -',
    'D5 - - A4  - - D5 -  E5 - F5 -  D5 - A4 -',
    'C5 - - F5  - - A5 -  G5 - F5 -  E5 - D5 -',
    'Bb4 - - D5  - - G5 -  F5 - E5 -  D5 - Bb4 -',
    'C#5 - - E5  - - A5 -  G5 - E5 -  C#5 - E5 -',
    'D5 - - -  A4 - - -  D5 - - -  . . . .',
  ],
  arp: '0 . 1 . 2 . 3 . 2 . 1 . 0 . 1 .',
  bass: '0 - - 0 - - 2 - - 3 - - 0 - 2 -',
  kick: 'k . k . . . k . k . k . . . k .',
  snare: '. . . . s . . . . . . . s . . .',
  hats: 'h . h . h . h . h . h . h . h .',
  openHats: '. . . . . . . . . . . . . . o .',
  leadWave: 'square',
  arpWave: 'sawtooth',
  bassWave: 'triangle',
  gains: { lead: 0.105, arp: 0.035, bass: 0.16, drums: 0.18 },
};

const bossSpec: TrackSpec = {
  id: 'boss',
  bpm: 176,
  chords: ['Dm', 'Dm', 'C', 'A', 'Dm', 'Dm', 'Bb', 'A', 'Dm', 'F', 'C', 'A', 'Dm', 'Bb', 'A', 'Dm'],
  lead: [
    'D5 . D5 F5  . F5 E5 .  D5 . A4 .  D5 . E5 .',
    'D5 - A4 -  D5 . F5 .  E5 - D5 -  A4 . C5 .',
    'E5 . E5 G5  . G5 F5 .  E5 . C5 .  E5 . G5 .',
    'E5 - C#5 -  E5 . A5 .  G5 - E5 -  C#5 . E5 .',
    'D5 . D5 F5  . F5 A5 .  G5 . F5 .  E5 . D5 .',
    'D5 - A4 -  D5 . F5 .  A5 - G5 -  F5 . E5 .',
    'F5 . F5 Bb5  . Bb5 A5 .  F5 . D5 .  Bb4 . D5 .',
    'E5 - A4 -  C#5 . E5 .  A5 - G5 -  E5 . C#5 .',
    'D5 - - F5  - - A5 -  G5 - F5 -  E5 - D5 -',
    'F5 - E5 -  D5 - C5 -  A4 - C5 -  D5 - F5 -',
    'G5 - - E5  - - C5 -  E5 - G5 -  E5 - C5 -',
    'A5 - - G5  - - E5 -  C#5 - E5 -  A4 - - -',
    'D5 - F5 -  A5 - - G5  - F5 - D5  - A4 - -',
    'Bb4 - D5 -  F5 - - G5  - A5 - Bb5  - A5 - -',
    'A5 - - G5  - - E5 -  C#5 - E5 -  A5 - - -',
    'D5 - - -  A4 - - -  D5 - - -  . . . .',
  ],
  arp: '0 . 2 . 1 . 2 . 0 . 2 . 1 . 2 .',
  bass: '0 - 2 - 0 - 2 - 0 - 2 - 0 - 3 -',
  kick: 'k . k . k . k . k . k . k . k .',
  snare: '. . . . s . . . . . . . s . . .',
  hats: 'h . h . h . h . h . h . h . h .',
  openHats: '. . . . . . . . . . . . . . o .',
  leadWave: 'sawtooth',
  arpWave: 'square',
  bassWave: 'triangle',
  gains: { lead: 0.105, arp: 0.038, bass: 0.17, drums: 0.2 },
};

const victorySpec: TrackSpec = {
  id: 'victory',
  bpm: 112,
  chords: ['C', 'G', 'Am', 'F', 'C', 'G', 'F', 'C'],
  lead: [
    'E5 - G5 -  C6 - - -  B5 - G5 -  E5 - - -',
    'D5 - G5 -  B5 - - -  A5 - G5 -  D5 - - -',
    'C5 - E5 -  A5 - - -  G5 - E5 -  C5 - - -',
    'A4 - C5 -  F5 - - -  E5 - F5 -  A5 - - -',
    'G5 - - -  E5 - - -  G5 - C6 -  B5 - - -',
    'B5 - - -  G5 - - -  B5 - D6 -  C6 - - -',
    'A5 - - -  F5 - - -  A5 - C6 -  A5 - - -',
    'G5 - - -  - - - -  C5 - - -  . . . .',
  ],
  arp: '0 . 1 . 2 . 3 . 2 . 1 . 0 . 1 .',
  bass: '0 - - - 0 - - - 2 - - - 2 - - -',
  kick: 'k . . . k . . . k . . . k . . .',
  snare: '. . . . s . . . . . . . s . . .',
  hats: 'h . h . h . h . h . h . h . h .',
  gains: { lead: 0.11, arp: 0.045, bass: 0.15, drums: 0.15 },
};

export const MUSIC_TRACKS: Record<MusicId, MusicTrackDef> = {
  title: buildTrack(titleSpec),
  stage1: buildTrack(stage1Spec),
  stage2: buildTrack(stage2Spec),
  boss: buildTrack(bossSpec),
  victory: buildTrack(victorySpec),
};

export interface MusicStepEvent {
  wave: MusicWave;
  gain: number;
  event: MusicEvent;
}

/** Pre-index every track's events by 16th-note step for fast scheduling. */
export function indexTrack(track: MusicTrackDef): MusicStepEvent[][] {
  const steps: MusicStepEvent[][] = Array.from({ length: track.steps }, () => []);
  for (const channel of track.channels) {
    for (const event of channel.events) {
      const target = steps[event.step % track.steps];
      if (target) target.push({ wave: channel.wave, gain: channel.gain, event });
    }
  }
  return steps;
}

// Re-export a few helpers for tests / future tooling.
export { midiOf, freqOf, parseChord };
