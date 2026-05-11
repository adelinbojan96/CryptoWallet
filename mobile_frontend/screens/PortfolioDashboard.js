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
    
    // Filtrăm USD-ul pentru afișare crypto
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

    // 1. Load Main Cache (La pornire)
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

    // 2. MODIFICAT: Salvare Cache Inteligentă
    useEffect(() => {
        // Salvăm DOAR când serverul a terminat de trimis datele (isLoading === false)
        // Chiar dacă allAssets e gol (0), vrem să salvăm asta ca să ștergem vechiul cache cu BTC
        if (!isLoading && isCacheLoaded) {
            AsyncStorage.setItem('@portfolio_dashboard_cache', JSON.stringify(cryptoOnlyData))
                .catch(e => console.log("Cache save error:", e));
        }
    }, [isLoading, allAssets.length, isCacheLoaded]); 

    // Dacă avem date proaspete de la server (!isLoading), le folosim pe alea. 
    // Dacă încă se încarcă, arătăm cache-ul.
    const displayData = !isLoading ? cryptoOnlyData : (cachedPortfolio || cryptoOnlyData);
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
            refreshBalances(true); // Forțăm un refresh la fiecare intrare pe ecran
        }
    }, [isFocused]);

    // 5. Logic for showing loader
    const showLoader = !isCacheLoaded || !minTimePassed || (isLoading && !cachedPortfolio);

    // 6. Animația de rotație
    useEffect(() => {
        if (showLoader) {
            spinAnim.setValue(0);
            Animated.loop(
                Animated.timing(spinAnim, {
                    toValue: 1,
                    duration: 1200,
                    easing: Easing.linear, 
                    useNativeDriver: true,
                })
            ).start();
        } else {
            spinAnim.stopAnimation();
        }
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
                    <ValueCard data={displayData} />
                    <StatsBar data={displayData} />
                    <AssetsList data={displayAssets} />
                    <RecentTransactions />
                </Animated.View>
            </ScrollView>
            
            <BottomNav />

            {isLoaderMounted && (
                <Animated.View style={[styles.overlayLoader, { opacity: loaderOpacity }]}>
                    <Animated.View style={{ transform: [{ rotate: spin }], marginBottom: 20 }}>
                        <View style={{ width: 60, height: 60, justifyContent: 'center', alignItems: 'center' }}>
                            {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
                                <View
                                    key={i}
                                    style={[
                                        styles.starSegment,
                                        {
                                            transform: [
                                                { rotate: `${i * 45}deg` }, 
                                                { translateY: -18 }         
                                            ],
                                            opacity: 1 - (i * 0.1)         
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
        backgroundColor: '#0F1B2D',
        justifyContent: 'center',
        alignItems: 'center',
        zIndex: 9999,
        elevation: 10
    },
    starSegment: {
        position: 'absolute',
        width: 4,
        height: 14,
        borderRadius: 2,
        backgroundColor: '#C8E62E',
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