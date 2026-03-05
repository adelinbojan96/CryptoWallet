import psycopg2
import os
from dotenv import load_dotenv
from coins import COINS

load_dotenv()

DB_URL = os.getenv("DATABASE_URL")

try:
    conn = psycopg2.connect(DB_URL)
    cursor = conn.cursor()

    cursor.execute("""
    INSERT INTO tokens (token_id, slug, binance_symbol, ticker, name)
    VALUES (0, 'usd', 'NONE', 'usd', 'US Dollar')
    ON CONFLICT (token_id) DO NOTHING;
    """)

    for slug, data in COINS.items():
        binance_symbol, ticker, name = data

        query = """
        INSERT INTO tokens (slug, binance_symbol, ticker, name)
        VALUES (%s, %s, %s, %s)
        ON CONFLICT (slug) DO NOTHING;
        """
        cursor.execute(query, (slug, binance_symbol, ticker, name))

    conn.commit()
    print("Migrare completa!")

except Exception as e:
    print(f"Eroare la conectare sau inserare: {e}")

finally:
    if 'cursor' in locals():
        cursor.close()
    if 'conn' in locals():
        conn.close()
