import 'react-native-get-random-values';
import { ethers } from 'ethers';
import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { decrypt, encrypt } from 'eciesjs';
import { Platform } from 'react-native';

// byte helper functions
const strip0x = (hex) => hex.trim().replace(/^0x/, '');
 
const hexToBytes = (hex) => {
    const clean = strip0x(hex);
    const out = new Uint8Array(clean.length / 2);
    for (let i = 0; i < clean.length; i += 2) {
        out[i / 2] = parseInt(clean.substring(i, i + 2), 16);
    }
    return out;
};
 
const bytesToHex = (bytes) =>
    Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
 
const stringToBytes = (str) => Uint8Array.from(str, (c) => c.charCodeAt(0));
 
const bytesToString = (bytes) =>
    Array.from(new Uint8Array(bytes), (b) => String.fromCharCode(b)).join('');


const Storage = {
    getItem: (key) =>
        Platform.OS === 'web' ? AsyncStorage.getItem(key) : SecureStore.getItemAsync(key),
    setItem: (key, value) =>
        Platform.OS === 'web' ? AsyncStorage.setItem(key, value) : SecureStore.setItemAsync(key, value),
    deleteItem: (key) =>
        Platform.OS === 'web' ? AsyncStorage.removeItem(key) : SecureStore.deleteItemAsync(key),
};

const isValidKey = (k) => !!k && k !== 'undefined' && k.length >= 60;
 
const walletInfo = (wallet) => ({
    address: wallet.address,
    privateKey: wallet.privateKey,
    publicKey: wallet.publicKey,
});

export const WalletService = {
    // TODO: the master key is bundled into the app (EXPO_PUBLIC_*), so anyone can
    // extract it. Move pool-state decryption to the enclave/backend.
    decryptPoolState: async (encryptedHex) => {
        try {
            const masterKey = strip0x(process.env.EXPO_PUBLIC_MASTER_ENCRYPTION_KEY);
            return JSON.parse(bytesToString(decrypt(masterKey, hexToBytes(encryptedHex))));
        } catch {
            return null;
        }
    },

    encryptDataForAddress: async (dataString, recipientPublicKeyHex) => {
        try {
            let pubKey = strip0x(recipientPublicKeyHex);
            if (pubKey.length === 128) pubKey = '04' + pubKey; 
            return bytesToHex(encrypt(pubKey, stringToBytes(dataString)));
        } catch {
            throw new Error('Encryption failed: Invalid public key format.');
        }
    },

    getWallet: async () => {
        const privateKey = await Storage.getItem('user_private_key');
        if (!isValidKey(privateKey)) return null;
        return walletInfo(new ethers.Wallet(privateKey));
    },

    getOrCreateWallet: async () => {
        const existing = await WalletService.getWallet();
        if (existing) return existing;
 
        const wallet = ethers.Wallet.createRandom();
        await Storage.setItem('user_private_key', wallet.privateKey);
        await Storage.setItem('user_wallet_address', wallet.address);
        return walletInfo(wallet);
    },

    decryptL1Data: async (encryptedHex) => {
        const privateKey = await Storage.getItem('user_private_key');
        if (!privateKey) throw new Error('No valid private key found for decryption');
        return bytesToString(decrypt(strip0x(privateKey), hexToBytes(encryptedHex)));
    },
 
    decryptData: async (encryptedHex) => {
        try {
            return JSON.parse(await WalletService.decryptL1Data(encryptedHex));
        } catch (error) {
            console.error('Decryption or Parsing failed:', error);
            return null;
        }
    },
};