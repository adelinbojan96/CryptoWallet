import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Bell, User } from 'lucide-react-native';
import {useNavigation} from "@react-navigation/native";

export function AccountHeader({ username }) {
    const displayName = username || "Sir Alex";
    const navigation = useNavigation();
    return (
        <View style={styles.container}>
                <View style={styles.userSection}>
                    <TouchableOpacity onPress={() => navigation.navigate('Profile')}>
                        <View style={styles.avatarContainer}>
                            <User color="#C8E62E" size={20} />
                        </View>
                    </TouchableOpacity>
                    <View>
                        <Text style={styles.welcomeText}>Welcome back</Text>
                        <Text style={styles.nameText}>{displayName}</Text>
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