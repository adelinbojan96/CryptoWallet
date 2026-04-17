import React, { useState, useRef, useEffect } from 'react';
import { View, Text, TextInput, TouchableOpacity, ScrollView, KeyboardAvoidingView, Platform, StyleSheet, DeviceEventEmitter, Animated, Alert, Dimensions, TouchableWithoutFeedback, PanResponder } from 'react-native';
import { Send, Mic, Trash2, X } from 'lucide-react-native';
import { RobotMascot, MessageBubble, TypingDots } from '../components/AIChatComponents';
import { BottomNav } from '../components/BottomNav';

const { height: SCREEN_HEIGHT } = Dimensions.get('window');

const MOCK_RESPONSES = [
  "I've processed your query through my neural pathways! Here's what I've synthesized for you.",
  "Excellent question! After cross-referencing my knowledge base, here's my best answer.",
  "My circuits are buzzing with ideas on this one. Let me break it down clearly for you.",
  "Processing complete. I've analyzed the patterns in your request — here's a thoughtful response.",
  "Fascinating input! I love this kind of challenge. Here's my perspective after thinking it through.",
  "I ran a full diagnostic on this topic. Here's what my training data reveals about it.",
  "My neural net activated on this one! After careful synthesis, here's what I've come up with.",
];

export default function AIScreen({root}) {
  const initialGreeting = { id: '0', role: 'assistant', content: "Hey there, I am VOLA, your crypto analyst. Ask me anything" };
  const [messages, setMessages] = useState([initialGreeting]);
  const [input, setInput] = useState('');
  const [mascotState, setMascotState] = useState('idle');
  const [isTypingResponse, setIsTypingResponse] = useState(false);
  const scrollViewRef = useRef(null);
  const lastOffsetY = useRef(0);

  const [settingsVisible, setSettingsVisible] = useState(false);
  const [horizon, setHorizon] = useState('Mid Term');
  const [risk, setRisk] = useState('Balanced');
  const [asset, setAsset] = useState('All Coins');

  const duckAnim = useRef(new Animated.Value(0)).current;
  const listenOpacity = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(SCREEN_HEIGHT)).current;
  const sheetOffset = useRef(SCREEN_HEIGHT);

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
    Animated.spring(duckAnim, {
      toValue: mascotState === 'typing' ? 60 : 0,
      tension: 40,
      friction: 6,
      useNativeDriver: true
    }).start();

    Animated.timing(listenOpacity, {
      toValue: mascotState === 'typing' ? 1 : 0,
      duration: 200,
      useNativeDriver: true
    }).start();
  }, [mascotState, duckAnim, listenOpacity]);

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
    setMascotState(val.length > 0 ? 'typing' : 'idle');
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
            setMascotState('idle');
            setIsTypingResponse(false);
          } 
        }
      ]
    );
  };

  const sendMessage = () => {
    const trimmed = input.trim();
    if (!trimmed || isTypingResponse) return;
    
    setMessages(prev => [...prev, { id: Date.now().toString(), role: 'user', content: trimmed }]);
    setInput('');
    setMascotState('thinking');
    setIsTypingResponse(true);
    
    setTimeout(() => {
      const text = MOCK_RESPONSES[Math.floor(Math.random() * MOCK_RESPONSES.length)];
      setMessages(prev => [...prev, { id: (Date.now() + 1).toString(), role: 'assistant', content: text }]);
      setMascotState('idle');
      setIsTypingResponse(false);
    }, 1800 + Math.random() * 1200);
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

  const lastAssistantIndex = messages.map(m => m.role).lastIndexOf('assistant');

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
            <Text style={styles.headerTitle}>AI Assistant</Text>
            <Text style={styles.headerName}>VOLA</Text>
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
            {messages.map((msg, index) => {
              const isLastAssistantMessage = index === lastAssistantIndex && !isTypingResponse;
              
              return (
                <View key={msg.id} style={styles.messageGroup}>
                  {isLastAssistantMessage && (
                    <>
                      <View style={styles.mascotWrapper}>
                        <Animated.View style={{ transform: [{ translateY: duckAnim }] }}>
                          <View style={styles.mascotScaler}>
                            <RobotMascot state={mascotState} />
                          </View>
                        </Animated.View>
                      </View>

                      <Animated.View style={[styles.listeningTextContainer, { opacity: listenOpacity }]}>
                        <Text style={styles.listeningText}>· I'm listening ·</Text>
                      </Animated.View>
                    </>
                  )}
                  <MessageBubble message={msg} />
                </View>
              );
            })}
            
            {isTypingResponse && (
              <View style={styles.messageGroup}>
                <View style={styles.mascotWrapper}>
                  <View style={styles.mascotScaler}>
                    <RobotMascot state="thinking" />
                  </View>
                </View>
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
            ['BTC', 'ETH', 'SOL', 'BNB', 'All Coins'], 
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
    fontSize: 10,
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
    paddingTop: 50,
  },
  messageGroup: {
    marginTop: 35, 
    marginBottom: 4,
    position: 'relative',
  },
  mascotWrapper: {
    position: 'absolute',
    top: -75,
    left: 12,
    zIndex: -1,
    height: 50,
    width: 40,
  },
  listeningTextContainer: {
    position: 'absolute',
    top: -25,
    left: 16,
    zIndex: 5,
  },
  listeningText: {
    color: '#4b5563',
    fontSize: 9,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
  },
  mascotScaler: {
    transform: [{ scale: 0.40 }],
    alignItems: 'center',
    marginTop: -45,
  },
  typingIndicator: {
    alignSelf: 'flex-start',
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
    fontSize: 10,
    paddingTop: 20,
    marginBottom: -10,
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