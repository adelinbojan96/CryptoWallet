import React, { useMemo } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Image, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useLivePrices } from '../../assets/hooks/useLivePrices';

export function TrendingSection() {
    const liveData = useLivePrices('ALL');
    const navigation = useNavigation();

    const trendingCoins = useMemo(() => {
        const coinsArray = Object.values(liveData).filter(coin => coin && coin.current_price > 0);
        
        if (coinsArray.length === 0) {
            return [null, null, null, null, null, null];
        }

        let minPrice = Infinity, maxPrice = -Infinity;
        let minChange = Infinity, maxChange = -Infinity;
        let minVolume = Infinity, maxVolume = -Infinity;

        coinsArray.forEach(c => {
            if (c.current_price < minPrice) minPrice = c.current_price;
            if (c.current_price > maxPrice) maxPrice = c.current_price;
            
            const change = c.price_change_percentage_24h || 0;
            if (change < minChange) minChange = change;
            if (change > maxChange) maxChange = change;

            const vol = c.total_volume || 0;
            if (vol < minVolume) minVolume = vol;
            if (vol > maxVolume) maxVolume = vol;
        });

        const normalize = (val, min, max) => (max === min) ? 0 : (val - min) / (max - min);

        const scoredCoins = coinsArray.map(coin => {
            const normPrice = normalize(coin.current_price, minPrice, maxPrice);
            const normChange = normalize(coin.price_change_percentage_24h || 0, minChange, maxChange);
            const normVolume = normalize(coin.total_volume || 0, minVolume, maxVolume);

            const score = (normPrice * 0.50) + (normChange * 0.30) + (normVolume * 0.20);

            return { ...coin, trendingScore: score };
        });

        return scoredCoins
            .sort((a, b) => b.trendingScore - a.trendingScore)
            .slice(0, 8);
    }, [liveData]);

    return (
        <View style={styles.container}>
            <View style={styles.header}>
                <Text style={styles.headerTitle}>Trending Coins</Text>
                <TouchableOpacity onPress={() => navigation.navigate('TrendingCoins')}>
                    <Text style={styles.seeAllText}>See All</Text>
                </TouchableOpacity>
            </View>

            <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.scrollContent}
            >
                {trendingCoins.map((coin, index) => {
                    if (!coin) {
                        return (
                            <View key={`loading-${index}`} style={styles.loadingCard}>
                                <Text style={styles.loadingText}>...</Text>
                            </View>
                        );
                    }

                    const isPositive = coin.price_change_percentage_24h >= 0;

                    return (
                        <TouchableOpacity onPress={() => navigation.navigate('CoinView', { coin })} key={coin.id} activeOpacity={0.7}>
                            <View style={styles.card}>
                                <View style={styles.cardHeader}>
                                    <Image
                                        source={{ uri: coin.image }}
                                        style={styles.coinIcon}
                                    />
                                    <View style={[
                                        styles.badge,
                                        isPositive ? styles.badgePositive : styles.badgeNegative
                                    ]}>
                                        <Text style={[
                                            styles.badgeText,
                                            isPositive ? styles.textPositive : styles.textNegative
                                        ]}>
                                            {isPositive ? '+' : ''}{coin.price_change_percentage_24h?.toFixed(2)}%
                                        </Text>
                                    </View>
                                </View>

                                <View style={styles.cardFooter}>
                                    <Text style={styles.symbolText}>{coin.symbol}</Text>
                                    <Text style={styles.priceText}>
                                        ${coin.current_price?.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 6 })}
                                    </Text>
                                </View>
                            </View>
                        </TouchableOpacity>
                    );
                })}
            </ScrollView>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { marginBottom: 32 },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 24, marginBottom: 16 },
    headerTitle: { color: '#64748B', fontWeight: '600', fontSize: 14, letterSpacing: 1.1 },
    seeAllText: { color: '#C8E62E', fontSize: 14, fontWeight: '500', letterSpacing: 1.1 },
    scrollContent: { paddingHorizontal: 24, gap: 16 },
    loadingCard: { width: 160, height: 100, backgroundColor: 'rgba(26, 41, 66, 0.35)', borderRadius: 16, borderWidth: 1, borderColor: 'rgba(42, 59, 85, 0.35)', alignItems: 'center', justifyContent: 'center' },
    loadingText: { color: '#8A95A7', fontSize: 12 },
    card: { minWidth: 160, backgroundColor: 'rgba(26, 41, 66, 0.35)', padding: 16, borderRadius: 16, borderWidth: 1, borderColor: 'rgba(42, 59, 85, 0.35)' },
    cardHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 12 },
    coinIcon: { width: 40, height: 40, borderRadius: 20 },
    badge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
    badgePositive: { backgroundColor: 'rgba(34, 197, 94, 0.1)' },
    badgeNegative: { backgroundColor: 'rgba(239, 68, 68, 0.1)' },
    badgeText: { fontSize: 12, fontWeight: '500' },
    textPositive: { color: '#22C55E' },
    textNegative: { color: '#EF4444' },
    cardFooter: { marginTop: 8 },
    symbolText: { color: '#8A95A7', fontSize: 12, fontWeight: '500', marginBottom: 4, textTransform: 'uppercase' },
    priceText: { color: 'white', fontWeight: 'bold', fontSize: 18 }
});