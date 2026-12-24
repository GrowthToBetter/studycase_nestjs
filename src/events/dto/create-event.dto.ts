import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { Trim } from '../../common/decorators/trim.decorator';
import { eventStatusEnum } from '../../database/schema';

export type EventStatus = (typeof eventStatusEnum.enumValues)[number];

export class CreateEventDto {
  @ApiProperty({ example: 'Jakarta Tech Conference 2026', maxLength: 255 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  title: string;

  @ApiPropertyOptional({
    example: 'Annual engineering and product conference in Jakarta',
  })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ example: 'Jakarta Convention Center', maxLength: 255 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  venue: string;

  @ApiProperty({ example: '2026-12-20T09:00:00.000Z' })
  @IsDateString()
  startAt: string;

  @ApiProperty({ example: '2026-12-20T18:00:00.000Z' })
  @IsDateString()
  endAt: string;

  @ApiPropertyOptional({
    enum: eventStatusEnum.enumValues,
    default: 'DRAFT',
    example: 'DRAFT',
  })
  @IsOptional()
  @IsIn(eventStatusEnum.enumValues)
  status?: EventStatus;
}
