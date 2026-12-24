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
  Roles,
} from '../common/decorators/auth.decorators';
import { ErrorResponseDto, ok } from '../common/dto/api-response.dto';
import { AuthGuard } from '../common/guards/auth.guard';
import { OptionalAuthGuard } from '../common/guards/optional-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { CreateTicketTierDto } from './dto/create-ticket-tier.dto';
import { ListTicketTiersQueryDto } from './dto/list-ticket-tiers-query.dto';
import { UpdateTicketTierDto } from './dto/update-ticket-tier.dto';
import { TicketTiersService } from './ticket-tiers.service';

@ApiTags('Ticket Tiers')
@Controller('events/:eventId/tiers')
export class TicketTiersController {
  constructor(private readonly ticketTiersService: TicketTiersService) {}

  @Post()
  @UseGuards(AuthGuard, RolesGuard)
  @Roles('ADMIN', 'ORGANIZER')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a ticket tier for an event' })
  @ApiParam({ name: 'eventId', format: 'uuid' })
  @ApiResponse({ status: 201, description: 'Create ticket tier success' })
  @ApiResponse({
    status: 400,
    description: 'Invalid request payload or UUID',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden: requires event owner or ADMIN',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Event not found',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 409,
    description: 'Ticket tier name already exists for this event',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 422,
    description: 'Invalid sale window',
    type: ErrorResponseDto,
  })
  async create(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateTicketTierDto,
  ) {
    const data = await this.ticketTiersService.create(eventId, user, dto);
    return ok(data, 'Create ticket tier success', HttpStatus.CREATED);
  }

  @Get()
  @UseGuards(OptionalAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List ticket tiers for an event' })
  @ApiParam({ name: 'eventId', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Get ticket tiers success' })
  @ApiResponse({
    status: 400,
    description: 'Invalid UUID or status filter',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Event not found',
    type: ErrorResponseDto,
  })
  async findAll(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Query() query: ListTicketTiersQueryDto,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    const data = await this.ticketTiersService.findAll(eventId, query, user);
    return ok(data, 'Get ticket tiers success', HttpStatus.OK);
  }

  @Get(':tierId')
  @UseGuards(OptionalAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get ticket tier detail' })
  @ApiParam({ name: 'eventId', format: 'uuid' })
  @ApiParam({ name: 'tierId', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Get ticket tier detail success' })
  @ApiResponse({
    status: 400,
    description: 'Invalid UUID format',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Ticket tier not found',
    type: ErrorResponseDto,
  })
  async findOne(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Param('tierId', ParseUUIDPipe) tierId: string,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    const data = await this.ticketTiersService.findOne(eventId, tierId, user);
    return ok(data, 'Get ticket tier detail success', HttpStatus.OK);
  }

  @Patch(':tierId')
  @UseGuards(AuthGuard, RolesGuard)
  @Roles('ADMIN', 'ORGANIZER')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Update a ticket tier (event owner or ADMIN)' })
  @ApiParam({ name: 'eventId', format: 'uuid' })
  @ApiParam({ name: 'tierId', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Update ticket tier success' })
  @ApiResponse({
    status: 400,
    description: 'Invalid request payload or UUID',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden: requires event owner or ADMIN',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Event or ticket tier not found',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 409,
    description: 'Ticket tier name already exists for this event',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 422,
    description: 'Invalid quota or sale window',
    type: ErrorResponseDto,
  })
  async update(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Param('tierId', ParseUUIDPipe) tierId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateTicketTierDto,
  ) {
    const data = await this.ticketTiersService.update(
      eventId,
      tierId,
      user,
      dto,
    );
    return ok(data, 'Update ticket tier success', HttpStatus.OK);
  }

  @Delete(':tierId')
  @UseGuards(AuthGuard, RolesGuard)
  @Roles('ADMIN', 'ORGANIZER')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete a ticket tier (event owner or ADMIN)' })
  @ApiParam({ name: 'eventId', format: 'uuid' })
  @ApiParam({ name: 'tierId', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Delete ticket tier success' })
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
    description: 'Forbidden: requires event owner or ADMIN',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Event or ticket tier not found',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 409,
    description: 'Conflict: ticket tier has related orders or tickets',
    type: ErrorResponseDto,
  })
  async remove(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Param('tierId', ParseUUIDPipe) tierId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const data = await this.ticketTiersService.remove(eventId, tierId, user);
    return ok(data, 'Delete ticket tier success', HttpStatus.OK);
  }
}
