import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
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
import { Throttle } from '@nestjs/throttler';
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
import { CreateExportDto } from './dto/create-export.dto';
import { ListExportsQueryDto } from './dto/list-exports-query.dto';
import { ExportsService } from './exports.service';

@ApiTags('Exports')
@Controller('exports')
@UseGuards(AuthGuard, RolesGuard)
@Roles('ADMIN', 'ORGANIZER')
@ApiBearerAuth()
export class ExportsController {
  constructor(private readonly exportsService: ExportsService) {}

  @Post()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Queue an async CSV export job (ATTENDEES or CHECKIN_LOGS)',
  })
  @ApiResponse({ status: 202, description: 'Export job queued' })
  @ApiResponse({
    status: 400,
    description: 'Invalid export type, status filter, or date range',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden: requires ADMIN or event owner ORGANIZER',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Event not found',
    type: ErrorResponseDto,
  })
  async requestExport(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateExportDto,
  ) {
    const data = await this.exportsService.requestExport(user, dto);
    return ok(data, 'Export job queued', HttpStatus.ACCEPTED);
  }

  @Get()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List async CSV export jobs with pagination' })
  @ApiResponse({ status: 200, description: 'Get export jobs success' })
  @ApiResponse({
    status: 400,
    description: 'Invalid query parameters',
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
  async findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListExportsQueryDto,
  ) {
    const { items, paging } = await this.exportsService.findAll(user, query);
    return okPaginated(items, paging, 'Get export jobs success', HttpStatus.OK);
  }

  @Get(':jobId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get async CSV export job status and CSV content' })
  @ApiParam({ name: 'jobId', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Get export job success' })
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
    description: 'Forbidden: not job requester or ADMIN',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Export job not found',
    type: ErrorResponseDto,
  })
  async findOne(
    @Param('jobId', ParseUUIDPipe) jobId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const data = await this.exportsService.findOne(jobId, user);
    return ok(data, 'Get export job success', HttpStatus.OK);
  }
}
