import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { PushPersistenceModule } from '../repositorios/push-persistence.module';
import { PushScheduler } from './push-scheduler';
import { InappReminderScheduler } from './inapp-reminder-scheduler';

@Module({
  imports: [ConfigModule, ScheduleModule.forRoot(), PushPersistenceModule],
  providers: [PushScheduler, InappReminderScheduler],
})
export class PushSchedulingModule {}
