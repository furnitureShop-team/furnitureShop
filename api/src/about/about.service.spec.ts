import { BadRequestException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AboutService } from './about.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ResourceNotFoundException } from '../common/exceptions/resource-not-found.exception.js';

const page = {
  id: 'main',
  title: {
    ru: 'О магазине мебели',
    ky: 'Биз жөнүндө',
    en: 'About Our Furniture Store',
  },
  description: {
    ru: 'Описание на русском',
    ky: 'Кыргызча сүрөттөмө',
    en: 'English description',
  },
};

const highlight = {
  id: 'highlight-1',
  title: {
    ru: 'Качество',
    ky: 'Сапат',
    en: 'Quality',
  },
  description: {
    ru: 'Только натуральные материалы.',
    ky: 'Табигый материалдар.',
    en: 'Only natural materials.',
  },
  sortOrder: 0,
  pageId: 'main',
  createdAt: new Date('2026-12-01T00:00:00.000Z'),
  updatedAt: new Date('2026-12-01T00:00:00.000Z'),
};

const prismaMock = {
  aboutPage: {
    findUnique: vi.fn(),
    update: vi.fn(),
  },
  aboutHighlight: {
    findFirst: vi.fn(),
    findUnique: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
};

describe('AboutService', () => {
  let service: AboutService;

  beforeEach(() => {
    vi.clearAllMocks();

    service = new AboutService(prismaMock as unknown as PrismaService);
  });

  describe('findPublic', () => {
    it.each([
      {
        locale: 'ru' as const,
        title: 'О магазине мебели',
        description: 'Описание на русском',
        highlightTitle: 'Качество',
      },
      {
        locale: 'ky' as const,
        title: 'Биз жөнүндө',
        description: 'Кыргызча сүрөттөмө',
        highlightTitle: 'Сапат',
      },
      {
        locale: 'en' as const,
        title: 'About Our Furniture Store',
        description: 'English description',
        highlightTitle: 'Quality',
      },
    ])(
      'returns localized content for $locale',
      async ({ locale, title, description, highlightTitle }) => {
        prismaMock.aboutPage.findUnique.mockResolvedValue({
          ...page,
          highlights: [highlight],
        });

        const result = await service.findPublic(locale);

        expect(result).toEqual({
          title,
          description,
          highlights: [
            {
              id: 'highlight-1',
              title: highlightTitle,
              description: {
                ru: 'Только натуральные материалы.',
                ky: 'Табигый материалдар.',
                en: 'Only natural materials.',
              }[locale],
              sortOrder: 0,
            },
          ],
        });

        expect(prismaMock.aboutPage.findUnique).toHaveBeenCalledWith({
          where: { id: 'main' },
          include: {
            highlights: {
              orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
            },
          },
        });
      },
    );

    it('throws 404 when the About page does not exist', async () => {
      prismaMock.aboutPage.findUnique.mockResolvedValue(null);

      await expect(service.findPublic('ru')).rejects.toBeInstanceOf(
        ResourceNotFoundException,
      );
    });
  });

  describe('findForAdmin', () => {
    it('returns the page with all localized highlights', async () => {
      const adminPage = {
        ...page,
        highlights: [highlight],
      };

      prismaMock.aboutPage.findUnique.mockResolvedValue(adminPage);

      const result = await service.findForAdmin();

      expect(result).toEqual(adminPage);
    });
  });

  describe('updateAbout', () => {
    it('updates one language and preserves other translations', async () => {
      prismaMock.aboutPage.findUnique.mockResolvedValue(page);
      prismaMock.aboutPage.update.mockResolvedValue({
        ...page,
        title: {
          ru: 'Наша компания',
          ky: 'Биз жөнүндө',
          en: 'About Our Furniture Store',
        },
      });

      await service.updateAbout({
        title: {
          ru: 'Наша компания',
        },
      });

      expect(prismaMock.aboutPage.update).toHaveBeenCalledWith({
        where: { id: 'main' },
        data: {
          title: {
            ru: 'Наша компания',
            ky: 'Биз жөнүндө',
            en: 'About Our Furniture Store',
          },
          description: undefined,
        },
      });
    });

    it('rejects an empty update', async () => {
      await expect(service.updateAbout({})).rejects.toBeInstanceOf(
        BadRequestException,
      );

      expect(prismaMock.aboutPage.findUnique).not.toHaveBeenCalled();
      expect(prismaMock.aboutPage.update).not.toHaveBeenCalled();
    });

    it('throws 404 when the page does not exist', async () => {
      prismaMock.aboutPage.findUnique.mockResolvedValue(null);

      await expect(
        service.updateAbout({
          title: { ru: 'Новый заголовок' },
        }),
      ).rejects.toBeInstanceOf(ResourceNotFoundException);

      expect(prismaMock.aboutPage.update).not.toHaveBeenCalled();
    });
  });

  describe('createHighlight', () => {
    it('creates a highlight with all translations and the next sort order', async () => {
      prismaMock.aboutPage.findUnique.mockResolvedValue({ id: 'main' });
      prismaMock.aboutHighlight.findFirst.mockResolvedValue({
        sortOrder: 2,
      });
      prismaMock.aboutHighlight.create.mockResolvedValue({
        id: 'highlight-4',
      });

      await service.createHighlight({
        title: {
          ru: 'Комфорт',
          ky: 'Ыңгайлуулук',
          en: 'Comfort',
        },
        description: {
          ru: 'Комфорт для вашего дома.',
          ky: 'Үйүңүз үчүн ыңгайлуулук.',
          en: 'Comfort for your home.',
        },
      });

      expect(prismaMock.aboutHighlight.create).toHaveBeenCalledWith({
        data: {
          title: {
            ru: 'Комфорт',
            ky: 'Ыңгайлуулук',
            en: 'Comfort',
          },
          description: {
            ru: 'Комфорт для вашего дома.',
            ky: 'Үйүңүз үчүн ыңгайлуулук.',
            en: 'Comfort for your home.',
          },
          sortOrder: 3,
          pageId: 'main',
        },
      });
    });

    it('starts sort order from zero when no highlights exist', async () => {
      prismaMock.aboutPage.findUnique.mockResolvedValue({ id: 'main' });
      prismaMock.aboutHighlight.findFirst.mockResolvedValue(null);
      prismaMock.aboutHighlight.create.mockResolvedValue({
        id: 'highlight-1',
      });

      await service.createHighlight({
        title: {
          ru: 'Комфорт',
          ky: 'Ыңгайлуулук',
          en: 'Comfort',
        },
        description: {
          ru: 'Комфорт',
          ky: 'Ыңгайлуулук',
          en: 'Comfort',
        },
      });

      expect(prismaMock.aboutHighlight.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          sortOrder: 0,
        }),
      });
    });

    it('throws 404 when the About page does not exist', async () => {
      prismaMock.aboutPage.findUnique.mockResolvedValue(null);

      await expect(
        service.createHighlight({
          title: {
            ru: 'Комфорт',
            ky: 'Ыңгайлуулук',
            en: 'Comfort',
          },
          description: {
            ru: 'Комфорт',
            ky: 'Ыңгайлуулук',
            en: 'Comfort',
          },
        }),
      ).rejects.toBeInstanceOf(ResourceNotFoundException);

      expect(prismaMock.aboutHighlight.create).not.toHaveBeenCalled();
    });
  });

  describe('updateHighlight', () => {
    it('updates one language and preserves other translations', async () => {
      prismaMock.aboutHighlight.findUnique.mockResolvedValue(highlight);
      prismaMock.aboutHighlight.update.mockResolvedValue({
        ...highlight,
        title: {
          ru: 'Высокое качество',
          ky: 'Сапат',
          en: 'Quality',
        },
      });

      await service.updateHighlight('highlight-1', {
        title: {
          ru: 'Высокое качество',
        },
      });

      expect(prismaMock.aboutHighlight.update).toHaveBeenCalledWith({
        where: { id: 'highlight-1' },
        data: {
          title: {
            ru: 'Высокое качество',
            ky: 'Сапат',
            en: 'Quality',
          },
          description: undefined,
          sortOrder: undefined,
        },
      });
    });

    it('rejects an empty update', async () => {
      await expect(
        service.updateHighlight('highlight-1', {}),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(prismaMock.aboutHighlight.findUnique).not.toHaveBeenCalled();
      expect(prismaMock.aboutHighlight.update).not.toHaveBeenCalled();
    });

    it('throws 404 when the highlight does not exist', async () => {
      prismaMock.aboutHighlight.findUnique.mockResolvedValue(null);

      await expect(
        service.updateHighlight('missing-id', {
          title: { ru: 'Новое название' },
        }),
      ).rejects.toBeInstanceOf(ResourceNotFoundException);

      expect(prismaMock.aboutHighlight.update).not.toHaveBeenCalled();
    });
  });

  describe('removeHighlight', () => {
    it('deletes an existing highlight', async () => {
      prismaMock.aboutHighlight.findUnique.mockResolvedValue({
        id: 'highlight-1',
      });
      prismaMock.aboutHighlight.delete.mockResolvedValue(highlight);

      await service.removeHighlight('highlight-1');

      expect(prismaMock.aboutHighlight.findUnique).toHaveBeenCalledWith({
        where: { id: 'highlight-1' },
        select: { id: true },
      });

      expect(prismaMock.aboutHighlight.delete).toHaveBeenCalledWith({
        where: { id: 'highlight-1' },
      });
    });

    it('throws 404 when the highlight does not exist', async () => {
      prismaMock.aboutHighlight.findUnique.mockResolvedValue(null);

      await expect(
        service.removeHighlight('missing-id'),
      ).rejects.toBeInstanceOf(ResourceNotFoundException);

      expect(prismaMock.aboutHighlight.delete).not.toHaveBeenCalled();
    });
  });
});
