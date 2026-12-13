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
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { AboutService } from './about.service.js';
import { GetAboutQueryDto } from './dto/get-about-query.dto.js';
import { UpdateAboutDto } from './dto/update-about.dto.js';
import { CreateAboutHighlightDto } from './dto/create-about-highlight.dto.js';
import { UpdateAboutHighlightDto } from './dto/update-about-highlight.dto.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../common/guards/roles.guard.js';

@Controller('about')
export class AboutController {
  constructor(private readonly aboutService: AboutService) {}

  @Get()
  findPublic(@Query() query: GetAboutQueryDto) {
    return this.aboutService.findPublic(query.locale ?? 'ru');
  }

  @Get('admin')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  findForAdmin() {
    return this.aboutService.findForAdmin();
  }

  @Patch('admin')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  updateAbout(@Body() dto: UpdateAboutDto) {
    return this.aboutService.updateAbout(dto);
  }

  @Post('admin/highlights')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  createHighlight(@Body() dto: CreateAboutHighlightDto) {
    return this.aboutService.createHighlight(dto);
  }

  @Patch('admin/highlights/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  updateHighlight(
    @Param('id') id: string,
    @Body() dto: UpdateAboutHighlightDto,
  ) {
    return this.aboutService.updateHighlight(id, dto);
  }

  @Delete('admin/highlights/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  removeHighlight(@Param('id') id: string) {
    return this.aboutService.removeHighlight(id);
  }
}
