import React, { useState, useEffect, useContext, useRef } from 'react';
import {
    View, Text, TouchableOpacity, StyleSheet, Image, Modal,
    ScrollView, Platform, TouchableWithoutFeedback, PanResponder,
    Animated, Dimensions, TextInput
} from 'react-native';
import { Bell, User, Trash2, X, CheckCircle2, Search, QrCode } from 'lucide-react-native';
import { useNavigation } from "@react-navigation/native";
import * as SecureStore from "expo-secure-store";
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AuthContext } from '../AccountDetails';
import { ZkProverWebView } from '../ZKProverWebView';

const SCREEN_HEIGHT = Dimensions.get('window').height;
const SHEET_HEIGHT = SCREEN_HEIGHT * 0.75;
const DISMISS_THRESHOLD = SHEET_HEIGHT * 0.3;
const DISMISS_VELOCITY = 0.8;

const AVATAR_OPTIONS = [
    { id: 'avatar1', source: require('../../assets/profile_icons/lion.png') },
    { id: 'avatar2', source: require('../../assets/profile_icons/bear.png') },
    { id: 'avatar3', source: require('../../assets/profile_icons/deer.png') },
    { id: 'avatar4', source: require('../../assets/profile_icons/boar.png') },
];

export function AccountHeader({ notifications, hasUnread, clearNotifications, markAsRead, executeClaim }) {
    const navigation = useNavigation();
    const { user } = useContext(AuthContext);
    const [selectedAvatar, setSelectedAvatar] = useState(null);
    const [isListModalVisible, setIsListModalVisible] = useState(false);
    const [isConfirmModalVisible, setIsConfirmModalVisible] = useState(false);
    const [selectedTransfer, setSelectedTransfer] = useState(null);

    const [isSearchActive, setIsSearchActive] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const searchAnim = useRef(new Animated.Value(0)).current;
    const xOpacity = useRef(new Animated.Value(0)).current;
    const searchInputRef = useRef(null);

    const translateY = useRef(new Animated.Value(SHEET_HEIGHT)).current;
    const backdropOpacity = useRef(new Animated.Value(0)).current;

    const proverRef = useRef(null);

    const openSearch = () => {
        setIsSearchActive(true);
        Animated.parallel([
            Animated.spring(searchAnim, {
                toValue: 1,
                damping: 22,
                stiffness: 280,
                mass: 0.8,
                useNativeDriver: false,
            }),
            Animated.timing(xOpacity, {
                toValue: 1,
                duration: 200,
                useNativeDriver: true,
            })
        ]).start(() => {
            searchInputRef.current?.focus();
        });
    };

    const closeSearch = () => {
        searchInputRef.current?.blur();
        setSearchQuery('');

        Animated.sequence([
            Animated.timing(xOpacity, {
                toValue: 0,
                duration: 100,
                useNativeDriver: true,
            }),
            Animated.spring(searchAnim, {
                toValue: 0,
                damping: 22,
                stiffness: 280,
                mass: 0.8,
                useNativeDriver: false,
            })
        ]).start(() => {
            setIsSearchActive(false);
        });
    };

    const avatarOpacity = searchAnim.interpolate({
        inputRange: [0, 0.4],
        outputRange: [1, 0],
        extrapolate: 'clamp',
    });

    const searchLeftPosition = searchAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [57, 0],
    });

    const openSheet = () => {
        setIsListModalVisible(true);
        translateY.setValue(SHEET_HEIGHT);
        Animated.parallel([
            Animated.spring(translateY, {
                toValue: 0,
                damping: 20,
                stiffness: 200,
                mass: 0.8,
                useNativeDriver: true,
            }),
            Animated.timing(backdropOpacity, {
                toValue: 0.7,
                duration: 250,
                useNativeDriver: true,
            }),
        ]).start();
    };

    const closeSheet = (callback) => {
        Animated.parallel([
            Animated.timing(translateY, {
                toValue: SHEET_HEIGHT,
                duration: 280,
                useNativeDriver: true,
            }),
            Animated.timing(backdropOpacity, {
                toValue: 0,
                duration: 250,
                useNativeDriver: true,
            }),
        ]).start(() => {
            setIsListModalVisible(false);
            translateY.setValue(SHEET_HEIGHT);
            callback?.();
        });
    };

    const snapBack = () => {
        Animated.spring(translateY, {
            toValue: 0,
            damping: 18,
            stiffness: 250,
            useNativeDriver: true,
        }).start();
        Animated.timing(backdropOpacity, {
            toValue: 0.7,
            duration: 150,
            useNativeDriver: true,
        }).start();
    };

    const panResponder = useRef(
        PanResponder.create({
            onStartShouldSetPanResponder: () => true,
            onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 5,
            onPanResponderMove: (_, g) => {
                const clampedDy = Math.max(0, g.dy);
                translateY.setValue(clampedDy);
                const progress = 1 - clampedDy / SHEET_HEIGHT;
                backdropOpacity.setValue(0.7 * progress);
            },
            onPanResponderRelease: (_, g) => {
                const shouldDismiss =
                    g.dy > DISMISS_THRESHOLD ||
                    (g.dy > 20 && g.vy > DISMISS_VELOCITY);
                if (shouldDismiss) closeSheet();
                else snapBack();
            },
            onPanResponderTerminate: () => snapBack(),
        })
    ).current;

    useEffect(() => {
        const fetchAvatar = async () => {
            if (!user?.id) return;
            const cacheKey = `user_avatar_${user.id}`;
            try {
                const cachedId = await AsyncStorage.getItem(cacheKey);
                if (cachedId) setSelectedAvatar(AVATAR_OPTIONS.find(a => a.id === cachedId));

                const token = await SecureStore.getItemAsync('jwt_token');
                const response = await fetch(`http://100.126.72.9:8088/api/gateway/metadata/`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                });
                if (response.ok) {
                    const data = await response.json();
                    if (data.avatar_id) {
                        setSelectedAvatar(AVATAR_OPTIONS.find(a => a.id === data.avatar_id));
                        await AsyncStorage.setItem(cacheKey, data.avatar_id);
                    }
                }
            } catch (e) {}
        };
        fetchAvatar();
    }, [user?.id]);

    const handleOpenActivity = () => {
        openSheet();
        markAsRead();
    };

    const handleQrPress = () => {
        console.log("QR Code Pressed");
    };

    const handleNotifClick = (notif) => {
        if (notif.type === 'transfer_request') {
            setSelectedTransfer(notif);
            closeSheet(() => {
                setTimeout(() => setIsConfirmModalVisible(true),
                    Platform.OS === 'ios' ? 400 : 100);
            });
        }
    };

    const handleAccept = async () => {
        setIsConfirmModalVisible(false);
        if (!executeClaim) return;
        const result = await executeClaim(selectedTransfer, proverRef);
        if (result?.success) setSelectedTransfer(null);
    };

    return (
        <>
            <View style={styles.container}>
                <View style={styles.leftSection}>
                    <Animated.View
                        style={[styles.avatarWrapper, { opacity: avatarOpacity }]}
                        pointerEvents={isSearchActive ? 'none' : 'auto'}
                    >
                        <TouchableOpacity onPress={() => navigation.navigate('Profile')}>
                            <View style={styles.avatarContainer}>
                                {selectedAvatar ? (
                                    <Image source={selectedAvatar.source} style={{ width: 45, height: 45, borderRadius: 30 }} />
                                ) : (
                                    <User color="#C8E62E" size={20} />
                                )}
                            </View>
                        </TouchableOpacity>
                    </Animated.View>

                    <Animated.View style={[styles.searchBarContainer, { left: searchLeftPosition }]}>
                        <Search color="#8A95A7" size={15} style={{ marginLeft: 12 }} />
                        <TextInput
                            ref={searchInputRef}
                            style={styles.searchInput}
                            value={searchQuery}
                            onChangeText={setSearchQuery}
                            onFocus={openSearch}
                            placeholder="Search assets..."
                            placeholderTextColor="#6b7280"
                            autoCapitalize="none"
                            autoCorrect={false}
                        />
                        {isSearchActive && (
                            <Animated.View style={{ opacity: xOpacity }}>
                                <TouchableOpacity onPress={closeSearch} style={styles.closeSearchButton}>
                                    <X color="#B0BACA" size={18} />
                                </TouchableOpacity>
                            </Animated.View>
                        )}
                    </Animated.View>
                </View>

                <View style={styles.rightSection}>
                    <TouchableOpacity style={styles.iconButton} onPress={handleOpenActivity}>
                        <Bell color="white" size={24} />
                        {hasUnread && <View style={styles.notificationBadge} />}
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.iconButton} onPress={handleQrPress}>
                        <QrCode color="white" size={24} />
                    </TouchableOpacity>
                </View>
            </View>

            <Modal visible={isListModalVisible} transparent animationType="none">
                <TouchableWithoutFeedback onPress={() => closeSheet()}>
                    <Animated.View style={[styles.listModalOverlay, { opacity: backdropOpacity }]} />
                </TouchableWithoutFeedback>

                <Animated.View style={[styles.listModalContent, { transform: [{ translateY }] }]}>
                    <View {...panResponder.panHandlers} style={styles.dragHandleContainer}>
                        <View style={styles.dragHandle} />
                    </View>

                    <View style={styles.listModalHeader}>
                        <Text style={styles.listModalTitle}>Activity</Text>
                        <View style={styles.headerActions}>
                            <TouchableOpacity onPress={clearNotifications} style={styles.iconButton}>
                                <Trash2 color="#EF4444" size={20} />
                            </TouchableOpacity>
                            <TouchableOpacity onPress={() => closeSheet()} style={styles.iconButton}>
                                <X color="#8A95A7" size={24} />
                            </TouchableOpacity>
                        </View>
                    </View>

                    <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                        {notifications.length === 0 ? (
                            <Text style={styles.emptyText}>No recent activity.</Text>
                        ) : (
                            notifications.map(notif => (
                                <TouchableOpacity
                                    key={notif.id}
                                    activeOpacity={0.7}
                                    style={[styles.notificationCard, notif.type === 'claimed' && styles.claimedCard]}
                                    onPress={() => handleNotifClick(notif)}
                                    disabled={notif.type === 'claimed'}
                                >
                                    <View style={styles.cardHeader}>
                                        <Text style={[styles.cardTitle, notif.type === 'claimed' && { color: '#8A95A7' }]}>
                                            {notif.type === 'claimed' ? 'Successfully Claimed' : 'Incoming Transfer'}
                                        </Text>
                                        {notif.type === 'claimed'
                                            ? <CheckCircle2 color="#C8E62E" size={16} />
                                            : <Text style={styles.cardDate}>{notif.date}</Text>}
                                    </View>
                                    <Text style={styles.cardBody}>
                                        {notif.sender_address.slice(0, 6)}...{' '}
                                        {notif.type === 'claimed' ? 'received' : 'sent'}{' '}
                                        <Text style={styles.highlightText}>{notif.amount} {notif.symbol}</Text>
                                    </Text>
                                    {notif.type === 'transfer_request' && (
                                        <Text style={styles.cardInstruction}>Tap to unlock funds</Text>
                                    )}
                                </TouchableOpacity>
                            ))
                        )}
                    </ScrollView>
                </Animated.View>
            </Modal>

            <Modal visible={isConfirmModalVisible} transparent animationType="fade">
                <View style={styles.modalOverlay}>
                    <View style={styles.modalContent}>
                        <Text style={styles.modalTitle}>Incoming Transfer</Text>
                        <Text style={styles.modalText}>
                            Wallet{' '}
                            <Text style={styles.highlightText}>{selectedTransfer?.sender_address.slice(0, 6)}...</Text>
                            {' '}wants to send you{' '}
                            <Text style={styles.highlightText}>{selectedTransfer?.amount}</Text>
                            {' '}{selectedTransfer?.symbol}.{"\n\n"}Do you accept?
                        </Text>
                        <View style={styles.modalActions}>
                            <TouchableOpacity onPress={() => setIsConfirmModalVisible(false)} style={styles.noButton}>
                                <Text style={styles.noButtonText}>DECLINE</Text>
                            </TouchableOpacity>
                            <TouchableOpacity onPress={handleAccept} style={styles.yesButton}>
                                <Text style={styles.yesButtonText}>ACCEPT</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>

            <ZkProverWebView ref={proverRef} />
        </>
    );
}

