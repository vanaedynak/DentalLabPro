import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { PERMISSIONS } from '@dentallab/shared';
import { CurrentAuth, RequirePermissions } from '../../common/decorators';
import type { AuthContext } from '../../common/auth.types';
import { FormulasService } from './formulas.service';

@Controller('formulas')
export class FormulasController {
  constructor(private readonly service: FormulasService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.CATALOG_VIEW)
  list(@CurrentAuth() auth: AuthContext) {
    return this.service.list(auth.laboratoryId);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.FORMULAS_MANAGE)
  create(@CurrentAuth() auth: AuthContext, @Body() body: any) {
    return this.service.create(auth, body);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.FORMULAS_MANAGE)
  update(@CurrentAuth() auth: AuthContext, @Param('id') id: string, @Body() body: any) {
    return this.service.update(auth, id, body);
  }

  @Delete(':id')
  @RequirePermissions(PERMISSIONS.FORMULAS_MANAGE)
  remove(@CurrentAuth() auth: AuthContext, @Param('id') id: string) {
    return this.service.remove(auth, id);
  }

  @Post('validate')
  validate(@Body() body: { expression: string }) {
    return this.service.validateExpression(body.expression || '');
  }

  @Post('simulate')
  simulate(@CurrentAuth() auth: AuthContext, @Body() body: any) {
    return this.service.simulate(auth.laboratoryId, body);
  }
}
