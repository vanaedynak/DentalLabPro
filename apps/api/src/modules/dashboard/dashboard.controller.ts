import { Controller, Get, Query } from '@nestjs/common';
import { CurrentAuth } from '../../common/decorators';
import type { AuthContext } from '../../common/auth.types';
import { DashboardService } from './dashboard.service';

@Controller('dashboard')
export class DashboardController {
  constructor(private readonly service: DashboardService) {}

  @Get()
  overview(
    @CurrentAuth() auth: AuthContext,
    @Query('period') period?: 'week' | 'month' | 'quarter' | 'year',
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.service.getOverview(auth, { period, from, to });
  }
}
