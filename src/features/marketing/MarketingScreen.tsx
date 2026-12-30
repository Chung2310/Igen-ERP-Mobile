import { useCallback, useEffect, useState } from 'react';
import { Alert, AppState, FlatList, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { ChevronRight, CalendarDays, Megaphone } from 'lucide-react-native';
import { FullScreenFormModal } from '@/components/FullScreenFormModal';
import { useAuth } from '@/core/auth/AuthProvider';
import { StudioPanel } from '@/features/assistant/sections/MemoryWorkflowSettingsPanels';
import { isTenantModuleEnabled } from '@/features/modules/moduleCatalog';
import { colors } from '@/theme/colors';
import { campaigns, monthRange, vnDate, type Action, type Campaign, type Slot, type PostAction } from './campaignApi';
import { NewCampaign } from './NewCampaign';
import { Button, LoadState, openLink, s, useOperation, useRemote, WebLink } from './ui';

const labels: Record<string, string> = {
  draft: 'Bản nháp', active: 'Đang chạy', paused: 'Tạm dừng', completed: 'Hoàn tất',
  planned: 'Đã lên lịch', queued: 'Đang xếp hàng', generating: 'Đang chuẩn bị', researching: 'Đang nghiên cứu',
  pending_approval: 'Chờ duyệt', ready_to_publish: 'Sẵn sàng đăng', published: 'Đã đăng', publishing: 'Đang đăng',
  failed: 'Thất bại', cancelled: 'Đã hủy', skipped: 'Bỏ qua', retrying: 'Đang thử lại', needs_attention: 'Cần xử lý',
};
const day = (date: string) => date?.slice(0, 10).split('-').reverse().join('/');
function scheduled(value: string) {
  return new Date(value).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });
}

function Summary({ campaign: c }: { campaign: Campaign }) {
  const counts = c.statistics;
  return <>
    <View style={s.row}>
      <Megaphone size={17} color={colors.primary} />
      <Text style={s.label}>{c.waitingForIgenCut ? 'Chờ iGenCut' : labels[c.status] ?? c.status}</Text>
      <Text style={s.muted}>{c.platforms.join(' · ')}</Text>
    </View>
    <Text style={s.title}>{c.title}</Text>
    <Text style={s.muted}>{day(c.startDate)} – {day(c.endDate)}</Text>
    <Text style={s.text}>Đã đăng {counts.publishedSlots}/{counts.totalSlots} bài
      {!!counts.failedSlots && <Text style={s.danger}> · {counts.failedSlots} lỗi</Text>}
    </Text>
  </>;
}

type Open = (id: string, slot?: string) => void;
function CampaignList({ open, create, version }: { open: Open; version: number; create?: () => void }) {
  const [page, setPage] = useState(1);
  const result = useRemote(useCallback(signal => campaigns.list(page, signal), [page, version]));
  const { data, reload } = result;
  return <FlatList contentContainerStyle={s.body} data={data?.campaigns ?? []} keyExtractor={item => item._id}
    onRefresh={reload} refreshing={false}
    ListHeaderComponent={<View style={{ gap: 12 }}>
      {create && <Button primary label="+ Tạo chiến dịch" onPress={create} />}
      <Text style={s.heading}>Chiến dịch{data ? ' (' + data.pagination.total + ')' : ''}</Text>
    </View>}
    ListEmptyComponent={data ? <Text style={s.muted}>Chưa có chiến dịch trên trang này.</Text> : <LoadState {...result} />}
    renderItem={({ item }) => <Pressable accessibilityRole="button" onPress={() => open(item._id)} style={s.card}>
      <Summary campaign={item} />
    </Pressable>}
    ListFooterComponent={<View style={s.row}>
      {page > 1 && <Button label="Trang trước" onPress={() => setPage(page - 1)} />}
      {data && data.pagination.totalPages > 1 && <Text style={s.muted}>{page} / {data.pagination.totalPages}</Text>}
      {data && page < data.pagination.totalPages && <Button label="Trang sau" onPress={() => setPage(page + 1)} />}
    </View>} />;
}

function Calendar({ open, version }: { open: Open; version: number }) {
  const [month, setMonth] = useState(vnDate().slice(0, 7));
  const result = useRemote(useCallback(signal => campaigns.calendar(month, signal), [month, version]));
  const move = (n: number) => setMonth(monthRange(month, n).startDate.slice(0, 7));
  return <FlatList contentContainerStyle={s.body} keyExtractor={item => item._id} onRefresh={result.reload} refreshing={false}
    data={result.data?.slots.slice().sort((a, b) => Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt)) ?? []}
    ListHeaderComponent={<View style={[s.row, { justifyContent: 'space-between' }]}>
      <Button label="‹ Trước" onPress={() => move(-1)} />
      <Text style={s.title}>{month.split('-').reverse().join('/')}</Text>
      <Button label="Sau ›" onPress={() => move(1)} />
    </View>}
    ListEmptyComponent={result.data ? <Text style={s.muted}>Tháng này chưa có lịch đăng.</Text> : <LoadState {...result} />}
    renderItem={({ item }) => <Pressable accessibilityRole="button" onPress={() => open(item.campaignId, item._id)} style={s.card}>
      <View style={s.row}><CalendarDays size={16} color={colors.primary} /><Text style={s.label}>{scheduled(item.scheduledAt)}</Text></View>
      <Text style={s.title}>{item.campaignTitle}</Text>
      <Text numberOfLines={3} style={s.text}>{item.topicBrief}</Text>
      <Text style={s.muted}>{item.platform} · {labels[item.status] ?? item.status}</Text>
    </Pressable>} />;
}

