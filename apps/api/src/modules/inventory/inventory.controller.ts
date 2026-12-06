import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { PERMISSIONS } from '@dentallab/shared';
import { CurrentAuth, RequirePermissions } from '../../common/decorators';
import type { AuthContext } from '../../common/auth.types';
import { InventoryService } from './inventory.service';

@Controller('inventory')
export class InventoryController {
  constructor(private readonly service: InventoryService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.INVENTORY_VIEW)
  list(@CurrentAuth() auth: AuthContext) {
    return this.service.list(auth.laboratoryId);
  }

  @Post('categories')
  @RequirePermissions(PERMISSIONS.INVENTORY_MANAGE)
  createCategory(@CurrentAuth() auth: AuthContext, @Body() body: { name: string }) {
    return this.service.createCategory(auth, body.name);
  }

  @Post('materials')
  @RequirePermissions(PERMISSIONS.INVENTORY_MANAGE)
  createMaterial(@CurrentAuth() auth: AuthContext, @Body() body: any) {
    return this.service.createMaterial(auth, body);
  }

  @Patch('materials/:id')
  @RequirePermissions(PERMISSIONS.INVENTORY_MANAGE)
  updateMaterial(@CurrentAuth() auth: AuthContext, @Param('id') id: string, @Body() body: any) {
    return this.service.updateMaterial(auth, id, body);
  }

  @Delete('materials/:id')
  @RequirePermissions(PERMISSIONS.INVENTORY_MANAGE)
  deleteMaterial(@CurrentAuth() auth: AuthContext, @Param('id') id: string) {
    return this.service.deleteMaterial(auth, id);
  }

  @Get('movements')
  @RequirePermissions(PERMISSIONS.INVENTORY_VIEW)
  listMovements(@CurrentAuth() auth: AuthContext, @Query('materialId') materialId?: string) {
    return this.service.listMovements(auth.laboratoryId, materialId);
  }

  @Post('movements')
  @RequirePermissions(PERMISSIONS.INVENTORY_MOVEMENTS)
  recordMovement(@CurrentAuth() auth: AuthContext, @Body() body: any) {
    return this.service.recordMovement(auth, body);
  }

  @Put('recipes/:workItemId')
  @RequirePermissions(PERMISSIONS.CATALOG_MANAGE)
  setRecipe(
    @CurrentAuth() auth: AuthContext,
    @Param('workItemId') workItemId: string,
    @Body() body: { links: Array<{ materialId: string; quantityPerUnit: number }> },
  ) {
    return this.service.setWorkItemRecipe(auth, workItemId, body.links || []);
  }
}
