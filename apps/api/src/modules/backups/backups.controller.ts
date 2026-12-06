import { Body, Controller, Get, Param, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { PERMISSIONS } from '@dentallab/shared';
import { CurrentAuth, RequirePermissions } from '../../common/decorators';
import type { AuthContext } from '../../common/auth.types';
import { BackupsService } from './backups.service';

@Controller('backups')
export class BackupsController {
  constructor(private readonly service: BackupsService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.BACKUPS_MANAGE)
  list(@CurrentAuth() auth: AuthContext) {
    return this.service.list(auth.laboratoryId);
  }

  @Post('create')
  @RequirePermissions(PERMISSIONS.BACKUPS_MANAGE)
  create(@CurrentAuth() auth: AuthContext) {
    return this.service.createBackup(auth.laboratoryId, auth.userId, 'manual');
  }

  @Get(':id/download')
  @RequirePermissions(PERMISSIONS.BACKUPS_MANAGE)
  async download(@CurrentAuth() auth: AuthContext, @Param('id') id: string, @Res() res: Response) {
    const file = await this.service.getBackupFile(auth.laboratoryId, id);
    res.download(file.path, file.fileName);
  }

  @Post(':id/restore')
  @RequirePermissions(PERMISSIONS.BACKUPS_MANAGE)
  restoreById(@CurrentAuth() auth: AuthContext, @Param('id') id: string) {
    return this.service.restoreById(auth, id);
  }

  @Post('import')
  @RequirePermissions(PERMISSIONS.BACKUPS_MANAGE)
  importJson(@CurrentAuth() auth: AuthContext, @Body() body: any) {
    return this.service.restoreFromJson(auth, body);
  }
}
