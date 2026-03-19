import React, { useState, useEffect, useContext } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Image } from 'react-native';
import { Bell, User } from 'lucide-react-native';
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

export function AccountHeader({ username }) {
    const navigation = useNavigation();
    const { user } = useContext(AuthContext);
    const [selectedAvatar, setSelectedAvatar] = useState(null);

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
                    headers: {
                        'Authorization': `Bearer ${token}`,
                        'Content-Type': 'application/json'
                    }
                });

                if (response.ok) {
                    const data = await response.json();
                    if (data.avatar_id) {
                        if (data.avatar_id !== cachedAvatarId) {
                            const newAvatar = AVATAR_OPTIONS.find(a => a.id === data.avatar_id);
                            if (newAvatar) {
                                setSelectedAvatar(newAvatar);
                                await AsyncStorage.setItem(cacheKey, data.avatar_id);
                            }
                        }
                    } else {
                        setSelectedAvatar(null);
                        await AsyncStorage.removeItem(cacheKey);
                    }
                }
            } catch (error) {
                console.log("Failed to load header avatar", error);
            }
        };

        const unsubscribe = navigation.addListener('focus', () => {
            fetchAvatar();
        });

        fetchAvatar();
        return unsubscribe;
    }, [user, navigation]);

    return (
        <View style={styles.container}>
            <View style={styles.userSection}>
                <TouchableOpacity onPress={() => navigation.navigate('Profile')}>
                    <View style={styles.avatarContainer}>
                        {selectedAvatar ? (
                            <Image
                                source={selectedAvatar.source}
                                style={{ width: 40, height: 40, borderRadius: 20 }}
                                resizeMode="cover"
                            />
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

            <TouchableOpacity style={styles.notificationButton}>
                <Bell color="white" size={24} />
                <View style={styles.notificationBadge} />
            </TouchableOpacity>
        </View>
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
});