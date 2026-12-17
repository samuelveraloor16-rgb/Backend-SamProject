import { Module } from '@nestjs/common';
import { ATTACHMENT_API } from '../application/public-api';
import { PrismaModule } from '../../infraestructura/prisma/prisma.module';
import { AttachmentPublicApi } from './public-api.repository';
import { AttachmentsController } from './attachments.controller';
import { AttachmentsWorkerService } from './attachments-worker.service';
import { ATTACHMENT_RUNTIME, createAttachmentRuntime } from './attachments-runtime';

/** Runtime (private storage, ClamAV scanner, HMAC secrets) stays fail-closed
 * unless ADJUNTOS_ENABLED=true plus validated private resources exist. */
@Module({
  imports: [PrismaModule],
  controllers: [AttachmentsController],
  providers: [
    { provide: ATTACHMENT_RUNTIME, useFactory: () => createAttachmentRuntime() },
    AttachmentPublicApi,
    { provide: ATTACHMENT_API, useExisting: AttachmentPublicApi },
    AttachmentsWorkerService,
  ],
})
export class AttachmentsModule {}