import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Animated } from 'react-native';
import { ArrowUpRight, ArrowDownLeft } from 'lucide-react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useIsFocused } from '@react-navigation/native';

export function RecentTransactions() {
    const [transactions, setTransactions] = useState([]);
    const isFocused = useIsFocused();
    const anims = useRef([]).current;

    useEffect(() => {
        const loadTransactions = async () => {
            try {
                const saved = await AsyncStorage.getItem('session_txs');
                if (saved) {
                    setTransactions(JSON.parse(saved));
                }
            } catch (e) {
                console.log(e);
            }
        };
        if (isFocused) {
            loadTransactions();
        }
    }, [isFocused]);

    useEffect(() => {
        if (transactions.length > anims.length) {
            for (let i = anims.length; i < transactions.length; i++) {
                anims.push({
                    opacity: new Animated.Value(0),
                    translateY: new Animated.Value(10),
                });
            }
        }

        const animations = transactions.map((_, index) => {
            if (!anims[index]) return null;
            return Animated.parallel([
                Animated.timing(anims[index].opacity, { toValue: 1, duration: 300, useNativeDriver: true }),
                Animated.timing(anims[index].translateY, { toValue: 0, duration: 300, useNativeDriver: true }),
            ]);
        }).filter(Boolean);

        if (animations.length > 0) {
            setTimeout(() => {
                Animated.stagger(70, animations).start();
            }, 100);
        }
    }, [transactions]);

    const getTxDisplay = (type) => {
        if (type === 'bought' || type === 'received') {
            return { icon: ArrowDownLeft, color: '#22C55E' };
        }
        return { icon: ArrowUpRight, color: '#EF4444' };
    };

    const clearHistory = async () => {
        await AsyncStorage.removeItem('session_txs');
        setTransactions([]);
    };

    return (
        <View style={styles.container}>
            {transactions.length > 0 && (
                <>
                    <View style={styles.header}>
                        <Text style={styles.headerTitle}>Recent Transactions</Text>
                        <TouchableOpacity onPress={clearHistory}>
                            <Text style={styles.viewAllText}>Clear</Text>
                        </TouchableOpacity>
                    </View>

                    <View style={styles.list}>
                        {transactions.map((tx, index) => {
                            const { icon: Icon, color } = getTxDisplay(tx.type);
                            return (
                                <Animated.View
                                    key={tx.id}
                                    style={[
                                        styles.transactionItem,
                                        anims[index] ? { opacity: anims[index].opacity, transform: [{ translateY: anims[index].translateY }] } : {}
                                    ]}
                                >
                                    <TouchableOpacity activeOpacity={0.7} style={styles.touchableContent}>
                                        <View style={styles.leftContent}>
                                            <View style={[styles.iconContainer, { backgroundColor: `${color}20` }]}>
                                                <Icon size={20} color={color} />
                                            </View>
                                            <View>
                                                <Text style={styles.txTitle}>{tx.title}</Text>
                                                <Text style={styles.txDate}>{tx.date}</Text>
                                            </View>
                                        </View>
                                        <View style={styles.rightContent}>
                                            <Text style={[styles.amountText, (tx.type === 'received' || tx.type === 'bought') ? styles.textPositive : styles.textWhite]}>
                                                {tx.amount}
                                            </Text>
                                            <Text style={styles.typeText}>{tx.type}</Text>
                                        </View>
                                    </TouchableOpacity>
                                </Animated.View>
                            );
                        })}
                    </View>
                </>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    container: { paddingHorizontal: 24, paddingBottom: 96 },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 },
    headerTitle: { color: '#64748B', fontWeight: '600', fontSize: 14, letterSpacing: 1.1, },
    viewAllText: { color: '#C8E62E', fontSize: 14, fontWeight: '500', letterSpacing: 1.1 },
    list: { gap: 12 },
    transactionItem: { borderRadius: 12, backgroundColor: 'rgba(26, 41, 66, 0.3)', borderWidth: 1, borderColor: 'rgba(42, 59, 85, 0.3)', overflow: 'hidden' },
    touchableContent: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 12 },
    leftContent: { flexDirection: 'row', alignItems: 'center', gap: 16 },
    iconContainer: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
    txTitle: { color: 'white', fontWeight: '500' },
    txDate: { color: '#8A95A7', fontSize: 12, marginTop: 2 },
    rightContent: { alignItems: 'flex-end' },
    amountText: { fontWeight: '500' },
    textPositive: { color: '#22C55E' },
    textWhite: { color: 'white' },
    typeText: { color: '#8A95A7', fontSize: 12, textTransform: 'capitalize', marginTop: 2 }
});