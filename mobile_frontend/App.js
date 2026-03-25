import 'react-native-get-random-values';
import { StyleSheet } from 'react-native';
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { NavigationContainer } from "@react-navigation/native";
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

const Stack = createNativeStackNavigator();

export default function App() {
    return (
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
                    </Stack.Group>
                </Stack.Navigator>
            </NavigationContainer>
        </AuthProvider>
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