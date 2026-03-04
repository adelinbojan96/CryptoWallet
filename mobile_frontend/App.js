import 'react-native-get-random-values';

import { StyleSheet } from 'react-native';
import { createStackNavigator, CardStyleInterpolators } from "@react-navigation/stack";
import { NavigationContainer } from "@react-navigation/native";
import Login from "./screens/Login";
import Register from "./screens/Register";
import HomeDashboard from "./screens/HomeDashboard";
import BiometricTest from "./screens/BiometricTest";
import PortfolioDashboard from './screens/PortfolioDashboard';
import TrendingCoins from './screens/TrendingCoins';
import { AuthProvider } from "./components/AccountDetails";
import Profile from "./screens/Profile";
const Stack = createStackNavigator();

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
                            cardStyleInterpolator: CardStyleInterpolators.forVerticalIOS
                        }}
                    >
                        <Stack.Screen name="TrendingCoins" component={TrendingCoins} />
                        <Stack.Screen name="Profile" component={Profile} />
                    </Stack.Group>

                    <Stack.Group
                        screenOptions={{
                            headerShown: false,
                            gestureEnabled: false,
                            animationEnabled: false,
                            cardStyleInterpolator: CardStyleInterpolators.forNoAnimation
                        }}
                    >
                        <Stack.Screen
                            name="HomeDashboard"
                            component={HomeDashboard}
                        />
                        <Stack.Screen
                            name="PortfolioDashboard"
                            component={PortfolioDashboard}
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