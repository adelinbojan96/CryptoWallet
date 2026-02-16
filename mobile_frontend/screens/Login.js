import {
    StyleSheet,
    View,
    Text,
    TouchableOpacity,
    TextInput,
    Image,
    Keyboard,
    TouchableWithoutFeedback
} from "react-native";
import { useState, useContext } from "react";
import { AuthContext } from "../components/AccountDetails";

export default function Login({navigation}) {
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const { login } = useContext(AuthContext);
    const PYTHON_GATEWAY_SERVER_URL = 'http://192.168.100.36:8088/api/gateway/';

    const handleLogin = async () => {
        if (!username || !password) {
            alert("Please enter both username and password!");
            return;
        }

        const payload = {
            username: username,
            password: password,
        }
        try {
            const response = await fetch(PYTHON_GATEWAY_SERVER_URL + 'login/', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(payload),
            });
            const data = await response.json();

            if (response.ok) {
                if(data.username === username) {
                    await login(data);

                    navigation.navigate('HomeDashboard', {
                        username: data.username,
                        wallet_address: data.wallet_address
                    });
                } else {
                    alert("Invalid credentials. Please try again.");
                }
            } else {
                alert(data.message || "Login failed");
            }
        }
        catch (error) {
            console.error("Network Error:", error);
            alert("Network error: " + error.message);
        }
    }

    return (
        <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
            <View style={styles.container}>
                <Image
                    source={require("../assets/background.png")}
                    style={styles.topRightWave}
                />
                <View style={styles.welcomeView}>
                    <View style={styles.titleContainer}>
                        <Text style={styles.title}>Log  into</Text>
                        <Text style={styles.title}>your  account</Text>
                    </View>
                </View>
                <View style = {styles.middleContainer}>
                    <TextInput
                        style={styles.input}
                        placeholder="Enter username"
                        placeholderTextColor="#4A6A8A"
                        value={username}
                        onChangeText={setUsername}
                        autoCapitalize="none"
                    />
                    <TextInput
                        style={[styles.input, { marginTop: 30 }]}
                        placeholder="Enter password"
                        placeholderTextColor="#4A6A8A"
                        value={password}
                        onChangeText={setPassword}
                        secureTextEntry={true}
                        autoCapitalize="none"
                    />
                </View>

                <View style={styles.loginView}>
                    <TouchableOpacity
                        style = {styles.loginButton}
                        onPress={handleLogin}
                    >
                        <Image
                            source={require("../assets/rotating_ethereum.gif")}
                            style={styles.ethereumIcon}
                        />
                        <Text style={styles.buttonText}>LOG INTO PLATFORM</Text>
                    </TouchableOpacity>
                </View>

                <View style={styles.registerView}>
                    <TouchableOpacity
                        onPress={() => {navigation.navigate('Register')}}
                    >
                        <Text style={styles.registerText}>
                            <Text style={styles.highlightText}>
                                Register here
                            </Text>
                            {' '}if you do not have an account.
                        </Text>
                    </TouchableOpacity>
                </View>
            </View>
        </TouchableWithoutFeedback>
    );
}
const styles = StyleSheet.create({
    container: {
        backgroundColor: '#0F1B2D',
        flex: 1
    },
    topRightWave: {
        position: 'absolute',
        top: 0,
        right: 0,
        width: '100%',
        height: 550,
        resizeMode: 'cover',
        tintColor: '#C8E62E',
        zIndex: 0,
    },
    topRightDesign: {
        position: 'absolute',
        top: -90,
        right: -90,
        width: 250,
        height: 250,
        borderRadius: 140,
        backgroundColor: 'rgba(200, 230, 46, 0.6)',
        zIndex: 0,
    },
    welcomeView:
        {
            alignSelf: 'flex-start',
            paddingTop: 60,
            paddingLeft: 20
        },
    loginView:
        {
            alignItems: 'center',
            marginTop: 90
        },
    registerView:
        {
            alignItems: 'center',
            marginTop: 30
        },
    title: {
        fontSize: 32,
        fontWeight: 'bold',
        color: '#0F1B2D',
        fontFamily: 'Farah',
        marginTop: 16
    },
    highlightText: {
        color: '#C8E62E',
        fontWeight: 'bold',
    },
    titleContainer: {
        paddingHorizontal: 20,
        paddingVertical: 10,
        borderRadius: 2,
        elevation: 10,
    },
    loginButton: {
        width: 200,
        height: 50,
        backgroundColor: '#C8E62E',
        justifyContent: 'center',
        alignItems: 'center',
        flexDirection: 'row',
        borderRadius: 15,
        shadowColor: '#C8E62E',
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: 0.8,
        shadowRadius: 3,
        elevation: 10,
    },
    descriptionContainer: {
        paddingHorizontal: 20,
        color: '#0F1B2D',
        fontSize: 12,
        marginTop: 2,
        paddingRight: 40,
        fontFamily: 'monospace',
    },
    middleContainer: {
        marginTop: 180,
        alignItems: 'center',
    },
    innerHexagon: {
        transform: [{ skewX: '15deg' }],
    },
    textOverlay: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        justifyContent: 'center',
        alignItems: 'center',
        paddingTop: 15
    },
    input: {
        width: '75%',
        height: 50,
        backgroundColor: '#FFFFFF',
        borderRadius: 10,
        color: '#0F1B2D',
        fontSize: 14,
        fontFamily: 'monospace',
        paddingHorizontal: 20,
        elevation: 5,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.25,
        shadowRadius: 3.84,
    },
    googleButton: {
        width: 200,
        height: 50,
        backgroundColor: '#FFFFFF',
        flexDirection: 'row',
        justifyContent: 'center',
        alignItems: 'center',
        borderRadius: 15,
        elevation: 5,
    },
    googleView: {
        alignItems: 'center',
        marginTop: 30
    },
    googleIcon: {
        width: 20,
        height: 20,
        marginRight: 10
    },
    ethereumIcon: {
        width: 30,
        height: 30,
        marginRight: 10
    },
    googleText: {
        color: '#555',
        fontWeight: 'bold',
        fontSize: 14,
        fontFamily: 'monospace',
    },
    registerText:
        {
            color: 'rgba(255,255,255,0.7)',
            fontSize: 12,
            fontFamily: 'monospace',
        },
    buttonText: {
        color: '#0F1B2D',
        fontWeight: '900',
        fontSize: 10,
        fontFamily: 'monospace',
        letterSpacing: 1
    }
});