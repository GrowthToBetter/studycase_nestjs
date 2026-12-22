import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { EventsModule } from '../events/events.module';
import { TicketTiersController } from './ticket-tiers.controller';
import { TicketTiersRepository } from './ticket-tiers.repository';
import { TicketTiersService } from './ticket-tiers.service';

@Module({
  imports: [AuthModule, EventsModule],
  controllers: [TicketTiersController],
  providers: [TicketTiersRepository, TicketTiersService],
  exports: [TicketTiersRepository],
})
export class TicketTiersModule {}
