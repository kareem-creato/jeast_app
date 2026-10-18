import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  PayloadTooLargeException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { Observable } from 'rxjs';
import {
  getKnowledgeBaseLimits,
  maxUploadMessage,
} from './knowledge-base.limits';

const MulterFileInterceptor = FileInterceptor('file', {
  storage: memoryStorage(),
  limits: { fileSize: getKnowledgeBaseLimits().maxUploadBytes },
});

@Injectable()
export class PdfUploadInterceptor implements NestInterceptor {
  private readonly delegate = new MulterFileInterceptor();

  async intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<unknown>> {
    try {
      return await this.delegate.intercept(context, next);
    } catch (error) {
      if (error instanceof Error && error.message === 'File too large') {
        throw new PayloadTooLargeException(maxUploadMessage());
      }
      throw error;
    }
  }
}
