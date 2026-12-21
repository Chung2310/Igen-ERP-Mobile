import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { ArrowLeft, ChevronRight, Download, Search } from 'lucide-react-native';
import { StudioHistoryIllustration } from '../components/StudioHistoryIllustration';
import { ConversationHistoryList, type ConversationHistoryListProps } from './ConversationHistoryList';
import { colors } from '@/theme/colors';
import { CenteringChipBar } from '@/components/CenteringChipBar';
import type { AssistantChartHistoryItem, AssistantSlideHistoryItem, AssistantStudioTranscript } from '../types';

const filters = ['Tất cả', 'Ảnh', 'Giọng đọc', 'Chép lời'] as const;
type Filter = typeof filters[number] | 'qa' | 'work';

export function StudioHistoryPanel({ images, slides: _slides, charts: _charts, transcripts, speeches, loading, onBack, onSaveImage, onEdit: _onEdit, onOpenTranscript, onConversationHistory, conversationHistory, avatar, children }: {
  images: Array<{ id: string; prompt: string; imageUrl?: string }>;
  slides: AssistantSlideHistoryItem[];
  charts: AssistantChartHistoryItem[];
  transcripts: AssistantStudioTranscript[];
  speeches: Array<{ id: string; title: string; content: ReactNode }>;
  loading: boolean;
  onBack: () => void;
  onSaveImage: (url: string) => void;
  onEdit: (kind: 'slides' | 'charts', id: string) => void;
  onOpenTranscript?: (item: AssistantStudioTranscript) => void;
  onConversationHistory?: (mode: 'qa' | 'work', query?: string) => void;
  conversationHistory?: Omit<ConversationHistoryListProps, 'mode'>;
  avatar: ReactNode;
  children?: ReactNode;
}) {
  const [filter, setFilter] = useState<Filter>('Tất cả');
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);
  const isConversationHistory = filter === 'qa' || filter === 'work';
  const matches = (value: string) => value.toLocaleLowerCase('vi').includes(query.trim().toLocaleLowerCase('vi'));
  const visibleImages = images.filter(item => matches(item.prompt));
  const visibleSpeeches = speeches.filter(item => matches(item.title));
  const visibleTranscripts = transcripts.filter(item => matches(`${item.fileName} ${item.text}`));
  const counts = [visibleImages.length, visibleSpeeches.length, visibleTranscripts.length];
  const total = counts.reduce((sum, count) => sum + count, 0);
  const visibleCount = filter === 'Tất cả' ? total : counts[filters.findIndex((value) => value === filter) - 1];
  const show = (value: Filter) => filter === 'Tất cả' || filter === value;
  const dateLabel = (value?: string) => {
    const date = value ? new Date(value) : null;
    return date && !Number.isNaN(date.getTime()) ? date.toLocaleDateString('vi-VN') : '';
  };
  return (
    <View style={s.page}>
      <View style={s.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Quay lại AI Studio" onPress={onBack} style={s.iconButton}><ArrowLeft size={21} color={colors.ink} /></Pressable>
        <Text accessibilityRole="header" style={s.title}>Lịch sử</Text>
        {avatar}
      </View>
      <View style={s.controls}>
        <View style={s.search}><Search size={18} color={colors.muted} /><TextInput accessibilityLabel="Tìm trong lịch sử" placeholder="Tìm trong lịch sử…" placeholderTextColor={colors.muted} value={query} onChangeText={(value) => {
          setQuery(value);
          if (filter === 'qa' || filter === 'work') onConversationHistory?.(filter, value);
        }} style={s.searchInput} /></View>
        <CenteringChipBar
          items={[
            { key: 'Tất cả', label: `Tất cả · ${total}` },
            { key: 'qa', label: 'Trò chuyện' },
            { key: 'work', label: 'Thao tác' },
            ...filters.slice(1).map((value, index) => ({ key: value, label: `${value} · ${counts[index]}` })),
          ]}
          activeKey={filter}
          onSelect={(category: Filter | 'qa' | 'work') => {
            setFilter(category);
            if (category === 'qa' || category === 'work') {
              onConversationHistory?.(category, query);
              return;
            }
          }}
          style={{ minHeight: 44, flexShrink: 0 }}
        />
      </View>
      {isConversationHistory ? (
        <ConversationHistoryList {...conversationHistory} mode={filter} />
      ) : (
      <ScrollView contentContainerStyle={[s.body, filter === 'Tất cả' && s.compactBody]} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {children}
        {loading ? <View style={s.empty}><ActivityIndicator color={colors.primary} /><Text style={s.subtitle}>Đang tải lịch sử…</Text></View> : <>
          {!visibleCount ? <View style={s.empty}><StudioHistoryIllustration /><Text style={s.sectionTitle}>{query.trim() ? 'Không tìm thấy nội dung' : 'Chưa có nội dung'}</Text><Text style={s.emptyText}>{query.trim() ? 'Thử từ khóa khác hoặc chọn loại nội dung khác.' : 'Nội dung bạn tạo trong Studio sẽ xuất hiện tại đây.'}</Text></View> : null}
          {show(filters[1]) && visibleImages.length > 0 ? <View style={s.section}>{visibleImages.map(item => <View key={item.id} style={s.row}><Image source={{ uri: item.imageUrl }} resizeMode="cover" style={s.image} /><View style={s.copy}><Text numberOfLines={2} style={s.itemTitle}>{item.prompt || 'AI Studio'}</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Lưu hoặc chia sẻ ảnh" onPress={() => item.imageUrl && onSaveImage(item.imageUrl)} style={s.download}><Download size={18} color="#000000" /></Pressable></View>)}</View> : null}
          {show('Giọng đọc') && visibleSpeeches.length > 0 ? <View style={s.section}>{visibleSpeeches.map(item => <View key={item.id}>{item.content}</View>)}</View> : null}
          {show('Chép lời') && visibleTranscripts.length > 0 ? <View style={s.section}>{visibleTranscripts.map(item => <Pressable key={item.id} onPress={() => { if (onOpenTranscript) { onOpenTranscript(item); } else { setExpanded(expanded === item.id ? null : item.id); } }} style={s.row}><View style={s.copy}><Text numberOfLines={2} style={s.itemTitle}>{item.fileName}</Text><Text numberOfLines={!onOpenTranscript && expanded === item.id ? undefined : 2} style={s.meta}>{item.text}</Text></View>{onOpenTranscript ? <ChevronRight size={19} color={colors.muted} /> : null}</Pressable>)}</View> : null}
        </>}
      </ScrollView>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.white },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingVertical: 12, backgroundColor: colors.white, borderBottomWidth: 1, borderBottomColor: colors.border },
  title: { flex: 1, fontSize: 20, fontWeight: '700', color: colors.ink },
  iconButton: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
  controls: { backgroundColor: colors.white, paddingTop: 14 },
  search: { marginHorizontal: 18, flexDirection: 'row', alignItems: 'center', gap: 9, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  searchInput: { flex: 1, minHeight: 44, color: colors.ink, fontSize: 14, paddingVertical: 10 },
  body: { padding: 18, paddingBottom: 32, gap: 20 },
  compactBody: { gap: 4 },
  subtitle: { color: colors.muted, fontSize: 13 },
  section: { gap: 0 },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: colors.ink },
  image: { width: 64, height: 64, backgroundColor: colors.background },
  itemTitle: { color: colors.ink, fontSize: 14, fontWeight: '600', lineHeight: 20 },
  download: { padding: 12 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 16, gap: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  copy: { flex: 1, gap: 5 },
  meta: { fontSize: 12, lineHeight: 18, color: colors.muted },
  empty: { padding: 28, alignItems: 'center', gap: 14 },
  emptyText: { textAlign: 'center', color: colors.muted, fontSize: 14, lineHeight: 21 },
});
