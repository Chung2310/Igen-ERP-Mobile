import React, { useEffect, useRef } from 'react';
import { Animated } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { colors } from '@/theme/colors';

type IconProps = {
  size?: number;
  color?: string;
  active?: boolean;
};

const INACTIVE_COLOR = '#4B5565';
const INACTIVE_STROKE = 1.6;

function BouncyIcon({ focused, children }: { focused: boolean; children: React.ReactNode }) {
  const scale = useRef(new Animated.Value(1)).current;
  const prevFocused = useRef(focused);

  useEffect(() => {
    if (focused && !prevFocused.current) {
      scale.stopAnimation();
      Animated.sequence([
        Animated.timing(scale, {
          toValue: 0.86,
          duration: 65,
          useNativeDriver: true,
        }),
        Animated.spring(scale, {
          toValue: 1,
          friction: 5,
          tension: 240,
          useNativeDriver: true,
        }),
      ]).start();
    } else if (!focused && prevFocused.current) {
      scale.stopAnimation();
      scale.setValue(1);
    }
    prevFocused.current = focused;
  }, [focused, scale]);

  return <Animated.View style={{ transform: [{ scale }] }}>{children}</Animated.View>;
}

/**
 * 1. Dock Tab 1 (Trò chuyện): Rounded speech bubble with smile arc.
 * Inactive: crisp thin outline. Active: solid blue fill with white smile cutout.
 */
export function DockChatIcon({ size = 23, color = INACTIVE_COLOR, active = false }: IconProps) {
  return (
    <BouncyIcon focused={active}>
      {active ? (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path
            d="M12 3C6.89 3 2.75 6.82 2.75 11.55C2.75 13.45 3.43 15.2 4.58 16.62L3.54 19.86C3.37 20.38 3.86 20.86 4.38 20.68L7.93 19.45C9.17 19.87 10.55 20.1 12 20.1C17.11 20.1 21.25 16.28 21.25 11.55C21.25 6.82 17.11 3 12 3Z"
            fill={colors.primary}
          />
          <Path
            d="M8.65 12.15C9.48 13.3 10.65 13.85 12 13.85C13.35 13.85 14.52 13.3 15.35 12.15"
            stroke="#FFFFFF"
            strokeWidth={1.85}
            strokeLinecap="round"
          />
        </Svg>
      ) : (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path
            d="M12 3.75C7.3 3.75 3.5 7.25 3.5 11.55C3.5 13.3 4.13 14.91 5.19 16.2L4.26 19.12C4.12 19.55 4.53 19.95 4.96 19.8L8.15 18.69C9.32 19.12 10.63 19.35 12 19.35C16.7 19.35 20.5 15.85 20.5 11.55C20.5 7.25 16.7 3.75 12 3.75Z"
            stroke={color}
            strokeWidth={INACTIVE_STROKE}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Path
            d="M8.85 12.1C9.62 13.15 10.72 13.68 12 13.68C13.28 13.68 14.38 13.15 15.15 12.1"
            stroke={color}
            strokeWidth={INACTIVE_STROKE}
            strokeLinecap="round"
          />
        </Svg>
      )}
    </BouncyIcon>
  );
}

/**
 * 2. Dock Tab 2 (AI Studio): Rounded multimedia studio frame with Play triangle + AI sparkle.
 * Inactive: crisp thin outline. Active: solid blue fill with white Play cutout + AI sparkle.
 */
