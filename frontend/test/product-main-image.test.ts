import assert from 'node:assert/strict';
import test from 'node:test';
import { getProductMainImage } from '../src/lib/product.ts';

test('returns the image explicitly marked as main', () => {
  const result = getProductMainImage({
    images: [
      { id: 'first', url: '/first.jpg', type: 'IMAGE', sortOrder: 0 },
      {
        id: 'main',
        url: '/main.jpg',
        type: 'IMAGE',
        isMain: true,
        sortOrder: 5,
      },
    ],
  });

  assert.equal(result, '/main.jpg');
});

test('chooses the first image by stable order when none is marked as main', () => {
  const result = getProductMainImage({
    images: [
      {
        id: 'second',
        url: '/second.jpg',
        type: 'IMAGE',
        sortOrder: 1,
      },
      {
        id: 'first',
        url: '/first.jpg',
        type: 'IMAGE',
        sortOrder: 0,
      },
    ],
  });

  assert.equal(result, '/first.jpg');
});

test('does not select video or PDF as the main image', () => {
  const result = getProductMainImage({
    images: [
      {
        id: 'video',
        url: '/video.mp4',
        type: 'VIDEO',
        isMain: true,
        sortOrder: 0,
      },
      {
        id: 'pdf',
        url: '/manual.pdf',
        type: 'PDF',
        sortOrder: 1,
      },
      {
        id: 'image',
        url: '/chair.jpg',
        type: 'IMAGE',
        sortOrder: 2,
      },
    ],
  });

  assert.equal(result, '/chair.jpg');
});
