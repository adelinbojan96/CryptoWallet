import React, { createContext, useState, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        loadStorageData();
    }, []);

    const loadStorageData = async () => {
        try {
            const authDataSerialized = await AsyncStorage.getItem('@AuthData');
            if (authDataSerialized) {
                const _authData = JSON.parse(authDataSerialized);
                setUser(_authData);
            }
        } catch (error) {
            console.error("Error loading auth data", error);
        } finally {
            setLoading(false);
        }
    };

    const login = async (userData) => {
        const { password, ...userInfo } = userData;

        setUser(userInfo);
        await AsyncStorage.setItem('@AuthData', JSON.stringify(userInfo));
    };

    const logout = async () => {
        setUser(null);
        await AsyncStorage.removeItem('@AuthData');
    };

    return (
        <AuthContext.Provider value={{ user, login, logout, loading }}>
            {children}
        </AuthContext.Provider>
    );
};