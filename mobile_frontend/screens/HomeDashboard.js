import React, { useEffect, useRef, useState, useContext } from 'react';
import { Animated, View, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useIsFocused } from '@react-navigation/native'; // Added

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
    const isFocused = useIsFocused();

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

    const DashboardHeader = React.useMemo(() => (
        <View>
            <AccountHeader username={username} />
            <BalanceCard
                username={username}
                wallet_address={wallet_address}
            />
            <TrendingSection />
        </View>
    ), [username, wallet_address]);

    return (
        <View style={{flex: 1, backgroundColor: '#0F1B2D'}}>
            <SafeAreaView style={{flex: 1}}>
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