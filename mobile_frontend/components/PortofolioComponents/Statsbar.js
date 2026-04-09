import React, { useMemo } from 'react';
import { View, Text, Image, StyleSheet, TouchableOpacity } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useLivePrices } from '../../assets/hooks/useLivePrices';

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

    const derived = useMemo(() => {
        if (!data?.assets?.length) return null;

        const liveOf = (ticker) =>
            Object.values(livePricesMap).find(
                (c) => c.symbol?.toLowerCase() === ticker?.toLowerCase(),
            );

        // Top Holding
        const topAsset = data.assets.reduce(
            (m, a) => (a.percentage > m.percentage ? a : m),
            data.assets[0],
        );
        const liveTop = liveOf(topAsset?.ticker);

        // Best 24H Performer
        const bestPerformer = data.assets.reduce((best, a) => {
            const cur  = liveOf(a.ticker)?.price_change_percentage_24h ?? -Infinity;
            const prev = liveOf(best?.ticker)?.price_change_percentage_24h ?? -Infinity;
            return cur > prev ? a : best;
        }, data.assets[0]);

        const liveBest   = liveOf(bestPerformer?.ticker);
        const bestChange = liveBest?.price_change_percentage_24h ?? 0;

        // Worst 24H Performer
        const worstPerformer = data.assets.reduce((worst, a) => {
            const cur  = liveOf(a.ticker)?.price_change_percentage_24h ?? Infinity;
            const prev = liveOf(worst?.ticker)?.price_change_percentage_24h ?? Infinity;
            return cur < prev ? a : worst;
        }, data.assets[0]);
        
        const liveWorst   = liveOf(worstPerformer?.ticker);
        const worstChange = liveWorst?.price_change_percentage_24h ?? 0;

        return {
            topAsset, liveTop,
            bestPerformer, liveBest, bestChange,
            worstPerformer, liveWorst, worstChange
        };
    }, [data, livePricesMap]);

    if (!derived) return null;

    const {
        topAsset, liveTop,
        bestPerformer, liveBest, bestChange,
        worstPerformer, liveWorst, worstChange
    } = derived;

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
                ticker={topAsset?.ticker}
                color={topAsset?.color}
                mainValue={topAsset?.percentage?.toFixed(1) + '%'}
                mainColor="#F1F5F9"
                subValue={'$' + (topAsset?.fiat_value ?? 0).toLocaleString('en-US', {
                    minimumFractionDigits: 2, maximumFractionDigits: 2,
                })}
                onPress={() => handlePress(topAsset, liveTop)}
            />

            <StatCard
                label="BEST 24H"
                imageUrl={liveBest?.image}
                ticker={bestPerformer?.ticker}
                color={bestPerformer?.color}
                mainValue={(bestChange >= 0 ? '+' : '') + bestChange.toFixed(2) + '%'}
                mainColor={bestChange >= 0 ? '#4ADE80' : '#F87171'}
                onPress={() => handlePress(bestPerformer, liveBest)}
            />

            <StatCard
                label="WORST 24H"
                imageUrl={liveWorst?.image}
                ticker={worstPerformer?.ticker}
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