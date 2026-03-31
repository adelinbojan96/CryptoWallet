import { useState, useEffect } from 'react';
import * as SecureStore from 'expo-secure-store';

export async function updateCostBasisCache(action, tokenId, amountCrypto, fiatValue, currentBalance) {
    try {
        const key = `cost_basis_token_${tokenId}`;
        const stored = await SecureStore.getItemAsync(key);
        let currentCost = stored ? parseFloat(stored) : 0;

        if (action === 'BUY' || action === 'RECEIVE') {
            currentCost += fiatValue;
        } else if (action === 'SELL' || action === 'SEND') {
            if (currentBalance > 0) {
                const ratio = amountCrypto / currentBalance;
                const transferredCost = currentCost * ratio;
                currentCost -= transferredCost;
            } else {
                currentCost = 0;
            }
        }

        currentCost = Math.max(0, currentCost);
        await SecureStore.setItemAsync(key, currentCost.toString());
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
                        investedAmount = parseFloat(stored);
                    } else if (asset.balance_crypto > 0) {
                        investedAmount = currentValue;
                        await SecureStore.setItemAsync(`cost_basis_token_${asset.token_id}`, investedAmount.toString());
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