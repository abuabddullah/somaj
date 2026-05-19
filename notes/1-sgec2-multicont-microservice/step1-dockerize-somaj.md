# Microservice Architecture Dockerize করার পুরো Journey 🐳

> এই tutorial এ আমরা একটা social media backend এর মতো multi-service project কে step by step dockerize করব।

---

## 📦 আমরা কী বানাব?

একটা mini social media backend যেখানে থাকবে:

- **API Server** (Node.js + Express) — post create, fetch, login
- **Worker Service** (Node.js + BullMQ) — background job processing
- **ML Sidecar** (Python + FastAPI) — content moderation
- **PostgreSQL** — database
- **Redis** — queue + cache

---

## 🏗️ Project Structure

```
Somaj/
├── api/
│   ├── server.js
│   ├── db.js
│   ├── package.json
│   └── Dockerfile
├── worker/
│   ├── worker.js
│   ├── package.json
│   └── Dockerfile
├── ml-sidecar/
│   ├── main.py
│   ├── requirements.txt
│   └── Dockerfile
└── docker-compose.yml
```

---

## 🐳 Docker কী এবং কেন দরকার?

Docker ছাড়া প্রতিটা developer এর machine এ আলাদা আলাদা setup করতে হয়। Python version আলাদা, Node version আলাদা — "আমার machine এ চলছে কিন্তু তোমার machine এ চলছে না" এই সমস্যা হয়।

Docker দিয়ে পুরো environment টাকে একটা **container** এ প্যাক করা যায়। যেখানেই run করো — একই result।

---

## 📝 Step 1 — Dockerfile লেখা

Dockerfile হলো একটা recipe — Docker এটা পড়ে image বানায়।

### API Server Dockerfile (`api/Dockerfile`)

```dockerfile
FROM node:20-alpine

WORKDIR /app

COPY package.json .
RUN npm install

COPY . .

EXPOSE 3000

CMD ["node", "server.js"]
```

**Line by line বুঝি:**

| Line                        | মানে                                        |
| --------------------------- | ------------------------------------------- |
| `FROM node:20-alpine`       | Node.js 20 এর lightweight Linux image নামাও |
| `WORKDIR /app`              | Container এর ভেতরে `/app` folder এ কাজ করব  |
| `COPY package.json .`       | আগে শুধু package.json copy করো              |
| `RUN npm install`           | Dependencies install করো                    |
| `COPY . .`                  | বাকি সব code copy করো                       |
| `EXPOSE 3000`               | Port 3000 open রাখো                         |
| `CMD ["node", "server.js"]` | Container উঠলে এই command চালাও             |

> **Pro tip:** package.json আলাদা copy করার কারণ হলো Docker cache। Code বদলালেও dependencies আবার install হবে না — শুধু package.json বদলালে হবে। Build অনেক fast হয়।

### Worker Dockerfile (`worker/Dockerfile`)

```dockerfile
FROM node:20-alpine

WORKDIR /app

COPY package.json .
RUN npm install

COPY . .

CMD ["node", "worker.js"]
```

### ML Sidecar Dockerfile (`ml-sidecar/Dockerfile`)

```dockerfile
FROM python:3.11-slim

WORKDIR /app

COPY requirements.txt .
RUN pip install -r requirements.txt

COPY . .

EXPOSE 5000

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "5000"]
```

> **Note:** API আর Worker এ `node:20-alpine` কিন্তু ML Sidecar এ `python:3.11-slim` — Docker এ আলাদা আলাদা language এর service একসাথে চালানো যায়, PC তে Python install না থাকলেও!

---

## 🔗 Step 2 — Docker Compose

এতক্ষণ আলাদা আলাদা Dockerfile বানালাম। কিন্তু ৫টা container আলাদাভাবে চালানো কষ্টের। Docker Compose দিয়ে একটা command এ সব চালানো যায়।

### `docker-compose.yml`

```yaml
version: "3.8"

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

  redis:
    image: redis:7-alpine
    ports:
      - "6379:6379"
    volumes:
      - redis_data:/data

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
      - postgres
      - redis
      - ml-sidecar

  worker:
    build: ./worker
    environment:
      REDIS_URL: redis://redis:6379
    depends_on:
      - redis

volumes:
  postgres_data:
  redis_data:
```

---

## 🌐 Step 3 — Network বোঝা

Docker Compose automatically একটা **private network** তৈরি করে।

এই network এ প্রতিটা service তার **service name দিয়ে** একে অপরকে চেনে।

```
api → ML Sidecar কে call করে: http://ml-sidecar:5000
api → Redis কে চেনে: redis://redis:6379
api → PostgreSQL কে চেনে: postgresql://postgres:5432
```

`ml-sidecar`, `redis`, `postgres` — এগুলো IP না, **service name**। Docker নিজে DNS resolve করে দেয়।

