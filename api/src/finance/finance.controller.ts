import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import type { AuthRequest } from '../auth/types/auth-request.type.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../common/guards/roles.guard.js';
import {
  CreateFinanceEntryDto,
  FinanceEntriesQueryDto,
  UpdateFinanceEntryDto,
} from './dto/finance-entry.dto.js';
import { FinanceService } from './finance.service.js';

@Controller('finance/entries')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
export class FinanceController {
  constructor(private readonly financeService: FinanceService) {}

  /** GET /finance/entries[?from&to&type&page&limit] */
  @Get()
  findAll(@Query() query: FinanceEntriesQueryDto) {
    return this.financeService.findAll(query);
  }

  @Post()
  create(@Req() request: AuthRequest, @Body() dto: CreateFinanceEntryDto) {
    return this.financeService.create(dto, request.user?.id);
  }

  @Patch(':id')
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateFinanceEntryDto,
  ) {
    return this.financeService.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.financeService.remove(id);
  }
}
