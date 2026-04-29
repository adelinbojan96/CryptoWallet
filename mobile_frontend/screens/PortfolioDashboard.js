import React, { useEffect, useRef, useContext } from 'react';
import { Animated, ScrollView, View, ActivityIndicator, StyleSheet } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { ValueCard } from '../components/PortofolioComponents/ValueCard';
import { AssetsList } from '../components/PortofolioComponents/AssetsList';
import { RecentTransactions } from '../components/PortofolioComponents/RecentTransactions';
import { BottomNav } from '../components/BottomNav';
import { AuthContext } from '../components/AccountDetails';
import { useScrollHandler } from "../assets/hooks/useHooksHandler";
import { useWalletBalances } from '../assets/hooks/useWalletBalances';
import { StatsBar } from '../components/PortofolioComponents/Statsbar';

export default function PortfolioDashboard() {
    const { user } = useContext(AuthContext);
    const isFocused = useIsFocused();
    const { handleScroll } = useScrollHandler();
    const fadeAnim = useRef(new Animated.Value(0)).current;
    const walletData = useWalletBalances(user);
    const { allAssets: rawAssets, isLoading, refreshBalances } = walletData;
    const allAssets = (rawAssets ?? []).filter(a => a.symbol?.toUpperCase() !== 'USD');
    const totalUsdValue = allAssets.reduce((sum, a) => sum + (a.usd_value || 0), 0);
    const cryptoOnlyData = { ...walletData, allAssets, totalUsdValue };

    useEffect(() => {
        if (isFocused) {
            const forceRefresh = allAssets.length === 0;
            refreshBalances(forceRefresh);
        }
    }, [isFocused, allAssets.length, refreshBalances]);

    useEffect(() => {
        if (!isLoading) {
            Animated.timing(fadeAnim, {
                toValue: 1,
                duration: 400,
                useNativeDriver: true,
            }).start();
        }
    }, [isLoading]);

    if (isLoading) {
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
                    <ValueCard data={cryptoOnlyData} />
                    <StatsBar data={cryptoOnlyData} />
                </Animated.View>
                
                <AssetsList data={allAssets} />

                <RecentTransactions />
            </ScrollView>

            <BottomNav />
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#0F1B2D' },
    loaderContainer: { flex: 1, backgroundColor: '#0F1B2D', justifyContent: 'center', alignItems: 'center' },
    scrollContent: { flexGrow: 1, paddingBottom: 20 },
});