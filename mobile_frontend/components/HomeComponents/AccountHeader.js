import React, { useState, useEffect, useContext } from 'react';
import {
    View,
    Text,
    TouchableOpacity,
    StyleSheet,
    Image,
    Alert,
    Modal,
    ScrollView,
    Platform,
    DeviceEventEmitter
} from 'react-native';
import {Bell, User, Trash2, X, CheckCircle2} from 'lucide-react-native';
import { useNavigation } from "@react-navigation/native";
import * as SecureStore from "expo-secure-store";
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AuthContext } from '../AccountDetails';
import { WalletService } from '../WalletService';

const AVATAR_OPTIONS = [
    { id: 'avatar1', source: require('../../assets/profile_icons/lion.png') },
    { id: 'avatar2', source: require('../../assets/profile_icons/bear.png') },
    { id: 'avatar3', source: require('../../assets/profile_icons/deer.png') },
    { id: 'avatar4', source: require('../../assets/profile_icons/boar.png') },
];

export function AccountHeader({ username }) {
    const navigation = useNavigation();
    const { user } = useContext(AuthContext);
    const [selectedAvatar, setSelectedAvatar] = useState(null);

    const [notifications, setNotifications] = useState([]);
    const [hasUnreadNotifications, setHasUnreadNotifications] = useState(false);

    const [isListModalVisible, setIsListModalVisible] = useState(false);
    const [isConfirmModalVisible, setIsConfirmModalVisible] = useState(false);
    const [isProcessing, setIsProcessing] = useState(false);
    const [selectedTransfer, setSelectedTransfer] = useState(null);

    useEffect(() => {
        const fetchAvatar = async () => {
            if (!user || !user.username) return;
            const cacheKey = `user_avatar_${user.id}`;
            try {
                const cachedAvatarId = await AsyncStorage.getItem(cacheKey);
                if (cachedAvatarId) {
                    const cachedAvatar = AVATAR_OPTIONS.find(a => a.id === cachedAvatarId);
                    if (cachedAvatar) setSelectedAvatar(cachedAvatar);
                }
                const token = await SecureStore.getItemAsync('jwt_token');
                if (!token) return;
                const response = await fetch(`http://100.126.72.9:8088/api/gateway/metadata/`, {
                    method: 'GET',
                    headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' }
                });
                if (response.ok) {
                    const data = await response.json();
                    if (data.avatar_id && data.avatar_id !== cachedAvatarId) {
                        const newAvatar = AVATAR_OPTIONS.find(a => a.id === data.avatar_id);
                        if (newAvatar) {
                            setSelectedAvatar(newAvatar);
                            await AsyncStorage.setItem(cacheKey, data.avatar_id);
                        }
                    } else if (!data.avatar_id) {
                        setSelectedAvatar(null);
                        await AsyncStorage.removeItem(cacheKey);
                    }
                }
            } catch (error) {}
        };

        const loadNotifications = async () => {
            try {
                const saved = await AsyncStorage.getItem(`notifications_${user?.id}`);
                if (saved) {
                    const parsed = JSON.parse(saved);
                    setNotifications(parsed);
                    setHasUnreadNotifications(parsed.some(n => !n.read));
                }
            } catch (error) {}
        };

        const unsubscribe = navigation.addListener('focus', () => {
            fetchAvatar();
            loadNotifications();
        });
        fetchAvatar();
        loadNotifications();
        return unsubscribe;
    }, [user, navigation]);

    useEffect(() => {
        if (!user || !user.id) return;

        console.log(`Connecting WebSocket for user ID: ${user.id}`);
        const ws = new WebSocket(`ws://100.126.72.9:8010/ws/notifications/${user.id}`);

        ws.onopen = () => console.log("WebSocket Connected successfully!");
        ws.onerror = (e) => console.log("WebSocket Error:", e.message);

        ws.onmessage = async (event) => {
            console.log("RAW WS MESSAGE RECEIVED:", event.data);
            try {
                const data = JSON.parse(event.data);
                if (data.type === "PAYMENT_RECEIVED") {
                    console.log("Attempting to decrypt payload:", data.encrypted_payload);

                    const decryptedPayloadStr = await WalletService.decryptL1Data(data.encrypted_payload);
                    console.log("Decrypted payload string:", decryptedPayloadStr);

                    if (!decryptedPayloadStr) {
                        console.error("Decryption returned null! Wrong private key?");
                        return;
                    }

                    const payload = JSON.parse(decryptedPayloadStr);

                    const newNotif = {
                        id: Date.now().toString(),
                        type: 'transfer_request',
                        pending_id: data.pending_id,
                        amount: payload.amount,
                        symbol: payload.symbol,
                        sender_address: data.sender_address,
                        date: new Date().toLocaleString(),
                        read: false
                    };

                    setNotifications(prev => {
                        const updated = [newNotif, ...prev];
                        AsyncStorage.setItem(`notifications_${user.id}`, JSON.stringify(updated));
                        return updated;
                    });
                    setHasUnreadNotifications(true);
                }
            } catch (error) {
                console.error("Failed to process incoming notification error:", error);
            }
        };

        return () => ws.close();
    }, [user]);

    const openNotificationList = () => {
        setIsListModalVisible(true);
        setHasUnreadNotifications(false);
        const markedRead = notifications.map(n => ({ ...n, read: true }));
        setNotifications(markedRead);
        AsyncStorage.setItem(`notifications_${user?.id}`, JSON.stringify(markedRead));
    };

    const clearNotifications = async () => {
        setNotifications([]);
        await AsyncStorage.removeItem(`notifications_${user?.id}`);
    };

    const handleNotificationClick = (notif) => {
        if (notif.type === 'transfer_request') {
            setSelectedTransfer(notif);
            setIsConfirmModalVisible(true);
        }
    };

    const executeClaim = async () => {
        if (!selectedTransfer) return;
        setIsConfirmModalVisible(false);
        setIsProcessing(true);

        try {
            const token = await SecureStore.getItemAsync('jwt_token');
            const response = await fetch(`http://100.126.72.9:8088/api/gateway/trade/accept/`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({
                    pending_id: selectedTransfer.pending_id,
                    decrypted_amount: selectedTransfer.amount
                })
            });

            const result = await response.json();
            setIsProcessing(false);

            if (response.ok) {
                Alert.alert("Success", "Funds added to your Merkle Tree balance!");
                const updated = notifications.map(n =>
                    n.id === selectedTransfer.id ? { ...n, type: 'claimed', read: true } : n
                );
                setNotifications(updated);
                await AsyncStorage.setItem(`notifications_${user?.id}`, JSON.stringify(updated));
                DeviceEventEmitter.emit('REFRESH_BALANCES');

                setSelectedTransfer(null);
            } else {
                Alert.alert("Claim Failed", result.message);
            }
        } catch (e) {
            setIsProcessing(false);
            Alert.alert("Error", "Could not process claim.");
        }
    };
    return (
        <>
            <View style={styles.container}>
                <View style={styles.userSection}>
                    <TouchableOpacity onPress={() => navigation.navigate('Profile')}>
                        <View style={styles.avatarContainer}>
                            {selectedAvatar ? (
                                <Image source={selectedAvatar.source} style={{ width: 40, height: 40, borderRadius: 20 }} resizeMode="cover" />
                            ) : (
                                <User color="#C8E62E" size={20} />
                            )}
                        </View>
                    </TouchableOpacity>
                    <View>
                        <Text style={styles.welcomeText}>Personal</Text>
                        <Text style={styles.welcomeText}>Account</Text>
                    </View>
                </View>

                <TouchableOpacity style={styles.notificationButton} onPress={openNotificationList}>
                    <Bell color="white" size={24} />
                    {hasUnreadNotifications && <View style={styles.notificationBadge} />}
                </TouchableOpacity>
            </View>

            <Modal visible={isListModalVisible} transparent animationType="slide">
                <View style={styles.listModalOverlay}>
                    <View style={styles.listModalContent}>
                        <View style={styles.listModalHeader}>
                            <Text style={styles.listModalTitle}>Activity</Text>
                            <View style={styles.headerActions}>
                                <TouchableOpacity onPress={clearNotifications} style={styles.iconButton}>
                                    <Trash2 color="#EF4444" size={20} />
                                </TouchableOpacity>
                                <TouchableOpacity onPress={() => setIsListModalVisible(false)} style={styles.iconButton}>
                                    <X color="#8A95A7" size={24} />
                                </TouchableOpacity>
                            </View>
                        </View>

                        <ScrollView style={styles.notificationsScroll}>
                            {notifications.length === 0 ? (
                                <Text style={styles.emptyText}>No recent activity.</Text>
                            ) : (
                                notifications.map(notif => (
                                    <TouchableOpacity
                                        key={notif.id}
                                        style={[
                                            styles.notificationCard,
                                            notif.type === 'claimed' && styles.claimedCard
                                        ]}
                                        onPress={() => notif.type === 'transfer_request' && handleNotificationClick(notif)}
                                        disabled={notif.type === 'claimed'}
                                    >
                                        <View style={styles.cardHeader}>
                                            <Text style={[styles.cardTitle, notif.type === 'claimed' && {color: '#8A95A7'}]}>
                                                {notif.type === 'claimed' ? 'Successfully Claimed' : 'Incoming Transfer'}
                                            </Text>
                                            {notif.type === 'claimed' ? (
                                                <CheckCircle2 color="#C8E62E" size={16} />
                                            ) : (
                                                <Text style={styles.cardDate}>{notif.date}</Text>
                                            )}
                                        </View>
                                        <Text style={styles.cardBody}>
                                            {notif.sender_address.slice(0, 6)}... {notif.type === 'claimed' ? 'received' : 'sent'} <Text style={styles.highlightText}>{notif.amount} {notif.symbol}</Text>
                                        </Text>
                                        {notif.type === 'transfer_request' && <Text style={styles.cardInstruction}>Tap to unlock funds</Text>}
                                    </TouchableOpacity>
                                ))
                            )}
                        </ScrollView>
                    </View>
                </View>
            </Modal>

            <Modal visible={isConfirmModalVisible} transparent animationType="fade">
                <View style={styles.modalOverlay}>
                    <View style={styles.modalContent}>
                        <Text style={styles.modalText}>
                            Wallet <Text style={styles.highlightText}>{selectedTransfer?.sender_address.slice(0, 6)}...</Text> wants to send you <Text style={styles.highlightText}>{selectedTransfer?.amount}</Text> {selectedTransfer?.symbol}.
                            {"\n\n"}Do you accept this transfer?
                        </Text>

                        <View style={styles.modalActions}>
                            <TouchableOpacity
                                onPress={() => {
                                    setIsConfirmModalVisible(false);
                                    setSelectedTransfer(null);
                                }}
                                style={styles.noButton}
                            >
                                <Text style={styles.noButtonText}>DECLINE</Text>
                            </TouchableOpacity>

                            <TouchableOpacity
                                onPress={executeClaim}
                                style={styles.yesButton}
                            >
                                <Text style={styles.yesButtonText}>ACCEPT</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>

            {isProcessing && (
                <View style={styles.loadingContainer}>
                    <Image source={require("../../assets/rotating_ethereum_cycle.gif")} style={styles.loadingGif} />
                    <Text style={styles.loadingText}>Generating ZK-Proof</Text>
                    <Text style={styles.subText}>Claiming your funds securely...</Text>
                </View>
            )}
        </>
    );
}

