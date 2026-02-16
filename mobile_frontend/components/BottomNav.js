import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Home, PieChart, ArrowLeftRight, Settings } from 'lucide-react-native';

export function BottomNav() {
    return (
        <View style={styles.container}>
            <View style={styles.content}>
                <NavItem icon={Home} label="Home" active />
                <NavItem icon={PieChart} label="Portfolio" />

                <View style={styles.floatingButtonContainer}>
                    <View style={styles.floatingButton}>
                        <ArrowLeftRight color="#0F1B2D" size={24} />
                    </View>
                </View>

                <NavItem icon={PieChart} label="Trade" />
                <NavItem icon={Settings} label="Settings" />
            </View>
        </View>
    );
}

function NavItem({ icon: Icon, label, active }) {
    return (
        <TouchableOpacity style={styles.navItem}>
            <Icon
                size={24}
                color={active ? '#C8E62E' : '#8A95A7'}
                fill={active ? '#C8E62E' : 'none'}
                onPress={() => {
                    // Handle navigation here
                }}
            />
            <Text style={[
                styles.navLabel,
                active ? styles.navLabelActive : styles.navLabelInactive
            ]}>
                {label}
            </Text>
        </TouchableOpacity>
    );
}

const styles = StyleSheet.create({
    container: {
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        backgroundColor: '#0F1B2D',
        borderTopWidth: 1,
        borderTopColor: '#1A2942',
        paddingHorizontal: 24,
        paddingVertical: 16,
        paddingBottom: 32,
    },
    content: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
    },
    floatingButtonContainer: {
        marginTop: -48,
    },
    floatingButton: {
        width: 56,
        height: 56,
        backgroundColor: '#C8E62E',
        borderRadius: 28,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 4,
        borderColor: '#0F1B2D',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.3,
        shadowRadius: 4.65,
        elevation: 8,
    },
    navItem: {
        alignItems: 'center',
        gap: 4,
    },
    navLabel: {
        fontSize: 10,
        fontWeight: '500',
    },
    navLabelActive: {
        color: '#C8E62E',
    },
    navLabelInactive: {
        color: '#8A95A7',
    },
});