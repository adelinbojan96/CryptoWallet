# System Architecture

A privacy-preserving crypto trading application using Zero-Knowledge Proofs.
Users buy / sell / transfer crypto without ever exposing amounts or balances to the
server — sensitive data only exists on the client and inside the ZKP enclave.

## Components

| Service | Tech | Port | Role |
|---|---|---|---|
| `mobile_frontend` | Expo / React Native, ethers, eciesjs, circomlibjs | — | Client; holds private keys in SecureStore (client enclave) |
| `gateway_backend` | Django + Daphne (ASGI) | 8088 | API gateway, JWT auth, orchestrator/proxy; PostgreSQL |
| `zkp_calculator_backend` | FastAPI + snarkjs/circom | 8002 | **Enclave**: ECIES-decrypts secrets, generates Groth16 proofs |
| `smart-contract-services` | Django + Web3.py | 8001 | Merkle tree mgmt, blockchain bridge; MongoDB |
| `smart-contract-services` (celery) | Celery worker | — | Async on-chain trade execution |
| `ai_backend` | FastAPI + XGBoost + Ollama | 8003 | "VOLA" analyst; pump predictions |
| `crypto-market-server_backend` | FastAPI | 8000 | WebSocket price streaming to clients |
| `redis_backend` | Python worker | — | Fetches Binance prices → Redis every 5s |
| `notifications_backend` | FastAPI + aio_pika | 8004 | Consumes RabbitMQ + Redis pub/sub → WebSocket push |
| `commands` | FastAPI + Web3 | 8005 | Admin gift airdrop ($500 to new users) |
| Redis | redis:alpine | 6380 | Cache, pub/sub, locks, routing hints |
| RabbitMQ | rabbitmq:3 | 5672 | `notifications_exchange` + Celery broker |
| PostgreSQL (Supabase) | — | — | Users, profiles, contacts |
| MongoDB (Atlas) | — | — | accounts, merkle_tree, pending_transactions |
| Blockchain | Tenderly/Ganache | — | `ZkPrivacyExchange` contract |

## Diagram

