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
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { ContactsService } from './contacts.service.js';
import { CreateStoreContactDto } from './dto/create-store-contact.dto.js';
import { UpdateStoreContactDto } from './dto/update-store-contact.dto.js';
import { CreateSocialLinkDto } from './dto/create-social-link.dto.js';
import { UpdateSocialLinkDto } from './dto/update-social-link.dto.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../common/guards/roles.guard.js';

@Controller('contacts')
export class ContactsController {
  constructor(private readonly contactsService: ContactsService) {}

  @Get()
  findPublic() {
    return this.contactsService.findPublic();
  }

  @Get('admin')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  findAllForAdmin() {
    return this.contactsService.findAllForAdmin();
  }

  @Post('admin')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  createContact(@Body() dto: CreateStoreContactDto) {
    return this.contactsService.createContact(dto);
  }

  @Patch('admin/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  updateContact(@Param('id') id: string, @Body() dto: UpdateStoreContactDto) {
    return this.contactsService.updateContact(id, dto);
  }

  @Delete('admin/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteContact(@Param('id') id: string) {
    return this.contactsService.deleteContact(id);
  }

  @Post('admin/social-links')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  createSocialLink(@Body() dto: CreateSocialLinkDto) {
    return this.contactsService.createSocialLink(dto);
  }

  @Patch('admin/social-links/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  updateSocialLink(@Param('id') id: string, @Body() dto: UpdateSocialLinkDto) {
    return this.contactsService.updateSocialLink(id, dto);
  }

  @Delete('admin/social-links/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteSocialLink(@Param('id') id: string) {
    return this.contactsService.deleteSocialLink(id);
  }
}
