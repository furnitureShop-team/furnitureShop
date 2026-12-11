import { Role } from '@prisma/client';
import { InventoryService } from './inventory.service.js';
import { RolesGuard } from '../common/guards/roles.guard.js';
import { TransferUnitsDto } from './dto/transfer-units.dto.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { UpdateWarehouseDto } from './dto/update-warehouse.dto.js';
import { CreateWarehouseDto } from './dto/create-warehouse.dto.js';
import { ReceiveInventoryDto } from './dto/receive-inventory.dto.js';
import type { AuthRequest } from '../auth/types/auth-request.type.js';
import { UpdateUnitStatusDto } from './dto/update-unit-status.dto.js';
import {
  FindInventoryDto,
  FindMovementsDto,
} from './dto/find-inventory.dto.js';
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
import { TransferQuantityDto } from './dto/transfer-quantity.dto.js';

@Controller('inventory')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.WAREHOUSE, Role.ADMIN)
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get('products')
  findProducts() {
    return this.inventoryService.findProducts();
  }

  @Get('warehouses')
  findWarehouses() {
    return this.inventoryService.findWarehouses();
  }

  @Post('warehouses')
  @Roles(Role.ADMIN)
  createWarehouse(@Body() dto: CreateWarehouseDto) {
    return this.inventoryService.createWarehouse(dto);
  }

  @Patch('warehouses/:id')
  @Roles(Role.ADMIN)
  updateWarehouse(@Param('id') id: string, @Body() dto: UpdateWarehouseDto) {
    return this.inventoryService.updateWarehouse(id, dto);
  }

  @Get('units')
  findUnits(@Query() query: FindInventoryDto) {
    return this.inventoryService.findUnits(query);
  }

  @Get('scan/:barcode')
  scan(@Param('barcode') barcode: string) {
    return this.inventoryService.scan(barcode);
  }

  @Get('units/:barcode/label')
  getLabel(@Param('barcode') barcode: string) {
    return this.inventoryService.getLabel(barcode);
  }

  @Post('receive')
  receive(@Body() dto: ReceiveInventoryDto, @Req() req: AuthRequest) {
    return this.inventoryService.receive(dto, req.user!.id);
  }

  @Post('transfers/by-quantity')
  transferByQuantity(
    @Body() dto: TransferQuantityDto,
    @Req() req: AuthRequest,
  ) {
    return this.inventoryService.transferByQuantity(dto, req.user!.id);
  }

  @Post('transfers')
  transfer(@Body() dto: TransferUnitsDto, @Req() req: AuthRequest) {
    return this.inventoryService.transfer(dto, req.user!.id);
  }

  @Patch('units/:id/status')
  updateUnitStatus(
    @Param('id') id: string,
    @Body() dto: UpdateUnitStatusDto,
    @Req() req: AuthRequest,
  ) {
    return this.inventoryService.updateUnitStatus(id, dto, req.user!.id);
  }

  @Get('movements')
  findMovements(@Query() query: FindMovementsDto) {
    return this.inventoryService.findMovements(query);
  }
}
