import { useState } from 'react';
import { Alert, DeviceEventEmitter } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { ethers } from 'ethers';
import { WalletService } from '../../components/WalletService';

export const useCryptoTradeManager = (user, usdAsset, targetCrypto, coin, topAmount, bottomAmount, isUsdToCoin, refreshBalances) => {
    const [isTrading, setIsTrading] = useState(false);
    const [tradeStatusText, setTradeStatusText] = useState('');

    const executeSingleZkpTransfer = async (tokenData, senderConfig, receiverConfig, amountWei) => {
        const jwtToken = await SecureStore.getItemAsync('jwt_token');
        const GATEWAY_URL = process.env.EXPO_PUBLIC_GATEWAY_URL;
        const FASTAPI_URL = `${process.env.EXPO_PUBLIC_FASTAPI_ZKP_URL}/generate-proof`;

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

        if (!proofResp.ok) throw new Error("Failed to fetch Merkle proofs.");
        const treeData = await proofResp.json();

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
        if (zkpRes.status !== "success") throw new Error("ZKP Generation Failed.");

        const newSenderBalance = (BigInt(senderConfig.balance) - BigInt(amountWei)).toString();
        const newReceiverBalance = (BigInt(receiverConfig.balance) + BigInt(amountWei)).toString();

        const senderPayload = JSON.stringify({ balance: newSenderBalance, salt: senderConfig.salt, nonce: senderConfig.nonce + 1 });
        const encSender = await WalletService.encryptDataForAddress(senderPayload, senderConfig.publicKey);

        const receiverPayload = JSON.stringify({ balance: newReceiverBalance, salt: receiverConfig.salt, nonce: receiverConfig.nonce + 1 });
        const encReceiver = await WalletService.encryptDataForAddress(receiverPayload, receiverConfig.publicKey);

        const submitResp = await fetch(`${GATEWAY_URL}/trade/`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${jwtToken}` },
            body: JSON.stringify({
                s_id: senderConfig.accountId,
                r_id: receiverConfig.accountId,
                new_s_comm: zkpRes.new_s_comm,
                new_r_comm: zkpRes.new_r_comm,
                enc_sender: encSender,
                enc_receiver: encReceiver,
                proof: zkpRes.proof,
                publicSignals: zkpRes.publicSignals
            })
        });

        if (!submitResp.ok) {
            const errorData = await submitResp.json();
            throw new Error(errorData.detail || "Blockchain validation failed.");
        }
        return await submitResp.json();
    };

    const executeTrade = async () => {
        if (isTrading) return;

        const cleanTop = (topAmount || "0").replace(',', '.');
        const cleanBottom = (bottomAmount || "0").replace(',', '.');

        if (parseFloat(cleanTop) <= 0) {
            Alert.alert("Error", "Invalid amount");
            return;
        }

        setIsTrading(true);
        setTradeStatusText('Fetching Merkle States...');

        try {
            const GATEWAY_URL = process.env.EXPO_PUBLIC_GATEWAY_URL;

            const usdPoolResp = await fetch(`${GATEWAY_URL}/pool-status/?token_id=0`);
            const usdPoolData = await usdPoolResp.json();
            const decUsdPool = await WalletService.decryptPoolState(usdPoolData.encrypted_state);

            const cryptoPoolResp = await fetch(`${GATEWAY_URL}/pool-status/?token_id=${coin.token_id}`);
            const cryptoPoolData = await cryptoPoolResp.json();
            const decCryptoPool = await WalletService.decryptPoolState(cryptoPoolData.encrypted_state);

            const rawPoolKey = process.env.EXPO_PUBLIC_POOL_PUBLIC_KEY;
            const poolPublicKey = rawPoolKey.startsWith("0x") ? rawPoolKey : "0x" + rawPoolKey;

            const usdAmountWei = ethers.utils.parseUnits(cleanTop, 18).toString();
            const cryptoAmountWei = ethers.utils.parseUnits(cleanBottom, 18).toString();

            const myUsdProfile = {
                accountId: parseInt(user.id) * 32 + 0,
                balance: usdAsset?.raw_balance || "0",
                salt: usdAsset?.salt || "0",
                nonce: usdAsset?.nonce || 0,
                publicKey: user.public_key
            };

            const poolUsdProfile = {
                accountId: usdPoolData.pool_account_id,
                balance: decUsdPool.balance,
                salt: decUsdPool.salt,
                nonce: decUsdPool.nonce,
                publicKey: poolPublicKey
            };

            const myCryptoProfile = {
                accountId: parseInt(user.id) * 32 + coin.token_id,
                balance: targetCrypto?.raw_balance || "0",
                salt: targetCrypto?.salt || "0",
                nonce: targetCrypto?.nonce || 0,
                publicKey: user.public_key
            };

            const poolCryptoProfile = {
                accountId: cryptoPoolData.pool_account_id,
                balance: decCryptoPool.balance,
                salt: decCryptoPool.salt,
                nonce: decCryptoPool.nonce,
                publicKey: poolPublicKey
            };

            if (isUsdToCoin) {
                setTradeStatusText('Securing USD on ZK-Rollup (1/2)');
                await executeSingleZkpTransfer({ id: 0 }, myUsdProfile, poolUsdProfile, usdAmountWei);

                setTradeStatusText(`Securing ${coin.symbol.toUpperCase()} on ZK-Rollup (2/2)`);
                await executeSingleZkpTransfer({ id: coin.token_id }, poolCryptoProfile, myCryptoProfile, cryptoAmountWei);
            } else {
                setTradeStatusText(`Securing ${coin.symbol.toUpperCase()} on ZK-Rollup (1/2)`);
                await executeSingleZkpTransfer({ id: coin.token_id }, myCryptoProfile, poolCryptoProfile, cryptoAmountWei);

                setTradeStatusText('Securing USD on ZK-Rollup (2/2)');
                await executeSingleZkpTransfer({ id: 0 }, poolUsdProfile, myUsdProfile, usdAmountWei);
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

            Alert.alert("Success", `Atomic ZKP Swap completed successfully!`);
            DeviceEventEmitter.emit('REFRESH_BALANCES');
            refreshBalances(true);

        } catch (error) {
            Alert.alert("Swap Failed", error.message);
        } finally {
            setIsTrading(false);
            setTradeStatusText('');
        }
    };

    return { isTrading, tradeStatusText, executeTrade };
};