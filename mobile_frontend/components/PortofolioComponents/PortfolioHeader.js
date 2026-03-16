import React, {useContext} from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { SlidersHorizontal } from 'lucide-react-native';
import { AuthContext } from '../AccountDetails';

export function PortfolioHeader() {
    const { user } = useContext(AuthContext);
    return (
        <View style={styles.container}>
            <Text style={styles.title}>Amount Invested</Text>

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
        paddingVertical: 60,
    },
    title: {
        color: "#8A95A7",
        fontSize: 18,
        paddingLeft: 12,
    },
    button: {
        padding: 8,
        borderRadius: 999,
        backgroundColor: 'transparent'
    },
});