import { FILE_UPLOAD_COLOR, fileUploadStyles } from '@/theme/fileUpload';
import { CenteredPageLoader } from '@/components/BrandLoader';
import { AssistantMessageContent } from '../components/AssistantMessageContent';
import { CenteringChipBar } from '@/components/CenteringChipBar';
import { IgenEmptyState } from '@/components/EmptyStateIllustration';
import { PopupError } from '@/components/PopupError';
import { showAppAlert, showHrConfirm } from '@/features/hr/components/HrConfirmModal';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  FlatList,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus, useAudioRecorder } from 'expo-audio';
import { File, Paths } from 'expo-file-system';
import { ArrowLeft, FileText, Mic, Paperclip, Plus, Search, Send, Square, Star, Trash2, Volume2, X } from 'lucide-react-native';
import { withAppLockSuspended } from '@/core/auth/appLockSuspension';
import {
  ASSISTANT_AGENT_CATEGORIES,
  assistantAgentTemplates,
  type AssistantAgentTemplate,
} from '@/features/assistant/assistantAgentTemplates';
import {
  chatWithAssistantAgent,
  createAssistantAgent,
  createStudioSpeech,
  deleteAssistantAgent,
  extractAssistantAgentFile,
  generateUuidV4,
  listAssistantAgents,
  setAssistantAgentFavorite,
  transcribeStudioAudio,
} from '@/features/assistant/assistantApi';
import { VoiceAuraBackdrop, VoiceLiveWaveIcon } from '@/features/assistant/components/VoiceAuraBar';
import type { AgentChatMessage, UserAssistantAgent } from '@/features/assistant/types';
import { colors } from '@/theme/colors';

type AgentView = 'mine' | 'favorites' | 'explore';

const AGENT_AVATARS = [
  require('../../../../assets/images/assistant-avatars/avatar-1.webp'),
  require('../../../../assets/images/assistant-avatars/avatar-2.webp'),
  require('../../../../assets/images/assistant-avatars/avatar-3.webp'),
  require('../../../../assets/images/assistant-avatars/avatar-4.webp'),
  require('../../../../assets/images/assistant-avatars/avatar-5.webp'),
  require('../../../../assets/images/assistant-avatars/avatar-6.webp'),
] as const;

function AgentAvatar({ avatar = 0, size = 40 }: { avatar?: number; size?: number }) {
  const safeIdx = Math.abs(Math.floor(avatar ?? 0)) % AGENT_AVATARS.length;
  return (
    <Image
      source={AGENT_AVATARS[safeIdx]}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: '#F1F5F9',
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: '#E2E8F0',
      }}
      resizeMode="cover"
    />
  );
}

const STAR_PARTICLES = [
  { dx: -34, dy: -52, size: 14, color: '#F59E0B', delay: 0 },
  { dx: -14, dy: -74, size: 17, color: '#FBBF24', delay: 40 },
  { dx: 8, dy: -82, size: 15, color: '#2563EB', delay: 70 },
  { dx: 26, dy: -66, size: 16, color: '#F59E0B', delay: 30 },
  { dx: 38, dy: -46, size: 12, color: '#38BDF8', delay: 90 },
  { dx: -24, dy: -36, size: 11, color: '#FCD34D', delay: 60 },
] as const;

