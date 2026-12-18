import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, IsUUID, MaxLength } from 'class-validator';

export class ScanTicketDto {
  @ApiProperty({ example: '660e8400-e29b-41d4-a716-446655440001' })
  @IsUUID()
  eventId: string;

  @ApiProperty({ example: '880e8400-e29b-41d4-a716-446655440001' })
  @IsUUID()
  gateId: string;

  @ApiProperty({ example: 'TKT-20261211-VIP-0001', maxLength: 64 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  ticketCode: string;
}
