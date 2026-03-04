import {
    StyleSheet,
    View,
    Text,
    TouchableOpacity,
    TextInput,
    Image,
    Keyboard,
    TouchableWithoutFeedback,
    Modal
} from "react-native";
import { useState, useContext } from "react";
import { AuthContext } from "../components/AccountDetails";
import * as SecureStore from 'expo-secure-store';
import { ethers } from 'ethers';

export default function Login({navigation}) {
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');

    const [showImportModal, setShowImportModal] = useState(false);
    const [importedPrivateKey, setImportedPrivateKey] = useState('');
    const [tempUserData, setTempUserData] = useState(null);

    const [isLoading, setIsLoading] = useState(false);
    const [loadingMessage, setLoadingMessage] = useState('');

    const { login } = useContext(AuthContext);
    const PYTHON_GATEWAY_SERVER_URL = 'http://100.126.72.9:8088/api/gateway/';

    const handleLogin = async () => {
        if (!username || !password) {
            alert("Please enter both username and password!");
            return;
        }

        const payload = {
            username: username,
            password: password,
        }

        try {
            const response = await fetch(PYTHON_GATEWAY_SERVER_URL + 'login/', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(payload),
            });

            const data = await response.json();

            if (response.ok) {
                const storedKey = await SecureStore.getItemAsync('user_private_key');

                if (storedKey) {
                    await login(data);
                    navigation.navigate('HomeDashboard', {
                        username: data.username,
                        wallet_address: data.wallet_address
                    });
                } else {
                    setTempUserData(data);
                    setShowImportModal(true);
                }
            } else {
                let errorMessage = "Login failed.";

                if (data && typeof data === 'object') {
                    const errorKeys = Object.keys(data);
                    if (errorKeys.length > 0) {
                        errorMessage = errorKeys[0];
                    }
                }

                alert(errorMessage);
            }
        }
        catch (error) {
            alert("Network error. Please check your internet connection or if the server is running.");
        }
    }

    const handleVerifyImport = async () => {
        if (!importedPrivateKey) {
            alert("Please enter your private key.");
            return;
        }

        setShowImportModal(false);
        setLoadingMessage("Verifying Cryptographic Identity...");
        setIsLoading(true);

        setTimeout(async () => {
            try {
                const cleanKey = importedPrivateKey.trim();
                const wallet = new ethers.Wallet(cleanKey);

                if (wallet.address.toLowerCase() === tempUserData.wallet_address.toLowerCase()) {
                    await SecureStore.setItemAsync('user_private_key', wallet.privateKey);
                    await SecureStore.setItemAsync('user_wallet_address', wallet.address);

                    await login(tempUserData);
                    setIsLoading(false);
                    setImportedPrivateKey('');

                    navigation.navigate('HomeDashboard', {
                        username: tempUserData.username,
                        wallet_address: tempUserData.wallet_address
                    });
                } else {
                    setIsLoading(false);
                    setShowImportModal(true);
                    alert("Identity mismatch: This private key does not match your account's registered wallet.");
                }
            } catch (error) {
                setIsLoading(false);
                setShowImportModal(true);
                alert("Invalid private key format.");
            }
        }, 100);
    };

    return (
        <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
            <View style={styles.container}>
                <Image
                    source={require("../assets/background.png")}
                    style={styles.topRightWave}
                />
                <View style={styles.welcomeView}>
                    <View style={styles.titleContainer}>
                        <Text style={styles.title}>Log  into</Text>
                        <Text style={styles.title}>your  account</Text>
                    </View>
                </View>
                <View style = {styles.middleContainer}>
                    <TextInput
                        style={styles.input}
                        placeholder="Enter username"
                        placeholderTextColor="#4A6A8A"
                        value={username}
                        onChangeText={setUsername}
                        autoCapitalize="none"
                    />
                    <TextInput
                        style={[styles.input, { marginTop: 30 }]}
                        placeholder="Enter password"
                        placeholderTextColor="#4A6A8A"
                        value={password}
                        onChangeText={setPassword}
                        secureTextEntry={true}
                        autoCapitalize="none"
                    />
                </View>

                <View style={styles.loginView}>
                    <TouchableOpacity
                        style = {styles.loginButton}
                        onPress={handleLogin}
                    >
                        <Image
                            source={require("../assets/rotating_ethereum.gif")}
                            style={styles.ethereumIcon}
                        />
                        <Text style={styles.buttonText}>LOG INTO PLATFORM</Text>
                    </TouchableOpacity>
                </View>

                <View style={styles.registerView}>
                    <TouchableOpacity
                        onPress={() => {navigation.navigate('Register')}}
                    >
                        <Text style={styles.registerText}>
                            <Text style={styles.highlightText}>
                                Register here
                            </Text>
                            {' '}if you do not have an account.
                        </Text>
                    </TouchableOpacity>
                </View>

                <Modal
                    visible={showImportModal}
                    transparent={true}
                    animationType="slide"
                    onRequestClose={() => setShowImportModal(false)}
                >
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
                                <TouchableOpacity
                                    style={[styles.modalBtn, styles.modalBtnNo]}
                                    onPress={() => {
                                        setShowImportModal(false);
                                        setImportedPrivateKey('');
                                        setTempUserData(null);
                                    }}
                                >
                                    <Text style={styles.modalBtnTextWhite}>CANCEL</Text>
                                </TouchableOpacity>

                                <TouchableOpacity
                                    style={[styles.modalBtn, styles.modalBtnYes]}
                                    onPress={handleVerifyImport}
                                >
                                    <Text style={styles.modalBtnTextDark}>VERIFY</Text>
                                </TouchableOpacity>
                            </View>
                        </View>
                    </View>
                </Modal>

                {isLoading && (
                    <View style={styles.loadingContainer}>
                        <Image
                            source={require("../assets/rotating_ethereum_cycle.gif")}
                            style={styles.loadingGif}
                        />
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
        width: '100%',
        height: 550,
        resizeMode: 'cover',
        tintColor: '#C8E62E',
        zIndex: 0,
    },
    topRightDesign: {
        position: 'absolute',
        top: -90,
        right: -90,
        width: 250,
        height: 250,
        borderRadius: 140,
        backgroundColor: 'rgba(200, 230, 46, 0.6)',
        zIndex: 0,
    },
    welcomeView: {
        alignSelf: 'flex-start',
        paddingTop: 60,
        paddingLeft: 20
    },
    loginView: {
        alignItems: 'center',
        marginTop: 90
    },
    registerView: {
        alignItems: 'center',
        marginTop: 30
    },
    title: {
        fontSize: 32,
        fontWeight: 'bold',
        color: '#0F1B2D',
        fontFamily: 'Farah',
        marginTop: 16
    },
    highlightText: {
        color: '#C8E62E',
        fontWeight: 'bold',
    },
    titleContainer: {
        paddingHorizontal: 20,
        paddingVertical: 10,
        borderRadius: 2,
        elevation: 10,
    },
    loginButton: {
        width: 200,
        height: 50,
        backgroundColor: '#C8E62E',
        justifyContent: 'center',
        alignItems: 'center',
        flexDirection: 'row',
        borderRadius: 15,
        shadowColor: '#C8E62E',
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: 0.8,
        shadowRadius: 3,
        elevation: 10,
    },
    descriptionContainer: {
        paddingHorizontal: 20,
        color: '#0F1B2D',
        fontSize: 12,
        marginTop: 2,
        paddingRight: 40,
        fontFamily: 'monospace',
    },
    middleContainer: {
        marginTop: 180,
        alignItems: 'center',
    },
    innerHexagon: {
        transform: [{ skewX: '15deg' }],
    },
    textOverlay: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        justifyContent: 'center',
        alignItems: 'center',
        paddingTop: 15
    },
    input: {
        width: '75%',
        height: 50,
        backgroundColor: '#FFFFFF',
        borderRadius: 10,
        color: '#0F1B2D',
        fontSize: 14,
        fontFamily: 'monospace',
        paddingHorizontal: 20,
        elevation: 5,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.25,
        shadowRadius: 3.84,
    },
    googleButton: {
        width: 200,
        height: 50,
        backgroundColor: '#FFFFFF',
        flexDirection: 'row',
        justifyContent: 'center',
        alignItems: 'center',
        borderRadius: 15,
        elevation: 5,
    },
    googleView: {
        alignItems: 'center',
        marginTop: 30
    },
    googleIcon: {
        width: 20,
        height: 20,
        marginRight: 10
    },
    ethereumIcon: {
        width: 30,
        height: 30,
        marginRight: 10
    },
    googleText: {
        color: '#555',
        fontWeight: 'bold',
        fontSize: 14,
        fontFamily: 'monospace',
    },
    registerText: {
        color: 'rgba(255,255,255,0.7)',
        fontSize: 12,
        fontFamily: 'monospace',
    },
    buttonText: {
        color: '#0F1B2D',
        fontWeight: '900',
        fontSize: 10,
        fontFamily: 'monospace',
        letterSpacing: 1
    },
    modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'center', alignItems: 'center' },
    modalContent: { width: '85%', backgroundColor: '#0F1B2D', borderRadius: 20, padding: 25, alignItems: 'center', elevation: 20, borderColor: '#C8E62E', borderWidth: 0.5, shadowColor: '#000', shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.5, shadowRadius: 10 },
    modalTitle: { fontSize: 18, fontWeight: 'bold', color: '#e74c3c', marginBottom: 20, fontFamily: 'Farah', letterSpacing: 1, textAlign: 'center' },
    modalText: { fontSize: 13, color: '#ece5e5', textAlign: 'center', lineHeight: 22, marginBottom: 20, fontFamily: 'monospace' },
    keyInput: { width: '100%', minHeight: 60, backgroundColor: '#1A2942', borderRadius: 10, color: '#C8E62E', fontSize: 12, fontFamily: 'monospace', paddingHorizontal: 15, paddingVertical: 15, marginBottom: 20, borderWidth: 1, borderColor: '#2A3B55', textAlignVertical: 'top' },
    modalButtons: { flexDirection: 'row', justifyContent: 'space-between', width: '100%', gap: 15 },
    modalBtn: { flex: 1, paddingVertical: 15, borderRadius: 12, alignItems: 'center', justifyContent: 'center', elevation: 5, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.3, shadowRadius: 3 },
    modalBtnNo: { backgroundColor: '#3A4A5A' },
    modalBtnYes: { backgroundColor: '#C8E62E' },
    modalBtnTextWhite: { color: '#FFFFFF', fontWeight: '900', fontSize: 14, fontFamily: 'monospace', letterSpacing: 1 },
    modalBtnTextDark: { color: '#0F1B2D', fontWeight: '900', fontSize: 14, fontFamily: 'monospace', letterSpacing: 1 },
    loadingContainer: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(15, 27, 45, 0.95)', justifyContent: 'center', alignItems: 'center', zIndex: 999 },
    loadingGif: { width: 150, height: 150 },
    loadingText: { marginTop: 20, color: '#C8E62E', fontSize: 18, fontWeight: 'bold', fontFamily: 'monospace' },
    subText: { color: '#ece5e5', fontSize: 12, marginTop: 10, fontFamily: 'monospace' }
});