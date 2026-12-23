import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { EventsModule } from '../events/events.module';
import { GatesController } from './gates.controller';
import { GatesRepository } from './gates.repository';
import { GatesService } from './gates.service';

@Module({
  imports: [AuthModule, EventsModule],
  controllers: [GatesController],
  providers: [GatesRepository, GatesService],
})
export class GatesModule {}
