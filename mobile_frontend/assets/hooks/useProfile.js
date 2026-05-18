import { useState, useEffect, useRef } from 'react';
import { Alert, Linking } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from "expo-secure-store";
import { WalletService } from '../../components/WalletService'; 
import { ethers } from 'ethers';
import * as Clipboard from 'expo-clipboard';

export const useProfile = (user, avatars, navigation) => {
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
                            
                            // 🚨 REPARAT 1: Citim Harta Brută L1, ca să prindem inclusiv sloturile cu 0 bani.
                            const rawSmartCache = await AsyncStorage.getItem('@smart_hash_map');
                            if (!rawSmartCache) throw new Error("No secure vault data found.");
                            
                            const smartCache = JSON.parse(rawSmartCache);
                            const assetsToLiquidate = [];

                            for (const accId in smartCache) {
                                const slot = smartCache[accId];
                                if (slot.decrypted_data && slot.decrypted_data !== "NOT_MINE") {
                                    assetsToLiquidate.push({
                                        account_id: parseInt(accId),
                                        token_id: parseInt(slot.decrypted_data.token_id || 0),
                                        raw_balance: slot.decrypted_data.balance || "0",
                                        salt: slot.decrypted_data.salt || "0",
                                        nonce: slot.decrypted_data.nonce || 0,
                                        symbol: `TOKEN-${slot.decrypted_data.token_id}`
                                    });
                                }
                            }
                            
                            console.log(`[DELETE-PROTOCOL] Found ${assetsToLiquidate.length} leaves to transfer to Pool.`);

                            for (let i = 0; i < assetsToLiquidate.length; i++) {
                                const asset = assetsToLiquidate[i];
                                console.log(`\n[STEP 1] Transferring ownership of slot ${asset.account_id}...`);
                                setLiquidationStatus(`RECYCLING LEAF ${asset.account_id}...`);
                                
                                const poolRes = await fetch(`${process.env.EXPO_PUBLIC_GATEWAY_URL}/pool-status/?token_id=${asset.token_id}`, {
                                    headers: { 'Authorization': `Bearer ${token}` }
                                });
                                const poolData = await poolRes.json();
                                
                                let poolBalance = "0";
                                let poolSalt = "0";
                                let poolNonce = "0";

                                if (poolData.status === "success" && poolData.encrypted_state) {
                                    const decPool = await WalletService.decryptPoolState(poolData.encrypted_state);
                                    if (decPool) {
                                        poolBalance = decPool.balance || "0";
                                        poolSalt = decPool.salt || "0";
                                        poolNonce = (decPool.nonce || 0).toString();
                                    }
                                }

                                const enclaveSecrets = {
                                    tokenId: asset.token_id.toString(),
                                    amount: asset.raw_balance, // transferăm toți banii (chiar dacă sunt 0)
                                    fee: "0", 
                                    senderBalance: asset.raw_balance,
                                    senderSalt: asset.salt || "0",
                                    senderNonce: (asset.nonce || 0).toString(),
                                    receiverBalance: poolBalance,    
                                    receiverSalt: poolSalt,          
                                    receiverNonce: poolNonce         
                                };

                                const encryptedPayload = await WalletService.encryptDataForAddress(
                                    JSON.stringify(enclaveSecrets),
                                    cleanEnclaveKey 
                                );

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

                                if (proofData.status !== "success" || !proofData.proof) {
                                    throw new Error(`ZK Proof failed for slot ${asset.account_id}: ${proofData.details || 'Unknown'}`);
                                }

                                // 🚨 REPARAT 2: Acum adăugăm token_id pentru a respecta standardul din reset_system.py
                                const newSenderState = { 
                                    token_id: asset.token_id,
                                    balance: "0", 
                                    salt: asset.salt || "0", 
                                    nonce: parseInt(asset.nonce || 0) + 1 
                                };
                                const encSender = await WalletService.encryptDataForAddress(JSON.stringify(newSenderState), cleanPoolKey);

                                const newPoolBalance = (BigInt(poolBalance) + BigInt(asset.raw_balance)).toString();
                                const newPoolState = { 
                                    token_id: asset.token_id,
                                    balance: newPoolBalance, 
                                    salt: poolSalt, 
                                    nonce: parseInt(poolNonce) + 1 
                                };
                                const encReceiver = await WalletService.encryptDataForAddress(JSON.stringify(newPoolState), cleanPoolKey);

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

                                if (!tradeRes.ok) {
                                    const tradeResult = await tradeRes.json();
                                    throw new Error(`Blockchain execution failed: ${tradeResult.message || 'Unknown'}`);
                                }
                            }

                            setLiquidationStatus("WIPING NETWORK IDENTITY...");
                            const deleteResponse = await fetch(`${process.env.EXPO_PUBLIC_GATEWAY_URL}/delete-account/`, {
                                method: 'DELETE',
                                headers: { 'Authorization': `Bearer ${token}` }
                            });

                            if (!deleteResponse.ok) throw new Error("Failed to decommission account on the network.");

                            await AsyncStorage.clear();
                            await SecureStore.deleteItemAsync('jwt_token');
                            await SecureStore.deleteItemAsync('user_private_key'); 

                            setIsLoggingOut(false);
                            navigation.reset({ index: 0, routes: [{ name: 'Login' }] });

                        } catch (e) {
                            Alert.alert("Decommission Error", e.message);
                            setIsLoggingOut(false);
                        }
                    }
                }
            ]
        );
    };

    return {
        loading,
        isLoggingOut,
        liquidationStatus,
        isModalVisible,
        setModalVisible, 
        selectedAvatar,
        privateKey,
        showPrivateKey,
        showPublicKey,
        setShowPublicKey,
        keyTimer,
        userData,
        handlePressPublicKey,
        handleRevealPrivateKey,
        handleSendEmail,
        handleLogout,
        handleSelectAvatar,
        handleRemoveAvatar,
        handleDeleteAccount
    };
};