import { FILE_UPLOAD_COLOR, fileUploadStyles } from '@/theme/fileUpload';
import { StudioHistoryPanel } from './StudioHistoryPanel';
import type { ConversationHistoryListProps } from './ConversationHistoryList';
import { AssistantUserAvatar } from '../components/AssistantUserAvatar';
import { StudioHome } from './StudioHome';
import { studioSamples, studioTools, type StudioAspectRatio, type StudioSample, type StudioTool } from './studioCatalog';
import { StudioAssetEditor } from './StudioAssetEditor';
import { StudioVideoPanel } from './StudioVideoPanel';
import { StudioSlidePanel } from './StudioSlidePanel';
import { StudioTranscribePanel } from './StudioTranscribePanel';
import { ComposerAttachmentPreview } from './ComposerAttachmentPreview';
import {
  FlowDoubleChevronIcon,
  GoogleGLogo,
  QuickImageIcon,
  SendPaperPlaneIcon,
  UploadInboxIcon,
  VoiceGearIcon,
} from '../components/AssistantIcons';
import { PopupError } from '@/components/PopupError';
import { ApiError } from '@/core/network/apiClient';
import { useAuth } from '@/core/auth/AuthProvider';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  BackHandler,
  Alert,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as SecureStore from 'expo-secure-store';
import * as Sharing from 'expo-sharing';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { File as ExpoFile, Paths } from 'expo-file-system';
import * as LegacyFS from 'expo-file-system/legacy';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AlignLeft, ArrowLeft, Check, ChevronDown, ChevronLeft, ChevronUp, ChevronsRight, Clock3, Download, FilePlus2, FileText, ImagePlus, Link2, Mic, Minus, Pause, Play, Plus, Presentation, RotateCcw, Search, Send, SlidersHorizontal, Sparkles, Square, TrendingUp, UploadCloud, Volume2, X } from 'lucide-react-native';
import Svg, { Circle, Circle as SvgCircle, Defs, LinearGradient, Path, Path as SvgPath, Rect, Stop } from 'react-native-svg';
import { AppSwitch } from '@/components/AppSwitch';
import { Card } from '@/components/Card';
import { withAppLockSuspended } from '@/core/auth/appLockSuspension';
import {
  createStudioChart,
  createStudioImages,
  createStudioMindmap,
  createStudioSpeech,
  createAssistantMemory,
  clearAssistantSessionMemory,
  createStudioSlideDeck,
  deleteAssistantMemory,
  editStudioImage,
  extractAssistantAgentLink,
  extractStudioSpeechDocument,
  getAssistantSettings,
  getAssistantSessionMemory,
  listAssistantMemories,
  listAssistantWorkflows,
  listStudioAssets,
  resetAssistantWorkflow,
  saveAssistantSettings,
  saveAssistantSessionMemory,
  saveAssistantWorkflow,
  transcribeStudioAudio,
  updateAssistantMemory,
  interpretAssistantWorkflow,
  listAssistantSpeechVoices,
} from '@/features/assistant/assistantApi';
import { assistantChatModels } from '@/features/assistant/types';
import type {
  AssistantChartHistoryItem,
  AssistantMemory,
  AssistantSettings,
  AssistantSlideHistoryItem,
  AssistantStudioTranscript,
  AssistantWorkflow,
} from '@/features/assistant/types';
import { colors } from '@/theme/colors';
import { saveAndShareExport } from '@/features/quotation/fileExport';

const STUDIO_SPEECH_VOICES = [
  { id: 'sarah', label: 'Thu Hà', gender: 'Nữ', portraitIndex: 0 },
  { id: 'george', label: 'Tuấn Tài', gender: 'Nam', portraitIndex: 3 },
  { id: 'alice', label: 'Minh Anh', gender: 'Nữ', portraitIndex: 1 },
  { id: 'adam', label: 'Adam', gender: 'Nam', portraitIndex: 4 },
] as const;

const VOICE_SPRITE_SHEET = require('../../../../assets/images/ai-studio/vietnamese-voices.png');

function VoiceAvatar({ portraitIndex, size = 46 }: { portraitIndex: number; size?: number }) {
  const safeIdx = Math.abs(Math.floor(portraitIndex || 0)) % 21;
  const col = safeIdx % 7;
  const row = Math.floor(safeIdx / 7);
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        overflow: 'hidden',
        backgroundColor: '#F1F5F9',
        borderWidth: 1,
        borderColor: '#E2E8F0',
      }}
    >
      <Image
        source={VOICE_SPRITE_SHEET}
        resizeMode="cover"
        style={{
          width: size * 7,
          height: size * 3,
          transform: [{ translateX: -col * size }, { translateY: -row * size }],
        }}
      />
    </View>
  );
}

function VietnamFlagDot({ size = 14 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16" fill="none">
      <SvgCircle cx="8" cy="8" r="8" fill="#DA251D" />
      <SvgPath
        d="M8 3.6L9.05 6.82H12.44L9.7 8.8L10.74 12.02L8 10.03L5.26 12.02L6.3 8.8L3.56 6.82H6.95L8 3.6Z"
        fill="#FFCD00"
      />
    </Svg>
  );
}

function resolveImageMimeType(asset: DocumentPicker.DocumentPickerAsset): string {
  if (asset.mimeType && /^image\/[a-z0-9.+-]+$/i.test(asset.mimeType)) {
    return asset.mimeType.toLowerCase();
  }
  const target = `${asset.name || ''} ${asset.uri || ''}`.toLowerCase();
  if (target.includes('.png')) return 'image/png';
  if (target.includes('.webp')) return 'image/webp';
  if (target.includes('.gif')) return 'image/gif';
  return 'image/jpeg';
}

function normalizeImageDataUrl(dataUrl: string, fallbackMime: string): string {
  if (!dataUrl.startsWith('data:')) return dataUrl;
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) return dataUrl;
  const header = dataUrl.slice(0, commaIdx);
  if (/^data:image\/[a-z0-9.+-]+;base64$/i.test(header)) {
    return dataUrl;
  }
  return `data:${fallbackMime};base64,${dataUrl.slice(commaIdx + 1)}`;
}

async function assetToDataUrl(asset: DocumentPicker.DocumentPickerAsset) {
  const mimeType = resolveImageMimeType(asset);
  try {
    const response = await fetch(asset.uri);
    if (response.ok || response.status === 0) {
      const blob = await response.blob();
      if (blob && blob.size > 0) {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onerror = () => reject(new Error('Không chuyển được ảnh sang định dạng tải lên.'));
          reader.onload = () => {
            const raw = String(reader.result ?? '');
            if (!raw.startsWith('data:')) reject(new Error('Ảnh không có dữ liệu hợp lệ.'));
            else resolve(normalizeImageDataUrl(raw, mimeType));
          };
          reader.readAsDataURL(blob);
        });
        return dataUrl;
      }
    }
  } catch {
    // Fallback to LegacyFS base64 read on native devices when fetch(uri) fails.
  }
  if (Platform.OS !== 'web') {
    const base64 = await LegacyFS.readAsStringAsync(asset.uri, {
      encoding: LegacyFS.EncodingType.Base64,
    });
    if (base64) {
      return `data:${mimeType};base64,${base64}`;
    }
  }
  throw new Error('Không đọc được ảnh đã chọn.');
}

function dataUrlToBase64Parts(dataUrl: string): { base64: string; mimeType: string; ext: string } {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) throw new Error('Dữ liệu hình ảnh không hợp lệ.');
  const header = dataUrl.slice(0, commaIdx);
  const mimeMatch = /^data:([^;]+)/i.exec(header);
  const mimeType = mimeMatch?.[1]?.toLowerCase() || 'image/png';
  const base64 = dataUrl.slice(commaIdx + 1).replace(/\s+/g, '');
  const ext = mimeType.includes('jpeg') || mimeType.includes('jpg')
    ? 'jpg'
    : mimeType.includes('webp')
      ? 'webp'
      : 'png';
  return { base64, mimeType, ext };
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function blobToBase64String(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Không đọc được dữ liệu hình ảnh.'));
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.readAsDataURL(blob);
  });
}

const IMAGE_DOWNLOAD_DIR_KEY = 'studio.image.downloadDirUri';

async function saveImageUrlExport(url: string) {
  let base64: string;
  let mimeType = 'image/png';
  let ext = 'png';
  let blob: Blob | null = null;

  if (url.startsWith('data:')) {
    const parsed = dataUrlToBase64Parts(url);
    base64 = parsed.base64;
    mimeType = parsed.mimeType;
    ext = parsed.ext;
  } else {
    const response = await fetch(url);
    if (!response.ok) throw new Error('Không tải được hình ảnh đã tạo.');
    blob = await response.blob();
    mimeType = blob.type || 'image/png';
    ext = mimeType.includes('jpeg') || mimeType.includes('jpg')
      ? 'jpg'
      : mimeType.includes('webp')
        ? 'webp'
        : 'png';
    base64 = Platform.OS === 'android' ? await blobToBase64String(blob) : '';
  }

  const fileName = `assistant-image-${Date.now()}.${ext}`;

  if (Platform.OS === 'android') {
    const savedDirUri = await SecureStore.getItemAsync(IMAGE_DOWNLOAD_DIR_KEY).catch(() => null);
    if (savedDirUri) {
      try {
        await saveBase64ToAndroidDir(savedDirUri, fileName, base64, mimeType);
        Alert.alert('Đã tải về', `Đã lưu ảnh "${fileName}" vào máy.`);
        return;
      } catch {
        // Folder permission expired or removed; request directory permission below.
      }
    }
    const perm = await withAppLockSuspended(() =>
      LegacyFS.StorageAccessFramework.requestDirectoryPermissionsAsync(),
    );
    if (!perm.granted || !perm.directoryUri) {
      return;
    }
    await SecureStore.setItemAsync(IMAGE_DOWNLOAD_DIR_KEY, perm.directoryUri).catch(() => {});
    await saveBase64ToAndroidDir(perm.directoryUri, fileName, base64, mimeType);
    Alert.alert('Đã tải về', `Đã lưu ảnh "${fileName}" vào thư mục đã chọn.`);
    return;
  }

  if (blob) {
    await saveAndShareExport(blob, fileName, mimeType);
  } else {
    await saveAndShareExport(base64ToBytes(base64), fileName, mimeType);
  }
}

function formatStudioErrorMessage(err: unknown): string {
  const baseMsg = err instanceof Error ? err.message : 'Không thể tạo sản phẩm AI lúc này.';
  if (!(err instanceof ApiError) || !err.details || typeof err.details !== 'object') {
    return baseMsg;
  }
  const detailsObj = err.details as Record<string, unknown>;
  const extra = detailsObj.errors ?? detailsObj.details ?? detailsObj.issues;
  if (Array.isArray(extra) && extra.length > 0) {
    const first = extra[0];
    if (typeof first === 'string' && first.trim()) return `${baseMsg} (${first.trim()})`;
    if (first && typeof first === 'object') {
      const item = first as Record<string, unknown>;
      const path = Array.isArray(item.path) ? item.path.join('.') : String(item.field ?? item.path ?? '');
      const msg = String(item.message ?? item.msg ?? '').trim();
      const summary = [path, msg].filter(Boolean).join(': ');
      if (summary) return `${baseMsg} (${summary})`;
    }
  }
  return baseMsg;
}

// --- 1. Memory Panel ---
export function MemoryPanel({ conversationId, branchId }: { conversationId: string; branchId?: string }) {
  const [memories, setMemories] = useState<AssistantMemory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingContent, setEditingContent] = useState('');
  const [search, setSearch] = useState('');
  const [sessionMemory, setSessionMemory] = useState('');
  const [sessionMemoryDraft, setSessionMemoryDraft] = useState('');
  const [sessionMemoryVersion, setSessionMemoryVersion] = useState<number | null>(null);
  const [sessionMemoryLoading, setSessionMemoryLoading] = useState(true);
  const [sessionMemorySaving, setSessionMemorySaving] = useState(false);
  const [sessionMemoryError, setSessionMemoryError] = useState<string | null>(null);
  const [sessionMemoryNotice, setSessionMemoryNotice] = useState('');
  const visibleMemories = useMemo(() => memories.filter((item) => item.content.toLocaleLowerCase('vi').includes(search.trim().toLocaleLowerCase('vi'))), [memories, search]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setMemories(await listAssistantMemories());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được bộ nhớ AI.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const controller = new AbortController();
    setSessionMemoryLoading(true);
    setSessionMemoryError(null);
    setSessionMemoryNotice('');
    void getAssistantSessionMemory(conversationId, { branchId, signal: controller.signal }).then((value) => {
      if (controller.signal.aborted) return;
      setSessionMemory(value.summary);
      setSessionMemoryDraft(value.summary);
      setSessionMemoryVersion(value.version);
    }).catch((err) => {
      if (!controller.signal.aborted) setSessionMemoryError(err instanceof Error ? err.message : 'Không tải được ngữ cảnh phiên chat.');
    }).finally(() => {
      if (!controller.signal.aborted) setSessionMemoryLoading(false);
    });
    return () => controller.abort();
  }, [branchId, conversationId]);

  const onSaveSessionMemory = useCallback(async () => {
    if (sessionMemoryVersion === null || sessionMemorySaving) return;
    setSessionMemorySaving(true);
    setSessionMemoryError(null);
    setSessionMemoryNotice('');
    try {
      const updated = await saveAssistantSessionMemory(conversationId, sessionMemoryDraft.trim(), sessionMemoryVersion, branchId);
      setSessionMemory(updated.summary);
      setSessionMemoryDraft(updated.summary);
      setSessionMemoryVersion(updated.version);
      setSessionMemoryNotice('Đã lưu ngữ cảnh cho phiên chat này.');
    } catch (err) {
      setSessionMemoryError(err instanceof Error ? err.message : 'Không thể lưu ngữ cảnh phiên chat.');
    } finally {
      setSessionMemorySaving(false);
    }
  }, [branchId, conversationId, sessionMemoryDraft, sessionMemorySaving, sessionMemoryVersion]);

  const onClearSessionMemory = useCallback(() => {
    Alert.alert('Xóa ngữ cảnh phiên chat?', 'Lịch sử tin nhắn và ghi nhớ cá nhân vẫn được giữ.', [
      { text: 'Hủy', style: 'cancel' },
      { text: 'Xóa', style: 'destructive', onPress: () => { void (async () => {
        setSessionMemorySaving(true);
        setSessionMemoryError(null);
        setSessionMemoryNotice('');
        try {
          const updated = await clearAssistantSessionMemory(conversationId, branchId);
          setSessionMemory(updated.summary);
          setSessionMemoryDraft(updated.summary);
          setSessionMemoryVersion(updated.version);
          setSessionMemoryNotice('Đã xóa ngữ cảnh tóm tắt của phiên chat.');
        } catch (err) {
          setSessionMemoryError(err instanceof Error ? err.message : 'Không thể xóa ngữ cảnh phiên chat.');
        } finally {
          setSessionMemorySaving(false);
        }
      })(); } },
    ]);
  }, [branchId, conversationId]);

  const onAdd = useCallback(async () => {
    if (!draft.trim() || saving) return;
    setSaving(true);
    try {
      const item = await createAssistantMemory(draft.trim());
      setMemories((prev) => [item, ...prev]);
      setDraft('');
    } catch (err) {
      Alert.alert('Lỗi', err instanceof Error ? err.message : 'Không thể lưu ghi nhớ.');
    } finally {
      setSaving(false);
    }
  }, [draft, saving]);

  const onDelete = useCallback(async (id: string) => {
    Alert.alert('Xóa ghi nhớ?', 'Thông tin này sẽ không còn được dùng làm ngữ cảnh cho trợ lý.', [
      { text: 'Hủy', style: 'cancel' },
      { text: 'Xóa', style: 'destructive', onPress: () => { void deleteMemory(id); } },
    ]);
  }, []);

  const deleteMemory = useCallback(async (id: string) => {
    try {
      await deleteAssistantMemory(id);
      setMemories((prev) => prev.filter((m) => m.id !== id));
    } catch (err) {
      Alert.alert('Lỗi', err instanceof Error ? err.message : 'Không thể xóa ghi nhớ.');
    }
  }, []);

  const onSaveEdit = useCallback(async (id: string) => {
    if (!editingContent.trim()) return;
    setSaving(true);
    try {
      const updated = await updateAssistantMemory(id, editingContent.trim());
      setMemories((prev) => prev.map((item) => item.id === id ? updated : item));
      setEditingId(null);
    } catch (err) {
      Alert.alert('Lỗi', err instanceof Error ? err.message : 'Không thể sửa ghi nhớ.');
    } finally {
      setSaving(false);
    }
  }, [editingContent]);

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <Text style={styles.sectionTitle}>Bộ nhớ dài hạn của Trợ lý</Text>
      <Text style={styles.mutedText}>
        Lưu các thông tin ngữ cảnh để Trợ lý ERP luôn ghi nhớ trong mọi hội thoại.
      </Text>
      <Text style={styles.memoryLimit}>Tối đa 50 mục · dùng 10 ghi nhớ gần nhất khi trả lời</Text>
      {memories.length >= 50 ? <Text style={styles.memoryLimit}>Đã đạt giới hạn. Xóa một ghi nhớ để thêm mục mới.</Text> : null}

      <Card style={styles.addBox}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          maxLength={300}
          placeholder="VD: Luôn trình bày báo cáo theo đơn vị triệu đồng..."
          placeholderTextColor={colors.muted}
          multiline
          style={styles.input}
        />
        <Pressable
          disabled={saving || !draft.trim() || memories.length >= 50}
          onPress={() => void onAdd()}
          style={[styles.primaryBtn, (saving || !draft.trim() || memories.length >= 50) && styles.disabled]}
        >
          <View style={styles.iconButtonContent}>
            {!saving ? <Plus size={14} color={colors.white} /> : null}
            <Text style={styles.primaryBtnText}>{saving ? 'Đang lưu...' : 'Thêm ghi nhớ'}</Text>
          </View>
        </Pressable>
      </Card>

      {memories.length > 0 ? <View style={styles.memorySearchBox}><Search size={15} color={colors.muted} /><TextInput value={search} onChangeText={setSearch} placeholder="Tìm trong ghi nhớ" placeholderTextColor={colors.muted} style={styles.memorySearchInput} /></View> : null}

      {loading ? (
        <Card style={styles.stateCard}>
          <ActivityIndicator size="small" color={colors.primary} />
        </Card>
      ) : error ? (
        <Card style={styles.stateCard}>
          <PopupError error={error} />
          <Pressable onPress={() => void load()} style={styles.primaryBtn}>
            <Text style={styles.primaryBtnText}>Thử lại</Text>
          </Pressable>
        </Card>
      ) : !memories.length ? (
        <Card style={styles.stateCard}>
          <Text style={styles.mutedText}>Chưa có ghi nhớ nào được lưu.</Text>
        </Card>
      ) : (
        <View style={styles.list}>
          {visibleMemories.map((item) => (
            <Card key={item.id} style={styles.memCard}>
              {editingId === item.id ? (
                <TextInput value={editingContent} onChangeText={setEditingContent} multiline style={[styles.input, styles.memoryEdit]} />
              ) : <Text style={styles.memText}>{item.content}</Text>}
              <View style={styles.memFooter}>
                <Text style={styles.badge}>
                  {item.source === 'automatic' ? 'Tự động' : 'Thủ công'}
                </Text>
                <View style={styles.memoryActions}>
                  {editingId === item.id ? (
                    <>
                      <Pressable disabled={saving} onPress={() => void onSaveEdit(item.id)} hitSlop={8}><Text style={styles.editText}>{saving ? 'Đang lưu…' : 'Lưu'}</Text></Pressable>
                      <Pressable onPress={() => setEditingId(null)} hitSlop={8}><Text style={styles.mutedText}>Hủy</Text></Pressable>
                    </>
                  ) : (
                    <Pressable onPress={() => { setEditingId(item.id); setEditingContent(item.content); }} hitSlop={8}><Text style={styles.editText}>Sửa</Text></Pressable>
                  )}
                  <Pressable onPress={() => onDelete(item.id)} hitSlop={8}><Text style={styles.delText}>Xóa</Text></Pressable>
                </View>
              </View>
            </Card>
          ))}
          {!visibleMemories.length ? <Card style={styles.stateCard}><Text style={styles.mutedText}>Không tìm thấy ghi nhớ phù hợp.</Text><Pressable onPress={() => setSearch('')} style={styles.secondaryBtn}><Text style={styles.secondaryBtnText}>Xóa tìm kiếm</Text></Pressable></Card> : null}
        </View>
      )}
      <Card style={styles.sessionMemoryCard}>
        <View style={styles.sessionMemoryHeader}>
          <View style={styles.sessionMemoryCopy}><Text style={styles.cardTitle}>Ngữ cảnh phiên chat</Text><Text style={styles.mutedText}>Tóm tắt riêng cho cuộc trò chuyện hiện tại.</Text></View>
          {sessionMemoryLoading ? <ActivityIndicator size="small" color={colors.primary} /> : null}
        </View>
        <TextInput value={sessionMemoryDraft} onChangeText={setSessionMemoryDraft} maxLength={2000} multiline editable={!sessionMemoryLoading && !sessionMemorySaving} placeholder="Tóm tắt sẽ xuất hiện khi cuộc trò chuyện đủ dài." placeholderTextColor={colors.muted} style={[styles.input, styles.sessionMemoryInput, (sessionMemoryLoading || sessionMemorySaving) && styles.disabled]} />
        <Text style={styles.mutedText}>{sessionMemoryDraft.length}/2000 ký tự · Không nhập thông tin nhạy cảm.</Text>
        {sessionMemoryError ? <PopupError error={sessionMemoryError} /> : null}
        {sessionMemoryNotice ? <Text style={styles.successText}>{sessionMemoryNotice}</Text> : null}
        <View style={styles.sessionMemoryActions}>
          <Pressable disabled={sessionMemoryLoading || sessionMemorySaving || sessionMemoryVersion === null || sessionMemoryDraft === sessionMemory} onPress={() => void onSaveSessionMemory()} style={[styles.primaryBtn, (sessionMemoryLoading || sessionMemorySaving || sessionMemoryVersion === null || sessionMemoryDraft === sessionMemory) && styles.disabled]}><Text style={styles.primaryBtnText}>{sessionMemorySaving ? 'Đang lưu…' : 'Lưu ngữ cảnh'}</Text></Pressable>
          <Pressable disabled={sessionMemoryLoading || sessionMemorySaving || !sessionMemory} onPress={onClearSessionMemory} style={[styles.secondaryBtn, (sessionMemoryLoading || sessionMemorySaving || !sessionMemory) && styles.disabled]}><Text style={styles.secondaryBtnText}>Xóa ngữ cảnh</Text></Pressable>
        </View>
      </Card>
    </ScrollView>
  );
}

