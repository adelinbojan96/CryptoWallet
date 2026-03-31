import React from 'react';
import { View, Text, StyleSheet, Image, Modal, Platform } from 'react-native';

export function GlobalLoadingModal({ visible, title = "Processing", subtitle = "Please wait..." }) {
    return (
        <Modal visible={visible} transparent={true} animationType="fade">
            <View style={styles.loadingContainer}>
                <Image
                    source={require('../assets/rotating_ethereum_cycle.gif')}
                    style={styles.loadingGif}
                />
                <Text style={styles.loadingText}>{title}</Text>
                <Text style={styles.subText}>{subtitle}</Text>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    loadingContainer: {
        flex: 1,
        backgroundColor: 'rgba(15, 27, 45, 0.95)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    loadingGif: {
        width: 150,
        height: 150
    },
    loadingText: {
        marginTop: 20,
        color: '#C8E62E',
        fontSize: 18,
        fontWeight: 'bold',
        fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace'
    },
    subText: {
        color: '#ece5e5',
        fontSize: 12,
        marginTop: 10,
        fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace'
    }
});