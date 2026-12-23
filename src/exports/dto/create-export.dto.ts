import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { exportTypeEnum } from '../../database/schema';

export type ExportType = (typeof exportTypeEnum.enumValues)[number];

export class CreateExportDto {
  @ApiProperty({ enum: exportTypeEnum.enumValues, example: 'ATTENDEES' })
  @IsIn(exportTypeEnum.enumValues, { message: 'Invalid export type' })
  type: ExportType;

  @ApiProperty({ example: '660e8400-e29b-41d4-a716-446655440001' })
  @IsUUID()
  eventId: string;

  @ApiPropertyOptional({
    description: 'Ticket status (for ATTENDEES) or check-in status (for CHECKIN_LOGS)',
    example: 'VALID',
  })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  status?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  tierId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  gateId?: string;

  @ApiPropertyOptional({ example: '2026-12-01T00:00:00.000Z' })
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @ApiPropertyOptional({ example: '2026-12-31T23:59:59.000Z' })
  @IsOptional()
  @IsDateString()
  endDate?: string;
}
