import { Controller, Get, Query } from '@nestjs/common';
import { PERMISSIONS } from '@dentallab/shared';
import { CurrentAuth, RequirePermissions } from '../../common/decorators';
import type { AuthContext } from '../../common/auth.types';
import { AuditService } from './audit.service';

@Controller('audit')
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.AUDIT_VIEW)
  findAll(
    @CurrentAuth() auth: AuthContext,
    @Query('module') module?: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.auditService.findAll(auth.laboratoryId, {
      module,
      search,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 40,
    });
  }
}
