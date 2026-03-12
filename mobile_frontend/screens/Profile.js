import React, { useState, useContext, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Platform, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, Edit2, Shield, Calendar, Mail, User, TrendingUp, Users, Coins, LogOut } from 'lucide-react-native';
import { useNavigation } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AuthContext } from '../components/AccountDetails';

export default function ProfileScreen() {
    const navigation = useNavigation();
    const [isEditing, setIsEditing] = useState(false);

    const { user } = useContext(AuthContext);
    const [loading, setLoading] = useState(true);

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

            const cleanUsername = user.username.replace('@', '').trim();

            try {
                const response = await fetch(`http://100.126.72.9:8088/api/gateway/metadata/?username=${encodeURIComponent(cleanUsername)}`);

                if (response.ok) {
                    const data = await response.json();
                    setUserData({
                        name: data.username,
                        email: 'Email Encrypted',
                        memberSince: data.memberSince || 'March 2026',
                        isVerified: data.isVerified !== undefined ? data.isVerified : true,
                        walletAddress: data.wallet_address || ''
                    });
                } else if (response.status === 404) {
                    setUserData({
                        name: `@${cleanUsername}`,
                        email: 'Ghost Session',
                        memberSince: 'N/A',
                        isVerified: false,
                        walletAddress: user.wallet_address || ''
                    });
                } else {
                    console.error("Failed to fetch profile metadata, status: ", response.status);
                }
            } catch (error) {
                console.error("Fetch profile failed:", error);
            } finally {
                setLoading(false);
            }
        };

        fetchExtraData();
    }, [user]);
    const handleLogout = async () => {
        try {
            await AsyncStorage.clear();
            console.log("Memory cleared");
            navigation.reset({
                index: 0,
                routes: [{ name: 'Login' }],
            });
        } catch (e) {
            console.error("Logout error", e);
        }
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
                <Text style={styles.headerTitle}>       Profile</Text>
                <TouchableOpacity onPress={() => setIsEditing(!isEditing)} style={styles.editButton}>
                    <Edit2 color="#0F1B2D" size={16} />
                    <Text style={styles.editButtonText}>Edit</Text>
                </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={styles.content}>
                <View style={styles.profileHeader}>
                    <View style={styles.avatarWrapper}>
                        <View style={styles.avatarContainer}>
                            <User color="#C8E62E" size={48} />
                        </View>
                        {userData.isVerified && (
                            <View style={styles.shieldBadge}>
                                <Shield color="#0F1B2D" size={16} fill="#C8E62E" />
                            </View>
                        )}
                    </View>

                    <Text style={styles.name}>{userData.name}</Text>
                    <View style={styles.emailContainer}>
                        <Mail color="#94A3B8" size={16} />
                        <Text style={styles.email}>{userData.email}</Text>
                    </View>

                    <View style={styles.memberBadge}>
                        <Calendar color="#C8E62E" size={16} />
                        <Text style={styles.memberText}>
                            Member since <Text style={styles.memberDate}>{userData.memberSince}</Text>
                        </Text>
                    </View>
                </View>

                <View style={styles.statsContainer}>
                    <View style={styles.statCard}>
                        <View style={styles.statIconWrapper}>
                            <TrendingUp color="#C8E62E" size={20} />
                        </View>
                        <Text style={styles.statValue}>Hidden</Text>
                        <Text style={styles.statLabel}>ZK Trades</Text>
                    </View>
                    <View style={styles.statCard}>
                        <View style={styles.statIconWrapper}>
                            <Users color="#C8E62E" size={20} />
                        </View>
                        <Text style={styles.statValue}>Hidden</Text>
                        <Text style={styles.statLabel}>Contacts</Text>
                    </View>
                    <View style={styles.statCard}>
                        <View style={styles.statIconWrapper}>
                            <Coins color="#C8E62E" size={20} />
                        </View>
                        <Text style={styles.statValue}>Private</Text>
                        <Text style={styles.statLabel}>Top Coin</Text>
                    </View>
                </View>

                <View style={styles.card}>
                    <Text style={styles.cardTitle}>Security</Text>
                    <View style={styles.securityItem}>
                        <View style={styles.securityRow}>
                            <Shield color="#94A3B8" size={20} />
                            <View style={styles.securityTextContainer}>
                                <Text style={styles.securityItemTitle}>L1 Blockchain Status</Text>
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
                    <Text style={styles.actionButtonText}>Force Sync L1 Data</Text>
                    <ArrowLeft color="#94A3B8" size={20} style={{ transform: [{ rotate: '180deg' }] }} />
                </TouchableOpacity>

                <TouchableOpacity style={styles.logoutButton} onPress={handleLogout}>
                    <LogOut color="#EF4444" size={20} />
                    <Text style={styles.logoutButtonText}>Logout from this session and clear cache</Text>
                </TouchableOpacity>
            </ScrollView>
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
        fontFamily: 'monospace',
        fontSize: 21,
        fontWeight: '600',
        color: 'white',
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
        justifyContent: 'space-between',
        backgroundColor: '#1A2942',
        padding: 15,
        borderRadius: 15,
        marginTop: 19,
        borderWidth: 1,
        borderColor: 'rgba(42, 59, 85, 0.5)',
    },
    actionButtonText: {
        color: 'white',
        fontSize: 15,
        fontWeight: '500',
    },
    logoutButton: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'rgba(239, 68, 68, 0.1)',
        padding: 15,
        borderRadius: 15,
        marginTop: 11,
        gap: 11,
        borderWidth: 1,
        borderColor: 'rgba(239, 68, 68, 0.3)',
        marginBottom: 22,
    },
    logoutButtonText: {
        color: '#EF4444',
        fontSize: 15,
        fontWeight: 'bold',
    }
});