import { Module } from '@nestjs/common';
import { LearningIdentityController } from './learning-identity.controller';
import { LearningIdentityService } from './learning-identity.service';

@Module({
  controllers: [LearningIdentityController],
  providers: [LearningIdentityService],
  exports: [LearningIdentityService],
})
export class LearningIdentityModule {}
