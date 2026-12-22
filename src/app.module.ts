import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { CacheModule } from './cache/cache.module';
import { CheckinsModule } from './checkins/checkins.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { DatabaseModule } from './database/database.module';
import { EventsModule } from './events/events.module';
import { ExportsModule } from './exports/exports.module';
import { GatesModule } from './gates/gates.module';
import { OrdersModule } from './orders/orders.module';
import { TicketTiersModule } from './ticket-tiers/ticket-tiers.module';
import { TicketsModule } from './tickets/tickets.module';
import { WaitlistModule } from './waitlist/waitlist.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => [
        {
          ttl: Number(config.get<string>('RATE_LIMIT_TTL_MS') ?? 60_000),
          limit: Number(config.get<string>('RATE_LIMIT_MAX') ?? 100),
        },
      ],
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
    WaitlistModule,
    ExportsModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
