import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

export type VoiceAuraState = 'idle' | 'listening' | 'loading' | 'speaking';

/**
 * Gemini-Live-style vertical waveform trigger icon (| || |).
 */
export function VoiceLiveWaveIcon({ size = 20, color = '#0F172A' }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x="4.5" y="9" width="2.2" height="6" rx="1.1" fill={color} />
      <Rect x="10.9" y="5" width="2.2" height="14" rx="1.1" fill={color} />
      <Rect x="17.3" y="9.5" width="2.2" height="5" rx="1.1" fill={color} />
    </Svg>
  );
}

/**
 * Luminous animated blue wave aura hugging the bottom edge of the composer pill,
 * inspired by Gemini Live voice playback.
 */
export function VoiceAuraBackdrop({ state }: { state: VoiceAuraState }) {
  const pulse = useRef(new Animated.Value(0)).current;
  const drift = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const isDynamic = state === 'speaking' || state === 'listening' || state === 'loading';
    const pulseDuration = state === 'speaking' ? 750 : state === 'listening' ? 1050 : state === 'loading' ? 900 : 2200;
    const driftDuration = state === 'speaking' ? 1800 : 3200;

    const pulseAnim = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: pulseDuration,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: pulseDuration,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );

    const driftAnim = Animated.loop(
      Animated.sequence([
        Animated.timing(drift, {
          toValue: 1,
          duration: driftDuration,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(drift, {
          toValue: 0,
          duration: driftDuration,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );

    pulseAnim.start();
    if (isDynamic) driftAnim.start();

    return () => {
      pulseAnim.stop();
      driftAnim.stop();
    };
  }, [drift, pulse, state]);

  const waveScaleY = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: state === 'speaking' ? [0.88, 1.24] : state === 'listening' ? [0.92, 1.16] : [0.95, 1.05],
  });

  const waveOpacity = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: state === 'speaking' ? [0.78, 1] : state === 'listening' ? [0.68, 0.94] : [0.55, 0.72],
  });

  const waveTranslateX = drift.interpolate({
    inputRange: [0, 1],
    outputRange: [-14, 14],
  });

  const secondaryTranslateX = drift.interpolate({
    inputRange: [0, 1],
    outputRange: [12, -12],
  });

  return (
    <View pointerEvents="none" style={styles.auraClip}>
      {/* Base soft bottom-edge radial glow */}
      <Svg width="100%" height="100%" viewBox="0 0 360 72" preserveAspectRatio="none" style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="auraBottomBase" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0" />
            <Stop offset="0.46" stopColor="#93C5FD" stopOpacity="0.16" />
            <Stop offset="0.78" stopColor="#60A5FA" stopOpacity="0.52" />
            <Stop offset="1" stopColor="#2563EB" stopOpacity="0.78" />
          </LinearGradient>
          <RadialGradient id="auraCenterGlow" cx="50%" cy="100%" rx="52%" ry="68%">
            <Stop offset="0" stopColor="#38BDF8" stopOpacity="0.82" />
            <Stop offset="0.55" stopColor="#3B82F6" stopOpacity="0.44" />
            <Stop offset="1" stopColor="#2563EB" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="360" height="72" fill="url(#auraBottomBase)" />
        <Rect x="0" y="0" width="360" height="72" fill="url(#auraCenterGlow)" />
      </Svg>

      {/* Primary undulating luminous wave */}
      <Animated.View
        style={[
          styles.waveLayer,
          {
            opacity: waveOpacity,
            transform: [{ translateX: waveTranslateX }, { scaleY: waveScaleY }],
          },
        ]}
      >
        <Svg width="116%" height="100%" viewBox="0 0 420 72" preserveAspectRatio="none">
          <Defs>
            <LinearGradient id="auraWaveOne" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor="#60A5FA" stopOpacity="0.35" />
              <Stop offset="0.3" stopColor="#38BDF8" stopOpacity="0.8" />
              <Stop offset="0.65" stopColor="#2563EB" stopOpacity="0.88" />
              <Stop offset="1" stopColor="#6366F1" stopOpacity="0.4" />
            </LinearGradient>
          </Defs>
          <Path
            d="M0 54 C 70 34, 130 62, 210 42 C 290 24, 350 58, 420 44 L 420 72 L 0 72 Z"
            fill="url(#auraWaveOne)"
          />
        </Svg>
      </Animated.View>

      {/* Counter-drifting cyan highlight wave */}
      <Animated.View
        style={[
          styles.waveLayer,
          {
            opacity: waveOpacity,
            transform: [{ translateX: secondaryTranslateX }, { scaleY: waveScaleY }],
          },
        ]}
      >
        <Svg width="116%" height="100%" viewBox="0 0 420 72" preserveAspectRatio="none">
          <Defs>
            <LinearGradient id="auraWaveTwo" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor="#38BDF8" stopOpacity="0.2" />
              <Stop offset="0.45" stopColor="#7DD3FC" stopOpacity="0.72" />
              <Stop offset="0.8" stopColor="#3B82F6" stopOpacity="0.65" />
              <Stop offset="1" stopColor="#818CF8" stopOpacity="0.25" />
            </LinearGradient>
          </Defs>
          <Path
            d="M0 60 C 90 48, 150 32, 230 50 C 310 66, 360 36, 420 52 L 420 72 L 0 72 Z"
            fill="url(#auraWaveTwo)"
          />
        </Svg>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  auraClip: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 28,
    overflow: 'hidden',
  },
  waveLayer: {
    position: 'absolute',
    left: '-8%',
    right: '-8%',
    bottom: 0,
    height: '72%',
  },
});
