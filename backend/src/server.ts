import http from 'http';
import { createApp } from './app';
import { connectDatabase } from './config/db';
import { env } from './config/env';
import { initSocketIO } from './services/socketService';

async function bootstrap() {
  await connectDatabase();
  console.log('[DB] Connected to MongoDB:', env.mongoUri);

  const app = createApp();
  const server = http.createServer(app);
  initSocketIO(server, env.corsOrigins);

  server.listen(env.port, () => {
    console.log(`[Server] IN MY SCREEN Backend running on http://localhost:${env.port}`);
    console.log(`[Docs] Swagger UI available at http://localhost:${env.port}/api-docs`);
  });
}

bootstrap().catch((err) => {
  console.error('[Fatal] Failed to start server:', err);
  process.exit(1);
});
