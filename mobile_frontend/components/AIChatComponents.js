import React, { useState, useRef, useEffect } from 'react';
import { View, Text, Animated, StyleSheet } from 'react-native';
import Svg, { Rect, Circle, Line, Path, G, Defs, LinearGradient, Stop, Ellipse, Polygon } from 'react-native-svg';

export function useBlinkAnimation(active) {
  const [isBlinking, setIsBlinking] = useState(false);
  
  useEffect(() => {
    if (!active) return;
    let blinkTimer;
    let resetTimer;
    
    const scheduleBlink = () => {
      const delay = 2200 + Math.random() * 2800;
      blinkTimer = setTimeout(() => {
        setIsBlinking(true);
        resetTimer = setTimeout(() => {
          setIsBlinking(false);
          scheduleBlink();
        }, 130);
      }, delay);
    };
    
    scheduleBlink();
    return () => { clearTimeout(blinkTimer); clearTimeout(resetTimer); };
  }, [active]);
  
  return isBlinking;
}

export function RobotMascot({ state }) {
  const isBlinking = useBlinkAnimation(state === 'idle');
  const eyeScaleY = isBlinking ? 0.06 : 1;
  const isThinking = state === 'thinking';

  const floatAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (state === 'typing') {
      floatAnim.stopAnimation();
      return;
    }

    const floatUp = state === 'idle' ? -7 : -4;
    const duration = state === 'idle' ? 1300 : 700;

    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(floatAnim, { toValue: floatUp, duration, useNativeDriver: true }),
        Animated.timing(floatAnim, { toValue: 0, duration, useNativeDriver: true })
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [state, floatAnim]);

  const eyeColor   = isThinking ? '#d4ff00' : '#4ade80';
  const accentBlue = '#38bdf8';
  const bodyDark   = '#0f1729';
  const bodyMid    = '#1a2332';
  const bodyLight  = '#1e2d42';
  const stroke     = '#d4ff00';

  return (
    <Animated.View style={{ transform: [{ translateY: floatAnim }] }}>
      <Svg width="148" height="172" viewBox="0 0 148 172" fill="none">
        <Defs>
          {/* Head gradient */}
          <LinearGradient id="headGrad" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#223050" />
            <Stop offset="1" stopColor={bodyMid} />
          </LinearGradient>
          {/* Body gradient */}
          <LinearGradient id="bodyGrad" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0"   stopColor="#1e3a5f" />
            <Stop offset="0.5" stopColor="#162840" />
            <Stop offset="1"   stopColor={bodyDark} />
          </LinearGradient>
          {/* Chest panel gradient */}
          <LinearGradient id="panelGrad" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#0a1628" />
            <Stop offset="1" stopColor="#0d1e35" />
          </LinearGradient>
          {/* Arm gradient */}
          <LinearGradient id="armGrad" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#1a2d45" />
            <Stop offset="1" stopColor={bodyMid} />
          </LinearGradient>
          {/* Shoulder shine */}
          <LinearGradient id="shoulderShine" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#2a4a6e" stopOpacity="1" />
            <Stop offset="1" stopColor="#0f1f35" stopOpacity="1" />
          </LinearGradient>
        </Defs>

        {/* ── Antenna ── */}
        <Line x1="74" y1="10" x2="74" y2="34" stroke={stroke} strokeWidth="2.5" strokeLinecap="round" />
        {/* antenna glow ring */}
        <Circle cx="74" cy="7"  r="9"   fill={stroke} fillOpacity="0.12" />
        <Circle cx="74" cy="7"  r="6.5" fill={stroke} opacity={isThinking ? 0.6 : 1} />
        <Circle cx="74" cy="7"  r="3"   fill="white"  opacity="0.9" />

        {/* ── Head ── */}
        {/* outer glow border */}
        <Rect x="18" y="34" width="112" height="76" rx="26" fill={stroke} fillOpacity="0.07" />
        {/* head body */}
        <Rect x="20" y="36" width="108" height="74" rx="24" fill="url(#headGrad)" stroke={stroke} strokeWidth="1.8" />
        {/* inner top shine strip */}
        <Rect x="30" y="38" width="88"  height="12" rx="8"  fill="white" fillOpacity="0.04" />

        {/* ── Eyes ── */}
        {/* left eye socket */}
        <Circle cx="52"  cy="66" r="16" fill={bodyDark} />
        <Circle cx="52"  cy="66" r="13" fill="#0a1220" stroke={accentBlue} strokeWidth="1.2" strokeOpacity="0.5" />
        <G origin="52, 66" scaleY={eyeScaleY}>
          <Circle cx="52"  cy="66" r="9"   fill={eyeColor} />
          <Circle cx="55"  cy={isThinking ? "61" : "63"} r="3.5" fill="white" fillOpacity="0.9" />
          <Circle cx="52"  cy="66" r="9"   fill={eyeColor} fillOpacity="0.3" />
        </G>

        {/* right eye socket */}
        <Circle cx="96" cy="66" r="16" fill={bodyDark} />
        <Circle cx="96" cy="66" r="13" fill="#0a1220" stroke={accentBlue} strokeWidth="1.2" strokeOpacity="0.5" />
        <G origin="96, 66" scaleY={eyeScaleY}>
          <Circle cx="96"  cy="66" r="9"   fill={eyeColor} />
          <Circle cx="99"  cy={isThinking ? "61" : "63"} r="3.5" fill="white" fillOpacity="0.9" />
          <Circle cx="96"  cy="66" r="9"   fill={eyeColor} fillOpacity="0.3" />
        </G>

        {/* ── Mouth ── */}
        {isThinking ? (
          <>
            <Rect x="52" y="88" width="44" height="8" rx="4" fill="#0a1220" stroke="#334155" strokeWidth="1" />
            <Rect x="54" y="90" width="10" height="4" rx="2" fill={stroke} fillOpacity="0.6" />
            <Rect x="67" y="90" width="10" height="4" rx="2" fill={stroke} fillOpacity="0.3" />
            <Rect x="80" y="90" width="10" height="4" rx="2" fill={stroke} fillOpacity="0.15" />
          </>
        ) : (
          <Path d="M 54 87 Q 74 100 94 87" stroke={eyeColor} strokeWidth="2.8" fill="none" strokeLinecap="round" />
        )}

        {/* ── Arms / Shoulder joints ── */}
        {/* left shoulder */}
        <Rect x="5"  y="54" width="18" height="30" rx="9"  fill="url(#shoulderShine)" stroke={stroke} strokeWidth="1.5" />
        <Circle cx="14"  cy="69" r="4.5" fill={accentBlue} fillOpacity="0.9" />
        <Circle cx="14"  cy="69" r="2"   fill="white"      fillOpacity="0.7" />
        {/* right shoulder */}
        <Rect x="125" y="54" width="18" height="30" rx="9"  fill="url(#shoulderShine)" stroke={stroke} strokeWidth="1.5" />
        <Circle cx="136" cy="69" r="4.5" fill={accentBlue} fillOpacity="0.9" />
        <Circle cx="136" cy="69" r="2"   fill="white"      fillOpacity="0.7" />

        {/* ── Neck connector ── */}
        <Rect x="62" y="110" width="24" height="12" rx="5" fill={bodyMid} stroke={stroke} strokeWidth="1.2" />
        <Line x1="68" y1="113" x2="80" y2="113" stroke={stroke}   strokeWidth="1"   strokeOpacity="0.4" strokeLinecap="round"/>
        <Line x1="68" y1="117" x2="80" y2="117" stroke={accentBlue} strokeWidth="0.8" strokeOpacity="0.4" strokeLinecap="round"/>

        {/* ── Body / Torso ── */}
        {/* outer glow */}
        <Rect x="22" y="121" width="104" height="48" rx="16" fill={stroke} fillOpacity="0.05" />
        {/* torso */}
        <Rect x="24" y="123" width="100" height="46" rx="15" fill="url(#bodyGrad)" stroke={stroke} strokeWidth="1.8" />
        {/* chest panel recessed */}
        <Rect x="34" y="131" width="80"  height="30" rx="9"  fill="url(#panelGrad)" stroke={accentBlue} strokeWidth="0.8" strokeOpacity="0.4" />

        {/* power core */}
        <Circle cx="74"  cy="146" r="11"  fill={bodyDark}  stroke={eyeColor} strokeWidth="1.5" />
        <Circle cx="74"  cy="146" r="7"   fill={eyeColor}  fillOpacity="0.15" />
        <Circle cx="74"  cy="146" r="5"   fill={eyeColor} />
        <Circle cx="71.5" cy="143.5" r="1.8" fill="white" fillOpacity="0.75" />

        {/* left status lights */}
        <Rect x="38" y="134" width="14" height="8" rx="3" fill={bodyDark} stroke={stroke}     strokeWidth="0.8" />
        <Circle cx="42"  cy="138" r="2.2" fill={stroke}     fillOpacity="0.9" />
        <Circle cx="48"  cy="138" r="2.2" fill={accentBlue} fillOpacity="0.6" />

        {/* right status lights */}
        <Rect x="96" y="134" width="14" height="8" rx="3" fill={bodyDark} stroke={accentBlue} strokeWidth="0.8" />
        <Circle cx="100" cy="138" r="2.2" fill={accentBlue} fillOpacity="0.9" />
        <Circle cx="106" cy="138" r="2.2" fill={stroke}     fillOpacity="0.5" />

        {/* bottom vent lines */}
        <Line x1="40" y1="152" x2="58" y2="152" stroke={stroke}     strokeWidth="1"   strokeOpacity="0.3" strokeLinecap="round" />
        <Line x1="63" y1="152" x2="85" y2="152" stroke={accentBlue} strokeWidth="0.8" strokeOpacity="0.3" strokeLinecap="round" />
        <Line x1="90" y1="152" x2="108" y2="152" stroke={stroke}    strokeWidth="1"   strokeOpacity="0.3" strokeLinecap="round" />
      </Svg>
    </Animated.View>
  );
}

