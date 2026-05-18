import { useState, useEffect, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { WalletService } from '../../components/WalletService';
import * as SecureStore from "expo-secure-store";
import { ethers } from 'ethers';
import { DeviceEventEmitter, Alert } from 'react-native';

export function useNotificationManager(user) {
    const [notifications, setNotifications] = useState([]);
    const [hasUnread, setHasUnread] = useState(false);
    const [isProcessing, setIsProcessing] = useState(false);
    
    const updateNotifications = useCallback(async (newNotif) => {
        setNotifications(prev => {
            const updated = [newNotif, ...prev];
            AsyncStorage.setItem(`notifications_${user?.id}`, JSON.stringify(updated)).catch(console.error);
            return updated;
        });
        setHasUnread(true); 
    }, [user?.id]);

    const loadNotifications = useCallback(async () => {
        if (!user?.id) return;
        const saved = await AsyncStorage.getItem(`notifications_${user.id}`);
        if (saved) {
            const parsed = JSON.parse(saved);
            setNotifications(parsed);
            setHasUnread(parsed.some(n => !n.read));
        }
    }, [user?.id]);

    useEffect(() => {
        if (!user?.id) return;
        loadNotifications();

        const wsUrl = `ws://100.126.72.9:8088/ws/notifications/${user.id}`;
        const socket = new WebSocket(wsUrl);

        socket.onmessage = async (event) => {
            try {
                const data = JSON.parse(event.data);
                
                // Crypto Transfers
                if (data.encrypted_payload && data.pending_id) {
                    const decrypted = await WalletService.decryptL1Data(data.encrypted_payload);
                    const payload = JSON.parse(decrypted);
                    
                    updateNotifications({
                        id: Date.now().toString(),
                        type: 'transfer_request',
                        pending_id: data.pending_id,
                        amount: ethers.utils.formatUnits(payload.amount, 18),
                        raw_amount: payload.amount,
                        symbol: payload.symbol,
                        sender_address: payload.sender_address, 
                        decrypted_payload: payload,
                        date: new Date().toLocaleString(),
                        read: false
                    });
                } 
                // Contact Requests
                else if (data.type === 'CONTACT_REQUEST') {
                    updateNotifications({
                        id: Date.now().toString(),
                        type: 'CONTACT_REQUEST',
                        requester_id: data.requester_id,
                        requester_wallet: data.requester_wallet,
                        date: new Date().toLocaleString(),
                        read: false
                    });
                }
            } catch (err) { console.error("WS Error:", err); }
        };
        return () => socket.close();
    }, [user?.id, loadNotifications]);

    useEffect(() => {
        const contactSub = DeviceEventEmitter.addListener('CONTACT_ACCEPTED', (notifId) => {
            setNotifications(prev => {

                const updated = prev.filter(n => n.id !== notifId); 
                if (user?.id) {
                    AsyncStorage.setItem(`notifications_${user.id}`, JSON.stringify(updated)).catch(console.error);
                }
                return updated;
            });
        });

        return () => {
            contactSub.remove();
        };
    }, [user?.id]);

    const executeClaim = async (selectedTransfer) => { 
        if (!selectedTransfer || isProcessing) return null;
        setIsProcessing(true);

        try {
            console.log("--- STARTING CLAIM PROCESS ---");
            const token = await SecureStore.getItemAsync('jwt_token');
            const GATEWAY_URL = process.env.EXPO_PUBLIC_GATEWAY_URL;
            const FASTAPI_URL = `${GATEWAY_URL}/trade/generate-proof/`;

            const payload = selectedTransfer.decrypted_payload;
            const sAccountId = parseInt(payload.sender_account_id);
            const tId = parseInt(payload.token_id || 0);

            if (isNaN(sAccountId)) throw new Error("Plic vechi detectat. Șterge notificarea!");

            const senderConfig = {
                balance: payload.sender_balance.toString(),
                salt: payload.sender_salt.toString(),
                nonce: parseInt(payload.sender_nonce),
                pubKey: payload.sender_pub_key
            };

            let rAccountId = null, rBal = "0", rSalt = "0", rNonce = 0;

            const rawCache = await AsyncStorage.getItem('@smart_hash_map');
            if (rawCache) {
                const smartCache = JSON.parse(rawCache);
                for (const accId in smartCache) {
                    const numericId = parseInt(accId);
                    if (numericId === sAccountId) continue; 

                    const slot = smartCache[accId].decrypted_data;
                    if (slot && slot !== "NOT_MINE" && parseInt(slot.token_id) === tId) {
                        rAccountId = numericId;
                        rBal = slot.balance;
                        rSalt = slot.salt;
                        rNonce = slot.nonce;
                        break;
                    }
                }
            }

            if (rAccountId === null) {
                console.log("[CLAIM] No slot found for this token. Asking server...");
                const poolResp = await fetch(`${GATEWAY_URL}/pool-status/?token_id=${tId}`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                });
                
                const poolData = await poolResp.json();
                if (!poolResp.ok || poolData.first_empty_id === undefined || poolData.first_empty_id === null) {
                    throw new Error(poolData.message || "No empty slots on server!");
                }
                
                rAccountId = poolData.first_empty_id;
                rSalt = String(poolData.first_empty_salt || "0");
                rNonce = parseInt(poolData.first_empty_nonce || 0); 
            }

            console.log(`[DEBUG] Sender: ${sAccountId}, Receiver: ${rAccountId}, Amount: ${selectedTransfer.raw_amount}`);
            const proofResp = await fetch(`${GATEWAY_URL}/trade/get-proofs/`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                body: JSON.stringify({
                    sender_account_id: sAccountId,
                    receiver_account_id: rAccountId
                })
            });
            const treeData = await proofResp.json();
            if (!proofResp.ok) throw new Error("Failed to fetch Merkle proofs from Gateway.");

            console.log("[DEBUG] Encrypting data for ZKP Calculator...");

            const privateInputsForEnclave = JSON.stringify({
                tokenId: String(tId),
                amount: String(selectedTransfer.raw_amount),
                fee: "0",
                senderBalance: String(senderConfig.balance),
                receiverBalance: String(rBal),
                senderNonce: String(senderConfig.nonce),
                receiverNonce: String(rNonce),
                senderSalt: String(senderConfig.salt),
                receiverSalt: String(rSalt)
            });

            const enclavePubKey = process.env.EXPO_PUBLIC_ENCLAVE_PUB_KEY;
            if (!enclavePubKey) throw new Error("EXPO_PUBLIC_ENCLAVE_PUB_KEY from .env is not present!");
            const encryptedEnclavePayload = await WalletService.encryptDataForAddress(privateInputsForEnclave, enclavePubKey);

            console.log("[DEBUG] Sending encrypted data to ZKP Calculator...");
            const zkpReq = await fetch(FASTAPI_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                body: JSON.stringify({
                    encrypted_payload: encryptedEnclavePayload,
                    s_idx: sAccountId,
                    r_idx: rAccountId
                })
            });

            const zkpRes = await zkpReq.json();
            if (zkpRes.status !== "success") {
                console.error("ZKP Fail Detail:", zkpRes);
                throw new Error("ZKP Calculator rejected the proof. Root mismatch or invalid state.");
            }

            const myPubKey = user.public_key || user.publicKey;

            const encSender = await WalletService.encryptDataForAddress(JSON.stringify({
                token_id: parseInt(tId), 
                balance: (BigInt(senderConfig.balance) - BigInt(selectedTransfer.raw_amount)).toString(),
                salt: String(senderConfig.salt), 
                nonce: parseInt(senderConfig.nonce) + 1
            }), senderConfig.pubKey);

            const encReceiver = await WalletService.encryptDataForAddress(JSON.stringify({
                token_id: parseInt(tId), 
                balance: (BigInt(rBal) + BigInt(selectedTransfer.raw_amount)).toString(),
                salt: String(rSalt), 
                nonce: parseInt(rNonce) + 1
            }), myPubKey);

            const { privateKey } = await WalletService.getOrCreateWallet();
            const wallet = new ethers.Wallet(privateKey);
            const sigMsg = `ZK_ACCEPT_P2P:${Date.now()}`;
            const signature = await wallet.signMessage(sigMsg);

            const submitResp = await fetch(`${GATEWAY_URL}/trade/accept/`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                body: JSON.stringify({
                    data: {
                        sender_account_id: sAccountId,
                        receiver_account_id: rAccountId,
                        enc_sender: encSender,
                        enc_receiver: encReceiver,
                        proof: zkpRes.proof,
                        publicSignals: zkpRes.publicSignals
                    },
                    pending_id: selectedTransfer.pending_id,
                    signed_message: sigMsg,
                    signature: signature,
                    wallet_address: wallet.address
                })
            });

            if (submitResp.ok) {
                Alert.alert("Success", "Funds claimed successfully!");
                const updated = notifications.map(n => n.id === selectedTransfer.id ? { ...n, type: 'claimed' } : n);
                setNotifications(updated);
                AsyncStorage.setItem(`notifications_${user.id}`, JSON.stringify(updated));

                await AsyncStorage.removeItem('@last_sync_time');
                DeviceEventEmitter.emit('REFRESH_BALANCES', true);
                
                return { success: true };
            } else {
                const err = await submitResp.json();
                throw new Error(err.message || "Blockchain validation failed.");
            }

        } catch (e) {
            console.error("Claim Error:", e.message);
            Alert.alert("Eroare Claim", e.message);
            return { success: false };
        } finally {
            setIsProcessing(false);
        }
    };
    
    return { 
        notifications, 
        hasUnread, 
        isProcessing, 
        executeClaim,
        clearNotifications: async () => {
            setNotifications([]);
            setHasUnread(false); 
            if (user?.id) {
                await AsyncStorage.removeItem(`notifications_${user.id}`);
            }
        }, 
        markAsRead: () => {
            setHasUnread(false); 
            setNotifications(prev => {
                const updated = prev.map(n => ({ ...n, read: true }));
                if (user?.id) {
                    AsyncStorage.setItem(`notifications_${user.id}`, JSON.stringify(updated)).catch(console.error);
                }
                
                return updated;
            });
        }
    }
}