import { useEffect, useState } from 'react';
import { Image, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { ChevronRight, History, Star } from 'lucide-react-native';
import { useAuth } from '@/core/auth/AuthProvider';
import { UseSparkleIcon } from '../components/AssistantIcons';
import { colors } from '@/theme/colors';
import { studioSamples, studioTools, type StudioSample, type StudioSampleGroup, type StudioTool } from './studioCatalog';

const FEATURED_TOOL_IDS: Array<StudioTool['id']> = ['image', 'transcribe', 'speech'];
const HIDDEN_TOOL_IDS: ReadonlyArray<StudioTool['id']> = ['slide', 'mindmap', 'chart'];

const SAMPLE_GROUPS: ReadonlyArray<StudioSampleGroup> = [
  'Nghệ thuật và sáng tạo',
  'Sự kiện và cuộc sống',
  'Truyền thông và quảng bá',
];

type Props = {
  open: (id: StudioTool['id'], sample?: StudioSample) => void;
  history: () => void;
};

export function StudioHome(props: Props) {
  const { user } = useAuth();
  const owner = String(user?.id || user?._id || '') + '@' + String(user?.companyCode || '');
  const key = 'studio.favorites.' + Array.from(owner, (c) => c.codePointAt(0)!.toString(16)).join('-');
  return <Catalog key={key} storageKey={key} {...props} />;
}

function Catalog({ open, history, storageKey }: Props & { storageKey: string }) {
  const [favorites, setFavorites] = useState<string[]>([]);
  const [previewSample, setPreviewSample] = useState<StudioSample | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const raw =
          Platform.OS === 'web'
            ? localStorage.getItem(storageKey)
            : await SecureStore.getItemAsync(storageKey);
        const saved = JSON.parse(raw ?? '[]');
        if (active && Array.isArray(saved)) {
          setFavorites(saved.filter((id) => typeof id === 'string'));
        }
      } finally {
        if (active) setReady(true);
      }
    }
    void load().catch(() => {});
    return () => {
      active = false;
    };
  }, [storageKey]);

  useEffect(() => {
    if (!ready) return;
    const raw = JSON.stringify(favorites);
    async function save() {
      if (Platform.OS === 'web') localStorage.setItem(storageKey, raw);
      else await SecureStore.setItemAsync(storageKey, raw);
    }
    void save().catch(() => {});
  }, [ready, favorites, storageKey]);

  const featuredTools = FEATURED_TOOL_IDS.map((id) => studioTools.find((t) => t.id === id)).filter(
    (t): t is StudioTool => Boolean(t),
  );
  const moreTools = studioTools.filter(
    (t) => !FEATURED_TOOL_IDS.includes(t.id) && !HIDDEN_TOOL_IDS.includes(t.id),
  );

  return (
    <View style={styles.page}>
      <ScrollView
        style={styles.page}
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Hero Heading */}
        <View accessibilityRole="header" style={styles.heroWrap}>
          <Text style={styles.heroTitle}>
            Sáng tạo đa phương tiện{'\n'}với <Text style={styles.heroAccent}>AI Studio</Text>
          </Text>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Mở lịch sử"
          onPress={history}
          style={({ pressed }) => [styles.historyRow, pressed && styles.rowPressed]}
        >
          <History size={20} strokeWidth={1.7} color={colors.ink} />
          <Text style={styles.featuredTitle}>Lịch sử</Text>
          <ChevronRight size={20} strokeWidth={1.7} color="#64748B" />
        </Pressable>

        {/* Primary Featured Tools */}
        <View style={styles.featuredList}>
          {featuredTools.map((tool) => (
            <Pressable
              key={tool.id}
              accessibilityRole="button"
              accessibilityLabel={tool.title}
              onPress={() => open(tool.id)}
              style={({ pressed }) => [styles.featuredRow, pressed && styles.rowPressed]}
            >
              <Image source={tool.image} resizeMode="cover" style={styles.featuredThumb} />
              <Text style={styles.featuredTitle}>{tool.title}</Text>
              <ChevronRight size={20} strokeWidth={1.7} color="#64748B" />
            </Pressable>
          ))}
        </View>

        {/* All Image Sample Groups — Clean Label-Free Horizontal Galleries */}
        {SAMPLE_GROUPS.map((groupTitle) => {
          const items = studioSamples.filter((s) => s.group === groupTitle);
          if (!items.length) return null;
          return (
            <View key={groupTitle} style={styles.section}>
              <Text accessibilityRole="header" style={styles.sectionTitle}>
                {groupTitle}
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.galleryRow}
              >
                {items.map((sample) => (
                  <Pressable
                    key={sample.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Xem mẫu ${sample.label}`}
                    onPress={() => setPreviewSample(sample)}
                    style={({ pressed }) => [styles.galleryCard, pressed && styles.cardPressed]}
                  >
                    <Image source={sample.image} resizeMode="cover" style={styles.galleryImage} />
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          );
        })}

        {/* More Studio Tools */}
        <View style={styles.section}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>
            Công cụ sáng tạo khác
          </Text>
          <View style={styles.moreList}>
            {moreTools.map((tool) => {
              const favorite = favorites.includes(tool.id);
              return (
                <Pressable
                  key={tool.id}
                  accessibilityRole="button"
                  accessibilityLabel={tool.title}
                  onPress={() => open(tool.id)}
                  style={({ pressed }) => [styles.moreCard, pressed && styles.rowPressed]}
                >
                  <Image source={tool.image} resizeMode="cover" style={styles.moreThumb} />
                  <View style={styles.moreCopy}>
                    <Text style={styles.moreTitle}>{tool.title}</Text>
                    <Text numberOfLines={2} style={styles.moreDesc}>
                      {tool.description}
                    </Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={(favorite ? 'Bỏ yêu thích ' : 'Yêu thích ') + tool.title}
                    accessibilityState={{ selected: favorite }}
                    disabled={!ready}
                    hitSlop={8}
                    onPress={() =>
                      setFavorites((prev) =>
                        prev.includes(tool.id)
                          ? prev.filter((id) => id !== tool.id)
                          : [...prev, tool.id],
                      )
                    }
                    style={styles.starBtn}
                  >
                    <Star
                      size={17}
                      color={favorite ? '#D97706' : '#94A3B8'}
                      fill={favorite ? '#F59E0B' : 'transparent'}
                    />
                  </Pressable>
                </Pressable>
              );
            })}
          </View>
        </View>
      </ScrollView>

      {/* Sample Image + Prompt Preview Modal */}
      <Modal
        visible={Boolean(previewSample)}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setPreviewSample(null)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setPreviewSample(null)}>
          {previewSample ? (
            <Pressable style={styles.modalCard} onPress={() => {}}>
              <View style={styles.modalImageWrap}>
                <Image
                  source={previewSample.image}
                  resizeMode="cover"
                  style={styles.modalImage}
                />
              </View>
              <View style={styles.modalBody}>
                <Text numberOfLines={3} ellipsizeMode="tail" style={styles.modalPrompt}>
                  {previewSample.prompt.replace(/\s+/g, ' ').trim()}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Sử dụng mẫu này"
                  onPress={() => {
                    const picked = previewSample;
                    setPreviewSample(null);
                    open('image', picked);
                  }}
                  style={({ pressed }) => [styles.modalUseBtn, pressed && styles.rowPressed]}
                >
                  <UseSparkleIcon size={18} color={colors.white} />
                  <Text style={styles.modalUseBtnText}>Sử dụng</Text>
                </Pressable>
              </View>
            </Pressable>
          ) : null}
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: colors.white,
  },
  body: {
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 28,
    gap: 22,
  },
  heroWrap: {
    paddingTop: 4,
  },
  heroTitle: {
    fontSize: 28,
    lineHeight: 36,
    fontWeight: '800',
    color: colors.ink,
    letterSpacing: -0.6,
  },
  heroAccent: {
    color: colors.primary,
  },
  featuredList: {
    gap: 12,
  },
  historyRow: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
    borderRadius: 12,
  },
  featuredRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 6,
    borderRadius: 16,
  },
  rowPressed: {
    opacity: 0.72,
  },
  featuredThumb: {
    width: 68,
    height: 68,
    borderRadius: 14,
    backgroundColor: colors.white,
  },
  featuredTitle: {
    flex: 1,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
    color: colors.ink,
  },
  section: {
    gap: 12,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.ink,
    letterSpacing: -0.3,
  },
  galleryRow: {
    gap: 12,
    paddingRight: 8,
  },
  galleryCard: {
    width: 144,
    height: 192,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E5ECF6',
  },
  cardPressed: {
    opacity: 0.85,
  },
  galleryImage: {
    width: '100%',
    height: '100%',
  },
  moreList: {
    gap: 10,
  },
  moreCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#F5F7FB',
    borderRadius: 16,
    padding: 10,
  },
  moreThumb: {
    width: 56,
    height: 56,
    borderRadius: 12,
    backgroundColor: colors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E5ECF6',
  },
  moreCopy: {
    flex: 1,
    gap: 3,
  },
  moreTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    color: colors.ink,
  },
  moreDesc: {
    fontSize: 12.5,
    lineHeight: 17,
    color: '#64748B',
  },
  starBtn: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.56)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 22,
  },
  modalCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: colors.white,
    borderRadius: 22,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E5ECF6',
  },
  modalImageWrap: {
    width: '100%',
    height: 340,
    backgroundColor: '#F1F5F9',
    overflow: 'hidden',
  },
  modalImage: {
    width: '100%',
    height: '100%',
  },
  modalBody: {
    padding: 18,
    gap: 14,
  },
  modalPrompt: {
    fontSize: 14.5,
    lineHeight: 21,
    color: '#475569',
  },
  modalUseBtn: {
    height: 48,
    borderRadius: 14,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  modalUseBtnText: {
    color: colors.white,
    fontSize: 15.5,
    fontWeight: '700',
  },
});
