import { Module } from '@nestjs/common';
import { RealtimeService } from './realtime.service.js';

/** Publishing side only; safe to import from any feature module. */
@Module({
  providers: [RealtimeService],
  exports: [RealtimeService],
})
export class RealtimeModule {}
