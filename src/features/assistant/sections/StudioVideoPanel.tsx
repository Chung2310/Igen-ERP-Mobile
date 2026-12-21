import { FILE_UPLOAD_COLOR, fileUploadStyles } from '@/theme/fileUpload';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { File, Paths } from 'expo-file-system';
import * as LegacyFS from 'expo-file-system/legacy';
import * as DocumentPicker from 'expo-document-picker';
import * as SecureStore from 'expo-secure-store';
import { WebView } from 'react-native-webview';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Clock3,
  Download,
  Film,
  ImagePlus,
  Plus,
  Square,
  X,
} from 'lucide-react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { withAppLockSuspended } from '@/core/auth/appLockSuspension';
import { useAuth } from '@/core/auth/AuthProvider';
import { apiRequest } from '@/core/network/apiClient';
import { SendPaperPlaneIcon } from '@/features/assistant/components/AssistantIcons';
import { ComposerAttachmentPreview } from './ComposerAttachmentPreview';
import { saveAndShareExport, saveExport } from '@/features/quotation/fileExport';
import { colors } from '@/theme/colors';

type Job = { jobId: string; title: string; status: string; error?: string; sourceJobIds?: string[]; resolution?: '360p' | '720p' | '1080p' | '4K'; aspectRatio?: '16:9' | '9:16' };
type MediaKind = 'referenceImages' | 'referenceVideos';

type VideoSample = {
  id: string;
  label: string;
  ratio: '16:9' | '9:16';
  image: number;
  prompt: string;
};

const VIDEO_SAMPLES: readonly VideoSample[] = [
  {
    id: 'origami-jp',
    label: 'Xếp giấy',
    ratio: '16:9',
    image: require('../../../../assets/images/ai-studio/video-origami.jpg'),
    prompt: 'Video hoạt ảnh mô hình giấy gấp origami Nhật Bản, các nhân vật và khung cảnh đồi núi chuyển động nhẹ nhàng như stop-motion thủ công, ánh sáng studio mềm dịu.',
  },
  {
    id: 'neon-outline',
    label: 'Viền tím',
    ratio: '9:16',
    image: require('../../../../assets/images/ai-studio/video-neon-outline.jpg'),
    prompt: 'Video hành động đường phố lúc hoàng hôn với hiệu ứng đường viền neon tím phát sáng bám theo chuyển động của chủ thể, góc quay động đậm chất MV.',
  },
  {
    id: 'clone-motion',
    label: 'Nhân bản',
    ratio: '9:16',
    image: require('../../../../assets/images/ai-studio/video-clone-motion.jpg'),
    prompt: 'Video hiệu ứng nhân bản 3 bản sao của nhân vật cùng sải bước nhịp nhàng trên nền tường màu ấm dưới ánh nắng chiều, phong cách điện ảnh thời trang.',
  },
  {
    id: 'stage-lights',
    label: 'Sân khấu',
    ratio: '16:9',
    image: require('../../../../assets/images/ai-studio/video-stage-lights.jpg'),
    prompt: 'Video sân khấu âm nhạc hiện đại với các luồng ánh sáng neon xanh lam và tím hồng quét qua làn khói mỏng, chuyển động camera dolly mượt mà đầy năng lượng.',
  },
  {
    id: 'pastel-dream',
    label: 'Màu phấn',
    ratio: '9:16',
    image: require('../../../../assets/images/ai-studio/video-pastel-dream.jpg'),
    prompt: 'Video nghệ thuật màu phấn pastel mộng mơ, những đám mây màu xanh nhạt, tím oải hương và hồng đào trôi chậm cùng hạt sáng lấp lánh.',
  },
  {
    id: 'clay-motion',
    label: 'Đất sét',
    ratio: '16:9',
    image: require('../../../../assets/images/ai-studio/video-clay-motion.jpg'),
    prompt: 'Video hoạt hình stop-motion làm từ đất sét thủ công, khung cảnh góc phố thu nhỏ ấm áp dưới nắng vàng, chuyển động sinh động dễ thương.',
  },
];

const base = '/chatbot/assistant/studio/videos';
const pending = (job: Job) => job.status === 'pending' || job.status === 'processing';

function videoRecords(key: string, jobs?: Job[]): Job[] {
  const file = Platform.OS === 'web' ? null : new File(Paths.document, key + '.json');
  if (jobs) {
    if (file) {
      if (!file.exists) file.create();
      file.writeSync(JSON.stringify(jobs));
    } else {
      localStorage.setItem(key, JSON.stringify(jobs));
    }
    return jobs;
  }
  const raw = file ? (file.exists ? file.textSync() : null) : localStorage.getItem(key);
  return raw ? JSON.parse(raw) : [];
}

function getStatusMeta(status: string): { label: string; color: string } {
  switch (status) {
    case 'pending':
      return { label: 'Đang chờ', color: '#D97706' };
    case 'processing':
      return { label: 'Đang tạo...', color: colors.primary };
    case 'completed':
      return { label: 'Hoàn tất', color: '#059669' };
    case 'failed':
      return { label: 'Thất bại', color: '#DC2626' };
    case 'cancelled':
      return { label: 'Đã hủy', color: '#64748B' };
    case 'expired':
      return { label: 'Hết hạn', color: '#64748B' };
    default:
      return { label: status, color: '#64748B' };
  }
}

function avatarImageUri(value?: string): string | null {
  const uri = value?.trim();
  if (!uri || (!/^https?:\/\//i.test(uri) && !(uri.startsWith('/') && !uri.startsWith('//')))) return null;
  return uri;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Không đọc được dữ liệu video.'));
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.readAsDataURL(blob);
  });
}

const VIDEO_DOWNLOAD_DIR_KEY = 'studio.video.downloadDirUri';

async function saveVideoBase64ToAndroidDir(
  dirUri: string,
  fileName: string,
  base64: string,
): Promise<void> {
  const safeName = fileName.replace(/\.mp4$/i, '');
  const destUri = await LegacyFS.StorageAccessFramework.createFileAsync(
    dirUri,
    safeName,
    'video/mp4',
  );
  await LegacyFS.writeAsStringAsync(destUri, base64, {
    encoding: LegacyFS.EncodingType.Base64,
  });
}

