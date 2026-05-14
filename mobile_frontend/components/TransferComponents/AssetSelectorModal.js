import React, { useEffect, useRef } from 'react';
import { View, Text, TouchableOpacity, Animated, Modal, StyleSheet, TouchableWithoutFeedback, Image } from 'react-native';
import { X } from 'lucide-react-native';

export function AssetSelectorModal({ isOpen, onClose, assets, onSelect, currentAsset }) {
    const fadeAnim = useRef(new Animated.Value(0)).current;
    const slideAnim = useRef(new Animated.Value(20)).current;

    useEffect(() => {
        if (isOpen) {
            Animated.parallel([
                Animated.timing(fadeAnim, { toValue: 1, duration: 200, useNativeDriver: true }),
                Animated.spring(slideAnim, { toValue: 0, damping: 25, stiffness: 300, useNativeDriver: true })
            ]).start();
        } else {
            Animated.parallel([
                Animated.timing(fadeAnim, { toValue: 0, duration: 150, useNativeDriver: true }),
                Animated.timing(slideAnim, { toValue: 20, duration: 150, useNativeDriver: true })
            ]).start();
        }
    }, [isOpen]);
    
    if (!isOpen) return null;
    
    return (
        <Modal transparent visible={true} onRequestClose={onClose} animationType="none">
            <TouchableWithoutFeedback onPress={onClose}>
                <Animated.View style={[styles.modalOverlay, { opacity: fadeAnim }]}>
                    <TouchableWithoutFeedback>
                        <Animated.View style={[styles.modalContent, { transform: [{ translateY: slideAnim }] }]}>
                            <View style={styles.modalHeader}>
                                <Text style={styles.modalTitle}>Select Asset</Text>
                                <TouchableOpacity onPress={onClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                                    <X color="#9ca3af" size={24} />
                                </TouchableOpacity>
                            </View>
                            <View style={styles.modalBody}>
                                {assets.map((asset) => {
                                    const isSelected = currentAsset?.account_id === asset.account_id;
                                    return (
                                        <TouchableOpacity
                                            key={asset.account_id} 
                                            activeOpacity={0.8}
                                            onPress={() => { onSelect(asset); onClose(); }}
                                            style={[styles.assetOption, isSelected ? styles.assetOptionSelected : null]}
                                        >
                                            <View style={styles.assetOptionLeft}>
                                                <View style={[styles.assetIconSmall, { backgroundColor: asset.color || 'rgba(200, 230, 46, 0.2)' }]}>
                                                    {asset.image ? (
                                                        <Image source={{ uri: asset.image }} style={styles.coinImage} />
                                                    ) : (
                                                        <Text style={[styles.assetIconText, asset.color ? {color: 'white'} : {}]}>
                                                            {asset.symbol === 'USD' ? '$' : asset.symbol[0]}
                                                        </Text>
                                                    )}
                                                </View>
                                                <View>
                                                    <Text style={styles.assetOptionSymbol}>{asset.symbol}</Text>
                                                    <Text style={styles.assetOptionName}>{asset.name}</Text>
                                                </View>
                                            </View>
                                            <View style={styles.assetOptionRight}>
                                                <Text style={styles.assetOptionBalance}>
                                                    {asset.balance.toLocaleString('en-US', { maximumFractionDigits: 6 })}
                                                </Text>
                                                <Text style={styles.assetOptionName}>{asset.symbol}</Text>
                                            </View>
                                        </TouchableOpacity>
                                    );
                                })}
                            </View>
                        </Animated.View>
                    </TouchableWithoutFeedback>
                </Animated.View>
            </TouchableWithoutFeedback>
        </Modal>
    );
}

const styles = StyleSheet.create({
    modalOverlay: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.6)', justifyContent: 'center', alignItems: 'center' },
    modalContent: { 
    width: '85%', 
    backgroundColor: 'rgba(26, 41, 66, 0.70)', 
    borderRadius: 24, 
    borderWidth: 1, 
    borderColor: 'rgba(42, 59, 85, 0.4)',      
    padding: 24 
},
    modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 },
    modalTitle: { color: 'white', fontSize: 20, fontWeight: '600', letterSpacing: 1.1 },
    modalBody: { gap: 12 },
    assetOption: { 
    backgroundColor: 'rgba(26, 41, 66, 0.2)',  
    borderWidth: 1, 
    borderColor: 'rgba(42, 59, 85, 0.35)',
    borderRadius: 12, 
    padding: 16, 
    flexDirection: 'row', 
    alignItems: 'center', 
    justifyContent: 'space-between' 
},
    assetOptionSelected: { backgroundColor: 'rgba(200, 230, 46, 0.1)', borderColor: 'rgba(200, 230, 46, 0.5)' },
    assetOptionLeft: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    assetIconSmall: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
    coinImage: { width: 45, height: 45, borderRadius: 20 },
    assetIconText: { color: '#C8E62E', fontSize: 18, fontWeight: 'bold' },
    assetOptionSymbol: { color: 'white', fontSize: 16, fontWeight: '600' },
    assetOptionName: { color: '#9ca3af', fontSize: 14, marginTop: 2 },
    assetOptionRight: { alignItems: 'flex-end' },
    assetOptionBalance: { color: 'white', fontSize: 16, fontWeight: '600' }
});