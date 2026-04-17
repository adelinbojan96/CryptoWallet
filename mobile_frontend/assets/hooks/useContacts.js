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
            // 1. Instant Load: Pull from client cache first so the UI populates immediately
            const cachedData = await AsyncStorage.getItem(CACHE_KEY);
            if (cachedData) {
                setContacts(JSON.parse(cachedData));
                setLoading(false); 
            }

            const token = await SecureStore.getItemAsync('jwt_token');
            if (!token) return;

            // 2. Background Sync: Fetch fresh data from the database
            const res = await fetch(`${process.env.EXPO_PUBLIC_GATEWAY_URL}/contacts/`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });

            if (res.ok) {
                const data = await res.json();
                const palette = ['#6366f1', '#f97316', '#ec4899', '#14b8a6', '#8b5cf6', '#0ea5e9', '#f59e0b', '#10b981'];
                const formatted = data.map((c, index) => ({
                    id: c.id.toString(),
                    name: c.nickname || c.username,
                    address: c.wallet_address,
                    avatar: c.avatar_id,
                    color: palette[index % palette.length], 
                }));
                
                // 3. Sync: Update React state and overwrite the client cache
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

        // 4. Background Refresh Listener: Auto-update when a contact is accepted!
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
        // Optimistic UI update: Remove from screen and cache instantly for a snappy feel
        const updated = contacts.filter(c => c.id !== id);
        setContacts(updated);
        await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(updated));

        // Actual backend delete request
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