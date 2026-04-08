import React, { useContext } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Share, Platform } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { X, Copy, Share2 } from 'lucide-react-native';
import { useNavigation } from '@react-navigation/native';
import * as ExpoClipboard from 'expo-clipboard';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AuthContext } from '../AccountDetails';

export default function QRCodeDisplay() {
    const navigation = useNavigation();
    const { user } = useContext(AuthContext);
    const walletAddress = user?.walletAddress || user?.wallet_address || '0x0000000000000000000000000000000000000000';

    const handleCopy = async () => {
        await ExpoClipboard.setStringAsync(walletAddress);
    };

    const handleShare = async () => {
        try {
            await Share.share({ message: walletAddress });
        } catch (error) {}
    };

    return (
        <SafeAreaView style={styles.container}>
            <View style={styles.header}>
                <TouchableOpacity style={styles.closeButton} onPress={() => navigation.goBack()}>
                    <X color="#FFF" size={24} />
                </TouchableOpacity>
                <Text style={styles.headerText}>Wallet QR</Text>
                <View style={{ width: 40 }} />
            </View>

            <View style={styles.content}>
                <View style={styles.qrCard}>
                    <View style={styles.qrWrapper}>
                        <QRCode
                            value={walletAddress}
                            size={220}
                            color="#0F1B2D"
                            backgroundColor="white"
                        />
                    </View>
                    
                    <Text style={styles.instructionText}>Scan this QR code to transfer funds securely</Text>
                    
                    <View style={styles.addressBox}>
                        <Text style={styles.addressText} numberOfLines={1} ellipsizeMode="middle">
                            {walletAddress}
                        </Text>
                    </View>

                    <View style={styles.actionsRow}>
                        <TouchableOpacity style={styles.actionBtn} onPress={handleCopy}>
                            <Copy color="#0F1B2D" size={18} />
                            <Text style={styles.actionText}>Copy</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.actionBtn} onPress={handleShare}>
                            <Share2 color="#0F1B2D" size={18} />
                            <Text style={styles.actionText}>Share</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </View>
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
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingHorizontal: 20,
        paddingTop: 40,
        paddingBottom: 20,
    },
    closeButton: {
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: 'rgba(26, 41, 66, 0.8)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    headerText: {
        color: 'white',
        fontSize: 18,
        fontWeight: 'bold',
        letterSpacing: 1.1,
    },
    content: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'flex-start',
        paddingHorizontal: 24,
        paddingTop: 20,
    },
    qrCard: {
        backgroundColor: '#1A2942',
        borderRadius: 24,
        padding: 30,
        alignItems: 'center',
        width: '100%',
        borderWidth: 1,
        borderColor: 'rgba(200, 230, 46, 0.3)',
    },
    qrWrapper: {
        padding: 16,
        backgroundColor: 'white',
        borderRadius: 16,
        marginBottom: 24,
    },
    instructionText: {
        color: '#8A95A7',
        fontSize: 14,
        textAlign: 'center',
        marginBottom: 24,
    },
    addressBox: {
        backgroundColor: 'rgba(15, 27, 45, 0.5)',
        paddingVertical: 12,
        paddingHorizontal: 16,
        borderRadius: 12,
        width: '100%',
        marginBottom: 24,
        borderWidth: 1,
        borderColor: 'rgba(42, 59, 85, 0.5)',
    },
    addressText: {
        color: '#C8E62E',
        fontSize: 13,
        textAlign: 'center',
        fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    },
    actionsRow: {
        flexDirection: 'row',
        gap: 16,
        width: '100%',
    },
    actionBtn: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#C8E62E',
        paddingVertical: 14,
        borderRadius: 12,
        gap: 8,
    },
    actionText: {
        color: '#0F1B2D',
        fontSize: 15,
        fontWeight: 'bold',
    }
});