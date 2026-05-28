import React, { useEffect, useRef, useState, useContext } from 'react';
import { 
    Alert, Animated, View, ActivityIndicator, DeviceEventEmitter, Modal, 
    StyleSheet, Image, Text, Platform, TouchableOpacity, ScrollView,
    TouchableWithoutFeedback, Keyboard, Dimensions, PixelRatio 
} from 'react-native';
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
import { useTxPolling } from '../assets/hooks/useTxPolling';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const widthBaseScale = SCREEN_WIDTH / 375;
const heightBaseScale = SCREEN_HEIGHT / 812;

function normalize(size, based = 'width') {
    const newSize = (based === 'height') ? size * heightBaseScale : size * widthBaseScale;
    return Math.round(PixelRatio.roundToNearestPixel(newSize));
}

const wp = (percent) => (percent * SCREEN_WIDTH) / 100;
const hp = (percent) => (percent * SCREEN_HEIGHT) / 100;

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
    
    const [currentPendingId, setCurrentPendingId] = useState(null);
    const [claimingNotifId, setClaimingNotifId] = useState(null);

    const { txStatus, isPolling } = useTxPolling(currentPendingId, !!currentPendingId);

    useEffect(() => {
        if (txStatus) {
            if (txStatus.status === 'success') {
                Alert.alert("Success", `Funds claimed! TX: ${txStatus.tx_hash}`);

                DeviceEventEmitter.emit('REFRESH_BALANCES', true);
                
            } else if (txStatus.status === 'failed') {
                Alert.alert("Claim Failed", txStatus.error || "Unknown error occurred.");
            }

            setCurrentPendingId(null);
            setClaimingNotifId(null);
        }
    }, [txStatus]);

    const handleClaimWrapper = async (selectedTransfer) => {
        const result = await executeClaim(selectedTransfer);
        
        if (result && result.status === 'processing' && result.pending_id) {
            setClaimingNotifId(selectedTransfer.id);
            setCurrentPendingId(result.pending_id);
        }
    };

    const searchResults = useQuickSearch(searchQuery);
    const isDropdownOpen = searchQuery.length >= 3;
    const searchOverlayAnim = useRef(new Animated.Value(0)).current;

    const [isDecrypting, setIsDecrypting] = useState(false);
    const [decryptionProgress, setDecryptionProgress] = useState(0);

    const renderProgressBar = (progress) => {
        const totalBlocks = 20; 
        const filledBlocks = Math.round((progress / 100) * totalBlocks);
        
        if (Platform.OS === 'ios') {
            const emptyBlocks = Math.max(0, totalBlocks - filledBlocks);
            return (
                <Text style={{ fontFamily: 'Courier', fontSize: 18, marginTop: 15 }}>
                    <Text style={{ color: '#C8E62E' }}>{'█'.repeat(filledBlocks)}</Text>
                    <Text style={{ color: '#3D5275' }}>{'█'.repeat(emptyBlocks)}</Text>
                </Text>
            );
        }

        return (
            <View style={{ 
                flexDirection: 'row', 
                marginTop: 15, 
                width: wp(40), 
                height: 15 
            }}>
                {[...Array(totalBlocks)].map((_, i) => (
                    <View 
                        key={i} 
                        style={{
                            flex: 1,
                            backgroundColor: i < filledBlocks ? '#C8E62E' : '#3D5275',
                            marginHorizontal: 1
                        }}
                    />
                ))}
            </View>
        );
    };

    useEffect(() => {
        const subStart = DeviceEventEmitter.addListener('DECRYPT_START', () => {
            setDecryptionProgress(0);
            setIsDecrypting(true);
        });

        const subProgress = DeviceEventEmitter.addListener('DECRYPT_PROGRESS', (prog) => {
            setDecryptionProgress(prog);
        });
        
        const subEnd = DeviceEventEmitter.addListener('DECRYPT_END', () => {
            setTimeout(() => setIsDecrypting(false), 500); 
        });

        return () => {
            subStart.remove();
            subProgress.remove();
            subEnd.remove();
        };
    }, []);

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
                    executeClaim={handleClaimWrapper}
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
                                                        <Text style={{color: 'white', fontSize: Platform.select({ ios: 12, android: normalize(8) }), fontWeight: 'bold'}}>{item.symbol?.[0]?.toUpperCase()}</Text>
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
                    username={username}
                    wallet_address={wallet_address}
                />
                <TrendingSection />
            </View>
        </View>
    ), [username, wallet_address, notifications, hasUnread, clearNotifications, markAsRead, executeClaim, isSearchActive, isDropdownOpen, searchResults]);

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

            <Modal visible={isDecrypting} transparent animationType="fade">
                <View style={styles.loadingContainer}>
                    <Image source={require("../assets/rotating_ethereum_cycle.gif")} style={styles.loadingGif} />
                    <Text style={styles.loadingText}>Decrypting States</Text>
                    <Text style={styles.subText}>This might take some minutes...</Text>
                    {renderProgressBar(decryptionProgress)}
                    <Text style={[styles.subText, { 
                        color: decryptionProgress === 100 ? '#C8E62E' : '#ece5e5', 
                        marginTop: 10,
                        fontSize: Platform.select({ ios: 14, android: normalize(10) }),
                        fontWeight: 'bold'
                    }]}>
                        {decryptionProgress}% COMPLETED
                    </Text>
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
        width: Platform.select({ ios: 150, android: wp(25) }), 
        height: Platform.select({ ios: 150, android: wp(25) })
    },
    loadingText: {
        marginTop: Platform.select({ ios: 20, android: hp(1.5) }),
        color: '#C8E62E',
        fontSize: Platform.select({ ios: 18, android: normalize(12) }), 
        fontWeight: 'bold',
        fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace'
    },
    subText: {
        color: '#ece5e5',
        fontSize: Platform.select({ ios: 12, android: normalize(8) }), 
        marginTop: Platform.select({ ios: 10, android: hp(0.8) }),
        fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace'
    },
    searchDropdown: {
        position: 'absolute',
        top: Platform.select({ ios: 50, android: hp(5.5) }),
        left: Platform.select({ ios: 24, android: wp(6) }),
        right: Platform.select({ ios: 120, android: wp(28) }),
        backgroundColor: 'rgba(18, 30, 52, 0.95)',
        borderWidth: 1,
        borderColor: 'rgba(42, 59, 85, 0.9)',
        borderTopWidth: 0,
        borderBottomLeftRadius: 22.5,
        borderBottomRightRadius: 22.5,
        zIndex: 1000,
        paddingHorizontal: Platform.select({ ios: 16, android: wp(3) }),
        paddingBottom: 8, 
        paddingTop: 4, 
        maxHeight: Platform.select({ ios: 300, android: hp(25) }),
    },
    searchResultItem: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingVertical: Platform.select({ ios: 14, android: hp(1) }),
        borderBottomWidth: 1, 
        borderBottomColor: 'rgba(42, 59, 85, 0.3)',
    },
    resultLeft: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
    },
    resultImage: {
        width: Platform.select({ ios: 32, android: normalize(19) }), 
        height: Platform.select({ ios: 32, android: normalize(19) }),
        borderRadius: 16,
    },
    resultName: {
        color: 'white',
        fontSize: Platform.select({ ios: 14, android: normalize(9) }), 
        fontWeight: 'bold',
    },
    resultSymbol: {
        color: '#8A95A7',
        fontSize: Platform.select({ ios: 11, android: normalize(8) }), 
        marginTop: 2,
    },
    resultPrice: {
        color: '#C8E62E',
        fontSize: Platform.select({ ios: 14, android: normalize(7) }), 
        fontWeight: '600',
    },
    noResultText: {
        color: '#8A95A7',
        textAlign: 'center',
        marginTop: 20,
        marginBottom: 10,
        fontSize: Platform.select({ ios: 13, android: normalize(9) }),
    }
});