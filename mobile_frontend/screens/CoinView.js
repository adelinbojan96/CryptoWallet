import React, { useState, useRef, useContext, useMemo } from 'react';
import {
    View, Text, TextInput, TouchableOpacity, StyleSheet, Dimensions,
    Animated, KeyboardAvoidingView, Platform, ScrollView, Image, Modal, Alert
} from 'react-native';
import { ArrowDown } from 'lucide-react-native';
import { LineChart } from 'react-native-chart-kit';
import { AuthContext } from '../components/AccountDetails';
import { useWalletBalances } from '../assets/hooks/useWalletBalances';
import { useCryptoTradeManager } from '../assets/hooks/useCryptoTradeManager';
import { useCostBasis } from '../assets/hooks/useCostBasis';
const screenWidth = Dimensions.get('window').width;

function downsample(arr, target = 80) {
    if (arr.length <= target) return arr;
    const result = [];
    const step = (arr.length - 1) / (target - 1);
    for (let i = 0; i < target; i++) {
        result.push(arr[Math.round(i * step)]);
    }
    return result;
}

export default function CoinView({ route }) {
    const { coin } = route?.params || {};
    const { user } = useContext(AuthContext);
    const { allAssets, usdAsset, refreshBalances } = useWalletBalances(user);
    const targetCrypto = allAssets.find(a => a.token_id === coin.token_id);
    const { recordTransaction } = useCostBasis();
    const [isUsdToCoin, setIsUsdToCoin] = useState(true);
    const [topAmount, setTopAmount]     = useState('');
    const [bottomAmount, setBottomAmount] = useState('');
    const [isConfirmModalVisible, setConfirmModalVisible] = useState(false);

    const { isTrading, tradeStatusText, executeTrade } = useCryptoTradeManager(
        user, usdAsset, targetCrypto, coin, topAmount, bottomAmount, isUsdToCoin, refreshBalances
    );

    const rotateAnim = useRef(new Animated.Value(0)).current;
    const scaleAnim  = useRef(new Animated.Value(1)).current;

    const coinName    = coin?.name   || 'Unknown';
    const coinSymbol  = (coin?.symbol || '???').toUpperCase();
    const currentPrice = coin?.current_price || 0;
    const priceChange  = coin?.price_change_percentage_24h || 0;
    const isPositive   = priceChange >= 0;
    const priceChangeAmt = Math.abs(currentPrice - currentPrice / (1 + priceChange / 100));

    const { chartData, chartColor, accentHex } = useMemo(() => {
        const raw = coin?.sparkline_in_7d?.price || [];
        const safe = raw.length > 1 ? raw : [currentPrice || 1, currentPrice || 1];

        const pinned = [...safe];
        pinned[pinned.length - 1] = currentPrice || pinned[pinned.length - 1];
  
        const sampled = downsample(pinned, 80);

        const min = Math.min(...sampled);
        const shifted = min < 0 ? sampled.map(v => v - min) : sampled;

        const hex = isPositive ? '#4ADE80' : '#F87171';
        const rgb = isPositive ? '74,222,128' : '248,113,113';

        return {
            chartData: shifted,
            chartColor: rgb,
            accentHex: hex,
        };
    }, [coin, currentPrice, isPositive]);

    const chartConfig = {
        backgroundGradientFrom        : '#111E30',
        backgroundGradientTo          : '#111E30',
        backgroundGradientFromOpacity : 1,
        backgroundGradientToOpacity   : 1,
        color       : (opacity = 1) => `rgba(${chartColor},${opacity})`,
        labelColor  : () => 'transparent',
        strokeWidth : 2,
        propsForDots: { r: '0' },
        propsForBackgroundLines: { strokeWidth: 0 },
        fillShadowGradientFrom        : accentHex,
        fillShadowGradientTo          : '#111E30',
        fillShadowGradientFromOpacity : 0.3,
        fillShadowGradientToOpacity   : 0,
        decimalPlaces: 0,
    };

    const maxVal = Math.max(...chartData);
    const minVal = Math.min(...chartData);
    const avgVal = chartData.reduce((a, b) => a + b, 0) / chartData.length;

    const renderDashedLine = (val, label) => {
        const chartHeight = 150;
        const paddingTop = 16;
        const paddingBottom = 16;
        const drawHeight = chartHeight - paddingTop - paddingBottom;
        
        const yPos = paddingTop + (maxVal === minVal ? drawHeight / 2 : drawHeight * (1 - (val - minVal) / (maxVal - minVal)));

        return (
            <View style={[styles.dashedLineContainer, { top: yPos - 8 }]} pointerEvents="none">
                <View style={styles.dashWrapper}>
                    <View style={styles.dashedLine} />
                </View>
                <Text style={styles.dashedLineText}>
                    {label} ${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </Text>
            </View>
        );
    };

    const toggleDirection = () => {
        const next = !isUsdToCoin;
        setIsUsdToCoin(next);
        Animated.parallel([
            Animated.timing(rotateAnim, { toValue: next ? 0 : 1, duration: 300, useNativeDriver: true }),
            Animated.sequence([
                Animated.timing(scaleAnim, { toValue: 0.9, duration: 100, useNativeDriver: true }),
                Animated.timing(scaleAnim, { toValue: 1,   duration: 100, useNativeDriver: true }),
            ]),
        ]).start();
    };

    const handleTopChange = (text) => {
        const val = text.replace(',', '.');
        setTopAmount(val);
        if (!val || isNaN(parseFloat(val)) || currentPrice === 0) { setBottomAmount(''); return; }
        setBottomAmount((parseFloat(val) / currentPrice).toFixed(6));
    };

    const handleBottomChange = (text) => {
        const val = text.replace(',', '.');
        setBottomAmount(val);
        if (!val || isNaN(parseFloat(val)) || currentPrice === 0) { setTopAmount(''); return; }
        setTopAmount((parseFloat(val) * currentPrice).toFixed(2));
    };

    const setAllTop = () => {
        const amount = (usdAsset?.balance || 0).toString();
        handleTopChange(amount);
    };

    const setAllBottom = () => {
        const amount = (targetCrypto?.balance || 0).toString();
        handleBottomChange(amount);
    };

    const onConfirmTrade = () => {
        const parsedTop    = parseFloat(topAmount    || '0');
        const parsedBottom = parseFloat(bottomAmount || '0');
        
        if (isUsdToCoin && parsedTop > (usdAsset?.balance || 0)) {
            Alert.alert('Error', 'Insufficient USD balance.'); setConfirmModalVisible(false); return;
        }
        if (!isUsdToCoin && parsedBottom > (targetCrypto?.balance || 0)) {
            Alert.alert('Error', `Insufficient ${coinSymbol} balance.`); setConfirmModalVisible(false); return;
        }
        
        setConfirmModalVisible(false);
        
        executeTrade().then(async () => { 
            try {
                const type = isUsdToCoin ? 'BUY' : 'SELL';
                await recordTransaction(coinSymbol, parsedBottom, currentPrice, type);
            } catch (e) {
                console.log("Failed to save cost basis:", e);
            }

            setTopAmount(''); 
            setBottomAmount(''); 
        });
    };

    const spin = rotateAnim.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] });

    return (
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.container}>
            <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>

                <View style={styles.coinHeader}>
                    <View style={styles.coinTitleRow}>
                        {coin?.image ? (
                            <Image source={{ uri: coin.image }} style={styles.coinImage} />
                        ) : (
                            <View style={styles.coinIconFallback}>
                                <Text style={styles.coinIconText}>{coinSymbol[0]}</Text>
                            </View>
                        )}
                        <View>
                            <Text style={styles.coinName}>{coinName}</Text>
                            <Text style={styles.coinSymbol}>{coinSymbol}</Text>
                        </View>
                    </View>

                    <View>
                        <Text style={styles.currentPrice} numberOfLines={1} adjustsFontSizeToFit>
                            ${currentPrice.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 6 })}
                        </Text>
                        <View style={styles.priceChangeRow}>
                            <Text style={[styles.priceChangeArrow, { color: isPositive ? '#4ADE80' : '#F87171' }]}>
                                {isPositive ? '▲' : '▼'}
                            </Text>
                            <Text style={[styles.priceChangeText, { color: isPositive ? '#4ADE80' : '#F87171' }]}>
                                ${priceChangeAmt.toFixed(4)}  ({Math.abs(priceChange).toFixed(2)}%)  24h
                            </Text>
                        </View>
                    </View>
                </View>

                <View style={styles.chartCard}>
                    <Text style={styles.avgTopText}>
                        Average value: ${avgVal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </Text>
                    
                    <View style={styles.chartWrapper}>
                        <LineChart
                            data={{
                                labels: new Array(chartData.length).fill(''),
                                datasets: [{ data: chartData }],
                            }}
                            width={screenWidth - 32}
                            height={150}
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
                        
                        <View style={StyleSheet.absoluteFill} pointerEvents="none">
                            {renderDashedLine(maxVal, 'High')}
                            {renderDashedLine(minVal, 'Low')}
                        </View>
                    </View>
                </View>

                <View style={styles.xAxisRow}>
                    <Text style={styles.xLabel}>7d ago</Text>
                    <Text style={styles.xLabel}>5d</Text>
                    <Text style={styles.xLabel}>3d</Text>
                    <Text style={styles.xLabel}>1d</Text>
                    <Text style={[styles.xLabel, { color: '#94A3B8' }]}>Now</Text>
                </View>

                <View style={styles.tradeSection}>
                    <View style={styles.inputWrapper}>
                        <View style={styles.availableHeader}>
                            <Text style={styles.availableText}>
                                Available: ${usdAsset?.balance?.toFixed(2) || '0.00'}
                            </Text>
                            <TouchableOpacity onPress={setAllTop}>
                                <Text style={styles.allButtonText}>All</Text>
                            </TouchableOpacity>
                        </View>
                        <View style={styles.inputBox}>
                            <TextInput
                                style={styles.input}
                                placeholder="0.00"
                                placeholderTextColor="#3D5275"
                                keyboardType="numeric"
                                value={topAmount}
                                onChangeText={handleTopChange}
                            />
                            <Text style={styles.currencyTag}>USD</Text>
                        </View>
                    </View>

                    <View style={styles.swapRow}>
                        <View style={styles.swapLine} />
                        <TouchableOpacity activeOpacity={0.8} onPress={toggleDirection}>
                            <Animated.View style={[styles.swapBtn, { transform: [{ rotate: spin }, { scale: scaleAnim }] }]}>
                                <ArrowDown color="#0F1729" size={22} strokeWidth={3} />
                            </Animated.View>
                        </TouchableOpacity>
                        <View style={styles.swapLine} />
                    </View>

                    <View style={styles.inputWrapper}>
                        <View style={styles.availableHeader}>
                            <Text style={styles.availableText}>
                                Available: {targetCrypto?.balance?.toFixed(6) || '0'} {coinSymbol}
                            </Text>
                            <TouchableOpacity onPress={setAllBottom}>
                                <Text style={styles.allButtonText}>All</Text>
                            </TouchableOpacity>
                        </View>
                        <View style={styles.inputBox}>
                            <TextInput
                                style={styles.input}
                                placeholder="0.00000000"
                                placeholderTextColor="#3D5275"
                                keyboardType="numeric"
                                value={bottomAmount}
                                onChangeText={handleBottomChange}
                            />
                            <Text style={styles.currencyTag}>{coinSymbol}</Text>
                        </View>
                    </View>
                </View>

                <TouchableOpacity
                    style={styles.submitBtn}
                    onPress={() => {
                        if (!topAmount || !bottomAmount || parseFloat(topAmount) === 0) {
                            Alert.alert('Invalid Amount'); return;
                        }
                        setConfirmModalVisible(true);
                    }}
                >
                    <Text style={styles.submitBtnText}>
                        {isUsdToCoin ? `Buy ${coinSymbol}` : `Sell ${coinSymbol}`}
                    </Text>
                </TouchableOpacity>

            </ScrollView>

            <Modal visible={isConfirmModalVisible} transparent animationType="fade">
                <View style={styles.modalOverlay}>
                    <View style={styles.modalCard}>
                        <Text style={styles.modalText}>
                            {isUsdToCoin
                                ? `Buy ${bottomAmount} ${coinSymbol}\nfor ${topAmount} USD?`
                                : `Sell ${bottomAmount} ${coinSymbol}\nfor ${topAmount} USD?`}
                        </Text>
                        <View style={styles.modalActions}>
                            <TouchableOpacity onPress={() => setConfirmModalVisible(false)} style={styles.noBtn}>
                                <Text style={styles.noBtnText}>NO</Text>
                            </TouchableOpacity>
                            <TouchableOpacity onPress={onConfirmTrade} style={styles.yesBtn}>
                                <Text style={styles.yesBtnText}>YES</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>

            <Modal
                visible={isTrading}
                transparent
                animationType="fade"
                statusBarTranslucent
                navigationBarTranslucent
            >
                <View style={styles.loadingOverlay}>
                    <Image source={require('../assets/rotating_ethereum_cycle.gif')} style={styles.loadingGif} />
                    <Text style={styles.loadingText}>{tradeStatusText}</Text>
                    <Text style={styles.loadingSub}>This might take a while...</Text>
                </View>
            </Modal>
        </KeyboardAvoidingView>
    );
}

