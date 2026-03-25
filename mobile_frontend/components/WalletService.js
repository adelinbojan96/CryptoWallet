import 'react-native-get-random-values';
import { ethers } from 'ethers';
import * as SecureStore from 'expo-secure-store';
import {decrypt, encrypt} from 'eciesjs';
import { Buffer } from 'buffer';

global.Buffer = global.Buffer || Buffer;

export const WalletService = {

    /**
     * Encrypts a payload for a specific recipient using their public key.
     * @param {string} dataString - The JSON stringified payload.
     * @param {string} recipientPublicKeyHex - The recipient's public key (with or without '0x').
     * @returns {string} - The encrypted payload in hex format.
     */
    encryptDataForAddress: async (dataString, recipientPublicKeyHex) => {
        try {
            // public key doesn't have the '0x' prefix for eciesjs
            const cleanPubKey = recipientPublicKeyHex.replace('0x', '');
            const dataBuffer = Buffer.from(dataString, 'utf-8');
            // ECIES encrption using the recipient's public key
            const encryptedBuffer = encrypt(cleanPubKey, dataBuffer);

            return encryptedBuffer.toString('hex');
        } catch (error) {
            console.error("WalletService: Error encrypting payload for recipient", error);
            throw new Error("Encryption failed. Invalid public key format.");
        }
    },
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

            const decryptedBytes = decrypt(privKeyBuffer, encryptedBuffer);
            const decryptedString = Buffer.from(decryptedBytes).toString('utf-8');

            return JSON.parse(decryptedString);
        } catch (error) {
            console.error("Local Decryption Failed:", error);

            return null;
        }
    }
};