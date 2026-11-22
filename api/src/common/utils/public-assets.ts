import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const apiDirectory = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../../../',
);

export const publicAssetsDirectory = join(apiDirectory, 'public');

export const resolvePublicAssetPath = (...segments: string[]) =>
  join(publicAssetsDirectory, ...segments);
