import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { SlidersHorizontal } from 'lucide-react-native';

export function PortfolioHeader() {
    return (
        <View style={styles.container}>
            <Text style={styles.title}>Portfolio</Text>

            <TouchableOpacity
                style={styles.button}
                activeOpacity={0.7}
            >
                <SlidersHorizontal color="white" size={20} />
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
    title: {
        color: 'white',
        fontSize: 20,
        fontWeight: 'bold',
    },
    button: {
        padding: 8,
        borderRadius: 999,
        backgroundColor: 'transparent',
        // backgroundColor: '#1A2942'
    },
});