export function DockStudioIcon({ size = 23, color = INACTIVE_COLOR, active = false }: IconProps) {
  return (
    <BouncyIcon focused={active}>
      {active ? (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          {/* Solid rounded studio frame */}
          <Path
            d="M6.5 4.25H13.4C13.85 4.25 14.2 4.6 14.2 5.05V6.2C14.2 7.85 15.55 9.2 17.2 9.2H18.95C19.4 9.2 19.75 9.55 19.75 10V17.25C19.75 19.18 18.18 20.75 16.25 20.75H6.5C4.57 20.75 3 19.18 3 17.25V7.75C3 5.82 4.57 4.25 6.5 4.25Z"
            fill={colors.primary}
          />
          {/* Crisp white Play triangle cutout */}
          <Path
            d="M9.6 9.85C9.6 9.15 10.37 8.72 10.97 9.09L14.95 11.54C15.51 11.89 15.51 12.71 14.95 13.06L10.97 15.51C10.37 15.88 9.6 15.45 9.6 14.75V9.85Z"
            fill="#FFFFFF"
          />
          {/* 4-point AI Sparkle at top-right */}
          <Path
            d="M18.35 2.25C18.65 4.2 19.8 5.35 21.75 5.65C19.8 5.95 18.65 7.1 18.35 9.05C18.05 7.1 16.9 5.95 14.95 5.65C16.9 5.35 18.05 4.2 18.35 2.25Z"
            fill={colors.primary}
          />
        </Svg>
      ) : (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          {/* Crisp thin rounded studio frame */}
          <Path
            d="M13.5 4.75H6.75C5.1 4.75 3.75 6.1 3.75 7.75V17C3.75 18.65 5.1 20 6.75 20H16C17.65 20 19 18.65 19 17V10.5"
            stroke={color}
            strokeWidth={INACTIVE_STROKE}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Crisp Play triangle outline */}
          <Path
            d="M9.65 10.1C9.65 9.48 10.33 9.1 10.86 9.43L14.35 11.6C14.84 11.9 14.84 12.62 14.35 12.92L10.86 15.09C10.33 15.42 9.65 15.04 9.65 14.42V10.1Z"
            stroke={color}
            strokeWidth={INACTIVE_STROKE}
            strokeLinejoin="round"
          />
          {/* 4-point AI Sparkle at top-right */}
          <Path
            d="M18.35 2.6C18.62 4.35 19.65 5.38 21.4 5.65C19.65 5.92 18.62 6.95 18.35 8.7C18.08 6.95 17.05 5.92 15.3 5.65C17.05 5.38 18.08 4.35 18.35 2.6Z"
            fill={color}
          />
        </Svg>
      )}
    </BouncyIcon>
  );
}

/**
 * 3. Dock Tab 3 (Tiện ích AI): 2x2 rounded squares grid matching ModulesTabIcon.
 */
export function DockHubIcon({ size = 22, color = INACTIVE_COLOR, active = false }: IconProps) {
  return (
    <BouncyIcon focused={active}>
      {active ? (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Rect x="3.25" y="3.25" width="7.5" height="7.5" rx="2.4" fill={colors.primary} />
          <Rect x="13.25" y="3.25" width="7.5" height="7.5" rx="2.4" fill={colors.primary} />
          <Rect x="3.25" y="13.25" width="7.5" height="7.5" rx="2.4" fill={colors.primary} />
          <Rect x="13.25" y="13.25" width="7.5" height="7.5" rx="2.4" fill={colors.primary} />
        </Svg>
      ) : (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Rect x="3.75" y="3.75" width="6.75" height="6.75" rx="2.1" stroke={color} strokeWidth={INACTIVE_STROKE} />
          <Rect x="13.5" y="3.75" width="6.75" height="6.75" rx="2.1" stroke={color} strokeWidth={INACTIVE_STROKE} />
          <Rect x="3.75" y="13.5" width="6.75" height="6.75" rx="2.1" stroke={color} strokeWidth={INACTIVE_STROKE} />
          <Rect x="13.5" y="13.5" width="6.75" height="6.75" rx="2.1" stroke={color} strokeWidth={INACTIVE_STROKE} />
        </Svg>
      )}
    </BouncyIcon>
  );
}

/**
 * 4. Dock Tab 4 (Trợ lý AI): Rounded geometric AI Robot head.
 * Inactive: crisp thin outline. Active: solid blue head with white eyes & smile cutout.
 */
