FROM node:20-bookworm-slim

# 1. Python + build tools
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 \
    python3-pip \
    python3-venv \
    build-essential \
    libffi-dev \
    python3-dev \
    && rm -rf /var/lib/apt/lists/*

# Bookworm blocks system-wide pip installs (PEP 668), so use a venv
RUN python3 -m venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"

WORKDIR /app

# 2. Install deps BEFORE copying the code (better layer caching)
RUN pip install --no-cache-dir fastapi uvicorn pydantic requests eciespy

COPY package*.json ./
RUN npm install circomlibjs && npm install -g snarkjs

# 3. Copy the rest of the files
COPY . .

EXPOSE 8002

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8002"]