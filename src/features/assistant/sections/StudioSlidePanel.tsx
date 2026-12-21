import { FILE_UPLOAD_COLOR, fileUploadStyles } from '@/theme/fileUpload';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as DocumentPicker from 'expo-document-picker';
import { useAuth } from '@/core/auth/AuthProvider';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock3,
  FileText,
  Plus,
  Presentation,
  X,
} from 'lucide-react-native';
import { withAppLockSuspended } from '@/core/auth/appLockSuspension';
import { createStudioSlideDeck } from '@/features/assistant/assistantApi';
import { SendPaperPlaneIcon } from '@/features/assistant/components/AssistantIcons';
import type { AssistantSlideHistoryItem } from '@/features/assistant/types';
import { colors } from '@/theme/colors';

type SlideContentStyle = 'rewrite' | 'preserve' | 'shorten';

type SlideSample = {
  id: string;
  label: string;
  pageCount: number;
  image: number;
  prompt: string;
};

const SLIDE_STYLE_OPTIONS: ReadonlyArray<{ value: SlideContentStyle; label: string; desc: string }> = [
  { value: 'rewrite', label: 'Viết lại', desc: 'Tối ưu lại câu chữ cho ngắn gọn, dễ trình chiếu' },
  { value: 'preserve', label: 'Giữ nguyên', desc: 'Giữ sát nội dung gốc đã nhập hoặc từ tài liệu' },
  { value: 'shorten', label: 'Rút gọn', desc: 'Cô đọng thành các ý chính súc tích' },
];

const SLIDE_PAGE_OPTIONS = [4, 6, 8, 10, 12, 15, 20] as const;

