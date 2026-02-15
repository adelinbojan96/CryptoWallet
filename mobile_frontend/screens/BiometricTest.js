import React, { useState, useRef } from "react";
import {
    StyleSheet,
    View,
    Text,
    TouchableOpacity,
    Image,
    ScrollView,
    Alert,
    Dimensions
} from "react-native";
import { CameraView, useCameraPermissions } from 'expo-camera';

const { width } = Dimensions.get('window');

export default function BiometricTest() {
    // Steps: 1 = Selfie, 2 = ID Front, 3 = Results
    const [step, setStep] = useState(1);
    const [photos, setPhotos] = useState({ face: null, idFront: null });
    const [logs, setLogs] = useState([]);
    const [isLoading, setIsLoading] = useState(false);

    const [permission, requestPermission] = useCameraPermissions();
    const cameraRef = useRef(null);

    // IP Configuration
    const BASE_URL = 'http://192.168.100.36:8088';
    const VERIFICATION_SERVER_URL = `${BASE_URL}/api/v1/extract-id/`;

    const addLog = (message) => {
        const timestamp = new Date().toLocaleTimeString();
        setLogs(prev => [`[${timestamp}] ${message}`, ...prev]);
        console.log(`[BiometricTest] ${message}`);
    };

    const takePicture = async () => {
        if (cameraRef.current) {
            const photo = await cameraRef.current.takePictureAsync({ quality: 0.5 });

            if (step === 1) {
                setPhotos(prev => ({ ...prev, face: photo.uri }));
                addLog("Captured Selfie");
                setStep(2); // Move to ID
            } else if (step === 2) {
                setPhotos(prev => ({ ...prev, idFront: photo.uri }));
                addLog("Captured ID Card");
                // Immediately trigger verification after ID capture
                await runVerification(photos.face, photo.uri);
            }
        }
    };

    const runVerification = async (faceUri, idUri) => {
        setStep(3); // Show Logs Screen
        setIsLoading(true);
        addLog("Preparing FormData...");

        try {
            const formData = new FormData();

            // Append Selfie
            formData.append('selfie', {
                uri: faceUri,
                name: 'selfie.jpg',
                type: 'image/jpeg',
            });
            addLog("Appended selfie.jpg");

            // Append ID
            formData.append('id_card', {
                uri: idUri,
                name: 'id_card.jpg',
                type: 'image/jpeg',
            });
            addLog("Appended id_card.jpg");

            addLog(`Sending POST to ${VERIFICATION_SERVER_URL}`);

            const response = await fetch(VERIFICATION_SERVER_URL, {
                method: 'POST',
                headers: {
                    'Content-Type': 'multipart/form-data',
                },
                body: formData,
            });

            addLog(`Response Status: ${response.status}`);

            const result = await response.json();
            addLog("Response Data Received:");
            addLog(JSON.stringify(result, null, 2));

            if (response.ok) {
                addLog("--- VERIFICATION RESULT ---");
                addLog(`Face Match: ${result.face_match}`);
                addLog(`Confidence: ${result.match_percentage}`);
                addLog(`Calculated Age: ${result.age}`);
                addLog(`Adult Status: ${result.is_adult}`);
                if (result.cnp) addLog(`Extracted CNP: ${result.cnp}`);
            } else {
                addLog("--- SERVER ERROR ---");
                addLog(result.error || "Unknown Error");
            }

        } catch (error) {
            addLog("--- NETWORK ERROR ---");
            addLog(error.message);
        } finally {
            setIsLoading(false);
        }
    };

    const resetTest = () => {
        setStep(1);
        setPhotos({ face: null, idFront: null });
        setLogs([]);
    };

    // --- RENDER HELPERS ---

    if (!permission) return <View />;
    if (!permission.granted) {
        return (
            <View style={styles.container}>
                <Text style={{color:'white'}}>Camera permission required.</Text>
                <TouchableOpacity onPress={requestPermission} style={styles.btn}>
                    <Text style={styles.btnText}>Grant Permission</Text>
                </TouchableOpacity>
            </View>
        );
    }

    if (step === 3) {
        return (
            <View style={styles.container}>
                <Text style={styles.header}>Test Results</Text>
                <ScrollView style={styles.logBox}>
                    {isLoading && <Text style={styles.loadingText}>Processing...</Text>}
                    {logs.map((log, index) => (
                        <Text key={index} style={styles.logText}>{log}</Text>
                    ))}
                </ScrollView>
                <TouchableOpacity onPress={resetTest} style={styles.btn}>
                    <Text style={styles.btnText}>Run New Test</Text>
                </TouchableOpacity>
            </View>
        );
    }

    // Camera View (Step 1 & 2)
    const isSelfie = step === 1;
    return (
        <View style={styles.container}>
            <CameraView
                style={{ flex: 1 }}
                facing={isSelfie ? 'front' : 'back'}
                ref={cameraRef}
            >
                <View style={styles.overlay}>
                    <Text style={styles.stepText}>
                        {isSelfie ? "Step 1: Take Selfie" : "Step 2: Scan ID Front"}
                    </Text>
                    <View style={styles.mask} />
                    <TouchableOpacity onPress={takePicture} style={styles.captureBtn}>
                        <View style={styles.innerBtn} />
                    </TouchableOpacity>
                </View>
            </CameraView>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#0F1B2D', paddingTop: 50 },
    header: { color: 'white', fontSize: 24, textAlign: 'center', marginBottom: 20, fontWeight: 'bold' },
    logBox: { flex: 1, padding: 15, backgroundColor: '#00000050' },
    logText: { color: '#00ff00', fontFamily: 'monospace', marginBottom: 5, fontSize: 12 },
    loadingText: { color: '#C8E62E', textAlign: 'center', marginBottom: 10, fontWeight: 'bold' },
    btn: { backgroundColor: '#C8E62E', padding: 15, margin: 20, borderRadius: 10, alignItems: 'center' },
    btnText: { color: '#0F1B2D', fontWeight: 'bold' },

    // Camera Styles
    overlay: { flex: 1, justifyContent: 'space-between', alignItems: 'center', paddingVertical: 50 },
    stepText: { color: 'white', fontSize: 20, fontWeight: 'bold', backgroundColor: '#00000080', padding: 10, borderRadius: 5 },
    mask: { width: 300, height: 300, borderWidth: 2, borderColor: '#C8E62E', backgroundColor: 'transparent' },
    captureBtn: { width: 80, height: 80, borderRadius: 40, backgroundColor: 'rgba(255,255,255,0.3)', justifyContent: 'center', alignItems: 'center' },
    innerBtn: { width: 60, height: 60, borderRadius: 30, backgroundColor: 'white' }
});