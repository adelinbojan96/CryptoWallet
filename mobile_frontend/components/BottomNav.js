import React, { useEffect, useRef } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform, Animated, Easing, DeviceEventEmitter } from 'react-native';
import { Home, PieChart, ArrowLeftRight, UserIcon } from 'lucide-react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import MaterialIcons from 'react-native-vector-icons/MaterialIcons';

export function BottomNav() {
    const navigation = useNavigation();
    const route = useRoute();
    const currentRouteName = route.name;
    const { username, wallet_address } = route.params || {};

    const translateY = useRef(new Animated.Value(0)).current;
    const isHidden = useRef(false);
    const idleTimer = useRef(null);

    const showNav = () => {
        if (isHidden.current) {
            isHidden.current = false;
            Animated.timing(translateY, {
                toValue: 0,
                duration: 300,
                easing: Easing.out(Easing.back(1.5)),
                useNativeDriver: true,
            }).start();
        }
    };

    const hideNav = () => {
        if (!isHidden.current) {
            isHidden.current = true;
            Animated.timing(translateY, {
                toValue: 200,
                duration: 300,
                easing: Easing.in(Easing.ease),
                useNativeDriver: true,
            }).start();
        }
    };

    const resetIdleTimer = () => {
        if (idleTimer.current) clearTimeout(idleTimer.current);
        idleTimer.current = setTimeout(() => {
            hideNav();
        }, 5000);
    };

    useEffect(() => {
        const showButtonRef = () => {
            if (isHidden.current) {
                isHidden.current = false;
                Animated.timing(translateY, {
                    toValue: 0,
                    duration: 300,
                    easing: Easing.out(Easing.back(1.5)),
                    useNativeDriver: true,
                }).start();
            }
        };

        const hideButtonRef = () => {
            if (!isHidden.current) {
                isHidden.current = true;
                Animated.timing(translateY, {
                    toValue: 130,
                    duration: 300,
                    easing: Easing.in(Easing.ease),
                    useNativeDriver: true,
                }).start();
            }
        };

        const resetTimer = () => {
            if (idleTimer.current) clearTimeout(idleTimer.current);
            idleTimer.current = setTimeout(hideButtonRef, 4000);
        };
        const scrollListener = DeviceEventEmitter.addListener('onScrollDirection', (event) => {
            const direction = event?.direction ?? event;
            if (direction === 'up') {
                showButtonRef();
                resetTimer();
            } else if (direction === 'down') {
                hideButtonRef();
            }
        });

        resetTimer();

        return () => {
            scrollListener.remove();
            if (idleTimer.current) clearTimeout(idleTimer.current);
        };
    }, []);

    return (
        <Animated.View style={[styles.wrapper, { transform: [{ translateY }] }]} pointerEvents="box-none">
            <View style={styles.navBackground} />

            <View style={styles.content} pointerEvents="box-none">
                <NavItem
                    icon={Home}
                    label="Home"
                    target="HomeDashboard"
                    active={currentRouteName === "HomeDashboard"}
                    navigation={navigation}
                    params={{ username, wallet_address }}
                />
                <NavItem
                    icon={(props) => <MaterialIcons name="candlestick-chart" {...props} />}
                    label="Portfolio"
                    target="PortfolioDashboard"
                    active={currentRouteName === "PortfolioDashboard"}
                    navigation={navigation}
                    params={{ username, wallet_address }}
                />

                <View style={styles.floatingButtonContainer} pointerEvents="box-none">
                    <TouchableOpacity
                        style={[
                            styles.floatingButton,
                            currentRouteName === "TransferScreen" && { backgroundColor: '#FFFFFF' }
                        ]}
                        activeOpacity={0.8}
                        onPress={() => {
                            showNav();
                            resetIdleTimer();
                            navigation.navigate("TransferScreen", { username, wallet_address });
                        }}
                    >
                        <ArrowLeftRight
                            color={currentRouteName === "TransferScreen" ? "#C8E62E" : "#0F1B2D"}
                            size={28}
                        />
                    </TouchableOpacity>
                </View>

                <NavItem
                    icon={(props) => <MaterialCommunityIcons name="robot-excited-outline" {...props} />}
                    label="AI Bot"
                    target="AIScreen"
                    active={currentRouteName === "AIScreen"}
                    navigation={navigation}
                    params={{username, wallet_address}}
                />
                <NavItem
                    icon={UserIcon}
                    label="Contacts"
                    target="ContactScreen"
                    active={currentRouteName === "ContactScreen"}
                    navigation={navigation}
                    params={{username, wallet_address}}
                />
            </View>
        </Animated.View>
    );
}

function NavItem({ icon: Icon, label, target, active, navigation, params }) {
    const handlePress = () => {
        if (target) {
            navigation.navigate(target, params);
        }
    };

    return (
        <TouchableOpacity
            style={styles.navItem}
            onPress={handlePress}
            activeOpacity={0.7}
        >
            <Icon
                size={24}
                color={active ? '#D4F53C' : '#B0BACA'}
                fill={active ? '#D4F53C' : 'none'}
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
    wrapper: {
        position: 'absolute',
        bottom: Platform.OS === 'ios' ? 40 : 25,
        left: 0,
        right: 0,
        height: 120,
        justifyContent: 'flex-end',
        zIndex: 100,
    },
    navBackground: {
        position: 'absolute',
        bottom: 0,
        left: 20,
        right: 20,
        height: 80,
        backgroundColor: 'rgba(22, 35, 53, 0.7)',
        borderRadius: 40,
        borderWidth: 0.5,
        borderColor: 'rgba(255, 255, 255, 0.08)',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.3,
        shadowRadius: 15,
        elevation: 10,
    },
    content: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'flex-end',
        paddingHorizontal: 40,
        paddingBottom: 18,
    },
    floatingButtonContainer: {
        marginBottom: 0,
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 90,
    },
    floatingButton: {
        width: 72,
        height: 72,
        backgroundColor: '#C8E62E',
        borderRadius: 40,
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
        paddingBottom: 0,
        zIndex: 101,
    },
    navLabel: {
        fontSize: 10,
        fontWeight: '700',
    },
    navLabelActive: {
        color: '#D4F53C',
    },
    navLabelInactive: {
        color: '#B0BACA',
    },
});