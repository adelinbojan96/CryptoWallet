import React, { useEffect, useRef, useState, useContext } from 'react';
import {Animated, View, ActivityIndicator, DeviceEventEmitter} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AccountHeader } from '../components/HomeComponents/AccountHeader';
import { BalanceCard } from '../components/HomeComponents/BalanceCard';
import { TrendingSection } from '../components/HomeComponents/TrendingSection';
import { ExploreSection } from '../components/HomeComponents/ExploreSection';
import { BottomNav } from '../components/BottomNav';
import { AuthContext } from '../components/AccountDetails';
import { BackgroundOrbs } from '../components/HomeComponents/BackgroundOrbs';
import { useScrollHandler } from "../assets/hooks/useHooksHandler";

export default function HomeDashboard({ route }) {
    const { username, wallet_address } = route.params || {};
    const { user } = useContext(AuthContext);
    const [loading, setLoading] = useState(true);
    const fadeAnim = useRef(new Animated.Value(0)).current;
    const { handleScroll } = useScrollHandler();
    const [refreshKey, setRefreshKey] = useState(0);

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
            console.log("Refreshing dashboard balances...");
            setRefreshKey(prev => prev + 1);
        });
        return () => subscription.remove();
    }, []);

    useEffect(() => {
        if (user?.username) {
            setLoading(false);
        }
    }, [user]);

    const DashboardHeader = React.useMemo(() => (
        <View style={{ position: 'relative', overflow: 'hidden' }}>
            <BackgroundOrbs />
            <View style={{ zIndex: 1 }}>
                <AccountHeader username={username} />
                <BalanceCard
                    key={`balance_${refreshKey}`}
                    username={username}
                    wallet_address={wallet_address}
                />
                <TrendingSection />
            </View>
        </View>
    ), [username, wallet_address, refreshKey]);

    return (
        <View style={{flex: 1, backgroundColor: '#0F1B2D'}}>
            <SafeAreaView style={{flex: 1}}>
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
        </View>
    );
}