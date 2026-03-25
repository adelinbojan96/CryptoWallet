import React, {useState, useEffect, useRef, useContext, useCallback} from 'react';
import {
    View, Text, TouchableOpacity, Alert, StyleSheet, Platform, Animated, TouchableWithoutFeedback, ActivityIndicator,
    DeviceEventEmitter
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as LocalAuthentication from 'expo-local-authentication';
import { Eye, EyeOff, Clock } from 'lucide-react-native';
import { AuthContext } from '../AccountDetails';
import { ethers } from 'ethers';
import { WalletService } from '../WalletService';
import { WalletCache } from '../WalletCache';

export function BalanceCard({ username, wallet_address }) {
    const { user } = useContext(AuthContext);
    const [showDetails, setShowDetails] = useState(false);
    const [timeLeft, setTimeLeft] = useState(0);
    const [balance, setBalance] = useState("0.00");
    const [isLoading, setIsLoading] = useState(false);
    const flipAnimation = useRef(new Animated.Value(0)).current;
    const shouldRefreshRef = useRef(false);
    const displayName = username || 'Unknown User';

    const frontInterpolate = flipAnimation.interpolate({
        inputRange: [0, 180],
        outputRange: ['0deg', '180deg'],
    });

    const backInterpolate = flipAnimation.interpolate({
        inputRange: [0, 180],
        outputRange: ['180deg', '360deg'],
    });

    const frontAnimatedStyle = { transform: [{ rotateY: frontInterpolate }] };
    const backAnimatedStyle = { transform: [{ rotateY: backInterpolate }] };

    const fetchBlockchainBalance = useCallback(async (forceRefresh = false) => {
        if (!user?.id) return;

        setIsLoading(true);
        try {
            const userId = user.id;
            const cacheKey = `usd_balance_${userId}`;

            if (forceRefresh) {
                await WalletCache.delete(cacheKey);
            }

            const formatUnits = ethers.utils ? ethers.utils.formatUnits : ethers.formatUnits;
            const response = await fetch(`http://100.126.72.9:8088/api/gateway/wallet/balance/${userId}/`);

            if (response.ok) {
                const data = await response.json();
                if (data.encrypted_usd_state) {
                    const decryptedState = await WalletCache.getOrDecrypt(
                        cacheKey,
                        data.encrypted_usd_state,
                        WalletService.decryptL1Data
                    );

                    const stringBalance = String(decryptedState.balance || "0");
                    const formattedBalance = formatUnits(stringBalance, 18);
                    setBalance(parseFloat(formattedBalance).toFixed(2));
                } else {
                    setBalance("0.00");
                }
            }
        } catch (error) {
            console.error("BalanceCard Error:", error);
        } finally {
            setIsLoading(false);
        }
    }, [user]);

    useEffect(() => {
        const subscription = DeviceEventEmitter.addListener('REFRESH_BALANCES', () => {
            if (showDetails) {
                fetchBlockchainBalance(true);
            } else {
                shouldRefreshRef.current = true;
            }
        });

        return () => subscription.remove();
    }, [showDetails, fetchBlockchainBalance]);

    useEffect(() => {
        let interval;
        if (showDetails) {
            setTimeLeft(30);
            const force = shouldRefreshRef.current;
            fetchBlockchainBalance(force);
            shouldRefreshRef.current = false;

            interval = setInterval(() => {
                setTimeLeft((prevTime) => {
                    if (prevTime <= 1) {
                        clearInterval(interval);
                        setShowDetails(false);
                        return 0;
                    }
                    return prevTime - 1;
                });
            }, 1000);
        }
        return () => clearInterval(interval);
    }, [showDetails, fetchBlockchainBalance]);
    useEffect(() => {
        let interval;
        if (showDetails) {
            setTimeLeft(30);
            fetchBlockchainBalance();

            interval = setInterval(() => {
                setTimeLeft((prevTime) => {
                    if (prevTime <= 1) {
                        clearInterval(interval);
                        setShowDetails(false);
                        return 0;
                    }
                    return prevTime - 1;
                });
            }, 1000);
        }
        return () => clearInterval(interval);
    }, [showDetails]);

    useEffect(() => {
        if (showDetails) {
            Animated.spring(flipAnimation, { toValue: 180, friction: 8, tension: 10, useNativeDriver: true }).start();
        } else {
            Animated.spring(flipAnimation, { toValue: 0, friction: 8, tension: 10, useNativeDriver: true }).start();
        }
    }, [showDetails]);

    const handleAuth = async () => {
        try {
            const hasHardware = await LocalAuthentication.hasHardwareAsync();
            if (!hasHardware) {
                setShowDetails(true);
                return;
            }
            const result = await LocalAuthentication.authenticateAsync({
                promptMessage: 'Confirm identity to view balance',
                fallbackLabel: 'Use Passcode',
            });
            if (result.success) {
                setShowDetails(true);
            } else {
                Alert.alert('Authentication failed');
            }
        } catch (error) {
            Alert.alert("Error", "An error occurred during authentication.");
        }
    };

    const toggleDetails = () => {
        if (showDetails) setShowDetails(false);
        else handleAuth();
    };

    return (
        <View style={styles.container}>
            <View style={styles.cardWrapper}>
                <Animated.View style={[styles.cardFace, styles.frontCard, frontAnimatedStyle]}>
                    <TouchableWithoutFeedback onPress={handleAuth}>
                        <View style={styles.frontContent}>
                            <View style={styles.cardTopRow}>
                                <View style={styles.decorativeChip} />
                                <Text style={styles.cardTypeLabel}>PRIVATE WALLET</Text>
                            </View>
                            <View style={styles.cardBottomRow}>
                                <View>
                                    <Text style={styles.holderLabel}>AUTHORIZED HOLDER</Text>
                                    <Text style={styles.holderName}>@{displayName.toUpperCase()}</Text>
                                </View>
                            </View>
                        </View>
                    </TouchableWithoutFeedback>
                </Animated.View>

                <Animated.View style={[styles.cardFace, styles.backCard, backAnimatedStyle]}>
                    <LinearGradient
                        colors={['#C8E62E', '#A8C61E']}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                        style={styles.gradientCard}
                    >
                        <View style={styles.headerRow}>
                            <Text style={styles.label}>Private Balance (USD)</Text>
                            <View style={styles.blackChip}>
                                <Clock size={10} color="#0F1B2D" style={{opacity: 0.6}} />
                                <Text style={styles.timerText}>{timeLeft}s</Text>
                            </View>
                        </View>

                        {isLoading ? (
                            <ActivityIndicator size="small" color="#0F1B2D" style={{ marginTop: 8, marginBottom: 24 }} />
                        ) : (
                            <Text style={styles.balanceText}>${balance}</Text>
                        )}

                        {wallet_address && (
                            <Text style={styles.walletText}>
                                Wallet address: {wallet_address}
                            </Text>
                        )}
                    </LinearGradient>
                </Animated.View>
            </View>

            <View style={styles.footer}>
                <TouchableOpacity onPress={toggleDetails} activeOpacity={0.6} style={styles.toggleButton}>
                    {showDetails ? <Eye color="#C8E62E" size={20} /> : <EyeOff color="#C8E62E" size={20} />}
                    <Text style={styles.toggleButtonText}>
                        {showDetails ? " Hide Details" : " Show Details"}
                    </Text>
                </TouchableOpacity>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { paddingHorizontal: 24, marginBottom: 32, alignItems: 'center' },
    cardWrapper: { width: '100%', height: 220 },
    cardFace: { width: '100%', height: '100%', position: 'absolute', borderRadius: 24, backfaceVisibility: 'hidden', shadowColor: '#C8E62E', shadowOpacity: 0.0, shadowRadius: 10, elevation: 5 },
    frontCard: { backgroundColor: '#0e1725', borderWidth: 1.2, borderColor: 'rgba(200, 230, 46, 0.2)', zIndex: 2 },
    frontContent: { flex: 1, padding: 24, justifyContent: 'space-between' },
    cardTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    decorativeChip: { width: 40, height: 25, borderRadius: 6, backgroundColor: 'rgba(200, 230, 46, 0.15)', borderWidth: 1, borderColor: 'rgba(200, 230, 46, 0.3)' },
    cardTypeLabel: { color: 'rgba(255, 255, 255, 0.4)', fontSize: 10, fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace', letterSpacing: 2, fontWeight: '600' },
    cardBottomRow: { alignItems: 'flex-end' },
    holderLabel: { color: '#8A95A7', fontSize: 10, marginBottom: 4, textAlign: 'right', textTransform: 'uppercase', letterSpacing: 1, fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace' },
    holderName: { color: '#FFFFFF', fontSize: 18, fontWeight: 'bold', textAlign: 'right', letterSpacing: 1, fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace', textShadowColor: 'rgba(200, 230, 46, 0.3)', textShadowOffset: { width: 0, height: 0 }, textShadowRadius: 10 },
    backCard: { zIndex: 1 },
    gradientCard: { flex: 1, borderRadius: 24, padding: 24 },
    headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 },
    label: { color: 'rgba(15, 27, 45, 0.7)', fontWeight: '500', fontSize: 14 },
    blackChip: { minWidth: 40, height: 25, borderRadius: 6, backgroundColor: 'rgba(15, 27, 45, 0.1)', borderWidth: 1, borderColor: 'rgba(15, 27, 45, 0.2)', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, gap: 4 },
    timerText: { color: '#0F1B2D', fontSize: 11, fontWeight: 'bold', opacity: 0.7, fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace' },
    balanceText: { color: '#0F1B2D', fontSize: 36, fontWeight: 'bold', marginBottom: 24, marginTop: 8 },
    walletText: { color: '#0F1B2D', paddingTop: 5, fontSize: 12, marginBottom: 16, opacity: 0.5, fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace' },
    footer: { marginTop: 20, width: '100%', justifyContent: 'center', alignItems: 'center' },
    toggleButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 8 },
    toggleButtonText: { color: '#C8E62E', fontWeight: 'bold', fontSize: 14, textAlign: 'center', fontFamily:'monospace'},
});