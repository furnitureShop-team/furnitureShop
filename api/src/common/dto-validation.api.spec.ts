import { Body, Controller, INestApplication, Post } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { CreateBannerDto } from '../banners/dto/create-banner.dto.js';
import { CreateCategoryDto } from '../categories/dto/create-category.dto.js';
import { configureApp } from '../configure-app.js';
import { CreateOrderDto } from '../orders/dto/create-order.dto.js';
import { CreateProductDto } from '../products/dto/create-product.dto.js';

@Controller('dto-validation')
class DtoValidationTestController {
  @Post('orders')
  createOrder(@Body() dto: CreateOrderDto) {
    return dto;
  }

  @Post('products')
  createProduct(@Body() dto: CreateProductDto) {
    return dto;
  }

  @Post('categories')
  createCategory(@Body() dto: CreateCategoryDto) {
    return dto;
  }

  @Post('banners')
  createBanner(@Body() dto: CreateBannerDto) {
    return dto;
  }
}

describe('DTO validation HTTP API', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      controllers: [DtoValidationTestController],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it.each([
    [
      'orders',
      {
        customerName: '   ',
        customerPhone: '+996700123456',
        paymentMethod: 'CASH_ON_DELIVERY',
        deliveryMethod: 'PICKUP',
        items: [
          { productId: '123e4567-e89b-42d3-a456-426614174000', quantity: 1 },
        ],
      },
    ],
    [
      'products',
      {
        name: 'Office chair',
        slug: 'office-chair',
        price: 100,
        categoryId: 'category-id',
        currency: 'US$',
      },
    ],
    ['categories', { name: '   ', slug: 'office-chairs' }],
    [
      'banners',
      {
        title: 'Sale',
        image: 'ftp://example.com/banner.webp',
      },
    ],
  ])('returns HTTP 400 for invalid %s input', async (resource, payload) => {
    const response = await request(app.getHttpServer())
      .post(`/dto-validation/${resource}`)
      .send(payload)
      .expect(400);

    expect(response.body.statusCode).toBe(400);
    expect(Array.isArray(response.body.message)).toBe(true);
  });

  it('normalizes valid payloads and returns HTTP 201', async () => {
    const response = await request(app.getHttpServer())
      .post('/dto-validation/products')
      .send({
        name: '  Office chair  ',
        slug: ' office-chair ',
        price: 100,
        categoryId: ' category-id ',
        currency: ' kgs ',
      })
      .expect(201);

    expect(response.body).toMatchObject({
      name: 'Office chair',
      slug: 'office-chair',
      categoryId: 'category-id',
      currency: 'KGS',
    });
  });
});