export function MessageBubble({ message }) {
  const isUser = message.role === 'user';
  const opacityAnim = useRef(new Animated.Value(0)).current;
  const slideAnim   = useRef(new Animated.Value(12)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacityAnim, { toValue: 1, duration: 250, useNativeDriver: true }),
      Animated.timing(slideAnim,   { toValue: 0, duration: 250, useNativeDriver: true })
    ]).start();
  }, [opacityAnim, slideAnim]);

  return (
    <Animated.View style={[styles.messageRow, isUser ? styles.messageRowUser : styles.messageRowBot, { opacity: opacityAnim, transform: [{ translateY: slideAnim }] }]}>
      <View style={[styles.bubble, isUser ? styles.bubbleUser : styles.bubbleBot]}>
        <Text style={isUser ? styles.textUser : styles.textBot}>{message.content}</Text>
      </View>
    </Animated.View>
  );
}

export function TypingDots() {
  const dot1 = useRef(new Animated.Value(0)).current;
  const dot2 = useRef(new Animated.Value(0)).current;
  const dot3 = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const animateDot = (anim, delay) => {
      Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(anim, { toValue: -5, duration: 300, useNativeDriver: true }),
          Animated.timing(anim, { toValue:  0, duration: 300, useNativeDriver: true }),
          Animated.delay(600 - delay)
        ])
      ).start();
    };
    animateDot(dot1, 0);
    animateDot(dot2, 150);
    animateDot(dot3, 300);
  }, [dot1, dot2, dot3]);

  return (
    <View style={styles.typingDotsContainer}>
      <Animated.View style={[styles.typingDot, { transform: [{ translateY: dot1 }] }]} />
      <Animated.View style={[styles.typingDot, { transform: [{ translateY: dot2 }] }]} />
      <Animated.View style={[styles.typingDot, { transform: [{ translateY: dot3 }] }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  messageRow: {
    flexDirection: 'row',
    width: '100%',
    marginBottom: 12,
  },
  messageRowUser: { justifyContent: 'flex-end' },
  messageRowBot:  { justifyContent: 'flex-start' },
  bubble: {
    maxWidth: '82%',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 16,
  },
  bubbleUser: {
    backgroundColor: '#d4ff00',
    borderBottomRightRadius: 4,
  },
  bubbleBot: {
    backgroundColor: '#1a2332',
    borderBottomLeftRadius: 4,
    borderColor: 'rgba(212, 255, 0, 0.1)',
    borderWidth: 1,
  },
  textUser: { color: '#0f1729', fontSize: 14, lineHeight: 20 },
  textBot:  { color: '#e5e7eb', fontSize: 14, lineHeight: 20 },
  typingDotsContainer: {
    backgroundColor: '#1a2332',
    borderColor: 'rgba(212, 255, 0, 0.1)',
    borderWidth: 1,
    borderRadius: 16,
    borderBottomLeftRadius: 4,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
  },
  typingDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#d4ff00',
  },
});