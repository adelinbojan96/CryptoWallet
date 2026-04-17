import { useState, useEffect, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Client } from '@stomp/stompjs';
import { WalletService } from '../../components/WalletService';
import * as SecureStore from "expo-secure-store";
import { ethers } from 'ethers';
import { DeviceEventEmitter, Alert } from 'react-native';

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
                //console.log("DEBUG: Notifications loaded from Storage:", parsed.length);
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

        const stompClient = new Client({
            brokerURL: process.env.EXPO_PUBLIC_STOMP_URL || 'ws://100.126.72.9:15674/ws',
            connectHeaders: {
                login: 'guest',
                passcode: 'guest',
                host: '/'
            },
            forceBinaryWSFrames: true,
            appendMissingNULLonIncoming: true,

            //debug: (str) => { console.log('STOMP DEBUG:', str); },
            
            heartbeatIncoming: 4000,
            heartbeatOutgoing: 4000,
            onConnect: () => {
                //console.log(`STOMP Connected! Subscribing for User ID: ${user.id}`);

                // money transfer
                stompClient.subscribe(`/amq/queue/pending_transfers_user_${user.id}`, async (message) => {
                    //console.log("RECEIVED: Money Transfer Message");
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

                        updateNotifications(newNotif);
                        message.ack();
                    } catch (error) {
                        console.error("STOMP Transfer Processing Error:", error);
                    }
                }, { ack: 'client' });

                // contacts 
                stompClient.subscribe(`/amq/queue/pending_contacts_user_${user.id}`, (message) => {
                    //console.log("RECEIVED: Contact Message", message.body);
                    try {
                        const data = JSON.parse(message.body);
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

                        if (newNotif) {
                            //console.log("Adding Contact Notification to State");
                            updateNotifications(newNotif);
                        }
                        message.ack();
                    } catch (error) {
                        console.error("STOMP Contact Processing Error:", error);
                    }
                }, { ack: 'client' });
            },
            onStompError: (frame) => {
                //console.error('STOMP Protocol Error:', frame.headers['message']);
            },
            onWebSocketClose: () => {
                //console.log("WebSocket Closed");
            }
        });

        const updateNotifications = (newNotif) => {
            setNotifications(prev => {
                if (newNotif.pending_id && prev.some(n => n.pending_id === newNotif.pending_id)) {
                    //console.log("Duplicate notification skipped");
                    return prev;
                }
                const updated = [newNotif, ...prev];
                AsyncStorage.setItem(`notifications_${user.id}`, JSON.stringify(updated));
                return updated;
            });
            setHasUnread(true);
        };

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

            const proofResp = await fetch(`${GATEWAY_URL}/trade/get-proofs/`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                body: JSON.stringify({
                    sender_account_id: (sId * 32) + tId,
                    receiver_account_id: (rId * 32) + tId,
                    amount: amountWei,
                    token_id: tId,
                    sender_balance: senderBalance,
                    sender_salt: senderSalt,
                    sender_nonce: senderNonce
                })
            });
            const proofs = await proofResp.json();
        
            let rBal = "0", rSalt = "0", rNonce = 0;

            if (tId === 0) {
                const bResp = await fetch(`${GATEWAY_URL}/wallet/balance/${user.id}/`);
                if (bResp.ok) {
                    const bData = await bResp.json();
                    if (bData?.encrypted_usd_state && bData.encrypted_usd_state.length > 10) {
                        const decStr = await WalletService.decryptL1Data(bData.encrypted_usd_state);
                        const state = JSON.parse(decStr);
                        rBal = state.balance || "0";
                        rSalt = state.salt || "0";
                        rNonce = parseInt(state.nonce || 0);
                    }
                }
            } else {
                const cResp = await fetch(`${GATEWAY_URL}/currencies/${user.id}/`);
                if (cResp.ok) {
                    const cData = await cResp.json();
                    if (cData.status === "success") {
                        const asset = cData.assets.find(a => a.token_id === tId);
                        if (asset && asset.encrypted_state && asset.encrypted_state.length > 10) {
                            const decStr = await WalletService.decryptL1Data(asset.encrypted_state);
                            const state = JSON.parse(decStr);
                            rBal = state.balance || "0";
                            rSalt = state.salt || "0";
                            rNonce = parseInt(state.nonce || 0);
                        }
                    }
                }
            }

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
            if (!myPubKey) throw new Error("Lipseste cheia ta publica din profil.");

            const encSender = await WalletService.encryptDataForAddress(
                JSON.stringify({ balance: newSenderBalance, salt: senderSalt, nonce: parseInt(senderNonce) + 1 }),
                senderPubKey
            );

            const encReceiver = await WalletService.encryptDataForAddress(
                JSON.stringify({ balance: newReceiverBalance, salt: rSalt, nonce: rNonce + 1 }),
                myPubKey
            );

            const response = await fetch(`${GATEWAY_URL}/trade/accept/`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                body: JSON.stringify({
                    sender_account_id: (sId * 32) + tId,
                    receiver_account_id: (rId * 32) + tId,
                    pending_id: selectedTransfer.pending_id,
                    proof: zkpRes.proof,
                    publicSignals: zkpRes.publicSignals,
                    new_s_comm: zkpRes.new_s_comm,
                    new_r_comm: zkpRes.new_r_comm,
                    enc_sender: encSender,
                    enc_receiver: encReceiver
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