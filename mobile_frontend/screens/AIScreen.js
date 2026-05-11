import React, { useState, useRef, useEffect } from 'react';
import { View, Text, TextInput, TouchableOpacity, ScrollView, KeyboardAvoidingView, Platform, StyleSheet, DeviceEventEmitter, Animated, Alert, Dimensions, TouchableWithoutFeedback, PanResponder } from 'react-native';
import { Send, X } from 'lucide-react-native'; 
import { MessageBubble, TypingDots } from '../components/AIChatComponents'; 
import { BottomNav } from '../components/BottomNav';
import AsyncStorage from '@react-native-async-storage/async-storage'; 
import { useLivePrices } from '../assets/hooks/useLivePrices';

const { height: SCREEN_HEIGHT } = Dimensions.get('window');

const GATEWAY_URL = 'http://100.126.72.9:8088/api/gateway/vola/chat/'; 

export default function AIScreen({root}) {
  const initialGreeting = { id: '0', role: 'assistant', content: "Hey there, I am VOLA, your crypto analyst. Ask me anything." };
  const [messages, setMessages] = useState([initialGreeting]);
  const [input, setInput] = useState('');
  const [isTypingResponse, setIsTypingResponse] = useState(false);
  const scrollViewRef = useRef(null);
  const lastOffsetY = useRef(0);

  const slideAnim = useRef(new Animated.Value(SCREEN_HEIGHT)).current;
  const sheetOffset = useRef(SCREEN_HEIGHT);

  const [settingsVisible, setSettingsVisible] = useState(false);
  const [horizon, setHorizon] = useState('Mid Term');
  const [risk, setRisk] = useState('Balanced');
  
  const [availableAssets, setAvailableAssets] = useState(['BTC']); 
  const [asset, setAsset] = useState('BTC'); 

  const livePrices = useLivePrices('all');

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
    // -------------------

    const userMessage = { id: Date.now().toString(), role: 'user', content: trimmed };
    setMessages(prev => [...prev, userMessage]);
    setInput('');
    setIsTypingResponse(true); 
    
    try {
      const token = await AsyncStorage.getItem('access'); 

      const requestHeaders = {
        'Content-Type': 'application/json'
      };

      if (token && token !== 'null') {
        requestHeaders['Authorization'] = `Bearer ${token}`;
      }

      const response = await fetch(GATEWAY_URL, {
        method: 'POST',
        headers: requestHeaders,
        body: JSON.stringify({
          message: trimmed,
          horizon: horizon,
          risk: risk,
          asset: actualAssetId // <-- AICI TRIMITEM 'bitcoin' ÎN LOC DE 'BTC'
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
        {options.map((option) => {
          const isSelected = selectedValue === option;
          return (
            <TouchableOpacity
              key={option}
              style={[styles.optionButton, isSelected && styles.optionButtonSelected]}
              onPress={() => onSelect(option)}
              activeOpacity={0.7}
            >
              <Text style={[styles.optionText, isSelected && styles.optionTextSelected]}>
                {option}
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
        keyboardVerticalOffset={Platform.OS === 'ios' ? -100 : 0}
      >
        <View style={styles.header}>
          <TouchableOpacity 
            style={styles.clearButton} 
            onPress={clearChat}
            activeOpacity={0.7}
          >
            <Text style={styles.clearButtonText}>CLEAR</Text>
          </TouchableOpacity>

          <View style={styles.headerTextContainer}>
            <Text style={styles.headerTitle}>AI Assistant </Text>
            <Text style={styles.headerName}>VOLA </Text>
          </View>
        </View>

        <View style={styles.messagesContainer}>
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
          <TouchableOpacity onPress={() => toggleSettings(true)} activeOpacity={0.7}>
            <Text style={styles.footerSettings}>
              • ACCESS PERSONAL PREFERENCES •
            </Text>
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
            'INVESTMENT HORIZON', 
            ['Short', 'Mid Term', 'Long Term'], 
            horizon, 
            setHorizon
          )}

          {renderSelectionRow(
            'RISK TOLERANCE', 
            ['Conservative', 'Balanced', 'Aggressive'], 
            risk, 
            setRisk
          )}

          {renderSelectionRow(
            'TARGET ASSETS', 
            availableAssets, 
            asset, 
            setAsset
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
  clearButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: '#1a2332',
    borderWidth: 1,
    borderColor: 'rgba(212, 255, 0, 0.15)',
  },
  clearButtonText: {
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
  scrollContent: {
    paddingHorizontal: 20,
    paddingBottom: 140,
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
    paddingBottom: Platform.OS === 'ios' ? 90 : 80,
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
  footerSettings: {
    textAlign: 'center',
    color: '#d4ff0085',
    fontSize: 9,
    paddingTop: 20,
    marginBottom: -20,
    letterSpacing: 1,
    textTransform: 'uppercase',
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