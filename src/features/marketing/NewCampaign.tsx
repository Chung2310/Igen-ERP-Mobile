import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Text, TextInput, View } from 'react-native';
import { FullScreenFormModal } from '@/components/FullScreenFormModal';
import { generateUuidV4 } from '@/features/assistant/assistantApi';
import { DateTimeField } from '@/features/quotation/DateTimeField';
import { applyWeek, buildPlan, campaigns, schedule, vnDate, type CampaignPlan } from './campaignApi';
import { Button, LoadState, message, s, useOperation, useRemote, WebLink } from './ui';

export function NewCampaign({ close, created, integrations }: {
  close: () => void; created: (id: string) => void; integrations: boolean;
}) {
  const accounts = useRemote(campaigns.accounts);
  const [selected, setSelected] = useState<string[]>([]);
  const [brief, setBrief] = useState('');
  const tomorrow = vnDate(new Date(Date.now() + 86400000));
  const [start, setStart] = useState(tomorrow);
  const [end, setEnd] = useState(tomorrow);
  const [times, setTimes] = useState(['09:00']);
  const [progress, setProgress] = useState('');
  const [preview, setPreview] = useState<CampaignPlan>();
  const [week, setWeek] = useState(0);
  const [job, setJob] = useState('');
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const attempts = useRef(new Map<string, string>());
  const { run, busy } = useOperation();
  const connected = accounts.data?.filter(a => a._id && a.isConnected && ['Facebook', 'Zalo'].includes(a.platform));

  useEffect(() => {
    if (!job) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let checks = 0;
    async function check() {
      try {
        const result = await campaigns.status(job, controller.signal);
        if (controller.signal.aborted) return;
        if (result.state === 'completed') return created(result.campaign._id);
        if (result.state === 'failed') {
          attempts.current.clear();
          setJob('');
          Alert.alert('Không tạo được chiến dịch', result.message);
          return;
        }
        if (++checks >= 120) return setError('AI vẫn đang lập kế hoạch. Bạn có thể kiểm tra lại sau.');
        setProgress(result.message || 'AI đang lập kế hoạch…');
        timer = setTimeout(check, 2500);
      } catch (e) {
        if (!controller.signal.aborted) setError(message(e));
      }
    }
    void check();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [created, job, retry]);

  function submit() {
    try {
      const plan = buildPlan({ brief, start, end, times, accounts: connected?.filter(a => selected.includes(a._id)) ?? [] });
      setPreview(plan);
      setWeek(0);
    } catch (e) { Alert.alert('Kiểm tra chiến dịch', message(e)); }
  }

  function estimate(plan: CampaignPlan) {
    void run(async signal => {
      const result = await campaigns.estimate(plan, signal);
      if (signal.aborted) return;
      const units = result.usesCredits ? result.estimatedCredits + ' credit' : result.estimatedCalls + ' lượt AI';
      Alert.alert('Tạo kế hoạch bằng AI?', result.totalSlots + ' bài · Dự kiến dùng ' + units +
        '. Bạn cần kích hoạt chiến dịch và duyệt bài trước khi đăng.', [
        { text: 'Quay lại', style: 'cancel' },
        { text: 'Tạo kế hoạch', onPress: () => run(async startSignal => {
          const body = JSON.stringify(plan);
          const key = attempts.current.get(body) ?? generateUuidV4();
          attempts.current.set(body, key);
          await campaigns.start(plan, key, startSignal);
          if (!startSignal.aborted) setJob(key);
        }) },
      ]);
    });
  }

  const weeks = preview ? Math.ceil(preview.aiMediaTypes.length / (7 * preview.postsPerDay)) : 0;
  return <FullScreenFormModal visible pageKey={job ? 'job' : preview ? 'week' + week : 'form'} title="Tạo chiến dịch" onClose={() => !busy && close()}>
    <View style={s.body}>
      {job ? <View style={s.card}>
        {!error && <ActivityIndicator />}
        <Text style={s.title}>{error || progress || 'Đang lập kế hoạch…'}</Text>
        <Text style={s.muted}>Mã tra cứu {job.slice(0, 8)} · Đóng màn hình vẫn giữ yêu cầu trên ERP.</Text>
        {!!error && <Button label="Kiểm tra lại" onPress={() => { setError(''); setRetry(n => n + 1); }} />}
      </View> : preview ? <>
        <Text style={s.heading}>Lịch và nội dung AI</Text>
        <Text style={s.text}>{preview.sourceBrief}</Text>
        <Text style={s.muted}>{preview.aiMediaTypes.length} bài · Đăng luân phiên theo kênh · Duyệt thủ công</Text>
        <View style={s.row}>
          <Button label="‹ Trước" disabled={busy || !week} onPress={() => setWeek(week - 1)} />
          <Text style={s.title}>Tuần {week + 1}/{weeks}</Text>
          <Button label="Sau ›" disabled={busy || week + 1 >= weeks} onPress={() => setWeek(week + 1)} />
        </View>
        {schedule(preview).filter(p => Math.floor(p.day / 7) === week).map(p =>
          <View key={p.index} style={s.card}>
            <Text style={s.title}>{p.date.split('-').reverse().join('/')} · {p.time} · {p.platform}</Text>
            <View style={s.row}>
              {(['image','video'] as const).map(media => <Button key={media}
                primary={p.media === media} disabled={busy || (media === 'video' && p.platform === 'Zalo')}
                label={media === 'image' ? 'Ảnh AI' : 'Video AI'}
                onPress={() => setPreview({ ...preview, aiMediaTypes: preview.aiMediaTypes.map((value, i) => i === p.index ? media : value) })} />)}
            </View>
          </View>)}
        {weeks > 1 && <Button disabled={busy} label="Áp dụng loại nội dung cho các tuần khác"
          onPress={() => Alert.alert('Áp dụng cho các tuần khác?', 'Thay lựa chọn ảnh và video ở cùng ngày, giờ. Bài Zalo OA luôn dùng ảnh.', [
            { text: 'Bỏ qua' }, { text: 'Áp dụng', onPress: () => setPreview(applyWeek(preview, week)) },
          ])} />}
        <Button primary disabled={busy} label={busy ? 'Đang xử lý…' : 'Xem chi phí AI và xác nhận'} onPress={() => estimate(preview)} />
        <Button disabled={busy} label="Sửa lịch và kênh đăng" onPress={() => setPreview(undefined)} />
      </> : <>
        <Text style={s.title}>Bạn muốn quảng bá điều gì?</Text>
        <TextInput style={s.input} multiline value={brief} maxLength={30000} editable={!busy}
          placeholder="Sản phẩm, khách hàng, ưu đãi và mục tiêu…" onChangeText={setBrief} />
        <Text style={s.title}>Kênh đăng</Text>
        {!connected ? <LoadState {...accounts} /> : connected.length ? connected.map(a =>
          <Button key={a._id} disabled={busy} primary={selected.includes(a._id)}
            label={(selected.includes(a._id) ? '✓ ' : '') + a.platform + ' · ' + (a.displayName || a.username || a._id) + (a.isMock ? ' (thử nghiệm)' : '')}
            onPress={() => setSelected(ids => ids.includes(a._id) ? ids.filter(id => id !== a._id) : [...ids, a._id])} />
        ) : <Text style={s.muted}>Chưa có trang Facebook hoặc Zalo OA đã kết nối.</Text>}
        {integrations && <WebLink sub="ket-noi-mang-xa-hoi" label="Kết nối tài khoản trên web" />}
        <DateTimeField mode="date" label="Bắt đầu" value={start} disabled={busy} onChange={date => { setStart(date); if (end < date) setEnd(date); }} />
        <DateTimeField mode="date" label="Kết thúc" value={end} disabled={busy} onChange={setEnd} />
        <Text style={s.title}>Giờ đăng mỗi ngày (GMT+7)</Text>
        {times.map((time, index) => <View key={index} style={s.row}>
          <View style={s.fill}><DateTimeField mode="time" value={time} disabled={busy}
            onChange={next => setTimes(list => list.map((t, i) => i === index ? next : t))} /></View>
          {times.length > 1 && <Button label="Bỏ" disabled={busy} onPress={() => setTimes(times.filter((_, i) => i !== index))} />}
        </View>)}
        {times.length < 5 && <Button disabled={busy} label="+ Thêm giờ đăng" onPress={() => setTimes([...times, ['09:00','12:00','15:00','18:00','20:00'].find(t => !times.includes(t))!])} />}
        <Text style={s.muted}>Duyệt thủ công · Chọn giờ đầu tiên cách hiện tại ít nhất 15 phút.</Text>
        <Button primary disabled={busy || !selected.length} label="Chọn ảnh và video cho từng bài" onPress={submit} />
        <WebLink sub="tao-chien-dich" label="Bài đăng nhanh, TikTok và video trên web" />
      </>}
    </View>
  </FullScreenFormModal>;
}