function StarBurstEffect({ onDone }: { onDone: () => void }) {
  const anims = useRef(STAR_PARTICLES.map(() => new Animated.Value(0))).current;

  useEffect(() => {
    const parallel = Animated.parallel(
      anims.map((val, idx) =>
        Animated.sequence([
          Animated.delay(STAR_PARTICLES[idx].delay),
          Animated.timing(val, {
            toValue: 1,
            duration: 680,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
        ]),
      ),
    );
    parallel.start(() => onDone());
    return () => parallel.stop();
  }, [anims, onDone]);

  return (
    <View pointerEvents="none" style={styles.starBurstWrap}>
      {STAR_PARTICLES.map((p, idx) => {
        const progress = anims[idx];
        const translateX = progress.interpolate({ inputRange: [0, 1], outputRange: [0, p.dx] });
        const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [0, p.dy] });
        const scale = progress.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0.2, 1.25, 0.35] });
        const opacity = progress.interpolate({ inputRange: [0, 0.2, 0.72, 1], outputRange: [0, 1, 0.9, 0] });
        return (
          <Animated.View
            key={idx}
            style={[
              styles.starParticle,
              { opacity, transform: [{ translateX }, { translateY }, { scale }] },
            ]}
          >
            <Star size={p.size} color={p.color} fill={p.color} />
          </Animated.View>
        );
      })}
    </View>
  );
}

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
  const file = new File(Paths.cache, `agent-voice-${Date.now()}.mp3`);
  file.create({ overwrite: true });
  if (typeof blob.arrayBuffer === 'function') {
    await file.write(new Uint8Array(await blob.arrayBuffer()));
  } else {
    const base64 = await blobToBase64(blob);
    await file.write(base64, { encoding: 'base64' });
  }
  return { uri: file.uri, isObjectUrl: false };
}

