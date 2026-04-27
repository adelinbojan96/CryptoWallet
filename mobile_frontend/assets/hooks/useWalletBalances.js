import { useState, useEffect, useCallback, useRef } from 'react';
import { DeviceEventEmitter } from 'react-native';
import { ethers } from 'ethers';
import { WalletService } from '../../components/WalletService';
import AsyncStorage from '@react-native-async-storage/async-storage';

export function useWalletBalances(user) {
    const [assets, setAssets] = useState([]);
    const [usdAsset, setUsdAsset] = useState(null);
    const [isLoading, setIsLoading] = useState(true);
    const isFetching = useRef(false);

    const loadOfflineCache = async () => {
        const id = user?.username || user?.id;
        if (!id) return;
        try {
            const cached = await AsyncStorage.getItem(`zk_offline_balances_${id}`);
            if (cached) {
                const parsed = JSON.parse(cached);
                if (parsed.assets) setAssets(parsed.assets);
                if (parsed.usdAsset) setUsdAsset(parsed.usdAsset);
                setIsLoading(false);
            }
        } catch (e) { console.error("Cache load error:", e); }
    };

    const fetchBalances = useCallback(async (isSilent = false) => {
        const id = user?.username || user?.id;
        if (!id || isFetching.current) {
            if (!isSilent) setIsLoading(false);
            return;
        }

        isFetching.current = true;
        try {
            if (!isSilent && assets.length === 0) setIsLoading(true);
            
            const formatUnits = ethers.utils ? ethers.utils.formatUnits : ethers.formatUnits;
            let foundUsd = null;
            const foundCrypto = [];

            // 1. Fetch token metadata from Gateway (Fixing the 404)
            let tokensMeta = [];
            try {
                const metaResp = await fetch(`${process.env.EXPO_PUBLIC_GATEWAY_URL}/public-tokens/`);
                if (metaResp.ok) {
                    const metaData = await metaResp.json();
                    tokensMeta = metaData.tokens || [];
                }
            } catch(e) {}

            // 2. Fetch ZK Sync State
            const syncResponse = await fetch(`${process.env.EXPO_PUBLIC_GATEWAY_URL}/sync-accounts/`);
            const { updates } = await syncResponse.json();

            for (let update of updates) {
                if (!update.encrypted_state || update.account_id < 32) continue;

                const hKey = `slot_hash_${update.account_id}`;
                const dKey = `slot_data_${update.account_id}`;

                try {
                    const savedHash = await AsyncStorage.getItem(hKey);
                    let decryptedStr = (savedHash === update.encrypted_state) 
                        ? await AsyncStorage.getItem(dKey)
                        : await WalletService.decryptL1Data(update.encrypted_state);

                    if (decryptedStr) {
                        if (savedHash !== update.encrypted_state) {
                            await AsyncStorage.setItem(hKey, update.encrypted_state);
                            await AsyncStorage.setItem(dKey, decryptedStr);
                        }

                        const state = JSON.parse(decryptedStr);
                        const rawBal = state.balance || "0";
                        const tid = state.token_id;

                        if (tid === 0) {
                            foundUsd = {
                                symbol: "USD", name: "US Dollar",
                                balance: parseFloat(parseFloat(formatUnits(rawBal, 18)).toFixed(2)),
                                raw_balance: rawBal, salt: state.salt || "0", nonce: state.nonce || 0,
                                usdRate: 1, color: "#22C55E", token_id: 0, account_id: update.account_id
                            };
                        } else {
                            const meta = tokensMeta.find(t => t.token_id === tid) || {};
                            foundCrypto.push({
                                symbol: meta.ticker || `TKN${tid}`, name: meta.name || `Token ${tid}`,
                                balance: parseFloat(parseFloat(formatUnits(rawBal, 18)).toFixed(6)),
                                raw_balance: rawBal, salt: state.salt || "0", nonce: state.nonce || 0,
                                usdRate: meta.current_price || 0, color: meta.color || "#627EEA",
                                token_id: tid, image: meta.image || null, account_id: update.account_id
                            });
                        }
                    }
                } catch (e) {} 
            }

            const finalUsd = foundUsd || { symbol: "USD", balance: 0, raw_balance: "0", usdRate: 1, color: "#22C55E", token_id: 0 };
            setUsdAsset(finalUsd);
            setAssets(foundCrypto);

            await AsyncStorage.setItem(`zk_offline_balances_${id}`, JSON.stringify({ usdAsset: finalUsd, assets: foundCrypto }));
        } finally {
            isFetching.current = false;
            setIsLoading(false);
        }
    }, [user]);

    useEffect(() => { loadOfflineCache().then(() => fetchBalances(true)); }, [fetchBalances]);

    useEffect(() => {
        const sub = DeviceEventEmitter.addListener('REFRESH_BALANCES', () => fetchBalances(true));
        return () => sub.remove();
    }, [fetchBalances]);

    return { assets, usdAsset, isLoading, refreshBalances: fetchBalances };
}