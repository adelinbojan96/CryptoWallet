import { useState, useEffect } from 'react';
import * as SecureStore from 'expo-secure-store';

export async function updateCostBasisCache(action, tokenId, amountCrypto, fiatValue) {
    try {
        const key = `cost_basis_token_${tokenId}`;
        const stored = await SecureStore.getItemAsync(key);
        
        let cachedAmount = 0;
        let cachedPrice = 0;

        if (stored) {
            try {
                const parsed = JSON.parse(stored);
                if (Array.isArray(parsed)) {
                    [cachedAmount, cachedPrice] = parsed;
                } else if (!isNaN(parseFloat(stored))) {
                    const oldTotal = parseFloat(stored);
                    cachedPrice = oldTotal > 0 && amountCrypto > 0 ? oldTotal / amountCrypto : 0;
                    cachedAmount = amountCrypto;
                }
            } catch (e) {
                console.log(e);
            }
        }

        if (action === 'BUY' || action === 'RECEIVE') {
            const totalExistingValue = cachedAmount * cachedPrice;
            const newAmount = cachedAmount + amountCrypto;
            const newPrice = newAmount > 0 ? (totalExistingValue + fiatValue) / newAmount : cachedPrice;
            
            await SecureStore.setItemAsync(key, JSON.stringify([newAmount, newPrice]));
        } else if (action === 'SELL' || action === 'SEND') {
            const newAmount = Math.max(0, cachedAmount - amountCrypto);
            
            await SecureStore.setItemAsync(key, JSON.stringify([newAmount, cachedPrice]));
        }
    } catch (error) {
        console.log(error);
    }
}

export function usePortfolioStats(decryptedAssets, livePricesMap) {
    const [stats, setStats] = useState(null);

    useEffect(() => {
        let isMounted = true;

        const calculateStats = async () => {
            if (!decryptedAssets || Object.keys(livePricesMap).length === 0) return;

            let totalCurrentValueUsd = 0;
            let totalInvestedUsd = 0;
            const enrichedAssets = [];

            for (const asset of decryptedAssets) {
                if (asset.token_id === 0) continue;

                const liveCoin = Object.values(livePricesMap).find(
                    c => c.symbol?.toLowerCase() === asset.ticker?.toLowerCase()
                );
                const currentPrice = liveCoin ? liveCoin.current_price : 0;
                const currentValue = asset.balance_crypto * currentPrice;
                
                totalCurrentValueUsd += currentValue;

                let investedAmount = 0;
                try {
                    const stored = await SecureStore.getItemAsync(`cost_basis_token_${asset.token_id}`);

                    if (stored) {
                        try {
                            const parsed = JSON.parse(stored);
                            let impliedPrice = 0;

                            if (Array.isArray(parsed)) {
                                impliedPrice = parsed[1];
                            } else if (!isNaN(parseFloat(stored))) {
                                const oldTotal = parseFloat(stored);
                                impliedPrice = asset.balance_crypto > 0 ? oldTotal / asset.balance_crypto : currentPrice;
                            }

                            if (!impliedPrice || impliedPrice <= 0 || isNaN(impliedPrice)) {
                                impliedPrice = currentPrice;
                            }

                            investedAmount = asset.balance_crypto * impliedPrice;

                            if (!Array.isArray(parsed) || parsed[1] !== impliedPrice) {
                                await SecureStore.setItemAsync(
                                    `cost_basis_token_${asset.token_id}`, 
                                    JSON.stringify([asset.balance_crypto, impliedPrice])
                                );
                            }
                        } catch (e) {
                            investedAmount = asset.balance_crypto * currentPrice;
                            await SecureStore.setItemAsync(
                                `cost_basis_token_${asset.token_id}`, 
                                JSON.stringify([asset.balance_crypto, currentPrice])
                            );
                        }
                    } else if (asset.balance_crypto > 0) {
                        investedAmount = asset.balance_crypto * currentPrice;
                        await SecureStore.setItemAsync(
                            `cost_basis_token_${asset.token_id}`, 
                            JSON.stringify([asset.balance_crypto, currentPrice])
                        );
                    }
                } catch (e) {
                    console.log(e);
                }

                totalInvestedUsd += investedAmount;

                enrichedAssets.push({
                    ...asset,
                    current_value_usd: currentValue
                });
            }

            const profitUsd = totalCurrentValueUsd - totalInvestedUsd;
            let profitPercentage = 0;
            
            if (totalInvestedUsd > 0) {
                profitPercentage = (profitUsd / totalInvestedUsd) * 100;
            }

            const assetsWithRatios = enrichedAssets.map(a => ({
                ...a,
                fiat_value: a.current_value_usd,
                percentage: totalCurrentValueUsd > 0
                    ? (a.current_value_usd / totalCurrentValueUsd) * 100
                    : 0
            })).filter(a => a.percentage > 0);

            if (isMounted) {
                setStats({
                    total_crypto_usd: totalCurrentValueUsd,
                    profit_usd: profitUsd,
                    profit_percentage: profitPercentage,
                    assets: assetsWithRatios
                });
            }
        };

        calculateStats();

        return () => { isMounted = false; };
    }, [decryptedAssets, livePricesMap]);

    return stats;
}