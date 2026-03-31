import React, { useEffect, useRef, useState, useContext } from 'react';
import { Animated, View, ActivityIndicator, DeviceEventEmitter, Modal, StyleSheet, Image, Text, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AccountHeader } from '../components/HomeComponents/AccountHeader';
import { BalanceCard } from '../components/HomeComponents/BalanceCard';
import { TrendingSection } from '../components/HomeComponents/TrendingSection';
import { ExploreSection } from '../components/HomeComponents/ExploreSection';
import { BottomNav } from '../components/BottomNav';
import { AuthContext } from '../components/AccountDetails';
import { useScrollHandler } from "../assets/hooks/useHooksHandler";
import { useNotificationManager } from '../assets/hooks/useNotificationManager';

export default function HomeDashboard({ route }) {
    const { username, wallet_address } = route.params || {};
    const { user } = useContext(AuthContext);
    const [loading, setLoading] = useState(true);
    const fadeAnim = useRef(new Animated.Value(0)).current;
    const { handleScroll } = useScrollHandler();
    const [refreshKey, setRefreshKey] = useState(0);

    const { notifications, hasUnread, isProcessing, clearNotifications, markAsRead, executeClaim } = useNotificationManager(user);

    useEffect(() => {
        if (user?.username) {
            setLoading(false);
        }
    }, [user]);

    useEffect(() => {
        if (!loading) {
            Animated.timing(fadeAnim, {
                toValue: 1,
                duration: 400,
                useNativeDriver: true,
            }).start();
        }
    }, [loading]);

    useEffect(() => {
        const subscription = DeviceEventEmitter.addListener('REFRESH_BALANCES', () => {
            setRefreshKey(prev => prev + 1);
        });
        return () => subscription.remove();
    }, []);

    const DashboardHeader = React.useMemo(() => (
        <View style={{ position: 'relative', overflow: 'hidden' }}>
            <View style={{ zIndex: 1 }}>
                <AccountHeader
                    notifications={notifications}
                    hasUnread={hasUnread}
                    clearNotifications={clearNotifications}
                    markAsRead={markAsRead}
                    executeClaim={executeClaim}
                />
                <BalanceCard
                    key={`balance_${refreshKey}`}
                    username={username}
                    wallet_address={wallet_address}
                />
                <TrendingSection />
            </View>
        </View>
    ), [username, wallet_address, refreshKey, notifications, hasUnread, clearNotifications, markAsRead, executeClaim]);

    return (
        <View style={{flex: 1, backgroundColor: '#0F1B2D'}}>
            {/* edges={['top']} — prevents SafeAreaView from also consuming the
                bottom inset; BottomNav is a sibling and handles that space itself */}
            <SafeAreaView style={{flex: 1}} edges={['top', 'left', 'right']}>
                {loading ? (
                    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
                        <ActivityIndicator size="large" color="#C8E62E" />
                    </View>
                ) : (
                    <Animated.View style={{ flex: 1, opacity: fadeAnim }}>
                        <ExploreSection
                            listHeader={DashboardHeader}
                            onScroll={handleScroll}
                            scrollEventThrottle={16}
                        />
                    </Animated.View>
                )}
            </SafeAreaView>
            <BottomNav />

            <Modal visible={isProcessing} transparent animationType="fade">
                <View style={styles.loadingContainer}>
                    <Image source={require("../assets/rotating_ethereum_cycle.gif")} style={styles.loadingGif} />
                    <Text style={styles.loadingText}>Generating Proof</Text>
                    <Text style={styles.subText}>Claiming your funds securely...</Text>
                </View>
            </Modal>
        </View>
    );
}

const styles = StyleSheet.create({
    loadingContainer: {
        flex: 1,
        backgroundColor: 'rgba(15, 27, 45, 0.95)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    loadingGif: {
        width: 150,
        height: 150
    },
    loadingText: {
        marginTop: 20,
        color: '#C8E62E',
        fontSize: 18,
        fontWeight: 'bold',
        fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace'
    },
    subText: {
        color: '#ece5e5',
        fontSize: 12,
        marginTop: 10,
        fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace'
    }
});