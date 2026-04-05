import React, { useState, useEffect, useContext, useRef } from 'react';
import { View, TouchableOpacity, StyleSheet, Image, Animated, TextInput } from 'react-native';
import { Info, User, X, Search } from 'lucide-react-native';
import { useNavigation } from "@react-navigation/native";
import * as SecureStore from "expo-secure-store";
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AuthContext } from '../AccountDetails';
import { useAvatars } from '../../assets/hooks/useAvatars';

// ─── Shared design tokens ────────────────────────────────────────────────────
const AVATAR_SIZE   = 45;
const AVATAR_RADIUS = AVATAR_SIZE / 2;
const GLASS_BG      = 'rgba(26, 41, 66, 0.35)';
const GLASS_BORDER  = 'rgba(42, 59, 85, 0.35)';
const ICON_BTN_BG   = 'rgba(255, 255, 255, 0.05)';
const ICON_BTN_BDR  = 'rgba(255, 255, 255, 0.10)';
// ─────────────────────────────────────────────────────────────────────────────

export function AccountHeader() {
    const navigation = useNavigation();
    const { user } = useContext(AuthContext);
    const { avatars } = useAvatars();
    const [selectedAvatar, setSelectedAvatar] = useState(null);

    const [isSearchActive, setIsSearchActive] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const searchAnim    = useRef(new Animated.Value(0)).current;
    const xOpacity      = useRef(new Animated.Value(0)).current;
    const searchInputRef = useRef(null);

    // Avatar fetch
    useEffect(() => {
        const fetchAvatar = async () => {
            if (!user?.id || avatars.length === 0) return;
            const cacheKey = `user_avatar_${user.id}`;
            try {
                const cachedId = await AsyncStorage.getItem(cacheKey);
                if (cachedId) setSelectedAvatar(avatars.find(a => a.id === cachedId));

                const token = await SecureStore.getItemAsync('jwt_token');
                const response = await fetch(`${process.env.EXPO_PUBLIC_GATEWAY_URL}/metadata/`, {
                    headers: { Authorization: `Bearer ${token}` },
                });
                if (response.ok) {
                    const data = await response.json();
                    if (data.avatar_id) {
                        const cloudAvatar = avatars.find(a => a.id === data.avatar_id);
                        setSelectedAvatar(cloudAvatar);
                        await AsyncStorage.setItem(cacheKey, data.avatar_id);
                    }
                }
            } catch (e) {}
        };
        fetchAvatar();
    }, [user?.id, avatars]);

    // ── Search animation (same spring pattern as all other screens) ───────────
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
            Animated.timing(xOpacity, { toValue: 1, duration: 200, useNativeDriver: true }),
        ]).start(() => searchInputRef.current?.focus());
    };

    const closeSearch = () => {
        searchInputRef.current?.blur();
        setSearchQuery('');
        Animated.sequence([
            Animated.timing(xOpacity, { toValue: 0, duration: 100, useNativeDriver: true }),
            Animated.spring(searchAnim, {
                toValue: 0,
                damping: 22,
                stiffness: 280,
                mass: 0.8,
                useNativeDriver: false,
            }),
        ]).start(() => setIsSearchActive(false));
    };

    const avatarOpacity = searchAnim.interpolate({
        inputRange: [0, 0.4],
        outputRange: [1, 0],
        extrapolate: 'clamp',
    });
    const searchLeftPos = searchAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [57, 0],
    });
    // ─────────────────────────────────────────────────────────────────────────

    return (
        <View style={styles.container}>
            {/* ── Left: Avatar + Search ── */}
            <View style={styles.leftSection}>
                <Animated.View
                    style={[styles.avatarWrapper, { opacity: avatarOpacity }]}
                    pointerEvents={isSearchActive ? 'none' : 'auto'}
                >
                    <TouchableOpacity onPress={() => navigation.navigate('Profile')} activeOpacity={0.8}>
                        <View style={styles.avatarContainer}>
                            {selectedAvatar ? (
                                <Image source={{ uri: selectedAvatar.url }} style={styles.avatarImage} />
                            ) : (
                                <User color="#C8E62E" size={20} />
                            )}
                        </View>
                    </TouchableOpacity>
                </Animated.View>

                <Animated.View style={[styles.searchBarContainer, { left: searchLeftPos }]}>
                    <Search color="#8A95A7" size={15} style={{ marginLeft: 12 }} />
                    <TextInput
                        ref={searchInputRef}
                        style={styles.searchInput}
                        value={searchQuery}
                        onChangeText={setSearchQuery}
                        onFocus={openSearch}
                        placeholder="Search assets owned..."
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

            {/* ── Right: Info ── */}
            <View style={styles.rightSection}>
                <TouchableOpacity
                    style={styles.iconButton}
                    onPress={() => console.log("Info pressed")}
                    activeOpacity={0.7}
                >
                    <Info color="white" size={20} />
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
        paddingTop: 70,
    },
    leftSection: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        height: AVATAR_SIZE,
    },
    avatarWrapper: {
        position: 'absolute',
        left: 0,
        zIndex: 3,
    },
    avatarContainer: {
        width: AVATAR_SIZE,
        height: AVATAR_SIZE,
        borderRadius: AVATAR_RADIUS,
        backgroundColor: GLASS_BG,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
        borderColor: GLASS_BORDER,
        overflow: 'hidden',
    },
    avatarImage: {
        width: AVATAR_SIZE,
        height: AVATAR_SIZE,
        borderRadius: AVATAR_RADIUS,
    },
    searchBarContainer: {
        position: 'absolute',
        right: 12,
        top: 0,
        bottom: 0,
        backgroundColor: GLASS_BG,
        borderRadius: AVATAR_RADIUS,
        borderWidth: 1,
        borderColor: GLASS_BORDER,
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
        gap: 6,
        marginLeft: 8,
    },
    iconButton: {
        padding: 10,
        borderRadius: 14,
        backgroundColor: ICON_BTN_BG,
        borderWidth: 1,
        borderColor: ICON_BTN_BDR,
    },
});