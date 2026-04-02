//TO DO: to be reseen and reevaluated

import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { TrendingUp, TrendingDown } from 'lucide-react-native';
import { usePortfolioStats } from '../../assets/hooks/usePortfolioStats';

export function ValueCard({ data }) {
    if (!data) return null;

    const isProfitPositive = data.profit_usd >= 0;
    const TrendIcon = isProfitPositive ? TrendingUp : TrendingDown;
    const trendColor = isProfitPositive ? '#22C55E' : '#EF4444';
    const sign = isProfitPositive ? '+' : '';

    return (
        <View style={styles.container}>
            <View style={styles.card}>
                <View style={styles.statsRow}>
                    <View style={styles.statColumn}>
                        <Text style={styles.label}>Current Amount</Text>
                        <Text style={styles.valueText}>
                            ${data.total_crypto_usd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </Text>
                    </View>

                    <View style={styles.divider} />

                    <View style={styles.statColumn}>
                        <Text style={styles.label}>Profit / Loss</Text>
                        <Text style={[styles.valueText, { color: trendColor }]}>
                            {sign}${data.profit_usd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </Text>
                        <View style={styles.trendContainer}>
                            <TrendIcon color={trendColor} size={12} />
                            <Text style={[styles.trendText, { color: trendColor }]}>
                                {sign}{data.profit_percentage.toFixed(2)}%
                            </Text>
                        </View>
                    </View>
                </View>

                <View style={styles.progressBar}>
                    {data.assets.map((asset) => (
                        <View
                            key={`bar-${asset.token_id}`}
                            style={[styles.progressSegment, { backgroundColor: asset.color, flex: asset.percentage / 100 }]}
                        />
                    ))}
                </View>

                <View style={styles.legendContainer}>
                    {data.assets.map((asset) => (
                        <LegendItem
                            key={`legend-${asset.token_id}`}
                            color={asset.color}
                            label={`${asset.ticker} ${asset.percentage.toFixed(0)}%`}
                        />
                    ))}
                </View>
            </View>
        </View>
    );
}

function LegendItem({ color, label }) {
    return (
        <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: color }]} />
            <Text style={styles.legendLabel}>{label}</Text>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { paddingHorizontal: 24, marginBottom: 16, paddingTop: 90},
    card: { backgroundColor: '#1A2942', borderRadius: 24, padding: 24, borderWidth: 1, borderColor: 'rgba(42, 59, 85, 0.5)', shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.1, shadowRadius: 10, elevation: 4 },
    statsRow: { flexDirection: 'row', gap: 16, marginBottom: 24 },
    statColumn: { flex: 1 },
    divider: { width: 1, backgroundColor: '#2A3B55' },
    label: { color: '#8A95A7', fontWeight: '500', fontSize: 12, marginBottom: 4 },
    valueText: { fontSize: 20, fontWeight: 'bold', color: 'white', letterSpacing: -0.5 },
    trendContainer: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
    trendText: { fontSize: 12, fontWeight: '600' },
    progressBar: { height: 12, width: '100%', backgroundColor: '#0F1B2D', borderRadius: 999, flexDirection: 'row', overflow: 'hidden', marginBottom: 16 },
    progressSegment: { height: '100%' },
    legendContainer: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
    legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    legendDot: { width: 8, height: 8, borderRadius: 4 },
    legendLabel: { color: '#8A95A7', fontSize: 12, fontWeight: '500' }
});