import { useState, useEffect, useRef, useCallback } from 'react';
import { AppState } from 'react-native';

const WS_URL_BASE = 'ws://192.168.100.36:8000/ws/market-data';

export function useLivePrices(coinId = 'all') {
    const [prices, setPrices] = useState({});
    const sockets = useRef({});
    const appState = useRef(AppState.currentState);
    const reconnectTimeouts = useRef({});
    const isMounted = useRef(true);

    const connect = useCallback((id) => {
        if (!isMounted.current) return;

        if (sockets.current[id] && (sockets.current[id].readyState === WebSocket.OPEN || sockets.current[id].readyState === WebSocket.CONNECTING)) {
            return;
        }

        try {
            const url = (id === 'ALL' || id === 'all')
                ? `${WS_URL_BASE}/all`
                : `${WS_URL_BASE}/${id}`;

            const ws = new WebSocket(url);

            ws.onopen = () => {
                if (reconnectTimeouts.current[id]) {
                    clearTimeout(reconnectTimeouts.current[id]);
                    delete reconnectTimeouts.current[id];
                }
            };

            ws.onmessage = (e) => {
                if (!isMounted.current) return;
                try {
                    const data = JSON.parse(e.data);
                    if (data.error) {
                        return;
                    }

                    if (id === 'ALL' || id === 'all') {
                        setPrices(prev => ({ ...prev, [data.id]: data }));
                    } else {
                        setPrices(prev => ({ ...prev, [id]: data }));
                    }
                } catch (err) {
                    console.log('JSON Parse Error:', err);
                }
            };

            ws.onclose = () => {
                sockets.current[id] = null;
                if (isMounted.current && AppState.currentState === 'active') {
                    reconnectTimeouts.current[id] = setTimeout(() => connect(id), 3000);
                }
            };

            ws.onerror = (e) => {
                console.log("WS Error:", e.message);
            };

            sockets.current[id] = ws;

        } catch (error) {
            console.log(`Connection error for ${id}:`, error);
        }
    }, []);

    useEffect(() => {
        isMounted.current = true;

        const idsToConnect = Array.isArray(coinId) ? coinId : [coinId];
        idsToConnect.forEach(id => connect(id));

        return () => {
            isMounted.current = false;
            Object.keys(sockets.current).forEach(id => {
                if (sockets.current[id]) {
                    sockets.current[id].onclose = null;
                    sockets.current[id].close();
                }
            });
            Object.values(reconnectTimeouts.current).forEach(t => clearTimeout(t));
        };
    }, [JSON.stringify(coinId), connect]);

    return prices;
}