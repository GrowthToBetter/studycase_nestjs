import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { eventStatusEnum } from '../../database/schema';
import { EventStatus } from './create-event.dto';

export class ListEventsQueryDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 10, minimum: 1, maximum: 100 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  size?: number = 10;

  @ApiPropertyOptional({ enum: eventStatusEnum.enumValues })
  @IsOptional()
  @IsIn(eventStatusEnum.enumValues, { message: 'Invalid status filter' })
  status?: EventStatus;

  @ApiPropertyOptional({ description: 'Search by title or venue', maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;
}