export function DockAgentIcon({ size = 23, color = INACTIVE_COLOR, active = false }: IconProps) {
  return (
    <BouncyIcon focused={active}>
      {active ? (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M12 3.2V6.2" stroke={colors.primary} strokeWidth={2} strokeLinecap="round" />
          <Circle cx="12" cy="2.9" r="1.45" fill={colors.primary} />
          <Rect x="3.75" y="6.25" width="16.5" height="13.25" rx="6.25" fill={colors.primary} />
          <Rect x="1.75" y="10.75" width="2" height="4.25" rx="1" fill={colors.primary} />
          <Rect x="20.25" y="10.75" width="2" height="4.25" rx="1" fill={colors.primary} />
          <Circle cx="9.1" cy="12.4" r="1.35" fill="#FFFFFF" />
          <Circle cx="14.9" cy="12.4" r="1.35" fill="#FFFFFF" />
          <Path
            d="M10 15.8C10.6 16.35 11.28 16.6 12 16.6C12.72 16.6 13.4 16.35 14 15.8"
            stroke="#FFFFFF"
            strokeWidth={1.6}
            strokeLinecap="round"
          />
        </Svg>
      ) : (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M12 3.5V6.25" stroke={color} strokeWidth={INACTIVE_STROKE} strokeLinecap="round" />
          <Circle cx="12" cy="3" r="1.15" fill={color} />
          <Rect x="4.25" y="6.5" width="15.5" height="12.75" rx="6" stroke={color} strokeWidth={INACTIVE_STROKE} />
          <Path d="M2.25 11.4V14.1" stroke={color} strokeWidth={INACTIVE_STROKE} strokeLinecap="round" />
          <Path d="M21.75 11.4V14.1" stroke={color} strokeWidth={INACTIVE_STROKE} strokeLinecap="round" />
          <Circle cx="9.25" cy="12.5" r="1.15" fill={color} />
          <Circle cx="14.75" cy="12.5" r="1.15" fill={color} />
          <Path
            d="M10.2 15.75C10.75 16.25 11.35 16.45 12 16.45C12.65 16.45 13.25 16.25 13.8 15.75"
            stroke={color}
            strokeWidth={INACTIVE_STROKE}
            strokeLinecap="round"
          />
        </Svg>
      )}
    </BouncyIcon>
  );
}

/**
 * Header Auto Mode Icon: Crisp thin circular arrows around solid blue 4-point sparkle
 */
export function AutoModeIcon({ size = 22 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M5.2 9.4C6.25 6.45 9.05 4.35 12.35 4.35C15.1 4.35 17.5 5.8 18.85 8"
        stroke={INACTIVE_COLOR}
        strokeWidth={INACTIVE_STROKE}
        strokeLinecap="round"
      />
      <Path
        d="M19.3 5.3L19.1 8.35L16.1 7.85"
        stroke={INACTIVE_COLOR}
        strokeWidth={INACTIVE_STROKE}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M18.8 14.6C17.75 17.55 14.95 19.65 11.65 19.65C8.9 19.65 6.5 18.2 5.15 16"
        stroke={INACTIVE_COLOR}
        strokeWidth={INACTIVE_STROKE}
        strokeLinecap="round"
      />
      <Path
        d="M4.7 18.7L4.9 15.65L7.9 16.15"
        stroke={INACTIVE_COLOR}
        strokeWidth={INACTIVE_STROKE}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M12 7.3C12.42 10.05 13.95 11.58 16.7 12C13.95 12.42 12.42 13.95 12 16.7C11.58 13.95 10.05 12.42 7.3 12C10.05 11.58 11.58 10.05 12 7.3Z"
        fill={colors.primary}
      />
    </Svg>
  );
}

/**
 * Header Hamburger Menu Icon (3 crisp rounded bars matching footer stroke weight)
 */
export function MenuLinesIcon({ size = 20, color = colors.ink }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M4.5 7.25H19.5" stroke={color} strokeWidth={1.75} strokeLinecap="round" />
      <Path d="M4.5 12H19.5" stroke={color} strokeWidth={1.75} strokeLinecap="round" />
      <Path d="M4.5 16.75H19.5" stroke={color} strokeWidth={1.75} strokeLinecap="round" />
    </Svg>
  );
}

/**
 * Solid Rounded Paper-plane Send Icon with white inner crease
 */
export function SendPaperPlaneIcon({ size = 18, color = colors.white }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M20.5 4.25L14.4 19.95C14.12 20.66 13.1 20.64 12.84 19.92L10.45 13.55L4.08 11.16C3.36 10.9 3.34 9.88 4.05 9.6L19.75 3.5C20.25 3.31 20.69 3.75 20.5 4.25Z"
        fill={color}
      />
      <Path
        d="M10.4 13.6L16.8 7.2"
        stroke={colors.primary}
        strokeWidth={1.55}
        strokeLinecap="round"
        opacity={0.85}
      />
    </Svg>
  );
}

/**
 * Dual Chevron Flow Icon (Giọng nói » Văn bản)
 */
export function FlowDoubleChevronIcon({ size = 18, color = colors.primary }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M6.5 6.75L11.75 12L6.5 17.25" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M12.5 6.75L17.75 12L12.5 17.25" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/**
 * Quick Action 1: Solid rounded picture frame with white sun & mountain cutout
 */
export function QuickImageIcon({ size = 21, color = colors.primary }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x="3" y="4" width="18" height="16" rx="4" fill={color} />
      <Circle cx="8.75" cy="9.25" r="1.6" fill="#FFFFFF" />
      <Path
        d="M5.5 17.25L9.8 12.6C10.35 12 11.3 12.02 11.82 12.64L13.85 15.05L15.4 13.45C15.92 12.92 16.78 12.94 17.28 13.5L19.2 15.75C19.62 16.24 19.27 17.25 18.62 17.25H5.5Z"
        fill="#FFFFFF"
      />
    </Svg>
  );
}

