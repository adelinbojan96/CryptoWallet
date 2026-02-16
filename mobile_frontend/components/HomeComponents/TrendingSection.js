import React from 'react';
import { View, Text, ScrollView, TouchableOpacity, Image, StyleSheet } from 'react-native';
import { TrendingUp, TrendingDown } from 'lucide-react-native';
import { useLivePrices } from '../useLivePrices';

const TRENDING_COINS = ['bitcoin', 'ethereum', 'solana', 'cardano', 'polkadot'];

export function TrendingSection() {
    const liveData = useLivePrices(TRENDING_COINS);

    return (
        <View style={styles.container}>
            <View style={styles.header}>
                <Text style={styles.headerTitle}>Trending Coins</Text>
                <TouchableOpacity>
                    <Text style={styles.seeAllText}>See All</Text>
                </TouchableOpacity>
            </View>

            <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.scrollContent}
            >
                {TRENDING_COINS.map((id) => {
                    const coin = liveData[id];

                    if (!coin) {
                        return (
                            <View key={id} style={styles.loadingCard}>
                                <Text style={styles.loadingText}>Loading {id}...</Text>
                            </View>
                        );
                    }

                    const isPositive = coin.price_change_percentage_24h >= 0;
                    const changeFormatted = `${coin.price_change_percentage_24h?.toFixed(2)}%`;

                    return (
                        <View key={id} style={styles.card}>
                            <View style={styles.cardHeader}>
                                <Image
                                    source={{ uri: coin.image }}
                                    style={styles.coinIcon}
                                />

                                <View style={[
                                    styles.badge,
                                    isPositive ? styles.badgePositive : styles.badgeNegative
                                ]}>
                                    {isPositive ? (
                                        <TrendingUp color="#22C55E" size={12} />
                                    ) : (
                                        <TrendingDown color="#EF4444" size={12} />
                                    )}
                                    <Text style={[
                                        styles.badgeText,
                                        isPositive ? styles.textPositive : styles.textNegative
                                    ]}>
                                        {changeFormatted}
                                    </Text>
                                </View>
                            </View>

                            <View style={styles.cardFooter}>
                                <Text style={styles.symbolText}>
                                    {coin.symbol}
                                </Text>
                                <Text style={styles.priceText}>
                                    ${coin.current_price?.toLocaleString()}
                                </Text>
                            </View>
                        </View>
                    );
                })}
            </ScrollView>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        marginBottom: 32,
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 24,
        marginBottom: 16,
    },
    headerTitle: {
        color: 'white',
        fontWeight: '600',
        fontSize: 18,
    },
    seeAllText: {
        color: '#C8E62E',
        fontSize: 14,
        fontWeight: '500',
    },
    scrollContent: {
        paddingHorizontal: 24,
        gap: 16,
    },
    loadingCard: {
        width: 160,
        height: 100,
        backgroundColor: '#1A2942',
        borderRadius: 16,
        alignItems: 'center',
        justifyContent: 'center',
    },
    loadingText: {
        color: '#8A95A7',
        fontSize: 12,
    },
    card: {
        minWidth: 160,
        backgroundColor: '#1A2942',
        padding: 16,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: 'rgba(42, 59, 85, 0.5)',
    },
    cardHeader: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        marginBottom: 12,
    },
    coinIcon: {
        width: 40,
        height: 40,
        borderRadius: 20,
    },
    badge: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: 8,
    },
    badgePositive: {
        backgroundColor: 'rgba(34, 197, 94, 0.1)',
    },
    badgeNegative: {
        backgroundColor: 'rgba(239, 68, 68, 0.1)',
    },
    badgeText: {
        fontSize: 12,
        fontWeight: '500',
    },
    textPositive: {
        color: '#22C55E',
    },
    textNegative: {
        color: '#EF4444',
    },
    cardFooter: {
        marginTop: 8,
    },
    symbolText: {
        color: '#8A95A7',
        fontSize: 12,
        fontWeight: '500',
        marginBottom: 4,
        textTransform: 'uppercase',
    },
    priceText: {
        color: 'white',
        fontWeight: 'bold',
        fontSize: 18,
    },
});