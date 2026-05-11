import React, { useState, useEffect, useRef, useContext, useCallback } from 'react';
import {
    View, Text, TouchableOpacity, Alert, StyleSheet, Platform, Animated, TouchableWithoutFeedback, ActivityIndicator,
    DeviceEventEmitter, Dimensions, PixelRatio
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as LocalAuthentication from 'expo-local-authentication';
import { Eye, EyeOff, Clock } from 'lucide-react-native';
import { AuthContext } from '../AccountDetails';
import { useWalletBalances } from '../../assets/hooks/useWalletBalances'; 
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const widthBaseScale = SCREEN_WIDTH / 375;
const heightBaseScale = SCREEN_HEIGHT / 812;

function normalize(size, based = 'width') {
    const newSize = (based === 'height') ? size * heightBaseScale : size * widthBaseScale;
    return Math.round(PixelRatio.roundToNearestPixel(newSize));
}

const wp = (percent) => (percent * SCREEN_WIDTH) / 100;
const hp = (percent) => (percent * SCREEN_HEIGHT) / 100;

export function BalanceCard({ username, wallet_address }) {
    const { user } = useContext(AuthContext);
    const { usdAsset, isLoading, refreshBalances } = useWalletBalances(user); 
    const [showDetails, setShowDetails] = useState(false);
    const [timeLeft, setTimeLeft] = useState(0);
    const [storedUsername, setStoredUsername] = useState(null);
    const [storedWallet, setStoredWallet] = useState(null);
    
    const flipAnimation = useRef(new Animated.Value(0)).current;

    const displayName = username || storedUsername || 'Unknown User';
    const displayWalletAddress = wallet_address || storedWallet;
    const displayBalance = usdAsset?.balance?.toFixed(2) || "0.00";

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

    useEffect(() => {
        let interval;

        if (showDetails) {
            setTimeLeft(30);
            
            Animated.spring(flipAnimation, {
                toValue: 180, friction: 8, tension: 10, useNativeDriver: true
            }).start();
            
            /*
            setTimeout(() => {
                refreshBalances(true); 
            }, 100); */

            interval = setInterval(() => {
                setTimeLeft((prev) => {
                    if (prev <= 1) {
                        clearInterval(interval);
                        setShowDetails(false); 
                        return 0;
                    }
                    return prev - 1;
                });
            }, 1000);
        } else {
            Animated.spring(flipAnimation, {
                toValue: 0, friction: 8, tension: 10, useNativeDriver: true
            }).start();
        }

        return () => clearInterval(interval);
    }, [showDetails]);

    useEffect(() => {
        const fetchFallbacks = async () => {
            try {
                if (!username) {
                    const savedName = await AsyncStorage.getItem('username'); 
                    if (savedName) setStoredUsername(savedName);
                }
            
                if (!wallet_address) {
                    const savedWallet = await SecureStore.getItemAsync('user_wallet_address'); 
                    if (savedWallet) setStoredWallet(savedWallet);
                }
            } catch (err) {
                console.log("Eroare la citirea memoriei:", err);
            }
        };

        fetchFallbacks();
    }, [username, wallet_address]);

    const handleAuth = async () => {
        try {
            const hasHardware = await LocalAuthentication.hasHardwareAsync();
            if (!hasHardware) { setShowDetails(true); return; }
            
            const result = await LocalAuthentication.authenticateAsync({
                promptMessage: 'Confirm identity to view balance',
                fallbackLabel: 'Use Passcode',
            });

            if (result.success) setShowDetails(true);
        } catch (error) {
            Alert.alert("Error", "Authentication error.");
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
                    <LinearGradient colors={['#C8E62E', '#A8C61E']} style={styles.gradientCard}>
                        <View style={styles.headerRow}>
                            <Text style={styles.label}>Private Balance (USD)</Text>
                            <View style={styles.blackChip}>
                                <Clock size={Platform.select({ ios: 10, android: 8 })} color="#0F1B2D" style={{opacity: 0.6}} />
                                <Text style={styles.timerText}>{timeLeft}s</Text>
                            </View>
                        </View>

                        {isLoading && !usdAsset ? (
                            <ActivityIndicator size="small" color="#0F1B2D" style={{ marginTop: 8, marginBottom: 24 }} />
                        ) : (
                            <Text style={styles.balanceText}>${displayBalance}</Text>
                        )}

                        {displayWalletAddress && (
                            <Text style={styles.walletText}>Wallet address: {displayWalletAddress}</Text>
                        )}
                    </LinearGradient>
                </Animated.View>
            </View>

            <View style={styles.footer}>
                <TouchableOpacity onPress={toggleDetails} activeOpacity={0.6} style={styles.toggleButton}>
                    {showDetails ? 
                        <Eye color="#C8E62E" size={Platform.select({ ios: 20, android: 16 })} /> : 
                        <EyeOff color="#C8E62E" size={Platform.select({ ios: 20, android: 16 })} />
                    }
                    <Text style={styles.toggleButtonText}>
                        {showDetails ? " Hide Details" : " Show Details"}
                    </Text>
                </TouchableOpacity>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { 
        paddingHorizontal: Platform.select({ ios: 24, android: wp(5) }), 
        marginBottom: Platform.select({ ios: 32, android: hp(3) }), 
        alignItems: 'center', 
        paddingTop: Platform.select({ ios: 30, android: hp(2.5) }) 
    },
    cardWrapper: { 
        width: '100%', 
        height: Platform.select({ ios: 220, android: 170 }) 
    },
    cardFace: { 
        width: '100%', height: '100%', position: 'absolute', borderRadius: 24, 
        backfaceVisibility: 'hidden', shadowColor: '#C8E62E', shadowOpacity: 0.0, 
        shadowRadius: 10, elevation: 5, borderWidth: 0.3, borderColor: '#C0C0C0' 
    },
    frontCard: { backgroundColor: '#0e1725', zIndex: 2 },
    frontContent: { 
        flex: 1, 
        padding: Platform.select({ ios: 24, android: 16 }), 
        justifyContent: 'space-between' 
    },
    cardTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    decorativeChip: { 
        width: Platform.select({ ios: 40, android: 30 }), 
        height: Platform.select({ ios: 25, android: 18 }), 
        borderRadius: 6, backgroundColor: 'rgba(200, 230, 46, 0.15)', borderWidth: 1, borderColor: 'rgba(200, 230, 46, 0.3)' 
    },
    cardTypeLabel: { 
        color: 'rgba(255, 255, 255, 0.4)', 
        fontSize: Platform.select({ ios: 10, android: 8 }), 
        fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace', letterSpacing: 2, fontWeight: '600' 
    },
    cardBottomRow: { alignItems: 'flex-end' },
    holderLabel: { 
        color: '#8A95A7', 
        fontSize: Platform.select({ ios: 10, android: 8 }), 
        marginBottom: 4, textAlign: 'right', textTransform: 'uppercase', letterSpacing: 1, fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace' 
    },
    holderName: { 
        color: '#FFFFFF', 
        fontSize: Platform.select({ ios: 18, android: 14 }), 
        fontWeight: 'bold', textAlign: 'right', letterSpacing: 1, fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace', textShadowColor: 'rgba(200, 230, 46, 0.3)', textShadowOffset: { width: 0, height: 0 }, textShadowRadius: 10 
    },
    backCard: { zIndex: 1 },
    gradientCard: { 
        flex: 1, borderRadius: 24, 
        padding: Platform.select({ ios: 24, android: 16 }) 
    },
    headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 },
    label: { 
        color: 'rgba(15, 27, 45, 0.7)', fontWeight: '500', 
        fontSize: Platform.select({ ios: 14, android: 11 }) 
    },
    blackChip: { 
        minWidth: Platform.select({ ios: 40, android: 30 }), 
        height: Platform.select({ ios: 25, android: 20 }), 
        borderRadius: 6, backgroundColor: 'rgba(15, 27, 45, 0.1)', borderWidth: 1, borderColor: 'rgba(15, 27, 45, 0.2)', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, gap: 4 
    },
    timerText: { 
        color: '#0F1B2D', 
        fontSize: Platform.select({ ios: 11, android: 9 }), 
        fontWeight: 'bold', opacity: 0.7, fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace' 
    },
    balanceText: { 
        color: '#0F1B2D', 
        fontSize: Platform.select({ ios: 36, android: 26 }), 
        fontWeight: 'bold', 
        marginBottom: Platform.select({ ios: 24, android: 14 }), 
        marginTop: 8 
    },
    walletText: { 
        color: '#0F1B2D', paddingTop: 5, 
        fontSize: Platform.select({ ios: 12, android: 9 }), 
        marginBottom: 16, opacity: 0.5, fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace' 
    },
    footer: { 
        marginTop: Platform.select({ ios: 20, android: 10 }), 
        width: '100%', justifyContent: 'center', alignItems: 'center' 
    },
    toggleButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 8 },
    toggleButtonText: { 
        color: '#C8E62E', fontWeight: 'bold', 
        fontSize: Platform.select({ ios: 14, android: 11 }), 
        textAlign: 'center', fontFamily: 'monospace'
    },
});