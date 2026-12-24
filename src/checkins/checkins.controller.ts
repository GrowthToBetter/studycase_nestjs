import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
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
import { CheckinsService } from './checkins.service';
import { ListCheckinLogsQueryDto } from './dto/list-checkin-logs-query.dto';
import { ScanTicketDto } from './dto/scan-ticket.dto';

@ApiTags('Check-ins')
@Controller('checkins')
@UseGuards(AuthGuard, RolesGuard)
@Roles('ADMIN', 'ORGANIZER', 'STAFF', 'GATE_STAFF')
@ApiBearerAuth()
export class CheckinsController {
  constructor(private readonly checkinsService: CheckinsService) {}

  @Post('scan')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Scan a ticket for gate check-in with atomic double-scan guard',
  })
  @ApiResponse({ status: 200, description: 'Ticket check-in successful' })
  @ApiResponse({
    status: 400,
    description: 'Invalid request payload',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden: requires ADMIN, ORGANIZER, or STAFF role',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Event, gate, or ticket not found',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 409,
    description: 'Ticket has already been checked in (double scan)',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 422,
    description: 'Ticket cancelled, wrong event, or gate inactive',
    type: ErrorResponseDto,
  })
  async scan(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ScanTicketDto,
  ) {
    const data = await this.checkinsService.scan(user, dto);
    return ok(data, 'Ticket check-in successful', HttpStatus.OK);
  }

  @Get('logs')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'List check-in audit logs with pagination and filters',
  })
  @ApiResponse({ status: 200, description: 'Get check-in audit logs success' })
  @ApiResponse({
    status: 400,
    description: 'Invalid date range or status filter',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden: requires ADMIN, ORGANIZER, or STAFF role',
    type: ErrorResponseDto,
  })
  async findLogs(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListCheckinLogsQueryDto,
  ) {
    const { items, paging } = await this.checkinsService.findLogs(user, query);
    return okPaginated(
      items,
      paging,
      'Get check-in audit logs success',
      HttpStatus.OK,
    );
  }
}
