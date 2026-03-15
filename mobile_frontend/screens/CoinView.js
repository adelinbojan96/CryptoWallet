import React, {useState, useRef, useContext} from 'react';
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
    Modal,
    ActivityIndicator,
    Alert
} from 'react-native';
import {ArrowDown} from 'lucide-react-native';
import {LineChart} from 'react-native-chart-kit';
import { AuthContext } from '../components/AccountDetails';

const screenWidth = Dimensions.get('window').width;

export default function CoinView({route}) {
    const {coin} = route?.params || {};
    const { user } = useContext(AuthContext);

    const [isUsdToCoin, setIsUsdToCoin] = useState(true);
    const [topAmount, setTopAmount] = useState('');
    const [bottomAmount, setBottomAmount] = useState('');
    const [isConfirmModalVisible, setConfirmModalVisible] = useState(false);
    const [isTrading, setIsTrading] = useState(false);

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
        setTopAmount(bottomAmount);
        setBottomAmount(topAmount);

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
    const handleTopChange = (text) => {
        const val = text.replace(',', '.');
        setTopAmount(val);
        if (!val || isNaN(parseFloat(val)) || currentPrice === 0) {
            setBottomAmount('');
            return;
        }

        if (isUsdToCoin) {
            setBottomAmount((parseFloat(val) / currentPrice).toFixed(6));
        } else {
            setBottomAmount((parseFloat(val) * currentPrice).toFixed(2));
        }
    };

    const handleBottomChange = (text) => {
        const val = text.replace(',', '.');
        setBottomAmount(val);

        if (!val || isNaN(parseFloat(val)) || currentPrice === 0) {
            setTopAmount('');
            return;
        }

        if (isUsdToCoin) {
            setTopAmount((parseFloat(val) * currentPrice).toFixed(2));
        } else {
            setTopAmount((parseFloat(val) / currentPrice).toFixed(6));
        }
    };

    const executeTrade = async () => {
        setIsTrading(true);
        try {
            const usdVal = isUsdToCoin ? parseFloat(topAmount) : parseFloat(bottomAmount);

            const response = await fetch('http://100.126.72.9:8088/api/gateway/trade/', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    action: 'swap',
                    user_id: user.id || 1,
                    usd_amount: usdVal,
                    crypto_slug: coin.id,
                    crypto_token_id: coin.token_id || 1,
                    direction: isUsdToCoin ? "usd_to_crypto" : "crypto_to_usd"
                })
            });

            const data = await response.json();
            setIsTrading(false);
            setConfirmModalVisible(false);

            if (response.ok && data.status === "success") {
                Alert.alert("Success", `Transaction completed successfully!\nTx Hash: ${data.tx_crypto?.substring(0, 10)}...`);
                setTopAmount('');
                setBottomAmount('');
            } else {
                if (data.message === "Insufficient funds") {
                    Alert.alert("Transaction Failed", "You do not have sufficient funds.");
                } else {
                    Alert.alert("Transaction Failed", data.message || "An unexpected error occurred.");
                }
            }
        } catch (error) {
            setIsTrading(false);
            setConfirmModalVisible(false);
            Alert.alert("Transaction Failed", "Network error. Please try again.");
        }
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
                            value={topAmount}
                            onChangeText={handleTopChange}
                        />
                        <Text style={styles.currencyLabel}>
                            {isUsdToCoin ? 'USD' : coinSymbol}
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
                            value={bottomAmount}
                            onChangeText={handleBottomChange}
                        />
                        <Text style={styles.currencyLabel}>
                            {isUsdToCoin ? coinSymbol : 'USD'}
                        </Text>
                    </View>
                </View>

                <TouchableOpacity
                    style={styles.submitButton}
                    onPress={() => {
                        if (!topAmount || !bottomAmount || parseFloat(topAmount) === 0) {
                            Alert.alert("Invalid Amount", "Please enter a valid amount to trade.");
                            return;
                        }
                        setConfirmModalVisible(true);
                    }}
                >
                    <Text style={styles.submitButtonText}>
                        Trade {isUsdToCoin ? 'USD' : coinSymbol} to {isUsdToCoin ? coinSymbol : 'USD'}
                    </Text>
                </TouchableOpacity>
            </ScrollView>

            <Modal visible={isConfirmModalVisible} transparent animationType="fade">
                <View style={styles.modalOverlay}>
                    <View style={styles.modalContent}>
                        <Text style={styles.modalText}>
                            Do you confirm that you want to buy <Text style={{fontWeight: 'bold', color: '#d4ff00'}}>{isUsdToCoin ? bottomAmount : topAmount}</Text> {coinSymbol} for <Text style={{fontWeight: 'bold', color: '#d4ff00'}}>{isUsdToCoin ? topAmount : bottomAmount}</Text> USD?
                        </Text>

                        <View style={styles.modalActions}>
                            <TouchableOpacity
                                onPress={() => setConfirmModalVisible(false)}
                                style={styles.noButton}
                                disabled={isTrading}
                            >
                                <Text style={styles.noButtonText}>NO</Text>
                            </TouchableOpacity>

                            <TouchableOpacity
                                onPress={executeTrade}
                                style={styles.yesButton}
                                disabled={isTrading}
                            >
                                {isTrading ? <ActivityIndicator color="#0f1729" /> : <Text style={styles.yesButtonText}>YES</Text>}
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>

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
    modalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(0, 0, 0, 0.7)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    modalContent: {
        width: '85%',
        backgroundColor: '#1a2332',
        padding: 24,
        borderRadius: 16,
        borderWidth: 0.5,
        borderColor: '#d4ff00',
    },
    modalText: {
        color: '#ffffff',
        fontSize: 16,
        lineHeight: 24,
        fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
        textAlign: 'center',
        marginBottom: 30,
    },
    modalActions: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        gap: 15,
    },
    noButton: {
        flex: 1,
        paddingVertical: 14,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'transparent',
        borderWidth: 1,
        borderColor: '#d4ff00',
    },
    noButtonText: {
        color: '#d4ff00',
        fontSize: 16,
        fontWeight: 'bold',
        fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    },
    yesButton: {
        flex: 1,
        paddingVertical: 14,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#d4ff00',
    },
    yesButtonText: {
        color: '#0f1729',
        fontSize: 16,
        fontWeight: 'bold',
        fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    }
});