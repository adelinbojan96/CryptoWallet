import React, { useEffect, useState } from 'react';
import { View, Text, FlatList, TouchableOpacity, Image, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft } from 'lucide-react-native';
import { useNavigation } from '@react-navigation/native';
import { useLivePrices } from '../../assets/hooks/useLivePrices';
import AsyncStorage from '@react-native-async-storage/async-storage';

export default function AllAssetsScreen({ route }) {
    const { assets } = route.params || { assets: [] };
    const navigation = useNavigation();
    const livePricesMap = useLivePrices('ALL');
    const [cachedLivePrices, setCachedLivePrices] = useState({});

    useEffect(() => {
        AsyncStorage.getItem('@live_prices_cache').then(saved => {
            if (saved) setCachedLivePrices(JSON.parse(saved));
        });
    }, []);

    const hasLivePrices = Object.keys(livePricesMap).length > 0;
    const activePricesMap = hasLivePrices ? livePricesMap : cachedLivePrices;

    const renderItem = ({ item: asset }) => {
        const liveCoin = Object.values(activePricesMap).find(
            c => c.symbol?.toLowerCase() === asset.symbol?.toLowerCase()
        );

        const isPositive = liveCoin ? liveCoin.price_change_percentage_24h >= 0 : true;

        return (
            <TouchableOpacity
                style={styles.card}
                onPress={() => navigation.navigate('CoinView', { coin: liveCoin || asset })}
            >
                <View style={styles.cardHeader}>
                    {liveCoin?.image ? (
                        <Image source={{ uri: liveCoin.image }} style={styles.coinIcon} />
                    ) : (
                        <View style={[styles.iconFallback, { backgroundColor: asset.color || '#334155' }]}>
                            <Text style={styles.fallbackText}>{asset.symbol ? asset.symbol[0] : '?'}</Text>
                        </View>
                    )}
                    <View style={[
                        styles.badge,
                        isPositive ? styles.badgePositive : styles.badgeNegative
                    ]}>
                        <Text style={[
                            styles.badgeText,
                            isPositive ? styles.textPositive : styles.textNegative
                        ]}>
                            {liveCoin ? `${isPositive ? '+' : ''}${liveCoin.price_change_percentage_24h?.toFixed(2)}%` : '--'}
                        </Text>
                    </View>
                </View>

                <View style={styles.cardBody}>
                    <Text style={styles.coinSymbol}>{asset.symbol}</Text>
                    <Text style={styles.assetAmount}>{(asset.balance || 0).toFixed(4)}</Text>
                    <Text style={styles.price}>
                        ${(asset.usd_value || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </Text>
                </View>
            </TouchableOpacity>
        );
    };

    return (
        <View style={styles.container}>
            <SafeAreaView edges={['top']} style={styles.safeArea}>
                <View style={styles.header}>
                    <TouchableOpacity 
                        onPress={() => {
                            if (navigation.canGoBack()) {
                                navigation.goBack();
                            } else {
                                navigation.navigate('HomeDashboard');
                            }
                        }}
                    >
                        <ArrowLeft color="white" size={24} />
                    </TouchableOpacity>
                    <Text style={styles.headerTitle}>My Assets</Text>
                    <View style={{ width: 24 }} />
                </View>

                <FlatList
                    data={assets}
                    keyExtractor={(item) => item.token_id.toString()}
                    renderItem={renderItem}
                    contentContainerStyle={styles.listContent}
                    columnWrapperStyle={styles.columnWrapper}
                    numColumns={2}
                    showsVerticalScrollIndicator={false}
                    ListEmptyComponent={
                        <Text style={styles.emptyText}>No assets found in your vault.</Text>
                    }
                />
            </SafeAreaView>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#0F1B2D' },
    safeArea: { flex: 1 },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 24,
        paddingVertical: 16,
        borderBottomWidth: 1,
        borderBottomColor: '#1A2942',
    },
    headerTitle: { fontSize: 18, fontWeight: '600', color: 'white' },
    listContent: { padding: 24, gap: 16 },
    columnWrapper: { gap: 16 },
    card: {
        flex: 1,
        backgroundColor: '#1A2942',
        borderRadius: 16,
        padding: 16,
        borderWidth: 1,
        borderColor: 'rgba(42, 59, 85, 0.5)',
    },
    cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 },
    coinIcon: { width: 36, height: 36, borderRadius: 18 },
    iconFallback: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
    fallbackText: { color: 'white', fontWeight: 'bold' },
    badge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
    badgePositive: { backgroundColor: 'rgba(34, 197, 94, 0.1)' },
    badgeNegative: { backgroundColor: 'rgba(239, 68, 68, 0.1)' },
    badgeText: { fontSize: 10, fontWeight: '600' },
    cardBody: { gap: 2 },
    coinSymbol: { color: '#8A95A7', fontSize: 11, fontWeight: '700' },
    assetAmount: { color: 'white', fontSize: 13, fontWeight: '500' },
    price: { color: '#C8E62E', fontWeight: '700', fontSize: 16, marginTop: 4 },
    textPositive: { color: '#22C55E' },
    textNegative: { color: '#EF4444' },
    emptyText: { color: '#8A95A7', textAlign: 'center', marginTop: 50 }
});