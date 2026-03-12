import React, {useState, useRef} from 'react';
import {
    View,
    Text,
    TextInput,
    TouchableOpacity,
    StyleSheet,
    Dimensions,
    Animated,
    KeyboardAvoidingView,
    Platform,
    ScrollView,
    Image,
} from 'react-native';
import {ArrowDown} from 'lucide-react-native';
import {LineChart} from 'react-native-chart-kit';

const screenWidth = Dimensions.get('window').width;

export default function CoinView({route}) {
    const {coin} = route?.params || {};

    const [isUsdToCoin, setIsUsdToCoin] = useState(true);
    const rotateAnim = useRef(new Animated.Value(0)).current;
    const scaleAnim = useRef(new Animated.Value(1)).current;

    const coinName = coin?.name || 'Unknown';
    const coinSymbol = (coin?.symbol || '???').toUpperCase();
    const currentPrice = coin?.current_price || 0;
    const priceChange = coin?.price_change_percentage_24h || 0;
    const isPositive = priceChange >= 0;
    const priceChangeAmount = Math.abs(currentPrice - (currentPrice / (1 + priceChange / 100)));

    const rawSparkline = coin?.sparkline_in_7d?.price || [];
    const chartPrices = rawSparkline.length > 0 ? rawSparkline : [currentPrice || 1, currentPrice || 1];

    const chartLabels = chartPrices.map((_, index) => {
        if (index === 0) return '7d';
        if (index === Math.floor(chartPrices.length / 2)) return '3d';
        if (index === chartPrices.length - 1) return '0d           ';
        return '';
    });

    const toggleDirection = () => {
        const nextIsUsdToCoin = !isUsdToCoin;
        setIsUsdToCoin(nextIsUsdToCoin);

        Animated.parallel([
            Animated.timing(rotateAnim, {
                toValue: nextIsUsdToCoin ? 0 : 1,
                duration: 300,
                useNativeDriver: true,
            }),
            Animated.sequence([
                Animated.timing(scaleAnim, {
                    toValue: 0.9,
                    duration: 100,
                    useNativeDriver: true,
                }),
                Animated.timing(scaleAnim, {
                    toValue: 1,
                    duration: 100,
                    useNativeDriver: true,
                }),
            ]),
        ]).start();
    };

    const spin = rotateAnim.interpolate({
        inputRange: [0, 1],
        outputRange: ['0deg', '180deg'],
    });

    const chartConfig = {
        backgroundGradientFrom: '#1a2332',
        backgroundGradientTo: '#1a2332',
        color: (opacity = 1) => `rgba(212, 255, 0, ${opacity})`,
        labelColor: (opacity = 1) => `rgba(138, 149, 167, ${opacity})`,
        strokeWidth: 2,
        propsForDots: {
            r: '0',
        },
        propsForBackgroundLines: {
            strokeWidth: 0,
        },
        decimalPlaces: currentPrice < 1 ? 4 : 0,
    };

    return (
        <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            style={styles.container}
        >
            <ScrollView contentContainerStyle={styles.scrollContent}>
                <View style={styles.header}>
                    <View style={styles.coinTitleRow}>
                        {coin?.image ? (
                            <Image
                                source={{ uri: coin.image }}
                                style={styles.coinImage}
                            />
                        ) : (
                            <View style={styles.iconContainer}>
                                <Text style={styles.iconText}>{coinSymbol.charAt(0)}</Text>
                            </View>
                        )}
                        <View>
                            <Text style={styles.coinName}>{coinName}</Text>
                            <Text style={styles.coinSymbol}>{coinSymbol}</Text>
                        </View>
                    </View>

                    <View style={styles.priceContainer}>
                        <Text style={styles.currentPrice} numberOfLines={1} adjustsFontSizeToFit>
                            ${currentPrice.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 6})}
                        </Text>
                        <Text style={[styles.priceChange, { color: isPositive ? '#4ade80' : '#EF4444' }]}>
                            {isPositive ? '↑' : '↓'} ${priceChangeAmount.toFixed(2)} ({Math.abs(priceChange).toFixed(2)}%)
                        </Text>
                    </View>
                </View>

                <View style={styles.chartContainer}>
                    <LineChart
                        data={{
                            labels: chartLabels,
                            datasets: [{data: chartPrices}]
                        }}
                        width={screenWidth - 50}
                        height={160}
                        chartConfig={chartConfig}
                        bezier
                        style={styles.chart}
                        withInnerLines={false}
                        withOuterLines={false}
                        withDots={false}
                        yAxisInterval={1}
                        yAxisLabel=""
                        formatYLabel={(y) => {
                            const num = parseFloat(y);
                            if (num >= 1000) return (num / 1000).toFixed(0) + 'k$';
                            if (num <= 2) return num.toFixed(2) + '$';
                            return num.toString() + '$';
                        }}
                    />
                </View>

                <View style={styles.transactionSection}>
                    <View style={styles.inputWrapper}>
                        <TextInput
                            style={styles.input}
                            placeholder='0.00'
                            placeholderTextColor="#4b5563"
                            keyboardType="numeric"
                        />
                        <Text style={styles.currencyLabel}>
                            USD
                        </Text>
                    </View>

                    <View style={styles.swapButtonContainer}>
                        <TouchableOpacity activeOpacity={0.8} onPress={toggleDirection}>
                            <Animated.View
                                style={[
                                    styles.swapButton,
                                    {transform: [{rotate: spin}, {scale: scaleAnim}]}
                                ]}
                            >
                                <ArrowDown color="#0f1729" size={24} strokeWidth={3}/>
                            </Animated.View>
                        </TouchableOpacity>
                    </View>

                    <View style={styles.inputWrapper}>
                        <TextInput
                            style={styles.input}
                            placeholder='0.00000000'
                            placeholderTextColor="#4b5563"
                            keyboardType="numeric"
                        />
                        <Text style={styles.currencyLabel}>
                            {coinSymbol}
                        </Text>
                    </View>
                </View>

                <TouchableOpacity style={styles.submitButton}>
                    <Text style={styles.submitButtonText}>Trade USD to {coinSymbol}</Text>
                </TouchableOpacity>
            </ScrollView>
        </KeyboardAvoidingView>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#0f1729',
    },
    scrollContent: {
        padding: 24,
        flexGrow: 1,
        justifyContent: 'center',
    },
    header: {
        marginBottom: 32,
        marginTop: Platform.OS === 'ios' ? 20 : 0,
    },
    coinTitleRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 15,
    },
    coinImage: {
        width: 50,
        height: 50,
        borderRadius: 25,
        backgroundColor: '#1a2332',
        marginRight: 12,
    },
    iconContainer: {
        width: 50,
        height: 50,
        borderRadius: 25,
        backgroundColor: '#f97316',
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 12,
    },
    iconText: {
        color: '#ffffff',
        fontSize: 22,
        fontWeight: 'bold',
    },
    coinName: {
        color: '#ffffff',
        fontSize: 22,
        fontWeight: '600',
    },
    coinSymbol: {
        color: '#9ca3af',
        fontSize: 14,
    },
    priceContainer: {
        marginTop: 20,
    },
    currentPrice: {
        color: '#ffffff',
        fontSize: 32,
        fontWeight: 'bold',
    },
    priceChange: {
        fontSize: 15,
        marginTop: 6,
    },
    chartContainer: {
        backgroundColor: '#1a2332',
        borderRadius: 16,
        paddingTop: 16,
        paddingBottom: 16,
        paddingLeft: 60,
        marginBottom: 32,
        alignItems: 'center',
        overflow: 'hidden',
    },
    yAxisHeader: {
        width: '90%',
        paddingHorizontal: 20,
        marginBottom: 10,
    },
    yAxisTitle: {
        color: '#9ca3af',
        fontSize: 12,
        fontWeight: '600',
        textTransform: 'uppercase',
        letterSpacing: 0.5,
    },
    chart: {
        marginVertical: 0,
        borderRadius: 16,
        marginLeft: 0,
        paddingRight: 45,
    },
    transactionSection: {
        marginBottom: 32,
    },
    inputWrapper: {
        justifyContent: 'center',
    },
    input: {
        backgroundColor: '#1a2332',
        color: '#ffffff',
        fontSize: 20,
        paddingHorizontal: 20,
        paddingRight: 60,
        paddingVertical: 20,
        borderRadius: 12,
    },
    currencyLabel: {
        position: 'absolute',
        right: 20,
        color: '#9ca3af',
        fontSize: 14,
        fontWeight: '500',
    },
    swapButtonContainer: {
        alignItems: 'center',
        zIndex: 10,
        marginTop: -16,
        marginBottom: -16,
    },
    swapButton: {
        width: 48,
        height: 48,
        borderRadius: 24,
        backgroundColor: '#d4ff00',
        alignItems: 'center',
        justifyContent: 'center',
        elevation: 5,
        shadowColor: '#000',
        shadowOffset: {width: 0, height: 2},
        shadowOpacity: 0.25,
        shadowRadius: 3.84,
        borderWidth: 4,
        borderColor: '#0f1729',
    },
    submitButton: {
        backgroundColor: '#d4ff00',
        paddingVertical: 18,
        borderRadius: 12,
        alignItems: 'center',
        elevation: 5,
        shadowColor: '#000',
        shadowOffset: {width: 0, height: 2},
        shadowOpacity: 0.25,
        shadowRadius: 3.84,
        marginBottom: 20,
    },
    submitButtonText: {
        color: '#0f1729',
        fontSize: 16,
        fontWeight: 'bold',
        fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    },
});