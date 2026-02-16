import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { TrendingUp } from 'lucide-react-native';

export function ValueCard() {
    return (
        <View style={styles.container}>
            <View style={styles.card}>
                <View style={styles.statsRow}>
                    <View style={styles.statColumn}>
                        <Text style={styles.label}>
                            Amount Invested
                        </Text>
                        <Text style={styles.valueText}>
                            $10,200.00
                        </Text>
                    </View>

                    <View style={styles.divider} />

                    <View style={styles.statColumn}>
                        <Text style={styles.label}>
                            Profit
                        </Text>
                        <Text style={[styles.valueText, styles.profitText]}>
                            +$2,285.32
                        </Text>
                        <View style={styles.trendContainer}>
                            <TrendingUp color="#22C55E" size={12} />
                            <Text style={styles.trendText}>
                                +22.4%
                            </Text>
                        </View>
                    </View>
                </View>

                <View style={styles.progressBar}>
                    <View style={[styles.progressSegment, { backgroundColor: '#F7931A', flex: 0.45 }]} />
                    <View style={[styles.progressSegment, { backgroundColor: '#627EEA', flex: 0.25 }]} />
                    <View style={[styles.progressSegment, { backgroundColor: '#14F195', flex: 0.15 }]} />
                    <View style={[styles.progressSegment, { backgroundColor: '#8247E5', flex: 0.15 }]} />
                </View>

                <View style={styles.legendContainer}>
                    <LegendItem color="#F7931A" label="BTC 45%" />
                    <LegendItem color="#627EEA" label="ETH 25%" />
                    <LegendItem color="#14F195" label="SOL 15%" />
                    <LegendItem color="#8247E5" label="Others 15%" />
                </View>
            </View>
        </View>
    );
}

function LegendItem({ color, label }) {
    return (
        <View style={styles.legendItem}>
            <View
                style={[styles.legendDot, { backgroundColor: color }]}
            />
            <Text style={styles.legendLabel}>{label}</Text>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        paddingHorizontal: 24,
        marginBottom: 16,
    },
    card: {
        backgroundColor: '#1A2942',
        borderRadius: 24,
        padding: 24,
        borderWidth: 1,
        borderColor: 'rgba(42, 59, 85, 0.5)',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.1,
        shadowRadius: 10,
        elevation: 4,
    },
    statsRow: {
        flexDirection: 'row',
        gap: 16,
        marginBottom: 24,
    },
    statColumn: {
        flex: 1,
    },
    divider: {
        width: 1,
        backgroundColor: '#2A3B55',
    },
    label: {
        color: '#8A95A7',
        fontWeight: '500',
        fontSize: 12,
        marginBottom: 4,
    },
    valueText: {
        fontSize: 20,
        fontWeight: 'bold',
        color: 'white',
        letterSpacing: -0.5,
    },
    profitText: {
        color: '#22C55E',
    },
    trendContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        marginTop: 4,
    },
    trendText: {
        color: '#22C55E',
        fontSize: 12,
        fontWeight: '600',
    },
    progressBar: {
        height: 12,
        width: '100%',
        backgroundColor: '#0F1B2D',
        borderRadius: 999,
        flexDirection: 'row',
        overflow: 'hidden',
        marginBottom: 16,
    },
    progressSegment: {
        height: '100%',
    },
    legendContainer: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 12,
    },
    legendItem: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },
    legendDot: {
        width: 8,
        height: 8,
        borderRadius: 4,
    },
    legendLabel: {
        color: '#8A95A7',
        fontSize: 12,
        fontWeight: '500',
    },
});