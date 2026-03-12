import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Home, PieChart, ArrowLeftRight, Settings } from 'lucide-react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
export function BottomNav() {
    const navigation = useNavigation();

    const route = useRoute();
    const currentRouteName = route.name;
    const {username, wallet_address} = route.params || {};
    return (
        <View style={styles.container}>
            <View style={styles.content}>
                <NavItem
                    icon={Home}
                    label="Home"
                    target="HomeDashboard"
                    active={currentRouteName === "HomeDashboard"}
                    navigation={navigation}
                    params = {{ username, wallet_address }}
                />
                <NavItem
                    icon={PieChart}
                    label="Portfolio"
                    target="PortfolioDashboard"
                    active={currentRouteName === "PortfolioDashboard"}
                    navigation={navigation}
                    params = {{ username, wallet_address }}
                />

                <View style={styles.floatingButtonContainer}>
                    <View style={styles.floatingButton}>
                        <ArrowLeftRight color="#0F1B2D" size={24} />
                    </View>
                </View>
                <NavItem
                    icon={(props) => <MaterialCommunityIcons name="robot-excited-outline" {...props} />}
                    label="AI"
                    active={false}
                    navigation={navigation}
                />
                <NavItem
                    icon={Settings}
                    label="Settings"
                    active={false}
                    navigation={navigation}
                />
            </View>
        </View>
    );
}

function NavItem({ icon: Icon, label, target, active, navigation, params }) {

    const handlePress = () => {
        if (target) {
            navigation.navigate(target, params);
        } else {
            console.log(`Navigation target for ${label} not defined yet.`);
        }
    };

    return (
        <TouchableOpacity
            style={styles.navItem}
            onPress={handlePress}
        >
            <Icon
                size={24}
                color={active ? '#C8E62E' : '#8A95A7'}
                fill={active ? '#C8E62E' : 'none'}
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
        padding: 5,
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