// --- 2. Workflows Panel ---
export function WorkflowsPanel() {
  const [workflows, setWorkflows] = useState<AssistantWorkflow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [instructionsDraft, setInstructionsDraft] = useState('');
  const [interpretation, setInterpretation] = useState('');
  const [workflowSearch, setWorkflowSearch] = useState('');
  const [workflowModule, setWorkflowModule] = useState('Tất cả');

  const workflowModules = useMemo(() => ['Tất cả', ...Array.from(new Set(workflows.map((workflow) => workflow.module).filter(Boolean)))], [workflows]);
  const visibleWorkflows = useMemo(() => {
    const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLocaleLowerCase('vi');
    const query = normalize(workflowSearch.trim());
    return workflows.filter((workflow) =>
      (workflowModule === 'Tất cả' || workflow.module === workflowModule)
      && (!query || normalize(`${workflow.title} ${workflow.description} ${workflow.module}`).includes(query)),
    );
  }, [workflowModule, workflowSearch, workflows]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setWorkflows(await listAssistantWorkflows());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được quy trình trợ lý.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const onUpdate = useCallback(async (wf: AssistantWorkflow, patch: Partial<AssistantWorkflow>) => {
    setBusyId(wf.actionId);
    try {
      const updated = await saveAssistantWorkflow({ ...wf, ...patch });
      setWorkflows((prev) => prev.map((w) => (w.actionId === updated.actionId ? updated : w)));
    } catch (err) {
      Alert.alert('Lỗi', err instanceof Error ? err.message : 'Không thể cập nhật quy trình.');
    } finally {
      setBusyId(null);
    }
  }, []);

  const onInterpret = useCallback(async (wf: AssistantWorkflow) => {
    if (!interpretation.trim()) return;
    setBusyId(wf.actionId);
    try {
      const updated = await interpretAssistantWorkflow(wf.actionId, wf.version, interpretation.trim());
      setWorkflows((prev) => prev.map((item) => item.actionId === updated.actionId ? updated : item));
      setInterpretation('');
      setEditingId(null);
    } catch (err) {
      Alert.alert('Lỗi', err instanceof Error ? err.message : 'Không thể áp dụng yêu cầu cho quy trình.');
    } finally {
      setBusyId(null);
    }
  }, [interpretation]);

  const onReset = useCallback((wf: AssistantWorkflow) => {
    Alert.alert('Khôi phục quy trình?', `Khôi phục cấu hình mặc định cho “${wf.title}”.`, [
      { text: 'Hủy', style: 'cancel' },
      { text: 'Khôi phục', onPress: () => { void (async () => {
        setBusyId(wf.actionId);
        try {
          const updated = await resetAssistantWorkflow(wf.actionId, wf.version);
          setWorkflows((prev) => prev.map((item) => item.actionId === updated.actionId ? updated : item));
        } catch (err) {
          Alert.alert('Lỗi', err instanceof Error ? err.message : 'Không thể khôi phục quy trình.');
        } finally {
          setBusyId(null);
        }
      })(); } },
    ]);
  }, []);

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <Text style={styles.sectionTitle}>Quy trình nghiệp vụ ERP</Text>
      <Text style={styles.mutedText}>
        Kiểm soát các nghiệp vụ Trợ lý được phép thực hiện và yêu cầu xác nhận trước khi chạy.
      </Text>

      {!loading && !error && workflows.length > 0 ? <View style={styles.workflowFilters}>
        <View style={styles.workflowSearchBox}><Search size={15} color={colors.muted} /><TextInput value={workflowSearch} onChangeText={setWorkflowSearch} editable={!editingId} placeholder="Tìm theo tên, mô tả hoặc phân hệ" placeholderTextColor={colors.muted} style={styles.workflowSearchInput} /></View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.workflowModuleRow}>
          {workflowModules.map((module) => <Pressable key={module} disabled={Boolean(editingId)} onPress={() => setWorkflowModule(module)} style={[styles.workflowModuleChip, workflowModule === module && styles.workflowModuleChipActive, editingId && styles.disabled]}><Text style={[styles.workflowModuleText, workflowModule === module && styles.workflowModuleTextActive]}>{module}</Text></Pressable>)}
        </ScrollView>
        <Text style={styles.workflowCount}>{visibleWorkflows.length} / {workflows.length} quy trình</Text>
      </View> : null}

      {loading ? (
        <Card style={styles.stateCard}>
          <ActivityIndicator size="small" color={colors.primary} />
        </Card>
      ) : error ? (
        <Card style={styles.stateCard}>
          <PopupError error={error} />
          <Pressable onPress={() => void load()} style={styles.primaryBtn}>
            <Text style={styles.primaryBtnText}>Thử lại</Text>
          </Pressable>
        </Card>
      ) : !workflows.length ? (
        <Card style={styles.stateCard}>
          <Text style={styles.mutedText}>Chưa có quy trình khả dụng cho tài khoản này.</Text>
        </Card>
      ) : (
        <View style={[styles.list, { marginTop: 12 }]}>
          {visibleWorkflows.map((wf) => (
            <Card key={wf.actionId} style={styles.wfCard}>
              <View style={styles.wfTop}>
                <View style={styles.wfCopy}>
                  <Text style={styles.badge}>{wf.module}</Text>
                  <Text style={styles.cardTitle}>{wf.title}</Text>
                  <Text numberOfLines={2} style={styles.mutedText}>
                    {wf.description}
                  </Text>
                </View>
                <AppSwitch
                  disabled={busyId === wf.actionId}
                  value={wf.enabled}
                  onValueChange={(enabled) => void onUpdate(wf, { enabled })}
                />
              </View>
              <View style={styles.wfRow}>
                <Text style={styles.wfSubLabel}>Yêu cầu xác nhận trước khi thực hiện</Text>
                <AppSwitch
                  disabled={busyId === wf.actionId || wf.confirmationLocked}
                  value={wf.requireConfirmation}
                  onValueChange={(requireConfirmation) =>
                    void onUpdate(wf, { requireConfirmation })
                  }
                />
              </View>
              <View style={styles.workflowActions}>
                <Pressable
                  onPress={() => {
                    const next = editingId === wf.actionId ? null : wf.actionId;
                    setEditingId(next);
                    setInstructionsDraft(next ? wf.instructions : '');
                    setInterpretation('');
                  }}
                  hitSlop={6}
                ><Text style={styles.editText}>{editingId === wf.actionId ? 'Đóng chỉnh sửa' : 'Chỉnh sửa'}</Text></Pressable>
                <Pressable disabled={busyId === wf.actionId} onPress={() => onReset(wf)} hitSlop={6}>
                  <Text style={styles.mutedText}>Mặc định</Text>
                </Pressable>
              </View>
              {editingId === wf.actionId ? (
                <View style={styles.workflowEditor}>
                  <Text style={styles.fieldLabel}>Chỉ dẫn cho quy trình</Text>
                  <TextInput value={instructionsDraft} onChangeText={setInstructionsDraft} multiline style={[styles.input, styles.workflowInput]} placeholder="Nhập yêu cầu và quy tắc xử lý" placeholderTextColor={colors.muted} />
                  <Text style={styles.fieldLabel}>Thông tin quy trình cần thu thập</Text>
                  {wf.fields.map((field) => (
                    <View key={field.key} style={styles.wfRow}>
                      <Text style={styles.wfSubLabel}>{field.label}</Text>
                      <AppSwitch
                        value={Boolean(field.required)}
                        disabled={busyId === wf.actionId}
                        onValueChange={(required) => void onUpdate(wf, { fields: wf.fields.map((item) => item.key === field.key ? { ...item, required } : item) })}
                      />
                    </View>
                  ))}
                  <Pressable disabled={busyId === wf.actionId} onPress={() => void onUpdate(wf, { instructions: instructionsDraft })} style={[styles.primaryBtn, busyId === wf.actionId && styles.disabled]}>
                    <Text style={styles.primaryBtnText}>{busyId === wf.actionId ? 'Đang lưu…' : 'Lưu chỉ dẫn'}</Text>
                  </Pressable>
                  <Text style={styles.fieldLabel}>Hoặc mô tả thay đổi để AI thiết lập</Text>
                  <TextInput value={interpretation} onChangeText={setInterpretation} multiline style={[styles.input, styles.workflowInput]} placeholder="Ví dụ: Bắt buộc nhập mã dự án và luôn yêu cầu xác nhận" placeholderTextColor={colors.muted} />
                  <Pressable disabled={busyId === wf.actionId || !interpretation.trim()} onPress={() => void onInterpret(wf)} style={[styles.secondaryBtn, (busyId === wf.actionId || !interpretation.trim()) && styles.disabled]}>
                    <Text style={styles.secondaryBtnText}>{busyId === wf.actionId ? 'Đang xử lý…' : 'Áp dụng bằng AI'}</Text>
                  </Pressable>
                </View>
              ) : null}
            </Card>
          ))}
          {!visibleWorkflows.length ? <Card style={styles.stateCard}><Text style={styles.mutedText}>Không tìm thấy quy trình phù hợp với bộ lọc.</Text><Pressable onPress={() => { setWorkflowModule('Tất cả'); setWorkflowSearch(''); }} style={styles.secondaryBtn}><Text style={styles.secondaryBtnText}>Xóa bộ lọc</Text></Pressable></Card> : null}
        </View>
      )}
    </ScrollView>
  );
}

// --- 3. Studio Panel ---
function resolveStudioImageUrl(value: string) {
  if (/^(https?:|data:|file:)/i.test(value)) return value;
  const configured = process.env.EXPO_PUBLIC_API_URL?.replace(/\/+$/, '') || '';
  const origin = configured.replace(/\/api\/v1$/i, '');
  return `${origin}${value.startsWith('/') ? value : `/${value}`}`;
}

const studioHeroes: Partial<Record<StudioTool['id'], number>> = {
  image: require('../../../../assets/images/ai-studio/hero-image.jpg'),
  editImage: require('../../../../assets/images/ai-studio/hero-editImage.jpg'),
  infographic: require('../../../../assets/images/ai-studio/hero-infographic.jpg'),
  video: require('../../../../assets/images/ai-studio/hero-video.jpg'),
};

type StudioPage = { tool: StudioTool['id'] | 'history'; sample?: StudioSample };

function StudioUserAvatar({ initial }: { initial: string }) {
  const { user } = useAuth();
  return (
    <View style={styles.studioAvatar}>
      <AssistantUserAvatar photoURL={user?.photoURL} initial={initial} imageStyle={styles.studioAvatarImage} textStyle={styles.studioAvatarText} />
    </View>
  );
}

export function StudioPanel({
  initialTool = null,
  onClearInitialTool,
  onSubpageChange,
  onConversationHistory,
  conversationHistory,
  userInitial = 'U',
}: {
  initialTool?: StudioTool['id'] | 'history' | null;
  onClearInitialTool?: () => void;
  onSubpageChange?: (isOpen: boolean) => void;
  onConversationHistory?: (mode: 'qa' | 'work', query?: string) => void;
  conversationHistory?: Omit<ConversationHistoryListProps, 'mode'>;
  userInitial?: string;
} = {}) {
  const [page, setPage] = useState<StudioPage | null>(initialTool ? { tool: initialTool } : null);

  useEffect(() => {
    if (initialTool) {
      setPage({ tool: initialTool });
      onClearInitialTool?.();
    }
  }, [initialTool, onClearInitialTool]);

  useEffect(() => {
    onSubpageChange?.(Boolean(page));
    return () => onSubpageChange?.(false);
  }, [onSubpageChange, page]);

  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1, display: page ? 'none' : 'flex' }}>
        <StudioHome
          open={(tool, sample) => setPage({ tool, sample })}
          history={() => setPage({ tool: 'history' })}
        />
      </View>
      {page && (
        <StudioWorkspace
          page={page}
          userInitial={userInitial}
          onBack={() => setPage(null)}
          onConversationHistory={onConversationHistory}
          conversationHistory={conversationHistory}
        />
      )}
    </View>
  );
}

const INFOGRAPHIC_LAYOUT_GROUPS = [
  {
    group: 'Dòng thời gian',
    items: [
      { id: 'Timeline', label: 'Timeline' },
      { id: 'Gantt', label: 'Gantt' },
      { id: 'Vòng tròn', label: 'Vòng tròn' },
      { id: 'Trình tự', label: 'Trình tự' },
    ],
  },
  {
    group: 'So sánh',
    items: [
      { id: 'So sánh', label: 'So sánh' },
      { id: 'Xếp hạng', label: 'Xếp hạng' },
      { id: 'Ma trận', label: 'Ma trận' },
      { id: 'Venn', label: 'Venn' },
    ],
  },
  {
    group: 'Quy trình',
    items: [
      { id: 'Quy trình', label: 'Quy trình' },
      { id: 'Phễu', label: 'Phễu' },
      { id: 'Chu trình', label: 'Chu trình' },
      { id: 'Phân cấp', label: 'Phân cấp' },
    ],
  },
] as const;

function InfographicLayoutThumb({ id }: { id: string }) {
  switch (id) {
    case 'Timeline':
      return (
        <Svg width={44} height={32} viewBox="0 0 44 32" fill="none">
          <Rect x="4" y="6" width="14" height="3" rx="1.5" fill="#93C5FD" />
          <Path d="M6 18H38" stroke="#60A5FA" strokeWidth="1.8" strokeLinecap="round" />
          <Circle cx="10" cy="18" r="2.8" fill="#2563EB" />
          <Circle cx="18" cy="18" r="2.8" fill="#3B82F6" />
          <Circle cx="26" cy="18" r="2.8" fill="#60A5FA" />
          <Circle cx="34" cy="18" r="2.8" fill="#93C5FD" />
        </Svg>
      );
    case 'Gantt':
      return (
        <Svg width={44} height={32} viewBox="0 0 44 32" fill="none">
          <Rect x="6" y="7" width="16" height="4" rx="2" fill="#FCA5A5" />
          <Rect x="14" y="14" width="18" height="4" rx="2" fill="#FDBA74" />
          <Rect x="20" y="21" width="18" height="4" rx="2" fill="#FCD34D" />
        </Svg>
      );
    case 'Vòng tròn':
      return (
        <Svg width={44} height={32} viewBox="0 0 44 32" fill="none">
          <Circle cx="22" cy="16" r="10" stroke="#A78BFA" strokeWidth="4.5" strokeDasharray="16 5" />
        </Svg>
      );
    case 'Trình tự':
      return (
        <Svg width={44} height={32} viewBox="0 0 44 32" fill="none">
          <Rect x="4" y="11" width="8" height="10" rx="2" fill="#5EEAD4" />
          <Rect x="14" y="11" width="8" height="10" rx="2" fill="#2DD4BF" />
          <Rect x="24" y="11" width="8" height="10" rx="2" fill="#14B8A6" />
          <Rect x="34" y="11" width="6" height="10" rx="2" fill="#0D9488" />
        </Svg>
      );
    case 'So sánh':
      return (
        <Svg width={44} height={32} viewBox="0 0 44 32" fill="none">
          <Rect x="8" y="7" width="12" height="3.5" rx="1.75" fill="#FCA5A5" />
          <Rect x="8" y="14" width="22" height="3.5" rx="1.75" fill="#F87171" />
          <Rect x="8" y="21" width="28" height="3.5" rx="1.75" fill="#EF4444" />
        </Svg>
      );
    case 'Xếp hạng':
      return (
        <Svg width={44} height={32} viewBox="0 0 44 32" fill="none">
          <Rect x="6" y="7" width="30" height="3.5" rx="1.75" fill="#FDE68A" />
          <Rect x="6" y="14" width="22" height="3.5" rx="1.75" fill="#FCD34D" />
          <Rect x="6" y="21" width="14" height="3.5" rx="1.75" fill="#FBBF24" />
        </Svg>
      );
    case 'Ma trận':
      return (
        <Svg width={44} height={32} viewBox="0 0 44 32" fill="none">
          <Rect x="7" y="7" width="8" height="7" rx="1.5" fill="#99F6E4" />
          <Rect x="18" y="7" width="8" height="7" rx="1.5" fill="#5EEAD4" />
          <Rect x="29" y="7" width="8" height="7" rx="1.5" fill="#99F6E4" />
          <Rect x="7" y="17" width="8" height="7" rx="1.5" fill="#5EEAD4" />
          <Rect x="18" y="17" width="8" height="7" rx="1.5" fill="#2DD4BF" />
          <Rect x="29" y="17" width="8" height="7" rx="1.5" fill="#5EEAD4" />
        </Svg>
      );
    case 'Venn':
      return (
        <Svg width={44} height={32} viewBox="0 0 44 32" fill="none">
          <Circle cx="17" cy="16" r="9.5" fill="#C4B5FD" fillOpacity={0.7} />
          <Circle cx="27" cy="16" r="9.5" fill="#8B5CF6" fillOpacity={0.55} />
        </Svg>
      );
    case 'Phễu':
      return (
        <Svg width={44} height={32} viewBox="0 0 44 32" fill="none">
          <Rect x="6" y="6" width="32" height="4.5" rx="2" fill="#93C5FD" />
          <Rect x="11" y="13" width="22" height="4.5" rx="2" fill="#60A5FA" />
          <Rect x="16" y="20" width="12" height="4.5" rx="2" fill="#2563EB" />
        </Svg>
      );
    case 'Chu trình':
      return (
        <Svg width={44} height={32} viewBox="0 0 44 32" fill="none">
          <Circle cx="22" cy="16" r="9.5" stroke="#34D399" strokeWidth="2.5" strokeDasharray="10 5" />
          <Circle cx="22" cy="6.5" r="2.3" fill="#059669" />
          <Circle cx="31.5" cy="16" r="2.3" fill="#10B981" />
          <Circle cx="12.5" cy="16" r="2.3" fill="#10B981" />
        </Svg>
      );
    case 'Phân cấp':
      return (
        <Svg width={44} height={32} viewBox="0 0 44 32" fill="none">
          <Rect x="17" y="5" width="10" height="6" rx="2" fill="#60A5FA" />
          <Path d="M22 11V16M11 16H33M11 16V20M22 16V20M33 16V20" stroke="#94A3B8" strokeWidth="1.5" />
          <Rect x="7" y="20" width="8" height="6" rx="1.5" fill="#93C5FD" />
          <Rect x="18" y="20" width="8" height="6" rx="1.5" fill="#93C5FD" />
          <Rect x="29" y="20" width="8" height="6" rx="1.5" fill="#93C5FD" />
        </Svg>
      );
    case 'Quy trình':
      return (
        <Svg width={44} height={32} viewBox="0 0 44 32" fill="none">
          <Rect x="4" y="12" width="9" height="8" rx="2" fill="#93C5FD" />
          <Path d="M13.5 16H17" stroke="#64748B" strokeWidth="1.5" />
          <Rect x="17.5" y="12" width="9" height="8" rx="2" fill="#60A5FA" />
          <Path d="M27 16H30.5" stroke="#64748B" strokeWidth="1.5" />
          <Rect x="31" y="12" width="9" height="8" rx="2" fill="#2563EB" />
        </Svg>
      );
    default:
      return (
        <Svg width={44} height={32} viewBox="0 0 44 32" fill="none">
          <Rect x="6" y="7" width="14" height="18" rx="3" fill="#BFDBFE" />
          <Rect x="23" y="7" width="15" height="8" rx="2.5" fill="#FDE68A" />
          <Rect x="23" y="17" width="15" height="8" rx="2.5" fill="#A7F3D0" />
        </Svg>
      );
  }
}

type StudioTurnItem = {
  id: string;
  prompt: string;
  status: 'generating' | 'done' | 'stopped' | 'error';
  imageUrl?: string;
  resultText?: string;
  createdAt?: string;
};

function studioTurnsFile(tool: string): string {
  return `igen-studio-turns-${tool}.json`;
}

function loadStudioTurns(tool: string): StudioTurnItem[] {
  try {
    const fileName = studioTurnsFile(tool);
    let raw: string | null = null;
    if (Platform.OS === 'web') {
      raw = localStorage.getItem(fileName);
    } else {
      const file = new ExpoFile(Paths.document, fileName);
      if (!file.exists) return [];
      raw = file.textSync();
    }
    const parsed = raw ? (JSON.parse(raw) as StudioTurnItem[]) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item) =>
      item.status === 'generating' ? { ...item, status: 'stopped' } : item,
    );
  } catch {
    return [];
  }
}

function saveStudioTurns(tool: string, turns: StudioTurnItem[]): void {
  try {
    const fileName = studioTurnsFile(tool);
    const trimmed = turns.slice(-30);
    const payload = JSON.stringify(trimmed);
    if (Platform.OS === 'web') {
      localStorage.setItem(fileName, payload);
      return;
    }
    const file = new ExpoFile(Paths.document, fileName);
    if (!file.exists) file.create();
    file.writeSync(payload);
  } catch {
    // Ignore local turn history write failures
  }
}

