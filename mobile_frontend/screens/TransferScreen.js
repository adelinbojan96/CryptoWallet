import React, { useState, useEffect, useRef, useContext, useCallback } from 'react';
import { View, Text, TextInput, TouchableOpacity, ScrollView, Animated, StyleSheet, Platform, KeyboardAvoidingView, Easing, ActivityIndicator, Image, Alert } from 'react-native';
import { Send, Shield, Clipboard, ChevronDown } from 'lucide-react-native';
import * as ExpoClipboard from 'expo-clipboard';
import * as SecureStore from 'expo-secure-store';
import { ethers } from 'ethers';
import { AuthContext } from '../components/AccountDetails';
import { WalletService } from '../components/WalletService';
import { WalletCache } from '../components/WalletCache';
import { BackgroundOrbs } from '../components/HomeComponents/BackgroundOrbs';
import { AssetSelectorModal } from '../components/TransferComponents/AssetSelectorModal';
import { BottomNav } from '../components/BottomNav';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useScrollHandler } from "../assets/hooks/useHooksHandler";

const RECENT_CONTACTS = [
    { name: "Nelu", source: require('../assets/profile_icons/lion.png'), address: "0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb8" },
    { name: "Covrigelu", source: require('../assets/profile_icons/bear.png'), address: "0x8ba1f109551bD432803012645Ac136ddd64DBA72" },
    { name: "Bingo", source: require('../assets/profile_icons/boar.png'), address: "0xdD2FD4581271e230360230F9337D5c0430Bf44C0" },
    { name: "Linut", source: require('../assets/profile_icons/deer.png'), address: "0x4464A83d08D8aA3217e5561948cbc5f3Fdd474d5" },
];

