import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentAuth } from '../../common/decorators';
import type { AuthContext } from '../../common/auth.types';
import { PatientsService } from './patients.service';

@Controller('patients')
export class PatientsController {
  constructor(private readonly service: PatientsService) {}

  @Get()
  list(
    @CurrentAuth() auth: AuthContext,
    @Query('search') search?: string,
    @Query('doctorId') doctorId?: string,
  ) {
    return this.service.list(auth, search, doctorId);
  }

  @Get(':id')
  getById(@CurrentAuth() auth: AuthContext, @Param('id') id: string) {
    return this.service.getById(auth, id);
  }

  @Post()
  create(@CurrentAuth() auth: AuthContext, @Body() body: any) {
    return this.service.create(auth, body);
  }

  @Patch(':id')
  update(@CurrentAuth() auth: AuthContext, @Param('id') id: string, @Body() body: any) {
    return this.service.update(auth, id, body);
  }

  @Delete(':id')
  remove(@CurrentAuth() auth: AuthContext, @Param('id') id: string) {
    return this.service.remove(auth, id);
  }
}
