import * as SecureStore from "expo-secure-store";
import { 
    StyleSheet, 
    View, 
    Text, 
    TouchableOpacity, 
    TextInput, 
    Image, 
    Keyboard, 
    TouchableWithoutFeedback, 
    Modal, 
    LogBox, 
    Dimensions, 
    PixelRatio, 
    Platform 
} from "react-native";
import { useState, useContext } from "react";
import { AuthContext } from "../components/AccountDetails";
import { WalletService } from "../components/WalletService";

// Helperi pentru Responsivitate
const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

const widthBaseScale = SCREEN_WIDTH / 375;
const heightBaseScale = SCREEN_HEIGHT / 812;

function normalize(size, based = 'width') {
    const newSize = (based === 'height') ? size * heightBaseScale : size * widthBaseScale;
    return Math.round(PixelRatio.roundToNearestPixel(newSize));
}

const wp = (percent) => (percent * SCREEN_WIDTH) / 100;
const hp = (percent) => (percent * SCREEN_HEIGHT) / 100;

LogBox.ignoreLogs([
    "Codegen didn't run",
    "expo-notifications"
]);

export default function Login({ navigation }) {
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [showImportModal, setShowImportModal] = useState(false);
    const [importedPrivateKey, setImportedPrivateKey] = useState('');
    const [tempUserData, setTempUserData] = useState(null);
    const [isLoading, setIsLoading] = useState(false);
    const [loadingMessage, setLoadingMessage] = useState('');

    const { login } = useContext(AuthContext);

    const handleLogin = async () => {
        if (!username || !password) {
            alert("Please enter both username and password!");
            return;
        }

        try {
            const payload = { username, password, expo_push_token: "" };
            const response = await fetch(`${process.env.EXPO_PUBLIC_GATEWAY_URL}/login/`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });

            const data = await response.json();

            if (response.ok) {
                await SecureStore.setItemAsync('jwt_token', data.access);
                const storedKey = await SecureStore.getItemAsync('user_private_key');

                if (storedKey) {
                    const walletData = await WalletService.getOrCreateWallet();
                    if (walletData.address.toLowerCase() === data.wallet_address.toLowerCase()) {
                        await login({ ...data, public_key: walletData.publicKey, private_key: walletData.privateKey });
                        navigation.navigate('HomeDashboard', { username: data.username, wallet_address: data.wallet_address });
                    } else {
                        setTempUserData(data);
                        setShowImportModal(true);
                    }
                } else {
                    setTempUserData(data);
                    setShowImportModal(true);
                }
            } else {
                alert(data.detail || "Login failed.");
            }
        } catch (error) {
            console.error("Technical Login Error:", error);
            alert("Network connection error. Ensure Tailscale is active.");
        }
    };
    
    const handleGoogleLogin = async () => {
        alert("Google Authentication coming soon!");
    };

    const handleVerifyImport = async () => {
        if (!importedPrivateKey) {
            alert("Please enter your private key.");
            return;
        }

        setShowImportModal(false);
        setLoadingMessage("Verifying Cryptographic Identity...");
        setIsLoading(true);

        try {
            await SecureStore.setItemAsync('user_private_key', importedPrivateKey.trim());
            const walletData = await WalletService.getOrCreateWallet();

            if (walletData.address.toLowerCase() === tempUserData.wallet_address.toLowerCase()) {
                await login({ ...tempUserData, public_key: walletData.publicKey, private_key: walletData.privateKey });
                setIsLoading(false);
                setImportedPrivateKey('');
                navigation.navigate('HomeDashboard', { username: tempUserData.username, wallet_address: tempUserData.wallet_address });
            } else {
                await SecureStore.deleteItemAsync('user_private_key');
                setIsLoading(false);
                setShowImportModal(true);
                alert("Identity mismatch: This private key does not match your account.");
            }
        } catch (error) {
            await SecureStore.deleteItemAsync('user_private_key');
            setIsLoading(false);
            setShowImportModal(true);
            alert("Invalid private key format.");
        }
    };

    return (
        <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
            <View style={styles.container}>
                <Image source={require("../assets/background.png")} style={styles.topRightWave} />
                
                <View style={styles.welcomeView}>
                    <View style={styles.titleContainer}>
                        <Text style={styles.title}>Log  into</Text>
                        <Text style={styles.title}>your  account</Text>
                    </View>
                </View>

                <View style={styles.middleContainer}>
                    <TextInput 
                        style={styles.input} 
                        placeholder="Enter username" 
                        placeholderTextColor="#4A6A8A" 
                        value={username} 
                        onChangeText={setUsername} 
                        autoCapitalize="none" 
                    />
                    <TextInput 
                        style={[styles.input, { marginTop: hp(3.5) }]} 
                        placeholder="Enter password" 
                        placeholderTextColor="#4A6A8A" 
                        value={password} 
                        onChangeText={setPassword} 
                        secureTextEntry={true} 
                        autoCapitalize="none" 
                    />
                </View>

                <View style={styles.loginView}>
                    <TouchableOpacity style={styles.loginButton} onPress={handleLogin}>
                        <Image source={require("../assets/rotating_ethereum.gif")} style={styles.ethereumIcon} />
                        <Text style={styles.buttonText}>LOG INTO PLATFORM</Text>
                    </TouchableOpacity>
                </View>

                <View style={styles.googleLoginView}>
                    <TouchableOpacity style={styles.googleButton} onPress={handleGoogleLogin}>
                        <Image source={require("../assets/google_symbol.png")} style={styles.googleIcon} />
                        <Text style={styles.googleButtonText}>   LOG WITH GOOGLE</Text>
                    </TouchableOpacity>
                </View>

                <View style={styles.registerView}>
                    <TouchableOpacity onPress={() => {navigation.navigate('Register')}}>
                        <Text style={styles.registerText}>
                            <Text style={styles.highlightText}>Register here</Text>
                            {'\n'}if you do not have an account.
                        </Text>
                    </TouchableOpacity>
                </View>

                <Modal visible={showImportModal} transparent={true} animationType="slide" onRequestClose={() => setShowImportModal(false)}>
                    <View style={styles.modalOverlay}>
                        <View style={styles.modalContent}>
                            <Text style={styles.modalTitle}>DEVICE NOT RECOGNIZED</Text>
                            <Text style={styles.modalText}>
                                We couldn't find the private key on this device. To access your ZK-Rollup funds, please paste your backup private key below.
                            </Text>
                            <TextInput 
                                style={styles.keyInput} 
                                placeholder="0x..." 
                                placeholderTextColor="#4A6A8A" 
                                value={importedPrivateKey} 
                                onChangeText={setImportedPrivateKey} 
                                autoCapitalize="none" 
                                multiline={true} 
                            />
                            <View style={styles.modalButtons}>
                                <TouchableOpacity style={[styles.modalBtn, styles.modalBtnNo]} onPress={() => { setShowImportModal(false); setImportedPrivateKey(''); setTempUserData(null); }}>
                                    <Text style={styles.modalBtnTextWhite}>CANCEL</Text>
                                </TouchableOpacity>
                                <TouchableOpacity style={[styles.modalBtn, styles.modalBtnYes]} onPress={handleVerifyImport}>
                                    <Text style={styles.modalBtnTextDark}>VERIFY</Text>
                                </TouchableOpacity>
                            </View>
                        </View>
                    </View>
                </Modal>

                {isLoading && (
                    <View style={styles.loadingContainer}>
                        <Image source={require("../assets/rotating_ethereum_cycle.gif")} style={styles.loadingGif} />
                        <Text style={styles.loadingText}>{loadingMessage}</Text>
                        <Text style={styles.subText}>Please wait while we secure your session.</Text>
                    </View>
                )}
            </View>
        </TouchableWithoutFeedback>
    );
}

