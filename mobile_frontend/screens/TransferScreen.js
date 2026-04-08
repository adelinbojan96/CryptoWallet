import React, { useState, useEffect, useRef, useContext } from 'react';
import {
    View, Text, TextInput, TouchableOpacity, ScrollView, Animated,
    StyleSheet, Platform, KeyboardAvoidingView, Easing, ActivityIndicator,
    Image, Alert, DeviceEventEmitter
} from 'react-native';

import { Send, Shield, Clipboard, ChevronDown, Coins, QrCode, Search, X } from 'lucide-react-native';
import * as ExpoClipboard from 'expo-clipboard';
import * as SecureStore from 'expo-secure-store';
import { ethers } from 'ethers';
import { useNavigation } from "@react-navigation/native";
import { AuthContext } from '../components/AccountDetails';
import { WalletService } from '../components/WalletService';
import { BackgroundOrbs } from '../components/TransferComponents/BackgroundOrbs';
import { AssetSelectorModal } from '../components/TransferComponents/AssetSelectorModal';
import { BottomNav } from '../components/BottomNav';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useScrollHandler } from "../assets/hooks/useHooksHandler";
import { useWalletBalances } from '../assets/hooks/useWalletBalances';

const RECENT_CONTACTS = [
    { name: "Nelu",      source: require('../assets/profile_icons/lion.png'),  address: "0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb8" },
    { name: "Covrigelu", source: require('../assets/profile_icons/bear.png'),  address: "0x8ba1f109551bD432803012645Ac136ddd64DBA72" },
    { name: "Deutza",    source: require('../assets/profile_icons/boar.png'),  address: "0xd1008AD229658FcfD095C0cd6cE25acf24Eb7902" },
    { name: "Linut",     source: require('../assets/profile_icons/deer.png'),  address: "0x4464A83d08D8aA3217e5561948cbc5f3Fdd474d5" },
];

