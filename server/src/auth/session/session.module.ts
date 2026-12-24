import { Module } from '@nestjs/common';
import { UploadsModule } from '../../uploads/uploads.module.js';
import { AuthModule } from '../auth.module.js';
import { ProfileService } from './profile.service.js';
import { SessionController } from './session.controller.js';
import { SessionService } from './session.service.js';

@Module({
  // AuthModule re-exports the Better Auth module, which provides AuthService.
  // UploadsModule owns the bucket layout the avatar route writes into.
  imports: [AuthModule, UploadsModule],
  controllers: [SessionController],
  providers: [SessionService, ProfileService],
  exports: [SessionService],
})
export class SessionModule {}
