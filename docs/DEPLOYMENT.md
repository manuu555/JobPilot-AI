# JobPilot AI — Deployment Guide

## Recommended Production Topology

- **Frontend (`frontend/`)**: Vercel or Netlify (`VITE_API_BASE_URL=https://api.your-domain.com/api`)
- **Backend (`backend/`)**: Render, Railway, AWS ECS, or Fly.io
- **AI Service (`ai-service/`)**: Render, Cloud Run, or AWS ECS (Python FastAPI)
- **Database**: MongoDB Atlas (M0/M10+) with `MONGODB_URI`
- **Queue**: Upstash Redis / Redis Cloud with `REDIS_URL`
- **Object Storage**: AWS S3 or Cloudflare R2 (private bucket)

## Docker Compose (All Services Locally)

```bash
cp .env.example backend/.env
cp ai-service/.env.example ai-service/.env
docker compose up --build
```

Services:
- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:5000/api/health`
- AI Service: `http://localhost:8000/health`
- MongoDB: `localhost:27017`
- Redis: `localhost:6379`

## Required Production Environment Variables

See root [.env.example](../.env.example). Be sure to generate strong random secrets for:
- `JWT_SECRET`
- `ENCRYPTION_KEY` (32-byte hex)
- `AI_SERVICE_API_KEY`
- `ADMIN_PASSWORD`

And set:
- `NODE_ENV=production`
- `ALLOW_DEMO_SEED=false`
- `MONGODB_URI=<atlas-uri>`
- `REDIS_URL=<redis-uri>`
- `GREENHOUSE_BOARDS=company1,company2` (or configure via Admin Console → Sources)
