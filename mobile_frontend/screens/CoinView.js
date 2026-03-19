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
    Alert
} from 'react-native';
import {ArrowDown} from 'lucide-react-native';
import {LineChart} from 'react-native-chart-kit';
import { AuthContext } from '../components/AccountDetails';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { WalletService } from '../components/WalletService';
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
        setBottomAmount((parseFloat(val) / currentPrice).toFixed(6));
    };

    const handleBottomChange = (text) => {
        const val = text.replace(',', '.');
        setBottomAmount(val);
        if (!val || isNaN(parseFloat(val)) || currentPrice === 0) {
            setTopAmount('');
            return;
        }
        setTopAmount((parseFloat(val) * currentPrice).toFixed(2));
    };

    const executeTrade = async () => {
        setConfirmModalVisible(false);
        setIsTrading(true);
        try {
            console.log("Fetching encrypted states from server...");

            const usdResp = await fetch(`http://100.126.72.9:8088/api/gateway/wallet/balance/${user.id}/`);
            const usdData = await usdResp.json();

            const currenciesResp = await fetch(`http://100.126.72.9:8088/api/gateway/currencies/${user.id}/`);
            const currenciesData = await currenciesResp.json();

            const targetCoin = currenciesData.assets?.find(a => a.token_id === coin.token_id);
            const encCryptoState = targetCoin?.encrypted_state || "";

            let userUsdState = { balance: "0", salt: "0", nonce: 0, cost_basis: "0" };
            if (usdData.encrypted_usd_state) {
                userUsdState = await WalletService.decryptL1Data(usdData.encrypted_usd_state);
            }

            let userCryptoState = { balance: "0", salt: "0", nonce: 0, cost_basis: "0" };
            if (encCryptoState) {
                userCryptoState = await WalletService.decryptL1Data(encCryptoState);
            }

            console.log("Decrypted USD State:", userUsdState);
            console.log("Decrypted Crypto State:", userCryptoState);

            const tradePayload = {
                action: 'swap',
                user_id: user.id,
                usd_amount: parseFloat(topAmount),
                crypto_slug: coin.id,
                crypto_token_id: coin.token_id,
                direction: isUsdToCoin ? "usd_to_crypto" : "crypto_to_usd",

                user_usd_balance: userUsdState.balance,
                user_usd_salt: userUsdState.salt,
                user_usd_nonce: userUsdState.nonce,
                user_usd_cost: userUsdState.cost_basis,

                user_crypto_balance: userCryptoState.balance,
                user_crypto_salt: userCryptoState.salt,
                user_crypto_nonce: userCryptoState.nonce,
                user_crypto_cost: userCryptoState.cost_basis
            };

            const response = await fetch('http://100.126.72.9:8088/api/gateway/trade/', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(tradePayload)
            });

            const data = await response.json();
            setIsTrading(false);

            if (response.ok && data.status === "success") {
                const newTx = {
                    id: Date.now(),
                    title: isUsdToCoin ? `Bought ${coinSymbol}` : `Sold ${coinSymbol}`,
                    amount: isUsdToCoin ? `+${bottomAmount} ${coinSymbol}` : `-${bottomAmount} ${coinSymbol}`,
                    date: new Date().toLocaleDateString(),
                    type: isUsdToCoin ? 'bought' : 'sold'
                };

                const existing = await AsyncStorage.getItem('session_txs');
                const txs = existing ? JSON.parse(existing) : [];
                await AsyncStorage.setItem('session_txs', JSON.stringify([newTx, ...txs]));

                Alert.alert("Success", `Transaction completed successfully!\nTx Hash: ${data.tx_crypto?.substring(0, 10)}...`);
                setTopAmount('');
                setBottomAmount('');
            } else {
                if (data.message === "Insufficient funds" || data.message?.includes("Insufficient")) {
                    Alert.alert("Transaction Failed", "You do not have sufficient funds.");
                } else {
                    Alert.alert("Transaction Failed", data.message || "An unexpected error occurred.");
                }
            }
        } catch (error) {
            setIsTrading(false);
            console.error("Trade execution error:", error);
            Alert.alert("Transaction Failed", "Network error or decryption failed. Please try again.");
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
                            value={bottomAmount}
                            onChangeText={handleBottomChange}
                        />
                        <Text style={styles.currencyLabel}>
                            {coinSymbol}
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
                        {isUsdToCoin ? `Buy ${coinSymbol} with USD` : `Sell ${coinSymbol} for USD`}
                    </Text>
                </TouchableOpacity>
            </ScrollView>

            <Modal visible={isConfirmModalVisible} transparent animationType="fade">
                <View style={styles.modalOverlay}>
                    <View style={styles.modalContent}>
                        <Text style={styles.modalText}>
                            {isUsdToCoin ? (
                                <Text>
                                    Do you confirm that you want to buy <Text style={{fontWeight: 'bold', color: '#d4ff00'}}>{bottomAmount}</Text> {coinSymbol} for <Text style={{fontWeight: 'bold', color: '#d4ff00'}}>{topAmount}</Text> USD?
                                </Text>
                            ) : (
                                <Text>
                                    Do you confirm that you want to sell <Text style={{fontWeight: 'bold', color: '#d4ff00'}}>{bottomAmount}</Text> {coinSymbol} for <Text style={{fontWeight: 'bold', color: '#d4ff00'}}>{topAmount}</Text> USD?
                                </Text>
                            )}
                        </Text>

                        <View style={styles.modalActions}>
                            <TouchableOpacity
                                onPress={() => setConfirmModalVisible(false)}
                                style={styles.noButton}
                            >
                                <Text style={styles.noButtonText}>NO</Text>
                            </TouchableOpacity>

                            <TouchableOpacity
                                onPress={executeTrade}
                                style={styles.yesButton}
                            >
                                <Text style={styles.yesButtonText}>YES</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>

            {isTrading && (
                <View style={styles.loadingContainer}>
                    <Image source={require("../assets/rotating_ethereum_cycle.gif")} style={styles.loadingGif} />
                    <Text style={styles.loadingText}>Transaction in process</Text>
                    <Text style={styles.subText}>This might take a while.</Text>
                </View>
            )}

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
    },
    loadingContainer: {
        position: 'absolute',
        top: 0, left: 0, right: 0, bottom: 0,
        backgroundColor: 'rgba(15, 27, 45, 0.95)',
        justifyContent: 'center',
        alignItems: 'center',
        zIndex: 999
    },
    loadingGif: {
        width: 150,
        height: 150
    },
    loadingText: {
        marginTop: 20,
        color: '#C8E62E',
        fontSize: 18,
        fontWeight: 'bold',
        fontFamily: 'monospace'
    },
    subText: {
        color: '#ece5e5',
        fontSize: 12,
        marginTop: 10,
        fontFamily: 'monospace'
    }
});