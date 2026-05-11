import React, { useState, useEffect, useRef, useContext } from 'react';
import {
    View, Text, TextInput, TouchableOpacity, ScrollView, Animated,
    StyleSheet, Platform, KeyboardAvoidingView, Easing, ActivityIndicator,
    Image, Alert, DeviceEventEmitter, TouchableWithoutFeedback, Keyboard
} from 'react-native';

import { Send, Shield, Clipboard, ChevronDown, Coins, QrCode, Search, X, User } from 'lucide-react-native';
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
import { useContacts } from '../assets/hooks/useContacts';
import { useContactSearch } from '../assets/hooks/useContactSearch';
import { useAvatars } from '../assets/hooks/useAvatars';
import { useLivePrices } from '../assets/hooks/useLivePrices';
import { useCostBasis } from '../assets/hooks/useCostBasis';

export default function TransferScreen({ route }) {
    const navigation = useNavigation();
    const { user } = useContext(AuthContext);
    const { allAssets, isLoading: isLoadingAssets } = useWalletBalances(user);
    const { contacts } = useContacts(); 
    const { avatars } = useAvatars();
    const { recordTransaction } = useCostBasis();
    const livePricesMap = useLivePrices('ALL');

    const assetsWithImages = (allAssets || []).map(asset => {
        const liveCoin = Object.values(livePricesMap).find(
            c => c.symbol?.toLowerCase() === asset.symbol?.toLowerCase()
        );
        return {
            ...asset,
            image: liveCoin?.image || asset.image 
        };
    });
    const availableAssets = assetsWithImages.filter(a => a.balance > 0);

    const username = route.params?.username;
    const wallet_address = route.params?.wallet_address;
    
    const { searchQuery, setSearchQuery, filteredContacts } = useContactSearch(contacts);

    const mainContacts = (contacts || []).slice(0, 8);

    const [selectedAsset, setSelectedAsset]       = useState(null);
    const [recipientAddress, setRecipientAddress] = useState("");
    const [amount, setAmount]                     = useState("");
    const [isMax, setIsMax]                       = useState(false);
    const [isModalOpen, setIsModalOpen]           = useState(false);
    const [isVerified, setIsVerified]             = useState(false);
    const [isGeneratingProof, setIsGeneratingProof] = useState(false);
    const [isSearchFocused, setIsSearchFocused]   = useState(false);

    const shieldScale = useRef(new Animated.Value(0)).current;
    const spinAnim    = useRef(new Animated.Value(0)).current;
    const searchFocusAnim = useRef(new Animated.Value(0)).current;
    const searchInputRef = useRef(null);

    const { handleScroll } = useScrollHandler();
    const spin = spinAnim.interpolate({
        inputRange: [0, 1],
        outputRange: ['0deg', '360deg']
    });

    useEffect(() => {
        if (isLoadingAssets) {
            spinAnim.setValue(0);
            Animated.loop(
                Animated.timing(spinAnim, { toValue: 1, duration: 1200, easing: Easing.linear, useNativeDriver: true })
            ).start();
        } else {
            spinAnim.stopAnimation();
        }
        return () => spinAnim.stopAnimation();
    }, [isLoadingAssets]);

    useEffect(() => {
        if (route.params?.scannedAddress) {
            handleAddressChange(route.params.scannedAddress);
            navigation.setParams({ scannedAddress: undefined });
        }
    }, [route.params?.scannedAddress]);

    useEffect(() => {
        if (availableAssets.length > 0) {
            if (!selectedAsset) {
                setSelectedAsset(availableAssets[0]);
            } else {
                const freshAsset = availableAssets.find(a => a.account_id === selectedAsset.account_id);
                if (freshAsset && freshAsset.image !== selectedAsset.image) {
                    setSelectedAsset(freshAsset);
                }
            }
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
    }, [isGeneratingProof])

    const handleSearchFocus = () => {
        setIsSearchFocused(true);
        Animated.timing(searchFocusAnim, {
            toValue: 1, duration: 200, useNativeDriver: false
        }).start();
    };

    const handleSearchBlur = () => {
        searchInputRef.current?.blur();
        setSearchQuery("");
        Keyboard.dismiss();
        Animated.timing(searchFocusAnim, {
            toValue: 0, duration: 200, useNativeDriver: false
        }).start(() => setIsSearchFocused(false));
    };

    const handleAddressChange = (value) => {
        setRecipientAddress(value);
        setIsVerified(value.startsWith("0x") && value.length >= 42);
    };

    const handleContactSelect = (address) => {
        setRecipientAddress(address);
        setIsVerified(true);
        handleSearchBlur();
    };

    const handlePaste = async () => {
        const text = await ExpoClipboard.getStringAsync();
        if (text) handleAddressChange(text);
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
            if (!token) {
                Alert.alert("Error", "Session expired. Please log in again.");
                setIsGeneratingProof(false);
                return;
            }

            let weiAmount = "0";
            if (isMax) {
                weiAmount = selectedAsset.raw_balance;
            } else {
                const parseUnits = ethers.utils ? ethers.utils.parseUnits : ethers.parseUnits;
                weiAmount = parseUnits(amount || "0", 18).toString();
            }

            console.log("[DEBUG] Fetching info for:", recipientAddress);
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
            if(!userData || !userData.public_key) {
                Alert.alert("Error", "Recipient has not set up their account to receive transfers.");
                setIsGeneratingProof(false);
                return;
            }

            const payloadToEncrypt = JSON.stringify({
                amount: weiAmount, 
                symbol: selectedAsset.symbol, 
                token_id: selectedAsset.token_id,
                sender_account_id: selectedAsset.account_id,
                sender_address: user.wallet_address,
                sender_pub_key: user.public_key || user.publicKey, 
                sender_balance: selectedAsset.raw_balance || "0", 
                sender_salt: selectedAsset.salt || "0", 
                sender_nonce: selectedAsset.nonce || 0,
            });

            const encryptedVault = await WalletService.encryptDataForAddress(payloadToEncrypt, userData.public_key);
            const { privateKey } = await WalletService.getOrCreateWallet();
            const wallet = new ethers.Wallet(privateKey);
            const signed_message = `ZK_TRANSFER:${Date.now()}`;
            const signature = await wallet.signMessage(signed_message);

            // payload == networkPayload
            const payload = {
                recipient_address: recipientAddress, 
                receiver_id: userData.id, 
                encrypted_payload: encryptedVault,
                signed_message: signed_message, 
                signature: signature            
            };

            const response = await fetch(`${process.env.EXPO_PUBLIC_GATEWAY_URL}/trade/initiate/`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                body: JSON.stringify(payload),
            });

            const data = await response.json();

            if (response.ok) {
                Alert.alert("Transfer Initiated", "Encrypted notification sent to recipient. Waiting for them to claim.");
                try {
                    const currentPriceForTx = Object.values(livePricesMap).find(
                        c => c.symbol?.toLowerCase() === selectedAsset?.symbol?.toLowerCase()
                    )?.current_price || 0;
                    await recordTransaction(selectedAsset.symbol, parsedAmount, currentPriceForTx, 'TRANSFER');
                } catch(e) {
                    console.log("Failed to update cost basis for transfer:", e);
                }

                setRecipientAddress("");
                setAmount("");
                setIsMax(false);
                setIsVerified(false);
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
    let currentPrice = 0;
    if (selectedAsset) {
        if (selectedAsset.symbol?.toUpperCase() === 'USD') {
            currentPrice = 1;
        } else {
            const liveCoinData = Object.values(livePricesMap).find(
                c => c.symbol?.toLowerCase() === selectedAsset.symbol?.toLowerCase()
            );
            currentPrice = liveCoinData ? liveCoinData.current_price : 0;
        }
    }
    const usdValue = parsedAmount * currentPrice;

    const canTransfer  = recipientAddress.length > 0 && parsedAmount > 0 && selectedAsset && parsedAmount <= selectedAsset.balance && isVerified;

    if (!selectedAsset || availableAssets.length === 0) {
        return (
            <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
                <BackgroundOrbs pointerEvents="none" />
                
                <ScrollView 
                    contentContainerStyle={{ 
                        flexGrow: 1, 
                        justifyContent: 'center', 
                        alignItems: 'center', 
                        paddingHorizontal: 40 
                    }}
                    showsVerticalScrollIndicator={false}
                    onScroll={handleScroll} 
                    scrollEventThrottle={16}
                >
                    <Coins color="#C8E62E" size={60} style={{ marginBottom: 24, opacity: 0.8 }} />
                    
                    <Text style={{ 
                        color: 'white', 
                        fontSize: 22, 
                        fontWeight: 'bold', 
                        marginBottom: 12,
                        textAlign: 'center',
                        fontFamily: 'monospace',
                        letterSpacing: 1.9
                    }}>
                        Empty Wallet
                    </Text>
                    
                    <Text style={{ 
                        color: '#8A95A7', 
                        fontSize: 14, 
                        textAlign: 'center', 
                        lineHeight: 22,
                        fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace'
                    }}>
                        You don't have any assets with a balance greater than zero to transfer.
                    </Text>
                </ScrollView>

                <BottomNav />
            </SafeAreaView>
        );
    }
    return (
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
            
            {isSearchFocused && (
                <TouchableWithoutFeedback onPress={handleSearchBlur}>
                    <View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, zIndex: 1, backgroundColor: 'transparent' }} />
                </TouchableWithoutFeedback>
            )}

            <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={[styles.container, { zIndex: 2 }]}>
                <View style={StyleSheet.absoluteFill} pointerEvents="none"><BackgroundOrbs /></View>

                <ScrollView
                    contentContainerStyle={styles.scrollContent}
                    keyboardShouldPersistTaps="handled"
                    showsVerticalScrollIndicator={false}
                    onScroll={handleScroll}
                    scrollEventThrottle={16}
                >
                    <View style={{ zIndex: 10 }}>
                        <View style={styles.topSearchRow}>
                            <Animated.View style={[styles.searchBarWrapper, { flex: 1 }, (isSearchFocused && searchQuery.length > 0 && filteredContacts.length > 0) && styles.searchBarActive]}>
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
                                <TouchableOpacity style={styles.qrButton} onPress={() => navigation.navigate('QRScanner', {username, wallet_address})} activeOpacity={0.7}>
                                    <QrCode color="#C8E62E" size={18} />
                                    <Text style={styles.qrLabel}>Scan</Text>
                                </TouchableOpacity>
                            </Animated.View>
                        </View>

                        {isSearchFocused && searchQuery.length > 0 && (
                            <Animated.View style={[styles.searchDropdown, { opacity: searchFocusAnim }]}>
                                <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} style={{ maxHeight: 250 }}>
                                    {filteredContacts.length === 0 ? (
                                        <Text style={styles.noResultText}>No contacts found.</Text>
                                    ) : (
                                        filteredContacts.map((contact, index) => {
                                            const avatarObj = contact.avatar ? avatars?.find(a => a.id === contact.avatar) : null;
                                            return (
                                                <TouchableOpacity 
                                                    key={contact.id} 
                                                    style={[styles.searchResultItem, index === filteredContacts.length - 1 && { borderBottomWidth: 0 }]}
                                                    onPress={() => handleContactSelect(contact.address)}
                                                >
                                                    <View style={styles.resultLeft}>
                                                        <View style={styles.resultAvatar}>
                                                            {avatarObj ? (
                                                                <Image source={{ uri: avatarObj.url }} style={styles.resultAvatarImage} />
                                                            ) : (
                                                                <User color="#8A95A7" size={16} />
                                                            )}
                                                        </View>
                                                        <View>
                                                            <Text style={styles.resultName}>{contact.name}</Text>
                                                            <Text style={styles.resultAddress}>{contact.address.slice(0,6)}...{contact.address.slice(-4)}</Text>
                                                        </View>
                                                    </View>
                                                </TouchableOpacity>
                                            );
                                        })
                                    )}
                                </ScrollView>
                            </Animated.View>
                        )}
                    </View>

                    <View style={styles.section}>
                        <View style={styles.invisibleSpacerFromTop}/>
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
                        <Text style={styles.label}>Main Contacts</Text>
                        {mainContacts.length === 0 ? (
                            <View style={styles.noContactsContainer}>
                                <Text style={styles.noContactsText}>No contacts saved</Text>
                            </View>
                        ) : (
                            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.contactsScroll} keyboardShouldPersistTaps="handled">
                                {mainContacts.map((contact) => {
                                    const avatarObj = contact.avatar ? avatars?.find(a => a.id === contact.avatar) : null;
                                    return (
                                        <View key={contact.id || contact.address} style={styles.contactItemWrapper}>
                                            <TouchableOpacity onPress={() => handleContactSelect(contact.address)} style={styles.contactItem} activeOpacity={0.7}>
                                                <View style={styles.contactAvatarContainer}>
                                                    {avatarObj ? (
                                                        <Image source={{ uri: avatarObj.url }} style={styles.contactAvatarImage} />
                                                    ) : (
                                                        <User color="#8A95A7" size={24} />
                                                    )}
                                                </View>
                                                <Text style={styles.contactAvatarText} numberOfLines={1}>{contact.name || 'Unknown'}</Text>
                                            </TouchableOpacity>
                                        </View>
                                    );
                                })}
                            </ScrollView>
                        )}
                    </View>

                    <View style={styles.section}>
                        <Text style={styles.label}>Select Asset</Text>
                        <TouchableOpacity activeOpacity={0.7} onPress={() => setIsModalOpen(true)} style={styles.assetSelector}>
                            <View style={styles.assetSelectorLeft}>
                                <View style={styles.assetIconLarge}>
                                    {selectedAsset?.image ? (
                                        <Image source={{ uri: selectedAsset.image }} style={styles.coinImageFull} />
                                    ) : (
                                        <Text style={styles.assetIconTextLarge}>{selectedAsset?.symbol === 'USD' ? '$' : selectedAsset?.symbol?.[0]}</Text>
                                    )}
                                </View>
                                <View>
                                    <Text style={styles.assetSelectorSymbol}>{selectedAsset?.symbol || ''}</Text>
                                    <Text style={styles.assetSelectorBalance}>Balance: {selectedAsset?.balance?.toLocaleString('en-US', { maximumFractionDigits: 6 }) || 0} {selectedAsset?.symbol || ''}</Text>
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
                                <Text style={[styles.submitButtonText, (!canTransfer || isGeneratingProof) && styles.submitButtonTextDisabled]}>Confirm Transfer</Text>
                            </View>
                        </TouchableOpacity>
                    </View>
                </ScrollView>

                <AssetSelectorModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} assets={availableAssets} onSelect={setSelectedAsset} currentAsset={selectedAsset} />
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
        alignItems: 'flex-start', 
        marginBottom: 28, 
        marginTop: 4, 
        position: 'relative', 
        zIndex: 1000 
    },
    searchBarWrapper: { 
        flexDirection: 'row', 
        alignItems: 'center', 
        backgroundColor: 'rgba(26, 41, 66, 0.35)', 
        borderWidth: 1, 
        borderColor: 'rgba(42, 59, 85, 0.35)', 
        borderRadius: 14, 
        height: 46 
    },
    searchBarActive: { 
        borderBottomLeftRadius: 0, 
        borderBottomRightRadius: 0, 
        borderBottomWidth: 0, 
        backgroundColor: 'rgba(18, 30, 52, 0.95)', 
        borderColor: 'rgba(42, 59, 85, 0.9)' 
    },    
    searchIcon: { marginLeft: 14, marginRight: 8 },
    topSearchInput: { flex: 1, color: 'white', fontSize: 14, height: '100%' },
    clearSearchBtn: { padding: 10, paddingRight: 14 },

    searchDropdown: { position: 'absolute', top: 46, left: 0, right: 0, backgroundColor: 'rgba(18, 30, 52, 0.95)', borderWidth: 1, borderColor: 'rgba(42, 59, 85, 0.9)', 
        borderTopWidth: 0, 
        borderBottomLeftRadius: 14, 
        borderBottomRightRadius: 14, 
        paddingHorizontal: 16, 
        paddingBottom: 8, 
        zIndex: 999 
    },
    searchResultItem: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: 'rgba(42, 59, 85, 0.3)' },
    resultLeft: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    resultAvatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'transparent', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(42, 59, 85, 0.5)' },
    resultAvatarImage: { width: '100%', height: '100%', resizeMode: 'cover' },
    resultName: { color: 'white', fontSize: 14, fontWeight: 'bold' },
    resultAddress: { color: '#8A95A7', fontSize: 11, marginTop: 2, fontFamily: 'monospace' },
    noResultText: { color: '#8A95A7', textAlign: 'center', marginTop: 20, marginBottom: 10, fontSize: 13 },
    qrButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, height: 46, borderRadius: 14, backgroundColor: 'rgba(200, 230, 46, 0.1)', borderWidth: 1, borderColor: 'rgba(200, 230, 46, 0.2)', width: 90 },
    qrLabel: { color: '#C8E62E', fontSize: 14, fontWeight: '600' },
    section: { marginBottom: 22 },
    label:   { color: '#8A95A7', fontSize: 11, fontWeight: '600', letterSpacing: 0.8, marginBottom: 10 },
    invisibleSpacerFromTop: {paddingTop: 35},
    inputWrapper: { position: 'relative', justifyContent: 'center' },
    textInput: { backgroundColor: 'rgba(26, 41, 66, 0.35)', borderWidth: 1, borderColor: 'rgba(42, 59, 85, 0.35)', borderRadius: 12, color: 'white', padding: 14, paddingRight: 80, fontSize: 14 },
    inputActions: { position: 'absolute', right: 8, flexDirection: 'row', alignItems: 'center', gap: 6 },
    actionPill: { backgroundColor: 'rgba(200, 230, 46, 0.12)', borderWidth: 1, borderColor: 'rgba(200, 230, 46, 0.3)', padding: 8, borderRadius: 9 },
    contactsScroll:        { paddingBottom: 10, paddingRight: 20 },
    contactItemWrapper:    { position: 'relative', marginRight: 16 },
    contactItem:           { alignItems: 'center', width: 64 },
    contactAvatarContainer: { width: 56, height: 56, borderRadius: 28, backgroundColor: 'transparent', borderWidth: 1, borderColor: '#2A3B55', overflow: 'hidden', alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
    contactAvatarImage: { width: '100%', height: '100%', resizeMode: 'cover' },
    contactAvatarTextLarge: { color: 'white', fontSize: 18, fontWeight: 'bold' },
    contactAvatarText:  { color: '#8A95A7', fontSize: 11, textAlign: 'center', width: '100%' },
    noContactsContainer: { backgroundColor: 'rgba(26, 41, 66, 0.35)', borderWidth: 1, borderColor: 'rgba(42, 59, 85, 0.35)', borderRadius: 12, padding: 16, alignItems: 'center', justifyContent: 'center' },
    noContactsText: { color: '#8A95A7', fontSize: 13, fontStyle: 'italic' },
    assetSelector: { backgroundColor: 'rgba(26, 41, 66, 0.35)', borderWidth: 1, borderColor: 'rgba(42, 59, 85, 0.35)', borderRadius: 12, padding: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    assetSelectorLeft:   { flexDirection: 'row', alignItems: 'center', gap: 14 },
    assetIconLarge:      { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: 'transparent' },
    coinImageFull:       { width: '100%', height: '100%', resizeMode: 'contain' },
    assetIconTextLarge:  { color: '#C8E62E', fontSize: 24, fontWeight: 'bold' },
    assetSelectorSymbol: { color: 'white', fontSize: 15, fontWeight: '600' },
    assetSelectorBalance:{ color: '#9ca3af', fontSize: 12, marginTop: 3 },
    amountInput: { backgroundColor: 'rgba(26, 41, 66, 0.35)', borderWidth: 1, borderColor: 'rgba(42, 59, 85, 0.35)', borderRadius: 12, color: 'white', padding: 20, paddingRight: 72, fontSize: 22, fontWeight: '600' },
    maxButton: { position: 'absolute', right: 10, backgroundColor: 'rgba(200, 230, 46, 0.15)', paddingHorizontal: 13, paddingVertical: 7, borderRadius: 8, borderWidth: 1, borderColor: 'rgba(200, 230, 46, 0.25)' },
    maxButtonText:  { color: '#C8E62E', fontWeight: '700', fontSize: 12 },
    usdEquivalent:  { color: '#6b7280', fontSize: 12, marginTop: 8, marginLeft: 2 },
    bottomSection: { marginTop: 8, paddingBottom: 16 },
    submitButton: { backgroundColor: '#C8E62E', padding: 17, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
    submitButtonDisabled:     { backgroundColor: 'rgba(200, 230, 46, 0.2)' },
    loadingRow:               { flexDirection: 'row', alignItems: 'center', gap: 10 },
    submitButtonText:         { color: '#0F1B2D', fontSize: 15, fontWeight: '700' },
    submitButtonTextDisabled: { color: '#8A95A7' },
    emptyContainer: { alignItems: 'center', justifyContent: 'center', padding: 27, backgroundColor: '#1A2942', borderRadius: 20, borderWidth: 1, borderColor: 'rgba(42, 59, 85, 0.5)', width: '100%' },
    emptyTitle: { color: 'white', fontSize: 17, fontWeight: 'bold', marginBottom: 7 },
    emptySub:   { color: '#8A95A7', fontSize: 12, textAlign: 'center', lineHeight: 17 },
    loadingContainer: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(15, 27, 45, 0.95)', justifyContent: 'center', alignItems: 'center', zIndex: 9999, elevation: 10 },
    loadingGif:  { width: 150, height: 150 },
    loadingText: { marginTop: 20, color: '#C8E62E', fontSize: 18, fontWeight: 'bold', fontFamily: 'monospace' },
    subText: { color: '#ece5e5', fontSize: 12, marginTop: 10, fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace' },
    starSegment: {
        position: 'absolute',
        width: 4,               // Grosimea razei
        height: 14,             // Lungimea razei
        borderRadius: 2,        // Capete rotunjite
        backgroundColor: '#C8E62E', // Culoarea ta Lime
    },
});