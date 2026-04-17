import React, { useState, useRef, useEffect } from 'react';
import { View, Text, TextInput, StyleSheet, Modal, TouchableWithoutFeedback, PanResponder, Animated, TouchableOpacity, Dimensions, Platform, KeyboardAvoidingView } from 'react-native';
import { X, Shield, Copy, QrCode, UserPlus } from 'lucide-react-native';
import * as Clipboard from 'expo-clipboard';

const SCREEN_HEIGHT = Dimensions.get('window').height;
const SHEET_HEIGHT  = SCREEN_HEIGHT * 0.32;
const DISMISS_THRESHOLD = SHEET_HEIGHT * 0.28;
const monoFont = Platform.OS === 'ios' ? 'Courier' : 'monospace';

export function AddContactSheet({ isVisible, onClose, onSave, onScanQR, initialAddress }) {
    const translateY = useRef(new Animated.Value(SHEET_HEIGHT)).current;
    const backdropOpacity = useRef(new Animated.Value(0)).current;

    const [newAddress, setNewAddress] = useState('');
    const [newAddressValid, setNewAddressValid] = useState(false);

    useEffect(() => {
        if (isVisible) {
            const addr = initialAddress || '';
            setNewAddress(addr); 
            setNewAddressValid(addr.startsWith('0x') && addr.length >= 42);
            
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
    }, [isVisible, initialAddress]);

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

    const handleAddressInput = (val) => {
        setNewAddress(val);
        setNewAddressValid(val.startsWith('0x') && val.length >= 42);
    };

    const handlePasteAddress = async () => {
        const text = await Clipboard.getStringAsync();
        if (text) handleAddressInput(text);
    };

    const handleSave = () => {
        if (!newAddressValid) return;
        onSave(newAddress);
    };

    return (
        <Modal visible={isVisible} transparent animationType="none">
            <TouchableWithoutFeedback onPress={onClose}>
                <Animated.View style={[styles.backdrop, { opacity: backdropOpacity }]} />
            </TouchableWithoutFeedback>

            <Animated.View style={[styles.sheet, { transform: [{ translateY }] }]}>
                <View {...panResponder.panHandlers} style={styles.dragZone}>
                    <View style={styles.dragHandle} />
                </View>

                <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
                    <View style={styles.addSheetHeader}>
                        <Text style={styles.addSheetTitle}>New Contact</Text>
                        <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
                            <X color="#8A95A7" size={22} />
                        </TouchableOpacity>
                    </View>

                    <View style={styles.formField}>
                        <Text style={styles.fieldLabel}>WALLET ADDRESS</Text>
                        <View style={styles.addressInputWrapper}>
                            <TextInput
                                style={[styles.fieldInput, styles.addressFieldInput]}
                                value={newAddress}
                                onChangeText={handleAddressInput}
                                placeholder="0x..."
                                placeholderTextColor="#6b7280"
                                autoCapitalize="none"
                                autoCorrect={false}
                            />
                            <View style={styles.addressActions}>
                                {newAddressValid && <Shield color="#C8E62E" size={16} />}
                                <TouchableOpacity onPress={handlePasteAddress} style={styles.pastePill}>
                                    <Copy color="#C8E62E" size={13} />
                                </TouchableOpacity>
                                <TouchableOpacity onPress={onScanQR} style={styles.pastePill}>
                                    <QrCode color="#C8E62E" size={13} />
                                </TouchableOpacity>
                            </View>
                        </View>
                    </View>

                    <TouchableOpacity
                        style={[styles.saveButton, !newAddressValid && styles.saveButtonDisabled]}
                        onPress={handleSave}
                        activeOpacity={0.8}
                        disabled={!newAddressValid}
                    >
                        <UserPlus color={!newAddressValid ? '#8A95A7' : '#0F1B2D'} size={18} />
                        <Text style={[styles.saveButtonText, !newAddressValid && styles.saveButtonTextDisabled]}>
                            Save Contact
                        </Text>
                    </TouchableOpacity>
                </KeyboardAvoidingView>
            </Animated.View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'black' },
    sheet: { position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: 'rgba(12, 20, 36, 0.88)', borderTopLeftRadius: 60, borderTopRightRadius: 60, minHeight: SHEET_HEIGHT, paddingHorizontal: 24, paddingBottom: 40, borderTopWidth: 1, borderLeftWidth: 1, borderRightWidth: 1, borderColor: 'rgba(255, 255, 255, 0.07)' },
    dragZone: { width: '100%', alignItems: 'center', paddingVertical: 14, marginBottom: 4 },
    dragHandle: { width: 40, height: 4, backgroundColor: 'rgba(255, 255, 255, 0.15)', borderRadius: 10 },
    addSheetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 },
    addSheetTitle: { color: 'white', fontSize: 20, fontWeight: '700', letterSpacing: 1.1},
    closeBtn: { padding: 6, borderRadius: 999 },
    formField: { marginBottom: 18 },
    fieldLabel: { color: '#64748B', fontSize: 10, fontFamily: monoFont, letterSpacing: 1.2, marginBottom: 8 },
    fieldInput: { backgroundColor: 'rgba(26, 41, 66, 0.5)', borderWidth: 1, borderColor: 'rgba(42, 59, 85, 0.5)', borderRadius: 14, color: 'white', padding: 16, fontSize: 15 },
    addressInputWrapper: { position: 'relative', justifyContent: 'center' },
    addressFieldInput: { paddingRight: 96 },
    addressActions: { position: 'absolute', right: 8, flexDirection: 'row', alignItems: 'center', gap: 6 },
    pastePill: { backgroundColor: 'rgba(200, 230, 46, 0.12)', borderWidth: 1, borderColor: 'rgba(200, 230, 46, 0.3)', padding: 8, borderRadius: 9 },
    saveButton: { backgroundColor: '#C8E62E', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingVertical: 17, borderRadius: 14, marginTop: 8 },
    saveButtonDisabled: { backgroundColor: 'rgba(200, 230, 46, 0.2)' },
    saveButtonText: { color: '#0F1B2D', fontSize: 15, fontWeight: '700', fontFamily: monoFont },
    saveButtonTextDisabled: { color: '#8A95A7' },
});