import React, { useMemo, useState, useEffect } from 'react';
import { View, Text, StyleSheet, Dimensions, TouchableOpacity, ScrollView } from 'react-native';
import { LineChart } from 'react-native-chart-kit';
import { useLivePrices } from '../../assets/hooks/useLivePrices';
import { useCostBasis } from '../../assets/hooks/useCostBasis';
import AsyncStorage from '@react-native-async-storage/async-storage';

const screenWidth = Dimensions.get('window').width;

const PERIODS = [
  { label: '24H', points: 24 },
  { label: '7D', points: 80 },
];

function formatUSD(n) {
    return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function formatPct(n) {
    return (n >= 0 ? '+' : '') + n.toFixed(2) + '%';
}
function formatAbsUSD(n) {
    const abs = Math.abs(n);
    if (abs >= 1_000_000) return (n < 0 ? '-' : '') + '$' + (abs / 1_000_000).toFixed(2) + 'M';
    if (abs >= 1_000)     return (n < 0 ? '-' : '') + '$' + (abs / 1_000).toFixed(2) + 'k';
    return (n < 0 ? '-' : '') + '$' + abs.toFixed(2);
}
function downsample(arr, target = 80) {
    if (!arr || arr.length === 0) return new Array(target).fill(0);
    if (arr.length <= target) return arr;
    const result = [];
    const step = (arr.length - 1) / (target - 1);
    for (let i = 0; i < target; i++) {
        result.push(arr[Math.round(i * step)]);
    }
    return result;
}

export function ValueCard({ data = { totalUsdValue: 0, allAssets: [] } }) {
    const [activePeriod, setActivePeriod] = useState('7D');
    const livePricesMap = useLivePrices('ALL');
    const { costBasis } = useCostBasis();
    const [cachedDerived, setCachedDerived] = useState(null);

    useEffect(() => {
        AsyncStorage.getItem(`@valuecard_cache_${activePeriod}`).then(saved => {
            if (saved) setCachedDerived(JSON.parse(saved));
        });
    }, [activePeriod]);

    const derived = useMemo(() => {
        const currentTotal = data?.totalUsdValue ?? 0;
        const allAssets = data?.allAssets ?? [];

        const selectedPeriod = PERIODS.find(p => p.label === activePeriod);
        const targetPoints = selectedPeriod?.points ?? 80;
        const labels = new Array(targetPoints).fill('');
        const now = new Date();
        
        if (activePeriod === '24H') {
            for (let i = 0; i < targetPoints; i += 3) { 
                const date = new Date(now.getTime() - (targetPoints - 1 - i) * 60 * 60 * 1000);
                labels[i] = `${date.getHours()}:00`;
            }
        } else if (activePeriod === '7D') {
            const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
            const step = Math.floor(targetPoints / 7); 
            for (let i = 0; i < targetPoints; i += step) {
                const date = new Date(now.getTime() - (targetPoints - 1 - i) * (7 / targetPoints) * 24 * 60 * 60 * 1000);
                labels[i] = days[date.getDay()];
            }
        }
        
        const chartLabels = labels; 

        if (allAssets.length === 0) {
            return {
                currentTotal,
                profitAbs: 0, 
                profitPct: 0, 
                isProfit: true,
                chartData: new Array(targetPoints).fill(0.0001), 
                chartLabels,
            };
        }

        const liveOf = (symbol) =>
            Object.values(livePricesMap).find(c => c.symbol?.toLowerCase() === symbol?.toLowerCase());

        let maxLen = 1;
        allAssets.forEach((a) => {
            const len = liveOf(a.symbol)?.sparkline_in_7d?.price?.length ?? 0;
            if (len > maxLen) maxLen = len;
        });

        let rawPrices = new Array(maxLen).fill(0);
        let totalHistoricalCost = 0;

        allAssets.forEach((a) => {
            const sp = liveOf(a.symbol)?.sparkline_in_7d?.price;
            const sym = a.symbol?.toUpperCase();

            if (sym !== 'USD' && costBasis[sym] && costBasis[sym].amount > 0) {
                const ratio = a.balance / costBasis[sym].amount;
                totalHistoricalCost += costBasis[sym].totalCost * ratio;
            } else if (sym === 'USD') {
                totalHistoricalCost += a.balance;
            } else {
                totalHistoricalCost += a.usd_value;
            }

            if (!sp || sp.length === 0) {
                const flatValue = a.usd_value || a.balance * 1;
                for (let i = 0; i < maxLen; i++) rawPrices[i] += flatValue;
            } else {
                const diff = maxLen - sp.length;
                for (let i = 0; i < sp.length; i++) {
                    rawPrices[i + diff] += (a.balance ?? 0) * sp[i];
                }
            }
        });
        
        const sliced = rawPrices.length > targetPoints
            ? rawPrices.slice(rawPrices.length - targetPoints)
            : rawPrices;

        const profitAbs = currentTotal - totalHistoricalCost;
        const profitPct = totalHistoricalCost !== 0
            ? (currentTotal / totalHistoricalCost - 1) * 100 : 0;
        const isProfit = profitAbs >= 0;

        const deltaSeries = downsample(sliced, targetPoints);
        const minVal = Math.min(...deltaSeries);
        const offset = minVal < 0 ? Math.abs(minVal) : 0;
        let chartData = deltaSeries.map((v) => Math.max(v + offset, 0));
        if (Math.max(...chartData) === 0) chartData = chartData.map(v => v + 0.0001);

        return {
            currentTotal, profitAbs, profitPct, isProfit,
            chartData,
            chartLabels, 
        };
    }, [data, livePricesMap, costBasis, activePeriod]);

    const hasLivePrices = Object.keys(livePricesMap).length > 0;

    useEffect(() => {
        if (hasLivePrices && derived) {
            AsyncStorage.setItem(`@valuecard_cache_${activePeriod}`, JSON.stringify(derived)).catch(() => {});
        }
    }, [derived, hasLivePrices, activePeriod]);

    const finalData = (hasLivePrices ? derived : cachedDerived) || derived;
    
    if (!finalData) return null;

    const { currentTotal, profitAbs, profitPct, isProfit, chartData, chartLabels } = finalData;
    const accentColor = isProfit ? '#4ADE80' : '#F87171';
    const accentRgb   = isProfit ? '74,222,128' : '248,113,113';

    const chartConfig = {
        backgroundGradientFromOpacity : 0,
        backgroundGradientToOpacity   : 0,
        color       : (opacity = 1) => `rgba(${accentRgb},${opacity})`,
        labelColor: (opacity = 1) => `rgba(148, 163, 184, ${opacity})`,
        propsForLabels: {
            fontSize: 10,
            fontWeight: '600',
        },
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
                <Text style={[styles.trendLabel, { color: accentColor }]}>
                    {isProfit ? '  Bullish Trend' : '  Bearish Trend'}
                </Text>
            </View>

            <View style={styles.chartWrapper}>
                <ScrollView horizontal={true} showsHorizontalScrollIndicator={false}>
                    <LineChart
                        data={{ labels: chartLabels, datasets: [{ data: chartData }] }}
                        width={activePeriod === '24H' ? screenWidth + 56 : screenWidth + 20}
                        height={160}
                        chartConfig={chartConfig}
                        bezier
                        style={styles.chart}
                        withInnerLines={false}
                        withOuterLines={false}
                        withDots={false}
                        withShadow
                        withHorizontalLabels={false}
                        withVerticalLabels={true} 
                        fromZero={false}
                        verticalLabelRotation={0} 
                        xLabelsOffset={-10}
                    />
                </ScrollView>
            </View>
            <View style={styles.divider} />
            <View style={styles.periodRow}>
                <Text style={styles.graphLabel}>TREND GRAPH</Text>

                <View style={styles.buttonGroup}>
                    {PERIODS.map((p) => {
                        const isActive = activePeriod === p.label;
                        return (
                            <TouchableOpacity
                                key={p.label}
                                style={[
                                    styles.periodBtn,
                                    isActive && { backgroundColor: accentColor + '22', borderColor: accentColor + '55' },
                                ]}
                                onPress={() => setActivePeriod(p.label)}
                                activeOpacity={0.7}
                            >
                                <Text style={[
                                    styles.periodText,
                                    isActive
                                        ? { color: accentColor, fontWeight: '700' }
                                        : { color: '#475569' },
                                ]}>
                                    {p.label}
                                </Text>
                            </TouchableOpacity>
                        );
                    })}
                </View>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    container   : { paddingTop: 60, marginBottom: 0 },
    header      : { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', paddingHorizontal: 24, marginBottom: 4 },
    labelMuted  : { color: '#64748B', fontSize: 11, fontWeight: '600', letterSpacing: 1.2, marginBottom: 4 },
    totalValue  : { fontSize: 28, fontWeight: '800', color: '#F1F5F9', letterSpacing: -1.5 },
    plPill      : { borderWidth: 1, borderRadius: 20, paddingHorizontal: 13, paddingVertical: 6, marginBottom: 6 },
    plPillText  : { fontSize: 13, fontWeight: '700', letterSpacing: 0.2 },
    plRow       : { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 24, marginBottom: 14 },
    plArrow     : { fontSize: 13, marginRight: 5 },
    plAbs       : { fontSize: 18, fontWeight: '700', letterSpacing: -0.5 },
    trendLabel  : { fontSize: 14, fontWeight: '400', textAlign: 'right', flex: 1, letterSpacing: 1.2},
    chartWrapper: { width: screenWidth, overflow: 'hidden' },
    chart       : {paddingRight: -30, marginLeft: -15, marginBottom: -10, paddingLeft: -10, },
    periodRow   : { 
        flexDirection: 'row', 
        justifyContent: 'flex-end', 
        alignItems: 'center', 
        paddingHorizontal: 24, 
        marginTop: 10, 
        gap: 4,
    },
    periodBtn   : { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, borderWidth: 1, borderColor: 'transparent',},
    periodText  : { fontSize: 14, letterSpacing: 0.1 },
    divider     : { 
        height: 0.5, 
        backgroundColor: 'rgba(42,59,85,0.45)', 
        marginHorizontal: 24, 
        marginTop: 25 
    },

    periodRow: { 
        flexDirection: 'row', 
        justifyContent: 'space-between', 
        alignItems: 'center', 
        paddingHorizontal: 24, 
        marginTop: 10, 
    },
    buttonGroup: {
        flexDirection: 'row',
        gap: 4, 
    },
    graphLabel: {
        color: '#64748B',
        fontSize: 10, 
        fontWeight: '600', 
        letterSpacing: 1.1,
        textTransform: 'uppercase'
    },
});