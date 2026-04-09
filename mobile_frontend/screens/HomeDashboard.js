import React, { useEffect, useRef, useState, useContext } from 'react';
import { Animated, View, ActivityIndicator, DeviceEventEmitter, Modal, StyleSheet, Image, Text, Platform, TouchableOpacity, ScrollView, TouchableWithoutFeedback, Keyboard } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from "@react-navigation/native";

import { AccountHeader } from '../components/HomeComponents/AccountHeader';
import { BalanceCard } from '../components/HomeComponents/BalanceCard';
import { TrendingSection } from '../components/HomeComponents/TrendingSection';
import { ExploreSection } from '../components/HomeComponents/ExploreSection';
import { BottomNav } from '../components/BottomNav';
import { AuthContext } from '../components/AccountDetails';
import { useScrollHandler } from "../assets/hooks/useHooksHandler";
import { useNotificationManager } from '../assets/hooks/useNotificationManager';
import { useQuickSearch } from '../assets/hooks/useQuickSearch';
import { formatCompactNumber } from '../assets/util/Formatter';

export default function HomeDashboard({ route }) {
    const navigation = useNavigation();
    const { username, wallet_address } = route.params || {};
    const { user } = useContext(AuthContext);
    
    const [loading, setLoading] = useState(true);
    const [refreshKey, setRefreshKey] = useState(0);
    const [searchQuery, setSearchQuery] = useState('');
    const [isSearchActive, setIsSearchActive] = useState(false);

    const fadeAnim = useRef(new Animated.Value(0)).current;
    const { handleScroll } = useScrollHandler();
    const { notifications, hasUnread, isProcessing, clearNotifications, markAsRead, executeClaim } = useNotificationManager(user);
    
    const searchResults = useQuickSearch(searchQuery);
    const isDropdownOpen = searchQuery.length >= 3;
    const searchOverlayAnim = useRef(new Animated.Value(0)).current;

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
        if (isDropdownOpen) {
            Animated.timing(searchOverlayAnim, {
                toValue: 1,
                duration: 200,
                useNativeDriver: true,
            }).start();
        } else {
            Animated.timing(searchOverlayAnim, {
                toValue: 0,
                duration: 150,
                useNativeDriver: true,
            }).start();
        }
    }, [isDropdownOpen]);

    useEffect(() => {
        const subscription = DeviceEventEmitter.addListener('REFRESH_BALANCES', () => {
            setRefreshKey(prev => prev + 1);
        });
        return () => subscription.remove();
    }, []);

    const handleSearchSelection = (coin) => {
        DeviceEventEmitter.emit('CLOSE_SEARCH');
        navigation.navigate('CoinView', { coin });
    };

    const DashboardHeader = React.useMemo(() => (
        <View style={{ position: 'relative', zIndex: 1000 }}>
            {isSearchActive && (
                <TouchableWithoutFeedback onPress={() => {
                    DeviceEventEmitter.emit('CLOSE_SEARCH');
                    Keyboard.dismiss();
                }}>
                    <View style={{ position: 'absolute', top: -1000, bottom: -5000, left: -1000, right: -1000, zIndex: 1, backgroundColor: 'transparent' }} />
                </TouchableWithoutFeedback>
            )}

            <View style={{ zIndex: 10 }}>
                <AccountHeader
                    notifications={notifications}
                    hasUnread={hasUnread}
                    clearNotifications={clearNotifications}
                    markAsRead={markAsRead}
                    executeClaim={executeClaim}
                    onSearchChange={setSearchQuery}
                    onSearchFocusChange={setIsSearchActive}
                    isDropdownOpen={isDropdownOpen}
                />

                {isDropdownOpen && (
                    <Animated.View style={[
                        styles.searchDropdown,
                        {
                            opacity: searchOverlayAnim,
                            transform: [{
                                translateY: searchOverlayAnim.interpolate({
                                    inputRange: [0, 1],
                                    outputRange: [-5, 0]
                                })
                            }]
                        }
                    ]}>
                        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                            {searchResults.length === 0 ? (
                                <Text style={styles.noResultText}>No matching assets found.</Text>
                            ) : (
                                searchResults.map((item, index) => {
                                    const isLastItem = index === searchResults.length - 1;
                                    return (
                                        <TouchableOpacity 
                                            key={index} 
                                            style={[
                                                styles.searchResultItem, 
                                                isLastItem && { borderBottomWidth: 0 }
                                            ]}
                                            onPress={() => handleSearchSelection(item)}
                                        >
                                            <View style={styles.resultLeft}>
                                                {item.image ? (
                                                    <Image source={{ uri: item.image }} style={styles.resultImage} />
                                                ) : (
                                                    <View style={[styles.resultImage, { backgroundColor: '#334155', justifyContent: 'center', alignItems: 'center' }]}>
                                                        <Text style={{color: 'white', fontSize: 12, fontWeight: 'bold'}}>{item.symbol?.[0]?.toUpperCase()}</Text>
                                                    </View>
                                                )}
                                                <View>
                                                    <Text style={styles.resultName}>{item.name}</Text>
                                                    <Text style={styles.resultSymbol}>{item.symbol?.toUpperCase()}</Text>
                                                </View>
                                            </View>
                                            <Text style={styles.resultPrice}>
                                                ${formatCompactNumber(item.current_price)}
                                            </Text>
                                        </TouchableOpacity>
                                    );
                                })
                            )}
                        </ScrollView>
                    </Animated.View>
                )}
            </View>

            <View style={{ zIndex: 5 }}>
                <BalanceCard
                    key={`balance_${refreshKey}`}
                    username={username}
                    wallet_address={wallet_address}
                />
                <TrendingSection />
            </View>
        </View>
    ), [username, wallet_address, refreshKey, notifications, hasUnread, clearNotifications, markAsRead, executeClaim, isSearchActive, isDropdownOpen, searchResults]);

    return (
        <View style={{flex: 1, backgroundColor: '#0F1B2D'}}>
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
    },
    searchDropdown: {
        position: 'absolute',
        top: 50,
        left: 24,
        right: 120,
        backgroundColor: 'rgba(18, 30, 52, 0.95)',
        borderWidth: 1,
        borderColor: 'rgba(42, 59, 85, 0.9)',
        borderTopWidth: 0,
        borderBottomLeftRadius: 22.5,
        borderBottomRightRadius: 22.5,
        zIndex: 1000,
        paddingHorizontal: 16,
        paddingBottom: 8, 
        paddingTop: 4, 
        maxHeight: 300,
    },
    searchResultItem: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingVertical: 14,
        borderBottomWidth: 1, 
        borderBottomColor: 'rgba(42, 59, 85, 0.3)',
    },
    resultLeft: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
    },
    resultImage: {
        width: 32,
        height: 32,
        borderRadius: 16,
    },
    resultName: {
        color: 'white',
        fontSize: 14,
        fontWeight: 'bold',
    },
    resultSymbol: {
        color: '#8A95A7',
        fontSize: 11,
        marginTop: 2,
    },
    resultPrice: {
        color: '#C8E62E',
        fontSize: 14,
        fontWeight: '600',
    },
    noResultText: {
        color: '#8A95A7',
        textAlign: 'center',
        marginTop: 20,
        marginBottom: 10,
        fontSize: 13,
    }
});