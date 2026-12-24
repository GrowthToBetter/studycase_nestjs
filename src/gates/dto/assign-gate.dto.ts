import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsUUID } from 'class-validator';

export class AssignGateTiersDto {
  @ApiProperty({
    type: [String],
    maxItems: 100,
    example: ['770e8400-e29b-41d4-a716-446655440001'],
    description: 'Allowed ticket tier IDs for this gate (empty = all tiers)',
  })
  @IsArray()
  @ArrayMaxSize(100)
  @IsUUID('4', { each: true })
  ticketTierIds: string[];
}

export class AssignGateStaffDto {
  @ApiProperty({
    type: [String],
    maxItems: 100,
    example: ['550e8400-e29b-41d4-a716-446655440002'],
    description:
      'Assigned STAFF/GATE_STAFF user IDs for this gate (fail-closed: empty = no staff assigned)',
  })
  @IsArray()
  @ArrayMaxSize(100)
  @IsUUID('4', { each: true })
  staffIds: string[];
}
