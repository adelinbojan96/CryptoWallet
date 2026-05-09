import { useState, useEffect, useCallback } from 'react';
import { DeviceEventEmitter } from 'react-native';
import { WalletService } from '../../components/WalletService'; 
import { ethers } from 'ethers';
import AsyncStorage from '@react-native-async-storage/async-storage'; 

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
                setUsdAsset(cachedUsd);
                setAllAssets(cachedAll);
                setTotalUsdValue(cachedTotal);
                setIsLoading(false); 
            }
        } catch (e) {
            console.log("No cache found, waiting for network...");
        }
    };

    const refreshBalances = useCallback(async (showLoading = false) => {
        if (showLoading && allAssets.length === 0) setIsLoading(true);
        
        try {
            const lastFetchStr = await AsyncStorage.getItem('@last_sync_time');
            const lastFetchTime = lastFetchStr ? parseInt(lastFetchStr, 10) : 0;
            const now = Date.now();
            if (now - lastFetchTime < 60000 && !showLoading) {
                setIsLoading(false);
                return; 
            }

            const rawCache = await AsyncStorage.getItem('@smart_hash_map');
            let oldSmartCache = rawCache ? JSON.parse(rawCache) : {};

            const GATEWAY_URL = process.env.EXPO_PUBLIC_GATEWAY_URL;
            
            const [priceResp, syncResp] = await Promise.all([
                fetch(`${GATEWAY_URL}/public-tokens/`),
                fetch(`${GATEWAY_URL}/sync-accounts/?last_id=-1`)
            ]);

            const priceData = await priceResp.json();
            const syncData = await syncResp.json();
            const tokenPrices = priceData.tokens || [];

            if (syncData.status === "success") {
                let currentSmartCache = {};

                // comparing incoming list with old cache
                syncData.updates.forEach(upd => {
                    const accIdStr = upd.account_id.toString();
                    if (oldSmartCache[accIdStr] && oldSmartCache[accIdStr].encrypted_state === upd.encrypted_state) {
                        currentSmartCache[accIdStr] = oldSmartCache[accIdStr];
                    } else {
                        currentSmartCache[accIdStr] = {
                            encrypted_state: upd.encrypted_state,
                            decrypted_data: null 
                        };
                    }
                });

                let assetsFound = [];
                let runningTotal = 0;
                let usdAssetFound = null;

                console.log(`[Balances] Starting to process ${Object.keys(currentSmartCache).length} slots from cache...`);
                
                for (const accId in currentSmartCache) {
                    const slot = currentSmartCache[accId];
                    let decryptedObj = slot.decrypted_data;
                    if (decryptedObj === "NOT_MINE") continue;

                    try {
                        if (!decryptedObj) {
                            await new Promise(resolve => setTimeout(resolve, 1)); 
                            
                            console.log(`[Balances] Attempting to decrypt slot #${accId}...`);
                            const rawDecrypted = await WalletService.decryptL1Data(slot.encrypted_state);
                            console.log(`[Balances] Slot #${accId} Raw Decrypted:`, rawDecrypted);
                            decryptedObj = JSON.parse(rawDecrypted);

                            currentSmartCache[accId].decrypted_data = decryptedObj;
                            console.log(`[Balances] Successfully decrypted and saved slot #${accId}! Data:`, decryptedObj);
                        }

                        if (decryptedObj && parseFloat(decryptedObj.balance) > 0) { 
                            const numericAccId = parseInt(accId, 10);
                            const tokenId = numericAccId < 32 ? numericAccId : (numericAccId % 32);
                            
                            const tokenMeta = tokenPrices.find(t => t.token_id === tokenId);
                            const price = tokenMeta ? tokenMeta.current_price : (tokenId === 0 ? 1 : 0);
                            
                            const balanceEth = parseFloat(ethers.utils.formatUnits(decryptedObj.balance, 18));
                            const valueInUsd = balanceEth * price;

                            console.log(`[Balances] FOUND COIN! TokenID: ${tokenId}, Balance: ${balanceEth}, USD: $${valueInUsd}`);

                            const assetInfo = {
                                ...decryptedObj,
                                account_id: numericAccId,
                                token_id: tokenId,
                                symbol: tokenMeta ? tokenMeta.ticker : (tokenId === 0 ? "USD" : "???"),
                                balance: balanceEth,
                                raw_balance: decryptedObj.balance,
                                usd_value: valueInUsd,
                                color: tokenMeta ? tokenMeta.color : "#C8E62E"
                            };

                            assetsFound.push(assetInfo);
                            runningTotal += valueInUsd;

                            if (tokenId === 0) usdAssetFound = assetInfo;
                        } else if (decryptedObj) {
                            console.log(`[Balances] Slot #${accId} is ours, but balance is 0.`);
                        }
                    } catch (e) {
                        console.log(`[Balances] ❌ FAILED on slot #${accId}. Error: ${e.message}`);
                        currentSmartCache[accId].decrypted_data = "NOT_MINE";
                        continue;
                    }
                }
                
                console.log(`[Balances] Finished! Found ${assetsFound.length} valid assets. Total USD: $${runningTotal}`);

                assetsFound.sort((a, b) => b.usd_value - a.usd_value);

                setAllAssets(assetsFound);
                setTotalUsdValue(runningTotal);
                setUsdAsset(usdAssetFound);

                await Promise.all([
                    AsyncStorage.setItem('@smart_hash_map', JSON.stringify(currentSmartCache)), 
                    AsyncStorage.setItem('@last_sync_time', now.toString()), 
                    AsyncStorage.setItem('@wallet_ui_cache', JSON.stringify({ 
                        cachedUsd: usdAssetFound,
                        cachedAll: assetsFound,
                        cachedTotal: runningTotal
                    }))
                ]);
            }
        } catch (error) {
            console.error("[Balances] Eroare la sincronizare:", error);
        } finally {
            setIsLoading(false);
        }
    }, [user, allAssets.length]);

    useEffect(() => {
        loadFromCache().then(() => refreshBalances(false));
        
        const sub = DeviceEventEmitter.addListener('REFRESH_BALANCES', () => refreshBalances(false));
        return () => sub.remove();
    }, [refreshBalances]);

    return { usdAsset, allAssets, totalUsdValue, isLoading, refreshBalances };
};