import { Body, Controller, Delete, Get, Param, Post, Query } from '@nestjs/common';
import { CurrentAuth } from '../../common/decorators';
import type { AuthContext } from '../../common/auth.types';
import { SearchService } from './search.service';

@Controller('search')
export class SearchController {
  constructor(private readonly service: SearchService) {}

  @Get()
  search(@CurrentAuth() auth: AuthContext, @Query('q') q = '') {
    return this.service.globalSearch(auth, q);
  }

  @Get('filters')
  listFilters(@CurrentAuth() auth: AuthContext, @Query('module') module?: string) {
    return this.service.listSavedFilters(auth, module);
  }

  @Post('filters')
  createFilter(@CurrentAuth() auth: AuthContext, @Body() body: any) {
    return this.service.createSavedFilter(auth, body);
  }

  @Delete('filters/:id')
  deleteFilter(@CurrentAuth() auth: AuthContext, @Param('id') id: string) {
    return this.service.deleteSavedFilter(auth, id);
  }
}
