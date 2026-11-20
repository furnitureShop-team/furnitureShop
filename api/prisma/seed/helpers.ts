import crypto from 'crypto';

export const id = (name: string): string => {
  const hash = crypto.createHash('md5').update(`demo-${name}`).digest('hex');

  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
};

export function fixture<const T extends object>(name: string, data: T) {
  const key = id(name);

  return {
    where: { id: key },
    create: { id: key, ...data },
    update: data,
  };
}

export const assetBase = (
  process.env.DEMO_ASSET_BASE_URL ||
  `http://localhost:${process.env.PORT || 3001}/static/demo`
).replace(/\/$/, '');
