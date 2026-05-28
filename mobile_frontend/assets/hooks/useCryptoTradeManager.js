import { useState } from 'react';
import { Alert, DeviceEventEmitter } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { ethers } from 'ethers';
import { WalletService } from '../../components/WalletService';

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

export const useCryptoTradeManager = (user, usdAsset, targetCrypto, coin, topAmount, bottomAmount, isUsdToCoin, refreshBalances) => {
    const [isTrading, setIsTrading] = useState(false);
    const [tradeStatusText, setTradeStatusText] = useState('');

    const waitForPoolSync = async (tokenId, oldEncryptedState) => {
        const GATEWAY_URL = process.env.EXPO_PUBLIC_GATEWAY_URL;
        const jwtToken = await SecureStore.getItemAsync('jwt_token'); 
        const startTime = Date.now();
        const timeout = 10000; 

        while (Date.now() - startTime < timeout) {
            try {
                const resp = await fetch(`${GATEWAY_URL}/pool-status/?token_id=${tokenId}`, {
                    headers: { 'Authorization': `Bearer ${jwtToken}` } 
                });
                
                if (resp.ok) {
                    const data = await resp.json();
                    if (data.encrypted_state !== oldEncryptedState) {
                        console.log(`[SYNC] Pool ${tokenId} synced successfully in DB!`);
                        return true;
                    }
                }
            } catch (e) {
                console.warn("[SYNC] Verification error, retrying...", e.message);
            }
            
            await sleep(1000); 
        }
        
        throw new Error("Database sync took too long (>10s). Try again.");
    };

    const executeSingleZkpTransfer = async (tokenData, senderConfig, receiverConfig, amountWei) => {
        const jwtToken = await SecureStore.getItemAsync('jwt_token');
        const GATEWAY_URL = process.env.EXPO_PUBLIC_GATEWAY_URL;
        const FASTAPI_URL = `${GATEWAY_URL}/trade/generate-proof/`;

        console.log(`\n--- STARTING ZKP TRANSFER FOR TOKEN ID: ${tokenData.id} ---`);
        console.log(`[DEBUG] Transferring ${ethers.utils.formatUnits(amountWei, 18)} tokens from Acc ${senderConfig.accountId} to Acc ${receiverConfig.accountId}`);

        try {
            console.log("[DEBUG] Encrypting data for ZKP Calculator...");
            
            const privateInputsForEnclave = JSON.stringify({
                tokenId: String(tokenData.id),
                amount: String(amountWei),
                fee: "0",
                senderBalance: String(senderConfig.balance),
                receiverBalance: String(receiverConfig.balance),
                senderNonce: String(senderConfig.nonce),
                receiverNonce: String(receiverConfig.nonce),
                senderSalt: String(senderConfig.salt),
                receiverSalt: String(receiverConfig.salt)
            });

            const enclavePubKey = process.env.EXPO_PUBLIC_ENCLAVE_PUB_KEY;
            if (!enclavePubKey) throw new Error("EXPO_PUBLIC_ENCLAVE_PUB_KEY is missing from .env!");
            const encryptedEnclavePayload = await WalletService.encryptDataForAddress(privateInputsForEnclave, enclavePubKey);

            console.log("[DEBUG] Generating ZKP from FastAPI...");
            
            const zkpReq = await fetch(FASTAPI_URL, {
                method: 'POST',
                headers: { 
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${jwtToken}`
                },
                body: JSON.stringify({
                    encrypted_payload: encryptedEnclavePayload,
                    s_idx: senderConfig.accountId,
                    r_idx: receiverConfig.accountId
                })
            });

            const zkpRes = await zkpReq.json();
            if (zkpRes.status !== "success") {
                console.error("ZKP Fail Detail:", zkpRes);
                throw new Error("ZKP Generation Failed.");
            }

            console.log("[DEBUG] Encrypting new states for L2...");
            const newSenderBalance = (BigInt(senderConfig.balance) - BigInt(amountWei)).toString();
            const newReceiverBalance = (BigInt(receiverConfig.balance) + BigInt(amountWei)).toString();

            const senderPayload = JSON.stringify({ 
                token_id: tokenData.id, 
                balance: newSenderBalance, 
                salt: senderConfig.salt, 
                nonce: senderConfig.nonce + 1 
            });
            const encSender = await WalletService.encryptDataForAddress(senderPayload, senderConfig.publicKey);

            let newReceiverSalt = receiverConfig.salt.toString(); 

            const receiverPayload = JSON.stringify({ 
                token_id: tokenData.id, 
                balance: newReceiverBalance, 
                salt: newReceiverSalt, 
                nonce: receiverConfig.nonce + 1 
            });

            const encReceiver = await WalletService.encryptDataForAddress(receiverPayload, receiverConfig.publicKey);
            
            const { privateKey, address } = await WalletService.getOrCreateWallet();
            const wallet = new ethers.Wallet(privateKey);
            const signed_message = `ZK_TRADE:${Date.now()}`;
            const signature = await wallet.signMessage(signed_message);

            console.log("[DEBUG] Submitting final trade to Gateway...");
            const submitResp = await fetch(`${GATEWAY_URL}/trade/`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${jwtToken}` },
                body: JSON.stringify({
                    data: {
                        s_id: senderConfig.accountId,
                        r_id: receiverConfig.accountId,
                        enc_sender: encSender,
                        enc_receiver: encReceiver,
                        proof: zkpRes.proof,
                        publicSignals: zkpRes.publicSignals
                    },
                    signed_message: signed_message,
                    signature: signature,
                    wallet_address: address
                })
            });

            const submitData = await submitResp.json();

            if (!submitResp.ok) {
                throw new Error(submitData.message || "Blockchain validation failed.");
            }

            // === CELERY ASYNC POLLING LOGIC ===
            if (submitData.status === 'processing') {
                console.log(`[DEBUG] Celery Task Queued. Pending ID: ${submitData.pending_id}. Polling server...`);
                setTradeStatusText('Mining on blockchain (can take up to 2 min)...');

                const pollStart = Date.now();
                const POLL_TIMEOUT_MS = 120000; // 2 minutes

                while (true) {
                    if (Date.now() - pollStart > POLL_TIMEOUT_MS) {
                        throw new Error("Transaction timed out waiting for blockchain confirmation (>2 min). Please check status manually.");
                    }
                    await sleep(3000);
                    
                    let checkData = null;
                    try {
                        const checkResp = await fetch(`${GATEWAY_URL}/check-tx-status/${submitData.pending_id}`);
                        if (checkResp.ok) {
                            checkData = await checkResp.json();
                        }
                    } catch (networkErr) {
                        console.warn("[DEBUG] Polling network error (retrying):", networkErr.message);
                    }

                    if (checkData?.status === 'success') {
                        console.log(`[DEBUG] Celery Task Complete! TX: ${checkData.tx_hash}`);
                        return checkData;
                    } else if (checkData?.status === 'failed') {
                        throw new Error(checkData.error || "Transaction failed on blockchain.");
                    }
                    // 'processing' or null (network blip) → keep polling
                }
            }
            
            console.log("[DEBUG] Single ZKP transfer complete (Synchronous fallback)!");
            return submitData;

        } catch (networkError) {
            console.error(`[NETWORK ERROR IN executeSingleZkpTransfer]:`, networkError.message);
            throw networkError;
        }
    };

    const executeTrade = async () => {
        if (isTrading) return;

        const cleanTop = (topAmount || "0").replace(',', '.');
        const cleanBottom = (bottomAmount || "0").replace(',', '.');

        if (parseFloat(cleanTop) <= 0 || parseFloat(cleanBottom) <= 0) {
            Alert.alert("Error", "Invalid amount");
            return;
        }

        const GATEWAY_URL = process.env.EXPO_PUBLIC_GATEWAY_URL;
        const rawPoolKey = process.env.EXPO_PUBLIC_POOL_PUBLIC_KEY;
        const poolPublicKey = rawPoolKey.startsWith("0x") ? rawPoolKey : "0x" + rawPoolKey;
        const myPublicKey = user.public_key || user.publicKey;
        
        const usdWei = ethers.utils.parseUnits(cleanTop, 18).toString();
        const cryptoWei = ethers.utils.parseUnits(cleanBottom, 18).toString();

        const amountWeiToSend = isUsdToCoin ? usdWei : cryptoWei;
        const senderBalance = isUsdToCoin ? usdAsset?.raw_balance : targetCrypto?.raw_balance;

        if (BigInt(senderBalance || 0) < BigInt(amountWeiToSend)) {
            Alert.alert("Error", "Insufficient balance for this trade!");
            return;
        }

        setIsTrading(true);

        try {
            const jwtToken = await SecureStore.getItemAsync('jwt_token');
            const myUsdProfile = {
                accountId: usdAsset?.account_id || 0,
                balance: usdAsset?.raw_balance || "0",
                salt: usdAsset?.salt || "0",
                nonce: usdAsset?.nonce || 0,
                publicKey: myPublicKey
            };

            const myCryptoProfile = {
                accountId: targetCrypto?.account_id || 0,
                balance: targetCrypto?.raw_balance || "0",
                salt: targetCrypto?.salt || "0",
                nonce: targetCrypto?.nonce || 0,
                publicKey: myPublicKey
            };

            if (isUsdToCoin) {
                // ================= BUY (USD -> CRYPTO) =================
                setTradeStatusText('Preparing USD transaction...');
                
                const usdPoolResp = await fetch(`${GATEWAY_URL}/pool-status/?token_id=0`, {
                    headers: { 'Authorization': `Bearer ${jwtToken}` }
                });
                if (!usdPoolResp.ok) throw new Error("USD Liquidity Pool is missing or offline!");
                const usdPoolData = await usdPoolResp.json();
                const decUsdPool = await WalletService.decryptPoolState(usdPoolData.encrypted_state);

                const poolUsdProfile = {
                    accountId: usdPoolData.pool_account_id,
                    balance: decUsdPool.balance,
                    salt: decUsdPool.salt,
                    nonce: decUsdPool.nonce,
                    publicKey: poolPublicKey
                };

                await executeSingleZkpTransfer({ id: 0 }, myUsdProfile, poolUsdProfile, usdWei); 

                setTradeStatusText('Verifying state sync...');
                await waitForPoolSync(0, usdPoolData.encrypted_state);

                setTradeStatusText(`Preparing ${coin.symbol.toUpperCase()} transfer...`);
                
                const cryptoPoolResp = await fetch(`${GATEWAY_URL}/pool-status/?token_id=${coin.token_id}`, {
                    headers: { 'Authorization': `Bearer ${jwtToken}` }
                });
                if (!cryptoPoolResp.ok) throw new Error(`${coin.symbol.toUpperCase()} Liquidity Pool is missing or offline!`);
                const cryptoPoolData = await cryptoPoolResp.json();
                const decCryptoPool = await WalletService.decryptPoolState(cryptoPoolData.encrypted_state);

                const poolCryptoProfile = {
                    accountId: cryptoPoolData.pool_account_id,
                    balance: decCryptoPool.balance,
                    salt: decCryptoPool.salt,
                    nonce: decCryptoPool.nonce,
                    publicKey: poolPublicKey
                };
                
                const receiverId = myCryptoProfile.accountId !== 0 
                    ? myCryptoProfile.accountId 
                    : cryptoPoolData.first_empty_id;
                    
                const receiverSalt = myCryptoProfile.accountId !== 0 
                    ? myCryptoProfile.salt 
                    : cryptoPoolData.first_empty_salt;

                const myTargetCryptoProfile = { 
                    ...myCryptoProfile, 
                    accountId: receiverId,
                    salt: receiverSalt,
                    nonce: myCryptoProfile.accountId === 0 ? 0 : myCryptoProfile.nonce 
                };

                await executeSingleZkpTransfer({ id: coin.token_id }, poolCryptoProfile, myTargetCryptoProfile, cryptoWei); 

            } else {
                // ================= SELL (CRYPTO -> USD) =================
                if (myCryptoProfile.accountId === 0 || BigInt(myCryptoProfile.balance) === 0n) {
                    throw new Error(`Could not find your ${coin.symbol.toUpperCase()} slot to sell from.`);
                }

                setTradeStatusText(`Preparing ${coin.symbol.toUpperCase()} transfer...`);
                
                const cryptoPoolResp = await fetch(`${GATEWAY_URL}/pool-status/?token_id=${coin.token_id}`, {
                    headers: { 'Authorization': `Bearer ${jwtToken}` }
                });
                if (!cryptoPoolResp.ok) throw new Error(`${coin.symbol.toUpperCase()} Liquidity Pool is missing or offline!`);
                const cryptoPoolData = await cryptoPoolResp.json();
                const decCryptoPool = await WalletService.decryptPoolState(cryptoPoolData.encrypted_state);

                const poolCryptoProfile = {
                    accountId: cryptoPoolData.pool_account_id,
                    balance: decCryptoPool.balance,
                    salt: decCryptoPool.salt,
                    nonce: decCryptoPool.nonce,
                    publicKey: poolPublicKey
                };
                
                await executeSingleZkpTransfer({ id: coin.token_id }, myCryptoProfile, poolCryptoProfile, cryptoWei); 

                setTradeStatusText('Verifying state sync...');
                await waitForPoolSync(coin.token_id, cryptoPoolData.encrypted_state);

                setTradeStatusText('Preparing USD transfer...');
                
                const usdPoolResp = await fetch(`${GATEWAY_URL}/pool-status/?token_id=0`, {
                    headers: { 'Authorization': `Bearer ${jwtToken}` }
                });
                if (!usdPoolResp.ok) throw new Error("USD Liquidity Pool is missing or offline!");
                const usdPoolData = await usdPoolResp.json();
                const decUsdPool = await WalletService.decryptPoolState(usdPoolData.encrypted_state);

                const poolUsdProfile = {
                    accountId: usdPoolData.pool_account_id,
                    balance: decUsdPool.balance,
                    salt: decUsdPool.salt,
                    nonce: decUsdPool.nonce,
                    publicKey: poolPublicKey
                };

                const receiverUsdId = myUsdProfile.accountId !== 0 
                    ? myUsdProfile.accountId 
                    : usdPoolData.first_empty_id;
                
                const receiverUsdSalt = myUsdProfile.accountId !== 0 
                    ? myUsdProfile.salt 
                    : usdPoolData.first_empty_salt;

                if (!receiverUsdId) {
                     throw new Error("There are no free slots on the server.");
                }

                const myTargetUsdProfile = { 
                    ...myUsdProfile, 
                    accountId: receiverUsdId,
                    salt: receiverUsdSalt,
                    nonce: myUsdProfile.accountId === 0 ? 0 : myUsdProfile.nonce
                };

                await executeSingleZkpTransfer({ id: 0 }, poolUsdProfile, myTargetUsdProfile, usdWei); 
            }

            const newTx = {
                id: Date.now(),
                title: isUsdToCoin ? `Bought ${coin.symbol.toUpperCase()}` : `Sold ${coin.symbol.toUpperCase()}`,
                amount: isUsdToCoin ? `+${bottomAmount} ${coin.symbol.toUpperCase()}` : `-${bottomAmount} ${coin.symbol.toUpperCase()}`,
                date: new Date().toLocaleDateString(),
                type: isUsdToCoin ? 'bought' : 'sold'
            };

            const existing = await AsyncStorage.getItem('session_txs');
            const txs = existing ? JSON.parse(existing) : [];
            await AsyncStorage.setItem('session_txs', JSON.stringify([newTx, ...txs]));

            Alert.alert("Success", "Atomic ZKP Swap completed successfully!");
            await AsyncStorage.removeItem('@last_sync_time');
            DeviceEventEmitter.emit('REFRESH_BALANCES', true);
            if(refreshBalances) refreshBalances(true);

        } catch (error) {
            console.error("\n--- MAIN TRADE CATCH BLOCK ---");
            console.error("Trade Error Message:", error.message);
            Alert.alert("Swap Failed", error.message);
        } finally {
            setIsTrading(false);
            setTradeStatusText('');
        }
    };

    return { isTrading, tradeStatusText, executeTrade };
};