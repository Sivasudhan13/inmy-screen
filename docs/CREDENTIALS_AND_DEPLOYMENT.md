# Production Hosting & Environment Setup Guide

## 1. Backend (`backend/`)
- Template: `backend/.env.production.example`
- Build & Start:
  ```bash
  cd backend
  npm install
  npm run build
  npm start
  ```
- Key production variables:
  - `MONGO_URI`: MongoDB Atlas connection string
  - `QR_BASE_URL`: Public Customer Website seat QR URL (e.g. `https://order.inmyscreen.com/seat`)
  - `CORS_ORIGINS`: Comma-separated list of hosted frontend origins (`https://order.inmyscreen.com,https://admin.inmyscreen.com,https://partner.inmyscreen.com`)
  - `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
  - `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_ENDPOINT_URL_S3`, `AWS_REGION`, `S3_BUCKET`

## 2. Admin Dashboard (`admin-web/`)
- Template: `admin-web/.env.production.example`
- Set `VITE_API_ORIGIN=https://api.inmyscreen.com` (or leave empty if served behind a same-origin Nginx reverse proxy).
- Build: `cd admin-web && npm install && npm run build` → deploy `dist/`.
- SPA routing included via `vercel.json` and `public/_redirects`.

## 3. Customer Website (`customer-web/`)
- Template: `customer-web/.env.production.example`
- Set `VITE_API_ORIGIN=https://api.inmyscreen.com` (or leave empty if same-origin).
- Build: `cd customer-web && npm install && npm run build` → deploy `dist/`.
- Includes PWA service worker (`dist/sw.js`) and SPA routing (`vercel.json` / `public/_redirects`) for `/seat/:secureToken`.

## 4. Partner Portal (`partner-web/`)
- Template: `partner-web/.env.production.example`
- Set `VITE_API_ORIGIN=https://api.inmyscreen.com` (or leave empty if same-origin).
- Build: `cd partner-web && npm install && npm run build` → deploy `dist/`.
