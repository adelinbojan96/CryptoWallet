import React, { useEffect, useRef, useState, useContext } from 'react';
import { Animated, ScrollView, View, ActivityIndicator, StyleSheet } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { PortfolioHeader } from '../components/PortofolioComponents/PortfolioHeader';
import { ValueCard } from '../components/PortofolioComponents/ValueCard';
import { QuickActions } from '../components/PortofolioComponents/QuickActions';
import { AssetsList } from '../components/PortofolioComponents/AssetsList';
import { RecentTransactions } from '../components/PortofolioComponents/RecentTransactions';
import { BottomNav } from '../components/BottomNav';
import { AuthContext } from '../components/AccountDetails';

export default function PortfolioDashboard() {
    const { user } = useContext(AuthContext);
    const [portfolioData, setPortfolioData] = useState(null);
    const [loading, setLoading] = useState(true);
    const fadeAnim = useRef(new Animated.Value(0)).current;
    const isFocused = useIsFocused();

    const fetchPortfolio = async () => {
        if (!user || !user.id) {
            setLoading(false);
            return;
        }
        try {
            const response = await fetch(`http://100.126.72.9:8088/api/gateway/currencies/${user.id}/`);
            const data = await response.json();

            if (data.status === "success") {
                setPortfolioData(data);
            } else {
                console.log("BACKEND ERROR:", data.message);
            }
        } catch (error) {
            console.log("Network/Fetch error:", error);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (isFocused && user?.id) {
            if (!portfolioData) {
                setLoading(true);
            }
            fetchPortfolio();
        }
    }, [isFocused, user]);

    useEffect(() => {
        if (!loading) {
            Animated.timing(fadeAnim, {
                toValue: 1,
                duration: 300,
                useNativeDriver: true,
            }).start();
        }
    }, [loading]);

    return (
        <View style={{ flex: 1, backgroundColor: '#0F1B2D' }}>
            {loading ? (
                <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
                    <ActivityIndicator size="large" color="#C8E62E" />
                </View>
            ) : (
                <ScrollView contentContainerStyle={{ flexGrow: 1, paddingBottom: 20 }}>
                    <Animated.View style={{ opacity: fadeAnim }}>
                        <ValueCard data={portfolioData} />
                        <QuickActions />
                    </Animated.View>
                    <AssetsList data={portfolioData} />
                    <RecentTransactions />
                </ScrollView>
            )}
            <BottomNav />
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
    },
});