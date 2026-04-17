import { useState, useEffect, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DeviceEventEmitter } from 'react-native';

const RECENT_CACHE_KEY = 'recent_transfers_cache';

export function useRecentContacts(contacts) {
    const [recentContacts, setRecentContacts] = useState([]);

    useEffect(() => {
        const loadRecent = async () => {
            try {
                const stored = await AsyncStorage.getItem(RECENT_CACHE_KEY);
                if (stored) setRecentContacts(JSON.parse(stored));
            } catch (e) {
                console.log("Failed to load recent contacts", e);
            }
        };
        loadRecent();
    }, []);

    const saveRecent = async (newRecents) => {
        setRecentContacts(newRecents);
        try {
            await AsyncStorage.setItem(RECENT_CACHE_KEY, JSON.stringify(newRecents));
        } catch (e) {}
    };

    const addRecentContact = useCallback((address) => {
        const matchedContact = contacts.find(c => c.address.toLowerCase() === address.toLowerCase());
        if (matchedContact) {
            setRecentContacts(prev => {
                const updated = [
                    matchedContact,
                    ...prev.filter(c => c.address.toLowerCase() !== address.toLowerCase())
                ].slice(0, 8); // keeping max 8 
                AsyncStorage.setItem(RECENT_CACHE_KEY, JSON.stringify(updated));
                return updated;
            });
        }
    }, [contacts]);

    const removeRecentContact = (address) => {
        const filtered = recentContacts.filter(c => c.address.toLowerCase() !== address.toLowerCase());
        saveRecent(filtered);
    };

    useEffect(() => {
        const sub = DeviceEventEmitter.addListener('TRANSACTION_ACCEPTED', (address) => {
            addRecentContact(address);
        });
        return () => sub.remove();
    }, [addRecentContact]);

    return { recentContacts, addRecentContact, removeRecentContact };
}