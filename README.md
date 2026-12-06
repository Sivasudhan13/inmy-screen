# IN MY SCREEN — Theatre Seat-Based Food Ordering Platform

A complete, production-ready, multi-application platform for **theatre seat-based food ordering**, **individual physical seat QR code generation & printing**, **real-time partner & kitchen operations**, and **centralized admin & financial management**.

## Architecture

- **`backend/`** — Centralized Node.js + Express.js + TypeScript + MongoDB (Mongoose) + Socket.IO + Swagger REST API (`/api/v1`)
- **`admin-web/`** — IN MY SCREEN Super Admin Dashboard (React.js + TypeScript + Vite + Tailwind CSS)
- **`partner-web/`** — IN MY SCREEN Partners & Kitchen Display Portal (React.js + TypeScript + Vite + Tailwind CSS)
- **`customer-app/`** — IN MY SCREEN Customer Mobile Application (React Native CLI + TypeScript + React Navigation)

## Quick Start

### 1. Backend
```bash
cd backend
cp .env.example .env   # Configure MONGO_URI and optional integrations
npm install
npm run seed           # Seeds Super Admin, IN MY CINEMAS, Screen 1, 30 Seat QRs, Partner & Menu
npm run dev            # Starts API + Socket.IO on http://localhost:5000 (Swagger: /api-docs)
```

### 2. Admin Dashboard (`http://localhost:5173`)
```bash
cd admin-web
npm install
npm run dev
```
Default seeded login: `admin@inmyscreen.com` / `Admin@123`

### 3. Partner Portal (`http://localhost:5174`)
```bash
cd partner-web
npm install
npm run dev
```
Default seeded login: `partner@inmyscreen.com` / `Partner@123`

### 4. Customer Mobile App (React Native CLI)
```bash
cd customer-app
npm install
npm run android   # or npm run ios
```

## Automated Tests
```bash
cd backend
npm test
```
