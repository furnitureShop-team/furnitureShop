import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const demoDir = path.resolve(scriptDir, '../public/demo');
const maxBytes = 300_000;

const conversionOptions = [
  { size: 1600, quality: 82 },
  { size: 1600, quality: 76 },
  { size: 1600, quality: 70 },
  { size: 1600, quality: 64 },
  { size: 1440, quality: 64 },
  { size: 1280, quality: 60 },
  { size: 1120, quality: 56 },
];

const files = fs
  .readdirSync(demoDir)
  .filter((file) => file.toLowerCase().endsWith('.png'));

for (const file of files) {
  const inputPath = path.join(demoDir, file);
  const outputPath = path.join(
    demoDir,
    `${path.parse(file).name}.webp`,
  );

  let output;

  for (const options of conversionOptions) {
    output = await sharp(inputPath)
      .rotate()
      .resize({
        width: options.size,
        height: options.size,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: options.quality, effort: 6 })
      .toBuffer();

    if (output.byteLength <= maxBytes) {
      break;
    }
  }

  if (!output || output.byteLength > maxBytes) {
    throw new Error(`Could not convert ${file} to a file under 300 KB`);
  }

  const metadata = await sharp(output).metadata();
  const longEdge = Math.max(metadata.width ?? 0, metadata.height ?? 0);

  if (longEdge > 1600) {
    throw new Error(
      `${file} has a long edge greater than 1600 px after conversion`,
    );
  }

  fs.writeFileSync(outputPath, output);

  console.log(
    `Converted ${file} → ${path.basename(outputPath)}: ` +
    `${metadata.width}×${metadata.height}, ${output.byteLength} bytes`,
  );
}