import { useState, useEffect, useRef, useCallback } from 'react';
import { AppState } from 'react-native';

export function useLivePrices(coinId = 'all') {
    const [prices, setPrices] = useState({});
    const sockets = useRef({});
    const reconnectTimeouts = useRef({});
    const isMounted = useRef(true);
    const buffer = useRef({}); 
    const lastUpdate = useRef(0);

    const connect = useCallback((id) => {
        if (!isMounted.current) return;

        if (sockets.current[id] && (sockets.current[id].readyState === WebSocket.OPEN || sockets.current[id].readyState === WebSocket.CONNECTING)) {
            return;
        }

        try {
            const url = (id === 'ALL' || id === 'all')
                ? `${process.env.EXPO_PUBLIC_WS_URL_BASE}/all`
                : `${process.env.EXPO_PUBLIC_WS_URL_BASE}/${id}`;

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
                    if (data.error) return;

                    if (id === 'ALL' || id === 'all') {
                        buffer.current[data.id] = data;
                    } else {
                        buffer.current[id] = data;
                    }

                    const now = Date.now();
                    if (now - lastUpdate.current > 1000) {
                        setPrices(prev => ({ ...prev, ...buffer.current }));

                        buffer.current = {};
                        lastUpdate.current = now;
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
            /*    
            ws.onerror = (e) => {
                console.log("WS Error:", e.message);
            };
            */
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