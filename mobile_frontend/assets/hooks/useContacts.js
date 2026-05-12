import { useState, useEffect, useCallback } from 'react';
import { Alert, DeviceEventEmitter } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';

export function useContacts() {
    const [contacts, setContacts] = useState([]);
    const [loading, setLoading] = useState(true);

    const CACHE_KEY = '@contacts_cache';

    const fetchContacts = useCallback(async () => {
        try {
            const cachedData = await AsyncStorage.getItem(CACHE_KEY);
            if (cachedData) {
                setContacts(JSON.parse(cachedData));
                setLoading(false); 
            }

            const token = await SecureStore.getItemAsync('jwt_token');
            if (!token) return;

            const res = await fetch(`${process.env.EXPO_PUBLIC_GATEWAY_URL}/contacts/`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });

            if (res.ok) {
                const data = await res.json();
                const palette = ['#6366f1', '#f97316', '#ec4899', '#14b8a6', '#8b5cf6', '#0ea5e9', '#f59e0b', '#10b981'];
                const formatted = data.map((c, index) => ({
                    id: c.id.toString(),
                    name: c.username,
                    address: c.wallet_address,
                    avatar: c.avatar_id,
                    color: palette[index % palette.length], 
                }));

                setContacts(formatted);
                await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(formatted));
            }
        } catch (e) {
            console.log('Error fetching contacts:', e);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchContacts();

        const subscription = DeviceEventEmitter.addListener('REFRESH_CONTACTS', fetchContacts);
        return () => subscription.remove();
    }, [fetchContacts]);

    const addContact = async (address) => {
        try {
            const token = await SecureStore.getItemAsync('jwt_token');
            const res = await fetch(`${process.env.EXPO_PUBLIC_GATEWAY_URL}/contacts/request/`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ 
                    wallet_address: address,
                })
            });
            
            const data = await res.json();

            if (res.ok) {
                Alert.alert("Request Sent", "The user will be added to your contacts once they accept.");
                return true;
            } else {
                Alert.alert("Error", data.error || "Could not send request.");
                return false;
            }
        } catch (e) {
            Alert.alert("Error", "Network error while sending request.");
            return false;
        }
    };

    const deleteContact = async (id) => {
        const updated = contacts.filter(c => c.id !== id);
        setContacts(updated);
        await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(updated));

        try {
            const token = await SecureStore.getItemAsync('jwt_token');
            const res = await fetch(`${process.env.EXPO_PUBLIC_GATEWAY_URL}/contacts/${id}/`, {
                method: 'DELETE',
                headers: { 'Authorization': `Bearer ${token}` }
            });
            
            if (!res.ok) {
                console.log("Failed to delete contact from the server.");
            }
        } catch (e) {
            console.log("Network error while deleting contact:", e);
        }
    };

    return { contacts, addContact, deleteContact, loading };
}