/**
 * Quick Action 2: Solid rounded pencil with white diagonal band cutout + underline
 */
export function QuickRewriteIcon({ size = 21, color = '#7C3AED' }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M15.15 4.25C15.75 3.65 16.72 3.65 17.32 4.25L19.75 6.68C20.35 7.28 20.35 8.25 19.75 8.85L9.75 18.85C9.46 19.14 9.08 19.32 8.67 19.37L4.7 19.85C4.24 19.9 3.85 19.51 3.9 19.05L4.38 15.08C4.43 14.67 4.61 14.29 4.9 14L15.15 4.25Z"
        fill={color}
      />
      <Path d="M13.2 6.5L17.2 10.5" stroke="#FFFFFF" strokeWidth={1.6} strokeLinecap="round" />
      <Rect x="13.5" y="18.25" width="7" height="2" rx="1" fill={color} />
    </Svg>
  );
}

/**
 * Quick Action 3: Solid rounded studio mic with white highlight cutout
 */
export function QuickMicIcon({ size = 21, color = '#059669' }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x="8.25" y="3" width="7.5" height="11" rx="3.75" fill={color} />
      <Rect x="10.75" y="6.25" width="2.5" height="4.25" rx="1.25" fill="#FFFFFF" />
      <Path
        d="M5.75 11.25C5.75 14.7 8.55 17.5 12 17.5C15.45 17.5 18.25 14.7 18.25 11.25"
        stroke={color}
        strokeWidth={1.9}
        strokeLinecap="round"
      />
      <Path d="M12 17.5V20.75" stroke={color} strokeWidth={1.9} strokeLinecap="round" />
      <Path d="M8.75 20.75H15.25" stroke={color} strokeWidth={1.9} strokeLinecap="round" />
    </Svg>
  );
}

/**
 * Quick Action 4: Solid rounded document with white text lines cutout
 */
export function QuickDocVoiceIcon({ size = 21, color = '#0284C7' }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M6.75 3H13.75L19.25 8.5V18.25C19.25 19.77 18.02 21 16.5 21H6.75C5.23 21 4 19.77 4 18.25V5.75C4 4.23 5.23 3 6.75 3Z"
        fill={color}
      />
      <Path d="M13.5 3.25V8.5H18.75" fill="#FFFFFF" opacity={0.35} />
      <Rect x="7.5" y="11.25" width="8.5" height="1.8" rx="0.9" fill="#FFFFFF" />
      <Rect x="7.5" y="14.75" width="6" height="1.8" rx="0.9" fill="#FFFFFF" />
    </Svg>
  );
}

/**
 * Custom Geometric Upload Tray Icon (flat solid style matching footer icons)
 */
export function UploadInboxIcon({ size = 54 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 56 56" fill="none">
      <Rect x="12" y="8" width="32" height="28" rx="7" fill="#DBEAFE" />
      <Path
        d="M28 14.5L21.5 21.5H25.5V29.5H30.5V21.5H34.5L28 14.5Z"
        fill={colors.primary}
      />
      <Path
        d="M7 30C7 28.34 8.34 27 10 27H18.2C19.2 27 20.1 27.6 20.45 28.55L21.35 31.1C21.85 32.4 23.1 33.25 24.5 33.25H31.5C32.9 33.25 34.15 32.4 34.65 31.1L35.55 28.55C35.9 27.6 36.8 27 37.8 27H46C47.66 27 49 28.34 49 30V42.5C49 45.54 46.54 48 43.5 48H12.5C9.46 48 7 45.54 7 42.5V30Z"
        fill={colors.primary}
      />
      <Rect x="20" y="39.5" width="16" height="3.2" rx="1.6" fill="#FFFFFF" />
    </Svg>
  );
}

/**
 * Official-style multicolored Google G logo for Nano Banana model badge
 */
