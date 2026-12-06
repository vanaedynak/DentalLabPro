import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { PERMISSIONS } from '@dentallab/shared';
import { CurrentAuth, RequirePermissions } from '../../common/decorators';
import type { AuthContext } from '../../common/auth.types';
import { RbacService } from './rbac.service';

@Controller('roles')
export class RbacController {
  constructor(private readonly rbacService: RbacService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.EMPLOYEES_VIEW)
  list(@CurrentAuth() auth: AuthContext) {
    return this.rbacService.listRoles(auth.laboratoryId);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE_ROLES)
  create(@CurrentAuth() auth: AuthContext, @Body() body: any) {
    return this.rbacService.createRole(auth, body);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE_ROLES)
  update(@CurrentAuth() auth: AuthContext, @Param('id') id: string, @Body() body: any) {
    return this.rbacService.updateRole(auth, id, body);
  }

  @Delete(':id')
  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE_ROLES)
  remove(@CurrentAuth() auth: AuthContext, @Param('id') id: string) {
    return this.rbacService.deleteRole(auth, id);
  }
}
