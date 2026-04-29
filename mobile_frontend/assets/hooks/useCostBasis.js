import { useState, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DeviceEventEmitter } from 'react-native';

export const useCostBasis = () => {
    const [costBasis, setCostBasis] = useState({});

    const loadCostBasis = async () => {
        const data = await AsyncStorage.getItem('@portfolio_cost_basis');
        if (data) setCostBasis(JSON.parse(data));
    };

    useEffect(() => {
        loadCostBasis();
        const sub = DeviceEventEmitter.addListener('UPDATE_COST_BASIS', loadCostBasis);
        return () => sub.remove();
    }, []);

    const recordTransaction = async (symbol, amountDelta, pricePerUnit, type) => {
        if(symbol?.toUpperCase() === 'USD') return;
        const raw = await AsyncStorage.getItem('@portfolio_cost_basis');
        const currentData = raw ? JSON.parse(raw) : {};
        
        const sym = symbol.toUpperCase();
        const existing = currentData[sym] || { amount: 0, totalCost: 0 };
        
        const numAmount = parseFloat(amountDelta);
        const numPrice = parseFloat(pricePerUnit);

        let newAmount = existing.amount;
        let newCost = existing.totalCost;

        if (type === 'BUY' || type === 'RECEIVE') {
            newAmount += numAmount;
            newCost += (numAmount * numPrice);
        } else if (type === 'SELL' || type === 'TRANSFER') {
            const avgPricePerUnit = existing.amount > 0 ? (existing.totalCost / existing.amount) : 0;
            newAmount = Math.max(0, existing.amount - numAmount);
            newCost = Math.max(0, existing.totalCost - (numAmount * avgPricePerUnit));
        }

        currentData[sym] = { amount: newAmount, totalCost: newCost };
        
        await AsyncStorage.setItem('@portfolio_cost_basis', JSON.stringify(currentData));
        DeviceEventEmitter.emit('UPDATE_COST_BASIS');
    };

    return { costBasis, recordTransaction };
};