const ACCENT = '#C8E62E';

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#0F1729' },
    scrollContent: { padding: 24, flexGrow: 1 },

    coinHeader: {
        marginTop: Platform.OS === 'ios' ? 12 : 0,
        marginBottom: 28,
    },
    coinTitleRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 18,
        gap: 12,
    },
    coinImage: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#1A2942' },
    coinIconFallback: {
        width: 48, height: 48, borderRadius: 24,
        backgroundColor: '#f97316',
        alignItems: 'center', justifyContent: 'center',
    },
    coinIconText: { color: 'white', fontSize: 20, fontWeight: 'bold' },
    coinName:   { color: '#F1F5F9', fontSize: 20, fontWeight: '700' },
    coinSymbol: { color: '#64748B', fontSize: 13, marginTop: 2 },
    currentPrice: {
        color: '#F1F5F9',
        fontSize: 26,
        fontWeight: '800',
        letterSpacing: -1,
    },
    priceChangeRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 5 },
    priceChangeArrow: { fontSize: 12 },
    priceChangeText: { fontSize: 14, fontWeight: '500' },

    chartCard: {
        backgroundColor: '#111E30',
        borderRadius: 18,
        paddingTop: 16,
        marginBottom: 8,
        overflow: 'hidden',
        borderWidth: 1,
        borderColor: 'rgba(42,59,85,0.5)',
        position: 'relative',
    },
    avgTopText: {
        position: 'absolute',
        top: 12,
        left: 16,
        color: 'rgba(100, 116, 139, 0.6)',
        fontSize: 12,
        fontWeight: '600',
        zIndex: 10,
    },
    chartWrapper: {
        position: 'relative',
    },
    chart: {
        paddingRight: 0,
        marginLeft: -8,
        marginBottom: 10,
        marginTop: 3
    },
    
    dashedLineContainer: {
        position: 'absolute',
        left: 12,
        right: 12,
        height: 16,
        flexDirection: 'row',
        alignItems: 'center',
        zIndex: 10,
    },
    dashWrapper: {
        flex: 1,
        height: 1,
        overflow: 'hidden',
    },
    dashedLine: {
        width: '100%',
        height: 2,
        borderWidth: 1,
        borderColor: 'rgba(100, 116, 139, 0.4)',
        borderStyle: 'dashed',
    },
    dashedLineText: {
        color: '#64748B',
        fontSize: 9,
        fontWeight: '700',
        marginLeft: 8,
        backgroundColor: '#111E30',
        paddingHorizontal: 2,
    },

    xAxisRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        paddingHorizontal: 12,
        marginBottom: 24,
    },
    xLabel: {
        color: '#475569',
        fontSize: 11,
        fontWeight: '500',
    },

    tradeSection: { marginBottom: 24 },
    inputWrapper: { marginBottom: 4 },
    availableHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 7,
    },
    availableText: { color: '#64748B', fontSize: 12, fontWeight: '500' },
    allButtonText: { 
        color: ACCENT, 
        fontSize: 12, 
        fontWeight: '700',
        letterSpacing: 0.5,
        marginRight: 15,
    },
    inputBox: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#1A2942',
        borderRadius: 14,
        borderWidth: 1,
        borderColor: 'rgba(42,59,85,0.6)',
        paddingHorizontal: 18,
        paddingVertical: 16,
    },
    input: {
        flex: 1,
        color: '#F1F5F9',
        fontSize: 22,
        fontWeight: '600',
        padding: 0,
    },
    currencyTag: { color: '#64748B', fontSize: 14, fontWeight: '600' },

    swapRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginVertical: 10,
    },
    swapLine: { flex: 1, height: 1, backgroundColor: 'rgba(42,59,85,0.5)' },
    swapBtn: {
        width: 46,
        height: 46,
        borderRadius: 23,
        backgroundColor: ACCENT,
        alignItems: 'center',
        justifyContent: 'center',
        marginHorizontal: 16,
        borderWidth: 4,
        borderColor: '#0F1729',
        elevation: 5,
    },

    submitBtn: {
        backgroundColor: ACCENT,
        paddingVertical: 18,
        borderRadius: 14,
        alignItems: 'center',
        marginBottom: 20,
        shadowColor: ACCENT,
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.35,
        shadowRadius: 10,
        elevation: 5,
    },
    submitBtnText: {
        color: '#0F1729',
        fontSize: 16,
        fontWeight: '800',
        letterSpacing: 0.3,
        fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    },

    modalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(4, 10, 20, 0.65)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    modalCard: {
        width: '85%',
        backgroundColor: 'rgba(20, 33, 58, 0.82)',
        padding: 28,
        borderRadius: 24,
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.07)',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 16 },
        shadowOpacity: 0.6,
        shadowRadius: 24,
        elevation: 24,
    },
    modalText: {
        color: '#F1F5F9',
        fontSize: 17,
        lineHeight: 26,
        textAlign: 'center',
        marginBottom: 28,
        fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    },
    modalActions: { flexDirection: 'row', gap: 12 },
    noBtn: {
        flex: 1, paddingVertical: 14, borderRadius: 12,
        alignItems: 'center',
        borderWidth: 1, borderColor: ACCENT,
    },
    noBtnText: {
        color: ACCENT, fontSize: 15, fontWeight: '800',
        fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    },
    yesBtn: {
        flex: 1, paddingVertical: 14, borderRadius: 12,
        alignItems: 'center',
        backgroundColor: ACCENT,
    },
    yesBtnText: {
        color: '#0F1729', fontSize: 15, fontWeight: '800',
        fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    },

    loadingOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15,23,41,0.65)',
    justifyContent: 'center',
    alignItems: 'center',

},
    loadingGif:  { width: 140, height: 140 },
    loadingText: { marginTop: 20, color: ACCENT, fontSize: 14, fontWeight: '700', fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace'},
    loadingSub:  { color: '#64748B', fontSize: 12, marginTop: 8, fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace' },
});
