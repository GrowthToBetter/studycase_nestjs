import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { CacheModule } from './cache/cache.module';
import { CheckinsModule } from './checkins/checkins.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { DatabaseModule } from './database/database.module';
import { EventsModule } from './events/events.module';
import { GatesModule } from './gates/gates.module';
import { OrdersModule } from './orders/orders.module';
import { TicketTiersModule } from './ticket-tiers/ticket-tiers.module';
import { TicketsModule } from './tickets/tickets.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    DatabaseModule,
    CacheModule,
    AuthModule,
    EventsModule,
    TicketTiersModule,
    GatesModule,
    OrdersModule,
    TicketsModule,
    CheckinsModule,
    DashboardModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
