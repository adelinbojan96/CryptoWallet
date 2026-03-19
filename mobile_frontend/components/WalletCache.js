import AsyncStorage from '@react-native-async-storage/async-storage';

export const WalletCache = {
    /**
     * @param {string} key - Identificator unic (ex: `usd_bal_${userId}` sau `token_${tokenId}`)
     * @param {string} encryptedHex - String-ul hex primit de la server
     * @param {function} decryptFn - Referință către WalletService.decryptL1Data
     */
    getOrDecrypt: async (key, encryptedHex, decryptFn) => {
        if (!encryptedHex) return { balance: "0", salt: "0", nonce: 0, cost_basis: "0" };

        const cacheKey = `decrypted_data_${key}`;
        const hashKey = `encrypted_hash_${key}`;

        try {
            const savedHash = await AsyncStorage.getItem(hashKey);
            if (savedHash === encryptedHex) {
                const cachedData = await AsyncStorage.getItem(cacheKey);
                if (cachedData) {
                    console.log(`[Cache Hit] ${key} - Sărim peste decriptare.`);
                    return JSON.parse(cachedData);
                }
            }
            console.log(`[Cache Miss/Update] ${key} - Decriptăm...`);
            const freshData = await decryptFn(encryptedHex);
            await AsyncStorage.setItem(hashKey, encryptedHex);
            await AsyncStorage.setItem(cacheKey, JSON.stringify(freshData));

            return freshData;
        } catch (error) {
            console.error(`Cache Error for ${key}:`, error);
            return { balance: "0", salt: "0", nonce: 0, cost_basis: "0" };
        }
    }
};