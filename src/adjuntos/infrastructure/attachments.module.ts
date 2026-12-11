import { Module } from '@nestjs/common';
import { ATTACHMENT_API } from '../application/public-api';
import { PrismaModule } from '../../infraestructura/prisma/prisma.module';
import { AttachmentPublicApi } from './public-api.repository';
import { AttachmentsController } from './attachments.controller';

/** No scanner/storage/worker factories activated by importing the read module. */
@Module({ imports: [PrismaModule], controllers: [AttachmentsController], providers: [{ provide: ATTACHMENT_API, useClass: AttachmentPublicApi }] })
export class AttachmentsModule {}
