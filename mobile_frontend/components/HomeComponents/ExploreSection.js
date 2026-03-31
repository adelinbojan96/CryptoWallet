import React, { useState, useMemo } from 'react';
import { View, Text, TouchableOpacity, Image, FlatList, StyleSheet, Platform } from 'react-native';
import { TrendingUp, TrendingDown, ChevronUp, ChevronDown } from 'lucide-react-native';
import { useLivePrices } from '../useLivePrices';
import { useNavigation } from "@react-navigation/native";

const categories = ['Price', 'Change', 'Volume'];

export function ExploreSection({ listHeader, onScroll, scrollEventThrottle }) {
    const navigation = useNavigation();
    const [activeTab, setActiveTab] = useState('Price');
    // 'desc' = normal (High to Low), 'asc' = reversed (Low to High)
    const [sortDirection, setSortDirection] = useState('desc');
    const livePricesMap = useLivePrices('ALL');

    const handleTabPress = (cat) => {
        if (activeTab === cat) {
            // Tapping the same button toggles direction
            setSortDirection(prev => (prev === 'desc' ? 'asc' : 'desc'));
        } else {
            // Tapping a new button resets to default descending
            setActiveTab(cat);
            setSortDirection('desc');
        }
    };

    const coinList = useMemo(() => {
        const coins = Object.values(livePricesMap);

        return coins.sort((a, b) => {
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
    }, [livePricesMap, activeTab, sortDirection]);

    const renderCoinItem = ({ item: coin }) => {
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
                            ${coin.current_price?.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </Text>
                        <View style={styles.changeContainer}>
                            {isPositive ? (
                                <TrendingUp color="#22C55E" size={12} />
                            ) : (
                                <TrendingDown color="#EF4444" size={12} />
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
            {coinList.length === 0 ? (
                <View style={styles.loadingContainer}>
                    <Text style={styles.loadingText}>Syncing with blockchain nodes...</Text>
                </View>
            ) : (
                <FlatList
                    data={coinList}
                    renderItem={renderCoinItem}
                    keyExtractor={(item) => item.id}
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
                                    <Text style={styles.headerTitle}>Explore Market</Text>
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
                                                            ? <ChevronDown size={12} color="#0F1B2D" />
                                                            : <ChevronUp size={12} color="#0F1B2D" />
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
                    scrollEventThrottle={scrollEventThrottle}
                />
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
    },
    loadingContainer: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        marginTop: 40,
    },
    loadingText: {
        color: '#8A95A7',
    },
    listContent: {
        paddingBottom: 110,
    },
    coinItem: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: 12,
        marginBottom: 12,
        marginHorizontal: 24,
        borderRadius: 12,
        backgroundColor: '#0F1B2D',
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.1,
        shadowRadius: 4,
        elevation: 3,
    },
    coinLeft: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 16,
    },
    coinImage: {
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: '#1A2942',
    },
    coinName: {
        color: 'white',
        fontWeight: '600',
        fontSize: 15,
    },
    coinSymbol: {
        color: '#8A95A7',
        fontSize: 12,
        textTransform: 'uppercase',
        fontWeight: '500',
    },
    coinRight: {
        alignItems: 'flex-end',
    },
    coinPrice: {
        color: 'white',
        fontWeight: '600',
        fontSize: 15,
    },
    changeContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'flex-end',
        gap: 4,
        marginTop: 2,
    },
    changeText: {
        fontSize: 12,
        fontWeight: '500',
    },
    textPositive: {
        color: '#22C55E',
    },
    textNegative: {
        color: '#EF4444',
    },
    headerContainer: {
        paddingHorizontal: 24,
        marginTop: 16,
    },
    filterRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 24,
    },
    headerTitle: {
        color: 'white',
        fontWeight: '700',
        fontSize: 14,
    },
    tabsContainer: {
        flexDirection: 'row',
        gap: 8,
    },
    tab: {
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: 20,
    },
    tabActive: {
        backgroundColor: '#C8E62E',
    },
    tabInactive: {
        backgroundColor: 'rgba(255, 255, 255, 0.05)',
    },
    tabContent: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
    },
    tabText: {
        fontSize: 12,
        fontWeight: '600',
    },
    tabTextActive: {
        color: '#0F1B2D',
    },
    tabTextInactive: {
        color: '#8A95A7',
    },
});