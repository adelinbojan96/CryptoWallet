import React, { useState, useRef } from "react";
import {
    StyleSheet,
    View,
    Text,
    TextInput,
    TouchableOpacity,
    Image,
    Keyboard,
    TouchableWithoutFeedback,
    ScrollView,
    Alert,
    Dimensions
} from "react-native";

import { CameraView, useCameraPermissions } from 'expo-camera';
import 'react-native-get-random-values';
import { ethers } from 'ethers';
import * as SecureStore from 'expo-secure-store';
import * as LocalAuthentication from 'expo-local-authentication';

const { width, height } = Dimensions.get('window');

export default function RegisterOCR({ navigation }) {
    const [step, setStep] = useState(1);

    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [email, setEmail] = useState('');
    const [fullName, setFullName] = useState('');
    const [phone, setPhone] = useState('');

    const [isCameraLoading, setIsCameraLoading] = useState(false);
    const [loadingMessage, setLoadingMessage] = useState("Initializing...");

    const [permission, requestPermission] = useCameraPermissions();

    const cameraRef = useRef(null);
    const [photos, setPhotos] = useState({ face: null, idFront: null, idBack: null });

    const cameraFacing = step === 3 ? 'front' : 'back';

    const BASE_URL = 'http://192.168.100.36:8088';
    const PYTHON_GATEWAY_SERVER_URL = `${BASE_URL}/api/gateway/`;
    const VERIFICATION_SERVER_URL = `${BASE_URL}/api/gateway/verify-identity/`;

    const handleTestMode = () => {
        navigation.navigate('BiometricTest');
    };

    const handleStartRegistration = async () => {
        if (!username || !password || !confirmPassword || !email || !fullName || !phone) {
            Alert.alert("Missing Fields", "Please fill in all fields to proceed.");
            return;
        }

        if (password !== confirmPassword) {
            Alert.alert("Error", "Passwords do not match!");
            return;
        }
        const permissionResponse = await requestPermission();

        if (permissionResponse.status !== 'granted') {
            Alert.alert("Permission Denied", "Camera access is required for KYC verification.");
            return;
        }

        setStep(2);
    };

    const handleBiometricStep = async () => {
        const hasHardware = await LocalAuthentication.hasHardwareAsync();

        const result = await LocalAuthentication.authenticateAsync({
            promptMessage: 'Secure your new Wallet',
            fallbackLabel: 'Use Passcode'
        });

        if (result.success || !hasHardware) {
            try {
                setLoadingMessage("Securing Wallet...");
                setIsCameraLoading(true);

                setTimeout(async () => {
                    const wallet = ethers.Wallet.createRandom();
                    console.log("Generated Wallet Address:", wallet.address);

                    await SecureStore.setItemAsync('user_private_key', wallet.privateKey);
                    await SecureStore.setItemAsync('user_wallet_address', wallet.address);

                    setIsCameraLoading(false);
                    setStep(3);
                }, 100);

            } catch (error) {
                setIsCameraLoading(false);
                console.error(error);
                Alert.alert("Error", "Could not generate wallet.");
            }
        } else {
            Alert.alert("Authentication Failed", "Biometric verification is required.");
        }
    };

    const takePicture = async () => {
        if (cameraRef.current) {
            const photo = await cameraRef.current.takePictureAsync({ quality: 0.5 });

            if (step === 3) {
                setPhotos(prev => ({ ...prev, face: photo.uri }));
                Alert.alert("Face Captured", "Now please scan the FRONT of your ID.");
                setStep(4);
            } else if (step === 4) {
                setPhotos(prev => ({ ...prev, idFront: photo.uri }));
                Alert.alert("Front Captured", "Now flip your ID and scan the BACK.");
                setStep(5);
            } else if (step === 5) {
                setPhotos(prev => ({ ...prev, idBack: photo.uri }));
                await handleFinalRegistration();
            }
        }
    };

    const handleFinalRegistration = async () => {
        setLoadingMessage("Verifying Identity...");
        setIsCameraLoading(true);

        try {
            const formData = new FormData();

            formData.append('selfie', {
                uri: photos.face,
                name: 'selfie.jpg',
                type: 'image/jpeg',
            });
            formData.append('id_card', {
                uri: photos.idFront,
                name: 'id_card.jpg',
                type: 'image/jpeg',
            });
            const verificationResponse = await fetch(VERIFICATION_SERVER_URL, {
                method: 'POST',
                headers: {
                    'Content-Type': 'multipart/form-data',
                },
                body: formData,
            });

            const verificationResult = await verificationResponse.json();

            if (!verificationResult.success) {
                setIsCameraLoading(false);
                const errorMsg = verificationResult.errors?.join('\n') || "Identity check failed.";
                Alert.alert("Verification Failed", errorMsg);
                return;
            }

            const walletAddress = await SecureStore.getItemAsync('user_wallet_address');

            const registerPayload = {
                username: username,
                password: password,
                email: email,
                full_name: fullName,
                phone: phone,
                wallet_address: walletAddress,
                cnp: verificationResult.cnp,
                document_id: "Verified ID"
            };

            const registerResponse = await fetch(PYTHON_GATEWAY_SERVER_URL + 'register/', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(registerPayload),
            });

            const data = await registerResponse.json();

            setIsCameraLoading(false);

            if (registerResponse.ok) {
                console.log("Success:", data);
                navigation.replace('CryptoDashboard', {
                    username: data.username,
                    wallet_address: data.wallet_address
                });
                Alert.alert(
                    "Identity Verified",
                    `Match: ${verificationResult.match_percentage}\nAge: ${verificationResult.age}\n\nAccount Created Successfully!`
                );
            } else {
                console.error("Server Error:", data);
                Alert.alert("Registration Failed", JSON.stringify(data));
                setStep(1);
            }
        } catch (error) {
            setIsCameraLoading(false);
            console.error(error);
            Alert.alert("Network Error", error.message);
        }
    };

    const renderLoadingOverlay = () => (
        <View style={styles.loadingContainer}>
            <Image
                source={require("../assets/rotating_ethereum_cycle.gif")}
                style={styles.loadingGif}
            />
            <Text style={styles.loadingText}>
                {loadingMessage}
            </Text>
        </View>
    );

    const renderCameraOverlay = () => {
        const isFace = step === 3;
        const title = isFace ? "Facial Verification" : (step === 4 ? "Scan ID Front" : "Scan ID Back");
        const subtitle = isFace ? "Position your face inside the circle" : "Align your ID card within the frame";

        return (
            <View style={styles.cameraOverlay}>

                <View style={styles.cameraHeader}>
                    <Text style={styles.cameraTitle}>{title}</Text>
                    <Text style={styles.cameraSubtitle}>{subtitle}</Text>
                </View>

                <View style={styles.maskContainer}>
                    {isFace ? (
                        <View style={styles.circleMask} />
                    ) : (
                        <View style={styles.rectMask} />
                    )}
                </View>

                <View style={styles.cameraFooter}>
                    <TouchableOpacity style={styles.captureButton} onPress={takePicture}>
                        <View style={styles.captureInner} />
                    </TouchableOpacity>
                </View>
            </View>
        );
    };

    if (step >= 3) {
        if (!permission || !permission.granted) {
            return (
                <View style={styles.container}>
                    <Text style={{color:'white', marginTop:100}}>Waiting for Camera Permission...</Text>
                </View>
            );
        }
        return (
            <View style={{ flex: 1, backgroundColor: '#0F1B2D' }}>
                <CameraView
                    style={{ flex: 1 }}
                    facing={cameraFacing}
                    ref={cameraRef}
                    onCameraReady={() => {

                        if (loadingMessage === "Initializing...") {
                            setIsCameraLoading(false);
                        }
                    }}
                >
                    {renderCameraOverlay()}
                </CameraView>

                {isCameraLoading && renderLoadingOverlay()}
            </View>
        );
    }

    return (
        <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
            <View style={styles.container}>
                <Image
                    source={require("../assets/background_register.png")}
                    style={styles.topRightWave}
                />

                <View style={styles.titleContainer}>
                    <Text style={styles.title}>Register Account</Text>
                </View>

                {step === 1 && (
                    <>
                        <View style={styles.spacer} />
                        <View style={styles.scrollWindow}>
                            <ScrollView
                                persistentScrollbar={true}
                                indicatorStyle="black"
                                contentContainerStyle={styles.scrollContent}
                            >
                                <TextInput style={styles.input} placeholder="Enter full name" placeholderTextColor="#4A6A8A" value={fullName} onChangeText={setFullName} />
                                <TextInput style={styles.input} placeholder="Enter username" placeholderTextColor="#4A6A8A" value={username} onChangeText={setUsername} autoCapitalize="none" />
                                <TextInput style={styles.input} placeholder="Enter password" placeholderTextColor="#4A6A8A" value={password} onChangeText={setPassword} secureTextEntry={true} autoCapitalize="none" />
                                <TextInput style={styles.input} placeholder="Confirm password" placeholderTextColor="#4A6A8A" value={confirmPassword} onChangeText={setConfirmPassword} secureTextEntry={true} autoCapitalize="none" />
                                <TextInput style={styles.input} placeholder="Enter email" placeholderTextColor="#4A6A8A" value={email} onChangeText={setEmail} autoCapitalize="none" />
                                <TextInput style={styles.input} placeholder="Enter phone number" placeholderTextColor="#4A6A8A" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
                            </ScrollView>
                        </View>
                        <View style={styles.registerView}>
                            <TouchableOpacity style={styles.registerButton} onPress={handleStartRegistration}>
                                <Image source={require("../assets/rotating_ethereum.gif")} style={styles.ethereumIcon} />
                                <Text style={styles.buttonText}>REGISTER ACCOUNT</Text>
                            </TouchableOpacity>

                            <TouchableOpacity onPress={handleTestMode} style={{ marginTop: 20 }}>
                                <Text style={{ color: '#C8E62E', textDecorationLine: 'underline' }}>
                                    [DEV] Test Biometric Evaluation
                                </Text>
                            </TouchableOpacity>
                        </View>
                    </>
                )}

                {step === 2 && (
                    <View style={styles.bioContainer}>
                        <Text style={styles.bioText}>
                            We will now generate your Blockchain Wallet.
                            Biometric authentication is required to check if it's really you and to securely store your private key in the device's secure storage.
                            You will be required to take a picture of your face and of your ID (front and back) for identity verification.
                        </Text>
                        <TouchableOpacity style={styles.registerButton} onPress={handleBiometricStep}>
                            <Image source={require("../assets/rotating_ethereum.gif")} style={styles.ethereumIcon} />
                            <Text style={styles.buttonText}>SECURE WALLET</Text>
                        </TouchableOpacity>
                    </View>
                )}

                {isCameraLoading && renderLoadingOverlay()}
            </View>
        </TouchableWithoutFeedback>
    );
}

