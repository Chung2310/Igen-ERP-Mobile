import { useEffect, useState } from 'react';
import { Button, Platform, Text, TextInput, View } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as DocumentPicker from 'expo-document-picker';
import { withAppLockSuspended } from '@/core/auth/appLockSuspension';
import { useAuth } from '@/core/auth/AuthProvider';
import { apiRequest } from '@/core/network/apiClient';
import { saveAndShareExport } from '@/features/quotation/fileExport';

type Job = { jobId: string; title: string; status: string; error?: string };
const base = '/chatbot/assistant/studio/videos';
const pending = (job: Job) => job.status === 'pending' || job.status === 'processing';

function videoRecords(key: string, jobs?: Job[]): Job[] {
  const file = Platform.OS === 'web' ? null : new File(Paths.document, key + '.json');
  if (jobs) {
    if (file) { if (!file.exists) file.create(); file.writeSync(JSON.stringify(jobs)); }
    else localStorage.setItem(key, JSON.stringify(jobs));
    return jobs;
  }
  const raw = file ? (file.exists ? file.textSync() : null) : localStorage.getItem(key);
  return raw ? JSON.parse(raw) : [];
}

export function StudioVideoPanel() {
  const { user } = useAuth();
  const key = 'igen-video-' + encodeURIComponent(JSON.stringify([user?.companyCode, user?.id || user?._id]));
  return <VideoWorkspace key={key} storageKey={key} />;
}

