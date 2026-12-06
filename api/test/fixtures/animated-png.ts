import { crc32 } from 'node:zlib';
import sharp from 'sharp';

function chunk(type: string, data: Buffer): Buffer {
  const name = Buffer.from(type);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([length, name, data, checksum]);
}

export async function animatedPngFixture(): Promise<Buffer> {
  const png = await sharp({
    create: { width: 2, height: 2, channels: 4, background: '#abcdef' },
  })
    .png()
    .toBuffer();
  const header = png.subarray(16, 29);
  const pixels: Buffer[] = [];
  for (let offset = 8; offset + 12 <= png.length;) {
    const length = png.readUInt32BE(offset);
    if (png.toString('ascii', offset + 4, offset + 8) === 'IDAT') {
      pixels.push(png.subarray(offset + 8, offset + 8 + length));
    }
    offset += length + 12;
  }
  const animation = Buffer.alloc(8);
  animation.writeUInt32BE(2);
  const frame = (sequence: number) => {
    const data = Buffer.alloc(26);
    data.writeUInt32BE(sequence);
    data.writeUInt32BE(2, 4);
    data.writeUInt32BE(2, 8);
    data.writeUInt16BE(1, 20);
    data.writeUInt16BE(10, 22);
    return data;
  };
  const sequence = Buffer.alloc(4);
  sequence.writeUInt32BE(2);
  return Buffer.concat([
    png.subarray(0, 8),
    chunk('IHDR', header),
    chunk('acTL', animation),
    chunk('fcTL', frame(0)),
    chunk('IDAT', Buffer.concat(pixels)),
    chunk('fcTL', frame(1)),
    chunk('fdAT', Buffer.concat([sequence, ...pixels])),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
