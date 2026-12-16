import { CenteredPageLoader } from '@/components/BrandLoader';
import { AnimatedFilterContent, CenteringChipBar } from '@/components/CenteringChipBar';
import { IgenEmptyState } from '@/components/EmptyStateIllustration';
import { FullScreenFormModal } from '@/components/FullScreenFormModal';
import {
  ModuleSectionSwitcher,
  useModuleSectionTransition,
  type ModuleSectionItem,
} from '@/components/ModuleSectionSwitcher';
import { PASTEL_BACKDROP_TOP_COLOR } from '@/components/PastelBackdrop';
import { PopupError } from '@/components/PopupError';
import { StatusBadge } from '@/components/StatusBadge';
import { HrEditIcon, HrTrashIcon } from '@/features/hr/components/HrActionIcons';
import { showAppAlert, showHrConfirm } from '@/features/hr/components/HrConfirmModal';
import { HrFab } from '@/features/hr/components/HrFab';
import { HrFormInputRow, HrFormSectionTitle, HrFormSelectRow } from '@/features/hr/components/HrFormFields';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Animated,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { Stack } from 'expo-router';
import { Plus, Search, UsersRound, Wallet, X } from 'lucide-react-native';
import { useAuth } from '@/core/auth/AuthProvider';
import type { FeatureScreenProps } from '@/features/modules/featureScreenRegistry';
import { colors } from '@/theme/colors';
import { StudentPartnerDataTransfer } from '@/features/StudentPartnerDataTransfer';
import {
  getStudentPartner,
  listStudentCommissionLevels,
  listStudentPartners,
  payStudentPartner,
  removeStudentCommissionLevel,
  removeStudentPartner,
  saveStudentCommissionLevel,
  saveStudentPartner,
  type StudentCommissionLevel,
  type StudentPartner,
  type StudentPartnerInput,
} from '@/features/studentPartnersApi';

type PartnerArea = 'partners' | 'levels';
type PartnerForm = StudentPartnerInput;

const emptyForm = (): PartnerForm => ({
  name: '',
  phone: '',
  email: '',
  bankName: '',
  bankAccountNo: '',
  bankAccountName: '',
  isActive: true,
  notes: '',
});

const has = (values: string[] | undefined, key: string) => Boolean(values?.includes('*') || values?.includes(key));

const money = (value = 0) => {
  const safe = Number.isFinite(Number(value)) ? Math.round(Number(value)) : 0;
  const sign = safe < 0 ? '-' : '';
  const digits = Math.abs(safe).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}${digits} VND`;
};

const formatVndInput = (raw: string | number) => {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
};

const paymentDate = (value: string) => value.split('-').reverse().join('/');
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());

function getInitials(name?: string) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'ĐT';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase();
}

function PartnerTabIcon({ id, size = 34 }: { id: PartnerArea; size?: number }) {
  const isPartners = id === 'partners';
  const gradId = `spTab_${id}`;
  return (
    <Svg width={size} height={size} viewBox="0 0 56 56" fill="none">
      <Defs>
        <LinearGradient id={gradId} x1="8" y1="6" x2="48" y2="52" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor={isPartners ? '#3B82F6' : '#10B981'} />
          <Stop offset="1" stopColor={isPartners ? '#1D4ED8' : '#059669'} />
        </LinearGradient>
      </Defs>
      <Rect x="4" y="4" width="48" height="48" rx="15" fill={`url(#${gradId})`} />
      <Path d="M12 12C20 8 34 8 44 12" stroke="#FFFFFF" strokeOpacity={0.28} strokeWidth={2} strokeLinecap="round" />
      {isPartners ? (
        <>
          <Circle cx="24" cy="22" r="5.5" fill="#FFFFFF" fillOpacity={0.95} />
          <Path d="M14.5 38.5C14.5 33.2 18.7 29.8 24 29.8C29.3 29.8 33.5 33.2 33.5 38.5" fill="#FFFFFF" fillOpacity={0.95} />
          <Circle cx="35.5" cy="24" r="4.2" fill="#FFFFFF" fillOpacity={0.68} />
          <Path d="M33 38.5H42C42 34.4 39.2 31.6 35.5 31.6C34 31.6 32.7 32.1 31.7 32.9" fill="#FFFFFF" fillOpacity={0.68} />
        </>
      ) : (
        <>
          <Path d="M15 35.5H41" stroke="#FFFFFF" strokeOpacity={0.45} strokeWidth={2} strokeLinecap="round" />
          <Rect x="16" y="27" width="6.5" height="9" rx="2" fill="#FFFFFF" fillOpacity={0.72} />
          <Rect x="24.8" y="21.5" width="6.5" height="14.5" rx="2" fill="#FFFFFF" fillOpacity={0.88} />
          <Rect x="33.5" y="16" width="6.5" height="20" rx="2" fill="#FFFFFF" fillOpacity={0.98} />
        </>
      )}
    </Svg>
  );
}