const styles = StyleSheet.create({
    container: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 24,
        paddingVertical: 24,
    },
    leftSection: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        height: 45,
    },
    avatarWrapper: {
        position: 'absolute',
        left: 0,
        zIndex: 3,
    },
    avatarContainer: {
        width: 45,
        height: 45,
        borderRadius: 20,
        backgroundColor: 'rgba(26, 41, 66, 0.35)',
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
        overflow: 'hidden',
        borderColor: 'rgba(42, 59, 85, 0.35)',
    },
    searchBarContainer: {
        position: 'absolute',
        right: 12,
        top: 0,
        bottom: 0,
        backgroundColor: 'rgba(26, 41, 66, 0.35)',
        borderRadius: 22,
        borderWidth: 1,
        borderColor: 'rgba(42, 59, 85, 0.35)',
        flexDirection: 'row',
        alignItems: 'center',
        zIndex: 2,
    },
    searchInput: {
        flex: 1,
        color: 'white',
        fontSize: 14,
        paddingHorizontal: 8,
        height: '100%',
    },
    closeSearchButton: {
        padding: 8,
        marginRight: 4,
    },
    rightSection: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
    },
    iconButton: {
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
        ...StyleSheet.absoluteFillObject,
        backgroundColor: 'black',
    },
    listModalContent: {
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        backgroundColor: '#0F1B2D',
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
        height: SHEET_HEIGHT,
        paddingHorizontal: 24,
        paddingBottom: 24,
        borderTopWidth: 1,
        borderColor: '#2A3B55',
    },
    dragHandleContainer: {
        width: '100%',
        alignItems: 'center',
        paddingVertical: 12,
        marginBottom: 8,
    },
    dragHandle: {
        width: 50,
        height: 5,
        backgroundColor: '#2A3B55',
        borderRadius: 10,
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
        backgroundColor: 'rgba(0, 0, 0, 0.85)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    modalContent: {
        width: '85%',
        backgroundColor: '#0F1B2D',
        padding: 24,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: '#C8E62E',
        elevation: 20,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.5,
        shadowRadius: 10,
    },
    modalTitle: {
        fontSize: 18,
        fontWeight: 'bold',
        color: '#C8E62E',
        marginBottom: 15,
        fontFamily: Platform.OS === 'ios' ? 'Courier' : 'Farah',
        letterSpacing: 1,
        textAlign: 'center',
    },
    modalText: {
        color: '#ece5e5',
        fontSize: 14,
        lineHeight: 22,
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
        borderColor: '#d4ff00',
    },
    noButtonText: {
        color: '#d4ff00',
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
        backgroundColor: '#d4ff00',
    },
    yesButtonText: {
        color: '#0f1729',
        fontSize: 16,
        fontWeight: 'bold',
        fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    }
});