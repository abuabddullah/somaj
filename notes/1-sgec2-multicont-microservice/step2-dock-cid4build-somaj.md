# GitHub Actions দিয়ে CI/CD Pipeline — প্রতিটা Line এর ব্যাখ্যা 🚀

---

## CI/CD মানে কী?

**CI — Continuous Integration**

> কোড push করলে automatically build + test হবে

**CD — Continuous Delivery/Deployment**

> Build সফল হলে automatically deploy হবে

### আগে vs পরে:

```
CI/CD ছাড়া (manual):
code change → manually build → manually test → manually deploy 😓

CI/CD দিয়ে (automatic):
git push → সব automatic! 🚀
```

---

## পুরো `deploy.yml` File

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
```

---

## Line by Line ব্যাখ্যা

### ১. Pipeline এর নাম

```yaml
name: Somaj CI/CD
```

GitHub Actions tab এ এই নামে pipeline দেখাবে। যেকোনো নাম দেওয়া যায়।

---

### ২. Trigger — কখন চলবে

```yaml
on:
  push:
    branches:
      - main
```

**মানে:** `main` branch এ কেউ push করলে এই pipeline automatically চালু হবে।

অন্যভাবেও trigger করা যায়:

```yaml
# Pull Request এ trigger করতে
on:
  pull_request:
    branches:
      - main

# Manual trigger করতে
on:
  workflow_dispatch:

# Schedule করতে (প্রতিদিন রাত ১২টায়)
on:
  schedule:
    - cron: '0 0 * * *'
```

---

### ৩. Jobs — কী কী কাজ করবে

```yaml
jobs:
  build:
    runs-on: ubuntu-latest
```

**`jobs`** — pipeline এ একটা বা একাধিক job থাকতে পারে।

**`build`** — এই job এর নাম। যেকোনো নাম দেওয়া যায়।

**`runs-on: ubuntu-latest`** — GitHub এর server এ Ubuntu Linux machine এ চলবে। এই machine টা আপনার না — GitHub এর cloud এ।

```
আপনার PC → push → GitHub Server (Ubuntu) → pipeline চলে
```

---

### ৪. Steps — একটা একটা করে কাজ

#### Step 1: Checkout

```yaml
- name: Checkout code
  uses: actions/checkout@v3
```

**মানে:** GitHub এর Ubuntu machine এ আপনার repository এর code নামিয়ে নাও।

এটা ছাড়া machine এ আপনার code থাকবে না — তাই এটা সবসময় প্রথম step।

`uses` মানে GitHub এর ready-made action ব্যবহার করছি। `actions/checkout@v3` হলো official GitHub action।

---

#### Step 2: Docker Buildx Setup

```yaml
- name: Set up Docker Buildx
  uses: docker/setup-buildx-action@v3
```

**মানে:** Docker এর advanced build system চালু করো।

Buildx দিয়ে:

- অনেক দ্রুত build হয়
- Multiple platform এর জন্য build করা যায় (Linux, Mac, Windows)
- Build cache ব্যবহার করা যায়

---

#### Step 3, 4, 5: Docker Image Build

```yaml
- name: Build API image
  run: docker build -t somaj-api ./api

- name: Build Worker image
  run: docker build -t somaj-worker ./worker

- name: Build ML Sidecar image
  run: docker build -t somaj-ml-sidecar ./ml-sidecar
```

**`run`** মানে সরাসরি terminal command চালাও।

**`docker build -t somaj-api ./api`** মানে:

- `./api` folder এর Dockerfile পড়ো
- সেটা দিয়ে image বানাও
- `-t somaj-api` মানে image এর নাম দাও `somaj-api`

তিনটা service আলাদা আলাদা build হচ্ছে কারণ প্রতিটার আলাদা Dockerfile আছে।

---

#### Step 6: Success Message

```yaml
- name: All builds successful
  run: echo "✅ Somaj build complete!"
```

সব step সফল হলে এই message print হবে। এটা না থাকলেও চলে — এটা শুধু confirmation এর জন্য।

---

## পুরো Flow একসাথে

```
আপনি: git push origin main
           ↓
GitHub: "main এ push হয়েছে! pipeline চালাও"
           ↓
GitHub Server (Ubuntu machine চালু হয়)
           ↓
Step 1: code নামিয়ে নাও (checkout)
           ↓
Step 2: Docker Buildx setup করো
           ↓
Step 3: API এর Docker image build করো
           ↓
Step 4: Worker এর Docker image build করো
           ↓
Step 5: ML Sidecar এর Docker image build করো
           ↓
Step 6: "✅ Somaj build complete!" print করো
           ↓
GitHub: "pipeline সফল ✅" (green tick দেখাবে)
```

---

## এখন vs Deploy যোগ করার পরে

### এখন (শুধু CI):

```yaml
steps:
  - checkout
  - buildx setup
  - docker build (3টা)
  - success message
```

### Railway deploy যোগ করার পরে (CI + CD):

```yaml
steps:
  - checkout
  - buildx setup
  - docker build (3টা)
  - Railway তে deploy  ← এটা add হবে
  - success message
```

Deploy step এ Railway এর API token লাগবে যেটা **GitHub Secrets** এ নিরাপদে রাখা হবে।

---

## GitHub Secrets কী?

Railway token বা database password সরাসরি `deploy.yml` এ লেখা যাবে না — কারণ এটা public হয়ে যাবে।

GitHub Secrets এ এগুলো নিরাপদে রাখা হয়:

```yaml
# ❌ ভুল — সরাসরি লেখা
run: railway deploy --token abc123xyz

# ✅ সঠিক — Secret থেকে নেওয়া
run: railway deploy --token ${{ secrets.RAILWAY_TOKEN }}
```

**`${{ secrets.RAILWAY_TOKEN }}`** — GitHub এটা automatically secret থেকে নিয়ে বসিয়ে দেয়, log এ কখনো দেখায় না।

---

## Jobs এ `needs` — Sequential vs Parallel

```yaml
jobs:
  build:
    runs-on: ubuntu-latest
    steps: ...

  deploy:
    runs-on: ubuntu-latest
    needs: build # ← build সফল হলে তবেই deploy চলবে
    steps: ...
```

`needs` না দিলে সব job একসাথে চলে। `needs` দিলে একটার পরে একটা চলে।

---

## যা শিখলাম

| Concept    | মানে                        |
| ---------- | --------------------------- |
| `on: push` | Trigger — কখন pipeline চলবে |
| `runs-on`  | কোন machine এ চলবে          |
| `uses`     | Ready-made action ব্যবহার   |
| `run`      | Terminal command চালাও      |
| `needs`    | Job এর dependency           |
| `secrets`  | নিরাপদে sensitive data রাখা |

---

## পরের Step — Railway Deploy

Railway setup করার পরে `deploy.yml` এ deploy step যোগ হবে:

```
git push → build → deploy → Somaj live on Railway! 🚀
```

---

_Tutorial by Asif Abdullah | CI/CD Series_
