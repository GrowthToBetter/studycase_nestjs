import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  AuthenticatedRequest,
  AuthenticatedUser,
  CurrentUser,
  Roles,
} from '../common/decorators/auth.decorators';
import {
  ErrorResponseDto,
  ok,
  okPaginated,
} from '../common/dto/api-response.dto';
import { AuthGuard } from '../common/guards/auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { CreateOrderDto } from './dto/create-order.dto';
import { ListOrdersQueryDto } from './dto/list-orders-query.dto';
import { PayOrderDto } from './dto/pay-order.dto';
import { PaymentWebhookDto } from './dto/payment-webhook.dto';
import { OrdersService } from './orders.service';

@ApiTags('Orders')
@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Post('webhook/payment')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Simulated payment webhook (protected by HMAC-SHA256 signature)',
  })
  @ApiHeader({
    name: 'X-Webhook-Signature',
    required: true,
    description:
      'HMAC-SHA256 hex digest of "<X-Webhook-Timestamp>.<rawBody>"',
  })
  @ApiHeader({
    name: 'X-Webhook-Timestamp',
    required: true,
    description: 'Unix epoch seconds (accepted within ±300s replay window)',
  })
  @ApiResponse({
    status: 200,
    description: 'Order paid via webhook and signed QR tickets issued',
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid payload',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Invalid, expired, or missing webhook HMAC signature/timestamp',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Order not found',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 409,
    description: 'Order already PAID, EXPIRED, or CANCELLED',
    type: ErrorResponseDto,
  })
  async paymentWebhook(
    @Headers('x-webhook-signature') signature: string | undefined,
    @Headers('x-webhook-timestamp') timestamp: string | undefined,
    @Req() req: AuthenticatedRequest,
    @Body() dto: PaymentWebhookDto,
  ) {
    const rawBody = req.rawBody?.toString('utf8') ?? JSON.stringify(dto);
    const data = await this.ordersService.handlePaymentWebhook(
      signature,
      timestamp,
      rawBody,
      dto,
    );
    return ok(data, 'Order paid and confirmed via webhook', HttpStatus.OK);
  }

  @Post()
  @UseGuards(AuthGuard, RolesGuard)
  @Roles('ATTENDEE', 'ORGANIZER', 'ADMIN')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create an order / booking with idempotency and quota lock',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: 'Unique key per user to guarantee idempotent checkout',
  })
  @ApiResponse({ status: 201, description: 'Create order success' })
  @ApiResponse({
    status: 400,
    description: 'Missing Idempotency-Key or invalid request payload',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden role',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Event or ticket tier not found',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 409,
    description: 'Insufficient ticket quota',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 422,
    description: 'Event or ticket tier is not open for booking',
    type: ErrorResponseDto,
  })
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() dto: CreateOrderDto,
  ) {
    const data = await this.ordersService.create(user, idempotencyKey, dto);
    return ok(data, 'Create order success', HttpStatus.CREATED);
  }

  @Post(':id/pay')
  @UseGuards(AuthGuard, RolesGuard)
  @Roles('ADMIN')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Admin manual override to mark a PENDING order PAID and issue tickets',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({
    status: 200,
    description: 'Order paid and confirmed successfully',
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid UUID or payload',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden: requires ADMIN role (use payment webhook for automated confirmation)',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Order not found',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 409,
    description: 'Order is already PAID, EXPIRED, or CANCELLED',
    type: ErrorResponseDto,
  })
  async pay(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: PayOrderDto,
  ) {
    const data = await this.ordersService.pay(id, user, dto);
    return ok(data, 'Order paid and confirmed successfully', HttpStatus.OK);
  }

  @Get()
  @UseGuards(AuthGuard, RolesGuard)
  @Roles('ATTENDEE', 'ORGANIZER', 'ADMIN')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List orders with pagination and filters' })
  @ApiResponse({ status: 200, description: 'Get orders success' })
  @ApiResponse({
    status: 400,
    description: 'Invalid query parameters or date range',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized',
    type: ErrorResponseDto,
  })
  async findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListOrdersQueryDto,
  ) {
    const { items, paging } = await this.ordersService.findAll(user, query);
    return okPaginated(items, paging, 'Get orders success', HttpStatus.OK);
  }

  @Get(':id')
  @UseGuards(AuthGuard, RolesGuard)
  @Roles('ATTENDEE', 'ORGANIZER', 'ADMIN')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get order detail with line items' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Get order detail success' })
  @ApiResponse({
    status: 400,
    description: 'Invalid UUID format',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden: not order owner',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Order not found',
    type: ErrorResponseDto,
  })
  async findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const data = await this.ordersService.findOne(id, user);
    return ok(data, 'Get order detail success', HttpStatus.OK);
  }

  @Post(':id/cancel')
  @UseGuards(AuthGuard, RolesGuard)
  @Roles('ATTENDEE', 'ORGANIZER', 'ADMIN')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel a PENDING order and release quota' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({
    status: 200,
    description: 'Order cancelled and quota released successfully',
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid UUID format',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden: not order owner',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Order not found',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 409,
    description: 'Only PENDING orders can be cancelled',
    type: ErrorResponseDto,
  })
  async cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const data = await this.ordersService.cancel(id, user);
    return ok(
      data,
      'Order cancelled and quota released successfully',
      HttpStatus.OK,
    );
  }
}
