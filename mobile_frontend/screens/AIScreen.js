import React, { useState, useRef, useEffect } from 'react';
import { View, Text, TextInput, TouchableOpacity, ScrollView, KeyboardAvoidingView, Platform, StyleSheet, DeviceEventEmitter, Animated, Alert, Dimensions, TouchableWithoutFeedback, PanResponder, Image } from 'react-native';
import { Send, X } from 'lucide-react-native'; 
import { MessageBubble, TypingDots, RobotMascot } from '../components/AIChatComponents'; 
import { BottomNav } from '../components/BottomNav';
import AsyncStorage from '@react-native-async-storage/async-storage'; 
import { useLivePrices } from '../assets/hooks/useLivePrices';
import * as SecureStore from 'expo-secure-store';

const { height: SCREEN_HEIGHT } = Dimensions.get('window');

const GATEWAY_URL = 'http://100.126.72.9:8088/api/gateway/vola/chat/'; 

// Traducerea intervalelor: Afișaj curat pentru utilizator -> Valori pe înțelesul XGBoost
const horizonOptions = [
  { label: '24H', value: '1d' },
  { label: 'A Week', value: '7d' },
  { label: 'A Month', value: '30d' },
  { label: '3 Months', value: '180d' },
  { label: 'One Year', value: '365d' },
  { label: '3 Years', value: '1095d' } 
];

