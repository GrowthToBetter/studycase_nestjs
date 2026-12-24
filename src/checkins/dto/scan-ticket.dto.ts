import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class ScanTicketDto {
  @ApiProperty({ example: '660e8400-e29b-41d4-a716-446655440001' })
  @IsUUID()
  eventId: string;

  @ApiProperty({ example: '880e8400-e29b-41d4-a716-446655440001' })
  @IsUUID()
  gateId: string;

  @ApiPropertyOptional({
    example: 'TKT-20261211-VIP-0001',
    maxLength: 64,
    description:
      'Ticket code (ADMIN manual override only; non-ADMIN scanners must provide signed qrPayload)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  ticketCode?: string;

  @ApiPropertyOptional({
    example: 'TKT-20261211-VIP-0001.a1b2c3d4e5f6...',
    maxLength: 255,
    description: 'Signed tamper-proof QR payload (HMAC-SHA256)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  qrPayload?: string;
}
