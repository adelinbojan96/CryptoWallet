import { useState, useEffect, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Client } from '@stomp/stompjs';
import { WalletService } from '../../components/WalletService';
import { WalletCache } from '../../components/WalletCache';
import * as SecureStore from "expo-secure-store";
import { ethers } from 'ethers';
import { DeviceEventEmitter, Alert } from 'react-native';
import { ZkProverService } from "../../components/ZKProverService";

export function useNotificationManager(user) {
    const [notifications, setNotifications] = useState([]);
    const [hasUnread, setHasUnread] = useState(false);
    const [isProcessing, setIsProcessing] = useState(false);

    const loadNotifications = useCallback(async () => {
        if (!user?.id) return;
        try {
            const saved = await AsyncStorage.getItem(`notifications_${user.id}`);
            if (saved) {
                const parsed = JSON.parse(saved);
                setNotifications(parsed);
                setHasUnread(parsed.some(n => !n.read));
            }
        } catch (error) {
            console.error("Eroare la incarcarea notificarilor:", error);
        }
    }, [user?.id]);

    useEffect(() => {
        if (!user?.id) return;

        loadNotifications();

        const stompClient = new Client({
            brokerURL: 'ws://100.126.72.9:15674/ws',
            connectHeaders: {
                login: 'guest',
                passcode: 'guest',
                host: '/'
            },
            forceBinaryWSFrames: true,
            appendMissingNULLonIncoming: true,

            debug: (str) => {
                //console.log('📡 [STOMP DEBUG]: ' + str);
            },
            onConnect: () => {
                console.log(`🟢 [STOMP] Conectat! Ma abonez la /queue/pending_transfers_user_${user.id}`);

                stompClient.subscribe(`/queue/pending_transfers_user_${user.id}`, async (message) => {
                    console.log("📥 [STOMP] MESAJ NOU PRIMIT IN QUEUE!");
                    try {
                        const data = JSON.parse(message.body);
                        const decrypted = await WalletService.decryptL1Data(data.encrypted_payload);
                        const payload = JSON.parse(decrypted);
                        const formatUnits = ethers.utils ? ethers.utils.formatUnits : ethers.formatUnits;

                        const newNotif = {
                            id: Date.now().toString(),
                            type: 'transfer_request',
                            pending_id: data.pending_id,
                            amount: formatUnits(payload.amount, 18),
                            raw_amount: payload.amount,
                            symbol: payload.symbol,
                            sender_address: data.sender_address,
                            date: new Date().toLocaleString(),
                            read: false,
                            raw_pending_tx: data,
                            decrypted_payload: payload
                        };

                        setNotifications(prev => {
                            if (prev.some(n => n.pending_id === data.pending_id)) return prev;
                            const updated = [newNotif, ...prev];
                            AsyncStorage.setItem(`notifications_${user.id}`, JSON.stringify(updated));
                            return updated;
                        });
                        setHasUnread(true);
                        message.ack();
                        console.log("✅ [STOMP] Notificare adaugata cu succes in UI!");
                    } catch (error) {
                        console.error("❌ [STOMP] Eroare la decriptarea mesajului:", error);
                    }
                }, {
                    ack: 'client',
                    'durable': 'true',
                    'auto-delete': 'false',
                    'x-message-ttl': '172800000'
                });
            },
            onStompError: (frame) => {
                console.error('❌ [STOMP EROARE]:', frame.headers['message']);
            }
        });

        stompClient.activate();
        return () => stompClient.deactivate();
    }, [user?.id, loadNotifications]);

    const clearNotifications = async () => {
        setNotifications([]);
        setHasUnread(false);
        await AsyncStorage.removeItem(`notifications_${user?.id}`);
    };

    const markAsRead = async () => {
        setHasUnread(false);
        const markedRead = notifications.map(n => ({ ...n, read: true }));
        setNotifications(markedRead);
        await AsyncStorage.setItem(`notifications_${user?.id}`, JSON.stringify(markedRead));
    };

    const executeClaim = async (selectedTransfer, proverRef) => {
        if (!selectedTransfer || !user?.id) return null;
        setIsProcessing(true);

        try {
            const token = await SecureStore.getItemAsync('jwt_token');

            // 1. Luăm datele la zi de pe server (Adevărul pur)
            const bResp = await fetch(`http://100.126.72.9:8088/api/gateway/wallet/balance/${user.id}/`);
            let rBal = "0", rSalt = "0", rNonce = 0;

            if (bResp.ok) {
                const bData = await bResp.json();
                const decStr = await WalletService.decryptL1Data(bData.encrypted_usd_state);
                const state = JSON.parse(decStr);
                rBal = state.balance || "0";
                rSalt = state.salt || "0";
                rNonce = parseInt(state.nonce || 0);
            }

            console.log("🚀 Schema de viteză: Trimitem datele la server pentru generare ZK...");

            // 2. Trimitem totul la server. Serverul tău din views.py va face snarkjs prove.
            const response = await fetch(`http://100.126.72.9:8088/api/gateway/trade/accept/`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                body: JSON.stringify({
                    pending_id: selectedTransfer.pending_id,
                    pending_tx: selectedTransfer.raw_pending_tx, // conține sender_id, amount, etc.
                    decrypted_amount: selectedTransfer.raw_amount,
                    receiver_current_balance: rBal,
                    receiver_salt: rSalt,
                    receiver_nonce: rNonce
                })
            });

            const result = await response.json();
            setIsProcessing(false);

            if (response.ok) {
                // Succes! Actualizăm lista locală
                const updated = notifications.map(n => n.id === selectedTransfer.id ? { ...n, type: 'claimed', read: true } : n);
                setNotifications(updated);
                await AsyncStorage.setItem(`notifications_${user.id}`, JSON.stringify(updated));

                // Refresh la balanțele de pe ecranul principal
                DeviceEventEmitter.emit('REFRESH_BALANCES');
                return { success: true };
            } else {
                alert("Eroare Server ZK: " + (result.message || "Eșec la generare"));
                return { success: false };
            }
        } catch (e) {
            console.error("Execute claim error:", e);
            setIsProcessing(false);
            return { success: false };
        }
    };

    return { notifications, hasUnread, isProcessing, clearNotifications, markAsRead, executeClaim };
}