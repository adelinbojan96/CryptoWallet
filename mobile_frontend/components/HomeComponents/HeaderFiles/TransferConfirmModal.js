import React from 'react';
import { View, Text, StyleSheet, Modal, TouchableOpacity } from 'react-native';
import { formatCompactNumber } from '../../../assets/util/Formatter';

export function TransferConfirmModal({ isVisible, onClose, onAccept, transferData }) {
    if (!transferData) return null;

    return (
        <Modal visible={isVisible} transparent animationType="fade">
            <View style={styles.modalOverlay}>
                <View style={styles.modalContent}>
                    <Text style={styles.modalTitle}>Incoming Transfer</Text>
                    <Text style={styles.modalText}>
                        Wallet <Text style={styles.highlightText}>{transferData.sender_address.slice(0, 6)}...</Text>
                        {' '}wants to send you{' '}
                        <Text style={styles.highlightText}>{formatCompactNumber(transferData.amount)}</Text>
                        {' '}{transferData.symbol}.{"\n\n"}Do you accept?
                    </Text>
                    <View style={styles.modalActions}>
                        <TouchableOpacity onPress={onClose} style={styles.noButton}>
                            <Text style={styles.noButtonText}>DECLINE</Text>
                        </TouchableOpacity>
                        <TouchableOpacity onPress={onAccept} style={styles.yesButton}>
                            <Text style={styles.yesButtonText}>ACCEPT</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    modalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(4, 10, 20, 0.65)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    modalContent: {
        width: '85%',
        backgroundColor: 'rgba(14, 24, 42, 0.82)',
        padding: 28,
        borderRadius: 24,
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.07)',
        elevation: 24,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 16 },
        shadowOpacity: 0.6,
        shadowRadius: 24,
    },
    modalTitle: {
        fontSize: 18,
        fontWeight: 'bold',
        color: '#C8E62E',
        marginBottom: 15,
        letterSpacing: 1,
        textAlign: 'center',
    },
    modalText: {
        color: '#ece5e5',
        fontSize: 14,
        lineHeight: 22,
        textAlign: 'center',
        marginBottom: 30,
    },
    highlightText: {
        color: '#C8E62E',
        fontWeight: 'bold',
    },
    modalActions: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        gap: 15,
    },
    noButton: {
        flex: 1,
        paddingVertical: 14,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'transparent',
        borderWidth: 1,
        borderColor: '#d4ff00',
    },
    noButtonText: {
        color: '#d4ff00',
        fontSize: 16,
        fontWeight: 'bold',
    },
    yesButton: {
        flex: 1,
        paddingVertical: 14,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#d4ff00',
    },
    yesButtonText: {
        color: '#0f1729',
        fontSize: 16,
        fontWeight: 'bold',
    }
});