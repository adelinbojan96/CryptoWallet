import React from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { Bell, User } from 'lucide-react-native';

export function AccountHeader({ username }) {
    const displayName = username || "Sir Alex";

    return (
        <View className="flex-row items-center justify-between px-6 py-6">
            <View>
                <View className="flex-row items-center gap-2 mb-1">
                    <Text className="text-white text-lg font-medium">Hello, {displayName}</Text>
                </View>
                <Text className="text-[#8A95A7] text-sm">Welcome back</Text>
            </View>

            <View className="flex-row items-center gap-4">
                <TouchableOpacity className="relative p-2 rounded-full">
                    <Bell color="white" size={24} />
                    <View className="absolute top-2 right-2 w-2 h-2 bg-[#EF4444] rounded-full border-2 border-[#0F1B2D]" />
                </TouchableOpacity>

                <View className="w-10 h-10 rounded-full bg-[#1A2942] items-center justify-center border border-[#2A3B55] overflow-hidden">
                    <User color="#C8E62E" size={20} />
                </View>
            </View>
        </View>
    );
}