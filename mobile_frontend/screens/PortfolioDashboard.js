import React, { useEffect, useRef } from 'react';
import {Animated, ScrollView, StyleSheet, View} from 'react-native';
import { PortfolioHeader } from '../components/PortofolioComponents/PortfolioHeader';
import { ValueCard } from '../components/PortofolioComponents/ValueCard';
import { QuickActions } from '../components/PortofolioComponents/QuickActions';
import { AssetsList } from '../components/PortofolioComponents/AssetsList';
import { RecentTransactions } from '../components/PortofolioComponents/RecentTransactions';
import { BottomNav } from '../components/BottomNav';
export default function PortfolioDashboard({route}) {
    const { username, wallet_address } = route.params || {};
    const fadeAnim = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        Animated.timing(fadeAnim, {
            toValue: 1,
            duration: 300,
            useNativeDriver: true,
        }).start();
    }, []);

    return (
        <View className="flex-1 bg-[#0F1B2D]">
            <ScrollView>
                <Animated.View style={[styles.container, { opacity: fadeAnim }]}>
                    <PortfolioHeader />
                    <ValueCard />
                    <QuickActions/>
                </Animated.View>
                <AssetsList />
                <RecentTransactions />
            </ScrollView>
            <BottomNav />
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
    },
});