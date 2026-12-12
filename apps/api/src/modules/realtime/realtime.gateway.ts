import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { JwtService } from '@nestjs/jwt';
import type { Server, Socket } from 'socket.io';
import type { JwtAccessPayload } from '../../common/auth.types';

@WebSocketGateway({
  cors: {
    origin: true,
    credentials: true,
  },
})
export class RealtimeGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  constructor(private readonly jwtService: JwtService) {}

  async handleConnection(client: Socket) {
    try {
      const token =
        (client.handshake.auth?.token as string | undefined) ||
        (client.handshake.headers.authorization?.replace(/^Bearer\s+/i, '') ?? '');
      if (!token) {
        client.disconnect(true);
        return;
      }
      const payload = await this.jwtService.verifyAsync<JwtAccessPayload>(token, {
        secret: process.env.JWT_ACCESS_SECRET || 'dlpro_access_super_secret_key_change_me_2026_x9k2',
      });
      const labId = (client.handshake.auth?.laboratoryId as string | undefined) || payload.labId;
      client.join(`lab:${labId}`);
      client.join(`user:${payload.sub}`);
      client.data = { userId: payload.sub, laboratoryId: labId };
    } catch {
      client.disconnect(true);
    }
  }

  handleDisconnect(_client: Socket) {
    // Cleanup handled automatically by Socket.IO rooms
  }

  emitToLab(laboratoryId: string, event: string, data: any) {
    if (!this.server) return;
    this.server.to(`lab:${laboratoryId}`).emit(event, {
      ...data,
      timestamp: new Date().toISOString(),
    });
  }

  emitToUser(userId: string, event: string, data: any) {
    if (!this.server) return;
    this.server.to(`user:${userId}`).emit(event, {
      ...data,
      timestamp: new Date().toISOString(),
    });
  }
}
