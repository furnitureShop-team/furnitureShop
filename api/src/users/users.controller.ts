import { Role } from '@prisma/client';
import { UsersService } from './users.service.js';
import { RolesGuard } from '../common/guards/roles.guard.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { UpdateUserRoleDto } from './dto/update-user-role.dto.js';
import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { AuthRequest } from '../auth/types/auth-request.type.js';
import { FindManagedUsersDto } from './dto/find-managed-users.dto.js';
import { CreateManagedUserDto } from './dto/create-managed-user.dto.js';

@Controller('users')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  findAll(@Query() query: FindManagedUsersDto, @Req() request: AuthRequest) {
    return this.usersService.findAllForRoleManagement(request.user!.id, query);
  }

  @Get('role-audit')
  findRoleAssignmentAudit(@Query() query: FindManagedUsersDto) {
    return this.usersService.findRoleAssignmentAudit(query);
  }

  @Post()
  createUser(@Body() dto: CreateManagedUserDto, @Req() request: AuthRequest) {
    return this.usersService.createManagedUser(request.user!.id, dto);
  }

  @Patch(':id/role')
  updateRole(
    @Param('id') id: string,
    @Body() dto: UpdateUserRoleDto,
    @Req() request: AuthRequest,
  ) {
    return this.usersService.updateManagedRole(request.user!.id, id, dto.role);
  }
}
