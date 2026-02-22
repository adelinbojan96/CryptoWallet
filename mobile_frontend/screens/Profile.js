import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Image, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, User, Mail, Gift } from 'lucide-react-native';
import { useNavigation } from '@react-navigation/native';

export default function Profile() {
    const navigation = useNavigation();
    const [isPlaying, setIsPlaying] = useState(false);

    const toggleGif = () => {
        setIsPlaying(!isPlaying);
    };

    const staticImageSource = require('../assets/rotating_ethereum.gif');
    const gifImageSource = require('../assets/rotating_ethereum_cycle.gif');

    return (
        <View style={styles.container}>
            <SafeAreaView edges={['top']} style={styles.safeArea}>
                <View style={styles.header}>
                    <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
                        <ArrowLeft color="white" size={24} />
                    </TouchableOpacity>
                    <Text style={styles.headerTitle}>Profile</Text>
                    <View style={{ width: 24 }} />
                </View>

                <ScrollView contentContainerStyle={styles.content}>

                    <View style={styles.userInfoSection}>
                        <View style={styles.avatarContainer}>
                            <User color="#C8E62E" size={40} />
                        </View>
                        <Text style={styles.username}>Adelin</Text>
                        <Text style={styles.email}>adelin@example.com</Text>
                    </View>
                    <View style={styles.section}>
                        <Text style={styles.sectionTitle}>My Special Badge</Text>
                        <Text style={styles.sectionDescription}>Tap the icon to see it animate!</Text>

                        <TouchableOpacity onPress={toggleGif} style={styles.gifContainer}>

                            <Image
                                source={isPlaying ? gifImageSource : staticImageSource}
                                style={styles.gifImage}
                                resizeMode="contain"
                            />

                            {!isPlaying && (
                                <View style={styles.playIndicator}>
                                    <Gift color="white" size={24} />
                                </View>
                            )}
                        </TouchableOpacity>
                    </View>

                    <TouchableOpacity style={styles.menuItem}>
                        <View style={styles.menuIcon}>
                            <Mail color="#8A95A7" size={20} />
                        </View>
                        <Text style={styles.menuText}>Contact Support</Text>
                    </TouchableOpacity>

                </ScrollView>
            </SafeAreaView>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#0F1B2D',
    },
    safeArea: {
        flex: 1,
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 24,
        paddingVertical: 16,
        borderBottomWidth: 1,
        borderBottomColor: '#1A2942',
    },
    backButton: {
        padding: 4,
    },
    headerTitle: {
        fontSize: 18,
        fontWeight: '600',
        color: 'white',
    },
    content: {
        padding: 24,
    },
    userInfoSection: {
        alignItems: 'center',
        marginBottom: 32,
    },
    avatarContainer: {
        width: 80,
        height: 80,
        borderRadius: 40,
        backgroundColor: '#1A2942',
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 16,
        borderWidth: 2,
        borderColor: '#C8E62E',
    },
    username: {
        fontSize: 24,
        fontWeight: 'bold',
        color: 'white',
        marginBottom: 4,
    },
    email: {
        fontSize: 14,
        color: '#8A95A7',
    },
    section: {
        marginBottom: 24,
        backgroundColor: '#1A2942',
        borderRadius: 16,
        padding: 16,
        borderWidth: 1,
        borderColor: 'rgba(42, 59, 85, 0.5)',
    },
    sectionTitle: {
        fontSize: 16,
        fontWeight: '600',
        color: 'white',
        marginBottom: 4,
    },
    sectionDescription: {
        fontSize: 14,
        color: '#8A95A7',
        marginBottom: 16,
    },
    gifContainer: {
        alignItems: 'center',
        justifyContent: 'center',
        height: 200,
        backgroundColor: '#0F1B2D',
        borderRadius: 12,
        overflow: 'hidden',
        position: 'relative',
    },
    gifImage: {
        width: '100%',
        height: '100%',
    },
    playIndicator: {
        position: 'absolute',
        backgroundColor: 'rgba(0,0,0,0.5)',
        padding: 12,
        borderRadius: 50,
    },
    menuItem: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#1A2942',
        padding: 16,
        borderRadius: 16,
        marginBottom: 12,
        borderWidth: 1,
        borderColor: 'rgba(42, 59, 85, 0.5)',
    },
    menuIcon: {
        marginRight: 16,
    },
    menuText: {
        fontSize: 16,
        color: 'white',
    },
});