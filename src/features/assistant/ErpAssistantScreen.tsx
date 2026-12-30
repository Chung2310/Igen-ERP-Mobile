import { FILE_UPLOAD_COLOR, fileUploadStyles } from '@/theme/fileUpload';
import { AssistantUserAvatar } from './components/AssistantUserAvatar';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus, useAudioRecorder } from 'expo-audio';
import { File, Paths } from 'expo-file-system';
import { apiRequest } from '@/core/network/apiClient';
import { withAppLockSuspended } from '@/core/auth/appLockSuspension';
import { boundedRequest, EXPORT_WAIT_MS, ExportTimeout } from '@/features/quotation/exportMonitor';
import { saveAndShareExport } from '@/features/quotation/fileExport';
import { ErpTurnForms } from './sections/ErpTurnForms';
import { ConversationDetails } from './sections/ConversationDetails';
import { ComposerAttachmentPreview } from './sections/ComposerAttachmentPreview';
import { CenteredPageLoader } from '@/components/BrandLoader';
import { PopupError } from '@/components/PopupError';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  FlatList,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import {
  ArrowLeft,
  ArrowLeftRight,
  Atom,
  BookMarked,
  Bot,
  CalendarCheck,
  CalendarMinus,
  Camera,
  Check,
  ChevronDown,
  ChevronsRight,
  ClipboardCheck,
  ExternalLink,
  FileText,
  Film,
  FolderOpen,
  Image as ImageIcon,
  LayoutGrid,
  Mail,
  Menu,
  MessageCircle,
  MessageSquare,
  Mic,
  NotebookPen,
  PackagePlus,
  Palette,
  Paperclip,
  PenLine,
  Plus,
  Search,
  Send,
  Settings,
  Sparkles,
  Square,
  SquarePen,
  Trash2,
  Volume2,
  VolumeX,
  WandSparkles,
  X,
} from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { Card } from '@/components/Card';
import { Screen } from '@/components/Screen';
import { CenteringChipBar } from '@/components/CenteringChipBar';
import { AssistantMessageContent } from './components/AssistantMessageContent';
import { useAuth } from '@/core/auth/AuthProvider';
import {
  createStudioSpeech,
  deleteAssistantConversation,
  generateUuidV4,
  getAssistantConversationState,
  getAssistantSettings,
  listAssistantConversations,
  sendAssistantTurn,
  transcribeStudioAudio,
} from '@/features/assistant/assistantApi';
import { VoiceAuraBackdrop, VoiceLiveWaveIcon, type VoiceAuraState } from '@/features/assistant/components/VoiceAuraBar';
import {
  MemoryPanel,
  SettingsPanel,
  StudioPanel,
  WorkflowsPanel,
} from '@/features/assistant/sections/MemoryWorkflowSettingsPanels';
import { AgentsPanel } from '@/features/assistant/sections/AgentsPanel';
import {
  AutoModeIcon,
  DockAgentIcon,
  DockChatIcon,
  DockHubIcon,
  DockStudioIcon,
  MenuLinesIcon,
  QuickDocVoiceIcon,
  QuickImageIcon,
  QuickMicIcon,
  QuickRewriteIcon,
  SendPaperPlaneIcon,
} from '@/features/assistant/components/AssistantIcons';
import { AssistantHubPanel, type HubTargetTab } from '@/features/assistant/sections/AssistantHubPanel';
import { AssistantToolsPanel } from '@/features/assistant/sections/AssistantToolsPanel';
import { MeetingNotesPanel } from '@/features/assistant/sections/MeetingNotesPanel';
import { NotebookPanel } from '@/features/assistant/sections/NotebookPanel';
import {
  ProjectsPanel,
  PromptLibraryPanel,
} from '@/features/assistant/sections/ProjectsAndPromptsPanels';
import type { StudioTool } from '@/features/assistant/sections/studioCatalog';
import type {
  AssistantChatMessage,
  AssistantConversationSummary,
  AssistantMode,
  AssistantModuleTab,
  AssistantProject,
  AssistantReply,
  AssistantSettings,
  AssistantTurnInput,
} from '@/features/assistant/types';
import { fetchCompanyBranches } from '@/features/overview/overviewApi';
import { colors } from '@/theme/colors';

const HUB_TAB_LABELS: Record<HubTargetTab, string> = {
  tools: 'Công cụ trợ lý',
  projects: 'Dự án AI',
  prompts: 'Thư viện câu lệnh mẫu',
  notebook: 'Notebook',
  meeting: 'Ghi chép cuộc họp',
  memory: 'Bộ nhớ AI',
  workflows: 'Quy trình ERP',
  settings: 'Cài đặt trợ lý',
};

type ChatQuickAction = {
  key: string;
  label: string;
  renderIcon: () => React.ReactNode;
  studioTool?: StudioTool['id'];
  prompt?: string;
};

const CHAT_QUICK_ACTIONS: ChatQuickAction[] = [
  {
    key: 'studio-image',
    label: 'Tạo hình ảnh',
    renderIcon: () => <QuickImageIcon size={20} color="#2463EB" />,
    studioTool: 'image',
  },
  {
    key: 'rewrite',
    label: 'Viết lại và tối ưu nội dung',
    renderIcon: () => <QuickRewriteIcon size={20} color="#9333EA" />,
    prompt: 'Giúp tôi viết lại và tối ưu nội dung sau cho chuyên nghiệp, súc tích hơn:\n',
  },
  {
    key: 'studio-transcribe',
    label: 'Chuyển Giọng nói thành Văn bản',
    renderIcon: () => <QuickMicIcon size={20} color="#059669" />,
    studioTool: 'transcribe',
  },
  {
    key: 'studio-speech',
    label: 'Chuyển Văn bản thành Giọng nói',
    renderIcon: () => <QuickDocVoiceIcon size={20} color="#0284C7" />,
    studioTool: 'speech',
  },
];

function GradientBorderPill({
  id,
  onPress,
  children,
}: {
  id: string;
  onPress: () => void;
  children: React.ReactNode;
}) {
  const gradId = `quick-pill-grad-${id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={styles.quickActionPillOuter}
    >
      {({ pressed }) => (
        <>
          <View pointerEvents="none" style={styles.quickActionPillBorderBg}>
            <Svg width="100%" height="100%" preserveAspectRatio="none">
              <Defs>
                <LinearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
                  <Stop offset="0%" stopColor="#38BDF8" />
                  <Stop offset="35%" stopColor="#3B82F6" />
                  <Stop offset="70%" stopColor="#A855F7" />
                  <Stop offset="100%" stopColor="#EC4899" />
                </LinearGradient>
              </Defs>
              <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${gradId})`} />
            </Svg>
          </View>
          <View style={[styles.quickActionPill, pressed && styles.quickActionPillPressed]}>
            {children}
          </View>
        </>
      )}
    </Pressable>
  );
}

const QUOTATION_SUGGESTIONS = [
  { text: 'Tạo báo giá cho khách hàng', Icon: FileText, iconColor: '#2463EB' },
  { text: 'Lập dự toán từ bảng giá', Icon: ClipboardCheck, iconColor: '#059669' },
  { text: 'Tìm báo giá cần duyệt', Icon: FileText, iconColor: '#4F46E5' },
  { text: 'Nhân bản một báo giá', Icon: FileText, iconColor: '#0284C7' },
];

const ACTION_SUGGESTIONS: Array<{ text: string; Icon: LucideIcon; iconColor: string }> = [
  { text: 'Tạo phiếu nhập hàng', Icon: PackagePlus, iconColor: '#2463EB' },
  { text: 'Lập phiếu kiểm kê kho', Icon: ClipboardCheck, iconColor: '#4F46E5' },
  { text: 'Tạo đề nghị nghỉ phép', Icon: CalendarMinus, iconColor: '#059669' },
  { text: 'Tạo phiếu điều chuyển kho', Icon: ArrowLeftRight, iconColor: '#0284C7' },
];

function stripMarkdownForSpeech(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_~>-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1200);
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Không đọc được dữ liệu âm thanh.'));
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIndex = result.indexOf(',');
      resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result);
    };
    reader.readAsDataURL(blob);
  });
}

async function blobToAudioUri(blob: Blob): Promise<{ uri: string; isObjectUrl: boolean }> {
  if (Platform.OS === 'web') {
    return { uri: URL.createObjectURL(blob), isObjectUrl: true };
  }
  const file = new File(Paths.cache, `ai-voice-${Date.now()}.mp3`);
  file.create({ overwrite: true });
  if (typeof blob.arrayBuffer === 'function') {
    await file.write(new Uint8Array(await blob.arrayBuffer()));
  } else {
    const base64 = await blobToBase64(blob);
    await file.write(base64, { encoding: 'base64' });
  }
  return { uri: file.uri, isObjectUrl: false };
}

function getTimeOfDayGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Chào buổi sáng';
  if (hour < 18) return 'Chào buổi chiều';
  return 'Chào buổi tối';
}

function IgenSparkleMark({ size = 34 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 36 36" fill="none">
      <Defs>
        <LinearGradient id="igenSparkleGrad" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0%" stopColor="#38BDF8" />
          <Stop offset="48%" stopColor="#2463EB" />
          <Stop offset="100%" stopColor="#6366F1" />
        </LinearGradient>
      </Defs>
      <Path
        d="M18 2C19.6 11.4 24.6 16.4 34 18C24.6 19.6 19.6 24.6 18 34C16.4 24.6 11.4 19.6 2 18C11.4 16.4 16.4 11.4 18 2Z"
        fill="url(#igenSparkleGrad)"
      />
    </Svg>
  );
}

function ChatTopAura() {
  return (
    <View pointerEvents="none" style={styles.chatTopAuraWrap}>
      <Svg width="100%" height="100%" viewBox="0 0 390 280" preserveAspectRatio="none">
        <Defs>
          <RadialGradient id="auraBlueLeft" cx="18%" cy="8%" r="68%">
            <Stop offset="0%" stopColor="#BFDBFE" stopOpacity="0.65" />
            <Stop offset="55%" stopColor="#E0E7FF" stopOpacity="0.34" />
            <Stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id="auraLavenderRight" cx="86%" cy="10%" r="64%">
            <Stop offset="0%" stopColor="#DDD6FE" stopOpacity="0.62" />
            <Stop offset="55%" stopColor="#DBEAFE" stopOpacity="0.28" />
            <Stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="390" height="280" fill="url(#auraBlueLeft)" />
        <Rect x="0" y="0" width="390" height="280" fill="url(#auraLavenderRight)" />
      </Svg>
    </View>
  );
}

