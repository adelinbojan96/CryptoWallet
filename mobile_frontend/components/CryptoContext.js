import React, { createContext, useState, useContext, useCallback } from 'react';

const CryptoContext = createContext(null);

export const CryptoProvider = ({ children }) => {
    const [cache, setCache] = useState({});

    const fetchCryptoData = useCallback(async (coinsList) => {
        try {
            const ids = coinsList.join(',');
            const response = await fetch(`https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${ids}`);
            const data = await response.json();

            const newCache = {};
            data.forEach(coin => {
                newCache[coin.id] = coin;
            });

            setCache(newCache);
        } catch (error) {
            console.error(error);
        }
    }, []);

    return (
        <CryptoContext.Provider value={{ cache, fetchCryptoData }}>
            {children}
        </CryptoContext.Provider>
    );
};

export const useCrypto = () => useContext(CryptoContext);