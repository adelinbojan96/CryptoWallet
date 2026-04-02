import { useState, useEffect, useCallback } from 'react';
import { DeviceEventEmitter } from 'react-native';
import { ethers } from 'ethers';
import { WalletCache } from '../../components/WalletCache';
import { WalletService } from '../../components/WalletService';

export function useWalletBalances(user) {
    const [assets, setAssets] = useState([]);
    const [usdAsset, setUsdAsset] = useState(null);
    const [isLoading, setIsLoading] = useState(true);

    const fetchBalances = useCallback(async (isSilent = false) => {
        if (!user?.id) {
            if (!isSilent) setIsLoading(false);
            return;
        }
        try {
            if (!isSilent) setIsLoading(true);
            const formatUnits = ethers.utils ? ethers.utils.formatUnits : ethers.formatUnits;
            const fetchedAssets = [];
            let currentUsd = null;
            const fetchHeaders = { 'Cache-Control': 'no-cache', 'Pragma': 'no-cache' };

            // usd
            const usdResp = await fetch(`${process.env.EXPO_PUBLIC_GATEWAY_URL}/wallet/balance/${user.id}/`, { headers: fetchHeaders });
            if (usdResp.ok) {
                const usdData = await usdResp.json();
                if (usdData.encrypted_usd_state) {
                    const decryptedUsdStr = await WalletCache.getOrDecrypt(`usd_balance_${user.id}`, usdData.encrypted_usd_state, WalletService.decryptL1Data);
                    const decryptedUsd = typeof decryptedUsdStr === 'string' ? JSON.parse(decryptedUsdStr) : decryptedUsdStr;
                    const rawBal = decryptedUsd.balance || "0";

                    currentUsd = {
                        symbol: "USD",
                        name: "US Dollar",
                        balance: parseFloat(parseFloat(formatUnits(rawBal, 18)).toFixed(2)),
                        raw_balance: rawBal,
                        salt: decryptedUsd.salt || "0",
                        nonce: decryptedUsd.nonce || 0,
                        cost_basis: decryptedUsd.cost_basis || "0",
                        usdRate: 1,
                        color: "#22C55E",
                        token_id: 0,
                        image: null
                    };
                    fetchedAssets.push(currentUsd);
                }
            }

            // crpyto coins
            const currenciesResp = await fetch(`${process.env.EXPO_PUBLIC_GATEWAY_URL}/currencies/${user.id}/`, { headers: fetchHeaders });
            if (currenciesResp.ok) {
                const currenciesData = await currenciesResp.json();
                if (currenciesData.assets) {
                    for (const asset of currenciesData.assets) {
                        if (asset.encrypted_state) {
                            const decryptedCryptoStr = await WalletCache.getOrDecrypt(`token_${asset.token_id}_${user.id}`, asset.encrypted_state, WalletService.decryptL1Data);
                            const decryptedCrypto = typeof decryptedCryptoStr === 'string' ? JSON.parse(decryptedCryptoStr) : decryptedCryptoStr;
                            const rawBal = decryptedCrypto.balance || "0";
                            const parsedCBal = parseFloat(parseFloat(formatUnits(rawBal, 18)).toFixed(6));

                            fetchedAssets.push({
                                symbol: asset.ticker,
                                name: asset.name,
                                balance: parsedCBal,
                                raw_balance: rawBal,
                                salt: decryptedCrypto.salt || "0",
                                nonce: decryptedCrypto.nonce || 0,
                                cost_basis: decryptedCrypto.cost_basis || "0",
                                usdRate: asset.current_price || 0,
                                color: asset.color,
                                token_id: asset.token_id,
                                image: asset.image
                            });
                        }
                    }
                }
            }
            setUsdAsset(currentUsd);
            setAssets(fetchedAssets);
        } catch (error) {
            console.error("Error fetching balances", error);
        } finally {
            if (!isSilent) setIsLoading(false);
        }
    }, [user]);

    useEffect(() => {
        fetchBalances();
    }, [fetchBalances]);

    useEffect(() => {
        const sub = DeviceEventEmitter.addListener('REFRESH_BALANCES', () => {
            fetchBalances(true);
        });
        return () => sub.remove();
    }, [fetchBalances]);

    return { assets, usdAsset, isLoading, refreshBalances: fetchBalances };
}