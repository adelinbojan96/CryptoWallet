import React, { useEffect, useRef, useState, useContext } from 'react';
import { Animated, ScrollView, View, ActivityIndicator, StyleSheet, DeviceEventEmitter } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { ValueCard } from '../components/PortofolioComponents/ValueCard';
import { QuickActions } from '../components/PortofolioComponents/QuickActions';
import { AssetsList } from '../components/PortofolioComponents/AssetsList';
import { RecentTransactions } from '../components/PortofolioComponents/RecentTransactions';
import { BottomNav } from '../components/BottomNav';
import { AuthContext } from '../components/AccountDetails';
import { WalletService } from '../components/WalletService';
import { ethers } from 'ethers';
import { WalletCache } from '../components/WalletCache';
import { useScrollHandler } from "../assets/hooks/useHooksHandler";

export default function PortfolioDashboard() {
    const { user } = useContext(AuthContext);
    const [portfolioData, setPortfolioData] = useState(null);
    const [loading, setLoading] = useState(true);
    const fadeAnim = useRef(new Animated.Value(0)).current;
    const isFocused = useIsFocused();

    const { handleScroll } = useScrollHandler();
    const fetchPortfolio = async () => {
        if (!user || !user.id) {
            setLoading(false);
            return;
        }
        try {
            const response = await fetch(`http://100.126.72.9:8088/api/gateway/currencies/${user.id}/`);
            const data = await response.json();

            if (data.status === "success") {
                const formatUnits = ethers.utils ? ethers.utils.formatUnits : ethers.formatUnits;

                const decryptionPromises = data.assets.map(async (asset) => {
                    const decryptedState = await WalletCache.getOrDecrypt(
                        `asset_${user.id}_${asset.token_id}`,
                        asset.encrypted_state,
                        WalletService.decryptL1Data
                    );

                    const bal_float = parseFloat(formatUnits(decryptedState.balance || "0", 18));
                    const cost_basis_float = parseFloat(formatUnits(decryptedState.cost_basis || "0", 18));
                    const fiat_value = bal_float * asset.current_price;

                    return {
                        ...asset,
                        balance_crypto: bal_float,
                        fiat_value: fiat_value,
                        cost_basis: cost_basis_float,
                        profit_usd: fiat_value - cost_basis_float,
                        profit_percentage: cost_basis_float > 0 ? ((fiat_value / cost_basis_float) - 1) * 100 : 0
                    };
                });

                const allEnrichedAssets = await Promise.all(decryptionPromises);
                let total_crypto_usd = 0;
                let total_cost_usd = 0;
                allEnrichedAssets.forEach(a => {
                    total_crypto_usd += a.fiat_value;
                    total_cost_usd += a.cost_basis;
                });

                const investedAssets = allEnrichedAssets
                    .filter(asset => asset.balance_crypto > 0)
                    .map(asset => ({
                        ...asset,
                        percentage: total_crypto_usd > 0 ? (asset.fiat_value / total_crypto_usd) * 100 : 0
                    }))
                    .sort((a, b) => b.fiat_value - a.fiat_value);

                setPortfolioData({
                    total_crypto_usd,
                    profit_usd: total_crypto_usd - total_cost_usd,
                    profit_percentage: total_cost_usd > 0 ? ((total_crypto_usd / total_cost_usd) - 1) * 100 : 0,
                    assets: investedAssets
                });
            }
        } catch (error) {
            console.log("Portfolio fetch error:", error);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (isFocused && user?.id) {
            if (!portfolioData) {
                setLoading(true);
            }
            fetchPortfolio();
        }
    }, [isFocused, user]);

    useEffect(() => {
        if (!loading) {
            Animated.timing(fadeAnim, {
                toValue: 1,
                duration: 300,
                useNativeDriver: true,
            }).start();
        }
    }, [loading]);

    return (
        <View style={{ flex: 1, backgroundColor: '#0F1B2D' }}>
            {loading ? (
                <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
                    <ActivityIndicator size="large" color="#C8E62E" />
                </View>
            ) : (
                <ScrollView
                    contentContainerStyle={{ flexGrow: 1, paddingBottom: 20 }}
                    onScroll={handleScroll}
                    scrollEventThrottle={16}
                >
                    <Animated.View style={{ opacity: fadeAnim }}>
                        <ValueCard data={portfolioData} />
                        <QuickActions />
                    </Animated.View>
                    <AssetsList data={portfolioData} />
                    <RecentTransactions />
                </ScrollView>
            )}
            <BottomNav />
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
    },
});