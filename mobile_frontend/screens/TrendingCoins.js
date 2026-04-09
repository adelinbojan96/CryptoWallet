import React from 'react';
import { View, Text, FlatList, TouchableOpacity, Image, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft } from 'lucide-react-native';
import { useNavigation } from '@react-navigation/native';
import { useLivePrices } from '../assets/hooks/useLivePrices';

const ALL_COINS = ['bitcoin', 'ethereum', 'solana', 'cardano', 'polkadot', 'dogecoin', 'ripple', 'litecoin'];

export default function TrendingListScreen() {
    const navigation = useNavigation();
    const liveData = useLivePrices(ALL_COINS);

    const renderItem = ({ item: id }) => {
        const coin = liveData[id];
        if (!coin) return <View style={styles.cardPlaceholder} />;

        const isPositive = coin.price_change_percentage_24h >= 0;

        return (
            <TouchableOpacity style={styles.card} onPress={() => navigation.navigate('CoinView', { coin })}>
                <View style={styles.cardHeader}>
                    <Image source={{ uri: coin.image }} style={styles.coinIcon} />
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

                <View style={styles.cardBody}>
                    <Text style={styles.coinSymbol}>{coin.symbol.toUpperCase()}</Text>
                    <Text style={styles.coinName} numberOfLines={1}>{coin.name}</Text>
                    <Text style={styles.price}>
                        ${coin.current_price?.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </Text>
                </View>
            </TouchableOpacity>
        );
    };

    return (
        <View style={styles.container}>
            <SafeAreaView edges={['top']} style={styles.safeArea}>
                <View style={styles.header}>
                    <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
                        <ArrowLeft color="white" size={24} />
                    </TouchableOpacity>
                    <Text style={styles.headerTitle}>Trending Coins</Text>
                    <View style={{ width: 24 }} />
                </View>

                <FlatList
                    data={ALL_COINS}
                    keyExtractor={(item) => item}
                    renderItem={renderItem}
                    contentContainerStyle={styles.listContent}
                    columnWrapperStyle={styles.columnWrapper}
                    numColumns={2}
                    showsVerticalScrollIndicator={false}
                />
            </SafeAreaView>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#0F1B2D',
    },
    safeArea: {
        flex: 1,
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 24,
        paddingVertical: 16,
        borderBottomWidth: 1,
        borderBottomColor: '#1A2942',
    },
    headerTitle: {
        fontSize: 18,
        fontWeight: '600',
        color: 'white',
    },
    listContent: {
        padding: 24,
        gap: 16,
    },
    columnWrapper: {
        gap: 16,
    },
    cardPlaceholder: {
        flex: 1,
        height: 140,
    },
    card: {
        flex: 1,
        backgroundColor: '#1A2942',
        borderRadius: 16,
        padding: 16,
        borderWidth: 1,
        borderColor: 'rgba(42, 59, 85, 0.5)',
    },
    cardHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        marginBottom: 12,
    },
    coinIcon: {
        width: 40,
        height: 40,
        borderRadius: 20,
    },
    badge: {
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
    cardBody: {
        gap: 4,
    },
    coinSymbol: {
        color: '#8A95A7',
        fontSize: 12,
        fontWeight: '600',
    },
    coinName: {
        color: 'white',
        fontWeight: '500',
        fontSize: 14,
    },
    price: {
        color: 'white',
        fontWeight: '700',
        fontSize: 18,
        marginTop: 4,
    },
    textPositive: {
        color: '#22C55E',
    },
    textNegative: {
        color: '#EF4444',
    },
});