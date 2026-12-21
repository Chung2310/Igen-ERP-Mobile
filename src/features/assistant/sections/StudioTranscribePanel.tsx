import { fileUploadStyles } from '@/theme/fileUpload';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import * as Clipboard from 'expo-clipboard';
import * as LegacyFS from 'expo-file-system/legacy';
import * as SecureStore from 'expo-secure-store';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Rect } from 'react-native-svg';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FilePlus2,
  MoreVertical,
  Pause,
  Pencil,
  Play,
  Search,
  Trash2,
  X,
} from 'lucide-react-native';
import { withAppLockSuspended } from '@/core/auth/appLockSuspension';
import { useAuth } from '@/core/auth/AuthProvider';
import { saveAndShareExport } from '@/features/quotation/fileExport';
import { colors } from '@/theme/colors';
import { AssistantUserAvatar } from '../components/AssistantUserAvatar';
import { FlowDoubleChevronIcon, UploadInboxIcon } from '../components/AssistantIcons';
import type { AssistantStudioTranscript } from '../types';

export type PickedAudioFile = {
  uri: string;
  name: string;
  size?: number | null;
  mimeType?: string | null;
  file?: Blob;
};

type TranscriptSegment = {
  id: string;
  timestamp: string;
  text: string;
};

const TRANSCRIPT_DOWNLOAD_DIR_KEY = 'studio.transcript.downloadDirUri';

