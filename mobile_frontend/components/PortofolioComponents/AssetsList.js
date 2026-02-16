import React, { useEffect, useRef } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Animated } from 'react-native';
import { TrendingUp, TrendingDown } from 'lucide-react-native';

const assets = [
    {
        id: 1,
        name: 'Bitcoin',
        ticker: 'BTC',
        amount: '0.285 BTC',
        value: '$12,326.25',
        change: '+1.2%',
        isPositive: true,
        color: '#F7931A',
    },
    {
        id: 2,
        name: 'Ethereum',
        ticker: 'ETH',
        amount: '2.5 ETH',
        value: '$5,712.85',
        change: '+0.8%',
        isPositive: true,
        color: '#627EEA',
    },
    {
        id: 3,
        name: 'Solana',
        ticker: 'SOL',
        amount: '15 SOL',
        value: '$1,476.75',
        change: '-2.4%',
        isPositive: false,
        color: '#14F195',
    },
    {
        id: 4,
        name: 'Chainlink',
        ticker: 'LINK',
        amount: '50 LINK',
        value: '$725.00',
        change: '+2.8%',
        isPositive: true,
        color: '#2A5ADA',
    },
    {
        id: 5,
        name: 'Polygon',
        ticker: 'MATIC',
        amount: '500 MATIC',
        value: '$410.00',
        change: '-1.1%',
        isPositive: false,
        color: '#8247E5',
    },
];

export function AssetsList() {
    const anims = useRef(assets.map(() => ({
        opacity: new Animated.Value(0),
        translateY: new Animated.Value(10),
    }))).current;

    useEffect(() => {
        const animations = assets.map((_, index) => {
            return Animated.parallel([
                Animated.timing(anims[index].opacity, {
                    toValue: 1,
                    duration: 300,
                    useNativeDriver: true,
                }),
                Animated.timing(anims[index].translateY, {
                    toValue: 0,
                    duration: 300,
                    useNativeDriver: true,
                }),
            ]);
        });

        Animated.stagger(70, animations).start();
    }, []);

    return (
        <View style={styles.container}>
            <View style={styles.header}>
                <Text style={styles.headerTitle}>Assets Owned</Text>
                <TouchableOpacity>
                    <Text style={styles.seeAllText}>See All</Text>
                </TouchableOpacity>
            </View>

            <View style={styles.list}>
                {assets.map((asset, index) => (
                    <Animated.View
                        key={asset.id}
                        style={[
                            styles.assetItem,
                            {
                                opacity: anims[index].opacity,
                                transform: [{ translateY: anims[index].translateY }],
                            },
                        ]}
                    >
                        <TouchableOpacity
                            activeOpacity={0.7}
                            style={styles.touchableContent}
                        >
                            <View style={styles.leftContent}>
                                <View
                                    style={[
                                        styles.iconContainer,
                                        { backgroundColor: asset.color }
                                    ]}
                                >
                                    <Text style={styles.tickerIconText}>
                                        {asset.ticker[0]}
                                    </Text>
                                </View>
                                <View>
                                    <Text style={styles.assetName}>{asset.name}</Text>
                                    <Text style={styles.assetAmount}>
                                        {asset.amount}
                                    </Text>
                                </View>
                            </View>

                            <View style={styles.rightContent}>
                                <Text style={styles.assetValue}>{asset.value}</Text>
                                <View style={styles.changeContainer}>
                                    {asset.isPositive ? (
                                        <TrendingUp color="#22C55E" size={12} />
                                    ) : (
                                        <TrendingDown color="#EF4444" size={12} />
                                    )}
                                    <Text
                                        style={[
                                            styles.changeText,
                                            asset.isPositive ? styles.textPositive : styles.textNegative
                                        ]}
                                    >
                                        {asset.change}
                                    </Text>
                                </View>
                            </View>
                        </TouchableOpacity>
                    </Animated.View>
                ))}
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        paddingHorizontal: 24,
        marginBottom: 32,
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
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
    list: {
        gap: 12,
    },
    assetItem: {
        borderRadius: 12,
        backgroundColor: 'rgba(26, 41, 66, 0.3)',
        borderWidth: 1,
        borderColor: 'rgba(42, 59, 85, 0.3)',
        overflow: 'hidden',
    },
    touchableContent: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: 12,
    },
    leftContent: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 16,
    },
    iconContainer: {
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: 'center',
        justifyContent: 'center',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.1,
        shadowRadius: 2,
        elevation: 2,
    },
    tickerIconText: {
        color: 'white',
        fontWeight: 'bold',
        fontSize: 14,
    },
    assetName: {
        color: 'white',
        fontWeight: '500',
        fontSize: 14,
    },
    assetAmount: {
        color: '#8A95A7',
        fontSize: 12,
        marginTop: 2,
    },
    rightContent: {
        alignItems: 'flex-end',
    },
    assetValue: {
        color: 'white',
        fontWeight: '500',
        fontSize: 14,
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
    },
    textPositive: {
        color: '#22C55E',
    },
    textNegative: {
        color: '#EF4444',
    },
});