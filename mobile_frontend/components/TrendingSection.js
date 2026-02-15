import React from 'react';
import { View, Text, ScrollView, TouchableOpacity, Image } from 'react-native';
import { TrendingUp, TrendingDown } from 'lucide-react-native';
import { useLivePrices } from './useLivePrices';

const TRENDING_COINS = ['bitcoin', 'ethereum', 'solana', 'cardano', 'polkadot'];

export function TrendingSection() {
    const liveData = useLivePrices(TRENDING_COINS);

    return (
        <View className="mb-8">
            <View className="flex-row items-center justify-between px-6 mb-4">
                <Text className="text-white font-semibold text-lg">Trending Live</Text>
                <TouchableOpacity>
                    <Text className="text-[#C8E62E] text-sm font-medium">See All</Text>
                </TouchableOpacity>
            </View>

            <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: 24, gap: 16 }}
            >
                {TRENDING_COINS.map((id) => {
                    const coin = liveData[id];

                    if (!coin) {
                        return (
                            <View key={id} className="w-[160px] h-[100px] bg-[#1A2942] rounded-2xl animate-pulse items-center justify-center">
                                <Text className="text-[#8A95A7] text-xs">Loading {id}...</Text>
                            </View>
                        );
                    }

                    const isPositive = coin.price_change_percentage_24h >= 0;
                    const changeFormatted = `${coin.price_change_percentage_24h?.toFixed(2)}%`;

                    return (
                        <View
                            key={id}
                            className="min-w-[160px] bg-[#1A2942] p-4 rounded-2xl border border-[#2A3B55]/50"
                        >
                            <View className="flex-row items-start justify-between mb-3">
                                <Image
                                    source={{ uri: coin.image }}
                                    className="w-10 h-10 rounded-full"
                                />

                                <View className={`flex-row items-center gap-1 px-2 py-1 rounded-lg ${isPositive ? 'bg-[#22C55E]/10' : 'bg-[#EF4444]/10'}`}>
                                    {isPositive ? (
                                        <TrendingUp color="#22C55E" size={12} />
                                    ) : (
                                        <TrendingDown color="#EF4444" size={12} />
                                    )}
                                    <Text className={`text-xs font-medium ${isPositive ? 'text-[#22C55E]' : 'text-[#EF4444]'}`}>
                                        {changeFormatted}
                                    </Text>
                                </View>
                            </View>

                            <View className="mt-2">
                                <Text className="text-[#8A95A7] text-xs font-medium mb-1 uppercase">
                                    {coin.symbol}
                                </Text>
                                <Text className="text-white font-bold text-lg">
                                    ${coin.current_price?.toLocaleString()}
                                </Text>
                            </View>
                        </View>
                    );
                })}
            </ScrollView>
        </View>
    );
}