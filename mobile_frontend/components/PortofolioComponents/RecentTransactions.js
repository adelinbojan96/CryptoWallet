import React, { useEffect, useRef } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Animated } from 'react-native';
import { ArrowUpRight, ArrowDownLeft, Send } from 'lucide-react-native';

const transactions = [
    {
        id: 1,
        type: 'bought',
        title: 'Bought Bitcoin',
        amount: '+0.05 BTC',
        date: 'Feb 14, 2026',
        icon: ArrowDownLeft,
        color: '#22C55E',
    },
    {
        id: 2,
        type: 'sent',
        title: 'Sent Ethereum',
        amount: '-1.2 ETH',
        date: 'Feb 12, 2026',
        icon: Send,
        color: '#EF4444',
    },
    {
        id: 3,
        type: 'received',
        title: 'Received Solana',
        amount: '+5.0 SOL',
        date: 'Feb 10, 2026',
        icon: ArrowDownLeft,
        color: '#22C55E',
    },
    {
        id: 4,
        type: 'sold',
        title: 'Sold Polygon',
        amount: '-200 MATIC',
        date: 'Feb 08, 2026',
        icon: ArrowUpRight,
        color: '#EF4444',
    },
];

export function RecentTransactions() {
    const anims = useRef(transactions.map(() => ({
        opacity: new Animated.Value(0),
        translateY: new Animated.Value(10),
    }))).current;

    useEffect(() => {
        const animations = transactions.map((_, index) => {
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

        setTimeout(() => {
            Animated.stagger(70, animations).start();
        }, 200);
    }, []);

    return (
        <View style={styles.container}>
            <View style={styles.header}>
                <Text style={styles.headerTitle}>
                    Recent Transactions
                </Text>
                <TouchableOpacity>
                    <Text style={styles.viewAllText}>
                        View All
                    </Text>
                </TouchableOpacity>
            </View>

            <View style={styles.list}>
                {transactions.map((tx, index) => (
                    <Animated.View
                        key={tx.id}
                        style={[
                            styles.transactionItem,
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
                                        { backgroundColor: `${tx.color}20` }
                                    ]}
                                >
                                    <tx.icon
                                        size={20}
                                        color={tx.color}
                                    />
                                </View>
                                <View>
                                    <Text style={styles.txTitle}>{tx.title}</Text>
                                    <Text style={styles.txDate}>{tx.date}</Text>
                                </View>
                            </View>

                            <View style={styles.rightContent}>
                                <Text
                                    style={[
                                        styles.amountText,
                                        tx.type === 'received' || tx.type === 'bought'
                                            ? styles.textPositive
                                            : styles.textWhite
                                    ]}
                                >
                                    {tx.amount}
                                </Text>
                                <Text style={styles.typeText}>
                                    {tx.type}
                                </Text>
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
        paddingBottom: 96,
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
    viewAllText: {
        color: '#C8E62E',
        fontSize: 14,
        fontWeight: '500',
    },
    list: {
        gap: 12,
    },
    transactionItem: {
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
    },
    txTitle: {
        color: 'white',
        fontWeight: '500',
    },
    txDate: {
        color: '#8A95A7',
        fontSize: 12,
        marginTop: 2,
    },
    rightContent: {
        alignItems: 'flex-end',
    },
    amountText: {
        fontWeight: '500',
    },
    textPositive: {
        color: '#22C55E',
    },
    textWhite: {
        color: 'white',
    },
    typeText: {
        color: '#8A95A7',
        fontSize: 12,
        textTransform: 'capitalize',
        marginTop: 2,
    },
});