import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { PERMISSIONS } from '@dentallab/shared';
import { CurrentAuth, RequirePermissions } from '../../common/decorators';
import type { AuthContext } from '../../common/auth.types';
import { DocumentsService } from './documents.service';

@Controller('documents')
export class DocumentsController {
  constructor(private readonly service: DocumentsService) {}

  @Get('templates')
  @RequirePermissions(PERMISSIONS.DOCUMENTS_PRINT)
  listTemplates(@CurrentAuth() auth: AuthContext) {
    return this.service.listTemplates(auth.laboratoryId);
  }

  @Post('templates')
  @RequirePermissions(PERMISSIONS.DOCUMENTS_MANAGE_TEMPLATES)
  createTemplate(@CurrentAuth() auth: AuthContext, @Body() body: any) {
    return this.service.createTemplate(auth, body);
  }

  @Patch('templates/:id')
  @RequirePermissions(PERMISSIONS.DOCUMENTS_MANAGE_TEMPLATES)
  updateTemplate(@CurrentAuth() auth: AuthContext, @Param('id') id: string, @Body() body: any) {
    return this.service.updateTemplate(auth, id, body);
  }

  @Delete('templates/:id')
  @RequirePermissions(PERMISSIONS.DOCUMENTS_MANAGE_TEMPLATES)
  deleteTemplate(@CurrentAuth() auth: AuthContext, @Param('id') id: string) {
    return this.service.deleteTemplate(auth, id);
  }

  @Get('orders/:id/pdf')
  @RequirePermissions(PERMISSIONS.DOCUMENTS_PRINT)
  async orderPdf(@CurrentAuth() auth: AuthContext, @Param('id') id: string, @Res() res: Response) {
    const { buffer, filename } = await this.service.generateOrderPdf(auth, id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    res.send(buffer);
  }

  @Get('payslip/:memberId/pdf')
  @RequirePermissions(PERMISSIONS.DOCUMENTS_PRINT)
  async payslipPdf(
    @CurrentAuth() auth: AuthContext,
    @Param('memberId') memberId: string,
    @Res() res: Response,
  ) {
    const { buffer, filename } = await this.service.generatePayslipPdf(auth, memberId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    res.send(buffer);
  }

  @Get('finance/pdf')
  @RequirePermissions(PERMISSIONS.FINANCE_VIEW_REPORTS)
  async financePdf(
    @CurrentAuth() auth: AuthContext,
    @Query('from') from: string | undefined,
    @Query('to') to: string | undefined,
    @Res() res: Response,
  ) {
    const { buffer, filename } = await this.service.generateFinancePdf(auth, from, to);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    res.send(buffer);
  }

  @Get('orders/excel')
  @RequirePermissions(PERMISSIONS.FINANCE_EXPORT)
  async ordersExcel(@CurrentAuth() auth: AuthContext, @Res() res: Response) {
    const { buffer, filename } = await this.service.exportOrdersExcel(auth);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  }

  @Get('finance/excel')
  @RequirePermissions(PERMISSIONS.FINANCE_EXPORT)
  async financeExcel(@CurrentAuth() auth: AuthContext, @Res() res: Response) {
    const { buffer, filename } = await this.service.exportFinanceExcel(auth);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  }
}
