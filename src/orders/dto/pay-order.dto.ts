import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class PayOrderDto {
  @ApiPropertyOptional({ example: 'VIRTUAL_ACCOUNT', maxLength: 50 })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  paymentMethod?: string;

  @ApiPropertyOptional({ example: 'PAY-20261217-0001', maxLength: 128 })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  paymentReference?: string;
}
