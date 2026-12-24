import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Trim } from '../../common/decorators/trim.decorator';
import { ticketTierStatusEnum } from '../../database/schema';

export type TicketTierStatus = (typeof ticketTierStatusEnum.enumValues)[number];

export class CreateTicketTierDto {
  @ApiProperty({ example: 'VIP Pass', maxLength: 100 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @ApiPropertyOptional({ example: 'Front row seating and lounge access' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ example: 1500000, minimum: 0, maximum: 1000000000000 })
  @IsInt()
  @Min(0)
  @Max(1_000_000_000_000)
  price: number;

  @ApiProperty({ example: 100, minimum: 1, maximum: 1000000 })
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  totalQuota: number;

  @ApiPropertyOptional({ example: '2026-12-10T00:00:00.000Z' })
  @IsOptional()
  @IsDateString()
  saleStartAt?: string;

  @ApiPropertyOptional({ example: '2026-12-19T23:59:59.000Z' })
  @IsOptional()
  @IsDateString()
  saleEndAt?: string;

  @ApiPropertyOptional({
    enum: ticketTierStatusEnum.enumValues,
    default: 'ACTIVE',
    example: 'ACTIVE',
  })
  @IsOptional()
  @IsIn(ticketTierStatusEnum.enumValues)
  status?: TicketTierStatus;
}
