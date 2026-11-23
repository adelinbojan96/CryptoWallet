import React, { useState, useRef, useEffect } from 'react';
import { View, Text, Animated, StyleSheet, Platform, TouchableWithoutFeedback } from 'react-native';
import Svg, { Rect, Circle, Line, Path, G, Defs, LinearGradient, Stop } from 'react-native-svg';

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

    return () => {
      clearTimeout(blinkTimer);
      clearTimeout(resetTimer);
    };
  }, [active]);

  return isBlinking;
}

const THINKING_TERMS = [
  { id: 1, text: "∑ P(x)", left: -20, top: 20, delay: 0, duration: 2100, size: 12 },
  { id: 2, text: "RSI > 70", left: -45, top: 70, delay: 1000, duration: 2300, size: 11 },
  { id: 3, text: "μ = 0", left: -15, top: 110, delay: 1800, duration: 2200, size: 12 },
  { id: 4, text: "β = 1.42", left: -25, top: -30, delay: 1400, duration: 2500, size: 12 },
  { id: 5, text: "∫ f(x)dx", left: 10, top: -20, delay: 1500, duration: 2400, size: 13 },
  { id: 6, text: "f: X → Y", left: 95, top: -25, delay: 700, duration: 2800, size: 12 },
  { id: 7, text: "MACD Cross", left: 130, top: 30, delay: 500, duration: 2500, size: 11 },
  { id: 8, text: "XGBoost", left: 140, top: 80, delay: 200, duration: 2800, size: 14 },
  { id: 9, text: "σ² Variance", left: 125, top: -5, delay: 800, duration: 2200, size: 12 },
  { id: 10, text: "α = 0.01", left: 145, top: 50, delay: 1200, duration: 2600, size: 10 },
];

const FloatingTerm = ({ text, left, top, delay, duration, size }) => {
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const animation = Animated.sequence([
      Animated.delay(delay),
      Animated.loop(
        Animated.timing(anim, {
          toValue: 1,
          duration,
          useNativeDriver: true
        })
      )
    ]);

    animation.start();

    return () => animation.stop();
  }, [anim, delay, duration]);

  const translateY = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -40]
  });

  const opacity = anim.interpolate({
    inputRange: [0, 0.2, 0.8, 1],
    outputRange: [0, 0.4, 0.4, 0]
  });

  return (
    <Animated.Text
      style={{
        position: 'absolute',
        left,
        top,
        fontSize: size,
        color: '#38bdf8',
        opacity,
        transform: [{ translateY }],
        fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
        fontWeight: 'bold',
        zIndex: -1,
      }}
    >
      {text}
    </Animated.Text>
  );
};