export function GoogleGLogo({ size = 18 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M21.8 12.23C21.8 11.52 21.74 10.84 21.62 10.18H12V14.06H17.5C17.26 15.32 16.54 16.38 15.47 17.1V19.62H18.76C20.68 17.85 21.8 15.27 21.8 12.23Z"
        fill="#4285F4"
      />
      <Path
        d="M12 22.2C14.76 22.2 17.07 21.29 18.76 19.62L15.47 17.1C14.55 17.72 13.38 18.08 12 18.08C9.34 18.08 7.08 16.29 6.28 13.88H2.89V16.48C4.57 19.82 8.02 22.2 12 22.2Z"
        fill="#34A853"
      />
      <Path
        d="M6.28 13.88C6.07 13.26 5.96 12.6 5.96 11.92C5.96 11.24 6.07 10.58 6.28 9.96V7.36H2.89C2.2 8.74 1.8 10.29 1.8 11.92C1.8 13.55 2.2 15.1 2.89 16.48L6.28 13.88Z"
        fill="#FBBC05"
      />
      <Path
        d="M12 5.76C13.5 5.76 14.84 6.28 15.9 7.29L18.83 4.36C17.06 2.71 14.76 1.64 12 1.64C8.02 1.64 4.57 4.02 2.89 7.36L6.28 9.96C7.08 7.55 9.34 5.76 12 5.76Z"
        fill="#EA4335"
      />
    </Svg>
  );
}

/**
 * Solid Geometric Sparkle Icon for primary "Sử dụng" CTA button (matching footer solid style)
 */
export function UseSparkleIcon({ size = 18, color = '#FFFFFF' }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M10.5 3C11.12 7.5 13.5 9.88 18 10.5C13.5 11.12 11.12 13.5 10.5 18C9.88 13.5 7.5 11.12 3 10.5C7.5 9.88 9.88 7.5 10.5 3Z"
        fill={color}
      />
      <Path
        d="M18.2 14C18.48 16.05 19.45 17.02 21.5 17.3C19.45 17.58 18.48 18.55 18.2 20.6C17.92 18.55 16.95 17.58 14.9 17.3C16.95 17.02 17.92 16.05 18.2 14Z"
        fill={color}
      />
      <Circle cx="18.6" cy="5.4" r="1.4" fill={color} />
    </Svg>
  );
}

/**
 * Rounded Geometric Gear Icon matching ProfileTabIcon in TabBarIcons.tsx
 */
export function VoiceGearIcon({ size = 21, color = colors.primary }: { size?: number; color?: string }) {
  const gearPath =
    'M10.32 3.65C10.55 2.97 11.19 2.5 11.91 2.5H12.09C12.81 2.5 13.45 2.97 13.68 3.65L13.99 4.57C14.48 4.71 14.95 4.91 15.39 5.16L16.26 4.74C16.91 4.43 17.69 4.56 18.2 5.07L18.93 5.8C19.44 6.31 19.57 7.09 19.26 7.74L18.84 8.61C19.09 9.05 19.29 9.52 19.43 10.01L20.35 10.32C21.03 10.55 21.5 11.19 21.5 11.91V12.09C21.5 12.81 21.03 13.45 20.35 13.68L19.43 13.99C19.29 14.48 19.09 14.95 18.84 15.39L19.26 16.26C19.57 16.91 19.44 17.69 18.93 18.2L18.2 18.93C17.69 19.44 16.91 19.57 16.26 19.26L15.39 18.84C14.95 19.09 14.48 19.29 13.99 19.43L13.68 20.35C13.45 21.03 12.81 21.5 12.09 21.5H11.91C11.19 21.5 10.55 21.03 10.32 20.35L10.01 19.43C9.52 19.29 9.05 19.09 8.61 18.84L7.74 19.26C7.09 19.57 6.31 19.44 5.8 18.93L5.07 18.2C4.56 17.69 4.43 16.91 4.74 16.26L5.16 15.39C4.91 14.95 4.71 14.48 4.57 13.99L3.65 13.68C2.97 13.45 2.5 12.81 2.5 12.09V11.91C2.5 11.19 2.97 10.55 3.65 10.32L4.57 10.01C4.71 9.52 4.91 9.05 5.16 8.61L4.74 7.74C4.43 7.09 4.56 6.31 5.07 5.8L5.8 5.07C6.31 4.56 7.09 4.43 7.74 4.74L8.61 5.16C9.05 4.91 9.52 4.71 10.01 4.57L10.32 3.65Z';
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d={gearPath} fill={color} />
      <Circle cx="12" cy="12" r="3.35" fill="#FFFFFF" />
    </Svg>
  );
}