export const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#0F1B2D',
        alignItems: 'center',
    },
    spacer: {
        paddingTop: 150
    },
    scrollWindow: {
        height: 300,
        width: '100%',
    },
    scrollContent: {
        alignItems: 'center',
        paddingBottom: 20,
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

    registerButton: {
        width: 220,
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
    titleContainer: {
        paddingHorizontal: 20,
        paddingVertical: 10,
        borderRadius: 2,
        elevation: 10,
    },
    title: {
        fontSize: 30,
        fontWeight: 'bold',
        color: '#0F1B2D',
        marginTop: 90,
        fontFamily: 'Farah'
    },
    registerView: {
        alignItems: 'center',
        marginTop: 30
    },
    input: {
        width: '75%',
        height: 50,
        backgroundColor: '#FFFFFF',
        borderRadius: 10,
        marginTop: 20,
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
    ethereumIcon: {
        width: 30,
        height: 30,
        marginRight: 10
    },
    buttonText: {
        color: '#0F1B2D',
        fontWeight: '900',
        fontSize: 10,
        fontFamily: 'monospace',
        letterSpacing: 1
    },


    bioContainer: {
        marginTop: 150,
        alignItems: 'center',
        paddingHorizontal: 30
    },
    bioText: {
        color: 'white',
        textAlign: 'center',
        marginBottom: 30,
        fontSize: 16,
        fontFamily: 'monospace',
        lineHeight: 24
    },

    cameraOverlay: {
        flex: 1,
        backgroundColor: 'transparent',
    },
    cameraHeader: {
        flex: 0.2,
        backgroundColor: 'rgba(0,0,0,0.5)',
        justifyContent: 'center',
        alignItems: 'center',
        paddingTop: 40
    },
    cameraTitle: {
        color: '#C8E62E',
        fontSize: 24,
        fontWeight: 'bold'
    },
    cameraSubtitle: {
        color: 'white',
        fontSize: 14,
        marginTop: 5
    },
    maskContainer: {
        flex: 0.6,
        justifyContent: 'center',
        alignItems: 'center',
        borderColor: 'rgba(0,0,0,0.5)',
        borderWidth: 0,
    },
    cameraFooter: {
        flex: 0.2,
        backgroundColor: 'rgba(0,0,0,0.5)',
        justifyContent: 'center',
        alignItems: 'center'
    },

    circleMask: {
        width: 300,
        height: 300,
        borderRadius: 150,
        borderWidth: 4,
        borderColor: '#C8E62E',
        backgroundColor: 'transparent'
    },
    rectMask: {
        width: width * 0.9,
        height: (width * 0.9) / 1.58,
        borderWidth: 4,
        borderColor: '#C8E62E',
        borderRadius: 10,
        backgroundColor: 'transparent'
    },
    captureButton: {
        width: 80,
        height: 80,
        borderRadius: 40,
        backgroundColor: 'rgba(255,255,255,0.3)',
        justifyContent: 'center',
        alignItems: 'center'
    },
    captureInner: {
        width: 60,
        height: 60,
        borderRadius: 30,
        backgroundColor: 'white'
    },
    loadingContainer: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: '#0F1B2D',
        justifyContent: 'center',
        alignItems: 'center',
        zIndex: 999
    },
    loadingGif: {
        width: 200,
        height: 200,
    },
    loadingText: {
        marginTop: 25,
        color: '#ece5e5',
        fontSize: 18,
        fontFamily: 'monospace'
    },
});