export function RobotMascot({ state }) {
  const [isPetted, setIsPetted] = useState(false);
  const scaleAnim = useRef(new Animated.Value(1)).current;

  const isBlinking = useBlinkAnimation(state === 'idle' && !isPetted);
  const isThinking = state === 'thinking';

  const eyeScaleY = isPetted ? 0.15 : (isBlinking ? 0.06 : 1);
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
        Animated.timing(floatAnim, {
          toValue: floatUp,
          duration,
          useNativeDriver: true
        }),
        Animated.timing(floatAnim, {
          toValue: 0,
          duration,
          useNativeDriver: true
        })
      ])
    );

    loop.start();

    return () => loop.stop();
  }, [state, floatAnim]);

  const handlePressIn = () => {
    setIsPetted(true);
    Animated.spring(scaleAnim, { 
      toValue: 0.9, 
      friction: 5, 
      tension: 100, 
      useNativeDriver: true 
    }).start();
  };

  const handlePressOut = () => {
    setIsPetted(false);
    Animated.spring(scaleAnim, { 
      toValue: 1, 
      friction: 3, 
      tension: 50, 
      useNativeDriver: true 
    }).start();
  };

  const mouthCurve = isPetted ? "M 50 84 Q 74 108 98 84" : "M 54 87 Q 74 100 94 87";
  
  const eyeColor = isPetted ? '#38bdf8' : (isThinking ? '#d4ff00' : '#4ade80');
  const accentBlue = '#38bdf8';
  const bodyDark = '#0f1729';
  const bodyMid = '#1a2332';
  const stroke = '#d4ff00';

  return (
    <TouchableWithoutFeedback onPressIn={handlePressIn} onPressOut={handlePressOut} delayPressIn={0}>
      <Animated.View style={{ transform: [{ translateY: floatAnim }, { scale: scaleAnim }] }}>
        <View style={{ position: 'relative' }}>
          {isThinking && THINKING_TERMS.map(term => (
            <FloatingTerm key={term.id} {...term} />
          ))}

          <Svg width="148" height="172" viewBox="0 0 148 172" fill="none">
            <Defs>
              <LinearGradient id="headGrad" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#223050" />
                <Stop offset="1" stopColor={bodyMid} />
              </LinearGradient>

              <LinearGradient id="bodyGrad" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#1e3a5f" />
                <Stop offset="0.5" stopColor="#162840" />
                <Stop offset="1" stopColor={bodyDark} />
              </LinearGradient>

              <LinearGradient id="panelGrad" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#0a1628" />
                <Stop offset="1" stopColor="#0d1e35" />
              </LinearGradient>

              <LinearGradient id="shoulderShine" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#2a4a6e" stopOpacity="1" />
                <Stop offset="1" stopColor="#0f1f35" stopOpacity="1" />
              </LinearGradient>
            </Defs>

            <Line
              x1="74"
              y1="10"
              x2="74"
              y2="34"
              stroke={stroke}
              strokeWidth="2.5"
              strokeLinecap="round"
            />

            <Circle cx="74" cy="7" r="9" fill={stroke} fillOpacity="0.12" />
            <Circle cx="74" cy="7" r="6.5" fill={stroke} opacity={isThinking ? 0.6 : 1} />
            <Circle cx="74" cy="7" r="3" fill="white" opacity="0.9" />

            <Rect
              x="18"
              y="34"
              width="112"
              height="76"
              rx="26"
              fill={stroke}
              fillOpacity="0.07"
            />

            <Rect
              x="20"
              y="36"
              width="108"
              height="74"
              rx="24"
              fill="url(#headGrad)"
              stroke={stroke}
              strokeWidth="1.8"
            />

            <Rect
              x="30"
              y="38"
              width="88"
              height="12"
              rx="8"
              fill="white"
              fillOpacity="0.04"
            />

            <Circle cx="52" cy="66" r="16" fill={bodyDark} />
            <Circle
              cx="52"
              cy="66"
              r="13"
              fill="#0a1220"
              stroke={accentBlue}
              strokeWidth="1.2"
              strokeOpacity="0.5"
            />

            <G origin="52, 66" scaleY={eyeScaleY}>
              <Circle cx="52" cy="66" r="9" fill={eyeColor} />
              <Circle cx="55" cy={isThinking || isPetted ? "61" : "63"} r="3.5" fill="white" fillOpacity="0.9" />
              <Circle cx="52" cy="66" r="9" fill={eyeColor} fillOpacity="0.3" />
            </G>

            <Circle cx="96" cy="66" r="16" fill={bodyDark} />
            <Circle
              cx="96"
              cy="66"
              r="13"
              fill="#0a1220"
              stroke={accentBlue}
              strokeWidth="1.2"
              strokeOpacity="0.5"
            />

            <G origin="96, 66" scaleY={eyeScaleY}>
              <Circle cx="96" cy="66" r="9" fill={eyeColor} />
              <Circle cx="99" cy={isThinking || isPetted ? "61" : "63"} r="3.5" fill="white" fillOpacity="0.9" />
              <Circle cx="96" cy="66" r="9" fill={eyeColor} fillOpacity="0.3" />
            </G>

            {isThinking ? (
              <>
                <Rect
                  x="52"
                  y="88"
                  width="44"
                  height="8"
                  rx="4"
                  fill="#0a1220"
                  stroke="#334155"
                  strokeWidth="1"
                />

                <Rect x="54" y="90" width="10" height="4" rx="2" fill={stroke} fillOpacity="0.6" />
                <Rect x="67" y="90" width="10" height="4" rx="2" fill={stroke} fillOpacity="0.3" />
                <Rect x="80" y="90" width="10" height="4" rx="2" fill={stroke} fillOpacity="0.15" />
              </>
            ) : (
              <Path
                d={mouthCurve}
                stroke={eyeColor}
                strokeWidth={isPetted ? "3.5" : "2.8"}
                fill="none"
                strokeLinecap="round"
              />
            )}

            <Rect
              x="5"
              y="54"
              width="18"
              height="30"
              rx="9"
              fill="url(#shoulderShine)"
              stroke={stroke}
              strokeWidth="1.5"
            />

            <Circle cx="14" cy="69" r="4.5" fill={accentBlue} fillOpacity="0.9" />
            <Circle cx="14" cy="69" r="2" fill="white" fillOpacity="0.7" />

            <Rect
              x="125"
              y="54"
              width="18"
              height="30"
              rx="9"
              fill="url(#shoulderShine)"
              stroke={stroke}
              strokeWidth="1.5"
            />

            <Circle cx="136" cy="69" r="4.5" fill={accentBlue} fillOpacity="0.9" />
            <Circle cx="136" cy="69" r="2" fill="white" fillOpacity="0.7" />

            <Rect
              x="62"
              y="110"
              width="24"
              height="12"
              rx="5"
              fill={bodyMid}
              stroke={stroke}
              strokeWidth="1.2"
            />

            <Line
              x1="68"
              y1="113"
              x2="80"
              y2="113"
              stroke={stroke}
              strokeWidth="1"
              strokeOpacity="0.4"
              strokeLinecap="round"
            />

            <Line
              x1="68"
              y1="117"
              x2="80"
              y2="117"
              stroke={accentBlue}
              strokeWidth="0.8"
              strokeOpacity="0.4"
              strokeLinecap="round"
            />

            <Rect
              x="22"
              y="121"
              width="104"
              height="48"
              rx="16"
              fill={stroke}
              fillOpacity="0.05"
            />

            <Rect
              x="24"
              y="123"
              width="100"
              height="46"
              rx="15"
              fill="url(#bodyGrad)"
              stroke={stroke}
              strokeWidth="1.8"
            />

            <Rect
              x="34"
              y="131"
              width="80"
              height="30"
              rx="9"
              fill="url(#panelGrad)"
              stroke={accentBlue}
              strokeWidth="0.8"
              strokeOpacity="0.4"
            />

            <Circle
              cx="74"
              cy="146"
              r="11"
              fill={bodyDark}
              stroke={eyeColor}
              strokeWidth="1.5"
            />

            <Circle cx="74" cy="146" r="7" fill={eyeColor} fillOpacity="0.15" />
            <Circle cx="74" cy="146" r="5" fill={eyeColor} />
            <Circle cx="71.5" cy="143.5" r="1.8" fill="white" fillOpacity="0.75" />

            <Rect
              x="38"
              y="134"
              width="14"
              height="8"
              rx="3"
              fill={bodyDark}
              stroke={stroke}
              strokeWidth="0.8"
            />

            <Circle cx="42" cy="138" r="2.2" fill={stroke} fillOpacity="0.9" />
            <Circle cx="48" cy="138" r="2.2" fill={accentBlue} fillOpacity="0.6" />

            <Rect
              x="96"
              y="134"
              width="14"
              height="8"
              rx="3"
              fill={bodyDark}
              stroke={accentBlue}
              strokeWidth="0.8"
            />

            <Circle cx="100" cy="138" r="2.2" fill={accentBlue} fillOpacity="0.9" />
            <Circle cx="106" cy="138" r="2.2" fill={stroke} fillOpacity="0.5" />

            <Line
              x1="40"
              y1="152"
              x2="58"
              y2="152"
              stroke={stroke}
              strokeWidth="1"
              strokeOpacity="0.3"
              strokeLinecap="round"
            />

            <Line
              x1="63"
              y1="152"
              x2="85"
              y2="152"
              stroke={accentBlue}
              strokeWidth="0.8"
              strokeOpacity="0.3"
              strokeLinecap="round"
            />

            <Line
              x1="90"
              y1="152"
              x2="108"
              y2="152"
              stroke={stroke}
              strokeWidth="1"
              strokeOpacity="0.3"
              strokeLinecap="round"
            />
          </Svg>
        </View>
      </Animated.View>
    </TouchableWithoutFeedback>
  );
}

