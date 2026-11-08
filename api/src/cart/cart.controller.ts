import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { CartService } from './cart.service.js';
import { AddCartItemDto } from './dto/add-cart-item.dto.js';
import { UpdateCartItemDto } from './dto/update-cart-item.dto.js';
import { MergeCartDto } from './dto/merge-cart.dto.js';
import type { AuthRequest } from '../auth/types/auth-request.type.js';

@UseGuards(JwtAuthGuard)
@Controller('cart')
export class CartController {
  constructor(private readonly cartService: CartService) {}

  @Get()
  getCart(@Req() req: AuthRequest) {
    return this.cartService.getCart(req.user!.id);
  }

  @Post('items')
  addItem(@Req() req: AuthRequest, @Body() dto: AddCartItemDto) {
    return this.cartService.addItem(req.user!.id, dto.productId, dto.quantity);
  }

  @Patch('items/:productId')
  updateQuantity(
    @Req() req: AuthRequest,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() dto: UpdateCartItemDto,
  ) {
    return this.cartService.updateQuantity(
      req.user!.id,
      productId,
      dto.quantity,
    );
  }

  @Delete('items/:productId')
  removeItem(
    @Req() req: AuthRequest,
    @Param('productId', ParseUUIDPipe) productId: string,
  ) {
    return this.cartService.removeItem(req.user!.id, productId);
  }

  @Delete()
  clearCart(@Req() req: AuthRequest) {
    return this.cartService.clearCart(req.user!.id);
  }

  @Post('merge')
  mergeCart(@Req() req: AuthRequest, @Body() dto: MergeCartDto) {
    return this.cartService.mergeGuestCart(req.user!.id, dto);
  }
}
