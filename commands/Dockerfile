FROM python:3.10-slim

# 1. Install Node.js runtime
RUN apt-get update && apt-get install -y curl && \
    curl -fsSL https://deb.nodesource.com/setup_18.x | bash - && \
    apt-get install -y nodejs

WORKDIR /app

# 2. Install Python dependencies
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# 3. Install Node.js dependencies (The missing piece)
COPY package.json .
RUN npm install

# 4. Copy the rest of the code
COPY . .

CMD ["uvicorn", "admin_gift:app", "--host", "0.0.0.0", "--port", "8005"]
