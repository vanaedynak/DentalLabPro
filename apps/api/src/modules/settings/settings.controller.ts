import { Body, Controller, Delete, Get, Patch, Post, Put, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { publishUpload } from '../../common/storage';
import * as path from 'node:path';
import * as fs from 'node:fs';
import { PERMISSIONS } from '@dentallab/shared';
import { CurrentAuth, RequirePermissions } from '../../common/decorators';
import type { AuthContext } from '../../common/auth.types';
import { SettingsService } from './settings.service';

const logoStorage = diskStorage({
  destination: (_req, _file, cb) => {
    const dir = path.resolve(process.cwd(), 'uploads', 'logos');
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname) || '.png';
    cb(null, `logo-${Date.now()}${ext}`);
  },
});

@Controller('settings')
export class SettingsController {
  constructor(private readonly service: SettingsService) {}

  @Get()
  getAll(@CurrentAuth() auth: AuthContext) {
    return this.service.getAllSettings(auth);
  }

  @Patch('lab')
  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE_LAB)
  updateLab(@CurrentAuth() auth: AuthContext, @Body() body: any) {
    return this.service.updateLaboratory(auth, body);
  }

  @Post('lab/logo')
  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE_LAB)
  @UseInterceptors(FileInterceptor('file', { storage: logoStorage, limits: { fileSize: 5 * 1024 * 1024 } }))
  async uploadLogo(@CurrentAuth() auth: AuthContext, @UploadedFile() file: Express.Multer.File) {
    return this.service.updateLogo(auth, await publishUpload(file, 'logos'));
  }

  @Delete('lab/logo')
  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE_LAB)
  removeLogo(@CurrentAuth() auth: AuthContext) {
    return this.service.removeLogo(auth);
  }

  @Put('custom-shades')
  @RequirePermissions(PERMISSIONS.ORDERS_CREATE)
  updateCustomShades(@CurrentAuth() auth: AuthContext, @Body() body: any) {
    return this.service.updateCustomShades(auth, body?.shades);
  }

  @Patch('config')
  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE_LAB)
  updateConfig(@CurrentAuth() auth: AuthContext, @Body() body: any) {
    return this.service.updateConfig(auth, body);
  }

  @Get('preferences')
  getPreferences(@CurrentAuth() auth: AuthContext) {
    return this.service.getPreferences(auth);
  }

  @Patch('preferences')
  updatePreferences(@CurrentAuth() auth: AuthContext, @Body() body: any) {
    return this.service.updatePreferences(auth, body);
  }

  @Get('laboratories')
  listLabs(@CurrentAuth() auth: AuthContext) {
    return this.service.listUserLaboratories(auth);
  }

  @Post('laboratories')
  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE_LAB)
  createLab(@CurrentAuth() auth: AuthContext, @Body() body: any) {
    return this.service.createLaboratory(auth, body);
  }
}
