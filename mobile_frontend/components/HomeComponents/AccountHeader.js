import React, { useState, useEffect, useContext, useRef } from 'react';
import {
    View, TouchableOpacity, StyleSheet, Image,
    Animated, TextInput, DeviceEventEmitter, Platform
} from 'react-native';
import { Bell, User, X, Search, QrCode } from 'lucide-react-native';
import { useNavigation } from "@react-navigation/native";
import * as SecureStore from "expo-secure-store";
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AuthContext } from '../AccountDetails';
import { useAvatars } from '../../assets/hooks/useAvatars';

import { ActivityBottomSheet } from './HeaderFiles/ActivityBottomSheet';
import { TransferConfirmModal } from './HeaderFiles/TransferConfirmModal';
import { ContactConfirmModal } from './HeaderFiles/ContactConfirmModal';

export function AccountHeader({ 
    notifications, 
    hasUnread, 
    clearNotifications, 
    markAsRead, 
    executeClaim, 
    onSearchChange, 
    onSearchFocusChange, 
    isDropdownOpen 
}) {
    const navigation = useNavigation();
    const { user } = useContext(AuthContext);
    const { avatars } = useAvatars();
    
    const [selectedAvatar, setSelectedAvatar] = useState(null);
    const [isListModalVisible, setIsListModalVisible] = useState(false);
    
    // Transfer Modal State
    const [isConfirmModalVisible, setIsConfirmModalVisible] = useState(false);
    const [selectedTransfer, setSelectedTransfer] = useState(null);

    // Contact Request Modal State
    const [isContactModalVisible, setIsContactModalVisible] = useState(false);
    const [selectedContactRequest, setSelectedContactRequest] = useState(null);

    const [isSearchActive, setIsSearchActive] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const searchAnim = useRef(new Animated.Value(0)).current;
    const xOpacity = useRef(new Animated.Value(0)).current;
    const searchInputRef = useRef(null);

    const handleTextChange = (text) => {
        setSearchQuery(text);
        if (onSearchChange) onSearchChange(text);
    };

    const openSearch = () => {
        setIsSearchActive(true);
        if (onSearchFocusChange) onSearchFocusChange(true);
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
        if (onSearchChange) onSearchChange('');
        if (onSearchFocusChange) onSearchFocusChange(false);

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

    useEffect(() => {
        const sub = DeviceEventEmitter.addListener('CLOSE_SEARCH', closeSearch);
        return () => sub.remove();
    }, []);

    useEffect(() => {
        const fetchAvatar = async () => {
            if (!user?.id || avatars.length === 0) return;
            const cacheKey = `user_avatar_${user.id}`;
            try {
                const cachedId = await AsyncStorage.getItem(cacheKey);
                if (cachedId) setSelectedAvatar(avatars.find(a => a.id === cachedId));

                const token = await SecureStore.getItemAsync('jwt_token');
                const response = await fetch(`${process.env.EXPO_PUBLIC_GATEWAY_URL}/metadata/`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                });
                if (response.ok) {
                    const data = await response.json();
                    if (data.avatar_id) {
                        setSelectedAvatar(avatars.find(a => a.id === data.avatar_id));
                        await AsyncStorage.setItem(cacheKey, data.avatar_id);
                    }
                }
            } catch (e) {}
        };
        fetchAvatar();
    }, [user?.id, avatars]);

    const handleNotifClick = (notif) => {
        if (notif.type === 'transfer_request') {
            setSelectedTransfer(notif);
            setIsListModalVisible(false);
            setTimeout(() => setIsConfirmModalVisible(true), Platform.OS === 'ios' ? 400 : 100);
        } else if (notif.type === 'CONTACT_REQUEST') {
            setSelectedContactRequest(notif);
            setIsListModalVisible(false);
            setTimeout(() => setIsContactModalVisible(true), Platform.OS === 'ios' ? 400 : 100);
        }
    };

    const handleAcceptTransfer = async () => {
        setIsConfirmModalVisible(false);
        if (!executeClaim) return;
        const result = await executeClaim(selectedTransfer);
        if (result?.success) setSelectedTransfer(null);
    };

    const handleAcceptContact = async () => {
        setIsContactModalVisible(false);
        try {
            const token = await SecureStore.getItemAsync('jwt_token');
            const response = await fetch(`${process.env.EXPO_PUBLIC_GATEWAY_URL}/contacts/accept/`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ requester_id: selectedContactRequest.requester_id })
            });

            if (response.ok) {
                // Update local notification state to reflect it was accepted
                DeviceEventEmitter.emit('CONTACT_ACCEPTED', selectedContactRequest.id);
            }
        } catch (e) {
            console.error('Failed to accept contact:', e);
        }
    };

    return (
        <>
            <View style={styles.container}>
                <View style={styles.leftSection}>
                    <Animated.View
                        style={[
                            styles.avatarWrapper, 
                            { opacity: searchAnim.interpolate({ inputRange: [0, 0.4], outputRange: [1, 0] }) }
                        ]}
                        pointerEvents={isSearchActive ? 'none' : 'auto'}
                    >
                        <TouchableOpacity onPress={() => navigation.navigate('Profile')}>
                            <View style={styles.avatarContainer}>
                                {selectedAvatar ? (
                                    <Image source={{ uri: selectedAvatar.url }} style={{ width: 45, height: 45, borderRadius: 30 }} />
                                ) : (
                                    <User color="#C8E62E" size={20} />
                                )}
                            </View>
                        </TouchableOpacity>
                    </Animated.View>

                    <Animated.View style={[
                        styles.searchBarContainer, 
                        { left: searchAnim.interpolate({ inputRange: [0, 1], outputRange: [57, 0] }) },
                        isDropdownOpen && styles.searchBarDropdownOpen
                    ]}>
                        <Search color="#8A95A7" size={Platform.select({ ios: 15, android: 10 })} style={{ marginLeft: 12 }} />
                        <TextInput
                            ref={searchInputRef}
                            style={styles.searchInput}
                            value={searchQuery}
                            onChangeText={handleTextChange}
                            onFocus={openSearch}
                            placeholder={Platform.select({ ios: "Search assets...", android: "Search" })}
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
                    <TouchableOpacity style={styles.iconButton} onPress={() => { setIsListModalVisible(true); markAsRead(); }}>
                        <Bell color="white" size={24} />
                        {hasUnread && <View style={styles.notificationBadge} />}
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.iconButton} onPress={() => navigation.navigate('QRCodeDisplay')}>
                        <QrCode color="white" size={24} />
                    </TouchableOpacity>
                </View>
            </View>

            <ActivityBottomSheet 
                isVisible={isListModalVisible} 
                onClose={() => setIsListModalVisible(false)} 
                notifications={notifications}
                clearNotifications={clearNotifications}
                onNotifClick={handleNotifClick}
            />

            <TransferConfirmModal 
                isVisible={isConfirmModalVisible}
                onClose={() => setIsConfirmModalVisible(false)}
                onAccept={handleAcceptTransfer}
                transferData={selectedTransfer}
            />

            <ContactConfirmModal 
                isVisible={isContactModalVisible}
                onClose={() => setIsContactModalVisible(false)}
                onAccept={handleAcceptContact}
                contactData={selectedContactRequest}
            />
        </>
    );
}

const styles = StyleSheet.create({
    container: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 24,
        paddingTop: 10,
        paddingBottom: 10, 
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
        borderRadius: 22.5,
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
        borderRadius: 22.5,
        borderWidth: 1,
        borderColor: 'rgba(42, 59, 85, 0.35)',
        flexDirection: 'row',
        alignItems: 'center',
        zIndex: 2,
    },
    searchBarDropdownOpen: {
        borderBottomLeftRadius: 0,
        borderBottomRightRadius: 0,
        borderBottomWidth: 0,
        borderBottomColor: 'transparent',
        backgroundColor: 'rgba(18, 30, 52, 0.95)',
        borderColor: 'rgba(42, 59, 85, 0.9)', 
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
        zIndex: 3,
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
});