async function downloadVideoJob(jobId: string, contentBase: string): Promise<void> {
  const fileName = `${jobId}.mp4`;
  if (Platform.OS === 'android') {
    const safeId = jobId.replace(/[^a-zA-Z0-9_-]/g, '_');
    const cached = new File(Paths.cache, `studio-video-${safeId}.mp4`);
    let base64: string;
    if (cached.exists && cached.size && cached.size > 0) {
      base64 = await LegacyFS.readAsStringAsync(cached.uri, {
        encoding: LegacyFS.EncodingType.Base64,
      });
    } else {
      const blob = await apiRequest<Blob>(
        `${contentBase}/${encodeURIComponent(jobId)}/content`,
        { responseType: 'blob' },
      );
      base64 = await blobToBase64(blob);
    }

    const savedDirUri = await SecureStore.getItemAsync(VIDEO_DOWNLOAD_DIR_KEY).catch(() => null);
    if (savedDirUri) {
      try {
        await saveVideoBase64ToAndroidDir(savedDirUri, fileName, base64);
        Alert.alert('Đã tải về', `Đã lưu video "${fileName}" vào máy.`);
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
    await SecureStore.setItemAsync(VIDEO_DOWNLOAD_DIR_KEY, perm.directoryUri).catch(() => {});
    await saveVideoBase64ToAndroidDir(perm.directoryUri, fileName, base64);
    Alert.alert('Đã tải về', `Đã lưu video "${fileName}" vào thư mục đã chọn.`);
    return;
  }

  const blob = await apiRequest<Blob>(
    `${contentBase}/${encodeURIComponent(jobId)}/content`,
    { responseType: 'blob' },
  );
  await saveAndShareExport(blob, fileName, 'video/mp4');
}

async function downloadExtendedVideo(job: Job): Promise<void> {
  const jobIds = [...(job.sourceJobIds ?? []), job.jobId];
  const cached = Platform.OS === 'web' ? null : new File(Paths.cache, `studio-video-merged-${job.jobId.replace(/[^a-zA-Z0-9_-]/g, '_')}.mp4`);
  const video = cached?.exists && cached.size ? await cached.bytes() : await apiRequest<Blob>(`${base}/merge`, {
    method: 'POST', body: { jobIds, resolution: job.resolution ?? '720p', aspectRatio: job.aspectRatio ?? '16:9' }, responseType: 'blob',
  });
  const saved = await saveExport(video, `video-mo-rong-${job.jobId}.mp4`, 'video/mp4');
  if (saved) Alert.alert('Đã tải về', 'Video mở rộng đã được lưu vào thư mục bạn chọn.');
}

function buildInlineVideoHtml(videoUrl: string): string {
  const safeUrl = `${videoUrl}#t=0.1`.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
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
  <video id="v" src="${safeUrl}" controls playsinline webkit-playsinline preload="auto"></video>
  <script>
    (function(){
      var v=document.getElementById('v');
      if(!v)return;
      var primed=false;
      v.addEventListener('loadedmetadata',function(){
        if(!primed&&v.paused){primed=true;try{v.currentTime=0.05;}catch(e){}}
      });
    })();
  </script>
</body>
</html>`;
}

function InlineSessionVideoPlayer({
  jobId,
  contentBase,
  mergedJobIds,
  resolution,
  aspectRatio,
  onDownload,
  onExtend,
  downloadDisabled,
}: {
  jobId: string;
  contentBase: string;
  mergedJobIds?: string[];
  resolution?: Job['resolution'];
  aspectRatio?: Job['aspectRatio'];
  onDownload: () => void;
  onExtend: () => void;
  downloadDisabled?: boolean;
}) {
  const [videoUri, setVideoUri] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    let active = true;
    let webObjectUrl: string | null = null;
    setLoading(true);
    setLoadError(null);

    void (async () => {
      try {
        const safeId = `${mergedJobIds ? 'merged-' : ''}${jobId.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
        const loadVideo = () => mergedJobIds
          ? apiRequest<Blob>(`${contentBase}/merge`, { method: 'POST', body: { jobIds: mergedJobIds, resolution: resolution ?? '720p', aspectRatio: aspectRatio ?? '16:9' }, responseType: 'blob' })
          : apiRequest<Blob>(`${contentBase}/${encodeURIComponent(jobId)}/content`, { responseType: 'blob' });
        if (Platform.OS !== 'web') {
          const cached = new File(Paths.cache, `studio-video-${safeId}.mp4`);
          if (cached.exists && cached.size && cached.size > 0) {
            if (active) setVideoUri(cached.uri);
            return;
          }
          const blob = await loadVideo();
          cached.create({ overwrite: true });
          if (typeof blob.arrayBuffer === 'function') {
            await cached.write(new Uint8Array(await blob.arrayBuffer()));
          } else {
            const base64 = await blobToBase64(blob);
            await cached.write(base64, { encoding: 'base64' });
          }
          if (active) setVideoUri(cached.uri);
        } else {
          const blob = await loadVideo();
          webObjectUrl = URL.createObjectURL(blob);
          if (active) setVideoUri(webObjectUrl);
        }
      } catch (err) {
        if (active) {
          setLoadError(err instanceof Error ? err.message : 'Không tải được video.');
        }
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
      if (webObjectUrl) {
        URL.revokeObjectURL(webObjectUrl);
      }
    };
  }, [contentBase, jobId, mergedJobIds?.join(','), resolution, aspectRatio, retryTick]);

  if (loading) {
    return (
      <View style={[styles.inlineVideoBox, styles.inlineVideoCenter]}>
        <ActivityIndicator color={colors.white} />
      </View>
    );
  }

  if (loadError || !videoUri) {
    return (
      <View style={[styles.inlineVideoBox, styles.inlineVideoCenter, { padding: 14, gap: 8 }]}>
        <Text style={{ color: '#E2E8F0', fontSize: 12.5, textAlign: 'center' }}>
          {loadError || 'Không phát được video.'}
        </Text>
        <Pressable
          onPress={() => setRetryTick((t) => t + 1)}
          style={styles.completedDownloadBtn}
        >
          <Text style={styles.completedDownloadText}>Thử lại</Text>
        </Pressable>
      </View>
    );
  }

  if (Platform.OS === 'web') {
    return (
      <View style={styles.inlineVideoRow}>
        <View style={styles.inlineVideoFrame}>
        <View style={styles.inlineVideoBox}>
          {/* @ts-expect-error HTML video element on web */}
          <video src={`${videoUri}#t=0.1`} controls playsInline preload="auto" style={{ width: '100%', height: '100%', objectFit: 'contain', backgroundColor: '#000' }} />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Mở rộng video"
          onPress={onExtend}
          style={styles.inlineVideoExtendBtn}
        >
          <Plus size={18} strokeWidth={1.9} color={colors.ink} />
        </Pressable>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Tải video"
          disabled={downloadDisabled}
          onPress={onDownload}
          style={({ pressed }) => [styles.inlineVideoDownloadBtn, pressed && { opacity: 0.75 }]}
        >
          <Download size={18} strokeWidth={1.9} color={colors.ink} />
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.inlineVideoRow}>
      <View style={styles.inlineVideoFrame}>
      <View style={styles.inlineVideoBox}>
        <WebView
          source={{ html: buildInlineVideoHtml(videoUri), baseUrl: Paths.cache.uri }}
          style={styles.inlineVideoWebView}
          originWhitelist={['*']}
          allowFileAccess
          allowFileAccessFromFileURLs
          allowingReadAccessToURL={Paths.cache.uri}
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
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Mở rộng video"
        onPress={onExtend}
        style={styles.inlineVideoExtendBtn}
      >
        <Plus size={18} strokeWidth={1.9} color={colors.ink} />
      </Pressable>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Tải video"
        disabled={downloadDisabled}
        onPress={onDownload}
        style={({ pressed }) => [styles.inlineVideoDownloadBtn, pressed && { opacity: 0.75 }]}
      >
        <Download size={18} strokeWidth={1.9} color={colors.ink} />
      </Pressable>
    </View>
  );
}