export default function TransferScreen({ route }) {
    const navigation = useNavigation();
    const { user } = useContext(AuthContext);
    const { assets, isLoading: isLoadingAssets } = useWalletBalances(user);
    const availableAssets = assets.filter(a => a.balance > 0);

    const [selectedAsset, setSelectedAsset]       = useState(null);
    const [recipientAddress, setRecipientAddress] = useState("");
    const [amount, setAmount]                     = useState("");
    const [isMax, setIsMax]                       = useState(false);
    const [isModalOpen, setIsModalOpen]           = useState(false);
    const [isVerified, setIsVerified]             = useState(false);
    const [isGeneratingProof, setIsGeneratingProof] = useState(false);

    const [searchQuery, setSearchQuery] = useState("");
    const [isSearchFocused, setIsSearchFocused] = useState(false);

    const shieldScale = useRef(new Animated.Value(0)).current;
    const spinAnim    = useRef(new Animated.Value(0)).current;
    const searchFocusAnim = useRef(new Animated.Value(0)).current;
    const searchInputRef = useRef(null);

    const { handleScroll } = useScrollHandler();

    useEffect(() => {
        if (route.params?.scannedAddress) {
            handleAddressChange(route.params.scannedAddress);
            navigation.setParams({ scannedAddress: undefined });
        }
    }, [route.params?.scannedAddress]);

    useEffect(() => {
        if (availableAssets.length > 0 && !selectedAsset) {
            setSelectedAsset(availableAssets[0]);
        }
    }, [availableAssets, selectedAsset]);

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

    const handleSearchFocus = () => {
        setIsSearchFocused(true);
        Animated.timing(searchFocusAnim, {
            toValue: 1,
            duration: 200,
            useNativeDriver: false
        }).start();
    };

    const handleSearchBlur = () => {
        searchInputRef.current?.blur();
        setSearchQuery("");
        Animated.timing(searchFocusAnim, {
            toValue: 0,
            duration: 200,
            useNativeDriver: false
        }).start(() => setIsSearchFocused(false));
    };

    const handleAddressChange = (value) => {
        setRecipientAddress(value);
        setIsVerified(value.startsWith("0x") && value.length >= 42);
    };

    const handleContactSelect = (address) => {
        setRecipientAddress(address);
        setIsVerified(true);
    };

    const handlePaste = async () => {
        const text = await ExpoClipboard.getStringAsync();
        if (text) handleAddressChange(text);
    };

    const handleQrScan = () => {
        navigation.navigate('QRScanner');
    };

    const handleMaxAmount = () => {
        if (selectedAsset) {
            setAmount(selectedAsset.balance.toString());
            setIsMax(true);
        }
    };

    const handleAmountInput = (val) => {
        setAmount(val.replace(',', '.'));
        setIsMax(false);
    };

    const handleConfirmTransfer = async () => {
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

            const userReq = await fetch(
                `${process.env.EXPO_PUBLIC_GATEWAY_URL}/user-info/?address=${recipientAddress}`,
                { headers: { 'Authorization': `Bearer ${token}` } }
            );

            if (!userReq.ok) {
                Alert.alert("Error", "Could not find recipient public key on the network.");
                setIsGeneratingProof(false);
                return;
            }

            const userData = await userReq.json();

            const payloadToEncrypt = JSON.stringify({
                amount: weiAmount,
                symbol: selectedAsset.symbol,
                token_id: selectedAsset.token_id,
                sender_pub_key: user.public_key || user.publicKey,
                sender_balance: selectedAsset.raw_balance || "0",
                sender_salt: selectedAsset.salt || "0",
                sender_nonce: selectedAsset.nonce || 0,
            });
            const encryptedVault = await WalletService.encryptDataForAddress(payloadToEncrypt, userData.public_key);

            const payload = {
                recipient_address: recipientAddress,
                encrypted_payload: encryptedVault,
                token_id: selectedAsset.token_id,
                sender_public_key: user.public_key || user.publicKey,
            };

            const response = await fetch(`${process.env.EXPO_PUBLIC_GATEWAY_URL}/trade/initiate/`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                body: JSON.stringify(payload),
            });

            const data = await response.json();

            if (response.ok) {
                Alert.alert("Transfer Initiated", "Encrypted notification sent to recipient. Waiting for them to claim.");
                setRecipientAddress("");
                setAmount("");
                setIsMax(false);
                setIsVerified(false);
                DeviceEventEmitter.emit('REFRESH_BALANCES');
            } else {
                Alert.alert("Transfer Failed", data.message || "Could not initiate the transaction.");
            }
        } catch (error) {
            Alert.alert("Error", "Network error.");
        } finally {
            setIsGeneratingProof(false);
        }
    };

    const parsedAmount = parseFloat(amount || "0");
    const usdValue     = selectedAsset ? parsedAmount * selectedAsset.usdRate : 0;
    const canTransfer  = recipientAddress.length > 0 && parsedAmount > 0 && selectedAsset && parsedAmount <= selectedAsset.balance && isVerified;

    if (isLoadingAssets) {
        return (
            <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
                <View style={[styles.container, { justifyContent: 'center', alignItems: 'center' }]}>
                    <BackgroundOrbs pointerEvents="none" />
                    <ActivityIndicator size="large" color="#C8E62E" />
                </View>
                <BottomNav />
            </SafeAreaView>
        );
    }

    if (!selectedAsset || availableAssets.length === 0) {
        return (
            <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
                <View style={[styles.container, { justifyContent: 'center', alignItems: 'center', paddingHorizontal: 20 }]}>
                    <BackgroundOrbs pointerEvents="none" />
                    <View style={styles.emptyContainer}>
                        <Coins color="#8A95A7" size={40} style={{ marginBottom: 14 }} />
                        <Text style={styles.emptyTitle}>Empty Wallet</Text>
                        <Text style={styles.emptySub}>You don't have any assets with a balance greater than zero to transfer.</Text>
                    </View>
                </View>
                <BottomNav />
            </SafeAreaView>
        );
    }

    return (
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
            <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.container}>
                <View style={StyleSheet.absoluteFill} pointerEvents="none">
                    <BackgroundOrbs />
                </View>

                <ScrollView
                    contentContainerStyle={styles.scrollContent}
                    keyboardShouldPersistTaps="handled"
                    showsVerticalScrollIndicator={false}
                    onScroll={handleScroll}
                    scrollEventThrottle={16}
                >
                    <View style={styles.topSearchRow}>
                        <Animated.View style={[styles.searchBarWrapper, { flex: 1 }]}>
                            <Search color="#8A95A7" size={16} style={styles.searchIcon} />
                            <TextInput
                                ref={searchInputRef}
                                style={styles.topSearchInput}
                                placeholder="Search for contacts..."
                                placeholderTextColor="#8A95A7"
                                value={searchQuery}
                                onChangeText={setSearchQuery}
                                onFocus={handleSearchFocus}
                                autoCapitalize="none"
                                autoCorrect={false}
                            />
                            {isSearchFocused && (
                                <TouchableOpacity onPress={handleSearchBlur} style={styles.clearSearchBtn}>
                                    <X color="#8A95A7" size={16} />
                                </TouchableOpacity>
                            )}
                        </Animated.View>

                        <Animated.View style={{
                            width: searchFocusAnim.interpolate({ inputRange: [0, 1], outputRange: [90, 0] }),
                            opacity: searchFocusAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
                            transform: [{ translateX: searchFocusAnim.interpolate({ inputRange: [0, 1], outputRange: [0, 20] }) }],
                            overflow: 'hidden',
                            marginLeft: searchFocusAnim.interpolate({ inputRange: [0, 1], outputRange: [12, 0] })
                        }}>
                            <TouchableOpacity style={styles.qrButton} onPress={handleQrScan} activeOpacity={0.7}>
                                <QrCode color="#C8E62E" size={18} />
                                <Text style={styles.qrLabel}>Scan</Text>
                            </TouchableOpacity>
                        </Animated.View>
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
                                <TouchableOpacity onPress={handlePaste} style={styles.actionPill} activeOpacity={0.7}>
                                    <Clipboard color="#C8E62E" size={13} />
                                </TouchableOpacity>
                            </View>
                        </View>
                    </View>

                    <View style={styles.section}>
                        <Text style={styles.label}>Recent Contacts</Text>
                        <ScrollView
                            horizontal
                            showsHorizontalScrollIndicator={false}
                            contentContainerStyle={styles.contactsScroll}
                            keyboardShouldPersistTaps="handled"
                        >
                            {RECENT_CONTACTS.map((contact) => (
                                <TouchableOpacity
                                    key={contact.address}
                                    onPress={() => handleContactSelect(contact.address)}
                                    style={styles.contactItem}
                                    activeOpacity={0.7}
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
                        <TouchableOpacity activeOpacity={0.7} onPress={() => setIsModalOpen(true)} style={styles.assetSelector}>
                            <View style={styles.assetSelectorLeft}>
                                <View style={[styles.assetIconLarge, { backgroundColor: selectedAsset.color || 'rgba(200, 230, 46, 0.2)' }]}>
                                    {selectedAsset.image ? (
                                        <Image source={{ uri: selectedAsset.image }} style={styles.coinImageFull} />
                                    ) : (
                                        <Text style={styles.assetIconTextLarge}>
                                            {selectedAsset.symbol === 'USD' ? '$' : selectedAsset.symbol[0]}
                                        </Text>
                                    )}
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
                            <TouchableOpacity onPress={handleMaxAmount} style={styles.maxButton} activeOpacity={0.7}>
                                <Text style={styles.maxButtonText}>MAX</Text>
                            </TouchableOpacity>
                        </View>
                        {amount.length > 0 && (
                            <Text style={styles.usdEquivalent}>
                                ≈ ${usdValue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD
                            </Text>
                        )}
                    </View>

                    <View style={styles.bottomSection}>
                        <TouchableOpacity
                            activeOpacity={0.8}
                            onPress={() => { if (!canTransfer) return; handleConfirmTransfer(); }}
                            style={[styles.submitButton, (!canTransfer || isGeneratingProof) && styles.submitButtonDisabled]}
                        >
                            <View style={styles.loadingRow}>
                                <Send color={(!canTransfer || isGeneratingProof) ? "#8A95A7" : "#0F1B2D"} size={17} />
                                <Text style={[styles.submitButtonText, (!canTransfer || isGeneratingProof) && styles.submitButtonTextDisabled]}>
                                    Confirm Transfer
                                </Text>
                            </View>
                        </TouchableOpacity>

                        <View style={styles.securityFooter}>
                            <Shield color="#6b7280" size={13} />
                            <Text style={styles.securityText}>Protected by Groth16 Zero-Knowledge Proofs</Text>
                        </View>
                    </View>
                </ScrollView>

                <AssetSelectorModal
                    isOpen={isModalOpen}
                    onClose={() => setIsModalOpen(false)}
                    assets={availableAssets}
                    onSelect={setSelectedAsset}
                    currentAsset={selectedAsset}
                />
            </KeyboardAvoidingView>
            <BottomNav />

            {isGeneratingProof && (
                <View style={styles.loadingContainer}>
                    <Image source={require("../assets/rotating_ethereum_cycle.gif")} style={styles.loadingGif} />
                    <Text style={styles.loadingText}>Generating message for receiver</Text>
                    <Text style={styles.subText}>Encrypting transaction securely...</Text>
                </View>
            )}
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safeArea:      { flex: 1, backgroundColor: '#0F1B2D' },
    container:     { flex: 1 },
    scrollContent: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 16, paddingBottom: 20 },

    topSearchRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 28,
        marginTop: 4,
    },
    searchBarWrapper: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(26, 41, 66, 0.35)',
        borderWidth: 1,
        borderColor: 'rgba(42, 59, 85, 0.35)',
        borderRadius: 14,
        height: 46,
    },
    searchIcon: {
        marginLeft: 14,
        marginRight: 8,
    },
    topSearchInput: {
        flex: 1,
        color: 'white',
        fontSize: 14,
        height: '100%',
    },
    clearSearchBtn: {
        padding: 10,
        paddingRight: 14,
    },
    qrButton: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 7,
        height: 46,
        borderRadius: 14,
        backgroundColor: 'rgba(200, 230, 46, 0.1)',
        borderWidth: 1,
        borderColor: 'rgba(200, 230, 46, 0.2)',
        width: 90,
    },
    qrLabel: {
        color: '#C8E62E',
        fontSize: 14,
        fontWeight: '600',
    },

    section: { marginBottom: 22 },
    label:   { color: '#8A95A7', fontSize: 11, fontWeight: '600', letterSpacing: 0.8, marginBottom: 10 },

    inputWrapper: { position: 'relative', justifyContent: 'center' },
    textInput: {
        backgroundColor: 'rgba(26, 41, 66, 0.35)',
        borderWidth: 1,
        borderColor: 'rgba(42, 59, 85, 0.35)',
        borderRadius: 12,
        color: 'white',
        padding: 14,
        paddingRight: 80,
        fontSize: 14,
    },
    inputActions: {
        position: 'absolute',
        right: 8,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },
    actionPill: {
        backgroundColor: 'rgba(200, 230, 46, 0.12)',
        borderWidth: 1,
        borderColor: 'rgba(200, 230, 46, 0.3)',
        padding: 8,
        borderRadius: 9,
    },

    contactsScroll:        { gap: 14, paddingBottom: 4 },
    contactItem:           { alignItems: 'center', marginRight: 4 },
    contactAvatarContainer: {
        width: 54,
        height: 54,
        borderRadius: 27,
        backgroundColor: '#1A2942',
        borderWidth: 1,
        borderColor: '#2A3B55',
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
    },
    contactAvatarImage: { width: 54, height: 54, borderRadius: 27 },
    contactAvatarText:  { color: '#8A95A7', fontSize: 11, marginTop: 5 },

    assetSelector: {
        backgroundColor: 'rgba(26, 41, 66, 0.35)',
        borderWidth: 1,
        borderColor: 'rgba(42, 59, 85, 0.35)',
        borderRadius: 12,
        padding: 16,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    assetSelectorLeft:   { flexDirection: 'row', alignItems: 'center', gap: 14 },
    assetIconLarge:      { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
    coinImageFull:       { width: '100%', height: '100%', resizeMode: 'cover' },
    assetIconTextLarge:  { color: '#C8E62E', fontSize: 20, fontWeight: 'bold' },
    assetSelectorSymbol: { color: 'white', fontSize: 15, fontWeight: '600' },
    assetSelectorBalance:{ color: '#9ca3af', fontSize: 12, marginTop: 3 },

    amountInput: {
        backgroundColor: 'rgba(26, 41, 66, 0.35)',
        borderWidth: 1,
        borderColor: 'rgba(42, 59, 85, 0.35)',
        borderRadius: 12,
        color: 'white',
        padding: 20,
        paddingRight: 72,
        fontSize: 22,
        fontWeight: '600',
    },
    maxButton: {
        position: 'absolute',
        right: 10,
        backgroundColor: 'rgba(200, 230, 46, 0.15)',
        paddingHorizontal: 13,
        paddingVertical: 7,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: 'rgba(200, 230, 46, 0.25)',
    },
    maxButtonText:  { color: '#C8E62E', fontWeight: '700', fontSize: 12 },
    usdEquivalent:  { color: '#6b7280', fontSize: 12, marginTop: 8, marginLeft: 2 },

    bottomSection: { marginTop: 8, paddingBottom: 16 },
    submitButton: {
        backgroundColor: '#C8E62E',
        padding: 17,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
    },
    submitButtonDisabled:     { backgroundColor: 'rgba(200, 230, 46, 0.2)' },
    loadingRow:               { flexDirection: 'row', alignItems: 'center', gap: 10 },
    submitButtonText:         { color: '#0F1B2D', fontSize: 15, fontWeight: '700' },
    submitButtonTextDisabled: { color: '#8A95A7' },
    securityFooter: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        marginTop: 16,
    },
    securityText: { color: '#6b7280', fontSize: 11 },

    emptyContainer: {
        alignItems: 'center',
        justifyContent: 'center',
        padding: 27,
        backgroundColor: '#1A2942',
        borderRadius: 20,
        borderWidth: 1,
        borderColor: 'rgba(42, 59, 85, 0.5)',
        width: '100%',
    },
    emptyTitle: { color: 'white', fontSize: 17, fontWeight: 'bold', marginBottom: 7 },
    emptySub:   { color: '#8A95A7', fontSize: 12, textAlign: 'center', lineHeight: 17 },

    loadingContainer: {
        position: 'absolute',
        top: 0, left: 0, right: 0, bottom: 0,
        backgroundColor: 'rgba(15, 27, 45, 0.95)',
        justifyContent: 'center',
        alignItems: 'center',
        zIndex: 9999,
        elevation: 10,
    },
    loadingGif:  { width: 150, height: 150 },
    loadingText: {
        marginTop: 20,
        color: '#C8E62E',
        fontSize: 18,
        fontWeight: 'bold',
        fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    },
    subText: {
        color: '#ece5e5',
        fontSize: 12,
        marginTop: 10,
        fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    },
});