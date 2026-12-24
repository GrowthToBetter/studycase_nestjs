import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class PaymentWebhookDto {
  @ApiProperty({ example: '990e8400-e29b-41d4-a716-446655440001' })
  @IsUUID()
  orderId: string;

  @ApiPropertyOptional({ example: 'VIRTUAL_ACCOUNT', maxLength: 50 })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  paymentMethod?: string;

  @ApiPropertyOptional({ example: 'WH-PAY-20261224-0001', maxLength: 128 })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  paymentReference?: string;
}
