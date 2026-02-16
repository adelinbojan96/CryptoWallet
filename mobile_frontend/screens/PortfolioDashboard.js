import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet } from 'react-native';
import { PortfolioHeader } from '../components/PortofolioComponents/PortfolioHeader';
import { ValueCard } from '../components/PortofolioComponents/ValueCard';
import { QuickActions } from '../components/PortofolioComponents/QuickActions';
import { AssetsList } from '../components/PortofolioComponents/AssetsList';
import { RecentTransactions } from '../components/PortofolioComponents/RecentTransactions';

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
        <Animated.View style={[styles.container, { opacity: fadeAnim }]}>
            <PortfolioHeader />
            <ValueCard />
            <QuickActions/>
            <AssetsList />
            <RecentTransactions />
        </Animated.View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
    },
});