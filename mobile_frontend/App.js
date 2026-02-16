import { StyleSheet } from 'react-native';
import {createStackNavigator} from "@react-navigation/stack";
import {NavigationContainer} from "@react-navigation/native";
import Login from "./screens/Login";
import Register from "./screens/Register";
import HomeDashboard from "./screens/HomeDashboard";
import BiometricTest from "./screens/BiometricTest";
import PortfolioDashboard from './screens/PortfolioDashboard';
import {AuthProvider} from "./components/AccountDetails";

const Stack = createStackNavigator();

export default function App() {
    return (
        <AuthProvider>
            <NavigationContainer>
                <Stack.Navigator>
                    <Stack.Screen
                        name="Login"
                        component={Login}
                        options={{ headerShown: false }}
                    />
                    <Stack.Screen
                        name="Register"
                        component={Register}
                        options={{ headerShown: false }}
                    />
                    <Stack.Screen
                        name="HomeDashboard"
                        component={HomeDashboard}
                        options={{
                            headerShown: false,
                            gestureEnabled: false}}
                    />
                    <Stack.Screen
                        name="BiometricTest"
                        component={BiometricTest}
                        options={{
                            headerShown: false}}
                    />
                    <Stack.Screen
                        name = "PortfolioDashboard"
                        component = {PortfolioDashboard}
                        options={{
                            headerShown: false}}
                    />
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
