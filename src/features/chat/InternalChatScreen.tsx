import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus, useAudioRecorder } from 'expo-audio';
import { Directory, File as ExpoFile, Paths } from 'expo-file-system';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CenteredPageLoader } from '@/components/BrandLoader';
import { IgenEmptyState } from '@/components/EmptyStateIllustration';
import { PopupError } from '@/components/PopupError';
import { withAppLockSuspended } from '@/core/auth/appLockSuspension';
import { FILE_UPLOAD_COLOR, fileUploadStyles } from '@/theme/fileUpload';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ban, Camera, Check, ChevronLeft, CloudCheck, Download, FileText, Flag, Hand, Heart, Image as ImageIcon, Info, Maximize2, Mic, Paperclip, Pause, Pin, Play, Plus, PlusCircle, Reply, Search, Send, Smile, ThumbsUp, Trash2, Video, X } from 'lucide-react-native';
import { WebView } from 'react-native-webview';
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { Screen } from '@/components/Screen';
import { useAuth } from '@/core/auth/AuthProvider';
import {
  ChatUploadSizeError,
  checkChatUploadSize,
  createChatRoom,
  deleteChatMessage,
  getChatColleagues,
  getChatMessages,
  getChatRooms,
  getChatUploadLimits,
  markChatRoomAsRead,
  pinChatMessage,
  reactToChatMessage,
  sendChatMessage,
  togglePinChatRoom,
  uploadChatAttachment,
} from '@/features/chat/chatApi';
import { EMOJI_CATEGORIES } from '@/features/chat/chatEmojiData';
import { CHAT_EMOJIS, DEFAULT_QUICK_EMOJI, chatQuickEmojiKey, loadChatQuickEmoji, saveChatQuickEmoji } from '@/features/chat/chatQuickEmoji';
import type { ChatAttachment, ChatColleague, ChatMessage, ChatRoom } from '@/features/chat/types';
import { colors } from '@/theme/colors';
import { privacyApi } from '@/features/privacy/privacyApi';
import { ChatReportForm } from '@/features/privacy/ChatReportForm';
import { showHrConfirm } from '@/features/hr/components/HrConfirmModal';

type RoomFilter = 'all' | 'unread' | 'group';

// Session-level local cache: remote media URL -> local file:// URI (avoids flicker & re-download like Zalo)
const chatMediaCache = new Map<string, string>();
let savingChatAttachment = false;

