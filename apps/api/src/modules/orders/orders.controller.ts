import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import * as path from 'node:path';
import * as fs from 'node:fs';
import { PERMISSIONS } from '@dentallab/shared';
import { CurrentAuth, RequirePermissions } from '../../common/decorators';
import type { AuthContext } from '../../common/auth.types';
import { OrdersService } from './orders.service';

const attachmentStorage = diskStorage({
  destination: (_req, _file, cb) => {
    const dir = path.resolve(process.cwd(), 'uploads', 'orders');
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (_req, file, cb) => {
    const safeExt = path.extname(file.originalname).replace(/[^a-zA-Z0-9.]/g, '') || '.bin';
    cb(null, `att-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${safeExt}`);
  },
});

@Controller('orders')
export class OrdersController {
  constructor(private readonly service: OrdersService) {}

  @Get('statuses')
  listStatuses(@CurrentAuth() auth: AuthContext) {
    return this.service.listStatuses(auth.laboratoryId);
  }

  @Post('statuses')
  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE_ORDERS)
  createStatus(@CurrentAuth() auth: AuthContext, @Body() body: any) {
    return this.service.createStatus(auth, body);
  }

  @Patch('statuses/:id')
  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE_ORDERS)
  updateStatus(@CurrentAuth() auth: AuthContext, @Param('id') id: string, @Body() body: any) {
    return this.service.updateStatus(auth, id, body);
  }

  @Delete('statuses/:id')
  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE_ORDERS)
  deleteStatus(@CurrentAuth() auth: AuthContext, @Param('id') id: string) {
    return this.service.deleteStatus(auth, id);
  }

  @Get('templates')
  listTemplates(@CurrentAuth() auth: AuthContext) {
    return this.service.listTemplates(auth.laboratoryId);
  }

  @Post('templates')
  @RequirePermissions(PERMISSIONS.ORDERS_CREATE)
  createTemplate(@CurrentAuth() auth: AuthContext, @Body() body: any) {
    return this.service.createTemplate(auth, body);
  }

  @Delete('templates/:id')
  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE_ORDERS)
  deleteTemplate(@CurrentAuth() auth: AuthContext, @Param('id') id: string) {
    return this.service.deleteTemplate(auth, id);
  }

  @Get('incoming/count')
  incomingCount(@CurrentAuth() auth: AuthContext) {
    return this.service.getIncomingCount(auth);
  }

  @Get('payouts/history')
  @RequirePermissions(PERMISSIONS.ORDERS_VIEW_FINANCIALS)
  payoutHistory(@CurrentAuth() auth: AuthContext, @Query() query: any) {
    return this.service.listTechPayoutHistory(auth, query);
  }

  @Get()
  list(@CurrentAuth() auth: AuthContext, @Query() query: any) {
    return this.service.listOrders(auth, query);
  }

  @Get(':id')
  getById(@CurrentAuth() auth: AuthContext, @Param('id') id: string) {
    return this.service.getById(auth, id);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.ORDERS_CREATE)
  create(@CurrentAuth() auth: AuthContext, @Body() body: any) {
    return this.service.createOrder(auth, body);
  }

  @Post(':id/approve')
  @RequirePermissions(PERMISSIONS.ORDERS_EDIT, PERMISSIONS.ORDERS_VIEW_ALL)
  approve(@CurrentAuth() auth: AuthContext, @Param('id') id: string, @Body() body: any) {
    return this.service.approveOrder(auth, id, body);
  }

  @Post(':id/payout')
  @RequirePermissions(PERMISSIONS.SALARIES_PAYOUT)
  payout(@CurrentAuth() auth: AuthContext, @Param('id') id: string, @Body() body: any) {
    return this.service.payoutOrder(auth, id, body);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.ORDERS_EDIT)
  update(@CurrentAuth() auth: AuthContext, @Param('id') id: string, @Body() body: any) {
    return this.service.updateOrder(auth, id, body);
  }

  @Patch(':id/status')
  @RequirePermissions(PERMISSIONS.ORDERS_CHANGE_STATUS)
  changeStatus(
    @CurrentAuth() auth: AuthContext,
    @Param('id') id: string,
    @Body() body: { statusId: string },
  ) {
    return this.service.changeStatus(auth, id, body.statusId);
  }

  @Delete(':id')
  @RequirePermissions(PERMISSIONS.ORDERS_DELETE)
  remove(@CurrentAuth() auth: AuthContext, @Param('id') id: string) {
    return this.service.deleteOrder(auth, id);
  }

  @Post(':id/attachments')
  @RequirePermissions(PERMISSIONS.ORDERS_UPLOAD_FILES)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: attachmentStorage,
      limits: { fileSize: 50 * 1024 * 1024 }, // 50 MB for STL files
    }),
  )
  uploadAttachment(
    @CurrentAuth() auth: AuthContext,
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @Body() body: any,
  ) {
    return this.service.addAttachment(auth, id, file, body);
  }

  @Patch(':id/attachments/:attId')
  @RequirePermissions(PERMISSIONS.ORDERS_UPLOAD_FILES)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: attachmentStorage,
      limits: { fileSize: 50 * 1024 * 1024 },
    }),
  )
  replaceAttachment(
    @CurrentAuth() auth: AuthContext,
    @Param('id') id: string,
    @Param('attId') attId: string,
    @UploadedFile() file: Express.Multer.File,
    @Body() body: any,
  ) {
    return this.service.replaceAttachment(auth, id, attId, file, body);
  }

  @Delete(':id/attachments/:attId')
  @RequirePermissions(PERMISSIONS.ORDERS_UPLOAD_FILES)
  deleteAttachment(
    @CurrentAuth() auth: AuthContext,
    @Param('id') id: string,
    @Param('attId') attId: string,
  ) {
    return this.service.deleteAttachment(auth, id, attId);
  }

  @Post(':id/comments')
  @RequirePermissions(PERMISSIONS.ORDERS_COMMENT)
  addComment(@CurrentAuth() auth: AuthContext, @Param('id') id: string, @Body() body: any) {
    return this.service.addComment(auth, id, body);
  }
}
