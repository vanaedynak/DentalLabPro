import { Module } from '@nestjs/common';
import { FinanceModule } from '../finance/finance.module';
import { DashboardService } from './dashboard.service';
import { DashboardController } from './dashboard.controller';

@Module({
  imports: [FinanceModule],
  providers: [DashboardService],
  controllers: [DashboardController],
})
export class DashboardModule {}