function formatFileSize(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb >= 100 ? Math.round(kb) : kb.toFixed(kb < 10 ? 1 : 0)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

function isImageAttachment(att: Pick<ChatAttachment, 'type' | 'name' | 'url'>): boolean {
  return Boolean(
    att.type?.startsWith('image/') ||
      /\.(png|jpe?g|webp|gif)$/i.test(att.name || att.url || ''),
  );
}

function isAudioAttachment(att: Pick<ChatAttachment, 'type' | 'name' | 'url'>): boolean {
  return Boolean(
    att.type?.startsWith('audio/') ||
      /\.(m4a|mp3|wav|ogg|aac|webm|caf|3gp)$/i.test(att.name || att.url || ''),
  );
}

function isVideoAttachment(att: Pick<ChatAttachment, 'type' | 'name' | 'url'>): boolean {
  return Boolean(
    att.type?.startsWith('video/') ||
      /\.(mp4|mov|webm|mkv|m4v)$/i.test(att.name || att.url || ''),
  );
}

function getCloudinaryVideoPoster(url: string): string | null {
  if (!/res\.cloudinary\.com\/.+\/video\/upload\//i.test(url)) return null;
  return url.replace(/\.(mp4|mov|webm|mkv|m4v)(\?.*)?$/i, '.jpg');
}

function buildInlineVideoHtml(videoUrl: string, posterUrl?: string | null): string {
  const safeUrl = videoUrl.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  const safePoster = posterUrl ? posterUrl.replace(/&/g, '&amp;').replace(/"/g, '&quot;') : '';
  return `<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"/>
<style>
  html,body{margin:0;padding:0;width:100%;height:100%;background:#000;overflow:hidden;display:flex;align-items:center;justify-content:center;}
  video{width:100%;height:100%;max-width:100vw;max-height:100vh;object-fit:contain;background:#000;}
</style>
</head>
<body>
  <video src="${safeUrl}"${safePoster ? ` poster="${safePoster}"` : ''} controls autoplay playsinline webkit-playsinline preload="auto" controlsList="nodownload"></video>
</body>
</html>`;
}

const VOICE_WAVE_BARS = [8, 14, 10, 18, 12, 20, 11, 17, 13, 19, 14, 9, 16, 11, 15, 9];

function formatVoiceLabel(name?: string): string {
  const m = (name || '').match(/voice_(\d{2})m(\d{2})s/i);
  if (m) return `${m[1]}:${m[2]}`;
  return name || 'Tin nhắn thoại';
}

const AVATAR_TONES = ['#F59E0B', '#F0C95A', '#2563EB', '#10B981', '#8B5CF6', '#EC4899'];

function getAvatarTone(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return AVATAR_TONES[Math.abs(hash) % AVATAR_TONES.length];
}

function getDateKey(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function formatDateSeparator(iso?: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const todayKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const yesterdayKey = `${yesterday.getFullYear()}-${yesterday.getMonth()}-${yesterday.getDate()}`;
  const key = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
  if (key === todayKey) return 'Hôm nay';
  if (key === yesterdayKey) return 'Hôm qua';
  return `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}/${date.getFullYear()}`;
}
const QUICK_REACTIONS = ['❤️', '👍', '😂', '😮', '😢', '😠'] as const;

function getFileExtensionLabel(name?: string, type?: string): string {
  const ext = (name || '').split('?')[0].split('.').pop()?.trim().toUpperCase();
  if (ext && ext.length <= 6 && !ext.includes('/')) return ext;
  if (type?.startsWith('audio/')) return 'AUDIO';
  if (type?.startsWith('video/')) return 'VIDEO';
  if (type?.startsWith('image/')) return 'IMAGE';
  return 'FILE';
}

function getUserId(user: { _id?: string; id?: string } | null): string {
  return user?._id || user?.id || '';
}

function getSenderId(msg: ChatMessage): string {
  return typeof msg.senderId === 'string' ? msg.senderId : msg.senderId?._id || '';
}

function getInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(-2)
      .map((part) => part[0]?.toLocaleUpperCase('vi'))
      .join('') || 'NV'
  );
}

function getRoomDisplayName(room: ChatRoom, myId: string): string {
  if (room.isGroup) return room.name?.trim() || 'Nhóm trò chuyện';
  const peer = room.members.find((m) => m.userId?._id && m.userId._id !== myId);
  return peer?.userId?.displayName || room.name || 'Đồng nghiệp';
}

function isRoomPinned(room: ChatRoom, myId: string): boolean {
  const me = room.members.find((m) => m.userId?._id === myId);
  return Boolean(me?.isPinned);
}

function formatMessageTime(iso?: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (sameDay) {
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  }
  return `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function formatLastMessagePreview(room: ChatRoom): string {
  const msg = room.lastMessage;
  if (!msg) return 'Chưa có tin nhắn nào';
  if (msg.isDeleted) return 'Tin nhắn đã được thu hồi';
  const prefix = room.isGroup && msg.senderName ? `${msg.senderName}: ` : '';
  if (msg.content?.trim()) return `${prefix}${msg.content.trim()}`;
  if (msg.attachments?.length) return `${prefix}[${msg.attachments.length} tệp đính kèm]`;
  return 'Tin nhắn mới';
}

export function InternalChatScreen({ embedded = false }: { embedded?: boolean } = {}) {
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const myId = getUserId(user);

  // --- Room list state ---
  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [roomsLoading, setRoomsLoading] = useState(true);
  const [roomsRefreshing, setRoomsRefreshing] = useState(false);
  const [roomsError, setRoomsError] = useState<string | null>(null);
  const [filter, setFilter] = useState<RoomFilter>('all');
  const [search, setSearch] = useState('');

  // --- Active room (thread) state ---
  const [activeRoom, setActiveRoom] = useState<ChatRoom | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasOlder, setHasOlder] = useState(false);
  const [messagesError, setMessagesError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [actionMessage, setActionMessage] = useState<ChatMessage | null>(null);
  const [reportTarget, setReportTarget] = useState<{ roomId: string; messageId: string } | null>(null);
  const [pendingAttachments, setPendingAttachments] = useState<Array<{ uri: string; name: string; mimeType: string; size?: number }>>([]);
  const [composerDrawer, setComposerDrawer] = useState<'none' | 'attach' | 'emoji'>('none');
  const [emojiCategoryIdx, setEmojiCategoryIdx] = useState(0);
  const [emojiPickerMode, setEmojiPickerMode] = useState<'message' | 'quick'>('message');
  const [quickEmoji, setQuickEmoji] = useState(DEFAULT_QUICK_EMOJI);
  const [quickEmojiReady, setQuickEmojiReady] = useState(false);
  const quickEmojiStorageKey = useMemo(() => activeRoom && myId
    ? chatQuickEmojiKey(user?.companyCode || '', myId, activeRoom._id)
    : null, [activeRoom?._id, myId, user?.companyCode]);

  useEffect(() => {
    let active = true;
    setQuickEmoji(DEFAULT_QUICK_EMOJI);
    setQuickEmojiReady(false);
    setEmojiPickerMode('message');
    setComposerDrawer('none');
    if (!quickEmojiStorageKey) {
      setQuickEmojiReady(true);
      return;
    }
    void loadChatQuickEmoji(quickEmojiStorageKey).then((emoji) => {
      if (!active) return;
      setQuickEmoji(emoji);
      setQuickEmojiReady(true);
    });
    return () => { active = false; };
  }, [quickEmojiStorageKey]);

  const onPickComposerEmoji = useCallback(async (emoji: string) => {
    if (emojiPickerMode === 'message') {
      setDraft((prev) => `${prev}${emoji}`);
      return;
    }
    setQuickEmoji(emoji);
    setEmojiPickerMode('message');
    setComposerDrawer('none');
    if (quickEmojiStorageKey) {
      try { await saveChatQuickEmoji(quickEmojiStorageKey, emoji); }
      catch { Alert.alert('Chưa lưu được cảm xúc nhanh', 'Lựa chọn đang dùng tạm thời. Vui lòng chọn lại sau.'); }
    }
  }, [emojiPickerMode, quickEmojiStorageKey]);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [playingAudioKey, setPlayingAudioKey] = useState<string | null>(null);
  const [inlineVideoKey, setInlineVideoKey] = useState<string | null>(null);
  const [fullscreenVideo, setFullscreenVideo] = useState<{ url: string; name: string } | null>(null);
  const [fullscreenImage, setFullscreenImage] = useState<{ uri: string; name: string } | null>(null);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const voicePlayer = useAudioPlayer(null);
  const voiceStatus = useAudioPlayerStatus(voicePlayer);
  const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const sendingRef = useRef(false);

  useEffect(() => {
    if (voiceStatus?.didJustFinish) {
      setPlayingAudioKey(null);
    }
  }, [voiceStatus?.didJustFinish]);

  const togglePlayVoice = useCallback(
    async (key: string, uri: string) => {
      try {
        if (playingAudioKey === key && voiceStatus?.playing) {
          voicePlayer.pause();
          setPlayingAudioKey(null);
          return;
        }
        await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => undefined);
        voicePlayer.replace(uri);
        voicePlayer.play();
        setPlayingAudioKey(key);
      } catch {
        setPlayingAudioKey(null);
        Alert.alert('Không phát được âm thanh', 'Tệp thoại này không phát được trong ứng dụng.');
      }
    },
    [playingAudioKey, voicePlayer, voiceStatus?.playing],
  );

  const stopChatPlayback = useCallback(() => {
    voicePlayer.pause();
    setPlayingAudioKey(null);
    setFullscreenVideo(null);
  }, [voicePlayer]);

  useFocusEffect(
    useCallback(() => () => stopChatPlayback(), [stopChatPlayback]),
  );

  // --- New chat modal state ---
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [colleagues, setColleagues] = useState<ChatColleague[]>([]);
  const [colleaguesLoading, setColleaguesLoading] = useState(false);
  const [colleagueSearch, setColleagueSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [groupName, setGroupName] = useState('');
  const [creatingRoom, setCreatingRoom] = useState(false);

  const listRef = useRef<FlatList<ChatMessage>>(null);

  const loadRooms = useCallback(async (silent = false) => {
    if (!silent) setRoomsLoading(true);
    setRoomsError(null);
    try {
      const data = await getChatRooms();
      const nonBot = data.filter((r) => !r.isChatbot);
      setRooms(nonBot);
    } catch (err) {
      setRoomsError(err instanceof Error ? err.message : 'Không thể tải danh sách hội thoại.');
    } finally {
      setRoomsLoading(false);
      setRoomsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadRooms();
  }, [loadRooms]);

  // Auto-refresh room list every 15s while on the list view
  useEffect(() => {
    if (activeRoom) return;
    const timer = setInterval(() => {
      void loadRooms(true);
    }, 15_000);
    return () => clearInterval(timer);
  }, [activeRoom, loadRooms]);

  const loadMessages = useCallback(async (roomId: string, silent = false) => {
    if (!silent) setMessagesLoading(true);
    setMessagesError(null);
    try {
      const list = await getChatMessages(roomId, 40);
      if (silent) {
        setMessages((prev) => {
          const map = new Map<string, ChatMessage>();
          for (const msg of prev) map.set(msg._id, msg);
          for (const msg of list) map.set(msg._id, msg);
          return Array.from(map.values()).sort(
            (a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime(),
          );
        });
      } else {
        setMessages(list);
        setHasOlder(list.length >= 40);
        setTimeout(() => listRef.current?.scrollToEnd({ animated: false }), 60);
      }
    } catch (err) {
      if (!silent) {
        setMessagesError(err instanceof Error ? err.message : 'Không thể tải lịch sử tin nhắn.');
      }
    } finally {
      if (!silent) setMessagesLoading(false);
    }
  }, []);

  const openRoom = useCallback(
    (room: ChatRoom) => {
      stopChatPlayback();
      stopRecordingTimer();
      sendingRef.current = false;
      setSending(false);
      setIsRecording(false);
      setRecordingSec(0);
      setPendingAttachments([]);
      setComposerDrawer('none');
      setInlineVideoKey(null);
      setFullscreenVideo(null);
      setFullscreenImage(null);
      setActiveRoom(room);
      setMessages([]);
      setReplyTo(null);
      setDraft('');
      setHasOlder(false);
      void loadMessages(room._id);
      if ((room.unreadCount ?? 0) > 0) {
        void markChatRoomAsRead(room._id);
        setRooms((prev) =>
          prev.map((r) => (r._id === room._id ? { ...r, unreadCount: 0 } : r)),
        );
      }
    },
    [loadMessages, stopChatPlayback],
  );

  // Poll active room every 5s for new messages
  useEffect(() => {
    if (!activeRoom) return;
    const roomId = activeRoom._id;
    const timer = setInterval(() => {
      void loadMessages(roomId, true);
    }, 5_000);
    return () => clearInterval(timer);
  }, [activeRoom, loadMessages]);

  const onLoadOlder = useCallback(async () => {
    if (!activeRoom || loadingOlder || !messages.length) return;
    const oldest = messages[0]?.createdAt;
    if (!oldest) return;
    setLoadingOlder(true);
    try {
      const older = await getChatMessages(activeRoom._id, 30, oldest);
      setHasOlder(older.length >= 30);
      if (older.length > 0) {
        setMessages((prev) => {
          const existing = new Set(prev.map((m) => m._id));
          const unique = older.filter((m) => !existing.has(m._id));
          return [...unique, ...prev];
        });
      }
    } catch {
      // Ignore silent pagination failure
    } finally {
      setLoadingOlder(false);
    }
  }, [activeRoom, loadingOlder, messages]);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, (event) => {
      setKeyboardHeight(event.endCoordinates?.height ?? 0);
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 80);
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
    };
  }, []);

  const stopRecordingTimer = () => {
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
  };

  const resolveRemoteMediaUrl = (rawUrl: string) => {
    if (/^(https?:|data:|file:)/i.test(rawUrl)) return rawUrl;
    const configured = process.env.EXPO_PUBLIC_API_URL?.replace(/\/+$/, '') || '';
    const origin = configured.replace(/\/api\/v1$/i, '');
    return `${origin}${rawUrl.startsWith('/') ? rawUrl : `/${rawUrl}`}`;
  };

  const resolveMediaUrl = (rawUrl: string) => {
    const cached = chatMediaCache.get(rawUrl);
    if (cached) return cached;
    const remote = resolveRemoteMediaUrl(rawUrl);
    return chatMediaCache.get(remote) ?? remote;
  };

  const onPickImage = useCallback(async (fromCamera: boolean, mediaTypes: ImagePicker.MediaType[] = ['images']) => {
    setComposerDrawer('none');
    try {
      const perm = fromCamera
        ? await withAppLockSuspended(() => ImagePicker.requestCameraPermissionsAsync())
        : await withAppLockSuspended(() => ImagePicker.requestMediaLibraryPermissionsAsync());
      if (!perm.granted) {
        Alert.alert('Cần cấp quyền', fromCamera ? 'Vui lòng cho phép truy cập Camera.' : 'Vui lòng cho phép truy cập Thư viện ảnh.');
        return;
      }
      const result = fromCamera
        ? await withAppLockSuspended(() => ImagePicker.launchCameraAsync({ mediaTypes, quality: 0.8 }))
        : await withAppLockSuspended(() => ImagePicker.launchImageLibraryAsync({ mediaTypes, allowsMultipleSelection: true, selectionLimit: 5, quality: 0.8 }));
      if (result.canceled || !result.assets?.length) return;
      const mapped = result.assets.map((asset, idx) => {
        const isVideo = asset.type === 'video';
        const fallbackExt = isVideo ? 'mp4' : 'jpg';
        const name = asset.fileName || `chat_${Date.now()}_${idx}.${fallbackExt}`;
        const mimeType = asset.mimeType || (isVideo ? 'video/mp4' : 'image/jpeg');
        return { uri: asset.uri, name, mimeType, size: asset.fileSize };
      });
      const limits = await getChatUploadLimits();
      for (const file of mapped) checkChatUploadSize(file, limits);
      setPendingAttachments((prev) => [...prev, ...mapped]);
    } catch (err) {
      Alert.alert(err instanceof ChatUploadSizeError ? 'Tệp vượt dung lượng cho phép' : 'Không chọn được ảnh/video', err instanceof Error ? err.message : 'Vui lòng thử lại.');
    }
  }, []);

  const onPickDocument = useCallback(async () => {
    setComposerDrawer('none');
    try {
      const result = await withAppLockSuspended(() =>
        DocumentPicker.getDocumentAsync({ type: '*/*', multiple: true, copyToCacheDirectory: true }),
      );
      if (result.canceled || !result.assets?.length) return;
      const mapped = result.assets.map((asset) => ({
        uri: asset.uri,
        name: asset.name,
        mimeType: asset.mimeType || 'application/octet-stream',
        size: asset.size,
      }));
      const limits = await getChatUploadLimits();
      for (const file of mapped) checkChatUploadSize(file, limits);
      setPendingAttachments((prev) => [...prev, ...mapped]);
    } catch (err) {
      Alert.alert(err instanceof ChatUploadSizeError ? 'Tệp vượt dung lượng cho phép' : 'Không chọn được tệp', err instanceof Error ? err.message : 'Vui lòng thử lại.');
    }
  }, []);

  const onStartVoiceRecording = useCallback(async () => {
    if (isRecording || sendingRef.current) return;
    setComposerDrawer('none');
    Keyboard.dismiss();
    try {
      const perm = await withAppLockSuspended(() => AudioModule.requestRecordingPermissionsAsync());
      if (!perm.granted) {
        Alert.alert('Cần quyền Micro', 'Vui lòng cho phép ứng dụng ghi âm để gửi tin nhắn thoại.');
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setIsRecording(true);
      setRecordingSec(0);
      stopRecordingTimer();
      recordingTimerRef.current = setInterval(() => {
        setRecordingSec((s) => s + 1);
      }, 1000);
    } catch (err) {
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => undefined);
      Alert.alert('Không thể ghi âm', err instanceof Error ? err.message : 'Vui lòng thử lại.');
    }
  }, [isRecording, recorder]);

  const onCancelVoiceRecording = useCallback(async () => {
    stopRecordingTimer();
    setIsRecording(false);
    setRecordingSec(0);
    try {
      await recorder.stop();
    } catch {
      // Ignore stop errors when cancelling
    } finally {
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => undefined);
    }
  }, [recorder]);

  const onSendVoiceRecording = useCallback(async () => {
    if (!activeRoom || !isRecording) return;
    stopRecordingTimer();
    setIsRecording(false);
    const duration = recordingSec;
    setRecordingSec(0);
    const currentReply = replyTo;
    const roomId = activeRoom._id;
    let optimisticId: string | null = null;
    try {
      await recorder.stop();
      const uri = recorder.uri;
      if (!uri) throw new Error('Không tìm thấy tệp ghi âm.');
      const ext = uri.split('?')[0].split('.').pop()?.toLowerCase() || 'm4a';
      const mimeType =
        ext === 'm4a'
          ? 'audio/mp4'
          : ext === 'caf'
            ? 'audio/x-caf'
            : ext === '3gp'
              ? 'audio/3gpp'
              : ext === 'wav'
                ? 'audio/wav'
                : 'audio/mp4';
      const mins = String(Math.floor(duration / 60)).padStart(2, '0');
      const secs = String(duration % 60).padStart(2, '0');
      const voiceName = `voice_${mins}m${secs}s.${ext}`;
      let voiceSize: number | undefined;
      try {
        const localFile = new ExpoFile(uri);
        if (localFile.exists && localFile.size && localFile.size > 0) {
          voiceSize = localFile.size;
        }
      } catch {
        // Size will be computed during upload if stat fails.
      }

      // Show voice message immediately in chat while uploading
      optimisticId = `temp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const optimisticMsg: ChatMessage = {
        _id: optimisticId,
        roomId,
        senderId: myId,
        senderName: user?.displayName || 'Bạn',
        content: '',
        attachments: [{ url: uri, name: voiceName, type: mimeType, size: voiceSize }],
        replyTo: currentReply ?? undefined,
        readBy: myId ? [myId] : [],
        createdAt: new Date().toISOString(),
      };
      setReplyTo(null);
      setMessages((prev) => [...prev, optimisticMsg]);
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 40);

      const uploaded = await uploadChatAttachment({
        uri,
        name: voiceName,
        mimeType,
        size: voiceSize,
      });
      chatMediaCache.set(uploaded.url, uri);
      const absRemote = resolveRemoteMediaUrl(uploaded.url);
      if (absRemote !== uploaded.url) chatMediaCache.set(absRemote, uri);

      const created = await sendChatMessage(roomId, '', {
        attachments: [uploaded],
        replyTo: currentReply?._id,
      });
      setMessages((prev) => {
        const withoutTemp = prev.filter((m) => m._id !== optimisticId);
        if (withoutTemp.some((m) => m._id === created._id)) return withoutTemp;
        return [...withoutTemp, created].sort(
          (a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime(),
        );
      });
      setRooms((prev) =>
        prev.map((r) =>
          r._id === roomId
            ? { ...r, lastMessage: created, updatedAt: created.createdAt }
            : r,
        ),
      );
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 80);
    } catch (err) {
      if (optimisticId) {
        setMessages((prev) => prev.filter((m) => m._id !== optimisticId));
      }
      Alert.alert(err instanceof ChatUploadSizeError ? 'Tệp vượt dung lượng cho phép' : 'Không gửi được ghi âm', err instanceof Error ? err.message : 'Vui lòng thử lại.');
    } finally {
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => undefined);
    }
  }, [activeRoom, isRecording, myId, recorder, recordingSec, replyTo, user?.displayName]);

  const onSend = useCallback(async (overrideContent?: string) => {
    if (!activeRoom) return;
    const content = (overrideContent ?? draft).trim();
    const filesToSend = overrideContent ? [] : pendingAttachments;
    if (!content && filesToSend.length === 0) return;

    const roomId = activeRoom._id;
    const currentReply = replyTo;
    const optimisticId = `temp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const optimisticMsg: ChatMessage = {
      _id: optimisticId,
      roomId,
      senderId: myId,
      senderName: user?.displayName || 'Bạn',
      content,
      attachments: filesToSend.map((f) => ({
        url: f.uri,
        name: f.name,
        type: f.mimeType,
        size: f.size,
      })),
      replyTo: currentReply ?? undefined,
      readBy: myId ? [myId] : [],
      createdAt: new Date().toISOString(),
    };

    // Optimistic Zalo-style instant display & composer reset
    if (!overrideContent) {
      setDraft('');
      setPendingAttachments([]);
    }
    setComposerDrawer('none');
    setReplyTo(null);
    setMessages((prev) => [...prev, optimisticMsg]);
    setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 40);

    try {
      let uploadedAttachments: ChatAttachment[] | undefined;
      if (filesToSend.length > 0) {
        const limits = await getChatUploadLimits();
        for (const item of filesToSend) checkChatUploadSize(item, limits);
        uploadedAttachments = [];
        for (const item of filesToSend) {
          const uploaded = await uploadChatAttachment(item, limits);
          // Cache remote URL -> local URI so chat renders instantly from local cache without flicker
          chatMediaCache.set(uploaded.url, item.uri);
          const absRemote = resolveRemoteMediaUrl(uploaded.url);
          if (absRemote !== uploaded.url) chatMediaCache.set(absRemote, item.uri);
          uploadedAttachments.push(uploaded);
        }
      }
      const created = await sendChatMessage(roomId, content, {
        attachments: uploadedAttachments,
        replyTo: currentReply?._id,
      });
      setMessages((prev) => {
        const withoutTemp = prev.filter((m) => m._id !== optimisticId);
        if (withoutTemp.some((m) => m._id === created._id)) return withoutTemp;
        return [...withoutTemp, created].sort(
          (a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime(),
        );
      });
      setRooms((prev) =>
        prev.map((r) =>
          r._id === roomId
            ? { ...r, lastMessage: created, updatedAt: created.createdAt }
            : r,
        ),
      );
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 80);
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m._id !== optimisticId));
      if (!overrideContent) {
        setDraft(content);
        setPendingAttachments(filesToSend);
      }
      if (currentReply) setReplyTo(currentReply);
      Alert.alert(
        err instanceof ChatUploadSizeError ? 'Tệp vượt dung lượng cho phép' : 'Không gửi được tin nhắn',
        err instanceof Error ? err.message : 'Vui lòng thử lại.',
      );
    }
  }, [activeRoom, draft, myId, pendingAttachments, replyTo, user?.displayName]);

  const onReact = useCallback(
    async (msg: ChatMessage, emoji: string) => {
      if (!activeRoom) return;
      setActionMessage(null);
      try {
        const updated = await reactToChatMessage(activeRoom._id, msg._id, emoji);
        setMessages((prev) => prev.map((m) => (m._id === updated._id ? updated : m)));
      } catch (err) {
        Alert.alert('Lỗi', err instanceof Error ? err.message : 'Không thể thả cảm xúc.');
      }
    },
    [activeRoom],
  );

  const onRecallMessage = useCallback(
    async (msg: ChatMessage) => {
      if (!activeRoom) return;
      setActionMessage(null);
      try {
        const updated = await deleteChatMessage(activeRoom._id, msg._id);
        setMessages((prev) => prev.map((m) => (m._id === updated._id ? updated : m)));
      } catch (err) {
        Alert.alert('Lỗi', err instanceof Error ? err.message : 'Không thể thu hồi tin nhắn.');
      }
    },
    [activeRoom],
  );

  const onPinMessage = useCallback(
    async (msg: ChatMessage) => {
      if (!activeRoom) return;
      setActionMessage(null);
      try {
        await pinChatMessage(activeRoom._id, msg._id);
        Alert.alert('Đã ghim', 'Đã ghim tin nhắn vào cuộc trò chuyện.');
      } catch (err) {
        Alert.alert('Lỗi', err instanceof Error ? err.message : 'Không thể ghim tin nhắn.');
      }
    },
    [activeRoom],
  );

  const onSaveAttachment = useCallback(async (att: ChatAttachment) => {
    if (savingChatAttachment) return;
    savingChatAttachment = true;
    setActionMessage(null);
    try {
      const destination = Platform.OS === 'android'
        ? await withAppLockSuspended(() => Directory.pickDirectoryAsync())
        : null;
      const safeName = (att.name || `chat_${Date.now()}`).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_');
      let localUri = resolveMediaUrl(att.url);
      if (/^https?:\/\//i.test(localUri)) {
        const dest = new ExpoFile(Paths.cache, `${Date.now()}_${safeName}`);
        const downloaded = await ExpoFile.downloadFileAsync(localUri, dest);
        localUri = downloaded.uri;
      }
      if (destination) {
        const savedFile = destination.createFile(safeName, att.type || 'application/octet-stream');
        try {
          await new ExpoFile(localUri).copy(savedFile, { overwrite: true });
        } catch (error) {
          try { await savedFile.delete(); } catch { /* Preserve the copy error. */ }
          throw error;
        }
        Alert.alert('Đã lưu tệp', `Đã lưu ${savedFile.name} vào thư mục bạn chọn.`);
      } else if (await Sharing.isAvailableAsync()) {
        await withAppLockSuspended(() =>
          Sharing.shareAsync(localUri, {
            mimeType: att.type || undefined,
            dialogTitle: att.name || 'Lưu tệp',
          }),
        );
      } else if (/^https?:\/\//i.test(resolveRemoteMediaUrl(att.url))) {
        await Linking.openURL(resolveRemoteMediaUrl(att.url));
      }
    } catch (err) {
      if (err instanceof Error && /picker.*cancel|cancel.*picker/i.test(err.message)) return;
      Alert.alert('Không lưu được tệp', err instanceof Error ? err.message : 'Vui lòng thử lại.');
    } finally {
      savingChatAttachment = false;
    }
  }, []);

  const onTogglePin = useCallback(
    async (room: ChatRoom) => {
      try {
        const updated = await togglePinChatRoom(room._id);
        setRooms((prev) => prev.map((r) => (r._id === updated._id ? updated : r)));
        if (activeRoom?._id === updated._id) setActiveRoom(updated);
      } catch (err) {
        Alert.alert('Lỗi', err instanceof Error ? err.message : 'Không thể ghim cuộc trò chuyện.');
      }
    },
    [activeRoom],
  );

  const openNewChatModal = useCallback(async () => {
    setNewChatOpen(true);
    setSelectedIds([]);
    setGroupName('');
    setColleagueSearch('');
    setColleaguesLoading(true);
    try {
      const list = await getChatColleagues();
      setColleagues(list.filter((c) => (c._id || c.id || c.uid) !== myId));
    } catch (err) {
      Alert.alert(
        'Không tải được danh sách đồng nghiệp',
        err instanceof Error ? err.message : 'Vui lòng thử lại.',
      );
    } finally {
      setColleaguesLoading(false);
    }
  }, [myId]);

  const toggleSelectColleague = useCallback((id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }, []);

  const onCreateRoom = useCallback(async () => {
    if (creatingRoom || selectedIds.length === 0) return;
    const isGroup = selectedIds.length > 1;
    if (isGroup && !groupName.trim()) {
      Alert.alert('Thiếu tên nhóm', 'Hãy nhập tên nhóm khi chọn nhiều thành viên.');
      return;
    }
    setCreatingRoom(true);
    try {
      const room = await createChatRoom({
        isGroup,
        memberIds: selectedIds,
        name: isGroup ? groupName.trim() : undefined,
      });
      setNewChatOpen(false);
      setRooms((prev) => [room, ...prev.filter((r) => r._id !== room._id)]);
      openRoom(room);
    } catch (err) {
      Alert.alert(
        'Không tạo được hội thoại',
        err instanceof Error ? err.message : 'Vui lòng thử lại.',
      );
    } finally {
      setCreatingRoom(false);
    }
  }, [creatingRoom, groupName, openRoom, selectedIds]);

  const filteredRooms = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...rooms]
      .filter((room) => {
        if (filter === 'unread' && !(room.unreadCount && room.unreadCount > 0)) return false;
        if (filter === 'group' && !room.isGroup) return false;
        if (!q) return true;
        const name = getRoomDisplayName(room, myId).toLowerCase();
        const preview = formatLastMessagePreview(room).toLowerCase();
        return name.includes(q) || preview.includes(q);
      })
      .sort((a, b) => {
        const pinDiff = Number(isRoomPinned(b, myId)) - Number(isRoomPinned(a, myId));
        if (pinDiff !== 0) return pinDiff;
        const timeA = new Date(a.lastMessage?.createdAt || a.updatedAt || 0).getTime();
        const timeB = new Date(b.lastMessage?.createdAt || b.updatedAt || 0).getTime();
        return timeB - timeA;
      });
  }, [filter, myId, rooms, search]);

  const filteredColleagues = useMemo(() => {
    const q = colleagueSearch.trim().toLowerCase();
    if (!q) return colleagues;
    return colleagues.filter(
      (c) =>
        c.displayName?.toLowerCase().includes(q) || c.email?.toLowerCase().includes(q),
    );
  }, [colleagueSearch, colleagues]);

  // --- Thread Detail View ---
  if (activeRoom) {
    const roomTitle = getRoomDisplayName(activeRoom, myId);
    const pinned = isRoomPinned(activeRoom, myId);
    const threadView = (
      <KeyboardAvoidingView
        style={[
          styles.threadContainer,
          Platform.OS === 'android' && keyboardHeight > 0 ? { paddingBottom: keyboardHeight } : null,
        ]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 84 : 0}
      >
        <View style={styles.threadHeader}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Quay lại"
            hitSlop={8}
            onPress={() => {
              stopChatPlayback();
              if (isRecording) void onCancelVoiceRecording();
              setComposerDrawer('none');
              setPendingAttachments([]);
              setInlineVideoKey(null);
              setFullscreenVideo(null);
              setFullscreenImage(null);
              setActiveRoom(null);
              void loadRooms(true);
            }}
            style={({ pressed }) => [styles.backBtn, pressed && { opacity: 0.6 }]}
          >
            <ChevronLeft size={25} strokeWidth={1.9} color="#374151" />
          </Pressable>
          <View style={[styles.threadAvatar, { backgroundColor: getAvatarTone(activeRoom._id || roomTitle) }]}>
            <Text style={styles.threadAvatarText}>{getInitials(roomTitle)}</Text>
          </View>
          <View style={styles.threadHeaderCopy}>
            <Text numberOfLines={1} style={styles.threadTitle}>
              {roomTitle}
            </Text>
            <Text numberOfLines={1} style={styles.threadSubtitle}>
              {activeRoom.isGroup
                ? `${activeRoom.members.length} thành viên`
                : 'Trò chuyện nội bộ'}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={pinned ? 'Bỏ ghim cuộc trò chuyện' : 'Ghim cuộc trò chuyện'}
            hitSlop={8}
            onPress={() => {
              void onTogglePin(activeRoom);
            }}
            style={({ pressed }) => [styles.headerIconBtn, pressed && { opacity: 0.6 }]}
          >
            <Pin size={19} strokeWidth={1.8} color={pinned ? colors.primary : '#475569'} />
          </Pressable>
        </View>

        {messagesLoading && !messages.length ? (
          <View style={styles.centered}>
            <CenteredPageLoader />
          </View>
        ) : messagesError && !messages.length ? (
          <View style={styles.centered}>
            <PopupError error={messagesError} />
            <Pressable
              onPress={() => {
                void loadMessages(activeRoom._id);
              }}
              style={styles.retryBtn}
            >
              <Text style={styles.retryBtnText}>Thử lại</Text>
            </Pressable>
          </View>
        ) : (
          <FlatList
            ref={listRef}
            data={messages}
            keyExtractor={(item) => item._id}
            contentContainerStyle={styles.messagesContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            ListHeaderComponent={
              hasOlder ? (
                <Pressable
                  disabled={loadingOlder}
                  onPress={() => {
                    void onLoadOlder();
                  }}
                  style={styles.loadOlderBtn}
                >
                  <Text style={styles.loadOlderText}>
                    {loadingOlder ? 'Đang tải thêm...' : 'Tải tin nhắn cũ hơn'}
                  </Text>
                </Pressable>
              ) : undefined
            }
            ListEmptyComponent={
              <Text style={styles.emptyThreadText}>
                Chưa có tin nhắn nào. Hãy bắt đầu cuộc trò chuyện!
              </Text>
            }
            renderItem={({ item, index }) => {
              const mine = getSenderId(item) === myId;
              const isUploading = item._id.startsWith('temp_');
              const prevDateKey = index > 0 ? getDateKey(messages[index - 1]?.createdAt) : '';
              const currDateKey = getDateKey(item.createdAt);
              const showDatePill = Boolean(currDateKey) && currDateKey !== prevDateKey;
              const isEmojiOnly = !item.isDeleted && !item.attachments?.length && !item.replyTo && CHAT_EMOJIS.has(item.content?.trim() || '');
              const replyObj =
                item.replyTo && typeof item.replyTo === 'object' ? item.replyTo : null;
              const isImageOnly = Boolean(
                !item.isDeleted &&
                  !item.content?.trim() &&
                  !replyObj &&
                  item.attachments?.length &&
                  item.attachments.every((att) => isImageAttachment(att)),
              );
              const isAudioOnly = Boolean(
                !item.isDeleted &&
                  !item.content?.trim() &&
                  !replyObj &&
                  item.attachments?.length &&
                  item.attachments.every((att) => isAudioAttachment(att)),
              );
              const isVideoOnly = Boolean(
                !item.isDeleted &&
                  !item.content?.trim() &&
                  !replyObj &&
                  item.attachments?.length &&
                  item.attachments.every((att) => isVideoAttachment(att)),
              );
              const reactionCounts = (item.reactions ?? []).reduce<Record<string, number>>(
                (acc, r) => {
                  acc[r.emoji] = (acc[r.emoji] || 0) + 1;
                  return acc;
                },
                {},
              );
              return (
                <View>
                  {showDatePill ? (
                    <View style={styles.datePillWrap}>
                      <View style={styles.datePill}>
                        <Text style={styles.datePillText}>{formatDateSeparator(item.createdAt)}</Text>
                      </View>
                    </View>
                  ) : null}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Tùy chọn tin nhắn của ${item.senderName}`}
                    onPress={() => { if (!item.isDeleted && !isUploading) setActionMessage(item); }}
                    onLongPress={() => {
                      if (!item.isDeleted && !isUploading) setActionMessage(item);
                    }}
                    style={[styles.msgRow, mine && styles.msgRowMine]}
                  >
                    {!mine && activeRoom.isGroup ? (
                      <Text style={styles.senderLabel}>{item.senderName}</Text>
                    ) : null}
                    {item.isDeleted ? (
                      <View style={styles.deletedBubble}>
                        <Text style={styles.deletedText}>Tin nhắn đã được thu hồi.</Text>
                      </View>
                    ) : isEmojiOnly ? (
                      <Text style={styles.bigEmojiText}>{item.content?.trim()}</Text>
                    ) : isImageOnly ? (
                      <View style={styles.imageOnlyWrap}>
                        {item.attachments!.map((att, idx) => {
                          const displayUri = resolveMediaUrl(att.url);
                          const openUri = resolveRemoteMediaUrl(att.url);
                          const sizeLabel = formatFileSize(att.size);
                          return (
                            <Pressable
                              key={`${att.url}-${idx}`}
                              onPress={() => {
                                if (displayUri) {
                                  setFullscreenImage({ uri: displayUri, name: att.name || 'Hình ảnh' });
                                }
                              }}
                              onLongPress={() => {
                                if (!isUploading) setActionMessage(item);
                              }}
                              style={styles.imageOnlyCard}
                            >
                              <Image
                                source={{ uri: displayUri }}
                                resizeMode="cover"
                                style={styles.imageOnlyImg}
                              />
                              {isUploading ? (
                                <View style={styles.imageUploadOverlay}>
                                  <View style={styles.imageUploadPill}>
                                    <ActivityIndicator size="small" color={colors.white} />
                                    <Text style={styles.imageUploadText}>
                                      {sizeLabel ? `Đang gửi · ${sizeLabel}` : 'Đang gửi...'}
                                    </Text>
                                  </View>
                                </View>
                              ) : (
                                <View style={styles.imageTimeBadge}>
                                  <Text style={styles.imageTimeText}>
                                    {formatMessageTime(item.createdAt)}
                                  </Text>
                                </View>
                              )}
                            </Pressable>
                          );
                        })}
                      </View>
                    ) : isAudioOnly ? (
                      <View style={styles.voiceOnlyWrap}>
                        {item.attachments!.map((att, idx) => {
                          const audioKey = `${item._id}-${idx}`;
                          const displayUri = resolveMediaUrl(att.url);
                          const isPlaying = playingAudioKey === audioKey && Boolean(voiceStatus?.playing);
                          const sizeLabel = formatFileSize(att.size);
                          return (
                            <Pressable
                              key={`${att.url}-${idx}`}
                              onPress={() => {
                                void togglePlayVoice(audioKey, displayUri);
                              }}
                              onLongPress={() => {
                                if (!isUploading) setActionMessage(item);
                              }}
                              style={[styles.voiceCard, mine ? styles.voiceCardMine : styles.voiceCardOther]}
                            >
                              <View style={styles.voicePlayCircle}>
                                {isUploading ? (
                                  <ActivityIndicator size="small" color={colors.white} />
                                ) : isPlaying ? (
                                  <Pause size={15} color={colors.white} fill={colors.white} />
                                ) : (
                                  <Play size={15} color={colors.white} fill={colors.white} style={{ marginLeft: 2 }} />
                                )}
                              </View>
                              <View style={styles.voiceBody}>
                                <View style={styles.voiceWaveRow}>
                                  {VOICE_WAVE_BARS.map((h, barIdx) => (
                                    <View
                                      key={barIdx}
                                      style={[
                                        styles.voiceWaveBar,
                                        {
                                          height: h,
                                          backgroundColor: isPlaying
                                            ? '#2563EB'
                                            : mine
                                              ? '#60A5FA'
                                              : '#94A3B8',
                                        },
                                      ]}
                                    />
                                  ))}
                                </View>
                                <View style={styles.voiceMetaRow}>
                                  <Text numberOfLines={1} style={styles.voiceMetaText}>
                                    {isUploading
                                      ? (sizeLabel ? `Đang gửi · ${sizeLabel}` : 'Đang gửi...')
                                      : `${formatVoiceLabel(att.name)}${sizeLabel ? ` · ${sizeLabel}` : ''}`}
                                  </Text>
                                  {!isUploading ? (
                                    <Text style={styles.voiceTimeText}>
                                      {formatMessageTime(item.createdAt)}
                                    </Text>
                                  ) : null}
                                </View>
                              </View>
                            </Pressable>
                          );
                        })}
                      </View>
                    ) : isVideoOnly ? (
                      <View style={styles.videoOnlyWrap}>
                        {item.attachments!.map((att, idx) => {
                          const openUri = resolveRemoteMediaUrl(att.url);
                          const posterUri = !isUploading ? getCloudinaryVideoPoster(openUri) : null;
                          const sizeLabel = formatFileSize(att.size);
                          return (
                            <Pressable
                              key={`${att.url}-${idx}`}
                              accessibilityRole="button"
                              accessibilityLabel={`Phát video ${att.name || ''}`}
                              onPress={() => {
                                if (!isUploading && /^https?:\/\//i.test(openUri)) {
                                  setFullscreenVideo({ url: openUri, name: att.name || 'Video.mp4' });
                                }
                              }}
                              onLongPress={() => {
                                if (!isUploading) setActionMessage(item);
                              }}
                              style={[styles.videoCard, mine ? styles.videoCardMine : styles.videoCardOther]}
                            >
                              <View style={styles.videoPreviewBox}>
                                {posterUri ? (
                                  <Image
                                    source={{ uri: posterUri }}
                                    resizeMode="cover"
                                    style={StyleSheet.absoluteFillObject}
                                  />
                                ) : null}
                                {isUploading ? (
                                  <View style={styles.imageUploadPill}>
                                    <ActivityIndicator size="small" color={colors.white} />
                                    <Text style={styles.imageUploadText}>
                                      {sizeLabel ? `Đang gửi · ${sizeLabel}` : 'Đang gửi...'}
                                    </Text>
                                  </View>
                                ) : (
                                  <View style={styles.videoCenterPlay}>
                                    <Play size={22} color={colors.white} fill={colors.white} style={{ marginLeft: 2 }} />
                                  </View>
                                )}
                              </View>
                              <View style={styles.videoFooter}>
                                <View style={styles.videoFileBadge}>
                                  <Play size={16} color={colors.white} fill={colors.white} style={{ marginLeft: 2 }} />
                                </View>
                                <View style={styles.videoFooterCopy}>
                                  <Text numberOfLines={1} style={styles.videoFileName}>
                                    {att.name || 'Video.mp4'}
                                  </Text>
                                  <View style={styles.videoMetaRow}>
                                    <View style={styles.videoStatusLeft}>
                                      {sizeLabel ? (
                                        <Text style={styles.videoMetaText}>{sizeLabel}</Text>
                                      ) : null}
                                      {!isUploading ? (
                                        <>
                                          <CloudCheck size={13} color="#64748B" strokeWidth={1.8} />
                                          <Text numberOfLines={1} style={styles.videoMetaText}>
                                            Đã có trên Cloud
                                          </Text>
                                        </>
                                      ) : (
                                        <Text style={styles.videoMetaText}>Đang tải lên...</Text>
                                      )}
                                    </View>
                                    {!isUploading ? (
                                      <Text style={styles.videoTimeText}>
                                        {formatMessageTime(item.createdAt)}
                                      </Text>
                                    ) : null}
                                  </View>
                                </View>
                              </View>
                            </Pressable>
                          );
                        })}
                      </View>
                    ) : (
                      <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleOther]}>
                        {replyObj ? (
                          <View style={[styles.replyQuote, mine && styles.replyQuoteMine]}>
                            <Text
                              numberOfLines={1}
                              style={[styles.replyQuoteName, mine && styles.replyQuoteTextMine]}
                            >
                              {replyObj.senderName || 'Tin nhắn trước'}
                            </Text>
                            <Text
                              numberOfLines={1}
                              style={[styles.replyQuoteBody, mine && styles.replyQuoteTextMine]}
                            >
                              {replyObj.isDeleted ? 'Đã thu hồi' : replyObj.content || '[Tệp đính kèm]'}
                            </Text>
                          </View>
                        ) : null}

                        {item.content ? (
                          <Text style={[styles.bubbleText, mine && styles.bubbleTextMine]}>
                            {item.content}
                          </Text>
                        ) : null}
                        {item.attachments?.length ? (
                          <View style={styles.attachList}>
                            {item.attachments.map((att, idx) => {
                              const displayUri = resolveMediaUrl(att.url);
                              const openUri = resolveRemoteMediaUrl(att.url);
                              const isImg = isImageAttachment(att);
                              const isAudio = isAudioAttachment(att);
                              const sizeLabel = formatFileSize(att.size);
                              if (isImg) {
                                return (
                                  <Pressable
                                    key={`${att.url}-${idx}`}
                                    onPress={() => {
                                      if (displayUri) {
                                        setFullscreenImage({ uri: displayUri, name: att.name || 'Hình ảnh' });
                                      }
                                    }}
                                    style={styles.attachImageWrap}
                                  >
                                    <Image
                                      source={{ uri: displayUri }}
                                      resizeMode="cover"
                                      style={styles.attachImage}
                                    />
                                    {isUploading ? (
                                      <View style={styles.imageUploadOverlay}>
                                        <View style={styles.imageUploadPill}>
                                          <ActivityIndicator size="small" color={colors.white} />
                                          <Text style={styles.imageUploadText}>
                                            {sizeLabel ? `Đang gửi · ${sizeLabel}` : 'Đang gửi...'}
                                          </Text>
                                        </View>
                                      </View>
                                    ) : null}
                                  </Pressable>
                                );
                              }
                              return (
                                <Pressable
                                  key={`${att.url}-${idx}`}
                                  onPress={() => {
                                    if (isUploading) return;
                                    if (isAudio) {
                                      void togglePlayVoice(`${item._id}-${idx}`, displayUri);
                                    } else if (isVideoAttachment(att) && /^https?:\/\//i.test(openUri)) {
                                      setInlineVideoKey(null);
                                      setFullscreenVideo({ url: openUri, name: att.name || 'Video.mp4' });
                                    } else if (/^https?:\/\//i.test(openUri)) {
                                      void Linking.openURL(openUri).catch(() => {});
                                    }
                                  }}
                                  style={styles.attachChip}
                                >
                                  {isUploading ? (
                                    <ActivityIndicator size="small" color={mine ? colors.white : colors.primary} />
                                  ) : isAudio ? (
                                    <Mic size={14} color={mine ? colors.white : colors.primary} />
                                  ) : att.type?.startsWith('video/') || /\.(mp4|mov|webm|mkv)$/i.test(att.name || att.url || '') ? (
                                    <Video size={14} color={mine ? colors.white : colors.primary} />
                                  ) : (
                                    <Paperclip size={13} color={mine ? colors.white : colors.primary} />
                                  )}
                                  <Text numberOfLines={1} style={[styles.attachChipText, mine && styles.attachChipTextMine]}>
                                    {isAudio ? (att.name || 'Tin nhắn thoại') : (att.name || 'Tệp đính kèm')}
                                    {sizeLabel ? ` · ${sizeLabel}` : ''}
                                  </Text>
                                </Pressable>
                              );
                            })}
                          </View>
                        ) : null}
                        <Text style={[styles.msgTime, mine && styles.msgTimeMine]}>
                          {isUploading ? 'Đang gửi...' : formatMessageTime(item.createdAt)}
                          {!isUploading && item.editedAt ? ' · đã sửa' : ''}
                        </Text>
                      </View>
                    )}

                    {Object.keys(reactionCounts).length > 0 ? (
                      <View style={[styles.reactionRow, mine && styles.reactionRowMine]}>
                        {Object.entries(reactionCounts).map(([emoji, count]) => (
                          <Text key={emoji} style={styles.reactionPill}>
                            {emoji} {count}
                          </Text>
                        ))}
                      </View>
                    ) : null}
                  </Pressable>
                </View>
              );
            }}
          />
        )}

        {replyTo ? (
          <View style={styles.replyBanner}>
            <View style={styles.replyBannerCopy}>
              <Text numberOfLines={1} style={styles.replyBannerTitle}>
                Trả lời {replyTo.senderName}
              </Text>
              <Text numberOfLines={1} style={styles.replyBannerText}>
                {replyTo.content || '[Tệp đính kèm]'}
              </Text>
            </View>
            <Pressable onPress={() => setReplyTo(null)} hitSlop={8}>
              <X size={17} color={colors.muted} />
            </Pressable>
          </View>
        ) : null}

        {/* Pending Attachments Preview Strip */}
        {pendingAttachments.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.pendingStrip}
            contentContainerStyle={styles.pendingStripContent}
            keyboardShouldPersistTaps="handled"
          >
            {pendingAttachments.map((item, idx) => {
              const isImg = item.mimeType.startsWith('image/');
              return (
                <View key={`${item.uri}-${idx}`} style={styles.pendingItemWrap}>
                  {isImg ? (
                    <Image source={{ uri: item.uri }} style={styles.pendingThumb} resizeMode="cover" />
                  ) : (
                    <View style={styles.pendingFileChip}>
                      <FileText size={15} color={colors.primary} />
                      <Text numberOfLines={1} style={styles.pendingFileName}>{item.name}</Text>
                    </View>
                  )}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Bỏ ${item.name}`}
                    hitSlop={6}
                    onPress={() => setPendingAttachments((prev) => prev.filter((_, i) => i !== idx))}
                    style={styles.pendingRemoveBtn}
                  >
                    <X size={11} color={colors.white} />
                  </Pressable>
                </View>
              );
            })}
          </ScrollView>
        ) : null}

        {/* Composer Bar (or Voice Recording Bar) */}
        {isRecording ? (
          <View style={styles.recordingBar}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Hủy ghi âm"
              onPress={() => { void onCancelVoiceRecording(); }}
              style={styles.recordingCancelBtn}
            >
              <Trash2 size={18} color="#DC2626" />
            </Pressable>
            <View style={styles.recordingStatus}>
              <View style={styles.recordingRedDot} />
              <Text style={styles.recordingTimerText}>
                Đang ghi âm · {String(Math.floor(recordingSec / 60)).padStart(2, '0')}:{String(recordingSec % 60).padStart(2, '0')}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Gửi tin nhắn thoại"
              onPress={() => { void onSendVoiceRecording(); }}
              style={styles.sendIconBtn}
            >
              <Send size={17} strokeWidth={2} color={colors.white} />
            </Pressable>
          </View>
        ) : (
          <View style={styles.composer}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Đính kèm"
              disabled={sending}
              hitSlop={6}
              onPress={() => {
                Keyboard.dismiss();
                setComposerDrawer((d) => (d === 'attach' ? 'none' : 'attach'));
              }}
              style={({ pressed }) => [styles.composerToolBtn, pressed && { opacity: 0.6 }, fileUploadStyles.button]}
            >
              <PlusCircle
                size={23}
                strokeWidth={1.8}
                color={FILE_UPLOAD_COLOR}
              />
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Gửi ảnh"
              disabled={sending}
              hitSlop={6}
              onPress={() => { void onPickImage(false, ['images']); }}
              style={({ pressed }) => [styles.composerToolBtn, pressed && { opacity: 0.6 }, fileUploadStyles.button]}
            >
              <ImageIcon size={22} strokeWidth={1.7} color={FILE_UPLOAD_COLOR} />
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Gửi ghi âm"
              disabled={sending}
              hitSlop={6}
              onPress={() => { void onStartVoiceRecording(); }}
              style={({ pressed }) => [styles.composerToolBtn, pressed && { opacity: 0.6 }, fileUploadStyles.button]}
            >
              <Mic size={22} strokeWidth={1.7} color={FILE_UPLOAD_COLOR} />
            </Pressable>

            <View style={styles.composerPill}>
              <TextInput
                value={draft}
                onChangeText={setDraft}
                onFocus={() => setComposerDrawer('none')}
                placeholder="Viết tin nhắn..."
                placeholderTextColor="#94A3B8"
                multiline
                style={styles.input}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Chọn emoji"
                disabled={sending}
                hitSlop={6}
                onPress={() => {
                  Keyboard.dismiss();
                  setEmojiPickerMode('message');
                  setComposerDrawer((d) => (d === 'emoji' ? 'none' : 'emoji'));
                }}
                style={({ pressed }) => [styles.emojiTriggerBtn, pressed && { opacity: 0.6 }]}
              >
                <Smile
                  size={21}
                  strokeWidth={1.75}
                  color={composerDrawer === 'emoji' ? colors.primary : '#475569'}
                />
              </Pressable>
            </View>

            {draft.trim() || pendingAttachments.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Gửi tin nhắn"
                disabled={sending}
                onPress={() => {
                  void onSend();
                }}
                style={[styles.sendIconBtn, sending && styles.sendBtnDisabled]}
              >
                {sending ? (
                  <ActivityIndicator size="small" color={colors.white} />
                ) : (
                  <Send size={17} strokeWidth={2} color={colors.white} />
                )}
              </Pressable>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Gửi cảm xúc nhanh ${quickEmoji}`}
                accessibilityHint="Nhấn giữ để đổi cảm xúc nhanh"
                disabled={sending || !quickEmojiReady}
                hitSlop={6}
                onPress={() => {
                  void onSend(quickEmoji);
                }}
                onLongPress={() => {
                  Keyboard.dismiss();
                  setEmojiPickerMode('quick');
                  setComposerDrawer('emoji');
                }}
                style={({ pressed }) => [styles.likeQuickBtn, pressed && { opacity: 0.6 }]}
              >
                <Text style={styles.likeQuickEmoji}>{quickEmoji}</Text>
              </Pressable>
            )}
          </View>
        )}

        {/* Attachment Utility Drawer (+ button, matching reference Image 2) */}
        {composerDrawer === 'attach' ? (
          <View style={styles.attachDrawer}>
            {[
              { label: 'Camera', Icon: Camera, onPress: () => void onPickImage(true, ['images']) },
              { label: 'Video', Icon: Video, onPress: () => void onPickImage(false, ['videos']) },
              { label: 'Tệp', Icon: FileText, onPress: () => void onPickDocument() },
              { label: 'Thư viện', Icon: ImageIcon, onPress: () => void onPickImage(false, ['images', 'videos']) },
              { label: 'Ghi âm', Icon: Mic, onPress: () => void onStartVoiceRecording() },
            ].map(({ label, Icon, onPress }) => (
              <Pressable
                key={label}
                accessibilityRole="button"
                onPress={onPress}
                style={({ pressed }) => [styles.attachTile, pressed && { opacity: 0.72 }, fileUploadStyles.button]}
              >
                <View style={[styles.attachTileCircle, fileUploadStyles.button]}>
                  <Icon size={22} strokeWidth={1.9} color={FILE_UPLOAD_COLOR} />
                </View>
                <Text numberOfLines={1} style={[styles.attachTileLabel, fileUploadStyles.text]}>{label}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        {/* Full ERP Emoji Picker Drawer */}
        {composerDrawer === 'emoji' ? (
          <View style={styles.emojiDrawer}>
            {emojiPickerMode === 'quick' ? (
              <View style={styles.quickEmojiHeader}>
                <Text style={styles.quickEmojiTitle}>Chọn cảm xúc nhanh</Text>
                <Pressable accessibilityRole="button" accessibilityLabel="Đóng chọn cảm xúc nhanh" hitSlop={8} onPress={() => setComposerDrawer('none')}>
                  <X size={18} color={colors.ink} />
                </Pressable>
              </View>
            ) : null}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.emojiCatBar}
              contentContainerStyle={styles.emojiCatBarContent}
              keyboardShouldPersistTaps="handled"
            >
              {EMOJI_CATEGORIES.map((cat, idx) => {
                const active = idx === emojiCategoryIdx;
                return (
                  <Pressable
                    key={cat.title}
                    onPress={() => setEmojiCategoryIdx(idx)}
                    style={[styles.emojiCatTab, active && styles.emojiCatTabActive]}
                  >
                    <Text style={styles.emojiCatIcon}>{cat.icon}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            <ScrollView
              style={styles.emojiGridScroll}
              contentContainerStyle={styles.emojiGridContent}
              keyboardShouldPersistTaps="handled"
            >
              {EMOJI_CATEGORIES[emojiCategoryIdx].emojis.map((em, idx) => (
                <Pressable
                  key={`${em}-${idx}`}
                  accessibilityRole="button"
                  accessibilityLabel={emojiPickerMode === 'quick' ? `Dùng ${em} làm cảm xúc nhanh` : `Chèn ${em}`}
                  onPress={() => { void onPickComposerEmoji(em); }}
                  style={({ pressed }) => [styles.emojiCell, pressed && styles.emojiCellPressed]}
                >
                  <Text style={styles.emojiCellText}>{em}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        ) : null}

        {/* Zalo-style Long-Press Message & File Action Modal */}
        {actionMessage ? (() => {
          const isMineAction = getSenderId(actionMessage) === myId;
          const firstAtt = actionMessage.attachments?.[0];
          const firstIsImg = firstAtt ? isImageAttachment(firstAtt) : false;
          const firstIsVideo = firstAtt ? isVideoAttachment(firstAtt) : false;
          const firstIsAudio = firstAtt ? isAudioAttachment(firstAtt) : false;
          const saveLabel = firstIsImg ? 'Lưu ảnh' : firstIsVideo ? 'Lưu video' : 'Lưu file';

          const gridActions: Array<{
            key: string;
            label: string;
            color: string;
            Icon: typeof Reply;
            onPress: () => void;
          }> = [
            {
              key: 'reply',
              label: 'Trả lời',
              color: '#7C3AED',
              Icon: Reply,
              onPress: () => {
                setReplyTo(actionMessage);
                setActionMessage(null);
              },
            },
            {
              key: 'pin',
              label: 'Ghim',
              color: '#F97316',
              Icon: Pin,
              onPress: () => {
                void onPinMessage(actionMessage);
              },
            },
          ];

          if (firstAtt) {
            gridActions.push({
              key: 'save',
              label: saveLabel,
              color: '#16A34A',
              Icon: Download,
              onPress: () => {
                void onSaveAttachment(firstAtt);
              },
            });
          }

          gridActions.push({
            key: 'detail',
            label: 'Chi tiết',
            color: '#475569',
            Icon: Info,
            onPress: () => {
              const target = actionMessage;
              setActionMessage(null);
              const lines = [
                `Người gửi: ${target.senderName || 'Đồng nghiệp'}`,
                `Thời gian: ${formatMessageTime(target.createdAt)} · ${formatDateSeparator(target.createdAt)}`,
              ];
              if (firstAtt) {
                lines.push(`Tệp: ${firstAtt.name}`);
                const sz = formatFileSize(firstAtt.size);
                if (sz) lines.push(`Dung lượng: ${sz}`);
              } else if (target.content) {
                lines.push(`Nội dung: ${target.content.slice(0, 120)}`);
              }
              Alert.alert('Chi tiết tin nhắn', lines.join('\n'));
            },
          });

          if (!isMineAction) {
            gridActions.push({
              key: 'report',
              label: 'Báo cáo',
              color: '#EA580C',
              Icon: Flag,
              onPress: () => {
                setReportTarget({ roomId: activeRoom._id, messageId: actionMessage._id });
                setActionMessage(null);
              },
            });
            gridActions.push({
              key: 'block',
              label: 'Chặn',
              color: '#DC2626',
              Icon: Ban,
              onPress: () => {
                const senderId = getSenderId(actionMessage);
                setActionMessage(null);
                showHrConfirm({
                  title: 'Chặn người dùng?',
                  message:
                    'Hai người sẽ không nhắn tin riêng được. Trong nhóm chung, nội dung của người bị chặn được ẩn và bạn không nhận thông báo từ họ. Có thể bỏ chặn trong Quyền riêng tư.',
                  confirmLabel: 'Chặn',
                  destructive: true,
                  onConfirm: async () => {
                    try {
                      await privacyApi.block(senderId);
                      setReplyTo(null);
                      setMessages([]);
                      await loadMessages(activeRoom._id);
                      await loadRooms(true);
                    } catch (cause) {
                      Alert.alert('Chưa chặn được', cause instanceof Error ? cause.message : 'Vui lòng thử lại.');
                    }
                  },
                });
              },
            });
          } else {
            gridActions.push({
              key: 'recall',
              label: 'Thu hồi',
              color: '#DC2626',
              Icon: Trash2,
              onPress: () => {
                void onRecallMessage(actionMessage);
              },
            });
          }

          return (
            <Modal
              visible
              transparent
              animationType="fade"
              statusBarTranslucent
              onRequestClose={() => setActionMessage(null)}
            >
              <Pressable
                style={[styles.zaloActionBackdrop, { paddingBottom: Math.max(insets.bottom, 16) + 10 }]}
                onPress={() => setActionMessage(null)}
              >
                {/* 1. Highlighted Message / File Preview */}
                <View style={[styles.zaloPreviewOuter, isMineAction && styles.zaloPreviewOuterMine]}>
                  <Pressable onPress={() => {}} style={styles.zaloPreviewBox}>
                    {firstAtt && firstIsImg ? (
                      <Image
                        source={{ uri: resolveMediaUrl(firstAtt.url) }}
                        resizeMode="cover"
                        style={styles.zaloPreviewImage}
                      />
                    ) : firstAtt && firstIsVideo ? (
                      <View style={styles.zaloPreviewVideo}>
                        {getCloudinaryVideoPoster(resolveRemoteMediaUrl(firstAtt.url)) ? (
                          <Image
                            source={{ uri: getCloudinaryVideoPoster(resolveRemoteMediaUrl(firstAtt.url))! }}
                            resizeMode="cover"
                            style={StyleSheet.absoluteFillObject}
                          />
                        ) : null}
                        <View style={styles.zaloPreviewVideoPlay}>
                          <Play size={22} color="#0F172A" fill="#0F172A" style={{ marginLeft: 2 }} />
                        </View>
                        <View style={styles.zaloPreviewVideoBar}>
                          <View style={styles.zaloPreviewMiniBadge}>
                            <Play size={11} color={colors.white} fill={colors.white} style={{ marginLeft: 1 }} />
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text numberOfLines={1} style={styles.zaloPreviewVideoTitle}>
                              {firstAtt.name || 'Video.mp4'}
                            </Text>
                            {formatFileSize(firstAtt.size) ? (
                              <Text style={styles.zaloPreviewVideoSub}>
                                {formatFileSize(firstAtt.size)}
                              </Text>
                            ) : null}
                          </View>
                        </View>
                      </View>
                    ) : firstAtt ? (
                      <View style={[styles.zaloPreviewFileCard, isMineAction && styles.zaloPreviewFileCardMine]}>
                        <View
                          style={[
                            styles.zaloPreviewFileIcon,
                            { backgroundColor: firstIsAudio ? '#7C5CFA' : '#2563EB' },
                          ]}
                        >
                          {firstIsAudio ? (
                            <Mic size={19} color={colors.white} />
                          ) : (
                            <FileText size={19} color={colors.white} />
                          )}
                        </View>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text numberOfLines={1} style={styles.zaloPreviewFileName}>
                            {firstAtt.name || 'Tệp đính kèm'}
                          </Text>
                          <Text numberOfLines={1} style={styles.zaloPreviewFileMeta}>
                            {getFileExtensionLabel(firstAtt.name, firstAtt.type)}
                            {formatFileSize(firstAtt.size) ? ` · ${formatFileSize(firstAtt.size)}` : ''}
                          </Text>
                        </View>
                      </View>
                    ) : (
                      <View style={[styles.zaloPreviewTextCard, isMineAction && styles.zaloPreviewTextCardMine]}>
                        <Text numberOfLines={4} style={[styles.zaloPreviewTextBody, isMineAction && { color: colors.white }]}>
                          {actionMessage.content}
                        </Text>
                      </View>
                    )}
                  </Pressable>
                  <Text style={styles.zaloPreviewTime}>{formatMessageTime(actionMessage.createdAt)}</Text>
                </View>

                {/* 2. Floating White Emoji Reaction Pill */}
                <Pressable style={styles.zaloEmojiPill} onPress={() => {}}>
                  {QUICK_REACTIONS.map((emoji) => (
                    <Pressable
                      key={emoji}
                      accessibilityRole="button"
                      accessibilityLabel={`Thả cảm xúc ${emoji}`}
                      onPress={() => {
                        void onReact(actionMessage, emoji);
                      }}
                      style={({ pressed }) => [styles.zaloEmojiBtn, pressed && { transform: [{ scale: 1.2 }] }]}
                    >
                      <Text style={styles.zaloEmojiChar}>{emoji}</Text>
                    </Pressable>
                  ))}
                </Pressable>

                {/* 3. Floating White 4-Column Action Grid Card */}
                <Pressable style={styles.zaloActionGrid} onPress={() => {}}>
                  {gridActions.map(({ key, label, color, Icon, onPress }) => (
                    <Pressable
                      key={key}
                      accessibilityRole="button"
                      onPress={onPress}
                      style={({ pressed }) => [styles.zaloActionTile, pressed && { opacity: 0.65 }]}
                    >
                      <Icon size={24} strokeWidth={1.7} color={color} />
                      <Text numberOfLines={2} style={styles.zaloActionLabel}>
                        {label}
                      </Text>
                    </Pressable>
                  ))}
                </Pressable>
              </Pressable>
            </Modal>
          );
        })() : null}
        <ChatReportForm target={reportTarget} onClose={() => setReportTarget(null)} />

        {/* Fullscreen In-App Image Viewer Modal */}
        {fullscreenImage ? (
          <Modal
            visible
            animationType="fade"
            statusBarTranslucent
            onRequestClose={() => setFullscreenImage(null)}
          >
            <View style={styles.fullscreenVideoRoot}>
              <View style={styles.fullscreenVideoHeader}>
                <Text numberOfLines={1} style={styles.fullscreenVideoTitle}>
                  {fullscreenImage.name}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Đóng hình ảnh"
                  hitSlop={10}
                  onPress={() => setFullscreenImage(null)}
                  style={styles.fullscreenVideoCloseBtn}
                >
                  <X size={22} color={colors.white} />
                </Pressable>
              </View>
              <Pressable
                style={styles.fullscreenImageStage}
                onPress={() => setFullscreenImage(null)}
              >
                <Image
                  source={{ uri: fullscreenImage.uri }}
                  resizeMode="contain"
                  style={styles.fullscreenImageView}
                />
              </Pressable>
            </View>
          </Modal>
        ) : null}

        {/* Fullscreen In-App Video Player Modal */}
        {fullscreenVideo ? (
          <Modal
            visible
            animationType="fade"
            statusBarTranslucent
            onRequestClose={() => setFullscreenVideo(null)}
          >
            <View style={styles.fullscreenVideoRoot}>
              <View style={styles.fullscreenVideoHeader}>
                <Text numberOfLines={1} style={styles.fullscreenVideoTitle}>
                  {fullscreenVideo.name}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Đóng video"
                  hitSlop={10}
                  onPress={() => setFullscreenVideo(null)}
                  style={styles.fullscreenVideoCloseBtn}
                >
                  <X size={22} color={colors.white} />
                </Pressable>
              </View>
              <WebView
                source={{
                  html: buildInlineVideoHtml(
                    fullscreenVideo.url,
                    getCloudinaryVideoPoster(fullscreenVideo.url),
                  ),
                  baseUrl: 'https://res.cloudinary.com',
                }}
                style={styles.fullscreenVideoWebView}
                originWhitelist={['*']}
                androidLayerType="hardware"
                mixedContentMode="compatibility"
                allowsInlineMediaPlayback
                mediaPlaybackRequiresUserAction={false}
                allowsFullscreenVideo
                javaScriptEnabled
                domStorageEnabled
                scrollEnabled={false}
              />
            </View>
          </Modal>
        ) : null}
      </KeyboardAvoidingView>
    );

    return embedded ? threadView : <Screen>{threadView}</Screen>;
  }

  // --- Room List View ---
  const listView = (
    <View style={styles.listRoot}>
      {/* Top pastel icy-aqua gradient backdrop with subtle geometric motifs */}
      <View pointerEvents="none" style={styles.topBackdrop}>
        <Svg width="100%" height="100%" viewBox="0 0 360 150" preserveAspectRatio="none">
          <Defs>
            <LinearGradient id="chatTopBg" x1="0" y1="0" x2="0.2" y2="1">
              <Stop offset="0%" stopColor="#D8EFFC" />
              <Stop offset="58%" stopColor="#E9F4FD" />
              <Stop offset="100%" stopColor="#F5FAFE" />
            </LinearGradient>
            <RadialGradient id="chatTopGlow" cx="88%" cy="14%" rx="50%" ry="68%">
              <Stop offset="0%" stopColor="#8FD3FA" stopOpacity="0.45" />
              <Stop offset="100%" stopColor="#8FD3FA" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width="360" height="150" fill="url(#chatTopBg)" />
          <Rect x="0" y="0" width="360" height="150" fill="url(#chatTopGlow)" />
          <Path
            d="M 185 150 C 235 106, 294 98, 360 72 L 360 150 Z"
            fill="#2463EB"
            fillOpacity={0.045}
          />
          <Circle
            cx="326"
            cy="20"
            r="60"
            fill="none"
            stroke="#2463EB"
            strokeOpacity={0.08}
            strokeWidth={1.2}
          />
          <Circle
            cx="326"
            cy="20"
            r="36"
            fill="none"
            stroke="#2463EB"
            strokeOpacity={0.07}
            strokeWidth={1}
          />
          <Circle cx="244" cy="24" r="2.2" fill="#2463EB" fillOpacity={0.12} />
          <Circle cx="258" cy="16" r="1.8" fill="#2463EB" fillOpacity={0.09} />
          <Circle cx="256" cy="32" r="1.6" fill="#2463EB" fillOpacity={0.1} />
          <Circle cx="270" cy="26" r="2" fill="#2463EB" fillOpacity={0.08} />
        </Svg>
      </View>

      {/* Top header & pill filter chips on pastel sky area */}
      <View style={styles.topZone}>
        <View style={styles.headerRow}>
          <Text style={styles.title}>Trò chuyện</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Cuộc trò chuyện mới"
            onPress={() => {
              void openNewChatModal();
            }}
            style={({ pressed }) => [styles.newChatBtn, pressed && styles.newChatBtnPressed]}
          >
            <Plus size={19} color={colors.white} strokeWidth={2.2} />
          </Pressable>
        </View>

        <View style={styles.filters}>
          {(
            [
              { key: 'all', label: 'Tất cả' },
              { key: 'unread', label: 'Chưa đọc' },
              { key: 'group', label: 'Nhóm' },
            ] as const
          ).map((tab) => {
            const active = filter === tab.key;
            return (
              <Pressable
                key={tab.key}
                onPress={() => setFilter(tab.key)}
                style={[styles.filterPill, active && styles.filterPillActive]}
              >
                <Text style={[styles.filterText, active && styles.filterTextActive]}>
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Rounded white sheet containing search bar & flat conversation list */}
      <View style={styles.whiteSheet}>
        <View style={styles.searchWrap}>
          <Search size={17} color="#94A3B8" strokeWidth={1.9} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Tìm theo tên đồng nghiệp, nhóm..."
            placeholderTextColor="#94A3B8"
            style={styles.searchInput}
          />
        </View>

        <ScrollView
          contentContainerStyle={styles.sheetScrollContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={roomsRefreshing}
              onRefresh={() => {
                setRoomsRefreshing(true);
                void loadRooms(true);
              }}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
        >
          {roomsLoading && !rooms.length ? (
            <CenteredPageLoader />
          ) : roomsError && !rooms.length ? (
            <View style={styles.stateBox}>
              <PopupError error={roomsError} />
              <Pressable
                onPress={() => {
                  void loadRooms();
                }}
                style={styles.retryBtn}
              >
                <Text style={styles.retryBtnText}>Thử tải lại</Text>
              </Pressable>
            </View>
          ) : !filteredRooms.length ? (
            <View style={styles.stateBox}>
              <IgenEmptyState
                message={
                  rooms.length
                    ? 'Không có hội thoại nào khớp bộ lọc.'
                    : 'Chưa có cuộc trò chuyện nội bộ nào. Bấm "Mới" để bắt đầu.'
                }
              />
            </View>
          ) : (
            <View style={styles.list}>
              {filteredRooms.map((room, idx) => {
                const name = getRoomDisplayName(room, myId);
                const unread = room.unreadCount ?? 0;
                const pinned = isRoomPinned(room, myId);
                return (
                  <Pressable
                    key={room._id}
                    onPress={() => openRoom(room)}
                    style={({ pressed }) => [
                      styles.row,
                      idx > 0 && styles.rowDivider,
                      pressed && styles.rowPressed,
                    ]}
                  >
                    <View
                      style={[
                        styles.avatar,
                        { backgroundColor: getAvatarTone(room._id || name) },
                      ]}
                    >
                      <Text style={styles.initials}>{getInitials(name)}</Text>
                    </View>
                    <View style={styles.copy}>
                      <View style={styles.nameLine}>
                        <View style={styles.roomNameWrap}>
                          {pinned ? <Pin size={12} color={colors.primary} /> : null}
                          <Text numberOfLines={1} style={[styles.name, unread > 0 && styles.nameUnread]}>
                            {name}
                          </Text>
                        </View>
                        <Text style={styles.time}>
                          {formatMessageTime(room.lastMessage?.createdAt || room.updatedAt)}
                        </Text>
                      </View>
                      <View style={styles.previewLine}>
                        <Text
                          numberOfLines={1}
                          style={[styles.message, unread > 0 && styles.messageUnread]}
                        >
                          {formatLastMessagePreview(room)}
                        </Text>
                        {unread > 0 ? (
                          <View style={styles.unreadBadge}>
                            <Text style={styles.unreadBadgeText}>
                              {unread > 99 ? '99+' : unread}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}
        </ScrollView>
      </View>

      {/* New Chat Modal */}
      {newChatOpen ? (
        <Modal
          visible
          transparent
          animationType="slide"
          onRequestClose={() => setNewChatOpen(false)}
        >
        <Pressable style={styles.modalBackdrop} onPress={() => setNewChatOpen(false)}>
          <Pressable style={styles.newChatSheet} onPress={() => { }}>
            <View style={styles.modalHandle} />

            {selectedIds.length > 1 ? (
              <TextInput
                value={groupName}
                onChangeText={setGroupName}
                placeholder="Nhập tên nhóm..."
                placeholderTextColor={colors.muted}
                style={styles.modalInput}
              />
            ) : null}

            <TextInput
              value={colleagueSearch}
              onChangeText={setColleagueSearch}
              placeholder="Tìm đồng nghiệp..."
              placeholderTextColor={colors.muted}
              style={styles.modalInput}
            />

            {colleaguesLoading ? (
              <View style={styles.modalLoading}>
                <ActivityIndicator size="small" color={colors.primary} />
              </View>
            ) : (
              <ScrollView style={styles.colleagueList} showsVerticalScrollIndicator={false}>
                {filteredColleagues.map((person) => {
                  const id = person._id || person.id || person.uid || '';
                  if (!id) return null;
                  const selected = selectedIds.includes(id);
                  return (
                    <Pressable
                      key={id}
                      onPress={() => toggleSelectColleague(id)}
                      style={[styles.colleagueRow, selected && styles.colleagueRowSelected]}
                    >
                      <View style={[styles.colleagueAvatar, { backgroundColor: getAvatarTone(id || person.displayName) }]}>
                        <Text style={styles.colleagueInitials}>{getInitials(person.displayName)}</Text>
                      </View>
                      <View style={styles.colleagueCopy}>
                        <Text numberOfLines={1} style={styles.colleagueName}>
                          {person.displayName}
                        </Text>
                        {person.email ? (
                          <Text numberOfLines={1} style={styles.colleagueEmail}>
                            {person.email}
                          </Text>
                        ) : null}
                      </View>
                      {selected ? <Check size={17} color={colors.primary} /> : <View style={styles.checkPlaceholder} />}
                    </Pressable>
                  );
                })}
                {!filteredColleagues.length ? (
                  <Text style={styles.emptyColleagueText}>Không tìm thấy đồng nghiệp nào.</Text>
                ) : null}
              </ScrollView>
            )}

            <Pressable
              disabled={creatingRoom || selectedIds.length === 0}
              onPress={() => {
                void onCreateRoom();
              }}
              style={[
                styles.createBtn,
                (creatingRoom || selectedIds.length === 0) && styles.sendBtnDisabled,
              ]}
            >
              {creatingRoom ? (
                <ActivityIndicator size="small" color={colors.white} />
              ) : (
                <Text style={styles.createBtnText}>
                  {selectedIds.length > 1
                    ? `Tạo nhóm (${selectedIds.length})`
                    : 'Bắt đầu trò chuyện'}
                </Text>
              )}
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
      ) : null}
    </View>
  );

  return embedded ? listView : <Screen backgroundColor="#D8EFFC">{listView}</Screen>;
}

export function EmbeddedInternalChatScreen() {
  return <InternalChatScreen embedded />;
}

const styles = StyleSheet.create({
  listRoot: { flex: 1, backgroundColor: '#D8EFFC' },
  topBackdrop: { position: 'absolute', top: 0, left: 0, right: 0, height: 150 },
  topZone: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 14 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  title: { color: colors.ink, fontSize: 21, fontWeight: '700', letterSpacing: -0.2 },
  newChatBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  newChatBtnPressed: { opacity: 0.82 },
  filters: { flexDirection: 'row', gap: 8, marginTop: 12 },
  filterPill: {
    backgroundColor: colors.white,
    paddingHorizontal: 14,
    paddingVertical: 6.5,
    borderRadius: 999,
  },
  filterPillActive: { backgroundColor: colors.primary },
  filterText: { color: '#334155', fontSize: 12.5, fontWeight: '400' },
  filterTextActive: { color: colors.white, fontWeight: '500' },
  whiteSheet: {
    flex: 1,
    backgroundColor: colors.white,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingTop: 14,
    overflow: 'hidden',
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F6F8FC',
    borderWidth: 1,
    borderColor: '#DCE5F2',
    borderRadius: 99,
    height: 40,
    paddingHorizontal: 14,
    marginHorizontal: 14,
    marginBottom: 12,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    color: '#111827',
    paddingVertical: 0,
  },
  sheetScrollContent: { paddingBottom: 24, flexGrow: 1 },
  list: {},
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 13,
    backgroundColor: colors.white,
  },
  rowDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#F1F4F9',
  },
  rowPressed: { backgroundColor: '#F7F9FC' },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: { color: colors.white, fontSize: 16, fontWeight: '700' },
  copy: { flex: 1, marginLeft: 13 },
  nameLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  roomNameWrap: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 5 },
  name: { color: '#0F172A', fontSize: 15.5, fontWeight: '500', flex: 1 },
  nameUnread: { fontWeight: '600' },
  time: { color: '#64748B', fontSize: 12.5, fontWeight: '400' },
  previewLine: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 3 },
  message: { flex: 1, color: '#64748B', fontSize: 13.5, fontWeight: '400' },
  messageUnread: { color: '#0F172A', fontWeight: '500' },
  unreadBadge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#EF4444',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  unreadBadgeText: { color: colors.white, fontSize: 11, fontWeight: '600' },
  stateBox: { flex: 1, minHeight: 320, padding: 28, alignItems: 'center', justifyContent: 'center', gap: 10 },
  stateText: { color: colors.muted, fontSize: 13, textAlign: 'center', lineHeight: 19 },
  errorText: { color: '#B91C1C', fontSize: 12, textAlign: 'center', lineHeight: 18 },
  retryBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: 15,
    paddingVertical: 8,
    borderRadius: 10,
    marginTop: 4,
  },
  retryBtnText: { color: colors.white, fontSize: 12, fontWeight: '600' },

  // Thread view (AMIS Chat clean white style)
  threadContainer: { flex: 1, backgroundColor: colors.white },
  threadHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 10,
    backgroundColor: colors.white,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#EEF2F7',
    gap: 10,
  },
  backBtn: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  threadAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  threadAvatarText: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '700',
  },
  threadHeaderCopy: { flex: 1, minWidth: 0 },
  threadTitle: { color: '#0F172A', fontSize: 16, fontWeight: '600' },
  threadSubtitle: { color: '#64748B', fontSize: 12, fontWeight: '400', marginTop: 1 },
  headerIconBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 10 },
  messagesContent: { paddingHorizontal: 14, paddingVertical: 12, gap: 8, flexGrow: 1, backgroundColor: colors.white },
  datePillWrap: {
    alignItems: 'center',
    marginVertical: 10,
  },
  datePill: {
    backgroundColor: '#F3F4F6',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  datePillText: {
    color: '#374151',
    fontSize: 12,
    fontWeight: '400',
  },
  loadOlderBtn: {
    alignSelf: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 99,
    backgroundColor: '#F3F4F6',
    marginBottom: 8,
  },
  loadOlderText: { color: '#475569', fontSize: 12, fontWeight: '500' },
  emptyThreadText: {
    color: '#64748B',
    fontSize: 13.5,
    textAlign: 'center',
    marginTop: 40,
  },
  msgRow: { alignItems: 'flex-start', maxWidth: '80%' },
  msgRowMine: { alignSelf: 'flex-end', alignItems: 'flex-end' },
  senderLabel: { color: '#64748B', fontSize: 11.5, fontWeight: '500', marginBottom: 3, marginLeft: 6 },
  bubble: {
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
    maxWidth: '100%',
  },
  bubbleOther: {
    backgroundColor: '#F3F4F6',
  },
  bubbleMine: {
    backgroundColor: '#1A63F6',
  },
  bubbleText: { color: '#0F172A', fontSize: 15, lineHeight: 21, fontWeight: '400' },
  bubbleTextMine: { color: colors.white },
  deletedBubble: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  deletedText: { color: '#9CA3AF', fontSize: 14.5, fontWeight: '400' },
  bigEmojiText: { fontSize: 34, lineHeight: 40, paddingVertical: 2 },
  msgTime: { color: '#94A3B8', fontSize: 10.5, marginTop: 4, alignSelf: 'flex-end' },
  msgTimeMine: { color: 'rgba(255,255,255,0.78)' },
  replyQuote: {
    borderLeftWidth: 2,
    borderLeftColor: colors.primary,
    paddingLeft: 8,
    marginBottom: 6,
    opacity: 0.9,
  },
  replyQuoteMine: { borderLeftColor: 'rgba(255,255,255,0.7)' },
  replyQuoteName: { color: colors.primary, fontSize: 10, fontWeight: '700' },
  replyQuoteBody: { color: colors.muted, fontSize: 10 },
  replyQuoteTextMine: { color: 'rgba(255,255,255,0.9)' },
  attachList: { gap: 4, marginTop: 4 },
  attachChip: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: 230 },
  attachChipText: { color: colors.primary, fontSize: 12.5, fontWeight: '600', flexShrink: 1 },
  attachChipTextMine: { color: colors.white },
  reactionRow: { flexDirection: 'row', gap: 4, marginTop: 3 },
  reactionRowMine: { justifyContent: 'flex-end' },
  reactionPill: {
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 99,
    paddingHorizontal: 6,
    paddingVertical: 2,
    fontSize: 10,
    overflow: 'hidden',
  },
  replyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EAF2FF',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: '#D6E5FF',
    gap: 10,
  },
  replyBannerCopy: { flex: 1 },
  replyBannerTitle: { color: colors.primary, fontSize: 10, fontWeight: '800' },
  replyBannerText: { color: colors.ink, fontSize: 11, marginTop: 1 },
  composer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: colors.white,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#EEF2F7',
  },
  composerPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F3F4F6',
    borderRadius: 22,
    paddingLeft: 14,
    paddingRight: 6,
    paddingVertical: 2,
    minHeight: 40,
  },
  input: {
    flex: 1,
    minHeight: 36,
    maxHeight: 108,
    paddingVertical: 7,
    fontSize: 15,
    color: '#0F172A',
    fontWeight: '400',
  },
  sendIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#1A63F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  likeQuickBtn: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  likeQuickEmoji: {
    fontSize: 24,
  },
  sendBtnDisabled: { opacity: 0.45 },

  // Modals
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.35)',
    justifyContent: 'flex-end',
  },
  actionSheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 18,
    paddingBottom: 28,
    gap: 8,
  },
  emojiBar: { flexDirection: 'row', justifyContent: 'space-around', marginBottom: 8 },
  emojiBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#F3F6FB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emojiText: { fontSize: 20 },
  actionRow: { paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  actionRowText: { color: colors.ink, fontSize: 14, fontWeight: '600', textAlign: 'center' },
  actionRowDanger: { color: '#C74848', fontSize: 14, fontWeight: '700', textAlign: 'center' },

  newChatSheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 26,
    maxHeight: '82%',
  },
  modalHandle: {
    width: 38,
    height: 4,
    borderRadius: 99,
    backgroundColor: '#D6DFEC',
    alignSelf: 'center',
    marginBottom: 12,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  modalTitle: { color: colors.ink, fontSize: 16, fontWeight: '800' },
  modalClose: { color: colors.primary, fontSize: 12, fontWeight: '700' },
  modalInput: {
    backgroundColor: colors.background,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 12,
    color: colors.ink,
    marginBottom: 10,
  },
  modalLoading: { paddingVertical: 30, alignItems: 'center' },
  colleagueList: { maxHeight: 300, marginBottom: 12 },
  colleagueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 12,
    gap: 10,
    marginBottom: 4,
  },
  colleagueRowSelected: { backgroundColor: '#EAF2FF' },
  colleagueAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#2563EB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  colleagueInitials: { color: colors.white, fontSize: 13.5, fontWeight: '700' },
  colleagueCopy: { flex: 1 },
  colleagueName: { color: colors.ink, fontSize: 13, fontWeight: '700' },
  colleagueEmail: { color: colors.muted, fontSize: 10, marginTop: 2 },
  checkPlaceholder: { width: 17, height: 17 },
  emptyColleagueText: { color: colors.muted, fontSize: 11, textAlign: 'center', paddingVertical: 20 },
  createBtn: {
    backgroundColor: colors.primary,
    minHeight: 44,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  createBtnText: { color: colors.white, fontSize: 13, fontWeight: '700' },
  attachImageWrap: {
    position: 'relative',
    borderRadius: 12,
    overflow: 'hidden',
  },
  attachImage: {
    width: 210,
    height: 155,
    borderRadius: 12,
    backgroundColor: '#E2E8F0',
  },
  imageOnlyWrap: {
    gap: 6,
  },
  imageOnlyCard: {
    position: 'relative',
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(15, 23, 42, 0.08)',
    backgroundColor: '#F1F5F9',
  },
  imageOnlyImg: {
    width: 224,
    height: 172,
  },
  imageUploadOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(15, 23, 42, 0.36)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  imageUploadPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 99,
  },
  imageUploadText: {
    color: colors.white,
    fontSize: 12,
    fontWeight: '600',
  },
  imageTimeBadge: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    backgroundColor: 'rgba(15, 23, 42, 0.56)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 99,
  },
  imageTimeText: {
    color: colors.white,
    fontSize: 10.5,
    fontWeight: '500',
  },
  voiceOnlyWrap: {
    gap: 6,
  },
  voiceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 214,
    maxWidth: 260,
    paddingHorizontal: 11,
    paddingVertical: 10,
    borderRadius: 18,
    borderWidth: 1,
  },
  voiceCardMine: {
    backgroundColor: '#EFF6FF',
    borderColor: '#DBEAFE',
  },
  voiceCardOther: {
    backgroundColor: '#F3F4F6',
    borderColor: '#E5E7EB',
  },
  voicePlayCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#2563EB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  voiceBody: {
    flex: 1,
    gap: 5,
  },
  voiceWaveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    height: 22,
  },
  voiceWaveBar: {
    width: 3,
    borderRadius: 2,
  },
  voiceMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  voiceMetaText: {
    color: '#334155',
    fontSize: 11.5,
    fontWeight: '600',
    flexShrink: 1,
  },
  voiceTimeText: {
    color: '#64748B',
    fontSize: 10.5,
    fontWeight: '400',
  },
  videoOnlyWrap: {
    gap: 6,
  },
  videoCard: {
    width: 264,
    padding: 9,
    borderRadius: 16,
    borderWidth: 1,
    gap: 10,
  },
  videoCardMine: {
    backgroundColor: '#EEF5FF',
    borderColor: '#DCE8FD',
  },
  videoCardOther: {
    backgroundColor: '#F3F4F6',
    borderColor: '#E5E7EB',
  },
  videoPreviewBox: {
    width: '100%',
    height: 156,
    borderRadius: 12,
    backgroundColor: '#111C28',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    position: 'relative',
  },
  videoPosterTouch: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoWebView: {
    width: '100%',
    height: '100%',
    backgroundColor: '#000000',
  },
  videoExpandBtn: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullscreenVideoRoot: {
    flex: 1,
    backgroundColor: '#000000',
    paddingTop: Platform.OS === 'ios' ? 48 : 36,
  },
  fullscreenVideoHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
  },
  fullscreenVideoTitle: {
    flex: 1,
    color: colors.white,
    fontSize: 15,
    fontWeight: '600',
  },
  fullscreenVideoCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullscreenVideoWebView: {
    flex: 1,
    backgroundColor: '#000000',
  },
  fullscreenImageStage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 24,
  },
  fullscreenImageView: {
    width: '100%',
    height: '100%',
  },
  // Zalo-style Long-Press Action Overlay
  zaloActionBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.64)',
    justifyContent: 'flex-end',
    paddingHorizontal: 14,
    gap: 10,
  },
  zaloPreviewOuter: {
    alignItems: 'flex-start',
    gap: 6,
  },
  zaloPreviewOuterMine: {
    alignItems: 'flex-end',
  },
  zaloPreviewBox: {
    maxWidth: '86%',
  },
  zaloPreviewImage: {
    width: 220,
    height: 180,
    borderRadius: 16,
    backgroundColor: '#1E293B',
  },
  zaloPreviewVideo: {
    width: 274,
    height: 158,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  zaloPreviewVideoPlay: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(255,255,255,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  zaloPreviewVideoBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
  },
  zaloPreviewMiniBadge: {
    width: 24,
    height: 24,
    borderRadius: 6,
    backgroundColor: '#7C5CFA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  zaloPreviewVideoTitle: {
    color: colors.white,
    fontSize: 13,
    fontWeight: '700',
  },
  zaloPreviewVideoSub: {
    color: 'rgba(255,255,255,0.8)',
    fontSize: 11,
  },
  zaloPreviewFileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 236,
    maxWidth: 288,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 16,
    backgroundColor: colors.white,
  },
  zaloPreviewFileCardMine: {
    backgroundColor: '#E5F2FF',
  },
  zaloPreviewFileIcon: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zaloPreviewFileName: {
    color: '#0F172A',
    fontSize: 14,
    fontWeight: '700',
  },
  zaloPreviewFileMeta: {
    color: '#64748B',
    fontSize: 12,
    marginTop: 2,
  },
  zaloPreviewTextCard: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 16,
    backgroundColor: colors.white,
  },
  zaloPreviewTextCardMine: {
    backgroundColor: '#1A63F6',
  },
  zaloPreviewTextBody: {
    color: '#0F172A',
    fontSize: 15,
    lineHeight: 21,
  },
  zaloPreviewTime: {
    color: 'rgba(255,255,255,0.88)',
    fontSize: 12,
    fontWeight: '500',
    paddingHorizontal: 4,
  },
  zaloEmojiPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    backgroundColor: colors.white,
    borderRadius: 18,
    paddingVertical: 10,
    paddingHorizontal: 10,
  },
  zaloEmojiBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zaloEmojiChar: {
    fontSize: 27,
  },
  zaloActionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    backgroundColor: colors.white,
    borderRadius: 20,
    paddingVertical: 18,
    paddingHorizontal: 6,
    rowGap: 20,
  },
  zaloActionTile: {
    width: '25%',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 4,
  },
  zaloActionLabel: {
    color: '#1E293B',
    fontSize: 12,
    fontWeight: '500',
    textAlign: 'center',
  },
  videoCenterPlay: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(148, 163, 184, 0.36)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  videoFileBadge: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#7C5CFA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoFooterCopy: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  videoFileName: {
    color: '#0F172A',
    fontSize: 13.5,
    fontWeight: '700',
  },
  videoMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  videoStatusLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 1,
  },
  videoMetaText: {
    color: '#64748B',
    fontSize: 11.5,
    fontWeight: '400',
    flexShrink: 1,
  },
  videoTimeText: {
    color: '#64748B',
    fontSize: 10.5,
    fontWeight: '400',
  },
  composerToolBtn: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emojiTriggerBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pendingStrip: {
    flexGrow: 0,
    backgroundColor: colors.white,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#EEF2F7',
  },
  pendingStripContent: {
    paddingHorizontal: 12,
    paddingTop: 6,
    paddingBottom: 8,
    gap: 8,
    alignItems: 'center',
  },
  pendingItemWrap: {
    position: 'relative',
    paddingTop: 12,
    paddingRight: 12,
    paddingBottom: 2,
    paddingLeft: 2,
  },
  pendingThumb: {
    width: 56,
    height: 56,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
  },
  pendingFileChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#EFF6FF',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 10,
    maxWidth: 168,
    borderWidth: 1,
    borderColor: '#DBEAFE',
  },
  pendingFileName: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.ink,
    flexShrink: 1,
  },
  pendingRemoveBtn: {
    position: 'absolute',
    top: 2,
    right: 2,
    width: 24,
    height: 24,
    borderRadius: 12,
    zIndex: 1,
    backgroundColor: '#334155',
    borderWidth: 1,
    borderColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recordingBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    backgroundColor: '#FFF5F5',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#FECACA',
  },
  recordingCancelBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  recordingStatus: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  recordingRedDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#DC2626',
  },
  recordingTimerText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#991B1B',
  },
  attachDrawer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    backgroundColor: colors.white,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#EEF2F7',
    paddingHorizontal: 12,
    paddingTop: 18,
    paddingBottom: 22,
    rowGap: 18,
  },
  attachTile: {
    width: '25%',
    alignItems: 'center',
    gap: 7,
  },
  attachTileCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  attachTileLabel: {
    fontSize: 12.5,
    fontWeight: '500',
    color: '#334155',
    textAlign: 'center',
  },
  quickEmojiHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  quickEmojiTitle: { color: colors.ink, fontSize: 14, fontWeight: '500' },
  emojiDrawer: {
    height: 256,
    backgroundColor: colors.white,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#EEF2F7',
  },
  emojiCatBar: {
    flexGrow: 0,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#EEF2F7',
  },
  emojiCatBarContent: {
    paddingHorizontal: 8,
    paddingVertical: 6,
    gap: 4,
  },
  emojiCatTab: {
    width: 38,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emojiCatTabActive: {
    backgroundColor: '#EAF2FF',
  },
  emojiCatIcon: {
    fontSize: 18,
  },
  emojiGridScroll: {
    flex: 1,
  },
  emojiGridContent: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  emojiCell: {
    width: '12.5%',
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
  },
  emojiCellPressed: {
    backgroundColor: '#EFF6FF',
  },
  emojiCellText: {
    fontSize: 24,
  },
});
