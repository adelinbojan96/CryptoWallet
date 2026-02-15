import { StyleSheet } from 'react-native';
import {createStackNavigator} from "@react-navigation/stack";
import {NavigationContainer} from "@react-navigation/native";
import Login from "./Screens/Login";
import Register from "./Screens/Register";
import CryptoDashboard from "./Screens/CryptoDashboard";
import BiometricTest from "./Screens/BiometricTest";

const Stack = createStackNavigator();

export default function App() {
    return (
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
                    name="CryptoDashboard"
                    component={CryptoDashboard}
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
            </Stack.Navigator>
        </NavigationContainer>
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