const partnerSections: ReadonlyArray<ModuleSectionItem<PartnerArea>> = [
  {
    key: 'partners',
    label: 'Đối tác',
    subtitle: 'Hồ sơ, học viên giới thiệu & hoa hồng',
    renderIcon: (size) => <PartnerTabIcon id="partners" size={size} />,
  },
  {
    key: 'levels',
    label: 'Cấp hoa hồng',
    subtitle: 'Ngưỡng doanh số học phí & tỷ lệ hoa hồng',
    renderIcon: (size) => <PartnerTabIcon id="levels" size={size} />,
  },
];

export function StudentPartnersScreen(_props: FeatureScreenProps) {
  const insets = useSafeAreaInsets();
  const { user, activeBranchId } = useAuth();
  const branchId = activeBranchId || user?.branchId;
  const isAdmin = user?.role === 'admin' || user?.role === 'superadmin';
  const canManage = isAdmin || has(user?.permissions, 'relationship:manage');
  const canRead = canManage || has(user?.permissions, 'relationship:read');
  const canManageLevels = canManage && Boolean(branchId);

  const [partners, setPartners] = useState<StudentPartner[]>([]);
  const [levels, setLevels] = useState<StudentCommissionLevel[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [levelError, setLevelError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<StudentPartner | null>(null);
  const [form, setForm] = useState<PartnerForm>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [detail, setDetail] = useState<StudentPartner | null>(null);
  const [detailLevel, setDetailLevel] = useState<StudentCommissionLevel | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [payoutPartner, setPayoutPartner] = useState<StudentPartner | null>(null);
  const [payoutAmount, setPayoutAmount] = useState('');
  const [payoutMethod, setPayoutMethod] = useState<'Tiền mặt' | 'Chuyển khoản'>('Chuyển khoản');
  const [payoutNote, setPayoutNote] = useState('');
  const [payoutSaving, setPayoutSaving] = useState(false);
  const [area, setArea] = useState<PartnerArea>('partners');
  const sectionTransition = useModuleSectionTransition(area);
  const [levelFormOpen, setLevelFormOpen] = useState(false);
  const [editingLevel, setEditingLevel] = useState<StudentCommissionLevel | null>(null);
  const [levelForm, setLevelForm] = useState({ name: '', minTuition: '', commissionRate: '' });
  const [levelSaving, setLevelSaving] = useState(false);

  const load = useCallback(async (showLoading = true) => {
    if (!canRead) { setLoading(false); setRefreshing(false); return; }
    if (showLoading) setLoading(true);
    try {
      const [partnerResult, levelResult] = await Promise.allSettled([
        listStudentPartners(branchId),
        listStudentCommissionLevels(branchId),
      ]);
      if (partnerResult.status === 'fulfilled') { setPartners(partnerResult.value); setError(''); }
      else setError(partnerResult.reason instanceof Error ? partnerResult.reason.message : 'Không tải được danh sách đối tác học viên từ IGen-ERP.');
      if (levelResult.status === 'fulfilled') { setLevels(levelResult.value); setLevelError(''); }
      else setLevelError(levelResult.reason instanceof Error ? levelResult.reason.message : 'Không tải được cấp hoa hồng học viên từ IGen-ERP.');
    } finally { setLoading(false); setRefreshing(false); }
  }, [branchId, canRead]);

  useEffect(() => { void load(); }, [load]);

  const counts = useMemo(() => {
    let active = 0;
    let inactive = 0;
    for (const p of partners) {
      if (p.isActive) active += 1;
      else inactive += 1;
    }
    return { all: partners.length, active, inactive };
  }, [partners]);

  const totals = useMemo(() => ({
    students: partners.reduce((sum, p) => sum + (p.referredStudentsCount || 0), 0),
    commission: partners.reduce((sum, p) => sum + (p.totalCommission || 0), 0),
    unpaid: partners.reduce((sum, p) => sum + (p.unpaidBalance || 0), 0),
  }), [partners]);

  const visible = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('vi');
    return partners.filter((partner) => {
      const matchesSearch = !query || `${partner.name} ${partner.phone} ${partner.email || ''}`.toLocaleLowerCase('vi').includes(query);
      return matchesSearch && (statusFilter === 'all' || (statusFilter === 'active' ? partner.isActive : !partner.isActive));
    });
  }, [partners, search, statusFilter]);

  function openCreate() { setEditing(null); setForm(emptyForm()); setFormOpen(true); }
  function openCreateLevel() { setEditingLevel(null); setLevelForm({ name: '', minTuition: '', commissionRate: '' }); setLevelFormOpen(true); }
  function openEditLevel(level: StudentCommissionLevel) {
    setEditingLevel(level);
    setLevelForm({ name: level.name, minTuition: formatVndInput(level.minTuition), commissionRate: String(level.commissionRate) });
    setLevelFormOpen(true);
  }
  function openEdit(partner: StudentPartner) {
    setEditing(partner);
    setForm({
      name: partner.name || '',
      phone: partner.phone || '',
      email: partner.email || '',
      bankName: partner.bankName || '',
      bankAccountNo: partner.bankAccountNo || '',
      bankAccountName: partner.bankAccountName || '',
      isActive: partner.isActive !== false,
      notes: partner.notes || '',
    });
    setFormOpen(true);
  }

  async function save() {
    const input = {
      ...form,
      name: form.name.trim(),
      phone: form.phone.trim(),
      email: form.email.trim().toLocaleLowerCase('vi'),
      bankName: form.bankName.trim(),
      bankAccountNo: form.bankAccountNo.trim(),
      bankAccountName: form.bankAccountName.trim(),
      notes: form.notes.trim(),
    };
    if (!input.name || !input.phone) {
      showAppAlert({ title: 'Thiếu thông tin', message: 'Tên và số điện thoại đối tác là bắt buộc.', tone: 'info' });
      return;
    }
    if (input.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)) {
      showAppAlert({ title: 'Email chưa hợp lệ', message: 'Kiểm tra lại địa chỉ email của đối tác.', tone: 'info' });
      return;
    }
    setSaving(true);
    try {
      await saveStudentPartner(input, editing?._id, branchId);
      setFormOpen(false);
      await load(false);
    } catch (cause) {
      showAppAlert({ title: 'Không lưu được đối tác', message: cause instanceof Error ? cause.message : 'IGen-ERP từ chối yêu cầu.', tone: 'danger' });
    } finally {
      setSaving(false);
    }
  }

  async function saveLevel() {
    const name = levelForm.name.trim();
    const minTuition = Number(levelForm.minTuition.replace(/\D/g, ''));
    const commissionRate = Number(levelForm.commissionRate.replace(',', '.'));
    if (!name || !Number.isFinite(minTuition) || minTuition < 0 || !Number.isFinite(commissionRate) || commissionRate < 0 || commissionRate > 100) {
      showAppAlert({ title: 'Thông tin chưa hợp lệ', message: 'Nhập tên, doanh số học phí tối thiểu không âm và tỷ lệ từ 0% đến 100%.', tone: 'info' });
      return;
    }
    setLevelSaving(true);
    try {
      await saveStudentCommissionLevel({ name, minTuition, commissionRate }, editingLevel?._id, branchId);
      setLevelFormOpen(false);
      await load(false);
    } catch (cause) {
      showAppAlert({ title: 'Không lưu được cấp hoa hồng', message: cause instanceof Error ? cause.message : 'IGen-ERP từ chối yêu cầu.', tone: 'danger' });
    } finally {
      setLevelSaving(false);
    }
  }

  function confirmRemoveLevel(level: StudentCommissionLevel) {
    showHrConfirm({
      title: 'Xóa cấp hoa hồng?',
      message: `Xóa cấp “${level.name}”?`,
      confirmLabel: 'Xóa',
      onConfirm: async () => {
        try {
          await removeStudentCommissionLevel(level._id, branchId);
          setDetailLevel((current) => (current?._id === level._id ? null : current));
          await load(false);
        } catch (cause) {
          showAppAlert({ title: 'Không xóa được', message: cause instanceof Error ? cause.message : 'IGen-ERP từ chối yêu cầu.', tone: 'danger' });
        }
      },
    });
  }

  function confirmRemove(partner: StudentPartner) {
    showHrConfirm({
      title: 'Xóa đối tác học viên?',
      message: `Xóa ${partner.name} khỏi danh sách đối tác?`,
      confirmLabel: 'Xóa',
      onConfirm: async () => {
        try {
          await removeStudentPartner(partner._id, branchId);
          setDetail((cur) => (cur?._id === partner._id ? null : cur));
          await load(false);
        } catch (cause) {
          showAppAlert({ title: 'Không xóa được', message: cause instanceof Error ? cause.message : 'IGen-ERP từ chối yêu cầu.', tone: 'danger' });
        }
      },
    });
  }

  async function openDetail(partner: StudentPartner) {
    setDetailLoading(true);
    setDetail(partner);
    try {
      setDetail(await getStudentPartner(partner._id, branchId));
    } catch (cause) {
      showAppAlert({ title: 'Không tải được hồ sơ', message: cause instanceof Error ? cause.message : 'Không tải được chi tiết đối tác.', tone: 'danger' });
      setDetail(null);
    } finally {
      setDetailLoading(false);
    }
  }

  function openPayout(partner: StudentPartner) {
    setPayoutPartner(partner);
    setPayoutAmount(formatVndInput(Math.max(0, Math.floor(partner.unpaidBalance || 0))));
    setPayoutMethod('Chuyển khoản');
    setPayoutNote(`CHI TRA HOA HONG ${partner.name}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase());
  }

  async function savePayout() {
    if (!payoutPartner || payoutSaving) return;
    const amount = Number(payoutAmount.replace(/\D/g, ''));
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      showAppAlert({ title: 'Số tiền chưa hợp lệ', message: 'Số tiền chi trả phải là số nguyên lớn hơn 0.', tone: 'info' });
      return;
    }
    if (amount > payoutPartner.unpaidBalance) {
      showAppAlert({ title: 'Vượt số dư hoa hồng', message: `Chỉ có thể chi tối đa ${money(payoutPartner.unpaidBalance)}.`, tone: 'info' });
      return;
    }
    setPayoutSaving(true);
    try {
      await payStudentPartner(payoutPartner._id, { amount, date: paymentDate(today()), method: payoutMethod, note: payoutNote.trim() }, branchId);
      const partnerName = payoutPartner.name;
      setPayoutPartner(null);
      await load(false);
      showAppAlert({ title: 'Đã ghi nhận chi trả', message: `Đã ghi nhận ${money(amount)} cho ${partnerName}.`, tone: 'success' });
    } catch (cause) {
      showAppAlert({ title: 'Không ghi nhận được chi trả', message: cause instanceof Error ? cause.message : 'IGen-ERP từ chối yêu cầu.', tone: 'danger' });
    } finally {
      setPayoutSaving(false);
    }
  }

  const bottomPad = Math.max(insets.bottom, 20) + 84;

  if (!canRead) {
    return (
      <View style={styles.permissionState}>
        <UsersRound size={28} color={colors.primary} />
        <Text style={styles.permissionTitle}>Chưa có quyền xem đối tác học viên</Text>
        <Text style={styles.permissionCopy}>Cần quyền relationship:read.</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View pointerEvents="none" style={styles.topZoneBackdrop}>
        <Svg width="100%" height="100%" viewBox="0 0 360 96" preserveAspectRatio="none">
          <Defs>
            <LinearGradient id="spTopBg" x1="0" y1="0" x2="0.15" y2="1">
              <Stop offset="0" stopColor="#D8EFFC" stopOpacity="1" />
              <Stop offset="0.45" stopColor="#EAF3FC" stopOpacity="1" />
              <Stop offset="1" stopColor="#F5FAFE" stopOpacity="1" />
            </LinearGradient>
            <RadialGradient id="spGlowTR" cx="86%" cy="10%" rx="52%" ry="42%">
              <Stop offset="0" stopColor="#8FD3FA" stopOpacity="0.48" />
              <Stop offset="1" stopColor="#8FD3FA" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width="360" height="96" fill="url(#spTopBg)" />
          <Rect x="0" y="0" width="360" height="96" fill="url(#spGlowTR)" />
          <Path d="M 190 96 C 242 66, 298 58, 360 36 L 360 96 Z" fill="#2463EB" fillOpacity={0.04} />
          <Circle cx="328" cy="14" r="54" fill="none" stroke="#2463EB" strokeOpacity={0.075} strokeWidth={1.2} />
          <Circle cx="328" cy="14" r="32" fill="none" stroke="#2463EB" strokeOpacity={0.065} strokeWidth={1} />
          <Circle cx="246" cy="18" r="2.1" fill="#2463EB" fillOpacity={0.11} />
          <Circle cx="260" cy="12" r="1.7" fill="#2463EB" fillOpacity={0.08} />
          <Circle cx="258" cy="26" r="1.5" fill="#2463EB" fillOpacity={0.09} />
        </Svg>
      </View>

      <Stack.Screen
        options={{
          headerStyle: { backgroundColor: PASTEL_BACKDROP_TOP_COLOR },
          headerShadowVisible: false,
        }}
      />

      <ModuleSectionSwitcher
        items={partnerSections}
        activeKey={area}
        transition={sectionTransition}
        onChange={setArea}
        modalTitle="Chọn mục Đối tác học viên"
        style={styles.switcherBarWrap}
      />

      <Animated.View style={[{ flex: 1 }, sectionTransition.animatedStyle]}>
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: bottomPad }]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => { setRefreshing(true); void load(false); }}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {area === 'partners' ? (
            <>
              <View style={styles.searchRow}>
                <View style={styles.searchBox}>
                  <Search size={16} strokeWidth={1.6} color="#94A3B8" />
                  <TextInput
                    value={search}
                    onChangeText={setSearch}
                    placeholder="Tìm tên, điện thoại hoặc email..."
                    placeholderTextColor="#94A3B8"
                    style={styles.searchInput}
                  />
                  {search ? (
                    <Pressable onPress={() => setSearch('')} hitSlop={8}>
                      <X size={14} color="#94A3B8" />
                    </Pressable>
                  ) : null}
                </View>
                {canManage ? (
                  <StudentPartnerDataTransfer
                    partners={visible}
                    centerId={user?.role === 'superadmin' ? user.companyCode : undefined}
                    branchId={branchId}
                    onImported={() => { void load(false); }}
                  />
                ) : null}
              </View>

              {partners.length > 0 ? (
                <View style={styles.summaryInlineLine}>
                  <Text numberOfLines={1} style={styles.summaryInlineText}>
                    Học viên: <Text style={styles.summaryInlineVal}>{totals.students}</Text>
                    {'  ·  '}Hoa hồng: <Text style={styles.summaryInlineVal}>{money(totals.commission)}</Text>
                    {totals.unpaid > 0 ? (
                      <>
                        {'  ·  '}Còn trả: <Text style={{ color: '#B45309', fontWeight: '600' }}>{money(totals.unpaid)}</Text>
                      </>
                    ) : null}
                  </Text>
                </View>
              ) : null}

              <CenteringChipBar
                items={[
                  { key: 'all', label: `Tất cả (${counts.all})` },
                  { key: 'active', label: `Đang hoạt động (${counts.active})` },
                  { key: 'inactive', label: `Ngừng hoạt động (${counts.inactive})` },
                ]}
                activeKey={statusFilter}
                onSelect={(key) => setStatusFilter(key as 'all' | 'active' | 'inactive')}
                style={{ marginHorizontal: -14, marginBottom: 8 }}
              />

              {error ? <PopupError error={error} onRetry={() => void load()} /> : null}

              <AnimatedFilterContent transitionKey={statusFilter}>
                {loading ? (
                  <CenteredPageLoader />
                ) : visible.length > 0 ? (
                  <View style={styles.listFlat}>
                    {visible.map((partner) => (
                      <Pressable
                        key={partner._id}
                        onPress={() => void openDetail(partner)}
                        style={({ pressed }) => [styles.cleanRow, pressed && styles.cleanRowPressed]}
                      >
                        <View style={styles.avatarCircle}>
                          <Text style={styles.avatarCircleText}>{getInitials(partner.name)}</Text>
                        </View>
                        <View style={styles.cleanRowBody}>
                          <Text numberOfLines={1} ellipsizeMode="tail" style={styles.cleanTitleLine}>
                            <Text style={styles.rowTitle}>{partner.name}</Text>
                            <Text style={styles.rowKindMuted}>
                              {' '}· {partner.levelName || 'Mặc định'} ({partner.commissionValue || 0}%)
                            </Text>
                          </Text>
                          <Text numberOfLines={1} style={styles.subMeta}>
                            {partner.phone}
                            {' · '}
                            {partner.referredStudentsCount || 0} học viên
                            {partner.unpaidBalance > 0 ? (
                              <>
                                {' · '}
                                <Text style={{ color: '#B45309', fontWeight: '500' }}>
                                  Còn trả {money(partner.unpaidBalance)}
                                </Text>
                              </>
                            ) : null}
                          </Text>
                          <StatusBadge
                            label={partner.isActive ? 'Đang hoạt động' : 'Ngừng hoạt động'}
                            tone={partner.isActive ? 'success' : 'neutral'}
                            style={{ marginTop: 4 }}
                          />
                        </View>
                      </Pressable>
                    ))}
                  </View>
                ) : !error ? (
                  <IgenEmptyState
                    message={search ? 'Không tìm thấy đối tác phù hợp.' : 'Chưa có đối tác học viên nào.'}
                  />
                ) : null}
              </AnimatedFilterContent>
            </>
          ) : (
            <>
              {canManage && !branchId ? (
                <Text style={styles.branchHint}>Cần tài khoản được gán chi nhánh để cấu hình cấp hoa hồng.</Text>
              ) : null}
              {levelError ? <PopupError error={levelError} onRetry={() => void load()} /> : null}
              {loading ? (
                <CenteredPageLoader />
              ) : levels.length > 0 ? (
                <View style={styles.listFlat}>
                  {levels.map((level) => (
                    <Pressable
                      key={level._id}
                      onPress={() => setDetailLevel(level)}
                      style={({ pressed }) => [styles.cleanRow, { alignItems: 'center' }, pressed && styles.cleanRowPressed]}
                    >
                      <View style={styles.cleanRowBody}>
                        <Text style={styles.rowTitle}>{level.name}</Text>
                        <Text style={styles.subMeta}>Từ {money(level.minTuition)} học phí</Text>
                      </View>
                      <Text style={styles.rate}>{level.commissionRate}%</Text>
                    </Pressable>
                  ))}
                </View>
              ) : !levelError ? (
                <IgenEmptyState message="Chưa có cấp hoa hồng riêng cho trung tâm." />
              ) : null}
            </>
          )}
        </ScrollView>
      </Animated.View>

      {area === 'partners' && canManage ? <HrFab onPress={openCreate} label="Thêm đối tác" /> : null}
      {area === 'levels' && canManageLevels ? <HrFab onPress={openCreateLevel} label="Thêm cấp" /> : null}

      <FullScreenFormModal
        visible={formOpen}
        title={editing ? 'Sửa đối tác học viên' : 'Thêm đối tác học viên'}
        cancelLabel="Hủy"
        onSave={() => void save()}
        saving={saving}
        onClose={() => { if (!saving) setFormOpen(false); }}
      >
        <View style={{ paddingBottom: 16 }}>
          <HrFormSectionTitle title="Thông tin đối tác" />
          <HrFormInputRow
            label="Tên đối tác *"
            value={form.name}
            onChangeText={(name) => setForm((current) => ({ ...current, name }))}
            placeholder="Nhập tên đối tác"
          />
          <HrFormInputRow
            label="Số điện thoại *"
            value={form.phone}
            onChangeText={(phone) => setForm((current) => ({ ...current, phone }))}
            placeholder="Nhập số điện thoại"
            keyboardType="phone-pad"
          />
          <HrFormInputRow
            label="Email"
            value={form.email}
            onChangeText={(email) => setForm((current) => ({ ...current, email }))}
            placeholder="Nhập email"
            keyboardType="email-address"
            autoCapitalize="none"
          />
          <HrFormSelectRow
            label="Trạng thái"
            sheetTitle="Chọn trạng thái"
            value={form.isActive ? 'active' : 'inactive'}
            options={[
              { value: 'active', label: 'Đang hoạt động' },
              { value: 'inactive', label: 'Ngừng hoạt động' },
            ]}
            onSelect={(value) => setForm((current) => ({ ...current, isActive: value === 'active' }))}
            last
          />

          <HrFormSectionTitle title="Tài khoản nhận chi trả" style={{ marginTop: 18 }} />
          <HrFormInputRow
            label="Ngân hàng"
            value={form.bankName}
            onChangeText={(bankName) => setForm((current) => ({ ...current, bankName }))}
            placeholder="Nhập tên ngân hàng"
          />
          <HrFormInputRow
            label="Số tài khoản"
            value={form.bankAccountNo}
            onChangeText={(bankAccountNo) => setForm((current) => ({ ...current, bankAccountNo }))}
            placeholder="Nhập số tài khoản"
            keyboardType="number-pad"
          />
          <HrFormInputRow
            label="Tên chủ tài khoản"
            value={form.bankAccountName}
            onChangeText={(bankAccountName) => setForm((current) => ({ ...current, bankAccountName }))}
            placeholder="Nhập tên chủ tài khoản"
          />
          <HrFormInputRow
            label="Ghi chú"
            value={form.notes}
            onChangeText={(notes) => setForm((current) => ({ ...current, notes }))}
            placeholder="Nhập ghi chú (nếu có)"
            multiline
            last
          />
        </View>
      </FullScreenFormModal>

      <FullScreenFormModal
        visible={levelFormOpen}
        title={editingLevel ? 'Sửa cấp hoa hồng' : 'Thêm cấp hoa hồng'}
        cancelLabel="Hủy"
        onSave={() => void saveLevel()}
        saving={levelSaving}
        onClose={() => { if (!levelSaving) setLevelFormOpen(false); }}
      >
        <View style={{ paddingBottom: 16 }}>
          <HrFormSectionTitle title="Cấu hình cấp hoa hồng" />
          <HrFormInputRow
            label="Tên cấp *"
            value={levelForm.name}
            onChangeText={(name) => setLevelForm((current) => ({ ...current, name }))}
            placeholder="Ví dụ: Bạc, Vàng, Kim cương"
          />
          <HrFormInputRow
            label="Doanh số học phí tối thiểu (VND) *"
            value={levelForm.minTuition}
            onChangeText={(minTuition) => setLevelForm((current) => ({ ...current, minTuition: formatVndInput(minTuition) }))}
            placeholder="0"
            keyboardType="number-pad"
          />
          <HrFormInputRow
            label="Tỷ lệ hoa hồng (%) *"
            value={levelForm.commissionRate}
            onChangeText={(commissionRate) => setLevelForm((current) => ({ ...current, commissionRate }))}
            placeholder="0 – 100"
            keyboardType="decimal-pad"
            last
          />
        </View>
      </FullScreenFormModal>

      <FullScreenFormModal
        visible={Boolean(detailLevel)}
        title={detailLevel?.name || 'Chi tiết cấp hoa hồng'}
        onClose={() => setDetailLevel(null)}
        menuItems={
          detailLevel && canManageLevels
            ? [
                {
                  key: 'edit',
                  label: 'Chỉnh sửa cấp hoa hồng',
                  icon: <HrEditIcon size={20} />,
                  onPress: () => {
                    const target = detailLevel;
                    setDetailLevel(null);
                    openEditLevel(target);
                  },
                },
                {
                  key: 'delete',
                  label: 'Xóa cấp hoa hồng',
                  icon: <HrTrashIcon size={20} />,
                  destructive: true,
                  onPress: () => confirmRemoveLevel(detailLevel),
                },
              ]
            : undefined
        }
      >
        {detailLevel ? (
          <View style={{ paddingBottom: 16 }}>
            <HrFormSectionTitle title="Thông tin cấp hoa hồng" />
            <InfoRow label="Tên cấp" value={detailLevel.name} />
            <InfoRow label="Ngưỡng doanh số học phí" value={`Từ ${money(detailLevel.minTuition)}`} />
            <InfoRow label="Tỷ lệ hoa hồng" value={`${detailLevel.commissionRate}%`} />
          </View>
        ) : null}
      </FullScreenFormModal>

      <FullScreenFormModal
        visible={Boolean(detail)}
        title={detail?.name || 'Hồ sơ đối tác'}
        onClose={() => setDetail(null)}
        menuItems={
          detail && canManage
            ? [
                ...(detail.unpaidBalance > 0
                  ? [
                      {
                        key: 'payout',
                        label: 'Chi trả hoa hồng',
                        icon: <Wallet size={19} color="#16885A" />,
                        onPress: () => {
                          const target = detail;
                          setDetail(null);
                          openPayout(target);
                        },
                      },
                    ]
                  : []),
                {
                  key: 'edit',
                  label: 'Chỉnh sửa đối tác',
                  icon: <HrEditIcon size={20} />,
                  onPress: () => {
                    const target = detail;
                    setDetail(null);
                    openEdit(target);
                  },
                },
                {
                  key: 'delete',
                  label: 'Xóa đối tác',
                  icon: <HrTrashIcon size={20} />,
                  destructive: true,
                  onPress: () => confirmRemove(detail),
                },
              ]
            : undefined
        }
      >
        {detailLoading ? (
          <CenteredPageLoader />
        ) : detail ? (
          <View style={{ paddingBottom: 16 }}>
            <HrFormSectionTitle title="Thông tin đối tác" />
            <InfoRow label="Trạng thái" value={detail.isActive ? 'Đang hoạt động' : 'Ngừng hoạt động'} />
            <InfoRow label="Điện thoại" value={detail.phone || '—'} />
            {detail.email ? <InfoRow label="Email" value={detail.email} /> : null}
            <InfoRow label="Cấp hoa hồng" value={`${detail.levelName || 'Mặc định'} (${detail.commissionValue || 0}%)`} />
            {detail.bankName ? <InfoRow label="Ngân hàng" value={detail.bankName} /> : null}
            {detail.bankAccountNo ? <InfoRow label="Số tài khoản" value={detail.bankAccountNo} /> : null}
            {detail.bankAccountName ? <InfoRow label="Chủ tài khoản" value={detail.bankAccountName} /> : null}

            <HrFormSectionTitle title="Tổng quan hoa hồng" style={{ marginTop: 18 }} />
            <InfoRow label="Học viên giới thiệu" value={String(detail.referredStudentsCount || 0)} />
            <InfoRow label="Tổng hoa hồng" value={money(detail.totalCommission)} />
            <InfoRow label="Đã chi trả" value={money(detail.totalPaid)} />
            <InfoRow label="Còn phải trả" value={money(detail.unpaidBalance)} />

            <View style={styles.detailSectionHeader}>
              <HrFormSectionTitle title={`Học viên được giới thiệu (${detail.referredStudents?.length || 0})`} />
            </View>
            {detail.referredStudents?.length ? (
              detail.referredStudents.map((student) => (
                <View key={student._id} style={styles.detailRow}>
                  <View style={styles.detailRowCopy}>
                    <Text style={styles.detailName}>{student.fullName}</Text>
                    <Text style={styles.detailMeta}>
                      {student.phone || 'Chưa có điện thoại'}
                      {student.status?.length ? ` · ${student.status[0]}` : ''}
                    </Text>
                  </View>
                  <Text style={styles.detailAmount}>{money(student.commission || 0)}</Text>
                </View>
              ))
            ) : (
              <Text style={styles.emptyDetail}>Chưa có học viên được ghi nhận.</Text>
            )}

            <View style={styles.detailSectionHeader}>
              <HrFormSectionTitle title={`Lịch sử chi trả (${detail.payoutHistory?.length || 0})`} />
              {canManage && detail.unpaidBalance > 0 ? (
                <Pressable
                  onPress={() => {
                    const target = detail;
                    setDetail(null);
                    openPayout(target);
                  }}
                  style={styles.smallAction}
                >
                  <Plus size={14} color={colors.white} />
                  <Text style={styles.smallActionText}>Chi trả</Text>
                </Pressable>
              ) : null}
            </View>
            {detail.payoutHistory?.length ? (
              detail.payoutHistory.map((payout) => (
                <View key={payout.id} style={styles.detailRow}>
                  <View style={styles.detailRowCopy}>
                    <Text style={styles.detailName}>{money(payout.amount)}</Text>
                    <Text style={styles.detailMeta}>{payout.date} · {payout.method}</Text>
                    {payout.note ? <Text style={styles.detailMeta}>{payout.note}</Text> : null}
                  </View>
                </View>
              ))
            ) : (
              <Text style={styles.emptyDetail}>Chưa có lần chi trả nào.</Text>
            )}
          </View>
        ) : null}
      </FullScreenFormModal>

      <FullScreenFormModal
        visible={Boolean(payoutPartner)}
        title="Chi trả hoa hồng"
        cancelLabel="Hủy"
        onSave={() => void savePayout()}
        saving={payoutSaving}
        onClose={() => { if (!payoutSaving) setPayoutPartner(null); }}
      >
        <View style={{ paddingBottom: 16 }}>
          <HrFormSectionTitle title="Thông tin chi trả" />
          <InfoRow label="Đối tác" value={payoutPartner?.name || '—'} />
          <InfoRow label="Số dư có thể chi" value={money(payoutPartner?.unpaidBalance || 0)} />
          <HrFormInputRow
            label="Số tiền chi trả (VND) *"
            value={payoutAmount}
            onChangeText={(v) => setPayoutAmount(formatVndInput(v))}
            placeholder="Nhập số tiền"
            keyboardType="number-pad"
          />
          <HrFormSelectRow
            label="Phương thức"
            sheetTitle="Chọn phương thức chi trả"
            value={payoutMethod}
            options={[
              { value: 'Chuyển khoản', label: 'Chuyển khoản' },
              { value: 'Tiền mặt', label: 'Tiền mặt' },
            ]}
            onSelect={(value) => setPayoutMethod(value as 'Tiền mặt' | 'Chuyển khoản')}
          />
          <HrFormInputRow
            label="Ghi chú"
            value={payoutNote}
            onChangeText={setPayoutNote}
            placeholder="Nhập nội dung chi trả"
            last
          />
        </View>
      </FullScreenFormModal>
    </View>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.white },
  topZoneBackdrop: { position: 'absolute', top: 0, left: 0, right: 0, height: 96, overflow: 'hidden' },
  switcherBarWrap: { paddingHorizontal: 14, paddingTop: 10, paddingBottom: 10 },
  content: { paddingHorizontal: 14, paddingTop: 8, paddingBottom: 28 },
  permissionState: { flex: 1, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center', padding: 28 },
  permissionTitle: { color: '#0F172A', fontSize: 16, fontWeight: '600', marginTop: 12, textAlign: 'center' },
  permissionCopy: { color: '#64748B', fontSize: 13, lineHeight: 19, textAlign: 'center', marginTop: 6 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  searchBox: { flex: 1, height: 40, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, borderWidth: 1, borderColor: '#DCE5F2', borderRadius: 99, backgroundColor: '#F6F8FC' },
  searchInput: { flex: 1, minWidth: 0, color: '#111827', fontSize: 13.5, paddingVertical: 0 },
  summaryInlineLine: { paddingVertical: 5, paddingHorizontal: 2, marginBottom: 4 },
  summaryInlineText: { color: '#475569', fontSize: 12.5, fontWeight: '400' },
  summaryInlineVal: { color: '#0F172A', fontWeight: '600' },
  listFlat: { marginHorizontal: -14, backgroundColor: colors.white, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#EEF2F7' },
  cleanRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, backgroundColor: colors.white, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#EEF2F7', paddingHorizontal: 16, paddingVertical: 13 },
  cleanRowPressed: { backgroundColor: '#F8FAFC' },
  avatarCircle: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#EFF6FF', alignItems: 'center', justifyContent: 'center', marginTop: 1, flexShrink: 0 },
  avatarCircleText: { color: colors.primary, fontSize: 13, fontWeight: '600' },
  cleanRowBody: { flex: 1, minWidth: 0, gap: 3 },
  cleanTitleLine: { fontSize: 14.5 },
  rowTitle: { color: '#0F172A', fontSize: 14.5, fontWeight: '600' },
  rowKindMuted: { color: '#64748B', fontSize: 13, fontWeight: '400' },
  subMeta: { color: '#64748B', fontSize: 12.5, fontWeight: '400', flexShrink: 1 },
  cleanStatusText: { fontSize: 12, fontWeight: '400', marginTop: 1 },
  branchHint: { marginBottom: 10, color: '#B45309', fontSize: 12.5, fontWeight: '500' },
  rate: { color: '#0F172A', fontSize: 15, fontWeight: '600' },
  levelActions: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  iconBtn: { padding: 7 },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#EEF2F7' },
  infoLabel: { color: '#64748B', fontSize: 13, fontWeight: '400' },
  infoValue: { flex: 1, color: '#111827', fontSize: 13.5, fontWeight: '500', textAlign: 'right' },
  detailSectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 18 },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#EEF2F7' },
  detailRowCopy: { flex: 1, minWidth: 0, gap: 2 },
  detailName: { color: '#0F172A', fontSize: 14, fontWeight: '500' },
  detailMeta: { color: '#64748B', fontSize: 12.5 },
  detailAmount: { color: colors.primary, fontSize: 13.5, fontWeight: '600' },
  emptyDetail: { paddingVertical: 14, color: '#94A3B8', fontSize: 13, textAlign: 'center' },
  smallAction: { minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 11, borderRadius: 10, backgroundColor: colors.primary },
  smallActionText: { color: colors.white, fontSize: 12.5, fontWeight: '600' },
});
