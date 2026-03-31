import 'react-native-get-random-values';
import { ethers } from 'ethers';
import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { decrypt, encrypt } from 'eciesjs';
import { Platform } from 'react-native';

const hexToUint8Array = (hex) => {
    const cleanHex = hex.replace(/^0x/, '');
    const array = new Uint8Array(cleanHex.length / 2);
    for (let i = 0; i < cleanHex.length; i += 2) {
        array[i / 2] = parseInt(cleanHex.substring(i, i + 2), 16);
    }
    return array;
};

const stringToUint8Array = (str) => {
    const arr = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i++) {
        arr[i] = str.charCodeAt(i);
    }
    return arr;
};

const Storage = {
    getItem: async (key) => {
        if (Platform.OS === 'web') return await AsyncStorage.getItem(key);
        return await SecureStore.getItemAsync(key);
    },
    setItem: async (key, value) => {
        if (Platform.OS === 'web') await AsyncStorage.setItem(key, value);
        else await SecureStore.setItemAsync(key, value);
    },
    deleteItem: async (key) => {
        if (Platform.OS === 'web') await AsyncStorage.removeItem(key);
        else await SecureStore.deleteItemAsync(key);
    }
};

export const WalletService = {
    encryptDataForAddress: async (dataString, recipientPublicKeyHex) => {
        try {
            let cleanPubKey = recipientPublicKeyHex.trim().replace(/^0x/, '');
            // ECIES requires an uncompressed public keyc -> force the '04' prefix if it was truncated.
            if (cleanPubKey.length === 128) {
                cleanPubKey = '04' + cleanPubKey;
            }

            // pass pure Uint8Array to prevent buffer collision mangling
            const dataUint8 = stringToUint8Array(dataString);

            const encryptedBytes = encrypt(cleanPubKey, dataUint8);

            // extract the hex directly from the resulting array
            return Array.from(encryptedBytes).map(b => b.toString(16).padStart(2, '0')).join('');
        } catch (error) {
            throw new Error("Encryption failed: Invalid public key format.");
        }
    },

    getOrCreateWallet: async () => {
        let privateKey = await Storage.getItem('user_private_key');
        let wallet;

        if (!privateKey || privateKey === "undefined" || privateKey.length < 60) {
            wallet = ethers.Wallet.createRandom();
            privateKey = wallet.privateKey;
            await Storage.setItem('user_private_key', privateKey);
            await Storage.setItem('user_wallet_address', wallet.address);
        } else {
            wallet = new ethers.Wallet(privateKey);
        }

        return {
            address: wallet.address,
            privateKey: privateKey,
            publicKey: wallet.publicKey,
        };
    },

    decryptL1Data: async (encryptedHex) => {
        const privateKeyHex = await Storage.getItem('user_private_key');
        if (!privateKeyHex) {
            throw new Error("No valid private key found for decryption");
        }

        try {
            const privKeyClean = privateKeyHex.trim().replace(/^0x/, '');
            const encryptedStr = encryptedHex.trim().replace(/^0x/, '');

            // pass pure Uint8Array to prevent buffer collision mangling
            const encryptedUint8 = hexToUint8Array(encryptedStr);

            // eciesjs accepts (string, Uint8Array) flawlessly
            const decryptedBytes = decrypt(privKeyClean, encryptedUint8);

            // reconstruct the string manually to avoid prototype issues
            const decArray = new Uint8Array(decryptedBytes);
            let str = '';
            for (let i = 0; i < decArray.length; i++) {
                str += String.fromCharCode(decArray[i]);
            }
            return str;
        } catch (error) {
            throw error;
        }
    }
};