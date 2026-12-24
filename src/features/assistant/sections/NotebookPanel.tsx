import { FILE_UPLOAD_COLOR, fileUploadStyles } from '@/theme/fileUpload';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AssistantMessageContent } from '../components/AssistantMessageContent';
import * as DocumentPicker from '@/core/files/documentPicker';
import { File, Paths } from 'expo-file-system';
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
  FilePlus2,
  Heart,
  Link2,
  Plus,
  Search,
  Send,
  Trash2,
} from 'lucide-react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { AppSwitch } from '@/components/AppSwitch';
import { CenteredPageLoader } from '@/components/BrandLoader';
import { IgenEmptyState } from '@/components/EmptyStateIllustration';
import { PopupError } from '@/components/PopupError';
import { StatusBadge } from '@/components/StatusBadge';
import { withAppLockSuspended } from '@/core/auth/appLockSuspension';
import {
  chatWithAssistantAgent,
  extractAssistantAgentFile,
  extractAssistantAgentLink,
  generateUuidV4,
} from '@/features/assistant/assistantApi';
import type { AgentChatMessage, AgentKnowledge } from '@/features/assistant/types';
import { colors } from '@/theme/colors';

type NotebookKind = 'analysis' | 'research';
type NotebookSource = AgentKnowledge & { id: string; createdAt: string; selected: boolean };
type NotebookRecord = {
  id: string;
  name: string;
  kind: NotebookKind;
  sources: NotebookSource[];
  messages: AgentChatMessage[];
  favorite: boolean;
  updatedAt: string;
};

const notebookFile =
  Platform.OS === 'web' ? null : new File(Paths.document, 'igen-ai-notebooks.json');

async function readNotebookRecords(): Promise<NotebookRecord[]> {
  const raw =
    Platform.OS === 'web'
      ? localStorage.getItem('igen-ai-notebooks')
      : notebookFile?.exists
        ? await notebookFile.text()
        : null;
  if (!raw) return [];
  const saved: unknown = JSON.parse(raw);
  return Array.isArray(saved) ? (saved as NotebookRecord[]) : [];
}

async function saveNotebookRecords(items: NotebookRecord[]) {
  const serialized = JSON.stringify(items);
  if (Platform.OS === 'web') {
    localStorage.setItem('igen-ai-notebooks', serialized);
    return;
  }
  if (!notebookFile) return;
  if (!notebookFile.exists) notebookFile.create({ intermediates: true });
  await notebookFile.write(serialized);
}

const quickPrompts = [
  'Tóm tắt các nguồn đã chọn thành những ý chính.',
  'Đối chiếu các nguồn và nêu điểm giống, khác nhau.',
  'Trích xuất thông tin quan trọng, chỉ rõ nguồn tương ứng.',
  'Phân tích dữ liệu và nêu các điểm cần kiểm tra thêm.',
];

