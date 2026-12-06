import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { PERMISSIONS } from '@dentallab/shared';
import { CurrentAuth, RequirePermissions } from '../../common/decorators';
import type { AuthContext } from '../../common/auth.types';
import { DoctorsService } from './doctors.service';

@Controller('doctors')
export class DoctorsController {
  constructor(private readonly service: DoctorsService) {}

  @Get()
  list(@CurrentAuth() auth: AuthContext, @Query('search') search?: string) {
    return this.service.list(auth, search);
  }

  @Get(':id')
  getById(@CurrentAuth() auth: AuthContext, @Param('id') id: string) {
    return this.service.getById(auth, id);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.DOCTORS_MANAGE)
  create(@CurrentAuth() auth: AuthContext, @Body() body: any) {
    return this.service.create(auth, body);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.DOCTORS_MANAGE)
  update(@CurrentAuth() auth: AuthContext, @Param('id') id: string, @Body() body: any) {
    return this.service.update(auth, id, body);
  }

  @Delete(':id')
  @RequirePermissions(PERMISSIONS.DOCTORS_MANAGE)
  remove(@CurrentAuth() auth: AuthContext, @Param('id') id: string) {
    return this.service.remove(auth, id);
  }

  @Post(':id/portal-account')
  @RequirePermissions(PERMISSIONS.DOCTORS_MANAGE)
  createPortalAccount(@CurrentAuth() auth: AuthContext, @Param('id') id: string, @Body() body: any) {
    return this.service.createPortalAccount(auth, id, body);
  }
}