export default function TransferScreen() {
    const { user } = useContext(AuthContext);
    const [assets, setAssets] = useState([]);
    const [selectedAsset, setSelectedAsset] = useState(null);
    const [isLoadingAssets, setIsLoadingAssets] = useState(true);
    const [recipientAddress, setRecipientAddress] = useState("");

    // AMOUNT STATE
    const [amount, setAmount] = useState("");
    const [isMax, setIsMax] = useState(false); // Tracks if the exact MAX button was pressed

    const [isModalOpen, setIsModalOpen] = useState(false);
    const [isVerified, setIsVerified] = useState(false);
    const [isGeneratingProof, setIsGeneratingProof] = useState(false);
    const shieldScale = useRef(new Animated.Value(0)).current;
    const spinAnim = useRef(new Animated.Value(0)).current;

    const { handleScroll } = useScrollHandler();

    const fetchRealBalances = useCallback(async () => {
        if (!user?.id) return;
        setIsLoadingAssets(true);
        try {
            const formatUnits = ethers.utils ? ethers.utils.formatUnits : ethers.formatUnits;
            const fetchedAssets = [];

            // 1. Fetch USD
            const usdResp = await fetch(`http://100.126.72.9:8088/api/gateway/wallet/balance/${user.id}/`);
            if (usdResp.ok) {
                const usdData = await usdResp.json();
                let usdBalance = "0";
                let rawBal = "0", salt = "0", nonce = 0, cost = "0";

                if (usdData.encrypted_usd_state) {
                    const decryptedUsd = await WalletCache.getOrDecrypt(
                        `usd_balance_${user.id}`,
                        usdData.encrypted_usd_state,
                        WalletService.decryptL1Data
                    );
                    rawBal = decryptedUsd.balance || "0";
                    salt = decryptedUsd.salt || "0";
                    nonce = decryptedUsd.nonce || 0;
                    cost = decryptedUsd.cost_basis || "0";
                    usdBalance = formatUnits(rawBal, 18);
                }

                const parsedUsd = parseFloat(parseFloat(usdBalance).toFixed(2));
                if (parsedUsd > 0) {
                    fetchedAssets.push({
                        symbol: "USD",
                        name: "US Dollar",
                        balance: parsedUsd,
                        raw_balance: rawBal,
                        salt: salt,
                        nonce: nonce,
                        cost_basis: cost,
                        usdRate: 1,
                        color: "#22C55E",
                        token_id: 0
                    });
                }
            }

            // 2. Fetch Crypto
            const currenciesResp = await fetch(`http://100.126.72.9:8088/api/gateway/currencies/${user.id}/`);
            if (currenciesResp.ok) {
                const currenciesData = await currenciesResp.json();
                if (currenciesData.assets) {
                    for (const asset of currenciesData.assets) {
                        let cBal = "0";
                        let rawBal = "0", salt = "0", nonce = 0, cost = "0";

                        if (asset.encrypted_state) {
                            const decryptedCrypto = await WalletCache.getOrDecrypt(
                                `token_${asset.token_id}_${user.id}`,
                                asset.encrypted_state,
                                WalletService.decryptL1Data
                            );
                            rawBal = decryptedCrypto.balance || "0";
                            salt = decryptedCrypto.salt || "0";
                            nonce = decryptedCrypto.nonce || 0;
                            cost = decryptedCrypto.cost_basis || "0";
                            cBal = formatUnits(rawBal, 18);
                        }

                        const parsedCBal = parseFloat(parseFloat(cBal).toFixed(6));
                        if (parsedCBal > 0) {
                            fetchedAssets.push({
                                symbol: asset.ticker,
                                name: asset.name,
                                balance: parsedCBal,
                                raw_balance: rawBal,
                                salt: salt,
                                nonce: nonce,
                                cost_basis: cost,
                                usdRate: asset.current_price || 0,
                                color: asset.color,
                                token_id: asset.token_id
                            });
                        }
                    }
                }
            }

            setAssets(fetchedAssets);
            if (fetchedAssets.length > 0) {
                setSelectedAsset(fetchedAssets[0]);
            } else {
                setSelectedAsset(null);
            }
        } catch (error) {
            console.error("Error fetching balances for transfer", error);
        } finally {
            setIsLoadingAssets(false);
        }
    }, [user]);

    useEffect(() => {
        fetchRealBalances();
    }, [fetchRealBalances]);

    useEffect(() => {
        if (isVerified) {
            Animated.spring(shieldScale, { toValue: 1, tension: 50, friction: 7, useNativeDriver: true }).start();
        } else {
            Animated.timing(shieldScale, { toValue: 0, duration: 200, useNativeDriver: true }).start();
        }
    }, [isVerified]);

    useEffect(() => {
        if (isGeneratingProof) {
            spinAnim.setValue(0);
            Animated.loop(
                Animated.timing(spinAnim, { toValue: 1, duration: 1500, easing: Easing.linear, useNativeDriver: true })
            ).start();
        } else {
            spinAnim.stopAnimation();
        }
    }, [isGeneratingProof]);

    const handleAddressChange = (value) => {
        setRecipientAddress(value);
        if (value.startsWith("0x") && value.length >= 42) {
            setIsVerified(true);
        } else {
            setIsVerified(false);
        }
    };

    const handleContactSelect = (address) => {
        setRecipientAddress(address);
        setIsVerified(true);
    };

    const handlePaste = async () => {
        const text = await ExpoClipboard.getStringAsync();
        if (text) {
            handleAddressChange(text);
        }
    };

    // FIX: Properly handle MAX selection to avoid floating point errors
    const handleMaxAmount = () => {
        if (selectedAsset) {
            setAmount(selectedAsset.balance.toString());
            setIsMax(true);
        }
    };

    const handleAmountInput = (val) => {
        setAmount(val);
        setIsMax(false);
    };

    const handleConfirmTransfer = async () => {
        if (!canTransfer) return;
        setIsGeneratingProof(true);

        try {
            const token = await SecureStore.getItemAsync('jwt_token');

            let weiAmount = "0";
            if (isMax) {
                weiAmount = selectedAsset.raw_balance;
            } else {
                const parseUnits = ethers.utils ? ethers.utils.parseUnits : ethers.parseUnits;
                weiAmount = parseUnits(amount || "0", 18).toString();
            }

            // Step 1: We must fetch the Receiver's Public Key from the Gateway
            // Because we cannot encrypt the package without it.
            const userReq = await fetch(`http://100.126.72.9:8088/api/gateway/user-info/?address=${recipientAddress}`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });

            if (!userReq.ok) {
                Alert.alert("Error", "Could not find recipient public key on the network.");
                setIsGeneratingProof(false);
                return;
            }
            const userData = await userReq.json();
            const receiverPublicKey = userData.public_key;

            const payloadToEncrypt = JSON.stringify({
                amount: weiAmount,
                symbol: selectedAsset.symbol
            });

            const encryptedVault = await WalletService.encryptDataForAddress(payloadToEncrypt, receiverPublicKey);

            const payload = {
                recipient_address: recipientAddress,
                encrypted_payload: encryptedVault,
                token_id: selectedAsset.token_id,
                amount: weiAmount,
                sender_current_balance: selectedAsset.raw_balance || "0",
                sender_salt: selectedAsset.salt || "0",
                sender_nonce: selectedAsset.nonce || 0,
                sender_cost: selectedAsset.cost_basis || "0"
            };

            const response = await fetch(`http://100.126.72.9:8088/api/gateway/trade/initiate/`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify(payload)
            });

            const data = await response.json();

            if (response.ok) {
                Alert.alert("Transfer Initiated", "Encrypted notification sent to recipient. Waiting for them to claim.");
                setRecipientAddress("");
                setAmount("");
                setIsMax(false);
                setIsVerified(false);
                await fetchRealBalances();
            } else {
                Alert.alert("Transfer Failed", data.message || "Could not initiate the transaction.");
            }
        } catch (error) {
            console.error("Transfer error:", error);
            Alert.alert("Error", "Network error. Please try again.");
        } finally {
            setIsGeneratingProof(false);
        }
    };
    const parsedAmount = parseFloat(amount || "0");
    const usdValue = selectedAsset ? (parsedAmount * selectedAsset.usdRate) : 0;
    const canTransfer = recipientAddress.length > 0 && parsedAmount > 0 && selectedAsset && parsedAmount <= selectedAsset.balance && isVerified;

    const spinRotate = spinAnim.interpolate({
        inputRange: [0, 1],
        outputRange: ['0deg', '360deg']
    });

    if (isLoadingAssets) {
        return (
            <SafeAreaView style={styles.safeArea}>
                <View style={[styles.container, { justifyContent: 'center', alignItems: 'center' }]}>
                    <BackgroundOrbs />
                    <ActivityIndicator size="large" color="#C8E62E" />
                </View>
                <BottomNav />
            </SafeAreaView>
        );
    }

    if (!selectedAsset || assets.length === 0) {
        return (
            <SafeAreaView style={styles.safeArea}>
                <View style={[styles.container, { justifyContent: 'center', alignItems: 'center', paddingHorizontal: 20 }]}>
                    <BackgroundOrbs />
                    <View style={styles.emptyContainer}>
                        <Shield color="#8A95A7" size={40} style={{ marginBottom: 14 }} />
                        <Text style={styles.emptyTitle}>Empty Wallet</Text>
                        <Text style={styles.emptySub}>You don't have any assets with a balance greater than zero to transfer.</Text>
                    </View>
                </View>
                <BottomNav />
            </SafeAreaView>
        );
    }

    return (
        <SafeAreaView style={styles.safeArea}>
            <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.container}>
                <BackgroundOrbs />

                <ScrollView
                    contentContainerStyle={styles.scrollContent}
                    keyboardShouldPersistTaps="handled"
                    showsVerticalScrollIndicator={false}
                    onScroll={handleScroll}
                    scrollEventThrottle={16}
                >
                    <View style={styles.header}>
                        <Text style={styles.title}>Send Money/Coins Securely</Text>
                        <Text style={styles.subtitle}>Transfer with zero-knowledge privacy</Text>
                    </View>

                    <View style={styles.section}>
                        <Text style={styles.label}>Recipient Address</Text>
                        <View style={styles.inputWrapper}>
                            <TextInput
                                style={styles.textInput}
                                value={recipientAddress}
                                onChangeText={handleAddressChange}
                                placeholder="0x..."
                                placeholderTextColor="#6b7280"
                                autoCapitalize="none"
                                autoCorrect={false}
                            />
                            <View style={styles.inputActions}>
                                <Animated.View style={{ transform: [{ scale: shieldScale }] }}>
                                    {isVerified && <Shield color="#C8E62E" size={17} />}
                                </Animated.View>
                                <TouchableOpacity onPress={handlePaste} style={styles.pasteButton}>
                                    <Clipboard color="#C8E62E" size={14} />
                                </TouchableOpacity>
                            </View>
                        </View>
                    </View>

                    <View style={styles.section}>
                        <Text style={styles.label}>Recent Contacts</Text>
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.contactsScroll}>
                            {RECENT_CONTACTS.map((contact) => (
                                <TouchableOpacity
                                    key={contact.address}
                                    onPress={() => handleContactSelect(contact.address)}
                                    style={{ alignItems: 'center', marginRight: 14 }}
                                >
                                    <View style={styles.contactAvatarContainer}>
                                        <Image source={contact.source} style={styles.contactAvatarImage} />
                                    </View>
                                    <Text style={styles.contactAvatarText}>{contact.name}</Text>
                                </TouchableOpacity>
                            ))}
                        </ScrollView>
                    </View>

                    <View style={styles.section}>
                        <Text style={styles.label}>Select Asset</Text>
                        <TouchableOpacity activeOpacity={0.8} onPress={() => setIsModalOpen(true)} style={styles.assetSelector}>
                            <View style={styles.assetSelectorLeft}>
                                <View style={[styles.assetIconLarge, { backgroundColor: selectedAsset.color || 'rgba(200, 230, 46, 0.2)' }]}>
                                    <Text style={[styles.assetIconTextLarge, selectedAsset.color ? {color: 'white'} : {}]}>
                                        {selectedAsset.symbol[0]}
                                    </Text>
                                </View>
                                <View>
                                    <Text style={styles.assetSelectorSymbol}>{selectedAsset.symbol}</Text>
                                    <Text style={styles.assetSelectorBalance}>
                                        Balance: {selectedAsset.balance.toLocaleString('en-US', { maximumFractionDigits: 6 })} {selectedAsset.symbol}
                                    </Text>
                                </View>
                            </View>
                            <ChevronDown color="#9ca3af" size={17} />
                        </TouchableOpacity>
                    </View>

                    <View style={styles.section}>
                        <Text style={styles.label}>Amount</Text>
                        <View style={styles.inputWrapper}>
                            <TextInput
                                style={styles.amountInput}
                                value={amount}
                                onChangeText={handleAmountInput}
                                placeholder="0.00"
                                placeholderTextColor="#6b7280"
                                keyboardType="numeric"
                            />
                            <TouchableOpacity onPress={handleMaxAmount} style={styles.maxButton}>
                                <Text style={styles.maxButtonText}>MAX</Text>
                            </TouchableOpacity>
                        </View>
                        {amount.length > 0 && (
                            <Animated.Text style={styles.usdEquivalent}>
                                ≈ ${usdValue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD
                            </Animated.Text>
                        )}
                    </View>

                    <View style={styles.bottomSection}>
                        <TouchableOpacity
                            activeOpacity={0.8}
                            onPress={handleConfirmTransfer}
                            disabled={!canTransfer || isGeneratingProof}
                            style={[styles.submitButton, (!canTransfer || isGeneratingProof) && styles.submitButtonDisabled]}
                        >
                            {isGeneratingProof ? (
                                <View style={styles.loadingRow}>
                                    <Animated.View style={[styles.spinner, { transform: [{ rotate: spinRotate }] }]} />
                                    <Text style={styles.submitButtonText}>Generating ZK-Proof...</Text>
                                </View>
                            ) : (
                                <View style={styles.loadingRow}>
                                    <Send color={(!canTransfer || isGeneratingProof) ? "#8A95A7" : "#0F1B2D"} size={17} />
                                    <Text style={[styles.submitButtonText, (!canTransfer || isGeneratingProof) && styles.submitButtonTextDisabled]}>Confirm Transfer</Text>
                                </View>
                            )}
                        </TouchableOpacity>

                        <View style={styles.securityFooter}>
                            <Shield color="#6b7280" size={14} />
                            <Text style={styles.securityText}>Protected by Groth16 Zero-Knowledge Proofs</Text>
                        </View>
                    </View>
                </ScrollView>

                <AssetSelectorModal
                    isOpen={isModalOpen}
                    onClose={() => setIsModalOpen(false)}
                    assets={assets}
                    onSelect={setSelectedAsset}
                    currentAsset={selectedAsset}
                />
            </KeyboardAvoidingView>
            <BottomNav />
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: '#0F1B2D' },
    container: { flex: 1 },
    scrollContent: { flexGrow: 1, padding: 20, paddingTop: 17 },
    header: { marginBottom: 27 },
    title: { fontSize: 22, fontWeight: 'bold', color: 'white', marginBottom: 7 },
    subtitle: { color: '#9ca3af', fontSize: 14 },
    section: { marginBottom: 20 },
    label: { color: '#d1d5db', fontSize: 12, fontWeight: '500', marginBottom: 10 },
    inputWrapper: { position: 'relative', justifyContent: 'center' },
    textInput: { backgroundColor: '#1A2942', borderWidth: 1, borderColor: 'rgba(42, 59, 85, 0.5)', borderRadius: 10, color: 'white', padding: 14, paddingRight: 68, fontSize: 14 },
    inputActions: { position: 'absolute', right: 7, flexDirection: 'row', alignItems: 'center', gap: 7 },
    pasteButton: { backgroundColor: 'rgba(200, 230, 46, 0.15)', borderWidth: 1, borderColor: 'rgba(200, 230, 46, 0.3)', padding: 7, borderRadius: 7 },
    contactsScroll: { gap: 14, paddingBottom: 7 },
    contactAvatarContainer: { width: 54, height: 54, borderRadius: 27, backgroundColor: '#1A2942', borderWidth: 1, borderColor: '#2A3B55', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
    contactAvatarImage: { width: 54, height: 54, borderRadius: 27 },
    contactAvatarText: { color: '#8A95A7', fontSize: 10, marginTop: 4 },
    assetSelector: { backgroundColor: '#1A2942', borderWidth: 1, borderColor: 'rgba(42, 59, 85, 0.5)', borderRadius: 10, padding: 17, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    assetSelectorLeft: { flexDirection: 'row', alignItems: 'center', gap: 14 },
    assetIconLarge: { width: 41, height: 41, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
    assetIconTextLarge: { color: '#C8E62E', fontSize: 17, fontWeight: 'bold' },
    assetSelectorSymbol: { color: 'white', fontSize: 15, fontWeight: '600' },
    assetSelectorBalance: { color: '#9ca3af', fontSize: 12, marginTop: 3 },
    amountInput: { backgroundColor: '#1A2942', borderWidth: 1, borderColor: 'rgba(42, 59, 85, 0.5)', borderRadius: 10, color: 'white', padding: 20, paddingRight: 68, fontSize: 20 },
    maxButton: { position: 'absolute', right: 10, backgroundColor: 'rgba(200, 230, 46, 0.2)', paddingHorizontal: 14, paddingVertical: 7, borderRadius: 7 },
    maxButtonText: { color: '#C8E62E', fontWeight: 'bold', fontSize: 12 },
    usdEquivalent: { color: '#9ca3af', fontSize: 12, marginTop: 7 },
    bottomSection: { marginTop: 27, paddingBottom: 68 },
    submitButton: { backgroundColor: '#C8E62E', padding: 17, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
    submitButtonDisabled: { backgroundColor: 'rgba(200, 230, 46, 0.3)' },
    loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    spinner: { width: 20, height: 20, borderRadius: 10, borderWidth: 2.5, borderColor: '#0F1B2D', borderTopColor: 'transparent' },
    submitButtonText: { color: '#0F1B2D', fontSize: 15, fontWeight: '600' },
    submitButtonTextDisabled: { color: '#8A95A7' },
    securityFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, marginTop: 14 },
    securityText: { color: '#6b7280', fontSize: 12 },
    emptyContainer: { alignItems: 'center', justifyContent: 'center', padding: 27, backgroundColor: '#1A2942', borderRadius: 20, borderWidth: 1, borderColor: 'rgba(42, 59, 85, 0.5)', width: '100%' },
    emptyTitle: { color: 'white', fontSize: 17, fontWeight: 'bold', marginBottom: 7 },
    emptySub: { color: '#8A95A7', fontSize: 12, textAlign: 'center', lineHeight: 17 },
});