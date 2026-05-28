import { useState, useEffect, useRef } from 'react';
import * as SecureStore from 'expo-secure-store'; 

// useTxPolling.js
export const useTxPolling = (pendingId, isActive) => {
    const [txStatus, setTxStatus] = useState(null);
    const [isPolling, setIsPolling] = useState(false);
    const intervalRef = useRef(null);

    useEffect(() => {
        if (isActive && pendingId) {
            setIsPolling(true);
            intervalRef.current = setInterval(async () => {
                try {
                    const token = await SecureStore.getItemAsync('jwt_token');
                    const response = await fetch(`${process.env.EXPO_PUBLIC_GATEWAY_URL}/check-tx-status/${pendingId}/`, {
                        method: 'GET',
                        headers: { 'Authorization': `Bearer ${token}` }
                    });
                    
                    if (!response.ok) {
                        if (response.status === 404) {
                            console.log("Polling: Task not found in DB yet, waiting...");
                        } else {
                            console.error(`Polling HTTP Error: ${response.status}`);
                        }
                        return; 
                    }

                    const data = await response.json();
                    setTxStatus(data); 

                    if (data.status === 'success' || data.status === 'failed' || response.status === 404) {
                        setIsPolling(false);
                        clearInterval(intervalRef.current);
                    }
                    
                } catch (error) {
                    console.error("Polling Error:", error);
                }
            }, 3000);
        }
        return () => clearInterval(intervalRef.current);
    }, [isActive, pendingId]);

    return { txStatus, isPolling };
};