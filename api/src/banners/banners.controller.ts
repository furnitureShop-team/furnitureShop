import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
  BadRequestException,
  UploadedFile,
  UseInterceptors,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { SsrCatalog } from '../common/decorators/ssr-catalog.decorator.js';
import { normalizeCatalogLocale } from '../common/utils/localized-catalog-text.js';
import { BANNER_TRANSLATION_FIELDS } from './dto/banner-text.decorator.js';
import { Role } from '@prisma/client';
import { BannersService } from './banners.service.js';
import { CreateBannerDto } from './dto/create-banner.dto.js';
import { UpdateBannerDto } from './dto/update-banner.dto.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../common/guards/roles.guard.js';
import { FileInterceptor } from '@nestjs/platform-express';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import {
  withStoredImage,
  type UploadedImageFile,
} from '../common/utils/uploaded-image.js';

class BannerBodyInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler) {
    const request = context
      .switchToHttp()
      .getRequest<Request<unknown, unknown, Record<string, unknown>>>();

    const isCreate = request.method === 'POST';
    const isMultipart = request.is('multipart/form-data');
    const isMultipartPatch = request.method === 'PATCH' && isMultipart;

    for (const field of ['alt', 'link', ...BANNER_TRANSLATION_FIELDS]) {
      const value = request.body?.[field];

      if (
        (isCreate && typeof value === 'string' && value.trim() === '') ||
        (isMultipartPatch && value === 'null')
      ) {
        request.body[field] = null;
      }
    }

    if (isMultipart) {
      for (const field of ['startsAt', 'endsAt'] as const) {
        if (request.body?.[field] === 'null') {
          request.body[field] = null;
        }
      }
    }

    return next.handle();
  }
}

@Controller('banners')
export class BannersController {
  constructor(
    private readonly bannersService: BannersService,
    private readonly configService: ConfigService,
  ) {}

  @Get()
  @SsrCatalog()
  findActive(@Query('locale') locale?: string) {
    return this.bannersService.findActive(normalizeCatalogLocale(locale));
  }

  // Wrapped in an object: a bare null would be an empty response body.
  @Get('hero')
  @SsrCatalog()
  async findHero(@Query('locale') locale?: string) {
    return {
      banner: await this.bannersService.findHero(
        normalizeCatalogLocale(locale),
      ),
    };
  }

  @Get('admin')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  findAllForAdmin() {
    return this.bannersService.findAllForAdmin();
  }

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @UseInterceptors(
    FileInterceptor('image', {
      limits: {
        fileSize: 5 * 1024 * 1024,
      },
    }),
    BannerBodyInterceptor,
  )
  async create(
    @Body() dto: CreateBannerDto,
    @UploadedFile() file: UploadedImageFile | undefined,
  ) {
    if (!file) {
      return this.bannersService.create(dto);
    }

    if (dto.image !== undefined) {
      throw new BadRequestException(
        'Provide either an image URL or an image file, not both',
      );
    }

    return withStoredImage('banners', file, (imageUrl) =>
      this.bannersService.create(dto, imageUrl),
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Post(':id/image')
  @UseInterceptors(
    FileInterceptor('image', {
      limits: {
        fileSize: 5 * 1024 * 1024,
      },
    }),
  )
  async uploadImage(
    @Param('id') id: string,
    @UploadedFile() file: UploadedImageFile | undefined,
  ) {
    if (!file) {
      throw new BadRequestException('Image file is required');
    }

    return withStoredImage('banners', file, (imageUrl) =>
      this.bannersService.updateImage(id, imageUrl, this.getPublicApiUrl()),
    );
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @UseInterceptors(
    FileInterceptor('image', {
      limits: {
        fileSize: 5 * 1024 * 1024,
      },
    }),
    BannerBodyInterceptor,
  )
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateBannerDto,
    @UploadedFile() file: UploadedImageFile | undefined,
  ) {
    const requestOrigin = this.getPublicApiUrl();

    if (!file) {
      return this.bannersService.update(id, dto, undefined, requestOrigin);
    }

    if (dto.image !== undefined) {
      throw new BadRequestException(
        'Provide either an image URL or an image file, not both',
      );
    }

    return withStoredImage('banners', file, (imageUrl) =>
      this.bannersService.update(id, dto, imageUrl, requestOrigin),
    );
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id') id: string) {
    return this.bannersService.remove(id, this.getPublicApiUrl());
  }

  private getPublicApiUrl(): string {
    return this.configService.getOrThrow<string>('PUBLIC_API_URL');
  }
}
