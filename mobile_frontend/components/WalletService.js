import 'react-native-get-random-values';
import { ethers } from 'ethers';
import * as SecureStore from 'expo-secure-store';
import { decrypt } from 'eciesjs';
import { Buffer } from 'buffer';

global.Buffer = global.Buffer || Buffer;

export const WalletService = {
    getOrCreateWallet: async () => {
        let privateKey = await SecureStore.getItemAsync('user_private_key');
        let wallet;

        if (!privateKey || privateKey === "undefined" || privateKey.length < 60) {
            wallet = ethers.Wallet.createRandom();
            privateKey = wallet.privateKey;
            await SecureStore.setItemAsync('user_private_key', privateKey);
            await SecureStore.setItemAsync('user_wallet_address', wallet.address);
        } else {
            try {
                wallet = new ethers.Wallet(privateKey);
            } catch (error) {
                wallet = ethers.Wallet.createRandom();
                privateKey = wallet.privateKey;
                await SecureStore.setItemAsync('user_private_key', privateKey);
                await SecureStore.setItemAsync('user_wallet_address', wallet.address);
            }
        }

        return {
            address: wallet.address,
            privateKey: privateKey,
            publicKey: wallet.publicKey,
        };
    },

    decryptL1Data: async (encryptedHex) => {
        const privateKeyHex = await SecureStore.getItemAsync('user_private_key');
        if (!privateKeyHex || privateKeyHex === "undefined") {
            throw new Error("No valid private key found for decryption");
        }

        try {
            const privKeyBuffer = Buffer.from(privateKeyHex.replace('0x', ''), 'hex');
            const encryptedBuffer = Buffer.from(encryptedHex.replace('0x', ''), 'hex');

            // 1. Decrypt the math
            const decryptedBytes = decrypt(privKeyBuffer, encryptedBuffer);

            // 2. THE FIX: Force it into a proper UTF-8 string, preventing the comma-separated array bug
            const decryptedString = Buffer.from(decryptedBytes).toString('utf-8');

            // 3. Parse the clean JSON
            return JSON.parse(decryptedString);
        } catch (error) {
            console.error("Local Decryption Failed:", error);
            // Return a safe fallback so the app doesn't crash the UI
            return { balance: "0", salt: "0", nonce: 0, cost_basis: "0" };
        }
    }
};