function formatBytes(bytes?: number | null): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function formatClock(sec?: number): string {
  if (!sec || !Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatDurationPadded(sec?: number): string {
  if (!sec || !Number.isFinite(sec) || sec < 0) return '00:00';
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function AudioFileBadgeIcon() {
  return (
    <Svg width={42} height={48} viewBox="0 0 42 48" fill="none">
      <Path
        d="M6 2H28L40 14V42C40 44.7614 37.7614 47 35 47H6C3.23858 47 1 44.7614 1 42V7C1 4.23858 3.23858 2 6 2Z"
        fill={colors.primary}
      />
      <Path d="M28 2L40 14H31C29.3431 14 28 12.6569 28 11V2Z" fill="#93C5FD" />
      <Rect x="11" y="27" width="2.4" height="6" rx="1.2" fill="#FFFFFF" />
      <Rect x="15.5" y="23" width="2.4" height="14" rx="1.2" fill="#FFFFFF" />
      <Rect x="20" y="20" width="2.4" height="20" rx="1.2" fill="#FFFFFF" />
      <Rect x="24.5" y="24" width="2.4" height="12" rx="1.2" fill="#FFFFFF" />
      <Rect x="29" y="27" width="2.4" height="6" rx="1.2" fill="#FFFFFF" />
    </Svg>
  );
}

function SkipBack10Icon({ color = '#334155' }: { color?: string }) {
  return (
    <Svg width={28} height={28} viewBox="0 0 28 28" fill="none">
      <Path
        d="M9.5 7.5H15.5C19.6421 7.5 23 10.8579 23 15C23 19.1421 19.6421 22.5 15.5 22.5H11"
        stroke={color}
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <Path
        d="M12 4.8L8.8 7.5L12 10.2"
        stroke={color}
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path d="M11.6 18.2V12.8L10.3 13.7" stroke={color} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      <Rect x="14.4" y="12.9" width="3.6" height="5.2" rx="1.8" stroke={color} strokeWidth="1.7" />
    </Svg>
  );
}

function SkipForward10Icon({ color = '#334155' }: { color?: string }) {
  return (
    <Svg width={28} height={28} viewBox="0 0 28 28" fill="none">
      <Path
        d="M18.5 7.5H12.5C8.35786 7.5 5 10.8579 5 15C5 19.1421 8.35786 22.5 12.5 22.5H17"
        stroke={color}
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <Path
        d="M16 4.8L19.2 7.5L16 10.2"
        stroke={color}
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path d="M11.6 18.2V12.8L10.3 13.7" stroke={color} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      <Rect x="14.4" y="12.9" width="3.6" height="5.2" rx="1.8" stroke={color} strokeWidth="1.7" />
    </Svg>
  );
}

function splitTranscriptToSegments(rawText: string, durationSec: number): TranscriptSegment[] {
  const cleaned = rawText.trim();
  if (!cleaned) return [];
  const paragraphs = cleaned
    .split(/\n{2,}|\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  let chunks: string[] = paragraphs;
  if (paragraphs.length === 1 && cleaned.length > 140) {
    const sentences = cleaned.match(/[^.!?]+[.!?]+|[^.!?]+$/g)?.map((s) => s.trim()).filter(Boolean) ?? [cleaned];
    if (sentences.length >= 2) {
      const grouped: string[] = [];
      let buf = '';
      for (const s of sentences) {
        if (buf && (buf + ' ' + s).length > 150) {
          grouped.push(buf);
          buf = s;
        } else {
          buf = buf ? `${buf} ${s}` : s;
        }
      }
      if (buf) grouped.push(buf);
      chunks = grouped;
    }
  }

  const totalChars = chunks.reduce((acc, c) => acc + c.length, 0) || 1;
  let runningChars = 0;
  return chunks.map((text, idx) => {
    const sec = idx === 0 || !durationSec ? 0 : Math.floor((runningChars / totalChars) * durationSec);
    runningChars += text.length;
    return {
      id: `seg-${idx}`,
      timestamp: formatClock(sec),
      text,
    };
  });
}

async function downloadTranscriptTxt(fileName: string, content: string): Promise<void> {
  const baseName = fileName.replace(/\.[^.]+$/, '') || 'ban-chep-loi';
  const txtName = `${baseName}.txt`;
  if (Platform.OS === 'web') {
    await saveAndShareExport(new Blob([content], { type: 'text/plain;charset=utf-8' }), txtName, 'text/plain');
    return;
  }
  if (Platform.OS === 'android') {
    const savedDirUri = await SecureStore.getItemAsync(TRANSCRIPT_DOWNLOAD_DIR_KEY).catch(() => null);
    if (savedDirUri) {
      try {
        const destUri = await LegacyFS.StorageAccessFramework.createFileAsync(savedDirUri, baseName, 'text/plain');
        await LegacyFS.writeAsStringAsync(destUri, content, { encoding: LegacyFS.EncodingType.UTF8 });
        Alert.alert('Đã tải xuống', `Đã lưu tệp "${txtName}" vào máy.`);
        return;
      } catch {
        // Request permission below if expired.
      }
    }
    const perm = await withAppLockSuspended(() =>
      LegacyFS.StorageAccessFramework.requestDirectoryPermissionsAsync(),
    );
    if (!perm.granted || !perm.directoryUri) return;
    await SecureStore.setItemAsync(TRANSCRIPT_DOWNLOAD_DIR_KEY, perm.directoryUri).catch(() => {});
    const destUri = await LegacyFS.StorageAccessFramework.createFileAsync(perm.directoryUri, baseName, 'text/plain');
    await LegacyFS.writeAsStringAsync(destUri, content, { encoding: LegacyFS.EncodingType.UTF8 });
    Alert.alert('Đã tải xuống', `Đã lưu tệp "${txtName}" vào thư mục đã chọn.`);
    return;
  }
  await saveAndShareExport(new Blob([content], { type: 'text/plain;charset=utf-8' }), txtName, 'text/plain');
}

export function StudioTranscribePanel({
  file,
  creating,
  latestTranscript,
  userInitial,
  onBack,
  onPickFile,
  onClearFile,
  onConvert,
  onClearTranscript,
}: {
  file: PickedAudioFile | null;
  creating: boolean;
  latestTranscript: AssistantStudioTranscript | null;
  userInitial: string;
  onBack: () => void;
  onPickFile: () => void;
  onClearFile: () => void;
  onConvert: () => void;
  onClearTranscript: () => void;
}) {
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const audioUri = file?.uri || null;
  const player = useAudioPlayer(audioUri ? { uri: audioUri } : null);
  const status = useAudioPlayerStatus(player);

  const [lastAudioUri, setLastAudioUri] = useState<string | null>(audioUri);
  useEffect(() => {
    if (audioUri) setLastAudioUri(audioUri);
  }, [audioUri]);

  const resultPlayer = useAudioPlayer(
    latestTranscript && lastAudioUri ? { uri: lastAudioUri } : null,
  );
  const resultStatus = useAudioPlayerStatus(resultPlayer);

  const duration = status.duration || resultStatus.duration || 0;
  const currentTime = latestTranscript ? (resultStatus.currentTime || 0) : (status.currentTime || 0);
  const playing = latestTranscript ? Boolean(resultStatus.playing) : Boolean(status.playing);
  const progress = duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;

  // Segments & Result view state
  const [segments, setSegments] = useState<TranscriptSegment[]>([]);
  const [activeSegmentId, setActiveSegmentId] = useState<string | null>(null);
  const [editingSegmentId, setEditingSegmentId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [transcriptTitle, setTranscriptTitle] = useState('');
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, () => setKeyboardVisible(true));
    const hideSub = Keyboard.addListener(hideEvent, () => setKeyboardVisible(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);
  const [renameDraft, setRenameDraft] = useState('');
  const [toastText, setToastText] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = (msg: string) => {
    setToastText(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastText(null), 2400);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!latestTranscript) {
      setSegments([]);
      setEditingSegmentId(null);
      setSearchOpen(false);
      setSearchQuery('');
      return;
    }
    const nextSegs = splitTranscriptToSegments(latestTranscript.text, duration);
    setSegments(nextSegs);
    setActiveSegmentId(nextSegs[0]?.id ?? null);
    setTranscriptTitle(latestTranscript.fileName || 'Kết quả');
    showToast('Chuyển đổi thành công');
  }, [latestTranscript]);

  const togglePlay = async (targetPlayer: ReturnType<typeof useAudioPlayer>, isPlaying: boolean, cur: number, dur: number) => {
    try {
      await setAudioModeAsync({ playsInSilentMode: true });
    } catch {
      // Non-fatal
    }
    if (isPlaying) {
      targetPlayer.pause();
    } else {
      if (dur > 0 && cur >= dur - 0.15) {
        await targetPlayer.seekTo(0);
      }
      targetPlayer.play();
    }
  };

  const skipBy = async (targetPlayer: ReturnType<typeof useAudioPlayer>, delta: number, cur: number, dur: number) => {
    const next = Math.max(0, Math.min(dur || 0, cur + delta));
    try {
      await targetPlayer.seekTo(next);
    } catch {
      // Ignore if not loaded
    }
  };

  const visibleSegments = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase('vi');
    if (!q) return segments;
    return segments.filter((s) => s.text.toLocaleLowerCase('vi').includes(q));
  }, [searchQuery, segments]);

  const fullText = useMemo(() => segments.map((s) => s.text).join('\n\n'), [segments]);

  const handleCopyText = async (text: string) => {
    try {
      await Clipboard.setStringAsync(text);
      showToast('Đã sao chép văn bản');
    } catch {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(text).catch(() => {});
        showToast('Đã sao chép văn bản');
      }
    }
  };

  const handleResetAll = () => {
    try {
      player.pause();
      resultPlayer.pause();
    } catch {
      // Ignore
    }
    setMenuOpen(false);
    setLastAudioUri(null);
    onClearTranscript();
    onClearFile();
  };

  // ==================== STATE 3: RESULT SCREEN (MISA Images 5 & 6, NO Tóm tắt) ====================
  if (latestTranscript) {
    return (
      <View style={styles.root}>
        {/* Top Result Header */}
        <View style={styles.topBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Đóng kết quả"
            onPress={handleResetAll}
            style={({ pressed }) => [styles.circleBtn, pressed && styles.pressed]}
          >
            <X size={20} strokeWidth={2} color={colors.ink} />
          </Pressable>
          <Text numberOfLines={1} style={styles.resultTitle}>
            {transcriptTitle && transcriptTitle !== latestTranscript.fileName ? transcriptTitle : 'Kết quả'}
          </Text>
          <View style={styles.resultHeaderActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Tìm kiếm trong kết quả"
              onPress={() => setSearchOpen((v) => !v)}
              hitSlop={8}
              style={({ pressed }) => [styles.headerIconBtn, pressed && styles.pressed]}
            >
              <Search size={20} strokeWidth={1.9} color={searchOpen ? colors.primary : colors.ink} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Tùy chọn kết quả"
              onPress={() => setMenuOpen(true)}
              style={({ pressed }) => [styles.circleBtn, pressed && styles.pressed]}
            >
              <MoreVertical size={19} strokeWidth={1.9} color={colors.ink} />
            </Pressable>
          </View>
        </View>

        {/* Success Toast Pill */}
        {toastText ? (
          <View pointerEvents="none" style={styles.toastHost}>
            <View style={styles.toastPill}>
              <CheckCircle2 size={16} color={colors.white} />
              <Text style={styles.toastText}>{toastText}</Text>
            </View>
          </View>
        ) : null}

        {/* Optional Inline Search Bar */}
        {searchOpen ? (
          <View style={styles.searchBarWrap}>
            <Search size={16} color="#64748B" />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Tìm trong văn bản..."
              placeholderTextColor="#94A3B8"
              style={styles.searchInput}
              autoFocus
            />
            {searchQuery ? (
              <Pressable onPress={() => setSearchQuery('')} hitSlop={8}>
                <X size={16} color="#64748B" />
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {/* Single Clean Transcript List (NO "Tóm tắt" tab) */}
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.resultScrollBody}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {visibleSegments.length === 0 ? (
            <Text style={styles.emptySearchText}>Không tìm thấy đoạn văn bản phù hợp.</Text>
          ) : (
            visibleSegments.map((seg) => {
              const isActive = activeSegmentId === seg.id;
              const isEditing = editingSegmentId === seg.id;
              return (
                <Pressable
                  key={seg.id}
                  onPress={() => setActiveSegmentId(seg.id)}
                  style={[styles.segmentCard, isActive && styles.segmentCardActive]}
                >
                  <View style={styles.segmentTopRow}>
                    <Text style={styles.segmentTime}>{seg.timestamp}</Text>
                    <View style={styles.segmentActions}>
                      {isEditing ? (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="Lưu chỉnh sửa"
                          hitSlop={8}
                          onPress={() => {
                            setSegments((prev) =>
                              prev.map((item) =>
                                item.id === seg.id ? { ...item, text: editingDraft.trim() || item.text } : item,
                              ),
                            );
                            setEditingSegmentId(null);
                            Keyboard.dismiss();
                            showToast('Đã lưu chỉnh sửa');
                          }}
                          style={({ pressed }) => [styles.segmentIconBtn, pressed && styles.pressed]}
                        >
                          <Check size={17} strokeWidth={2} color={colors.primary} />
                        </Pressable>
                      ) : (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="Chỉnh sửa đoạn văn"
                          hitSlop={8}
                          onPress={() => {
                            setEditingSegmentId(seg.id);
                            setEditingDraft(seg.text);
                          }}
                          style={({ pressed }) => [styles.segmentIconBtn, pressed && styles.pressed]}
                        >
                          <Pencil size={16} strokeWidth={1.7} color="#475569" />
                        </Pressable>
                      )}
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Sao chép đoạn văn"
                        hitSlop={8}
                        onPress={() => void handleCopyText(isEditing ? editingDraft : seg.text)}
                        style={({ pressed }) => [styles.segmentIconBtn, pressed && styles.pressed]}
                      >
                        <Copy size={16} strokeWidth={1.7} color="#475569" />
                      </Pressable>
                    </View>
                  </View>

                  {isEditing ? (
                    <TextInput
                      value={editingDraft}
                      onChangeText={setEditingDraft}
                      multiline
                      autoFocus
                      style={styles.segmentEditInput}
                    />
                  ) : (
                    <Text selectable style={styles.segmentText}>
                      {seg.text}
                    </Text>
                  )}
                </Pressable>
              );
            })
          )}
        </ScrollView>

        {/* Pinned Bottom Audio Player Bar (hidden while editing or keyboard is open so edit box stays visible) */}
        {lastAudioUri && !keyboardVisible && !editingSegmentId ? (
          <View style={[styles.resultPlayerFooter, { paddingBottom: Math.max(insets.bottom, 12) }]}>
            <View style={styles.scrubRow}>
              <Text style={styles.timeLabel}>{formatClock(currentTime)}</Text>
              <View style={styles.scrubTrack}>
                <View style={[styles.scrubFill, { width: `${Math.round(progress * 100)}%` }]} />
                <View style={[styles.scrubDot, { left: `${Math.round(progress * 100)}%` }]} />
              </View>
              <Text style={styles.timeLabel}>{formatClock(duration)}</Text>
            </View>
            <View style={styles.playerControlsRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Lùi 10 giây"
                hitSlop={10}
                onPress={() => void skipBy(resultPlayer, -10, currentTime, duration)}
                style={({ pressed }) => [styles.skipBtn, pressed && styles.pressed]}
              >
                <SkipBack10Icon />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={playing ? 'Tạm dừng' : 'Phát âm thanh'}
                onPress={() => void togglePlay(resultPlayer, playing, currentTime, duration)}
                style={({ pressed }) => [styles.playCircleBtn, pressed && styles.pressed]}
              >
                {playing ? (
                  <Pause size={22} color={colors.white} fill={colors.white} />
                ) : (
                  <Play size={22} color={colors.white} fill={colors.white} style={{ marginLeft: 2 }} />
                )}
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Tua tới 10 giây"
                hitSlop={10}
                onPress={() => void skipBy(resultPlayer, 10, currentTime, duration)}
                style={({ pressed }) => [styles.skipBtn, pressed && styles.pressed]}
              >
                <SkipForward10Icon />
              </Pressable>
            </View>
          </View>
        ) : null}

        {/* 3-Dot Action Popover Menu (MISA Image 6) */}
        <Modal
          visible={menuOpen}
          transparent
          animationType="fade"
          statusBarTranslucent
          onRequestClose={() => setMenuOpen(false)}
        >
          <Pressable style={styles.popoverBackdrop} onPress={() => setMenuOpen(false)}>
            <Pressable style={[styles.popoverCard, { top: Math.max(insets.top + 56, 76) }]} onPress={() => {}}>
              <Pressable
                onPress={handleResetAll}
                style={({ pressed }) => [styles.popoverRow, pressed && styles.popoverRowPressed]}
              >
                <FilePlus2 size={18} strokeWidth={1.7} color={colors.ink} />
                <Text style={styles.popoverRowText}>Tạo mới</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setMenuOpen(false);
                  void downloadTranscriptTxt(transcriptTitle || latestTranscript.fileName, fullText).catch((err) => {
                    Alert.alert('Không tải được tệp', err instanceof Error ? err.message : 'Vui lòng thử lại.');
                  });
                }}
                style={({ pressed }) => [styles.popoverRow, pressed && styles.popoverRowPressed]}
              >
                <Download size={18} strokeWidth={1.7} color={colors.ink} />
                <Text style={styles.popoverRowText}>Tải xuống</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setMenuOpen(false);
                  setRenameDraft(transcriptTitle || latestTranscript.fileName);
                  setRenameOpen(true);
                }}
                style={({ pressed }) => [styles.popoverRow, pressed && styles.popoverRowPressed]}
              >
                <Pencil size={18} strokeWidth={1.7} color={colors.ink} />
                <Text style={styles.popoverRowText}>Đổi tên</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setMenuOpen(false);
                  Alert.alert('Xoá kết quả?', 'Bạn có chắc muốn xoá kết quả chuyển đổi hiện tại?', [
                    { text: 'Huỷ', style: 'cancel' },
                    { text: 'Xoá bỏ', style: 'destructive', onPress: handleResetAll },
                  ]);
                }}
                style={({ pressed }) => [styles.popoverRow, pressed && styles.popoverRowPressed]}
              >
                <Trash2 size={18} strokeWidth={1.7} color="#DC2626" />
                <Text style={[styles.popoverRowText, { color: '#DC2626' }]}>Xoá bỏ</Text>
              </Pressable>
            </Pressable>
          </Pressable>
        </Modal>

        {/* Rename Modal */}
        <Modal
          visible={renameOpen}
          transparent
          animationType="fade"
          statusBarTranslucent
          onRequestClose={() => setRenameOpen(false)}
        >
          <Pressable style={styles.dialogBackdrop} onPress={() => setRenameOpen(false)}>
            <Pressable style={styles.dialogCard} onPress={() => {}}>
              <Text style={styles.dialogTitle}>Đổi tên bản chép lời</Text>
              <TextInput
                value={renameDraft}
                onChangeText={setRenameDraft}
                placeholder="Nhập tên mới..."
                placeholderTextColor="#94A3B8"
                style={styles.dialogInput}
                autoFocus
              />
              <View style={styles.dialogActions}>
                <Pressable onPress={() => setRenameOpen(false)} style={styles.dialogCancelBtn}>
                  <Text style={styles.dialogCancelText}>Huỷ</Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    if (renameDraft.trim()) setTranscriptTitle(renameDraft.trim());
                    setRenameOpen(false);
                  }}
                  style={styles.dialogSaveBtn}
                >
                  <Text style={styles.dialogSaveText}>Lưu</Text>
                </Pressable>
              </View>
            </Pressable>
          </Pressable>
        </Modal>
      </View>
    );
  }

  // ==================== STATE 1 & 2: UPLOAD / PREVIEW SCREEN (MISA Images 1–4) ====================
  return (
    <View style={styles.root}>
      {/* Top Bar */}
      <View style={styles.topBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Quay lại AI Studio"
          disabled={creating}
          onPress={onBack}
          style={({ pressed }) => [styles.circleBtn, pressed && styles.pressed]}
        >
          <ArrowLeft size={20} strokeWidth={1.9} color={colors.ink} />
        </Pressable>
        <View style={styles.flowTitleRow}>
          <Text style={styles.flowTitle}>Giọng nói</Text>
          <FlowDoubleChevronIcon size={18} color={colors.primary} />
          <Text style={styles.flowTitle}>Văn bản</Text>
        </View>
        <View style={styles.avatarCircle}>
          <AssistantUserAvatar
            photoURL={user?.photoURL}
            initial={userInitial}
            imageStyle={styles.avatarImage}
            textStyle={styles.avatarText}
          />
        </View>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {!file ? (
          /* STATE 1: Empty Upload Card (MISA Image 1 in iGen Blue) */
          <View style={styles.uploadCard}>
            <View style={styles.uploadInfoRow}>
              <UploadInboxIcon size={58} />
              <View style={styles.uploadSpecs}>
                <Text style={styles.uploadSpecLine}>
                  Định dạng: <Text style={styles.uploadSpecBold}>mp3, m4a, wav, ogg, flac</Text>
                </Text>
                <Text style={styles.uploadSpecLine}>
                  Dung lượng tối đa: <Text style={styles.uploadSpecBold}>20MB</Text>
                </Text>
              </View>
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Chọn tệp âm thanh"
              onPress={onPickFile}
              style={({ pressed }) => [[styles.primaryCtaBtn, pressed && styles.pressed], fileUploadStyles.button]}
            >
              <Text style={[styles.primaryCtaText, fileUploadStyles.text]}>Chọn tệp</Text>
            </Pressable>
          </View>
        ) : (
          /* STATE 2: File Loaded + Audio Preview Card (MISA Images 2, 3, 4 in iGen Blue) */
          <View style={styles.previewCard}>
            <View style={styles.previewFileHeader}>
              <AudioFileBadgeIcon />
              <View style={styles.previewFileCopy}>
                <Text numberOfLines={1} style={styles.previewFileName}>
                  {file.name}
                </Text>
                <View style={styles.previewFileMetaRow}>
                  {file.size ? <Text style={styles.previewFileSize}>{formatBytes(file.size)}</Text> : null}
                  <CheckCircle2 size={15} color="#16A34A" fill="#E3F9E8" />
                </View>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Bỏ tệp âm thanh"
                disabled={creating}
                onPress={() => {
                  try {
                    player.pause();
                  } catch {
                    // Ignore
                  }
                  onClearFile();
                }}
                hitSlop={10}
                style={({ pressed }) => [styles.removeFileBtn, creating && styles.disabled, pressed && styles.pressed]}
              >
                <X size={20} strokeWidth={1.8} color="#475569" />
              </Pressable>
            </View>

            {/* Tinted Blue Audio Preview Section */}
            <View style={styles.previewPlayerSection}>
              <Text style={styles.previewHintText}>
                Quá trình chuyển đổi có thể kéo dài vài phút. Vui lòng kiểm tra kỹ nội dung trước khi thực hiện.
              </Text>

              <View style={styles.scrubRow}>
                <Text style={styles.timeLabel}>{formatClock(currentTime)}</Text>
                <View style={styles.scrubTrack}>
                  <View style={[styles.scrubFill, { width: `${Math.round(progress * 100)}%` }]} />
                  <View style={[styles.scrubDot, { left: `${Math.round(progress * 100)}%` }]} />
                </View>
                <Text style={styles.timeLabel}>{formatClock(duration)}</Text>
              </View>

              <View style={styles.playerControlsRow}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Lùi 10 giây"
                  hitSlop={10}
                  onPress={() => void skipBy(player, -10, currentTime, duration)}
                  style={({ pressed }) => [styles.skipBtn, pressed && styles.pressed]}
                >
                  <SkipBack10Icon />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={playing ? 'Tạm dừng' : 'Phát thử âm thanh'}
                  onPress={() => void togglePlay(player, playing, currentTime, duration)}
                  style={({ pressed }) => [styles.playCircleBtn, pressed && styles.pressed]}
                >
                  {playing ? (
                    <Pause size={22} color={colors.white} fill={colors.white} />
                  ) : (
                    <Play size={22} color={colors.white} fill={colors.white} style={{ marginLeft: 2 }} />
                  )}
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Tua tới 10 giây"
                  hitSlop={10}
                  onPress={() => void skipBy(player, 10, currentTime, duration)}
                  style={({ pressed }) => [styles.skipBtn, pressed && styles.pressed]}
                >
                  <SkipForward10Icon />
                </Pressable>
              </View>
            </View>
          </View>
        )}
      </ScrollView>

      {/* Pinned Bottom Convert Footer (only when file is selected — MISA Images 3 & 4) */}
      {file ? (
        <View style={[styles.bottomFooter, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          <View style={styles.durationRow}>
            <Text style={styles.durationLabel}>
              Thời lượng: <Text style={styles.durationValue}>{formatDurationPadded(duration)}</Text>
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={creating ? 'Đang chuyển đổi' : 'Chuyển đổi'}
            disabled={creating}
            onPress={() => {
              try {
                player.pause();
              } catch {
                // Ignore
              }
              onConvert();
            }}
            style={({ pressed }) => [
              styles.primaryCtaBtn,
              creating && styles.primaryCtaConverting,
              pressed && !creating && styles.pressed,
            ]}
          >
            {creating ? (
              <View style={styles.convertingRow}>
                <ActivityIndicator size="small" color={colors.white} />
                <Text style={styles.primaryCtaText}>Đang chuyển đổi</Text>
              </View>
            ) : (
              <Text style={styles.primaryCtaText}>Chuyển đổi</Text>
            )}
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.white },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: colors.white,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#EEF2F7',
    gap: 10,
  },
  circleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  flowTitleRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  flowTitle: { fontSize: 17.5, fontWeight: '700', color: '#0F172A' },
  avatarCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#EAF2FF',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImage: { width: 36, height: 36, borderRadius: 18 },
  avatarText: { color: colors.primary, fontSize: 14, fontWeight: '700' },
  body: { padding: 16, paddingBottom: 32 },
  uploadCard: {
    backgroundColor: '#EFF6FF',
    borderRadius: 16,
    padding: 16,
    gap: 16,
  },
  uploadInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  uploadSpecs: { flex: 1, gap: 6 },
  uploadSpecLine: { color: '#334155', fontSize: 14, lineHeight: 20 },
  uploadSpecBold: { color: '#0F172A', fontWeight: '700' },
  primaryCtaBtn: {
    height: 48,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryCtaConverting: {
    backgroundColor: '#93C5FD',
  },
  primaryCtaText: { color: colors.white, fontSize: 15.5, fontWeight: '600' },
  convertingRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  previewCard: {
    backgroundColor: colors.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
  },
  previewFileHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    gap: 12,
    backgroundColor: colors.white,
  },
  previewFileCopy: { flex: 1, minWidth: 0, gap: 5 },
  previewFileName: { color: '#0F172A', fontSize: 15.5, fontWeight: '700' },
  previewFileMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  previewFileSize: { color: '#64748B', fontSize: 13.5, fontWeight: '400' },
  removeFileBtn: { padding: 4 },
  previewPlayerSection: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 18,
    gap: 16,
  },
  previewHintText: {
    color: '#475569',
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  scrubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  timeLabel: { color: '#475569', fontSize: 12.5, fontWeight: '500', minWidth: 34, textAlign: 'center' },
  scrubTrack: {
    flex: 1,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#CBD5E1',
    position: 'relative',
    justifyContent: 'center',
  },
  scrubFill: {
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.primary,
  },
  scrubDot: {
    position: 'absolute',
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.primary,
    marginLeft: -6,
    top: -4,
  },
  playerControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 28,
  },
  skipBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playCircleBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomFooter: {
    paddingHorizontal: 16,
    paddingTop: 12,
    backgroundColor: colors.white,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#EEF2F7',
    gap: 10,
  },
  durationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  durationLabel: { color: '#475569', fontSize: 13.5 },
  durationValue: { color: '#0F172A', fontWeight: '700' },

  // Result view
  resultTitle: { flex: 1, fontSize: 18, fontWeight: '700', color: '#0F172A' },
  resultHeaderActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  headerIconBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toastHost: {
    position: 'absolute',
    top: 12,
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 40,
  },
  toastPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#1F8A4C',
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 12,
  },
  toastText: { color: colors.white, fontSize: 13.5, fontWeight: '500' },
  searchBarWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 10,
    paddingHorizontal: 14,
    height: 40,
    borderRadius: 99,
    backgroundColor: '#F6F8FC',
    borderWidth: 1,
    borderColor: '#DCE5F2',
  },
  searchInput: { flex: 1, color: '#0F172A', fontSize: 13.5, paddingVertical: 0 },
  resultScrollBody: { padding: 14, paddingBottom: 24, gap: 10 },
  emptySearchText: { color: '#64748B', fontSize: 13.5, textAlign: 'center', paddingVertical: 28 },
  segmentCard: {
    borderRadius: 12,
    padding: 14,
    backgroundColor: colors.white,
    gap: 8,
  },
  segmentCardActive: {
    backgroundColor: '#F4F7FC',
  },
  segmentTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  segmentTime: { color: colors.primary, fontSize: 14, fontWeight: '500' },
  segmentActions: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  segmentIconBtn: { padding: 2 },
  segmentText: { color: '#0F172A', fontSize: 15, lineHeight: 23, fontWeight: '400' },
  segmentEditInput: {
    color: '#0F172A',
    fontSize: 15,
    lineHeight: 23,
    padding: 10,
    borderRadius: 10,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.primary,
    minHeight: 72,
    textAlignVertical: 'top',
  },
  resultPlayerFooter: {
    paddingHorizontal: 16,
    paddingTop: 12,
    backgroundColor: colors.white,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#EEF2F7',
    gap: 12,
  },

  // Popover Menu
  popoverBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.14)',
  },
  popoverCard: {
    position: 'absolute',
    right: 16,
    width: 196,
    backgroundColor: colors.white,
    borderRadius: 16,
    paddingVertical: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOpacity: 0.12,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  popoverRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
  popoverRowPressed: { backgroundColor: '#F8FAFC' },
  popoverRowText: { color: '#0F172A', fontSize: 14.5, fontWeight: '400' },

  // Rename Dialog
  dialogBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.4)',
    justifyContent: 'center',
    padding: 20,
  },
  dialogCard: {
    backgroundColor: colors.white,
    borderRadius: 18,
    padding: 18,
    gap: 12,
  },
  dialogTitle: { color: '#0F172A', fontSize: 16, fontWeight: '600' },
  dialogInput: {
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#DCE5F2',
    paddingHorizontal: 12,
    fontSize: 14.5,
    color: '#0F172A',
    backgroundColor: '#F8FAFC',
  },
  dialogActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 4 },
  dialogCancelBtn: {
    paddingHorizontal: 16,
    height: 40,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialogCancelText: { color: '#334155', fontSize: 14, fontWeight: '500' },
  dialogSaveBtn: {
    paddingHorizontal: 18,
    height: 40,
    borderRadius: 10,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialogSaveText: { color: colors.white, fontSize: 14, fontWeight: '600' },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.45 },
});
