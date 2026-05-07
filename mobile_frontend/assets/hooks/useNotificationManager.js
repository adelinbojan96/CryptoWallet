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
        setNotifications(prevNotifications => {
            const updatedList = [newNotif, ...prevNotifications];
            
            AsyncStorage.setItem(`notifications_${user?.id}`, JSON.stringify(updatedList))
                .catch(err => console.error("Eroare la salvarea în AsyncStorage:", err));
            
            return updatedList;
        });
        setHasUnread(true); 
    }, [user?.id]);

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
            console.error("Error loading notifications:", error);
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
                let newNotif = null;

                if (data.type === 'CONTACT_REQUEST') {
                    newNotif = {
                        id: Date.now().toString() + '_req',
                        type: 'CONTACT_REQUEST',
                        requester_id: data.requester_id,
                        requester_wallet: data.requester_wallet,
                        date: new Date().toLocaleString(),
                        read: false,
                    };
                } else if (data.type === 'CONTACT_ACCEPTED') {
                    newNotif = {
                        id: Date.now().toString() + '_acc',
                        type: 'CONTACT_ACCEPTED',
                        accepted_by_id: data.accepted_by_id,
                        date: new Date().toLocaleString(),
                        read: false,
                    };
                }

                else if (data.encrypted_payload && data.pending_id) {
                    const decrypted = await WalletService.decryptL1Data(data.encrypted_payload);
                    const payload = JSON.parse(decrypted);
                    const formatUnits = ethers.utils ? ethers.utils.formatUnits : ethers.formatUnits;

                    newNotif = {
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
                }

                if (newNotif) {
                    updateNotifications(newNotif);
                }

            } catch (error) {
                console.error("Eroare la procesarea notificării din WebSocket:", error);
            }
        };

        socket.onclose = () => {
            console.log("WebSocket s-a deconectat.");
        };
        return () => socket.close();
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

    const executeClaim = async (selectedTransfer) => { 
        if (!selectedTransfer || !user?.id) return null;
        setIsProcessing(true);

        try {
            const token = await SecureStore.getItemAsync('jwt_token');
            const GATEWAY_URL = process.env.EXPO_PUBLIC_GATEWAY_URL;
            const FASTAPI_URL = `${process.env.EXPO_PUBLIC_FASTAPI_ZKP_URL}/generate-proof`;

            const sId = parseInt(selectedTransfer.raw_pending_tx.sender_id);
            const rId = parseInt(user.id);

            const tId = parseInt(selectedTransfer.decrypted_payload?.token_id ?? selectedTransfer.raw_pending_tx?.token_id ?? 0);
            const senderPubKey = selectedTransfer.decrypted_payload?.sender_pub_key || selectedTransfer.raw_pending_tx?.sender_public_key;
            const amountWei = selectedTransfer.raw_amount;

            if (!senderPubKey) {
                throw new Error("Pachetul de transfer este invalid: lipseste cheia publica a expeditorului.");
            }

            const senderBalance = selectedTransfer.decrypted_payload?.sender_balance || selectedTransfer.raw_pending_tx?.sender_current_balance || "0";
            const senderSalt = selectedTransfer.decrypted_payload?.sender_salt || selectedTransfer.raw_pending_tx?.sender_salt || "0";
            const senderNonce = selectedTransfer.decrypted_payload?.sender_nonce ?? selectedTransfer.raw_pending_tx?.sender_nonce ?? 0;

            const sAccountId = selectedTransfer.decrypted_payload?.sender_account_id ?? ((sId * 32) + tId);
            
            let rBal = "0", rSalt = "0", rNonce = 0;
            let rAccountId = null; 

            try {
                const rawCache = await AsyncStorage.getItem('@smart_hash_map');
                if (rawCache) {
                    const smartCache = JSON.parse(rawCache);

                    for (const accId in smartCache) {
                        const numericAccId = parseInt(accId, 10);

                        if (numericAccId === sAccountId) continue;

                        const slot = smartCache[accId];

                        if (slot.decrypted_data && slot.decrypted_data !== "NOT_MINE") {
                            const dec = slot.decrypted_data;
                            const slotTokenId = parseInt(dec.token_id || 0); 
                            
                            if (slotTokenId === tId) {
                                rAccountId = numericAccId;
                                rBal = dec.balance || "0";
                                rSalt = dec.salt || "0";
                                rNonce = parseInt(dec.nonce || 0);
                                console.log(`[ZKP DEBUG] 🎉 GĂSIT LOCAL PENTRU ACEST TOKEN! Recv Acc: ${rAccountId}, Bal: ${rBal}, Salt: ${rSalt}`);
                                break; 
                            }
                        }
                    }
                }
            } catch (err) {
                console.log("[ZKP DEBUG] Eroare la citirea cache-ului local:", err);
            }

            if (rAccountId === null) {
                console.log(`[ZKP DEBUG] Nu ai acest token. Cerem un slot pre-inițializat pentru token_id=${tId} de la server...`);
                
                const poolResp = await fetch(`${GATEWAY_URL}/pool-status/?token_id=${tId}`);
                if (!poolResp.ok) throw new Error("Eroare de rețea la obținerea slotului de pool.");
                
                const poolData = await poolResp.json();
                
                if (poolData.status !== "success" || poolData.first_empty_id === null) {
                    throw new Error(poolData.message || "Serverul nu mai are sloturi goale pregătite pentru această monedă!");
                }
                
                rAccountId = parseInt(poolData.first_empty_id, 10);
                rBal = "0";
                rSalt = poolData.first_empty_salt || "0";
                rNonce = 0;
                
                console.log(`[ZKP DEBUG] 🆕 Primit slot pre-inițializat de la server: Acc ${rAccountId}, Salt: ${rSalt}`);
            }

            console.log(`[ZKP DEBUG] Sender Acc: ${sAccountId}, Receiver Acc: ${rAccountId}`);
            console.log(`[ZKP DEBUG] Math check: SenderBal(${senderBalance}) - Amount(${amountWei}) = ${BigInt(senderBalance) - BigInt(amountWei)}`);
            
            const proofResp = await fetch(`${GATEWAY_URL}/trade/get-proofs/`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                body: JSON.stringify({
                    sender_account_id: sAccountId,
                    receiver_account_id: rAccountId,
                    amount: amountWei,
                    token_id: tId,
                    sender_balance: senderBalance,
                    sender_salt: senderSalt,
                    sender_nonce: senderNonce
                })
            });
            const proofs = await proofResp.json();

            const zkpReq = await fetch(FASTAPI_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    oldRoot: String(proofs.oldRoot),
                    tokenId: String(tId),
                    amount: String(amountWei),
                    fee: "0",
                    senderBalance: String(senderBalance),
                    receiverBalance: String(rBal || "0"),
                    senderNonce: String(senderNonce),
                    receiverNonce: String(rNonce || "0"),
                    senderSalt: String(senderSalt),
                    receiverSalt: String(rSalt || "0"),
                    senderPathElements: proofs.senderProof.map(String),
                    senderPathIndices: proofs.senderIndices.map(String),
                    receiverPathElements: proofs.receiverProof.map(String),
                    receiverPathIndices: proofs.receiverIndices.map(String)
                })
            });
            const zkpRes = await zkpReq.json();
            if (zkpRes.status !== "success") throw new Error("ZKP Generation Failed");

            const newSenderBalance = (BigInt(senderBalance) - BigInt(amountWei)).toString();
            const newReceiverBalance = (BigInt(rBal) + BigInt(amountWei)).toString();

            const myPubKey = user.public_key || user.publicKey;
            if (!myPubKey) throw new Error("Lipseste cheia publica din profil.");

            const encSender = await WalletService.encryptDataForAddress(
                JSON.stringify({ 
                    token_id: tId,
                    balance: newSenderBalance, 
                    salt: senderSalt, 
                    nonce: parseInt(senderNonce) + 1 
                }),
                senderPubKey
            );

            const encReceiver = await WalletService.encryptDataForAddress(
                JSON.stringify({ 
                    token_id: tId,
                    balance: newReceiverBalance, 
                    salt: rSalt, 
                    nonce: rNonce + 1 
                }),
                myPubKey
            );

            const { privateKey } = await WalletService.getOrCreateWallet();
            const wallet = new ethers.Wallet(privateKey);
            const signed_message = `ZK_ACCEPT_P2P:${Date.now()}`;
            const signature = await wallet.signMessage(signed_message);
            const claimed_address = wallet.address;

            const response = await fetch(`${GATEWAY_URL}/trade/accept/`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                body: JSON.stringify({
                    sender_account_id: sAccountId,
                    receiver_account_id: rAccountId,
                    pending_id: selectedTransfer.pending_id,
                    proof: zkpRes.proof,
                    publicSignals: zkpRes.publicSignals,
                    new_s_comm: zkpRes.new_s_comm,
                    new_r_comm: zkpRes.new_r_comm,
                    enc_sender: encSender,
                    enc_receiver: encReceiver,
                    signed_message: signed_message,
                    signature: signature,
                    wallet_address: claimed_address
                })
            });

            const result = await response.json();
            setIsProcessing(false);

            if (response.ok) {
                const updated = notifications.map(n => n.id === selectedTransfer.id ? { ...n, type: 'claimed', read: true } : n);
                setNotifications(updated);
                await AsyncStorage.setItem(`notifications_${user.id}`, JSON.stringify(updated));
                DeviceEventEmitter.emit('REFRESH_BALANCES');
                return { success: true };
            } else {
                throw new Error(result.message || "Esec la validare pe Smart Contract");
            }
        } catch (e) {
            Alert.alert("Eroare Claim", e.message);
            setIsProcessing(false);
            return { success: false };
        }
    };
    
    return { notifications, hasUnread, isProcessing, clearNotifications, markAsRead, executeClaim };
}