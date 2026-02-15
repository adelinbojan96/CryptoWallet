import React from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { Home, PieChart, ArrowLeftRight, Settings } from 'lucide-react-native';

export function BottomNav() {
    return (
        <View className="absolute bottom-0 left-0 right-0 bg-[#0F1B2D] border-t border-[#1A2942] px-6 py-4 pb-8">
            <View className="flex-row justify-between items-center">
                <NavItem icon={Home} label="Home" active />
                <NavItem icon={PieChart} label="Portfolio" />

                <View className="-mt-12">
                    <View className="w-14 h-14 bg-[#C8E62E] rounded-full items-center justify-center border-4 border-[#0F1B2D] shadow-lg">
                        <ArrowLeftRight color="#0F1B2D" size={24} />
                    </View>
                </View>

                <NavItem icon={PieChart} label="Trade" />
                <NavItem icon={Settings} label="Settings" />
            </View>
        </View>
    );
}

function NavItem({ icon: Icon, label, active }) {
    return (
        <TouchableOpacity className="items-center gap-1">
            <Icon
                size={24}
                color={active ? '#C8E62E' : '#8A95A7'}
                fill={active ? '#C8E62E' : 'none'} 
            />
            <Text className={`text-[10px] font-medium ${active ? 'text-[#C8E62E]' : 'text-[#8A95A7]'}`}>
                {label}
            </Text>
        </TouchableOpacity>
    );
}