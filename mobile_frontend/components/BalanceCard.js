import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, Alert } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as LocalAuthentication from 'expo-local-authentication';
import {
    ArrowUpRight,
    ArrowDownLeft,
    CreditCard,
    Repeat,
    Send,
    Eye,
    EyeOff,
    Clock
} from 'lucide-react-native';

export function BalanceCard({ wallet }) {
    const [showDetails, setShowDetails] = useState(false);
    const [timeLeft, setTimeLeft] = useState(0);

    // Timer Logic
    useEffect(() => {
        let interval;
        if (showDetails) {
            setTimeLeft(30);

            interval = setInterval(() => {
                setTimeLeft((prevTime) => {
                    if (prevTime <= 1) {
                        clearInterval(interval);
                        setShowDetails(false);
                        return 0;
                    }
                    return prevTime - 1;
                });
            }, 1000);
        }
        return () => clearInterval(interval);
    }, [showDetails]);

    // Auth Logic
    const handleAuth = async () => {
        try {
            const hasHardware = await LocalAuthentication.hasHardwareAsync();

            if (!hasHardware) {
                setShowDetails(true);
                return;
            }

            const result = await LocalAuthentication.authenticateAsync({
                promptMessage: 'Confirm identity to view balance',
                fallbackLabel: 'Use Passcode',
            });

            if (result.success) {
                setShowDetails(true);
            } else {
                console.log('Authentication failed');
            }
        } catch (error) {
            Alert.alert("Error", "An error occurred during authentication.");
        }
    };

    // Toggle Function: Decides whether to Open (Auth) or Close (Reset)
    const toggleDetails = () => {
        if (showDetails) {
            setShowDetails(false); // Close immediately if pressed again
        } else {
            handleAuth(); // Authenticate if trying to open
        }
    };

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

                    <View className="flex-row items-center gap-2">
                        {showDetails && (
                            <View className="flex-row items-center gap-1">
                                <Clock size={12} color="#0F1B2D" style={{ opacity: 0.6 }} />
                                <Text className="text-[#0F1B2D] text-xs font-mono font-bold opacity-60">
                                    {timeLeft}s
                                </Text>
                            </View>
                        )}

                        {showDetails ? (
                            <View className="flex-row items-center gap-1 bg-[#0F1B2D]/10 px-2 py-1 rounded-lg">
                                <ArrowUpRight color="#0F1B2D" size={12} />
                                <Text className="text-[#0F1B2D] text-xs font-bold">+2.4%</Text>
                            </View>
                        ) : (
                            <View className="bg-[#0F1B2D]/5 px-2 py-1 rounded-lg">
                                <Text className="text-[#0F1B2D]/40 text-xs font-bold">***</Text>
                            </View>
                        )}
                    </View>
                </View>

                <Text className="text-[#0F1B2D] text-4xl font-bold mb-8">
                    {showDetails ? "$12,485.32" : "****"}
                </Text>

                {wallet && showDetails && (
                    <Text className="text-[#0F1B2D] text-xs font-mono mb-4 opacity-60">
                        Wallet: {wallet}
                    </Text>
                )}
                {!showDetails && (
                    <Text className="text-[#0F1B2D] text-xs font-mono mb-4 opacity-30">
                        Wallet: *****************
                    </Text>
                )}
                <View className="mt-2">
                    <TouchableOpacity
                        onPress={toggleDetails}
                        activeOpacity={0.6}
                        className="flex-row items-center justify-center gap-2 w-full py-2"
                    >
                        {showDetails ? (
                            <Eye color="#0F1B2D" size={20} />
                        ) : (
                            <EyeOff color="#0F1B2D" size={20} />
                        )}
                        <Text className="text-[#0F1B2D] font-bold text-sm">
                            {showDetails ? " Hide Details" : " Show Details"}
                        </Text>
                    </TouchableOpacity>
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