import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { waitlistStatusEnum } from '../../database/schema';

export type WaitlistStatus = (typeof waitlistStatusEnum.enumValues)[number];

export class ListWaitlistQueryDto {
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

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  tierId?: string;

  @ApiPropertyOptional({ enum: waitlistStatusEnum.enumValues })
  @IsOptional()
  @IsIn(waitlistStatusEnum.enumValues, {
    message: 'Invalid waitlist status filter',
  })
  status?: WaitlistStatus;
}