function StudioGeneratingSquare() {
  const pulse = useRef(new Animated.Value(0.62)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 850, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.62, duration: 850, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  return (
    <Animated.View style={[styles.studioGenSquare, { opacity: pulse }]}>
      <Svg width="100%" height="100%" viewBox="0 0 220 220" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="studioShimmerGrad" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0%" stopColor="#FCD8B6" />
            <Stop offset="50%" stopColor="#F8C8C4" />
            <Stop offset="100%" stopColor="#E6D5F7" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="220" height="220" fill="url(#studioShimmerGrad)" />
      </Svg>
    </Animated.View>
  );
}

function StudioTurnFeed({
  turns,
  brandLabel,
  showGoogleLogo = false,
  onSaveUrl,
}: {
  turns: StudioTurnItem[];
  brandLabel: string;
  showGoogleLogo?: boolean;
  onSaveUrl: (url: string) => void;
}) {
  return (
    <View style={styles.studioTurnFeed}>
      {turns.map((turn) => (
        <View key={turn.id} style={styles.studioTurnBlock}>
          <View style={styles.studioUserBubble}>
            <Text style={styles.studioUserBubbleText}>{turn.prompt}</Text>
          </View>
          <View style={styles.studioAiRow}>
            <View style={styles.studioAiBrandRow}>
              {showGoogleLogo ? <GoogleGLogo size={17} /> : null}
              <Text style={styles.studioAiBrandText}>{brandLabel}</Text>
            </View>
            {turn.status === 'generating' ? (
              <StudioGeneratingSquare />
            ) : turn.status === 'done' && turn.imageUrl ? (
              <View style={styles.studioResultCardSquare}>
                <Image
                  source={{ uri: turn.imageUrl }}
                  style={styles.studioResultCardImg}
                  resizeMode="cover"
                />
                <View style={styles.studioResultOverlayBtns}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Tải ảnh"
                    onPress={() => onSaveUrl(turn.imageUrl!)}
                    style={({ pressed }) => [styles.studioOverlayActionBtn, pressed && { opacity: 0.75 }]}
                  >
                    <Download size={17} strokeWidth={1.9} color={colors.ink} />
                  </Pressable>
                </View>
              </View>
            ) : turn.status === 'done' && turn.resultText ? (
              <View style={styles.studioResultBanner}>
                <Text style={styles.studioResultBannerText}>{turn.resultText}</Text>
              </View>
            ) : turn.status === 'stopped' ? (
              <Text style={styles.studioStoppedText}>Đã dừng tạo.</Text>
            ) : (
              <Text style={styles.studioErrorInlineText}>{turn.resultText || 'Không thể tạo nội dung.'}</Text>
            )}
          </View>
        </View>
      ))}
    </View>
  );
}

type GeneratedSpeechItem = {
  id: string;
  uri: string;
  fileName: string;
  voiceName: string;
  previewText: string;
  createdAt: string;
  blob?: Blob;
};

const SPEECH_HISTORY_FILE = 'igen-studio-speech-history.json';

function loadSpeechHistory(): GeneratedSpeechItem[] {
  try {
    if (Platform.OS === 'web') {
      const raw = localStorage.getItem(SPEECH_HISTORY_FILE);
      return raw ? (JSON.parse(raw) as GeneratedSpeechItem[]) : [];
    }
    const file = new ExpoFile(Paths.document, SPEECH_HISTORY_FILE);
    if (!file.exists) return [];
    const raw = file.textSync();
    const parsed = raw ? (JSON.parse(raw) as GeneratedSpeechItem[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveSpeechHistory(items: GeneratedSpeechItem[]): void {
  try {
    const serializable = items.slice(0, 50).map(({ id, uri, fileName, voiceName, previewText, createdAt }) => ({
      id,
      uri,
      fileName,
      voiceName,
      previewText,
      createdAt,
    }));
    const payload = JSON.stringify(serializable);
    if (Platform.OS === 'web') {
      localStorage.setItem(SPEECH_HISTORY_FILE, payload);
      return;
    }
    const file = new ExpoFile(Paths.document, SPEECH_HISTORY_FILE);
    if (!file.exists) file.create();
    file.writeSync(payload);
  } catch {
    // Ignore local history write failures
  }
}

const SPEECH_DOWNLOAD_DIR_KEY = 'studio.speech.downloadDirUri';

async function readSpeechBase64(item: GeneratedSpeechItem): Promise<string> {
  if (item.uri) {
    try {
      return await LegacyFS.readAsStringAsync(item.uri, {
        encoding: LegacyFS.EncodingType.Base64,
      });
    } catch {
      // Fallback to blob below.
    }
  }
  if (item.blob) {
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Không đọc được dữ liệu âm thanh.'));
      reader.onloadend = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const comma = result.indexOf(',');
        resolve(comma >= 0 ? result.slice(comma + 1) : result);
      };
      reader.readAsDataURL(item.blob!);
    });
  }
  throw new Error('Không tìm thấy dữ liệu tệp âm thanh để tải về.');
}

async function saveBase64ToAndroidDir(
  dirUri: string,
  fileName: string,
  base64: string,
  mimeType = 'audio/mpeg',
): Promise<void> {
  const safeName = fileName.replace(/\.[a-z0-9]+$/i, '');
  const destUri = await LegacyFS.StorageAccessFramework.createFileAsync(
    dirUri,
    safeName,
    mimeType,
  );
  await LegacyFS.writeAsStringAsync(destUri, base64, {
    encoding: LegacyFS.EncodingType.Base64,
  });
}

async function shareSpeechItem(item: GeneratedSpeechItem): Promise<void> {
  if (Platform.OS === 'web') {
    if (item.blob) {
      await saveAndShareExport(item.blob, item.fileName, 'audio/mpeg');
      return;
    }
    if (item.uri) {
      const res = await fetch(item.uri);
      await saveAndShareExport(await res.blob(), item.fileName, 'audio/mpeg');
      return;
    }
    throw new Error('Không tìm thấy tệp âm thanh để tải về.');
  }

  if (Platform.OS === 'android') {
    const base64 = await readSpeechBase64(item);
    const savedDirUri = await SecureStore.getItemAsync(SPEECH_DOWNLOAD_DIR_KEY).catch(() => null);
    if (savedDirUri) {
      try {
        await saveBase64ToAndroidDir(savedDirUri, item.fileName, base64);
        Alert.alert('Đã tải về', `Đã lưu tệp "${item.fileName}" vào máy.`);
        return;
      } catch {
        // Folder permission expired or removed; request directory permission below.
      }
    }
    const perm = await withAppLockSuspended(() =>
      LegacyFS.StorageAccessFramework.requestDirectoryPermissionsAsync(),
    );
    if (!perm.granted || !perm.directoryUri) {
      return;
    }
    await SecureStore.setItemAsync(SPEECH_DOWNLOAD_DIR_KEY, perm.directoryUri).catch(() => {});
    await saveBase64ToAndroidDir(perm.directoryUri, item.fileName, base64);
    Alert.alert('Đã tải về', `Đã lưu tệp "${item.fileName}" vào thư mục đã chọn.`);
    return;
  }

  if (item.uri && (await Sharing.isAvailableAsync())) {
    await withAppLockSuspended(() =>
      Sharing.shareAsync(item.uri, { mimeType: 'audio/mpeg', dialogTitle: item.fileName }),
    );
    return;
  }
  if (item.blob) {
    await saveAndShareExport(item.blob, item.fileName, 'audio/mpeg');
    return;
  }
  throw new Error('Không tìm thấy tệp âm thanh để tải về.');
}

function formatAudioSeconds(sec?: number): string {
  if (!sec || !Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

async function saveSpeechBlobLocally(blob: Blob, fileName: string): Promise<string> {
  if (Platform.OS === 'web') {
    return URL.createObjectURL(blob);
  }
  const file = new ExpoFile(Paths.document, `${Date.now()}-${fileName}`);
  file.create({ overwrite: true });
  if (typeof blob.arrayBuffer === 'function') {
    await file.write(new Uint8Array(await blob.arrayBuffer()));
  } else {
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Không đọc được dữ liệu âm thanh.'));
      reader.onloadend = () => {
        const res = typeof reader.result === 'string' ? reader.result : '';
        const idx = res.indexOf(',');
        resolve(idx >= 0 ? res.slice(idx + 1) : res);
      };
      reader.readAsDataURL(blob);
    });
    await file.write(base64, { encoding: 'base64' });
  }
  return file.uri;
}

function SpeechAudioItem({
  item,
  onShare,
  flat = false,
}: {
  item: GeneratedSpeechItem;
  onShare: (item: GeneratedSpeechItem) => void;
  flat?: boolean;
}) {
  const player = useAudioPlayer(item.uri);
  const status = useAudioPlayerStatus(player);
  const playing = Boolean(status?.playing);
  const current = status?.currentTime ?? 0;
  const duration = status?.duration ?? 0;
  const progress = duration > 0 ? Math.min(1, Math.max(0, current / duration)) : 0;

  const togglePlay = async () => {
    try {
      await setAudioModeAsync({ playsInSilentMode: true });
      if (playing) {
        player.pause();
      } else {
        if (status?.didJustFinish || (duration > 0 && current >= duration - 0.1)) {
          await player.seekTo(0);
        }
        player.play();
      }
    } catch (err) {
      Alert.alert('Không phát được âm thanh', err instanceof Error ? err.message : 'Vui lòng thử lại.');
    }
  };

  return (
    <View style={[styles.speechFileCard, flat && { backgroundColor: colors.white, borderRadius: 0, borderWidth: 0, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border, paddingHorizontal: 0, paddingVertical: 16 }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={playing ? 'Tạm dừng' : 'Nghe thử'}
        onPress={() => void togglePlay()}
        style={({ pressed }) => [styles.speechPlayBtn, pressed && { opacity: 0.75 }]}
      >
        {playing ? (
          <Pause size={16} color={colors.white} fill={colors.white} />
        ) : (
          <Play size={16} color={colors.white} fill={colors.white} style={{ marginLeft: 2 }} />
        )}
      </Pressable>
      <View style={styles.speechFileCopy}>
        <Text numberOfLines={1} style={styles.speechFileTitle}>{item.previewText}</Text>
        <Text numberOfLines={1} style={styles.speechFileMeta}>
          {item.voiceName} · {item.createdAt}
          {duration > 0 ? ` · ${formatAudioSeconds(current)} / ${formatAudioSeconds(duration)}` : ''}
        </Text>
        <View style={styles.speechProgressTrack}>
          <View style={[styles.speechProgressFill, { width: `${Math.round(progress * 100)}%` }]} />
        </View>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Lưu hoặc chia sẻ tệp MP3"
        onPress={() => onShare(item)}
        hitSlop={8}
        style={({ pressed }) => [styles.speechShareBtn, pressed && { opacity: 0.65 }]}
      >
        <Download size={18} strokeWidth={1.85} color={flat ? '#000000' : colors.primary} />
      </Pressable>
    </View>
  );
}

const IMAGE_RATIOS: StudioAspectRatio[] = ['1:1', '3:4', '16:9', '9:16', '3:2', '4:3', '2:3'];

type StudioImageTierId = 'nano-banana-21-1k' | 'nano-banana-21-2k' | 'nano-banana-pro-2k';

const IMAGE_TIERS: ReadonlyArray<{ id: StudioImageTierId; shortLabel: string; label: string }> = [
  { id: 'nano-banana-21-1k', shortLabel: 'Nano Banana 2.1', label: 'Nano Banana 2.1 · 1K · 2 Credit/ảnh' },
  { id: 'nano-banana-21-2k', shortLabel: 'Nano Banana 2.1 · 2K', label: 'Nano Banana 2.1 · 2K · 3 Credit/ảnh' },
  { id: 'nano-banana-pro-2k', shortLabel: 'Nano Banana Pro', label: 'Nano Banana Pro · 2K · 5 Credit/ảnh' },
];

function StudioWorkspace({
  page,
  userInitial,
  onBack,
  onConversationHistory,
  conversationHistory,
}: {
  page: StudioPage;
  userInitial: string;
  onBack: () => void;
  onConversationHistory?: (mode: 'qa' | 'work', query?: string) => void;
  conversationHistory?: Omit<ConversationHistoryListProps, 'mode'>;
}) {
  const insets = useSafeAreaInsets();
  const tool = page.tool;
  const selected = studioTools.find((item) => item.id === tool);
  const [editor, setEditor] = useState<{ id: string; kind: 'slides' | 'charts' } | null>(null);
  const [openedHistoryTranscript, setOpenedHistoryTranscript] = useState<AssistantStudioTranscript | null>(null);
  const [slides, setSlides] = useState<AssistantSlideHistoryItem[]>([]);
  const [charts, setCharts] = useState<AssistantChartHistoryItem[]>([]);
  const [transcripts, setTranscripts] = useState<AssistantStudioTranscript[]>([]);
  const [loading, setLoading] = useState(true);
  const [prompt, setPrompt] = useState<string>(page.sample?.prompt ?? '');
  const [selectedStyleLabel, setSelectedStyleLabel] = useState<string>(page.sample?.label ?? 'Tự động');
  const [voicePickerOpen, setVoicePickerOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [file, setFile] = useState<DocumentPicker.DocumentPickerAsset | null>(null);
  const [imageRatio, setImageRatio] = useState<StudioAspectRatio>(page.sample?.ratio ?? '1:1');
  const [imageRatioAuto, setImageRatioAuto] = useState<boolean>(!page.sample?.ratio);
  const [imageCount, setImageCount] = useState<number>(1);
  const [imageRatioMenuOpen, setImageRatioMenuOpen] = useState(false);
  const [imageCountMenuOpen, setImageCountMenuOpen] = useState(false);
  const [infographicLayout, setInfographicLayout] = useState<string>('Tự động');
  const [infographicLayoutOpen, setInfographicLayoutOpen] = useState(false);
  const [imageTier, setImageTier] = useState<StudioImageTierId>('nano-banana-21-1k');
  const [tierPickerOpen, setTierPickerOpen] = useState(false);
  const [editMode, setEditMode] = useState<'custom' | 'erase' | 'remove-background' | 'change-background' | 'enhance'>('custom');
  const [voice, setVoice] = useState<string>('sarah');
  const [speechVoices, setSpeechVoices] = useState<Array<{ id: string; name: string; gender?: string; portraitIndex?: number }>>(() =>
    STUDIO_SPEECH_VOICES.map(({ id, label, gender, portraitIndex }) => ({ id, name: label, gender, portraitIndex })),
  );
  const [speechSettingsOpen, setSpeechSettingsOpen] = useState(false);
  const [speechVoiceListOpen, setSpeechVoiceListOpen] = useState(false);
  const [speechSource, setSpeechSource] = useState<'text' | 'file' | 'link'>('text');
  const [speechSourceSheetOpen, setSpeechSourceSheetOpen] = useState(false);
  const [speechLinkUrl, setSpeechLinkUrl] = useState('');
  const [speechDocName, setSpeechDocName] = useState('');
  const [speechExtracting, setSpeechExtracting] = useState(false);
  const [pauseMenuOpen, setPauseMenuOpen] = useState(false);
  const [speechSpeed, setSpeechSpeed] = useState(1.0);
  const [pausePeriod, setPausePeriod] = useState(0.45);
  const [pauseComma, setPauseComma] = useState(0.25);
  const [pauseSemicolon, setPauseSemicolon] = useState(0.3);
  const [pauseNewline, setPauseNewline] = useState(0.6);
  const [latestImage, setLatestImage] = useState<string | null>(null);
  const [studioTurns, setStudioTurns] = useState<StudioTurnItem[]>(() =>
    tool === 'image' || tool === 'editImage' || tool === 'infographic' || tool === 'chart' || tool === 'mindmap'
      ? loadStudioTurns(tool)
      : [],
  );
  const [savedImageHistory, setSavedImageHistory] = useState<StudioTurnItem[]>(() => [
    ...loadStudioTurns('image'),
    ...loadStudioTurns('editImage'),
    ...loadStudioTurns('infographic'),
  ].filter((t) => t.status === 'done' && Boolean(t.imageUrl)).reverse());
  const genTokenRef = useRef(0);

  useEffect(() => {
    if (tool === 'image' || tool === 'editImage' || tool === 'infographic' || tool === 'chart' || tool === 'mindmap') {
      saveStudioTurns(tool, studioTurns);
    }
  }, [studioTurns, tool]);

  useEffect(() => {
    if (tool === 'history') {
      setSavedImageHistory(
        [
          ...loadStudioTurns('image'),
          ...loadStudioTurns('editImage'),
          ...loadStudioTurns('infographic'),
        ]
          .filter((t) => t.status === 'done' && Boolean(t.imageUrl))
          .reverse(),
      );
    }
  }, [tool]);
  const [pageCount, setPageCount] = useState('6');
  const [slideStyle, setSlideStyle] = useState<'rewrite' | 'preserve' | 'shorten'>('rewrite');
  const [mindmapSourceType, setMindmapSourceType] = useState<'text' | 'document' | 'link'>('text');
  const [mindmapWriteMode, setMindmapWriteMode] = useState<'ai' | 'preserve'>('ai');
  const [mindmapSourceSheetOpen, setMindmapSourceSheetOpen] = useState(false);
  const [mindmapWriteSheetOpen, setMindmapWriteSheetOpen] = useState(false);
  const [latestTranscript, setLatestTranscript] = useState<AssistantStudioTranscript | null>(null);
  const [generatedSpeeches, setGeneratedSpeeches] = useState<GeneratedSpeechItem[]>(() => loadSpeechHistory());
  const [latestResult, setLatestResult] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await listStudioAssets();
      setSlides(data.slides);
      setCharts(data.charts);
      setTranscripts(data.transcripts);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (tool === 'history') void load();
  }, [load, tool]);

  useEffect(() => {
    if (tool !== 'speech') return;
    let active = true;
    void listAssistantSpeechVoices()
      .then(({ voices }) => {
        if (active && voices.length) setSpeechVoices(voices);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [tool]);

  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!creating && !editor) onBack();
      return true;
    });
    return () => listener.remove();
  }, [creating, editor, onBack]);

  const onPickFile = useCallback(async () => {
    try {
      const picked = await withAppLockSuspended(() => DocumentPicker.getDocumentAsync({
        type: tool === 'transcribe'
          ? ['audio/*']
          : tool === 'image' || tool === 'editImage'
            ? ['image/*']
            : tool === 'chart'
              ? [
                  'text/csv',
                  'application/vnd.ms-excel',
                  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                  'application/pdf',
                  'application/msword',
                  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                ]
              : ['application/pdf', 'text/plain', 'text/markdown', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
        // Expo Go's picker cache is outside this project's file sandbox on Android.
        // Keep the provider URI so we can copy it into our own cache below.
        copyToCacheDirectory: !(tool === 'transcribe' && Platform.OS === 'android'),
      }));
      if (!picked.canceled && picked.assets[0]) {
        const asset = picked.assets[0];
        if (tool === 'transcribe' && Platform.OS === 'android') {
          const cached = new ExpoFile(Paths.cache, `transcribe-${Date.now()}-${asset.name.replace(/[\\/]/g, '_')}`);
          await new ExpoFile(asset.uri).copy(cached);
          setFile({ ...asset, uri: cached.uri });
        } else {
          setFile(asset);
        }
      }
    } catch (err) {
      Alert.alert('Không mở được tệp', err instanceof Error ? err.message : 'Vui lòng thử lại.');
    }
  }, [tool]);

  const stopCreating = useCallback(() => {
    genTokenRef.current += 1;
    setCreating(false);
    setStudioTurns((prev) =>
      prev.map((item) => (item.status === 'generating' ? { ...item, status: 'stopped' } : item)),
    );
  }, []);

  const onSaveImageUrl = useCallback(async (url: string) => {
    try {
      await saveImageUrlExport(url);
    } catch (err) {
      Alert.alert('Không lưu được ảnh', err instanceof Error ? err.message : 'Vui lòng thử lại.');
    }
  }, []);

  const onCreate = useCallback(async () => {
    if (creating) return;
    if (tool === 'transcribe' && !file) {
      Alert.alert('Chưa chọn âm thanh', 'Chọn tệp âm thanh để tạo bản chép lời.');
      return;
    }
    if (tool !== 'transcribe' && tool !== 'chart' && !prompt.trim()) {
      Alert.alert('Thiếu nội dung', 'Nhập chủ đề hoặc yêu cầu cần tạo.');
      return;
    }
    if (tool === 'chart' && !file) {
      Alert.alert('Chưa chọn dữ liệu', 'Chọn tệp dữ liệu để tạo biểu đồ.');
      return;
    }
    if (tool === 'editImage' && !file) {
      Alert.alert('Chưa chọn ảnh', 'Chọn ảnh cần chỉnh sửa trước khi tiếp tục.');
      return;
    }
    const token = ++genTokenRef.current;
    const turnId = `${Date.now()}-${token}`;
    const isConversationalTool =
      tool === 'image' || tool === 'editImage' || tool === 'infographic' || tool === 'chart' || tool === 'mindmap';
    const submittedPrompt =
      prompt.trim() || (tool === 'chart' && file ? `Tạo biểu đồ từ tệp ${file.name}` : '');
    if (isConversationalTool) {
      setStudioTurns((prev) => [...prev, { id: turnId, prompt: submittedPrompt, status: 'generating' }]);
      setPrompt('');
    }
    setCreating(true);
    setLatestResult('');
    setLatestImage(null);
    try {
      if (tool === 'slide') {
        const result = await createStudioSlideDeck({ prompt: submittedPrompt, pageCount: Math.max(1, Math.min(30, Number(pageCount) || 6)), style: slideStyle, file: file ?? undefined });
        if (genTokenRef.current !== token) return;
        setLatestResult(result.title || 'Bộ slide đã được lưu vào lịch sử Studio.');
      } else if (tool === 'mindmap') {
        const effectiveSource = mindmapSourceType === 'document' || file ? 'document' : mindmapSourceType;
        const result = await createStudioMindmap({
          prompt: submittedPrompt,
          sourceType: effectiveSource,
          file: effectiveSource === 'document' ? (file ?? undefined) : undefined,
          locale: 'vi',
          writeMode: mindmapWriteMode,
        });
        if (genTokenRef.current !== token) return;
        const msg = result.title || 'Sơ đồ tư duy đã được tạo.';
        setLatestResult(msg);
        setStudioTurns((prev) => prev.map((t) => (t.id === turnId ? { ...t, status: 'done', resultText: msg } : t)));
      } else if (tool === 'chart' && file) {
        const result = await createStudioChart({ file, prompt: prompt.trim() || 'Tự phân tích dữ liệu trong tệp và chọn biểu đồ phù hợp.', chartType: 'Tự động' });
        if (genTokenRef.current !== token) return;
        const msg = result.title || 'Biểu đồ đã được lưu vào lịch sử Studio.';
        setLatestResult(msg);
        setStudioTurns((prev) => prev.map((t) => (t.id === turnId ? { ...t, status: 'done', resultText: msg } : t)));
      } else if (tool === 'transcribe' && file) {
        const result = await transcribeStudioAudio(file);
        if (genTokenRef.current !== token) return;
        setLatestTranscript(result);
        setLatestResult(`Đã chép lời: ${result.fileName}`);
      } else if (tool === 'image' || tool === 'infographic') {
        const referenceImage = tool === 'image' && file ? await assetToDataUrl(file) : undefined;
        const layoutInstruction = infographicLayout !== 'Tự động' ? ` Sử dụng bố cục dạng ${infographicLayout}.` : '';
        const imagePrompt = tool === 'infographic'
          ? `Tạo một infographic rõ ràng, dễ đọc từ nội dung sau.${layoutInstruction} Dùng tiêu đề, các mục ngắn và bố cục trực quan. Nội dung: ${submittedPrompt}`
          : submittedPrompt;
        const result = await createStudioImages({ prompt: imagePrompt, aspectRatio: imageRatio, count: tool === 'image' ? imageCount : 1, tier: imageTier, ...(referenceImage ? { referenceImage } : {}) });
        if (genTokenRef.current !== token) return;
        if (!result.images[0]?.url) throw new Error('Trợ lý chưa trả về hình ảnh.');
        const resolvedUrl = resolveStudioImageUrl(result.images[0].url);
        setLatestImage(resolvedUrl);
        setStudioTurns((prev) => prev.map((t) => (t.id === turnId ? { ...t, status: 'done', imageUrl: resolvedUrl } : t)));
      } else if (tool === 'editImage' && file) {
        const sourceImage = await assetToDataUrl(file);
        const result = await editStudioImage({ sourceImage, prompt: submittedPrompt, mode: editMode });
        if (genTokenRef.current !== token) return;
        const resolvedUrl = resolveStudioImageUrl(result.image.url);
        setLatestImage(resolvedUrl);
        setStudioTurns((prev) => prev.map((t) => (t.id === turnId ? { ...t, status: 'done', imageUrl: resolvedUrl } : t)));
      } else if (tool === 'speech') {
        const audio = await createStudioSpeech({
          text: prompt.trim(),
          ...(voice.trim() ? { voice: voice.trim() } : {}),
          controls: {
            speed: Number(speechSpeed.toFixed(2)),
            pausePeriod: Number(pausePeriod.toFixed(2)),
            pauseComma: Number(pauseComma.toFixed(2)),
            pauseSemicolon: Number(pauseSemicolon.toFixed(2)),
            pauseNewline: Number(pauseNewline.toFixed(2)),
          },
        });
        if (genTokenRef.current !== token) return;
        const fileName = `giong-doc-${new Date().toISOString().slice(11, 19).replace(/:/g, '')}.mp3`;
        const localUri = await saveSpeechBlobLocally(audio, fileName);
        const voiceLabel = speechVoices.find((v) => v.id === voice)?.name || 'iGen AI';
        const nowTime = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
        const nextItem: GeneratedSpeechItem = {
          id: `${Date.now()}`,
          uri: localUri,
          fileName,
          voiceName: voiceLabel,
          previewText: prompt.trim().slice(0, 90) || fileName,
          createdAt: nowTime,
          blob: audio,
        };
        setGeneratedSpeeches((prev) => {
          const updated = [nextItem, ...prev];
          saveSpeechHistory(updated);
          return updated;
        });
      }
      if (!isConversationalTool) {
        setPrompt('');
        setFile(null);
        if (tool !== 'transcribe') {
          Alert.alert('Đã hoàn tất', 'Sản phẩm AI đã được tạo.');
        }
      } else if (tool !== 'editImage') {
        setFile(null);
      }
    } catch (err) {
      if (genTokenRef.current !== token) return;
      const errMsg = formatStudioErrorMessage(err);
      if (isConversationalTool) {
        setStudioTurns((prev) => prev.map((t) => (t.id === turnId ? { ...t, status: 'error', resultText: errMsg } : t)));
      } else {
        Alert.alert('Lỗi', errMsg);
      }
    } finally {
      if (genTokenRef.current === token) setCreating(false);
    }
  }, [creating, editMode, file, imageCount, imageRatio, imageTier, infographicLayout, mindmapSourceType, mindmapWriteMode, pageCount, pauseComma, pauseNewline, pausePeriod, pauseSemicolon, prompt, slideStyle, speechSpeed, speechVoices, tool, voice]);

  const onSaveImage = useCallback(async () => {
    if (!latestImage) return;
    try {
      await saveImageUrlExport(latestImage);
    } catch (err) {
      Alert.alert('Không lưu được ảnh', err instanceof Error ? err.message : 'Vui lòng thử lại.');
    }
  }, [latestImage]);

  const activeSpeechVoiceIndex = Math.max(0, speechVoices.findIndex((v) => v.id === voice));
  const activeSpeechVoice =
    speechVoices.find((v) => v.id === voice) ?? { id: voice, name: 'Thu Hà', gender: 'Nữ', portraitIndex: 0 };
  const selectedVoiceLabel = activeSpeechVoice.name;

  const cycleImageRatio = () => {
    const idx = IMAGE_RATIOS.indexOf(imageRatio);
    setImageRatio(IMAGE_RATIOS[(idx + 1) % IMAGE_RATIOS.length]);
  };

  // --- Dedicated UI: Tạo ảnh với AI (matching reference Image 2) ---
  if (tool === 'image') {
    const canGenerate = !creating && Boolean(prompt.trim());
    const activeTier = IMAGE_TIERS.find((t) => t.id === imageTier) ?? IMAGE_TIERS[0];
    return (
      <View style={styles.studioFullRoot}>
        {/* Top Bar */}
        <View style={styles.studioTopBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Quay lại AI Studio"
            disabled={creating}
            onPress={onBack}
            style={({ pressed }) => [styles.studioCircleBtn, pressed && styles.studioPressed]}
          >
            <ArrowLeft size={20} strokeWidth={1.9} color={colors.ink} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Chọn model Nano Banana"
            disabled={creating}
            onPress={() => setTierPickerOpen(true)}
            style={({ pressed }) => [styles.studioModelPill, pressed && styles.studioPressed]}
          >
            <GoogleGLogo size={18} />
            <Text numberOfLines={1} style={styles.studioModelPillText}>{activeTier.shortLabel}</Text>
            <ChevronDown size={15} strokeWidth={2} color="#475569" />
          </Pressable>
          <View style={styles.studioTopRightGroup}>
            {studioTurns.length > 0 && !creating ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Phiên tạo ảnh mới"
                onPress={() => setStudioTurns([])}
                style={({ pressed }) => [styles.studioNewSessionBtn, pressed && styles.studioPressed]}
              >
                <Plus size={16} strokeWidth={2} color={colors.ink} />
              </Pressable>
            ) : null}
            <StudioUserAvatar initial={userInitial} />
          </View>
        </View>

        {/* Nano Banana Tier Selector Popover */}
        <Modal
          visible={tierPickerOpen}
          transparent
          animationType="fade"
          statusBarTranslucent
          onRequestClose={() => setTierPickerOpen(false)}
        >
          <Pressable style={styles.studioTierBackdrop} onPress={() => setTierPickerOpen(false)}>
            <Pressable style={styles.studioTierCard} onPress={() => {}}>
              {IMAGE_TIERS.map((tier) => {
                const selected = tier.id === imageTier;
                return (
                  <Pressable
                    key={tier.id}
                    accessibilityRole="button"
                    onPress={() => {
                      setImageTier(tier.id);
                      setTierPickerOpen(false);
                    }}
                    style={({ pressed }) => [
                      styles.studioTierRow,
                      selected && styles.studioTierRowActive,
                      pressed && { opacity: 0.78 },
                    ]}
                  >
                    <GoogleGLogo size={17} />
                    <Text
                      numberOfLines={1}
                      style={[styles.studioTierLabel, selected && styles.studioTierLabelActive]}
                    >
                      {tier.label}
                    </Text>
                    {selected ? <Check size={17} strokeWidth={2.2} color={colors.primary} /> : null}
                  </Pressable>
                );
              })}
            </Pressable>
          </Pressable>
        </Modal>

        {/* Center Stage */}
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={studioTurns.length > 0 ? styles.studioTurnStage : styles.studioImageStage}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {studioTurns.length > 0 ? (
            <StudioTurnFeed
              turns={studioTurns}
              brandLabel={activeTier.shortLabel}
              showGoogleLogo
              onSaveUrl={(url) => void onSaveImageUrl(url)}
            />
          ) : (
            <View style={styles.studioImageEmptyHero}>
              <View style={styles.studioCollage}>
                <Image
                  source={studioSamples[0].image}
                  style={[styles.studioCollageCard, styles.studioCollageLeft]}
                />
                <Image
                  source={studioSamples[2].image}
                  style={[styles.studioCollageCard, styles.studioCollageRight]}
                />
                <Image
                  source={studioSamples[1].image}
                  style={[styles.studioCollageCard, styles.studioCollageCenter]}
                />
              </View>
              <Text style={styles.studioHeroHeading}>Tạo ảnh với AI</Text>
              <Text style={styles.studioHeroSub}>
                Tạo ảnh quảng cáo, ảnh minh họa, chỉnh sửa ảnh với AI.
              </Text>
            </View>
          )}
        </ScrollView>

        {/* Floating Bottom Controls Card */}
        <View style={styles.studioImageDock}>
          {/* Style Thumbnails */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.studioStyleRow}
          >
            <Pressable
              onPress={() => {
                setSelectedStyleLabel('Tự động');
                setImageRatioAuto(true);
                setImageRatio('1:1');
                if (studioSamples.some((s) => s.prompt === prompt)) setPrompt('');
              }}
              style={[
                styles.studioStyleCard,
                selectedStyleLabel === 'Tự động' && styles.studioStyleCardActive,
              ]}
            >
              <Image source={studioTools[0].image} style={styles.studioStyleImg} />
              <View style={styles.studioStyleOverlay}>
                <Text numberOfLines={1} style={styles.studioStyleLabel}>Tự động</Text>
              </View>
            </Pressable>
            {studioSamples.map((sample) => {
              const active = selectedStyleLabel === sample.label;
              return (
                <Pressable
                  key={sample.label}
                  onPress={() => {
                    setSelectedStyleLabel(sample.label);
                    setImageRatioAuto(false);
                    setImageRatio(sample.ratio);
                    setPrompt(sample.prompt);
                  }}
                  style={[styles.studioStyleCard, active && styles.studioStyleCardActive]}
                >
                  <Image source={sample.image} style={styles.studioStyleImg} />
                  <View style={styles.studioStyleOverlay}>
                    <Text numberOfLines={1} style={styles.studioStyleLabel}>{sample.label}</Text>
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>

          {/* Popover: Tỷ lệ khung hình */}
          {imageRatioMenuOpen ? (
            <View style={styles.studioRatioPopover}>
              <Pressable
                onPress={() => {
                  setImageRatioAuto(true);
                  setImageRatio('1:1');
                  setImageRatioMenuOpen(false);
                }}
                style={({ pressed }) => [styles.studioPopoverRow, pressed && styles.studioPopoverRowPressed]}
              >
                <Text style={[styles.studioPopoverText, imageRatioAuto && styles.studioPopoverTextActive]}>
                  Tự động
                </Text>
                {imageRatioAuto ? <Check size={17} strokeWidth={2.2} color={colors.primary} /> : null}
              </Pressable>
              {(['1:1', '3:2', '2:3', '16:9', '9:16'] as const).map((ratio) => {
                const selected = !imageRatioAuto && imageRatio === ratio;
                const isWide = ratio === '3:2' || ratio === '16:9';
                const isTall = ratio === '2:3' || ratio === '9:16';
                return (
                  <Pressable
                    key={ratio}
                    onPress={() => {
                      setImageRatioAuto(false);
                      setImageRatio(ratio);
                      setImageRatioMenuOpen(false);
                    }}
                    style={({ pressed }) => [styles.studioPopoverRow, pressed && styles.studioPopoverRowPressed]}
                  >
                    <View style={styles.studioRatioItemLeft}>
                      <View
                        style={[
                          styles.studioRatioBoxIcon,
                          isWide && styles.studioRatioBoxWide,
                          isTall && styles.studioRatioBoxTall,
                          selected && { borderColor: colors.primary },
                        ]}
                      />
                      <Text style={[styles.studioPopoverText, selected && styles.studioPopoverTextActive]}>
                        {ratio}
                      </Text>
                    </View>
                    {selected ? <Check size={17} strokeWidth={2.2} color={colors.primary} /> : null}
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          {/* Popover: Số lượng */}
          {imageCountMenuOpen ? (
            <View style={styles.studioCountPopover}>
              {[1, 2, 4].map((cnt) => {
                const selected = imageCount === cnt;
                return (
                  <Pressable
                    key={cnt}
                    onPress={() => {
                      setImageCount(cnt);
                      setImageCountMenuOpen(false);
                    }}
                    style={({ pressed }) => [styles.studioPopoverRow, pressed && styles.studioPopoverRowPressed]}
                  >
                    <Text style={[styles.studioPopoverText, selected && styles.studioPopoverTextActive]}>
                      {cnt}
                    </Text>
                    {selected ? <Check size={17} strokeWidth={2.2} color={colors.primary} /> : null}
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          {/* Compact Option Pills */}
          <View style={styles.studioOptionPillsRow}>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setImageCountMenuOpen(false);
                setImageRatioMenuOpen((v) => !v);
              }}
              style={[styles.studioOptionPill, imageRatioMenuOpen && styles.studioOptionPillActive]}
            >
              <Text style={styles.studioOptionPillMuted}>Tỷ lệ khung hình: </Text>
              <Text style={styles.studioOptionPillValue}>{imageRatioAuto ? 'Tự động' : imageRatio}</Text>
              {imageRatioMenuOpen ? (
                <ChevronUp size={14} color={colors.ink} />
              ) : (
                <ChevronDown size={14} color={colors.ink} />
              )}
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setImageRatioMenuOpen(false);
                setImageCountMenuOpen((v) => !v);
              }}
              style={[styles.studioOptionPill, imageCountMenuOpen && styles.studioOptionPillActive]}
            >
              <Text style={styles.studioOptionPillMuted}>Số lượng: </Text>
              <Text style={styles.studioOptionPillValue}>{imageCount}</Text>
              {imageCountMenuOpen ? (
                <ChevronUp size={14} color={colors.ink} />
              ) : (
                <ChevronDown size={14} color={colors.ink} />
              )}
            </Pressable>
          </View>

          {/* 2-Row Prompt Input Box (no magic wand) */}
          <View style={styles.studioImagePromptBox}>
            {file ? (
              <ComposerAttachmentPreview
                items={[{ uri: file.uri, name: file.name, mimeType: file.mimeType, forceImage: true }]}
                onRemove={() => setFile(null)}
              />
            ) : null}
            <TextInput
              value={prompt}
              onChangeText={setPrompt}
              placeholder="Mô tả bức ảnh của bạn"
              placeholderTextColor="#94A3B8"
              multiline
              onFocus={() => {
                setImageRatioMenuOpen(false);
                setImageCountMenuOpen(false);
              }}
              style={styles.studioImagePromptInput}
            />
            <View style={styles.studioImagePromptFooter}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Chọn ảnh tham chiếu"
                disabled={creating}
                onPress={() => void onPickFile()}
                hitSlop={8}
                style={({ pressed }) => [[styles.studioPromptIconBtn, pressed && { opacity: 0.65 }], fileUploadStyles.button]}
              >
                <QuickImageIcon size={22} color={FILE_UPLOAD_COLOR} />
              </Pressable>
              {creating ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Dừng tạo ảnh"
                  onPress={stopCreating}
                  style={({ pressed }) => [styles.studioPromptStopBtn, pressed && { opacity: 0.8 }]}
                >
                  <Square size={14} strokeWidth={2} color={colors.white} fill={colors.white} />
                </Pressable>
              ) : (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Tạo ảnh"
                  disabled={!canGenerate}
                  onPress={() => void onCreate()}
                  style={[
                    styles.studioPromptSendBtn,
                    canGenerate ? styles.studioPromptSendReady : styles.studioPromptSendIdle,
                  ]}
                >
                  <SendPaperPlaneIcon size={17} color={colors.white} />
                </Pressable>
              )}
            </View>
          </View>
        </View>

        {/* Bottom Sheets: Mindmap Nguồn đầu vào & Chế độ viết (đồng bộ ERP) */}
        {tool === 'mindmap' ? (
          <>
            <Modal
              visible={mindmapSourceSheetOpen}
              transparent
              statusBarTranslucent
              animationType="slide"
              onRequestClose={() => setMindmapSourceSheetOpen(false)}
            >
              <Pressable style={styles.infoLayoutBackdrop} onPress={() => setMindmapSourceSheetOpen(false)}>
                <Pressable style={[styles.infoLayoutSheet, { paddingBottom: 28 }]} onPress={() => {}}>
                  <View style={styles.infoLayoutHandle} />
                  <Text style={styles.infoLayoutHeading}>Chọn nguồn tạo Mindmap</Text>
                  {([
                    { value: 'text', label: 'Văn bản', desc: 'Nhập chủ đề hoặc nội dung trực tiếp' },
                    { value: 'document', label: 'Tài liệu', desc: 'Chọn tệp PDF, Word, TXT từ thiết bị' },
                    { value: 'link', label: 'Đường dẫn', desc: 'Dán URL bài viết hoặc trang web' },
                  ] as const).map((opt) => {
                    const active = mindmapSourceType === opt.value;
                    return (
                      <Pressable
                        key={opt.value}
                        onPress={() => {
                          setMindmapSourceType(opt.value);
                          if (opt.value !== 'document') setFile(null);
                          setMindmapSourceSheetOpen(false);
                          if (opt.value === 'document') {
                            setTimeout(() => { void onPickFile(); }, 150);
                          }
                        }}
                        style={({ pressed }) => [
                          styles.mindmapSheetRow,
                          active && styles.mindmapSheetRowActive,
                          opt.value === 'document' && fileUploadStyles.button,
                          pressed && { opacity: 0.75 },
                        ]}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.mindmapSheetTitle, active && styles.mindmapSheetTitleActive, opt.value === 'document' && fileUploadStyles.text]}>
                            {opt.label}
                          </Text>
                          <Text style={[styles.mindmapSheetSub, opt.value === 'document' && fileUploadStyles.text]}>{opt.desc}</Text>
                        </View>
                        {active ? <Check size={17} strokeWidth={2.2} color={opt.value === 'document' ? FILE_UPLOAD_COLOR : colors.primary} /> : null}
                      </Pressable>
                    );
                  })}
                </Pressable>
              </Pressable>
            </Modal>

            <Modal
              visible={mindmapWriteSheetOpen}
              transparent
              statusBarTranslucent
              animationType="slide"
              onRequestClose={() => setMindmapWriteSheetOpen(false)}
            >
              <Pressable style={styles.infoLayoutBackdrop} onPress={() => setMindmapWriteSheetOpen(false)}>
                <Pressable style={[styles.infoLayoutSheet, { paddingBottom: 28 }]} onPress={() => {}}>
                  <View style={styles.infoLayoutHandle} />
                  <Text style={styles.infoLayoutHeading}>Chế độ xử lý nội dung</Text>
                  {([
                    { value: 'ai', label: 'Viết bằng AI', desc: 'AI tự tổng hợp, mở rộng và sắp xếp ý chính' },
                    { value: 'preserve', label: 'Giữ nội dung gốc', desc: 'Bám sát nội dung gốc đã nhập hoặc từ tài liệu' },
                  ] as const).map((opt) => {
                    const active = mindmapWriteMode === opt.value;
                    return (
                      <Pressable
                        key={opt.value}
                        onPress={() => {
                          setMindmapWriteMode(opt.value);
                          setMindmapWriteSheetOpen(false);
                        }}
                        style={({ pressed }) => [
                          styles.mindmapSheetRow,
                          active && styles.mindmapSheetRowActive,
                          pressed && { opacity: 0.75 },
                        ]}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.mindmapSheetTitle, active && styles.mindmapSheetTitleActive]}>
                            {opt.label}
                          </Text>
                          <Text style={styles.mindmapSheetSub}>{opt.desc}</Text>
                        </View>
                        {active ? <Check size={17} strokeWidth={2.2} color={colors.primary} /> : null}
                      </Pressable>
                    );
                  })}
                </Pressable>
              </Pressable>
            </Modal>
          </>
        ) : null}

        {/* Bottom Sheet: Chọn bố cục Infographic (giống ERP Web) */}
        {tool === 'infographic' ? (
          <Modal
            visible={infographicLayoutOpen}
            transparent
            statusBarTranslucent
            animationType="slide"
            onRequestClose={() => setInfographicLayoutOpen(false)}
          >
            <Pressable style={styles.infoLayoutBackdrop} onPress={() => setInfographicLayoutOpen(false)}>
              <Pressable style={styles.infoLayoutSheet} onPress={() => {}}>
                <View style={styles.infoLayoutHandle} />
                <Text style={styles.infoLayoutHeading}>Chọn bố cục infographic</Text>
                <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.infoLayoutBody}>
                  {/* Tự động */}
                  <Pressable
                    onPress={() => {
                      setInfographicLayout('Tự động');
                      setInfographicLayoutOpen(false);
                    }}
                    style={[
                      styles.infoLayoutCard,
                      { width: '31%' },
                      infographicLayout === 'Tự động' && styles.infoLayoutCardActive,
                    ]}
                  >
                    <InfographicLayoutThumb id="Tự động" />
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.infoLayoutCardLabel,
                        infographicLayout === 'Tự động' && styles.infoLayoutCardLabelActive,
                      ]}
                    >
                      Tự động
                    </Text>
                  </Pressable>

                  {/* Grouped layouts */}
                  {INFOGRAPHIC_LAYOUT_GROUPS.map((grp) => (
                    <View key={grp.group} style={styles.infoLayoutGroup}>
                      <Text style={styles.infoLayoutGroupTitle}>{grp.group}</Text>
                      <View style={styles.infoLayoutGrid}>
                        {grp.items.map((item) => {
                          const active = infographicLayout === item.id;
                          return (
                            <Pressable
                              key={item.id}
                              onPress={() => {
                                setInfographicLayout(item.id);
                                setInfographicLayoutOpen(false);
                              }}
                              style={[styles.infoLayoutCard, active && styles.infoLayoutCardActive]}
                            >
                              <InfographicLayoutThumb id={item.id} />
                              <Text
                                numberOfLines={1}
                                style={[
                                  styles.infoLayoutCardLabel,
                                  active && styles.infoLayoutCardLabelActive,
                                ]}
                              >
                                {item.label}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                  ))}
                </ScrollView>
              </Pressable>
            </Pressable>
          </Modal>
        ) : null}
      </View>
    );
  }

  // --- Dedicated UI: Chỉnh sửa hình ảnh (synced with Tạo ảnh style) ---
  if (tool === 'editImage') {
    const canEdit = !creating && Boolean(file) && Boolean(prompt.trim());
    const editModes = [
      ['custom', 'Tuỳ chỉnh'],
      ['erase', 'Xoá vật thể'],
      ['remove-background', 'Xoá nền'],
      ['change-background', 'Đổi nền'],
      ['enhance', 'Tăng chất lượng'],
    ] as const;

    return (
      <View style={styles.studioFullRoot}>
        {/* Top Bar */}
        <View style={styles.studioTopBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Quay lại AI Studio"
            disabled={creating}
            onPress={onBack}
            style={({ pressed }) => [styles.studioCircleBtn, pressed && styles.studioPressed]}
          >
            <ArrowLeft size={20} strokeWidth={1.9} color={colors.ink} />
          </Pressable>
          <View style={styles.studioModelPill}>
            <GoogleGLogo size={18} />
            <Text numberOfLines={1} style={styles.studioModelPillText}>Chỉnh sửa ảnh</Text>
          </View>
          <View style={styles.studioTopRightGroup}>
            {studioTurns.length > 0 && !creating ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Phiên chỉnh sửa mới"
                onPress={() => setStudioTurns([])}
                style={({ pressed }) => [styles.studioNewSessionBtn, pressed && styles.studioPressed]}
              >
                <Plus size={16} strokeWidth={2} color={colors.ink} />
              </Pressable>
            ) : null}
            <StudioUserAvatar initial={userInitial} />
          </View>
        </View>

        {/* Center Stage */}
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={studioTurns.length > 0 ? styles.studioTurnStage : styles.studioImageStage}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {studioTurns.length > 0 ? (
            <StudioTurnFeed
              turns={studioTurns}
              brandLabel="Chỉnh sửa ảnh"
              showGoogleLogo
              onSaveUrl={(url) => void onSaveImageUrl(url)}
            />
          ) : file ? (
            <View style={styles.studioResultWrap}>
              <Image source={{ uri: file.uri }} style={styles.studioResultImage} resizeMode="contain" />
            </View>
          ) : (
            <View style={styles.studioImageEmptyHero}>
              <View style={styles.studioCollage}>
                <Image
                  source={studioSamples[0].image}
                  style={[styles.studioCollageCard, styles.studioCollageLeft]}
                />
                <Image
                  source={studioSamples[2].image}
                  style={[styles.studioCollageCard, styles.studioCollageRight]}
                />
                <Image
                  source={studioSamples[1].image}
                  style={[styles.studioCollageCard, styles.studioCollageCenter]}
                />
              </View>
              <Text style={styles.studioHeroHeading}>Chỉnh sửa ảnh với AI</Text>
              <Text style={styles.studioHeroSub}>
                Chọn ảnh gốc rồi mô tả phần bạn muốn xoá, đổi nền hoặc chỉnh sửa.
              </Text>
              <Pressable
                accessibilityRole="button"
                disabled={creating}
                onPress={() => void onPickFile()}
                style={({ pressed }) => [[styles.studioSaveBtn, { marginTop: 6 }, pressed && styles.studioPressed], fileUploadStyles.button]}
              >
                <QuickImageIcon size={17} color={FILE_UPLOAD_COLOR} />
                <Text style={[styles.studioSaveBtnText, fileUploadStyles.text]}>Chọn ảnh cần chỉnh sửa</Text>
              </Pressable>
            </View>
          )}
        </ScrollView>

        {/* Floating Bottom Controls Card (synced with Tạo ảnh) */}
        <View style={styles.studioImageDock}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.studioEditModeRow}
          >
            {editModes.map(([value, label]) => {
              const active = editMode === value;
              return (
                <Pressable
                  key={value}
                  onPress={() => setEditMode(value)}
                  style={[styles.studioEditModeChip, active && styles.studioEditModeChipActive]}
                >
                  <Text style={[styles.studioEditModeText, active && styles.studioEditModeTextActive]}>
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <View style={styles.studioImagePromptBox}>
            {file ? (
              <ComposerAttachmentPreview
                items={[{ uri: file.uri, name: file.name, mimeType: file.mimeType, forceImage: true }]}
                onRemove={() => setFile(null)}
              />
            ) : null}
            <TextInput
              value={prompt}
              onChangeText={setPrompt}
              placeholder="Mô tả thay đổi cần thực hiện trên ảnh"
              placeholderTextColor="#94A3B8"
              multiline
              style={styles.studioImagePromptInput}
            />
            <View style={styles.studioImagePromptFooter}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Chọn ảnh cần chỉnh sửa"
                disabled={creating}
                onPress={() => void onPickFile()}
                hitSlop={8}
                style={({ pressed }) => [[styles.studioPromptIconBtn, pressed && { opacity: 0.65 }], fileUploadStyles.button]}
              >
                <QuickImageIcon size={22} color={FILE_UPLOAD_COLOR} />
              </Pressable>
              {creating ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Dừng chỉnh sửa ảnh"
                  onPress={stopCreating}
                  style={({ pressed }) => [styles.studioPromptStopBtn, pressed && { opacity: 0.8 }]}
                >
                  <Square size={14} strokeWidth={2} color={colors.white} fill={colors.white} />
                </Pressable>
              ) : (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Chỉnh sửa ảnh"
                  disabled={!canEdit}
                  onPress={() => void onCreate()}
                  style={[
                    styles.studioPromptSendBtn,
                    canEdit ? styles.studioPromptSendReady : styles.studioPromptSendIdle,
                  ]}
                >
                  <SendPaperPlaneIcon size={17} color={colors.white} />
                </Pressable>
              )}
            </View>
          </View>
        </View>

        {/* Bottom Sheets: Mindmap Nguồn đầu vào & Chế độ viết (đồng bộ ERP) */}
        {tool === 'mindmap' ? (
          <>
            <Modal
              visible={mindmapSourceSheetOpen}
              transparent
              statusBarTranslucent
              animationType="slide"
              onRequestClose={() => setMindmapSourceSheetOpen(false)}
            >
              <Pressable style={styles.infoLayoutBackdrop} onPress={() => setMindmapSourceSheetOpen(false)}>
                <Pressable style={[styles.infoLayoutSheet, { paddingBottom: 28 }]} onPress={() => {}}>
                  <View style={styles.infoLayoutHandle} />
                  <Text style={styles.infoLayoutHeading}>Chọn nguồn tạo Mindmap</Text>
                  {([
                    { value: 'text', label: 'Văn bản', desc: 'Nhập chủ đề hoặc nội dung trực tiếp' },
                    { value: 'document', label: 'Tài liệu', desc: 'Chọn tệp PDF, Word, TXT từ thiết bị' },
                    { value: 'link', label: 'Đường dẫn', desc: 'Dán URL bài viết hoặc trang web' },
                  ] as const).map((opt) => {
                    const active = mindmapSourceType === opt.value;
                    return (
                      <Pressable
                        key={opt.value}
                        onPress={() => {
                          setMindmapSourceType(opt.value);
                          if (opt.value !== 'document') setFile(null);
                          setMindmapSourceSheetOpen(false);
                          if (opt.value === 'document') {
                            setTimeout(() => { void onPickFile(); }, 150);
                          }
                        }}
                        style={({ pressed }) => [
                          styles.mindmapSheetRow,
                          active && styles.mindmapSheetRowActive,
                          opt.value === 'document' && fileUploadStyles.button,
                          pressed && { opacity: 0.75 },
                        ]}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.mindmapSheetTitle, active && styles.mindmapSheetTitleActive, opt.value === 'document' && fileUploadStyles.text]}>
                            {opt.label}
                          </Text>
                          <Text style={[styles.mindmapSheetSub, opt.value === 'document' && fileUploadStyles.text]}>{opt.desc}</Text>
                        </View>
                        {active ? <Check size={17} strokeWidth={2.2} color={opt.value === 'document' ? FILE_UPLOAD_COLOR : colors.primary} /> : null}
                      </Pressable>
                    );
                  })}
                </Pressable>
              </Pressable>
            </Modal>

            <Modal
              visible={mindmapWriteSheetOpen}
              transparent
              statusBarTranslucent
              animationType="slide"
              onRequestClose={() => setMindmapWriteSheetOpen(false)}
            >
              <Pressable style={styles.infoLayoutBackdrop} onPress={() => setMindmapWriteSheetOpen(false)}>
                <Pressable style={[styles.infoLayoutSheet, { paddingBottom: 28 }]} onPress={() => {}}>
                  <View style={styles.infoLayoutHandle} />
                  <Text style={styles.infoLayoutHeading}>Chế độ xử lý nội dung</Text>
                  {([
                    { value: 'ai', label: 'Viết bằng AI', desc: 'AI tự tổng hợp, mở rộng và sắp xếp ý chính' },
                    { value: 'preserve', label: 'Giữ nội dung gốc', desc: 'Bám sát nội dung gốc đã nhập hoặc từ tài liệu' },
                  ] as const).map((opt) => {
                    const active = mindmapWriteMode === opt.value;
                    return (
                      <Pressable
                        key={opt.value}
                        onPress={() => {
                          setMindmapWriteMode(opt.value);
                          setMindmapWriteSheetOpen(false);
                        }}
                        style={({ pressed }) => [
                          styles.mindmapSheetRow,
                          active && styles.mindmapSheetRowActive,
                          pressed && { opacity: 0.75 },
                        ]}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.mindmapSheetTitle, active && styles.mindmapSheetTitleActive]}>
                            {opt.label}
                          </Text>
                          <Text style={styles.mindmapSheetSub}>{opt.desc}</Text>
                        </View>
                        {active ? <Check size={17} strokeWidth={2.2} color={colors.primary} /> : null}
                      </Pressable>
                    );
                  })}
                </Pressable>
              </Pressable>
            </Modal>
          </>
        ) : null}

        {/* Bottom Sheet: Chọn bố cục Infographic (giống ERP Web) */}
        {tool === 'infographic' ? (
          <Modal
            visible={infographicLayoutOpen}
            transparent
            statusBarTranslucent
            animationType="slide"
            onRequestClose={() => setInfographicLayoutOpen(false)}
          >
            <Pressable style={styles.infoLayoutBackdrop} onPress={() => setInfographicLayoutOpen(false)}>
              <Pressable style={styles.infoLayoutSheet} onPress={() => {}}>
                <View style={styles.infoLayoutHandle} />
                <Text style={styles.infoLayoutHeading}>Chọn bố cục infographic</Text>
                <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.infoLayoutBody}>
                  {/* Tự động */}
                  <Pressable
                    onPress={() => {
                      setInfographicLayout('Tự động');
                      setInfographicLayoutOpen(false);
                    }}
                    style={[
                      styles.infoLayoutCard,
                      { width: '31%' },
                      infographicLayout === 'Tự động' && styles.infoLayoutCardActive,
                    ]}
                  >
                    <InfographicLayoutThumb id="Tự động" />
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.infoLayoutCardLabel,
                        infographicLayout === 'Tự động' && styles.infoLayoutCardLabelActive,
                      ]}
                    >
                      Tự động
                    </Text>
                  </Pressable>

                  {/* Grouped layouts */}
                  {INFOGRAPHIC_LAYOUT_GROUPS.map((grp) => (
                    <View key={grp.group} style={styles.infoLayoutGroup}>
                      <Text style={styles.infoLayoutGroupTitle}>{grp.group}</Text>
                      <View style={styles.infoLayoutGrid}>
                        {grp.items.map((item) => {
                          const active = infographicLayout === item.id;
                          return (
                            <Pressable
                              key={item.id}
                              onPress={() => {
                                setInfographicLayout(item.id);
                                setInfographicLayoutOpen(false);
                              }}
                              style={[styles.infoLayoutCard, active && styles.infoLayoutCardActive]}
                            >
                              <InfographicLayoutThumb id={item.id} />
                              <Text
                                numberOfLines={1}
                                style={[
                                  styles.infoLayoutCardLabel,
                                  active && styles.infoLayoutCardLabelActive,
                                ]}
                              >
                                {item.label}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                  ))}
                </ScrollView>
              </Pressable>
            </Pressable>
          </Modal>
        ) : null}
      </View>
    );
  }

  // --- Dedicated UI: Giọng nói » Văn bản (matching MISA reference in iGen blue, without Tóm tắt) ---
  if (tool === 'transcribe') {
    return (
      <StudioTranscribePanel
        file={file}
        creating={creating}
        latestTranscript={latestTranscript}
        userInitial={userInitial}
        onBack={onBack}
        onPickFile={() => void onPickFile()}
        onClearFile={() => setFile(null)}
        onConvert={() => void onCreate()}
        onClearTranscript={() => {
          setLatestTranscript(null);
          setLatestResult('');
        }}
      />
    );
  }

  // --- Dedicated UI: Văn bản » Giọng nói (matching reference Images) ---
  if (tool === 'speech') {
    const canConvert = !creating && Boolean(prompt.trim());
    const stepValue = (current: number, delta: number, min: number, max: number) =>
      Math.max(min, Math.min(max, Math.round((current + delta) * 100) / 100));
    const resetSpeechControls = () => {
      setSpeechSpeed(1.0);
      setPausePeriod(0.45);
      setPauseComma(0.25);
      setPauseSemicolon(0.3);
      setPauseNewline(0.6);
    };
    const insertPauseMarker = (seconds: string) => {
      const marker = ` [nghỉ ${seconds}s] `;
      setPrompt((prev) => (prev ? `${prev.trimEnd()}${marker}` : marker.trimStart()));
      setPauseMenuOpen(false);
    };
    const speedRatio = Math.max(0, Math.min(1, (speechSpeed - 0.5) / 1.5));

    const onPickSpeechDocument = async () => {
      if (speechExtracting || creating) return;
      try {
        const picked = await withAppLockSuspended(() =>
          DocumentPicker.getDocumentAsync({
            type: [
              'application/pdf',
              'text/plain',
              'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            ],
            copyToCacheDirectory: true,
          }),
        );
        if (picked.canceled || !picked.assets[0]) return;
        setSpeechExtracting(true);
        const extracted = await extractStudioSpeechDocument(picked.assets[0]);
        setSpeechDocName(extracted.fileName);
        setPrompt(extracted.text);
      } catch (err) {
        Alert.alert('Không đọc được tài liệu', err instanceof Error ? err.message : 'Vui lòng thử lại.');
      } finally {
        setSpeechExtracting(false);
      }
    };

    const onExtractSpeechLink = async () => {
      if (!speechLinkUrl.trim() || speechExtracting || creating) return;
      setSpeechExtracting(true);
      try {
        const extracted = await extractAssistantAgentLink(speechLinkUrl.trim());
        if (!extracted.text.trim()) throw new Error('Không trích xuất được nội dung từ liên kết này.');
        setSpeechDocName(extracted.title || speechLinkUrl.trim());
        setPrompt(extracted.text.trim());
      } catch (err) {
        Alert.alert('Không đọc được liên kết', err instanceof Error ? err.message : 'Vui lòng thử lại.');
      } finally {
        setSpeechExtracting(false);
      }
    };

    const sourceLabel =
      speechSource === 'file' ? 'Tài liệu' : speechSource === 'link' ? 'Liên kết' : 'Văn bản';

    return (
      <View style={styles.studioFullRoot}>
        <View style={styles.studioTopBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Quay lại AI Studio"
            disabled={creating}
            onPress={onBack}
            style={({ pressed }) => [styles.studioCircleBtn, pressed && styles.studioPressed]}
          >
            <ArrowLeft size={20} strokeWidth={1.9} color={colors.ink} />
          </Pressable>
          <View style={styles.studioFlowTitleRow}>
            <Text style={styles.studioFlowTitle}>Văn bản</Text>
            <FlowDoubleChevronIcon size={18} color={colors.primary} />
            <Text style={styles.studioFlowTitle}>Giọng nói</Text>
          </View>
          <StudioUserAvatar initial={userInitial} />
        </View>

        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.studioSpeechBody}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Source Mode Dropdown (Bottom Sheet) + Voice Settings Gear */}
          <View style={styles.studioSpeechToolbar}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Chọn nguồn văn bản"
              onPress={() => setSpeechSourceSheetOpen(true)}
              style={styles.studioVoiceDropdown}
            >
              {speechSource === 'file' ? (
                <FileText size={17} color={colors.ink} />
              ) : speechSource === 'link' ? (
                <Link2 size={17} color={colors.ink} />
              ) : (
                <AlignLeft size={17} color={colors.ink} />
              )}
              <Text numberOfLines={1} style={styles.studioVoiceDropdownText}>
                {sourceLabel}
              </Text>
              <ChevronDown size={16} color="#64748B" />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Thiết lập giọng đọc"
              onPress={() => {
                setSpeechVoiceListOpen(false);
                setSpeechSettingsOpen(true);
              }}
              style={styles.studioVoiceSettingsBtn}
            >
              <VoiceGearIcon size={20} color={colors.primary} />
            </Pressable>
          </View>

          {/* Optional Document Uploader / Link Extractor when source is file or link */}
          {speechSource === 'file' ? (
            <View style={styles.studioUploadCard}>
              <View style={styles.studioUploadInfoRow}>
                <UploadInboxIcon size={50} />
                <View style={styles.studioUploadSpecs}>
                  <Text style={styles.studioUploadSpecLine}>
                    Định dạng: <Text style={styles.studioUploadSpecBold}>pdf, docx, txt</Text>
                  </Text>
                  <Text style={styles.studioUploadSpecLine}>
                    Dung lượng tối đa: <Text style={styles.studioUploadSpecBold}>20MB</Text>
                  </Text>
                </View>
              </View>
              {speechDocName ? (
                <View style={styles.studioPickedFileChip}>
                  <FileText size={15} color={colors.primary} />
                  <Text numberOfLines={1} style={styles.studioPickedFileName}>{speechDocName}</Text>
                  <Pressable onPress={() => { setSpeechDocName(''); setPrompt(''); }} hitSlop={8}>
                    <X size={15} color="#64748B" />
                  </Pressable>
                </View>
              ) : null}
              <Pressable
                accessibilityRole="button"
                disabled={speechExtracting || creating}
                onPress={() => void onPickSpeechDocument()}
                style={({ pressed }) => [[styles.studioBigCtaBtn, (speechExtracting || creating) && styles.disabled, pressed && styles.studioPressed], fileUploadStyles.button]}
              >
                {speechExtracting ? (
                  <ActivityIndicator size="small" color={FILE_UPLOAD_COLOR} />
                ) : (
                  <Text style={[styles.studioBigCtaText, fileUploadStyles.text]}>
                    {speechDocName ? 'Chọn tài liệu khác' : 'Chọn tệp tài liệu'}
                  </Text>
                )}
              </Pressable>
            </View>
          ) : speechSource === 'link' ? (
            <View style={styles.speechLinkBox}>
              <View style={styles.speechLinkRow}>
                <Link2 size={16} color="#64748B" />
                <TextInput
                  value={speechLinkUrl}
                  onChangeText={setSpeechLinkUrl}
                  placeholder="Dán đường dẫn bài viết (https://...)"
                  placeholderTextColor="#94A3B8"
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                  style={styles.speechLinkInput}
                />
                {speechLinkUrl ? (
                  <Pressable onPress={() => setSpeechLinkUrl('')} hitSlop={8}>
                    <X size={15} color="#94A3B8" />
                  </Pressable>
                ) : null}
              </View>
              <Pressable
                accessibilityRole="button"
                disabled={speechExtracting || !speechLinkUrl.trim()}
                onPress={() => void onExtractSpeechLink()}
                style={[styles.speechExtractBtn, (speechExtracting || !speechLinkUrl.trim()) && styles.disabled]}
              >
                {speechExtracting ? (
                  <ActivityIndicator size="small" color={colors.white} />
                ) : (
                  <Text style={styles.speechExtractBtnText}>Trích xuất nội dung</Text>
                )}
              </Pressable>
            </View>
          ) : null}

          {/* Large clean textarea with "Thêm đoạn nghỉ" dropdown */}
          <View style={styles.studioSpeechTextBox}>
            <TextInput
              value={prompt}
              onChangeText={setPrompt}
              placeholder={
                speechSource === 'text'
                  ? 'Nhập hoặc dán nội dung văn bản mà bạn muốn chuyển thành giọng nói...'
                  : 'Nội dung trích xuất sẽ hiển thị ở đây, bạn có thể chỉnh sửa trước khi chuyển đổi...'
              }
              placeholderTextColor="#94A3B8"
              multiline
              textAlignVertical="top"
              style={styles.studioSpeechInput}
            />

            <View style={styles.studioPauseArea}>
              {pauseMenuOpen ? (
                <View style={styles.studioPauseMenu}>
                  {['0.5', '1.0', '2.0', '3.0'].map((sec) => (
                    <Pressable
                      key={sec}
                      onPress={() => insertPauseMarker(sec)}
                      style={({ pressed }) => [styles.studioPauseMenuItem, pressed && styles.studioPauseMenuItemPressed]}
                    >
                      <Text style={styles.studioPauseMenuText}>{sec} giây</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}

              <View style={styles.studioSpeechBoxFooter}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setPauseMenuOpen((v) => !v)}
                  style={[styles.studioPauseTrigger, pauseMenuOpen && styles.studioPauseTriggerActive]}
                >
                  <Clock3 size={16} color={pauseMenuOpen ? colors.primary : '#334155'} />
                  <Text style={[styles.studioPauseTriggerText, pauseMenuOpen && styles.studioPauseTriggerTextActive]}>
                    Thêm đoạn nghỉ
                  </Text>
                  {pauseMenuOpen ? (
                    <ChevronUp size={15} color={colors.primary} />
                  ) : (
                    <ChevronDown size={15} color="#475569" />
                  )}
                </Pressable>
                <Text style={styles.studioCharCountText}>{prompt.length} ký tự</Text>
              </View>
            </View>
          </View>

          {latestResult ? <Text style={styles.successText}>{latestResult}</Text> : null}

          {generatedSpeeches.length > 0 ? (
            <View style={styles.speechFilesSection}>
              <Text style={styles.speechFilesHeading}>Tệp âm thanh đã tạo</Text>
              <View style={styles.speechFilesList}>
                {generatedSpeeches.map((item) => (
                  <SpeechAudioItem
                    key={item.id}
                    item={item}
                    onShare={(target) => {
                      void shareSpeechItem(target).catch((err) => {
                        Alert.alert('Không chia sẻ được tệp', err instanceof Error ? err.message : 'Vui lòng thử lại.');
                      });
                    }}
                  />
                ))}
              </View>
            </View>
          ) : null}
        </ScrollView>

        {/* Bottom Sheet: Chọn nguồn (Văn bản / Tài liệu / Liên kết) */}
        <Modal
          visible={speechSourceSheetOpen}
          transparent
          animationType="slide"
          statusBarTranslucent
          onRequestClose={() => setSpeechSourceSheetOpen(false)}
        >
          <Pressable style={styles.speechSheetBackdrop} onPress={() => setSpeechSourceSheetOpen(false)}>
            <Pressable style={[styles.speechSheetCard, { paddingBottom: Math.max(insets.bottom, 24) + 16 }]} onPress={() => {}}>
              <View style={styles.speechSheetHandle} />
              <Text style={styles.speechSheetTitle}>Chọn nguồn nội dung</Text>
              {(
                [
                  { key: 'text', label: 'Văn bản', sub: 'Nhập hoặc dán nội dung trực tiếp', Icon: AlignLeft },
                  { key: 'file', label: 'Tài liệu', sub: 'Tải tệp PDF, DOCX hoặc TXT', Icon: FileText },
                  { key: 'link', label: 'Liên kết', sub: 'Trích xuất nội dung từ đường dẫn web', Icon: Link2 },
                ] as const
              ).map(({ key, label, sub, Icon }, idx, arr) => {
                const selected = speechSource === key;
                return (
                  <Pressable
                    key={key}
                    onPress={() => {
                      setSpeechSource(key);
                      setSpeechSourceSheetOpen(false);
                    }}
                    style={({ pressed }) => [
                      styles.speechSheetRow,
                      selected && styles.speechSheetRowActive,
                      idx === arr.length - 1 && { borderBottomWidth: 0 },
                      pressed && { opacity: 0.78 },
                    ]}
                  >
                    <View style={[styles.speechSheetIconBox, selected && styles.speechSheetIconBoxActive]}>
                      <Icon size={18} color={selected ? colors.primary : '#475569'} />
                    </View>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={[styles.speechSheetRowTitle, selected && styles.speechSheetRowTitleActive]}>
                        {label}
                      </Text>
                      <Text style={styles.speechSheetRowSub}>{sub}</Text>
                    </View>
                    {selected ? <Check size={17} strokeWidth={2.2} color={colors.primary} /> : null}
                  </Pressable>
                );
              })}
            </Pressable>
          </Pressable>
        </Modal>

        <View style={styles.studioBottomCtaWrap}>
          <Pressable
            accessibilityRole="button"
            disabled={!canConvert}
            onPress={() => void onCreate()}
            style={({ pressed }) => [
              styles.studioBigCtaBtn,
              !canConvert && styles.disabled,
              pressed && styles.studioPressed,
            ]}
          >
            {creating ? (
              <ActivityIndicator size="small" color={colors.white} />
            ) : (
              <Text style={styles.studioBigCtaText}>Chuyển đổi</Text>
            )}
          </Pressable>
        </View>

        {/* Full-screen Thiết lập giọng đọc Modal (matching reference Image 2) */}
        <Modal
          visible={speechSettingsOpen}
          animationType="slide"
          statusBarTranslucent
          onRequestClose={() => setSpeechSettingsOpen(false)}
        >
          <View style={[styles.speechSettingsRoot, { paddingTop: Math.max(insets.top, 20), paddingBottom: Math.max(insets.bottom, 12) }]}>
            <View style={styles.speechSettingsHeader}>
              <Text style={styles.speechSettingsTitle}>Thiết lập giọng đọc</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Đóng thiết lập giọng đọc"
                onPress={() => setSpeechSettingsOpen(false)}
                hitSlop={10}
                style={styles.speechSettingsCloseBtn}
              >
                <X size={22} strokeWidth={1.8} color={colors.ink} />
              </Pressable>
            </View>

            <ScrollView
              style={{ flex: 1 }}
              contentContainerStyle={styles.speechSettingsBody}
              showsVerticalScrollIndicator={false}
            >
              {/* Giọng đọc */}
              <Text style={styles.speechSettingsSection}>Giọng đọc</Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => setSpeechVoiceListOpen((v) => !v)}
                style={styles.speechVoiceCard}
              >
                <VoiceAvatar
                  portraitIndex={activeSpeechVoice.portraitIndex ?? activeSpeechVoiceIndex}
                  size={48}
                />
                <View style={styles.speechVoiceInfo}>
                  <Text style={styles.speechVoiceName}>{activeSpeechVoice.name}</Text>
                  <View style={styles.speechVoiceTags}>
                    {activeSpeechVoice.gender ? (
                      <View style={styles.speechVoiceTag}>
                        <Text style={styles.speechVoiceTagText}>{activeSpeechVoice.gender}</Text>
                      </View>
                    ) : null}
                    <View style={styles.speechVoiceTag}>
                      <VietnamFlagDot size={14} />
                      <Text style={styles.speechVoiceTagText}>Tiếng Việt</Text>
                    </View>
                  </View>
                </View>
                <ChevronDown size={18} color="#64748B" />
              </Pressable>

              {speechVoiceListOpen ? (
                <View style={styles.speechVoicePickerList}>
                  {speechVoices.map((item, idx) => {
                    const selected = item.id === voice;
                    return (
                      <Pressable
                        key={item.id}
                        onPress={() => {
                          setVoice(item.id);
                          setSpeechVoiceListOpen(false);
                        }}
                        style={[styles.speechVoicePickerRow, selected && styles.speechVoicePickerRowActive]}
                      >
                        <VoiceAvatar portraitIndex={item.portraitIndex ?? idx} size={36} />
                        <View style={{ flex: 1, gap: 2 }}>
                          <Text style={[styles.speechVoicePickerName, selected && styles.speechVoicePickerNameActive]}>
                            {item.name}
                          </Text>
                          {item.gender ? <Text style={styles.speechVoicePickerGender}>{item.gender} · Tiếng Việt</Text> : null}
                        </View>
                        {selected ? <Check size={16} strokeWidth={2.2} color={colors.primary} /> : null}
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}

              <View style={styles.speechSettingsDivider} />

              {/* Tốc độ & Ngắt nghỉ */}
              <View style={styles.speechSpeedHeaderRow}>
                <Text style={styles.speechSettingsSection}>Tốc độ</Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={resetSpeechControls}
                  hitSlop={8}
                  style={styles.speechResetBtn}
                >
                  <RotateCcw size={15} color="#475569" />
                  <Text style={styles.speechResetText}>Đặt lại mặc định</Text>
                </Pressable>
              </View>

              {/* Tốc độ đọc */}
              <View style={styles.speechControlRow}>
                <Text style={styles.speechControlLabel}>Tốc độ đọc</Text>
                <View style={styles.speechSpeedTrackWrap}>
                  <Pressable
                    accessibilityLabel="Giảm tốc độ đọc"
                    onPress={() => setSpeechSpeed((v) => stepValue(v, -0.1, 0.5, 2.0))}
                    style={styles.speechStepSquareBtn}
                  >
                    <Minus size={15} color={colors.ink} />
                  </Pressable>
                  <View style={styles.speechProgressTrack}>
                    <View style={[styles.speechProgressFill, { width: `${Math.round(speedRatio * 100)}%` }]} />
                  </View>
                  <Pressable
                    accessibilityLabel="Tăng tốc độ đọc"
                    onPress={() => setSpeechSpeed((v) => stepValue(v, 0.1, 0.5, 2.0))}
                    style={styles.speechStepSquareBtn}
                  >
                    <Plus size={15} color={colors.ink} />
                  </Pressable>
                  <View style={styles.speechSpeedPill}>
                    <Text style={styles.speechSpeedPillText}>{speechSpeed.toFixed(1)}x</Text>
                  </View>
                </View>
              </View>

              {/* 4 Pause Stepper Rows */}
              {[
                { label: 'Ngắt dấu chấm [.]', value: pausePeriod, setter: setPausePeriod },
                { label: 'Ngắt dấu phẩy [,]', value: pauseComma, setter: setPauseComma },
                { label: 'Ngắt dấu chấm phẩy [;]', value: pauseSemicolon, setter: setPauseSemicolon },
                { label: 'Ngắt xuống dòng', value: pauseNewline, setter: setPauseNewline },
              ].map(({ label, value, setter }) => (
                <View key={label} style={styles.speechControlRow}>
                  <Text style={styles.speechControlLabel}>{label}</Text>
                  <View style={styles.speechStepperGroup}>
                    <Pressable
                      accessibilityLabel={`Giảm ${label}`}
                      onPress={() => setter((v) => stepValue(v, -0.05, 0, 3))}
                      style={styles.speechStepSquareBtn}
                    >
                      <Minus size={16} color={colors.ink} />
                    </Pressable>
                    <View style={styles.speechValueBox}>
                      <Text style={styles.speechValueText}>{Number(value.toFixed(2))}</Text>
                      <Text style={styles.speechUnitText}>s</Text>
                    </View>
                    <Pressable
                      accessibilityLabel={`Tăng ${label}`}
                      onPress={() => setter((v) => stepValue(v, 0.05, 0, 3))}
                      style={styles.speechStepSquareBtn}
                    >
                      <Plus size={16} color={colors.ink} />
                    </Pressable>
                  </View>
                </View>
              ))}
            </ScrollView>
          </View>
        </Modal>
      </View>
    );
  }

  // --- Dedicated Mobile UI: Tạo video (Gemini Video Studio style) ---
  if (tool === 'video') {
    return <StudioVideoPanel onBack={onBack} userInitial={userInitial} />;
  }

  // --- Dedicated Mobile UI: Tạo slide (synced with Tạo ảnh / Tạo video style) ---
  if (tool === 'slide') {
    return (
      <StudioSlidePanel
        onBack={onBack}
        userInitial={userInitial}
        slides={slides}
        onCreated={async () => {
          await load();
        }}
        onOpenSlide={(item) => setEditor({ kind: 'slides', id: item.id })}
      />
    );
  }

  // --- Dedicated Mobile UI: Tạo infographic, Tạo biểu đồ, Tạo mindmap (synced with Tạo ảnh style) ---
  if (tool === 'infographic' || tool === 'chart' || tool === 'mindmap') {
    const canSubmit = !creating && (
      tool === 'chart'
        ? Boolean(file)
        : tool === 'mindmap' && mindmapSourceType === 'document'
          ? Boolean(file)
          : Boolean(prompt.trim())
    );
    const mindmapSourceLabel =
      mindmapSourceType === 'document' ? 'Tài liệu' : mindmapSourceType === 'link' ? 'Đường dẫn' : 'Văn bản';
    const mindmapWriteLabel = mindmapWriteMode === 'preserve' ? 'Giữ nội dung gốc' : 'Viết bằng AI';
    const heroConfig =
      tool === 'infographic'
        ? {
            pill: 'Tạo infographic',
            heading: 'Tạo infographic với AI',
            sub: 'Trình bày số liệu, quy trình và ý chính thành hình ảnh trực quan dễ đọc.',
            placeholder: 'Nhập nội dung, số liệu cần tạo infographic',
            collage: [studioTools[2].image, studioTools[3].image, studioTools[0].image],
          }
        : tool === 'chart'
          ? {
              pill: 'Tạo biểu đồ',
              heading: 'Tạo biểu đồ dữ liệu',
              sub: 'Chọn tệp Excel, CSV, PDF hoặc Word để AI tự phân tích và vẽ biểu đồ trực quan.',
              placeholder: 'Mô tả biểu đồ muốn tạo (tuỳ chọn)',
              collage: [studioTools[3].image, studioTools[2].image, studioTools[7].image],
            }
          : {
              pill: 'Tạo Mindmap',
              heading: 'Tạo Mindmap với AI',
              sub: 'Sắp xếp ý tưởng, tài liệu hoặc đường dẫn thành sơ đồ tư duy trực quan nhanh chóng.',
              placeholder:
                mindmapSourceType === 'link'
                  ? 'Dán đường dẫn (https://...) muốn tạo sơ đồ...'
                  : mindmapSourceType === 'document'
                    ? 'Mô tả thêm về tài liệu (tuỳ chọn)...'
                    : 'Nhập chủ đề hoặc nội dung văn bản muốn tạo sơ đồ...',
              collage: [studioTools[8].image, studioTools[7].image, studioTools[2].image],
            };

    return (
      <View style={styles.studioFullRoot}>
        <View style={styles.studioTopBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Quay lại AI Studio"
            disabled={creating}
            onPress={onBack}
            style={({ pressed }) => [styles.studioCircleBtn, pressed && styles.studioPressed]}
          >
            <ArrowLeft size={20} strokeWidth={1.9} color={colors.ink} />
          </Pressable>
          <View style={styles.studioModelPill}>
            <Text numberOfLines={1} style={styles.studioModelPillText}>{heroConfig.pill}</Text>
          </View>
          <View style={styles.studioTopRightGroup}>
            {studioTurns.length > 0 && !creating ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Phiên tạo mới"
                onPress={() => setStudioTurns([])}
                style={({ pressed }) => [styles.studioNewSessionBtn, pressed && styles.studioPressed]}
              >
                <Plus size={16} strokeWidth={2} color={colors.ink} />
              </Pressable>
            ) : null}
            <StudioUserAvatar initial={userInitial} />
          </View>
        </View>

        {/* Center Stage */}
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={studioTurns.length > 0 ? styles.studioTurnStage : styles.studioImageStage}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {studioTurns.length > 0 ? (
            <StudioTurnFeed
              turns={studioTurns}
              brandLabel={heroConfig.pill}
              onSaveUrl={(url) => void onSaveImageUrl(url)}
            />
          ) : (
            <View style={styles.studioImageEmptyHero}>
              <View style={styles.studioCollage}>
                <Image
                  source={heroConfig.collage[1]}
                  style={[styles.studioCollageCard, styles.studioCollageLeft]}
                />
                <Image
                  source={heroConfig.collage[2]}
                  style={[styles.studioCollageCard, styles.studioCollageRight]}
                />
                <Image
                  source={heroConfig.collage[0]}
                  style={[styles.studioCollageCard, styles.studioCollageCenter]}
                />
              </View>
              <Text style={styles.studioHeroHeading}>{heroConfig.heading}</Text>
              <Text style={styles.studioHeroSub}>{heroConfig.sub}</Text>
              {tool === 'chart' && !file ? (
                <Pressable
                  accessibilityRole="button"
                  disabled={creating}
                  onPress={() => void onPickFile()}
                  style={({ pressed }) => [[styles.studioSaveBtn, { marginTop: 6 }, pressed && styles.studioPressed], fileUploadStyles.button]}
                >
                  <FilePlus2 size={16} color={FILE_UPLOAD_COLOR} />
                  <Text style={[styles.studioSaveBtnText, fileUploadStyles.text]}>Chọn tệp Excel, CSV, PDF, Word</Text>
                </Pressable>
              ) : null}
            </View>
          )}
        </ScrollView>

        {/* Floating Bottom Controls Card (synced with Tạo ảnh) */}
        <View style={styles.studioImageDock}>
          {/* Infographic Ratio Popover */}
          {tool === 'infographic' && imageRatioMenuOpen ? (
            <View style={[styles.studioRatioPopover, { bottom: 148 }]}>
              <Pressable
                onPress={() => {
                  setImageRatioAuto(true);
                  setImageRatio('9:16');
                  setImageRatioMenuOpen(false);
                }}
                style={({ pressed }) => [styles.studioPopoverRow, pressed && styles.studioPopoverRowPressed]}
              >
                <Text style={[styles.studioPopoverText, imageRatioAuto && styles.studioPopoverTextActive]}>
                  Tự động
                </Text>
                {imageRatioAuto ? <Check size={17} strokeWidth={2.2} color={colors.primary} /> : null}
              </Pressable>
              {(['9:16', '3:4', '1:1', '16:9'] as const).map((ratio) => {
                const selected = !imageRatioAuto && imageRatio === ratio;
                const isWide = ratio === '16:9';
                const isTall = ratio === '9:16' || ratio === '3:4';
                return (
                  <Pressable
                    key={ratio}
                    onPress={() => {
                      setImageRatioAuto(false);
                      setImageRatio(ratio);
                      setImageRatioMenuOpen(false);
                    }}
                    style={({ pressed }) => [styles.studioPopoverRow, pressed && styles.studioPopoverRowPressed]}
                  >
                    <View style={styles.studioRatioItemLeft}>
                      <View
                        style={[
                          styles.studioRatioBoxIcon,
                          isWide && styles.studioRatioBoxWide,
                          isTall && styles.studioRatioBoxTall,
                          selected && { borderColor: colors.primary },
                        ]}
                      />
                      <Text style={[styles.studioPopoverText, selected && styles.studioPopoverTextActive]}>
                        {ratio}
                      </Text>
                    </View>
                    {selected ? <Check size={17} strokeWidth={2.2} color={colors.primary} /> : null}
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          {tool === 'infographic' ? (
            <View style={styles.studioOptionPillsRow}>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setImageRatioMenuOpen(false);
                  setInfographicLayoutOpen(true);
                }}
                style={[styles.studioOptionPill, infographicLayoutOpen && styles.studioOptionPillActive]}
              >
                <Text style={styles.studioOptionPillMuted}>Bố cục: </Text>
                <Text style={styles.studioOptionPillValue}>{infographicLayout}</Text>
                <ChevronDown size={14} color={colors.ink} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => setImageRatioMenuOpen((v) => !v)}
                style={[styles.studioOptionPill, imageRatioMenuOpen && styles.studioOptionPillActive]}
              >
                <Text style={styles.studioOptionPillMuted}>Tỷ lệ: </Text>
                <Text style={styles.studioOptionPillValue}>{imageRatioAuto ? 'Tự động' : imageRatio}</Text>
                {imageRatioMenuOpen ? (
                  <ChevronUp size={14} color={colors.ink} />
                ) : (
                  <ChevronDown size={14} color={colors.ink} />
                )}
              </Pressable>
            </View>
          ) : null}

          {tool === 'mindmap' ? (
            <View style={styles.studioOptionPillsRow}>
              <Pressable
                accessibilityRole="button"
                onPress={() => setMindmapSourceSheetOpen(true)}
                style={styles.studioOptionPill}
              >
                <Text style={styles.studioOptionPillMuted}>Nguồn: </Text>
                <Text style={styles.studioOptionPillValue}>{mindmapSourceLabel}</Text>
                <ChevronDown size={14} color="#64748B" />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => setMindmapWriteSheetOpen(true)}
                style={styles.studioOptionPill}
              >
                <Sparkles size={13} color={colors.primary} />
                <Text style={styles.studioOptionPillValue}>{mindmapWriteLabel}</Text>
                <ChevronDown size={14} color="#64748B" />
              </Pressable>
            </View>
          ) : null}

          {/* 2-Row Prompt Input Box (no magic wand) */}
          <View style={styles.studioImagePromptBox}>
            {file && tool !== 'infographic' ? (
              <ComposerAttachmentPreview
                items={[{
                  uri: file.uri,
                  name: file.name,
                  mimeType: file.mimeType,
                }]}
                onRemove={() => setFile(null)}
              />
            ) : null}
            <TextInput
              value={prompt}
              onChangeText={setPrompt}
              placeholder={heroConfig.placeholder}
              placeholderTextColor="#94A3B8"
              multiline
              onFocus={() => setImageRatioMenuOpen(false)}
              style={styles.studioImagePromptInput}
            />
            <View style={styles.studioImagePromptFooter}>
              {tool === 'infographic' ? (
                <View />
              ) : (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    tool === 'mindmap'
                      ? 'Chọn nguồn đầu vào Mindmap'
                      : 'Chọn tệp đính kèm'
                  }
                  disabled={creating}
                  onPress={() => {
                    if (tool === 'mindmap') {
                      setMindmapSourceSheetOpen(true);
                    } else {
                      void onPickFile();
                    }
                  }}
                  hitSlop={8}
                  style={({ pressed }) => [[styles.studioPromptIconBtn, pressed && { opacity: 0.65 }], fileUploadStyles.button]}
                >
                  {tool === 'mindmap' ? (
                    <Plus size={22} strokeWidth={1.9} color={FILE_UPLOAD_COLOR} />
                  ) : (
                    <FilePlus2 size={21} strokeWidth={1.85} color={FILE_UPLOAD_COLOR} />
                  )}
                </Pressable>
              )}
              {creating ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Dừng tạo"
                  onPress={stopCreating}
                  style={({ pressed }) => [styles.studioPromptStopBtn, pressed && { opacity: 0.8 }]}
                >
                  <Square size={14} strokeWidth={2} color={colors.white} fill={colors.white} />
                </Pressable>
              ) : (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={heroConfig.pill}
                  disabled={!canSubmit}
                  onPress={() => void onCreate()}
                  style={[
                    styles.studioPromptSendBtn,
                    canSubmit ? styles.studioPromptSendReady : styles.studioPromptSendIdle,
                  ]}
                >
                  <SendPaperPlaneIcon size={17} color={colors.white} />
                </Pressable>
              )}
            </View>
          </View>
        </View>

        {/* Bottom Sheets: Mindmap Nguồn đầu vào & Chế độ viết (đồng bộ ERP) */}
        {tool === 'mindmap' ? (
          <>
            <Modal
              visible={mindmapSourceSheetOpen}
              transparent
              statusBarTranslucent
              animationType="slide"
              onRequestClose={() => setMindmapSourceSheetOpen(false)}
            >
              <Pressable style={styles.infoLayoutBackdrop} onPress={() => setMindmapSourceSheetOpen(false)}>
                <Pressable style={[styles.infoLayoutSheet, { paddingBottom: 28 }]} onPress={() => {}}>
                  <View style={styles.infoLayoutHandle} />
                  <Text style={styles.infoLayoutHeading}>Chọn nguồn tạo Mindmap</Text>
                  {([
                    { value: 'text', label: 'Văn bản', desc: 'Nhập chủ đề hoặc nội dung trực tiếp' },
                    { value: 'document', label: 'Tài liệu', desc: 'Chọn tệp PDF, Word, TXT từ thiết bị' },
                    { value: 'link', label: 'Đường dẫn', desc: 'Dán URL bài viết hoặc trang web' },
                  ] as const).map((opt) => {
                    const active = mindmapSourceType === opt.value;
                    return (
                      <Pressable
                        key={opt.value}
                        onPress={() => {
                          setMindmapSourceType(opt.value);
                          if (opt.value !== 'document') setFile(null);
                          setMindmapSourceSheetOpen(false);
                          if (opt.value === 'document') {
                            setTimeout(() => { void onPickFile(); }, 150);
                          }
                        }}
                        style={({ pressed }) => [
                          styles.mindmapSheetRow,
                          active && styles.mindmapSheetRowActive,
                          opt.value === 'document' && fileUploadStyles.button,
                          pressed && { opacity: 0.75 },
                        ]}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.mindmapSheetTitle, active && styles.mindmapSheetTitleActive, opt.value === 'document' && fileUploadStyles.text]}>
                            {opt.label}
                          </Text>
                          <Text style={[styles.mindmapSheetSub, opt.value === 'document' && fileUploadStyles.text]}>{opt.desc}</Text>
                        </View>
                        {active ? <Check size={17} strokeWidth={2.2} color={opt.value === 'document' ? FILE_UPLOAD_COLOR : colors.primary} /> : null}
                      </Pressable>
                    );
                  })}
                </Pressable>
              </Pressable>
            </Modal>

            <Modal
              visible={mindmapWriteSheetOpen}
              transparent
              statusBarTranslucent
              animationType="slide"
              onRequestClose={() => setMindmapWriteSheetOpen(false)}
            >
              <Pressable style={styles.infoLayoutBackdrop} onPress={() => setMindmapWriteSheetOpen(false)}>
                <Pressable style={[styles.infoLayoutSheet, { paddingBottom: 28 }]} onPress={() => {}}>
                  <View style={styles.infoLayoutHandle} />
                  <Text style={styles.infoLayoutHeading}>Chế độ xử lý nội dung</Text>
                  {([
                    { value: 'ai', label: 'Viết bằng AI', desc: 'AI tự tổng hợp, mở rộng và sắp xếp ý chính' },
                    { value: 'preserve', label: 'Giữ nội dung gốc', desc: 'Bám sát nội dung gốc đã nhập hoặc từ tài liệu' },
                  ] as const).map((opt) => {
                    const active = mindmapWriteMode === opt.value;
                    return (
                      <Pressable
                        key={opt.value}
                        onPress={() => {
                          setMindmapWriteMode(opt.value);
                          setMindmapWriteSheetOpen(false);
                        }}
                        style={({ pressed }) => [
                          styles.mindmapSheetRow,
                          active && styles.mindmapSheetRowActive,
                          pressed && { opacity: 0.75 },
                        ]}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.mindmapSheetTitle, active && styles.mindmapSheetTitleActive]}>
                            {opt.label}
                          </Text>
                          <Text style={styles.mindmapSheetSub}>{opt.desc}</Text>
                        </View>
                        {active ? <Check size={17} strokeWidth={2.2} color={colors.primary} /> : null}
                      </Pressable>
                    );
                  })}
                </Pressable>
              </Pressable>
            </Modal>
          </>
        ) : null}

        {/* Bottom Sheet: Chọn bố cục Infographic (giống ERP Web) */}
        {tool === 'infographic' ? (
          <Modal
            visible={infographicLayoutOpen}
            transparent
            statusBarTranslucent
            animationType="slide"
            onRequestClose={() => setInfographicLayoutOpen(false)}
          >
            <Pressable style={styles.infoLayoutBackdrop} onPress={() => setInfographicLayoutOpen(false)}>
              <Pressable style={styles.infoLayoutSheet} onPress={() => {}}>
                <View style={styles.infoLayoutHandle} />
                <Text style={styles.infoLayoutHeading}>Chọn bố cục infographic</Text>
                <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.infoLayoutBody}>
                  {/* Tự động */}
                  <Pressable
                    onPress={() => {
                      setInfographicLayout('Tự động');
                      setInfographicLayoutOpen(false);
                    }}
                    style={[
                      styles.infoLayoutCard,
                      { width: '31%' },
                      infographicLayout === 'Tự động' && styles.infoLayoutCardActive,
                    ]}
                  >
                    <InfographicLayoutThumb id="Tự động" />
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.infoLayoutCardLabel,
                        infographicLayout === 'Tự động' && styles.infoLayoutCardLabelActive,
                      ]}
                    >
                      Tự động
                    </Text>
                  </Pressable>

                  {/* Grouped layouts */}
                  {INFOGRAPHIC_LAYOUT_GROUPS.map((grp) => (
                    <View key={grp.group} style={styles.infoLayoutGroup}>
                      <Text style={styles.infoLayoutGroupTitle}>{grp.group}</Text>
                      <View style={styles.infoLayoutGrid}>
                        {grp.items.map((item) => {
                          const active = infographicLayout === item.id;
                          return (
                            <Pressable
                              key={item.id}
                              onPress={() => {
                                setInfographicLayout(item.id);
                                setInfographicLayoutOpen(false);
                              }}
                              style={[styles.infoLayoutCard, active && styles.infoLayoutCardActive]}
                            >
                              <InfographicLayoutThumb id={item.id} />
                              <Text
                                numberOfLines={1}
                                style={[
                                  styles.infoLayoutCardLabel,
                                  active && styles.infoLayoutCardLabelActive,
                                ]}
                              >
                                {item.label}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                  ))}
                </ScrollView>
              </Pressable>
            </Pressable>
          </Modal>
        ) : null}
      </View>
    );
  }

  // --- Dedicated Mobile UI: Tạo slide ---
  if (tool === 'slide') {
    const canSubmit = !creating && Boolean(prompt.trim());
    const numericPageCount = Math.max(1, Math.min(30, Number(pageCount) || 6));
    const ctaLabel = creating ? 'Đang xử lý...' : 'Tạo slide AI';

    return (
      <View style={styles.studioFullRoot}>
        <View style={styles.studioTopBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Quay lại AI Studio"
            disabled={creating}
            onPress={onBack}
            style={({ pressed }) => [styles.studioCircleBtn, pressed && styles.studioPressed]}
          >
            <ArrowLeft size={20} strokeWidth={1.9} color={colors.ink} />
          </Pressable>
          <Text numberOfLines={1} style={styles.studioFlowTitle}>
            {selected ? selected.title : 'AI Studio'}
          </Text>
          <StudioUserAvatar initial={userInitial} />
        </View>

        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.studioMobileBody}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Chart: required data file dropzone first */}
          {tool === 'chart' ? (
            <View style={styles.studioMobileSection}>
              <Text style={styles.studioMobileLabel}>Tệp dữ liệu (bắt buộc)</Text>
              <Pressable
                disabled={creating}
                onPress={() => void onPickFile()}
                style={({ pressed }) => [[
                  styles.studioDropzone,
                  file && styles.studioDropzoneFilled,
                  pressed && { opacity: 0.8 },
                ], fileUploadStyles.button]}
              >
                <View style={[styles.studioDropzoneIcon, fileUploadStyles.button]}>
                  <FilePlus2 size={20} strokeWidth={1.8} color={FILE_UPLOAD_COLOR} />
                </View>
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Text numberOfLines={1} style={[styles.studioDropzoneTitle, fileUploadStyles.text]}>
                    {file ? file.name : 'Chọn tệp Excel hoặc CSV'}
                  </Text>
                  <Text style={[styles.studioDropzoneHint, fileUploadStyles.text]}>
                    {file ? 'Chạm để đổi tệp dữ liệu khác' : 'Hỗ trợ .xlsx, .csv · AI tự phân tích cột dữ liệu'}
                  </Text>
                </View>
                {file ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Bỏ tệp"
                    hitSlop={8}
                    onPress={(e) => {
                      e.stopPropagation();
                      setFile(null);
                    }}
                    style={styles.studioFileClearBtn}
                  >
                    <X size={15} color="#64748B" />
                  </Pressable>
                ) : null}
              </Pressable>
            </View>
          ) : null}

          {/* Prompt input box */}
          <View style={styles.studioMobileSection}>
            <Text style={styles.studioMobileLabel}>
              {tool === 'chart'
                ? 'Yêu cầu phân tích (tuỳ chọn)'
                : tool === 'slide'
                  ? 'Chủ đề / Nội dung bài thuyết trình'
                  : tool === 'mindmap'
                    ? 'Chủ đề sơ đồ tư duy'
                    : 'Nội dung trình bày'}
            </Text>
            <View style={styles.studioPromptCard}>
              <TextInput
                value={prompt}
                onChangeText={setPrompt}
                placeholder={
                  tool === 'slide'
                    ? 'Nhập chủ đề slide, dàn ý hoặc nội dung cần trình bày...'
                    : tool === 'mindmap'
                      ? 'Nhập chủ đề hoặc các ý chính để tạo sơ đồ tư duy...'
                      : tool === 'chart'
                        ? 'VD: So sánh doanh thu theo tháng dạng biểu đồ cột (bỏ trống để AI tự chọn)...'
                        : 'Nhập nội dung, số liệu hoặc các mục cần trực quan hóa...'
                }
                placeholderTextColor="#94A3B8"
                multiline
                textAlignVertical="top"
                style={styles.studioPromptInput}
              />
              <View style={styles.studioPromptFoot}>
                <Text style={styles.studioCharCountText}>{prompt.length} ký tự</Text>
              </View>
            </View>
          </View>

          {/* Infographic: aspect ratio chips */}
          {tool === 'infographic' ? (
            <View style={styles.studioMobileSection}>
              <Text style={styles.studioMobileLabel}>Tỷ lệ khung hình</Text>
              <View style={styles.studioChipRow}>
                {([
                  ['9:16', '9:16 Dọc'],
                  ['3:4', '3:4 Dọc vừa'],
                  ['1:1', '1:1 Vuông'],
                  ['16:9', '16:9 Ngang'],
                ] as const).map(([ratio, label]) => {
                  const active = imageRatio === ratio;
                  return (
                    <Pressable
                      key={ratio}
                      onPress={() => setImageRatio(ratio)}
                      style={[styles.studioPillChip, active && styles.studioPillChipActive]}
                    >
                      <Text style={[styles.studioPillChipText, active && styles.studioPillChipTextActive]}>
                        {label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : null}

          {/* Slide: page count stepper + presets & content style */}
          {tool === 'slide' ? (
            <>
              <View style={styles.studioMobileSection}>
                <View style={styles.studioRowBetween}>
                  <Text style={styles.studioMobileLabel}>Số trang slide</Text>
                  <View style={styles.studioStepper}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Giảm số trang"
                      disabled={numericPageCount <= 1}
                      onPress={() => setPageCount(String(Math.max(1, numericPageCount - 1)))}
                      style={[styles.studioStepperBtn, numericPageCount <= 1 && styles.disabled]}
                    >
                      <Minus size={14} color={colors.ink} />
                    </Pressable>
                    <Text style={styles.studioStepperVal}>{numericPageCount}</Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Tăng số trang"
                      disabled={numericPageCount >= 30}
                      onPress={() => setPageCount(String(Math.min(30, numericPageCount + 1)))}
                      style={[styles.studioStepperBtn, numericPageCount >= 30 && styles.disabled]}
                    >
                      <Plus size={14} color={colors.ink} />
                    </Pressable>
                  </View>
                </View>
                <View style={styles.studioChipRow}>
                  {[5, 8, 10, 15].map((count) => {
                    const active = numericPageCount === count;
                    return (
                      <Pressable
                        key={count}
                        onPress={() => setPageCount(String(count))}
                        style={[styles.studioPillChip, active && styles.studioPillChipActive]}
                      >
                        <Text style={[styles.studioPillChipText, active && styles.studioPillChipTextActive]}>
                          {count} trang
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View style={styles.studioMobileSection}>
                <Text style={styles.studioMobileLabel}>Xử lý nội dung</Text>
                <View style={styles.studioChipRow}>
                  {([
                    ['rewrite', 'Viết lại'],
                    ['preserve', 'Giữ nguyên'],
                    ['shorten', 'Rút gọn'],
                  ] as const).map(([value, label]) => {
                    const active = slideStyle === value;
                    return (
                      <Pressable
                        key={value}
                        onPress={() => setSlideStyle(value)}
                        style={[styles.studioPillChip, { flex: 1, alignItems: 'center' }, active && styles.studioPillChipActive]}
                      >
                        <Text style={[styles.studioPillChipText, active && styles.studioPillChipTextActive]}>
                          {label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            </>
          ) : null}

          {/* Optional attachment row for infographic / slide / mindmap */}
          {tool !== 'chart' ? (
            <View style={styles.studioMobileSection}>
              <Text style={styles.studioMobileLabel}>
                {tool === 'infographic' ? 'Ảnh tham chiếu (tuỳ chọn)' : 'Tài liệu tham khảo (tuỳ chọn)'}
              </Text>
              <Pressable
                disabled={creating}
                onPress={() => void onPickFile()}
                style={({ pressed }) => [[styles.studioAttachRow, pressed && { opacity: 0.75 }], fileUploadStyles.button]}
              >
                {tool === 'infographic' ? (
                  <ImagePlus size={18} strokeWidth={1.75} color={FILE_UPLOAD_COLOR} />
                ) : (
                  <FilePlus2 size={18} strokeWidth={1.75} color={FILE_UPLOAD_COLOR} />
                )}
                <Text numberOfLines={1} style={[file ? styles.studioAttachName : styles.studioAttachPlaceholder, fileUploadStyles.text]}>
                  {file
                    ? file.name
                    : tool === 'infographic'
                      ? 'Chọn ảnh tham chiếu từ thiết bị'
                      : 'Đính kèm PDF, Word, văn bản...'}
                </Text>
                {file ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Bỏ tệp"
                    hitSlop={8}
                    onPress={(e) => {
                      e.stopPropagation();
                      setFile(null);
                    }}
                    style={styles.studioFileClearBtn}
                  >
                    <X size={15} color="#64748B" />
                  </Pressable>
                ) : (
                  <Text style={[styles.studioAttachPick, fileUploadStyles.text]}>Chọn</Text>
                )}
              </Pressable>
            </View>
          ) : null}

          {/* Result notice */}
          {latestResult ? (
            <View style={styles.studioResultBanner}>
              <Text style={styles.studioResultBannerText}>{latestResult}</Text>
            </View>
          ) : null}

          {/* Generated image preview (infographic) */}
          {latestImage ? (
            <View style={styles.studioResultImageCard}>
              <Image source={{ uri: latestImage }} style={styles.generatedImage} resizeMode="contain" />
              <Pressable
                onPress={() => void onSaveImage()}
                style={({ pressed }) => [styles.studioSaveImageBtn, pressed && { opacity: 0.75 }]}
              >
                <Download size={15} strokeWidth={1.9} color={colors.primary} />
                <Text style={styles.studioSaveImageBtnText}>Lưu / chia sẻ ảnh</Text>
              </Pressable>
            </View>
          ) : null}
        </ScrollView>

        <View style={styles.studioBottomCtaWrap}>
          <Pressable
            accessibilityRole="button"
            disabled={!canSubmit}
            onPress={() => void onCreate()}
            style={({ pressed }) => [
              styles.studioBigCtaBtn,
              !canSubmit && styles.disabled,
              pressed && styles.studioPressed,
            ]}
          >
            {creating ? (
              <ActivityIndicator size="small" color={colors.white} />
            ) : (
              <Text style={styles.studioBigCtaText}>{ctaLabel}</Text>
            )}
          </Pressable>
        </View>
      </View>
    );
  }

  if (openedHistoryTranscript) {
    return (
      <StudioTranscribePanel
        file={null}
        creating={false}
        latestTranscript={openedHistoryTranscript}
        userInitial={userInitial}
        onBack={() => setOpenedHistoryTranscript(null)}
        onPickFile={() => void onPickFile()}
        onClearFile={() => setFile(null)}
        onConvert={() => void onCreate()}
        onClearTranscript={() => setOpenedHistoryTranscript(null)}
      />
    );
  }

  return (
    <StudioHistoryPanel
      onConversationHistory={onConversationHistory}
      conversationHistory={conversationHistory}
      images={savedImageHistory}
      slides={slides}
      charts={charts}
      transcripts={transcripts}
      speeches={generatedSpeeches.map(item => ({
        id: item.id,
        title: item.fileName + ' ' + item.previewText,
        content: <SpeechAudioItem item={item} flat onShare={(target) => {
          void shareSpeechItem(target).catch((err) => {
            Alert.alert('Không tải được tệp', err instanceof Error ? err.message : 'Vui lòng thử lại.');
          });
        }} />,
      }))}
      loading={loading}
      onBack={onBack}
      onSaveImage={(url) => void onSaveImageUrl(url)}
      onEdit={(kind, id) => setEditor({ kind, id })}
      onOpenTranscript={(item) => setOpenedHistoryTranscript(item)}
      avatar={<StudioUserAvatar initial={userInitial} />}
    >
      {editor && <StudioAssetEditor key={editor.id} {...editor} close={() => setEditor(null)} refresh={load} />}
    </StudioHistoryPanel>
  );
}

// --- 4. Settings Panel ---
export function SettingsPanel({ onSettingsSaved }: { onSettingsSaved?: (settings: AssistantSettings) => void }) {
  const [settings, setSettings] = useState<AssistantSettings | null>(null);
  const [speechVoices, setSpeechVoices] = useState<Array<{ id: string; name: string; gender?: string }>>(() => STUDIO_SPEECH_VOICES.map(({ id, label }) => ({ id, name: label })));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setSettings(await getAssistantSettings());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được cài đặt trợ lý.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void listAssistantSpeechVoices().then(({ voices }) => setSpeechVoices(voices));
  }, []);

  const onSave = useCallback(async () => {
    if (!settings || saving) return;
    setSaving(true);
    try {
      const updated = await saveAssistantSettings(settings);
      setSettings(updated);
      onSettingsSaved?.(updated);
      Alert.alert('Đã lưu', 'Cài đặt Trợ lý ERP đã được cập nhật.');
    } catch (err) {
      Alert.alert('Lỗi', err instanceof Error ? err.message : 'Không thể lưu cài đặt.');
    } finally {
      setSaving(false);
    }
  }, [onSettingsSaved, saving, settings]);

  if (loading) {
    return (
      <View style={styles.content}>
        <Card style={styles.stateCard}>
          <ActivityIndicator size="small" color={colors.primary} />
        </Card>
      </View>
    );
  }

  if (error || !settings) {
    return (
      <View style={styles.content}>
        <Card style={styles.stateCard}>
          <PopupError error={error || 'Chưa tải được cài đặt.'} />
          <Pressable onPress={() => void load()} style={styles.primaryBtn}>
            <Text style={styles.primaryBtnText}>Thử lại</Text>
          </Pressable>
        </Card>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <Text style={styles.sectionTitle}>Cài đặt Trợ lý ERP</Text>
      <Text style={styles.mutedText}>Tùy chỉnh hành vi, chỉ dẫn và quyền xác nhận của Trợ lý.</Text>

      <Card style={styles.settingsCard}>
        <Text style={styles.settingsGroupTitle}>Trò chuyện</Text>
        <Text style={styles.mutedText}>Chọn mô hình và cách bắt đầu tin nhắn.</Text>
        <View style={styles.settingsSection}>
          <Text style={styles.fieldLabel}>Mô hình trò chuyện</Text>
          <View style={styles.settingChoices}>
            {assistantChatModels.map(([id, label]) => {
              const selected = (settings.chatModel ?? 'openai/gpt-6-luna') === id;
              return <Pressable key={id} accessibilityState={{ selected }} onPress={() => setSettings({ ...settings, chatModel: id })} style={[styles.settingChoice, selected && styles.settingChoiceActive]}>
                <Text style={[styles.settingChoiceText, selected && styles.settingChoiceTextActive]}>{label}</Text>
              </Pressable>;
            })}
          </View>
          <Text style={styles.fieldLabel}>Chế độ hiển thị</Text>
          <View style={styles.settingChoices}>
            {(['window', 'fullscreen'] as const).map((windowMode) => (
              <Pressable key={windowMode} onPress={() => setSettings({ ...settings, windowMode })} style={[styles.settingChoice, settings.windowMode === windowMode && styles.settingChoiceActive]}>
                <Text style={[styles.settingChoiceText, settings.windowMode === windowMode && styles.settingChoiceTextActive]}>{windowMode === 'window' ? 'Cửa sổ' : 'Toàn màn hình'}</Text>
              </Pressable>
            ))}
          </View>
        </View>
        <View style={styles.wfRow}>
          <Text style={styles.wfSubLabel}>Nhấn Enter để gửi tin nhắn</Text>
          <AppSwitch value={settings.enterToSend} onValueChange={(enterToSend) => setSettings({ ...settings, enterToSend })} />
        </View>
        <View style={styles.wfRow}>
          <Text style={styles.wfSubLabel}>Hiển thị gợi ý câu hỏi</Text>
          <AppSwitch value={settings.showSuggestions} onValueChange={(showSuggestions) => setSettings({ ...settings, showSuggestions })} />
        </View>
      </Card>

      <Card style={styles.settingsCard}>
        <Text style={styles.settingsGroupTitle}>Trả lời và xác nhận</Text>
        <View style={styles.wfRow}>
          <Text style={styles.wfSubLabel}>Luôn xác nhận trước khi thực hiện thao tác</Text>
          <AppSwitch
            value={settings.alwaysConfirm}
            onValueChange={(alwaysConfirm) => setSettings({ ...settings, alwaysConfirm })}
          />
        </View>
        <View style={styles.wfRow}>
          <Text style={styles.wfSubLabel}>Đọc câu trả lời thành tiếng</Text>
          <AppSwitch value={settings.speakReplies} onValueChange={(speakReplies) => setSettings({ ...settings, speakReplies })} />
        </View>
        <View style={styles.wfRow}>
          <Text style={styles.wfSubLabel}>Nhận lệnh đánh thức trợ lý</Text>
          <AppSwitch value={settings.wakeWordEnabled} onValueChange={(wakeWordEnabled) => setSettings({ ...settings, wakeWordEnabled })} />
        </View>
        <Text style={styles.fieldLabel}>Giọng đọc</Text>
        <Text style={styles.mutedText}>Chọn giọng dùng khi đọc câu trả lời.</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.voiceChoices}>
          {speechVoices.map((voice) => {
            const selected = (settings.speechVoice || 'sarah') === voice.id;
            return <Pressable key={voice.id} accessibilityState={{ selected }} onPress={() => setSettings({ ...settings, speechVoice: voice.id })} style={[styles.voiceChoice, selected && styles.settingChoiceActive]}>
              <Text style={[styles.voiceName, selected && styles.settingChoiceTextActive]}>{voice.name}</Text>
              {voice.gender ? <Text style={styles.voiceGender}>{voice.gender}</Text> : null}
            </Pressable>;
          })}
          {settings.speechVoice && !speechVoices.some((voice) => voice.id === settings.speechVoice) ? <Pressable accessibilityState={{ selected: true }} style={[styles.voiceChoice, styles.settingChoiceActive]}><Text style={[styles.voiceName, styles.settingChoiceTextActive]}>{settings.speechVoice}</Text><Text style={styles.voiceGender}>Đang dùng</Text></Pressable> : null}
        </ScrollView>
      </Card>

      <Card style={styles.settingsCard}>
        <Text style={styles.settingsGroupTitle}>Bộ nhớ</Text>
        <View style={styles.wfRow}>
          <Text style={styles.wfSubLabel}>Bật bộ nhớ dài hạn</Text>
          <AppSwitch value={settings.memoryEnabled} onValueChange={(memoryEnabled) => setSettings({ ...settings, memoryEnabled })} />
        </View>
        <View style={styles.wfRow}>
          <Text style={styles.wfSubLabel}>Tự động ghi nhớ ngữ cảnh</Text>
          <AppSwitch value={settings.autoMemoryEnabled} onValueChange={(autoMemoryEnabled) => setSettings({ ...settings, autoMemoryEnabled })} />
        </View>
      </Card>

      <Card style={styles.settingsCard}>
        <Text style={styles.settingsGroupTitle}>Hướng dẫn và cách trả lời</Text>
        <Text style={styles.mutedText}>Cá nhân hóa ngữ cảnh và phong cách phản hồi.</Text>
        <Text style={styles.cardTitle}>Chỉ dẫn cá nhân</Text>
        <TextInput
          value={settings.instructions}
          onChangeText={(instructions) => setSettings({ ...settings, instructions })}
          placeholder="Nhập vai trò, ngữ cảnh doanh nghiệp hoặc ưu tiên riêng..."
          placeholderTextColor={colors.muted}
          multiline
          style={[styles.input, { minHeight: 80 }]}
        />

        <Text style={[styles.cardTitle, { marginTop: 6 }]}>Quy tắc phản hồi</Text>
        <TextInput
          value={settings.responseRules}
          onChangeText={(responseRules) => setSettings({ ...settings, responseRules })}
          placeholder="Quy tắc văn phong, định dạng trả lời..."
          placeholderTextColor={colors.muted}
          multiline
          style={[styles.input, { minHeight: 90 }]}
        />

        <Pressable
          disabled={saving}
          onPress={() => void onSave()}
          style={[styles.primaryBtn, { alignSelf: 'stretch', alignItems: 'center' }, saving && styles.disabled]}
        >
          <Text style={styles.primaryBtnText}>{saving ? 'Đang lưu...' : 'Lưu cài đặt'}</Text>
        </Pressable>
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 18, paddingBottom: 28 },
  sectionTitle: { color: colors.ink, fontSize: 16, fontWeight: '800' },
  subHeading: { color: colors.ink, fontSize: 13, fontWeight: '800', marginTop: 18, marginBottom: 8 },
  mutedText: { color: colors.muted, fontSize: 11, marginTop: 2, lineHeight: 16 },
  memoryLimit: { color: colors.muted, fontSize: 10, marginTop: 5 },
  memorySearchBox: { height: 40, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.white, borderWidth: 1, borderColor: '#DCE5F2', borderRadius: 99, paddingHorizontal: 13, marginTop: 12, marginBottom: 8 },
  memorySearchInput: { flex: 1, color: colors.ink, fontSize: 12, paddingVertical: 0 },
  sessionMemoryCard: { padding: 13, gap: 9, marginTop: 12 },
  sessionMemoryHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sessionMemoryCopy: { flex: 1 },
  sessionMemoryInput: { minHeight: 96, textAlignVertical: 'top' },
  sessionMemoryActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  addBox: { padding: 13, gap: 10, marginTop: 12, marginBottom: 14 },
  settingsCard: { padding: 14, gap: 10, marginTop: 12 },
  settingsGroupTitle: { color: colors.ink, fontSize: 14, fontWeight: '800' },
  voiceChoices: { gap: 7, paddingVertical: 3 },
  voiceChoice: { minWidth: 92, alignItems: 'center', justifyContent: 'center', gap: 3, borderWidth: 1, borderColor: colors.border, borderRadius: 11, paddingHorizontal: 11, paddingVertical: 8 },
  voiceName: { color: colors.ink, fontSize: 10, fontWeight: '700' },
  voiceGender: { color: colors.muted, fontSize: 9 },
  input: { backgroundColor: colors.background, borderColor: colors.border, borderWidth: 1, borderRadius: 11, paddingHorizontal: 12, paddingVertical: 9, fontSize: 12, color: colors.ink, textAlignVertical: 'top', minHeight: 54 },
  primaryBtn: { backgroundColor: colors.primary, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, alignSelf: 'flex-end' },
  iconButtonContent: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  primaryBtnText: { color: colors.white, fontSize: 11, fontWeight: '700' },
  disabled: { opacity: 0.45 },
  stateCard: { padding: 20, alignItems: 'center', gap: 10 },
  errorText: { color: '#B91C1C', fontSize: 12, textAlign: 'center' },
  list: { gap: 10 },
  workflowFilters: { gap: 9, marginTop: 12 },
  workflowSearchBox: { height: 40, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.white, borderWidth: 1, borderColor: '#DCE5F2', borderRadius: 99, paddingHorizontal: 13 },
  workflowSearchInput: { flex: 1, color: colors.ink, fontSize: 12, paddingVertical: 0 },
  workflowModuleRow: { gap: 6, paddingRight: 4 },
  workflowModuleChip: { borderWidth: 1, borderColor: colors.border, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 7 },
  workflowModuleChipActive: { backgroundColor: '#EAF2FF', borderColor: colors.primary },
  workflowModuleText: { color: colors.muted, fontSize: 10, fontWeight: '700' },
  workflowModuleTextActive: { color: colors.primary },
  workflowCount: { color: colors.muted, fontSize: 10, textAlign: 'right' },
  memCard: { padding: 12, gap: 8 },
  memText: { color: colors.ink, fontSize: 12, lineHeight: 18 },
  memFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  memoryActions: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  memoryEdit: { minHeight: 68, textAlignVertical: 'top' },
  badge: { alignSelf: 'flex-start', color: colors.primary, fontSize: 9, fontWeight: '800', backgroundColor: '#EAF2FF', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 99, overflow: 'hidden', marginBottom: 3 },
  delText: { color: '#C74848', fontSize: 10, fontWeight: '700' },
  editText: { color: colors.primary, fontSize: 10, fontWeight: '700' },
  wfCard: { padding: 13, gap: 10 },
  wfTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  wfCopy: { flex: 1 },
  cardTitle: { color: colors.ink, fontSize: 13, fontWeight: '800' },
  wfRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingTop: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  wfSubLabel: { color: colors.ink, fontSize: 11, fontWeight: '600', flex: 1 },
  settingsSection: { gap: 8 },
  settingChoices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  settingChoice: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 11, paddingVertical: 8 },
  settingChoiceActive: { borderColor: colors.primary, backgroundColor: '#EAF2FF' },
  settingChoiceText: { color: colors.muted, fontSize: 10, fontWeight: '600' },
  settingChoiceTextActive: { color: colors.primary, fontWeight: '800' },
  workflowActions: { flexDirection: 'row', alignItems: 'center', gap: 16, justifyContent: 'flex-end' },
  workflowEditor: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, paddingTop: 10, gap: 9 },
  fieldLabel: { color: colors.ink, fontSize: 11, fontWeight: '700' },
  workflowInput: { minHeight: 68, textAlignVertical: 'top' },
  secondaryBtn: { alignSelf: 'flex-start', borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9 },
  secondaryBtnText: { color: colors.primary, fontSize: 10, fontWeight: '700' },
  slideOptions: { flexDirection: 'row', alignItems: 'flex-end', flexWrap: 'wrap', gap: 12 },
  pageCountField: { width: 82, gap: 6 },
  slideStyleChoices: { flex: 1, minWidth: 210, gap: 6 },
  studioFileRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  selectedFile: { flexDirection: 'row', alignItems: 'center', gap: 8, maxWidth: '100%', borderRadius: 9, backgroundColor: colors.background, paddingHorizontal: 9, paddingVertical: 6 },
  studioCreateBtn: { alignSelf: 'stretch', alignItems: 'center' },
  successText: { color: '#16794A', fontSize: 11, fontWeight: '700' },
  generatedImageWrap: { width: '100%', minWidth: 0, alignSelf: 'stretch', alignItems: 'stretch', gap: 8 },
  generatedImage: { width: '100%', maxWidth: '100%', height: 260, borderRadius: 12, backgroundColor: colors.background },
  transcriptCard: { padding: 12, gap: 8 },
  transcriptText: { color: colors.ink, fontSize: 11, lineHeight: 17 },
  assetRow: { flexDirection: 'row', alignItems: 'center', padding: 12, gap: 10 },
  studioFullRoot: { flex: 1, backgroundColor: colors.white },
  studioTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 10,
    gap: 10,
    backgroundColor: colors.white,
  },
  studioGenericTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 8,
    gap: 10,
  },
  studioCircleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#F3F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  studioPressed: { opacity: 0.72 },
  studioModelPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: '#F3F5F9',
    borderRadius: 99,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  studioModelPillText: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.ink,
    maxWidth: 190,
  },
  studioTierBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.25)',
    justifyContent: 'flex-start',
    paddingTop: 96,
    paddingHorizontal: 18,
  },
  studioTierCard: {
    backgroundColor: colors.white,
    borderRadius: 18,
    padding: 8,
    gap: 4,
    borderWidth: 1,
    borderColor: '#E5ECF6',
  },
  studioTierRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 13,
    borderRadius: 12,
  },
  studioTierRowActive: {
    backgroundColor: '#EAF2FF',
  },
  studioTierLabel: {
    flex: 1,
    fontSize: 14.5,
    fontWeight: '500',
    color: colors.ink,
  },
  studioTierLabelActive: {
    color: colors.primary,
    fontWeight: '700',
  },
  studioAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: '#1E3A5F',
    alignItems: 'center',
    justifyContent: 'center',
  },
  studioAvatarImage: {
    width: '100%',
    height: '100%',
  },
  studioAvatarText: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '700',
  },
  studioFlowTitleRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 4,
  },
  studioFlowTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.ink,
    letterSpacing: -0.2,
  },
  studioInfoStrip: {
    backgroundColor: '#F0F6FF',
    paddingVertical: 9,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  studioInfoStripText: {
    fontSize: 13,
    color: '#475569',
  },
  studioInfoStripBold: {
    color: colors.primary,
    fontWeight: '700',
  },
  studioImageStage: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingVertical: 20,
  },
  studioImageEmptyHero: {
    alignItems: 'center',
    gap: 12,
  },
  studioCollage: {
    width: 240,
    height: 150,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  studioCollageCard: {
    position: 'absolute',
    width: 96,
    height: 118,
    borderRadius: 14,
    borderWidth: 2.5,
    borderColor: colors.white,
    backgroundColor: '#E2E8F0',
  },
  studioCollageLeft: {
    left: 16,
    top: 22,
    transform: [{ rotate: '-10deg' }],
  },
  studioCollageRight: {
    right: 16,
    top: 22,
    transform: [{ rotate: '10deg' }],
  },
  studioCollageCenter: {
    top: 8,
    zIndex: 2,
  },
  studioHeroHeading: {
    fontSize: 21,
    fontWeight: '800',
    color: colors.ink,
    textAlign: 'center',
  },
  studioHeroSub: {
    fontSize: 14.5,
    lineHeight: 21,
    color: '#64748B',
    textAlign: 'center',
    maxWidth: 290,
  },
  studioResultWrap: {
    width: '100%',
    alignItems: 'center',
    gap: 12,
  },
  studioResultImage: {
    width: '100%',
    height: 300,
    borderRadius: 18,
    backgroundColor: '#F1F5F9',
  },
  studioSaveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 99,
    backgroundColor: '#EAF2FF',
  },
  studioSaveBtnText: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: '700',
  },
  studioEditSourceActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  studioRemoveSourceBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F3F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  studioEditModeRow: {
    gap: 8,
    paddingRight: 4,
  },
  studioEditModeChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 99,
    backgroundColor: '#F3F5F9',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  studioEditModeChipActive: {
    backgroundColor: '#EAF2FF',
    borderColor: colors.primary,
  },
  studioEditModeText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#475569',
  },
  studioEditModeTextActive: {
    color: colors.primary,
    fontWeight: '700',
  },
  studioImageDock: {
    marginHorizontal: 14,
    marginBottom: 12,
    backgroundColor: colors.white,
    borderRadius: 24,
    padding: 12,
    gap: 10,
    borderWidth: 1,
    borderColor: '#E5ECF6',
  },
  studioStyleRow: {
    gap: 8,
    paddingRight: 4,
  },
  studioStyleCard: {
    width: 78,
    height: 78,
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'transparent',
    backgroundColor: '#F1F5F9',
  },
  studioStyleCardActive: {
    borderColor: colors.primary,
  },
  studioStyleImg: {
    width: '100%',
    height: '100%',
  },
  studioStyleOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingVertical: 4,
    paddingHorizontal: 4,
    backgroundColor: 'rgba(15, 23, 42, 0.52)',
    alignItems: 'center',
  },
  studioStyleLabel: {
    color: colors.white,
    fontSize: 11,
    fontWeight: '600',
  },
  studioOptionPillsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  studioOptionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F3F5F9',
    borderRadius: 99,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  studioOptionPillMuted: {
    fontSize: 13,
    color: '#64748B',
  },
  studioOptionPillValue: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.ink,
  },
  studioAttachedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#EFF6FF',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    gap: 8,
  },
  studioAttachedText: {
    flex: 1,
    fontSize: 12,
    color: colors.primary,
    fontWeight: '600',
  },
  studioPromptBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    backgroundColor: '#F3F5F9',
    borderRadius: 22,
    paddingLeft: 8,
    paddingRight: 6,
    paddingVertical: 6,
    gap: 6,
  },
  studioPromptIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  studioPromptInput: {
    flex: 1,
    minHeight: 36,
    maxHeight: 90,
    fontSize: 15,
    color: colors.ink,
    paddingVertical: 7,
  },
  studioPromptSendBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  studioPromptSendReady: {
    backgroundColor: colors.primary,
  },
  studioPromptSendIdle: {
    backgroundColor: '#93C5FD',
  },
  studioFlowBody: {
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 28,
    gap: 16,
  },
  studioUploadCard: {
    backgroundColor: '#F4F8FF',
    borderRadius: 20,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#BFDBFE',
    padding: 18,
    gap: 16,
  },
  studioUploadInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  studioUploadBadge: {
    width: 58,
    height: 58,
    borderRadius: 16,
    backgroundColor: '#E0ECFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  studioUploadSpecs: {
    flex: 1,
    gap: 6,
  },
  studioUploadSpecLine: {
    fontSize: 14,
    lineHeight: 20,
    color: '#334155',
  },
  studioUploadSpecBold: {
    fontWeight: '700',
    color: colors.ink,
  },
  studioPickedFileChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#DBEAFE',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  studioPickedFileName: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '600',
    color: colors.ink,
  },
  studioBigCtaBtn: {
    height: 48,
    borderRadius: 14,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  studioBigCtaText: {
    color: colors.white,
    fontSize: 15.5,
    fontWeight: '700',
  },
  studioSecondaryLinkBtn: {
    alignSelf: 'center',
    paddingVertical: 4,
  },
  studioSecondaryLinkText: {
    color: colors.primary,
    fontSize: 13.5,
    fontWeight: '600',
  },
  studioTranscriptBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 16,
    gap: 8,
  },
  studioTranscriptHeading: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.ink,
  },
  studioTranscriptBody: {
    fontSize: 14.5,
    lineHeight: 22,
    color: '#1E293B',
  },
  studioSpeechBody: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 20,
    gap: 12,
    flexGrow: 1,
  },
  studioSpeechToolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  studioVoiceDropdown: {
    flex: 1,
    height: 46,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#DCE5F2',
    backgroundColor: colors.white,
    paddingHorizontal: 14,
  },
  studioVoiceDropdownText: {
    flex: 1,
    fontSize: 14.5,
    fontWeight: '600',
    color: colors.ink,
  },
  studioVoiceSettingsBtn: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: '#EAF2FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  studioVoiceChipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  studioVoiceChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: '#DCE5F2',
    backgroundColor: colors.white,
  },
  studioVoiceChipActive: {
    backgroundColor: '#EAF2FF',
    borderColor: colors.primary,
  },
  studioVoiceChipText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#475569',
  },
  studioVoiceChipTextActive: {
    color: colors.primary,
  },
  studioSpeechTextBox: {
    flex: 1,
    minHeight: 260,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#DCE5F2',
    backgroundColor: colors.white,
    padding: 14,
    justifyContent: 'space-between',
  },
  studioSpeechInput: {
    flex: 1,
    minHeight: 200,
    fontSize: 15.5,
    lineHeight: 23,
    color: colors.ink,
    padding: 0,
  },
  studioSpeechBoxFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    gap: 10,
  },
  studioPauseArea: {
    gap: 8,
  },
  studioPauseMenu: {
    alignSelf: 'flex-start',
    minWidth: 168,
    backgroundColor: colors.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#DCE5F2',
    paddingVertical: 6,
  },
  studioPauseMenuItem: {
    paddingHorizontal: 16,
    paddingVertical: 11,
  },
  studioPauseMenuItemPressed: {
    backgroundColor: '#EFF6FF',
  },
  studioPauseMenuText: {
    fontSize: 15,
    fontWeight: '500',
    color: colors.ink,
  },
  studioPauseTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#DCE5F2',
    paddingHorizontal: 13,
    paddingVertical: 9,
    backgroundColor: colors.white,
  },
  studioPauseTriggerActive: {
    borderColor: colors.primary,
    backgroundColor: '#F5F9FF',
  },
  studioPauseTriggerText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.ink,
  },
  studioPauseTriggerTextActive: {
    color: colors.primary,
  },
  studioCharCountText: {
    fontSize: 12.5,
    color: '#94A3B8',
    fontWeight: '500',
  },
  speechSettingsRoot: {
    flex: 1,
    backgroundColor: colors.white,
    paddingTop: 42,
  },
  speechSettingsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E5ECF6',
  },
  speechSettingsTitle: {
    fontSize: 19,
    fontWeight: '800',
    color: colors.ink,
  },
  speechSettingsCloseBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  speechSettingsBody: {
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 32,
    gap: 14,
  },
  speechSettingsSection: {
    fontSize: 16.5,
    fontWeight: '700',
    color: colors.ink,
  },
  speechVoiceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: colors.white,
    padding: 14,
  },
  speechVoiceAvatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: '#DBEAFE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  speechVoiceAvatarText: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.primary,
  },
  speechVoiceInfo: {
    flex: 1,
    gap: 6,
  },
  speechVoiceName: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.ink,
  },
  speechVoiceTags: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  speechVoiceTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#F3F5F9',
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  speechVoiceTagText: {
    fontSize: 12.5,
    fontWeight: '500',
    color: '#334155',
  },
  speechVoicePickerList: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E5ECF6',
    backgroundColor: '#F8FAFC',
    overflow: 'hidden',
  },
  speechVoicePickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E5ECF6',
  },
  speechVoicePickerRowActive: {
    backgroundColor: '#EAF2FF',
  },
  speechVoicePickerName: {
    flex: 1,
    fontSize: 14.5,
    fontWeight: '600',
    color: colors.ink,
  },
  speechVoicePickerNameActive: {
    color: colors.primary,
  },
  speechVoicePickerGender: {
    fontSize: 12.5,
    color: '#64748B',
  },
  speechSettingsDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: '#E5ECF6',
    marginVertical: 4,
  },
  speechSpeedHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  speechResetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  speechResetText: {
    fontSize: 14,
    fontWeight: '500',
    color: '#475569',
  },
  speechControlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 4,
  },
  speechControlLabel: {
    flex: 1,
    fontSize: 15,
    color: '#334155',
    fontWeight: '400',
  },
  speechSpeedTrackWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  speechProgressTrack: {
    width: 72,
    height: 6,
    borderRadius: 99,
    backgroundColor: '#E2E8F0',
    overflow: 'hidden',
  },
  speechProgressFill: {
    height: '100%',
    borderRadius: 99,
    backgroundColor: colors.primary,
  },
  speechSpeedPill: {
    minWidth: 56,
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#DCE5F2',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  speechSpeedPillText: {
    fontSize: 14.5,
    fontWeight: '600',
    color: colors.ink,
  },
  speechStepperGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  speechStepSquareBtn: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#F3F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  speechValueBox: {
    minWidth: 82,
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#DCE5F2',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
  },
  speechValueText: {
    fontSize: 14.5,
    fontWeight: '600',
    color: colors.ink,
  },
  speechUnitText: {
    fontSize: 13.5,
    color: '#64748B',
  },
  speechLinkBox: {
    gap: 10,
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 12,
  },
  speechLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#DCE5F2',
    paddingHorizontal: 12,
    height: 44,
  },
  speechLinkInput: {
    flex: 1,
    fontSize: 14.5,
    color: colors.ink,
    paddingVertical: 0,
  },
  speechExtractBtn: {
    height: 42,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  speechExtractBtnText: {
    color: colors.white,
    fontSize: 14.5,
    fontWeight: '700',
  },
  speechSheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.42)',
    justifyContent: 'flex-end',
  },
  speechSheetCard: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 10,
    paddingBottom: 28,
    paddingHorizontal: 18,
  },
  speechSheetHandle: {
    width: 38,
    height: 4,
    borderRadius: 99,
    backgroundColor: '#CBD5E1',
    alignSelf: 'center',
    marginBottom: 12,
  },
  speechSheetTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.ink,
    marginBottom: 8,
  },
  speechSheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
    paddingHorizontal: 10,
    borderRadius: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#EEF2F7',
  },
  speechSheetRowActive: {
    backgroundColor: '#EFF6FF',
  },
  speechSheetIconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#F3F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  speechSheetIconBoxActive: {
    backgroundColor: '#DBEAFE',
  },
  speechSheetRowTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.ink,
  },
  speechSheetRowTitleActive: {
    color: colors.primary,
    fontWeight: '700',
  },
  speechSheetRowSub: {
    fontSize: 12.5,
    color: '#64748B',
  },
  studioCharBadge: {
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: '#F8FAFC',
  },
  studioCharBadgeText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#475569',
  },
  studioBottomCtaWrap: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 14,
    backgroundColor: colors.white,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E6ECF5',
  },
  studioMobileBody: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 28,
    gap: 18,
  },
  studioMobileSection: {
    gap: 8,
  },
  studioMobileLabel: {
    color: '#475569',
    fontSize: 13,
    fontWeight: '500',
  },
  studioPromptCard: {
    backgroundColor: '#F6F8FC',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5ECF6',
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 10,
    gap: 8,
  },
  studioPromptInput: {
    minHeight: 112,
    maxHeight: 210,
    fontSize: 15,
    lineHeight: 22,
    color: colors.ink,
    fontWeight: '400',
    padding: 0,
  },
  studioPromptFoot: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E5ECF6',
    paddingTop: 6,
  },
  studioDropzone: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#F6F8FC',
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#9BC5FF',
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  studioDropzoneFilled: {
    borderStyle: 'solid',
    borderColor: '#BFDBFE',
    backgroundColor: '#EFF6FF',
  },
  studioDropzoneIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  studioDropzoneTitle: {
    color: colors.ink,
    fontSize: 14.5,
    fontWeight: '500',
  },
  studioDropzoneHint: {
    color: '#64748B',
    fontSize: 12,
    fontWeight: '400',
  },
  studioChipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  studioPillChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 99,
    backgroundColor: '#F3F5F9',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  studioPillChipActive: {
    backgroundColor: '#EFF6FF',
    borderColor: colors.primary,
  },
  studioPillChipText: {
    color: '#334155',
    fontSize: 13.5,
    fontWeight: '400',
  },
  studioPillChipTextActive: {
    color: colors.primary,
    fontWeight: '500',
  },
  studioRowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  studioStepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F3F5F9',
    borderRadius: 99,
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  studioStepperBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  studioStepperVal: {
    minWidth: 28,
    textAlign: 'center',
    color: colors.ink,
    fontSize: 14,
    fontWeight: '500',
  },
  studioAttachRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E5ECF6',
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  studioAttachName: {
    flex: 1,
    color: colors.ink,
    fontSize: 14,
    fontWeight: '400',
  },
  studioAttachPlaceholder: {
    flex: 1,
    color: '#94A3B8',
    fontSize: 14,
    fontWeight: '400',
  },
  studioAttachPick: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '500',
  },
  studioFileClearBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  studioResultBanner: {
    backgroundColor: '#ECFDF5',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  studioResultBannerText: {
    color: '#065F46',
    fontSize: 13.5,
    lineHeight: 19,
  },
  studioResultImageCard: {
    gap: 10,
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5ECF6',
    padding: 12,
  },
  studioSaveImageBtn: {
    height: 40,
    borderRadius: 20,
    backgroundColor: '#EFF6FF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  studioSaveImageBtnText: {
    color: colors.primary,
    fontSize: 13.5,
    fontWeight: '500',
  },
  studioOptionPillActive: {
    backgroundColor: '#E5E7EB',
  },
  studioRatioPopover: {
    position: 'absolute',
    left: 14,
    bottom: 158,
    width: 196,
    backgroundColor: colors.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5ECF6',
    paddingVertical: 6,
    paddingHorizontal: 6,
    zIndex: 20,
  },
  studioCountPopover: {
    position: 'absolute',
    right: 14,
    bottom: 158,
    width: 120,
    backgroundColor: colors.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5ECF6',
    paddingVertical: 6,
    paddingHorizontal: 6,
    zIndex: 20,
  },
  studioPopoverRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
  },
  studioPopoverRowPressed: {
    backgroundColor: '#F3F4F6',
  },
  studioRatioItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  studioRatioBoxIcon: {
    width: 14,
    height: 14,
    borderRadius: 3,
    borderWidth: 1.5,
    borderColor: '#475569',
  },
  studioRatioBoxWide: {
    width: 16,
    height: 11,
  },
  studioRatioBoxTall: {
    width: 11,
    height: 16,
  },
  studioPopoverText: {
    color: colors.ink,
    fontSize: 14.5,
    fontWeight: '400',
  },
  studioPopoverTextActive: {
    color: colors.primary,
    fontWeight: '500',
  },
  studioImagePromptBox: {
    backgroundColor: '#F3F4F6',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 10,
    gap: 10,
  },
  studioImagePromptInput: {
    minHeight: 36,
    maxHeight: 104,
    fontSize: 15.5,
    lineHeight: 22,
    color: colors.ink,
    fontWeight: '400',
    padding: 0,
  },
  studioImagePromptFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  infoLayoutBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.35)',
    justifyContent: 'flex-end',
  },
  infoLayoutSheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 28,
    maxHeight: '78%',
  },
  infoLayoutHandle: {
    width: 38,
    height: 4,
    borderRadius: 99,
    backgroundColor: '#CBD5E1',
    alignSelf: 'center',
    marginBottom: 12,
  },
  mindmapSheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderRadius: 12,
    marginBottom: 6,
  },
  mindmapSheetRowActive: {
    backgroundColor: '#EFF6FF',
  },
  mindmapSheetTitle: {
    color: '#0F172A',
    fontSize: 14.5,
    fontWeight: '500',
  },
  mindmapSheetTitleActive: {
    color: colors.primary,
    fontWeight: '600',
  },
  mindmapSheetSub: {
    color: '#64748B',
    fontSize: 12,
    marginTop: 2,
  },
  infoLayoutHeading: {
    color: colors.ink,
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 12,
  },
  infoLayoutBody: {
    gap: 14,
    paddingBottom: 12,
  },
  infoLayoutGroup: {
    gap: 8,
  },
  infoLayoutGroupTitle: {
    color: '#64748B',
    fontSize: 12.5,
    fontWeight: '500',
  },
  infoLayoutGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  infoLayoutCard: {
    width: '23%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5ECF6',
    backgroundColor: colors.white,
  },
  infoLayoutCardActive: {
    borderColor: colors.primary,
    backgroundColor: '#EFF6FF',
  },
  infoLayoutCardLabel: {
    color: '#334155',
    fontSize: 11.5,
    fontWeight: '400',
    textAlign: 'center',
  },
  infoLayoutCardLabelActive: {
    color: colors.primary,
    fontWeight: '500',
  },
  speechFilesSection: {
    marginTop: 14,
    gap: 8,
  },
  speechFilesHeading: {
    color: '#475569',
    fontSize: 13,
    fontWeight: '500',
  },
  speechFilesList: {
    gap: 8,
  },
  speechFileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#F6F8FC',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E5ECF6',
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  speechPlayBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  speechFileCopy: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  speechFileTitle: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: '500',
  },
  speechFileMeta: {
    color: '#64748B',
    fontSize: 12,
    fontWeight: '400',
  },
  speechProgressTrack: {
    height: 3,
    borderRadius: 2,
    backgroundColor: '#DCE5F2',
    overflow: 'hidden',
    marginTop: 2,
  },
  speechProgressFill: {
    height: '100%',
    backgroundColor: colors.primary,
  },
  speechShareBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: '#E5ECF6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  studioTurnStage: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 20,
    flexGrow: 1,
  },
  studioTurnFeed: {
    gap: 20,
  },
  studioTurnBlock: {
    gap: 14,
  },
  studioUserBubble: {
    alignSelf: 'flex-end',
    maxWidth: '82%',
    backgroundColor: '#F3F4F6',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  studioUserBubbleText: {
    color: colors.ink,
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '400',
  },
  studioAiRow: {
    alignSelf: 'flex-start',
    gap: 10,
    maxWidth: '88%',
  },
  studioAiBrandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  studioAiBrandText: {
    color: '#475569',
    fontSize: 13.5,
    fontWeight: '500',
  },
  studioGenSquare: {
    width: 224,
    height: 224,
    borderRadius: 18,
    overflow: 'hidden',
  },
  studioResultCardSquare: {
    width: 240,
    height: 240,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: '#F3F4F6',
  },
  studioResultCardImg: {
    width: '100%',
    height: '100%',
  },
  studioResultOverlayBtns: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    flexDirection: 'row',
    gap: 8,
  },
  studioOverlayActionBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.88)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  studioStoppedText: {
    color: '#64748B',
    fontSize: 13.5,
    fontWeight: '400',
  },
  studioErrorInlineText: {
    color: '#DC2626',
    fontSize: 13.5,
    lineHeight: 19,
  },
  studioPromptStopBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  studioTopRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  studioNewSessionBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F3F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  historyImageRow: {
    gap: 10,
    paddingBottom: 6,
  },
  historyImageCard: {
    width: 132,
    gap: 5,
  },
  historyImageThumb: {
    width: 132,
    height: 132,
    borderRadius: 14,
    backgroundColor: '#F3F4F6',
  },
  historyImageDlBtn: {
    position: 'absolute',
    right: 6,
    top: 96,
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  historyImageCaption: {
    color: '#475569',
    fontSize: 12,
    fontWeight: '400',
  },
});