function VideoWorkspace({ storageKey }: { storageKey: string }) {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [ready, setReady] = useState(false);
  const [order, setOrder] = useState<string[]>([]);
  const [prompt, setPrompt] = useState('');
  type MediaKind = 'referenceImages' | 'referenceVideos' | 'firstFrameImage';
  const [media, setMedia] = useState<Partial<Record<MediaKind, DocumentPicker.DocumentPickerAsset[]>>>({});
  const [duration, setDuration] = useState('6');
  const [ratio, setRatio] = useState('16:9');
  const [resolution, setResolution] = useState('720p');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    try { setJobs(videoRecords(storageKey)); setReady(true); }
    catch { setError('Không đọc được lịch sử video.'); }
  }, [storageKey]);
  useEffect(() => {
    if (ready) {
      try { videoRecords(storageKey, jobs); } catch { setError('Không lưu được lịch sử video trên thiết bị.'); }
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
          const { data } = await apiRequest<{ data: Job }>(base + '/' + encodeURIComponent(job.jobId), { signal: controller.signal });
          if (!controller.signal.aborted && data.status !== job.status) setJobs(prev => prev.map(item => item.jobId === job.jobId ? { ...item, status: data.status, error: data.error } : item));
        } catch (err) { if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Không tải được trạng thái video.'); }
      }
      if (!controller.signal.aborted) timer = setTimeout(() => void poll(), 5000);
    }
    timer = setTimeout(() => void poll(), 1500);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [jobs]);

  async function run(action: () => Promise<void>) {
    setBusy(true); setError('');
    try { await action(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Không xử lý được video.'); }
    finally { setBusy(false); }
  }
  async function pickMedia(kind: MediaKind) {
    const video = kind === 'referenceVideos';
    const picked = await withAppLockSuspended(() => DocumentPicker.getDocumentAsync({
      multiple: kind !== 'firstFrameImage', type: video ? ['video/mp4', 'video/webm', 'video/quicktime'] : ['image/png', 'image/jpeg', 'image/webp'],
      copyToCacheDirectory: true,
    }));
    if (picked.canceled) return;
    const limit = video ? 3 : kind === 'firstFrameImage' ? 1 : 6;
    if (picked.assets.length > limit) throw new Error('Số tệp tối đa: ' + limit);
    setMedia(prev => ({ ...prev, [kind]: picked.assets }));
  }

  async function dataUrl(asset: DocumentPicker.DocumentPickerAsset) {
    const mime = asset.mimeType || asset.file?.type;
    const video = mime?.startsWith('video/');
    if (!mime || !['image/png', 'image/jpeg', 'image/webp', 'video/mp4', 'video/quicktime', 'video/webm'].includes(mime))
      throw new Error('Định dạng tệp tham chiếu không được hỗ trợ.');
    const maxSize = (video ? 15 : 4) * 1024 ** 2;
    if ((asset.size ?? asset.file?.size ?? 0) > maxSize) throw new Error(asset.name + ' vượt giới hạn dung lượng.');
    if (asset.file) return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Không đọc được ' + asset.name));
      reader.readAsDataURL(asset.file!);
    });
    const file = new File(asset.uri);
    if (file.size > maxSize) throw new Error(asset.name + ' vượt giới hạn dung lượng.');
    return 'data:' + mime + ';base64,' + await file.base64();
  }

  function choices(values: string[], value: string, select: (v: string) => void) {
    return <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>{values.map(v =>
      <Button key={v} title={v} color={v === value ? '#205db0' : '#52606d'} onPress={() => select(v)} />)}</View>;
  }

  return <View style={{ gap: 10 }}>
    <TextInput accessibilityLabel="Mô tả video" multiline placeholder="Mô tả video muốn tạo" value={prompt} onChangeText={setPrompt} maxLength={10000} />
    <Button title="Tối ưu mô tả" disabled={busy || prompt.trim().length < 3} onPress={() => void run(async () => {
      const { data } = await apiRequest<{ data: { prompt: string } }>(base + '/optimize-prompt', { method: 'POST', body: { prompt } });
      setPrompt(data.prompt);
    })} />
    {choices(['16:9', '9:16'], ratio, setRatio)}
    {choices(['360p', '720p', '1080p', '4K'], resolution, setResolution)}
    {([['referenceImages', 'Ảnh tham chiếu'], ['referenceVideos', 'Video tham chiếu'], ['firstFrameImage', 'Ảnh khung đầu']] as const).map(([kind, label]) =>
      <View key={kind}><Button disabled={busy} title={label} onPress={() => void run(() => pickMedia(kind))} />
        {!!media[kind]?.length && <Text onPress={() => setMedia(prev => ({ ...prev, [kind]: [] }))}>{media[kind]?.map(file => file.name).join(', ')} ×</Text>}
      </View>)}
    <Text>Thời lượng (3–15 giây)</Text>
    <TextInput accessibilityLabel="Thời lượng video" keyboardType="number-pad" value={duration} onChangeText={setDuration} />
    <Button title="Tạo video" disabled={!ready || busy || prompt.trim().length < 3 || !/^([3-9]|1[0-5])$/.test(duration)} onPress={() => void run(async () => {
      const referenceImages = await Promise.all((media.referenceImages ?? []).map(dataUrl));
      const referenceVideos = await Promise.all((media.referenceVideos ?? []).map(dataUrl));
      const firstFrameImage = media.firstFrameImage?.[0] ? await dataUrl(media.firstFrameImage[0]) : undefined;
      const { data } = await apiRequest<{ data: Job }>(base, { method: 'POST', body: { referenceImages, referenceVideos, firstFrameImage, prompt: prompt.trim(), duration: Number(duration), aspectRatio: ratio, resolution } });
      const job = { jobId: data.jobId, status: data.status, title: prompt.trim() };
      videoRecords(storageKey, [job, ...videoRecords(storageKey)]);
      setJobs(prev => [job, ...prev]);
    })} />
    {jobs.map(job => <View key={job.jobId}>
      <Text>{job.title}</Text><Text>{job.error || ({ pending: 'Đang chờ', processing: 'Đang tạo', completed: 'Hoàn tất', failed: 'Thất bại', cancelled: 'Đã hủy', expired: 'Hết hạn' }[job.status] ?? job.status)}</Text>
      {job.status === 'completed' && <>
        <Button title="Tải video" disabled={busy} onPress={() => void run(async () => {
          const blob = await apiRequest<Blob>(base + '/' + encodeURIComponent(job.jobId) + '/content', { responseType: 'blob' });
          await saveAndShareExport(blob, job.jobId + '.mp4', 'video/mp4');
        })} />
        <Button disabled={order.length >= 8 && !order.includes(job.jobId)} title={order.includes(job.jobId) ? 'Bỏ chọn đoạn ' + (order.indexOf(job.jobId) + 1) : 'Chọn để ghép'} onPress={() => setOrder(prev => prev.includes(job.jobId) ? prev.filter(id => id !== job.jobId) : [...prev, job.jobId])} />
      </>}
    </View>)}
    {order.length >= 2 && <Button title={'Ghép ' + order.length + ' video theo thứ tự đã chọn'} disabled={busy} onPress={() => void run(async () => {
      const blob = await apiRequest<Blob>(base + '/merge', { method: 'POST', body: { jobIds: order, resolution, aspectRatio: ratio }, responseType: 'blob' });
      await saveAndShareExport(blob, 'video-ghep.mp4', 'video/mp4');
    })} />}
    {!!error && <Text accessibilityRole="alert">{error}</Text>}
  </View>;
}
