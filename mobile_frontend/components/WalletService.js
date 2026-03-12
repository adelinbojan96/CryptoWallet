import 'react-native-get-random-values';
import { ethers } from 'ethers';
import * as SecureStore from 'expo-secure-store';
import { decrypt, PrivateKey } from 'eciesjs';

export const WalletService = {
  getOrCreateWallet: async () => {
    let privateKey = await SecureStore.getItemAsync('user_private_key');
    let wallet;

    if (!privateKey) {
      wallet = ethers.Wallet.createRandom();
      privateKey = wallet.privateKey;
      await SecureStore.setItemAsync('user_private_key', privateKey);
      await SecureStore.setItemAsync('user_wallet_address', wallet.address);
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
    const privateKeyHex = await SecureStore.getItemAsync('user_private_key');
    if (!privateKeyHex) throw new Error("No private key found");

    const privKeyBuffer = Buffer.from(privateKeyHex.replace('0x', ''), 'hex');
    const encryptedBuffer = Buffer.from(encryptedHex.replace('0x', ''), 'hex');

    const decryptedBytes = decrypt(privKeyBuffer, encryptedBuffer);
    return JSON.parse(decryptedBytes.toString('utf-8'));
  }
};