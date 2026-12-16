import { StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';

export type StatusBadgeTone = 'success' | 'info' | 'warning' | 'danger' | 'neutral' | 'purple';

export const STATUS_BADGE_PALETTE: Record<StatusBadgeTone, { bg: string; fg: string }> = {
  success: { bg: '#E3F9E8', fg: '#1F8A4C' },
  info: { bg: '#E0F2FE', fg: '#0284C7' },
  warning: { bg: '#FEF3C7', fg: '#B45309' },
  danger: { bg: '#FEE2E2', fg: '#DC2626' },
  neutral: { bg: '#F1F5F9', fg: '#475569' },
  purple: { bg: '#F3E8FF', fg: '#7E22CE' },
};

export function StatusBadge({
  label,
  tone = 'info',
  compact = false,
  style,
  textStyle,
}: {
  label: string;
  tone?: StatusBadgeTone;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
}) {
  const palette = STATUS_BADGE_PALETTE[tone] ?? STATUS_BADGE_PALETTE.neutral;
  return (
    <View
      style={[
        styles.badge,
        compact && styles.badgeCompact,
        { backgroundColor: palette.bg },
        style,
      ]}
    >
      <Text
        numberOfLines={1}
        style={[
          styles.text,
          compact && styles.textCompact,
          { color: palette.fg },
          textStyle,
        ]}
      >
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  badgeCompact: {
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  text: {
    fontSize: 11.5,
    lineHeight: 15,
    fontWeight: '500',
  },
  textCompact: {
    fontSize: 11.5,
    lineHeight: 15,
    fontWeight: '500',
  },
});
