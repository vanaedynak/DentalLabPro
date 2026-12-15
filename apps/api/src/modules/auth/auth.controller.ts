import { Body, Controller, ForbiddenException, Get, Patch, Post } from '@nestjs/common';
import { CurrentAuth, Public } from '../../common/decorators';
import type { AuthContext } from '../../common/auth.types';
import { AuthService } from './auth.service';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('login')
  login(
    @Body()
    body: {
      identifier: string;
      password: string;
      deviceName?: string;
      platform?: string;
    },
  ) {
    return this.authService.login(body);
  }

  @Public()
  @Post('register')
  register(@Body() body: any) {
    if (process.env.ALLOW_REGISTRATION === 'false') {
      throw new ForbiddenException('Реєстрація нових лабораторій вимкнена. Зверніться до власника.');
    }
    return this.authService.registerLaboratory(body);
  }

  @Public()
  @Post('refresh')
  refresh(@Body() body: { refreshToken: string; laboratoryId?: string }) {
    return this.authService.refresh(body.refreshToken, body.laboratoryId);
  }

  @Post('logout')
  logout(@Body() body: { refreshToken?: string }) {
    return this.authService.logout(body.refreshToken);
  }

  @Get('me')
  me(@CurrentAuth() auth: AuthContext) {
    return this.authService.buildSessionResponse(auth.userId, auth.laboratoryId);
  }

  @Post('switch-lab')
  switchLab(@CurrentAuth() auth: AuthContext, @Body() body: { laboratoryId: string }) {
    return this.authService.switchLab(auth, body.laboratoryId);
  }

  @Patch('profile')
  updateProfile(@CurrentAuth() auth: AuthContext, @Body() body: any) {
    return this.authService.updateProfile(auth, body);
  }
}
