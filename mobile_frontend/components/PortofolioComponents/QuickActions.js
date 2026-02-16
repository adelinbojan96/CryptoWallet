import React, { useEffect, useRef } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Animated } from 'react-native';
import {Send, ArrowDownLeft, CreditCard, Repeat, TrendingUp} from 'lucide-react-native';

const actions = [
    {
        icon: TrendingUp,
        label: 'Invest',
        color: '#C8E62E',
    },
    {
        icon: ArrowDownLeft,
        label: 'Receive',
        color: '#22C55E',
    },
    {
        icon: CreditCard,
        label: 'Buy',
        color: '#627EEA',
    },
    {
        icon: Repeat,
        label: 'Swap',
        color: '#F7931A',
    },
];

export function QuickActions() {
    const anims = useRef(actions.map(() => ({
        opacity: new Animated.Value(0),
        translateY: new Animated.Value(12),
    }))).current;

    useEffect(() => {
        const animations = actions.map((_, index) => {
            return Animated.parallel([
                Animated.timing(anims[index].opacity, {
                    toValue: 1,
                    duration: 300,
                    useNativeDriver: true,
                }),
                Animated.timing(anims[index].translateY, {
                    toValue: 0,
                    duration: 300,
                    useNativeDriver: true,
                }),
            ]);
        });

        Animated.stagger(70, animations).start();
    }, []);

    return (
        <View style={styles.container}>
            <View style={styles.grid}>
                {actions.map((action, index) => (
                    <Animated.View
                        key={action.label}
                        style={[
                            styles.wrapper,
                            {
                                opacity: anims[index].opacity,
                                transform: [{ translateY: anims[index].translateY }],
                            },
                        ]}
                    >
                        <TouchableOpacity
                            style={styles.button}
                            activeOpacity={0.7}
                        >
                            <View
                                style={[
                                    styles.iconContainer,
                                    { backgroundColor: `${action.color}20` }
                                ]}
                            >
                                <action.icon
                                    size={20}
                                    color={action.color}
                                />
                            </View>
                            <Text style={styles.label}>{action.label}</Text>
                        </TouchableOpacity>
                    </Animated.View>
                ))}
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        paddingHorizontal: 24,
        marginBottom: 32,
    },
    grid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        gap: 12,
    },
    wrapper: {
        width: '48%',
    },
    button: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#1A2942',
        borderRadius: 16,
        padding: 16,
        borderWidth: 1,
        borderColor: 'rgba(42, 59, 85, 0.5)',
        gap: 12,
    },
    iconContainer: {
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: 'center',
        justifyContent: 'center',
    },
    label: {
        color: 'white',
        fontWeight: '500',
        fontSize: 14,
    },
});