function avatarImageUri(value?: string): string | null {
  const uri = value?.trim();
  if (!uri || (!/^https?:\/\//i.test(uri) && !(uri.startsWith('/') && !uri.startsWith('//')))) return null;
  return uri;
}

const SLIDE_SAMPLES: readonly SlideSample[] = [
  {
    id: 'quarterly-report',
    label: 'Báo cáo quý',
    pageCount: 8,
    image: require('../../../../assets/images/ai-studio/slide.jpg'),
    prompt: 'Tạo bộ slide báo cáo kết quả kinh doanh quý gồm: tổng quan doanh thu, các chỉ số KPI nổi bật, phân tích tăng trưởng theo kênh, thách thức chính và kế hoạch hành động quý tới.',
  },
  {
    id: 'business-plan',
    label: 'Kế hoạch KD',
    pageCount: 10,
    image: require('../../../../assets/images/ai-studio/chart.jpg'),
    prompt: 'Tạo slide kế hoạch kinh doanh gồm: mục tiêu doanh số, chân dung khách hàng mục tiêu, chiến lược sản phẩm, ngân sách dự kiến, lộ trình triển khai và chỉ số đo lường.',
  },
  {
    id: 'project-proposal',
    label: 'Đề xuất dự án',
    pageCount: 6,
    image: require('../../../../assets/images/ai-studio/infographic.jpg'),
    prompt: 'Tạo slide đề xuất triển khai dự án mới gồm: bối cảnh và vấn đề, giải pháp đề xuất, phạm vi công việc, nguồn lực nhân sự, tiến độ thực hiện và hiệu quả kỳ vọng.',
  },
  {
    id: 'training-deck',
    label: 'Đào tạo nội bộ',
    pageCount: 8,
    image: require('../../../../assets/images/ai-studio/mindmap.jpg'),
    prompt: 'Tạo slide đào tạo hội nhập nhân sự mới gồm: giới thiệu công ty, giá trị cốt lõi, cơ cấu phòng ban, quy trình làm việc chuẩn và lộ trình thử việc 60 ngày.',
  },
  {
    id: 'product-pitch',
    label: 'Giới thiệu SP',
    pageCount: 6,
    image: require('../../../../assets/images/ai-studio/sample-poster.jpg'),
    prompt: 'Tạo slide giới thiệu sản phẩm/dịch vụ cho khách hàng doanh nghiệp gồm: nỗi đau thị trường, điểm khác biệt sản phẩm, tính năng nổi bật, bảng gói dịch vụ và lời kêu gọi hợp tác.',
  },
];

export function StudioSlidePanel({
  onBack,
  userInitial = 'A',
  slides,
  onCreated,
  onOpenSlide,
}: {
  onBack?: () => void;
  userInitial?: string;
  slides: AssistantSlideHistoryItem[];
  onCreated: () => Promise<void> | void;
  onOpenSlide: (slide: AssistantSlideHistoryItem) => void;
}) {
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const [avatarImageFailed, setAvatarImageFailed] = useState(false);
  const profileAvatarUri = avatarImageUri(user?.photoURL);
  const [prompt, setPrompt] = useState('');
  const [selectedSample, setSelectedSample] = useState('Tự động');
  const [pageCount, setPageCount] = useState<number>(6);
  const [slideStyle, setSlideStyle] = useState<SlideContentStyle>('rewrite');
  const [file, setFile] = useState<DocumentPicker.DocumentPickerAsset | null>(null);
  const [creating, setCreating] = useState(false);
  const [latestCreated, setLatestCreated] = useState<{ id: string; title: string } | null>(null);

  const [pageMenuOpen, setPageMenuOpen] = useState(false);
  const [styleMenuOpen, setStyleMenuOpen] = useState(false);
  const [historySheetOpen, setHistorySheetOpen] = useState(false);

  useEffect(() => setAvatarImageFailed(false), [user?.photoURL]);

  const closePopovers = () => {
    setPageMenuOpen(false);
    setStyleMenuOpen(false);
  };

  const activeStyleLabel =
    SLIDE_STYLE_OPTIONS.find((opt) => opt.value === slideStyle)?.label ?? 'Viết lại';

  const pickDocument = async () => {
    closePopovers();
    try {
      const result = await withAppLockSuspended(() =>
        DocumentPicker.getDocumentAsync({
          type: [
            'application/pdf',
            'application/msword',
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'text/plain',
            'text/markdown',
            '*/*',
          ],
          copyToCacheDirectory: true,
        }),
      );
      if (result.canceled || !result.assets?.[0]) return;
      setFile(result.assets[0]);
    } catch (err) {
      Alert.alert('Không chọn được tệp', err instanceof Error ? err.message : 'Vui lòng thử lại.');
    }
  };

  const canCreate = !creating && (prompt.trim().length > 0 || Boolean(file));

  const handleCreate = async () => {
    if (!canCreate) return;
    closePopovers();
    setCreating(true);
    try {
      const result = await createStudioSlideDeck({
        prompt: prompt.trim() || `Tạo bộ slide từ tài liệu ${file?.name || ''}`.trim(),
        pageCount: Math.max(1, Math.min(30, pageCount)),
        style: slideStyle,
        file: file ?? undefined,
      });
      const createdTitle = result.title || prompt.trim().slice(0, 60) || 'Bộ slide mới';
      setLatestCreated({ id: result.id, title: createdTitle });
      setFile(null);
      await onCreated();
    } catch (err) {
      Alert.alert(
        'Không tạo được slide',
        err instanceof Error ? err.message : 'Vui lòng kiểm tra lại nội dung và thử lại.',
      );
    } finally {
      setCreating(false);
    }
  };

  return (
    <View style={styles.root}>
      {/* Top Bar (synced with Tạo ảnh / Tạo video) */}
      <View style={styles.topBar}>
        {onBack ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Quay lại AI Studio"
            onPress={onBack}
            style={({ pressed }) => [styles.circleBtn, pressed && { opacity: 0.65 }]}
          >
            <ArrowLeft size={20} strokeWidth={1.9} color={colors.ink} />
          </Pressable>
        ) : (
          <View style={styles.circleBtn} />
        )}
        <View style={styles.titlePill}>
          <Text numberOfLines={1} style={styles.titlePillText}>Tạo slide</Text>
        </View>
        {slides.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Danh sách slide đã tạo"
            onPress={() => setHistorySheetOpen(true)}
            style={({ pressed }) => [styles.jobsPillBtn, pressed && { opacity: 0.7 }]}
          >
            <Clock3 size={14} strokeWidth={1.8} color={colors.ink} />
            <Text style={styles.jobsPillText}>{slides.length}</Text>
          </Pressable>
        ) : (
          <View style={styles.avatar}>
            {profileAvatarUri && !avatarImageFailed ? (
              <Image source={{ uri: profileAvatarUri }} resizeMode="cover" style={styles.avatarImage} onError={() => setAvatarImageFailed(true)} />
            ) : (
              <Text style={styles.avatarText}>{userInitial}</Text>
            )}
          </View>
        )}
      </View>

      {/* Center Hero Stage (synced with Tạo ảnh / Tạo video) */}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.heroStage}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {latestCreated ? (
          <View style={styles.resultCard}>
            <View style={styles.resultIconWrap}>
              <Presentation size={28} strokeWidth={1.7} color={colors.primary} />
            </View>
            <Text style={styles.resultTitle}>{latestCreated.title}</Text>
            <Text style={styles.resultSub}>
              Bộ slide ({pageCount} trang · {activeStyleLabel}) đã được tạo và lưu vào lịch sử Studio.
            </Text>
            <Pressable
              onPress={() => {
                const matched = slides.find((item) => item.id === latestCreated.id);
                if (matched) {
                  onOpenSlide(matched);
                } else {
                  setHistorySheetOpen(true);
                }
              }}
              style={({ pressed }) => [styles.resultOpenBtn, pressed && { opacity: 0.85 }]}
            >
              <Text style={styles.resultOpenBtnText}>Xem & chỉnh sửa slide</Text>
              <ChevronRight size={16} color="#FFFFFF" />
            </Pressable>
          </View>
        ) : (
          <View style={styles.emptyHero}>
            <View style={styles.collage}>
              <Image
                source={SLIDE_SAMPLES[1].image}
                style={[styles.collageCard, styles.collageLeft]}
              />
              <Image
                source={SLIDE_SAMPLES[2].image}
                style={[styles.collageCard, styles.collageRight]}
              />
              <Image
                source={SLIDE_SAMPLES[0].image}
                style={[styles.collageCard, styles.collageCenter]}
              />
            </View>
            <Text style={styles.heroHeading}>Tạo slide với AI</Text>
            <Text style={styles.heroSub}>
              Tạo bài thuyết trình, báo cáo kinh doanh và kế hoạch dự án chuyên nghiệp cùng AI.
            </Text>
          </View>
        )}
      </ScrollView>

      {/* Floating Bottom Controls Dock (synced with Tạo ảnh / Tạo video) */}
      <View style={[styles.dock, { marginBottom: Math.max(insets.bottom, 10) }]}>
        {/* Style / Sample Thumbnails */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.styleRow}
        >
          <Pressable
            onPress={() => {
              setSelectedSample('Tự động');
              if (SLIDE_SAMPLES.some((s) => s.prompt === prompt)) setPrompt('');
            }}
            style={[
              styles.styleCard,
              selectedSample === 'Tự động' && styles.styleCardActive,
            ]}
          >
            <Image source={SLIDE_SAMPLES[0].image} style={styles.styleImg} />
            <View style={styles.styleOverlay}>
              <Text numberOfLines={1} style={styles.styleLabel}>Tự động</Text>
            </View>
          </Pressable>
          {SLIDE_SAMPLES.map((sample) => {
            const active = selectedSample === sample.label;
            return (
              <Pressable
                key={sample.id}
                onPress={() => {
                  setSelectedSample(sample.label);
                  setPageCount(sample.pageCount);
                  setPrompt(sample.prompt);
                }}
                style={[styles.styleCard, active && styles.styleCardActive]}
              >
                <Image source={sample.image} style={styles.styleImg} />
                <View style={styles.styleOverlay}>
                  <Text numberOfLines={1} style={styles.styleLabel}>{sample.label}</Text>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Popover: Số trang */}
        {pageMenuOpen ? (
          <View style={[styles.popover, { left: 12, width: 152 }]}>
            {SLIDE_PAGE_OPTIONS.map((count) => {
              const selected = pageCount === count;
              return (
                <Pressable
                  key={count}
                  onPress={() => {
                    setPageCount(count);
                    setPageMenuOpen(false);
                  }}
                  style={({ pressed }) => [styles.popoverRow, pressed && styles.popoverRowPressed]}
                >
                  <Text style={[styles.popoverText, selected && styles.popoverTextActive]}>
                    {count} trang
                  </Text>
                  {selected ? <Check size={16} strokeWidth={2.2} color={colors.primary} /> : null}
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {/* Popover: Xử lý nội dung */}
        {styleMenuOpen ? (
          <View style={[styles.popover, { left: 124, width: 220 }]}>
            {SLIDE_STYLE_OPTIONS.map((opt) => {
              const selected = slideStyle === opt.value;
              return (
                <Pressable
                  key={opt.value}
                  onPress={() => {
                    setSlideStyle(opt.value);
                    setStyleMenuOpen(false);
                  }}
                  style={({ pressed }) => [styles.popoverRow, pressed && styles.popoverRowPressed]}
                >
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={[styles.popoverText, selected && styles.popoverTextActive]}>
                      {opt.label}
                    </Text>
                    <Text numberOfLines={1} style={styles.popoverSub}>{opt.desc}</Text>
                  </View>
                  {selected ? <Check size={16} strokeWidth={2.2} color={colors.primary} /> : null}
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {/* Compact Option Pills */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.optionPillsRow}
        >
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              const next = !pageMenuOpen;
              closePopovers();
              setPageMenuOpen(next);
            }}
            style={[styles.optionPill, pageMenuOpen && styles.optionPillActive]}
          >
            <Text style={styles.optionPillMuted}>Số trang: </Text>
            <Text style={styles.optionPillVal}>{pageCount} trang</Text>
            {pageMenuOpen ? (
              <ChevronUp size={13} color={colors.ink} />
            ) : (
              <ChevronDown size={13} color="#64748B" />
            )}
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={() => {
              const next = !styleMenuOpen;
              closePopovers();
              setStyleMenuOpen(next);
            }}
            style={[styles.optionPill, styleMenuOpen && styles.optionPillActive]}
          >
            <Text style={styles.optionPillMuted}>Nội dung: </Text>
            <Text style={styles.optionPillVal}>{activeStyleLabel}</Text>
            {styleMenuOpen ? (
              <ChevronUp size={13} color={colors.ink} />
            ) : (
              <ChevronDown size={13} color="#64748B" />
            )}
          </Pressable>
        </ScrollView>

        {/* Attached Document Chip */}
        {file ? (
          <View style={styles.attachedRow}>
            <View style={styles.attachedChip}>
              <FileText size={13} color={colors.primary} />
              <Text numberOfLines={1} style={styles.attachedChipText}>{file.name}</Text>
              <Pressable onPress={() => setFile(null)} hitSlop={8}>
                <X size={13} color="#64748B" />
              </Pressable>
            </View>
          </View>
        ) : null}

        {/* Prompt Input Box */}
        <View style={styles.promptBox}>
          <TextInput
            value={prompt}
            onChangeText={setPrompt}
            onFocus={closePopovers}
            placeholder="Mô tả chủ đề hoặc nội dung slide cần tạo..."
            placeholderTextColor="#94A3B8"
            multiline
            editable={!creating}
            style={styles.promptInput}
          />
          <View style={styles.promptBottomRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Đính kèm tài liệu nguồn"
              disabled={creating}
              onPress={() => void pickDocument()}
              hitSlop={8}
              style={({ pressed }) => [[styles.promptIconBtn, pressed && { opacity: 0.65 }], fileUploadStyles.button]}
            >
              <Plus size={22} strokeWidth={1.9} color={FILE_UPLOAD_COLOR} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Tạo slide"
              disabled={!canCreate}
              onPress={() => void handleCreate()}
              style={[
                styles.promptSendBtn,
                canCreate ? styles.promptSendReady : styles.promptSendIdle,
              ]}
            >
              {creating ? (
                <ActivityIndicator size="small" color={colors.white} />
              ) : (
                <SendPaperPlaneIcon size={17} color={colors.white} />
              )}
            </Pressable>
          </View>
        </View>
      </View>

      {/* Created Slides History Bottom Sheet */}
      <Modal
        visible={historySheetOpen}
        transparent
        statusBarTranslucent
        animationType="slide"
        onRequestClose={() => setHistorySheetOpen(false)}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setHistorySheetOpen(false)}>
          <Pressable
            style={[styles.sheetCard, { maxHeight: '78%', paddingBottom: Math.max(insets.bottom, 20) + 12 }]}
            onPress={() => {}}
          >
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Bộ slide đã tạo ({slides.length})</Text>
            <ScrollView showsVerticalScrollIndicator={false} style={{ marginTop: 8 }}>
              {slides.map((item, idx) => (
                <Pressable
                  key={item.id}
                  onPress={() => {
                    setHistorySheetOpen(false);
                    onOpenSlide(item);
                  }}
                  style={({ pressed }) => [
                    styles.historyRow,
                    idx > 0 && styles.historyRowDivider,
                    pressed && { backgroundColor: '#F8FAFC' },
                  ]}
                >
                  <View style={styles.historyIconBox}>
                    <Presentation size={18} color={colors.primary} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text numberOfLines={1} style={styles.historyTitle}>
                      {item.title || 'Bộ slide không tiêu đề'}
                    </Text>
                    <Text style={styles.historyMeta}>
                      {item.pageCount ? `${item.pageCount} trang` : 'Slide AI'}
                      {item.createdAt ? ` · ${item.createdAt.slice(0, 10)}` : ''}
                    </Text>
                  </View>
                  <ChevronRight size={16} color="#94A3B8" />
                </Pressable>
              ))}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#F6F8FC',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 6,
  },
  circleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E2E8F0',
  },
  titlePill: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E2E8F0',
  },
  titlePillText: {
    color: colors.ink,
    fontSize: 14.5,
    fontWeight: '600',
  },
  jobsPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 11,
    height: 36,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E2E8F0',
  },
  jobsPillText: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: '600',
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#EAF2FF',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarText: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: '700',
  },
  heroStage: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingVertical: 16,
  },
  emptyHero: {
    alignItems: 'center',
    maxWidth: 320,
  },
  collage: {
    width: 210,
    height: 122,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  collageCard: {
    position: 'absolute',
    width: 82,
    height: 102,
    borderRadius: 14,
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
  },
  collageLeft: {
    left: 16,
    top: 10,
    transform: [{ rotate: '-10deg' }],
  },
  collageRight: {
    right: 16,
    top: 10,
    transform: [{ rotate: '10deg' }],
  },
  collageCenter: {
    width: 90,
    height: 110,
    zIndex: 2,
  },
  heroHeading: {
    color: '#0F172A',
    fontSize: 20,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 6,
  },
  heroSub: {
    color: '#64748B',
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center',
  },
  resultCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 20,
    alignItems: 'center',
    gap: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E2E8F0',
  },
  resultIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  resultTitle: {
    color: '#0F172A',
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
  },
  resultSub: {
    color: '#64748B',
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  resultOpenBtn: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    paddingHorizontal: 18,
    height: 42,
    borderRadius: 12,
  },
  resultOpenBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  dock: {
    marginHorizontal: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    paddingTop: 12,
    paddingBottom: 10,
    paddingHorizontal: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
    gap: 10,
    position: 'relative',
  },
  styleRow: {
    gap: 8,
    paddingRight: 4,
  },
  styleCard: {
    width: 72,
    height: 58,
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  styleCardActive: {
    borderColor: colors.primary,
  },
  styleImg: {
    width: '100%',
    height: '100%',
  },
  styleOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.56)',
    paddingVertical: 3,
    paddingHorizontal: 4,
  },
  styleLabel: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '600',
    textAlign: 'center',
  },
  optionPillsRow: {
    gap: 8,
  },
  optionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#F8FAFC',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#DCE5F2',
    borderRadius: 99,
    paddingHorizontal: 12,
    height: 32,
  },
  optionPillActive: {
    backgroundColor: '#EFF6FF',
    borderColor: colors.primary,
  },
  optionPillMuted: {
    color: '#64748B',
    fontSize: 12.5,
  },
  optionPillVal: {
    color: '#0F172A',
    fontSize: 12.5,
    fontWeight: '600',
  },
  popover: {
    position: 'absolute',
    bottom: 132,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingVertical: 6,
    paddingHorizontal: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#DCE5F2',
    shadowColor: '#0F172A',
    shadowOpacity: 0.14,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 10,
    zIndex: 30,
  },
  popoverRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 10,
  },
  popoverRowPressed: {
    backgroundColor: '#F1F5F9',
  },
  popoverText: {
    color: '#0F172A',
    fontSize: 13.5,
    fontWeight: '500',
  },
  popoverTextActive: {
    color: colors.primary,
    fontWeight: '600',
  },
  popoverSub: {
    color: '#64748B',
    fontSize: 11,
    marginTop: 1,
  },
  attachedRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  attachedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#EFF6FF',
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 5,
    maxWidth: '100%',
  },
  attachedChipText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '500',
    flexShrink: 1,
  },
  promptBox: {
    backgroundColor: '#F3F5F9',
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 8,
    gap: 6,
  },
  promptInput: {
    color: '#0F172A',
    fontSize: 14.5,
    minHeight: 38,
    maxHeight: 96,
    textAlignVertical: 'top',
    paddingVertical: 0,
  },
  promptBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  promptIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  promptSendBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  promptSendReady: {
    backgroundColor: colors.primary,
  },
  promptSendIdle: {
    backgroundColor: '#93C5FD',
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.35)',
    justifyContent: 'flex-end',
  },
  sheetCard: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 10,
  },
  sheetHandle: {
    width: 38,
    height: 4,
    borderRadius: 99,
    backgroundColor: '#D6DFEC',
    alignSelf: 'center',
    marginBottom: 12,
  },
  sheetTitle: {
    color: '#0F172A',
    fontSize: 16,
    fontWeight: '600',
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
  },
  historyRowDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#EEF2F7',
  },
  historyIconBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  historyTitle: {
    color: '#0F172A',
    fontSize: 14.5,
    fontWeight: '500',
  },
  historyMeta: {
    color: '#64748B',
    fontSize: 12.5,
    marginTop: 2,
  },
});