function NotebookItemIcon({ kind, size = 42 }: { kind: NotebookKind; size?: number }) {
  const isAnalysis = kind === 'analysis';
  const gradId = isAnalysis ? 'nb_analysis_bg' : 'nb_research_bg';
  const from = isAnalysis ? '#28C4FF' : '#8E63FA';
  const to = isAnalysis ? '#0B8CE8' : '#5E38E8';
  const accent = isAnalysis ? '#1299EE' : '#6C42EE';
  return (
    <Svg width={size} height={size} viewBox="0 0 56 56" fill="none">
      <Defs>
        <LinearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0%" stopColor={from} />
          <Stop offset="100%" stopColor={to} />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="56" height="56" rx="15.5" fill={`url(#${gradId})`} />
      {isAnalysis ? (
        <>
          {/* White notebook body */}
          <Rect x="16.5" y="13" width="24" height="30" rx="5" fill="#FFFFFF" />
          {/* Spiral binding tabs on the left */}
          <Rect x="13" y="18.5" width="6.5" height="3.2" rx="1.6" fill="#FFFFFF" fillOpacity={0.85} />
          <Rect x="13" y="26.4" width="6.5" height="3.2" rx="1.6" fill="#FFFFFF" fillOpacity={0.85} />
          <Rect x="13" y="34.3" width="6.5" height="3.2" rx="1.6" fill="#FFFFFF" fillOpacity={0.85} />
          {/* Crisp accent note lines inside */}
          <Rect x="22.5" y="20.5" width="12.5" height="2.7" rx="1.35" fill={accent} />
          <Rect x="22.5" y="26.5" width="9.5" height="2.7" rx="1.35" fill={accent} fillOpacity={0.72} />
          <Rect x="22.5" y="32.5" width="6.8" height="2.7" rx="1.35" fill={accent} fillOpacity={0.5} />
        </>
      ) : (
        <>
          {/* White open book pages */}
          <Path
            d="M12.5 18.5C12.5 16.3 14.3 14.5 16.5 14.5H23.2C25.5 14.5 27.3 16 28 18C28.7 16 30.5 14.5 32.8 14.5H39.5C41.7 14.5 43.5 16.3 43.5 18.5V37.2C43.5 39.1 42 40.6 40.1 40.6H32.5C30.6 40.6 29 41.4 28 42.6C27 41.4 25.4 40.6 23.5 40.6H15.9C14 40.6 12.5 39.1 12.5 37.2V18.5Z"
            fill="#FFFFFF"
          />
          {/* Center spine & page detail lines */}
          <Path d="M28 18.5V40.8" stroke={accent} strokeWidth="2.4" strokeLinecap="round" />
          <Rect x="16.5" y="21.5" width="7.5" height="2.5" rx="1.25" fill={accent} fillOpacity={0.75} />
          <Rect x="16.5" y="27.2" width="6" height="2.5" rx="1.25" fill={accent} fillOpacity={0.5} />
          <Rect x="32" y="21.5" width="7.5" height="2.5" rx="1.25" fill={accent} fillOpacity={0.75} />
          <Rect x="32" y="27.2" width="6" height="2.5" rx="1.25" fill={accent} fillOpacity={0.5} />
        </>
      )}
    </Svg>
  );
}

