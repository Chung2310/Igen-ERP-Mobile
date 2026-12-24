import { BrandLoader } from '@/components/BrandLoader';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors } from '@/theme/colors';
import type { AssistantConversationSummary, AssistantMode } from '../types';

export type ConversationHistoryListProps = {
  mode: AssistantMode;
  items?: AssistantConversationSummary[];
  loading?: boolean;
  hasMore?: boolean;
  selectedId?: string;
  onSelect?: (item: AssistantConversationSummary) => void;
  onLoadMore?: () => void;
};

export function ConversationHistoryList({ mode, items = [], loading, hasMore, selectedId, onSelect, onLoadMore }: ConversationHistoryListProps) {
  if (loading) return (
    <View style={styles.empty}>
      <BrandLoader size={34} />
      <Text style={styles.muted}>Đang tải lịch sử…</Text>
    </View>
  );
  return (
    <ScrollView style={styles.list} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      {items.map((item) => (
        <Pressable
          key={item.conversationId}
          accessibilityRole="button"
          onPress={() => onSelect?.(item)}
          style={({ pressed }) => [styles.row, item.conversationId === selectedId && styles.selected, pressed && { opacity: 0.65 }]}
        >
          <Text numberOfLines={2} style={styles.title}>{item.title || 'Cuộc trò chuyện'}</Text>
        </Pressable>
      ))}
      {hasMore ? (
        <Pressable accessibilityRole="button" onPress={onLoadMore} style={styles.row}>
          <Text style={styles.more}>Tải thêm hội thoại</Text>
        </Pressable>
      ) : null}
      {!items.length && !hasMore ? (
        <View style={styles.empty}>
          <Text style={styles.muted}>{mode === 'qa' ? 'Chưa có lịch sử trò chuyện nào.' : 'Chưa có lịch sử thao tác ERP nào.'}</Text>
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  list: { flex: 1 },
  content: { paddingHorizontal: 18, paddingBottom: 24 },
  row: { minHeight: 52, paddingVertical: 15, paddingHorizontal: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  selected: { backgroundColor: colors.background },
  title: { color: colors.ink, fontSize: 14, lineHeight: 21 },
  muted: { color: colors.muted, fontSize: 14, textAlign: 'center' },
  more: { color: colors.primary, fontSize: 14 },
  empty: { padding: 28, alignItems: 'center', gap: 12 },
});
