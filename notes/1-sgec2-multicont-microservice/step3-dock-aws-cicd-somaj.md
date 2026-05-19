# Somaj — Docker + AWS EC2 Deploy + GitHub Actions CI/CD
### YouTube Video Notes | Step-by-Step Guide

---

## প্রজেক্ট পরিচয়

**Somaj** একটা social media backend learning project।  
এই প্রজেক্টে শিখবো:
- Multi-container Docker app বানানো
- AWS EC2 তে manually deploy করা
- GitHub Actions দিয়ে auto CI/CD pipeline বানানো

---

## Project Architecture

```
somaj/
├── api/            → Node.js + Express (PORT 3000)
├── worker/         → Node.js + BullMQ
├── ml-sidecar/     → Python + FastAPI (PORT 5000)
└── docker-compose.yml
```

### Services:
| Service | Technology | Role |
|---|---|---|
| api | Node.js + Express | REST API server |
| worker | Node.js + BullMQ | Background job processor |
| ml-sidecar | Python + FastAPI | Content moderation |
| postgres | PostgreSQL 15 | Database |
| redis | Redis 7 | Queue + Cache |

### API Endpoints:
- `POST /auth/login` → JWT token দেয়
- `POST /posts` → নতুন post বানায় (ML moderation চেক করে)
- `GET /posts` → সব post দেখায়

### Flow:
```
POST /posts
  → ML Sidecar (content moderate করে)
  → PostgreSQL (post save করে)
  → Redis/BullMQ (queue তে job add করে)
  → Worker (background এ job process করে)
```

---

## Part 1: Docker Compose Setup

### docker-compose.yml — সঠিক version

**দুইটা গুরুত্বপূর্ণ জিনিস:**
1. `healthcheck` — service ready হওয়া check করে
2. `depends_on` with `condition: service_healthy` — ready হওয়ার পরেই dependent service start হয়

```yaml
services:
  postgres:
    image: postgres:15-alpine
    environment:
      POSTGRES_USER: user
      POSTGRES_PASSWORD: password
      POSTGRES_DB: socialdb
    ports:
      - "5432:5432"
    volumes:
      - postgres_data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U user -d socialdb"]
      interval: 5s
      timeout: 5s
      retries: 5

  redis:
    image: redis:7-alpine
    ports:
      - "6379:6379"
    volumes:
      - redis_data:/data
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 5s
      timeout: 5s
      retries: 5

  ml-sidecar:
    build: ./ml-sidecar
    ports:
      - "5000:5000"
    environment:
      PORT: 5000

  api:
    build: ./api
    ports:
      - "3000:3000"
    environment:
      DATABASE_URL: postgresql://user:password@postgres:5432/socialdb
      REDIS_URL: redis://redis:6379
      JWT_SECRET: supersecretkey
      ML_SIDECAR_URL: http://ml-sidecar:5000
      PORT: 3000
    depends_on:
      postgres:
        condition: service_healthy
      redis:
        condition: service_healthy
      ml-sidecar:
        condition: service_started
    restart: on-failure

  worker:
    build: ./worker
    environment:
      REDIS_URL: redis://redis:6379
    depends_on:
      redis:
        condition: service_healthy
    restart: on-failure

volumes:
  postgres_data:
  redis_data:
```

### ⚠️ Common Mistake: depends_on ছাড়া healthcheck না দিলে কী হয়?

API container start হয় কিন্তু PostgreSQL তখনো ready না — ফলে:
```
Failed to initialize database: connect ECONNREFUSED 172.18.0.4:5432
```
API crash করে। `healthcheck` + `condition: service_healthy` এটা fix করে।

---

## Part 2: AWS EC2 Setup

### EC2 Instance:
- **Type:** t3.small
- **OS:** Ubuntu 24.04
- **Security Group Inbound Rules:**
  - Port 22 (SSH)
  - Port 3000 (API)
  - Port 5000 (ML Sidecar)

### Step 1 — EC2 তে SSH করো
```bash
ssh -i your-key.pem ubuntu@YOUR_EC2_PUBLIC_IP
```

---

## Part 3: Docker Install on EC2

```bash
# System update
sudo apt update && sudo apt upgrade -y

# Docker install (official script)
curl -fsSL https://get.docker.com -o get-docker.sh
sudo sh get-docker.sh

# Docker Compose plugin install
sudo apt install docker-compose-plugin -y

# Current user কে docker group এ add করো (sudo ছাড়া docker চালাতে)
sudo usermod -aG docker $USER

# Group apply করতে
newgrp docker

# Verify
docker --version
docker compose version
```

---

## Part 4: GitHub থেকে Code Pull + Run

```bash
# Repo clone
cd ~
git clone https://github.com/YOUR_USERNAME/somaj.git
cd somaj

# Build + Run (background এ)
docker compose up -d --build

# সব container দেখো
docker compose ps

# API log দেখো
docker compose logs api

# Test
curl http://localhost:3000/posts
```

