import React, { useRef, useEffect } from 'react';
import { View, Text, StyleSheet, Modal, ScrollView, TouchableWithoutFeedback, PanResponder, Animated, TouchableOpacity, Dimensions, Platform, Image } from 'react-native';
import { Copy, Send, Trash2, CheckCircle2, User } from 'lucide-react-native'; // <-- Added User here

const SCREEN_HEIGHT = Dimensions.get('window').height;
const SHEET_HEIGHT  = SCREEN_HEIGHT * 0.45;
const DISMISS_THRESHOLD = SHEET_HEIGHT * 0.28;
const monoFont = Platform.OS === 'ios' ? 'Courier' : 'monospace';

export function ContactDetailSheet({ isVisible, onClose, contact, onCopy, copiedId, onSend, onDelete, avatars = [] }) {
    const translateY = useRef(new Animated.Value(SHEET_HEIGHT)).current;
    const backdropOpacity = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        if (isVisible) {
            translateY.setValue(SHEET_HEIGHT);
            Animated.parallel([
                Animated.spring(translateY, { toValue: 0, damping: 20, stiffness: 200, mass: 0.8, useNativeDriver: true }),
                Animated.timing(backdropOpacity, { toValue: 0.65, duration: 250, useNativeDriver: true }),
            ]).start();
        } else {
            Animated.parallel([
                Animated.timing(translateY, { toValue: SHEET_HEIGHT, duration: 280, useNativeDriver: true }),
                Animated.timing(backdropOpacity, { toValue: 0, duration: 250, useNativeDriver: true }),
            ]).start();
        }
    }, [isVisible]);

    const panResponder = useRef(PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 5,
        onPanResponderMove: (_, g) => {
            const dy = Math.max(0, g.dy);
            translateY.setValue(dy);
            backdropOpacity.setValue(0.65 * (1 - dy / SHEET_HEIGHT));
        },
        onPanResponderRelease: (_, g) => {
            if (g.dy > DISMISS_THRESHOLD || (g.dy > 20 && g.vy > 0.8)) onClose();
            else Animated.spring(translateY, { toValue: 0, useNativeDriver: true }).start();
        },
    })).current;

    if (!contact) return null;
    
    const avatarObj = contact.avatar ? avatars.find(a => a.id === contact.avatar) : null;

    return (
        <Modal visible={isVisible} transparent animationType="none">
            <TouchableWithoutFeedback onPress={onClose}>
                <Animated.View style={[styles.backdrop, { opacity: backdropOpacity }]} />
            </TouchableWithoutFeedback>

            <Animated.View style={[styles.sheet, { transform: [{ translateY }] }]}>
                <View {...panResponder.panHandlers} style={styles.dragZone}>
                    <View style={styles.dragHandle} />
                </View>

                <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                    <View style={styles.detailHero}>
                        {/* TRANSPARENT BACKGROUND WITH FALLBACK ICON */}
                        <View style={[styles.detailAvatar, { backgroundColor: 'transparent', overflow: 'hidden' }]}>
                            {avatarObj ? (
                                <Image source={{ uri: avatarObj.url }} style={{ width: '100%', height: '100%' }} />
                            ) : (
                                <User color="#8A95A7" size={40} />
                            )}
                        </View>
                        <Text style={styles.detailName}>{contact.name}</Text>
                    </View>

                    <View style={styles.infoCard}>
                        <Text style={styles.infoCardLabel}>WALLET ADDRESS</Text>
                        <Text style={styles.infoCardAddress}>{contact.address}</Text>
                    </View>

                    <View style={styles.actionRow}>
                        <TouchableOpacity style={styles.actionChip} onPress={() => onCopy(contact)} activeOpacity={0.75}>
                            {copiedId === contact.id ? <CheckCircle2 color="#C8E62E" size={20} /> : <Copy color="#C8E62E" size={20} />}
                            <Text style={styles.actionChipText}>{copiedId === contact.id ? 'Copied!' : 'Copy'}</Text>
                        </TouchableOpacity>

                        <TouchableOpacity style={[styles.actionChip, styles.actionChipPrimary]} onPress={() => onSend(contact)} activeOpacity={0.75}>
                            <Send color="#0F1B2D" size={20} />
                            <Text style={styles.actionChipTextPrimary}>Send</Text>
                        </TouchableOpacity>

                        <TouchableOpacity style={[styles.actionChip, styles.actionChipDanger]} onPress={() => onDelete(contact)} activeOpacity={0.75}>
                            <Trash2 color="#EF4444" size={20} />
                            <Text style={styles.actionChipTextDanger}>Remove</Text>
                        </TouchableOpacity>
                    </View>
                </ScrollView>
            </Animated.View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'black' },
    sheet: { position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: 'rgba(12, 20, 36, 0.88)', borderTopLeftRadius: 60, borderTopRightRadius: 60, minHeight: SHEET_HEIGHT, paddingHorizontal: 24, paddingBottom: 40, borderTopWidth: 1, borderLeftWidth: 1, borderRightWidth: 1, borderColor: 'rgba(255, 255, 255, 0.07)' },
    dragZone: { width: '100%', alignItems: 'center', paddingVertical: 14, marginBottom: 4 },
    dragHandle: { width: 40, height: 4, backgroundColor: 'rgba(255, 255, 255, 0.15)', borderRadius: 10 },
    detailHero: { alignItems: 'center', paddingVertical: 20 },
    detailAvatar: { width: 80, height: 80, borderRadius: 22, alignItems: 'center', justifyContent: 'center', marginBottom: 14, shadowColor: '#000', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.4, shadowRadius: 12, elevation: 8 },
    detailName: { color: 'white', fontSize: 22, fontWeight: '700', letterSpacing: 0.5 },
    infoCard: { backgroundColor: 'rgba(26, 41, 66, 0.5)', borderRadius: 16, borderWidth: 1, borderColor: 'rgba(42, 59, 85, 0.5)', padding: 16, marginBottom: 20 },
    infoCardLabel: { color: '#64748B', fontSize: 10, fontFamily: monoFont, letterSpacing: 1.2, marginBottom: 8 },
    infoCardAddress: { color: '#C8E62E', fontSize: 12, fontFamily: monoFont, lineHeight: 20 },
    actionRow: { flexDirection: 'row', gap: 10, marginBottom: 20 },
    actionChip: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 14, borderRadius: 14, backgroundColor: 'rgba(200, 230, 46, 0.08)', borderWidth: 1, borderColor: 'rgba(200, 230, 46, 0.2)' },
    actionChipPrimary: { backgroundColor: '#C8E62E', borderColor: '#C8E62E' },
    actionChipDanger: { backgroundColor: 'rgba(239, 68, 68, 0.08)', borderColor: 'rgba(239, 68, 68, 0.25)' },
    actionChipText: { color: '#C8E62E', fontSize: 12, fontWeight: '600', fontFamily: monoFont },
    actionChipTextPrimary: { color: '#0F1B2D', fontSize: 12, fontWeight: '700', fontFamily: monoFont },
    actionChipTextDanger: { color: '#EF4444', fontSize: 12, fontWeight: '600', fontFamily: monoFont },
});