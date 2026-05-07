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
        const startTime = Date.now();
        const timeout = 10000; 

        while (Date.now() - startTime < timeout) {
            try {
                const resp = await fetch(`${GATEWAY_URL}/pool-status/?token_id=${tokenId}`);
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
        const FASTAPI_URL = `${process.env.EXPO_PUBLIC_FASTAPI_ZKP_URL}/generate-proof`;

        // DEBUG: Check if variables are loaded properly
        console.log(`\n--- STARTING ZKP TRANSFER FOR TOKEN ID: ${tokenData.id} ---`);
        console.log(`[DEBUG] GATEWAY_URL: ${GATEWAY_URL}`);
        console.log(`[DEBUG] FASTAPI_URL: ${FASTAPI_URL}`);

        try {
            console.log("[DEBUG] Fetching Merkle proofs from Gateway...");
            const proofResp = await fetch(`${GATEWAY_URL}/trade/get-proofs/`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${jwtToken}` },
                body: JSON.stringify({
                    sender_account_id: senderConfig.accountId,
                    receiver_account_id: receiverConfig.accountId,
                    amount: amountWei,
                    token_id: tokenData.id,
                    sender_balance: senderConfig.balance,
                    sender_salt: senderConfig.salt,
                    sender_nonce: senderConfig.nonce
                })
            });

            if (!proofResp.ok) {
                const errText = await proofResp.text();
                console.error(`[ERROR] Proof fetch failed. Status: ${proofResp.status}, Text: ${errText}`);
                throw new Error("Failed to fetch Merkle proofs.");
            }
            const treeData = await proofResp.json();

            console.log("[DEBUG] Generating ZKP from FastAPI...");
            const zkpReq = await fetch(FASTAPI_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    oldRoot: treeData.oldRoot,
                    tokenId: tokenData.id.toString(),
                    amount: amountWei,
                    fee: "0",
                    senderBalance: senderConfig.balance.toString(),
                    receiverBalance: receiverConfig.balance.toString(),
                    senderNonce: senderConfig.nonce.toString(),
                    receiverNonce: receiverConfig.nonce.toString(),
                    senderSalt: senderConfig.salt.toString(),
                    receiverSalt: receiverConfig.salt.toString(),
                    senderPathElements: treeData.senderProof,
                    senderPathIndices: treeData.senderIndices,
                    receiverPathElements: treeData.receiverProof,
                    receiverPathIndices: treeData.receiverIndices
                })
            });

            const zkpRes = await zkpReq.json();
            if (zkpRes.status !== "success") {
                console.error("[ERROR] ZKP Generation Failed. Response:", zkpRes);
                throw new Error("ZKP Generation Failed.");
            }

            console.log("[DEBUG] Encrypting new states...");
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

            if (!submitResp.ok) {
                const errorData = await submitResp.json();
                console.error(`[ERROR] Trade validation failed on Gateway:`, errorData);
                throw new Error(errorData.message || "Blockchain validation failed.");
            }
            
            console.log("[DEBUG] Single ZKP transfer complete!");
            return await submitResp.json();

        } catch (networkError) {
            console.error(`[NETWORK ERROR IN executeSingleZkpTransfer]:`, networkError.message);
            throw networkError; // Throw it up so executeTrade can catch it
        }
    };

    const executeTrade = async () => {
        if (isTrading) return;

        const cleanTop = (topAmount || "0").replace(',', '.');
        const cleanBottom = (bottomAmount || "0").replace(',', '.');

        if (parseFloat(cleanTop) <= 0) {
            Alert.alert("Error", "Invalid amount");
            return;
        }

        if (!usdAsset?.account_id) {
            Alert.alert("Error", "USD Account not synchronized. Please load balances first.");
            return;
        }

        // --- NEW: Balance check before starting ---
        const senderBalance = isUsdToCoin ? usdAsset?.raw_balance : targetCrypto?.raw_balance;
        const amountWeiToSend = ethers.utils.parseUnits(cleanTop, 18).toString();

        if (BigInt(senderBalance || 0) < BigInt(amountWeiToSend)) {
            Alert.alert("Error", "Insufficient balance for this trade!");
            return;
        }

        setIsTrading(true);

        try {
            const GATEWAY_URL = process.env.EXPO_PUBLIC_GATEWAY_URL;
            const rawPoolKey = process.env.EXPO_PUBLIC_POOL_PUBLIC_KEY;
            const poolPublicKey = rawPoolKey.startsWith("0x") ? rawPoolKey : "0x" + rawPoolKey;
            const myPublicKey = user.public_key || user.publicKey;

            const cryptoAmountWei = ethers.utils.parseUnits(cleanBottom, 18).toString();

            const myUsdProfile = {
                accountId: usdAsset.account_id,
                balance: usdAsset.raw_balance,
                salt: usdAsset.salt,
                nonce: usdAsset.nonce,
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
                setTradeStatusText('Step 1/2: Sending USD to Liquidity Pool...');
                
                console.log(`[DEBUG] Fetching USD pool status: ${GATEWAY_URL}/pool-status/?token_id=0`);
                const usdPoolResp = await fetch(`${GATEWAY_URL}/pool-status/?token_id=0`);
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

                await executeSingleZkpTransfer({ id: 0 }, myUsdProfile, poolUsdProfile, amountWeiToSend);

                setTradeStatusText('Verifying blockchain sync (max 10s)...');
                await waitForPoolSync(0, usdPoolData.encrypted_state);

                setTradeStatusText(`Step 2/2: Receiving ${coin.symbol.toUpperCase()}...`);
                
                console.log(`[DEBUG] Fetching Crypto pool status: ${GATEWAY_URL}/pool-status/?token_id=${coin.token_id}`);
                const cryptoPoolResp = await fetch(`${GATEWAY_URL}/pool-status/?token_id=${coin.token_id}`);
                if (!cryptoPoolResp.ok) throw new Error(`${coin.symbol.toUpperCase()} Liquidity Pool is missing or offline!`);
                const cryptoPoolData = await cryptoPoolResp.json();
                const decCryptoPool = await WalletService.decryptPoolState(cryptoPoolData.encrypted_state);

                const receiverId = myCryptoProfile.accountId !== 0 
                    ? myCryptoProfile.accountId 
                    : cryptoPoolData.first_empty_id;

                const poolCryptoProfile = {
                    accountId: cryptoPoolData.pool_account_id,
                    balance: decCryptoPool.balance,
                    salt: decCryptoPool.salt,
                    nonce: decCryptoPool.nonce,
                    publicKey: poolPublicKey
                };
                
                const receiverSalt = myCryptoProfile.accountId !== 0 
                    ? myCryptoProfile.salt 
                    : cryptoPoolData.first_empty_salt;

                // --- NEW: Nonce fix for empty slots ---
                const myTargetCryptoProfile = { 
                    ...myCryptoProfile, 
                    accountId: receiverId,
                    salt: receiverSalt,
                    nonce: myCryptoProfile.accountId === 0 ? 0 : myCryptoProfile.nonce 
                };

                await executeSingleZkpTransfer({ id: coin.token_id }, poolCryptoProfile, myTargetCryptoProfile, cryptoAmountWei);

            } else {
                // ================= SELL (CRYPTO -> USD) =================
                if (myCryptoProfile.accountId === 0) {
                    throw new Error(`Could not find your ${coin.symbol.toUpperCase()} slot to sell from.`);
                }
                setTradeStatusText(`Step 1/2: Sending ${coin.symbol.toUpperCase()} to Pool...`);
                
                console.log(`[DEBUG] Fetching Crypto pool status: ${GATEWAY_URL}/pool-status/?token_id=${coin.token_id}`);
                const cryptoPoolResp = await fetch(`${GATEWAY_URL}/pool-status/?token_id=${coin.token_id}`);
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
                await executeSingleZkpTransfer({ id: coin.token_id }, myCryptoProfile, poolCryptoProfile, amountWeiToSend);

                setTradeStatusText('Verifying blockchain sync (max 10s)...');
                await waitForPoolSync(coin.token_id, cryptoPoolData.encrypted_state);

                setTradeStatusText('Step 2/2: Receiving USD from Pool...');
                
                console.log(`[DEBUG] Fetching USD pool status: ${GATEWAY_URL}/pool-status/?token_id=0`);
                const usdPoolResp = await fetch(`${GATEWAY_URL}/pool-status/?token_id=0`);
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

                // --- NEW: Nonce fix for empty slots ---
                const myTargetUsdProfile = { 
                    ...myUsdProfile, 
                    accountId: receiverUsdId,
                    salt: receiverUsdSalt,
                    nonce: myUsdProfile.accountId === 0 ? 0 : myUsdProfile.nonce
                };

                await executeSingleZkpTransfer({ id: 0 }, poolUsdProfile, myTargetUsdProfile, cryptoAmountWei);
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
            DeviceEventEmitter.emit('REFRESH_BALANCES');
            refreshBalances(true);

        } catch (error) {
            console.error("\n--- MAIN TRADE CATCH BLOCK ---");
            console.error("Trade Error Message:", error.message);
            // This is the important part: see if it crashed before even making the request!
            Alert.alert("Swap Failed", error.message);
        } finally {
            setIsTrading(false);
            setTradeStatusText('');
        }
    };

    return { isTrading, tradeStatusText, executeTrade };
};