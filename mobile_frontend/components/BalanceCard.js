import React from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import {
    ArrowUpRight,
    ArrowDownLeft,
    CreditCard,
    Repeat,
    Send,
} from 'lucide-react-native';

export function BalanceCard({ wallet }) {
    return (
        <View className="px-6 mb-8">
            <LinearGradient
                colors={['#C8E62E', '#A8C61E']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                className="rounded-3xl p-6"
                style={{ shadowColor: '#C8E62E', shadowOpacity: 0.1, shadowRadius: 10, elevation: 5 }}
            >
                <View className="flex-row justify-between items-start mb-2">
                    <Text className="text-[#0F1B2D]/70 font-medium text-sm">
                        Total Balance
                    </Text>
                    <View className="flex-row items-center gap-1 bg-[#0F1B2D]/10 px-2 py-1 rounded-lg">
                        <ArrowUpRight color="#0F1B2D" size={12} />
                        <Text className="text-[#0F1B2D] text-xs font-bold">+2.4%</Text>
                    </View>
                </View>

                <Text className="text-[#0F1B2D] text-4xl font-bold mb-8">$12,485.32</Text>

                {wallet && (
                    <Text className="text-[#0F1B2D] text-xs font-mono mb-4 opacity-60">
                        Wallet: {wallet.substring(0, 10)}...
                    </Text>
                )}

                <View className="flex-row justify-between items-center px-2">
                    <ActionButton icon={Send} label="Send" />
                    <ActionButton icon={ArrowDownLeft} label="Receive" />
                    <ActionButton icon={CreditCard} label="Buy" />
                    <ActionButton icon={Repeat} label="Swap" />
                </View>
            </LinearGradient>
        </View>
    );
}

function ActionButton({ icon: Icon, label }) {
    return (
        <View className="items-center gap-2">
            <TouchableOpacity
                className="w-12 h-12 bg-[#0F1B2D] rounded-full items-center justify-center"
                activeOpacity={0.7}
            >
                <Icon color="white" size={20} />
            </TouchableOpacity>
            <Text className="text-xs font-semibold text-[#0F1B2D]">{label}</Text>
        </View>
    );
}