const styles = StyleSheet.create({
    container: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 24,
        paddingVertical: 24,
    },
    userSection: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
    },
    avatarContainer: {
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: '#1A2942',
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
        borderColor: '#2A3B55',
        overflow: 'hidden',
    },
    welcomeText: {
        color: '#8A95A7',
        fontSize: 12,
    },
    nameText: {
        color: 'white',
        fontWeight: '500',
        fontSize: 16,
    },
    claimedCard: {
        borderColor: '#2A3B55',
        opacity: 0.7,
        borderStyle: 'dashed',
    },
    notificationButton: {
        position: 'relative',
        padding: 8,
        borderRadius: 999,
    },
    notificationBadge: {
        position: 'absolute',
        top: 8,
        right: 8,
        width: 8,
        height: 8,
        backgroundColor: '#EF4444',
        borderRadius: 4,
        borderWidth: 2,
        borderColor: '#0F1B2D',
    },
    listModalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(0, 0, 0, 0.7)',
        justifyContent: 'flex-end',
    },
    listModalContent: {
        backgroundColor: '#0F1B2D',
        borderTopLeftRadius: 20,
        borderTopRightRadius: 20,
        height: '75%',
        padding: 24,
        borderTopWidth: 1,
        borderColor: '#2A3B55',
    },
    listModalHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 20,
    },
    listModalTitle: {
        color: 'white',
        fontSize: 20,
        fontWeight: 'bold',
    },
    headerActions: {
        flexDirection: 'row',
        gap: 16,
    },
    iconButton: {
        padding: 4,
    },
    notificationsScroll: {
        flex: 1,
    },
    emptyText: {
        color: '#8A95A7',
        textAlign: 'center',
        marginTop: 40,
        fontSize: 14,
    },
    notificationCard: {
        backgroundColor: '#1A2942',
        padding: 16,
        borderRadius: 12,
        marginBottom: 12,
        borderWidth: 1,
        borderColor: 'rgba(200, 230, 46, 0.3)',
    },
    cardHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        marginBottom: 8,
    },
    cardTitle: {
        color: '#C8E62E',
        fontWeight: 'bold',
        fontSize: 14,
    },
    cardDate: {
        color: '#8A95A7',
        fontSize: 12,
    },
    cardBody: {
        color: 'white',
        fontSize: 14,
        marginBottom: 8,
    },
    highlightText: {
        color: '#C8E62E',
        fontWeight: 'bold',
    },
    cardInstruction: {
        color: '#8A95A7',
        fontSize: 12,
        fontStyle: 'italic',
    },
    modalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(0, 0, 0, 0.8)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    modalContent: {
        width: '85%',
        backgroundColor: '#1A2942',
        padding: 24,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: '#C8E62E',
    },
    modalText: {
        color: '#ffffff',
        fontSize: 16,
        lineHeight: 24,
        fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
        textAlign: 'center',
        marginBottom: 30,
    },
    modalActions: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        gap: 15,
    },
    noButton: {
        flex: 1,
        paddingVertical: 14,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'transparent',
        borderWidth: 1,
        borderColor: '#C8E62E',
    },
    noButtonText: {
        color: '#C8E62E',
        fontSize: 16,
        fontWeight: 'bold',
        fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    },
    yesButton: {
        flex: 1,
        paddingVertical: 14,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#C8E62E',
    },
    yesButtonText: {
        color: '#0F1B2D',
        fontSize: 16,
        fontWeight: 'bold',
        fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    },
    loadingContainer: {
        position: 'absolute',
        top: 0, left: 0, right: 0, bottom: 0,
        backgroundColor: 'rgba(15, 27, 45, 0.95)',
        justifyContent: 'center',
        alignItems: 'center',
        zIndex: 999
    },
    loadingGif: {
        width: 150,
        height: 150
    },
    loadingText: {
        marginTop: 20,
        color: '#C8E62E',
        fontSize: 18,
        fontWeight: 'bold',
        fontFamily: 'monospace'
    },
    subText: {
        color: '#ece5e5',
        fontSize: 12,
        marginTop: 10,
        fontFamily: 'monospace'
    }
});