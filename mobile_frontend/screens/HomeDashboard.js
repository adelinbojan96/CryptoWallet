import React, { useEffect, useRef, useState, useContext } from 'react';
import { Animated, View, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AccountHeader } from '../components/HomeComponents/AccountHeader';
import { BalanceCard } from '../components/HomeComponents/BalanceCard';
import { TrendingSection } from '../components/HomeComponents/TrendingSection';
import { ExploreSection } from '../components/HomeComponents/ExploreSection';
import { BottomNav } from '../components/BottomNav';
import { AuthContext } from '../components/AccountDetails';

export default function HomeDashboard({ route }) {
    const { username, wallet_address } = route.params || {};
    const { user } = useContext(AuthContext);
    const [loading, setLoading] = useState(true);
    const fadeAnim = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        if (user && user.username) {
            const timer = setTimeout(() => {
                setLoading(false);
            }, 500);
            return () => clearTimeout(timer);
        } else {
            const fallback = setTimeout(() => setLoading(false), 1500);
            return () => clearTimeout(fallback);
        }
    }, [user]);

    useEffect(() => {
        if (!loading) {
            Animated.timing(fadeAnim, {
                toValue: 1,
                duration: 650,
                useNativeDriver: true,
            }).start();
        }
    }, [loading]);

    const DashboardHeader = (
        <>
            <AccountHeader username={username} />
            <BalanceCard
                username={username}
                wallet_address={wallet_address}
            />
            <TrendingSection />
        </>
    );

    return (
        <View className="flex-1 bg-[#0F1B2D]">
            <SafeAreaView className="flex-1">
                {loading ? (
                    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
                        <ActivityIndicator size="large" color="#C8E62E" />
                    </View>
                ) : (
                    <Animated.View style={{ flex: 1, opacity: fadeAnim }}>
                        <ExploreSection listHeader={DashboardHeader} />
                    </Animated.View>
                )}
                <BottomNav />
            </SafeAreaView>
        </View>
    );
}