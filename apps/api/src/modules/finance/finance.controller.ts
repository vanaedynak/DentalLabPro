import { Body, Controller, Delete, Get, Param, Post, Query } from '@nestjs/common';
import { PERMISSIONS } from '@dentallab/shared';
import { CurrentAuth, RequirePermissions } from '../../common/decorators';
import type { AuthContext } from '../../common/auth.types';
import { FinanceService } from './finance.service';

@Controller('finance')
export class FinanceController {
  constructor(private readonly service: FinanceService) {}

  @Get('summary')
  @RequirePermissions(PERMISSIONS.FINANCE_VIEW)
  summary(
    @CurrentAuth() auth: AuthContext,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.service.getSummary(auth.laboratoryId, { from, to });
  }

  @Get('payments')
  @RequirePermissions(PERMISSIONS.FINANCE_VIEW)
  listPayments(
    @CurrentAuth() auth: AuthContext,
    @Query('doctorId') doctorId?: string,
    @Query('orderId') orderId?: string,
  ) {
    return this.service.listPayments(auth.laboratoryId, { doctorId, orderId });
  }

  @Post('payments')
  @RequirePermissions(PERMISSIONS.FINANCE_RECEIVE_PAYMENT)
  createPayment(@CurrentAuth() auth: AuthContext, @Body() body: any) {
    return this.service.createPayment(auth, body);
  }

  @Delete('payments/:id')
  @RequirePermissions(PERMISSIONS.FINANCE_RECEIVE_PAYMENT)
  deletePayment(@CurrentAuth() auth: AuthContext, @Param('id') id: string) {
    return this.service.deletePayment(auth, id);
  }

  @Get('expenses')
  @RequirePermissions(PERMISSIONS.FINANCE_VIEW)
  listExpenses(
    @CurrentAuth() auth: AuthContext,
    @Query('category') category?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.service.listExpenses(auth.laboratoryId, { category, from, to });
  }

  @Post('expenses')
  @RequirePermissions(PERMISSIONS.FINANCE_MANAGE_EXPENSES)
  createExpense(@CurrentAuth() auth: AuthContext, @Body() body: any) {
    return this.service.createExpense(auth, body);
  }

  @Delete('expenses/:id')
  @RequirePermissions(PERMISSIONS.FINANCE_MANAGE_EXPENSES)
  deleteExpense(@CurrentAuth() auth: AuthContext, @Param('id') id: string) {
    return this.service.deleteExpense(auth, id);
  }

  @Get('payroll')
  @RequirePermissions(PERMISSIONS.SALARIES_VIEW_ALL)
  payrollLedger(@CurrentAuth() auth: AuthContext) {
    return this.service.listPayrollLedger(auth.laboratoryId);
  }
}
