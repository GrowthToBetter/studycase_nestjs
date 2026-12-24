import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { UserRole } from '../../common/decorators/auth.decorators';
import { Trim } from '../../common/decorators/trim.decorator';
import { userRoleEnum } from '../../database/schema';

export class RegisterDto {
  @ApiProperty({ example: 'Bara Trahjaga', maxLength: 255 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name: string;

  @ApiProperty({ example: 'bara@example.com' })
  @Trim()
  @IsEmail()
  @MaxLength(255)
  email: string;

  @ApiProperty({ example: 'Password123!', minLength: 8, maxLength: 72 })
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password: string;

  @ApiPropertyOptional({
    enum: userRoleEnum.enumValues,
    default: 'ATTENDEE',
    example: 'ATTENDEE',
  })
  @IsOptional()
  @IsIn(userRoleEnum.enumValues)
  role?: UserRole;
}
