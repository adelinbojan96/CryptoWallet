import React from 'react';
import { View, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AccountHeader } from '../components/AccountHeader';
import { BalanceCard } from '../components/BalanceCard';
import { TrendingSection } from '../components/TrendingSection';
import { ExploreSection } from '../components/ExploreSection';
import { BottomNav } from '../components/BottomNav';

export default function CryptoDashboard({ route }) {
    const { username, wallet_address } = route.params || {};

    return (
        <View className="flex-1 bg-[#0F1B2D]">
            <SafeAreaView className="flex-1">
                <ScrollView
                    className="flex-1"
                    contentContainerStyle={{ paddingBottom: 100 }}
                >
                    <AccountHeader username={username} />
                    <BalanceCard wallet={wallet_address} />
                    <TrendingSection />
                    <ExploreSection />
                </ScrollView>
                <BottomNav />
            </SafeAreaView>
        </View>
    );
}