function VideoGeneratingSquare() {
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
    <Animated.View style={[styles.genSquare, { opacity: pulse }]}>
      <Svg width="100%" height="100%" viewBox="0 0 220 220" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="videoShimmerGrad" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0%" stopColor="#FCD8B6" />
            <Stop offset="50%" stopColor="#F8C8C4" />
            <Stop offset="100%" stopColor="#E6D5F7" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="220" height="220" fill="url(#videoShimmerGrad)" />
      </Svg>
    </Animated.View>
  );
}

export function StudioVideoPanel({
  onBack,
  userInitial = 'A',
}: {
  onBack?: () => void;
  userInitial?: string;
}) {
  const { user } = useAuth();
  const key = 'igen-video-' + encodeURIComponent(JSON.stringify([user?.companyCode, user?.id || user?._id]));
  return <VideoWorkspace key={key} storageKey={key} onBack={onBack} userInitial={userInitial} profilePhotoURL={user?.photoURL} />;
}

function VideoWorkspace({
  storageKey,
  onBack,
  userInitial,
  profilePhotoURL,
}: {
  storageKey: string;
  onBack?: () => void;
  userInitial: string;
  profilePhotoURL?: string;
}) {
  const insets = useSafeAreaInsets();
  const [avatarImageFailed, setAvatarImageFailed] = useState(false);
  const profileAvatarUri = avatarImageUri(profilePhotoURL);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [ready, setReady] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [selectedStyleLabel, setSelectedStyleLabel] = useState('Tự động');
  const [media, setMedia] = useState<Partial<Record<MediaKind, DocumentPicker.DocumentPickerAsset[]>>>({});
  const [duration, setDuration] = useState(6);
  const [ratio, setRatio] = useState<'16:9' | '9:16'>('16:9');
  const [resolution, setResolution] = useState<'360p' | '720p' | '1080p' | '4K'>('720p');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sessionJobIds, setSessionJobIds] = useState<string[]>([]);
  const [creatingPrompt, setCreatingPrompt] = useState<string | null>(null);
  const [extensionSource, setExtensionSource] = useState<Job | null>(null);
  const videoRunTokenRef = useRef(0);

  useEffect(() => setAvatarImageFailed(false), [profilePhotoURL]);

  const stopVideoCreate = () => {
    videoRunTokenRef.current += 1;
    setBusy(false);
    setCreatingPrompt(null);
  };

  const [plusSheetOpen, setPlusSheetOpen] = useState(false);
  const [ratioMenuOpen, setRatioMenuOpen] = useState(false);
  const [resMenuOpen, setResMenuOpen] = useState(false);
  const [durMenuOpen, setDurMenuOpen] = useState(false);
  const [jobsSheetOpen, setJobsSheetOpen] = useState(false);

  const closePopovers = () => {
    setRatioMenuOpen(false);
    setResMenuOpen(false);
    setDurMenuOpen(false);
  };

  useEffect(() => {
    try {
      const loaded = videoRecords(storageKey);
      setJobs(loaded);
      setSessionJobIds(loaded.slice(0, 10).reverse().map((j) => j.jobId));
      setReady(true);
    } catch {
      setError('Không đọc được lịch sử video.');
    }
  }, [storageKey]);

  useEffect(() => {
    if (ready) {
      try {
        videoRecords(storageKey, jobs);
      } catch {
        setError('Không lưu được lịch sử video trên thiết bị.');
      }
    }
  }, [jobs, storageKey, ready]);

  useEffect(() => {
    const active = jobs.filter(pending);
    if (!active.length) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      for (const job of active) {
        if (controller.signal.aborted) return;
        try {
          const { data } = await apiRequest<{ data: Job }>(
            base + '/' + encodeURIComponent(job.jobId),
            { signal: controller.signal },
          );
          if (!controller.signal.aborted && data.status !== job.status) {
            setJobs((prev) =>
              prev.map((item) =>
                item.jobId === job.jobId ? { ...item, status: data.status, error: data.error } : item,
              ),
            );
          }
        } catch (err) {
          if (!controller.signal.aborted) {
            setError(err instanceof Error ? err.message : 'Không tải được trạng thái video.');
          }
        }
      }
      if (!controller.signal.aborted) timer = setTimeout(() => void poll(), 5000);
    }
    timer = setTimeout(() => void poll(), 1500);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [jobs]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Không xử lý được video.';
      setError(msg);
      Alert.alert('Thông báo', msg);
    } finally {
      setBusy(false);
    }
  }

  async function pickMedia(kind: MediaKind) {
    const isVideo = kind === 'referenceVideos';
    const limit = isVideo ? 3 : 6;
    const picked = await withAppLockSuspended(() =>
      DocumentPicker.getDocumentAsync({
        multiple: true,
        type: isVideo
          ? ['video/mp4', 'video/webm', 'video/quicktime']
          : ['image/png', 'image/jpeg', 'image/webp'],
        copyToCacheDirectory: true,
      }),
    );
    if (picked.canceled || !picked.assets?.length) return;

    const existing = media[kind] ?? [];
    const combined = [...existing, ...picked.assets];
    if (combined.length > limit) {
      Alert.alert(
        'Vượt quá số lượng cho phép',
        isVideo
          ? `Chỉ được chọn tối đa ${limit} video tham chiếu (hiện đang chọn ${combined.length}).`
          : `Chỉ được chọn tối đa ${limit} ảnh tham chiếu (hiện đang chọn ${combined.length}).`,
      );
      return;
    }
    setMedia((prev) => ({ ...prev, [kind]: combined }));
  }

  async function dataUrl(asset: DocumentPicker.DocumentPickerAsset) {
    const mime = asset.mimeType || asset.file?.type;
    const isVideo = mime?.startsWith('video/');
    if (
      !mime ||
      !['image/png', 'image/jpeg', 'image/webp', 'video/mp4', 'video/quicktime', 'video/webm'].includes(mime)
    ) {
      throw new Error('Định dạng tệp tham chiếu không được hỗ trợ.');
    }
    const maxSize = (isVideo ? 15 : 4) * 1024 ** 2;
    if ((asset.size ?? asset.file?.size ?? 0) > maxSize) {
      throw new Error(
        `${asset.name} vượt giới hạn dung lượng (tối đa ${isVideo ? '15 MB' : '4 MB'}).`,
      );
    }
    if (asset.file) {
      return new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Không đọc được ' + asset.name));
        reader.readAsDataURL(asset.file!);
      });
    }
    const file = new File(asset.uri);
    if (file.size > maxSize) {
      throw new Error(
        `${asset.name} vượt giới hạn dung lượng (tối đa ${isVideo ? '15 MB' : '4 MB'}).`,
      );
    }
    return 'data:' + mime + ';base64,' + (await file.base64());
  }

  const attachedChips = useMemo(() => {
    const list: Array<{
      kind: MediaKind;
      index: number;
      uri: string;
      name: string;
      mimeType?: string;
      forceImage?: boolean;
    }> = [];
    (media.referenceImages ?? []).forEach((f, idx) =>
      list.push({
        kind: 'referenceImages',
        index: idx,
        uri: f.uri,
        name: f.name,
        mimeType: f.mimeType,
        forceImage: true,
      }),
    );
    (media.referenceVideos ?? []).forEach((f, idx) =>
      list.push({
        kind: 'referenceVideos',
        index: idx,
        uri: f.uri,
        name: f.name,
        mimeType: f.mimeType,
      }),
    );
    return list;
  }, [media]);

  const removeAttachment = (kind: MediaKind, index: number) => {
    setMedia((prev) => ({
      ...prev,
      [kind]: (prev[kind] ?? []).filter((_, idx) => idx !== index),
    }));
  };

  const canCreate = ready && !busy && prompt.trim().length >= 3 && duration >= 3 && duration <= 15;
  const activeJobsCount = jobs.filter(pending).length;

  return (
    <View style={styles.root}>
      {/* Top Bar (synced with Tạo ảnh) */}
      <View style={styles.topBar}>
        {onBack ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Quay lại AI Studio"
            onPress={onBack}
            style={({ pressed }) => [styles.circleBtn, pressed && { opacity: 0.65 }]}
          >
            <ArrowLeft size={20} strokeWidth={1.9} color={colors.ink} />
          </Pressable>
        ) : (
          <View style={styles.circleBtn} />
        )}
        <View style={styles.titlePill}>
          <Text numberOfLines={1} style={styles.titlePillText}>Tạo video</Text>
        </View>
        {jobs.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Danh sách video đã tạo"
            onPress={() => setJobsSheetOpen(true)}
            style={({ pressed }) => [styles.jobsPillBtn, pressed && { opacity: 0.7 }]}
          >
            <Clock3 size={14} strokeWidth={1.8} color={colors.ink} />
            <Text style={styles.jobsPillText}>
              {activeJobsCount > 0 ? `${activeJobsCount}` : `${jobs.length}`}
            </Text>
          </Pressable>
        ) : (
          <View style={styles.avatar}>
            {profileAvatarUri && !avatarImageFailed ? (
              <Image source={{ uri: profileAvatarUri }} resizeMode="cover" style={styles.avatarImage} onError={() => setAvatarImageFailed(true)} />
            ) : (
              <Text style={styles.avatarText}>{userInitial}</Text>
            )}
          </View>
        )}
      </View>

      {/* Center Hero Stage / Run-Task Feed (synced with Tạo ảnh) */}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={creatingPrompt || sessionJobIds.length > 0 ? styles.turnStage : styles.heroStage}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {creatingPrompt || sessionJobIds.length > 0 ? (
          <View style={styles.turnFeed}>
            {sessionJobIds.map((jid) => {
              const job = jobs.find((j) => j.jobId === jid);
              if (!job) return null;
              const isRunning = pending(job);
              const meta = getStatusMeta(job.status);
              return (
                <View key={job.jobId} style={styles.turnBlock}>
                  <View style={styles.userBubble}>
                    <Text style={styles.userBubbleText}>{job.title}</Text>
                  </View>
                  <View style={styles.aiRow}>
                    <Text style={styles.aiBrandText}>Tạo video</Text>
                    {isRunning ? (
                      <VideoGeneratingSquare />
                    ) : job.status === 'completed' ? (
                      <InlineSessionVideoPlayer
                        jobId={job.jobId}
                        contentBase={base}
                        mergedJobIds={job.sourceJobIds?.length ? [...job.sourceJobIds, job.jobId] : undefined}
                        resolution={job.resolution}
                        aspectRatio={job.aspectRatio}
                        downloadDisabled={busy}
                        onExtend={() => {
                          setExtensionSource(job);
                          setRatio(job.aspectRatio ?? ratio);
                          setResolution(job.resolution ?? resolution);
                          setPrompt('');
                        }}
                        onDownload={() =>
                          void run(() => job.sourceJobIds?.length ? downloadExtendedVideo(job) : downloadVideoJob(job.jobId, base))
                        }
                      />
                    ) : (
                      <Text style={[styles.jobStatus, { color: meta.color }]}>{job.error || meta.label}</Text>
                    )}
                  </View>
                </View>
              );
            })}
            {creatingPrompt ? (
              <View style={styles.turnBlock}>
                <View style={styles.userBubble}>
                  <Text style={styles.userBubbleText}>{creatingPrompt}</Text>
                </View>
                <View style={styles.aiRow}>
                  <Text style={styles.aiBrandText}>Tạo video</Text>
                  <VideoGeneratingSquare />
                </View>
              </View>
            ) : null}
          </View>
        ) : (
        <View style={styles.emptyHero}>
          <View style={styles.collage}>
            <Image
              source={VIDEO_SAMPLES[1].image}
              style={[styles.collageCard, styles.collageLeft]}
            />
            <Image
              source={VIDEO_SAMPLES[2].image}
              style={[styles.collageCard, styles.collageRight]}
            />
            <Image
              source={VIDEO_SAMPLES[0].image}
              style={[styles.collageCard, styles.collageCenter]}
            />
          </View>
          <Text style={styles.heroHeading}>Tạo video với AI</Text>
          <Text style={styles.heroSub}>
            Tạo video quảng cáo, hoạt ảnh, chuyển cảnh sáng tạo với AI.
          </Text>
        </View>
        )}
      </ScrollView>

      {/* Floating Bottom Controls Card (synced with Tạo ảnh) */}
      <View style={[styles.dock, { marginBottom: Math.max(insets.bottom, 10) }]}>
        {extensionSource ? (
          <View style={styles.extensionBanner}>
            <Text style={styles.extensionLabel} numberOfLines={1}>Mở rộng video · {extensionSource.title}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Hủy mở rộng video" onPress={() => setExtensionSource(null)} hitSlop={8}>
              <X size={17} color={colors.ink} />
            </Pressable>
          </View>
        ) : null}
        {/* Style Thumbnails */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.styleRow}
        >
          <Pressable
            onPress={() => {
              setSelectedStyleLabel('Tự động');
              if (VIDEO_SAMPLES.some((s) => s.prompt === prompt)) setPrompt('');
            }}
            style={[
              styles.styleCard,
              selectedStyleLabel === 'Tự động' && styles.styleCardActive,
            ]}
          >
            <Image source={VIDEO_SAMPLES[0].image} style={styles.styleImg} />
            <View style={styles.styleOverlay}>
              <Text numberOfLines={1} style={styles.styleLabel}>Tự động</Text>
            </View>
          </Pressable>
          {VIDEO_SAMPLES.map((sample) => {
            const active = selectedStyleLabel === sample.label;
            return (
              <Pressable
                key={sample.id}
                onPress={() => {
                  setSelectedStyleLabel(sample.label);
                  setRatio(sample.ratio);
                  setPrompt(sample.prompt);
                }}
                style={[styles.styleCard, active && styles.styleCardActive]}
              >
                <Image source={sample.image} style={styles.styleImg} />
                <View style={styles.styleOverlay}>
                  <Text numberOfLines={1} style={styles.styleLabel}>{sample.label}</Text>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Popover: Tỷ lệ khung hình */}
        {ratioMenuOpen ? (
          <View style={[styles.popover, { left: 12, width: 176 }]}>
            {([
              ['16:9', '16:9 Ngang'],
              ['9:16', '9:16 Dọc'],
            ] as const).map(([val, label]) => {
              const selected = ratio === val;
              return (
                <Pressable
                  key={val}
                  onPress={() => {
                    setRatio(val);
                    setRatioMenuOpen(false);
                  }}
                  style={({ pressed }) => [styles.popoverRow, pressed && styles.popoverRowPressed]}
                >
                  <View style={styles.ratioItemLeft}>
                    <View
                      style={[
                        styles.ratioBoxIcon,
                        val === '16:9' ? styles.ratioBoxWide : styles.ratioBoxTall,
                        selected && { borderColor: colors.primary },
                      ]}
                    />
                    <Text style={[styles.popoverText, selected && styles.popoverTextActive]}>
                      {label}
                    </Text>
                  </View>
                  {selected ? <Check size={16} strokeWidth={2.2} color={colors.primary} /> : null}
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {/* Popover: Độ phân giải */}
        {resMenuOpen ? (
          <View style={[styles.popover, { left: 108, width: 130 }]}>
            {(['360p', '720p', '1080p', '4K'] as const).map((val) => {
              const selected = resolution === val;
              return (
                <Pressable
                  key={val}
                  onPress={() => {
                    setResolution(val);
                    setResMenuOpen(false);
                  }}
                  style={({ pressed }) => [styles.popoverRow, pressed && styles.popoverRowPressed]}
                >
                  <Text style={[styles.popoverText, selected && styles.popoverTextActive]}>{val}</Text>
                  {selected ? <Check size={16} strokeWidth={2.2} color={colors.primary} /> : null}
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {/* Popover: Thời lượng */}
        {durMenuOpen ? (
          <View style={[styles.popover, { right: 12, width: 136 }]}>
            {[3, 4, 6, 8, 10, 15].map((sec) => {
              const selected = duration === sec;
              return (
                <Pressable
                  key={sec}
                  onPress={() => {
                    setDuration(sec);
                    setDurMenuOpen(false);
                  }}
                  style={({ pressed }) => [styles.popoverRow, pressed && styles.popoverRowPressed]}
                >
                  <Text style={[styles.popoverText, selected && styles.popoverTextActive]}>
                    {sec} giây
                  </Text>
                  {selected ? <Check size={16} strokeWidth={2.2} color={colors.primary} /> : null}
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {/* Compact Option Pills */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.optionPillsRow}
        >
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              const next = !ratioMenuOpen;
              closePopovers();
              setRatioMenuOpen(next);
            }}
            style={[styles.optionPill, ratioMenuOpen && styles.optionPillActive]}
          >
            <Text style={styles.optionPillMuted}>Tỷ lệ: </Text>
            <Text style={styles.optionPillValue}>{ratio}</Text>
            {ratioMenuOpen ? <ChevronUp size={14} color={colors.ink} /> : <ChevronDown size={14} color={colors.ink} />}
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={() => {
              const next = !resMenuOpen;
              closePopovers();
              setResMenuOpen(next);
            }}
            style={[styles.optionPill, resMenuOpen && styles.optionPillActive]}
          >
            <Text style={styles.optionPillMuted}>Chất lượng: </Text>
            <Text style={styles.optionPillValue}>{resolution}</Text>
            {resMenuOpen ? <ChevronUp size={14} color={colors.ink} /> : <ChevronDown size={14} color={colors.ink} />}
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={() => {
              const next = !durMenuOpen;
              closePopovers();
              setDurMenuOpen(next);
            }}
            style={[styles.optionPill, durMenuOpen && styles.optionPillActive]}
          >
            <Text style={styles.optionPillMuted}>Thời lượng: </Text>
            <Text style={styles.optionPillValue}>{duration}s</Text>
            {durMenuOpen ? <ChevronUp size={14} color={colors.ink} /> : <ChevronDown size={14} color={colors.ink} />}
          </Pressable>
        </ScrollView>

        {error ? (
          <View style={styles.errorBanner}>
            <Text numberOfLines={2} style={styles.errorBannerText}>{error}</Text>
            <Pressable onPress={() => setError('')} hitSlop={8}>
              <X size={14} color="#DC2626" />
            </Pressable>
          </View>
        ) : null}

        {/* 2-Row Prompt Input Box (synced with Tạo ảnh, no magic wand) */}
        <View style={styles.promptBox}>
          {attachedChips.length > 0 ? (
            <ComposerAttachmentPreview
              items={attachedChips.map((chip) => ({
                uri: chip.uri,
                name: chip.name,
                mimeType: chip.mimeType,
                forceImage: chip.forceImage,
              }))}
              onRemove={(idx) => {
                const target = attachedChips[idx];
                if (target) removeAttachment(target.kind, target.index);
              }}
            />
          ) : null}
          <TextInput
            accessibilityLabel="Mô tả video của bạn"
            multiline
            placeholder="Mô tả video của bạn"
            placeholderTextColor="#94A3B8"
            value={prompt}
            onChangeText={setPrompt}
            onFocus={closePopovers}
            maxLength={10000}
            style={styles.promptInput}
          />
          <View style={styles.promptFooter}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Chọn ảnh hoặc video tham chiếu"
              disabled={busy}
              onPress={() => {
                closePopovers();
                setPlusSheetOpen(true);
              }}
              hitSlop={8}
              style={({ pressed }) => [styles.promptIconBtn, pressed && { opacity: 0.65 }, fileUploadStyles.button]}
            >
              <Plus size={22} strokeWidth={1.9} color={FILE_UPLOAD_COLOR} />
            </Pressable>
            {busy ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Dừng tạo video"
                onPress={stopVideoCreate}
                style={({ pressed }) => [styles.promptStopBtn, pressed && { opacity: 0.8 }]}
              >
                <Square size={14} strokeWidth={2} color={colors.white} fill={colors.white} />
              </Pressable>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Tạo video"
                disabled={!canCreate}
                onPress={() => {
                  const token = ++videoRunTokenRef.current;
                  const submitted = prompt.trim();
                  setCreatingPrompt(submitted);
                  setPrompt('');
                  void run(async () => {
                    closePopovers();
                    const referenceImages = await Promise.all((media.referenceImages ?? []).map(dataUrl));
                    const referenceVideos = await Promise.all((media.referenceVideos ?? []).map(dataUrl));
                    const source = extensionSource;
                    const sourceJobIds = source ? [...(source.sourceJobIds ?? []), source.jobId] : undefined;
                    if (sourceJobIds && sourceJobIds.length >= 8) throw new Error('Chỉ hỗ trợ ghép tối đa 8 đoạn video.');
                    if (source && duration > 10 && referenceVideos.length > 0) throw new Error('Video trên 10 giây chỉ hỗ trợ video gốc làm tham chiếu.');
                    if (source) {
                      const sourceVideo = await apiRequest<Blob>(`${base}/${encodeURIComponent(source.jobId)}/content`, { responseType: 'blob' });
                      if (sourceVideo.size > 15 * 1024 * 1024) throw new Error('Video gốc vượt giới hạn 15 MB để làm video tham chiếu.');
                      referenceVideos.unshift(`data:video/mp4;base64,${await blobToBase64(sourceVideo)}`);
                      if (referenceVideos.length > 3) throw new Error('Chỉ hỗ trợ tối đa 3 video tham chiếu, gồm cả video gốc.');
                    }
                    const { data } = await apiRequest<{ data: Job }>(base, {
                      method: 'POST',
                      body: {
                        referenceImages,
                        referenceVideos,
                        prompt: submitted,
                        duration,
                        aspectRatio: ratio,
                        resolution,
                      },
                    });
                    if (videoRunTokenRef.current !== token) return;
                    const job: Job = { jobId: data.jobId, status: data.status, title: submitted, resolution, aspectRatio: ratio, ...(sourceJobIds ? { sourceJobIds } : {}) };
                    videoRecords(storageKey, [job, ...videoRecords(storageKey)]);
                    setJobs((prev) => [job, ...prev]);
                    setSessionJobIds((prev) => [...prev, job.jobId]);
                    setExtensionSource(null);
                    setCreatingPrompt(null);
                  }).finally(() => {
                    if (videoRunTokenRef.current === token) setCreatingPrompt(null);
                  });
                }}
                style={[
                  styles.promptSendBtn,
                  canCreate ? styles.promptSendReady : styles.promptSendIdle,
                ]}
              >
                <SendPaperPlaneIcon size={17} color={colors.white} />
              </Pressable>
            )}
          </View>
        </View>
      </View>

      {/* Plus (+) Media Picker Bottom Sheet */}
      <Modal
        visible={plusSheetOpen}
        transparent
        statusBarTranslucent
        animationType="slide"
        onRequestClose={() => setPlusSheetOpen(false)}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setPlusSheetOpen(false)}>
          <Pressable
            style={[styles.sheetCard, { paddingBottom: Math.max(insets.bottom, 20) + 12 }]}
            onPress={() => {}}
          >
            <View style={styles.sheetHandle} />
            <Pressable
              onPress={() => {
                setPlusSheetOpen(false);
                setTimeout(() => { void run(() => pickMedia('referenceImages')); }, 150);
              }}
              style={({ pressed }) => [[styles.sheetRow, pressed && styles.sheetRowPressed], fileUploadStyles.button]}
            >
              <ImagePlus size={20} strokeWidth={1.75} color={FILE_UPLOAD_COLOR} />
              <View style={styles.sheetRowCopy}>
                <Text style={[styles.sheetRowTitle, fileUploadStyles.text]}>Chọn nhiều ảnh tham chiếu</Text>
                <Text style={[styles.sheetRowSub, fileUploadStyles.text]}>
                  Tối đa 6 ảnh · Đã chọn {(media.referenceImages ?? []).length}/6
                </Text>
              </View>
            </Pressable>
            <Pressable
              onPress={() => {
                setPlusSheetOpen(false);
                setTimeout(() => { void run(() => pickMedia('referenceVideos')); }, 150);
              }}
              style={({ pressed }) => [[styles.sheetRow, pressed && styles.sheetRowPressed], fileUploadStyles.button]}
            >
              <Film size={20} strokeWidth={1.75} color={FILE_UPLOAD_COLOR} />
              <View style={styles.sheetRowCopy}>
                <Text style={[styles.sheetRowTitle, fileUploadStyles.text]}>Chọn nhiều video tham chiếu</Text>
                <Text style={[styles.sheetRowSub, fileUploadStyles.text]}>
                  Tối đa 3 video · Đã chọn {(media.referenceVideos ?? []).length}/3
                </Text>
              </View>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Video Jobs History & Merge Bottom Sheet */}
      <Modal
        visible={jobsSheetOpen}
        transparent
        statusBarTranslucent
        animationType="slide"
        onRequestClose={() => setJobsSheetOpen(false)}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setJobsSheetOpen(false)}>
          <Pressable
            style={[styles.sheetCard, { maxHeight: '78%', paddingBottom: Math.max(insets.bottom, 20) + 12 }]}
            onPress={() => {}}
          >
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Video đã tạo ({jobs.length})</Text>
            <ScrollView showsVerticalScrollIndicator={false} style={{ marginTop: 8 }}>
              {jobs.map((job, idx) => {
                const meta = getStatusMeta(job.status);
                return (
                  <View key={job.jobId} style={[styles.jobRow, idx > 0 && styles.jobRowDivider]}>
                    <Text numberOfLines={2} style={styles.jobTitle}>{job.title}</Text>
                    <View style={styles.jobStatusRow}>
                      <Text style={[styles.jobStatus, { color: meta.color, flex: 1 }]}>
                        {job.error || meta.label}
                      </Text>
                      {job.status === 'completed' ? (
                        <Pressable
                          disabled={busy}
                          onPress={() =>
                            void run(() => downloadVideoJob(job.jobId, base))
                          }
                          style={styles.jobActionBtn}
                        >
                          <Download size={14} strokeWidth={1.8} color={colors.ink} />
                          <Text style={styles.jobActionText}>Tải video</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  </View>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.white,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 6,
  },
  circleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F3F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  titlePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F3F5F9',
    borderRadius: 99,
    paddingHorizontal: 14,
    height: 36,
  },
  titlePillText: {
    color: colors.ink,
    fontSize: 14.5,
    fontWeight: '600',
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarText: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '600',
  },
  jobsPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#F3F4F6',
    borderRadius: 99,
    paddingHorizontal: 11,
    height: 34,
  },
  jobsPillText: {
    color: colors.ink,
    fontSize: 12.5,
    fontWeight: '500',
  },
  heroStage: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingVertical: 16,
  },
  emptyHero: {
    alignItems: 'center',
    gap: 10,
  },
  collage: {
    width: 224,
    height: 126,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  collageCard: {
    position: 'absolute',
    width: 82,
    height: 104,
    borderRadius: 14,
    borderWidth: 2.5,
    borderColor: colors.white,
    backgroundColor: '#E2E8F0',
  },
  collageLeft: {
    left: 14,
    top: 14,
    transform: [{ rotate: '-10deg' }],
  },
  collageRight: {
    right: 14,
    top: 14,
    transform: [{ rotate: '10deg' }],
  },
  collageCenter: {
    width: 90,
    height: 112,
    top: 4,
    zIndex: 2,
  },
  heroHeading: {
    color: colors.ink,
    fontSize: 19,
    fontWeight: '700',
    textAlign: 'center',
  },
  heroSub: {
    color: '#64748B',
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center',
    maxWidth: 280,
  },
  dock: {
    marginHorizontal: 12,
    backgroundColor: colors.white,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#E5ECF6',
    padding: 12,
    gap: 10,
  },
  styleRow: {
    gap: 8,
    paddingVertical: 2,
  },
  styleCard: {
    width: 76,
    height: 76,
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'transparent',
    backgroundColor: '#E2E8F0',
  },
  styleCardActive: {
    borderColor: colors.primary,
  },
  styleImg: {
    width: '100%',
    height: '100%',
  },
  styleOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 4,
    paddingVertical: 4,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
  },
  styleLabel: {
    color: colors.white,
    fontSize: 11,
    fontWeight: '500',
    textAlign: 'center',
  },
  optionPillsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  optionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F3F5F9',
    borderRadius: 99,
    paddingHorizontal: 12,
    paddingVertical: 7,
    gap: 3,
  },
  optionPillActive: {
    backgroundColor: '#E5E7EB',
  },
  optionPillMuted: {
    color: '#64748B',
    fontSize: 12.5,
    fontWeight: '400',
  },
  optionPillValue: {
    color: colors.ink,
    fontSize: 12.5,
    fontWeight: '600',
  },
  popover: {
    position: 'absolute',
    bottom: 158,
    backgroundColor: colors.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5ECF6',
    paddingVertical: 6,
    paddingHorizontal: 6,
    zIndex: 20,
  },
  popoverRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
  },
  popoverRowPressed: {
    backgroundColor: '#F3F4F6',
  },
  ratioItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  ratioBoxIcon: {
    borderRadius: 3,
    borderWidth: 1.5,
    borderColor: '#475569',
  },
  ratioBoxWide: {
    width: 16,
    height: 11,
  },
  ratioBoxTall: {
    width: 11,
    height: 16,
  },
  popoverText: {
    color: colors.ink,
    fontSize: 14.5,
    fontWeight: '400',
  },
  popoverTextActive: {
    color: colors.primary,
    fontWeight: '500',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: '#FEF2F2',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  errorBannerText: {
    flex: 1,
    color: '#DC2626',
    fontSize: 12.5,
  },
  attachedRow: {
    gap: 6,
  },
  attachedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F3F5F9',
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 5,
    maxWidth: 190,
  },
  attachedChipText: {
    color: colors.ink,
    fontSize: 12,
    fontWeight: '400',
    flexShrink: 1,
  },
  promptBox: {
    backgroundColor: '#F3F4F6',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 10,
    gap: 10,
  },
  promptInput: {
    minHeight: 36,
    maxHeight: 104,
    fontSize: 15.5,
    lineHeight: 22,
    color: colors.ink,
    fontWeight: '400',
    padding: 0,
  },
  promptFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  promptIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  promptSendBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  promptSendReady: {
    backgroundColor: colors.primary,
  },
  promptSendIdle: {
    backgroundColor: '#93C5FD',
  },
  promptStopBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  turnStage: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 20,
    flexGrow: 1,
  },
  turnFeed: {
    gap: 20,
  },
  turnBlock: {
    gap: 14,
  },
  userBubble: {
    alignSelf: 'flex-end',
    maxWidth: '82%',
    backgroundColor: '#F3F4F6',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  userBubbleText: {
    color: colors.ink,
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '400',
  },
  aiRow: {
    alignSelf: 'flex-start',
    gap: 10,
    maxWidth: '88%',
  },
  aiBrandText: {
    color: '#475569',
    fontSize: 13.5,
    fontWeight: '500',
  },
  genSquare: {
    width: 224,
    height: 224,
    borderRadius: 18,
    overflow: 'hidden',
  },
  inlineVideoRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 20,
  },
  inlineVideoFrame: { width: 248, height: 224, position: 'relative' },
  inlineVideoBox: {
    width: 248,
    height: 224,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: '#0F172A',
  },
  inlineVideoCenter: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineVideoWebView: {
    flex: 1,
    backgroundColor: '#000',
  },
  inlineVideoDownloadBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: '#E5ECF6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineVideoExtendBtn: {
    position: 'absolute', right: -25, top: 93, width: 38, height: 38,
    borderRadius: 19, backgroundColor: colors.white, borderWidth: 1,
    borderColor: '#E5ECF6', alignItems: 'center', justifyContent: 'center',
    zIndex: 2, elevation: 3,
  },
  extensionBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 7,
    borderRadius: 10, backgroundColor: '#F3F5F9', marginBottom: 8,
  },
  extensionLabel: { flex: 1, color: colors.ink, fontSize: 13, fontWeight: '500' },
  completedVideoCard: {
    width: 224,
    borderRadius: 18,
    backgroundColor: '#F6F8FC',
    borderWidth: 1,
    borderColor: '#E5ECF6',
    padding: 18,
    alignItems: 'center',
    gap: 10,
  },
  completedVideoLabel: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: '500',
  },
  completedDownloadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: '#E5ECF6',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  completedDownloadText: {
    color: colors.ink,
    fontSize: 13.5,
    fontWeight: '500',
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.35)',
    justifyContent: 'flex-end',
  },
  sheetCard: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 18,
    paddingTop: 10,
  },
  sheetHandle: {
    width: 38,
    height: 4,
    borderRadius: 99,
    backgroundColor: '#CBD5E1',
    alignSelf: 'center',
    marginBottom: 14,
  },
  sheetTitle: {
    color: colors.ink,
    fontSize: 16,
    fontWeight: '600',
  },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 8,
    paddingVertical: 12,
    borderRadius: 14,
  },
  sheetRowPressed: {
    backgroundColor: '#F3F4F6',
  },
  sheetRowCopy: {
    flex: 1,
    gap: 2,
  },
  sheetRowTitle: {
    color: colors.ink,
    fontSize: 15,
    fontWeight: '400',
  },
  sheetRowSub: {
    color: '#64748B',
    fontSize: 12.5,
    fontWeight: '400',
  },
  jobRow: {
    paddingVertical: 12,
    gap: 6,
  },
  jobRowDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#EEF2F7',
  },
  jobTitle: {
    color: colors.ink,
    fontSize: 14.5,
    fontWeight: '500',
    lineHeight: 20,
  },
  jobStatus: {
    fontSize: 12.5,
    fontWeight: '400',
  },
  jobStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  jobActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
  jobActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 99,
    backgroundColor: '#F3F4F6',
  },
  jobActionBtnActive: {
    backgroundColor: '#E5E7EB',
  },
  jobActionText: {
    color: colors.ink,
    fontSize: 12.5,
    fontWeight: '400',
  },
  mergeBtn: {
    marginTop: 12,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  mergeBtnText: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '500',
  },
  disabled: {
    opacity: 0.45,
  },
});
