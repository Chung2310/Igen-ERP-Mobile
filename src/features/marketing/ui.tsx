import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { getErpWebUrl } from '@/core/network/erpWebLinks';
import { colors } from '@/theme/colors';

export const message = (e: unknown) => e instanceof Error ? e.message : 'Không thể tải dữ liệu. Vui lòng thử lại.';

export function useRemote<T>(load: (signal: AbortSignal) => Promise<T>) {
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<{ data?: T; error?: string }>({});
  const reload = useCallback(() => setVersion(n => n + 1), []);
  useEffect(() => {
    const controller = new AbortController();
    setResult({});
    void load(controller.signal).then(data => {
      if (!controller.signal.aborted) setResult({ data });
    }).catch(e => {
      if (!controller.signal.aborted) setResult({ error: message(e) });
    });
    return () => controller.abort();
  }, [load, version]);
  return { ...result, reload };
}

export function useOperation() {
  const active = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => () => active.current?.abort(), []);
  async function run(work: (signal: AbortSignal) => Promise<void>) {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    try {
      await work(controller.signal);
    } catch (e) {
      if (!controller.signal.aborted) Alert.alert('Chưa hoàn tất', message(e));
    } finally {
      active.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return { busy, run };
}

export function Button({ label, onPress, primary, disabled, danger }: {
  label: string; onPress: () => void; primary?: boolean; disabled?: boolean; danger?: boolean;
}) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}
    style={({ pressed }) => [s.button, primary && s.primary, (pressed || disabled) && { opacity: 0.55 }]}>
    <Text style={[s.label, primary && { color: 'white' }, danger && s.danger]}>{label}</Text>
  </Pressable>;
}

export function LoadState({ error, reload }: { error?: string; reload: () => void }) {
  return error ? <View style={s.card}><Text style={s.danger}>{error}</Text><Button label="Thử lại" onPress={reload} /></View>
    : <ActivityIndicator style={{ marginTop: 36 }} color={colors.primary} />;
}

export async function openLink(url?: string | null) {
  if (!url || !/^https?:\/\//i.test(url)) return Alert.alert('Liên kết không khả dụng');
  try { await Linking.openURL(url); } catch { Alert.alert('Không mở được liên kết'); }
}
export function WebLink({ sub, label }: { sub: string; label: string }) {
  return <Pressable accessibilityRole="link" style={s.link} onPress={() => openLink(getErpWebUrl('chien-dich-noi-dung?sub=' + sub))}>
    <Text style={s.label}>{label} ↗</Text>
  </Pressable>;
}

export const s = StyleSheet.create({
  fill: { flex: 1 },
  body: { padding: 16, gap: 14, paddingBottom: 56 },
  card: { gap: 10, backgroundColor: 'white', padding: 16, borderRadius: 16, borderWidth: 1, borderColor: '#E1E8F2' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  heading: { fontSize: 19, fontWeight: '700', color: colors.ink },
  title: { fontSize: 16, lineHeight: 22, fontWeight: '600', color: colors.ink },
  text: { fontSize: 15, lineHeight: 22, color: colors.ink },
  muted: { fontSize: 13, lineHeight: 19, color: '#53657D' },
  danger: { color: '#B42318' },
  button: { paddingHorizontal: 14, minHeight: 44, justifyContent: 'center', alignItems: 'center', borderRadius: 12, backgroundColor: '#EDF3FF' },
  primary: { backgroundColor: colors.primary },
  label: { color: colors.primary, fontSize: 14, fontWeight: '600' },
  link: { minHeight: 44, justifyContent: 'center' },
  input: { borderWidth: 1, borderColor: '#CFDAE9', borderRadius: 12, padding: 12, minHeight: 90, fontSize: 15, color: colors.ink, textAlignVertical: 'top' },
  tabs: { backgroundColor: 'white', paddingHorizontal: 12, paddingVertical: 8, gap: 8 },
});