export default function AIScreen({root}) {
  const initialGreeting = { id: '0', role: 'assistant', content: "Hey there, I am VOLA, your quantitative crypto analyst. Ask me anything." };
  const [messages, setMessages] = useState([initialGreeting]);
  const [input, setInput] = useState('');
  const [isTypingResponse, setIsTypingResponse] = useState(false);
  const scrollViewRef = useRef(null);
  const lastOffsetY = useRef(0);

  const slideAnim = useRef(new Animated.Value(SCREEN_HEIGHT)).current;
  const sheetOffset = useRef(SCREEN_HEIGHT);

  const [settingsVisible, setSettingsVisible] = useState(false);
  
  // MATCHED TO BACKEND EXPECTATIONS
  const [horizon, setHorizon] = useState('30d');
  const [risk, setRisk] = useState('Balanced');
  const [usePersonalizedInfo, setUsePersonalizedInfo] = useState(false); 
  
  const [availableAssets, setAvailableAssets] = useState(['BTC']); 
  const [asset, setAsset] = useState('BTC'); 

  // Single Source of Truth: Totul vine din hook-ul tău live!
  const livePrices = useLivePrices('all');

  const mascotState = isTypingResponse 
    ? 'thinking' 
    : (input.trim().length > 0 ? 'typing' : 'idle');

  useEffect(() => {
    const activeSymbols = Object.values(livePrices).map(coin => coin.symbol);

    if (activeSymbols.length > 0) {
      const uniqueSymbols = [...new Set(activeSymbols)];
      
      setAvailableAssets(uniqueSymbols);

      if (!uniqueSymbols.includes(asset)) {
        setAsset(uniqueSymbols[0]);
      }
    }
  }, [livePrices]); 

  useEffect(() => {
    const listener = slideAnim.addListener(({ value }) => {
      sheetOffset.current = value;
    });
    return () => slideAnim.removeListener(listener);
  }, [slideAnim]);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, gestureState) =>
        Math.abs(gestureState.dy) > 4,

      onPanResponderMove: (_, gestureState) => {
        const newY = sheetOffset.current + gestureState.dy;
        if (newY >= 0) {
          slideAnim.setValue(newY);
        }
      },

      onPanResponderRelease: (_, gestureState) => {
        const shouldClose =
          gestureState.dy > 80 || gestureState.vy > 0.5;

        if (shouldClose) {
          setSettingsVisible(false);
          Animated.spring(slideAnim, {
            toValue: SCREEN_HEIGHT,
            useNativeDriver: true,
            friction: 8,
            tension: 65,
          }).start(() => {
            sheetOffset.current = SCREEN_HEIGHT;
          });
        } else {
          Animated.spring(slideAnim, {
            toValue: 0,
            useNativeDriver: true,
            friction: 8,
            tension: 65,
          }).start(() => {
            sheetOffset.current = 0;
          });
        }
      },
    })
  ).current;

  useEffect(() => {
    if (scrollViewRef.current) {
      setTimeout(() => {
        scrollViewRef.current.scrollToEnd({ animated: true });
      }, 100);
    }
  }, [messages.length, isTypingResponse]);

  const toggleSettings = (show) => {
    setSettingsVisible(show);
    Animated.spring(slideAnim, {
      toValue: show ? 0 : SCREEN_HEIGHT,
      useNativeDriver: true,
      friction: 8,
      tension: 65
    }).start(() => {
      sheetOffset.current = show ? 0 : SCREEN_HEIGHT;
    });
  };

  const handleInputChange = (val) => {
    setInput(val);
  };

  const clearChat = () => {
    Alert.alert(
      "Clear History",
      "Do you want to delete the chat history?",
      [
        { text: "Cancel", style: "cancel" },
        { 
          text: "Clear", 
          style: "destructive", 
          onPress: () => {
            setMessages([initialGreeting]);
            setIsTypingResponse(false);
          } 
        }
      ]
    );
  };

  const sendMessage = async () => {
    const trimmed = input.trim();
    if (!trimmed || isTypingResponse) return;
    
    const selectedCoinInfo = Object.values(livePrices).find(c => c.symbol === asset);
    const actualAssetId = selectedCoinInfo ? selectedCoinInfo.id : asset.toLowerCase();

    const userMessage = { id: Date.now().toString(), role: 'user', content: trimmed };
    setMessages(prev => [...prev, userMessage]);
    setInput('');
    setIsTypingResponse(true); 
    
    try {
      const token = await SecureStore.getItemAsync('jwt_token'); 

      const requestHeaders = {
        'Content-Type': 'application/json'
      };

      if (token) {
        requestHeaders['Authorization'] = `Bearer ${token}`;
      }

      const response = await fetch(GATEWAY_URL, {
        method: 'POST',
        headers: requestHeaders,
        body: JSON.stringify({
          message: trimmed,
          horizon: horizon,
          risk: risk,
          asset: actualAssetId,
          usePersonalizedInfo: usePersonalizedInfo 
        })
      });

      const data = await response.json();

      if (response.ok) {
        setMessages(prev => [...prev, { 
          id: (Date.now() + 1).toString(), 
          role: 'assistant', 
          content: data.content 
        }]);
      } else {
        setMessages(prev => [...prev, { 
          id: (Date.now() + 1).toString(), 
          role: 'assistant', 
          content: `Eroare sistem: ${data.error || 'Serverul AI nu răspunde.'}` 
        }]);
      }
    } catch (error) {
      console.error("Chat Error:", error);
      setMessages(prev => [...prev, { 
        id: (Date.now() + 1).toString(), 
        role: 'assistant', 
        content: "Network error. Nu mă pot conecta la Gateway." 
      }]);
    } finally {
      setIsTypingResponse(false);
    }
  };

  const handleScroll = (event) => {
    const currentOffsetY = event.nativeEvent.contentOffset.y;
    if (currentOffsetY > lastOffsetY.current + 5) {
      DeviceEventEmitter.emit('onScrollDirection', 'down');
    } else if (currentOffsetY < lastOffsetY.current - 5) {
      DeviceEventEmitter.emit('onScrollDirection', 'up');
    }
    lastOffsetY.current = currentOffsetY;
  };

  const renderSelectionRow = (title, options, selectedValue, onSelect) => (
    <View style={styles.settingsRow}>
      <Text style={styles.settingsLabel}>{title}</Text>
      <ScrollView 
        horizontal 
        showsHorizontalScrollIndicator={false} 
        bounces={false}
        overScrollMode="never"
        contentContainerStyle={styles.optionsContainer}
      >
        {options.map((opt) => {
          const isObject = typeof opt === 'object';
          const label = isObject ? opt.label : opt;
          const val = isObject ? opt.value : opt;
          const isSelected = selectedValue === val;
          return (
            <TouchableOpacity
              key={val}
              style={[styles.optionButton, isSelected && styles.optionButtonSelected]}
              onPress={() => onSelect(val)}
              activeOpacity={0.7}
            >
              <Text style={[styles.optionText, isSelected && styles.optionTextSelected]}>
                {label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );

  // Randare complet dinamică a listei de monede folosind useLivePrices
  const renderAssetSelectionRow = (title, options, selectedValue, onSelect) => (
    <View style={styles.settingsRow}>
      <Text style={styles.settingsLabel}>{title}</Text>
      <ScrollView 
        horizontal 
        showsHorizontalScrollIndicator={false} 
        bounces={false}
        overScrollMode="never"
        contentContainerStyle={styles.optionsContainer}
      >
        {options.map((option) => {
          const isSelected = selectedValue === option;
          
          // Căutăm datele venite din backend prin WebSocket stream
          const liveCoin = Object.values(livePrices).find(c => c.symbol === option);
          const coinName = liveCoin ? liveCoin.name : option;
          const coinLogo = liveCoin ? liveCoin.image : `https://public.binanceapi.com/static/images/common/web-lite/crypto/${option.toLowerCase()}.png`;

          return (
            <TouchableOpacity
              key={option}
              style={[styles.optionAssetButton, isSelected && styles.optionButtonSelected]}
              onPress={() => onSelect(option)}
              activeOpacity={0.7}
            >
              <Image source={{ uri: coinLogo }} style={styles.assetIcon} />
              <Text style={[styles.optionText, isSelected && styles.optionTextSelected]}>
                {coinName}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );

  return (
    <View style={styles.mainWrapper}>
      <KeyboardAvoidingView 
        style={styles.container} 
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? -60 : 0}
      >
        <View style={styles.header}>
          <View style={styles.leftControls}>
            <TouchableOpacity 
              style={styles.prefsButton} 
              onPress={() => toggleSettings(true)}
              activeOpacity={0.7}
            >
              <Text style={styles.prefsButtonText}>PREFERENCES</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.headerTextContainer}>
            <Text style={styles.headerTitle}>AI Assistant </Text>
            <Text style={styles.headerName}>VOLA </Text>
          </View>
        </View>

        <View style={styles.messagesContainer}>
          <View style={{ alignItems: 'center', paddingTop: 0, paddingBottom: 10, transform: [{ scale: 0.8 }] }}>
            <RobotMascot state={mascotState} />
          </View>

          <View style={styles.mascotDivider} />

          <ScrollView 
            ref={scrollViewRef}
            onScroll={handleScroll}
            scrollEventThrottle={16}
            onContentSizeChange={() => scrollViewRef.current?.scrollToEnd({ animated: true })}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            {messages.map((msg) => (
              <View key={msg.id} style={styles.messageGroup}>
                <MessageBubble message={msg} />
              </View>
            ))}
            
            {isTypingResponse && (
              <View style={styles.messageGroup}>
                <View style={styles.typingIndicator}>
                  <TypingDots />
                </View>
              </View>
            )}
          </ScrollView>
        </View>

        <View style={styles.inputArea}>
          <View style={styles.inputContainer}>
            <TextInput
              style={styles.input}
              value={input}
              onChangeText={handleInputChange}
              placeholder="Ask anything..."
              placeholderTextColor="#4b5563"
              editable={!isTypingResponse}
              onSubmitEditing={sendMessage}
            />
            <View style={styles.buttonGroup}>
              <TouchableOpacity 
                style={[styles.sendButton, (!input.trim() || isTypingResponse) && styles.sendButtonDisabled]} 
                onPress={sendMessage}
                disabled={!input.trim() || isTypingResponse}
              >
                <Send color="#0f1729" size={16} strokeWidth={2.5} />
              </TouchableOpacity>
            </View>
          </View>
          
          <TouchableOpacity 
            onPress={clearChat} 
            activeOpacity={0.7} 
            style={styles.clearConversationTouch}
          >
            <Text style={styles.clearConversationText}>Clear Chat</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>

      {settingsVisible && (
        <TouchableWithoutFeedback onPress={() => toggleSettings(false)}>
          <View style={styles.overlay} />
        </TouchableWithoutFeedback>
      )}

      <Animated.View 
        style={[
          styles.settingsSheet, 
          { transform: [{ translateY: slideAnim }] }
        ]}
      >
        <View {...panResponder.panHandlers}>
          <View style={styles.dragHandleContainer}>
            <View style={styles.dragHandle} />
          </View>

          <View style={styles.settingsHeader}>
            <Text style={styles.settingsTitle}>PERSONAL PREFERENCES</Text>
            <TouchableOpacity onPress={() => toggleSettings(false)} style={styles.closeButton}>
              <X color="#4b5563" size={20} />
            </TouchableOpacity>
          </View>
        </View>

        <ScrollView 
          showsVerticalScrollIndicator={false}
          bounces={false}
          overScrollMode="never"
          contentContainerStyle={styles.settingsScrollContent}
        >
          {renderSelectionRow(
            'QUANTITATIVE MODEL', 
            ['Enabled', 'Disabled'], 
            usePersonalizedInfo ? 'Enabled' : 'Disabled', 
            (val) => setUsePersonalizedInfo(val === 'Enabled')
          )}

          {usePersonalizedInfo && (
            <>
              {renderSelectionRow(
                'INVESTMENT HORIZON', 
                horizonOptions, 
                horizon, 
                setHorizon
              )}

              {renderSelectionRow(
                'RISK TOLERANCE', 
                ['Conservative', 'Balanced', 'Aggressive'], 
                risk, 
                setRisk
              )}

              {renderAssetSelectionRow(
                'TARGET ASSETS', 
                availableAssets, 
                asset, 
                setAsset
              )}
            </>
          )}
        </ScrollView>
      </Animated.View>

      <BottomNav />
    </View>
  );
}

const styles = StyleSheet.create({
  mainWrapper: {
    flex: 1,
    backgroundColor: '#0f1729',
  },
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingTop: 60,
    paddingBottom: 24,
    zIndex: 20,
    backgroundColor: '#0f1729',
  },
  leftControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  prefsButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: '#1a2332',
    borderWidth: 1,
    borderColor: 'rgba(212, 255, 0, 0.15)',
  },
  prefsButtonText: {
    color: '#d4ff00',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
  },
  headerTextContainer: {
    alignItems: 'flex-end',
  },
  headerTitle: {
    color: '#d4ff00',
    fontSize: Platform.select({ios: 10, android: 8}),
    letterSpacing: 2,
    textTransform: 'uppercase',
  },
  headerName: {
    color: 'white',
    marginTop: 2,
    fontWeight: 'bold',
    letterSpacing: 1.1
  },
  messagesContainer: {
    flex: 1,
  },
  mascotDivider: {
    height: 1,
    backgroundColor: '#d4ff00',
    opacity: 0.25,                  
    marginHorizontal: 24,           
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingBottom: 20, 
    paddingTop: 10, 
  },
  messageGroup: {
    marginTop: 15, 
    marginBottom: 4,
    position: 'relative',
  },
  typingIndicator: {
    alignSelf: 'flex-start',
    marginLeft: 10,
  },
  inputArea: {
    paddingHorizontal: 20,
    paddingBottom: Platform.OS === 'ios' ? 40 : 30, 
    backgroundColor: '#0f1729',
    zIndex: 20,
  },
  inputContainer: {
    backgroundColor: '#1a2332',
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderColor: 'rgba(212, 255, 0, 0.1)',
    borderWidth: 1,
  },
  input: {
    flex: 1,
    color: 'white',
    fontSize: 14,
    padding: 0,
  },
  buttonGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sendButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#d4ff00',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendButtonDisabled: {
    opacity: 0.3,
  },
  clearConversationTouch: {
    paddingTop: 12,
    alignItems: 'center',
  },
  clearConversationText: {
    color: '#d4ff00', 
    fontSize: 11,
    letterSpacing: 1.4,
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(15, 23, 41, 0.7)',
    zIndex: 30,
  },
  settingsSheet: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#151d2a',
    borderTopLeftRadius: 60,
    borderTopRightRadius: 60,
    padding: 24,
    paddingTop: 12,
    zIndex: 40,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -5 },
    shadowOpacity: 0.5,
    shadowRadius: 15,
    elevation: 25,
    maxHeight: SCREEN_HEIGHT * 0.75,
  },
  settingsScrollContent: {
    paddingBottom: Platform.OS === 'ios' ? 50 : 30,
  },
  dragHandleContainer: {
    width: '100%',
    alignItems: 'center',
    marginBottom: 16,
    paddingVertical: 8,
  },
  dragHandle: {
    width: 44,
    height: 5,
    backgroundColor: '#334155',
    borderRadius: 3,
  },
  settingsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 28,
  },
  settingsTitle: {
    color: '#4b5563',
    fontSize: 12,
    letterSpacing: 1.5,
    fontWeight: 'bold',
  },
  closeButton: {
    padding: 4,
  },
  settingsRow: {
    marginBottom: 28,
  },
  settingsLabel: {
    color: '#64748b',
    fontSize: 11,
    letterSpacing: 1.5,
    marginBottom: 14,
    textTransform: 'uppercase',
    fontWeight: '600',
  },
  optionsContainer: {
    flexDirection: 'row',
    gap: 12,
    paddingRight: 20,
  },
  optionButton: {
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    backgroundColor: '#1e293b',
    marginRight: 10,
  },
  optionAssetButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    backgroundColor: '#1e293b',
    marginRight: 10,
  },
  assetIcon: {
    width: 20,
    height: 20,
    marginRight: 8,
    borderRadius: 10,
  },
  optionButtonSelected: {
    backgroundColor: '#d4ff00',
    borderColor: '#d4ff00',
    shadowColor: '#d4ff00',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.4,
    shadowRadius: 3,
    elevation: 8,
  },
  optionText: {
    color: '#94a3b8',
    fontSize: 14,
    fontWeight: '500',
  },
  optionTextSelected: {
    color: '#0f1729',
    fontWeight: '700',
  },
});