const actions = { activate: 'Kích hoạt', pause: 'Tạm dừng', resume: 'Tiếp tục', cancel: 'Hủy chiến dịch',
  approve: 'Duyệt bài', reject: 'Từ chối', content: 'Lưu nội dung', retry: 'Thử lại' };

function Detail({ id, focus, manage, changed }: {
  id: string; focus?: string; manage: boolean; changed: () => void;
}) {
  const result = useRemote(useCallback(signal => campaigns.detail(id, signal), [id]));
  const [expanded, setExpanded] = useState(focus);
  const [edit, setEdit] = useState<'content' | 'reject'>();
  const [text, setText] = useState('');
  const { busy, run } = useOperation();
  const [filter, setFilter] = useState(false);
  const { data, reload } = result;
  if (!data) return <LoadState {...result} />;
  const { campaign: c, slots } = data;
  const pending = slots.filter(slot => slot.status === 'pending_approval');
  const list = filter ? pending : slots;
  const ordered = focus ? [...list.filter(slot => slot._id === focus), ...list.filter(slot => slot._id !== focus)] : list;

  function confirm(action: Action | PostAction, slot?: Slot) {
    const warning = action === 'cancel' ? 'Các bài chưa đăng sẽ bị hủy.' :
      action === 'activate' || action === 'resume' ? 'ERP sẽ xử lý các bài theo lịch và có thể sử dụng lượt AI.' :
      action === 'approve' ? 'Bài có thể được đăng theo lịch đã đặt.' : action === 'retry' ? 'Thao tác này có thể sử dụng lượt AI.' : '';
    Alert.alert(actions[action] + '?', [slot?.topicBrief || c.title, warning].filter(Boolean).join('\n'), [
      { text: 'Quay lại', style: 'cancel' },
      { text: actions[action], style: action === 'cancel' ? 'destructive' : 'default', onPress: () => run(async signal => {
        if (slot) await campaigns.post(id, slot._id, action as PostAction, signal, text);
        else await campaigns.change(id, action as Action, signal);
        if (!signal.aborted) {
          setEdit(undefined);
          changed();
          reload();
        }
      }) },
    ]);
  }

  function renderSlot(slot: Slot) {
    const content = slot.content;
    const copy = content ?? slot.draftContent;
    const links = [...new Set([content?.imageUrl, content?.videoUrl, ...(content?.mediaUrls ?? [])].filter(Boolean))];
    const canReview = manage && c.status === 'active' && slot.status === 'pending_approval';
    return <View style={s.card}>
      <Pressable accessibilityRole="button" disabled={busy || !!edit} onPress={() => setExpanded(slot._id === expanded ? undefined : slot._id)}>
        <View style={s.row}>
          <Text style={[s.label, s.fill]}>{scheduled(slot.scheduledAt)} · {slot.platform}</Text>
          <ChevronRight size={18} color={colors.primary} style={{ transform: [{ rotate: expanded === slot._id ? '90deg' : '0deg' }] }} />
        </View>
        <Text style={s.title}>{copy?.title || slot.topicBrief}</Text>
        <Text style={s.muted}>{labels[slot.status] ?? slot.status}</Text>
      </Pressable>
      {expanded === slot._id && <>
        {!!slot.errorMessage && <Text style={s.danger}>{slot.errorMessage}</Text>}
        {!!copy?.bodyText && <Text selectable style={s.text}>{copy.bodyText}</Text>}
        {links.map((url, i) => <Button key={url} label={'Xem tệp đính kèm ' + (i + 1)} onPress={() => openLink(url)} />)}
        {!!slot.publishedPostUrl && <Button label="Xem bài đã đăng" onPress={() => openLink(slot.publishedPostUrl)} />}
        {canReview && (edit ? <>
          <TextInput multiline maxLength={10000} style={s.input} value={text} onChangeText={setText} editable={!busy}
            placeholder={edit === 'reject' ? 'Lý do từ chối' : 'Nội dung bài đăng'} />
          <View style={s.row}>
            <Button primary disabled={busy || !text.trim()} label={actions[edit]} onPress={() => confirm(edit, slot)} />
            <Button disabled={busy} label="Bỏ qua" onPress={() => setEdit(undefined)} />
          </View>
        </> : <View style={s.row}>
          {slot.platform === 'TikTok' ? <WebLink sub="tao-chien-dich" label="Duyệt TikTok trên web" />
            : <Button primary disabled={busy || !content} label="Duyệt bài" onPress={() => confirm('approve', slot)} />}
          {!!content && <Button disabled={busy} label="Sửa bài" onPress={() => { setText(content.bodyText ?? ''); setEdit('content'); }} />}
          <Button danger disabled={busy} label="Từ chối" onPress={() => { setText(''); setEdit('reject'); }} />
        </View>)}
        {manage && c.status === 'active' && ['failed', 'needs_attention'].includes(slot.status) &&
          <Button disabled={busy} label="Thử lại" onPress={() => confirm('retry', slot)} />}
      </>}
    </View>;
  }

  return <FlatList contentContainerStyle={s.body} keyboardShouldPersistTaps="handled"
    data={ordered} keyExtractor={item => item._id} renderItem={({ item }) => renderSlot(item)}
    ListHeaderComponent={<View style={{ gap: 14 }}>
      <View style={s.card}>
        <Summary campaign={c} />
        <Text style={s.text} numberOfLines={6}>{c.sourceBrief}</Text>
        {manage && <View style={s.row}>
          {(['activate', 'pause', 'resume', 'cancel'] as const).filter(action =>
            ({ activate: ['draft'], pause: ['active'], resume: ['paused'], cancel: ['draft','active','paused','failed'] })[action].includes(c.status)
          ).map(action => <Button key={action} label={actions[action]} disabled={busy || !!edit}
            danger={action === 'cancel'} primary={action !== 'cancel'} onPress={() => confirm(action)} />)}
        </View>}
      </View>
      <View style={s.row}>
        <Button primary={!filter} label={'Tất cả (' + slots.length + ')'} disabled={busy || !!edit} onPress={() => setFilter(false)} />
        <Button primary={filter} label={'Chờ duyệt (' + pending.length + ')'} disabled={busy || !!edit} onPress={() => setFilter(true)} />
        <Button label="Tải lại" disabled={busy || !!edit} onPress={reload} />
      </View>
    </View>}
    ListEmptyComponent={<Text style={s.muted}>Không có bài đăng.</Text>} />;
}

