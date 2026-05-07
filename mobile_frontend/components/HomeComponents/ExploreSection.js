import React, { useState, useMemo, useEffect } from 'react';
import { View, Text, TouchableOpacity, Image, FlatList, StyleSheet, Platform } from 'react-native';
import { TrendingUp, TrendingDown, ChevronUp, ChevronDown } from 'lucide-react-native';
import { useLivePrices } from '../../assets/hooks/useLivePrices';
import { useNavigation } from "@react-navigation/native";
import AsyncStorage from '@react-native-async-storage/async-storage'; 

const categories = ['Price', 'Change', 'Volume'];

export function ExploreSection({ listHeader, onScroll, scrollEventThrottle }) {
    const navigation = useNavigation();
    const [activeTab, setActiveTab] = useState('Price');
    const [sortDirection, setSortDirection] = useState('desc');
    const livePricesMap = useLivePrices('ALL');

    const [cachedExplore, setCachedExplore] = useState(new Array(10).fill(null));

    useEffect(() => {
        const loadCache = async () => {
            try {
                const saved = await AsyncStorage.getItem('@explore_market_cache');
                if (saved) setCachedExplore(JSON.parse(saved));
            } catch (e) {
                console.log("No explore cache yet");
            }
        };
        loadCache();
    }, []);

    const handleTabPress = (cat) => {
        if (activeTab === cat) {
            setSortDirection(prev => (prev === 'desc' ? 'asc' : 'desc'));
        } else {
            setActiveTab(cat);
            setSortDirection('desc');
        }
    };

    const coinList = useMemo(() => {
        const coins = Object.values(livePricesMap).filter(c => c && c.current_price > 0);

        if (coins.length < 15) {
            return cachedExplore;
        }

        const sorted = [...coins].sort((a, b) => {
            let valA, valB;
            switch (activeTab) {
                case 'Price':
                    valA = a.current_price || 0;
                    valB = b.current_price || 0;
                    break;
                case 'Change':
                    valA = a.price_change_percentage_24h || 0;
                    valB = b.price_change_percentage_24h || 0;
                    break;
                case 'Volume':
                    valA = a.total_volume || 0;
                    valB = b.total_volume || 0;
                    break;
                default:
                    return 0;
            }
            return sortDirection === 'desc' ? valB - valA : valA - valB;
        });

        AsyncStorage.setItem('@explore_market_cache', JSON.stringify(sorted.slice(0, 20)));
        return sorted;
    }, [livePricesMap, activeTab, sortDirection, cachedExplore]);

    const renderCoinItem = ({ item: coin, index }) => {
        if (!coin) {
            return (
                <View style={styles.coinItemPlaceholder}>
                    <View style={styles.coinLeft}>
                        <View style={styles.shimmerImage} />
                        <View style={{ gap: 6 }}>
                            <View style={styles.shimmerLineLong} />
                            <View style={styles.shimmerLineShort} />
                        </View>
                    </View>
                    <View style={styles.coinRight}>
                        <View style={styles.shimmerLinePrice} />
                    </View>
                </View>
            );
        }

        const isPositive = coin.price_change_percentage_24h >= 0;

        return (
            <TouchableOpacity onPress={() => navigation.navigate('CoinView', { coin: coin })}>
                <View style={styles.coinItem}>
                    <View style={styles.coinLeft}>
                        <Image
                            source={{ uri: coin.image || 'https://via.placeholder.com/40' }}
                            style={styles.coinImage}
                        />
                        <View>
                            <Text style={styles.coinName}>{coin.name}</Text>
                            <Text style={styles.coinSymbol}>{coin.symbol}</Text>
                        </View>
                    </View>

                    <View style={styles.coinRight}>
                        <Text style={styles.coinPrice}>
                            ${coin.current_price?.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </Text>
                        <View style={styles.changeContainer}>
                            {isPositive ? (
                                <TrendingUp color="#22C55E" size={Platform.select({ ios: 12, android: 10 })} />
                            ) : (
                                <TrendingDown color="#EF4444" size={Platform.select({ ios: 12, android: 10 })} />
                            )}
                            <Text style={[
                                styles.changeText,
                                isPositive ? styles.textPositive : styles.textNegative
                            ]}>
                                {coin.price_change_percentage_24h?.toFixed(2)}%
                            </Text>
                        </View>
                    </View>
                </View>
            </TouchableOpacity>
        );
    };

    return (
        <View style={styles.container}>
            <FlatList
                data={coinList}
                renderItem={renderCoinItem}
                keyExtractor={(item, index) => item?.id || `explore-loading-${index}`}
                showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.listContent}
                initialNumToRender={10}
                maxToRenderPerBatch={10}
                windowSize={5}
                ListHeaderComponent={
                    <>
                        {listHeader}
                        <View style={styles.headerContainer}>
                            <View style={styles.filterRow}>
                                <Text style={styles.headerTitle}>
                                    {Platform.select({ ios: "Explore Market", android: "Market" })}
                                </Text>
                                <View style={styles.tabsContainer}>
                                    {categories.map((cat) => (
                                        <TouchableOpacity
                                            key={cat}
                                            onPress={() => handleTabPress(cat)}
                                            style={[
                                                styles.tab,
                                                activeTab === cat ? styles.tabActive : styles.tabInactive
                                            ]}
                                        >
                                            <View style={styles.tabContent}>
                                                <Text style={[
                                                    styles.tabText,
                                                    activeTab === cat ? styles.tabTextActive : styles.tabTextInactive
                                                ]}>
                                                    {cat}
                                                </Text>
                                                {activeTab === cat && (
                                                    sortDirection === 'desc'
                                                        ? <ChevronDown size={Platform.select({ ios: 12, android: 10 })} color="#0F1B2D" />
                                                        : <ChevronUp size={Platform.select({ ios: 12, android: 10 })} color="#0F1B2D" />
                                                )}
                                            </View>
                                        </TouchableOpacity>
                                    ))}
                                </View>
                            </View>
                        </View>
                    </>
                }
                onScroll={onScroll}
                scrollEventThrottle={16}
            />
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    coinItemPlaceholder: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: Platform.select({ ios: 12, android: 8 }),
        marginBottom: Platform.select({ ios: 12, android: 8 }),
        marginHorizontal: Platform.select({ ios: 24, android: 18 }),
        borderRadius: 12,
        backgroundColor: 'rgba(26, 41, 66, 0.4)',
        borderWidth: 1,
        borderColor: 'rgba(42, 59, 85, 0.2)',
    },
    shimmerImage: { 
        width: Platform.select({ ios: 40, android: 32 }), 
        height: Platform.select({ ios: 40, android: 32 }), 
        borderRadius: 20, 
        backgroundColor: 'rgba(255, 255, 255, 0.05)' 
    },
    shimmerLineLong: { width: 80, height: 12, borderRadius: 4, backgroundColor: 'rgba(255, 255, 255, 0.05)' },
    shimmerLineShort: { width: 40, height: 10, borderRadius: 4, backgroundColor: 'rgba(255, 255, 255, 0.05)' },
    shimmerLinePrice: { width: 60, height: 14, borderRadius: 4, backgroundColor: 'rgba(255, 255, 255, 0.05)' },
    
    listContent: { paddingBottom: 110 },
    coinItem: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: Platform.select({ ios: 12, android: 8 }),
        marginBottom: Platform.select({ ios: 12, android: 8 }),
        marginHorizontal: Platform.select({ ios: 24, android: 18 }),
        borderRadius: 12,
        backgroundColor: '#0F1B2D',
        borderWidth: 1,
        borderColor: 'rgba(42, 59, 85, 0.3)',
    },
    coinLeft: { flexDirection: 'row', alignItems: 'center', gap: Platform.select({ ios: 16, android: 12 }) },
    coinImage: { 
        width: Platform.select({ ios: 40, android: 32 }), 
        height: Platform.select({ ios: 40, android: 32 }), 
        borderRadius: 20, 
        backgroundColor: '#1A2942' 
    },
    coinName: { 
        color: 'white', 
        fontWeight: '600', 
        fontSize: Platform.select({ ios: 15, android: 13 }) 
    },
    coinSymbol: { 
        color: '#8A95A7', 
        fontSize: Platform.select({ ios: 12, android: 10 }), 
        textTransform: 'uppercase', 
        fontWeight: '500' 
    },
    coinRight: { alignItems: 'flex-end' },
    coinPrice: { 
        color: 'white', 
        fontWeight: '600', 
        fontSize: Platform.select({ ios: 15, android: 12 }) 
    },
    changeContainer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4, marginTop: 2 },
    changeText: { 
        fontSize: Platform.select({ ios: 12, android: 10 }), 
        fontWeight: '500' 
    },
    textPositive: { color: '#22C55E' },
    textNegative: { color: '#EF4444' },
    headerContainer: { paddingHorizontal: 24, marginTop: 16 },
    filterRow: { 
        flexDirection: 'row', 
        alignItems: 'center', 
        justifyContent: 'space-between', 
        marginBottom: Platform.select({ ios: 24, android: 16 }) 
    },
    headerTitle: { 
        color: '#64748B', 
        fontWeight: '600', 
        fontSize: Platform.select({ ios: 12, android: 12 }), 
        letterSpacing: 1.1 
    },
    tabsContainer: { flexDirection: 'row', gap: Platform.select({ ios: 8, android: 6 }) },
    tab: { 
        paddingHorizontal: Platform.select({ ios: 12, android: 10 }), 
        paddingVertical: Platform.select({ ios: 6, android: 4 }), 
        borderRadius: 20 
    },
    tabActive: { backgroundColor: '#C8E62E' },
    tabInactive: { backgroundColor: 'rgba(255, 255, 255, 0.05)' },
    tabContent: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    tabText: { 
        fontSize: Platform.select({ ios: 12, android: 10 }), 
        fontWeight: '600' 
    },
    tabTextActive: { color: '#0F1B2D' },
    tabTextInactive: { color: '#8A95A7' },
});