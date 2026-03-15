import React, { useState, useContext, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Platform, ActivityIndicator, Modal, Image, FlatList, Pressable, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
    ArrowLeft,
    Shield,
    Calendar,
    Mail,
    User,
    LogOut,
    Wallet, AlertTriangle
} from 'lucide-react-native';
import { useNavigation } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AuthContext } from '../components/AccountDetails';
import * as SecureStore from "expo-secure-store";

const AVATAR_OPTIONS = [
    { id: 'avatar1', source: require('../assets/profile_icons/lion.png') },
    { id: 'avatar2', source: require('../assets/profile_icons/bear.png') },
    { id: 'avatar3', source: require('../assets/profile_icons/deer.png') },
    { id: 'avatar4', source: require('../assets/profile_icons/boar.png') },
];

export default function ProfileScreen() {
    const navigation = useNavigation();
    const { user } = useContext(AuthContext);
    const [loading, setLoading] = useState(true);
    const [isModalVisible, setModalVisible] = useState(false);
    const [selectedAvatar, setSelectedAvatar] = useState(null);

    const [userData, setUserData] = useState({
        name: '@loading...',
        email: '...',
        memberSince: '...',
        isVerified: false,
        walletAddress: ''
    });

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

                const response = await fetch(`http://100.126.72.9:8088/api/gateway/metadata/`, {
                    method: 'GET',
                    headers: {
                        'Authorization': `Bearer ${token}`,
                        'Content-Type': 'application/json'
                    }
                });

                if (response.ok) {
                    const data = await response.json();
                    setUserData({
                        name: data.username,
                        email: data.email || 'Email Encrypted',
                        memberSince: data.memberSince || 'March 2026',
                        isVerified: data.isVerified !== undefined ? data.isVerified : true,
                        walletAddress: data.wallet_address || ''
                    });
                    if (data.avatar_id) {
                        const savedAvatar = AVATAR_OPTIONS.find(a => a.id === data.avatar_id);
                        if (savedAvatar) setSelectedAvatar(savedAvatar);
                    }
                } else {
                    if(response.status === 401) {
                        setUserData({
                            name: `@${user.username.replace('@', '').trim()}`,
                            email: 'Session expired, Needs LogOut',
                            memberSince: 'N/A',
                            isVerified: false,
                            walletAddress: user.wallet_address || ''
                        });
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

    const handleLogout = async () => {
        try {
            await AsyncStorage.clear();
            navigation.reset({
                index: 0,
                routes: [{ name: 'Login' }],
            });
        } catch (e) {
        }
    };

    const handleDeleteAccount = () => {
        Alert.alert(
            "Delete Account",
            "Are you sure you want to permanently delete your account? This action cannot be undone.",
            [
                {
                    text: "Cancel",
                    style: "cancel"
                },
                {
                    text: "Delete",
                    style: "destructive",
                    onPress: async () => {
                        try {
                            await AsyncStorage.clear();
                            navigation.reset({
                                index: 0,
                                routes: [{ name: 'Login' }],
                            });
                        } catch (e) {
                        }
                    }
                }
            ]
        );
    };

    const updateAvatarOnServer = async (avatarId) => {
        try {
            const token = await SecureStore.getItemAsync('jwt_token');
            if (!token) return;

            await fetch(`http://100.126.72.9:8088/api/gateway/update-user/`, {
                method: 'PATCH',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ avatar_id: avatarId })
            });
        } catch (error) {
            console.error("Failed to update avatar", error);
        }
    };

    const handleSelectAvatar = (avatar) => {
        setSelectedAvatar(avatar);
        setModalVisible(false);
        updateAvatarOnServer(avatar.id);
    };

    const handleRemoveAvatar = () => {
        setSelectedAvatar(null);
        setModalVisible(false);
        updateAvatarOnServer("");
    };

    if (loading) {
        return (
            <SafeAreaView style={[styles.container, { justifyContent: 'center', alignItems: 'center' }]}>
                <ActivityIndicator size="large" color="#C8E62E" />
            </SafeAreaView>
        );
    }

    return (
        <SafeAreaView style={styles.container}>
            <View style={styles.header}>
                <TouchableOpacity onPress={() => navigation.goBack()} style={styles.iconButton}>
                    <ArrowLeft color="#CBD5E1" size={24} />
                </TouchableOpacity>
                <Text style={styles.headerTitle}>Account</Text>
            </View>

            <ScrollView contentContainerStyle={styles.content}>
                <View style={styles.profileHeader}>
                    <TouchableOpacity onPress={() => setModalVisible(true)} style={styles.avatarWrapper}>
                        <View style={styles.avatarContainer}>
                            {selectedAvatar ? (
                                <Image
                                    source={selectedAvatar.source}
                                    style={{ width: 104, height: 104, borderRadius: 52 }}
                                />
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
                    <Text style={styles.cardTitle}>Security</Text>
                    <View style={styles.securityItem}>
                        <View style={styles.securityRow}>
                            <Shield color="#94A3B8" size={20} />
                            <View style={styles.securityTextContainer}>
                                <Text style={styles.securityItemTitle}>Password </Text>
                                <View style={styles.securityLevelContainer}>
                                    <Text style={styles.securityItemSub}>Security level</Text>
                                    <View style={styles.securityBars}>
                                        <View style={[styles.securityBar, { backgroundColor: '#EF4444' }]} />
                                        <View style={[styles.securityBar, { backgroundColor: '#F59E0B' }]} />
                                        <View style={[styles.securityBar, { backgroundColor: '#10B981' }]} />
                                    </View>
                                </View>
                            </View>
                        </View>
                    </View>

                    <View style={styles.securityItem}>
                        <View style={styles.securityRow}>
                            <Shield color="#94A3B8" size={20} />
                            <View style={styles.securityTextContainer}>
                                <Text style={styles.securityItemTitle}>Private Key</Text>
                                <Text style={styles.securityItemSub}>Stored securely on device</Text>
                            </View>
                        </View>
                        <Text style={styles.dots}>••••••••••••</Text>
                    </View>
                </View>

                <TouchableOpacity style={styles.actionButton}>
                    <Wallet color="#94A3B8" size={20} style={{ transform: [{ rotate: '180deg' }] }} />
                    <Text style={styles.actionButtonText}>Wallet Settings</Text>
                </TouchableOpacity>

                <TouchableOpacity style={styles.actionButton}>
                    <Mail color="#94A3B8" size={20} style={{ transform: [{ rotate: '180deg' }] }} />
                    <Text style={styles.actionButtonText}>Send a message to us via e-mail</Text>
                </TouchableOpacity>

                <View style={styles.dangerZone}>
                    <TouchableOpacity style={styles.logoutButton} onPress={handleLogout}>
                        <LogOut color="#EF4444" size={20} />
                        <Text style={styles.logoutButtonText}>Logout From Session</Text>
                    </TouchableOpacity>

                    <TouchableOpacity style={styles.deleteButton} onPress={handleDeleteAccount}>
                        <AlertTriangle color="#FF0000" size={20} />
                        <Text style={styles.deleteButtonText}>Permanently Delete Account</Text>
                    </TouchableOpacity>
                </View>
            </ScrollView>

            <Modal
                visible={isModalVisible}
                transparent={true}
                animationType="fade"
                onRequestClose={() => setModalVisible(false)}
            >
                <Pressable style={styles.modalOverlay} onPress={() => setModalVisible(false)}>
                    <Pressable style={styles.modalContent} onPress={(e) => e.stopPropagation()}>
                        <Text style={styles.modalTitle}>Choose Avatar</Text>
                        <FlatList
                            data={AVATAR_OPTIONS}
                            horizontal
                            showsHorizontalScrollIndicator={false}
                            keyExtractor={(_, index) => index.toString()}
                            renderItem={({ item }) => (
                                <TouchableOpacity onPress={() => handleSelectAvatar(item)}>
                                    <Image source={item.source} style={styles.avatarOption} />
                                </TouchableOpacity>
                            )}
                        />
                        {selectedAvatar && (
                            <TouchableOpacity
                                style={styles.removeAvatarButton}
                                onPress={() => {handleRemoveAvatar()}}
                            >
                                <Text style={styles.removeAvatarText}>Remove Avatar</Text>
                            </TouchableOpacity>
                        )}
                    </Pressable>
                </Pressable>
            </Modal>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#0F1B2D',
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 15,
        paddingVertical: 15,
        borderBottomWidth: 1,
        borderBottomColor: '#1A2942',
    },
    iconButton: {
        padding: 7,
    },
    headerTitle: {
        position: 'absolute',
        left: 0,
        right: 0,
        textAlign: 'center',
        fontFamily: 'monospace',
        fontSize: 21,
        fontWeight: '600',
        color: 'white',
        zIndex: 0,
    },
    editButton: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#C8E62E',
        paddingHorizontal: 11,
        paddingVertical: 7,
        borderRadius: 7,
        gap: 6,
    },
    editButtonText: {
        color: '#0F1B2D',
        fontWeight: 'bold',
        fontSize: 13,
    },
    content: {
        padding: 15,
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
        fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
        fontSize: 22,
        fontWeight: 'bold',
        color: 'white',
        marginTop: 15,
    },
    emailContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 7,
        gap: 7,
    },
    email: {
        fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
        color: '#94A3B8',
        fontSize: 13,
    },
    memberBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(200, 230, 46, 0.1)',
        paddingHorizontal: 15,
        paddingVertical: 7,
        borderRadius: 22,
        marginTop: 15,
        borderWidth: 1,
        borderColor: 'rgba(200, 230, 46, 0.3)',
        gap: 7,
    },
    memberText: {
        color: '#CBD5E1',
        fontSize: 13,
    },
    memberDate: {
        color: '#C8E62E',
        fontWeight: 'bold',
    },
    statsContainer: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        marginTop: 7,
        gap: 11,
    },
    statCard: {
        flex: 1,
        backgroundColor: '#1A2942',
        padding: 15,
        borderRadius: 15,
        alignItems: 'center',
        borderWidth: 1,
        borderColor: 'rgba(42, 59, 85, 0.5)',
    },
    statIconWrapper: {
        width: 37,
        height: 37,
        borderRadius: 19,
        backgroundColor: 'rgba(200, 230, 46, 0.2)',
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 7,
    },
    statValue: {
        fontSize: 19,
        fontWeight: 'bold',
        color: 'white',
    },
    statLabel: {
        fontSize: 11,
        color: '#94A3B8',
        marginTop: 4,
    },
    card: {
        backgroundColor: '#1A2942',
        padding: 19,
        borderRadius: 15,
        marginTop: 19,
        borderWidth: 1,
        borderColor: 'rgba(42, 59, 85, 0.5)',
    },
    cardTitle: {
        fontFamily: 'monospace',
        fontSize: 15,
        fontWeight: '600',
        color: 'white',
        marginBottom: 7,
    },
    securityItem: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: '#0F1B2D',
        padding: 15,
        borderRadius: 11,
        marginTop: 11,
        borderWidth: 1,
        borderColor: 'rgba(42, 59, 85, 0.5)',
    },
    securityRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 11,
    },
    securityTextContainer: {
        gap: 4,
    },
    securityItemTitle: {
        fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
        color: 'white',
        fontSize: 13,
        fontWeight: '500',
    },
    securityLevelContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 7,
    },
    securityItemSub: {
        color: '#94A3B8',
        fontSize: 11,
    },
    securityBars: {
        flexDirection: 'row',
        gap: 4,
    },
    securityBar: {
        width: 15,
        height: 4,
        borderRadius: 2,
    },
    dots: {
        color: '#64748B',
        fontSize: 15,
        letterSpacing: 2,
    },
    actionButton: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'flex-start',
        backgroundColor: '#1A2942',
        padding: 15,
        borderRadius: 15,
        marginTop: 19,
        borderWidth: 1,
        borderColor: 'rgba(42, 59, 85, 0.5)',
        gap: 12,
    },
    actionButtonText: {
        color: 'white',
        fontSize: 15,
        fontWeight: '500',
    },
    dangerZone: {
        marginTop: 20,
        marginBottom: 30,
        gap: 12,
    },
    logoutButton: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'rgba(239, 68, 68, 0.08)',
        padding: 15,
        borderRadius: 15,
        gap: 11,
        borderWidth: 1,
        borderColor: 'rgba(239, 68, 68, 0.2)',
    },
    logoutButtonText: {
        color: '#EF4444',
        fontSize: 15,
        fontWeight: '600',
    },
    deleteButton: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'rgba(255, 0, 0, 0.15)',
        padding: 15,
        borderRadius: 15,
        gap: 11,
        borderWidth: 2,
        borderColor: 'rgba(255, 0, 0, 0.5)',
    },
    deleteButtonText: {
        color: '#FF3B30',
        fontSize: 16,
        letterSpacing: 0.5,
    },
    modalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(0, 0, 0, 0.6)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    modalContent: {
        backgroundColor: '#1A2942',
        padding: 24,
        borderRadius: 16,
        width: '85%',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: '#C8E62E',
    },
    modalTitle: {
        color: '#FFFFFF',
        fontSize: 18,
        fontWeight: '600',
        marginBottom: 20,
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
        marginTop: 20,
        paddingVertical: 10,
        paddingHorizontal: 20,
        backgroundColor: 'rgba(239, 68, 68, 0.1)',
        borderRadius: 8,
        borderWidth: 1,
        borderColor: 'rgba(239, 68, 68, 0.5)',
    },
    removeAvatarText: {
        color: '#EF4444',
        fontWeight: 'bold',
    }
});