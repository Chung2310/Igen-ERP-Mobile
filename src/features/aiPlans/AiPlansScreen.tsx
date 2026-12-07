import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { Check, Sparkles } from 'lucide-react-native';
import type { FeatureScreenProps } from '@/features/modules/featureScreenRegistry';

const BLUE = '#1A73E8';
const BLUE_LIGHT = '#4285F4';
const INK = '#1F1F1F';
const BODY = '#444746';
const OUTLINE = '#C4C7C5';
const GREEN = '#188038';

function GeminiSparkle({ size = 28 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Defs>
        <LinearGradient id="aiPlanSparkle" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#4285F4" />
          <Stop offset="0.35" stopColor="#9B72CB" />
          <Stop offset="0.65" stopColor="#D96570" />
          <Stop offset="1" stopColor="#F4B400" />
        </LinearGradient>
      </Defs>
      <Path
        d="M12 0C12.6 6.4 17.6 11.4 24 12C17.6 12.6 12.6 17.6 12 24C11.4 17.6 6.4 12.6 0 12C6.4 11.4 11.4 6.4 12 0Z"
        fill="url(#aiPlanSparkle)"
      />
    </Svg>
  );
}

function splitTitle(name: string) {
  const index = name.indexOf('&');
  if (index < 0) return { lead: name, accent: '' };
  return { lead: name.slice(0, index + 1).trim(), accent: name.slice(index + 1).trim() };
}

export function AiPlansScreen({ module }: FeatureScreenProps) {
  const title = splitTitle(module.name);
  const shortTitle = splitTitle(module.shortName ?? module.name);

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <Text style={styles.heroTitle}>
        {title.lead}
        {title.accent ? '\n' : ''}
        {title.accent ? <Text style={styles.heroAccent}>{title.accent}</Text> : null}
      </Text>
      <Text style={styles.heroBody}>{module.description}</Text>

      <View style={styles.currentCard}>
        <View style={styles.currentCopy}>
          <Text style={styles.currentLabel}>Trạng thái</Text>
          <Text style={styles.currentValue}>Đã có trong khung ứng dụng</Text>
        </View>
        <Text style={styles.currentBadge}>Đợt 1</Text>
      </View>

      <View style={styles.planCard}>
        <Text style={styles.recommended}>{module.category.toLocaleUpperCase('vi')}</Text>
        <Text style={styles.planTitle}>
          {shortTitle.accent ? `${shortTitle.lead} ` : 'Gói '}
          <Text style={styles.planAccent}>{shortTitle.accent || shortTitle.lead.replace(/^Gói\s*/i, '')}</Text>
        </Text>
        <View style={styles.chip}>
          <Sparkles size={15} color={INK} strokeWidth={1.8} />
          <Text style={styles.chipText}>{module.shortDescription}</Text>
        </View>

        <Text style={styles.statusBody}>
          Màn hình nghiệp vụ và kết nối dữ liệu sẽ được phát triển theo cấu trúc riêng của phân hệ này.
        </Text>

        <View style={styles.featureHeader}>
          <GeminiSparkle size={26} />
          <Text style={styles.featureHeaderText}>Phạm vi dự kiến</Text>
        </View>

        {module.capabilities.map((capability) => (
          <View key={capability} style={styles.featureRow}>
            <Check size={22} color={BODY} strokeWidth={2} style={styles.featureCheck} />
            <Text style={styles.featureText}>{capability}</Text>
          </View>
        ))}
      </View>

      <Text style={styles.footer}>Các dữ liệu hiển thị ở bản khung chưa kết nối ERP thật.</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: '#FFFFFF' },
  content: { paddingHorizontal: 12, paddingTop: 28, paddingBottom: 32 },
  heroTitle: { color: INK, fontSize: 28, lineHeight: 36, fontWeight: '500', textAlign: 'center', paddingHorizontal: 12 },
  heroAccent: { color: BLUE_LIGHT },
  heroBody: { color: BODY, fontSize: 14, lineHeight: 21, textAlign: 'center', marginTop: 12, paddingHorizontal: 18 },
  currentCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: OUTLINE,
    borderRadius: 18,
    paddingHorizontal: 22,
    paddingVertical: 16,
    marginTop: 28,
  },
  currentCopy: { flex: 1 },
  currentLabel: { color: BODY, fontSize: 13 },
  currentValue: { color: INK, fontSize: 15, marginTop: 3 },
  currentBadge: { color: GREEN, fontSize: 15, marginLeft: 12 },
  planCard: {
    borderWidth: 2,
    borderColor: BLUE_LIGHT,
    borderRadius: 26,
    paddingHorizontal: 22,
    paddingTop: 24,
    paddingBottom: 12,
    marginTop: 18,
  },
  recommended: { color: BLUE, fontSize: 13, fontWeight: '500', letterSpacing: 0.4 },
  planTitle: { color: INK, fontSize: 26, fontWeight: '500', marginTop: 8 },
  planAccent: { color: BLUE_LIGHT },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: '#F0F4F9',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 7,
    marginTop: 12,
    gap: 8,
  },
  chipText: { color: INK, fontSize: 13, flexShrink: 1 },
  statusBody: { color: BODY, fontSize: 15, lineHeight: 22, marginTop: 18 },
  featureHeader: { flexDirection: 'row', alignItems: 'center', marginTop: 26, marginBottom: 14, gap: 14 },
  featureHeaderText: { color: INK, fontSize: 17, fontWeight: '500' },
  featureRow: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 16 },
  featureCheck: { marginRight: 16, marginTop: 1 },
  featureText: { color: INK, fontSize: 15, lineHeight: 22, flex: 1 },
  footer: { color: BODY, textAlign: 'center', fontSize: 12, lineHeight: 18, marginTop: 20 },
});