export function MessageBubble({ message }) {
  const isUser = message.role === 'user';

  const opacityAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(12)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacityAnim, {
        toValue: 1,
        duration: 250,
        useNativeDriver: true
      }),
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 250,
        useNativeDriver: true
      })
    ]).start();
  }, [opacityAnim, slideAnim]);

  return (
    <Animated.View
      style={[
        styles.messageRow,
        isUser ? styles.messageRowUser : styles.messageRowBot,
        {
          opacity: opacityAnim,
          transform: [{ translateY: slideAnim }]
        }
      ]}
    >
      <View style={[styles.bubble, isUser ? styles.bubbleUser : styles.bubbleBot]}>
        <Text style={isUser ? styles.textUser : styles.textBot}>
          {message.content}
        </Text>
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
      const loop = Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(anim, {
            toValue: -5,
            duration: 300,
            useNativeDriver: true
          }),
          Animated.timing(anim, {
            toValue: 0,
            duration: 300,
            useNativeDriver: true
          }),
          Animated.delay(600 - delay)
        ])
      );
      loop.start();
      return loop;
    };

    const loop1 = animateDot(dot1, 0);
    const loop2 = animateDot(dot2, 150);
    const loop3 = animateDot(dot3, 300);

    return () => {
      loop1.stop();
      loop2.stop();
      loop3.stop();
    };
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

  messageRowUser: {
    justifyContent: 'flex-end'
  },

  messageRowBot: {
    justifyContent: 'flex-start'
  },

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

  textUser: {
    color: '#0f1729',
    fontSize: 14,
    lineHeight: 20
  },

  textBot: {
    color: '#e5e7eb',
    fontSize: 14,
    lineHeight: 20
  },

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