export function MarketingScreen() {
  const { user } = useAuth();
  const [tab, setTab] = useState('Chiến dịch');
  const [detail, setDetail] = useState<{ id: string; focus?: string }>();
  const [creating, setCreating] = useState(false);
  const [version, setVersion] = useState(0);
  const changed = useCallback(() => setVersion(n => n + 1), []);
  const open = useCallback<Open>((id, focus) => {
    setCreating(false);
    setDetail({ id, focus });
  }, []);
  const created = useCallback((id: string) => { changed(); open(id); }, [changed, open]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => { if (state === 'active') changed(); });
    return () => sub.remove();
  }, [changed]);
  if (!user) return null;
  const admin = ['admin','superadmin'].includes(user.role) || !!user.permissions?.includes('*');
  const manage = admin || !!user.permissions?.includes('marketing:manage');
  const integrations = admin || !!user.permissions?.some(p => ['social-integration:read','social-integration:manage'].includes(p));
  const automatic = isTenantModuleEnabled(user, 'marketing');
  return <View style={s.fill}>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={s.tabs}>
      {['Chiến dịch','AI Studio','Lịch đăng','Tiện ích'].map(name =>
        <Button key={name} primary={tab === name} label={name} onPress={() => setTab(name)} />)}
    </ScrollView>
    {tab === 'Chiến dịch' ? <CampaignList version={version} open={open} create={manage ? () => setCreating(true) : undefined} />
      : tab === 'Lịch đăng' ? <Calendar version={version} open={open} />
      : tab === 'AI Studio' ? <StudioPanel userInitial={user.displayName?.trim().charAt(0)} />
      : <ScrollView contentContainerStyle={s.body}>
        <Text style={s.heading}>Công cụ trên ERP web</Text>
        <View style={s.card}>
          <WebLink sub="tao-chien-dich" label="Chiến dịch và cấu hình từng bài" />
          <WebLink sub="ai-studio" label="AI Studio và iGenCut" />
          {automatic && <WebLink sub="cai-dat" label="Cài đặt tự động" />}
          {automatic && user.canUseAdvancedMarketing && <WebLink sub="nhat-ky" label="Nhật ký gửi" />}
          {integrations && <WebLink sub="ket-noi-mang-xa-hoi" label="Kết nối mạng xã hội" />}
        </View>
      </ScrollView>}
    {creating && manage && <NewCampaign close={() => { setCreating(false); changed(); }} created={created} integrations={integrations} />}
    {detail && <FullScreenFormModal visible title="Chi tiết chiến dịch" scrollable={false} onClose={() => setDetail(undefined)}>
      <Detail {...detail} manage={manage} changed={changed} />
    </FullScreenFormModal>}
  </View>;
}
