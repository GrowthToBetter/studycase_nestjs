import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CheckinsController } from './checkins.controller';
import { CheckinsRepository } from './checkins.repository';
import { CheckinsService } from './checkins.service';

@Module({
  imports: [AuthModule],
  controllers: [CheckinsController],
  providers: [CheckinsRepository, CheckinsService],
})
export class CheckinsModule {}
