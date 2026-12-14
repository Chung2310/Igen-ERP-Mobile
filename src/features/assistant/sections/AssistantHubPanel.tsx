import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import {
  BookMarked,
  ChevronRight,
  FolderOpen,
  Mic,
  NotebookPen,
  Search,
} from 'lucide-react-native';
import type { AssistantModuleTab } from '@/features/assistant/types';
import { colors } from '@/theme/colors';

export type HubTargetTab = Exclude<AssistantModuleTab, 'chat' | 'erp' | 'studio' | 'agents'>;

type HubItem = {
  key: HubTargetTab;
  title: string;
  subtitle: string;
  icon: LucideIcon;
  tint: string;
  iconColor: string;
};

const HUB_ITEMS: HubItem[] = [
  {
    key: 'projects',
    title: 'Dự án AI',
    subtitle: 'Nhóm hội thoại và tài liệu theo từng dự án riêng',
    icon: FolderOpen,
    tint: '#EEF2FF',
    iconColor: '#4F46E5',
  },
  {
    key: 'prompts',
    title: 'Thư viện câu lệnh mẫu',
    subtitle: 'Toàn bộ câu lệnh mẫu từ ERP để dùng ngay',
    icon: BookMarked,
    tint: '#F3E8FF',
    iconColor: '#7C3AED',
  },
  {
    key: 'notebook',
    title: 'Notebook',
    subtitle: 'Tổng hợp tài liệu và ghi chú thông minh',
    icon: NotebookPen,
    tint: '#E0F2FE',
    iconColor: '#0284C7',
  },
  {
    key: 'meeting',
    title: 'Ghi chép cuộc họp',
    subtitle: 'Tóm tắt nội dung và đầu việc sau cuộc họp',
    icon: Mic,
    tint: '#DCFCE7',
    iconColor: '#059669',
  },
];

export function AssistantHubPanel({
  onSelect,
}: {
  onSelect: (tab: HubTargetTab) => void;
}) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('vi');
    if (!q) return HUB_ITEMS;
    return HUB_ITEMS.filter((item) =>
      `${item.title} ${item.subtitle}`.toLocaleLowerCase('vi').includes(q),
    );
  }, [query]);

  return (
    <ScrollView
      style={styles.page}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.searchBox}>
        <Search size={18} strokeWidth={1.8} color="#64748B" />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Tìm kiếm tiện ích AI..."
          placeholderTextColor="#94A3B8"
          style={styles.searchInput}
        />
      </View>

      {filtered.length > 0 ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Không gian làm việc</Text>
          <View style={styles.list}>
            {filtered.map((item) => {
              const Icon = item.icon;
              return (
                <Pressable
                  key={item.key}
                  accessibilityRole="button"
                  onPress={() => onSelect(item.key)}
                  style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
                >
                    <View style={[styles.iconWrap, { backgroundColor: item.tint }]}>
                      <Icon size={20} strokeWidth={1.8} color={item.iconColor} />
                    </View>
                    <View style={styles.copy}>
                      <Text style={styles.cardTitle}>{item.title}</Text>
                      <Text numberOfLines={2} style={styles.cardSubtitle}>
                        {item.subtitle}
                      </Text>
                    </View>
                    <ChevronRight size={18} strokeWidth={1.8} color="#94A3B8" />
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}

      {!filtered.length ? (
        <View style={styles.emptyWrap}>
          <Text style={styles.emptyText}>Không tìm thấy tiện ích phù hợp.</Text>
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: colors.white,
  },
  content: {
    paddingHorizontal: 18,
    paddingTop: 6,
    paddingBottom: 24,
    gap: 18,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 46,
    borderRadius: 16,
    backgroundColor: '#F3F5F9',
    paddingHorizontal: 14,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    color: colors.ink,
    paddingVertical: 0,
  },
  section: {
    gap: 10,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.ink,
    letterSpacing: -0.2,
  },
  list: {
    gap: 10,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: '#F5F7FB',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  cardPressed: {
    backgroundColor: '#EAF2FF',
  },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: {
    flex: 1,
    gap: 3,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.ink,
  },
  cardSubtitle: {
    fontSize: 13,
    lineHeight: 18,
    color: '#64748B',
  },
  emptyWrap: {
    paddingVertical: 36,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 14,
    color: colors.muted,
  },
});