function AiThinkingBubble() {
  const spinAnim = useRef(new Animated.Value(0)).current;
  const dot1 = useRef(new Animated.Value(0.35)).current;
  const dot2 = useRef(new Animated.Value(0.35)).current;
  const dot3 = useRef(new Animated.Value(0.35)).current;

  useEffect(() => {
    const spinLoop = Animated.loop(
      Animated.timing(spinAnim, {
        toValue: 1,
        duration: 675,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );

    const makeDotPulse = (val: Animated.Value, delay: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(val, { toValue: 1, duration: 160, useNativeDriver: true }),
          Animated.timing(val, { toValue: 0.35, duration: 160, useNativeDriver: true }),
          Animated.delay(Math.max(0, 190 - delay)),
        ]),
      );

    const p1 = makeDotPulse(dot1, 0);
    const p2 = makeDotPulse(dot2, 70);
    const p3 = makeDotPulse(dot3, 140);

    spinLoop.start();
    p1.start();
    p2.start();
    p3.start();

    return () => {
      spinLoop.stop();
      p1.stop();
      p2.stop();
      p3.stop();
    };
  }, [dot1, dot2, dot3, spinAnim]);

  const rotate = spinAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  return (
    <View style={styles.thinkingGlowStage}>
      {/* Orbiting Gaussian-style backlit glow behind the pure white pill */}
      <Animated.View
        pointerEvents="none"
        renderToHardwareTextureAndroid
        shouldRasterizeIOS
        style={[styles.thinkingOuterHaloWrap, { transform: [{ rotate }] }]}
      >
        <Svg width={94} height={94} viewBox="0 0 94 94" fill="none">
          <Defs>
            <RadialGradient id="thinkingBacklightBlue" cx="50%" cy="68%" r="28%">
              <Stop offset="0%" stopColor="#3B82F6" stopOpacity="0.52" />
              <Stop offset="32%" stopColor="#60A5FA" stopOpacity="0.32" />
              <Stop offset="65%" stopColor="#93C5FD" stopOpacity="0.11" />
              <Stop offset="100%" stopColor="#93C5FD" stopOpacity="0" />
            </RadialGradient>
            <RadialGradient id="thinkingBacklightViolet" cx="66%" cy="60%" r="25%">
              <Stop offset="0%" stopColor="#818CF8" stopOpacity="0.34" />
              <Stop offset="40%" stopColor="#A5B4FC" stopOpacity="0.18" />
              <Stop offset="75%" stopColor="#C7D2FE" stopOpacity="0.06" />
              <Stop offset="100%" stopColor="#C7D2FE" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width="94" height="94" fill="url(#thinkingBacklightBlue)" />
          <Rect x="0" y="0" width="94" height="94" fill="url(#thinkingBacklightViolet)" />
        </Svg>
      </Animated.View>

      {/* Pure solid white pill on top — zero border, cleanly reveals only the backlit glow */}
      <View style={styles.thinkingBubbleSolid}>
        <Animated.View style={[styles.thinkingDot, { opacity: dot1 }]} />
        <Animated.View style={[styles.thinkingDot, { opacity: dot2 }]} />
        <Animated.View style={[styles.thinkingDot, { opacity: dot3 }]} />
      </View>
    </View>
  );
}

