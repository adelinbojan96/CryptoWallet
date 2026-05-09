import React, { useMemo, useState, useEffect } from 'react';
import { View, Text, Image, StyleSheet, TouchableOpacity } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useLivePrices } from '../../assets/hooks/useLivePrices';
import AsyncStorage from '@react-native-async-storage/async-storage';

function CoinBadge({ imageUrl, ticker, color, size = 28 }) {
    const radius = size / 2;
    return imageUrl ? (
        <Image
            source={{ uri: imageUrl }}
            style={{ width: size, height: size, borderRadius: radius }}
        />
    ) : (
        <View style={[
            styles.coinFallback,
            { width: size, height: size, borderRadius: radius, backgroundColor: color ?? '#334155' },
        ]}>
            <Text style={[styles.fallbackText, { fontSize: size * 0.38 }]}>
                {ticker?.[0]?.toUpperCase()}
            </Text>
        </View>
    );
}

function StatCard({ label, imageUrl, ticker, color, mainValue, mainColor, subValue, onPress }) {
    return (
        <TouchableOpacity 
            style={styles.statCard} 
            onPress={onPress} 
            activeOpacity={0.7}
        >
            <Text style={styles.statLabel}>{label}</Text>
            
            <CoinBadge imageUrl={imageUrl} ticker={ticker} color={color} />

            <View style={styles.statTextBlock}>
                <Text style={[styles.mainValue, mainColor ? { color: mainColor } : null]} numberOfLines={1} adjustsFontSizeToFit>
                    {mainValue}
                </Text>
                <Text style={styles.tickerLabel}>{ticker?.toUpperCase()}</Text>
                {subValue !== undefined && (
                    <Text style={styles.subValue}>{subValue}</Text>
                )}
            </View>
        </TouchableOpacity>
    );
}

export function StatsBar({ data }) {
    const navigation = useNavigation();
    const livePricesMap = useLivePrices('ALL');
    const [cachedStats, setCachedStats] = useState(null);

    useEffect(() => {
        AsyncStorage.getItem('@statsbar_cache').then(saved => {
            if (saved) setCachedStats(JSON.parse(saved));
        });
    }, []);

    const derived = useMemo(() => {
        const assets = data?.allAssets || [];
        const totalValue = data?.totalUsdValue || 0;

        if (assets.length === 0) return null;

        const liveOf = (symbol) =>
            Object.values(livePricesMap).find(
                (c) => c.symbol?.toLowerCase() === symbol?.toLowerCase(),
            );

        const topAsset = assets.reduce(
            (m, a) => (a.usd_value > m.usd_value ? a : m),
            assets[0],
        );
        const topPercentage = totalValue > 0 ? (topAsset.usd_value / totalValue) * 100 : 0;
        const liveTop = liveOf(topAsset?.symbol);

        const bestPerformer = assets.reduce((best, a) => {
            const cur  = liveOf(a.symbol)?.price_change_percentage_24h ?? -Infinity;
            const prev = liveOf(best?.symbol)?.price_change_percentage_24h ?? -Infinity;
            return cur > prev ? a : best;
        }, assets[0]);

        const liveBest   = liveOf(bestPerformer?.symbol);
        const bestChange = liveBest?.price_change_percentage_24h ?? 0;

        const worstPerformer = assets.reduce((worst, a) => {
            const cur  = liveOf(a.symbol)?.price_change_percentage_24h ?? Infinity;
            const prev = liveOf(worst?.symbol)?.price_change_percentage_24h ?? Infinity;
            return cur < prev ? a : worst;
        }, assets[0]);
        
        const liveWorst   = liveOf(worstPerformer?.symbol);
        const worstChange = liveWorst?.price_change_percentage_24h ?? 0;

        return {
            topAsset, topPercentage, liveTop,
            bestPerformer, liveBest, bestChange,
            worstPerformer, liveWorst, worstChange
        };
    }, [data, livePricesMap]);

    const hasLivePrices = Object.keys(livePricesMap).length > 0;

    useEffect(() => {
        if (hasLivePrices && derived) {
            AsyncStorage.setItem('@statsbar_cache', JSON.stringify(derived)).catch(() => {});
        }
    }, [derived, hasLivePrices]);

    const finalStats = (hasLivePrices ? derived : cachedStats) || derived;

    if (!finalStats) return null;

    const {
        topAsset, topPercentage, liveTop,
        bestPerformer, liveBest, bestChange,
        worstPerformer, liveWorst, worstChange
    } = finalStats;

    const handlePress = (assetMetadata, liveData) => {
        if (!liveData) return;
        navigation.navigate('CoinView', { 
            coin: { ...liveData, ...assetMetadata } 
        });
    };

    return (
        <View style={styles.container}>
            <StatCard
                label="TOP HOLDING"
                imageUrl={liveTop?.image}
                ticker={topAsset?.symbol}
                color={topAsset?.color}
                mainValue={topPercentage.toFixed(1) + '%'}
                mainColor="#F1F5F9"
                subValue={'$' + (topAsset?.usd_value ?? 0).toLocaleString('en-US', {
                    minimumFractionDigits: 2, maximumFractionDigits: 2,
                })}
                onPress={() => handlePress(topAsset, liveTop)}
            />

            <StatCard
                label="BEST 24H"
                imageUrl={liveBest?.image}
                ticker={bestPerformer?.symbol}
                color={bestPerformer?.color}
                mainValue={(bestChange >= 0 ? '+' : '') + bestChange.toFixed(2) + '%'}
                mainColor={bestChange >= 0 ? '#4ADE80' : '#F87171'}
                onPress={() => handlePress(bestPerformer, liveBest)}
            />

            <StatCard
                label="WORST 24H"
                imageUrl={liveWorst?.image}
                ticker={worstPerformer?.symbol}
                color={worstPerformer?.color}
                mainValue={(worstChange >= 0 ? '+' : '') + worstChange.toFixed(2) + '%'}
                mainColor={worstChange >= 0 ? '#4ADE80' : '#F87171'}
                onPress={() => handlePress(worstPerformer, liveWorst)}
            />
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        marginHorizontal: 16, 
        marginTop: 14,
        marginBottom: 8,
        gap: 12, 
    },
    statCard: {
        flex: 1,
        alignItems: 'center',
        backgroundColor: 'rgba(15, 27, 45, 0.7)',
        borderRadius: 18, 
        borderWidth: 1,
        borderColor: 'rgba(42, 59, 85, 0.65)',
        paddingVertical: 12, 
        paddingHorizontal: 4,
    },
    statLabel: {
        color: '#475569',
        fontSize: 9, 
        fontWeight: '800',
        letterSpacing: 0.5, 
        marginBottom: 10,
    },
    statTextBlock: {
        alignItems: 'center',
        marginTop: 8,
    },
    mainValue: {
        fontSize: 13, 
        fontWeight: '800',
        color: '#F1F5F9',
    },
    tickerLabel: {
        color: '#64748B',
        fontSize: 10, 
        fontWeight: '700',
        marginTop: 3,
    },
    subValue: {
        fontSize: 9, 
        color: '#475569',
        fontWeight: '600',
        marginTop: 3,
    },
    coinFallback: {
        alignItems: 'center',
        justifyContent: 'center',
    },
    fallbackText: {
        color: 'white',
        fontWeight: '800',
    },
});