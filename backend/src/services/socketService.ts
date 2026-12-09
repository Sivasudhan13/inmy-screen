import { Server as HttpServer } from 'http';
import { Server, Socket } from 'socket.io';
import { verifyAccessToken } from '../utils/crypto';

let ioInstance: Server | null = null;

export function initSocketIO(httpServer: HttpServer, corsOrigins: string[]): Server {
  ioInstance = new Server(httpServer, {
    cors: {
      origin: corsOrigins,
      methods: ['GET', 'POST', 'PATCH', 'PUT'],
      credentials: true,
    },
  });

  ioInstance.use((socket, next) => {
    const token = socket.handshake.auth?.token || socket.handshake.headers?.authorization?.replace('Bearer ', '');
    if (!token) {
      return next(); // Allow unauthenticated connection that can still join public or fail on private rooms
    }
    try {
      const payload = verifyAccessToken(token);
      (socket as Socket & { auth?: typeof payload }).auth = payload;
    } catch {
      // Ignore invalid token on handshake; room joins will check auth
    }
    next();
  });

  ioInstance.on('connection', (socket: Socket) => {
    const auth = (socket as Socket & { auth?: ReturnType<typeof verifyAccessToken> }).auth;
    if (auth) {
      if (auth.actorType === 'customer') {
        socket.join(`customer:${auth.sub}`);
      } else if (auth.actorType === 'admin') {
        socket.join('admin:global');
      } else if ((auth.actorType === 'partner' || auth.actorType === 'staff') && auth.theatreIds) {
        if (auth.actorType === 'staff') {
          socket.join(`staff:${auth.sub}`);
        }
        auth.theatreIds.forEach((tid) => {
          socket.join(`theatre:${tid}`);
          socket.join(`kitchen:${tid}`);
        });
      }
    }

    socket.on('join:order', (orderId: string) => {
      if (orderId) socket.join(`order:${orderId}`);
    });

    socket.on('join:theatre', (theatreId: string) => {
      if (theatreId && auth && (auth.actorType === 'admin' || auth.theatreIds?.includes(theatreId))) {
        socket.join(`theatre:${theatreId}`);
        socket.join(`kitchen:${theatreId}`);
      }
    });
  });

  return ioInstance;
}

export function getIO(): Server | null {
  return ioInstance;
}

export function emitOrderUpdate(
  order: { _id: unknown; customerId: unknown; theatreId: unknown; status: string },
  eventName: 'order:created' | 'order:status_updated'
): void {
  if (!ioInstance) return;
  const orderId = String(order._id);
  const customerId = String(order.customerId);
  const theatreId = String(order.theatreId);

  ioInstance.to(`customer:${customerId}`).emit(eventName, order);
  ioInstance.to(`theatre:${theatreId}`).emit(eventName, order);
  ioInstance.to(`kitchen:${theatreId}`).emit(eventName, order);
  ioInstance.to(`order:${orderId}`).emit(eventName, order);
  ioInstance.to('admin:global').emit(eventName, order);
}

export function emitSosAlert(alert: { theatreId?: unknown; [key: string]: unknown }): void {
  if (!ioInstance) return;
  if (alert.theatreId) {
    const tid = String(alert.theatreId);
    ioInstance.to(`theatre:${tid}`).emit('sos:alert', alert);
    ioInstance.to(`kitchen:${tid}`).emit('sos:alert', alert);
  }
  ioInstance.to('admin:global').emit('sos:alert', alert);
}
