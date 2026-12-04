import { useEffect, useState } from 'react';
import { Alert, Button, Modal, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { apiRequest } from '@/core/network/apiClient';

type Slide = { layout?: string; title: string; keyMessage: string; bullets: string[]; speakerNotes: string };
type Deck = { title: string; subtitle: string; themeId: string; coverTextStyles?: object; coverObjects?: object[]; slides: Slide[] };
type Chart = { title: string; summary: string; insights: string[]; series: string[]; rows: { label: string; values: number[] }[] };

export function StudioAssetEditor({ id, kind, close, refresh }: {
  id: string; kind: 'slides' | 'charts'; close: () => void; refresh: () => Promise<void>;
}) {
  const [deck, setDeck] = useState<Deck>();
  const [chart, setChart] = useState<Chart>();
  const [request, setRequest] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const path = `/chatbot/assistant/studio/${kind}/${encodeURIComponent(id)}`;
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      if (kind === 'slides') setDeck((await apiRequest<{ data: Deck }>(path, { signal: controller.signal })).data);
      else setChart((await apiRequest<{ data: Chart }>(path, { signal: controller.signal })).data);
    }
    void load().catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [path, kind]);

  async function save(remove = false) {
    setBusy(true);
    setError('');
    try {
      if (remove) await apiRequest(path, { method: 'DELETE' });
      else if (deck) {
        const { title, subtitle, themeId, slides, coverTextStyles, coverObjects } = deck;
        await apiRequest(path, { method: 'PATCH', body: { title, subtitle, themeId, slides, coverTextStyles, coverObjects } });
      } else {
        const result = await apiRequest<{ data: Chart }>(path + '/edit', { method: 'POST', body: { request: request.trim() } });
        setChart(result.data);
        setRequest('');
      }
      await refresh();
      if (remove || deck) close();
    } catch (err) { setError(err instanceof Error ? err.message : 'Không cập nhật được tài liệu.'); }
    finally { setBusy(false); }
  }

  function field(label: string, value: string, change: (v: string) => void) {
    return <TextInput accessibilityLabel={label} placeholder={label} multiline value={value} editable={!busy} onChangeText={change}
      style={{ borderWidth: 1, borderColor: '#cad3dc', borderRadius: 8, padding: 10 }} />;
  }
  return <Modal visible animationType="slide" onRequestClose={close}><SafeAreaView style={{ flex: 1 }}>
    <ScrollView contentContainerStyle={{ padding: 20, gap: 12 }} keyboardShouldPersistTaps="handled">
      <Text style={{ fontSize: 20, fontWeight: '700' }}>{kind === 'slides' ? 'Chỉnh sửa bộ slide' : 'Chỉnh sửa biểu đồ'}</Text>
      {deck && <>
        {field('Tên bộ slide', deck.title, title => setDeck({ ...deck, title }))}
        {field('Phụ đề', deck.subtitle, subtitle => setDeck({ ...deck, subtitle }))}
        <Text>Chủ đề trình chiếu</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>{[['ocean', 'Đại dương'], ['meadow', 'Đồng cỏ'], ['sunrise', 'Bình minh'], ['berry', 'Quả mọng']].map(([id, label]) =>
          <Button key={id} disabled={busy} title={label} color={deck.themeId === id ? '#205db0' : '#52606d'} onPress={() => setDeck({ ...deck, themeId: id })} />)}</View>
        {deck.slides.map((slide, index) => {
          function update(patch: Partial<Slide>) {
            setDeck(prev => prev && ({ ...prev, slides: prev.slides.map((old, i) => i === index ? { ...old, ...patch } : old) }));
          }
          return <SafeAreaView edges={[]} key={index} style={{ gap: 6 }}>
            <Text>Trang {index + 1}</Text>
            {field('Tiêu đề', slide.title, title => update({ title }))}
            {field('Thông điệp', slide.keyMessage, keyMessage => update({ keyMessage }))}
            {field('Nội dung, mỗi ý một dòng', slide.bullets.join('\n'), value => update({ bullets: value.split('\n') }))}
            {field('Ghi chú thuyết trình', slide.speakerNotes, speakerNotes => update({ speakerNotes }))}
          </SafeAreaView>;
        })}
      </>}
      {chart && <>
        <Text>{chart.title}</Text><Text>{chart.summary}</Text>
        <Text>{chart.series.join(' · ')}</Text>
        {chart.rows.map((row, index) => <Text key={index}>{row.label}  {row.values.map(n => n.toLocaleString('vi-VN')).join(' · ')}</Text>)}
        {chart.insights?.map((line, i) => <Text key={i}>{line}</Text>)}
        {field('Yêu cầu chỉnh sửa biểu đồ', request, setRequest)}
        <Button disabled={busy} title="Xóa biểu đồ" onPress={() => Alert.alert('Xóa biểu đồ này?', undefined, [{ text: 'Hủy' }, { text: 'Xóa', style: 'destructive', onPress: () => void save(true) }])} />
      </>}
      {!!error && <Text accessibilityRole="alert">{error}</Text>}
      <Button disabled={busy || (!deck && (!chart || !request.trim()))} title={busy ? 'Đang xử lý…' : 'Lưu thay đổi'} onPress={() => void save()} />
      <Button disabled={busy} title="Đóng" onPress={close} />
    </ScrollView></SafeAreaView></Modal>;
}
