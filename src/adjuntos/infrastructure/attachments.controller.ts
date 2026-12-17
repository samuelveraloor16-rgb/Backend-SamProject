import { Body, Controller, Delete, Get, Headers, HttpCode, Inject, Param, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ATTACHMENT_API, isAttachmentDownload, type AttachmentApi } from '../application/public-api';
import { CurrentUser, type UsuarioAutenticado } from '../../interfaces/http/current-user.decorator';
import { JwtAuthGuard } from '../../interfaces/http/jwt-auth.guard';

@Controller()
@UseGuards(JwtAuthGuard)
export class AttachmentsController {
  constructor(@Inject(ATTACHMENT_API) private readonly api: AttachmentApi) {}
  @Post('tareas/:id/adjuntos')
  @HttpCode(202)
  upload(@Param('id') id: string, @CurrentUser() user: UsuarioAutenticado, @Query() query: Record<string, unknown>,
    @Headers() headers: Record<string, unknown>, @Req() req?: Request) {
    return this.api.upload(id, user.id, query, headers, req);
  }
  @Get('tareas/:id/adjuntos')
  list(@Param('id') id: string, @CurrentUser() user: UsuarioAutenticado, @Query() query: Record<string, unknown>, @Body() body: unknown) {
    return this.api.list(id, user.id, query, body);
  }
  @Get('adjuntos/:id/contenido')
  async content(@Param('id') id: string, @CurrentUser() user: UsuarioAutenticado, @Query() query: Record<string, unknown>,
    @Body() body: unknown, @Res() res?: Response): Promise<void> {
    const result = await this.api.content(id, user.id, query, body);
    if (!res) return;
    if (isAttachmentDownload(result)) {
      res.writeHead(200, result.headers);
      res.end(result.body);
      return;
    }
    res.status(200).json(result);
  }
  @Delete('adjuntos/:id')
  @HttpCode(202)
  remove(@Param('id') id: string, @CurrentUser() user: UsuarioAutenticado, @Query() query: Record<string, unknown>, @Body() body: unknown, @Headers('idempotency-key') key: unknown) {
    return this.api.remove(id, user.id, query, body, key);
  }
}