import React, { useEffect, useId, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Path, Stop } from 'react-native-svg';
import { getRetryLoadingCount, subscribeToRetryLoading } from '@/core/network/requestRetry';

let globalOverlayCount = 0;
const overlayListeners = new Set<(count: number) => void>();

function updateGlobalOverlay(delta: number) {
  globalOverlayCount = Math.max(0, globalOverlayCount + delta);
  overlayListeners.forEach((listener) => listener(globalOverlayCount));
}

type BrandLoaderProps = {
  size?: number;
  label?: string;
  style?: StyleProp<ViewStyle>;
};

type BrandLoadingOverlayProps = {
  visible: boolean;
  label?: string;
};

/**
 * Modern dual-arc precision spinner in iGen blue/cyan gradient (no flower petals).
 * Outer arc rotates clockwise, inner arc counter-rotates smoothly with a subtle center core.
 */
export function BrandLoader({ size = 46, style }: BrandLoaderProps) {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '_');

  const outerSpin = useRef(new Animated.Value(0)).current;
  const innerSpin = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const outerAnim = Animated.loop(
      Animated.timing(outerSpin, {
        toValue: 1,
        duration: 900,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );

    const innerAnim = Animated.loop(
      Animated.timing(innerSpin, {
        toValue: 1,
        duration: 1400,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );

    const pulseAnim = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 750,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 750,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );

    outerAnim.start();
    innerAnim.start();
    pulseAnim.start();

    return () => {
      outerAnim.stop();
      innerAnim.stop();
      pulseAnim.stop();
    };
  }, [innerSpin, outerSpin, pulse]);

  const outerRotate = outerSpin.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  const innerRotate = innerSpin.interpolate({
    inputRange: [0, 1],
    outputRange: ['360deg', '0deg'],
  });

  const coreScale = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.85, 1.15],
  });

  const coreOpacity = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.65, 1],
  });

  return (
    <View style={[styles.wrap, style]}>
      <View style={[styles.stage, { width: size, height: size }]}>
        {/* Subtle static base track */}
        <View pointerEvents="none" style={[styles.layer, { width: size, height: size }]}>
          <Svg width={size} height={size} viewBox="0 0 64 64" fill="none">
            <Circle
              cx="32"
              cy="32"
              r="25"
              stroke="#DCE9FC"
              strokeWidth="4"
            />
          </Svg>
        </View>

        {/* Outer clockwise gradient arc */}
        <Animated.View
          style={[
            styles.layer,
            {
              width: size,
              height: size,
              transform: [{ rotate: outerRotate }],
            },
          ]}
        >
          <Svg width={size} height={size} viewBox="0 0 64 64" fill="none">
            <Defs>
              <LinearGradient id={`outer_${uid}`} x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0%" stopColor="#00C6FF" />
                <Stop offset="55%" stopColor="#2463EB" />
                <Stop offset="100%" stopColor="#4F46E5" />
              </LinearGradient>
            </Defs>
            <Path
              d="M 32 7 A 25 25 0 1 1 10.35 44.5"
              stroke={`url(#outer_${uid})`}
              strokeWidth="4.4"
              strokeLinecap="round"
            />
          </Svg>
        </Animated.View>

        {/* Inner counter-rotating accent arc */}
        <Animated.View
          style={[
            styles.layer,
            {
              width: size,
              height: size,
              transform: [{ rotate: innerRotate }],
            },
          ]}
        >
          <Svg width={size} height={size} viewBox="0 0 64 64" fill="none">
            <Defs>
              <LinearGradient id={`inner_${uid}`} x1="1" y1="0" x2="0" y2="1">
                <Stop offset="0%" stopColor="#38BDF8" />
                <Stop offset="100%" stopColor="#2563EB" />
              </LinearGradient>
            </Defs>
            <Path
              d="M 32 16.5 A 15.5 15.5 0 0 1 47.5 32"
              stroke={`url(#inner_${uid})`}
              strokeWidth="3.4"
              strokeLinecap="round"
            />
          </Svg>
        </Animated.View>

        {/* Subtle pulsing center core */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.layer,
            {
              width: size,
              height: size,
              opacity: coreOpacity,
              transform: [{ scale: coreScale }],
            },
          ]}
        >
          <Svg width={size} height={size} viewBox="0 0 64 64" fill="none">
            <Circle cx="32" cy="32" r="3.4" fill="#2463EB" />
          </Svg>
        </Animated.View>
      </View>
    </View>
  );
}

/**
 * Mounts into the root-level BrandLoadingHost so every screen shows the spinner
 * at the exact same dead-center (50%, 50%) viewport coordinate.
 */
export function BrandLoadingOverlay({ visible }: BrandLoadingOverlayProps) {
  useEffect(() => {
    if (!visible) return;
    updateGlobalOverlay(1);
    return () => updateGlobalOverlay(-1);
  }, [visible]);

  return null;
}

/** Drop-in page-level loader that always renders dead-center of the device screen. */
export function CenteredPageLoader() {
  return <BrandLoadingOverlay visible />;
}

/** Single root host rendered in src/app/_layout.tsx to guarantee pixel-identical centering. */
export function BrandLoadingHost() {
  const [count, setCount] = useState(globalOverlayCount);
  const [retryCount, setRetryCount] = useState(getRetryLoadingCount);
  useEffect(() => subscribeToRetryLoading(setRetryCount), []);

  useEffect(() => {
    setCount(globalOverlayCount);
    overlayListeners.add(setCount);
    return () => {
      overlayListeners.delete(setCount);
    };
  }, []);

  if (count <= 0 && retryCount <= 0) return null;

  return (
    <View style={styles.overlay} pointerEvents="none">
      <BrandLoader size={52} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  stage: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  layer: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(255, 255, 255, 0.28)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 99,
  },
});