const styles = StyleSheet.create({
    container: { 
        backgroundColor: '#0F1B2D', 
        flex: 1 
    },
    topRightWave: { 
        position: 'absolute', 
        top: 0, 
        right: 0, 
        width: wp(100), 
        height: hp(65), 
        resizeMode: 'cover', 
        tintColor: '#C8E62E', 
        zIndex: 0 
    },
    welcomeView: { 
        alignSelf: 'flex-start', 
        paddingTop: hp(8), 
        paddingLeft: wp(5) 
    },
    title: { 
        fontSize: Platform.select({ ios: normalize(34), android: normalize(22) }), 
        fontWeight: 'bold', 
        color: '#0F1B2D', 
        fontFamily: Platform.OS === 'ios' ? 'Farah' : 'sans-serif-medium', 
        marginTop: hp(1) 
    },
    highlightText: { 
        color: '#C8E62E', 
        fontWeight: 'bold',
        textAlign: 'center', 
    },
    titleContainer: { 
        paddingHorizontal: wp(2), 
        paddingVertical: hp(1) 
    },
    middleContainer: { 
        marginTop: hp(24), 
        alignItems: 'center' 
    },
    input: { 
        width: wp(80), 
        height: normalize(50, 'height'), 
        backgroundColor: '#FFFFFF', 
        borderRadius: 10, 
        color: '#0F1B2D', 
        fontSize: normalize(14), 
        fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace', 
        paddingHorizontal: wp(5),
        ...Platform.select({
            ios: {
                shadowColor: '#000',
                shadowOffset: { width: 0, height: 2 },
                shadowOpacity: 0.25,
                shadowRadius: 3.84,
            },
            android: {
                elevation: 5,
            },
        }),
    },
    loginView: { 
        alignItems: 'center', 
        marginTop: hp(6) 
    },
    loginButton: { 
        width: wp(60), 
        height: normalize(50, 'height'), 
        backgroundColor: '#C8E62E', 
        justifyContent: 'center', 
        alignItems: 'center', 
        flexDirection: 'row', 
        borderRadius: 15,
        elevation: 10,
        shadowColor: '#C8E62E',
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: 0.8,
        shadowRadius: 3,
    },
    googleLoginView: { 
        alignItems: 'center', 
        marginTop: hp(3) 
    },
    googleButton: { 
        width: wp(60), 
        height: normalize(50, 'height'), 
        backgroundColor: '#FFFFFF', 
        justifyContent: 'center', 
        alignItems: 'center', 
        flexDirection: 'row', 
        borderRadius: 15,
        elevation: 5,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.25,
        shadowRadius: 3.84,
    },
    ethereumIcon: { 
        // Android Smaller: normalize(20), iOS: normalize(25)
        width: Platform.select({ ios: normalize(25), android: normalize(20) }), 
        height: Platform.select({ ios: normalize(25), android: normalize(20) }), 
        marginRight: 10 
    },
    googleIcon: { 
        // Android Smaller: normalize(14), iOS: normalize(18)
        width: Platform.select({ ios: normalize(18), android: normalize(14) }), 
        height: Platform.select({ ios: normalize(18), android: normalize(14) }), 
        marginRight: 10 
    },
    registerView: { 
        alignItems: 'center', 
        marginTop: hp(3) 
    },
    registerText: { 
        color: 'rgba(255,255,255,0.7)', 
        // iOS Bigger
        fontSize: Platform.select({ ios: normalize(13), android: normalize(11) }), 
        fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace' 
    },
    buttonText: { 
        color: '#0F1B2D', 
        fontWeight: '900', 
        fontSize: Platform.select({ ios: normalize(12), android: normalize(9) }), 
        fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace', 
        letterSpacing: 1 
    },
    googleButtonText: { 
        color: '#0F1B2D', 
        fontWeight: '900', 
        // iOS Bigger
        fontSize: Platform.select({ ios: normalize(12), android: normalize(9) }), 
        fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace', 
        letterSpacing: 1 
    },
    modalOverlay: { 
        flex: 1, 
        backgroundColor: 'rgba(0,0,0,0.85)', 
        justifyContent: 'center', 
        alignItems: 'center' 
    },
    modalContent: { 
        width: wp(85), 
        backgroundColor: '#0F1B2D', 
        borderRadius: 20, 
        padding: wp(6), 
        alignItems: 'center', 
        borderColor: '#C8E62E', 
        borderWidth: 0.5 
    },
    modalTitle: { 
        fontSize: normalize(18), 
        fontWeight: 'bold', 
        color: '#e74c3c', 
        marginBottom: hp(2), 
        textAlign: 'center' 
    },
    modalText: { 
        fontSize: normalize(12), 
        color: '#ece5e5', 
        textAlign: 'center', 
        lineHeight: normalize(20), 
        marginBottom: hp(3) 
    },
    keyInput: { 
        width: '100%', 
        minHeight: hp(10), 
        backgroundColor: '#1A2942', 
        borderRadius: 10, 
        color: '#C8E62E', 
        fontSize: normalize(12), 
        padding: 15, 
        marginBottom: hp(2), 
        textAlignVertical: 'top' 
    },
    modalButtons: { 
        flexDirection: 'row', 
        justifyContent: 'space-between', 
        width: '100%' 
    },
    modalBtn: { 
        flex: 0.48, 
        height: normalize(45, 'height'), 
        borderRadius: 12, 
        alignItems: 'center', 
        justifyContent: 'center' 
    },
    modalBtnNo: { backgroundColor: '#3A4A5A' },
    modalBtnYes: { backgroundColor: '#C8E62E' },
    modalBtnTextWhite: { color: '#FFFFFF', fontWeight: '900', fontSize: normalize(13) },
    modalBtnTextDark: { color: '#0F1B2D', fontWeight: '900', fontSize: normalize(13) },
    loadingContainer: { 
        position: 'absolute', 
        top: 0, 
        left: 0, 
        right: 0, 
        bottom: 0, 
        backgroundColor: 'rgba(15, 27, 45, 0.95)', 
        justifyContent: 'center', 
        alignItems: 'center', 
        zIndex: 999 
    },
    loadingGif: { width: wp(40), height: wp(40) },
    loadingText: { marginTop: hp(2), color: '#C8E62E', fontSize: normalize(16), fontWeight: 'bold' },
    subText: { color: '#ece5e5', fontSize: normalize(11), marginTop: hp(1) }
});