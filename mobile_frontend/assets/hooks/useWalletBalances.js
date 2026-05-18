import { useState, useEffect, useCallback } from 'react';
import { DeviceEventEmitter } from 'react-native';
import { WalletService } from '../../components/WalletService'; 
import { ethers } from 'ethers';
import AsyncStorage from '@react-native-async-storage/async-storage'; 
import * as SecureStore from 'expo-secure-store';

export const useWalletBalances = (user) => {
    const [usdAsset, setUsdAsset] = useState(null);
    const [allAssets, setAllAssets] = useState([]);
    const [totalUsdValue, setTotalUsdValue] = useState(0);
    const [isLoading, setIsLoading] = useState(true);

    const loadFromCache = async () => {
        try {
            const cachedData = await AsyncStorage.getItem('@wallet_ui_cache');
            if (cachedData) {
                const { cachedUsd, cachedAll, cachedTotal } = JSON.parse(cachedData);
                console.log("[Cache] Loaded UI from cache. Total USD:", cachedTotal);
                setUsdAsset(cachedUsd);
                setAllAssets(cachedAll);
                setTotalUsdValue(cachedTotal);
                setIsLoading(false); 
            } else {
                console.log("[Cache] No UI cache found.");
            }
        } catch (e) {
            console.log("[Cache] Error loading cache:", e.message);
        }
    };

    const refreshBalances = useCallback(async (showLoading = false) => {
        if (showLoading && allAssets.length === 0) setIsLoading(true);
        
        try {
            console.log("\n--- [Balances] ----> START SYNC PROCESS <----");
            const startTime = Date.now();

            const lastFetchStr = await AsyncStorage.getItem('@last_sync_time');
            const lastFetchTime = lastFetchStr ? parseInt(lastFetchStr, 10) : 0;
            const now = Date.now();
            
            if (now - lastFetchTime < 90000 && !showLoading) {
                console.log("[Balances] Skipping network sync, last fetch was less than 90s ago.");
                setIsLoading(false);
                return; 
            }

            const rawCache = await AsyncStorage.getItem('@smart_hash_map');
            let oldSmartCache = rawCache ? JSON.parse(rawCache) : {};

            const GATEWAY_URL = process.env.EXPO_PUBLIC_GATEWAY_URL;
            
            const token = await SecureStore.getItemAsync('jwt_token');

            console.log("[Balances] Fetching token prices and account states...");
            const [priceResp, syncResp] = await Promise.all([
                fetch(`${GATEWAY_URL}/public-tokens/`),
                fetch(`${GATEWAY_URL}/sync-accounts/?last_id=-1`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                })
            ]);

            const priceData = await priceResp.json();
            const syncData = await syncResp.json();
            const tokenPrices = priceData.tokens || [];

            const priceMap = tokenPrices.reduce((acc, token) => {
                acc[token.token_id] = token;
                return acc;
            }, {});

            if (syncData.status === "success") {
                let currentSmartCache = {};
                const updates = syncData.updates || [];
                console.log(`[Balances] Received ${updates.length} slots from Gateway.`);

                updates.forEach(upd => {
                    const accIdStr = upd.account_id.toString();
                    if (oldSmartCache[accIdStr] && oldSmartCache[accIdStr].encrypted_state === upd.encrypted_state) {
                        currentSmartCache[accIdStr] = oldSmartCache[accIdStr];
                    } else {
                        currentSmartCache[accIdStr] = {
                            encrypted_state: upd.encrypted_state,
                            decrypted_data: null,
                            parsed_balance: null
                        };
                    }
                });

                let assetsFound = [];
                let runningTotal = 0;
                let processedCount = 0;

                const allKeys = Object.keys(currentSmartCache);
                let results = [];
                
                const BATCH_SIZE = 15; 

                if (allKeys.length > 0) {
                    DeviceEventEmitter.emit('DECRYPT_START');
                }

                console.log(`[Balances] Processing ${allKeys.length} tasks in batches of ${BATCH_SIZE}...`);

                for (let i = 0; i < allKeys.length; i += BATCH_SIZE) {
                    const batchKeys = allKeys.slice(i, i + BATCH_SIZE);

                    const batchPromises = batchKeys.map(async (accId) => {
                        const slot = currentSmartCache[accId];
                        
                        if (slot.decrypted_data === "NOT_MINE") return null;

                        try {
                            let decryptedObj = slot.decrypted_data;
                            let balanceEth = slot.parsed_balance;
                            
                            if (!decryptedObj) {
                                const rawDecrypted = await WalletService.decryptL1Data(slot.encrypted_state);
                                decryptedObj = JSON.parse(rawDecrypted);
                                currentSmartCache[accId].decrypted_data = decryptedObj;
                            }

                            if (decryptedObj && (balanceEth === undefined || balanceEth === null)) {
                                balanceEth = parseFloat(ethers.utils.formatUnits(decryptedObj.balance, 18));
                                currentSmartCache[accId].parsed_balance = balanceEth;
                            }

                            if (decryptedObj && balanceEth > 0) {
                                const numericAccId = parseInt(accId, 10);
                                const tokenId = numericAccId < 32 ? numericAccId : (numericAccId % 32);
                                
                                const tokenMeta = priceMap[tokenId];
                                const price = tokenMeta ? tokenMeta.current_price : (tokenId === 0 ? 1 : 0);

                                return {
                                    ...decryptedObj,
                                    account_id: numericAccId,
                                    token_id: tokenId,
                                    symbol: tokenMeta ? tokenMeta.ticker : (tokenId === 0 ? "USD" : "???"),
                                    balance: balanceEth,
                                    raw_balance: decryptedObj.balance,
                                    usd_value: balanceEth * price,
                                    color: tokenMeta ? tokenMeta.color : "#C8E62E"
                                };
                            }
                        } catch (e) {
                            currentSmartCache[accId].decrypted_data = "NOT_MINE";
                        }
                        
                        return null;
                    });

                    const batchResults = await Promise.all(batchPromises);
                    
                    results.push(...batchResults);

                    processedCount += batchKeys.length;
                    const currentProgress = Math.round((processedCount / allKeys.length) * 100);
                    DeviceEventEmitter.emit('DECRYPT_PROGRESS', currentProgress);
                    await new Promise(resolve => setTimeout(resolve, 5)); 
                }

                if (allKeys.length > 0) {
                    DeviceEventEmitter.emit('DECRYPT_END');
                }

                assetsFound = results.filter(a => a !== null);
                runningTotal = assetsFound.reduce((sum, a) => sum + a.usd_value, 0);
                
                let usdAssetFound = null;
                assetsFound.forEach(a => {
                    if (a.token_id === 0) {
                        if (!usdAssetFound || a.balance > usdAssetFound.balance) usdAssetFound = a;
                    }
                });

                assetsFound.sort((a, b) => b.usd_value - a.usd_value);

                setAllAssets(assetsFound);
                setTotalUsdValue(runningTotal);
                setUsdAsset(usdAssetFound);

                const endTime = Date.now();
                console.log(`[Balances] Finished! Process took ${endTime - startTime}ms.`);
                console.log(`[Balances] Summary: ${assetsFound.length} assets | Total: $${runningTotal.toFixed(2)} USD`);

                AsyncStorage.multiSet([
                    ['@smart_hash_map', JSON.stringify(currentSmartCache)],
                    ['@last_sync_time', now.toString()],
                    ['@wallet_ui_cache', JSON.stringify({ 
                        cachedUsd: usdAssetFound,
                        cachedAll: assetsFound,
                        cachedTotal: runningTotal
                    })]
                ]).catch(err => console.log("[Balances] Cache save failed:", err.message));
            }
        } catch (error) {
            console.error("[Balances] SYNC ERROR:", error.message);
        } finally {
            setIsLoading(false);
        }
    }, [user, allAssets.length]);

    useEffect(() => {
        loadFromCache().then(() => refreshBalances(false));
        const sub = DeviceEventEmitter.addListener('REFRESH_BALANCES', (force = false) => {
            refreshBalances(force);
        });
        return () => sub.remove();
    }, [refreshBalances]);

    return { usdAsset, allAssets, totalUsdValue, isLoading, refreshBalances };
};