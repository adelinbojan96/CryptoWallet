import React, { useEffect, useRef, useState, useMemo } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Animated, Image } from 'react-native';
import { useLivePrices } from '../../assets/hooks/useLivePrices';
import { useNavigation } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';

export function AssetsList({ data }) {
    const navigation = useNavigation();
    const livePricesMap = useLivePrices('ALL');
    const anims = useRef([]).current;
    
    const [cachedAssets, setCachedAssets] = useState([null, null, null]);
    const [cachedLivePrices, setCachedLivePrices] = useState({});

    useEffect(() => {
        const loadCache = async () => {
            try {
                const savedAssets = await AsyncStorage.getItem('@assets_list_cache');
                const savedPrices = await AsyncStorage.getItem('@live_prices_cache');
                if (savedAssets) setCachedAssets(JSON.parse(savedAssets));
                if (savedPrices) setCachedLivePrices(JSON.parse(savedPrices));
            } catch (e) { console.log("Assets cache error:", e); }
        };
        loadCache();
    }, []);

    // Salvăm prețurile (și link-urile de imagini) local pentru data viitoare
    const hasLivePrices = Object.keys(livePricesMap).length > 0;
    useEffect(() => {
        if (hasLivePrices) {
            AsyncStorage.setItem('@live_prices_cache', JSON.stringify(livePricesMap)).catch(() => {});
        }
    }, [livePricesMap, hasLivePrices]);

    // Folosim prețurile reale dacă le avem, altfel luăm backup-ul cu link-uri
    const activePricesMap = hasLivePrices ? livePricesMap : cachedLivePrices;

    const assets = useMemo(() => {
        const rawAssets = Array.isArray(data) ? data.filter(asset => asset.token_id !== 0) : [];
        if (rawAssets.length === 0 && cachedAssets[0] !== null) return cachedAssets;
        
        if (rawAssets.length > 0) {
            AsyncStorage.setItem('@assets_list_cache', JSON.stringify(rawAssets)).catch(() => {});
        }
        return rawAssets;
    }, [data, cachedAssets]);

    useEffect(() => {
        if (assets.length > anims.length) {
            for (let i = anims.length; i < assets.length; i++) {
                anims.push({
                    opacity: new Animated.Value(0),
                    translateY: new Animated.Value(10),
                });
            }
        }
        const animations = assets.map((_, i) => anims[i] ? Animated.parallel([
            Animated.timing(anims[i].opacity, { toValue: 1, duration: 300, useNativeDriver: true }),
            Animated.timing(anims[i].translateY, { toValue: 0, duration: 300, useNativeDriver: true }),
        ]) : null).filter(Boolean);
        if (animations.length > 0) Animated.stagger(70, animations).start();
    }, [assets]);

    return (
        <View style={styles.container}>
            <View style={styles.header}>
                <Text style={styles.headerTitle}>Assets Owned</Text>
                {assets.length > 0 && assets[0] !== null && (
                    <TouchableOpacity onPress={() => navigation.navigate("AllAssets", { assets })}>
                        <Text style={styles.seeAllText}>See All</Text>
                    </TouchableOpacity>
                )}
            </View>

            <View style={styles.list}>
                {assets.map((asset, index) => {
                    if (!asset) return (
                        <View key={`skeleton-${index}`} style={styles.assetItem}>
                            <View style={[styles.touchableContent, { opacity: 0.5 }]}>
                                <View style={styles.shimmerCircle} />
                                <View style={{ gap: 8 }}>
                                    <View style={styles.shimmerLine} />
                                    <View style={[styles.shimmerLine, { width: 40 }]} />
                                </View>
                            </View>
                        </View>
                    );

                    // Aici activePricesMap are deja link-ul imaginii de sesiunea trecută!
                    const liveCoin = Object.values(activePricesMap).find(c => c.symbol?.toLowerCase() === asset.symbol?.toLowerCase());
                    const imageUrl = liveCoin?.image || asset.image;
                    const displayName = liveCoin?.name || asset.symbol || 'Unknown';

                    return (
                        <Animated.View key={asset.token_id || index} style={[styles.assetItem, anims[index] ? { opacity: anims[index].opacity, transform: [{ translateY: anims[index].translateY }] } : {}]}>
                            <TouchableOpacity activeOpacity={0.7} style={styles.touchableContent} onPress={() => navigation.navigate('CoinView', { coin: { ...asset, ...liveCoin } })}>
                                <View style={styles.leftContent}>
                                    {imageUrl ? <Image source={{ uri: imageUrl }} style={styles.coinImage} /> : 
                                    <View style={[styles.iconContainer, { backgroundColor: asset.color || '#334155' }]}><Text style={styles.tickerIconText}>{asset.symbol?.[0].toUpperCase()}</Text></View>}
                                    <View>
                                        <Text style={styles.assetName}>{displayName}</Text>
                                        <Text style={styles.assetAmount}>{(asset.balance || 0).toFixed(6)} {asset.symbol?.toUpperCase()}</Text>
                                    </View>
                                </View>
                                <View style={styles.rightContent}>
                                    <Text style={styles.assetValue}>${(asset.usd_value || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</Text>
                                </View>
                            </TouchableOpacity>
                        </Animated.View>
                    );
                })}
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { paddingHorizontal: 24, marginBottom: 32, paddingTop: 16 },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 },
    headerTitle: { color: '#64748B', fontWeight: '600', fontSize: 14, letterSpacing: 1.1 },
    seeAllText: { color: '#C8E62E', fontSize: 14, fontWeight: '500', letterSpacing: 1.1 },
    list: { gap: 12 },
    assetItem: { borderRadius: 12, backgroundColor: 'rgba(26, 41, 66, 0.3)', borderWidth: 1, borderColor: 'rgba(42, 59, 85, 0.3)', overflow: 'hidden' },
    shimmerCircle: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.05)' },
    shimmerLine: { width: 80, height: 12, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.05)' },
    touchableContent: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 12 },
    leftContent: { flexDirection: 'row', alignItems: 'center', gap: 16 },
    iconContainer: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
    tickerIconText: { color: 'white', fontWeight: 'bold', fontSize: 14 },
    coinImage: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#1A2942' },
    assetName: { color: 'white', fontWeight: '500', fontSize: 14 },
    assetAmount: { color: '#8A95A7', fontSize: 12, marginTop: 2 },
    rightContent: { alignItems: 'flex-end' },
    assetValue: { color: 'white', fontWeight: '500', fontSize: 14 },
});