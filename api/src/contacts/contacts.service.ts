import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type SocialPlatform } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateStoreContactDto } from './dto/create-store-contact.dto.js';
import { UpdateStoreContactDto } from './dto/update-store-contact.dto.js';
import { CreateSocialLinkDto } from './dto/create-social-link.dto.js';
import { UpdateSocialLinkDto } from './dto/update-social-link.dto.js';

@Injectable()
export class ContactsService {
  constructor(private readonly prisma: PrismaService) {}

  findPublic() {
    return Promise.all([
      this.prisma.storeContact.findMany({
        orderBy: [{ type: 'asc' }, { sortOrder: 'asc' }],
        select: {
          id: true,
          type: true,
          value: true,
          sortOrder: true,
        },
      }),
      this.prisma.storeSocialLink.findMany({
        orderBy: { platform: 'asc' },
        select: {
          id: true,
          platform: true,
          url: true,
        },
      }),
    ]).then(([contacts, socialLinks]) => ({ contacts, socialLinks }));
  }

  findAllForAdmin() {
    return this.findPublic();
  }

  createContact(dto: CreateStoreContactDto) {
    return this.prisma.storeContact.create({
      data: {
        ...dto,
        sortOrder: dto.sortOrder ?? 0,
      },
    });
  }

  async updateContact(id: string, dto: UpdateStoreContactDto) {
    this.ensureNonEmptyUpdate(dto);

    await this.ensureContactExists(id);

    return this.prisma.storeContact.update({
      where: { id },
      data: dto,
    });
  }

  async deleteContact(id: string) {
    await this.ensureContactExists(id);

    await this.prisma.storeContact.delete({
      where: { id },
    });
  }

  async createSocialLink(dto: CreateSocialLinkDto) {
    try {
      return await this.prisma.storeSocialLink.create({
        data: dto,
      });
    } catch (error) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException(
          `A link for ${dto.platform} already exists`,
        );
      }

      throw error;
    }
  }

  async updateSocialLink(id: string, dto: UpdateSocialLinkDto) {
    this.ensureNonEmptyUpdate(dto);

    await this.ensureSocialLinkExists(id);

    try {
      return await this.prisma.storeSocialLink.update({
        where: { id },
        data: dto,
      });
    } catch (error) {
      if (this.isUniqueConstraintError(error)) {
        const platform = dto.platform as SocialPlatform | undefined;

        throw new ConflictException(
          platform
            ? `A link for ${platform} already exists`
            : 'A link for this platform already exists',
        );
      }

      throw error;
    }
  }

  async deleteSocialLink(id: string) {
    await this.ensureSocialLinkExists(id);

    await this.prisma.storeSocialLink.delete({
      where: { id },
    });
  }

  private ensureNonEmptyUpdate(dto: object): void {
    const hasDefinedValue = Object.values(dto).some(
      (value) => value !== undefined,
    );

    if (!hasDefinedValue) {
      throw new BadRequestException('At least one field must be provided');
    }
  }

  private async ensureContactExists(id: string): Promise<void> {
    const contact = await this.prisma.storeContact.findUnique({
      where: { id },
      select: { id: true },
    });

    if (!contact) {
      throw new NotFoundException(`Contact ${id} was not found`);
    }
  }

  private async ensureSocialLinkExists(id: string): Promise<void> {
    const socialLink = await this.prisma.storeSocialLink.findUnique({
      where: { id },
      select: { id: true },
    });

    if (!socialLink) {
      throw new NotFoundException(`Social link ${id} was not found`);
    }
  }

  private isUniqueConstraintError(error: unknown): boolean {
    return (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    );
  }
}
