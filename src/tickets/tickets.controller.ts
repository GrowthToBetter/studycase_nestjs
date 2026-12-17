import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../common/decorators/auth.decorators';
import {
  ErrorResponseDto,
  ok,
  okPaginated,
} from '../common/dto/api-response.dto';
import { AuthGuard } from '../common/guards/auth.guard';
import { ListTicketsQueryDto } from './dto/list-tickets-query.dto';
import { TicketsService } from './tickets.service';

@ApiTags('Tickets')
@Controller('tickets')
@UseGuards(AuthGuard)
@ApiBearerAuth()
export class TicketsController {
  constructor(private readonly ticketsService: TicketsService) {}

  @Get()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List tickets with pagination and filters' })
  @ApiResponse({ status: 200, description: 'Get tickets success' })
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
    @Query() query: ListTicketsQueryDto,
  ) {
    const { items, paging } = await this.ticketsService.findAll(user, query);
    return okPaginated(items, paging, 'Get tickets success', HttpStatus.OK);
  }

  @Get(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get ticket detail by ID' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Get ticket detail success' })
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
    description: 'Forbidden: not ticket owner',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Ticket not found',
    type: ErrorResponseDto,
  })
  async findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const data = await this.ticketsService.findOne(id, user);
    return ok(data, 'Get ticket detail success', HttpStatus.OK);
  }
}
