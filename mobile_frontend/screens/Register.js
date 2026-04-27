import React, { useState, useEffect, useRef, useContext } from "react";
import { StyleSheet, View, Text, TextInput, TouchableOpacity, Image, Keyboard, TouchableWithoutFeedback, ScrollView, Alert, Dimensions, Modal } from "react-native";
import { AuthContext } from "../components/AccountDetails";
import { WalletService } from "../components/WalletService";
import * as SecureStore from 'expo-secure-store';
import * as Clipboard from 'expo-clipboard';
import { ethers } from 'ethers';

const { width } = Dimensions.get('window');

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
            setShowPrivateKeyModal(true); // Sari direct la modalul final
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

    const generateWelcomeGiftProof = async () => {
        const GATEWAY_URL = process.env.EXPO_PUBLIC_GATEWAY_URL;
        const FASTAPI_URL = `${process.env.EXPO_PUBLIC_FASTAPI_ZKP_URL}/generate-proof`;
        const rawPoolKey = process.env.EXPO_PUBLIC_POOL_PUBLIC_KEY;

        if (!rawPoolKey) {
            throw new Error("Missing EXPO_PUBLIC_POOL_PUBLIC_KEY in .env");
        }
        const poolPublicKey = "0x" + rawPoolKey.replace(/^0x/, '');

        const parseUnits = ethers.utils ? ethers.utils.parseUnits : ethers.parseUnits;
        const giftAmountWei = parseUnits("500", 18).toString();

        const poolResp = await fetch(`${GATEWAY_URL}/pool-status/?token_id=0`);
        if (!poolResp.ok) throw new Error("Could not fetch pool-status from Gateway");
        const poolData = await poolResp.json();

        const decPool = await WalletService.decryptPoolState(poolData.encrypted_state);

        const r_idx = poolData.first_empty_id;

        const proofResp = await fetch(`${GATEWAY_URL}/trade/get-proofs/`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                sender_account_id: poolData.pool_account_id,
                receiver_account_id: r_idx,
                amount: giftAmountWei,
                token_id: 0,
                sender_balance: decPool.balance,
                sender_salt: decPool.salt,
                sender_nonce: decPool.nonce
            })
        });
        if (!proofResp.ok) throw new Error("Could not fetch Merkle paths");
        const treeData = await proofResp.json();

        const zkpReq = await fetch(FASTAPI_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                oldRoot: treeData.oldRoot,
                tokenId: "0",
                amount: giftAmountWei,
                fee: "0",
                senderBalance: decPool.balance.toString(),
                receiverBalance: "0",
                senderNonce: decPool.nonce.toString(),
                receiverNonce: "0",
                senderSalt: decPool.salt.toString(),
                receiverSalt: "0",
                senderPathElements: treeData.senderProof,
                senderPathIndices: treeData.senderIndices,
                receiverPathElements: treeData.receiverProof,
                receiverPathIndices: treeData.receiverIndices
            })
        });

        const zkpRes = await zkpReq.json();
        if (zkpRes.status !== "success") throw new Error("ZKP FastAPI Generation Failed.");

        const newSenderBalance = (BigInt(decPool.balance) - BigInt(giftAmountWei)).toString();

        const encSender = await WalletService.encryptDataForAddress(
            JSON.stringify({ balance: newSenderBalance, salt: decPool.salt, nonce: decPool.nonce + 1 }),
            poolPublicKey
        );

        const encReceiver = await WalletService.encryptDataForAddress(
            JSON.stringify({ balance: giftAmountWei, salt: "0", nonce: 1 }),
            generatedWallet.publicKey
        );

        return {
            s_id: poolData.pool_account_id,
            r_id: r_idx,
            proof: zkpRes.proof,
            publicSignals: zkpRes.publicSignals,
            new_s_comm: zkpRes.new_s_comm,
            new_r_comm: zkpRes.new_r_comm,
            enc_sender: encSender,
            enc_receiver: encReceiver
        };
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
                    <Text style={styles.title}>Register Account</Text>
                </View>
                <View style={styles.spacer} />
                <View style={styles.scrollWindow}>
                    <ScrollView persistentScrollbar={true} indicatorStyle="black" contentContainerStyle={styles.scrollContent}>
                        <TextInput style={styles.input} placeholder="Enter username" placeholderTextColor="#4A6A8A" value={username} onChangeText={setUsername} autoCapitalize="none" />
                        <TextInput style={styles.input} placeholder="Enter password" placeholderTextColor="#4A6A8A" value={password} onChangeText={setPassword} secureTextEntry={true} autoCapitalize="none" />
                        <TextInput style={styles.input} placeholder="Confirm password" placeholderTextColor="#4A6A8A" value={confirmPassword} onChangeText={setConfirmPassword} secureTextEntry={true} autoCapitalize="none" />
                        <TextInput style={styles.input} placeholder="Enter email" placeholderTextColor="#4A6A8A" value={email} onChangeText={setEmail} autoCapitalize="none" />
                    </ScrollView>
                </View>
                <View style={styles.registerView}>
                    <TouchableOpacity style={styles.registerButton} onPress={onRegisterPress} disabled={isLoading}>
                        <Image source={require("../assets/rotating_ethereum.gif")} style={styles.ethereumIcon} />
                        <Text style={styles.buttonText}>{isLoading ? "PROCESSING..." : "REGISTER  ACCOUNT"}</Text>
                    </TouchableOpacity>
                </View>

                <View style={styles.googleRegisterView}>
                    <TouchableOpacity style={styles.googleButton} onPress={handleDevAutologin} disabled={isLoading}>
                        <Image source={require("../assets/google_symbol.png")} style={styles.googleIcon} />
                        <Text style={styles.googleButtonText}>DEV AUTOLOGIN</Text>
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
                                If you decide to access this account from another device or reinstall your app, you won't be able to access your account without it. Please copy this address and paste it into a secure, private file of your own.
                            </Text>
                            <View style={styles.keyContainer}>
                                <Text style={styles.keyText}>{generatedWallet ? generatedWallet.privateKey : ''}</Text>
                            </View>
                            <TouchableOpacity style={styles.copyButton} onPress={copyToClipboard}>
                                <Text style={styles.modalBtnTextDark}>{isKeyCopied ? "COPIED ✓" : "COPY TO CLIPBOARD"}</Text>
                            </TouchableOpacity>
                            <View style={styles.modalButtons}>
                                <TouchableOpacity style={[styles.modalBtn, isKeyCopied ? styles.modalBtnYes : styles.modalBtnDisabled]} onPress={proceedWithRegistration} disabled={!isKeyCopied}>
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
    spacer: { paddingTop: 150 },
    scrollWindow: { height: 300, width: '100%' },
    scrollContent: { alignItems: 'center', paddingBottom: 20 },
    topRightWave: { position: 'absolute', top: 0, right: 0, width: '100%', height: 550, resizeMode: 'cover', tintColor: '#C8E62E', zIndex: 0 },
    titleContainer: { paddingHorizontal: 20, paddingVertical: 10, borderRadius: 2, elevation: 10 },
    title: { fontSize: 30, fontWeight: 'bold', color: '#0F1B2D', marginTop: 90, fontFamily: 'Farah' },
    registerView: { alignItems: 'center', marginTop: 30 },
    input: { width: '75%', height: 50, backgroundColor: '#FFFFFF', borderRadius: 10, marginTop: 20, color: '#0F1B2D', fontSize: 14, fontFamily: 'monospace', paddingHorizontal: 20, elevation: 5 },
    registerButton: { width: 220, height: 50, backgroundColor: '#C8E62E', justifyContent: 'center', alignItems: 'center', flexDirection: 'row', borderRadius: 15, elevation: 10 },
    ethereumIcon: { width: 30, height: 30, marginRight: 10 },
    buttonText: { color: '#0F1B2D', fontWeight: '900', fontSize: 10, fontFamily: 'monospace', letterSpacing: 2 },
    loadingContainer: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(15, 27, 45, 0.95)', justifyContent: 'center', alignItems: 'center', zIndex: 999 },
    loadingGif: { width: 150, height: 150 },
    loadingText: { marginTop: 20, color: '#C8E62E', fontSize: 18, fontWeight: 'bold', fontFamily: 'monospace' },
    subText: { color: '#ece5e5', fontSize: 12, marginTop: 10, fontFamily: 'monospace' },
    modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'center', alignItems: 'center' },
    modalContent: { width: '85%', backgroundColor: '#0F1B2D', borderRadius: 20, padding: 25, alignItems: 'center', elevation: 20, borderColor: '#C8E62E', borderWidth: 0.5, shadowColor: '#000', shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.5, shadowRadius: 10 },
    modalTitle: { fontSize: 18, fontWeight: 'bold', color: '#C8E62E', marginBottom: 20, fontFamily: 'Farah', letterSpacing: 1, textAlign: 'center' },
    modalText: { fontSize: 13, color: '#ece5e5', textAlign: 'left', lineHeight: 22, marginBottom: 20, fontFamily: 'monospace' },
    modalButtons: { flexDirection: 'row', justifyContent: 'space-between', width: '100%', gap: 15, marginTop: 15 },
    modalBtn: { flex: 1, paddingVertical: 15, borderRadius: 12, alignItems: 'center', justifyContent: 'center', elevation: 5, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.3, shadowRadius: 3 },
    modalBtnNo: { backgroundColor: '#c0392b', borderWidth: 1, borderColor: '#e74c3c' },
    modalBtnYes: { backgroundColor: '#C8E62E' },
    modalBtnDisabled: { backgroundColor: '#3A4A5A' },
    modalBtnTextWhite: { color: '#FFFFFF', fontWeight: '900', fontSize: 16, fontFamily: 'monospace', letterSpacing: 1 },
    modalBtnTextDark: { color: '#0F1B2D', fontWeight: '900', fontSize: 16, fontFamily: 'monospace', letterSpacing: 1 },
    modalBtnTextGray: { color: '#8A95A7', fontWeight: '900', fontSize: 16, fontFamily: 'monospace', letterSpacing: 1 },
    keyContainer: { backgroundColor: '#1A2942', padding: 15, borderRadius: 10, width: '100%', marginBottom: 20, borderWidth: 1, borderColor: '#2A3B55' },
    keyText: { color: '#C8E62E', fontFamily: 'monospace', fontSize: 12, textAlign: 'center', letterSpacing: 0.5 },
    copyButton: { backgroundColor: '#C8E62E', paddingVertical: 12, paddingHorizontal: 20, borderRadius: 10, marginBottom: 15, width: '100%', alignItems: 'center' },
    googleButton: { width: 220, height: 50, backgroundColor: '#FFFFFF', justifyContent: 'center', alignItems: 'center', flexDirection: 'row', borderRadius: 15, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.25, shadowRadius: 3.84, elevation: 5 },
    googleButtonText: { color: '#0F1B2D', fontWeight: '900', fontSize: 10, fontFamily: 'monospace', letterSpacing: 1 },
    googleRegisterView: { alignItems: 'center', marginTop: 25 },
    googleIcon: { width: 20, height: 20, marginRight: 10 },
});