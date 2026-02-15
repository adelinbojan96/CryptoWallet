import { useState, useEffect, useRef } from 'react';
const WS_URL_BASE = 'ws://192.168.100.36:8000/ws/market-data';

export function useLivePrices(coinIds) {
    const [prices, setPrices] = useState({});
    const socketRef = useRef(null);
    const socketsMapRef = useRef({});

    useEffect(() => {
        if (coinIds === 'ALL') {
            if (socketRef.current) socketRef.current.close();
            const ws = new WebSocket(`${WS_URL_BASE}/all`);
            ws.onopen = () => console.log("Connected to MARKET FIREHOSE (All Coins)");

            ws.onmessage = (e) => {
                try {
                    const data = JSON.parse(e.data);
                    if (data.error) return;
                    setPrices((prev) => ({
                        ...prev,
                        [data.id]: data
                    }));
                } catch (err) {
                    console.error("Parse error:", err);
                }
            };

            socketRef.current = ws;

            return () => {
                if (socketRef.current) socketRef.current.close();
            };
        }
        else if (Array.isArray(coinIds)) {
            Object.values(socketsMapRef.current).forEach(ws => ws.close());
            socketsMapRef.current = {};

            coinIds.forEach((id) => {
                if (!id) return;
                const ws = new WebSocket(`${WS_URL_BASE}/${id}`);

                ws.onmessage = (e) => {
                    const data = JSON.parse(e.data);
                    if (!data.error) {
                        setPrices(prev => ({ ...prev, [id]: data }));
                    }
                };
                socketsMapRef.current[id] = ws;
            });

            return () => {
                Object.values(socketsMapRef.current).forEach(ws => ws.close());
            };
        }
    }, [JSON.stringify(coinIds)]);

    return prices;
}