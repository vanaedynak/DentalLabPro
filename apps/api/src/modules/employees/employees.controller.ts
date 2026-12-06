import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { PERMISSIONS } from '@dentallab/shared';
import { CurrentAuth, RequirePermissions } from '../../common/decorators';
import type { AuthContext } from '../../common/auth.types';
import { EmployeesService } from './employees.service';

@Controller('employees')
export class EmployeesController {
  constructor(private readonly service: EmployeesService) {}

  @Get()
  list(@CurrentAuth() auth: AuthContext, @Query('period') period?: string) {
    return this.service.list(auth, period);
  }

  @Get(':id')
  getById(@CurrentAuth() auth: AuthContext, @Param('id') id: string) {
    return this.service.getById(auth, id);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.EMPLOYEES_MANAGE)
  create(@CurrentAuth() auth: AuthContext, @Body() body: any) {
    return this.service.create(auth, body);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.EMPLOYEES_MANAGE)
  update(@CurrentAuth() auth: AuthContext, @Param('id') id: string, @Body() body: any) {
    return this.service.update(auth, id, body);
  }

  @Delete(':id')
  @RequirePermissions(PERMISSIONS.EMPLOYEES_MANAGE)
  remove(@CurrentAuth() auth: AuthContext, @Param('id') id: string) {
    return this.service.remove(auth, id);
  }

  @Post(':id/accruals')
  @RequirePermissions(PERMISSIONS.SALARIES_MANAGE)
  addAccrual(@CurrentAuth() auth: AuthContext, @Param('id') id: string, @Body() body: any) {
    return this.service.addSalaryAccrual(auth, id, body);
  }

  @Post(':id/payouts')
  @RequirePermissions(PERMISSIONS.SALARIES_PAYOUT)
  addPayout(@CurrentAuth() auth: AuthContext, @Param('id') id: string, @Body() body: any) {
    return this.service.addSalaryPayout(auth, id, body);
  }
}
