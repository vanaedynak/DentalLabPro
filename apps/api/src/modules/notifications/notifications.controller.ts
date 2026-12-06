import { Controller, Get, Param, Patch, Query } from '@nestjs/common';
import { CurrentAuth } from '../../common/decorators';
import type { AuthContext } from '../../common/auth.types';
import { NotificationsService } from './notifications.service';

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly service: NotificationsService) {}

  @Get()
  list(@CurrentAuth() auth: AuthContext, @Query('unread') unread?: string) {
    return this.service.listForUser(auth.laboratoryId, auth.userId, unread === 'true');
  }

  @Patch(':id/read')
  markRead(@CurrentAuth() auth: AuthContext, @Param('id') id: string) {
    return this.service.markRead(auth.userId, id);
  }

  @Patch('read-all')
  markAllRead(@CurrentAuth() auth: AuthContext) {
    return this.service.markAllRead(auth.laboratoryId, auth.userId);
  }
}
