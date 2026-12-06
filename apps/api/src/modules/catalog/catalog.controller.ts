import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { PERMISSIONS } from '@dentallab/shared';
import { CurrentAuth, RequirePermissions } from '../../common/decorators';
import type { AuthContext } from '../../common/auth.types';
import { CatalogService } from './catalog.service';

@Controller('catalog')
export class CatalogController {
  constructor(private readonly service: CatalogService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.CATALOG_VIEW)
  list(@CurrentAuth() auth: AuthContext, @Query('includeInactive') includeInactive?: string) {
    return this.service.listCatalog(auth.laboratoryId, includeInactive === 'true');
  }

  @Post('categories')
  @RequirePermissions(PERMISSIONS.CATALOG_MANAGE)
  createCategory(@CurrentAuth() auth: AuthContext, @Body() body: any) {
    return this.service.createCategory(auth, body);
  }

  @Patch('categories/:id')
  @RequirePermissions(PERMISSIONS.CATALOG_MANAGE)
  updateCategory(@CurrentAuth() auth: AuthContext, @Param('id') id: string, @Body() body: any) {
    return this.service.updateCategory(auth, id, body);
  }

  @Delete('categories/:id')
  @RequirePermissions(PERMISSIONS.CATALOG_MANAGE)
  deleteCategory(@CurrentAuth() auth: AuthContext, @Param('id') id: string) {
    return this.service.deleteCategory(auth, id);
  }

  @Post('works')
  @RequirePermissions(PERMISSIONS.CATALOG_MANAGE)
  createWork(@CurrentAuth() auth: AuthContext, @Body() body: any) {
    return this.service.createWork(auth, body);
  }

  @Patch('works/:id')
  @RequirePermissions(PERMISSIONS.CATALOG_MANAGE)
  updateWork(@CurrentAuth() auth: AuthContext, @Param('id') id: string, @Body() body: any) {
    return this.service.updateWork(auth, id, body);
  }

  @Delete('works/:id')
  @RequirePermissions(PERMISSIONS.CATALOG_MANAGE)
  deleteWork(@CurrentAuth() auth: AuthContext, @Param('id') id: string) {
    return this.service.deleteWork(auth, id);
  }

  @Get('doctor-prices')
  @RequirePermissions(PERMISSIONS.CATALOG_VIEW)
  listDoctorPrices(@CurrentAuth() auth: AuthContext, @Query('doctorId') doctorId?: string) {
    return this.service.listDoctorOverrides(auth.laboratoryId, doctorId);
  }

  @Put('doctor-prices')
  @RequirePermissions(PERMISSIONS.PRICING_MANAGE)
  upsertDoctorPrice(@CurrentAuth() auth: AuthContext, @Body() body: any) {
    return this.service.upsertDoctorOverride(auth, body);
  }

  @Delete('doctor-prices/:id')
  @RequirePermissions(PERMISSIONS.PRICING_MANAGE)
  deleteDoctorPrice(@CurrentAuth() auth: AuthContext, @Param('id') id: string) {
    return this.service.deleteDoctorOverride(auth, id);
  }

  @Get('tech-rates')
  @RequirePermissions(PERMISSIONS.CATALOG_VIEW)
  listTechRates(@CurrentAuth() auth: AuthContext, @Query('memberId') memberId?: string) {
    return this.service.listTechOverrides(auth.laboratoryId, memberId);
  }

  @Put('tech-rates')
  @RequirePermissions(PERMISSIONS.PRICING_MANAGE)
  upsertTechRate(@CurrentAuth() auth: AuthContext, @Body() body: any) {
    return this.service.upsertTechOverride(auth, body);
  }

  @Delete('tech-rates/:id')
  @RequirePermissions(PERMISSIONS.PRICING_MANAGE)
  deleteTechRate(@CurrentAuth() auth: AuthContext, @Param('id') id: string) {
    return this.service.deleteTechOverride(auth, id);
  }

  @Get('price-history')
  @RequirePermissions(PERMISSIONS.PRICING_MANAGE)
  priceHistory(@CurrentAuth() auth: AuthContext) {
    return this.service.getPriceHistory(auth.laboratoryId);
  }
}
