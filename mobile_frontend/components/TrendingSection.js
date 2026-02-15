import React from 'react';
import { View, Text, ScrollView, TouchableOpacity } from 'react-native';
import { TrendingUp, TrendingDown } from 'lucide-react-native';

const trendingData = [
    { id: 1, name: 'Bitcoin', ticker: 'BTC', price: '$43,250.00', change: '+1.2%', isPositive: true, color: '#F7931A' },
    { id: 2, name: 'Ethereum', ticker: 'ETH', price: '$2,285.14', change: '+0.8%', isPositive: true, color: '#627EEA' },
    { id: 3, name: 'Solana', ticker: 'SOL', price: '$98.45', change: '-2.4%', isPositive: false, color: '#14F195' },
    { id: 4, name: 'Cardano', ticker: 'ADA', price: '$0.52', change: '+5.1%', isPositive: true, color: '#0033AD' },
    { id: 5, name: 'Polkadot', ticker: 'DOT', price: '$6.80', change: '-0.5%', isPositive: false, color: '#E6007A' },
];

export function TrendingSection() {
    return (
        <View className="mb-8">
            <View className="flex-row items-center justify-between px-6 mb-4">
                <Text className="text-white font-semibold text-lg">Trending</Text>
                <TouchableOpacity>
                    <Text className="text-[#C8E62E] text-sm font-medium">See All</Text>
                </TouchableOpacity>
            </View>

            <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: 24, gap: 16 }}
            >
                {trendingData.map((coin, index) => (
                    // Am inlocuit MotiView cu View simplu si am scos props-urile de animatie (from, animate, transition)
                    <View
                        key={coin.id}
                        className="min-w-[160px] bg-[#1A2942] p-4 rounded-2xl border border-[#2A3B55]/50"
                    >
                        <View className="flex-row items-start justify-between mb-3">
                            <View
                                className="w-10 h-10 rounded-full items-center justify-center"
                                style={{ backgroundColor: coin.color }}
                            >
                                <Text className="text-white font-bold text-sm">{coin.ticker[0]}</Text>
                            </View>
                            <View className={`flex-row items-center gap-1 px-2 py-1 rounded-lg ${coin.isPositive ? 'bg-[#22C55E]/10' : 'bg-[#EF4444]/10'}`}>
                                {coin.isPositive ? (
                                    <TrendingUp color="#22C55E" size={12} />
                                ) : (
                                    <TrendingDown color="#EF4444" size={12} />
                                )}
                                <Text className={`text-xs font-medium ${coin.isPositive ? 'text-[#22C55E]' : 'text-[#EF4444]'}`}>
                                    {coin.change}
                                </Text>
                            </View>
                        </View>

                        <View className="mt-2">
                            <Text className="text-[#8A95A7] text-xs font-medium mb-1">{coin.ticker}</Text>
                            <Text className="text-white font-bold text-lg">{coin.price}</Text>
                        </View>
                    </View>
                ))}
            </ScrollView>
        </View>
    );
}