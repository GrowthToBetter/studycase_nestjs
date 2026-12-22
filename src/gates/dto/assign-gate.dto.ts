import { ApiProperty } from '@nestjs/swagger';
import { IsArray, IsUUID } from 'class-validator';

export class AssignGateTiersDto {
  @ApiProperty({
    type: [String],
    example: ['770e8400-e29b-41d4-a716-446655440001'],
    description: 'Allowed ticket tier IDs for this gate (empty = all tiers)',
  })
  @IsArray()
  @IsUUID('4', { each: true })
  ticketTierIds: string[];
}

export class AssignGateStaffDto {
  @ApiProperty({
    type: [String],
    example: ['550e8400-e29b-41d4-a716-446655440002'],
    description: 'Assigned STAFF user IDs for this gate (empty = any staff)',
  })
  @IsArray()
  @IsUUID('4', { each: true })
  staffIds: string[];
}
