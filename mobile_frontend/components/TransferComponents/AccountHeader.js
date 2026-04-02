//to do: use database and cloud sources to get the images and make the avatar options a separate component

import React, { useState, useEffect, useContext, useRef } from 'react';
import {
    View, TouchableOpacity, StyleSheet, Image, Platform,
    Animated, TextInput
} from 'react-native';
import { Camera, User, X, Search } from 'lucide-react-native';
import { useNavigation } from "@react-navigation/native";
import * as SecureStore from "expo-secure-store";
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AuthContext } from '../AccountDetails';

const AVATAR_OPTIONS = [
    { id: 'avatar1', source: require('../../assets/profile_icons/lion.png') },
    { id: 'avatar2', source: require('../../assets/profile_icons/bear.png') },
    { id: 'avatar3', source: require('../../assets/profile_icons/deer.png') },
    { id: 'avatar4', source: require('../../assets/profile_icons/boar.png') },
];

export function AccountHeader() {
    const navigation = useNavigation();
    const { user } = useContext(AuthContext);
    const [selectedAvatar, setSelectedAvatar] = useState(null);

    const [isSearchActive, setIsSearchActive] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const searchAnim = useRef(new Animated.Value(0)).current;
    const xOpacity = useRef(new Animated.Value(0)).current;
    const searchInputRef = useRef(null);

    useEffect(() => {
        const fetchAvatar = async () => {
            if (!user?.id) return;
            const cacheKey = `user_avatar_${user.id}`;
            try {
                const cachedId = await AsyncStorage.getItem(cacheKey);
                if (cachedId) setSelectedAvatar(AVATAR_OPTIONS.find(a => a.id === cachedId));

                const token = await SecureStore.getItemAsync('jwt_token');
                const response = await fetch(`${process.env.EXPO_PUBLIC_GATEWAY_URL}/metadata/`, {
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

    const handleCameraPress = () => {
        console.log("To implement: Open QR code camera...");
    };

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

    return (
        <View style={styles.container}>
            <View style={styles.leftSection}>
                <Animated.View
                    style={[styles.userSection, { opacity: avatarOpacity }]}
                    pointerEvents={isSearchActive ? 'none' : 'auto'}
                >
                    <TouchableOpacity onPress={() => navigation.navigate('Profile')}>
                        <View style={styles.avatarContainer}>
                            {selectedAvatar ? (
                                <Image
                                    source={selectedAvatar.source}
                                    style={{ width: 45, height: 45, borderRadius: 20 }}
                                />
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
                        placeholder="Search for contacts..."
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
                <TouchableOpacity
                    style={styles.cameraButton}
                    onPress={handleCameraPress}
                    activeOpacity={0.7}
                >
                    <Camera color="white" size={24} />
                </TouchableOpacity>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 20,
        paddingBottom: 20,
        marginHorizontal: -20,
    },
    leftSection: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        height: 45,
    },
    userSection: {
        position: 'absolute',
        left: 0,
        zIndex: 3,
    },
    avatarContainer: {
        width: 45,
        height: 45,
        borderRadius: 20,
        backgroundColor: '#1A2942',
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
        borderColor: '#2A3B55',
        overflow: 'hidden',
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
        justifyContent: 'flex-end',
    },
    cameraButton: {
        padding: 8,
        borderRadius: 12,
        backgroundColor: 'rgba(255, 255, 255, 0.05)',
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.1)',
    }
});