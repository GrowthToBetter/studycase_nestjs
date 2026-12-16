import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { DatabaseModule } from './database/database.module';
import { EventsModule } from './events/events.module';
import { GatesModule } from './gates/gates.module';
import { TicketTiersModule } from './ticket-tiers/ticket-tiers.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    DatabaseModule,
    AuthModule,
    EventsModule,
    TicketTiersModule,
    GatesModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
