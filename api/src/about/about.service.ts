import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { ResourceNotFoundException } from '../common/exceptions/resource-not-found.exception.js';
import { ABOUT_PAGE_ID } from './about.types.js';
import type { AboutLocale, LocalizedText } from './about.types.js';
import { UpdateAboutDto } from './dto/update-about.dto.js';
import { CreateAboutHighlightDto } from './dto/create-about-highlight.dto.js';
import { UpdateAboutHighlightDto } from './dto/update-about-highlight.dto.js';

@Injectable()
export class AboutService {
  constructor(private readonly prisma: PrismaService) {}

  async findPublic(locale: AboutLocale) {
    const page = await this.prisma.aboutPage.findUnique({
      where: { id: ABOUT_PAGE_ID },
      include: {
        highlights: {
          orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
        },
      },
    });

    if (!page) {
      throw new ResourceNotFoundException('About page', ABOUT_PAGE_ID);
    }

    return {
      title: this.readLocalizedText(page.title)[locale],
      description: this.readLocalizedText(page.description)[locale],
      highlights: page.highlights.map((highlight) => ({
        id: highlight.id,
        title: this.readLocalizedText(highlight.title)[locale],
        description: this.readLocalizedText(highlight.description)[locale],
        sortOrder: highlight.sortOrder,
      })),
    };
  }

  async findForAdmin() {
    const page = await this.prisma.aboutPage.findUnique({
      where: { id: ABOUT_PAGE_ID },
      include: {
        highlights: {
          orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
        },
      },
    });

    if (!page) {
      throw new ResourceNotFoundException('About page', ABOUT_PAGE_ID);
    }

    return page;
  }

  async updateAbout(dto: UpdateAboutDto) {
    if (
      (!dto.title || Object.keys(dto.title).length === 0) &&
      (!dto.description || Object.keys(dto.description).length === 0)
    ) {
      throw new BadRequestException('At least one field must be provided');
    }

    const page = await this.prisma.aboutPage.findUnique({
      where: { id: ABOUT_PAGE_ID },
    });

    if (!page) {
      throw new ResourceNotFoundException('About page', ABOUT_PAGE_ID);
    }

    return this.prisma.aboutPage.update({
      where: { id: ABOUT_PAGE_ID },
      data: {
        title: dto.title
          ? this.mergeLocalizedText(page.title, dto.title)
          : undefined,
        description: dto.description
          ? this.mergeLocalizedText(page.description, dto.description)
          : undefined,
      },
    });
  }

  async createHighlight(dto: CreateAboutHighlightDto) {
    const page = await this.prisma.aboutPage.findUnique({
      where: { id: ABOUT_PAGE_ID },
      select: { id: true },
    });

    if (!page) {
      throw new ResourceNotFoundException('About page', ABOUT_PAGE_ID);
    }

    const lastHighlight = await this.prisma.aboutHighlight.findFirst({
      where: { pageId: ABOUT_PAGE_ID },
      orderBy: [{ sortOrder: 'desc' }, { id: 'desc' }],
      select: { sortOrder: true },
    });

    return this.prisma.aboutHighlight.create({
      data: {
        title: this.toJsonObject(dto.title),
        description: this.toJsonObject(dto.description),
        sortOrder: dto.sortOrder ?? (lastHighlight?.sortOrder ?? -1) + 1,
        pageId: ABOUT_PAGE_ID,
      },
    });
  }

  async updateHighlight(id: string, dto: UpdateAboutHighlightDto) {
    if (
      (!dto.title || Object.keys(dto.title).length === 0) &&
      (!dto.description || Object.keys(dto.description).length === 0) &&
      dto.sortOrder === undefined
    ) {
      throw new BadRequestException('At least one field must be provided');
    }

    const highlight = await this.prisma.aboutHighlight.findUnique({
      where: { id },
    });

    if (!highlight) {
      throw new ResourceNotFoundException('About highlight', id);
    }

    return this.prisma.aboutHighlight.update({
      where: { id },
      data: {
        title: dto.title
          ? this.mergeLocalizedText(highlight.title, dto.title)
          : undefined,
        description: dto.description
          ? this.mergeLocalizedText(highlight.description, dto.description)
          : undefined,
        sortOrder: dto.sortOrder,
      },
    });
  }

  async removeHighlight(id: string): Promise<void> {
    const highlight = await this.prisma.aboutHighlight.findUnique({
      where: { id },
      select: { id: true },
    });

    if (!highlight) {
      throw new ResourceNotFoundException('About highlight', id);
    }

    await this.prisma.aboutHighlight.delete({
      where: { id },
    });
  }

  private readLocalizedText(value: Prisma.JsonValue): LocalizedText {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      throw new InternalServerErrorException(
        'Invalid localized content in database',
      );
    }

    const localized = value as Prisma.JsonObject;

    const ru = localized.ru;
    const ky = localized.ky;
    const en = localized.en;

    if (
      typeof ru !== 'string' ||
      typeof ky !== 'string' ||
      typeof en !== 'string'
    ) {
      throw new InternalServerErrorException(
        'Localized content must contain ru, ky and en strings',
      );
    }

    return { ru, ky, en };
  }

  private mergeLocalizedText(
    current: Prisma.JsonValue,
    updates: Partial<LocalizedText>,
  ): Prisma.InputJsonObject {
    const existing = this.readLocalizedText(current);

    return {
      ru: updates.ru ?? existing.ru,
      ky: updates.ky ?? existing.ky,
      en: updates.en ?? existing.en,
    };
  }

  private toJsonObject(value: LocalizedText): Prisma.InputJsonObject {
    return {
      ru: value.ru,
      ky: value.ky,
      en: value.en,
    };
  }
}
