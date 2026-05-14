import React, { useState, useContext, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Platform, Modal, Image, FlatList, Pressable, Alert, Linking, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';

import {
    Shield,
    Calendar,
    Mail,
    User,
    LogOut,
    Wallet,
    AlertTriangle,
    Eye,
    EyeOff,
    ChevronRight
} from 'lucide-react-native';
import { Octicons } from '@expo/vector-icons';

import { useNavigation } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AuthContext } from '../components/AccountDetails';
import * as SecureStore from "expo-secure-store";
import { WalletService } from '../components/WalletService';
import { useAvatars } from '../assets/hooks/useAvatars'; 
import { ethers } from 'ethers'; 

const monoFont = Platform.OS === 'ios' ? 'Courier' : 'monospace';

export default function ProfileScreen() {
    const navigation = useNavigation();
    const { user } = useContext(AuthContext);
    const { avatars, loading: avatarsLoading } = useAvatars();

    const [loading, setLoading] = useState(true);
    const [isLoggingOut, setIsLoggingOut] = useState(false); 
    const [liquidationStatus, setLiquidationStatus] = useState("SECURING VAULT..."); 
    
    const [isModalVisible, setModalVisible] = useState(false);
    const [selectedAvatar, setSelectedAvatar] = useState(null);
    const [savedAvatarId, setSavedAvatarId] = useState(null);

    const [privateKey, setPrivateKey] = useState('');
    const [showPrivateKey, setShowPrivateKey] = useState(false);
    const [showPublicKey, setShowPublicKey] = useState(false);
    const [keyTimer, setKeyTimer] = useState(0);

    const [userData, setUserData] = useState({
        name: '@loading...',
        email: '...',
        memberSince: '...',
        isVerified: false,
        walletAddress: '',
        publicKey: ''
    });

    useEffect(() => {
        if (savedAvatarId && avatars.length > 0) {
            const found = avatars.find(a => a.id === savedAvatarId);
            if (found) setSelectedAvatar(found);
        }
    }, [savedAvatarId, avatars]);

    useEffect(() => {
        const fetchExtraData = async () => {
            if (!user || !user.username) {
                setLoading(false);
                return;
            }
            try {
                const token = await SecureStore.getItemAsync('jwt_token');
                if (!token) {
                    setLoading(false);
                    return;
                }

                const walletInfo = await WalletService.getOrCreateWallet();

                const response = await fetch(`${process.env.EXPO_PUBLIC_GATEWAY_URL}/metadata/`, {
                    method: 'GET',
                    headers: {
                        'Authorization': `Bearer ${token}`,
                        'Content-Type': 'application/json'
                    }
                });

                if (response.ok) {
                    const data = await response.json();
                    let displayEmail = data.email || 'Email Encrypted';

                    if (displayEmail.length > 50) {
                        try {
                            const decrypted = await WalletService.decryptL1Data(displayEmail);
                            displayEmail = decrypted.email || decrypted;
                        } catch (decError) {}
                    }

                    setUserData({
                        name: data.username,
                        email: displayEmail,
                        memberSince: data.memberSince || 'March 2026',
                        isVerified: data.isVerified !== undefined ? data.isVerified : true,
                        walletAddress: data.wallet_address || '',
                        publicKey: walletInfo.publicKey || ''
                    });

                    if (data.avatar_id) {
                        setSavedAvatarId(data.avatar_id);
                    }
                }
            } catch (error) {
                setLoading(false);
            } finally {
                setLoading(false);
            }
        };

        fetchExtraData();
    }, [user]);

    useEffect(() => {
        let interval;
        if (showPrivateKey && keyTimer > 0) {
            interval = setInterval(() => {
                setKeyTimer((prev) => prev - 1);
            }, 1000);
        } else if (showPrivateKey && keyTimer === 0) {
            setShowPrivateKey(false);
            setPrivateKey('');
        }
        return () => clearInterval(interval);
    }, [showPrivateKey, keyTimer]);

    const handlePressPublicKey = () => {
        if (!userData.publicKey) return;
        
        Alert.alert(
            "Public Key",
            userData.publicKey,
            [
                { 
                    text: "Copy", 
                    onPress: async () => {
                        await Clipboard.setStringAsync(userData.publicKey);
                        Alert.alert("Success", "Public Key copied to clipboard.");
                    } 
                },
                { 
                    text: showPublicKey ? "Hide Inline" : "Show Inline", 
                    onPress: () => setShowPublicKey(!showPublicKey) 
                },
                { text: "Close", style: "cancel" }
            ]
        );
    };

    const handleRevealPrivateKey = () => {
        if (showPrivateKey) {
            setShowPrivateKey(false);
            setPrivateKey('');
            setKeyTimer(0);
            return;
        }

        Alert.alert(
            "Security Warning",
            "We are not responsible for losing your private key. If you give your key to another person, they can steal your account and money. Be cautious!",
            [
                { text: "Cancel", style: "cancel" },
                {
                    text: "I Understand",
                    style: "destructive",
                    onPress: async () => {
                        try {
                            const key = await SecureStore.getItemAsync('user_private_key');
                            if (key) {
                                setPrivateKey(key);
                                setShowPrivateKey(true);
                                setKeyTimer(30);
                            } else {
                                Alert.alert("Error", "Private key not found on this device.");
                            }
                        } catch (error) {
                            Alert.alert("Error", "Failed to retrieve private key.");
                        }
                    }
                }
            ]
        );
    };

    const handleSendEmail = async () => {
        const destination = "cryptowallet3125@gmail.com";
        const subject = "Support Request - ZK Wallet";

        const senderEmail = userData.email.length < 50 && userData.email !== 'Email Encrypted'
            ? userData.email
            : userData.name;

        const body = `Hello Support Team,\n\nI am contacting you regarding my account.\n\nAccount Details:\n- Name: ${userData.name}\n- Registered Email: ${senderEmail}\n- Wallet Address: ${userData.walletAddress}\n\n[Please type your message below this line]\n----------------------------------------\n\n`;
        const query = `subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
        const url = `mailto:${destination}?${query}`;

        try {
            const supported = await Linking.canOpenURL(url);
            if (supported) {
                await Linking.openURL(url);
            } else {
                Alert.alert("Error", "No email app found on this device. Please send an email manually to cryptowallet3125@gmail.com");
            }
        } catch (error) {
            Alert.alert("Error", "Could not open the email client.");
        }
    };

    const handleLogout = async () => {
        try {
            const keysToRemove = [
                '@smart_hash_map',
                '@wallet_ui_cache',
                '@assets_list_cache',
                '@last_sync_time'
            ];
            await AsyncStorage.multiRemove(keysToRemove);
            await SecureStore.deleteItemAsync('jwt_token');

            navigation.reset({ index: 0, routes: [{ name: 'Login' }] });

        } catch (e) {
            console.log("Error at logout:", e);
            navigation.navigate('Login');
        }
    };

    const updateAvatarOnServer = async (avatarId) => {
        try {
            const token = await SecureStore.getItemAsync('jwt_token');
            if (!token) return;

            await fetch(`${process.env.EXPO_PUBLIC_GATEWAY_URL}/update-user/`, {
                method: 'PATCH',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ avatar_id: avatarId })
            });
        } catch (error) {}
    };

    const handleSelectAvatar = (avatar) => {
        setSelectedAvatar(avatar);
        setSavedAvatarId(avatar.id);
        setModalVisible(false);
        updateAvatarOnServer(avatar.id);
    };

    const handleRemoveAvatar = async () => {
        setSelectedAvatar(null);
        setSavedAvatarId(null);
        setModalVisible(false);

        if (user?.id) {
            const cacheKey = `user_avatar_${user.id}`;
            try {
                await AsyncStorage.removeItem(cacheKey);
            } catch (e) {}
        }

        updateAvatarOnServer('');
    };

    // ==========================================
    // DELETE ACCOUNT PROTOCOL (FIXED KEYS)
    // ==========================================
    const handleDeleteAccount = () => {
        Alert.alert(
            "Delete Account & Burn Assets",
            "Are you sure? Due to Zero-Knowledge cryptography, any remaining funds will be permanently donated to the Liquidity Pool and your account leaves will be decommissioned.",
            [
                { text: "Cancel", style: "cancel" },
                {
                    text: "Liquidate & Delete",
                    style: "destructive",
                    onPress: async () => {
                        setIsLoggingOut(true); 
                        console.log("\n[DELETE-PROTOCOL] >>> STARTING LIQUIDATION <<<");

                        try {
                            const token = await SecureStore.getItemAsync('jwt_token');
                            const privKeyHex = await SecureStore.getItemAsync('user_private_key');
                            const wallet = new ethers.Wallet(privKeyHex);

                            const cleanEnclaveKey = process.env.EXPO_PUBLIC_ENCLAVE_PUB_KEY?.replace(/^0x/, '');
                            const cleanPoolKey = process.env.EXPO_PUBLIC_POOL_PUBLIC_KEY?.replace(/^0x/, '');
                            
                            setLiquidationStatus("SCANNING VAULT BALANCES...");
                            const rawCache = await AsyncStorage.getItem('@wallet_ui_cache');
                            
                            if (!rawCache) throw new Error("No assets found in cache to liquidate.");
                            
                            const { cachedAll } = JSON.parse(rawCache);
                            const assetsToLiquidate = cachedAll.filter(a => a.balance > 0);
                            
                            console.log(`[DELETE-PROTOCOL] Found ${assetsToLiquidate.length} assets with balance.`);

                            for (let i = 0; i < assetsToLiquidate.length; i++) {
                                const asset = assetsToLiquidate[i];
                                console.log(`\n[STEP 1] Liquidating ${asset.symbol}...`);
                                setLiquidationStatus(`DONATING ${asset.symbol} TO POOL...`);
                                
                                // --- FETCH POOL ---
                                console.log(`[STEP 1.1] Fetching pool status for token ${asset.token_id}...`);
                                const poolRes = await fetch(`${process.env.EXPO_PUBLIC_GATEWAY_URL}/pool-status/?token_id=${asset.token_id}`);
                                const poolData = await poolRes.json();
                                
                                let poolBalance = "0";
                                let poolSalt = "0";
                                let poolNonce = "0";

                                if (poolData.status === "success" && poolData.encrypted_state) {
                                    console.log("[STEP 1.2] Decrypting pool state on client...");
                                    const decPool = await WalletService.decryptPoolState(poolData.encrypted_state);
                                    if (decPool) {
                                        poolBalance = decPool.balance || "0";
                                        poolSalt = decPool.salt || "0";
                                        poolNonce = (decPool.nonce || 0).toString();
                                        console.log(`[STEP 1.2] SUCCESS: Pool Balance: ${poolBalance}`);
                                    }
                                }

                                // --- PREPARE SECRETS ---
                                const enclaveSecrets = {
                                    tokenId: asset.token_id.toString(),
                                    amount: asset.raw_balance, 
                                    fee: "0", 
                                    senderBalance: asset.raw_balance,
                                    senderSalt: asset.salt || "0",
                                    senderNonce: (asset.nonce || 0).toString(),
                                    receiverBalance: poolBalance,    
                                    receiverSalt: poolSalt,          
                                    receiverNonce: poolNonce         
                                };

                                console.log("[STEP 1.3] Encrypting secrets for Enclave...");
                                const encryptedPayload = await WalletService.encryptDataForAddress(
                                    JSON.stringify(enclaveSecrets),
                                    cleanEnclaveKey 
                                );

                                // --- GENERATE PROOF ---
                                console.log("[STEP 1.4] Requesting ZK Proof from FastAPI...");
                                const proofRes = await fetch(`${process.env.EXPO_PUBLIC_GATEWAY_URL}/trade/generate-proof/`, {
                                    method: 'POST',
                                    headers: {
                                        'Authorization': `Bearer ${token}`,
                                        'Content-Type': 'application/json'
                                    },
                                    body: JSON.stringify({
                                        encrypted_payload: encryptedPayload,
                                        s_idx: asset.account_id,
                                        r_idx: asset.token_id 
                                    })
                                });

                                const proofData = await proofRes.json();
                                console.log("[STEP 1.4] Received proofData response:", JSON.stringify(proofData).substring(0, 200) + "...");

                                if (proofData.status !== "success" || !proofData.proof) {
                                    console.error("[CRITICAL] Proof generation failed!", proofData);
                                    throw new Error(`ZK Proof failed for ${asset.symbol}: ${proofData.details || 'No data'}`);
                                }
                                console.log("[STEP 1.5] Encrypting final states for blockchain...");
                                const newSenderState = { 
                                    balance: "0", 
                                    salt: asset.salt || "0", 
                                    nonce: parseInt(asset.nonce || 0) + 1 
                                };
                                const encSender = await WalletService.encryptDataForAddress(JSON.stringify(newSenderState), cleanPoolKey);

                                const newPoolBalance = (BigInt(poolBalance) + BigInt(asset.raw_balance)).toString();
                                const newPoolState = { balance: newPoolBalance, salt: poolSalt, nonce: parseInt(poolNonce) + 1 };
                                const encReceiver = await WalletService.encryptDataForAddress(JSON.stringify(newPoolState), cleanPoolKey);

                                // --- SUBMIT TO BRIDGE ---
                                console.log("[STEP 1.6] Submitting trade to Bridge/Blockchain...");
                                const timestamp = Date.now();
                                const message = `liquidate:${asset.account_id}:${timestamp}`;
                                const signature = await wallet.signMessage(message);

                                const tradeRes = await fetch(`${process.env.EXPO_PUBLIC_GATEWAY_URL}/trade/`, {
                                    method: 'POST',
                                    headers: {
                                        'Authorization': `Bearer ${token}`,
                                        'Content-Type': 'application/json'
                                    },
                                    body: JSON.stringify({
                                        action: "liquidate",
                                        signed_message: message,
                                        signature: signature,
                                        wallet_address: wallet.address,
                                        data: {
                                            s_id: asset.account_id,
                                            r_id: asset.token_id,
                                            proof: proofData.proof,
                                            publicSignals: proofData.publicSignals,
                                            enc_sender: encSender,
                                            enc_receiver: encReceiver,
                                            enc_pool: encReceiver 
                                        }
                                    })
                                });

                                const tradeResult = await tradeRes.json();
                                if (!tradeRes.ok) {
                                    console.error("[CRITICAL] Bridge submission failed:", tradeResult);
                                    throw new Error(`Blockchain execution failed: ${tradeResult.message || 'Unknown'}`);
                                }
                                console.log(`[SUCCESS] ${asset.symbol} liquidated on-chain.`);
                            }

                            // --- IDENTITY WIPE ---
                            console.log("\n[STEP 2] Wiping identity from Gateway...");
                            setLiquidationStatus("WIPING NETWORK IDENTITY...");
                            const deleteResponse = await fetch(`${process.env.EXPO_PUBLIC_GATEWAY_URL}/delete-account/`, {
                                method: 'DELETE',
                                headers: { 'Authorization': `Bearer ${token}` }
                            });

                            if (!deleteResponse.ok) throw new Error("Failed to decommission account on the network.");

                            console.log("[STEP 3] Shredding local storage...");
                            setLiquidationStatus("SHREDDING PRIVATE KEYS...");
                            await AsyncStorage.clear();
                            await SecureStore.deleteItemAsync('jwt_token');
                            await SecureStore.deleteItemAsync('user_private_key'); 

                            console.log("[COMPLETED] Account fully purged.");
                            setIsLoggingOut(false);
                            navigation.reset({ index: 0, routes: [{ name: 'Login' }] });

                        } catch (e) {
                            console.error("\n[PROTOCOL-ERROR] 💥 CRASH DURING DECOMMISSION:", e.message);
                            Alert.alert("Decommission Error", e.message);
                            setIsLoggingOut(false);
                        }
                    }
                }
            ]
        );
    };

    return (
        <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
            <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
                <View style={styles.profileHeader}>
                    <TouchableOpacity onPress={() => setModalVisible(true)} style={styles.avatarWrapper}>
                        <View style={styles.avatarContainer}>
                            {selectedAvatar ? (
                                <Image source={{ uri: selectedAvatar.url }} style={{ width: 104, height: 104, borderRadius: 52 }} />
                            ) : (
                                <User color="#C8E62E" size={48} />
                            )}
                        </View>
                        {userData.isVerified && (
                            <View style={styles.shieldBadge}>
                                <Shield color="#0F1B2D" size={16} fill="#C8E62E" />
                            </View>
                        )}
                    </TouchableOpacity>
                    <Text style={styles.name}>{userData.name}</Text>

                    <View style={styles.memberBadge}>
                        <Calendar color="#C8E62E" size={16} />
                        <Text style={styles.memberText}>
                            Member since <Text style={styles.memberDate}>{userData.memberSince}</Text>
                        </Text>
                    </View>
                </View>

                <View style={styles.card}>
                    <Text style={styles.cardTitle}>SECURITY PROTOCOLS</Text>

                    <TouchableOpacity 
                        style={styles.securityItem} 
                        onPress={handlePressPublicKey}
                        activeOpacity={0.7}
                    >
                        <View style={styles.securityRow}>
                            <Octicons name="passkey-fill" color="#94A3B8" size={20} />
                            <View style={[styles.securityTextContainer, { flex: 1 }]}>
                                <Text style={styles.securityItemTitle}>PUBLIC KEY</Text>
                                <Text 
                                    style={styles.securityItemSub} 
                                    numberOfLines={showPublicKey ? 0 : 1} 
                                    ellipsizeMode="middle"
                                >
                                    {userData.publicKey || 'Initializing...'}
                                </Text>
                            </View>
                            {!showPublicKey && <ChevronRight size={16} color="rgba(148, 163, 184, 0.4)" />}
                        </View>
                    </TouchableOpacity>
                    
                    <TouchableOpacity onPress={handleRevealPrivateKey} style={{ padding: 4 }}>
                        <View style={[styles.securityItem, { flexDirection: 'column', alignItems: 'stretch' }]}>
                            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                                <View style={styles.securityRow}>
                                    <Octicons name="key" color="#94A3B8" size={20} />
                                    <View style={styles.securityTextContainer}>
                                        <Text style={styles.securityItemTitle}>PRIVATE KEY</Text>
                                        <Text style={styles.securityItemSub}>
                                            {showPrivateKey ? `Hiding in ${keyTimer}s` : 'Vault Secured'}
                                        </Text>
                                    </View>
                                </View>
                                
                                    {showPrivateKey ? <Eye color="#C8E62E" size={20} /> : <EyeOff color="#94A3B8" size={20} />}
                                
                            </View>
                            {showPrivateKey ? (
                                <View style={styles.revealedKeyContainer}>
                                    <Text style={styles.revealedKeyText}>{privateKey}</Text>
                                </View>
                            ) : (
                                <Text style={[
                                    styles.dots, 
                                    { alignSelf: 'flex-end', marginTop: -20 },
                                    { letterSpacing: 5 },
                                ]}>
                                    {Platform.OS === 'ios' ? "•••••••••" : ""}     
                                </Text>
                            )}
                        </View>
                    </TouchableOpacity>
                </View>

                <TouchableOpacity style={styles.actionButton} onPress={handleSendEmail} activeOpacity={0.7}>
                    <View style={styles.actionInner}>
                        <Mail color="#C8E62E" size={20} />
                        <Text style={styles.actionButtonText}>Support Request</Text>
                    </View>
                    <ChevronRight size={18} color="#8A95A7" />
                </TouchableOpacity>

                <View style={styles.dangerZone}>
                    <TouchableOpacity style={styles.logoutButton} onPress={handleLogout}>
                        <LogOut color="#EF4444" size={20} />
                        <Text style={styles.logoutButtonText}>TERMINATE SESSION</Text>
                    </TouchableOpacity>
                    
                    <TouchableOpacity style={styles.deleteButton} onPress={handleDeleteAccount} disabled={isLoggingOut}>
                        {isLoggingOut ? (
                            <ActivityIndicator size="small" color="#FF3B30" />
                        ) : (
                            <>
                                <AlertTriangle color="#FF0000" size={20} />
                                <Text style={styles.deleteButtonText}>REMOVE ACCOUNT</Text>
                            </>
                        )}
                    </TouchableOpacity>
                </View>
            </ScrollView>

            <Modal visible={isModalVisible} transparent animationType="fade">
                <Pressable style={styles.modalOverlay} onPress={() => setModalVisible(false)}>
                    <View style={styles.modalContent}>
                        <Text style={styles.modalTitle}>CHOOSE IDENTITY AVATAR</Text>
                        
                        {avatarsLoading ? (
                            <ActivityIndicator size="large" color="#C8E62E" style={{ marginVertical: 20 }} />
                        ) : (
                            <FlatList
                                data={avatars}
                                horizontal
                                showsHorizontalScrollIndicator={false}
                                keyExtractor={(item) => item.id}
                                renderItem={({ item }) => (
                                    <TouchableOpacity onPress={() => handleSelectAvatar(item)}>
                                        <Image source={{ uri: item.url }} style={styles.avatarOption} />
                                    </TouchableOpacity>
                                )}
                            />
                        )}

                        {selectedAvatar && (
                            <TouchableOpacity style={styles.removeAvatarButton} onPress={handleRemoveAvatar}>
                                <Text style={styles.removeAvatarText}>REMOVE AVATAR</Text>
                            </TouchableOpacity>
                        )}
                    </View>
                </Pressable>
            </Modal>

            <Modal visible={isLoggingOut} transparent animationType="fade">
                <View style={styles.modalOverlay}>
                    <Image source={require("../assets/rotating_ethereum_cycle.gif")} style={{ width: 140, height: 140 }} />
                    <Text style={{ 
                        color: '#C8E62E', 
                        fontSize: 15, 
                        fontWeight: 'bold', 
                        marginTop: 20, 
                        fontFamily: monoFont,
                        letterSpacing: 1,
                        textAlign: 'center'
                    }}>
                        {liquidationStatus}
                    </Text>
                    <Text style={{ 
                        color: '#8A95A7', 
                        fontSize: 11, 
                        marginTop: 12, 
                        fontFamily: monoFont,
                        textAlign: 'center',
                        paddingHorizontal: 40
                    }}>
                        Generating Zero-Knowledge proofs to securely burn assets and recycle state leaves. Please do not close the app.
                    </Text>
                </View>
            </Modal>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#0F1B2D',
    },
    content: {
        padding: 24,
    },
    profileHeader: {
        alignItems: 'center',
        paddingVertical: 22,
    },
    avatarWrapper: {
        position: 'relative',
    },
    avatarContainer: {
        width: 104,
        height: 104,
        borderRadius: 52,
        backgroundColor: '#1A2942',
        borderWidth: 4,
        borderColor: '#C8E62E',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
    },
    shieldBadge: {
        position: 'absolute',
        bottom: 0,
        right: 0,
        backgroundColor: '#C8E62E',
        padding: 6,
        borderRadius: 18,
        borderWidth: 4,
        borderColor: '#0F1B2D',
    },
    name: {
        fontSize: 20,
        fontWeight: 'bold',
        color: 'white',
        marginTop: 15,
        letterSpacing: 1.9,
    },
    memberBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(200, 230, 46, 0.05)',
        paddingHorizontal: 15,
        paddingVertical: 7,
        borderRadius: 22,
        marginTop: 15,
        borderWidth: 1,
        borderColor: 'rgba(200, 230, 46, 0.2)',
        gap: 7,
    },
    memberText: {
        color: '#8A95A7',
        fontSize: 12,
        fontFamily: monoFont,
    },
    memberDate: {
        color: '#C8E62E',
        fontWeight: 'bold',
    },
    card: {
        backgroundColor: 'rgba(26, 41, 66, 0.35)',
        padding: 20,
        borderRadius: 24,
        marginTop: 10,
        borderWidth: 1,
        borderColor: 'rgba(42, 59, 85, 0.35)',
    },
    cardTitle: {
        fontFamily: monoFont,
        fontSize: 12,
        fontWeight: '600',
        color: '#64748B',
        marginBottom: 12,
        letterSpacing: 1.1,
    },
    securityItem: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: 'rgba(15, 27, 45, 0.5)',
        padding: 16,
        borderRadius: 16,
        marginBottom: 12,
        borderWidth: 1,
        borderColor: 'rgba(42, 59, 85, 0.35)',
    },
    securityRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
    },
    securityTextContainer: {
        gap: 4,
    },
    securityItemTitle: {
        fontFamily: monoFont,
        color: '#FFFFFF',
        fontSize: 12,
        fontWeight: '600',
        letterSpacing: 1,
    },
    securityItemSub: {
        color: '#8A95A7',
        fontSize: 11,
        fontFamily: monoFont,
    },
    dots: {
        color: '#64748B',
        fontSize: 15,
        letterSpacing: 2,
    },
    revealedKeyContainer: {
        marginTop: 16,
        padding: 12,
        backgroundColor: 'rgba(0, 0, 0, 0.2)',
        borderRadius: 12,
        borderWidth: 1,
        borderColor: 'rgba(239, 68, 68, 0.3)',
    },
    revealedKeyText: {
        color: '#EF4444',
        fontFamily: monoFont,
        fontSize: 11,
        textAlign: 'center'
    },
    actionButton: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: 'rgba(26, 41, 66, 0.35)',
        padding: 18,
        borderRadius: 16,
        marginTop: 16,
        borderWidth: 1,
        borderColor: 'rgba(42, 59, 85, 0.35)',
    },
    actionInner: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
    },
    actionButtonText: {
        color: 'white',
        fontSize: 14,
        fontWeight: '600',
        letterSpacing: 1.1,
    },
    dangerZone: {
        marginTop: 32,
        marginBottom: 40,
        gap: 12,
    },
    logoutButton: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'rgba(239, 68, 68, 0.05)',
        padding: 16,
        borderRadius: 16,
        gap: 11,
        borderWidth: 1,
        borderColor: 'rgba(239, 68, 68, 0.2)',
    },
    logoutButtonText: {
        color: '#EF4444',
        fontSize: 13,
        fontWeight: 'bold',
        fontFamily: monoFont,
        letterSpacing: 1,
    },
    deleteButton: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'rgba(255, 0, 0, 0.1)',
        padding: 16,
        borderRadius: 16,
        gap: 11,
        borderWidth: 1,
        borderColor: 'rgba(255, 0, 0, 0.3)',
    },
    deleteButtonText: {
        color: '#FF3B30',
        fontSize: 13,
        fontWeight: 'bold',
        fontFamily: monoFont,
        letterSpacing: 1,
    },
    modalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(4, 10, 20, 0.95)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    modalContent: {
        backgroundColor: 'rgba(20, 33, 58, 0.82)',
        padding: 28,
        borderRadius: 28,
        width: '90%',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.07)',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 16 },
        shadowOpacity: 0.6,
        shadowRadius: 24,
        elevation: 24,
    },
    modalTitle: {
        color: '#FFFFFF',
        fontSize: 14,
        fontWeight: 'bold',
        marginBottom: 24,
        fontFamily: monoFont,
        letterSpacing: 1,
    },
    avatarOption: {
        width: 70,
        height: 70,
        borderRadius: 35,
        marginHorizontal: 10,
        backgroundColor: '#0F1B2D',
        borderWidth: 2,
        borderColor: '#C8E62E',
    },
    removeAvatarButton: {
        marginTop: 24,
        paddingVertical: 12,
        paddingHorizontal: 24,
        backgroundColor: 'rgba(239, 68, 68, 0.1)',
        borderRadius: 12,
        borderWidth: 1,
        borderColor: 'rgba(239, 68, 68, 0.5)',
    },
    removeAvatarText: {
        color: '#EF4444',
        fontWeight: 'bold',
        fontFamily: monoFont,
        fontSize: 12,
    }
});