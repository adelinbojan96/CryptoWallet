import React, { useEffect, useRef } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Animated, Image } from 'react-native';
import { useLivePrices } from '../../assets/hooks/useLivePrices';
import { useNavigation } from '@react-navigation/native';

export function AssetsList({ data }) {
    const assets = Array.isArray(data) ? data.filter(asset => asset.token_id !== 0) : [];
    const anims = useRef([]).current;
    const navigation = useNavigation();
    const livePricesMap = useLivePrices('ALL');

    useEffect(() => {
        if (assets.length > anims.length) {
            for (let i = anims.length; i < assets.length; i++) {
                anims.push({
                    opacity: new Animated.Value(0),
                    translateY: new Animated.Value(10),
                });
            }
        }

        const animations = assets.map((_, index) => {
            if (!anims[index]) return null;
            return Animated.parallel([
                Animated.timing(anims[index].opacity, { toValue: 1, duration: 300, useNativeDriver: true }),
                Animated.timing(anims[index].translateY, { toValue: 0, duration: 300, useNativeDriver: true }),
            ]);
        }).filter(Boolean);

        if (animations.length > 0) {
            Animated.stagger(70, animations).start();
        }
    }, [assets]);

    if (!data || assets.length === 0) {
        return (
            <View style={styles.container}>
                <Text style={styles.headerTitle}>Assets Owned</Text>
                <Text style={{ color: '#8A95A7', marginTop: 10 }}>No crypto assets owned yet.</Text>
            </View>
        );
    }

    return (
        <View style={styles.container}>
            <View style={styles.header}>
                <Text style={styles.headerTitle}>Assets Owned</Text>
                <TouchableOpacity onPress={() => navigation.navigate("AllAssets", { assets })}>
                    <Text style={styles.seeAllText}>See All</Text>
                </TouchableOpacity>
            </View>

            <View style={styles.list}>
                {assets.map((asset, index) => {
                    
                    const liveCoin = Object.values(livePricesMap).find(
                        c => c.symbol?.toLowerCase() === asset.symbol?.toLowerCase()
                    );
                    const imageUrl = liveCoin?.image || asset.image;
                    
                    const displayName = liveCoin?.name || asset.symbol || 'Unknown';

                    return (
                        <Animated.View
                            key={asset.token_id}
                            style={[
                                styles.assetItem,
                                anims[index] ? { opacity: anims[index].opacity, transform: [{ translateY: anims[index].translateY }] } : {}
                            ]}
                        >
                            <TouchableOpacity
                                activeOpacity={0.7}
                                style={styles.touchableContent}
                                onPress={() => navigation.navigate('CoinView', { coin: { ...asset, ...liveCoin } })}
                            >
                                <View style={styles.leftContent}>
                                    {imageUrl ? (
                                        <Image source={{ uri: imageUrl }} style={styles.coinImage} />
                                    ) : (
                                        <View style={[styles.iconContainer, { backgroundColor: asset.color || '#334155' }]}>
                                            
                                            <Text style={styles.tickerIconText}>{asset.symbol ? asset.symbol[0].toUpperCase() : '?'}</Text>
                                        </View>
                                    )}

                                    <View>
                                        <Text style={styles.assetName}>{displayName}</Text>
                                        <Text style={styles.assetAmount}>
                                            {(asset.balance || 0).toFixed(6)} {asset.symbol?.toUpperCase()}
                                        </Text>
                                    </View>
                                </View>
                                <View style={styles.rightContent}>
                                    <Text style={styles.assetValue}>
                                        ${(asset.usd_value || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                    </Text>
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
    headerTitle: { color: '#64748B', fontWeight: '600', fontSize: 14, letterSpacing: 1.1, },
    seeAllText: { color: '#C8E62E', fontSize: 14, fontWeight: '500',letterSpacing: 1.1 },
    list: { gap: 12 },
    assetItem: { borderRadius: 12, backgroundColor: 'rgba(26, 41, 66, 0.3)', borderWidth: 1, borderColor: 'rgba(42, 59, 85, 0.3)', overflow: 'hidden' },
    touchableContent: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 12 },
    leftContent: { flexDirection: 'row', alignItems: 'center', gap: 16 },
    iconContainer: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.1, shadowRadius: 2, elevation: 2 },
    tickerIconText: { color: 'white', fontWeight: 'bold', fontSize: 14 },
    coinImage: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#1A2942' },
    assetName: { color: 'white', fontWeight: '500', fontSize: 14 },
    assetAmount: { color: '#8A95A7', fontSize: 12, marginTop: 2 },
    rightContent: { alignItems: 'flex-end' },
    assetValue: { color: 'white', fontWeight: '500', fontSize: 14 },
});