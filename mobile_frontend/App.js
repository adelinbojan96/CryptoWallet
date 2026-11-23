import 'react-native-gesture-handler';
import 'react-native-get-random-values';
import { StyleSheet, DeviceEventEmitter } from 'react-native';
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { NavigationContainer } from "@react-navigation/native";
import Constants from 'expo-constants';
const isExpoGo = Constants.executionEnvironment === 'storeClient';
const Notifications = isExpoGo ? null : require('expo-notifications');
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import Login from "./screens/Login";
import Register from "./screens/Register";
import HomeDashboard from "./screens/HomeDashboard";
import BiometricTest from "./screens/BiometricTest";
import PortfolioDashboard from './screens/PortfolioDashboard';
import TrendingCoins from './screens/TrendingCoins';
import { AuthProvider } from "./components/AccountDetails";
import Profile from "./screens/Profile";
import CoinView from "./screens/CoinView";
import AllAssets from "./components/PortofolioComponents/AllAssets";
import TransferScreen from "./screens/TransferScreen";
import QRScanner from "./components/TransferComponents/QRScanner";
import QRCodeDisplay from "./components/HomeComponents/QRCodeDisplay";
import { WalletService } from "./components/WalletService";
import AIScreen from "./screens/AIScreen";
import ContactScreen from './screens/ContactScreen';

import { TextEncoder, TextDecoder } from 'text-encoding';
if (typeof global.TextEncoder === 'undefined') {
    global.TextEncoder = TextEncoder;
}
if (typeof global.TextDecoder === 'undefined') {
    global.TextDecoder = TextDecoder;
}

if (Notifications) {
    Notifications.setNotificationHandler({
        handleNotification: async () => ({
            shouldShowAlert: true,
            shouldPlaySound: true,
            shouldSetBadge: true,
        }),
    });
}

const Stack = createNativeStackNavigator();

export default function App() {
    useEffect(() => {
        if (!Notifications) return;
        const processNotificationData = async (data) => {
            if (data && data.type === "PAYMENT_RECEIVED") {
                try {
                    const decryptedPayloadStr = await WalletService.decryptL1Data(data.encrypted_payload);
                    if (decryptedPayloadStr) {
                        const payload = JSON.parse(decryptedPayloadStr);
                        const newNotif = {
                            id: Date.now().toString(),
                            type: 'transfer_request',
                            pending_id: data.pending_id,
                            amount: payload.amount,
                            symbol: payload.symbol,
                            sender_address: data.sender_address,
                            date: new Date().toLocaleString(),
                            read: false,
                            raw_pending_tx: {
                                pending_id: data.pending_id,
                                sender_id: data.sender_id,
                                receiver_id: data.receiver_id,
                                encrypted_payload: data.encrypted_payload,
                                sender_address: data.sender_address,
                                status: "pending"
                            }
                        };

                        const keys = await AsyncStorage.getAllKeys();
                        const userNotifKey = keys.find(k => k.startsWith('notifications_'));

                        if (userNotifKey) {
                            const saved = await AsyncStorage.getItem(userNotifKey);
                            const parsed = saved ? JSON.parse(saved) : [];
                            const exists = parsed.some(n => n.pending_id === data.pending_id);

                            if (!exists) {
                                const updated = [newNotif, ...parsed];
                                await AsyncStorage.setItem(userNotifKey, JSON.stringify(updated));
                                DeviceEventEmitter.emit('REFRESH_NOTIFICATIONS');
                            }
                        }
                    }
                } catch (e) {}
            }
        };

        const backgroundSubscription = Notifications.addNotificationResponseReceivedListener(async (response) => {
            const data = response.notification.request.content.data;
            await processNotificationData(data);
        });

        const foregroundSubscription = Notifications.addNotificationReceivedListener(async (notification) => {
            const data = notification.request.content.data;
            await processNotificationData(data);
        });

        return () => {
            backgroundSubscription.remove();
            foregroundSubscription.remove();
        };
    }, []);

    return (
        // WRAP THE ENTIRE APP HERE with flex: 1
        <GestureHandlerRootView style={{ flex: 1 }}>
            <SafeAreaProvider>
            <AuthProvider>
                <NavigationContainer>
                    <Stack.Navigator>
                        <Stack.Group screenOptions={{ headerShown: false }}>
                            <Stack.Screen name="Login" component={Login} />
                            <Stack.Screen name="Register" component={Register} />
                            <Stack.Screen name="BiometricTest" component={BiometricTest} />
                        </Stack.Group>

                        <Stack.Group
                            screenOptions={{
                                headerShown: false,
                                gestureEnabled: true,
                                gestureDirection: 'vertical',
                                presentation: 'modal'
                            }}
                        >                      
                            <Stack.Screen name="AllAssets" component={AllAssets} />
                            <Stack.Screen name="TrendingCoins" component={TrendingCoins} />
                            <Stack.Screen name="Profile" component={Profile} />
                            <Stack.Screen name="CoinView" component={CoinView} />
                            <Stack.Screen name="QRCodeDisplay" component={QRCodeDisplay} />
                        </Stack.Group>

                        <Stack.Group
                            screenOptions={{
                                headerShown: false,
                                gestureEnabled: false,
                            }}
                        >
                            <Stack.Screen
                                name="HomeDashboard"
                                component={HomeDashboard}
                                options={{ animation: 'none' }}
                            />
                            <Stack.Screen
                                name="PortfolioDashboard"
                                component={PortfolioDashboard}
                                options={{ animation: 'none' }}
                            />
                            <Stack.Screen
                                name="TransferScreen"
                                component={TransferScreen}
                                options={{ animation: 'none' }}
                            />
                            <Stack.Screen 
                                name="QRScanner" 
                                component={QRScanner} 
                                options={{animation: 'none'}} 
                            />
                            <Stack.Screen
                                name="AIScreen"
                                component={AIScreen}
                                options={{ animation: 'none' }}
                            />
                            <Stack.Screen
                                name="ContactScreen"
                                component={ContactScreen}
                                options={{ animation: 'none' }}
                            />
                        </Stack.Group>
                    </Stack.Navigator>
                </NavigationContainer>
            </AuthProvider>
            </SafeAreaProvider>
        </GestureHandlerRootView>
    );
}

export const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#fff',
        alignItems: 'center',
        justifyContent: 'center',
    }
});
