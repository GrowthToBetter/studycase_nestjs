import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { exportStatusEnum, exportTypeEnum } from '../../database/schema';
import { ExportType } from './create-export.dto';

export type ExportStatus = (typeof exportStatusEnum.enumValues)[number];

export class ListExportsQueryDto {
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

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  eventId?: string;

  @ApiPropertyOptional({ enum: exportTypeEnum.enumValues })
  @IsOptional()
  @IsIn(exportTypeEnum.enumValues, { message: 'Invalid export type filter' })
  type?: ExportType;

  @ApiPropertyOptional({ enum: exportStatusEnum.enumValues })
  @IsOptional()
  @IsIn(exportStatusEnum.enumValues, {
    message: 'Invalid export status filter',
  })
  status?: ExportStatus;
}