function formatDateLabel(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function ErpAssistantScreen({
  embedded = false,
  chatOnly = false,
  quotationBranchId,
  onClose,
}: {
  embedded?: boolean;
  chatOnly?: boolean;
  quotationBranchId?: string;
  onClose?: () => void;
} = {}) {
  const insets = useSafeAreaInsets();
  const {
    user,
    activeBranchId,
    setActiveBranchId: setBranchId,
  } = useAuth();

  const quotationOnly = Boolean(quotationBranchId);
  const branchId = quotationBranchId || activeBranchId;

  // Resolve active branchId (important for admin users whose /auth/me has no branchId)
  useEffect(() => {
    if (quotationOnly) return;
    const canSwitchBranch = user?.role === 'admin' || user?.role === 'superadmin' || !user?.branchId;
    if (!canSwitchBranch && user?.branchId) {
      if (branchId !== user.branchId) setBranchId(user.branchId);
      return;
    }
    if (branchId) return;
    if (!user?.companyCode) return;
    const controller = new AbortController();
    void fetchCompanyBranches(controller.signal)
      .then((list) => {
        if (!controller.signal.aborted && list[0]?._id) {
          setBranchId(list[0]._id);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [quotationOnly, branchId, setBranchId, user?.branchId, user?.companyCode, user?.role]);

  const [activeTab, setActiveTab] = useState<AssistantModuleTab>(quotationOnly ? 'erp' : 'chat');
  const [hubVisible, setHubVisible] = useState(false);
  const [studioInitialTool, setStudioInitialTool] = useState<StudioTool['id'] | 'history' | null>(null);
  const [studioSubpageOpen, setStudioSubpageOpen] = useState(false);
  const [agentInChat, setAgentInChat] = useState(false);
  const [activeProject, setActiveProject] = useState<AssistantProject | null>(null);
  const [conversationId, setConversationId] = useState<string>(() => generateUuidV4());
  const [mode, setMode] = useState<AssistantMode>(quotationOnly ? 'work' : 'qa');
  const [messages, setMessages] = useState<AssistantChatMessage[]>([]);
  const [lastReply, setLastReply] = useState<AssistantReply | null>(null);
  const [attachments, setAttachments] = useState<DocumentPicker.DocumentPickerAsset[]>([]);
  const [detail, setDetail] = useState<{ kind: 'memory' } | { kind: 'feedback'; answerAt: string } | null>(null);
  const historySequence = useRef(0);
  const [historyCursor, setHistoryCursor] = useState<{ before: string; beforeId: string } | null>(null);
  const [historyQuery, setHistoryQuery] = useState('');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [loadingConversation, setLoadingConversation] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [assistantSettings, setAssistantSettings] = useState<AssistantSettings | null>(null);

  // Confirmation password & reference selections state
  const [confirmPassword, setConfirmPassword] = useState('');
  const [selectedRefs, setSelectedRefs] = useState<Record<string, string[]>>({});

  // History modal & mode dropdown state
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historySearch, setHistorySearch] = useState('');
  const [historySearchOpen, setHistorySearchOpen] = useState(false);
  const [historyMode, setHistoryMode] = useState<AssistantMode>(quotationOnly ? 'work' : 'qa');
  const [conversations, setConversations] = useState<AssistantConversationSummary[]>([]);
  const [historyActionItem, setHistoryActionItem] = useState<AssistantConversationSummary | null>(null);
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const [composerMenuOpen, setComposerMenuOpen] = useState(false);
  const [deepResearch, setDeepResearch] = useState(false);
  const [recordingVoice, setRecordingVoice] = useState(false);
  const [transcribingVoice, setTranscribingVoice] = useState(false);
  const [voiceModeActive, setVoiceModeActive] = useState(false);
  const [voiceMuted, setVoiceMuted] = useState(false);
  const [aiVoiceLoading, setAiVoiceLoading] = useState(false);
  const [speakingMsgKey, setSpeakingMsgKey] = useState<string | null>(null);
  const voiceModeRef = useRef(false);
  voiceModeRef.current = voiceModeActive;
  const voiceMutedRef = useRef(false);
  voiceMutedRef.current = voiceMuted;
  const voiceSeqRef = useRef(0);
  const lastAudioObjectUrlRef = useRef<string | null>(null);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const keyboardVisible = keyboardHeight > 0;
  const voiceRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const aiVoicePlayer = useAudioPlayer(null);
  const aiVoiceStatus = useAudioPlayerStatus(aiVoicePlayer);
  const isAiSpeaking = Boolean(aiVoiceStatus?.playing);

  const listRef = useRef<FlatList<AssistantChatMessage>>(null);
  const activeTurnAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, (event) => {
      const rawHeight = event.endCoordinates?.height ?? 0;
      setKeyboardHeight(rawHeight);
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 80);
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [chatOnly, insets.bottom]);

  useEffect(() => {
    const controller = new AbortController();
    void getAssistantSettings(controller.signal).then(setAssistantSettings).catch(() => {});
    return () => controller.abort();
  }, []);

  useEffect(() => () => activeTurnAbortRef.current?.abort(), [branchId]);

  const stopAiVoice = useCallback(() => {
    voiceSeqRef.current += 1;
    try {
      aiVoicePlayer.pause();
    } catch {
      // ignore player pause error if uninitialized
    }
    setAiVoiceLoading(false);
    setSpeakingMsgKey(null);
  }, [aiVoicePlayer]);

  const speakAssistantReply = useCallback(
    async (rawText: string, msgKey: string) => {
      const clean = stripMarkdownForSpeech(rawText);
      if (!clean) return;
      stopAiVoice();
      const seq = ++voiceSeqRef.current;
      setAiVoiceLoading(true);
      setSpeakingMsgKey(msgKey);
      try {
        const audioBlob = await createStudioSpeech({ text: clean });
        if (seq !== voiceSeqRef.current) return;
        const { uri, isObjectUrl } = await blobToAudioUri(audioBlob);
        if (seq !== voiceSeqRef.current) {
          if (isObjectUrl) URL.revokeObjectURL(uri);
          return;
        }
        if (lastAudioObjectUrlRef.current) {
          URL.revokeObjectURL(lastAudioObjectUrlRef.current);
          lastAudioObjectUrlRef.current = null;
        }
        if (isObjectUrl) lastAudioObjectUrlRef.current = uri;
        await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => undefined);
        aiVoicePlayer.replace(uri);
        aiVoicePlayer.play();
      } catch (err) {
        if (seq === voiceSeqRef.current) {
          setSpeakingMsgKey(null);
          Alert.alert('Không phát được giọng nói AI', err instanceof Error ? err.message : 'Vui lòng thử lại.');
        }
      } finally {
        if (seq === voiceSeqRef.current) {
          setAiVoiceLoading(false);
        }
      }
    },
    [aiVoicePlayer, stopAiVoice],
  );

  useEffect(() => {
    if (aiVoiceStatus?.didJustFinish) {
      setSpeakingMsgKey(null);
    }
  }, [aiVoiceStatus?.didJustFinish]);

  useEffect(() => {
    return () => {
      try {
        aiVoicePlayer.pause();
      } catch {
        // ignore
      }
      if (lastAudioObjectUrlRef.current) {
        URL.revokeObjectURL(lastAudioObjectUrlRef.current);
        lastAudioObjectUrlRef.current = null;
      }
    };
  }, [aiVoicePlayer]);

  const scrollToBottom = useCallback(() => {
    setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 80);
  }, []);

  const startNewConversation = useCallback(() => {
    setConversationId(generateUuidV4());
    setMessages([]);
    setLastReply(null);
    setErrorBanner(null);
    setSelectedRefs({});
    setConfirmPassword('');
    setAttachments([]);
    setDetail(null);
    setDraft('');
  }, []);

  const switchModuleTab = useCallback((tab: AssistantModuleTab) => {
    if (sending) return;
    if (tab === 'chat' || tab === 'erp') {
      const nextMode: AssistantMode = tab === 'erp' ? 'work' : 'qa';
      if (nextMode !== mode) {
        startNewConversation();
        setMode(nextMode);
      }
    }
    setHubVisible(false);
    setActiveTab(tab);
  }, [mode, sending, startNewConversation]);

  const openStudioTool = useCallback((tool: StudioTool['id'] | 'history') => {
    if (sending) return;
    setHubVisible(false);
    setStudioInitialTool(tool);
    setActiveTab('studio');
  }, [sending]);

  const openHub = useCallback(() => {
    if (sending) return;
    setHubVisible(true);
  }, [sending]);

  const loadHistory = useCallback(
    async (query?: string, filterMode: AssistantMode = mode, cursor?: typeof historyCursor) => {
      const sequence = ++historySequence.current;
      if (!cursor) { setHistoryQuery(query ?? ''); setHistoryCursor(null); setConversations([]); }
      setHistoryLoading(true);
      try {
        const page = await listAssistantConversations(query, { branchId, cursor });
        if (sequence !== historySequence.current) return;
        setHistoryCursor(page.nextCursor);
        const items = page.items.filter(item => (item.mode ?? 'work') === filterMode);
        setConversations(prev => cursor ? [...prev, ...items.filter(item => !prev.some(old => old.conversationId === item.conversationId))] : items);
      } catch (err) {
        Alert.alert(
          'Không tải được lịch sử',
          err instanceof Error ? err.message : 'Vui lòng thử lại.',
        );
      } finally {
        if (sequence === historySequence.current) setHistoryLoading(false);
      }
    },
    [branchId, mode],
  );

  const openHistory = useCallback(() => {
    if (!chatOnly && activeTab === 'studio') {
      openStudioTool('history');
      return;
    }
    const selectedMode: AssistantMode = activeTab === 'erp' ? 'work' : 'qa';
    setHistoryMode(selectedMode);
    setHistoryOpen(true);
    void loadHistory(historySearch, selectedMode);
  }, [activeTab, chatOnly, historySearch, loadHistory, openStudioTool]);

  const onSelectHistoryCategory = useCallback((category: AssistantMode, query?: string) => {
    setHistoryActionItem(null);
    setHistoryMode(category);
    void loadHistory(query ?? historySearch, category);
  }, [historySearch, loadHistory]);

  const selectConversation = useCallback(
    async (item: AssistantConversationSummary) => {
      setHistoryOpen(false);
      setDetail(null);
      setAttachments([]);
      setConversationId(item.conversationId);
      setMode(historyMode);
      setActiveTab(historyMode === 'work' ? 'erp' : 'chat');
      setLoadingConversation(true);
      setErrorBanner(null);
      setSelectedRefs({});
      setConfirmPassword('');
      try {
        const state = await getAssistantConversationState(item.conversationId, { branchId });
        setMessages(state.messages ?? []);
        setLastReply(state.lastReply ?? null);
        scrollToBottom();
      } catch (err) {
        setErrorBanner(
          err instanceof Error ? err.message : 'Không thể tải nội dung cuộc trò chuyện.',
        );
      } finally {
        setLoadingConversation(false);
      }
    },
    [branchId, historyMode, scrollToBottom],
  );

  const onDeleteConversation = useCallback(
    async (item: AssistantConversationSummary) => {
      try {
        await deleteAssistantConversation(item.conversationId, { branchId });
        setConversations((prev) =>
          prev.filter((c) => c.conversationId !== item.conversationId),
        );
        if (item.conversationId === conversationId) {
          startNewConversation();
        }
      } catch (err) {
        Alert.alert('Lỗi', err instanceof Error ? err.message : 'Không thể xóa hội thoại.');
      }
    },
    [branchId, conversationId, startNewConversation],
  );

  const stopCurrentTurn = useCallback(() => {
    if (!activeTurnAbortRef.current) return;
    activeTurnAbortRef.current.abort();
    activeTurnAbortRef.current = null;
    setSending(false);
  }, []);

  const executeTurn = useCallback(
    async (payload: Omit<AssistantTurnInput, 'conversationId' | 'requestId' | 'mode'>, optimisticUserText?: string) => {
      if (sending || activeTurnAbortRef.current) return;
      const controller = new AbortController();
      activeTurnAbortRef.current = controller;
      setSending(true);
      setErrorBanner(null);
      setDraft('');
      Keyboard.dismiss();

      if (optimisticUserText) {
        setMessages((prev) => [
          ...prev,
          { role: 'user', content: optimisticUserText, createdAt: new Date().toISOString() },
        ]);
        scrollToBottom();
      }

      try {
        const turn: AssistantTurnInput = {
            conversationId,
            requestId: generateUuidV4(),
            chatModel: assistantSettings?.chatModel,
            ...(mode === 'qa' && payload.text ? { research: true, ...(deepResearch ? { deepResearch: true } : {}) } : {}),
            mode,
            ...(activeProject ? { projectId: activeProject.id } : {}),
            ...payload,
            ...(quotationOnly && { mode: 'work', moduleContext: 'quotation' }),
        };
        const deadline = Date.now() + EXPORT_WAIT_MS;
        const send = () => {
          if (!quotationOnly) return sendAssistantTurn(turn, { branchId, signal: controller.signal });
          const remaining = deadline - Date.now();
          const message = 'Trợ lý chưa phản hồi. Hãy kiểm tra lịch sử và chứng từ trước khi yêu cầu tạo lại file.';
          if (remaining <= 0) throw new ExportTimeout(message);
          return boundedRequest(signal => sendAssistantTurn(turn, { branchId, signal }),
            Math.min(120_000, remaining), message, controller.signal);
        };
        let reply = await send();
        while (reply.status === 'processing' && !controller.signal.aborted) {
          await new Promise(resolve => setTimeout(resolve, 1500));
          if (controller.signal.aborted) return;
          reply = await send();
        }

        if (controller.signal.aborted) return;

        const replyText = reply.reply || 'Đã xử lý yêu cầu.';
        const replyCreatedAt = new Date().toISOString();
        setLastReply(reply);
        setSelectedRefs({});
        setConfirmPassword('');
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: replyText,
            createdAt: replyCreatedAt,
            files: reply.files,
            sources: reply.sources,
          },
        ]);
        scrollToBottom();
        if (voiceModeRef.current && !voiceMutedRef.current && reply.reply?.trim()) {
          void speakAssistantReply(reply.reply, replyCreatedAt);
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        if (quotationOnly && err instanceof ExportTimeout) {
          setLastReply(null);
          setConfirmPassword('');
        }
        const msg =
          err instanceof Error ? err.message : 'Không thể kết nối Trợ lý ERP. Vui lòng thử lại.';
        setErrorBanner(msg);
      } finally {
        if (activeTurnAbortRef.current === controller) {
          activeTurnAbortRef.current = null;
          setSending(false);
        }
      }
    },
    [quotationOnly, activeProject, assistantSettings?.chatModel, branchId, conversationId, deepResearch, mode, scrollToBottom, sending],
  );

  const onSendText = useCallback(
    (overrideText?: string) => {
      const content = (overrideText ?? draft).trim();
      if ((!content && !attachments.length) || sending) return;
      if (!overrideText) setDraft('');
      setComposerMenuOpen(false);
      void executeTurn({ text: content || 'Phân tích nội dung tệp đính kèm.', files: attachments }, [content, ...attachments.map(file => file.name)].filter(Boolean).join('\n'));
      setAttachments([]);
    },
    [attachments, draft, executeTurn, sending],
  );

  const pickAttachments = useCallback(async () => {
    try {
      const result = await withAppLockSuspended(() => DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true }));
      if (result.canceled) return;
      const files = result.assets;
      if (files.length > 1 && (files.length > 10 || files.some(f => !/\.(png|jpe?g|webp)$/i.test(f.name) || (f.size ?? 0) > 10 * 1024 ** 2) || files.reduce((bytes, f) => bytes + (f.size ?? 0), 0) > 50 * 1024 ** 2)) {
        Alert.alert('Chọn một tài liệu hoặc tối đa 10 ảnh PNG, JPEG, WebP', 'Mỗi ảnh tối đa 10 MB, tổng tối đa 50 MB.');
        return;
      }
      setAttachments(files);
    } catch (err) {
      Alert.alert('Không chọn được tệp', err instanceof Error ? err.message : 'Vui lòng thử lại.');
    }
  }, []);

  const pickImageAttachments = useCallback(async () => {
    try {
      const result = await withAppLockSuspended(() =>
        ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          allowsMultipleSelection: true,
          selectionLimit: 10,
          quality: 0.9,
        }),
      );
      if (result.canceled || !result.assets?.length) return;
      const mapped: DocumentPicker.DocumentPickerAsset[] = result.assets.map((asset, idx) => ({
        uri: asset.uri,
        name: asset.fileName || `image-${Date.now()}-${idx + 1}.jpg`,
        mimeType: asset.mimeType || 'image/jpeg',
        size: asset.fileSize ?? undefined,
        lastModified: Date.now(),
      }));
      setAttachments(mapped);
    } catch (err) {
      Alert.alert('Không chọn được ảnh', err instanceof Error ? err.message : 'Vui lòng thử lại.');
    }
  }, []);

  const captureCameraAttachment = useCallback(async () => {
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Chưa có quyền camera', 'Hãy cho phép ERP Mobile dùng camera để chụp ảnh.');
        return;
      }
      const result = await withAppLockSuspended(() =>
        ImagePicker.launchCameraAsync({
          mediaTypes: ['images'],
          quality: 0.9,
        }),
      );
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      setAttachments([{
        uri: asset.uri,
        name: asset.fileName || `camera-${Date.now()}.jpg`,
        mimeType: asset.mimeType || 'image/jpeg',
        size: asset.fileSize ?? undefined,
        lastModified: Date.now(),
      }]);
    } catch (err) {
      Alert.alert('Không chụp được ảnh', err instanceof Error ? err.message : 'Vui lòng thử lại.');
    }
  }, []);

  const toggleVoiceRecording = useCallback(async () => {
    if (sending || transcribingVoice) return;
    if (recordingVoice) {
      try {
        await voiceRecorder.stop();
        setRecordingVoice(false);
        const uri = voiceRecorder.uri;
        await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => undefined);
        if (!uri) throw new Error('Không tìm thấy tệp ghi âm vừa tạo.');
        const extension = uri.split('?')[0].split('.').pop()?.toLowerCase();
        const mimeType = extension === 'm4a' ? 'audio/mp4' : extension === 'caf' ? 'audio/x-caf' : 'audio/mpeg';
        setTranscribingVoice(true);
        const transcript = await transcribeStudioAudio({
          uri,
          name: `voice-${Date.now()}.${extension || 'm4a'}`,
          mimeType,
        });
        const spoken = transcript?.text?.trim();
        if (spoken) {
          if (voiceModeRef.current) {
            onSendText(spoken);
          } else {
            setDraft((prev) => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken));
          }
        } else {
          Alert.alert('Không nhận diện được giọng nói', 'Hãy thử nói rõ hơn và ghi âm lại.');
        }
      } catch (err) {
        Alert.alert('Không chuyển giọng nói thành văn bản', err instanceof Error ? err.message : 'Vui lòng thử lại.');
      } finally {
        setRecordingVoice(false);
        setTranscribingVoice(false);
        await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => undefined);
      }
      return;
    }

    try {
      stopAiVoice();
      const permission = await AudioModule.requestRecordingPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Chưa có quyền micro', 'Hãy cho phép ERP Mobile dùng micro để nhập bằng giọng nói.');
        return;
      }
      setComposerMenuOpen(false);
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await voiceRecorder.prepareToRecordAsync();
      voiceRecorder.record();
      setRecordingVoice(true);
    } catch (err) {
      Alert.alert('Không thể bật micro', err instanceof Error ? err.message : 'Vui lòng kiểm tra quyền micro.');
    }
  }, [onSendText, recordingVoice, sending, stopAiVoice, transcribingVoice, voiceRecorder]);

  const onConfirmDecision = useCallback(
    (confirmed: boolean) => {
      if (!lastReply?.action || sending) return;
      if (confirmed && lastReply.action.requiresPassword && !confirmPassword.trim()) {
        Alert.alert('Cần mật khẩu xác nhận', 'Hãy nhập mật khẩu tài khoản để xác nhận thao tác.');
        return;
      }
      void executeTurn(
        {
          decision: {
            id: lastReply.action.id,
            confirmed,
            ...(confirmed && lastReply.action.requiresPassword
              ? { password: confirmPassword }
              : {}),
          },
        },
        confirmed ? `Xác nhận: ${lastReply.action.title}` : `Hủy: ${lastReply.action.title}`,
      );
    },
    [confirmPassword, executeTurn, lastReply, sending],
  );

  const toggleRefOption = useCallback((key: string, value: string, multiple: boolean) => {
    setSelectedRefs((prev) => {
      const current = prev[key] ?? [];
      if (!multiple) {
        return { ...prev, [key]: current[0] === value ? [] : [value] };
      }
      return {
        ...prev,
        [key]: current.includes(value)
          ? current.filter((v) => v !== value)
          : [...current, value],
      };
    });
  }, []);

  const onSubmitReferences = useCallback(() => {
    if (!lastReply?.referenceSelections?.length || sending) return;
    const missing = lastReply.referenceSelections.find(
      (group) => group.required && !(selectedRefs[group.key]?.length > 0),
    );
    if (missing) {
      Alert.alert('Thiếu lựa chọn', `Vui lòng chọn mục "${missing.label}".`);
      return;
    }
    const summaryLabels = lastReply.referenceSelections
      .flatMap((group) => {
        const picked = selectedRefs[group.key] ?? [];
        return group.options.filter((o) => picked.includes(o.value)).map((o) => o.label);
      })
      .join(', ');
    void executeTurn(
      { referenceSelections: Object.fromEntries(Object.entries(selectedRefs).filter(([, ids]) => ids.length)), skipReferenceKeys: lastReply.referenceSelections.filter(group => !group.required && !selectedRefs[group.key]?.length).map(group => group.key) },
      summaryLabels ? `Đã chọn: ${summaryLabels}` : 'Gửi lựa chọn',
    );
  }, [executeTurn, lastReply, selectedRefs, sending]);

  const isChatSurface = chatOnly || (!hubVisible && (activeTab === 'chat' || activeTab === 'erp'));
  const isHubSubPanel =
    !chatOnly &&
    !hubVisible &&
    activeTab !== 'chat' &&
    activeTab !== 'erp' &&
    activeTab !== 'studio' &&
    activeTab !== 'agents';
  const greetingName = user?.displayName?.trim() || '';
  const userInitial = (greetingName || 'U').slice(0, 1).toUpperCase();
  const activeDockTab: 'chat' | 'studio' | 'hub' | 'agents' = hubVisible
    ? 'hub'
    : activeTab === 'studio'
      ? 'studio'
      : activeTab === 'agents'
        ? 'agents'
        : isHubSubPanel
          ? 'hub'
          : 'chat';
  const hidePrimaryChrome =
    (!chatOnly && activeTab === 'studio' && studioSubpageOpen) ||
    (!chatOnly && activeTab === 'agents' && agentInChat);

  const renderDockNav = () => (
    <View style={styles.dockNavRow}>
      <Pressable
        accessibilityRole="tab"
        accessibilityLabel="Trò chuyện"
        accessibilityState={{ selected: activeDockTab === 'chat' }}
        disabled={sending}
        onPress={() => switchModuleTab(mode === 'work' ? 'erp' : 'chat')}
        style={[styles.dockNavBtn, activeDockTab === 'chat' && styles.dockNavBtnActive]}
      >
        <DockChatIcon size={22} active={activeDockTab === 'chat'} />
      </Pressable>
      <Pressable
        accessibilityRole="tab"
        accessibilityLabel="AI Studio"
        accessibilityState={{ selected: activeDockTab === 'studio' }}
        disabled={sending}
        onPress={() => switchModuleTab('studio')}
        style={[styles.dockNavBtn, activeDockTab === 'studio' && styles.dockNavBtnActive]}
      >
        <DockStudioIcon size={22} active={activeDockTab === 'studio'} />
      </Pressable>
      <Pressable
        accessibilityRole="tab"
        accessibilityLabel="Tiện ích AI"
        accessibilityState={{ selected: activeDockTab === 'hub' }}
        disabled={sending}
        onPress={openHub}
        style={[styles.dockNavBtn, activeDockTab === 'hub' && styles.dockNavBtnActive]}
      >
        <DockHubIcon size={21} active={activeDockTab === 'hub'} />
      </Pressable>
      <Pressable
        accessibilityRole="tab"
        accessibilityLabel="Trợ lý AI"
        accessibilityState={{ selected: activeDockTab === 'agents' }}
        disabled={sending}
        onPress={() => switchModuleTab('agents')}
        style={[styles.dockNavBtn, activeDockTab === 'agents' && styles.dockNavBtnActive]}
      >
        <DockAgentIcon size={22} active={activeDockTab === 'agents'} />
      </Pressable>
    </View>
  );

  const body = (
    <KeyboardAvoidingView
      style={[
        styles.root,
        styles.rootChat,
      ]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? (chatOnly ? 0 : 84) : 0}
    >
      {/* Top pastel aura on Chat Welcome screen */}
      {isChatSurface && messages.length === 0 ? <ChatTopAura /> : null}

      {/* Top Header */}
      {hidePrimaryChrome ? null : isHubSubPanel ? (
        <View style={styles.subPanelTopBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Quay lại Tiện ích AI"
            onPress={openHub}
            style={({ pressed }) => [styles.circleIconBtn, pressed && styles.geminiBtnPressed]}
          >
            <ArrowLeft size={20} strokeWidth={1.9} color={colors.ink} />
          </Pressable>
          <Text numberOfLines={1} style={styles.headerSectionTitle}>
            {HUB_TAB_LABELS[activeTab as HubTargetTab] ?? 'Tiện ích AI'}
          </Text>
          <View style={styles.headerAvatar}>
            <AssistantUserAvatar photoURL={user?.photoURL} initial={userInitial} imageStyle={styles.headerAvatarImage} textStyle={styles.headerAvatarText} />
          </View>
        </View>
      ) : (
        <View style={styles.mainTopBar}>
          <View style={styles.geminiTopLeft}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Mở lịch sử trò chuyện"
              disabled={sending}
              onPress={openHistory}
              hitSlop={8}
              style={({ pressed }) => [styles.circleIconBtn, pressed && styles.geminiBtnPressed]}
            >
              <MenuLinesIcon size={20} color={colors.ink} />
            </Pressable>

            {quotationOnly ? <Text style={styles.headerSectionTitle}>Trợ lý báo giá</Text> : isChatSurface ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Chọn chế độ trò chuyện"
                disabled={sending}
                onPress={() => setModeMenuOpen(true)}
                style={({ pressed }) => [styles.modeSelectorTrigger, pressed && styles.geminiBtnPressed]}
              >
                <AutoModeIcon size={22} />
                <Text style={styles.modeSelectorLabel}>
                  {activeTab === 'erp' ? 'Thao tác' : 'Trò chuyện'}
                </Text>
                <ChevronDown size={15} strokeWidth={2} color="#475569" />
              </Pressable>
            ) : hubVisible ? (
              <Text style={styles.headerSectionTitle}>Tiện ích AI</Text>
            ) : activeTab === 'agents' ? (
              <Text style={styles.headerSectionTitle}>Trợ lý AI</Text>
            ) : null}
          </View>

          <View style={styles.geminiTopRight}>
            {isChatSurface && messages.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Cuộc trò chuyện mới"
                disabled={sending}
                onPress={startNewConversation}
                style={({ pressed }) => [styles.headerAccentPill, { borderColor: colors.border }, pressed && styles.geminiBtnPressed]}
              >
                <SquarePen size={14} strokeWidth={2} color={colors.primary} />
                <Text style={styles.headerAccentPillText}>Mới</Text>
              </Pressable>
            ) : activeTab === 'studio' ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Lịch sử"
                onPress={() => openStudioTool('history')}
                style={({ pressed }) => [styles.headerAccentPill, { borderColor: colors.border }, pressed && styles.geminiBtnPressed]}
              >
                <Text style={[styles.headerAccentPillText, { color: colors.ink }]}>Lịch sử</Text>
              </Pressable>
            ) : null}

            {chatOnly && onClose ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Đóng trò chuyện"
                onPress={onClose}
                hitSlop={8}
                style={({ pressed }) => [styles.circleIconBtn, pressed && styles.geminiBtnPressed]}
              >
                <X size={20} strokeWidth={1.9} color={colors.ink} />
              </Pressable>
            ) : (
              <View style={styles.headerAvatar}>
                <AssistantUserAvatar photoURL={user?.photoURL} initial={userInitial} imageStyle={styles.headerAvatarImage} textStyle={styles.headerAvatarText} />
              </View>
            )}
          </View>
        </View>
      )}

      {!chatOnly && hubVisible ? (
        <AssistantHubPanel onSelect={(target) => switchModuleTab(target)} />
      ) : !chatOnly && activeTab === 'projects' ? (
        <ProjectsPanel
          branchId={branchId}
          onOpenProjectChat={(project) => {
            setActiveProject(project);
            startNewConversation();
            setMode('qa');
            setHubVisible(false);
            setActiveTab('chat');
          }}
        />
      ) : !chatOnly && activeTab === 'prompts' ? (
        <PromptLibraryPanel
          onUsePrompt={(promptText) => {
            startNewConversation();
            setDraft(promptText);
            setMode('qa');
            setHubVisible(false);
            setActiveTab('chat');
          }}
        />
      ) : !chatOnly && activeTab === 'studio' ? (
        <StudioPanel
          initialTool={studioInitialTool}
          onClearInitialTool={() => setStudioInitialTool(null)}
          onSubpageChange={setStudioSubpageOpen}
          onConversationHistory={onSelectHistoryCategory}
          conversationHistory={{
            items: conversations,
            loading: historyLoading,
            hasMore: Boolean(historyCursor),
            selectedId: conversationId,
            onSelect: (item) => { void selectConversation(item); },
            onLoadMore: () => { if (historyCursor) void loadHistory(historyQuery, historyMode, historyCursor); },
          }}
          userInitial={userInitial}
        />
      ) : !chatOnly && activeTab === 'notebook' ? (
        <NotebookPanel />
      ) : !chatOnly && activeTab === 'meeting' ? (
        <MeetingNotesPanel />
      ) : !chatOnly && activeTab === 'agents' ? (
        <AgentsPanel onChatModeChange={setAgentInChat} />
      ) : (
        <>
          {/* Active Project Badge */}
          {activeProject ? (
            <View style={styles.projectBanner}>
              <View style={styles.projectBannerContent}><FolderOpen size={15} color={colors.primary} /><Text numberOfLines={1} style={styles.projectBannerText}>Dự án: {activeProject.name}</Text></View>
              <Pressable onPress={() => setActiveProject(null)} hitSlop={8}>
                <X size={16} color={colors.primary} />
              </Pressable>
            </View>
          ) : null}

      {errorBanner ? (
        <PopupError error={errorBanner} />
      ) : null}

      {/* Conversation Area */}
      {loadingConversation ? (
        <View style={styles.centered}>
          <CenteredPageLoader />
        </View>
      ) : messages.length === 0 ? (
        <ScrollView
          contentContainerStyle={styles.welcomeEmptyContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Left-aligned Greeting Hero matching reference Image 0 & 6 */}
          <View style={styles.welcomeHeroRow}>
            <IgenSparkleMark size={40} />
            <View style={styles.welcomeGreetingCol}>
              <Text style={styles.welcomeSubGreeting}>
                {quotationOnly ? 'Trợ lý báo giá' : activeTab === 'erp' ? 'Trợ lý thao tác ERP' : getTimeOfDayGreeting()}
              </Text>
              <Text numberOfLines={1} style={styles.welcomeUserName}>
                {greetingName || 'iGen AI'}
              </Text>
            </View>
          </View>

          {assistantSettings?.showSuggestions !== false ? (
            <View style={styles.quickActionPillList}>
              {activeTab === 'erp'
                ? (quotationOnly ? QUOTATION_SUGGESTIONS : ACTION_SUGGESTIONS).map(({ text, Icon, iconColor }, idx) => (
                    <GradientBorderPill
                      key={text}
                      id={`erp-${idx}`}
                      onPress={() => onSendText(text)}
                    >
                      <Icon size={19} strokeWidth={1.8} color={iconColor} />
                      <Text style={styles.quickActionPillText}>{text}</Text>
                    </GradientBorderPill>
                  ))
                : CHAT_QUICK_ACTIONS.map(({ key, label, renderIcon, studioTool, prompt }) => (
                    <GradientBorderPill
                      key={key}
                      id={key}
                      onPress={() => {
                        if (studioTool && !chatOnly) {
                          openStudioTool(studioTool);
                        } else if (prompt) {
                          setDraft(prompt);
                        } else {
                          onSendText(label);
                        }
                      }}
                    >
                      {renderIcon()}
                      <Text style={styles.quickActionPillText}>{label}</Text>
                    </GradientBorderPill>
                  ))}
            </View>
          ) : null}
        </ScrollView>
      ) : (
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(_, index) => `${conversationId}-${index}`}
          contentContainerStyle={styles.messagesContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          renderItem={({ item, index }) => {
            const isUser = item.role === 'user';
            const msgKey = item.createdAt || `msg-${index}`;
            const isThisSpeaking = speakingMsgKey === msgKey && isAiSpeaking;
            const isThisVoiceLoading = speakingMsgKey === msgKey && aiVoiceLoading;
            return (
              <View style={[styles.msgRow, isUser && styles.msgRowUser]}>
                {!isUser ? (
                  <View style={styles.botLabelRow}>
                    <IgenSparkleMark size={16} />
                    <Text style={styles.botLabel}>
                      {activeTab === 'erp' ? 'iGen AI · Thao tác' : 'iGen AI'}
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={isThisSpeaking ? 'Dừng đọc giọng nói' : 'Nghe AI trả lời'}
                      hitSlop={8}
                      onPress={() => {
                        if (isThisSpeaking || isThisVoiceLoading) {
                          stopAiVoice();
                        } else {
                          void speakAssistantReply(item.content, msgKey);
                        }
                      }}
                      style={({ pressed }) => [styles.msgSpeakBtn, pressed && { opacity: 0.6 }]}
                    >
                      {isThisVoiceLoading ? (
                        <ActivityIndicator size={12} color={colors.primary} />
                      ) : isThisSpeaking ? (
                        <Square size={11} strokeWidth={2.2} color={colors.primary} fill={colors.primary} />
                      ) : (
                        <Volume2 size={14} strokeWidth={1.9} color="#64748B" />
                      )}
                    </Pressable>
                  </View>
                ) : null}
                <View style={[styles.bubble, isUser ? styles.bubbleUser : styles.bubbleBot]}>
                  {isUser ? (
                    <Text style={[styles.bubbleText, styles.bubbleTextUser]}>{item.content}</Text>
                  ) : (
                    <AssistantMessageContent content={item.content} textStyle={styles.bubbleText} />
                  )}

                  {!isUser && mode === 'work' && item.createdAt ? <Text style={styles.metaLink} onPress={() => setDetail({ kind: 'feedback', answerAt: item.createdAt! })}>Đánh giá câu trả lời</Text> : null}
                  {item.files?.length ? (
                    <View style={styles.metaBox}>
                      {item.files.map((file) => (
                        <Pressable accessibilityRole="button" key={file.id} style={styles.metaRow} onPress={async () => {
                          try {
                            const load = (signal?: AbortSignal) => apiRequest<Blob>(
                              `/chatbot/assistant/conversations/${encodeURIComponent(file.conversationId)}/files/${encodeURIComponent(file.id)}`,
                              { responseType: 'blob', signal, headers: branchId ? { 'x-branch-id': branchId } : undefined });
                            const blob = quotationOnly
                              ? await boundedRequest(load, 120_000, 'Tải file quá thời gian chờ. Hãy tải lại từ tin nhắn này.')
                              : await load();
                            if (blob.type && file.mimeType && blob.type.split(';')[0] !== file.mimeType.split(';')[0]) throw new Error('Máy chủ trả về tệp sai định dạng.');
                            await saveAndShareExport(blob, file.fileName, file.mimeType);
                          } catch (err) { Alert.alert('Không tải được tệp', err instanceof Error ? err.message : 'Vui lòng thử lại.'); }
                        }}><FileText size={13} color={colors.primary} /><Text numberOfLines={1} style={styles.metaLink}>{file.fileName}</Text></Pressable>
                      ))}
                    </View>
                  ) : null}

                  {item.sources?.length ? (
                    <View style={styles.metaBox}>
                      {item.sources.map((src, idx) => (
                        <Pressable key={`${src.url}-${idx}`} accessibilityRole="link" style={styles.metaRow} onPress={() => {
                          if (/^https?:\/\//i.test(src.url)) void Linking.openURL(src.url).catch(() => Alert.alert('Không mở được liên kết'));
                        }}><ExternalLink size={13} color={colors.primary} /><Text numberOfLines={1} style={styles.metaSource}>{src.title || src.url}</Text></Pressable>
                      ))}
                    </View>
                  ) : null}
                </View>
              </View>
            );
          }}
          ListFooterComponent={
            <View style={styles.footerWrap}>
              {sending ? <AiThinkingBubble /> : null}

              {/* Pending Action Confirmation Card */}
              {activeTab === 'erp' && !sending && lastReply?.status === 'confirmation' && lastReply.action ? (
                <Card style={styles.actionCard}>
                  <Text style={styles.actionTitle}>Xác nhận thao tác ERP</Text>
                  <Text style={styles.actionSubtitle}>{lastReply.action.title}</Text>
                  <View style={styles.actionValues}>
                    {lastReply.action.values.map((v, idx) => (
                      <View key={`${v.label}-${idx}`} style={styles.actionValueRow}>
                        <Text style={styles.actionValueLabel}>{v.label}</Text>
                        <Text style={styles.actionValueText}>{String(v.value)}</Text>
                      </View>
                    ))}
                  </View>
                  {lastReply.action.requiresPassword ? (
                    <TextInput
                      value={confirmPassword}
                      onChangeText={setConfirmPassword}
                      placeholder="Nhập mật khẩu để xác nhận..."
                      placeholderTextColor={colors.muted}
                      secureTextEntry
                      style={styles.passwordInput}
                    />
                  ) : null}
                  <View style={styles.actionButtons}>
                    <Pressable
                      onPress={() => onConfirmDecision(false)}
                      style={styles.cancelActionBtn}
                    >
                      <Text style={styles.cancelActionText}>Hủy bỏ</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => onConfirmDecision(true)}
                      style={styles.confirmActionBtn}
                    >
                      <Text style={styles.confirmActionText}>Xác nhận</Text>
                    </Pressable>
                  </View>
                </Card>
              ) : null}

              {/* Reference Selection Card */}
              {activeTab === 'erp' && !sending && lastReply?.referenceSelections?.length ? (
                <Card style={styles.actionCard}>
                  <Text style={styles.actionTitle}>Chọn thông tin tham chiếu</Text>
                  {lastReply.referenceSelections.map((group) => (
                    <View key={group.key} style={styles.refGroup}>
                      <Text style={styles.refLabel}>
                        {group.label}
                        {group.required ? ' *' : ''}
                      </Text>
                      <View style={styles.refOptions}>
                        {group.options.slice(0, 12).map((opt) => {
                          const picked = (selectedRefs[group.key] ?? []).includes(opt.value);
                          return (
                            <Pressable
                              key={opt.value}
                              onPress={() =>
                                toggleRefOption(group.key, opt.value, group.multiple)
                              }
                              style={[styles.refChip, picked && styles.refChipActive]}
                            >
                              <Text
                                numberOfLines={1}
                                style={[styles.refChipText, picked && styles.refChipTextActive]}
                              >
                                {opt.label}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                  ))}
                  {!lastReply.inputForm && <Pressable onPress={onSubmitReferences} style={styles.confirmActionBtn}>
                    <Text style={styles.confirmActionText}>Gửi lựa chọn</Text>
                  </Pressable>}
                </Card>
              ) : null}
              {activeTab === 'erp' && lastReply && <View pointerEvents={sending ? 'none' : 'auto'}>
                <ErpTurnForms key={conversationId + '-' + messages.filter(item => item.role === 'assistant').length}
                  reply={lastReply} selected={selectedRefs} submit={executeTurn} />
              </View>}
            </View>
          }
        />
      )}

      {/* Unified Floating Card Dock: Composer Pill + 4-Icon Bottom Nav */}
      <View style={[styles.floatingDockOuter, keyboardVisible && styles.floatingDockOuterKeyboard]}>
        {detail && <ConversationDetails key={conversationId} detail={detail} id={conversationId} branchId={branchId} close={() => setDetail(null)} />}
        <View style={styles.floatingDockCard}>
          {/* Rounded Gray Composer Pill (2-row layout when Deep Research is active) */}
          {deepResearch && activeTab === 'chat' ? (
            <View style={styles.composerResearchBox}>
              {attachments.length > 0 ? (
                <ComposerAttachmentPreview
                  items={attachments.map((asset) => ({ uri: asset.uri, name: asset.name, mimeType: asset.mimeType }))}
                  onRemove={(idx) => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                />
              ) : null}
              <TextInput
                maxLength={6000}
                value={draft}
                onChangeText={setDraft}
                placeholder={
                  recordingVoice
                    ? 'Đang ghi âm giọng nói...'
                    : transcribingVoice
                      ? 'Đang chuyển giọng nói thành văn bản...'
                      : quotationOnly ? 'Nhập yêu cầu báo giá hoặc dự toán...' : 'Hỏi tôi bất cứ điều gì'
                }
                placeholderTextColor={recordingVoice ? '#DC2626' : '#94A3B8'}
                multiline
                submitBehavior={assistantSettings?.enterToSend ? 'submit' : 'newline'}
                returnKeyType={assistantSettings?.enterToSend ? 'send' : 'default'}
                onSubmitEditing={() => {
                  if (assistantSettings?.enterToSend) onSendText(draft);
                }}
                editable={!sending && !recordingVoice && !transcribingVoice}
                style={styles.composerResearchInput}
              />
              <View style={styles.composerResearchBottomRow}>
                <View style={styles.composerResearchLeft}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Tùy chọn & đính kèm"
                    disabled={sending}
                    hitSlop={8}
                    style={({ pressed }) => [styles.composerPlusBtn, pressed && styles.geminiBtnPressed]}
                    onPress={() => setComposerMenuOpen((prev) => !prev)}
                  >
                    <Plus size={22} strokeWidth={1.9} color={colors.ink} />
                  </Pressable>
                  <View style={styles.composerResearchPill}>
                    <Atom size={16} strokeWidth={1.85} color={colors.ink} />
                    <Text style={styles.composerResearchPillText}>Nghiên cứu</Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Tắt Nghiên cứu sâu"
                      hitSlop={6}
                      onPress={() => setDeepResearch(false)}
                      style={({ pressed }) => [styles.composerResearchCloseCircle, pressed && { opacity: 0.6 }]}
                    >
                      <X size={12} strokeWidth={2.2} color="#334155" />
                    </Pressable>
                  </View>
                </View>

                <View style={styles.composerResearchRight}>
                  {!sending ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={recordingVoice ? 'Dừng ghi âm' : 'Nhập bằng giọng nói'}
                      disabled={transcribingVoice}
                      hitSlop={6}
                      onPress={() => void toggleVoiceRecording()}
                      style={({ pressed }) => [
                        styles.composerMicBtn,
                        recordingVoice && styles.composerMicBtnRecording,
                        pressed && styles.geminiBtnPressed,
                      ]}
                    >
                      {transcribingVoice ? (
                        <ActivityIndicator size="small" color={colors.primary} />
                      ) : recordingVoice ? (
                        <Square size={13} strokeWidth={2} color="#DC2626" fill="#DC2626" />
                      ) : (
                        <Mic size={19} strokeWidth={1.9} color="#475569" />
                      )}
                    </Pressable>
                  ) : null}

                  {sending ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Dừng phản hồi"
                      onPress={stopCurrentTurn}
                      style={({ pressed }) => [styles.geminiStopBtn, pressed && styles.geminiBtnPressed]}
                    >
                      <Square size={14} strokeWidth={1.9} color="#1F2937" />
                    </Pressable>
                  ) : (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Gửi tin nhắn"
                      disabled={!draft.trim() && !attachments.length}
                      onPress={() => onSendText()}
                      style={[
                        styles.composerSendCircle,
                        draft.trim() || attachments.length
                          ? styles.composerSendCircleReady
                          : styles.composerSendCircleIdle,
                      ]}
                    >
                      <SendPaperPlaneIcon size={18} color={colors.white} />
                    </Pressable>
                  )}
                </View>
              </View>
            </View>
          ) : (
          <View
            style={[
              styles.composerPillInner,
              (voiceModeActive || isAiSpeaking || aiVoiceLoading) && styles.composerPillVoiceGlow,
            ]}
          >
            {voiceModeActive || isAiSpeaking || aiVoiceLoading ? (
              <VoiceAuraBackdrop
                state={
                  isAiSpeaking
                    ? 'speaking'
                    : aiVoiceLoading
                      ? 'loading'
                      : recordingVoice
                        ? 'listening'
                        : 'idle'
                }
              />
            ) : null}
            {attachments.length > 0 ? (
              <View style={styles.composerAttachmentsInline}>
                <ComposerAttachmentPreview
                  items={attachments.map((asset) => ({ uri: asset.uri, name: asset.name, mimeType: asset.mimeType }))}
                  onRemove={(idx) => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                />
              </View>
            ) : null}
            <View style={styles.composerPillRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Tùy chọn & đính kèm"
              disabled={sending}
              hitSlop={8}
              style={({ pressed }) => [styles.composerPlusBtn, pressed && styles.geminiBtnPressed]}
              onPress={() => setComposerMenuOpen((prev) => !prev)}
            >
              <Plus size={22} strokeWidth={1.9} color={colors.ink} />
            </Pressable>

            <TextInput
              maxLength={6000}
              value={draft}
              onChangeText={setDraft}
              placeholder={
                recordingVoice
                  ? 'Đang nghe bạn nói...'
                  : transcribingVoice
                    ? 'Đang chuyển giọng nói...'
                    : aiVoiceLoading
                      ? 'AI đang chuẩn bị giọng nói...'
                      : isAiSpeaking
                        ? 'AI đang trả lời...'
                        : voiceModeActive
                          ? 'Nói hoặc hỏi trợ lý...'
                          : quotationOnly ? 'Nhập yêu cầu báo giá hoặc dự toán...' : activeTab === 'erp'
                            ? 'Yêu cầu thao tác ERP...'
                            : 'Hỏi tôi bất cứ điều gì'
              }
              placeholderTextColor={
                recordingVoice
                  ? '#DC2626'
                  : isAiSpeaking || aiVoiceLoading
                    ? '#1D4ED8'
                    : '#94A3B8'
              }
              multiline
              submitBehavior={assistantSettings?.enterToSend ? 'submit' : 'newline'}
              returnKeyType={assistantSettings?.enterToSend ? 'send' : 'default'}
              onSubmitEditing={() => {
                if (assistantSettings?.enterToSend) onSendText(draft);
              }}
              editable={!sending && !recordingVoice && !transcribingVoice}
              style={styles.composerPillInput}
            />

            {!sending ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={recordingVoice ? 'Dừng ghi âm' : 'Nhập bằng giọng nói'}
                disabled={transcribingVoice}
                hitSlop={6}
                onPress={() => void toggleVoiceRecording()}
                style={({ pressed }) => [
                  styles.composerMicBtn,
                  recordingVoice && styles.composerMicBtnRecording,
                  pressed && styles.geminiBtnPressed,
                ]}
              >
                {transcribingVoice ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : recordingVoice ? (
                  <Square size={13} strokeWidth={2} color="#DC2626" fill="#DC2626" />
                ) : (
                  <Mic size={19} strokeWidth={1.9} color={voiceModeActive ? '#0F172A' : '#475569'} />
                )}
              </Pressable>
            ) : null}

            {sending ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Dừng phản hồi"
                onPress={stopCurrentTurn}
                style={({ pressed }) => [styles.geminiStopBtn, pressed && styles.geminiBtnPressed]}
              >
                <Square size={14} strokeWidth={1.9} color="#1F2937" />
              </Pressable>
            ) : draft.trim() || attachments.length ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Gửi tin nhắn"
                onPress={() => onSendText()}
                style={[styles.composerSendCircle, styles.composerSendCircleReady]}
              >
                <SendPaperPlaneIcon size={18} color={colors.white} />
              </Pressable>
            ) : voiceModeActive || isAiSpeaking || aiVoiceLoading ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Tắt chế độ giọng nói"
                onPress={() => {
                  stopAiVoice();
                  setVoiceModeActive(false);
                }}
                style={({ pressed }) => [styles.composerVoiceExitBtn, pressed && styles.geminiBtnPressed]}
              >
                <X size={20} strokeWidth={2} color="#0F172A" />
              </Pressable>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Trò chuyện bằng giọng nói"
                onPress={() => {
                  setVoiceMuted(false);
                  setVoiceModeActive(true);
                }}
                style={({ pressed }) => [styles.composerVoiceLiveBtn, pressed && styles.geminiBtnPressed]}
              >
                <VoiceLiveWaveIcon size={20} color="#0F172A" />
              </Pressable>
            )}
            </View>
          </View>
          )}

          {/* 4-Tab Floating Navigation Row (inside same card on Chat) */}
          {!chatOnly && !keyboardVisible ? renderDockNav() : null}
        </View>
      </View>
        </>
      )}

      {/* Standalone 4-Tab Floating Bar on Studio Home, Tiện ích Hub & Trợ lý AI */}
      {!chatOnly && !isChatSurface && !isHubSubPanel && !hidePrimaryChrome && !keyboardVisible ? (
        <View style={styles.standaloneDockOuter}>
          <View style={styles.standaloneDockCard}>{renderDockNav()}</View>
        </View>
      ) : null}

      {/* Plus (+) Bottom Sheet (Gemini style, flat without shadow) */}
      <Modal
        visible={composerMenuOpen}
        transparent
        statusBarTranslucent
        animationType="slide"
        onRequestClose={() => setComposerMenuOpen(false)}
      >
        <Pressable style={styles.plusSheetBackdrop} onPress={() => setComposerMenuOpen(false)}>
          <Pressable
            style={[styles.plusSheetCard, { paddingBottom: Math.max(insets.bottom, 20) + 12 }]}
            onPress={() => {}}
          >
            <View style={styles.plusSheetHandle} />

            {/* Top quick-attach tiles: Ảnh, Camera, Tệp */}
            <View style={styles.plusQuickRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Chọn ảnh từ thư viện"
                onPress={() => {
                  setComposerMenuOpen(false);
                  setTimeout(() => { void pickImageAttachments(); }, 150);
                }}
                style={({ pressed }) => [[styles.plusQuickTile, pressed && styles.plusQuickTilePressed], fileUploadStyles.button]}
              >
                <ImageIcon size={22} strokeWidth={1.8} color={FILE_UPLOAD_COLOR} />
                <Text style={[styles.plusQuickLabel, fileUploadStyles.text]}>Ảnh</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Chụp ảnh bằng camera"
                onPress={() => {
                  setComposerMenuOpen(false);
                  setTimeout(() => { void captureCameraAttachment(); }, 150);
                }}
                style={({ pressed }) => [[styles.plusQuickTile, pressed && styles.plusQuickTilePressed], fileUploadStyles.button]}
              >
                <Camera size={22} strokeWidth={1.8} color={FILE_UPLOAD_COLOR} />
                <Text style={[styles.plusQuickLabel, fileUploadStyles.text]}>Camera</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Chọn tệp đính kèm"
                onPress={() => {
                  setComposerMenuOpen(false);
                  setTimeout(() => { void pickAttachments(); }, 150);
                }}
                style={({ pressed }) => [[styles.plusQuickTile, pressed && styles.plusQuickTilePressed], fileUploadStyles.button]}
              >
                <Paperclip size={22} strokeWidth={1.8} color={FILE_UPLOAD_COLOR} />
                <Text style={[styles.plusQuickLabel, fileUploadStyles.text]}>Tệp</Text>
              </Pressable>
            </View>

            {/* Tool rows */}
            <View style={styles.plusToolList}>
              {!chatOnly ? (
                <>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Tạo hình ảnh"
                    onPress={() => {
                      setComposerMenuOpen(false);
                      openStudioTool('image');
                    }}
                    style={({ pressed }) => [styles.plusToolRow, pressed && styles.plusToolRowPressed]}
                  >
                    <ImageIcon size={21} strokeWidth={1.75} color={colors.ink} />
                    <View style={styles.plusToolCopy}>
                      <Text style={styles.plusToolTitle}>Tạo hình ảnh</Text>
                      <Text style={styles.plusToolSub}>Trực quan hóa và chỉnh sửa</Text>
                    </View>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Tạo video"
                    onPress={() => {
                      setComposerMenuOpen(false);
                      openStudioTool('video');
                    }}
                    style={({ pressed }) => [styles.plusToolRow, pressed && styles.plusToolRowPressed]}
                  >
                    <Film size={21} strokeWidth={1.75} color={colors.ink} />
                    <View style={styles.plusToolCopy}>
                      <Text style={styles.plusToolTitle}>Tạo video</Text>
                      <Text style={styles.plusToolSub}>Hiện thực hóa ý tưởng</Text>
                    </View>
                  </Pressable>
                </>
              ) : null}
              {activeTab === 'chat' ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Nghiên cứu sâu"
                  onPress={() => {
                    setDeepResearch((prev) => !prev);
                    setComposerMenuOpen(false);
                  }}
                  style={({ pressed }) => [styles.plusToolRow, pressed && styles.plusToolRowPressed]}
                >
                  <Atom size={21} strokeWidth={1.75} color={colors.ink} />
                  <View style={styles.plusToolCopy}>
                    <Text style={styles.plusToolTitle}>Nghiên cứu sâu</Text>
                    <Text style={styles.plusToolSub}>Nhận báo cáo chi tiết</Text>
                  </View>
                  {deepResearch ? <Check size={18} strokeWidth={2} color={colors.ink} /> : null}
                </Pressable>
              ) : null}
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Floating Mode Dropdown Popover (Gemini style) */}
      <Modal
        visible={modeMenuOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setModeMenuOpen(false)}
      >
        <Pressable style={styles.modePopoverBackdrop} onPress={() => setModeMenuOpen(false)}>
          <Pressable style={styles.modePopoverCard} onPress={() => {}}>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setModeMenuOpen(false);
                switchModuleTab('chat');
              }}
              style={({ pressed }) => [
                styles.modePopoverItem,
                pressed && styles.modePopoverItemPressed,
              ]}
            >
              <View style={styles.modePopoverIconCol}>
                {activeTab === 'chat' ? <Check size={17} strokeWidth={2} color={colors.ink} /> : null}
              </View>
              <View style={styles.modePopoverCopy}>
                <Text style={styles.modePopoverTitle}>Trò chuyện</Text>
                <Text style={styles.modePopoverSub}>Hỏi đáp chung, giải thích & soạn nội dung</Text>
              </View>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setModeMenuOpen(false);
                switchModuleTab('erp');
              }}
              style={({ pressed }) => [
                styles.modePopoverItem,
                pressed && styles.modePopoverItemPressed,
              ]}
            >
              <View style={styles.modePopoverIconCol}>
                {activeTab === 'erp' ? <Check size={17} strokeWidth={2} color={colors.ink} /> : null}
              </View>
              <View style={styles.modePopoverCopy}>
                <Text style={styles.modePopoverTitle}>Thao tác</Text>
                <Text style={styles.modePopoverSub}>Thực hiện nghiệp vụ & cập nhật dữ liệu ERP</Text>
              </View>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Full-screen Gemini-style History Modal */}
      <Modal
        visible={historyOpen}
        statusBarTranslucent
        animationType="fade"
        onRequestClose={() => {
          setHistoryActionItem(null);
          setHistorySearchOpen(false);
          setHistoryOpen(false);
        }}
      >
        <View style={styles.historyModalRoot}>
          <Screen backgroundColor={colors.white} edges={['top', 'left', 'right']}>
            <View style={styles.historyScreen}>
              {/* Top Bar: iGen AI + Search + Close */}
              <View style={styles.historyTopBar}>
                {historySearchOpen ? (
                  <View style={styles.historyInlineSearchWrap}>
                    <Search size={18} strokeWidth={1.6} color="#64748B" />
                    <TextInput
                      value={historySearch}
                      onChangeText={setHistorySearch}
                      onSubmitEditing={() => {
                        void loadHistory(historySearch, historyMode);
                      }}
                      placeholder="Tìm cuộc trò chuyện..."
                      placeholderTextColor="#94A3B8"
                      autoFocus
                      returnKeyType="search"
                      style={styles.historyInlineSearchInput}
                    />
                    {historySearch ? (
                      <Pressable
                        hitSlop={8}
                        onPress={() => {
                          setHistorySearch('');
                          void loadHistory('', historyMode);
                        }}
                      >
                        <X size={17} strokeWidth={1.7} color="#64748B" />
                      </Pressable>
                    ) : null}
                  </View>
                ) : (
                  <Text style={styles.historyBrand}>iGen AI</Text>
                )}

                <View style={styles.historyTopActions}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Tìm lịch sử"
                    hitSlop={10}
                    onPress={() => {
                      if (historySearchOpen) {
                        void loadHistory(historySearch, historyMode);
                      } else {
                        setHistorySearchOpen(true);
                      }
                    }}
                    style={({ pressed }) => [styles.historyIconBtn, pressed && styles.geminiBtnPressed]}
                  >
                    <Search size={20} strokeWidth={1.4} color="#334155" />
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Đóng lịch sử"
                    hitSlop={10}
                    onPress={() => {
                      setHistoryActionItem(null);
                      setHistorySearchOpen(false);
                      setHistoryOpen(false);
                    }}
                    style={({ pressed }) => [styles.historyIconBtn, pressed && styles.geminiBtnPressed]}
                  >
                    <X size={21} strokeWidth={1.4} color="#334155" />
                  </Pressable>
                </View>
              </View>

              {!quotationOnly && <CenteringChipBar
                items={[
                  { key: 'qa', label: 'Trò chuyện' },
                  { key: 'work', label: 'Thao tác' },
                ]}
                activeKey={historyMode}
                onSelect={onSelectHistoryCategory}
                style={{ marginBottom: 8 }}
              />}

              {/* Clean minimalist conversation list */}
              {historyLoading ? (
                <View style={styles.historyLoadingWrap}>
                  <ActivityIndicator size="small" color={colors.primary} />
                </View>
              ) : (
                <ScrollView
                  style={styles.historyListFlex}
                  contentContainerStyle={styles.historyListContent}
                  showsVerticalScrollIndicator={false}
                >
                  {conversations.map((item) => {
                    const active = item.conversationId === conversationId;
                    return (
                      <Pressable
                        key={item.conversationId}
                        accessibilityRole="button"
                        onPress={() => {
                          setHistorySearchOpen(false);
                          void selectConversation(item);
                        }}
                        onLongPress={() => setHistoryActionItem(item)}
                        delayLongPress={260}
                        style={({ pressed }) => [
                          styles.historyItemRow,
                          active && styles.historyItemRowActive,
                          pressed && styles.historyItemRowPressed,
                        ]}
                      >
                        <Text
                          numberOfLines={1}
                          style={[styles.historyItemTitle, active && styles.historyItemTitleActive]}
                        >
                          {item.title || 'Cuộc trò chuyện'}
                        </Text>
                      </Pressable>
                    );
                  })}
                  {historyCursor && <Text style={styles.metaLink} onPress={() => void loadHistory(historyQuery, historyMode, historyCursor)}>Tải thêm hội thoại</Text>}
                  {!conversations.length && !historyCursor ? (
                    <Text style={styles.emptyHistoryText}>
                      {historyMode === 'qa'
                        ? 'Chưa có lịch sử trò chuyện nào.'
                        : 'Chưa có lịch sử thao tác ERP nào.'}
                    </Text>
                  ) : null}
                </ScrollView>
              )}

              {/* Bottom user profile footer (respects safe-area above Android nav bar) */}
              <View
                style={[
                  styles.historyFooter,
                  { paddingBottom: Math.max(insets.bottom, 12) + 8 },
                ]}
              >
                <View style={styles.historyUserRow}>
                  <View style={styles.historyAvatarRing}>
                    <View style={styles.historyAvatarInner}>
                      <AssistantUserAvatar photoURL={user?.photoURL} initial={userInitial} imageStyle={styles.headerAvatarImage} textStyle={styles.historyAvatarInitial} />
                    </View>
                  </View>
                  <View style={styles.historyUserCopy}>
                    <Text numberOfLines={1} style={styles.historyUserName}>
                      {greetingName || 'Người dùng ERP'}
                    </Text>
                    <Text numberOfLines={1} style={styles.historyUserBadge}>
                      {historyMode === 'qa' ? 'TRÒ CHUYỆN' : 'THAO TÁC ERP'}
                    </Text>
                  </View>
                </View>
              </View>
            </View>
          </Screen>

          {/* Long-press Bottom Action Sheet covering full screen edge-to-edge */}
          {historyActionItem ? (
            <Pressable
              style={styles.historySheetOverlay}
              onPress={() => setHistoryActionItem(null)}
            >
              <Pressable
                style={[
                  styles.historyActionSheet,
                  { paddingBottom: Math.max(insets.bottom, 14) + 10 },
                ]}
                onPress={() => {}}
              >
                <View style={styles.historySheetHandle} />
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    const target = historyActionItem;
                    setHistoryActionItem(null);
                    setHistorySearchOpen(false);
                    void selectConversation(target);
                  }}
                  style={({ pressed }) => [
                    styles.historySheetItem,
                    pressed && styles.historySheetItemPressed,
                  ]}
                >
                  <MessageSquare size={19} strokeWidth={1.6} color={colors.ink} />
                  <Text style={styles.historySheetItemText}>Mở cuộc trò chuyện</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    const target = historyActionItem;
                    setHistoryActionItem(null);
                    void onDeleteConversation(target);
                  }}
                  style={({ pressed }) => [
                    styles.historySheetItem,
                    pressed && styles.historySheetItemPressed,
                  ]}
                >
                  <Trash2 size={19} strokeWidth={1.6} color={colors.ink} />
                  <Text style={styles.historySheetItemText}>Xóa</Text>
                </Pressable>
              </Pressable>
            </Pressable>
          ) : null}
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );

  return embedded ? (
    body
  ) : (
    <Screen
      backgroundColor={colors.white}
      edges={chatOnly ? ['top', 'bottom', 'left', 'right'] : ['top', 'left', 'right']}
    >
      {body}
    </Screen>
  );
}

