import { FILE_UPLOAD_COLOR, fileUploadStyles } from '@/theme/fileUpload';
import { useCallback, useEffect, useMemo, useState } from 'react';
import * as DocumentPicker from 'expo-document-picker';
import { File as ExpoFile, Paths } from 'expo-file-system';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  ArrowLeft,
  ChevronRight,
  Download,
  FileAudio,
  FilePlus2,
  Mic,
  Search,
  Sparkles,
} from 'lucide-react-native';
import { CenteredPageLoader } from '@/components/BrandLoader';
import { IgenEmptyState } from '@/components/EmptyStateIllustration';
import { StatusBadge } from '@/components/StatusBadge';
import { withAppLockSuspended } from '@/core/auth/appLockSuspension';
import {
  chatWithAssistantAgent,
  generateUuidV4,
  listStudioAssets,
  transcribeStudioAudio,
} from '@/features/assistant/assistantApi';
import type { AssistantStudioTranscript, UserAssistantAgent } from '@/features/assistant/types';
import { saveAndShareExport } from '@/features/quotation/fileExport';
import { colors } from '@/theme/colors';

export function MeetingNotesPanel() {
  const [history, setHistory] = useState<AssistantStudioTranscript[]>([]);
  const [selected, setSelected] = useState<AssistantStudioTranscript | null>(null);
  const [meetingTitle, setMeetingTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [summary, setSummary] = useState('');
  const [initialLoading, setInitialLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [summarizing, setSummarizing] = useState(false);
  const [historySearch, setHistorySearch] = useState('');

  const visibleHistory = useMemo(
    () =>
      history.filter((item) =>
        item.fileName
          .toLocaleLowerCase('vi')
          .includes(historySearch.trim().toLocaleLowerCase('vi')),
      ),
    [history, historySearch],
  );

  const load = useCallback(async () => {
    setInitialLoading(true);
    try {
      const assets = await listStudioAssets();
      setHistory(assets.transcripts);
    } catch (err) {
      Alert.alert(
        'Không tải được lịch sử',
        err instanceof Error ? err.message : 'Vui lòng thử lại.',
      );
    } finally {
      setInitialLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const onTranscribe = useCallback(async () => {
    try {
      const picked = await withAppLockSuspended(() =>
        DocumentPicker.getDocumentAsync({
          type: ['audio/*'],
          copyToCacheDirectory: Platform.OS !== 'android',
        }),
      );
      if (picked.canceled || !picked.assets[0]) return;
      const asset = picked.assets[0];
      if (asset.size && asset.size > 50 * 1024 * 1024) {
        Alert.alert('Tệp quá lớn', 'Tệp âm thanh không được vượt quá 50 MB.');
        return;
      }
      setUploading(true);
      if (Platform.OS === 'android') {
        const cached = new ExpoFile(
          Paths.cache,
          `transcribe-${Date.now()}-${asset.name.replace(/[\\/]/g, '_')}`,
        );
        await new ExpoFile(asset.uri).copy(cached);
        asset.uri = cached.uri;
      }
      const transcript = await transcribeStudioAudio(asset);
      setSelected(transcript);
      setMeetingTitle(transcript.fileName.replace(/\.[^.]+$/, ''));
      setSummary('');
      setNotes('');
      setHistory((prev) => [transcript, ...prev.filter((item) => item.id !== transcript.id)]);
    } catch (err) {
      Alert.alert(
        'Không chép được âm thanh',
        err instanceof Error ? err.message : 'Vui lòng chọn tệp âm thanh khác.',
      );
    } finally {
      setUploading(false);
    }
  }, []);

  const onSummarize = useCallback(async () => {
    if (!selected || summarizing) return;
    setSummarizing(true);
    try {
      const agent: UserAssistantAgent = {
        id: generateUuidV4(),
        name: 'Trợ lý biên bản cuộc họp',
        description: 'Tạo biên bản cuộc họp',
        instructions:
          'Tóm tắt cuộc họp theo các mục: Mục tiêu, Nội dung chính, Quyết định, Việc cần làm (người phụ trách và hạn nếu được nêu), Vấn đề chưa thống nhất. Chỉ dùng thông tin có trong bản chép lời và ghi chú; thiếu thông tin thì ghi Chưa ghi nhận.',
        avoid: 'Không tự suy đoán tên, quyết định, người phụ trách hoặc thời hạn.',
        tone: 'Rõ ràng, chuyên nghiệp',
        avatar: 0,
        favorite: false,
        openingQuestions: [],
        knowledge: [],
      };
      const reply = await chatWithAssistantAgent(agent, [
        {
          role: 'user',
          content: `Tạo biên bản cho cuộc họp “${meetingTitle.trim() || selected.fileName}”.${notes.trim() ? `\n\nGhi chú của người dùng:\n${notes.trim().slice(0, 1500)}` : ''}\n\nBản chép lời:\n${selected.text.slice(0, 18000)}`,
        },
      ]);
      setSummary(reply);
    } catch (err) {
      Alert.alert(
        'Không tạo được biên bản',
        err instanceof Error ? err.message : 'Vui lòng thử lại.',
      );
    } finally {
      setSummarizing(false);
    }
  }, [meetingTitle, notes, selected, summarizing]);

  const onDownload = useCallback(async () => {
    if (!selected) return;
    try {
      const content = summary
        ? `${meetingTitle}\n\n${summary}\n\nBẢN CHÉP LỜI\n${selected.text}`
        : selected.text;
      const fileName = `${(meetingTitle || selected.fileName).replace(/[\\/:*?"<>|]/g, '-')}.txt`;
      await saveAndShareExport(
        new Blob([content], { type: 'text/plain;charset=utf-8' }),
        fileName,
        'text/plain',
      );
    } catch (err) {
      Alert.alert(
        'Không lưu được bản ghi',
        err instanceof Error ? err.message : 'Vui lòng thử lại.',
      );
    }
  }, [meetingTitle, selected, summary]);

  if (selected) {
    return (
      <View style={styles.page}>
        <View style={styles.detailHeader}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Lịch sử cuộc họp"
            onPress={() => setSelected(null)}
            style={styles.backButton}
          >
            <ArrowLeft size={17} strokeWidth={1.9} color={colors.ink} />
          </Pressable>
          <TextInput
            value={meetingTitle}
            onChangeText={setMeetingTitle}
            placeholder="Tên cuộc họp"
            placeholderTextColor="#94A3B8"
            style={styles.titleInput}
          />
        </View>

        <ScrollView
          style={styles.page}
          contentContainerStyle={styles.detailContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.sectionCard}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionTitleWrap}>
                <Text style={styles.sectionTitle}>Phân tích và biên bản</Text>
                <StatusBadge
                  label={summary ? 'Đã tạo biên bản' : 'Chưa tạo'}
                  tone={summary ? 'success' : 'neutral'}
                />
              </View>
              <Pressable
                disabled={summarizing}
                onPress={() => void onSummarize()}
                style={({ pressed }) => [
                  styles.softPillBtn,
                  summarizing && styles.disabled,
                  pressed && styles.pressed,
                ]}
              >
                <Sparkles size={14} strokeWidth={1.9} color={colors.primary} />
                <Text style={styles.softPillBtnText}>
                  {summarizing ? 'Đang phân tích…' : summary ? 'Tạo lại' : 'Tạo biên bản'}
                </Text>
              </Pressable>
            </View>

            <TextInput
              value={notes}
              onChangeText={setNotes}
              placeholder="Ghi chú bổ sung cho AI (không bắt buộc)..."
              placeholderTextColor="#94A3B8"
              multiline
              style={styles.notesInput}
            />

            {summarizing ? (
              <View style={styles.busy}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={styles.mutedText}>Đang tạo biên bản cuộc họp…</Text>
              </View>
            ) : summary ? (
              <Text selectable style={styles.transcript}>
                {summary}
              </Text>
            ) : (
              <Text style={styles.mutedText}>
                Nhấn “Tạo biên bản” để AI trích xuất nội dung chính, quyết định và việc cần làm.
              </Text>
            )}
          </View>

          <View style={styles.sectionCard}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Bản chép lời</Text>
              <Pressable
                onPress={() => void onDownload()}
                style={({ pressed }) => [styles.softPillBtn, pressed && styles.pressed]}
              >
                <Download size={14} strokeWidth={1.9} color={colors.primary} />
                <Text style={styles.softPillBtnText}>Tải .txt</Text>
              </Pressable>
            </View>
            <Text selectable style={styles.transcript}>
              {selected.text}
            </Text>
          </View>
        </ScrollView>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.page}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.toolbarRow}>
        <View style={styles.searchBox}>
          <Search size={16} strokeWidth={1.8} color="#64748B" />
          <TextInput
            value={historySearch}
            onChangeText={setHistorySearch}
            placeholder="Tìm bản ghi cuộc họp..."
            placeholderTextColor="#94A3B8"
            style={styles.searchInput}
          />
        </View>
        <Pressable
          accessibilityRole="button"
          disabled={uploading}
          onPress={() => void onTranscribe()}
          style={({ pressed }) => [[
            styles.primaryPillBtn,
            uploading && styles.disabled,
            pressed && styles.pressed,
          ], fileUploadStyles.button]}
        >
          {uploading ? (
            <ActivityIndicator size="small" color={FILE_UPLOAD_COLOR} />
          ) : (
            <FilePlus2 size={15} strokeWidth={2} color={FILE_UPLOAD_COLOR} />
          )}
          <Text style={[styles.primaryPillBtnText, fileUploadStyles.text]}>
            {uploading ? 'Đang xử lý…' : 'Tải bản ghi'}
          </Text>
        </Pressable>
      </View>

      <Text style={styles.helperText}>
        Chọn tệp âm thanh cuộc họp để chép lời, thêm ghi chú và tạo biên bản tự động.
      </Text>

      <View style={styles.historyHeader}>
        <Mic size={16} strokeWidth={1.9} color="#059669" />
        <Text style={styles.historyTitle}>Lịch sử ghi chép ({history.length})</Text>
      </View>

      {initialLoading ? (
        <CenteredPageLoader />
      ) : visibleHistory.length > 0 ? (
        <View style={styles.cardList}>
          {visibleHistory.map((item) => (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              onPress={() => {
                setSelected(item);
                setMeetingTitle(item.fileName.replace(/\.[^.]+$/, ''));
                setSummary('');
                setNotes('');
              }}
              style={({ pressed }) => [styles.historyCard, pressed && styles.itemPressed]}
            >
              <View style={styles.audioIconWrap}>
                <FileAudio size={20} strokeWidth={1.8} color="#059669" />
              </View>
              <View style={styles.historyCopy}>
                <Text numberOfLines={1} style={styles.cardTitle}>
                  {item.fileName}
                </Text>
                <Text style={styles.metaText}>
                  {new Date(item.createdAt).toLocaleString('vi-VN')}
                </Text>
              </View>
              <ChevronRight size={18} strokeWidth={1.8} color="#94A3B8" />
            </Pressable>
          ))}
        </View>
      ) : (
        <View style={styles.emptyWrap}>
          <IgenEmptyState
            compact
            message={
              history.length > 0
                ? 'Không tìm thấy bản ghi phù hợp.'
                : 'Chưa có bản ghi âm cuộc họp nào.'
            }
          />
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: colors.white,
  },
  content: {
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 32,
    gap: 12,
  },
  toolbarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 40,
    paddingHorizontal: 14,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: '#DCE5F2',
    backgroundColor: '#F6F8FC',
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    color: '#111827',
    fontSize: 13.5,
    paddingVertical: 0,
  },
  primaryPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 40,
    paddingHorizontal: 14,
    borderRadius: 99,
    backgroundColor: colors.primary,
  },
  primaryPillBtnText: {
    color: colors.white,
    fontSize: 13,
    fontWeight: '600',
  },
  softPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    backgroundColor: '#F0F6FF',
  },
  softPillBtnText: {
    color: colors.primary,
    fontSize: 12.5,
    fontWeight: '500',
  },
  helperText: {
    color: '#64748B',
    fontSize: 13,
    lineHeight: 18,
  },
  historyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginTop: 2,
  },
  historyTitle: {
    color: '#0F172A',
    fontSize: 14.5,
    fontWeight: '600',
  },
  cardList: {
    gap: 10,
  },
  historyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: colors.white,
  },
  itemPressed: {
    backgroundColor: '#F8FAFC',
  },
  audioIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 13,
    backgroundColor: '#DCFCE7',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  historyCopy: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  cardTitle: {
    color: '#0F172A',
    fontSize: 15,
    fontWeight: '600',
  },
  metaText: {
    color: '#64748B',
    fontSize: 12.5,
  },
  emptyWrap: {
    alignItems: 'center',
    paddingVertical: 16,
  },
  detailHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#EEF2F7',
    backgroundColor: colors.white,
  },
  backButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  titleInput: {
    flex: 1,
    minWidth: 0,
    color: '#0F172A',
    fontSize: 15,
    fontWeight: '600',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
  },
  detailContent: {
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 32,
    gap: 14,
  },
  sectionCard: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: colors.white,
    padding: 14,
    gap: 10,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionTitleWrap: {
    flex: 1,
    minWidth: 0,
    gap: 5,
  },
  sectionTitle: {
    color: '#0F172A',
    fontSize: 14.5,
    fontWeight: '600',
  },
  notesInput: {
    minHeight: 72,
    textAlignVertical: 'top',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#DCE5F2',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: colors.ink,
    fontSize: 14,
  },
  transcript: {
    color: '#0F172A',
    fontSize: 14,
    lineHeight: 21,
  },
  mutedText: {
    color: '#64748B',
    fontSize: 13,
    lineHeight: 19,
  },
  busy: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
  },
  pressed: {
    opacity: 0.78,
  },
  disabled: {
    opacity: 0.5,
  },
});
