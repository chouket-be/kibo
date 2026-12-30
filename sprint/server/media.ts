/**
 * Cuts the sound of a recording into short pieces Gemini can listen to, without any outside program.
 * The sound is copied as it is, never re-encoded: MP4 audio becomes ADTS AAC, MP3 is cut between frames.
 */
import { closeSync, fstatSync, openSync, readFileSync, readSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { MEDIA } from '../src/utils/formats';

export { MEDIA };
export interface Piece { path: string; start: number; seconds: number }

const unreadable = () => new Error('Cet enregistrement n’a pas pu être lu (format non pris en charge).');

function at(fd: number, position: number, length: number): Buffer {
  const b = Buffer.alloc(length);
  if (readSync(fd, b, 0, length, position) !== length) throw unreadable();
  return b;
}

/** The boxes directly inside a buffer. */
function boxes(b: Buffer): { type: string; data: Buffer }[] {
  const out: { type: string; data: Buffer }[] = [];
  for (let i = 0; i + 8 <= b.length; ) {
    let size = b.readUInt32BE(i), head = 8;
    if (size === 1) (size = Number(b.readBigUInt64BE(i + 8))), (head = 16);
    else if (size === 0) size = b.length - i;
    if (size < head) break;
    out.push({ type: b.toString('latin1', i + 4, i + 8), data: b.subarray(i + head, i + size) });
    i += size;
  }
  return out;
}
const child = (b: Buffer, ...path: string[]): Buffer | undefined => path.reduce<Buffer | undefined>((data, type) => data && boxes(data).find((x) => x.type === type)?.data, b);

function findMoov(fd: number): Buffer {
  const size = fstatSync(fd).size;
  for (let i = 0; i + 8 <= size; ) {
    const head = at(fd, i, Math.min(16, size - i));
    let length = head.readUInt32BE(0), skip = 8;
    if (length === 1) (length = Number(head.readBigUInt64BE(8))), (skip = 16);
    else if (length === 0) length = size - i;
    if (length < skip) break;
    if (head.toString('latin1', 4, 8) === 'moov') return at(fd, i + skip, length - skip);
    i += length;
  }
  throw unreadable();
}

/** The three numbers an ADTS header needs, from the decoder setup stored in the file. */
function audioConfig(stsd: Buffer): { profile: number; rate: number; channels: number } {
  let i = stsd.indexOf('esds', 0, 'latin1');
  if (i < 0) throw unreadable();
  i += 8;
  while (i < stsd.length) {
    const tag = stsd[i++];
    let length = 0, byte: number;
    do (byte = stsd[i++]), (length = (length << 7) | (byte & 0x7f));
    while (byte & 0x80);
    if (tag === 0x03) i += 3 + (stsd[i + 2] & 0x80 ? 2 : 0) + (stsd[i + 2] & 0x20 ? 2 : 0);
    else if (tag === 0x04) i += 13;
    else if (tag === 0x05) {
      const bits = stsd.readUInt16BE(i);
      const object = bits >> 11;
      const rate = (bits >> 7) & 0xf, channels = (bits >> 3) & 0xf;
      // HE-AAC is announced as its plain AAC core; decoders find the rest
      return { profile: object >= 1 && object <= 4 ? object - 1 : 1, rate, channels: channels || 2 };
    } else i += length;
  }
  throw unreadable();
}

function adts(profile: number, rate: number, channels: number, length: number): Buffer {
  const full = length + 7;
  return Buffer.from([0xff, 0xf1, (profile << 6) | (rate << 2) | (channels >> 2), ((channels & 3) << 6) | (full >> 11), (full >> 3) & 0xff, ((full & 7) << 5) | 0x1f, 0xfc]);
}

function splitMp4(path: string, save: (data: Buffer[], seconds: number) => void, limit: number) {
  const fd = openSync(path, 'r');
  try {
    const track = boxes(findMoov(fd))
      .filter((x) => x.type === 'trak')
      .find((t) => child(t.data, 'mdia', 'hdlr')?.toString('latin1', 8, 12) === 'soun');
    const mdhd = track && child(track.data, 'mdia', 'mdhd');
    const table = track && child(track.data, 'mdia', 'minf', 'stbl');
    const get = (type: string) => table && child(table, type);
    const stsd = get('stsd'), stsz = get('stsz'), stsc = get('stsc'), stts = get('stts'), stco = get('stco'), co64 = get('co64');
    if (!mdhd || !stsd || !stsz || !stsc || !stts || !(stco || co64)) throw unreadable();
    const timescale = mdhd.readUInt32BE(mdhd[0] === 1 ? 20 : 12);
    const config = audioConfig(stsd);
    const sizeOf = (n: number) => stsz.readUInt32BE(4) || stsz.readUInt32BE(12 + n * 4);
    const count = stsz.readUInt32BE(8);
    const offsets = stco ?? co64!;
    const chunks = offsets.readUInt32BE(4);
    let data: Buffer[] = [], ticks = 0, sample = 0, entry = 0, timing = 0, left = stts.readUInt32BE(8);
    for (let chunk = 0; chunk < chunks && sample < count; chunk++) {
      while (entry + 1 < stsc.readUInt32BE(4) && stsc.readUInt32BE(8 + (entry + 1) * 12) <= chunk + 1) entry++;
      const inChunk = Math.min(stsc.readUInt32BE(12 + entry * 12), count - sample);
      let bytes = 0;
      for (let n = 0; n < inChunk; n++) bytes += sizeOf(sample + n);
      const block = at(fd, stco ? offsets.readUInt32BE(8 + chunk * 4) : Number(offsets.readBigUInt64BE(8 + chunk * 8)), bytes);
      for (let n = 0, from = 0; n < inChunk; n++, sample++) {
        const size = sizeOf(sample);
        data.push(adts(config.profile, config.rate, config.channels, size), block.subarray(from, from + size));
        from += size;
        while (!left && timing + 1 < stts.readUInt32BE(4)) left = stts.readUInt32BE(8 + ++timing * 8);
        ticks += stts.readUInt32BE(12 + timing * 8);
        left--;
        if (ticks / timescale >= limit) save(data, ticks / timescale), (data = []), (ticks = 0);
      }
    }
    if (data.length) save(data, ticks / timescale);
  } finally {
    closeSync(fd);
  }
}

function splitMp3(path: string, save: (data: Buffer[], seconds: number) => void, limit: number) {
  const b = readFileSync(path);
  const RATES = [[44100, 48000, 32000], [22050, 24000, 16000], [11025, 12000, 8000]];
  const KBPS = [[0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]];
  let i = b.toString('latin1', 0, 3) === 'ID3' ? 10 + ((b[6] << 21) | (b[7] << 14) | (b[8] << 7) | b[9]) : 0;
  let from = i, seconds = 0, frames = 0;
  while (i + 4 <= b.length) {
    const version = (b[i + 1] >> 3) & 3, layer = (b[i + 1] >> 1) & 3, kbps = (b[i + 2] >> 4), rate = (b[i + 2] >> 2) & 3;
    if (b[i] !== 0xff || (b[i + 1] & 0xe0) !== 0xe0 || version === 1 || layer !== 1 || !kbps || kbps === 15 || rate === 3) {
      i++;
      continue;
    }
    const v1 = version === 3;
    const hz = RATES[v1 ? 0 : version === 2 ? 1 : 2][rate];
    const samples = v1 ? 1152 : 576;
    const size = Math.floor(((samples / 8) * KBPS[v1 ? 0 : 1][kbps] * 1000) / hz) + ((b[i + 2] >> 1) & 1);
    i += size;
    seconds += samples / hz;
    frames++;
    if (seconds >= limit) save([b.subarray(from, i)], seconds), (from = i), (seconds = 0);
  }
  if (!frames) throw unreadable();
  if (seconds > 1) save([b.subarray(from, i)], seconds);
}

export function splitAudio(path: string, ext: string, dir: string, name: string, limit = 600): Piece[] {
  const pieces: Piece[] = [];
  const out = ext === 'mp3' ? 'mp3' : 'aac';
  const save = (data: Buffer[], seconds: number) => {
    const file = join(dir, `${name}-${pieces.length + 1}.${out}`);
    writeFileSync(file, Buffer.concat(data));
    pieces.push({ path: file, start: pieces.reduce((a, p) => a + p.seconds, 0), seconds });
  };
  if (ext === 'mp3') splitMp3(path, save, limit);
  else splitMp4(path, save, limit);
  return pieces;
}
