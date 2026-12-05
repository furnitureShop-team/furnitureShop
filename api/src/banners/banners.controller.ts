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
  UseGuards,
  BadRequestException,
  Req,
  UploadedFile,
  UseInterceptors,
  InternalServerErrorException,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { BannersService } from './banners.service.js';
import { CreateBannerDto } from './dto/create-banner.dto.js';
import { UpdateBannerDto } from './dto/update-banner.dto.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../common/guards/roles.guard.js';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request } from 'express';
import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { resolvePublicAssetPath } from '../common/utils/public-assets.js';

interface UploadedImageFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

class BannerBodyInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler) {
    const request = context
      .switchToHttp()
      .getRequest<Request<unknown, unknown, Record<string, unknown>>>();
    const isCreate = request.method === 'POST';
    const isMultipart = request.is('multipart/form-data');
    const isMultipartPatch = request.method === 'PATCH' && isMultipart;

    for (const field of ['alt', 'link'] as const) {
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
  constructor(private readonly bannersService: BannersService) {}

  @Get()
  findActive() {
    return this.bannersService.findActive();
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

    const allowedTypes: Record<string, string> = {
      'image/jpeg': '.jpg',
      'image/png': '.png',
      'image/webp': '.webp',
      'image/avif': '.avif',
    };

    const extension = allowedTypes[file.mimetype];

    if (!extension) {
      throw new BadRequestException(
        'Only JPEG, PNG, WebP and AVIF images are allowed',
      );
    }

    const baseUrl = this.getPublicApiUrl();

    const uploadsDirectory = resolvePublicAssetPath('uploads', 'banners');

    await mkdir(uploadsDirectory, {
      recursive: true,
    });

    const filename = `${randomUUID()}${extension}`;
    const filePath = join(uploadsDirectory, filename);

    await writeFile(filePath, file.buffer);
    const imageUrl = `${baseUrl}/static/uploads/banners/${filename}`;

    try {
      return await this.bannersService.create(dto, imageUrl);
    } catch (error) {
      try {
        await unlink(filePath);
      } catch {
        // ignore
      }

      throw error;
    }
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
    @Req() request: Request,
  ) {
    if (!file) {
      throw new BadRequestException('Image file is required');
    }

    const allowedTypes: Record<string, string> = {
      'image/jpeg': '.jpg',
      'image/png': '.png',
      'image/webp': '.webp',
      'image/avif': '.avif',
    };

    const extension = allowedTypes[file.mimetype];

    if (!extension) {
      throw new BadRequestException(
        'Only JPEG, PNG, WebP and AVIF images are allowed',
      );
    }

    const baseUrl = this.getPublicApiUrl();

    const uploadsDirectory = resolvePublicAssetPath('uploads', 'banners');

    await mkdir(uploadsDirectory, {
      recursive: true,
    });

    const filename = `${randomUUID()}${extension}`;
    const filePath = join(uploadsDirectory, filename);

    await writeFile(filePath, file.buffer);

    const url = `${baseUrl}/static/uploads/banners/${filename}`;

    try {
      return await this.bannersService.updateImage(
        id,
        url,
        `${request.protocol}://${request.get('host')}`,
      );
    } catch (error) {
      try {
        await unlink(filePath);
      } catch {}

      throw error;
    }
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
    @Req() request: Request,
  ) {
    const requestOrigin = `${request.protocol}://${request.get('host')}`;

    if (!file) {
      return this.bannersService.update(id, dto, undefined, requestOrigin);
    }

    if (dto.image !== undefined) {
      throw new BadRequestException(
        'Provide either an image URL or an image file, not both',
      );
    }

    const allowedTypes: Record<string, string> = {
      'image/jpeg': '.jpg',
      'image/png': '.png',
      'image/webp': '.webp',
      'image/avif': '.avif',
    };

    const extension = allowedTypes[file.mimetype];

    if (!extension) {
      throw new BadRequestException(
        'Only JPEG, PNG, WebP and AVIF images are allowed',
      );
    }

    const baseUrl = this.getPublicApiUrl();

    const uploadsDirectory = resolvePublicAssetPath('uploads', 'banners');

    await mkdir(uploadsDirectory, {
      recursive: true,
    });

    const filename = `${randomUUID()}${extension}`;
    const filePath = join(uploadsDirectory, filename);

    await writeFile(filePath, file.buffer);

    const imageUrl = `${baseUrl}/static/uploads/banners/${filename}`;

    try {
      return await this.bannersService.update(id, dto, imageUrl, requestOrigin);
    } catch (error) {
      await unlink(filePath).catch(() => {});

      throw error;
    }
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id') id: string, @Req() request: Request) {
    const requestOrigin = `${request.protocol}://${request.get('host')}`;

    return this.bannersService.remove(id, requestOrigin);
  }

  private getPublicApiUrl(): string {
    const configuredUrl = process.env.PUBLIC_API_URL;

    if (!configuredUrl) {
      throw new InternalServerErrorException(
        'PUBLIC_API_URL is not configured',
      );
    }

    try {
      const url = new URL(configuredUrl);

      if (!['http:', 'https:'].includes(url.protocol)) {
        throw new Error('Invalid protocol');
      }

      return url.origin;
    } catch {
      throw new InternalServerErrorException('PUBLIC_API_URL is invalid');
    }
  }
}