export function NotebookPanel() {
  const [notebooks, setNotebooks] = useState<NotebookRecord[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [sourceKind, setSourceKind] = useState<'text' | 'link'>('text');
  const [sourceTitle, setSourceTitle] = useState('');
  const [sourceContent, setSourceContent] = useState('');
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const saved = await readNotebookRecords();
        if (active) setNotebooks(saved);
      } catch {
        if (active) setError('Không đọc được sổ Notebook đã lưu trên thiết bị.');
      } finally {
        if (active) setLoaded(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!loaded) return;
    void (async () => {
      try {
        await saveNotebookRecords(notebooks);
      } catch {
        setError('Không lưu được Notebook vào thiết bị. Hãy kiểm tra dung lượng bộ nhớ.');
      }
    })();
  }, [loaded, notebooks]);

  const activeNotebook = notebooks.find((item) => item.id === activeId) ?? null;
  const visibleNotebooks = useMemo(
    () =>
      notebooks.filter((item) =>
        item.name.toLocaleLowerCase('vi').includes(search.trim().toLocaleLowerCase('vi')),
      ),
    [notebooks, search],
  );

  const createNotebook = useCallback((kind: NotebookKind) => {
    const item: NotebookRecord = {
      id: generateUuidV4(),
      name: kind === 'analysis' ? 'Sổ phân tích mới' : 'Sổ nghiên cứu mới',
      kind,
      sources: [],
      messages: [],
      favorite: false,
      updatedAt: new Date().toISOString(),
    };
    setNotebooks((prev) => [item, ...prev]);
    setActiveId(item.id);
    setError(null);
  }, []);

  const updateNotebook = useCallback((id: string, update: Partial<NotebookRecord>) => {
    setNotebooks((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, ...update, updatedAt: new Date().toISOString() } : item,
      ),
    );
  }, []);

  const addSource = useCallback(
    (source: Omit<NotebookSource, 'id' | 'createdAt' | 'selected'>) => {
      if (!activeNotebook) return;
      updateNotebook(activeNotebook.id, {
        sources: [
          ...activeNotebook.sources,
          { ...source, id: generateUuidV4(), createdAt: new Date().toISOString(), selected: true },
        ],
      });
      setSourceTitle('');
      setSourceContent('');
    },
    [activeNotebook, updateNotebook],
  );

  const onAddSource = useCallback(async () => {
    if (!sourceTitle.trim() || !sourceContent.trim()) {
      Alert.alert('Thiếu nội dung', 'Nhập tên và nội dung nguồn trước khi thêm.');
      return;
    }
    setBusy(true);
    try {
      const content =
        sourceKind === 'link'
          ? (await extractAssistantAgentLink(sourceContent.trim(), true)).text
          : sourceContent.trim();
      if (!content.trim()) throw new Error('Không tìm thấy nội dung để thêm vào Notebook.');
      addSource({ title: sourceTitle.trim().slice(0, 300), kind: sourceKind, content });
    } catch (cause) {
      Alert.alert(
        'Không thêm được nguồn',
        cause instanceof Error ? cause.message : 'Vui lòng thử lại.',
      );
    } finally {
      setBusy(false);
    }
  }, [addSource, sourceContent, sourceKind, sourceTitle]);

  const onAddFile = useCallback(async () => {
    try {
      const picked = await withAppLockSuspended(() =>
        DocumentPicker.getDocumentAsync({
          type: [
            'application/pdf',
            'text/plain',
            'text/csv',
            'application/vnd.ms-excel',
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          ],
          copyToCacheDirectory: true,
        }),
      );
      if (picked.canceled || !picked.assets[0]) return;
      setBusy(true);
      const result = await extractAssistantAgentFile(picked.assets[0], true);
      if (!result.text.trim()) throw new Error('Tệp không có nội dung để phân tích.');
      addSource({ title: result.fileName, kind: 'file', content: result.text });
    } catch (cause) {
      Alert.alert(
        'Không đọc được tệp',
        cause instanceof Error ? cause.message : 'Vui lòng thử lại.',
      );
    } finally {
      setBusy(false);
    }
  }, [addSource]);

  const onAsk = useCallback(
    async (text = question) => {
      if (!activeNotebook || !text.trim() || busy) return;
      const sources = activeNotebook.sources.filter((source) => source.selected);
      if (!sources.length) {
        Alert.alert('Chưa chọn nguồn', 'Chọn ít nhất một tài liệu hoặc ghi chú để hỏi Notebook.');
        return;
      }
      const userMessage: AgentChatMessage = { role: 'user', content: text.trim() };
      const nextMessages = [...activeNotebook.messages, userMessage];
      updateNotebook(activeNotebook.id, { messages: nextMessages });
      setQuestion('');
      setBusy(true);
      setError(null);
      try {
        const agent = {
          id: activeNotebook.id,
          name: activeNotebook.name,
          description:
            activeNotebook.kind === 'analysis'
              ? 'Notebook phân tích dữ liệu'
              : 'Notebook nghiên cứu tài liệu',
          instructions:
            activeNotebook.kind === 'analysis'
              ? 'Phân tích, tính toán và chỉ ra xu hướng dựa trên nguồn được chọn. Không tự suy đoán dữ liệu.'
              : 'Nghiên cứu, giải thích và trích xuất thông tin chỉ dựa trên các nguồn được chọn. Nêu rõ khi nguồn không đủ bằng chứng.',
          avoid: 'Không bịa thông tin hoặc viện dẫn nguồn không có trong Notebook.',
          tone: 'Rõ ràng, chuyên nghiệp',
          avatar: 0,
          favorite: activeNotebook.favorite,
          openingQuestions: [],
          knowledge: sources.map(({ id, title, kind, content, createdAt }) => ({
            id,
            title,
            kind,
            content,
            createdAt,
          })),
        };
        const reply = await chatWithAssistantAgent(agent, nextMessages, true);
        updateNotebook(activeNotebook.id, {
          messages: [...nextMessages, { role: 'assistant', content: reply }],
        });
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Notebook chưa thể trả lời.');
      } finally {
        setBusy(false);
      }
    },
    [activeNotebook, busy, question, updateNotebook],
  );

  if (!loaded) {
    return (
      <View style={styles.page}>
        <CenteredPageLoader />
      </View>
    );
  }

  if (!activeNotebook) {
    return (
      <ScrollView
        style={styles.page}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.searchBox}>
          <Search size={16} strokeWidth={1.8} color="#64748B" />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Tìm sổ Notebook..."
            placeholderTextColor="#94A3B8"
            style={styles.searchInput}
          />
        </View>

        <PopupError error={error} />

        <View style={styles.createRow}>
          <Pressable
            accessibilityRole="button"
            onPress={() => createNotebook('analysis')}
            style={({ pressed }) => [styles.primaryPillBtn, pressed && styles.pressed]}
          >
            <Plus size={15} strokeWidth={2.2} color={colors.white} />
            <Text style={styles.primaryPillBtnText}>Phân tích dữ liệu</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => createNotebook('research')}
            style={({ pressed }) => [styles.softPillBtn, pressed && styles.pressed]}
          >
            <Plus size={15} strokeWidth={2.2} color={colors.primary} />
            <Text style={styles.softPillBtnText}>Nghiên cứu tài liệu</Text>
          </Pressable>
        </View>

        {visibleNotebooks.length > 0 ? (
          <View style={styles.cardList}>
            {visibleNotebooks.map((item) => {
              const isAnalysis = item.kind === 'analysis';
              return (
                <View key={item.id} style={styles.notebookCard}>
                  <Pressable
                    accessibilityRole="button"
                    style={({ pressed }) => [styles.notebookOpen, pressed && styles.itemPressed]}
                    onPress={() => setActiveId(item.id)}
                  >
                    <View style={styles.notebookIconWrap}>
                      <NotebookItemIcon kind={item.kind} size={42} />
                    </View>
                    <View style={styles.notebookCopy}>
                      <View style={styles.notebookTitleRow}>
                        <Text numberOfLines={1} style={styles.cardTitle}>
                          {item.name}
                        </Text>
                      </View>
                      <View style={styles.notebookMetaRow}>
                        <StatusBadge
                          label={isAnalysis ? 'Phân tích' : 'Nghiên cứu'}
                          tone={isAnalysis ? 'info' : 'purple'}
                        />
                        <Text style={styles.metaText}>
                          {item.sources.length} nguồn · {item.messages.length} tin nhắn
                        </Text>
                      </View>
                    </View>
                  </Pressable>
                  <View style={styles.actionRow}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={item.favorite ? 'Bỏ yêu thích' : 'Yêu thích'}
                      onPress={() => updateNotebook(item.id, { favorite: !item.favorite })}
                      hitSlop={8}
                      style={styles.iconBtn}
                    >
                      <Heart
                        size={17}
                        strokeWidth={1.8}
                        color={item.favorite ? '#D97706' : '#94A3B8'}
                        fill={item.favorite ? '#F59E0B' : 'transparent'}
                      />
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Xóa ${item.name}`}
                      onPress={() =>
                        Alert.alert('Xóa Notebook?', `Xóa sổ “${item.name}” trên thiết bị?`, [
                          { text: 'Hủy', style: 'cancel' },
                          {
                            text: 'Xóa',
                            style: 'destructive',
                            onPress: () =>
                              setNotebooks((prev) => prev.filter((row) => row.id !== item.id)),
                          },
                        ])
                      }
                      hitSlop={8}
                      style={styles.iconBtn}
                    >
                      <Trash2 size={17} strokeWidth={1.8} color="#DC2626" />
                    </Pressable>
                  </View>
                </View>
              );
            })}
          </View>
        ) : (
          <View style={styles.emptyWrap}>
            <IgenEmptyState
              compact
              message={
                search.trim()
                  ? 'Không tìm thấy sổ Notebook phù hợp.'
                  : 'Chưa có Notebook nào. Tạo sổ đầu tiên để tổng hợp tài liệu.'
              }
            />
          </View>
        )}
      </ScrollView>
    );
  }

  const isAnalysis = activeNotebook.kind === 'analysis';

  return (
    <View style={styles.page}>
      <View style={styles.detailHeader}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Danh sách Notebook"
          onPress={() => setActiveId(null)}
          style={styles.backButton}
        >
          <ArrowLeft size={17} strokeWidth={1.9} color={colors.ink} />
        </Pressable>
        <TextInput
          value={activeNotebook.name}
          onChangeText={(name) => updateNotebook(activeNotebook.id, { name })}
          style={styles.nameInput}
          placeholder="Tên Notebook"
          placeholderTextColor="#94A3B8"
        />
        <StatusBadge
          label={isAnalysis ? 'Phân tích' : 'Nghiên cứu'}
          tone={isAnalysis ? 'info' : 'purple'}
        />
      </View>

      <ScrollView
        style={styles.page}
        contentContainerStyle={styles.detailContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Thêm nguồn tài liệu</Text>
          <View style={styles.chipRow}>
            {(['text', 'link'] as const).map((kind) => {
              const active = sourceKind === kind;
              return (
                <Pressable
                  key={kind}
                  onPress={() => setSourceKind(kind)}
                  style={[styles.kindChip, active && styles.kindChipActive]}
                >
                  <Text style={[styles.kindText, active && styles.kindTextActive]}>
                    {kind === 'text' ? 'Ghi chú' : 'Liên kết'}
                  </Text>
                </Pressable>
              );
            })}
            <Pressable
              disabled={busy}
              onPress={() => void onAddFile()}
              style={[[styles.kindChip, styles.kindChipFile, busy && styles.disabled], fileUploadStyles.button]}
            >
              <FilePlus2 size={14} strokeWidth={1.8} color={FILE_UPLOAD_COLOR} />
              <Text style={[[styles.kindText, styles.kindTextActive], fileUploadStyles.text]}>Tệp đính kèm</Text>
            </Pressable>
          </View>

          <TextInput
            value={sourceTitle}
            onChangeText={setSourceTitle}
            placeholder="Tên nguồn"
            placeholderTextColor="#94A3B8"
            style={styles.input}
          />
          <TextInput
            value={sourceContent}
            onChangeText={setSourceContent}
            placeholder={
              sourceKind === 'link'
                ? 'https://...'
                : 'Dán ghi chú hoặc nội dung cần nghiên cứu...'
            }
            placeholderTextColor="#94A3B8"
            multiline
            style={[styles.input, styles.multiline]}
          />
          <Pressable
            disabled={busy || !sourceTitle.trim() || !sourceContent.trim()}
            onPress={() => void onAddSource()}
            style={({ pressed }) => [
              styles.softPillBtn,
              styles.alignStart,
              (busy || !sourceTitle.trim() || !sourceContent.trim()) && styles.disabled,
              pressed && styles.pressed,
            ]}
          >
            <Link2 size={14} strokeWidth={1.9} color={colors.primary} />
            <Text style={styles.softPillBtnText}>
              {busy
                ? 'Đang xử lý…'
                : sourceKind === 'link'
                  ? 'Đọc liên kết'
                  : 'Thêm ghi chú'}
            </Text>
          </Pressable>
        </View>

        <View style={styles.sectionBlock}>
          <Text style={styles.sectionTitle}>
            Nguồn trong sổ ({activeNotebook.sources.length})
          </Text>
          {activeNotebook.sources.length ? (
            <View style={styles.sourceList}>
              {activeNotebook.sources.map((source) => (
                <View key={source.id} style={styles.sourceRow}>
                  <AppSwitch
                    value={source.selected}
                    onValueChange={(selected) =>
                      updateNotebook(activeNotebook.id, {
                        sources: activeNotebook.sources.map((item) =>
                          item.id === source.id ? { ...item, selected } : item,
                        ),
                      })
                    }
                  />
                  <View style={styles.sourceCopy}>
                    <Text numberOfLines={1} style={styles.sourceTitle}>
                      {source.title}
                    </Text>
                    <View style={styles.sourceMetaRow}>
                      <StatusBadge
                        label={
                          source.kind === 'file'
                            ? 'Tệp'
                            : source.kind === 'link'
                              ? 'Liên kết'
                              : 'Ghi chú'
                        }
                        tone={
                          source.kind === 'file'
                            ? 'info'
                            : source.kind === 'link'
                              ? 'purple'
                              : 'neutral'
                        }
                      />
                      <Text style={styles.metaText}>
                        {source.content.length.toLocaleString()} ký tự
                      </Text>
                    </View>
                  </View>
                  <Pressable
                    accessibilityLabel={`Xóa nguồn ${source.title}`}
                    onPress={() =>
                      updateNotebook(activeNotebook.id, {
                        sources: activeNotebook.sources.filter((item) => item.id !== source.id),
                      })
                    }
                    hitSlop={8}
                    style={styles.iconBtn}
                  >
                    <Trash2 size={16} strokeWidth={1.8} color="#DC2626" />
                  </Pressable>
                </View>
              ))}
            </View>
          ) : (
            <Text style={styles.mutedText}>
              Chưa có nguồn nào. Thêm ghi chú, liên kết hoặc tệp để bắt đầu hỏi Notebook.
            </Text>
          )}
        </View>

        <View style={styles.sectionBlock}>
          <Text style={styles.sectionTitle}>Hỏi Notebook</Text>
          <View style={styles.quickPromptRow}>
            {quickPrompts.map((prompt) => (
              <Pressable
                key={prompt}
                onPress={() => void onAsk(prompt)}
                style={({ pressed }) => [styles.questionChip, pressed && styles.pressed]}
              >
                <Text style={styles.questionText}>{prompt}</Text>
              </Pressable>
            ))}
          </View>

          {activeNotebook.messages.map((message, index) => {
            const isUser = message.role === 'user';
            return (
              <View
                key={`${activeNotebook.id}-${index}`}
                style={[styles.bubble, isUser ? styles.bubbleUser : styles.bubbleBot]}
              >
                {isUser ? (
                  <Text style={[styles.bubbleText, styles.bubbleTextUser]}>{message.content}</Text>
                ) : (
                  <AssistantMessageContent content={message.content} textStyle={styles.bubbleText} />
                )}
              </View>
            );
          })}

          {busy ? (
            <View style={styles.loadingInline}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.mutedText}>Đang phân tích nguồn…</Text>
            </View>
          ) : null}

          <PopupError error={error} />
        </View>
      </ScrollView>

      <View style={styles.composerOuter}>
        <View style={styles.composerPill}>
          <TextInput
            value={question}
            onChangeText={setQuestion}
            placeholder="Hỏi về các nguồn đã chọn..."
            placeholderTextColor="#94A3B8"
            multiline
            style={styles.composerInput}
          />
          <Pressable
            disabled={busy || !question.trim()}
            onPress={() => void onAsk()}
            style={[
              question.trim() && !busy ? styles.sendBtn : styles.sendBtnIdle,
              busy && styles.disabled,
            ]}
          >
            <Send
              size={16}
              strokeWidth={2}
              color={question.trim() && !busy ? colors.white : colors.primary}
            />
          </Pressable>
        </View>
      </View>
    </View>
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
  searchBox: {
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
  createRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  primaryPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 38,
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
    gap: 6,
    height: 38,
    paddingHorizontal: 14,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    backgroundColor: '#F0F6FF',
  },
  softPillBtnText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '500',
  },
  alignStart: {
    alignSelf: 'flex-start',
  },
  cardList: {
    gap: 10,
  },
  notebookCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: colors.white,
    paddingRight: 8,
    overflow: 'hidden',
  },
  notebookOpen: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
  },
  itemPressed: {
    backgroundColor: '#F8FAFC',
  },
  notebookIconWrap: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  notebookCopy: {
    flex: 1,
    minWidth: 0,
    gap: 5,
  },
  notebookTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  cardTitle: {
    color: '#0F172A',
    fontSize: 15,
    fontWeight: '600',
  },
  notebookMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  metaText: {
    color: '#64748B',
    fontSize: 12,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  iconBtn: {
    padding: 6,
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
  nameInput: {
    flex: 1,
    minWidth: 0,
    color: '#0F172A',
    fontSize: 15,
    fontWeight: '600',
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
  },
  detailContent: {
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 24,
    gap: 16,
  },
  sectionCard: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: colors.white,
    padding: 14,
    gap: 10,
  },
  sectionBlock: {
    gap: 10,
  },
  sectionTitle: {
    color: '#0F172A',
    fontSize: 14.5,
    fontWeight: '600',
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  kindChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: '#DCE5F2',
    backgroundColor: colors.white,
  },
  kindChipActive: {
    backgroundColor: '#F0F6FF',
    borderColor: '#BFDBFE',
  },
  kindChipFile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderColor: '#BFDBFE',
    backgroundColor: '#F8FAFC',
  },
  kindText: {
    color: '#475569',
    fontSize: 12.5,
    fontWeight: '500',
  },
  kindTextActive: {
    color: colors.primary,
  },
  input: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#DCE5F2',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: colors.ink,
    fontSize: 14,
  },
  multiline: {
    minHeight: 80,
    textAlignVertical: 'top',
  },
  sourceList: {
    gap: 8,
  },
  sourceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: colors.white,
  },
  sourceCopy: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  sourceTitle: {
    color: '#0F172A',
    fontSize: 14,
    fontWeight: '600',
  },
  sourceMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  mutedText: {
    color: '#64748B',
    fontSize: 13,
    lineHeight: 19,
  },
  quickPromptRow: {
    gap: 8,
  },
  questionChip: {
    alignSelf: 'flex-start',
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#DCE5F2',
    backgroundColor: '#F8FAFC',
  },
  questionText: {
    color: '#111827',
    fontSize: 13,
    lineHeight: 18,
  },
  bubble: {
    maxWidth: '86%',
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: 16,
  },
  bubbleUser: {
    alignSelf: 'flex-end',
    backgroundColor: colors.primary,
  },
  bubbleBot: {
    alignSelf: 'flex-start',
    backgroundColor: '#F1F5F9',
  },
  bubbleText: {
    color: '#0F172A',
    fontSize: 14,
    lineHeight: 20,
  },
  bubbleTextUser: {
    color: colors.white,
  },
  loadingInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
  },
  composerOuter: {
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#EEF2F7',
    backgroundColor: colors.white,
  },
  composerPill: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    backgroundColor: '#F3F5F9',
    borderRadius: 24,
    paddingLeft: 14,
    paddingRight: 6,
    paddingVertical: 6,
  },
  composerInput: {
    flex: 1,
    minHeight: 36,
    maxHeight: 104,
    paddingVertical: 7,
    color: '#111827',
    fontSize: 14.5,
    backgroundColor: 'transparent',
  },
  sendBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnIdle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.78,
  },
  disabled: {
    opacity: 0.5,
  },
});
