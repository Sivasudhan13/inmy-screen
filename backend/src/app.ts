import express from 'express';
import path from 'path';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env';
import { getFeeConfig } from './services/feeConfigService';
import { generalApiLimiter } from './middleware/rateLimit';
import { errorHandler } from './utils/errors';
import { swaggerSpec } from './config/swagger';
import { fetchProductImageFromS3, fetchAdVideoFromS3 } from './services/storageService';

import authRoutes from './routes/authRoutes';
import adminTheatreRoutes from './routes/adminTheatreRoutes';
import { adminQrRouter, customerQrRouter } from './routes/qrRoutes';
import { menuRouter, cartRouter, partnerMenuRouter } from './routes/menuAndCartRoutes';
import { customerOrderRouter, partnerOrderRouter } from './routes/orderRoutes';
import paymentRoutes from './routes/paymentRoutes';
import partnerRoutes from './routes/partnerRoutes';
import partnerTheatreQrRoutes from './routes/partnerTheatreQrRoutes';
import adminManagementRoutes from './routes/adminManagementRoutes';
import reportRoutes from './routes/reportRoutes';
import adRoutes from './routes/adRoutes';
import notificationRoutes from './routes/notificationRoutes';
import customerProfileRoutes from './routes/customerProfileRoutes';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );
  app.use(
    cors({
      origin: env.corsOrigins,
      credentials: true,
    })
  );
  app.use('/uploads', express.static(path.resolve(process.cwd(), 'uploads')));
  app.get('/uploads/products/:filename', async (req, res, next) => {
    const filename = path.basename(String(req.params.filename));
    const s3File = await fetchProductImageFromS3(filename);
    if (s3File) {
      res.setHeader('Content-Type', s3File.contentType);
      res.setHeader('Cache-Control', 'public, max-age=31536000');
      return res.send(s3File.buffer);
    }
    return next();
  });
  app.get('/uploads/ad-videos/:filename', async (req, res, next) => {
    const filename = path.basename(String(req.params.filename));
    const s3File = await fetchAdVideoFromS3(filename);
    if (s3File) {
      res.setHeader('Content-Type', s3File.contentType);
      res.setHeader('Cache-Control', 'public, max-age=31536000');
      return res.send(s3File.buffer);
    }
    return next();
  });
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true }));
  if (env.nodeEnv !== 'test') {
    app.use(morgan('dev'));
  }

  app.use('/api', generalApiLimiter);

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'inmyscreen-backend', timestamp: new Date().toISOString() });
  });

  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

  // Versioned REST APIs (/api/v1)
  app.get('/api/v1/public/fee-config', async (_req, res) => {
    const config = await getFeeConfig();
    res.json({ success: true, data: config });
  });
  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/admin', adminTheatreRoutes);
  app.use('/api/v1/admin/qr', adminQrRouter);
  app.use('/api/v1/admin', adminManagementRoutes);
  app.use('/api/v1/qr', customerQrRouter);
  app.use('/api/v1/menu', menuRouter);
  app.use('/api/v1/cart', cartRouter);
  app.use('/api/v1/orders', customerOrderRouter);
  app.use('/api/v1/partner/menu', partnerMenuRouter);
  app.use('/api/v1/partner/orders', partnerOrderRouter);
  app.use('/api/v1/partner', partnerRoutes);
  app.use('/api/v1/partner', partnerTheatreQrRoutes);
  app.use('/api/v1/payments', paymentRoutes);
  app.use('/api/v1/reports', reportRoutes);
  app.use('/api/v1/ads', adRoutes);
  app.use('/api/v1/notifications', notificationRoutes);
  app.use('/api/v1/customer', customerProfileRoutes);

  app.use(errorHandler);
  return app;
}
