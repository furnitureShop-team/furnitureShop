import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import type { AuthRequest } from '../auth/types/auth-request.type.js';
import { WishlistService } from './wishlist.service.js';
import { WishlistQueryDto } from './dto/wishlist-query.dto.js';
import { MergeWishlistDto } from './dto/merge-wishlist.dto.js';

@Controller('wishlist')
@UseGuards(JwtAuthGuard)
export class WishlistController {
  constructor(private readonly wishlistService: WishlistService) {}

  @Get()
  findAll(@Req() request: AuthRequest, @Query() query: WishlistQueryDto) {
    return this.wishlistService.findAll(request.user!.id, query);
  }

  @Put(':productId')
  add(
    @Req() request: AuthRequest,
    @Param('productId', ParseUUIDPipe) productId: string,
  ) {
    return this.wishlistService.add(request.user!.id, productId);
  }

  @Delete(':productId')
  remove(
    @Req() request: AuthRequest,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Query('mergeDeadline', new ParseIntPipe({ optional: true }))
    mergeDeadline?: number,
  ) {
    if (mergeDeadline !== undefined) {
      return this.wishlistService.remove(
        request.user!.id,
        productId,
        mergeDeadline,
      );
    }
    return this.wishlistService.remove(request.user!.id, productId);
  }

  @Post('merge')
  @HttpCode(HttpStatus.OK)
  merge(@Req() request: AuthRequest, @Body() dto: MergeWishlistDto) {
    return this.wishlistService.merge(request.user!.id, dto);
  }
}
