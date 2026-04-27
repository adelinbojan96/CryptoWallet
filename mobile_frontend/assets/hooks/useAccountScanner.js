import { useState } from 'react';
import { WalletService } from '../../components/WalletService';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const useAccountScanner = () => {
    const [balances, setBalances] = useState({});
    const [isScanning, setIsScanning] = useState(false);

    const scanBlockchainState = async () => {
        setIsScanning(true);
        try {
            const syncResponse = await fetch(`${process.env.EXPO_PUBLIC_GATEWAY_URL}/sync-accounts/`);
            const { updates } = await syncResponse.json();

            let foundBalances = {};

            for (let update of updates) {
                if (!update.encrypted_state || update.account_id < 32) continue;

                const hashKey = `slot_hash_${update.account_id}`;
                const dataKey = `slot_data_${update.account_id}`;

                try {
                    const savedHash = await AsyncStorage.getItem(hashKey);
                    
                    if (savedHash === update.encrypted_state) {
                        const cachedData = await AsyncStorage.getItem(dataKey);
                        if (cachedData) {
                            const state = JSON.parse(cachedData);
                            foundBalances[state.token_id] = {
                                account_id: update.account_id,
                                balance: state.balance,
                                nonce: state.nonce,
                                salt: state.salt
                            };
                            continue; 
                        }
                    }

                    const decrypted = await WalletService.decryptL1Data(update.encrypted_state);
                    const state = JSON.parse(decrypted);
                    
                    console.log("SUCCESS! Found my slot (#" + update.account_id + "). Data:", state);

                    await AsyncStorage.setItem(hashKey, update.encrypted_state);
                    await AsyncStorage.setItem(dataKey, decrypted);

                    const tid = state.token_id;
                    foundBalances[tid] = {
                        account_id: update.account_id,
                        balance: state.balance,
                        nonce: state.nonce,
                        salt: state.salt
                    };
                } catch (e) {
                    console.log("Slot #" + update.account_id + " is not mine or decryption failed.");
                }
            }
            setBalances(foundBalances);
            return foundBalances;
        } catch (error) {
            console.error("Scan Error:", error);
        } finally {
            setIsScanning(false);
        }
    };

    return { balances, isScanning, scanBlockchainState };
};