### Expected Output:
```
NAME                 STATUS
somaj-api-1          Up (healthy)
somaj-postgres-1     Up (healthy)
somaj-redis-1        Up (healthy)
somaj-ml-sidecar-1   Up
somaj-worker-1       Up
```

---

## Part 5: API Test করো

### Login → Token নাও:
```bash
curl -X POST http://YOUR_EC2_PUBLIC_IP:3000/auth/login
```
Response:
```json
{"token":"eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."}
```

### Post Create করো:
```bash
# Windows Git Bash এ (single quote কাজ করে না, তাই escaped double quote)
curl -X POST http://YOUR_EC2_PUBLIC_IP:3000/posts -H "Content-Type: application/json" -d "{\"content\": \"good morning\"}"
```

### Success Response:
```json
{"id":1,"content":"good morning","status":"PENDING","created_at":"2025-..."}
```

### Flagged Response (ML Sidecar 50% chance এ flag করে):
```json
{"error":"Content flagged by moderation"}
```
এটা error না — ML Sidecar কাজ করছে মানেই এটা ✅

### সব Post দেখো:
```bash
curl http://YOUR_EC2_PUBLIC_IP:3000/posts
```

---

## Part 6: GitHub Actions CI/CD Pipeline

### কীভাবে কাজ করে:
```
git push → GitHub Actions trigger
  → Job 1: build (সব Docker image build করে test করে)
  → Job 2: deploy (EC2 তে SSH করে git pull + docker compose up)
```

### Step 1 — EC2 তে Deploy Key বানাও

```bash
# EC2 তে SSH করে run করো
ssh-keygen -t ed25519 -C "github-actions" -f ~/.ssh/deploy_key -N ""

# Public key টা authorized_keys এ add করো
cat ~/.ssh/deploy_key.pub >> ~/.ssh/authorized_keys

# Private key copy করে রাখো (GitHub Secret এ দেবে)
cat ~/.ssh/deploy_key
```

### Step 2 — GitHub Secrets Add করো

GitHub Repo → **Settings → Secrets and variables → Actions → New repository secret**

| Secret Name | Value |
|---|---|
| `EC2_HOST` | EC2 Public IP (e.g. `3.90.57.154`) |
| `EC2_USER` | `ubuntu` |
| `EC2_SSH_KEY` | deploy_key এর পুরো private key (`-----BEGIN` থেকে `-----END` পর্যন্ত) |

> ⚠️ Private IP (172.31.x.x) দিলে কাজ করবে না। **Public IP** দিতে হবে।

### Step 3 — Workflow File

`.github/workflows/deploy.yml`:

```yaml
name: Somaj CI/CD

on:
  push:
    branches:
      - main

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout code
        uses: actions/checkout@v3

      - name: Set up Docker Buildx
        uses: docker/setup-buildx-action@v3

      - name: Build API image
        run: docker build -t somaj-api ./api

      - name: Build Worker image
        run: docker build -t somaj-worker ./worker

      - name: Build ML Sidecar image
        run: docker build -t somaj-ml-sidecar ./ml-sidecar

      - name: All builds successful
        run: echo "✅ Somaj build complete!"

  deploy:
    runs-on: ubuntu-latest
    needs: build
    steps:
      - name: Deploy to EC2
        uses: appleboy/ssh-action@v1.0.3
        with:
          host: ${{ secrets.EC2_HOST }}
          username: ${{ secrets.EC2_USER }}
          key: ${{ secrets.EC2_SSH_KEY }}
          script: |
            cd ~/somaj
            git pull origin main
            docker compose up -d --build --remove-orphans
            docker image prune -f
            echo "✅ Somaj deployed!"
```

> **`needs: build`** মানে — build job সফল হলেই deploy job চলবে। Build fail হলে EC2 তে deploy হবে না।

### Step 4 — Push করো

```bash
git add .github/workflows/deploy.yml
git commit -m "ci: add deploy job"
git push origin main
```

GitHub → **Actions tab** এ দুইটা job দেখবে: `build` → `deploy`

---

## Useful Commands Cheatsheet

```bash
# সব container status
docker compose ps

# Specific service এর log
docker compose logs -f api

# সব container restart
docker compose restart

# বন্ধ করো
docker compose down

# Data সহ সব মুছে fresh start
docker compose down -v

# পুরনো images cleanup
docker image prune -f
```

---

## যা শিখলাম — Summary

| বিষয় | শিখেছি |
|---|---|
| Docker | Multi-container app, Dockerfile, volumes, networks |
| Docker Compose | healthcheck, depends_on condition, restart policy |
| AWS EC2 | Instance launch, Security Group, SSH access |
| GitHub Actions | CI job, CD job, needs dependency, SSH deploy |
| Debugging | Container logs, ECONNREFUSED fix, healthcheck |

---

> **Next Steps (Advanced):**
> - Nginx reverse proxy + domain name
> - HTTPS (Let's Encrypt SSL)
> - Docker Hub এ image push করে EC2 তে pull করা
> - Environment secrets (.env) production-safe management
