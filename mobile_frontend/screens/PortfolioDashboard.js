import React, { useEffect, useRef, useState, useContext, useCallback } from 'react';
import { Animated, ScrollView, View, ActivityIndicator, StyleSheet, DeviceEventEmitter } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { ValueCard } from '../components/PortofolioComponents/ValueCard';
//import { QuickActions } from '../components/PortofolioComponents/QuickActions';
import { AssetsList } from '../components/PortofolioComponents/AssetsList';
import { RecentTransactions } from '../components/PortofolioComponents/RecentTransactions';
import { BottomNav } from '../components/BottomNav';
import { AuthContext } from '../components/AccountDetails';
import { WalletService } from '../components/WalletService';
import { ethers } from 'ethers';
import { WalletCache } from '../components/WalletCache';
import { useScrollHandler } from "../assets/hooks/useHooksHandler";
import { useLivePrices } from '../assets/hooks/useLivePrices';
import { usePortfolioStats } from "../assets/hooks/usePortfolioStats";
import { StatsBar } from '../components/PortofolioComponents/Statsbar';
const GATEWAY_URL = process.env.EXPO_PUBLIC_GATEWAY_URL;

export default function PortfolioDashboard() {
    const { user } = useContext(AuthContext);
    const isFocused = useIsFocused();
    const { handleScroll } = useScrollHandler();
    const fadeAnim = useRef(new Animated.Value(0)).current;

    const [rawAssetsData, setRawAssetsData] = useState({ usd: 0, crypto: [], isLoaded: false });

    const livePricesMap = useLivePrices('ALL');
    const portfolioStats = usePortfolioStats(rawAssetsData.crypto, livePricesMap);

    const fetchRawBalances = useCallback(async () => {
        if (!user?.id) return;
        
        let usdCash = 0;
        let cryptoAssets = [];

        try {
            const formatUnits = ethers.utils?.formatUnits || ethers.formatUnits;
            const fetchHeaders = { 'Cache-Control': 'no-cache', 'Pragma': 'no-cache' };

            const usdResp = await fetch(`${GATEWAY_URL}/wallet/balance/${user.id}/`, { headers: fetchHeaders });
            if (usdResp.ok) {
                const usdData = await usdResp.json();
                if (usdData.encrypted_usd_state) {
                    try {
                        const decryptedUsd = await WalletCache.getOrDecrypt(
                            `usd_balance_${user.id}`,
                            usdData.encrypted_usd_state,
                            WalletService.decryptL1Data
                        );
                        usdCash = parseFloat(formatUnits(decryptedUsd.balance || "0", 18));
                    } catch (e) {
                        console.log("USD Decryption failed");
                    }
                }
            }

            const curResp = await fetch(`${GATEWAY_URL}/currencies/${user.id}/`, { headers: fetchHeaders });
            if (curResp.ok) {
                const data = await curResp.json();
                if (data.status === "success") {
                    const decryptionPromises = data.assets.map(async (asset) => {
                        try {
                            const decryptedState = await WalletCache.getOrDecrypt(
                                `token_${asset.token_id}_${user.id}`,
                                asset.encrypted_state,
                                WalletService.decryptL1Data
                            );
                            return {
                                ...asset,
                                balance_crypto: parseFloat(formatUnits(decryptedState.balance || "0", 18)),
                            };
                        } catch (e) {
                            return { ...asset, balance_crypto: 0 };
                        }
                    });
                    cryptoAssets = await Promise.all(decryptionPromises);
                }
            }
        } catch (error) {
            console.log("Portfolio fetch error:", error);
        } finally {
            setRawAssetsData({ usd: usdCash, crypto: cryptoAssets, isLoaded: true });
        }
    }, [user]);

    useEffect(() => {
        if (isFocused && user?.id) fetchRawBalances();
    }, [isFocused, user, fetchRawBalances]);

    useEffect(() => {
        const sub = DeviceEventEmitter.addListener('REFRESH_BALANCES', fetchRawBalances);
        return () => sub.remove();
    }, [fetchRawBalances]);

    useEffect(() => {
        if (rawAssetsData.isLoaded) {
            Animated.timing(fadeAnim, {
                toValue: 1,
                duration: 400,
                useNativeDriver: true,
            }).start();
        }
    }, [rawAssetsData.isLoaded]);

    if (!rawAssetsData.isLoaded) {
        return (
            <View style={styles.loaderContainer}>
                <ActivityIndicator size="large" color="#C8E62E" />
            </View>
        );
    }

    return (
        <View style={styles.container}>
            <ScrollView
                contentContainerStyle={styles.scrollContent}
                onScroll={handleScroll}
                scrollEventThrottle={16}
                showsVerticalScrollIndicator={false}
            >
                <Animated.View style={{ opacity: fadeAnim }}>
                    <ValueCard data={{...portfolioStats, usdBalance: rawAssetsData.usd}} />
                    <StatsBar data={{...portfolioStats, usdBalance: rawAssetsData.usd}} />
                </Animated.View>

                <AssetsList data={portfolioStats} />

                <RecentTransactions />
            </ScrollView>

            <BottomNav />
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#0F1B2D',
    },
    loaderContainer: {
        flex: 1,
        backgroundColor: '#0F1B2D',
        justifyContent: 'center',
        alignItems: 'center',
    },
    scrollContent: {
        flexGrow: 1,
        paddingBottom: 20,
    },
});