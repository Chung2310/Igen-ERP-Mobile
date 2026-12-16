import { CenteredPageLoader } from '@/components/BrandLoader';
import { AnimatedFilterContent, CenteringChipBar } from '@/components/CenteringChipBar';
import { IgenWorkerEmptyState } from '@/components/EmptyStateIllustration';
import { FullScreenFormModal } from '@/components/FullScreenFormModal';
import {
  ModuleSectionSwitcher,
  useModuleSectionTransition,
  type ModuleSectionItem,
} from '@/components/ModuleSectionSwitcher';
import { PASTEL_BACKDROP_TOP_COLOR } from '@/components/PastelBackdrop';
import { PopupError } from '@/components/PopupError';
import { StatusBadge, toneFromColor } from '@/components/StatusBadge';
import { HrEditIcon, HrTrashIcon } from '@/features/hr/components/HrActionIcons';
import { showAppAlert, showHrConfirm } from '@/features/hr/components/HrConfirmModal';
import { HrFab } from '@/features/hr/components/HrFab';
import {
  HrFormDateRow,
  HrFormInputRow,
  HrFormSectionTitle,
  HrFormSelectRow,
  HrFormSwitchRow,
} from '@/features/hr/components/HrFormFields';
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
import { PauseCircle, PlayCircle, Plus, Search, UsersRound, X } from 'lucide-react-native';
import { useAuth } from '@/core/auth/AuthProvider';
import type { FeatureScreenProps } from '@/features/modules/featureScreenRegistry';
import { colors } from '@/theme/colors';
import { LaborPartnerActivities } from '@/features/LaborPartnerActivities';
import {
  createLaborCommissionPolicy,
  listLaborCommissionPolicies,
  listLaborPartners,
  removeLaborCommissionPolicy,
  removeLaborPartner,
  saveLaborPartner,
  setLaborCommissionPolicyStatus,
  updateLaborCommissionPolicy,
  type LaborCommissionPolicy,
  type LaborPartner,
  type LaborPartnerInput,
} from '@/features/laborPartnersApi';

type LaborPartnerTab = 'partners' | 'policies' | 'referrals' | 'kpi' | 'settlements';

type PartnerForm = {
  code: string;
  name: string;
  phone: string;
  email: string;
  taxCode: string;
  representative: string;
  address: string;
  bankName: string;
  bankAccountNo: string;
  bankAccountName: string;
  defaultPolicyId: string;
  defaultOfficialPolicyId: string;
  defaultSeasonalPolicyId: string;
  status: 'active' | 'inactive';
  note: string;
};

type PolicyForm = {
  name: string;
  effectiveFrom: string;
  cycle: 'calendar_month' | 'cutoff_day';
  cutoffDay: string;
  officialEnabled: boolean;
  maxMonths: 1 | 2 | 3;
  amounts: string[];
  milestoneRules: Array<{
    eligibilityRule: 'contract_active' | 'manual_confirmation' | 'attendance_threshold';
    minWorkedDays: string;
    minWorkedHours: string;
  }>;
  seasonalEnabled: boolean;
  tierMode: 'flat' | 'progressive';
  aggregationScope: 'partner_period' | 'partner_project_period';
  minHoursPerWorker: string;
  maxEligibleHoursPerWorker: string;
  hourRoundingUnit: 1 | 5 | 15 | 30 | 60;
  hourRoundingMode: 'floor' | 'nearest' | 'ceil';
  moneyRoundingUnit: string;
  moneyRoundingMode: 'floor' | 'nearest' | 'ceil';
  tiers: Array<{ minHours: string; maxHours: string; hourlyRate: string }>;
};

const emptyForm = (): PartnerForm => ({
  code: '',
  name: '',
  phone: '',
  email: '',
  taxCode: '',
  representative: '',
  address: '',
  bankName: '',
  bankAccountNo: '',
  bankAccountName: '',
  defaultPolicyId: '',
  defaultOfficialPolicyId: '',
  defaultSeasonalPolicyId: '',
  status: 'active',
  note: '',
});

const emptyPolicyForm = (): PolicyForm => ({
  name: '',
  effectiveFrom: new Date().toISOString().slice(0, 10),
  cycle: 'calendar_month',
  cutoffDay: '',
  officialEnabled: true,
  maxMonths: 1,
  amounts: [''],
  milestoneRules: [
    { eligibilityRule: 'contract_active', minWorkedDays: '', minWorkedHours: '' },
    { eligibilityRule: 'contract_active', minWorkedDays: '', minWorkedHours: '' },
    { eligibilityRule: 'contract_active', minWorkedDays: '', minWorkedHours: '' },
  ],
  seasonalEnabled: false,
  tierMode: 'flat',
  aggregationScope: 'partner_period',
  minHoursPerWorker: '',
  maxEligibleHoursPerWorker: '',
  hourRoundingUnit: 1,
  hourRoundingMode: 'nearest',
  moneyRoundingUnit: '1',
  moneyRoundingMode: 'nearest',
  tiers: [{ minHours: '0', maxHours: '', hourlyRate: '' }],
});

const permission = (values: string[] | undefined, key: string) =>
  Boolean(values?.includes('*') || values?.includes(key));

const relationId = (value: string | { _id: string } | null | undefined) =>
  typeof value === 'string' ? value : value?._id || '';

const formatVndInput = (raw: string | number) => {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
};

function getInitials(name?: string) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'ĐT';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase();
}

const TAB_PALETTE: Record<LaborPartnerTab, { from: string; to: string; accent: string }> = {
  partners: { from: '#3B82F6', to: '#1D4ED8', accent: '#1D4ED8' },
  policies: { from: '#8E63FA', to: '#5E38E8', accent: '#6C42EE' },
  referrals: { from: '#16B5A3', to: '#0D8A7B', accent: '#0D8A7B' },
  kpi: { from: '#F59E0B', to: '#D97706', accent: '#D97706' },
  settlements: { from: '#24B96E', to: '#128E52', accent: '#128E52' },
};

