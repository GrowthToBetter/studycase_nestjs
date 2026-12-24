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
  Put,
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
import { RolesGuard } from '../common/guards/roles.guard';
import {
  AssignGateStaffDto,
  AssignGateTiersDto,
} from './dto/assign-gate.dto';
import { CreateGateDto } from './dto/create-gate.dto';
import { ListGatesQueryDto } from './dto/list-gates-query.dto';
import { UpdateGateDto } from './dto/update-gate.dto';
import { GatesService } from './gates.service';

@ApiTags('Gates')
@Controller('events/:eventId/gates')
@UseGuards(AuthGuard, RolesGuard)
@ApiBearerAuth()
export class GatesController {
  constructor(private readonly gatesService: GatesService) {}

  @Post()
  @Roles('ADMIN', 'ORGANIZER')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a gate for an event' })
  @ApiParam({ name: 'eventId', format: 'uuid' })
  @ApiResponse({ status: 201, description: 'Create gate success' })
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
    description: 'Gate code already exists for this event',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 422,
    description: 'Unprocessable entity',
    type: ErrorResponseDto,
  })
  async create(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateGateDto,
  ) {
    const data = await this.gatesService.create(eventId, user, dto);
    return ok(data, 'Create gate success', HttpStatus.CREATED);
  }

  @Get()
  @Roles('ADMIN', 'ORGANIZER', 'STAFF', 'GATE_STAFF')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List gates for an event' })
  @ApiParam({ name: 'eventId', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Get gates success' })
  @ApiResponse({
    status: 400,
    description: 'Invalid UUID or isActive filter',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden: requires ADMIN, event owner ORGANIZER, or assigned STAFF/GATE_STAFF',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Event not found',
    type: ErrorResponseDto,
  })
  async findAll(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListGatesQueryDto,
  ) {
    const data = await this.gatesService.findAll(eventId, user, query);
    return ok(data, 'Get gates success', HttpStatus.OK);
  }

  @Patch(':gateId')
  @Roles('ADMIN', 'ORGANIZER')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Update a gate (event owner or ADMIN)' })
  @ApiParam({ name: 'eventId', format: 'uuid' })
  @ApiParam({ name: 'gateId', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Update gate success' })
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
    description: 'Event or gate not found',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 409,
    description: 'Gate code already exists for this event',
    type: ErrorResponseDto,
  })
  async update(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Param('gateId', ParseUUIDPipe) gateId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateGateDto,
  ) {
    const data = await this.gatesService.update(eventId, gateId, user, dto);
    return ok(data, 'Update gate success', HttpStatus.OK);
  }

  @Delete(':gateId')
  @Roles('ADMIN', 'ORGANIZER')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete a gate (event owner or ADMIN)' })
  @ApiParam({ name: 'eventId', format: 'uuid' })
  @ApiParam({ name: 'gateId', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Delete gate success' })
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
    description: 'Event or gate not found',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 409,
    description: 'Conflict: gate has related check-in logs',
    type: ErrorResponseDto,
  })
  async remove(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Param('gateId', ParseUUIDPipe) gateId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const data = await this.gatesService.remove(eventId, gateId, user);
    return ok(data, 'Delete gate success', HttpStatus.OK);
  }

  @Put(':gateId/tiers')
  @Roles('ADMIN', 'ORGANIZER')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Restrict allowed ticket tiers for a gate' })
  @ApiParam({ name: 'eventId', format: 'uuid' })
  @ApiParam({ name: 'gateId', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Gate tiers updated successfully' })
  @ApiResponse({
    status: 400,
    description: 'Invalid tier IDs',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden: requires event owner or ADMIN',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Event or gate not found',
    type: ErrorResponseDto,
  })
  async assignTiers(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Param('gateId', ParseUUIDPipe) gateId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AssignGateTiersDto,
  ) {
    const data = await this.gatesService.assignTiers(eventId, gateId, user, dto);
    return ok(data, 'Gate tiers updated successfully', HttpStatus.OK);
  }

  @Put(':gateId/staff')
  @Roles('ADMIN', 'ORGANIZER')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Assign STAFF users to a specific gate' })
  @ApiParam({ name: 'eventId', format: 'uuid' })
  @ApiParam({ name: 'gateId', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Gate staff updated successfully' })
  @ApiResponse({
    status: 400,
    description: 'Invalid staff IDs',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden: requires event owner or ADMIN',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Event or gate not found',
    type: ErrorResponseDto,
  })
  async assignStaff(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Param('gateId', ParseUUIDPipe) gateId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AssignGateStaffDto,
  ) {
    const data = await this.gatesService.assignStaff(eventId, gateId, user, dto);
    return ok(data, 'Gate staff updated successfully', HttpStatus.OK);
  }
}
