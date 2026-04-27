import { ethers } from 'ethers';
import { Alert } from 'react-native';

export const useRelayerManager = () => {
    const signAndSendToRelayer = async (payload, privateKey, endpoint) => {
        try {
            const wallet = new ethers.Wallet(privateKey);
            const messageToSign = `RELAYER_OP:${payload.s_id}:${payload.r_id}:${Date.now()}`;
            const signature = await wallet.signMessage(messageToSign);

            const response = await fetch(`${process.env.EXPO_PUBLIC_GATEWAY_URL}${endpoint}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    data: payload,
                    signature: signature,
                    signed_message: messageToSign
                })
            });

            const result = await response.json();
            if (!response.ok) throw new Error(result.message || "Relayer error");

            return result;
        } catch (error) {
            console.error("Relayer Hook Error:", error);
            Alert.alert("Tranzacție eșuată", error.message);
            return null;
        }
    };

    return { signAndSendToRelayer };
};