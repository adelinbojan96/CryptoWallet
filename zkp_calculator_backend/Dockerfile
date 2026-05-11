FROM node:18-bullseye-slim

# 1. Instalăm Python și uneltele de compilare
RUN apt-get update && apt-get install -y \
    python3 \
    python3-pip \
    build-essential \
    libffi-dev \
    python3-dev \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# 2. Copiem fișierele
COPY . .

# 3. Instalăm librăriile de Python (AICI SCOATE circomlibjs din requirements.txt!)
RUN pip3 install --no-cache-dir fastapi uvicorn pydantic requests eciespy

# 4. INSTALĂM LIBRĂRIILE DE NODE (Aici e cheia!)
# Instalăm circomlibjs local în folderul /app ca să-l vadă hash_daemon.js
RUN npm install circomlibjs
# SnarkJS îl lăsăm global că e unealtă de linie de comandă
RUN npm install -g snarkjs

EXPOSE 8002

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8002"]
