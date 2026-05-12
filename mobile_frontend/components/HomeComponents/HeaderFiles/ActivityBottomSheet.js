import React, { useRef, useEffect } from 'react';
import {
    View, Text, StyleSheet, Modal, ScrollView, TouchableWithoutFeedback,
    PanResponder, Animated, Dimensions, TouchableOpacity
} from 'react-native';
import { Trash2, X, CheckCircle2 } from 'lucide-react-native';
import { formatCompactNumber } from '../../../assets/util/Formatter';
import { Platform } from 'react-native';

const SCREEN_HEIGHT = Dimensions.get('window').height;
const SHEET_HEIGHT = SCREEN_HEIGHT * 0.75;
const DISMISS_THRESHOLD = SHEET_HEIGHT * 0.3;
const DISMISS_VELOCITY = 0.8;

export function ActivityBottomSheet({ isVisible, onClose, notifications, clearNotifications, onNotifClick }) {
    const translateY = useRef(new Animated.Value(SHEET_HEIGHT)).current;
    const backdropOpacity = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        if (isVisible) {
            translateY.setValue(SHEET_HEIGHT);
            Animated.parallel([
                Animated.spring(translateY, {
                    toValue: 0,
                    damping: 20,
                    stiffness: 200,
                    mass: 0.8,
                    useNativeDriver: true,
                }),
                Animated.timing(backdropOpacity, {
                    toValue: 0.7,
                    duration: 250,
                    useNativeDriver: true,
                }),
            ]).start();
        } else {
            Animated.parallel([
                Animated.timing(translateY, {
                    toValue: SHEET_HEIGHT,
                    duration: 280,
                    useNativeDriver: true,
                }),
                Animated.timing(backdropOpacity, {
                    toValue: 0,
                    duration: 250,
                    useNativeDriver: true,
                }),
            ]).start();
        }
    }, [isVisible]);

    const snapBack = () => {
        Animated.spring(translateY, {
            toValue: 0,
            damping: 18,
            stiffness: 250,
            useNativeDriver: true,
        }).start();
        Animated.timing(backdropOpacity, {
            toValue: 0.7,
            duration: 150,
            useNativeDriver: true,
        }).start();
    };

    const panResponder = useRef(
        PanResponder.create({
            onStartShouldSetPanResponder: () => true,
            onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 5,
            onPanResponderMove: (_, g) => {
                const clampedDy = Math.max(0, g.dy);
                translateY.setValue(clampedDy);
                const progress = 1 - clampedDy / SHEET_HEIGHT;
                backdropOpacity.setValue(0.7 * progress);
            },
            onPanResponderRelease: (_, g) => {
                const shouldDismiss = g.dy > DISMISS_THRESHOLD || (g.dy > 20 && g.vy > DISMISS_VELOCITY);
                if (shouldDismiss) {
                    onClose();
                } else {
                    snapBack();
                }
            },
            onPanResponderTerminate: () => snapBack(),
        })
    ).current;

    const renderCardTitle = (type) => {
        switch (type) {
            case 'claimed': return 'Successfully Claimed';
            case 'CONTACT_REQUEST': return 'New Contact Request';
            case 'CONTACT_ACCEPTED': return 'Contact Accepted';
            default: return 'Incoming Transfer';
        }
    };

    const renderCardBody = (notif) => {
        switch (notif.type) {
            case 'CONTACT_REQUEST':
                const shortWallet = notif.requester_wallet ? notif.requester_wallet.slice(0, 6) : 'Unknown';
                return `User ${shortWallet}... wants to connect`;
            case 'CONTACT_ACCEPTED':
                return 'You are now connected!';
            default:
                return (
                    <>
                        {notif.sender_address?.slice(0, 6)}...{' '}
                        {notif.type === 'claimed' ? 'received' : 'sent'}{' '}
                        <Text style={styles.highlightText}>
                            {formatCompactNumber(notif.amount)} {notif.symbol}
                        </Text>
                    </>
                );
        }
    };

    return (
        <Modal visible={isVisible} transparent animationType="none">
            <TouchableWithoutFeedback onPress={onClose}>
                <Animated.View style={[styles.listModalOverlay, { opacity: backdropOpacity }]} />
            </TouchableWithoutFeedback>

            <Animated.View style={[styles.listModalContent, { transform: [{ translateY }] }]}>
                <View {...panResponder.panHandlers} style={styles.dragHandleContainer}>
                    <View style={styles.dragHandle} />
                </View>

                <View style={styles.listModalHeader}>
                    <Text style={styles.listModalTitle}>Notifications</Text>
                    <View style={styles.headerActions}>
                        <TouchableOpacity onPress={clearNotifications} style={styles.iconButton}>
                            <Trash2 color="#EF4444" size={20} />
                        </TouchableOpacity>
                        <TouchableOpacity onPress={onClose} style={styles.iconButton}>
                            <X color="#8A95A7" size={24} />
                        </TouchableOpacity>
                    </View>
                </View>

                <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                    {!notifications || notifications.length === 0 ? (
                        <Text style={styles.emptyText}>No recent activity.</Text>
                    ) : (
                        notifications.map(notif => (
                            <TouchableOpacity
                                key={notif.id || Math.random().toString()}
                                activeOpacity={0.7}
                                style={[styles.notificationCard, (notif.type === 'claimed' || notif.type === 'CONTACT_ACCEPTED') && styles.claimedCard]}
                                onPress={() => onNotifClick(notif)}
                                disabled={notif.type === 'claimed' || notif.type === 'CONTACT_ACCEPTED'}
                            >
                                <View style={styles.cardHeader}>
                                    <Text style={[styles.cardTitle, (notif.type === 'claimed' || notif.type === 'CONTACT_ACCEPTED') && { color: '#8A95A7' }]}>
                                        {renderCardTitle(notif.type)}
                                    </Text>
                                    {(notif.type === 'claimed' || notif.type === 'CONTACT_ACCEPTED') ? (
                                        <CheckCircle2 color="#C8E62E" size={16} />
                                    ) : (
                                        <Text style={styles.cardDate}>{notif.date}</Text>
                                    )}
                                </View>
                                
                                <Text style={styles.cardBody}>
                                    {renderCardBody(notif)}
                                </Text>

                                {notif.type === 'transfer_request' && (
                                    <Text style={styles.cardInstruction}>Tap to unlock funds</Text>
                                )}
                                {notif.type === 'CONTACT_REQUEST' && (
                                    <Text style={styles.cardInstruction}>Tap to review request</Text>
                                )}
                            </TouchableOpacity>
                        ))
                    )}
                </ScrollView>
            </Animated.View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    listModalOverlay: {
        ...StyleSheet.absoluteFillObject,
        backgroundColor: 'black',
    },
    listModalContent: {
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        backgroundColor: 'rgba(12, 20, 36, 0.88)',
        borderTopLeftRadius: 28,
        borderTopRightRadius: 28,
        height: SHEET_HEIGHT,
        paddingHorizontal: 24,
        paddingBottom: 24,
        borderTopWidth: 1,
        borderLeftWidth: 1,
        borderRightWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.07)',
    },
    dragHandleContainer: {
        width: '100%',
        alignItems: 'center',
        paddingVertical: 12,
        marginBottom: 8,
    },
    dragHandle: {
        width: 40,
        height: 4,
        backgroundColor: 'rgba(255, 255, 255, 0.15)',
        borderRadius: 10,
    },
    listModalHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 20,
    },
    listModalTitle: {
        color: 'white',
        fontSize: 20,
        fontWeight: 'bold',
        letterSpacing: 1.1,
    },
    headerActions: {
        flexDirection: 'row',
        gap: 16,
    },
    iconButton: {
        padding: 8,
        borderRadius: 999,
    },
    emptyText: {
        color: '#8A95A7',
        textAlign: 'center',
        marginTop: 40,
        fontSize: 14,
    },
    notificationCard: {
        backgroundColor: '#1A2942',
        padding: 16,
        borderRadius: 12,
        marginBottom: 12,
        borderWidth: 1,
        borderColor: 'rgba(200, 230, 46, 0.3)',
    },
    claimedCard: {
        borderColor: 'transparent',
    },
    cardHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        marginBottom: 8,
    },
    cardTitle: {
        color: '#C8E62E',
        fontWeight: 'bold',
        fontSize: 14,
    },
    cardDate: {
        color: '#8A95A7',
        fontSize: Platform.OS === 'android' ? 8 : 12,
    },
    cardBody: {
        color: 'white',
        fontSize: 14,
        marginBottom: 8,
    },
    highlightText: {
        color: '#C8E62E',
        fontWeight: 'bold',
    },
    cardInstruction: {
        color: '#8A95A7',
        fontSize: 12,
        fontStyle: 'italic',
    },
});