```
আপনার PC (বাইরের world)
│
│  শুধু expose করা ports দেখতে পায়
│  └── localhost:3000 → api
│  └── localhost:5000 → ml-sidecar
│
└── Private Docker Network (ভেতরের world)
    ├── api ←→ ml-sidecar (http://ml-sidecar:5000)
    ├── api ←→ postgres (postgresql://postgres:5432)
    ├── api ←→ redis (redis://redis:6379)
    └── worker ←→ redis (redis://redis:6379)
```

---

## 💾 Step 4 — Volume এবং Data Persistency

Volume ছাড়া container বন্ধ করলে সব data মুছে যায়।

```
Volume ছাড়া:
docker compose down → PostgreSQL এর সব data গেল! 😱

Volume দিয়ে:
docker compose down → data আছে ✅
docker compose up → আগের data ফিরে পেলাম ✅
```

### কীভাবে কাজ করে:

```
Container ভেতরে                    আপনার PC তে
/var/lib/postgresql/data   ←→   postgres_data (Docker volume)
```

Container মরলেও volume টা PC তে থাকে।

### তিন ধরনের Volume:

| Type             | Example                                  | কখন ব্যবহার                   |
| ---------------- | ---------------------------------------- | ----------------------------- |
| **Named Volume** | `postgres_data:/var/lib/postgresql/data` | Database, production data     |
| **Bind Mount**   | `./code:/app`                            | Development, live code reload |
| **tmpfs**        | Memory তে                                | Temporary, sensitive data     |

---

## ▶️ Step 5 — Run করা

```bash
# সব build করে start করো
docker compose up --build

# Background এ চালাও
docker compose up --build -d

# বন্ধ করো
docker compose down

# বন্ধ করো এবং volume ও মুছো
docker compose down -v
```

---

## 🧪 Step 6 — Test করা

সব container উঠলে test করুন:

```bash
# Login
curl -X POST http://localhost:3000/auth/login \
  -H "Content-Type: application/json"

# Post তৈরি করুন
curl -X POST http://localhost:3000/posts \
  -H "Content-Type: application/json" \
  -d "{\"content\": \"Hello Docker\"}"

# Posts দেখুন
curl http://localhost:3000/posts
```

### সফল response এরকম আসবে:

```json
// Login
{"token":"eyJhbGci..."}

// Post create
{"id":1,"content":"Hello Docker","status":"PENDING","created_at":"2026-05-19T..."}

// Get posts
[{"id":1,"content":"Hello Docker","status":"PENDING","created_at":"2026-05-19T..."}]
```

---

## 🔄 কীভাবে কাজ করে একসাথে

```
User → POST /posts
         ↓
       API Server
         ↓
    ML Sidecar কে call করে
    (content safe কিনা check)
         ↓
    PostgreSQL এ save করে
    (status: PENDING)
         ↓
    Redis Queue তে job দেয়
         ↓
    Worker সেই job তোলে
         ↓
    Processing করে log করে
    (approved / rejected)
```

---

## 🏆 যা শিখলাম

| Concept            | মানে                                         |
| ------------------ | -------------------------------------------- |
| **Dockerfile**     | একটা service এর recipe — image বানায়        |
| **Image**          | Dockerfile থেকে তৈরি package                 |
| **Container**      | Image থেকে চলমান instance                    |
| **Docker Compose** | Multiple container একসাথে manage করে         |
| **Network**        | Container দের private communication channel  |
| **Volume**         | Data persistence — container মরলেও data থাকে |
| **depends_on**     | কোন service আগে উঠবে সেটা control করে        |

---

## ⚠️ Common Mistakes

**১. `localhost` দিয়ে অন্য service কে call করা**

```javascript
// ❌ ভুল
const redisUrl = "redis://localhost:6379";

// ✅ সঠিক
const redisUrl = "redis://redis:6379"; // service name ব্যবহার করো
```

**২. Volume ছাড়া Database চালানো**

```yaml
# ❌ ভুল — data মুছে যাবে
postgres:
  image: postgres:15-alpine

# ✅ সঠিক
postgres:
  image: postgres:15-alpine
  volumes:
    - postgres_data:/var/lib/postgresql/data
```

**৩. `depends_on` না দেওয়া**

```yaml
# ❌ ভুল — api উঠতে পারে postgres এর আগে
api:
  build: ./api

# ✅ সঠিক
api:
  build: ./api
  depends_on:
    - postgres
    - redis
```

---

## 🚀 পরের Step — CI/CD

এখন project locally চলছে। পরের tutorial এ দেখব:

- **GitHub Actions** দিয়ে CI/CD pipeline
- Code push হলে automatically build + test + deploy
- **Railway.app** এ deploy করা

---

_Tutorial by Asif Abdullah | Dockerization Journey Series_
