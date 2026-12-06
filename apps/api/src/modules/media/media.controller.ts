import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import * as path from 'node:path';
import * as fs from 'node:fs';
import { CurrentAuth } from '../../common/decorators';
import type { AuthContext } from '../../common/auth.types';
import { MediaService } from './media.service';

const mediaStorage = diskStorage({
  destination: (_req, _file, cb) => {
    const dir = path.resolve(process.cwd(), 'uploads', 'media');
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (_req, file, cb) => {
    const safeExt = path.extname(file.originalname).replace(/[^a-zA-Z0-9.]/g, '') || '.jpg';
    cb(null, `media-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${safeExt}`);
  },
});

@Controller('media')
export class MediaController {
  constructor(private readonly service: MediaService) {}

  @Get()
  list(
    @CurrentAuth() auth: AuthContext,
    @Query('entityType') entityType: string,
    @Query('entityId') entityId: string,
  ) {
    return this.service.list(auth, entityType, entityId);
  }

  @Post('upload')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: mediaStorage,
      limits: { fileSize: 50 * 1024 * 1024 },
    }),
  )
  upload(
    @CurrentAuth() auth: AuthContext,
    @UploadedFile() file: Express.Multer.File,
    @Body() body: any,
  ) {
    return this.service.upload(auth, file, body);
  }

  @Patch(':id')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: mediaStorage,
      limits: { fileSize: 50 * 1024 * 1024 },
    }),
  )
  replace(
    @CurrentAuth() auth: AuthContext,
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @Body() body: any,
  ) {
    return this.service.replace(auth, id, file, body);
  }

  @Delete(':id')
  remove(@CurrentAuth() auth: AuthContext, @Param('id') id: string) {
    return this.service.remove(auth, id);
  }
}
