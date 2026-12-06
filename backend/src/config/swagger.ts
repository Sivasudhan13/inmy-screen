import swaggerJsdoc from 'swagger-jsdoc';

const options: swaggerJsdoc.Options = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'IN MY SCREEN API',
      version: '1.0.0',
      description:
        'Centralized REST API for IN MY SCREEN — Theatre Seat-Based Food Ordering, Individual Seat QR Generation, Partner Portal & Admin Platform.',
    },
    servers: [{ url: '/api/v1', description: 'API v1' }],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
    },
    security: [{ bearerAuth: [] }],
    paths: {
      '/auth/customer/google': { post: { tags: ['Auth'], summary: 'Customer Google Sign-In' } },
      '/auth/customer/send-otp': { post: { tags: ['Auth'], summary: 'Send OTP to customer mobile' } },
      '/auth/customer/verify-otp': { post: { tags: ['Auth'], summary: 'Verify customer mobile OTP' } },
      '/auth/admin/login': { post: { tags: ['Auth'], summary: 'Admin login' } },
      '/auth/partner/login': { post: { tags: ['Auth'], summary: 'Partner or Staff login' } },
      '/admin/theatres': {
        get: { tags: ['Admin Theatres'], summary: 'List theatres' },
        post: { tags: ['Admin Theatres'], summary: 'Create theatre' },
      },
      '/admin/theatres/{id}/screens': {
        post: { tags: ['Admin Theatres'], summary: 'Create screen in theatre' },
      },
      '/admin/screens/{id}/seats/bulk': {
        post: { tags: ['Admin Theatres'], summary: 'Bulk create or update screen seats' },
      },
      '/admin/qr/generate': { post: { tags: ['Admin QR'], summary: 'Generate QR for single seat' } },
      '/admin/qr/generate-bulk': { post: { tags: ['Admin QR'], summary: 'Idempotent bulk QR generation' } },
      '/admin/qr': { get: { tags: ['Admin QR'], summary: 'List seat QR codes' } },
      '/admin/qr/{id}/revoke': { post: { tags: ['Admin QR'], summary: 'Revoke seat QR code' } },
      '/admin/qr/{id}/regenerate': { post: { tags: ['Admin QR'], summary: 'Atomically regenerate seat QR code' } },
      '/admin/qr/download': { get: { tags: ['Admin QR'], summary: 'Download QR codes (PNG, SVG, PDF, ZIP)' } },
      '/admin/qr/print-pdf': { post: { tags: ['Admin QR'], summary: 'Generate printable QR label PDF sheets' } },
      '/admin/qr/analytics': { get: { tags: ['Admin QR'], summary: 'QR scan and conversion analytics' } },
      '/qr/validate': { post: { tags: ['Customer QR'], summary: 'Validate scanned seat QR token' } },
      '/qr/create-seat-session': { post: { tags: ['Customer QR'], summary: 'Create temporary seat ordering session' } },
      '/qr/seat-session/{id}': { get: { tags: ['Customer QR'], summary: 'Get active seat ordering session' } },
      '/orders': { post: { tags: ['Orders'], summary: 'Place seat-based food order' } },
      '/orders/{id}': { get: { tags: ['Orders'], summary: 'Get order details' } },
      '/partner/orders': { get: { tags: ['Partner'], summary: 'List theatre orders' } },
      '/partner/orders/{id}/status': { patch: { tags: ['Partner'], summary: 'Update order status / ETA / COD' } },
      '/payments/create': { post: { tags: ['Payments'], summary: 'Create Razorpay order' } },
      '/payments/verify': { post: { tags: ['Payments'], summary: 'Verify Razorpay payment' } },
      '/payments/webhook': { post: { tags: ['Payments'], summary: 'Razorpay webhook handler' } },
      '/reports/sales': { get: { tags: ['Reports'], summary: 'Sales report (json, csv, xlsx, pdf)' } },
      '/reports/products': { get: { tags: ['Reports'], summary: 'Product sales report' } },
      '/reports/customers': { get: { tags: ['Reports'], summary: 'Customer report' } },
      '/reports/qr': { get: { tags: ['Reports'], summary: 'QR analytics report' } },
    },
  },
  apis: [],
};

export const swaggerSpec = swaggerJsdoc(options);
