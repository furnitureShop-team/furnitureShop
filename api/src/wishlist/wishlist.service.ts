import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { isUUID } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service.js';
import { publicProductSelect } from '../products/public-product.select.js';
import { localizePublicProduct } from '../products/localize-public-product.js';
import { normalizeCatalogLocale } from '../common/utils/localized-catalog-text.js';
import {
  createPaginatedResult,
  getPaginationArgs,
} from '../common/utils/pagination.util.js';
import type { WishlistQueryDto } from './dto/wishlist-query.dto.js';
import type { MergeWishlistDto } from './dto/merge-wishlist.dto.js';

@Injectable()
export class WishlistService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(userId: string, query: WishlistQueryDto) {
    const { skip, take } = getPaginationArgs(query);

    if (!Number.isSafeInteger(skip) || skip < 0 || skip > 2_147_483_647) {
      throw new BadRequestException('Requested page is too large');
    }

    const where: Prisma.WishlistWhereInput = {
      userId,
      product: { is: { isActive: true } },
    };

    const [items, total] = await this.prisma.$transaction(
      [
        this.prisma.wishlist.findMany({
          where,
          skip,
          take,
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          select: { product: { select: publicProductSelect } },
        }),
        this.prisma.wishlist.count({ where }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );

    const locale = normalizeCatalogLocale(query.locale);
    const data = items.map(({ product }) =>
      localizePublicProduct(product, locale),
    );

    return createPaginatedResult(data, total, query);
  }

  async add(userId: string, requestedProductId: string) {
    const productId = requestedProductId.toLowerCase();

    await this.prisma.$transaction(async (transaction) => {
      const [product] = await this.lockActiveProducts(transaction, [productId]);

      if (!product) {
        throw new NotFoundException('Product not found or inactive');
      }

      await transaction.wishlist.createMany({
        data: [{ userId, productId }],
        skipDuplicates: true,
      });
    });

    return { productId };
  }

  async remove(userId: string, requestedProductId: string) {
    const productId = requestedProductId.toLowerCase();

    await this.prisma.wishlist.deleteMany({
      where: { userId, productId },
    });

    return { success: true };
  }

  async merge(userId: string, dto: MergeWishlistDto) {
    const productIds = [
      ...new Set(
        dto.productIds
          .filter(
            (value): value is string =>
              typeof value === 'string' && isUUID(value),
          )
          .map((value) => value.toLowerCase()),
      ),
    ];

    if (productIds.length === 0) return { added: 0 };

    const added = await this.prisma.$transaction(async (transaction) => {
      const products = await this.lockActiveProducts(transaction, productIds);

      if (products.length === 0) return 0;

      const result = await transaction.wishlist.createMany({
        data: products.map(({ id }) => ({ userId, productId: id })),
        skipDuplicates: true,
      });

      return result.count;
    });

    return { added };
  }

  private lockActiveProducts(
    transaction: Prisma.TransactionClient,
    ids: string[],
  ) {
    // FOR SHARE blocks DELETE and non-key updates (including isActive) until
    // insertion commits. KEY SHARE would not protect against deactivation.
    return transaction.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT "id" FROM "Product"
      WHERE "id" IN (${Prisma.join(ids)}) AND "isActive" = true
      ORDER BY "id" ASC
      FOR SHARE
    `);
  }
}
