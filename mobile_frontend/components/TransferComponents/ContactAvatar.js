import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';

export function ContactAvatar({ name, emoji, address, onSelect }) {
    return (
        <TouchableOpacity activeOpacity={0.7} onPress={() => onSelect(address)} style={styles.contactContainer}>
            <View style={styles.contactEmojiWrapper}>
                <Text style={styles.contactEmoji}>{emoji}</Text>
            </View>
            <Text style={styles.contactName}>{name}</Text>
        </TouchableOpacity>
    );
}

const styles = StyleSheet.create({
    contactContainer: { alignItems: 'center', minWidth: 70, gap: 8 },
    contactEmojiWrapper: { width: 64, height: 64, borderRadius: 32, backgroundColor: '#2A3B55', borderWidth: 2, borderColor: 'rgba(200, 230, 46, 0.3)', alignItems: 'center', justifyContent: 'center' },
    contactEmoji: { fontSize: 24 },
    contactName: { color: '#d1d5db', fontSize: 12 }
});