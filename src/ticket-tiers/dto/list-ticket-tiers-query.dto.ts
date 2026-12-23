import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { ticketTierStatusEnum } from '../../database/schema';
import { TicketTierStatus } from './create-ticket-tier.dto';

export class ListTicketTiersQueryDto {
  @ApiPropertyOptional({ enum: ticketTierStatusEnum.enumValues })
  @IsOptional()
  @IsIn(ticketTierStatusEnum.enumValues, {
    message: 'Invalid ticket tier status filter',
  })
  status?: TicketTierStatus;
}