function LaborPartnerTabIcon({ id, size = 34 }: { id: LaborPartnerTab; size?: number }) {
  const palette = TAB_PALETTE[id];
  const gradId = `lpTab_${id}`;
  return (
    <Svg width={size} height={size} viewBox="0 0 56 56" fill="none">
      <Defs>
        <LinearGradient id={gradId} x1="8" y1="6" x2="48" y2="52" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor={palette.from} />
          <Stop offset="1" stopColor={palette.to} />
        </LinearGradient>
      </Defs>
      <Rect x="4" y="4" width="48" height="48" rx="15" fill={`url(#${gradId})`} />
      <Path d="M12 12C20 8 34 8 44 12" stroke="#FFFFFF" strokeOpacity={0.28} strokeWidth={2} strokeLinecap="round" />
      {id === 'partners' ? (
        <>
          <Circle cx="24" cy="22" r="5.5" fill="#FFFFFF" fillOpacity={0.95} />
          <Path d="M14.5 38.5C14.5 33.2 18.7 29.8 24 29.8C29.3 29.8 33.5 33.2 33.5 38.5" fill="#FFFFFF" fillOpacity={0.95} />
          <Circle cx="35.5" cy="24" r="4.2" fill="#FFFFFF" fillOpacity={0.68} />
          <Path d="M33 38.5H42C42 34.4 39.2 31.6 35.5 31.6C34 31.6 32.7 32.1 31.7 32.9" fill="#FFFFFF" fillOpacity={0.68} />
        </>
      ) : id === 'policies' ? (
        <>
          <Rect x="16" y="15" width="24" height="26" rx="4.5" fill="#FFFFFF" fillOpacity={0.95} />
          <Path d="M21 23H35M21 28.5H35M21 34H29" stroke={palette.accent} strokeWidth={2.2} strokeLinecap="round" />
        </>
      ) : id === 'referrals' ? (
        <>
          <Circle cx="28" cy="22" r="5.5" fill="#FFFFFF" fillOpacity={0.95} />
          <Path d="M18 39C18 33.5 22.4 30 28 30C33.6 30 38 33.5 38 39" fill="#FFFFFF" fillOpacity={0.95} />
        </>
      ) : id === 'kpi' ? (
        <>
          <Path d="M15 36.5H41" stroke="#FFFFFF" strokeOpacity={0.45} strokeWidth={2} strokeLinecap="round" />
          <Rect x="16" y="28" width="6.5" height="8.5" rx="2" fill="#FFFFFF" fillOpacity={0.72} />
          <Rect x="24.8" y="22" width="6.5" height="14.5" rx="2" fill="#FFFFFF" fillOpacity={0.88} />
          <Rect x="33.5" y="16" width="6.5" height="20.5" rx="2" fill="#FFFFFF" fillOpacity={0.98} />
        </>
      ) : (
        <>
          <Circle cx="28" cy="28" r="11" fill="#FFFFFF" fillOpacity={0.95} />
          <Path d="M22.5 28.2L26.2 31.9L33.8 24.3" stroke={palette.accent} strokeWidth={2.8} strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
    </Svg>
  );
}

const laborPartnerSections: ReadonlyArray<ModuleSectionItem<LaborPartnerTab>> = [
  {
    key: 'partners',
    label: 'Đối tác',
    subtitle: 'Hồ sơ, mã đối tác & chính sách gắn sẵn',
    renderIcon: (size) => <LaborPartnerTabIcon id="partners" size={size} />,
  },
  {
    key: 'policies',
    label: 'Chính sách hoa hồng',
    subtitle: 'Cấu hình chính thức, thời vụ & chu kỳ chốt',
    renderIcon: (size) => <LaborPartnerTabIcon id="policies" size={size} />,
  },
  {
    key: 'referrals',
    label: 'Nguồn giới thiệu',
    subtitle: 'Theo dõi lao động giới thiệu & xác nhận',
    renderIcon: (size) => <LaborPartnerTabIcon id="referrals" size={size} />,
  },
  {
    key: 'kpi',
    label: 'KPI',
    subtitle: 'Chỉ tiêu giới thiệu & tiến độ theo tháng',
    renderIcon: (size) => <LaborPartnerTabIcon id="kpi" size={size} />,
  },
  {
    key: 'settlements',
    label: 'Đối soát',
    subtitle: 'Kỳ đối soát, duyệt & chi trả hoa hồng',
    renderIcon: (size) => <LaborPartnerTabIcon id="settlements" size={size} />,
  },
];

export function LaborPartnersScreen(_props: FeatureScreenProps) {
  const insets = useSafeAreaInsets();
  const { user, activeBranchId } = useAuth();
  const isSuperAdmin = user?.role === 'superadmin';
  const branchId = isSuperAdmin ? (activeBranchId || user?.branchId) : user?.branchId;
  const scope = useMemo(
    () => (user?.companyCode ? { companyCode: user.companyCode, ...(branchId ? { branchId } : {}) } : undefined),
    [branchId, user?.companyCode],
  );
  const isAdmin = user?.role === 'admin' || isSuperAdmin;
  const canRead = isAdmin || permission(user?.permissions, 'labor-partner:read') || permission(user?.permissions, 'labor-partner:manage');
  const canManage = isAdmin || permission(user?.permissions, 'labor-partner:manage');
  const canManagePolicies = isAdmin || permission(user?.permissions, 'labor-partner-policy:manage');
  const canManageSettlements = isAdmin || permission(user?.permissions, 'labor-partner-settlement:manage');
  const canPayout = isAdmin || permission(user?.permissions, 'labor-partner-payout:manage');

  const [tab, setTab] = useState<LaborPartnerTab>('partners');
  const sectionTransition = useModuleSectionTransition(tab);
  const [partners, setPartners] = useState<LaborPartner[]>([]);
  const [policies, setPolicies] = useState<LaborCommissionPolicy[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [formOpen, setFormOpen] = useState(false);
  const [detail, setDetail] = useState<LaborPartner | null>(null);
  const [editing, setEditing] = useState<LaborPartner | null>(null);
  const [form, setForm] = useState<PartnerForm>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [policyFormOpen, setPolicyFormOpen] = useState(false);
  const [detailPolicy, setDetailPolicy] = useState<LaborCommissionPolicy | null>(null);
  const [policyForm, setPolicyForm] = useState<PolicyForm>(emptyPolicyForm);
  const [editingPolicy, setEditingPolicy] = useState<LaborCommissionPolicy | null>(null);
  const [savingPolicy, setSavingPolicy] = useState(false);

  const load = useCallback(async (showLoading = true) => {
    if (!scope) {
      setError('Tài khoản chưa có mã công ty để tải đối tác lao động.');
      setLoading(false);
      setRefreshing(false);
      return;
    }
    if (!canRead) { setLoading(false); setRefreshing(false); return; }
    if (showLoading) setLoading(true);
    try {
      const [partnerRows, policyRows] = await Promise.all([listLaborPartners(scope), listLaborCommissionPolicies(scope)]);
      setPartners(partnerRows);
      setPolicies(policyRows);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không tải được dữ liệu đối tác lao động từ IGen-ERP.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [canRead, scope]);

  useEffect(() => { void load(); }, [load]);

  const partnerCounts = useMemo(() => {
    let active = 0;
    let inactive = 0;
    for (const p of partners) {
      if (p.status === 'active') active += 1;
      else inactive += 1;
    }
    return { all: partners.length, active, inactive };
  }, [partners]);

  const visible = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('vi');
    return partners.filter((partner) => {
      const matchesSearch = !query || `${partner.code} ${partner.name} ${partner.phone} ${partner.email || ''}`.toLocaleLowerCase('vi').includes(query);
      const matchesStatus = statusFilter === 'all' || partner.status === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [partners, search, statusFilter]);

  function openCreate() { setEditing(null); setForm(emptyForm()); setFormOpen(true); }
  function openEdit(partner: LaborPartner) {
    setEditing(partner);
    setForm({
      code: partner.code || '',
      name: partner.name || '',
      phone: partner.phone || '',
      email: partner.email || '',
      taxCode: partner.taxCode || '',
      representative: partner.representative || '',
      address: partner.address || '',
      bankName: partner.bankName || '',
      bankAccountNo: partner.bankAccountNo || '',
      bankAccountName: partner.bankAccountName || '',
      defaultPolicyId: relationId(partner.defaultPolicyId),
      defaultOfficialPolicyId: relationId(partner.defaultOfficialPolicyId),
      defaultSeasonalPolicyId: relationId(partner.defaultSeasonalPolicyId),
      status: partner.status || 'active',
      note: partner.note || '',
    });
    setFormOpen(true);
  }

  async function save() {
    if (!scope || saving) return;
    const input: LaborPartnerInput = {
      ...form,
      code: form.code.trim().toLocaleUpperCase('vi'),
      name: form.name.trim(),
      phone: form.phone.trim(),
      email: form.email.trim().toLocaleLowerCase('vi'),
      taxCode: form.taxCode.trim(),
      representative: form.representative.trim(),
      address: form.address.trim(),
      bankName: form.bankName.trim(),
      bankAccountNo: form.bankAccountNo.trim(),
      bankAccountName: form.bankAccountName.trim(),
      note: form.note.trim(),
    };
    if (!input.code || !input.name || !input.phone) {
      showAppAlert({ title: 'Thiếu thông tin', message: 'Mã, tên và số điện thoại đối tác là bắt buộc.', tone: 'info' });
      return;
    }
    if (input.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)) {
      showAppAlert({ title: 'Email chưa hợp lệ', message: 'Kiểm tra lại địa chỉ email của đối tác.', tone: 'info' });
      return;
    }
    setSaving(true);
    try {
      await saveLaborPartner(scope, input, editing?._id);
      setFormOpen(false);
      await load(false);
    } catch (cause) {
      showAppAlert({ title: 'Không lưu được đối tác', message: cause instanceof Error ? cause.message : 'IGen-ERP từ chối yêu cầu.', tone: 'danger' });
    } finally {
      setSaving(false);
    }
  }

  async function savePolicy() {
    if (!scope || savingPolicy) return;
    const amounts = policyForm.amounts.slice(0, policyForm.maxMonths).map((value) => Number(value.replace(/\D/g, '')));
    const tiers = policyForm.tiers.map((tier) => ({
      minHours: Number(tier.minHours),
      maxHours: tier.maxHours.trim() ? Number(tier.maxHours) : null,
      hourlyRate: Number(tier.hourlyRate.replace(/\D/g, '')),
    }));
    const cutoffDay = Number(policyForm.cutoffDay);
    const minimumWorkerHours = policyForm.minHoursPerWorker.trim() ? Number(policyForm.minHoursPerWorker) : null;
    const maximumWorkerHours = policyForm.maxEligibleHoursPerWorker.trim() ? Number(policyForm.maxEligibleHoursPerWorker) : null;
    const moneyRoundingUnit = Number(policyForm.moneyRoundingUnit.replace(/\D/g, ''));

    if (!policyForm.name.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(policyForm.effectiveFrom)) {
      showAppAlert({ title: 'Thiếu thông tin', message: 'Nhập tên chính sách và ngày hiệu lực theo dạng YYYY-MM-DD.', tone: 'info' });
      return;
    }
    if (policyForm.cycle === 'cutoff_day' && (!Number.isInteger(cutoffDay) || cutoffDay < 1 || cutoffDay > 28)) {
      showAppAlert({ title: 'Ngày chốt kỳ chưa hợp lệ', message: 'Nhập ngày từ 1 đến 28.', tone: 'info' });
      return;
    }
    if (!policyForm.officialEnabled && !policyForm.seasonalEnabled) {
      showAppAlert({ title: 'Chưa chọn cơ chế', message: 'Bật hoa hồng chính thức hoặc thời vụ.', tone: 'info' });
      return;
    }
    if (policyForm.officialEnabled && (policyForm.amounts.slice(0, policyForm.maxMonths).some((value) => !value.trim()) || amounts.some((amount) => !Number.isSafeInteger(amount) || amount < 0))) {
      showAppAlert({ title: 'Thiếu mức hoa hồng', message: 'Nhập số tiền VND cho từng mốc tháng chính thức.', tone: 'info' });
      return;
    }
    if (policyForm.officialEnabled && policyForm.milestoneRules.slice(0, policyForm.maxMonths).some((rule) => rule.eligibilityRule === 'attendance_threshold' && ((rule.minWorkedDays.trim() && (!Number.isInteger(Number(rule.minWorkedDays)) || Number(rule.minWorkedDays) < 0)) || (rule.minWorkedHours.trim() && (!Number.isFinite(Number(rule.minWorkedHours)) || Number(rule.minWorkedHours) < 0))))) {
      showAppAlert({ title: 'Điều kiện chấm công chưa hợp lệ', message: 'Số ngày phải là số nguyên không âm; số giờ phải không âm.', tone: 'info' });
      return;
    }
    if (policyForm.seasonalEnabled && (policyForm.tiers.some((row, index) => !row.minHours.trim() || !row.hourlyRate.trim() || (index < policyForm.tiers.length - 1 && !row.maxHours.trim())) || tiers.some((tier) => !Number.isFinite(tier.minHours) || tier.minHours < 0 || !Number.isSafeInteger(tier.hourlyRate) || tier.hourlyRate < 0 || (tier.maxHours !== null && (!Number.isFinite(tier.maxHours) || tier.maxHours <= tier.minHours))))) {
      showAppAlert({ title: 'Bậc thời vụ chưa hợp lệ', message: 'Kiểm tra giờ bắt đầu, giờ kết thúc và đơn giá của mỗi bậc. Bậc cuối có thể để trống giờ kết thúc.', tone: 'info' });
      return;
    }
    if (policyForm.seasonalEnabled && ((minimumWorkerHours !== null && (!Number.isFinite(minimumWorkerHours) || minimumWorkerHours < 0)) || (maximumWorkerHours !== null && (!Number.isFinite(maximumWorkerHours) || maximumWorkerHours < 0)) || !Number.isSafeInteger(moneyRoundingUnit) || moneyRoundingUnit < 1)) {
      showAppAlert({ title: 'Cấu hình làm tròn chưa hợp lệ', message: 'Kiểm tra ngưỡng giờ mỗi lao động và đơn vị làm tròn tiền dương.', tone: 'info' });
      return;
    }

    setSavingPolicy(true);
    try {
      const input: Parameters<typeof createLaborCommissionPolicy>[1] = {
        name: policyForm.name.trim(),
        effectiveFrom: policyForm.effectiveFrom,
        settlementCycle: { type: policyForm.cycle, cutoffDay: policyForm.cycle === 'cutoff_day' ? cutoffDay : null },
        official: {
          enabled: policyForm.officialEnabled,
          maxMonths: policyForm.officialEnabled ? policyForm.maxMonths : null,
          milestones: policyForm.officialEnabled
            ? amounts.map((amount, index) => {
                const rule = policyForm.milestoneRules[index] || { eligibilityRule: 'contract_active' as const, minWorkedDays: '', minWorkedHours: '' };
                return {
                  month: (index + 1) as 1 | 2 | 3,
                  amount,
                  eligibilityRule: rule.eligibilityRule,
                  minWorkedDays: rule.eligibilityRule === 'attendance_threshold' && rule.minWorkedDays.trim() ? Number(rule.minWorkedDays) : null,
                  minWorkedHours: rule.eligibilityRule === 'attendance_threshold' && rule.minWorkedHours.trim() ? Number(rule.minWorkedHours) : null,
                };
              })
            : [],
        },
        seasonal: {
          enabled: policyForm.seasonalEnabled,
          aggregationScope: policyForm.seasonalEnabled ? policyForm.aggregationScope : null,
          tierMode: policyForm.seasonalEnabled ? policyForm.tierMode : null,
          minHoursPerWorker: policyForm.seasonalEnabled ? minimumWorkerHours : null,
          maxEligibleHoursPerWorker: policyForm.seasonalEnabled ? maximumWorkerHours : null,
          hourRounding: { unitMinutes: policyForm.hourRoundingUnit, mode: policyForm.hourRoundingMode },
          moneyRounding: { unitVnd: policyForm.seasonalEnabled ? moneyRoundingUnit : 1, mode: policyForm.moneyRoundingMode },
          tiers: policyForm.seasonalEnabled ? tiers : [],
        },
      };
      if (editingPolicy) await updateLaborCommissionPolicy(scope, editingPolicy._id, input);
      else await createLaborCommissionPolicy(scope, input);
      setPolicyFormOpen(false);
      setEditingPolicy(null);
      setPolicyForm(emptyPolicyForm());
      await load(false);
    } catch (cause) {
      showAppAlert({ title: 'Không lưu được chính sách', message: cause instanceof Error ? cause.message : 'IGen-ERP từ chối yêu cầu.', tone: 'danger' });
    } finally {
      setSavingPolicy(false);
    }
  }

  function openPolicyEdit(policy: LaborCommissionPolicy) {
    setEditingPolicy(policy);
    setPolicyForm({
      name: policy.name,
      effectiveFrom: policy.effectiveFrom.slice(0, 10),
      cycle: policy.settlementCycle?.type || 'calendar_month',
      cutoffDay: policy.settlementCycle?.cutoffDay == null ? '' : String(policy.settlementCycle.cutoffDay),
      officialEnabled: policy.official.enabled,
      maxMonths: (policy.official.maxMonths || Math.max(1, policy.official.milestones?.length || 1)) as 1 | 2 | 3,
      amounts: policy.official.milestones?.map((item) => formatVndInput(item.amount)) || [''],
      milestoneRules: Array.from({ length: 3 }, (_, index) => {
        const item = policy.official.milestones?.[index];
        return {
          eligibilityRule: item?.eligibilityRule || 'contract_active',
          minWorkedDays: item?.minWorkedDays == null ? '' : String(item.minWorkedDays),
          minWorkedHours: item?.minWorkedHours == null ? '' : String(item.minWorkedHours),
        };
      }),
      seasonalEnabled: policy.seasonal.enabled,
      tierMode: policy.seasonal.tierMode || 'flat',
      aggregationScope: policy.seasonal.aggregationScope || 'partner_period',
      minHoursPerWorker: policy.seasonal.minHoursPerWorker == null ? '' : String(policy.seasonal.minHoursPerWorker),
      maxEligibleHoursPerWorker: policy.seasonal.maxEligibleHoursPerWorker == null ? '' : String(policy.seasonal.maxEligibleHoursPerWorker),
      hourRoundingUnit: policy.seasonal.hourRounding?.unitMinutes || 1,
      hourRoundingMode: policy.seasonal.hourRounding?.mode || 'nearest',
      moneyRoundingUnit: formatVndInput(policy.seasonal.moneyRounding?.unitVnd || 1),
      moneyRoundingMode: policy.seasonal.moneyRounding?.mode || 'nearest',
      tiers:
        policy.seasonal.tiers?.map((item) => ({
          minHours: String(item.minHours),
          maxHours: item.maxHours == null ? '' : String(item.maxHours),
          hourlyRate: formatVndInput(item.hourlyRate),
        })) || [{ minHours: '0', maxHours: '', hourlyRate: '' }],
    });
    setPolicyFormOpen(true);
  }

  function confirmRemovePolicy(policy: LaborCommissionPolicy) {
    showHrConfirm({
      title: 'Xóa chính sách hoa hồng?',
      message: `Xóa “${policy.name}”? Chính sách đã được dùng cho nguồn giới thiệu có thể không xóa được.`,
      confirmLabel: 'Xóa',
      onConfirm: async () => {
        if (!scope) return;
        try {
          await removeLaborCommissionPolicy(scope, policy._id);
          setDetailPolicy((current) => (current?._id === policy._id ? null : current));
          await load(false);
        } catch (cause) {
          showAppAlert({ title: 'Không xóa được chính sách', message: cause instanceof Error ? cause.message : 'IGen-ERP từ chối yêu cầu.', tone: 'danger' });
        }
      },
    });
  }

  function changePolicyStatus(policy: LaborCommissionPolicy, action: 'activate' | 'retire') {
    showHrConfirm({
      title: action === 'retire' ? 'Ngừng áp dụng chính sách?' : 'Kích hoạt chính sách?',
      message: action === 'retire' ? `Ngừng áp dụng chính sách ${policy.name}?` : `Kích hoạt chính sách ${policy.name}?`,
      confirmLabel: action === 'retire' ? 'Ngừng áp dụng' : 'Kích hoạt',
      destructive: action === 'retire',
      tone: action === 'retire' ? 'danger' : 'success',
      onConfirm: async () => {
        if (!scope) return;
        try {
          await setLaborCommissionPolicyStatus(scope, policy._id, action);
          setDetailPolicy((current) =>
            current?._id === policy._id
              ? { ...current, status: action === 'retire' ? 'retired' : 'active' }
              : current,
          );
          await load(false);
        } catch (cause) {
          showAppAlert({ title: 'Không cập nhật được', message: cause instanceof Error ? cause.message : 'IGen-ERP từ chối yêu cầu.', tone: 'danger' });
        }
      },
    });
  }

  function confirmRemove(partner: LaborPartner) {
    showHrConfirm({
      title: 'Xóa đối tác lao động?',
      message: `Xóa ${partner.name}? Đối tác có nguồn giới thiệu đang chờ hoặc hiệu lực sẽ không thể xóa.`,
      confirmLabel: 'Xóa',
      onConfirm: async () => {
        if (!scope) return;
        try {
          await removeLaborPartner(scope, partner._id);
          setDetail((current) => (current?._id === partner._id ? null : current));
          await load(false);
        } catch (cause) {
          showAppAlert({ title: 'Không xóa được', message: cause instanceof Error ? cause.message : 'IGen-ERP từ chối yêu cầu.', tone: 'danger' });
        }
      },
    });
  }

  const activePolicies = policies.filter((policy) => policy.status === 'active');
  const policyOptions = (filterKind: 'all' | 'official' | 'seasonal') => [
    { value: '', label: 'Không gắn chính sách' },
    ...activePolicies
      .filter((p) => (filterKind === 'all' ? true : filterKind === 'official' ? p.official.enabled : p.seasonal.enabled))
      .map((p) => ({ value: p._id, label: `${p.name} (v${p.version})`, subtitle: `Hiệu lực từ ${p.effectiveFrom.slice(0, 10)}` })),
  ];
  const policyLabelById = (value: LaborPartner['defaultPolicyId']) => {
    const id = relationId(value);
    return policies.find((item) => item._id === id)?.name;
  };

  const bottomPad = Math.max(insets.bottom, 20) + 84;

  if (!canRead) {
    return (
      <View style={styles.permissionState}>
        <UsersRound size={28} color={colors.primary} />
        <Text style={styles.permissionTitle}>Chưa có quyền xem đối tác lao động</Text>
        <Text style={styles.permissionCopy}>Cần quyền labor-partner:read hoặc labor-partner:manage.</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View pointerEvents="none" style={styles.topZoneBackdrop}>
        <Svg width="100%" height="100%" viewBox="0 0 360 96" preserveAspectRatio="none">
          <Defs>
            <LinearGradient id="lpTopBg" x1="0" y1="0" x2="0.15" y2="1">
              <Stop offset="0" stopColor="#D8EFFC" stopOpacity="1" />
              <Stop offset="0.45" stopColor="#EAF3FC" stopOpacity="1" />
              <Stop offset="1" stopColor="#F5FAFE" stopOpacity="1" />
            </LinearGradient>
            <RadialGradient id="lpGlowTR" cx="86%" cy="10%" rx="52%" ry="42%">
              <Stop offset="0" stopColor="#8FD3FA" stopOpacity="0.48" />
              <Stop offset="1" stopColor="#8FD3FA" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width="360" height="96" fill="url(#lpTopBg)" />
          <Rect x="0" y="0" width="360" height="96" fill="url(#lpGlowTR)" />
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
        items={laborPartnerSections}
        activeKey={tab}
        transition={sectionTransition}
        onChange={setTab}
        modalTitle="Chọn mục Đối tác lao động"
        style={styles.switcherBarWrap}
      />

      <Animated.View style={[{ flex: 1 }, sectionTransition.animatedStyle]}>
        {(tab === 'partners' || tab === 'policies') && (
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
            {tab === 'partners' ? (
              <>
                <View style={styles.searchRow}>
                  <View style={styles.searchBox}>
                    <Search size={16} strokeWidth={1.6} color="#94A3B8" />
                    <TextInput
                      value={search}
                      onChangeText={setSearch}
                      placeholder="Tìm mã, tên hoặc số điện thoại..."
                      placeholderTextColor="#94A3B8"
                      style={styles.searchInput}
                    />
                    {search ? (
                      <Pressable onPress={() => setSearch('')} hitSlop={8}>
                        <X size={14} color="#94A3B8" />
                      </Pressable>
                    ) : null}
                  </View>
                </View>

                <CenteringChipBar
                  items={[
                    { key: 'all', label: `Tất cả (${partnerCounts.all})` },
                    { key: 'active', label: `Đang hoạt động (${partnerCounts.active})` },
                    { key: 'inactive', label: `Ngừng hoạt động (${partnerCounts.inactive})` },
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
                      {visible.map((partner) => {
                        const offPolicy = policyLabelById(partner.defaultOfficialPolicyId) || policyLabelById(partner.defaultPolicyId);
                        const seaPolicy = policyLabelById(partner.defaultSeasonalPolicyId) || policyLabelById(partner.defaultPolicyId);
                        return (
                          <Pressable
                            key={partner._id}
                            onPress={() => setDetail(partner)}
                            style={({ pressed }) => [styles.cleanRow, pressed && styles.cleanRowPressed]}
                          >
                            <View style={styles.avatarCircle}>
                              <Text style={styles.avatarCircleText}>{getInitials(partner.name)}</Text>
                            </View>
                            <View style={styles.cleanRowBody}>
                              <Text numberOfLines={1} ellipsizeMode="tail" style={styles.cleanTitleLine}>
                                <Text style={styles.rowTitle}>{partner.name}</Text>
                                <Text style={styles.rowKindMuted}> · {partner.code}</Text>
                              </Text>
                              <Text numberOfLines={1} style={styles.subMeta}>
                                {partner.phone} · {partner.referralSummary?.active || 0} hiệu lực · {partner.referralSummary?.total || 0} tổng nguồn
                              </Text>
                              {offPolicy || seaPolicy ? (
                                <Text numberOfLines={1} style={styles.subMeta}>
                                  {offPolicy ? `CT: ${offPolicy}` : ''}{offPolicy && seaPolicy ? ' · ' : ''}{seaPolicy ? `TV: ${seaPolicy}` : ''}
                                </Text>
                              ) : null}
                              <StatusBadge
                                label={partner.status === 'active' ? 'Đang hoạt động' : 'Ngừng hoạt động'}
                                tone={partner.status === 'active' ? 'success' : 'neutral'}
                                style={{ marginTop: 4 }}
                              />
                            </View>
                          </Pressable>
                        );
                      })}
                    </View>
                  ) : !error ? (
                    <IgenWorkerEmptyState
                      message={search ? 'Không tìm thấy đối tác phù hợp.' : 'Chưa có đối tác lao động nào.'}
                    />
                  ) : null}
                </AnimatedFilterContent>
              </>
            ) : (
              <>
                {error ? <PopupError error={error} onRetry={() => void load()} /> : null}
                {loading ? (
                  <CenteredPageLoader />
                ) : policies.length > 0 ? (
                  <View style={styles.listFlat}>
                    {policies.map((policy) => {
                      const stColor = policy.status === 'active' ? '#16885A' : policy.status === 'draft' ? '#B45309' : '#64748B';
                      const stLabel = policy.status === 'active' ? 'Đang dùng' : policy.status === 'draft' ? 'Bản nháp' : 'Đã ngừng';
                      return (
                        <Pressable
                          key={policy._id}
                          onPress={() => setDetailPolicy(policy)}
                          style={({ pressed }) => [styles.cleanRow, pressed && styles.cleanRowPressed]}
                        >
                          <View style={styles.cleanRowBody}>
                            <Text numberOfLines={1} style={styles.cleanTitleLine}>
                              <Text style={styles.rowTitle}>{policy.name}</Text>
                              <Text style={styles.rowKindMuted}> · v{policy.version}</Text>
                            </Text>
                            <Text numberOfLines={1} style={styles.subMeta}>
                              Hiệu lực từ {policy.effectiveFrom.slice(0, 10)} · {policy.official.enabled ? 'Chính thức' : ''}{policy.official.enabled && policy.seasonal.enabled ? ' & ' : ''}{policy.seasonal.enabled ? 'Thời vụ' : ''}
                            </Text>
                            <StatusBadge label={stLabel} tone={toneFromColor(stColor)} style={{ marginTop: 4 }} />
                          </View>
                        </Pressable>
                      );
                    })}
                  </View>
                ) : !error ? (
                  <IgenWorkerEmptyState message="Chưa có chính sách hoa hồng nào." />
                ) : null}
              </>
            )}
          </ScrollView>
        )}

        {scope && (tab === 'referrals' || tab === 'kpi' || tab === 'settlements') ? (
          <LaborPartnerActivities
            scope={scope}
            partners={partners}
            policies={policies}
            initialTab={tab}
            canManage={canManage}
            canManageSettlements={canManageSettlements}
            canPayout={canPayout}
          />
        ) : null}
      </Animated.View>

      {tab === 'partners' && canManage ? <HrFab onPress={openCreate} label="Thêm đối tác" /> : null}
      {tab === 'policies' && canManagePolicies ? (
        <HrFab
          onPress={() => {
            setEditingPolicy(null);
            setPolicyForm(emptyPolicyForm());
            setPolicyFormOpen(true);
          }}
          label="Tạo chính sách"
        />
      ) : null}

      <FullScreenFormModal
        visible={Boolean(detail)}
        title={detail?.name || 'Hồ sơ đối tác'}
        onClose={() => setDetail(null)}
        menuItems={
          detail && canManage
            ? [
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
        {detail ? (
          <View style={{ paddingBottom: 16 }}>
            <HrFormSectionTitle title="Thông tin đối tác" />
            <InfoRow label="Mã đối tác" value={detail.code || '—'} />
            <InfoRow label="Trạng thái" value={detail.status === 'active' ? 'Đang hoạt động' : 'Ngừng hoạt động'} />
            <InfoRow label="Số điện thoại" value={detail.phone || '—'} />
            {detail.email ? <InfoRow label="Email" value={detail.email} /> : null}
            {detail.taxCode ? <InfoRow label="Mã số thuế" value={detail.taxCode} /> : null}
            {detail.representative ? <InfoRow label="Người đại diện" value={detail.representative} /> : null}
            {detail.address ? <InfoRow label="Địa chỉ" value={detail.address} /> : null}

            <HrFormSectionTitle title="Chính sách mặc định" style={{ marginTop: 18 }} />
            <InfoRow
              label="Chính sách chính thức"
              value={policyLabelById(detail.defaultOfficialPolicyId) || policyLabelById(detail.defaultPolicyId) || 'Chưa gắn'}
            />
            <InfoRow
              label="Chính sách thời vụ"
              value={policyLabelById(detail.defaultSeasonalPolicyId) || policyLabelById(detail.defaultPolicyId) || 'Chưa gắn'}
            />

            {detail.bankName || detail.bankAccountNo || detail.bankAccountName ? (
              <>
                <HrFormSectionTitle title="Tài khoản nhận chi trả" style={{ marginTop: 18 }} />
                {detail.bankName ? <InfoRow label="Ngân hàng" value={detail.bankName} /> : null}
                {detail.bankAccountNo ? <InfoRow label="Số tài khoản" value={detail.bankAccountNo} /> : null}
                {detail.bankAccountName ? <InfoRow label="Tên chủ tài khoản" value={detail.bankAccountName} /> : null}
              </>
            ) : null}

            <HrFormSectionTitle title="Nguồn giới thiệu" style={{ marginTop: 18 }} />
            <InfoRow label="Đang hiệu lực" value={String(detail.referralSummary?.active || 0)} />
            {typeof detail.referralSummary?.pending === 'number' ? (
              <InfoRow label="Đang chờ" value={String(detail.referralSummary.pending)} />
            ) : null}
            <InfoRow label="Tổng nguồn" value={String(detail.referralSummary?.total || 0)} />

            {detail.note ? (
              <>
                <HrFormSectionTitle title="Ghi chú" style={{ marginTop: 18 }} />
                <Text style={styles.detailNote}>{detail.note}</Text>
              </>
            ) : null}
          </View>
        ) : null}
      </FullScreenFormModal>

      <FullScreenFormModal
        visible={formOpen}
        title={editing ? 'Sửa đối tác lao động' : 'Thêm đối tác lao động'}
        cancelLabel="Hủy"
        onSave={() => void save()}
        saving={saving}
        onClose={() => { if (!saving) setFormOpen(false); }}
      >
        <View style={{ paddingBottom: 16 }}>
          <HrFormSectionTitle title="Thông tin đối tác" />
          <HrFormInputRow
            label="Mã đối tác *"
            value={form.code}
            onChangeText={(code) => setForm((current) => ({ ...current, code }))}
            placeholder="Ví dụ: DT001"
            autoCapitalize="characters"
            editable={!editing}
          />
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
          <HrFormInputRow
            label="Mã số thuế"
            value={form.taxCode}
            onChangeText={(taxCode) => setForm((current) => ({ ...current, taxCode }))}
            placeholder="Nhập mã số thuế"
          />
          <HrFormInputRow
            label="Người đại diện"
            value={form.representative}
            onChangeText={(representative) => setForm((current) => ({ ...current, representative }))}
            placeholder="Nhập người đại diện"
          />
          <HrFormInputRow
            label="Địa chỉ"
            value={form.address}
            onChangeText={(address) => setForm((current) => ({ ...current, address }))}
            placeholder="Nhập địa chỉ"
          />
          <HrFormSelectRow
            label="Trạng thái"
            sheetTitle="Chọn trạng thái"
            value={form.status}
            options={[
              { value: 'active', label: 'Đang hoạt động' },
              { value: 'inactive', label: 'Ngừng hoạt động' },
            ]}
            onSelect={(value) => setForm((current) => ({ ...current, status: value as 'active' | 'inactive' }))}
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
            last
          />

          <HrFormSectionTitle title="Chính sách hoa hồng" style={{ marginTop: 18 }} />
          <HrFormSelectRow
            label="Chính sách mặc định"
            sheetTitle="Chọn chính sách mặc định"
            value={form.defaultPolicyId}
            options={policyOptions('all')}
            onSelect={(value) => setForm((current) => ({ ...current, defaultPolicyId: value }))}
          />
          <HrFormSelectRow
            label="Lao động chính thức"
            sheetTitle="Chọn chính sách chính thức"
            value={form.defaultOfficialPolicyId}
            options={policyOptions('official')}
            onSelect={(value) => setForm((current) => ({ ...current, defaultOfficialPolicyId: value }))}
          />
          <HrFormSelectRow
            label="Lao động thời vụ"
            sheetTitle="Chọn chính sách thời vụ"
            value={form.defaultSeasonalPolicyId}
            options={policyOptions('seasonal')}
            onSelect={(value) => setForm((current) => ({ ...current, defaultSeasonalPolicyId: value }))}
          />
          <HrFormInputRow
            label="Ghi chú"
            value={form.note}
            onChangeText={(note) => setForm((current) => ({ ...current, note }))}
            placeholder="Nhập ghi chú (nếu có)"
            multiline
            last
          />
        </View>
      </FullScreenFormModal>

      <FullScreenFormModal
        visible={Boolean(detailPolicy)}
        title={detailPolicy?.name || 'Chi tiết chính sách'}
        onClose={() => setDetailPolicy(null)}
        menuItems={
          detailPolicy && canManagePolicies
            ? [
                {
                  key: 'edit',
                  label: 'Chỉnh sửa chính sách',
                  icon: <HrEditIcon size={20} />,
                  onPress: () => {
                    const target = detailPolicy;
                    setDetailPolicy(null);
                    openPolicyEdit(target);
                  },
                },
                {
                  key: 'toggle-status',
                  label:
                    detailPolicy.status === 'active'
                      ? 'Ngừng áp dụng'
                      : detailPolicy.status === 'retired'
                        ? 'Dùng lại'
                        : 'Kích hoạt',
                  icon:
                    detailPolicy.status === 'active' ? (
                      <PauseCircle size={19} color="#64748B" />
                    ) : (
                      <PlayCircle size={19} color="#16885A" />
                    ),
                  onPress: () =>
                    changePolicyStatus(
                      detailPolicy,
                      detailPolicy.status === 'active' ? 'retire' : 'activate',
                    ),
                },
                {
                  key: 'delete',
                  label: 'Xóa chính sách',
                  icon: <HrTrashIcon size={20} />,
                  destructive: true,
                  onPress: () => confirmRemovePolicy(detailPolicy),
                },
              ]
            : undefined
        }
      >
        {detailPolicy ? (
          <View style={{ paddingBottom: 16 }}>
            <HrFormSectionTitle title="Thông tin chung" />
            <InfoRow label="Phiên bản" value={`v${detailPolicy.version}`} />
            <InfoRow
              label="Trạng thái"
              value={
                detailPolicy.status === 'active'
                  ? 'Đang dùng'
                  : detailPolicy.status === 'draft'
                    ? 'Bản nháp'
                    : 'Đã ngừng'
              }
            />
            <InfoRow label="Hiệu lực từ" value={detailPolicy.effectiveFrom.slice(0, 10)} />
            <InfoRow
              label="Chu kỳ chốt"
              value={
                detailPolicy.settlementCycle?.type === 'cutoff_day'
                  ? `Chốt ngày ${detailPolicy.settlementCycle.cutoffDay || 25}`
                  : 'Theo tháng dương lịch'
              }
            />

            {detailPolicy.official.enabled ? (
              <>
                <HrFormSectionTitle title="Hoa hồng chính thức" style={{ marginTop: 18 }} />
                <InfoRow
                  label="Số tháng tối đa"
                  value={`${detailPolicy.official.maxMonths || detailPolicy.official.milestones?.length || 1} tháng`}
                />
                {(detailPolicy.official.milestones || []).map((m) => (
                  <InfoRow
                    key={m.month}
                    label={`Mốc tháng ${m.month}`}
                    value={`${formatVndInput(m.amount)} đ`}
                  />
                ))}
              </>
            ) : null}

            {detailPolicy.seasonal.enabled ? (
              <>
                <HrFormSectionTitle title="Hoa hồng thời vụ" style={{ marginTop: 18 }} />
                <InfoRow
                  label="Kiểu tính bậc"
                  value={detailPolicy.seasonal.tierMode === 'progressive' ? 'Lũy tiến' : 'Đồng giá theo bậc'}
                />
                <InfoRow
                  label="Phạm vi gom giờ"
                  value={
                    detailPolicy.seasonal.aggregationScope === 'partner_project_period'
                      ? 'Theo đối tác & dự án'
                      : 'Theo đối tác trong kỳ'
                  }
                />
                {(detailPolicy.seasonal.tiers || []).map((tier, idx) => (
                  <InfoRow
                    key={`${tier.minHours}-${idx}`}
                    label={`${tier.minHours} - ${tier.maxHours ?? 'trở lên'} giờ`}
                    value={`${formatVndInput(tier.hourlyRate)} đ/giờ`}
                  />
                ))}
              </>
            ) : null}
          </View>
        ) : null}
      </FullScreenFormModal>

      <FullScreenFormModal
        visible={policyFormOpen}
        title={editingPolicy ? 'Sửa chính sách hoa hồng' : 'Tạo chính sách hoa hồng'}
        cancelLabel="Hủy"
        onSave={() => void savePolicy()}
        saving={savingPolicy}
        onClose={() => { if (!savingPolicy) { setPolicyFormOpen(false); setEditingPolicy(null); } }}
      >
        <View style={{ paddingBottom: 16 }}>
          <HrFormSectionTitle title="Thông tin chung" />
          <HrFormInputRow
            label="Tên chính sách *"
            value={policyForm.name}
            onChangeText={(name) => setPolicyForm((current) => ({ ...current, name }))}
            placeholder="Nhập tên chính sách"
          />
          <HrFormDateRow
            label="Ngày hiệu lực *"
            mode="date"
            value={policyForm.effectiveFrom}
            onChange={(effectiveFrom) => setPolicyForm((current) => ({ ...current, effectiveFrom }))}
            placeholder="Chọn ngày hiệu lực"
          />
          <HrFormSelectRow
            label="Chu kỳ chốt đối soát"
            sheetTitle="Chọn chu kỳ chốt"
            value={policyForm.cycle}
            options={[
              { value: 'calendar_month', label: 'Tháng dương lịch' },
              { value: 'cutoff_day', label: 'Ngày chốt cố định' },
            ]}
            onSelect={(value) => setPolicyForm((current) => ({ ...current, cycle: value as 'calendar_month' | 'cutoff_day' }))}
            last={policyForm.cycle !== 'cutoff_day'}
          />
          {policyForm.cycle === 'cutoff_day' ? (
            <HrFormInputRow
              label="Ngày chốt (1–28) *"
              value={policyForm.cutoffDay}
              onChangeText={(cutoffDay) => setPolicyForm((current) => ({ ...current, cutoffDay }))}
              placeholder="Ví dụ: 25"
              keyboardType="number-pad"
              last
            />
          ) : null}

          <HrFormSectionTitle title="Hoa hồng lao động chính thức" style={{ marginTop: 18 }} />
          <HrFormSwitchRow
            label="Bật hoa hồng chính thức"
            value={policyForm.officialEnabled}
            onValueChange={(officialEnabled) => setPolicyForm((current) => ({ ...current, officialEnabled }))}
            last={!policyForm.officialEnabled}
          />
          {policyForm.officialEnabled ? (
            <>
              <HrFormSelectRow
                label="Số mốc tháng"
                sheetTitle="Chọn số mốc tháng"
                value={String(policyForm.maxMonths)}
                options={[
                  { value: '1', label: '1 tháng' },
                  { value: '2', label: '2 tháng' },
                  { value: '3', label: '3 tháng' },
                ]}
                onSelect={(val) => {
                  const months = Number(val) as 1 | 2 | 3;
                  setPolicyForm((current) => ({
                    ...current,
                    maxMonths: months,
                    amounts: Array.from({ length: months }, (_, i) => current.amounts[i] || ''),
                  }));
                }}
              />
              {policyForm.amounts.slice(0, policyForm.maxMonths).map((amount, index) => (
                <View key={`ms-${index}`}>
                  <HrFormInputRow
                    label={`Hoa hồng mốc tháng ${index + 1} (VND) *`}
                    value={amount}
                    onChangeText={(value) =>
                      setPolicyForm((current) => ({
                        ...current,
                        amounts: current.amounts.map((old, i) => (i === index ? formatVndInput(value) : old)),
                      }))
                    }
                    placeholder="0"
                    keyboardType="number-pad"
                  />
                  <HrFormSelectRow
                    label={`Điều kiện mốc tháng ${index + 1}`}
                    sheetTitle={`Điều kiện mốc tháng ${index + 1}`}
                    value={policyForm.milestoneRules[index]?.eligibilityRule || 'contract_active'}
                    options={[
                      { value: 'contract_active', label: 'Hợp đồng còn hiệu lực' },
                      { value: 'manual_confirmation', label: 'Xác nhận thủ công' },
                      { value: 'attendance_threshold', label: 'Ngưỡng chấm công' },
                    ]}
                    onSelect={(val) =>
                      setPolicyForm((current) => ({
                        ...current,
                        milestoneRules: current.milestoneRules.map((rule, rIdx) =>
                          rIdx === index ? { ...rule, eligibilityRule: val as 'contract_active' | 'manual_confirmation' | 'attendance_threshold' } : rule,
                        ),
                      }))
                    }
                    last={index === policyForm.maxMonths - 1 && policyForm.milestoneRules[index]?.eligibilityRule !== 'attendance_threshold'}
                  />
                  {policyForm.milestoneRules[index]?.eligibilityRule === 'attendance_threshold' ? (
                    <>
                      <HrFormInputRow
                        label="Số ngày làm tối thiểu"
                        value={policyForm.milestoneRules[index]?.minWorkedDays || ''}
                        onChangeText={(value) =>
                          setPolicyForm((current) => ({
                            ...current,
                            milestoneRules: current.milestoneRules.map((rule, rIdx) =>
                              rIdx === index ? { ...rule, minWorkedDays: value } : rule,
                            ),
                          }))
                        }
                        keyboardType="number-pad"
                      />
                      <HrFormInputRow
                        label="Số giờ làm tối thiểu"
                        value={policyForm.milestoneRules[index]?.minWorkedHours || ''}
                        onChangeText={(value) =>
                          setPolicyForm((current) => ({
                            ...current,
                            milestoneRules: current.milestoneRules.map((rule, rIdx) =>
                              rIdx === index ? { ...rule, minWorkedHours: value } : rule,
                            ),
                          }))
                        }
                        keyboardType="decimal-pad"
                        last={index === policyForm.maxMonths - 1}
                      />
                    </>
                  ) : null}
                </View>
              ))}
            </>
          ) : null}

          <HrFormSectionTitle title="Hoa hồng lao động thời vụ" style={{ marginTop: 18 }} />
          <HrFormSwitchRow
            label="Bật hoa hồng thời vụ"
            value={policyForm.seasonalEnabled}
            onValueChange={(seasonalEnabled) => setPolicyForm((current) => ({ ...current, seasonalEnabled }))}
            last={!policyForm.seasonalEnabled}
          />
          {policyForm.seasonalEnabled ? (
            <>
              <HrFormSelectRow
                label="Cách tính bậc"
                sheetTitle="Chọn cách tính bậc"
                value={policyForm.tierMode}
                options={[
                  { value: 'flat', label: 'Một bậc' },
                  { value: 'progressive', label: 'Lũy tiến' },
                ]}
                onSelect={(val) => setPolicyForm((current) => ({ ...current, tierMode: val as 'flat' | 'progressive' }))}
              />
              <HrFormSelectRow
                label="Phạm vi cộng giờ"
                sheetTitle="Chọn phạm vi cộng giờ"
                value={policyForm.aggregationScope}
                options={[
                  { value: 'partner_period', label: 'Cộng toàn kỳ của đối tác' },
                  { value: 'partner_project_period', label: 'Theo dự án và kỳ' },
                ]}
                onSelect={(val) => setPolicyForm((current) => ({ ...current, aggregationScope: val as 'partner_period' | 'partner_project_period' }))}
              />
              <HrFormInputRow
                label="Giờ tối thiểu mỗi lao động"
                value={policyForm.minHoursPerWorker}
                onChangeText={(minHoursPerWorker) => setPolicyForm((current) => ({ ...current, minHoursPerWorker }))}
                placeholder="Để trống nếu không áp dụng"
                keyboardType="decimal-pad"
              />
              <HrFormInputRow
                label="Giờ tối đa mỗi lao động"
                value={policyForm.maxEligibleHoursPerWorker}
                onChangeText={(maxEligibleHoursPerWorker) => setPolicyForm((current) => ({ ...current, maxEligibleHoursPerWorker }))}
                placeholder="Để trống nếu không giới hạn"
                keyboardType="decimal-pad"
              />
              <HrFormSelectRow
                label="Đơn vị làm tròn giờ"
                sheetTitle="Chọn đơn vị làm tròn giờ"
                value={String(policyForm.hourRoundingUnit)}
                options={[1, 5, 15, 30, 60].map((u) => ({ value: String(u), label: `${u} phút` }))}
                onSelect={(val) => setPolicyForm((current) => ({ ...current, hourRoundingUnit: Number(val) as 1 | 5 | 15 | 30 | 60 }))}
              />
              <HrFormSelectRow
                label="Kiểu làm tròn giờ"
                sheetTitle="Chọn kiểu làm tròn giờ"
                value={policyForm.hourRoundingMode}
                options={[
                  { value: 'floor', label: 'Làm xuống' },
                  { value: 'nearest', label: 'Gần nhất' },
                  { value: 'ceil', label: 'Làm lên' },
                ]}
                onSelect={(val) => setPolicyForm((current) => ({ ...current, hourRoundingMode: val as 'floor' | 'nearest' | 'ceil' }))}
              />
              <HrFormInputRow
                label="Đơn vị làm tròn tiền (VND)"
                value={policyForm.moneyRoundingUnit}
                onChangeText={(moneyRoundingUnit) => setPolicyForm((current) => ({ ...current, moneyRoundingUnit: formatVndInput(moneyRoundingUnit) }))}
                keyboardType="number-pad"
              />
              <HrFormSelectRow
                label="Kiểu làm tròn tiền"
                sheetTitle="Chọn kiểu làm tròn tiền"
                value={policyForm.moneyRoundingMode}
                options={[
                  { value: 'floor', label: 'Làm xuống' },
                  { value: 'nearest', label: 'Gần nhất' },
                  { value: 'ceil', label: 'Làm lên' },
                ]}
                onSelect={(val) => setPolicyForm((current) => ({ ...current, moneyRoundingMode: val as 'floor' | 'nearest' | 'ceil' }))}
              />
              {policyForm.tiers.map((tier, index) => (
                <View key={index} style={styles.tierBlock}>
                  <Text style={styles.tierBlockTitle}>
                    Bậc {index + 1}{index === policyForm.tiers.length - 1 ? ' (bậc cuối có thể để trống Đến giờ)' : ''}
                  </Text>
                  <HrFormInputRow
                    label="Từ giờ"
                    value={tier.minHours}
                    onChangeText={(value) =>
                      setPolicyForm((current) => ({
                        ...current,
                        tiers: current.tiers.map((old, i) => (i === index ? { ...old, minHours: value } : old)),
                      }))
                    }
                    keyboardType="decimal-pad"
                  />
                  <HrFormInputRow
                    label="Đến giờ"
                    value={tier.maxHours}
                    onChangeText={(value) =>
                      setPolicyForm((current) => ({
                        ...current,
                        tiers: current.tiers.map((old, i) => (i === index ? { ...old, maxHours: value } : old)),
                      }))
                    }
                    placeholder="Không giới hạn"
                    keyboardType="decimal-pad"
                  />
                  <HrFormInputRow
                    label="Đơn giá (VND/giờ)"
                    value={tier.hourlyRate}
                    onChangeText={(value) =>
                      setPolicyForm((current) => ({
                        ...current,
                        tiers: current.tiers.map((old, i) => (i === index ? { ...old, hourlyRate: formatVndInput(value) } : old)),
                      }))
                    }
                    keyboardType="number-pad"
                    last
                  />
                </View>
              ))}
              <Pressable
                onPress={() => setPolicyForm((current) => ({ ...current, tiers: [...current.tiers, { minHours: '', maxHours: '', hourlyRate: '' }] }))}
                style={styles.addTierBtn}
              >
                <Plus size={15} color={colors.primary} />
                <Text style={styles.addTierText}>Thêm bậc giờ</Text>
              </Pressable>
            </>
          ) : null}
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
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#EEF2F7' },
  infoLabel: { color: '#64748B', fontSize: 13.5, fontWeight: '400' },
  infoValue: { flex: 1, textAlign: 'right', color: '#0F172A', fontSize: 13.5, fontWeight: '500' },
  detailNote: { color: '#334155', fontSize: 13.5, lineHeight: 20, paddingVertical: 10 },
  policyBottomRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 2 },
  policyQuickActions: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  policyActionPrimary: { color: colors.primary, fontSize: 12.5, fontWeight: '400' },
  policyActionMuted: { color: '#64748B', fontSize: 12.5, fontWeight: '400' },
  policyActionDanger: { color: '#DC2626', fontSize: 12.5, fontWeight: '400' },
  tierBlock: { marginTop: 10, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#EEF2F7' },
  tierBlockTitle: { color: '#334155', fontSize: 13, fontWeight: '500', marginBottom: 4 },
  addTierBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 12, paddingVertical: 11, borderRadius: 12, borderWidth: 1, borderColor: '#DCE5F2', backgroundColor: '#F8FAFC' },
  addTierText: { color: colors.primary, fontSize: 13, fontWeight: '500' },
});
