import AsyncStorage from '@react-native-async-storage/async-storage';

export const WalletCache = {
    getOrDecrypt: async (key, encryptedHex, decryptFn) => {
        if (!encryptedHex) return { balance: "0", salt: "0", nonce: 0, cost_basis: "0" };

        const cacheKey = `decrypted_data_${key}`;
        const hashKey = `encrypted_hash_${key}`;

        try {
            const savedHash = await AsyncStorage.getItem(hashKey);
            if (savedHash === encryptedHex) {
                const cachedData = await AsyncStorage.getItem(cacheKey);
                if (cachedData) {
                    return JSON.parse(cachedData);
                }
            }

            const decryptedValue = await decryptFn(encryptedHex);

            let freshData = decryptedValue;
            if (typeof decryptedValue === 'string') {
                try {
                    freshData = JSON.parse(decryptedValue);
                } catch (e) {
                    freshData = { balance: "0", salt: "0", nonce: 0, cost_basis: "0" };
                }
            }

            await AsyncStorage.setItem(hashKey, encryptedHex);
            await AsyncStorage.setItem(cacheKey, JSON.stringify(freshData));

            return freshData;
        } catch (error) {
            return { balance: "0", salt: "0", nonce: 0, cost_basis: "0" };
        }
    },

    delete: async (key) => {
        try {
            await AsyncStorage.removeItem(`decrypted_data_${key}`);
            await AsyncStorage.removeItem(`encrypted_hash_${key}`);
        } catch (e) {}
    }
};