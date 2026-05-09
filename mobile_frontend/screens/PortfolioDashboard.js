import React, { useEffect, useRef, useContext, useState } from 'react';
import { Animated, ScrollView, View, StyleSheet, Easing, Text, Platform } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { ValueCard } from '../components/PortofolioComponents/ValueCard';
import { AssetsList } from '../components/PortofolioComponents/AssetsList';
import { RecentTransactions } from '../components/PortofolioComponents/RecentTransactions';
import { BottomNav } from '../components/BottomNav';
import { AuthContext } from '../components/AccountDetails';
import { useScrollHandler } from "../assets/hooks/useHooksHandler";
import { useWalletBalances } from '../assets/hooks/useWalletBalances';
import { StatsBar } from '../components/PortofolioComponents/Statsbar';
import AsyncStorage from '@react-native-async-storage/async-storage';

export default function PortfolioDashboard() {
    const { user } = useContext(AuthContext);
    const isFocused = useIsFocused();
    const { handleScroll } = useScrollHandler();
    
    const walletData = useWalletBalances(user);
    const { allAssets: rawAssets, isLoading, refreshBalances } = walletData;
    const allAssets = (rawAssets ?? []).filter(a => a.symbol?.toUpperCase() !== 'USD');
    const totalUsdValue = allAssets.reduce((sum, a) => sum + (a.usd_value || 0), 0);
    const cryptoOnlyData = { ...walletData, allAssets, totalUsdValue };
    
    const [cachedPortfolio, setCachedPortfolio] = useState(null);
    const [isCacheLoaded, setIsCacheLoaded] = useState(false); 
    const [minTimePassed, setMinTimePassed] = useState(false);

    const spinAnim = useRef(new Animated.Value(0)).current; 
    const loaderOpacity = useRef(new Animated.Value(1)).current; 
    const fadeAnim = useRef(new Animated.Value(0)).current;
    const [isLoaderMounted, setIsLoaderMounted] = useState(true); 

    // 1. Load Main Cache
    useEffect(() => {
        const loadCache = async () => {
            try {
                const saved = await AsyncStorage.getItem('@portfolio_dashboard_cache');
                if (saved) setCachedPortfolio(JSON.parse(saved));
            } catch (e) { console.log("Cache load error:", e); }
            finally { setIsCacheLoaded(true); } 
        };
        loadCache();
    }, []);

    // 2. Save Main Cache
    useEffect(() => {
        if (allAssets.length > 0) {
            AsyncStorage.setItem('@portfolio_dashboard_cache', JSON.stringify(cryptoOnlyData))
                .catch(e => console.log("Cache save error:", e));
        }
    }, [allAssets.length]); 

    const displayData = allAssets.length > 0 ? cryptoOnlyData : cachedPortfolio;
    const displayAssets = displayData?.allAssets || [];

    // 3. Minimum 3s Timer
    useEffect(() => {
        const timer = setTimeout(() => {
            setMinTimePassed(true); 
        }, 3000); 
        return () => clearTimeout(timer);
    }, []);

    // 4. Refresh trigger
    useEffect(() => {
        if (isFocused) {
            const forceRefresh = allAssets.length === 0;
            refreshBalances(forceRefresh);
        }
    }, [isFocused, allAssets.length, refreshBalances]);

    // 5. Logic for showing loader
    const showLoader = !isCacheLoaded || !minTimePassed || (isLoading && !displayData);

    // 6. FIX: useEffect corect pentru animația de rotație
    useEffect(() => {
        if (showLoader) {
            spinAnim.setValue(0);
            Animated.loop(
                Animated.timing(spinAnim, {
                    toValue: 1,
                    duration: 1200, // Viteza de rotație a stelei
                    easing: Easing.linear, 
                    useNativeDriver: true,
                })
            ).start();
        } else {
            spinAnim.stopAnimation();
        }
        // NU returnăm JSX aici, ci o funcție de cleanup dacă e nevoie
        return () => spinAnim.stopAnimation();
    }, [showLoader]);

    const spin = spinAnim.interpolate({
        inputRange: [0, 1],
        outputRange: ['0deg', '360deg']
    });

    // 7. Curtain Fade-Out
    useEffect(() => {
        if (!showLoader) {
            Animated.timing(loaderOpacity, {
                toValue: 0,
                duration: 400,
                useNativeDriver: true,
            }).start(() => {
                setIsLoaderMounted(false); 
            });

            Animated.timing(fadeAnim, {
                toValue: 1,
                duration: 400,
                useNativeDriver: true,
            }).start();
        }
    }, [showLoader]);

    return (
        <View style={styles.container}>
            <ScrollView
                contentContainerStyle={styles.scrollContent}
                onScroll={handleScroll}
                scrollEventThrottle={16}
                showsVerticalScrollIndicator={false}
            >
                <Animated.View style={{ opacity: fadeAnim }}>
                    {displayData && <ValueCard data={displayData} />}
                    {displayData && <StatsBar data={displayData} />}
                </Animated.View>
                
                <AssetsList data={displayAssets} />
                <RecentTransactions />
            </ScrollView>

            <BottomNav />

            {/* THE CURTAIN (OVERLAY CU STEAUA PIXELATĂ) */}
            {isLoaderMounted && (
                <Animated.View style={[styles.overlayLoader, { opacity: loaderOpacity }]}>
                    <Animated.View style={{ transform: [{ rotate: spin }], marginBottom: 20 }}>
                        {/* Containerul pentru Stea */}
                        <View style={{ width: 60, height: 60, justifyContent: 'center', alignItems: 'center' }}>
                            {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
                                <View
                                    key={i}
                                    style={[
                                        styles.starSegment,
                                        {
                                            transform: [
                                                { rotate: `${i * 45}deg` }, // Fiecare rază la 45 grade
                                                { translateY: -18 }         // Distanța de la centru
                                            ],
                                            opacity: 1 - (i * 0.1)          // Efect de "glow" rotativ
                                        }
                                    ]}
                                />
                            ))}
                        </View>
                    </Animated.View>
                    <Text style={styles.loadingText}>Syncing Portfolio</Text>
                    <Text style={styles.subText}>Fetching latest market data...</Text>
                </Animated.View>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#0F1B2D' },
    scrollContent: { flexGrow: 1, paddingBottom: 20 },
    overlayLoader: {
        ...StyleSheet.absoluteFillObject,
        backgroundColor: '#0F1B2D', // Fundal solid pentru curtain
        justifyContent: 'center',
        alignItems: 'center',
        zIndex: 9999,
        elevation: 10
    },
    starSegment: {
        position: 'absolute',
        width: 4,               // Grosimea razei
        height: 14,             // Lungimea razei
        borderRadius: 2,        // Capete rotunjite (pixelat fin)
        backgroundColor: '#C8E62E', // Lime
    },
    loadingText: { 
        marginTop: 20, 
        color: '#C8E62E', 
        fontSize: 18, 
        fontWeight: 'bold', 
        fontFamily: 'monospace' 
    },
    subText: { 
        color: '#8A95A7', 
        fontSize: 12, 
        marginTop: 10, 
        fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace' 
    }
});