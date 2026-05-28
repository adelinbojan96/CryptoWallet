import React, { useState, useEffect, useRef, useContext } from "react";
import { 
    StyleSheet, 
    View, 
    Text, 
    TextInput, 
    TouchableOpacity, 
    Image, 
    Keyboard, 
    TouchableWithoutFeedback, 
    ScrollView, 
    Alert, 
    Dimensions, 
    Modal, 
    PixelRatio, 
    Platform 
} from "react-native";
import { AuthContext } from "../components/AccountDetails";
import { WalletService } from "../components/WalletService";
import * as SecureStore from 'expo-secure-store';
import * as Clipboard from 'expo-clipboard';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const widthBaseScale = SCREEN_WIDTH / 375;
const heightBaseScale = SCREEN_HEIGHT / 812;

function normalize(size, based = 'width') {
    const newSize = (based === 'height') ? size * heightBaseScale : size * widthBaseScale;
    return Math.round(PixelRatio.roundToNearestPixel(newSize));
}

const wp = (percent) => (percent * SCREEN_WIDTH) / 100;
const hp = (percent) => (percent * SCREEN_HEIGHT) / 100;

export default function Register({ navigation }) {
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [email, setEmail] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [loadingMessage, setLoadingMessage] = useState("Creating Account...");
    const [loadingDescription, setLoadingDescription] = useState("Please check your email to continue.");
    const [showLegalModal, setShowLegalModal] = useState(false);

    const [showPrivateKeyModal, setShowPrivateKeyModal] = useState(false);
    const [generatedWallet, setGeneratedWallet] = useState(null);
    const [isKeyCopied, setIsKeyCopied] = useState(false);

    const { login } = useContext(AuthContext);
    const pollingInterval = useRef(null);

    useEffect(() => {
        return () => {
            if (pollingInterval.current) clearInterval(pollingInterval.current);
        };
    }, []);

    const onRegisterPress = () => {
        if (!username || !password || !confirmPassword || !email) {
            Alert.alert("Missing Fields", "Please fill in all fields.");
            return;
        }
        if (password !== confirmPassword) {
            Alert.alert("Error", "Passwords do not match!");
            return;
        }
        setShowLegalModal(true);
    };

    const handleDevAutologin = async () => {
        const u = "adelinbojan";
        const p = "Bojanadelin11!";
        const e = "adelinbojan96@gmail.com";
        
        setUsername(u); setPassword(p); setConfirmPassword(p); setEmail(e);
        
        setLoadingMessage("Generating Hardcoded Identity...");
        setLoadingDescription("Please do not close the app.");
        setIsLoading(true);

        try {
            const walletData = await WalletService.getOrCreateWallet();
            setGeneratedWallet(walletData);
            setIsLoading(false);
            setShowPrivateKeyModal(true); 
        } catch (error) {
            setIsLoading(false);
            Alert.alert("Error", "Could not generate wallet.");
        }
    };

    const handleLegalConfirm = async () => {
        setShowLegalModal(false);
        setLoadingMessage("Generating cryptographic identity...");
        setLoadingDescription("This might take a while. Please do not close the app.");
        setIsLoading(true);

        try {
            const walletData = await WalletService.getOrCreateWallet();
            setGeneratedWallet(walletData);
            setIsLoading(false);
            setShowPrivateKeyModal(true);
        } catch (error) {
            setIsLoading(false);
            Alert.alert("Error", "Could not generate wallet.");
        }
    };

    const copyToClipboard = async () => {
        await Clipboard.setStringAsync(generatedWallet.privateKey);
        setIsKeyCopied(true);
    };

    const proceedWithRegistration = async () => {
        setShowPrivateKeyModal(false);
        setIsLoading(true);
        setLoadingMessage("Creating Secure Wallet...");

        try {
            const payload = {
                username: username,
                password: password,
                email: email,
                public_key: generatedWallet.publicKey,
                wallet_address: generatedWallet.address
            };

            const response = await fetch(`${process.env.EXPO_PUBLIC_GATEWAY_URL}/register/`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });

            const data = await response.json();

            if (response.ok) {
                startPollingForVerification(username);
            } else {
                setIsLoading(false);
                Alert.alert("Registration Failed", JSON.stringify(data));
            }
        } catch (error) {
            setIsLoading(false);
            Alert.alert("Registration Error", error.message);
        }
    };

    const startPollingForVerification = (username) => {
        setLoadingMessage("Waiting for Email Verification...");

        pollingInterval.current = setInterval(async () => {
            try {
                const response = await fetch(`${process.env.EXPO_PUBLIC_GATEWAY_URL}/check-status/?username=${username}`);
                const data = await response.json();

                if (data.verified === true) {
                    clearInterval(pollingInterval.current);
                    setLoadingMessage("Securing Session...");

                    try {
                        const loginResp = await fetch(`${process.env.EXPO_PUBLIC_GATEWAY_URL}/login/`, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ username: username, password: password })
                        });

                        const loginData = await loginResp.json();

                        if (loginResp.ok) {
                            await SecureStore.setItemAsync('jwt_token', loginData.access);

                            setIsLoading(false);
                            const userData = {
                                username: username,
                                wallet_address: generatedWallet.address,
                                public_key: generatedWallet.publicKey,
                                private_key: generatedWallet.privateKey,
                                email: email,
                            };

                            await login({ ...loginData, ...userData });

                            navigation.replace('HomeDashboard', {
                                username: username,
                                wallet_address: generatedWallet.address
                            });
                        } else {
                            setIsLoading(false);
                            Alert.alert("Login failed", "Account verified, but auto-login failed. Please login manually.");
                            navigation.replace('Login');
                        }
                    } catch (e) {
                        setIsLoading(false);
                        navigation.replace('Login');
                    }
                }
            } catch (error) {}
        }, 3000);
    };

    return (
        <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
            <View style={styles.container}>
                <Image source={require("../assets/background_register.png")} style={styles.topRightWave} />
                
                <View style={styles.titleContainer}>
                    <Text style={styles.title}>Register  Account</Text>
                </View>

                <View style={styles.scrollWindow}>
                    <ScrollView 
                        persistentScrollbar={true} 
                        indicatorStyle="black" 
                        contentContainerStyle={styles.scrollContent}
                        showsVerticalScrollIndicator={false}
                    >
                        <TextInput style={styles.input} placeholder="Enter username" placeholderTextColor="#4A6A8A" value={username} onChangeText={setUsername} autoCapitalize="none" />
                        <TextInput style={[styles.input, { marginTop: hp(2) }]} placeholder="Enter password" placeholderTextColor="#4A6A8A" value={password} onChangeText={setPassword} secureTextEntry={true} autoCapitalize="none" />
                        <TextInput style={[styles.input, { marginTop: hp(2) }]} placeholder="Confirm password" placeholderTextColor="#4A6A8A" value={confirmPassword} onChangeText={setConfirmPassword} secureTextEntry={true} autoCapitalize="none" />
                        <TextInput style={[styles.input, { marginTop: hp(2) }]} placeholder="Enter email" placeholderTextColor="#4A6A8A" value={email} onChangeText={setEmail} autoCapitalize="none" />
                    </ScrollView>
                </View>

                <View style={styles.registerView}>
                    <TouchableOpacity style={styles.registerButton} onPress={onRegisterPress} disabled={isLoading}>
                        <Image source={require("../assets/rotating_ethereum.gif")} style={styles.ethereumIcon} />
                        <Text style={styles.buttonText}>{isLoading ? "PROCESSING..." : "REGISTER  ACCOUNT"}</Text>
                    </TouchableOpacity>
                </View>
                {/* 
                <View style={styles.googleRegisterView}>
                    <TouchableOpacity style={styles.googleButton} onPress={handleDevAutologin} disabled={isLoading}>
                        <Image source={require("../assets/google_symbol.png")} style={styles.googleIcon} />
                        <Text style={styles.googleButtonText}>DEV AUTOLOGIN</Text>
                    </TouchableOpacity>
                </View>
                */}

                <View style={styles.loginView}>
                    <TouchableOpacity onPress={() => {navigation.navigate('Login')}}>
                        <Text style={styles.loginText}>
                            Go back to Login
                        </Text>
                    </TouchableOpacity>
                </View>

                {isLoading && (
                    <View style={styles.loadingContainer}>
                        <Image source={require("../assets/rotating_ethereum_cycle.gif")} style={styles.loadingGif} />
                        <Text style={styles.loadingText}>{loadingMessage}</Text>
                        <Text style={styles.subText}>{loadingDescription}</Text>
                    </View>
                )}

                <Modal visible={showLegalModal} transparent={true} animationType="fade" onRequestClose={() => setShowLegalModal(false)}>
                    <View style={styles.modalOverlay}>
                        <View style={styles.modalContent}>
                            <Text style={styles.modalTitle}>Legal Confirmation</Text>
                            <Text style={styles.modalText}>
                                By proceeding, you confirm that:{"\n\n"}
                                1. You are 18 years of age or older.{"\n"}
                                2. You are legally authorized to perform cryptocurrency transactions in your jurisdiction.
                            </Text>
                            <View style={styles.modalButtons}>
                                <TouchableOpacity style={[styles.modalBtn, styles.modalBtnNo]} onPress={() => setShowLegalModal(false)}>
                                    <Text style={styles.modalBtnTextWhite}>No</Text>
                                </TouchableOpacity>
                                <TouchableOpacity style={[styles.modalBtn, styles.modalBtnYes]} onPress={handleLegalConfirm}>
                                    <Text style={styles.modalBtnTextDark}>Confirm</Text>
                                </TouchableOpacity>
                            </View>
                        </View>
                    </View>
                </Modal>

                <Modal visible={showPrivateKeyModal} transparent={true} animationType="slide" onRequestClose={() => {}}>
                    <View style={styles.modalOverlay}>
                        <View style={styles.modalContent}>
                            <Text style={styles.modalTitle}>CRITICAL SECURITY WARNING</Text>
                            <Text style={[styles.modalText, {color: '#e74c3c', fontWeight: 'bold', textAlign: 'center'}]}>
                                This key represents your private key code.{"\n\n"}
                                If you decide to access this account from another device or reinstall your app, you won't be able to access your account without it.
                            </Text>
                            <View style={styles.keyContainer}>
                                <Text style={styles.keyText}>{generatedWallet ? generatedWallet.privateKey : ''}</Text>
                            </View>
                            <TouchableOpacity style={styles.copyButton} onPress={copyToClipboard}>
                                <Text style={styles.modalBtnTextDark}>{isKeyCopied ? "COPIED ✓" : "COPY TO CLIPBOARD"}</Text>
                            </TouchableOpacity>
                            <View style={styles.modalButtons}>
                                <TouchableOpacity 
                                    style={[styles.modalBtn, isKeyCopied ? styles.modalBtnYes : styles.modalBtnDisabled]} 
                                    onPress={proceedWithRegistration} 
                                    disabled={!isKeyCopied}
                                >
                                    <Text style={isKeyCopied ? styles.modalBtnTextDark : styles.modalBtnTextGray}>PROCEED FURTHER</Text>
                                </TouchableOpacity>
                            </View>
                        </View>
                    </View>
                </Modal>
            </View>
        </TouchableWithoutFeedback>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#0F1B2D', alignItems: 'center' },
    topRightWave: { 
        position: 'absolute', top: 0, right: 0, 
        width: wp(100), height: hp(65), 
        resizeMode: 'cover', tintColor: '#C8E62E', zIndex: 0 
    },
    titleContainer: { 
        alignSelf: 'flex-start', 
        paddingTop: hp(11), 
        paddingLeft: Platform.select({ ios: wp(20), android: wp(17)}), 
    },
    title: { 
        fontSize: Platform.select({ ios: normalize(30), android: normalize(21) }), 
        fontWeight: 'bold', 
        color: '#0F1B2D', 
        fontFamily: 'Farah' 
    },
    scrollWindow: { 
        height: hp(38), 
        width: '100%', 
        marginTop: hp(25) 
    },
    scrollContent: { alignItems: 'center', paddingBottom: hp(2) },
    input: { 
        width: wp(80), 
        height: normalize(50, 'height'), 
        backgroundColor: '#FFFFFF', 
        borderRadius: 10, 
        color: '#0F1B2D', 
        fontSize: Platform.select({ ios: normalize(14), android: normalize(11) }), 
        fontFamily: 'monospace', 
        paddingHorizontal: wp(5),
        ...Platform.select({
            ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.25, shadowRadius: 3.84 },
            android: { elevation: 5 }
        })
    },
    registerView: { alignItems: 'center', },
    registerButton: { 
        width: wp(65), height: normalize(50, 'height'), 
        backgroundColor: '#C8E62E', justifyContent: 'center', 
        alignItems: 'center', flexDirection: 'row', borderRadius: 15,
        elevation: 10, shadowColor: '#C8E62E', shadowOpacity: 0.5, shadowRadius: 5
    },
    ethereumIcon: { width: normalize(25), height: normalize(25), marginRight: 10 },
    buttonText: { 
        color: '#0F1B2D', fontWeight: '900', 
        fontSize: Platform.OS === 'ios' ? normalize(12) : normalize(9), fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace', 
        letterSpacing: 1 
    },
    googleRegisterView: { alignItems: 'center', marginTop: hp(2.5) },
    googleButton: { 
        width: wp(65), height: normalize(50, 'height'), 
        backgroundColor: '#FFFFFF', justifyContent: 'center', 
        alignItems: 'center', flexDirection: 'row', borderRadius: 15,
        elevation: 5, shadowColor: '#000', shadowOpacity: 0.2
    },
    googleIcon: { width: normalize(20), height: normalize(20), marginRight: 10 },
    googleButtonText: { color: '#0F1B2D', fontWeight: '900', fontSize: normalize(10), letterSpacing: 1 },
    modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'center', alignItems: 'center' },
    modalContent: { 
        width: wp(85), backgroundColor: '#0F1B2D', borderRadius: 20, 
        padding: wp(6), alignItems: 'center', elevation: 20, 
        borderColor: '#C8E62E', borderWidth: 0.5 
    },
    modalTitle: { fontSize: normalize(18), fontWeight: 'bold', color: '#C8E62E', marginBottom: hp(2), textAlign: 'center' },
    modalText: { fontSize: normalize(12), color: '#ece5e5', textAlign: 'left', lineHeight: normalize(20), marginBottom: hp(2) },
    modalButtons: { flexDirection: 'row', justifyContent: 'space-between', width: '100%', gap: 15, marginTop: hp(2) },
    modalBtn: { flex: 1, height: normalize(50, 'height'), borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
    modalBtnNo: { backgroundColor: '#c0392b' },
    modalBtnYes: { backgroundColor: '#C8E62E' },
    modalBtnDisabled: { backgroundColor: '#3A4A5A' },
    modalBtnTextWhite: { color: '#FFFFFF', fontWeight: '900', fontSize: normalize(14) },
    modalBtnTextDark: { color: '#0F1B2D', fontWeight: '900', fontSize: normalize(14) },
    modalBtnTextGray: { color: '#8A95A7', fontWeight: '900', fontSize: normalize(14) },
    keyContainer: { 
        backgroundColor: '#1A2942', padding: 15, borderRadius: 10, 
        width: '100%', marginBottom: hp(2), borderWidth: 1, borderColor: '#2A3B55' 
    },
    keyText: { color: '#C8E62E', fontSize: normalize(11), textAlign: 'center', fontFamily: 'monospace' },
    copyButton: { 
        backgroundColor: '#C8E62E', height: normalize(45, 'height'), 
        borderRadius: 10, marginBottom: hp(1), width: '100%', alignItems: 'center', justifyContent: 'center' 
    },

    loginView: { 
        alignItems: 'center', 
        marginTop: hp(3) 
    },
    loginText: { 
        color: 'rgba(255,255,255,0.7)', 
        fontSize: Platform.select({ ios: normalize(13), android: normalize(11) }),
        letterSpacing: 1.4, 
        fontFamily: 'monospace' 
    },
    loadingContainer: { 
        position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, 
        backgroundColor: 'rgba(15, 27, 45, 0.95)', justifyContent: 'center', 
        alignItems: 'center', zIndex: 1000 
    },
    loadingGif: { width: wp(40), height: wp(40) },
    loadingText: { marginTop: hp(2), color: '#C8E62E', fontSize: normalize(14), fontWeight: 'bold' },
    subText: { color: '#ece5e5', fontSize: normalize(12), marginTop: hp(1) }
});