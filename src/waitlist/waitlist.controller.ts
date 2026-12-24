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
import { JoinWaitlistDto } from './dto/join-waitlist.dto';
import { ListWaitlistQueryDto } from './dto/list-waitlist-query.dto';
import { WaitlistService } from './waitlist.service';

@ApiTags('Waitlist')
@Controller()
@UseGuards(AuthGuard, RolesGuard)
@ApiBearerAuth()
export class WaitlistController {
  constructor(private readonly waitlistService: WaitlistService) {}

  @Post('events/:eventId/tiers/:tierId/waitlist')
  @Roles('ATTENDEE', 'ORGANIZER', 'ADMIN')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Join waitlist when a ticket tier is sold out' })
  @ApiParam({ name: 'eventId', format: 'uuid' })
  @ApiParam({ name: 'tierId', format: 'uuid' })
  @ApiResponse({ status: 201, description: 'Joined waitlist successfully' })
  @ApiResponse({
    status: 400,
    description: 'Invalid UUID or request payload',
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
    description: 'User already on waitlist for this tier',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 422,
    description: 'Tier is not sold out or event not published',
    type: ErrorResponseDto,
  })
  async join(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Param('tierId', ParseUUIDPipe) tierId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: JoinWaitlistDto,
  ) {
    const data = await this.waitlistService.join(eventId, tierId, user, dto);
    return ok(data, 'Joined waitlist successfully', HttpStatus.CREATED);
  }

  @Get('waitlist')
  @Roles('ATTENDEE', 'ORGANIZER', 'ADMIN')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List waitlist entries with pagination and filters' })
  @ApiResponse({ status: 200, description: 'Get waitlist entries success' })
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
  async findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListWaitlistQueryDto,
  ) {
    const { items, paging } = await this.waitlistService.findAll(user, query);
    return okPaginated(
      items,
      paging,
      'Get waitlist entries success',
      HttpStatus.OK,
    );
  }
}
