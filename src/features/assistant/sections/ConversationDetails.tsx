import { useEffect, useState } from 'react';
import { Alert, Button, Modal, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { apiRequest } from '@/core/network/apiClient';

type Detail = { kind: 'memory' } | { kind: 'feedback'; answerAt: string };

export function ConversationDetails({ id, branchId, detail, close }: {
  id: string; branchId?: string; detail: Detail; close: () => void;
}) {
  const [content, setContent] = useState('');
  const [version, setVersion] = useState<number>();
  const [rating, setRating] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const memory = detail.kind === 'memory';
  const path = `/chatbot/assistant/conversations/${encodeURIComponent(id)}/${memory ? 'memory' : 'feedback'}`;
  useEffect(() => {
    if (!memory) return;
    const controller = new AbortController();
    void apiRequest<{ data: { summary: string; version: number } }>(path, {
      headers: branchId ? { 'x-branch-id': branchId } : undefined, signal: controller.signal,
    }).then(({ data }) => { if (!controller.signal.aborted) { setVersion(data.version); setContent(data.summary); } })
      .catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [path, memory, branchId]);

  async function submit(clear = false) {
    setBusy(true);
    try {
      await apiRequest(path, {
        headers: branchId ? { 'x-branch-id': branchId } : undefined,
        method: clear ? 'DELETE' : memory ? 'PATCH' : 'POST',
        body: clear ? undefined : detail.kind === 'feedback'
          ? { answerAt: detail.answerAt, rating, comment: content.trim() }
          : { version, summary: content.trim() },
      });
      close();
    } catch (err) { setError(err instanceof Error ? err.message : 'Không lưu được thay đổi.'); }
    finally { setBusy(false); }
  }

  return <Modal visible animationType="slide" onRequestClose={close}><SafeAreaView style={{ flex: 1 }}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, gap: 16 }}>
      <Text style={{ fontSize: 20, fontWeight: '700' }}>{memory ? 'Bộ nhớ hội thoại' : 'Đánh giá câu trả lời'}</Text>
      {!memory && <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {[1, 2, 3, 4, 5].map(n => <Button key={n} title={String(n) + ' ★'} color={rating === n ? '#2060bc' : '#52606d'} onPress={() => setRating(n)} />)}
      </View>}
      <TextInput multiline maxLength={memory ? 2000 : 1000} accessibilityLabel={memory ? 'Tóm tắt hội thoại' : 'Lý do đánh giá'} placeholder={memory ? 'Tóm tắt hội thoại' : 'Lý do đánh giá'} value={content} onChangeText={setContent} style={{ borderWidth: 1, borderColor: '#aab5c2', padding: 12, minHeight: 100 }} />
      {!!error && <Text accessibilityRole="alert">{error}</Text>}
      <Button title={busy ? 'Đang lưu…' : 'Lưu'} disabled={busy || (memory ? version === undefined : !rating || !content.trim())} onPress={() => void submit()} />
      {memory && <Button title="Xóa bộ nhớ hội thoại" disabled={busy || version === undefined} onPress={() => Alert.alert('Xóa bộ nhớ hội thoại?', undefined, [{ text: 'Hủy' }, { text: 'Xóa', style: 'destructive', onPress: () => void submit(true) }])} />}
      <Button title="Đóng" disabled={busy} onPress={close} />
    </ScrollView></SafeAreaView></Modal>;
}
