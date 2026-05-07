import React, { useMemo, useState, useEffect } from 'react';
import { 
    View, Text, ScrollView, TouchableOpacity, Image, 
    StyleSheet, Platform, Dimensions, PixelRatio 
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useLivePrices } from '../../assets/hooks/useLivePrices';
import AsyncStorage from '@react-native-async-storage/async-storage'; 

// Helperi pentru Responsivitate
const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const widthBaseScale = SCREEN_WIDTH / 375;
const heightBaseScale = SCREEN_HEIGHT / 812;

function normalize(size, based = 'width') {
    const newSize = (based === 'height') ? size * heightBaseScale : size * widthBaseScale;
    return Math.round(PixelRatio.roundToNearestPixel(newSize));
}

const wp = (percent) => (percent * SCREEN_WIDTH) / 100;
const hp = (percent) => (percent * SCREEN_HEIGHT) / 100;

export function TrendingSection() {
    const liveData = useLivePrices('ALL');
    const navigation = useNavigation();
    const [cachedTrending, setCachedTrending] = useState([null, null, null, null, null, null]);

    useEffect(() => {
        const loadCache = async () => {
            try {
                const saved = await AsyncStorage.getItem('@trending_coins_cache');
                if (saved) setCachedTrending(JSON.parse(saved));
            } catch (e) {
                console.log("No trending cache yet");
            }
        };
        loadCache();
    }, []);

    const trendingCoins = useMemo(() => {
        const coinsArray = Object.values(liveData).filter(coin => coin && coin.current_price > 0);
        
        if (coinsArray.length < 15) {
            return cachedTrending;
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

        const normalizeVal = (val, min, max) => (max === min) ? 0 : (val - min) / (max - min);

        const scoredCoins = coinsArray.map(coin => {
            const normPrice = normalizeVal(coin.current_price, minPrice, maxPrice);
            const normChange = normalizeVal(coin.price_change_percentage_24h || 0, minChange, maxChange);
            const normVolume = normalizeVal(coin.total_volume || 0, minVolume, maxVolume);

            const score = (normPrice * 0.50) + (normChange * 0.30) + (normVolume * 0.20);
            return { ...coin, trendingScore: score };
        });

        const result = scoredCoins
            .sort((a, b) => b.trendingScore - a.trendingScore)
            .slice(0, 8);

        AsyncStorage.setItem('@trending_coins_cache', JSON.stringify(result));
        
        return result;
    }, [liveData, cachedTrending]);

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
                /** * Recalculat: Card Width + Gap
                 * iOS: 176 + 18 = 194
                 * Android: 132 + 13 = 145
                 */
                snapToInterval={Platform.select({ ios: 194, android: 145 })} 
                decelerationRate="fast"
            >
                {trendingCoins.map((coin, index) => {
                    if (!coin) {
                        return (
                            <View key={`loading-${index}`} style={styles.loadingCard}>
                                <View style={styles.shimmerIcon} />
                                <View style={styles.shimmerLine} />
                            </View>
                        );
                    }

                    const isPositive = (coin.price_change_percentage_24h || 0) >= 0;

                    return (
                        <TouchableOpacity 
                            onPress={() => navigation.navigate('CoinView', { coin })} 
                            key={coin.id || index} 
                            activeOpacity={0.7}
                        >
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
                                        ${coin.current_price?.toLocaleString('en-US', { 
                                            minimumFractionDigits: 2, 
                                            maximumFractionDigits: coin.current_price < 1 ? 6 : 2 
                                        })}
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
    container: { marginBottom: Platform.select({ ios: 35, android: 22 }) },
    header: { 
        flexDirection: 'row', 
        alignItems: 'center', 
        justifyContent: 'space-between', 
        paddingHorizontal: Platform.select({ ios: 26, android: 20 }), 
        marginBottom: Platform.select({ ios: 18, android: 11 }) 
    },
    headerTitle: { 
        color: '#64748B', 
        fontWeight: '600', 
        fontSize: Platform.select({ ios: 15, android: 11 }), 
        letterSpacing: 1.1 
    },
    seeAllText: { 
        color: '#C8E62E', 
        fontSize: Platform.select({ ios: 15, android: 11 }), 
        fontWeight: '500', 
        letterSpacing: 1.1 
    },
    scrollContent: { 
        paddingHorizontal: Platform.select({ ios: 26, android: 20 }), 
        gap: Platform.select({ ios: 18, android: 13 }) 
    },
    loadingCard: { 
        width: Platform.select({ ios: 176, android: 132 }), 
        height: Platform.select({ ios: 132, android: 100 }), 
        backgroundColor: 'rgba(26, 41, 66, 0.35)', 
        borderRadius: 16, 
        borderWidth: 1, 
        borderColor: 'rgba(42, 59, 85, 0.35)', 
        padding: Platform.select({ ios: 18, android: 11 }), 
        justifyContent: 'space-between' 
    },
    shimmerIcon: { 
        width: Platform.select({ ios: 44, android: 31 }), 
        height: Platform.select({ ios: 44, android: 31 }), 
        borderRadius: 22, 
        backgroundColor: 'rgba(255,255,255,0.05)' 
    },
    shimmerLine: { width: '60%', height: 11, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.05)' },
    card: { 
        minWidth: Platform.select({ ios: 176, android: 132 }), 
        backgroundColor: 'rgba(26, 41, 66, 0.35)', 
        padding: Platform.select({ ios: 18, android: 11 }), 
        borderRadius: 16, 
        borderWidth: 1, 
        borderColor: 'rgba(42, 59, 85, 0.35)' 
    },
    cardHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 11 },
    coinIcon: { 
        width: Platform.select({ ios: 44, android: 31 }), 
        height: Platform.select({ ios: 44, android: 31 }), 
        borderRadius: 22, 
        backgroundColor: '#0F1B2D' 
    },
    badge: { 
        flexDirection: 'row', 
        alignItems: 'center', 
        paddingHorizontal: 7, 
        paddingVertical: 2, 
        borderRadius: 6 
    },
    badgePositive: { backgroundColor: 'rgba(34, 197, 94, 0.1)' },
    badgeNegative: { backgroundColor: 'rgba(239, 68, 68, 0.1)' },
    badgeText: { fontSize: Platform.select({ ios: 13, android: 10 }), fontWeight: '600' },
    textPositive: { color: '#22C55E' },
    textNegative: { color: '#EF4444' },
    cardFooter: { marginTop: 7 },
    symbolText: { 
        color: '#8A95A7', 
        fontSize: Platform.select({ ios: 13, android: 10 }), 
        fontWeight: '600', 
        marginBottom: 2, 
        textTransform: 'uppercase' 
    },
    priceText: { 
        color: 'white', 
        fontWeight: 'bold', 
        fontSize: Platform.select({ ios: 20, android: 15 }), 
        letterSpacing: -0.5 
    }
});