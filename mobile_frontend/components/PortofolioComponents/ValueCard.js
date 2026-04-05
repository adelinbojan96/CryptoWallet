import React, { useMemo } from 'react';
import { View, Text, StyleSheet, Dimensions } from 'react-native';
import { LineChart } from 'react-native-chart-kit';
import { useLivePrices } from '../useLivePrices';

const screenWidth = Dimensions.get('window').width;

// ─── helpers ─────────────────────────────────────────────────────────────────

function formatUSD(n) {
    return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatPct(n) {
    return (n >= 0 ? '+' : '') + n.toFixed(2) + '%';
}

function formatAbsUSD(n) {
    const abs = Math.abs(n);
    if (abs >= 1_000_000) return '$' + (abs / 1_000_000).toFixed(2) + 'M';
    if (abs >= 1_000)     return '$' + (abs / 1_000).toFixed(2) + 'k';
    return '$' + abs.toFixed(2);
}

// Reduces array to `target` evenly-spaced points, always keeping first & last.
function downsample(arr, target = 80) {
    if (arr.length <= target) return arr;
    const result = [];
    const step = (arr.length - 1) / (target - 1);
    for (let i = 0; i < target; i++) {
        result.push(arr[Math.round(i * step)]);
    }
    return result;
}

// ─── ValueCard ───────────────────────────────────────────────────────────────

export function ValueCard({ data }) {
    const livePricesMap = useLivePrices('ALL');

    const derived = useMemo(() => {
        if (!data?.assets?.length) return null;

        const liveOf = (ticker) =>
            Object.values(livePricesMap).find(
                (c) => c.symbol?.toLowerCase() === ticker?.toLowerCase(),
            );

        // ── Build combined portfolio value sparkline (weighted by current balance) ──
        let maxLen = 0;
        data.assets.forEach((a) => {
            const len = liveOf(a.ticker)?.sparkline_in_7d?.price?.length ?? 0;
            if (len > maxLen) maxLen = len;
        });

        let rawPrices = [];
        if (maxLen > 0) {
            rawPrices = new Array(maxLen).fill(0);
            data.assets.forEach((a) => {
                const sp = liveOf(a.ticker)?.sparkline_in_7d?.price;
                if (!sp) return;
                const diff = maxLen - sp.length;
                for (let i = 0; i < sp.length; i++) {
                    rawPrices[i + diff] += (a.balance_crypto ?? 0) * sp[i];
                }
            });
        }

        const currentTotal = data.total_crypto_usd ?? 0;

        // Pin last point to live total so the chart always ends exactly at the displayed value.
        if (rawPrices.length > 0) rawPrices[rawPrices.length - 1] = currentTotal;
        else rawPrices = [currentTotal, currentTotal];

        // ── P&L vs. 7d ago (price-movement of current holdings only) ──
        const baseValue = rawPrices[0];
        const profitAbs = currentTotal - baseValue;
        const profitPct = baseValue !== 0 ? (profitAbs / baseValue) * 100 : 0;
        const isProfit  = profitAbs >= 0;

        // ── Convert to delta series: shows P&L, not raw portfolio $ ──
        const deltaSeries = downsample(
            rawPrices.map((v) => v - baseValue),
            80,
        );

        // chart-kit clips values below 0 — shift the whole series up if needed.
        const minVal    = Math.min(...deltaSeries);
        const offset    = minVal < 0 ? Math.abs(minVal) : 0;
        const chartData = deltaSeries.map((v) => Math.max(v + offset, 0));

        // Pass empty labels — we render our own X-axis row below the chart.
        const chartLabels = new Array(chartData.length).fill('');

        return { currentTotal, profitAbs, profitPct, isProfit, chartData, chartLabels };
    }, [data, livePricesMap]);

    if (!derived) return null;

    const { currentTotal, profitAbs, profitPct, isProfit, chartData, chartLabels } = derived;

    const accentColor = isProfit ? '#4ADE80' : '#F87171';
    const accentRgb   = isProfit ? '74,222,128' : '248,113,113';

    const chartConfig = {
        backgroundGradientFromOpacity : 0,
        backgroundGradientToOpacity   : 0,
        color       : (opacity = 1) => `rgba(${accentRgb},${opacity})`,
        labelColor  : () => 'transparent',
        strokeWidth : 2,
        propsForDots: { r: '0' },
        propsForBackgroundLines: { strokeWidth: 0 },
        fillShadowGradientFrom        : accentColor,
        fillShadowGradientTo          : '#091628',
        fillShadowGradientFromOpacity : 0.28,
        fillShadowGradientToOpacity   : 0,
        decimalPlaces: 0,
    };

    return (
        <View style={styles.container}>
            <View style={styles.header}>
                <View>
                    <Text style={styles.labelMuted}>PORTFOLIO VALUE</Text>
                    <Text style={styles.totalValue} numberOfLines={1} adjustsFontSizeToFit>
                        {formatUSD(currentTotal)}
                    </Text>
                </View>

                <View style={[
                    styles.plPill,
                    { borderColor: accentColor + '55', backgroundColor: accentColor + '1A' },
                ]}>
                    <Text style={[styles.plPillText, { color: accentColor }]}>
                        {formatPct(profitPct)}
                    </Text>
                </View>
            </View>

            <View style={styles.plRow}>
                <Text style={[styles.plArrow, { color: accentColor }]}>
                    {isProfit ? '▲' : '▼'}
                </Text>
                <Text style={[styles.plAbs, { color: accentColor }]}>
                    {formatAbsUSD(profitAbs)}
                </Text>
                <Text style={styles.plLabel}>{isProfit ? "  Profit" : "  Loss"}</Text>
            </View>

            <View style={styles.chartWrapper}>
                <LineChart
                    data={{ labels: chartLabels, datasets: [{ data: chartData }] }}
                    width={screenWidth + 32}
                    height={130}
                    chartConfig={chartConfig}
                    bezier
                    style={styles.chart}
                    withInnerLines={false}
                    withOuterLines={false}
                    withDots={false}
                    withShadow
                    withHorizontalLabels={false}
                    withVerticalLabels={false}
                    fromZero={false}
                />

                <View style={styles.xAxisRow}>
                    <Text style={styles.xLabel}>7d ago</Text>
                    <Text style={styles.xLabel}>5d</Text>
                    <Text style={styles.xLabel}>3d</Text>
                    <Text style={styles.xLabel}>1d</Text>
                    <Text style={[styles.xLabel, { color: '#94A3B8' }]}>Now</Text>
                </View>
            </View>

            <View style={styles.divider} />
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        paddingTop: 60,
        marginBottom: 0,
    },

    header: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'flex-end',
        paddingHorizontal: 24,
        marginBottom: 4,
    },
    labelMuted: {
        color: '#64748B',
        fontSize: 11,
        fontWeight: '600',
        letterSpacing: 1.2,
        marginBottom: 4,
    },
    totalValue: {
        fontSize: 28,
        fontWeight: '800',
        color: '#F1F5F9',
        letterSpacing: -1.5,
    },
    plPill: {
        borderWidth: 1,
        borderRadius: 20,
        paddingHorizontal: 13,
        paddingVertical: 6,
        marginBottom: 6,
    },
    plPillText: {
        fontSize: 13,
        fontWeight: '700',
        letterSpacing: 0.2,
    },

    plRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 24,
        marginBottom: 14,
    },
    plArrow: {
        fontSize: 13,
        marginRight: 5,
    },
    plAbs: {
        fontSize: 18,
        fontWeight: '700',
        letterSpacing: -0.5,
    },
    plLabel: {
        color: '#475569',
        fontSize: 14,
        fontWeight: '400',
    },

    chartWrapper: {
        width: screenWidth,
        overflow: 'hidden',
    },
    chart: {
        paddingRight: 0,
        marginLeft: -16,   
        marginBottom: -20,
    },
    xAxisRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        paddingHorizontal: 20,
        marginTop: 6,
        marginBottom: 14,
    },
    xLabel: {
        color: '#475569',
        fontSize: 11,
        fontWeight: '500',
    },

    divider: {
        height: 1,
        backgroundColor: 'rgba(42,59,85,0.45)',
    },
});