```mermaid
flowchart TB
    %% ===== CLIENT =====
    subgraph CLIENT["📱 Mobile App (Expo / React Native)"]
        direction TB
        UI["UI Layer<br/>(screens: Login, Transfer,<br/>CoinView, AI, Contacts)"]
        SS["SecureStore<br/>🔐 Private Key (client enclave)"]
        CRYPTO["ethers.js + eciesjs<br/>sign tx · ECIES encrypt"]
        UI --- SS
        UI --- CRYPTO
    end

    %% ===== GATEWAY =====
    subgraph GW["🛡️ API Gateway — Django/Daphne :8088"]
        direction TB
        JWT["JWT Auth<br/>(SimpleJWT)"]
        ROUTER["REST + WS Router /<br/>Orchestrator"]
        JWT --- ROUTER
    end
    PG[("🐘 PostgreSQL / Supabase<br/>User · Profile · Contact")]

    %% ===== ZK ENCLAVE =====
    subgraph ZK["🧮 ZKP Calculator — FastAPI :8002 (Enclave)"]
        direction TB
        PROOF["generate-proof<br/>ECIES decrypt → witness → Groth16"]
        FILES["trade.wasm · trade_final.zkey<br/>snarkjs · circomlibjs"]
        PROOF --- FILES
    end

    %% ===== SMART CONTRACTS =====
    subgraph SC["⛓️ Smart Contract Services — Django :8001"]
        direction TB
        SCAPI["REST API<br/>trade · merkle-leaves · pool-status"]
        MERKLE["Merkle Tree Mgr<br/>(hash_daemon.js)"]
        CELERY["Celery Worker<br/>process_zk_trade_task"]
        SCAPI --- MERKLE
        SCAPI --- CELERY
    end
    MONGO[("🍃 MongoDB Atlas<br/>accounts · merkle_tree<br/>pending_transactions")]
    CHAIN["⛓️ Blockchain (Tenderly/Ganache)<br/>ZkPrivacyExchange<br/>executePrivateTrade()"]

    %% ===== AI =====
    subgraph AI["🤖 AI Backend — FastAPI :8003"]
        direction TB
        VOLA["VOLA analyst /chat"]
        XGB["XGBoost models<br/>short / medium / long term"]
        VOLA --- XGB
    end
    OLLAMA["🦙 Ollama LLM :11434"]
    KUCOIN["KuCoin (ccxt)<br/>OHLCV"]

    %% ===== MARKET DATA =====
    subgraph MKT["📈 Market Data"]
        direction TB
        WORKER["redis_backend worker<br/>fetch prices every 5s"]
        STREAM["crypto-market-server :8000<br/>WS price stream"]
    end
    BINANCE["Binance API"]

    %% ===== NOTIFICATIONS / ADMIN =====
    NOTIF["🔔 Notifications — FastAPI :8004<br/>RabbitMQ + Redis → WS push"]
    GIFT["🎁 Commands/admin_gift :8005<br/>airdrop $500 to new users"]

    %% ===== INFRA =====
    REDIS[("⚡ Redis :6380<br/>cache · pub/sub · locks · routes")]
    RABBIT[["🐰 RabbitMQ :5672<br/>notifications_exchange · celery"]]

    %% ===== EDGES: client =====
    CLIENT -->|"REST + JWT"| GW
    CLIENT -. "WS market-data" .-> STREAM
    CLIENT -. "WS notifications" .-> GW

    %% ===== EDGES: gateway =====
    GW -->|"read/write users"| PG
    GW -->|"generate-proof<br/>(encrypted payload)"| ZK
    GW -->|"trade · pool · merkle"| SC
    GW -->|"VOLA chat"| AI
    GW -->|"publish events"| RABBIT
    GW <-->|"routing hints / cache"| REDIS
    GW -. "proxy WS" .-> NOTIF

    %% ===== EDGES: zk =====
    ZK -->|"fetch merkle leaves"| SC

    %% ===== EDGES: smart contracts =====
    SC --> MONGO
    SC -->|"Web3 tx / read root"| CHAIN
    CELERY <-->|"broker"| RABBIT
    SC <-->|"locks · sig replay cache"| REDIS

    %% ===== EDGES: ai =====
    AI -->|"LLM inference"| OLLAMA
    AI -->|"OHLCV features"| KUCOIN
    AI -->|"live prices"| REDIS

    %% ===== EDGES: market data =====
    WORKER -->|"GET prices"| BINANCE
    WORKER -->|"price:{coin}"| REDIS
    STREAM -->|"read prices"| REDIS

    %% ===== EDGES: notifications / gift =====
    RABBIT -->|"consume events"| NOTIF
    REDIS -. "payment_notifications<br/>pub/sub" .-> NOTIF
    NOTIF -. "WS push" .-> CLIENT
    GIFT -->|"generate-proof"| ZK
    GIFT --> MONGO
    GIFT -->|"Web3 tx"| CHAIN

    classDef db fill:#1f3a5f,stroke:#4a90d9,color:#fff;
    classDef infra fill:#3a2f4f,stroke:#a06cd5,color:#fff;
    classDef chain fill:#3a3320,stroke:#d4a017,color:#fff;
    class PG,MONGO db;
    class REDIS,RABBIT infra;
    class CHAIN,OLLAMA,BINANCE,KUCOIN chain;
```

## Core trade flow (ZK transfer)

1. Client builds the trade block (root, amount, tokenId, fee, both parties' details),
   ECIES-encrypts it with the recipient's public key and signs it.
2. Gateway forwards the encrypted payload to the **ZKP Calculator (enclave)**, which
   decrypts it, fetches current Merkle leaves from smart-contract-services, computes new
   commitments and Merkle proofs, and produces a Groth16 proof + public signals.
3. Smart-contract-services verifies on-chain via the Solidity verifier
   (`oldRoot == currentRoot` and public-signal sum constraint) and submits
   `executePrivateTrade(...)` to the blockchain (async via Celery).
4. On success a new commitment is written to the chain and MongoDB state is updated;
   otherwise the transfer is rejected. Notifications are pushed over WebSocket.

Amounts and balances are never stored on the server — only on the client and inside the
ZKP enclave.
