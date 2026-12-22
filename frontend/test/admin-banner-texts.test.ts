import assert from 'node:assert/strict';
import test from 'node:test';
import {
  bannerTextsFrom,
  bannerTextsPayload,
  emptyBannerTexts,
  translatedLocales,
} from '../src/lib/adminBannerTexts.ts';

test('a new banner sends only filled texts, trimmed', () => {
  const draft = { ...emptyBannerTexts(), titleKy: '  Дивандар ', titleEn: ' ' };
  assert.deepEqual(bannerTextsPayload(draft, 'SLIDER'), {
    titleKy: 'Дивандар',
  });
});

test('slider banners never send hero-only texts', () => {
  const draft = {
    ...emptyBannerTexts(),
    subtitle: 'Скидки',
    buttonTextEn: 'Shop',
    altEn: 'Sofa',
  };
  assert.deepEqual(bannerTextsPayload(draft, 'SLIDER'), { altEn: 'Sofa' });
  assert.deepEqual(bannerTextsPayload(draft, 'HERO'), {
    subtitle: 'Скидки',
    buttonTextEn: 'Shop',
    altEn: 'Sofa',
  });
});

test('an edit sends changed texts only and clears emptied ones with null', () => {
  const original = { titleKy: 'Эски', titleEn: 'Same', subtitle: 'Old' };
  const draft = {
    ...bannerTextsFrom(original),
    titleKy: '',
    subtitle: 'New',
  };
  assert.deepEqual(bannerTextsPayload(draft, 'HERO', original), {
    titleKy: null,
    subtitle: 'New',
  });
});

test('turning a hero into a slider banner clears its hero texts', () => {
  const original = { subtitle: 'Old', buttonText: 'Go' };
  const draft = bannerTextsFrom(original);
  assert.deepEqual(bannerTextsPayload(draft, 'SLIDER', original), {
    subtitle: null,
    buttonText: null,
  });
});

test('translated locales ignore blank values', () => {
  assert.deepEqual(translatedLocales({ titleKy: ' ', altEn: 'Sofa' }), {
    ky: false,
    en: true,
  });
});