export function AgentsPanel({
  onChatModeChange,
}: {
  onChatModeChange?: (inChat: boolean) => void;
} = {}) {
  const [agents, setAgents] = useState<UserAssistantAgent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Active agent chat
  const [activeAgent, setActiveAgent] = useState<UserAssistantAgent | null>(null);
  const [messages, setMessages] = useState<AgentChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [attachedFile, setAttachedFile] = useState<{ name: string; text: string } | null>(null);
  const [extractingFile, setExtractingFile] = useState(false);
  const [recordingVoice, setRecordingVoice] = useState(false);
  const [transcribingVoice, setTranscribingVoice] = useState(false);
  const [voiceModeActive, setVoiceModeActive] = useState(false);
  const [aiVoiceLoading, setAiVoiceLoading] = useState(false);
  const [speakingMsgIdx, setSpeakingMsgIdx] = useState<number | null>(null);
  const voiceModeRef = useRef(false);
  voiceModeRef.current = voiceModeActive;
  const voiceSeqRef = useRef(0);
  const lastAudioObjectUrlRef = useRef<string | null>(null);
  const voiceRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const aiVoicePlayer = useAudioPlayer(null);
  const aiVoiceStatus = useAudioPlayerStatus(aiVoicePlayer);
  const isAiSpeaking = Boolean(aiVoiceStatus?.playing);

  // Browse & filter state
  const [view, setView] = useState<AgentView>('explore');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('Tất cả');
  const [addingName, setAddingName] = useState<string | null>(null);
  const [burstTemplateName, setBurstTemplateName] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await listAssistantAgents();
      setAgents(list);
      setView((current) => (current === 'explore' && list.length > 0 ? 'mine' : current));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được danh sách trợ lý.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    onChatModeChange?.(Boolean(activeAgent));
    return () => onChatModeChange?.(false);
  }, [activeAgent, onChatModeChange]);

  const savedByName = useMemo(() => {
    const map = new Map<string, UserAssistantAgent>();
    for (const agent of agents) {
      map.set(agent.name.trim().toLocaleLowerCase('vi-VN'), agent);
    }
    return map;
  }, [agents]);

  const favoriteCount = useMemo(() => agents.filter((a) => a.favorite).length, [agents]);

  const normalizedQuery = search.trim().toLocaleLowerCase('vi-VN');

  const visibleAgents = useMemo(
    () =>
      agents.filter(
        (agent) =>
          (view !== 'favorites' || agent.favorite) &&
          (!normalizedQuery ||
            `${agent.name} ${agent.description} ${agent.tone}`
              .toLocaleLowerCase('vi-VN')
              .includes(normalizedQuery)),
      ),
    [agents, normalizedQuery, view],
  );

  const visibleTemplates = useMemo(
    () =>
      assistantAgentTemplates.filter(
        (template) =>
          (category === 'Tất cả' || template.category === category) &&
          (!normalizedQuery ||
            `${template.name} ${template.description} ${template.category}`
              .toLocaleLowerCase('vi-VN')
              .includes(normalizedQuery)),
      ),
    [category, normalizedQuery],
  );

  const groupedTemplates = useMemo(() => {
    if (category !== 'Tất cả') {
      return visibleTemplates.length ? [{ category, items: visibleTemplates }] : [];
    }
    return ASSISTANT_AGENT_CATEGORIES.slice(1)
      .map((cat) => ({
        category: cat,
        items: visibleTemplates.filter((item) => item.category === cat),
      }))
      .filter((group) => group.items.length > 0);
  }, [category, visibleTemplates]);

  const onAddTemplate = useCallback(
    async (template: AssistantAgentTemplate) => {
      if (addingName) return;
      const key = template.name.trim().toLocaleLowerCase('vi-VN');
      if (savedByName.has(key)) return;
      setAddingName(template.name);
      try {
        const created = await createAssistantAgent({
          id: generateUuidV4(),
          name: template.name,
          description: template.description,
          instructions: template.instructions,
          avoid: '',
          tone: template.tone,
          avatar: template.avatar,
          favorite: false,
          openingQuestions: [],
          knowledge: [],
        });
        setAgents((prev) => [created, ...prev]);
        setBurstTemplateName(template.name);
        setTimeout(() => {
          showAppAlert({
            title: 'Đã thêm trợ lý',
            message: `“${template.name}” đã được thêm vào mục Trợ lý của tôi.`,
            tone: 'success',
          });
        }, 360);
      } catch (err) {
        showAppAlert({
          title: 'Không thể thêm trợ lý',
          message: err instanceof Error ? err.message : 'Vui lòng thử lại.',
          tone: 'danger',
        });
      } finally {
        setAddingName(null);
      }
    },
    [addingName, savedByName],
  );

  const onToggleFav = useCallback(async (agent: UserAssistantAgent) => {
    try {
      const updated = await setAssistantAgentFavorite(agent.id, !agent.favorite);
      setAgents((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
    } catch (err) {
      showAppAlert({
        title: 'Lỗi',
        message: err instanceof Error ? err.message : 'Không thể cập nhật trạng thái yêu thích.',
        tone: 'danger',
      });
    }
  }, []);

  const onDelete = useCallback(
    (agent: UserAssistantAgent) => {
      showHrConfirm({
        title: 'Xóa trợ lý?',
        message: `Xóa trợ lý “${agent.name}” khỏi danh sách của bạn?`,
        confirmLabel: 'Xóa',
        onConfirm: async () => {
          try {
            await deleteAssistantAgent(agent.id);
            setAgents((prev) => prev.filter((a) => a.id !== agent.id));
            if (activeAgent?.id === agent.id) setActiveAgent(null);
          } catch (err) {
            showAppAlert({
              title: 'Lỗi',
              message: err instanceof Error ? err.message : 'Không thể xóa trợ lý.',
              tone: 'danger',
            });
          }
        },
      });
    },
    [activeAgent?.id],
  );

  const stopAiVoice = useCallback(() => {
    voiceSeqRef.current += 1;
    try {
      aiVoicePlayer.pause();
    } catch {
      // ignore
    }
    setAiVoiceLoading(false);
    setSpeakingMsgIdx(null);
  }, [aiVoicePlayer]);

  const speakAgentReply = useCallback(
    async (rawText: string, msgIdx: number) => {
      const clean = stripMarkdownForSpeech(rawText);
      if (!clean) return;
      stopAiVoice();
      const seq = ++voiceSeqRef.current;
      setAiVoiceLoading(true);
      setSpeakingMsgIdx(msgIdx);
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
          setSpeakingMsgIdx(null);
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
      setSpeakingMsgIdx(null);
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

  const onPickAgentFile = useCallback(async () => {
    if (sending || extractingFile) return;
    try {
      const picked = await withAppLockSuspended(() =>
        DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true }),
      );
      if (picked.canceled || !picked.assets?.[0]) return;
      const asset = picked.assets[0];
      setExtractingFile(true);
      const extracted = await extractAssistantAgentFile(asset);
      setAttachedFile({ name: extracted.fileName || asset.name, text: extracted.text });
    } catch (err) {
      Alert.alert('Không đọc được tệp', err instanceof Error ? err.message : 'Vui lòng chọn tệp khác.');
    } finally {
      setExtractingFile(false);
    }
  }, [extractingFile, sending]);

  const onSendAgentMsg = useCallback(async (overrideText?: string) => {
    const rawText = (overrideText ?? draft).trim();
    if (!activeAgent || (!rawText && !attachedFile) || sending) return;
    const displayContent = attachedFile
      ? `${rawText || 'Phân tích nội dung tệp đính kèm.'}\n\n[Tệp đính kèm: ${attachedFile.name}]`
      : rawText;
    const apiContent = attachedFile
      ? `${rawText || 'Phân tích nội dung tệp đính kèm.'}\n\nNội dung tệp "${attachedFile.name}":\n${attachedFile.text.slice(0, 12000)}`
      : rawText;
    const nextDisplayMessages: AgentChatMessage[] = [...messages, { role: 'user', content: displayContent }];
    const nextApiMessages: AgentChatMessage[] = [...messages, { role: 'user', content: apiContent }];
    setMessages(nextDisplayMessages);
    if (!overrideText) setDraft('');
    setAttachedFile(null);
    setSending(true);
    try {
      const reply = await chatWithAssistantAgent(activeAgent, nextApiMessages);
      const replyIdx = nextDisplayMessages.length;
      setMessages((prev) => [...prev, { role: 'assistant', content: reply }]);
      if (voiceModeRef.current && reply?.trim()) {
        void speakAgentReply(reply, replyIdx);
      }
    } catch (err) {
      showAppAlert({
        title: 'Lỗi',
        message: err instanceof Error ? err.message : 'Trợ lý chưa thể trả lời.',
        tone: 'danger',
      });
    } finally {
      setSending(false);
    }
  }, [activeAgent, attachedFile, draft, messages, sending, speakAgentReply]);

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
          name: `agent-voice-${Date.now()}.${extension || 'm4a'}`,
          mimeType,
        });
        const spoken = transcript?.text?.trim();
        if (spoken) {
          if (voiceModeRef.current) {
            void onSendAgentMsg(spoken);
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
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await voiceRecorder.prepareToRecordAsync();
      voiceRecorder.record();
      setRecordingVoice(true);
    } catch (err) {
      Alert.alert('Không thể bật micro', err instanceof Error ? err.message : 'Vui lòng kiểm tra quyền micro.');
    }
  }, [onSendAgentMsg, recordingVoice, sending, stopAiVoice, transcribingVoice, voiceRecorder]);

  if (activeAgent) {
    const showVoiceAura = voiceModeActive || isAiSpeaking || aiVoiceLoading;
    const hasSendable = Boolean(draft.trim() || attachedFile);
    return (
      <View style={styles.chatWrap}>
        <View style={styles.chatHeader}>
          <Pressable
            onPress={() => {
              stopAiVoice();
              setVoiceModeActive(false);
              setAttachedFile(null);
              setActiveAgent(null);
              setMessages([]);
            }}
            style={styles.backBtn}
            hitSlop={8}
          >
            <ArrowLeft size={18} color={colors.ink} />
          </Pressable>
          <AgentAvatar avatar={activeAgent.avatar} size={36} />
          <View style={styles.chatHeaderCopy}>
            <Text numberOfLines={1} style={styles.chatTitle}>
              {activeAgent.name}
            </Text>
            <Text numberOfLines={1} style={styles.chatSub}>
              {activeAgent.tone || 'Tự động'} · {activeAgent.description}
            </Text>
          </View>
        </View>

        <FlatList
          data={messages}
          keyExtractor={(_, i) => String(i)}
          contentContainerStyle={styles.msgList}
          ListEmptyComponent={
            <View style={styles.emptyChat}>
              <Text style={styles.emptyText}>Bắt đầu trò chuyện với “{activeAgent.name}”.</Text>
              {activeAgent.openingQuestions?.filter(Boolean).map((question) => (
                <Pressable key={question} style={styles.questionChip} onPress={() => setDraft(question)}>
                  <Text style={styles.questionText}>{question}</Text>
                </Pressable>
              ))}
            </View>
          }
          renderItem={({ item, index }) => {
            const isUser = item.role === 'user';
            const isThisSpeaking = speakingMsgIdx === index && isAiSpeaking;
            const isThisVoiceLoading = speakingMsgIdx === index && aiVoiceLoading;
            return (
              <View style={[styles.bubble, isUser ? styles.bubbleUser : styles.bubbleBot]}>
                {isUser ? (
                  <Text style={[styles.bubbleText, styles.bubbleTextUser]}>{item.content}</Text>
                ) : (
                  <AssistantMessageContent content={item.content} textStyle={styles.bubbleText} />
                )}
                {!isUser ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={isThisSpeaking ? 'Dừng đọc giọng nói' : 'Nghe trợ lý trả lời'}
                    hitSlop={8}
                    onPress={() => {
                      if (isThisSpeaking || isThisVoiceLoading) {
                        stopAiVoice();
                      } else {
                        void speakAgentReply(item.content, index);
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
                ) : null}
              </View>
            );
          }}
          ListFooterComponent={
            sending ? (
              <View style={styles.thinking}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={styles.mutedText}>Đang trả lời...</Text>
              </View>
            ) : undefined
          }
        />

        <View style={styles.composerOuter}>
          {attachedFile ? (
            <View style={styles.attachedFileRow}>
              <View style={styles.attachedFileChip}>
                <FileText size={13} color={colors.primary} />
                <Text numberOfLines={1} style={styles.attachedFileName}>{attachedFile.name}</Text>
                <Pressable onPress={() => setAttachedFile(null)} hitSlop={8}>
                  <X size={13} color="#64748B" />
                </Pressable>
              </View>
            </View>
          ) : null}

          <View style={[styles.composerPill, showVoiceAura && styles.composerPillVoiceGlow]}>
            {showVoiceAura ? (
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

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Đính kèm tệp"
              disabled={sending || extractingFile}
              onPress={() => void onPickAgentFile()}
              hitSlop={8}
              style={({ pressed }) => [[styles.composerIconBtn, pressed && { opacity: 0.65 }], fileUploadStyles.button]}
            >
              {extractingFile ? (
                <ActivityIndicator size="small" color={FILE_UPLOAD_COLOR} />
              ) : (
                <Paperclip size={19} strokeWidth={1.9} color={FILE_UPLOAD_COLOR} />
              )}
            </Pressable>

            <TextInput
              value={draft}
              onChangeText={setDraft}
              multiline
              editable={!sending && !recordingVoice && !transcribingVoice}
              placeholder={
                recordingVoice
                  ? 'Đang nghe bạn nói...'
                  : transcribingVoice
                    ? 'Đang chuyển giọng nói...'
                    : aiVoiceLoading
                      ? 'Trợ lý đang chuẩn bị giọng nói...'
                      : isAiSpeaking
                        ? 'Trợ lý đang trả lời...'
                        : voiceModeActive
                          ? 'Nói hoặc nhắn cho trợ lý...'
                          : `Nhắn cho ${activeAgent.name}...`
              }
              placeholderTextColor={
                recordingVoice
                  ? '#DC2626'
                  : isAiSpeaking || aiVoiceLoading
                    ? '#1D4ED8'
                    : '#94A3B8'
              }
              style={styles.composerInput}
            />

            {!sending ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={recordingVoice ? 'Dừng ghi âm' : 'Nhập bằng giọng nói'}
                disabled={transcribingVoice}
                onPress={() => void toggleVoiceRecording()}
                hitSlop={6}
                style={({ pressed }) => [
                  styles.composerIconBtn,
                  recordingVoice && styles.composerMicRecording,
                  pressed && { opacity: 0.65 },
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
              <View style={styles.sendBtnIdle}>
                <ActivityIndicator size="small" color={colors.primary} />
              </View>
            ) : hasSendable ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Gửi tin nhắn"
                onPress={() => void onSendAgentMsg()}
                style={styles.sendBtn}
              >
                <Send size={16} color={colors.white} />
              </Pressable>
            ) : showVoiceAura ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Tắt chế độ giọng nói"
                onPress={() => {
                  stopAiVoice();
                  setVoiceModeActive(false);
                }}
                style={({ pressed }) => [styles.composerVoiceExitBtn, pressed && { opacity: 0.65 }]}
              >
                <X size={20} strokeWidth={2} color="#0F172A" />
              </Pressable>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Trò chuyện bằng giọng nói"
                onPress={() => setVoiceModeActive(true)}
                style={({ pressed }) => [styles.composerVoiceLiveBtn, pressed && { opacity: 0.75 }]}
              >
                <VoiceLiveWaveIcon size={20} color="#0F172A" />
              </Pressable>
            )}
          </View>
        </View>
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
      <View style={styles.searchBox}>
        <Search size={16} strokeWidth={1.7} color="#94A3B8" />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder={view === 'explore' ? 'Tìm trong 26 trợ lý iGen AI...' : 'Tìm trợ lý của bạn...'}
          placeholderTextColor="#94A3B8"
          style={styles.searchInput}
        />
        {search ? (
          <Pressable onPress={() => setSearch('')} hitSlop={8}>
            <X size={14} color="#94A3B8" />
          </Pressable>
        ) : null}
      </View>

      <CenteringChipBar
        items={[
          { key: 'mine', label: `Trợ lý của tôi (${agents.length})` },
          { key: 'favorites', label: `Yêu thích (${favoriteCount})` },
          { key: 'explore', label: `Khám phá (${assistantAgentTemplates.length})` },
        ]}
        activeKey={view}
        onSelect={(key) => setView(key as AgentView)}
        style={{ marginHorizontal: -14, marginBottom: 10 }}
      />

      {view === 'explore' ? (
        <>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.catRow}
          >
            {ASSISTANT_AGENT_CATEGORIES.map((cat) => {
              const active = category === cat;
              return (
                <Pressable
                  key={cat}
                  onPress={() => setCategory(cat)}
                  style={[styles.catChip, active && styles.catChipActive]}
                >
                  <Text style={[styles.catChipText, active && styles.catChipTextActive]}>{cat}</Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {groupedTemplates.length > 0 ? (
            <View style={styles.groupsWrap}>
              {groupedTemplates.map((group) => (
                <View key={group.category} style={styles.groupBlock}>
                  <Text style={styles.groupTitle}>{group.category}</Text>
                  <View style={styles.listFlat}>
                    {group.items.map((template, idx) => {
                      const saved = savedByName.get(template.name.trim().toLocaleLowerCase('vi-VN'));
                      const isAdding = addingName === template.name;
                      return (
                        <Pressable
                          key={template.name}
                          onPress={() => {
                            if (saved) {
                              setActiveAgent(saved);
                              setMessages([]);
                            }
                          }}
                          style={({ pressed }) => [styles.cleanRow, saved && pressed && styles.cleanRowPressed]}
                        >
                          <AgentAvatar avatar={template.avatar ?? idx} size={42} />
                          <View style={styles.cleanRowBody}>
                            <Text numberOfLines={1} style={styles.rowTitle}>{template.name}</Text>
                            <Text numberOfLines={2} style={styles.rowDesc}>{template.description}</Text>
                            <View style={styles.rowFooter}>
                              <Text style={styles.toneTag}>{template.tone}</Text>
                              <View style={styles.addActionAnchor}>
                                {burstTemplateName === template.name ? (
                                  <StarBurstEffect onDone={() => setBurstTemplateName((cur) => (cur === template.name ? null : cur))} />
                                ) : null}
                                {saved ? (
                                  <Text style={styles.alreadyAddedText}>Đã thêm</Text>
                                ) : (
                                  <Pressable
                                    disabled={Boolean(addingName)}
                                    onPress={() => { void onAddTemplate(template); }}
                                    style={[styles.addBtn, Boolean(addingName) && styles.disabled]}
                                  >
                                    {isAdding ? (
                                      <ActivityIndicator size="small" color={colors.primary} />
                                    ) : (
                                      <Plus size={14} strokeWidth={2} color={colors.primary} />
                                    )}
                                    <Text style={styles.addBtnText}>{isAdding ? 'Đang thêm...' : 'Thêm trợ lý'}</Text>
                                  </Pressable>
                                )}
                              </View>
                            </View>
                          </View>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ))}
            </View>
          ) : (
            <IgenEmptyState message="Không tìm thấy trợ lý phù hợp." />
          )}
        </>
      ) : loading ? (
        <CenteredPageLoader />
      ) : error ? (
        <PopupError error={error} onRetry={() => void load()} />
      ) : visibleAgents.length > 0 ? (
        <View style={styles.listFlat}>
          {visibleAgents.map((agent, idx) => {
            return (
              <Pressable
                key={agent.id}
                accessibilityRole="button"
                onPress={() => {
                  setActiveAgent(agent);
                  setMessages([]);
                }}
                style={({ pressed }) => [styles.cleanRow, pressed && styles.cleanRowPressed]}
              >
                <AgentAvatar avatar={agent.avatar ?? idx} size={42} />
                <View style={styles.cleanRowBody}>
                  <Text numberOfLines={1} style={styles.rowTitle}>{agent.name}</Text>
                  <Text numberOfLines={2} style={styles.rowDesc}>{agent.description || agent.instructions}</Text>
                  <Text style={styles.toneTag}>{agent.tone || 'Tự động'}</Text>
                </View>
                <View style={styles.rowActions}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={agent.favorite ? 'Bỏ yêu thích' : 'Yêu thích'}
                    onPress={() => void onToggleFav(agent)}
                    hitSlop={8}
                    style={styles.iconBtn}
                  >
                    <Star
                      size={18}
                      strokeWidth={1.7}
                      color={agent.favorite ? '#D97706' : '#94A3B8'}
                      fill={agent.favorite ? '#F59E0B' : 'transparent'}
                    />
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Xóa ${agent.name}`}
                    onPress={() => onDelete(agent)}
                    hitSlop={8}
                    style={styles.iconBtn}
                  >
                    <Trash2 size={17} strokeWidth={1.7} color="#DC2626" />
                  </Pressable>
                </View>
              </Pressable>
            );
          })}
        </View>
      ) : (
        <View style={styles.emptyWrap}>
          <IgenEmptyState
            message={
              view === 'favorites'
                ? 'Chưa có trợ lý yêu thích nào.'
                : normalizedQuery
                  ? 'Không tìm thấy trợ lý phù hợp.'
                  : 'Bạn chưa thêm trợ lý nào.'
            }
          />
          {view === 'mine' && !normalizedQuery ? (
            <Pressable onPress={() => setView('explore')} style={styles.exploreCta}>
              <Plus size={15} color={colors.white} />
              <Text style={styles.exploreCtaText}>Khám phá {assistantAgentTemplates.length} trợ lý iGen AI</Text>
            </Pressable>
          ) : null}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.white },
  content: { paddingHorizontal: 14, paddingTop: 10, paddingBottom: 32 },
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
    marginBottom: 8,
  },
  searchInput: { flex: 1, minWidth: 0, color: '#111827', fontSize: 13.5, paddingVertical: 0 },
  catRow: { gap: 7, paddingBottom: 12 },
  catChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: '#DCE5F2',
    backgroundColor: colors.white,
  },
  catChipActive: { backgroundColor: '#F0F6FF', borderColor: '#BFDBFE' },
  catChipText: { color: '#475569', fontSize: 12.5, fontWeight: '500' },
  catChipTextActive: { color: colors.primary },
  groupsWrap: { gap: 16 },
  groupBlock: { gap: 6 },
  groupTitle: { color: '#0F172A', fontSize: 14, fontWeight: '600', paddingHorizontal: 2 },
  listFlat: {
    marginHorizontal: -14,
    backgroundColor: colors.white,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: '#EEF2F7',
  },
  cleanRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 13,
    backgroundColor: colors.white,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#EEF2F7',
  },
  cleanRowPressed: { backgroundColor: '#F8FAFC' },
  avatarCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
    flexShrink: 0,
  },
  cleanRowBody: { flex: 1, minWidth: 0, gap: 4 },
  rowTitle: { color: '#0F172A', fontSize: 14.5, fontWeight: '600' },
  rowDesc: { color: '#64748B', fontSize: 12.5, lineHeight: 18 },
  rowFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4, gap: 8 },
  toneTag: { color: '#64748B', fontSize: 12, fontWeight: '400' },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    backgroundColor: '#F0F6FF',
  },
  addBtnText: { color: colors.primary, fontSize: 12.5, fontWeight: '500' },
  addedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 99,
    backgroundColor: '#E8F7F0',
  },
  addedBadgeText: { color: '#16885A', fontSize: 12, fontWeight: '500' },
  rowActions: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  iconBtn: { padding: 6 },
  addActionAnchor: { position: 'relative', alignItems: 'center', justifyContent: 'center' },
  alreadyAddedText: { color: '#94A3B8', fontSize: 12.5, fontWeight: '400' },
  starBurstWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 20,
    overflow: 'visible',
  },
  starParticle: {
    position: 'absolute',
  },
  emptyWrap: { alignItems: 'center', gap: 8 },
  exploreCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 99,
    backgroundColor: colors.primary,
  },
  exploreCtaText: { color: colors.white, fontSize: 13.5, fontWeight: '600' },
  disabled: { opacity: 0.55 },
  chatWrap: { flex: 1, backgroundColor: colors.white },
  chatHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#EEF2F7',
    backgroundColor: colors.white,
  },
  backBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chatHeaderCopy: { flex: 1, minWidth: 0 },
  chatTitle: { color: '#0F172A', fontSize: 15, fontWeight: '600' },
  chatSub: { color: '#64748B', fontSize: 12, marginTop: 1 },
  msgList: { padding: 14, gap: 10, flexGrow: 1 },
  emptyChat: { paddingVertical: 28, alignItems: 'center', gap: 10 },
  emptyText: { color: '#64748B', fontSize: 13.5, textAlign: 'center' },
  questionChip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#DCE5F2',
    backgroundColor: '#F8FAFC',
  },
  questionText: { color: '#111827', fontSize: 13 },
  bubble: { maxWidth: '84%', paddingHorizontal: 13, paddingVertical: 10, borderRadius: 16 },
  bubbleUser: { alignSelf: 'flex-end', backgroundColor: colors.primary },
  bubbleBot: { alignSelf: 'flex-start', backgroundColor: '#F1F5F9' },
  bubbleText: { color: '#0F172A', fontSize: 14, lineHeight: 20 },
  bubbleTextUser: { color: colors.white },
  thinking: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
  mutedText: { color: '#64748B', fontSize: 12.5 },
  msgSpeakBtn: {
    alignSelf: 'flex-start',
    marginTop: 6,
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.75)',
  },
  composerOuter: {
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#EEF2F7',
    backgroundColor: colors.white,
    gap: 8,
  },
  attachedFileRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  attachedFileChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#EFF6FF',
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 5,
    maxWidth: '100%',
  },
  attachedFileName: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '500',
    flexShrink: 1,
  },
  composerPill: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 6,
    backgroundColor: '#F3F5F9',
    borderRadius: 24,
    paddingLeft: 8,
    paddingRight: 6,
    paddingVertical: 6,
    position: 'relative',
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
  composerIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  composerMicRecording: {
    backgroundColor: '#FEE2E2',
  },
  composerInput: {
    flex: 1,
    minHeight: 36,
    maxHeight: 110,
    paddingHorizontal: 4,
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
});
