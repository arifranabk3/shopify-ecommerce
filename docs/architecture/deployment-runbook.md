# Elvora AI Commerce OS — Deployment Architecture & Runbook

## 1. Final Deployment Topology

```text
┌─────────────────────────────────┐
│          VERCEL CLOUD           │
│  apps/web (Next.js App Router)  │
│  NEXT_PUBLIC_API_URL=https://...│
└────────────────┬────────────────┘
                 │
                 │ HTTPS (WSS / REST)
                 ▼
┌────────────────────────────────────────────────────────┐
│           CLOUDFLARE TUNNEL (Free Zero-Trust)          │
│   e.g. https://api-tunnel.yourdomain.com               │
└────────────────┬───────────────────────────────────────┘
                 │
                 │ Encrypted Local Tunnel Daemon
                 ▼
┌────────────────────────────────────────────────────────┐
│           OWNER'S LOCAL WINDOWS WORKSTATION            │
│                                                        │
│  ┌───────────────────────┐  ┌───────────────────────┐  │
│  │  apps/api (Port 4000) │  │  apps/worker          │  │
│  │  Bound to 127.0.0.1   │  │  Restart-resilient    │  │
│  └───────────┬───────────┘  └───────────┬───────────┘  │
│              │                          │              │
│              └────────────┬─────────────┘              │
│                           ▼                            │
│           ┌────────────────────────────────┐           │
│           │ Local MongoDB (Docker / Native)│           │
│           │ mongodb://127.0.0.1:27017/     │           │
│           └────────────────────────────────┘           │
└────────────────────────────────────────────────────────┘
```

---

## 2. Zero-Cost Policy Adherence

- **Frontend Hosting**: Vercel Hobby (Free tier).
- **Backend Compute**: Local Windows hardware (Zero hosting fees).
- **Tunneling**: Cloudflare Tunnel (`cloudflared`) Free tier.
- **Database**: Local MongoDB 7.0 container (Zero database fees).
- **APIs**: Zero paid APIs invoked.

---

## 3. Step-by-Step Setup Guide

### Phase A: Local Backend Setup (Windows)

1. **Configure Environment**:
   ```powershell
   copy .env.local.example .env
   ```
   Ensure:
   - `API_HOST=127.0.0.1` (Prevents port 4000 from being exposed directly to public network)
   - `API_PORT=4000`
   - `ALLOWED_ORIGINS=http://localhost:3000,https://*.vercel.app,https://your-custom-domain.vercel.app`

2. **Start Services**:
   Run the automated launcher:
   ```cmd
   .\scripts\start-local-backend.bat
   ```
   Or run manually:
   ```powershell
   docker compose up -d mongodb
   npm run build
   npm run dev:api     # Terminal 1
   npm run dev:worker  # Terminal 2
   ```

---

### Phase B: Cloudflare Tunnel Configuration

1. Install Cloudflare Tunnel CLI (`cloudflared`):
   ```powershell
   winget install --id Cloudflare.cloudflared
   ```
2. Login and create a tunnel:
   ```powershell
   cloudflared tunnel login
   cloudflared tunnel create elvora-local-api
   ```
3. Configure `config.yml` (see `scripts/tunnel/config.yml.example`):
   ```yaml
   tunnel: <your-tunnel-id>
   credentials-file: C:\Users\<Username>\.cloudflared\<your-tunnel-id>.json

   ingress:
     - hostname: api-tunnel.yourdomain.com
       service: http://127.0.0.1:4000
     - service: http_status:404
   ```
4. Start tunnel:
   ```powershell
   cloudflared tunnel run elvora-local-api
   ```

---

### Phase C: Vercel Frontend Deployment

1. **Root Directory**: Select `apps/web` or set Root Directory to repository root with output directory configured.
2. **Framework Preset**: Next.js.
3. **Environment Variables**:
   In Vercel Dashboard -> Settings -> Environment Variables, add:
   ```env
   NEXT_PUBLIC_API_URL=https://api-tunnel.yourdomain.com/api/v1
   ```
4. Deploy! Next.js will connect to your local Windows backend through the secure tunnel with full CORS and credentials support.
