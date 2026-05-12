import React, { useState, useRef, useEffect } from 'react';
import {
    View, Text, TextInput, TouchableOpacity, ScrollView, StyleSheet,
    Platform, Animated, TouchableWithoutFeedback, Alert, Keyboard,
    DeviceEventEmitter, Image, Dimensions
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import {
    Search, X, UserPlus, User, Copy, ChevronRight, CheckCircle2
} from 'lucide-react-native';
import { useNavigation } from '@react-navigation/native';
import { useScrollHandler } from '../assets/hooks/useHooksHandler'; 
import { useContacts } from '../assets/hooks/useContacts';
import { useAvatars } from '../assets/hooks/useAvatars'; 
import { BottomNav } from '../components/BottomNav';
import { ContactDetailSheet } from '../components/ContactComponents/ContactDetailSheet';
import { AddContactSheet } from '../components/ContactComponents/AddContactSheet';

const monoFont = Platform.OS === 'ios' ? 'Courier' : 'monospace';

function shortAddress(addr = '') {
    if (!addr || addr.length < 12) return addr || '';
    return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

export default function ContactScreen({ route }) {
    const navigation = useNavigation();
    
    const { username, wallet_address } = route.params || {};
    const { contacts, addContact, deleteContact } = useContacts();
    const { handleScroll } = useScrollHandler(); 
    const { avatars } = useAvatars(); 
    
    const [searchQuery, setSearchQuery] = useState('');
    const [isSearchFocused, setIsSearchFocused] = useState(false);
    const [selectedContact, setSelectedContact] = useState(null);
    const [isDetailOpen, setIsDetailOpen] = useState(false);
    const [isAddOpen, setIsAddOpen] = useState(false);
    const [copiedId, setCopiedId] = useState(null);
    const [scannedAddressFromQR, setScannedAddressFromQR] = useState('');
    
    const searchAnim = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        if (route.params?.scannedAddress) {
            setScannedAddressFromQR(route.params.scannedAddress);
            setIsAddOpen(true);
            navigation.setParams({ scannedAddress: undefined });
        }
    }, [route.params?.scannedAddress]);

    const handleSearchFocus = () => {
        setIsSearchFocused(true);
        Animated.spring(searchAnim, { toValue: 1, damping: 22, stiffness: 280, useNativeDriver: false }).start();
    };

    const handleSearchBlur = () => {
        setSearchQuery('');
        Keyboard.dismiss();
        Animated.spring(searchAnim, { toValue: 0, damping: 22, stiffness: 280, useNativeDriver: false })
            .start(() => setIsSearchFocused(false));
    };

    const filtered = contacts.filter(c => {
        if (!c) return false;
        const nameMatch = c.name && c.name.toLowerCase().includes(searchQuery.toLowerCase());
        const addrMatch = c.address && c.address.toLowerCase().includes(searchQuery.toLowerCase());
        return nameMatch || addrMatch;
    });

    const handleCopyAddress = async (contact) => {
        if (!contact?.address) return;
        await Clipboard.setStringAsync(contact.address);
        setCopiedId(contact.id);
        setTimeout(() => setCopiedId(null), 2000);
    };

    const handleDeleteContact = (contact) => {
        if (!contact) return;
        Alert.alert(
            'Remove Contact',
            `Are you sure you want to delete ${contact.name || shortAddress(contact.address)} from your contacts?`,
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Remove',
                    style: 'destructive',
                    onPress: () => {
                        setIsDetailOpen(false);
                        setTimeout(() => deleteContact(contact.id), 300);
                    },
                },
            ]
        );
    };

    const handleSendToContact = (contact) => {
        if (!contact?.address) return;
        setIsDetailOpen(false);
        setTimeout(() => {
            navigation.navigate('TransferScreen', { 
                scannedAddress: contact.address,
                username: username,             
                wallet_address: wallet_address
            });
        }, 300);
    };

    const handleSaveContact = async (address) => {
        const success = await addContact(address);
        if (success) {
            setIsAddOpen(false);
            setScannedAddressFromQR('');
        }
    };

    const sections = filtered.reduce((acc, contact) => {
        if (!contact) return acc;
        const letter = contact.name ? contact.name[0].toUpperCase() : '#';
        if (!acc[letter]) acc[letter] = [];
        acc[letter].push(contact);
        return acc;
    }, {});
    const sortedLetters = Object.keys(sections).sort();

    return (
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
            {isSearchFocused && (
                <TouchableWithoutFeedback onPress={handleSearchBlur}>
                    <View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, zIndex: 1, backgroundColor: 'transparent' }} />
                </TouchableWithoutFeedback>
            )}

            <View style={{ zIndex: 2, flex: 1 }}>
                <View style={styles.header}>
                    <Text style={styles.headerTitle}>Contacts</Text>
                    <TouchableOpacity style={styles.addButton} onPress={() => setIsAddOpen(true)} activeOpacity={0.75}>
                        <UserPlus color="#0F1B2D" size={18} />
                    </TouchableOpacity>
                </View>

                <View style={styles.searchRow}>
                    <View style={styles.searchWrapper}>
                        <Search color="#8A95A7" size={15} style={styles.searchIcon} />
                        <TextInput
                            style={styles.searchInput}
                            value={searchQuery}
                            onChangeText={setSearchQuery}
                            onFocus={handleSearchFocus}
                            placeholder="Search contacts..."
                            placeholderTextColor="#6b7280"
                            autoCapitalize="none"
                            autoCorrect={false}
                        />
                        {searchQuery.length > 0 && (
                            <TouchableOpacity onPress={handleSearchBlur} style={styles.clearBtn}>
                                <X color="#8A95A7" size={15} />
                            </TouchableOpacity>
                        )}
                    </View>
                </View>

                <Text style={styles.countLabel}>
                    {filtered.length} {filtered.length === 1 ? 'contact' : 'contacts'}
                </Text>

                <ScrollView
                    style={styles.list}
                    contentContainerStyle={styles.listContent}
                    showsVerticalScrollIndicator={false}
                    keyboardShouldPersistTaps="handled"
                    onScrollBeginDrag={() => DeviceEventEmitter.emit('onScrollDirection', 'up')}
                    onScroll={handleScroll}       
                    scrollEventThrottle={16}
                >
                    {filtered.length === 0 ? (
                        <View style={styles.emptyState}>
                            <User color="#2A3B55" size={48} style={{ marginBottom: 14 }} />
                            <Text style={styles.emptyTitle}>No contacts found</Text>
                            <Text style={styles.emptySub}>
                                {searchQuery ? 'Try a different search term.' : 'Tap + to add your first contact.'}
                            </Text>
                        </View>
                    ) : (
                        sortedLetters.map(letter => (
                            <View key={letter}>
                                <Text style={styles.sectionLetter}>{letter}</Text>
                                {sections[letter].map((contact) => {
                                    if (!contact) return null; 
                                    const avatarObj = contact.avatar ? avatars.find(a => a.id === contact.avatar) : null;
                                    
                                    return (
                                        <TouchableOpacity
                                            key={contact.id}
                                            style={styles.contactRow}
                                            onPress={() => {
                                                setSelectedContact(contact);
                                                setIsDetailOpen(true);
                                            }}
                                            activeOpacity={0.7}
                                        >
                                            <View style={[styles.avatar, { backgroundColor: 'transparent', overflow: 'hidden' }]}>
                                                {avatarObj ? (
                                                    <Image source={{ uri: avatarObj.url }} style={{ width: '100%', height: '100%', resizeMode: 'cover' }} />
                                                ) : (
                                                    <User color="#8A95A7" size={24} />
                                                )}
                                            </View>
                                            
                                            <View style={styles.contactInfo}>
                                                <Text style={styles.contactName}>{contact.name || 'Unknown Contact'}</Text>
                                                <Text style={styles.contactAddress}>{shortAddress(contact.address)}</Text>
                                            </View>
                                            <TouchableOpacity
                                                onPress={() => handleCopyAddress(contact)}
                                                style={styles.copyPill}
                                                activeOpacity={0.7}
                                            >
                                                {copiedId === contact.id
                                                    ? <CheckCircle2 color="#C8E62E" size={15} />
                                                    : <Copy color="#8A95A7" size={15} />
                                                }
                                            </TouchableOpacity>
                                        </TouchableOpacity>
                                    );
                                })}
                            </View>
                        ))
                    )}
                </ScrollView>
            </View>

            <ContactDetailSheet
                isVisible={isDetailOpen}
                onClose={() => setIsDetailOpen(false)}
                contact={selectedContact}
                onCopy={handleCopyAddress}
                copiedId={copiedId}
                onSend={handleSendToContact}
                onDelete={handleDeleteContact}
                avatars={avatars} 
            />

            <AddContactSheet 
                isVisible={isAddOpen}
                onClose={() => {
                    setIsAddOpen(false);
                    setScannedAddressFromQR('');
                }}
                onSave={handleSaveContact}
                initialAddress={scannedAddressFromQR}
                onScanQR={() => {
                    setIsAddOpen(false);
                    setTimeout(() => navigation.navigate('QRScanner', { 
                        returnScreen: 'ContactScreen',
                        username: username,            
                        wallet_address: wallet_address 
                    }), 300);
                }}
            />

            <BottomNav />
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: '#0F1B2D' },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 24, paddingTop: 18, paddingBottom: 8 },
    headerTitle: { color: 'white', fontSize: 26, fontWeight: '700', letterSpacing: 1.1 },
    addButton: { backgroundColor: '#C8E62E', width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center', shadowColor: '#C8E62E', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 8, elevation: 5 },
    searchRow: { paddingHorizontal: 24, paddingVertical: 12 },
    searchWrapper: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(26, 41, 66, 0.35)', borderWidth: 1, borderColor: 'rgba(42, 59, 85, 0.35)', borderRadius: 14, height: 46 },
    searchIcon: { marginLeft: 14, marginRight: 6 },
    searchInput: { flex: 1, color: 'white', fontSize: 14, height: '100%' },
    clearBtn: { padding: 10, paddingRight: 14 },
    countLabel: { color: '#4A5568', fontSize: 11, fontFamily: monoFont, letterSpacing: 0.8, paddingHorizontal: 24, marginBottom: 8, textTransform: 'uppercase' },
    list: { flex: 1 },
    listContent: { paddingHorizontal: 20, paddingBottom: 120 },
    sectionLetter: { color: '#C8E62E', fontSize: 11, fontWeight: '700', fontFamily: monoFont, letterSpacing: 1.2, marginTop: 20, marginBottom: 6, marginLeft: 4 },
    
    contactRow: { 
        flexDirection: 'row', 
        alignItems: 'center', 
        backgroundColor: '#152238', 
        borderWidth: 1, 
        borderColor: 'rgba(42, 59, 85, 0.5)', 
        paddingHorizontal: 16, 
        paddingVertical: 14, 
        borderRadius: 26, 
        marginBottom: 10, 
    },

    avatar: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginRight: 14, borderWidth: 1, borderColor: 'rgba(42, 59, 85, 0.5)' },
    contactInfo: { flex: 1 },
    contactName: { color: 'white', fontSize: 15, fontWeight: '600', marginBottom: 3 },
    contactAddress: { color: '#8A95A7', fontSize: 12, fontFamily: monoFont },
    copyPill: { padding: 8, marginRight: 4 },
    emptyState: { alignItems: 'center', marginTop: 80, paddingHorizontal: 24 },
    emptyTitle: { color: '#8A95A7', fontSize: 16, fontWeight: '600', marginBottom: 8 },
    emptySub: { color: '#4A5568', fontSize: 13, textAlign: 'center', lineHeight: 20 },
});