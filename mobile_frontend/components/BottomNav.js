import React, { useEffect, useRef } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform, Animated, Easing, DeviceEventEmitter, Dimensions } from 'react-native';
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

    // Valorile de ascundere actualizate pentru noua înălțime
    const HIDE_VALUE = Platform.select({ ios: 200, android: 160 });
    const SCROLL_HIDE_VALUE = Platform.select({ ios: 130, android: 110 });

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
                toValue: HIDE_VALUE,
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
                    toValue: SCROLL_HIDE_VALUE,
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
                            size={Platform.select({ ios: 28, android: 24 })} // Mărit puțin pe Android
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
                size={Platform.select({ ios: 24, android: 20 })} // Mărit de la 18 la 20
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
        bottom: Platform.OS === 'ios' ? 40 : 20, // Puțin mai sus pe Android (de la 15 la 20)
        left: 0,
        right: 0,
        height: Platform.select({ ios: 120, android: 95 }), // Mărit de la 85 la 95
        justifyContent: 'flex-end',
        zIndex: 100,
    },
    navBackground: {
        position: 'absolute',
        bottom: 0,
        left: Platform.select({ ios: 20, android: 18 }),
        right: Platform.select({ ios: 20, android: 18 }),
        height: Platform.select({ ios: 80, android: 65 }), // Mărit de la 55 la 65
        backgroundColor: 'rgba(22, 35, 53, 0.85)',
        borderRadius: Platform.select({ ios: 40, android: 32 }),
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
        paddingHorizontal: Platform.select({ ios: 40, android: 30 }), 
        paddingBottom: Platform.select({ ios: 18, android: 15 }),
    },
    floatingButtonContainer: {
        marginBottom: Platform.select({ ios: 0, android: 8 }),
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 90,
    },
    floatingButton: {
        width: Platform.select({ ios: 72, android: 60 }), // Mărit de la 52 la 60
        height: Platform.select({ ios: 72, android: 60 }),
        backgroundColor: '#C8E62E',
        borderRadius: Platform.select({ ios: 40, android: 30 }),
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: Platform.select({ ios: 4, android: 3 }),
        borderColor: '#0F1B2D',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.3,
        shadowRadius: 4.65,
        elevation: 8,
    },
    navItem: {
        alignItems: 'center',
        gap: Platform.select({ ios: 4, android: 3 }),
        padding: 5,
        paddingBottom: 0,
        zIndex: 101,
    },
    navLabel: {
        fontSize: Platform.select({ ios: 10, android: 9 }), // Mărit de la 8 la 9
        fontWeight: '700',
    },
    navLabelActive: {
        color: '#D4F53C',
    },
    navLabelInactive: {
        color: '#B0BACA',
    },
});