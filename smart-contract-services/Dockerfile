FROM python:3.10-slim

RUN apt-get update && apt-get install -y curl build-essential \
    && curl -fsSL https://deb.nodesource.com/setup_18.x | bash - \
    && apt-get install -y nodejs \
    && rm -rf /var/lib/apt/lists/*

RUN npm install -g snarkjs

WORKDIR /app

COPY requirements.txt .
COPY package.json package-lock.json* ./

RUN pip install --no-cache-dir -r requirements.txt

RUN npm install

COPY . .

EXPOSE 8001