export function EmbeddedErpAssistantScreen() {
  return <ErpAssistantScreen embedded />;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  rootChat: { backgroundColor: colors.white },
  geminiTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 10,
    backgroundColor: colors.white,
  },
  geminiTopLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  geminiTopRight: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    gap: 6,
  },
  geminiIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  geminiBtnPressed: {
    opacity: 0.6,
  },
  geminiBrandTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 4,
    paddingHorizontal: 4,
  },
  geminiBrandTitle: {
    color: colors.ink,
    fontSize: 17,
    fontWeight: '500',
    letterSpacing: -0.2,
  },
  geminiBrandMode: {
    color: '#64748B',
    fontSize: 16,
    fontWeight: '400',
  },
  geminiEmptyContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 26,
    paddingBottom: 24,
  },
  geminiHero: {
    alignItems: 'center',
    marginBottom: 42,
    gap: 16,
  },
  geminiGreeting: {
    color: colors.ink,
    fontSize: 25,
    lineHeight: 34,
    fontWeight: '400',
    textAlign: 'center',
    letterSpacing: -0.3,
  },
  geminiSuggestions: {
    gap: 18,
    paddingHorizontal: 4,
  },
  geminiSuggestionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingVertical: 4,
  },
  geminiSuggestionPressed: {
    opacity: 0.55,
  },
  geminiSuggestionIcon: {
    width: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  geminiSuggestionText: {
    flex: 1,
    color: '#1E293B',
    fontSize: 14.5,
    lineHeight: 20.5,
    fontWeight: '400',
  },
  geminiBottomDock: {
    paddingTop: 14,
    paddingBottom: 14,
    paddingHorizontal: 16,
    gap: 12,
  },
  geminiBottomDockKeyboard: {
    paddingTop: 8,
    paddingBottom: 10,
  },
  modeToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  modeToggleBtn: {
    paddingHorizontal: 18,
    paddingVertical: 7,
    borderRadius: 99,
  },
  modeToggleBtnActive: {
    backgroundColor: colors.white,
    shadowColor: '#0F172A',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  modeToggleText: {
    color: '#475569',
    fontSize: 13.5,
    fontWeight: '400',
  },
  modeToggleTextActive: {
    color: colors.ink,
    fontWeight: '500',
  },
  geminiComposerPill: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    backgroundColor: colors.white,
    borderRadius: 28,
    paddingLeft: 10,
    paddingRight: 8,
    paddingVertical: 7,
    gap: 6,
    shadowColor: '#0F172A',
    shadowOpacity: 0.09,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 4 },
    elevation: 5,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E5ECF6',
  },
  geminiPlusBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  geminiInput: {
    flex: 1,
    minHeight: 36,
    maxHeight: 112,
    paddingHorizontal: 4,
    paddingVertical: 7,
    fontSize: 15,
    color: colors.ink,
    fontWeight: '400',
  },
  geminiSendBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  geminiSendBtnIdle: {
    backgroundColor: '#E8F2FF',
  },
  geminiSendBtnReady: {
    backgroundColor: colors.primary,
  },
  geminiStopBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F1F3F5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modePopoverBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.12)',
  },
  modePopoverCard: {
    position: 'absolute',
    top: 62,
    left: 24,
    right: 24,
    maxWidth: 300,
    backgroundColor: colors.white,
    borderRadius: 20,
    paddingVertical: 10,
    shadowColor: '#0F172A',
    shadowOpacity: 0.14,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E8EEF6',
  },
  modePopoverItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
  },
  modePopoverItemPressed: {
    backgroundColor: '#F4F8FF',
  },
  modePopoverIconCol: {
    width: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modePopoverCopy: {
    flex: 1,
    gap: 2,
  },
  modePopoverTitle: {
    color: colors.ink,
    fontSize: 15,
    fontWeight: '500',
  },
  modePopoverSub: {
    color: '#64748B',
    fontSize: 12.5,
    fontWeight: '400',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 8,
    gap: 10,
  },
  topCopy: { flex: 1 },
  eyebrow: { color: colors.primary, fontSize: 9, fontWeight: '800', letterSpacing: 1.1 },
  title: { color: colors.ink, fontSize: 23, fontWeight: '800', marginTop: 3 },
  topActions: { flexDirection: 'row', gap: 7 },
  headerBtn: {
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
  },
  headerBtnText: { color: colors.ink, fontSize: 11, fontWeight: '700' },
  headerBtnPrimary: { backgroundColor: colors.primary, borderColor: colors.primary },
  headerBtnPrimaryContent: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  headerBtnPrimaryText: { color: colors.white, fontSize: 11, fontWeight: '700' },
  moduleTabsScroll: { flexGrow: 0, marginBottom: 10 },
  moduleTabsRow: { paddingHorizontal: 18, gap: 7 },
  moduleTabPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 99,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  moduleTabPillActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  moduleTabText: { color: colors.ink, fontSize: 11, fontWeight: '700' },
  moduleTabTextActive: { color: colors.white },
  projectBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 18,
    marginBottom: 8,
    backgroundColor: '#EAF2FF',
    borderColor: '#BFD7FF',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 7,
    gap: 8,
  },
  projectBannerText: { color: colors.primary, fontSize: 11, fontWeight: '700', flex: 1 },
  projectBannerContent: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 7 },
  errorStrip: {
    marginHorizontal: 18,
    marginBottom: 8,
    backgroundColor: '#FFF5F5',
    borderColor: '#FAD4D4',
    borderWidth: 1,
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  errorStripText: { color: '#B91C1C', fontSize: 11, lineHeight: 16 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  stateText: { color: colors.muted, fontSize: 11 },
  emptyContent: { paddingHorizontal: 18, paddingBottom: 20 },
  assistantCard: {
    alignItems: 'center',
    padding: 20,
    marginTop: 8,
    backgroundColor: '#EEF4FF',
    borderColor: '#DDE9FF',
  },
  assistantIcon: {
    width: 50,
    height: 50,
    borderRadius: 17,
    backgroundColor: '#DCE8FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  assistantTitle: { color: colors.ink, fontSize: 15, fontWeight: '800', marginTop: 10 },
  assistantText: {
    color: colors.muted,
    fontSize: 11,
    lineHeight: 17,
    textAlign: 'center',
    marginTop: 6,
    maxWidth: 280,
  },
  sectionTitle: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: '800',
    marginTop: 20,
    marginBottom: 10,
  },
  suggestions: { gap: 8 },
  suggestion: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 13,
    paddingVertical: 12,
  },
  suggestionText: { color: colors.ink, fontSize: 11, fontWeight: '600', flex: 1 },
  messagesContent: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 18, gap: 16 },
  msgRow: { alignItems: 'flex-start', maxWidth: '94%' },
  msgRowUser: { alignSelf: 'flex-end', alignItems: 'flex-end', maxWidth: '84%' },
  botLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  botLabel: { color: '#475569', fontSize: 12, fontWeight: '500' },
  bubble: { borderRadius: 20, paddingHorizontal: 15, paddingVertical: 10, maxWidth: '100%' },
  bubbleBot: { backgroundColor: 'transparent', paddingHorizontal: 2, paddingVertical: 2 },
  bubbleUser: { backgroundColor: '#EDF4FF' },
  bubbleText: { color: colors.ink, fontSize: 14.5, lineHeight: 22, fontWeight: '400' },
  bubbleTextUser: { color: colors.ink },
  metaBox: {
    marginTop: 8,
    paddingTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    gap: 4,
  },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metaLink: { flex: 1, color: colors.primary, fontSize: 11, fontWeight: '700' },
  metaSource: { color: colors.muted, fontSize: 10 },
  footerWrap: { gap: 10, marginTop: 8 },
  thinkingGlowStage: {
    width: 82,
    height: 54,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: -8,
    marginTop: -2,
    overflow: 'visible',
  },
  thinkingOuterHaloWrap: {
    position: 'absolute',
    width: 94,
    height: 94,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thinkingBubbleSolid: {
    width: 62,
    height: 38,
    borderRadius: 19,
    borderTopLeftRadius: 6,
    backgroundColor: colors.white,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4.5,
  },
  thinkingDot: {
    width: 4.5,
    height: 4.5,
    borderRadius: 2.25,
    backgroundColor: '#111827',
  },
  actionCard: {
    padding: 14,
    backgroundColor: '#F8FBFF',
    borderColor: '#CFE0FF',
    gap: 10,
  },
  actionTitle: { color: colors.primary, fontSize: 12, fontWeight: '800' },
  actionSubtitle: { color: colors.ink, fontSize: 13, fontWeight: '700' },
  actionValues: { gap: 6 },
  actionValueRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    paddingBottom: 5,
  },
  actionValueLabel: { color: colors.muted, fontSize: 11 },
  actionValueText: { color: colors.ink, fontSize: 11, fontWeight: '700', flexShrink: 1, textAlign: 'right' },
  passwordInput: {
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 8,
    fontSize: 12,
    color: colors.ink,
  },
  actionButtons: { flexDirection: 'row', gap: 8 },
  cancelActionBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: 11,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelActionText: { color: colors.ink, fontSize: 12, fontWeight: '700' },
  confirmActionBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: 11,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmActionText: { color: colors.white, fontSize: 12, fontWeight: '700' },
  refGroup: { gap: 6 },
  refLabel: { color: colors.ink, fontSize: 11, fontWeight: '700' },
  refOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  refChip: {
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  refChipActive: { backgroundColor: '#EAF2FF', borderColor: colors.primary },
  refChipText: { color: colors.ink, fontSize: 11 },
  refChipTextActive: { color: colors.primary, fontWeight: '700' },
  composerWrap: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: colors.white,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  input: {
    flex: 1,
    minHeight: 40,
    maxHeight: 110,
    backgroundColor: colors.background,
    borderRadius: 14,
    paddingHorizontal: 13,
    paddingVertical: 9,
    fontSize: 13,
    color: colors.ink,
  },
  sendButton: {
    width: 40,
    height: 40,
    borderRadius: 13,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendButtonDisabled: { opacity: 0.45 },

  // Full-screen Gemini-style History modal
  historyModalRoot: {
    flex: 1,
    backgroundColor: colors.white,
  },
  historyScreen: {
    flex: 1,
    backgroundColor: colors.white,
  },
  historyTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 6,
    paddingBottom: 10,
    gap: 10,
  },
  historyBrand: {
    color: colors.ink,
    fontSize: 19,
    fontWeight: '400',
    letterSpacing: -0.2,
  },
  historyInlineSearchWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F3F6FA',
    borderRadius: 99,
    borderWidth: 1,
    borderColor: '#DCE5F2',
    paddingHorizontal: 14,
    height: 40,
    gap: 8,
  },
  historyInlineSearchInput: {
    flex: 1,
    fontSize: 13.5,
    color: '#111827',
    paddingVertical: 0,
  },
  historyTopActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  historyIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  historyLoadingWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  historyListFlex: {
    flex: 1,
  },
  historyListContent: {
    paddingTop: 4,
    paddingBottom: 24,
  },
  historyItemRow: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 10,
    marginHorizontal: 8,
  },
  historyItemRowActive: {
    backgroundColor: '#F3F5F8',
  },
  historyItemRowPressed: {
    backgroundColor: '#F4F7FB',
  },
  historyItemTitle: {
    color: '#2B3445',
    fontSize: 14.5,
    lineHeight: 21,
    fontWeight: '400',
  },
  historyItemTitleActive: {
    color: '#111827',
    fontWeight: '400',
  },
  emptyHistoryText: {
    color: colors.muted,
    fontSize: 13.5,
    fontWeight: '400',
    textAlign: 'center',
    paddingVertical: 48,
  },
  historyFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#F0F3F7',
    backgroundColor: colors.white,
  },
  historyUserRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  historyAvatarRing: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    padding: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  historyAvatarInner: {
    width: '100%',
    height: '100%',
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  historyAvatarInitial: {
    color: '#334155',
    fontSize: 14,
    fontWeight: '400',
  },
  historyUserCopy: {
    flex: 1,
    gap: 1,
  },
  historyUserName: {
    color: colors.ink,
    fontSize: 15,
    fontWeight: '400',
  },
  historyUserBadge: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: '400',
    letterSpacing: 0.4,
  },
  historySheetOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.34)',
    justifyContent: 'flex-end',
  },
  historyActionSheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 10,
    paddingHorizontal: 10,
  },
  historySheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 99,
    backgroundColor: '#94A3B8',
    alignSelf: 'center',
    marginBottom: 10,
  },
  historySheetItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderRadius: 14,
  },
  historySheetItemPressed: {
    backgroundColor: '#F3F6FA',
  },
  historySheetItemText: {
    color: colors.ink,
    fontSize: 15.5,
    fontWeight: '400',
  },
  // --- New iGen AI Reference Redesign Styles ---
  chatTopAuraWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 280,
  },
  mainTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 10,
    backgroundColor: 'transparent',
  },
  subPanelTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 10,
    gap: 10,
    backgroundColor: colors.white,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E6ECF5',
  },
  circleIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.88)',
    borderWidth: 1,
    borderColor: '#E6ECF5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeSelectorTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 6,
  },
  modeSelectorBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#EAF2FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeSelectorLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.ink,
  },
  headerSectionTitle: {
    flexShrink: 1,
    fontSize: 20,
    fontWeight: '800',
    color: colors.ink,
    letterSpacing: -0.3,
  },
  headerAccentPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderWidth: 1,
    borderColor: '#DBEAFE',
    borderRadius: 99,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  headerAccentPillText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: colors.primary,
  },
  headerAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: '#1E3A5F',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerAvatarImage: {
    width: '100%',
    height: '100%',
  },
  headerAvatarText: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '700',
  },
  welcomeEmptyContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 24,
    gap: 32,
  },
  welcomeHeroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  welcomeGreetingCol: {
    flex: 1,
    gap: 2,
  },
  welcomeSubGreeting: {
    fontSize: 16,
    fontWeight: '500',
    color: '#64748B',
  },
  welcomeUserName: {
    fontSize: 26,
    lineHeight: 33,
    fontWeight: '800',
    color: colors.ink,
    letterSpacing: -0.4,
  },
  quickActionPillList: {
    gap: 12,
    alignItems: 'flex-start',
  },
  quickActionPillOuter: {
    borderRadius: 99,
    padding: 1.4,
    overflow: 'hidden',
    position: 'relative',
  },
  quickActionPillBorderBg: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  quickActionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.white,
    borderRadius: 99,
    paddingHorizontal: 18,
    paddingVertical: 13,
  },
  quickActionPillPressed: {
    backgroundColor: '#F4F8FF',
  },
  quickActionPillText: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.ink,
  },
  floatingDockOuter: {
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 10,
    backgroundColor: 'transparent',
    gap: 6,
  },
  floatingDockOuterKeyboard: {
    paddingBottom: 8,
  },
  attachmentsRow: {
    flexGrow: 0,
  },
  attachmentsContent: {
    gap: 6,
    paddingHorizontal: 2,
  },
  attachmentChip: {
    backgroundColor: '#EFF6FF',
    borderRadius: 99,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: '#DBEAFE',
  },
  attachmentChipText: {
    fontSize: 12,
    color: colors.primary,
    fontWeight: '600',
    maxWidth: 180,
  },
  floatingDockCard: {
    backgroundColor: colors.white,
    borderRadius: 26,
    padding: 10,
    gap: 10,
    borderWidth: 1,
    borderColor: '#E5ECF6',
  },
  composerPillInner: {
    backgroundColor: 'transparent',
    borderRadius: 24,
    paddingLeft: 8,
    paddingRight: 6,
    paddingVertical: 6,
    gap: 6,
    position: 'relative',
  },
  composerAttachmentsInline: {
    paddingLeft: 4,
    paddingRight: 4,
    paddingTop: 4,
  },
  composerPillRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 6,
  },
  composerPillVoiceGlow: {
    backgroundColor: '#FFFFFF',
    borderRadius: 28,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    shadowColor: '#2563EB',
    shadowOpacity: 0.28,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  composerVoiceLiveBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#E8F1FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  composerVoiceExitBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  msgSpeakBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 2,
  },
  composerPlusBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  composerPlusBtnActive: {
    backgroundColor: '#EAF2FF',
  },
  composerMicBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  composerMicBtnRecording: {
    backgroundColor: '#FEE2E2',
  },
  plusSheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.35)',
    justifyContent: 'flex-end',
  },
  plusSheetCard: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 18,
    paddingTop: 10,
  },
  plusSheetHandle: {
    width: 38,
    height: 4,
    borderRadius: 99,
    backgroundColor: '#CBD5E1',
    alignSelf: 'center',
    marginBottom: 16,
  },
  plusQuickRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 14,
  },
  plusQuickTile: {
    flex: 1,
    height: 86,
    borderRadius: 26,
    backgroundColor: '#F4F4F6',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  plusQuickTilePressed: {
    backgroundColor: '#E5E7EB',
  },
  plusQuickLabel: {
    fontSize: 13.5,
    fontWeight: '400',
    color: colors.ink,
  },
  plusToolList: {
    gap: 2,
  },
  plusToolRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 8,
    paddingVertical: 12,
    borderRadius: 14,
  },
  plusToolRowPressed: {
    backgroundColor: '#F3F4F6',
  },
  plusToolCopy: {
    flex: 1,
    gap: 2,
  },
  plusToolTitle: {
    fontSize: 15.5,
    fontWeight: '400',
    color: colors.ink,
  },
  plusToolSub: {
    fontSize: 13,
    fontWeight: '400',
    color: '#64748B',
  },
  composerResearchBox: {
    backgroundColor: 'transparent',
    borderRadius: 24,
    paddingHorizontal: 10,
    paddingTop: 10,
    paddingBottom: 8,
    gap: 10,
  },
  composerResearchInput: {
    minHeight: 36,
    maxHeight: 108,
    paddingHorizontal: 6,
    paddingVertical: 2,
    fontSize: 15.5,
    color: colors.ink,
    fontWeight: '400',
  },
  composerResearchBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  composerResearchLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  composerResearchRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  composerResearchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: '#E5E7EB',
    borderRadius: 99,
    paddingLeft: 12,
    paddingRight: 7,
    height: 36,
  },
  composerResearchPillText: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: '400',
  },
  composerResearchCloseCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  composerPillInput: {
    flex: 1,
    minHeight: 36,
    maxHeight: 108,
    paddingHorizontal: 4,
    paddingVertical: 7,
    fontSize: 15.5,
    color: colors.ink,
    fontWeight: '400',
  },
  composerSendCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  composerSendCircleReady: {
    backgroundColor: colors.primary,
  },
  composerSendCircleIdle: {
    backgroundColor: '#93C5FD',
  },
  dockNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  dockNavBtn: {
    flex: 1,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dockNavBtnActive: {
    backgroundColor: '#EAF2FF',
  },
  standaloneDockOuter: {
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 10,
    backgroundColor: colors.white,
  },
  standaloneDockCard: {
    backgroundColor: colors.white,
    borderRadius: 26,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: '#E5ECF6',
  },
});

