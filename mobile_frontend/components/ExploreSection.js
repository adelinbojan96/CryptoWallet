import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, LayoutAnimation, Platform, UIManager } from 'react-native';
import { TrendingUp, TrendingDown } from 'lucide-react-native';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
    UIManager.setLayoutAnimationEnabledExperimental(true);
}

const categories = ['All', 'DeFi', 'NFT', 'Gaming'];
const cryptoList = [
    { id: 1, name: 'Bitcoin', ticker: 'BTC', price: '$43,250.00', change: '+1.2%', isPositive: true, color: '#F7931A', category: 'All' },
    { id: 2, name: 'Ethereum', ticker: 'ETH', price: '$2,285.14', change: '+0.8%', isPositive: true, color: '#627EEA', category: 'DeFi' },
    { id: 3, name: 'Solana', ticker: 'SOL', price: '$98.45', change: '-2.4%', isPositive: false, color: '#14F195', category: 'NFT' },
    { id: 4, name: 'Avalanche', ticker: 'AVAX', price: '$34.20', change: '+4.5%', isPositive: true, color: '#E84142', category: 'DeFi' },
    { id: 5, name: 'Polygon', ticker: 'MATIC', price: '$0.82', change: '-1.1%', isPositive: false, color: '#8247E5', category: 'Gaming' },
];

export function ExploreSection() {
    const [activeTab, setActiveTab] = useState('All');

    const changeTab = (cat) => {
        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
        setActiveTab(cat);
    };

    const filteredList = activeTab === 'All'
        ? cryptoList
        : cryptoList.filter(c => c.category === activeTab || c.category === 'All');

    return (
        <View className="px-6 pb-24">
            <View className="flex-row items-center justify-between mb-6">
                <Text className="text-white font-semibold text-lg">Explore</Text>
                <View className="flex-row gap-2">
                    {categories.map((cat) => (
                        <TouchableOpacity
                            key={cat}
                            onPress={() => changeTab(cat)}
                            className={`px-3 py-1.5 rounded-full ${activeTab === cat ? 'bg-[#C8E62E]' : 'bg-[#1A2942]'}`}
                        >
                            <Text className={`text-xs font-medium ${activeTab === cat ? 'text-[#0F1B2D]' : 'text-[#8A95A7]'}`}>
                                {cat}
                            </Text>
                        </TouchableOpacity>
                    ))}
                </View>
            </View>

            <View className="gap-4">
                {filteredList.map((coin) => (
                    <View
                        key={coin.id}
                        className="flex-row items-center justify-between p-3 rounded-xl bg-[#0F1B2D]"
                    >
                        <View className="flex-row items-center gap-4">
                            <View
                                className="w-10 h-10 rounded-full items-center justify-center"
                                style={{ backgroundColor: coin.color }}
                            >
                                <Text className="text-white font-bold text-sm shadow-sm">{coin.ticker[0]}</Text>
                            </View>
                            <View>
                                <Text className="text-white font-medium">{coin.name}</Text>
                                <Text className="text-[#8A95A7] text-xs">{coin.ticker}</Text>
                            </View>
                        </View>

                        <View className="items-end">
                            <Text className="text-white font-medium">{coin.price}</Text>
                            <View className="flex-row items-center justify-end gap-1">
                                {coin.isPositive ? (
                                    <TrendingUp color="#22C55E" size={12} />
                                ) : (
                                    <TrendingDown color="#EF4444" size={12} />
                                )}
                                <Text className={`text-xs ${coin.isPositive ? 'text-[#22C55E]' : 'text-[#EF4444]'}`}>
                                    {coin.change}
                                </Text>
                            </View>
                        </View>
                    </View>
                ))}
            </View>
        </View>
    );
}