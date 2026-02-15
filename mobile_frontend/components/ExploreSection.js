import React, { useState, useMemo } from 'react';
import { View, Text, TouchableOpacity, Image, FlatList } from 'react-native';
import { TrendingUp, TrendingDown } from 'lucide-react-native';
import { useLivePrices } from './useLivePrices';

const categories = ['All', 'DeFi', 'NFT', 'Gaming'];

export function ExploreSection({ listHeader }) {
    const [activeTab, setActiveTab] = useState('All');
    const livePricesMap = useLivePrices('ALL');

    const coinList = useMemo(() => {
        return Object.values(livePricesMap).sort((a, b) => {
            return (b.market_cap || 0) - (a.market_cap || 0);
        });
    }, [livePricesMap]);

    const renderCoinItem = ({ item: coin }) => {
        const isPositive = coin.price_change_percentage_24h >= 0;

        return (
            <View className="flex-row items-center justify-between p-3 mb-3 mx-6 rounded-xl bg-[#0F1B2D]">
                <View className="flex-row items-center gap-4">
                    <Image
                        source={{ uri: coin.image }}
                        className="w-10 h-10 rounded-full"
                    />
                    <View>
                        <Text className="text-white font-medium">{coin.name}</Text>
                        <Text className="text-[#8A95A7] text-xs uppercase">{coin.symbol}</Text>
                    </View>
                </View>

                <View className="items-end">
                    <Text className="text-white font-medium">
                        ${coin.current_price?.toLocaleString()}
                    </Text>
                    <View className="flex-row items-center justify-end gap-1">
                        {isPositive ? (
                            <TrendingUp color="#22C55E" size={12} />
                        ) : (
                            <TrendingDown color="#EF4444" size={12} />
                        )}
                        <Text className={`text-xs ${isPositive ? 'text-[#22C55E]' : 'text-[#EF4444]'}`}>
                            {coin.price_change_percentage_24h?.toFixed(2)}%
                        </Text>
                    </View>
                </View>
            </View>
        );
    };

    return (
        <View className="flex-1">
            {coinList.length === 0 ? (
                <View className="flex-1 items-center justify-center mt-10">
                    <Text className="text-[#8A95A7]">Syncing with blockchain nodes...</Text>
                </View>
            ) : (
                <FlatList
                    data={coinList}
                    renderItem={renderCoinItem}
                    keyExtractor={(item) => item.id}
                    showsVerticalScrollIndicator={false}
                    contentContainerStyle={{ paddingBottom: 100 }}

                    // performance settings
                    initialNumToRender={10}
                    maxToRenderPerBatch={10}
                    windowSize={5}

                    ListHeaderComponent={
                        <>
                            {listHeader}
                            <View className="px-6 mt-4">
                                <View className="flex-row items-center justify-between mb-6">
                                    <Text className="text-white font-semibold text-sm">Explore Market</Text>
                                    <View className="flex-row gap-2">
                                        {categories.map((cat) => (
                                            <TouchableOpacity
                                                key={cat}
                                                onPress={() => setActiveTab(cat)}
                                                className={`px-3 py-1.5 rounded-full ${activeTab === cat ? 'bg-[#C8E62E]' : 'bg-[#1A2942]'}`}
                                            >
                                                <Text className={`text-xs font-medium ${activeTab === cat ? 'text-[#0F1B2D]' : 'text-[#8A95A7]'}`}>
                                                    {cat}
                                                </Text>
                                            </TouchableOpacity>
                                        ))}
                                    </View>
                                </View>
                            </View>
                        </>
                    }
                />
            )}
        </View>
    );
}