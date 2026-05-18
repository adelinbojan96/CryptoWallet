import React, { useState, useContext, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Platform,
  Modal, Image, FlatList, Pressable, Alert, Linking, ActivityIndicator,
  Animated, Dimensions   
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {useProfile} from '../assets/hooks/useProfile';
import {
    Shield,
    Calendar,
    Mail,
    User,
    LogOut,
    AlertTriangle,
    Eye,
    EyeOff,
    ChevronRight
} from 'lucide-react-native';
import { Octicons } from '@expo/vector-icons';

import { useNavigation } from '@react-navigation/native';
import { AuthContext } from '../components/AccountDetails';
import { useAvatars } from '../assets/hooks/useAvatars'; 

const monoFont = Platform.OS === 'ios' ? 'Courier' : 'monospace';


export default function ProfileScreen() {
    const navigation = useNavigation();
    const { user } = useContext(AuthContext);
    const { avatars, loading: avatarsLoading } = useAvatars();

    const {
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
    } = useProfile(user, avatars, navigation);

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