import React, { useEffect, useRef } from 'react';
import { Animated, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AccountHeader } from '../components/HomeComponents/AccountHeader';
import { BalanceCard } from '../components/HomeComponents/BalanceCard';
import { TrendingSection } from '../components/HomeComponents/TrendingSection';
import { ExploreSection } from '../components/HomeComponents/ExploreSection';
import { BottomNav } from '../components/BottomNav';

export default function HomeDashboard({ route }) {
    const { username, wallet_address } = route.params || {};

    const fadeAnim = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        Animated.timing(fadeAnim, {
            toValue: 1,
            duration: 650,
            useNativeDriver: true,
        }).start();
    }, []);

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

                <Animated.View style={{ flex: 1, opacity: fadeAnim }}>
                    <ExploreSection listHeader={DashboardHeader} />
                </Animated.View>

                <BottomNav />
            </SafeAreaView>
        </View>
    );
}