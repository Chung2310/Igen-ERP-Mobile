import { FILE_UPLOAD_COLOR, fileUploadStyles } from '@/theme/fileUpload';
import { CenteredPageLoader } from '@/components/BrandLoader';
import { AnimatedFilterContent, CenteringChipBar } from '@/components/CenteringChipBar';
import { IgenWorkerEmptyState } from '@/components/EmptyStateIllustration';
import { FullScreenFormModal, type FullScreenHeaderMenuItem } from '@/components/FullScreenFormModal';
import { PopupError } from '@/components/PopupError';
import { withAppLockSuspended } from '@/core/auth/appLockSuspension';
import { HrTrashIcon } from '@/features/hr/components/HrActionIcons';
import { showAppAlert, showHrConfirm } from '@/features/hr/components/HrConfirmModal';
import { HrFab } from '@/features/hr/components/HrFab';
import {
  HrFormDateRow,
  HrFormInputRow,
  HrFormSectionTitle,
  HrFormSelectRow,
} from '@/features/hr/components/HrFormFields';
import {
  calculateLaborSettlement,
  createLaborAdjustment,
  createLaborPayout,
  createLaborReferral,
  exportLaborCommissionReport,
  getLaborPartnerOverview,
  getLaborSettlement,
  laborSettlementAction,
  listLaborKpi,
  listLaborReferrals,
  listLaborSettlements,
  listLaborWorkers,
  reverseLaborPayout,
  saveLaborKpi,
  updateLaborReferralStatus,
  type LaborCommissionPolicy,
  type LaborKpiRow,
  type LaborPartner,
  type LaborReferral,
  type LaborSettlement,
  type LaborSettlementDetail,
  type LaborWorker,
} from '@/features/laborPartnersApi';
import { saveExport } from '@/features/quotation/fileExport';
import { colors } from '@/theme/colors';
import * as DocumentPicker from 'expo-document-picker';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  FileUp,
  RotateCcw,
  SlidersHorizontal,
  Wallet,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

type Scope = { companyCode: string; branchId?: string };
type ActivityTab = 'referrals' | 'kpi' | 'settlements';

function SettlementFilterIcon({ size = 16, color = '#475569' }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M4.5 4.75H19.5C20.15 4.75 20.48 5.52 20.04 6L14.2 12.45C13.91 12.77 13.75 13.18 13.75 13.61V18.25L10.25 20V13.61C10.25 13.18 10.09 12.77 9.8 12.45L3.96 6C3.52 5.52 3.85 4.75 4.5 4.75Z"
        fill={color}
        fillOpacity={0.06}
        stroke={color}
        strokeWidth={1.65}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
const monthStart = () => `${today().slice(0, 7)}-01`;

function shiftMonth(isoMonthStart: string, delta: number): string {
  const [y, m] = isoMonthStart.split('-').map(Number);
  const d = new Date(y || 2026, (m || 1) - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}

function formatMonthLabel(isoMonthStart: string): string {
  const [y, m] = isoMonthStart.split('-');
  return `Tháng ${m}/${y}`;
}

function formatSettlementDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:$|T)/.exec(value);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value;
}

const cash = (amount = 0) => {
  const safe = Number.isFinite(Number(amount)) ? Math.round(Number(amount)) : 0;
  const sign = safe < 0 ? '-' : '';
  const digits = Math.abs(safe).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}${digits} đ`;
};

const formatVndInput = (raw: string | number, allowNegative = false) => {
  const text = String(raw ?? '');
  const negative = allowNegative && text.trim().startsWith('-');
  const digits = text.replace(/\D/g, '');
  if (!digits) return negative ? '-' : '';
  return `${negative ? '-' : ''}${digits.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
};

function getInitials(name?: string) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'LĐ';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase();
}

function referralStatusMeta(status: LaborReferral['status']) {
  switch (status) {
    case 'active':
      return { label: 'Đang hiệu lực', color: '#16885A' };
    case 'pending':
      return { label: 'Chờ xác nhận', color: '#B45309' };
    case 'ended':
      return { label: 'Đã kết thúc', color: '#64748B' };
    default:
      return { label: 'Từ chối', color: '#DC2626' };
  }
}

function settlementStatusMeta(status: LaborSettlement['status']) {
  switch (status) {
    case 'paid':
      return { label: 'Đã chi đủ', color: '#16885A' };
    case 'approved':
    case 'partially_paid':
      return { label: status === 'approved' ? 'Đã duyệt' : 'Chi một phần', color: colors.primary };
    case 'calculated':
      return { label: 'Đã tính', color: '#B45309' };
    case 'void':
      return { label: 'Đã hủy', color: '#DC2626' };
    default:
      return { label: 'Nháp', color: '#64748B' };
  }
}

function partnerName(value: LaborSettlement['partnerId']) {
  return typeof value === 'string' ? value : value.name;
}

export function LaborPartnerActivities({
  scope,
  partners,
  policies,
  initialTab,
  canManage,
  canManageSettlements,
  canPayout,
}: {
  scope: Scope;
  partners: LaborPartner[];
  policies: LaborCommissionPolicy[];
  initialTab: ActivityTab;
  canManage: boolean;
  canManageSettlements: boolean;
  canPayout: boolean;
}) {
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<ActivityTab>(initialTab);
  useEffect(() => setTab(initialTab), [initialTab]);

  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  // Referrals
  const [partnerId, setPartnerId] = useState(partners[0]?._id || '');
  const [referrals, setReferrals] = useState<LaborReferral[]>([]);
  const [overview, setOverview] = useState<Awaited<ReturnType<typeof getLaborPartnerOverview>> | null>(null);
  const [workers, setWorkers] = useState<LaborWorker[]>([]);
  const [detailReferral, setDetailReferral] = useState<LaborReferral | null>(null);
  const [referralFormOpen, setReferralFormOpen] = useState(false);
  const [savingReferral, setSavingReferral] = useState(false);
  const [referralForm, setReferralForm] = useState({
    workerId: '',
    policyId: '',
    commissionScheme: 'official_monthly' as 'official_monthly' | 'seasonal_hourly',
    referredAt: today(),
    employmentStartDate: today(),
    effectiveFrom: today(),
    note: '',
  });

  // KPI
  const [month, setMonth] = useState(monthStart());
  const [kpi, setKpi] = useState<LaborKpiRow[]>([]);
  const [editingKpi, setEditingKpi] = useState<LaborKpiRow | null>(null);
  const [kpiTargetInput, setKpiTargetInput] = useState('');
  const [savingKpi, setSavingKpi] = useState(false);

  // Settlements
  const [settlements, setSettlements] = useState<LaborSettlement[]>([]);
  const [settlementPartnerId, setSettlementPartnerId] = useState('');
  const [settlementStatusFilter, setSettlementStatusFilter] = useState<LaborSettlement['status'] | 'all'>('all');
  const [settlementSchemeFilter, setSettlementSchemeFilter] = useState<'official_monthly' | 'seasonal_hourly' | 'all'>('all');
  const [periodStartFilter, setPeriodStartFilter] = useState('');
  const [periodEndFilter, setPeriodEndFilter] = useState('');
  const [filterOpen, setFilterOpen] = useState(false);

  // Calculate Settlement modal
  const [calcOpen, setCalcOpen] = useState(false);
  const [calcPartnerId, setCalcPartnerId] = useState('');
  const [calcReferrals, setCalcReferrals] = useState<LaborReferral[]>([]);
  const [calcLoadingReferrals, setCalcLoadingReferrals] = useState(false);
  const [periodAnchor, setPeriodAnchor] = useState(today());
  const [entryValues, setEntryValues] = useState<Record<string, string>>({});
  const [calculating, setCalculating] = useState(false);

  // Settlement detail & payouts
  const [detail, setDetail] = useState<LaborSettlementDetail | null>(null);
  const [payoutOpen, setPayoutOpen] = useState(false);
  const [payoutAmount, setPayoutAmount] = useState('');
  const [payoutMethod, setPayoutMethod] = useState<'cash' | 'bank_transfer'>('bank_transfer');
  const [payoutReference, setPayoutReference] = useState('');
  const [savingPayout, setSavingPayout] = useState(false);
  const [adjustmentOpen, setAdjustmentOpen] = useState(false);
  const [adjustmentAmount, setAdjustmentAmount] = useState('');
  const [adjustmentReason, setAdjustmentReason] = useState('');
  const [savingAdjustment, setSavingAdjustment] = useState(false);

  const workerById = useMemo(() => new Map(workers.map((w) => [w._id, w])), [workers]);
  const policyById = useMemo(() => new Map(policies.map((p) => [p._id, p])), [policies]);

  const resolveWorkerName = useCallback(
    (value: LaborReferral['workerId']) => {
      if (typeof value !== 'string') return value?.fullName || 'Lao động';
      return workerById.get(value)?.fullName || 'Lao động';
    },
    [workerById],
  );

  const resolvePolicyLabel = useCallback(
    (value: LaborReferral['policyId']) => {
      if (typeof value !== 'string') {
        return value?.name || 'Chính sách';
      }
      const found = policyById.get(value);
      return found?.name || 'Chính sách';
    },
    [policyById],
  );

  const currentPartner = partners.find((item) => item._id === partnerId);
  const activePolicies = useMemo(
    () => policies.filter((item) => item.status === 'active' && (item.official.enabled || item.seasonal.enabled)),
    [policies],
  );
  useEffect(() => {
    if (!partnerId && partners[0]) setPartnerId(partners[0]._id);
  }, [partnerId, partners]);

  const partnerReferrals = useCallback(
    async (id = partnerId, showLoader = true) => {
      if (!id) {
        setReferrals([]);
        setOverview(null);
        return;
      }
      if (showLoader) setBusy(true);
      setError('');
      try {
        const [items, summary] = await Promise.all([
          listLaborReferrals(scope, id),
          getLaborPartnerOverview(scope, id),
        ]);
        setReferrals(items);
        setOverview(summary);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Không tải được nguồn giới thiệu.');
      } finally {
        if (showLoader) setBusy(false);
      }
    },
    [partnerId, scope],
  );

  const loadWorkers = useCallback(async () => {
    try {
      setWorkers(await listLaborWorkers(scope));
    } catch {
      // Keep existing list if worker fetch fails silently.
    }
  }, [scope]);

  const loadKpi = useCallback(
    async (showLoader = true) => {
      if (showLoader) setBusy(true);
      setError('');
      try {
        const rows = await listLaborKpi(scope, `${month.slice(0, 7)}-01`);
        setKpi(rows);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Không tải được KPI.');
      } finally {
        if (showLoader) setBusy(false);
      }
    },
    [scope, month],
  );

  const loadSettlements = useCallback(
    async (showLoader = true) => {
      if (showLoader) setBusy(true);
      setError('');
      try {
        setSettlements(
          await listLaborSettlements(scope, {
            partnerId: settlementPartnerId || undefined,
            status: settlementStatusFilter === 'all' ? undefined : settlementStatusFilter,
            scheme: settlementSchemeFilter === 'all' ? undefined : settlementSchemeFilter,
            periodStart: /^\d{4}-\d{2}-\d{2}$/.test(periodStartFilter) ? periodStartFilter : undefined,
            periodEnd: /^\d{4}-\d{2}-\d{2}$/.test(periodEndFilter) ? periodEndFilter : undefined,
          }),
        );
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Không tải được kỳ đối soát.');
      } finally {
        if (showLoader) setBusy(false);
      }
    },
    [periodEndFilter, periodStartFilter, scope, settlementPartnerId, settlementSchemeFilter, settlementStatusFilter],
  );

  useEffect(() => {
    if (tab === 'referrals') {
      void partnerReferrals();
      void loadWorkers();
    }
    if (tab === 'kpi') void loadKpi();
    if (tab === 'settlements') {
      void loadSettlements();
      void loadWorkers();
    }
  }, [tab, partnerId, loadKpi, loadSettlements, loadWorkers, partnerReferrals]);

  const loadCalcReferrals = useCallback(
    async (targetPartnerId: string) => {
      if (!targetPartnerId) {
        setCalcReferrals([]);
        return;
      }
      setCalcLoadingReferrals(true);
      try {
        const items = await listLaborReferrals(scope, targetPartnerId);
        setCalcReferrals(items.filter((item) => item.status === 'active'));
      } catch (cause) {
        setCalcReferrals([]);
        showAppAlert({
          title: 'Không tải được nguồn hiệu lực',
          message: cause instanceof Error ? cause.message : 'Vui lòng thử lại.',
          tone: 'danger',
        });
      } finally {
        setCalcLoadingReferrals(false);
      }
    },
    [scope],
  );

  async function onRefresh() {
    setRefreshing(true);
    try {
      if (tab === 'referrals') await partnerReferrals(partnerId, false);
      else if (tab === 'kpi') await loadKpi(false);
      else await loadSettlements(false);
    } finally {
      setRefreshing(false);
    }
  }

  function changePartner(id: string) {
    setPartnerId(id);
    setError('');
    setDetail(null);
  }

  function openCreateReferral() {
    if (!partnerId) return;
    const defaultPolicy =
      activePolicies.find((policy) => policy.official.enabled) || activePolicies[0];
    setReferralForm({
      workerId: '',
      policyId: defaultPolicy?._id || '',
      commissionScheme: defaultPolicy?.official.enabled ? 'official_monthly' : 'seasonal_hourly',
      referredAt: today(),
      employmentStartDate: today(),
      effectiveFrom: today(),
      note: '',
    });
    setReferralFormOpen(true);
  }

  async function saveReferral() {
    if (!partnerId || !referralForm.workerId || !referralForm.policyId) {
      showAppAlert({
        title: 'Thiếu thông tin',
        message: 'Vui lòng chọn lao động và chính sách hoa hồng.',
        tone: 'info',
      });
      return;
    }
    setSavingReferral(true);
    try {
      await createLaborReferral(scope, partnerId, {
        ...referralForm,
        note: referralForm.note.trim(),
        confirmationSource: 'manual',
      });
      setReferralFormOpen(false);
      await partnerReferrals(partnerId, false);
      showAppAlert({
        title: 'Đã tạo nguồn giới thiệu',
        message: 'Nguồn giới thiệu mới đang ở trạng thái chờ xác nhận.',
        tone: 'success',
      });
    } catch (cause) {
      showAppAlert({
        title: 'Không tạo được nguồn',
        message: cause instanceof Error ? cause.message : 'IGen-ERP từ chối yêu cầu.',
        tone: 'danger',
      });
    } finally {
      setSavingReferral(false);
    }
  }

  function mutateReferral(referral: LaborReferral, action: 'confirm' | 'end') {
    if (!partnerId) return;
    const workerName = resolveWorkerName(referral.workerId);
    showHrConfirm({
      title: action === 'confirm' ? 'Xác nhận nguồn giới thiệu?' : 'Kết thúc nguồn giới thiệu?',
      message:
        action === 'confirm'
          ? `Xác nhận ${workerName}?`
          : `Kết thúc hiệu lực từ ${today()}?`,
      confirmLabel: action === 'confirm' ? 'Xác nhận' : 'Kết thúc',
      destructive: action === 'end',
      tone: action === 'confirm' ? 'success' : 'danger',
      onConfirm: async () => {
        try {
          await updateLaborReferralStatus(
            scope,
            partnerId,
            referral._id,
            action,
            action === 'end' ? today() : undefined,
          );
          setDetailReferral(null);
          await partnerReferrals(partnerId, false);
        } catch (cause) {
          showAppAlert({
            title: 'Không cập nhật được',
            message: cause instanceof Error ? cause.message : 'IGen-ERP từ chối yêu cầu.',
            tone: 'danger',
          });
        }
      },
    });
  }

  function openEditKpi(row: LaborKpiRow) {
    setEditingKpi(row);
    setKpiTargetInput(String(row.targetReferrals ?? 0));
  }

  async function saveTarget() {
    if (!editingKpi || savingKpi) return;
    const target = Number(kpiTargetInput.trim() || 0);
    if (!Number.isInteger(target) || target < 0) {
      showAppAlert({
        title: 'Chỉ tiêu chưa hợp lệ',
        message: 'Chỉ tiêu KPI phải là số nguyên không âm.',
        tone: 'info',
      });
      return;
    }
    setSavingKpi(true);
    try {
      await saveLaborKpi(scope, editingKpi.partnerId, `${month.slice(0, 7)}-01`, target);
      setEditingKpi(null);
      await loadKpi(false);
    } catch (cause) {
      showAppAlert({
        title: 'Không lưu được KPI',
        message: cause instanceof Error ? cause.message : 'IGen-ERP từ chối yêu cầu.',
        tone: 'danger',
      });
    } finally {
      setSavingKpi(false);
    }
  }

  function openCalcModal() {
    const initialPartner = settlementPartnerId || partnerId || partners[0]?._id || '';
    setCalcPartnerId(initialPartner);
    setEntryValues({});
    setCalcOpen(true);
    if (initialPartner) void loadCalcReferrals(initialPartner);
  }

  async function openSettlement(id: string) {
    setBusy(true);
    try {
      const value = await getLaborSettlement(scope, id);
      setDetail(value);
      setPayoutAmount(formatVndInput(value.balanceAmount));
    } catch (cause) {
      showAppAlert({
        title: 'Không tải được kỳ đối soát',
        message: cause instanceof Error ? cause.message : 'Vui lòng thử lại.',
        tone: 'danger',
      });
    } finally {
      setBusy(false);
    }
  }

  async function calculate() {
    if (calculating) return;
    if (!calcPartnerId) {
      showAppAlert({
        title: 'Chưa chọn đối tác',
        message: 'Chọn một đối tác cụ thể trước khi tính kỳ đối soát.',
        tone: 'info',
      });
      return;
    }
    if (!calcReferrals.length) {
      showAppAlert({
        title: 'Chưa có nguồn hiệu lực',
        message: 'Đối tác cần có nguồn giới thiệu đang hiệu lực trước khi tính kỳ.',
        tone: 'info',
      });
      return;
    }
    const invalidEntry = calcReferrals.some((item) => {
      const value = Number(entryValues[item._id] || 0);
      return (
        !Number.isFinite(value) ||
        value < 0 ||
        (item.commissionScheme === 'official_monthly' && (!Number.isInteger(value) || value > 3))
      );
    });
    if (invalidEntry) {
      showAppAlert({
        title: 'Số liệu chưa hợp lệ',
        message: 'Tháng chính thức phải là số nguyên từ 0 đến 3; giờ thời vụ phải là số không âm.',
        tone: 'info',
      });
      return;
    }
    setCalculating(true);
    try {
      const manualEntries = calcReferrals.map((item) =>
        item.commissionScheme === 'official_monthly'
          ? { referralId: item._id, officialMonths: Number(entryValues[item._id] || 0) }
          : { referralId: item._id, seasonalHours: Number(entryValues[item._id] || 0) },
      );
      const result = await calculateLaborSettlement(scope, {
        partnerId: calcPartnerId,
        periodAnchor,
        manualEntries,
      });
      const settlement = result.settlement || result;
      setCalcOpen(false);
      await loadSettlements(false);
      if (settlement._id) await openSettlement(settlement._id);
      if (result.reused) {
        showAppAlert({
          title: 'Kỳ đã tồn tại',
          message: 'Đã mở lại dữ liệu kỳ đối soát hiện có.',
          tone: 'info',
        });
      }
    } catch (cause) {
      showAppAlert({
        title: 'Không tính được kỳ đối soát',
        message: cause instanceof Error ? cause.message : 'IGen-ERP từ chối yêu cầu.',
        tone: 'danger',
      });
    } finally {
      setCalculating(false);
    }
  }

  function runSettlementAction(action: 'recalculate' | 'approve' | 'void') {
    if (!detail) return;
    const execute = async () => {
      setBusy(true);
      try {
        await laborSettlementAction(scope, detail._id, action, detail.version);
        await openSettlement(detail._id);
        await loadSettlements(false);
      } catch (cause) {
        showAppAlert({
          title: 'Không cập nhật được',
          message: cause instanceof Error ? cause.message : 'IGen-ERP từ chối yêu cầu.',
          tone: 'danger',
        });
      } finally {
        setBusy(false);
      }
    };
    if (action === 'approve') {
      void execute();
      return;
    }
    showHrConfirm({
      title: action === 'void' ? 'Hủy kỳ đối soát?' : 'Tính lại kỳ đối soát?',
      message:
        action === 'void'
          ? 'Thao tác này được ghi nhận trên hệ thống.'
          : 'Các dòng nháp sẽ được thay thế theo dữ liệu nguồn hiện tại.',
      confirmLabel: action === 'void' ? 'Hủy kỳ' : 'Tính lại',
      destructive: action === 'void',
      onConfirm: execute,
    });
  }

  async function savePayout() {
    if (!detail || savingPayout) return;
    const amount = Number(payoutAmount.replace(/\D/g, ''));
    if (!Number.isSafeInteger(amount) || amount <= 0 || amount > detail.balanceAmount) {
      showAppAlert({
        title: 'Số tiền chưa hợp lệ',
        message: `Số tiền phải lớn hơn 0 và không vượt ${cash(detail.balanceAmount)}.`,
        tone: 'info',
      });
      return;
    }
    setSavingPayout(true);
    try {
      await createLaborPayout(scope, detail._id, {
        amount,
        method: payoutMethod,
        reference: payoutReference.trim(),
        idempotencyKey: `mobile-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      });
      setPayoutOpen(false);
      setPayoutReference('');
      await openSettlement(detail._id);
      await loadSettlements(false);
    } catch (cause) {
      showAppAlert({
        title: 'Không ghi nhận được chi trả',
        message: cause instanceof Error ? cause.message : 'IGen-ERP từ chối yêu cầu.',
        tone: 'danger',
      });
    } finally {
      setSavingPayout(false);
    }
  }

  async function saveAdjustment() {
    if (!detail || savingAdjustment) return;
    const amount = Number(adjustmentAmount.replace(/[^\d-]/g, ''));
    if (!Number.isSafeInteger(amount) || amount === 0 || !adjustmentReason.trim()) {
      showAppAlert({
        title: 'Thiếu thông tin',
        message: 'Nhập số tiền điều chỉnh khác 0 và lý do.',
        tone: 'info',
      });
      return;
    }
    setSavingAdjustment(true);
    try {
      await createLaborAdjustment(scope, detail._id, {
        amount,
        reason: adjustmentReason.trim(),
        periodAnchor: today(),
        idempotencyKey: `mobile-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      });
      setAdjustmentOpen(false);
      setAdjustmentAmount('');
      setAdjustmentReason('');
      await openSettlement(detail._id);
      await loadSettlements(false);
    } catch (cause) {
      showAppAlert({
        title: 'Không tạo được điều chỉnh',
        message: cause instanceof Error ? cause.message : 'IGen-ERP từ chối yêu cầu.',
        tone: 'danger',
      });
    } finally {
      setSavingAdjustment(false);
    }
  }

  function reversePayout(payoutId: string) {
    showHrConfirm({
      title: 'Hoàn tác chi trả?',
      message: 'Giao dịch đảo sẽ được ghi nhận vào sổ đối soát.',
      confirmLabel: 'Hoàn tác',
      destructive: true,
      onConfirm: async () => {
        try {
          await reverseLaborPayout(scope, payoutId);
          if (detail) await openSettlement(detail._id);
          await loadSettlements(false);
        } catch (cause) {
          showAppAlert({
            title: 'Không hoàn tác được',
            message: cause instanceof Error ? cause.message : 'IGen-ERP từ chối yêu cầu.',
            tone: 'danger',
          });
        }
      },
    });
  }

  async function exportReport() {
    setBusy(true);
    try {
      const file = await exportLaborCommissionReport(scope, {
        partnerId: settlementPartnerId || undefined,
        status: settlementStatusFilter === 'all' ? undefined : settlementStatusFilter,
        scheme: settlementSchemeFilter === 'all' ? undefined : settlementSchemeFilter,
        periodStart: /^\d{4}-\d{2}-\d{2}$/.test(periodStartFilter) ? periodStartFilter : undefined,
        periodEnd: /^\d{4}-\d{2}-\d{2}$/.test(periodEndFilter) ? periodEndFilter : undefined,
      });
      const saved = await saveExport(
        file,
        'bao-cao-hoa-hong-doi-tac-lao-dong.xlsx',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      if (saved) {
        showAppAlert({
          title: 'Đã lưu báo cáo Excel',
          message: 'Tệp đã được lưu vào thư mục bạn chọn trên điện thoại hoặc thư mục tải xuống của trình duyệt.',
          tone: 'success',
        });
      }
    } catch (cause) {
      showAppAlert({
        title: 'Không xuất được báo cáo',
        message: cause instanceof Error ? cause.message : 'Vui lòng thử lại.',
        tone: 'danger',
      });
    } finally {
      setBusy(false);
    }
  }

  async function downloadSettlementTemplate() {
    const rows = [
      ['Mã lao động', 'Họ tên tham chiếu', 'Cơ chế', 'Số giờ trong tháng', 'Số tháng đạt được'],
      ...calcReferrals.map((item) => {
        const wId = typeof item.workerId === 'string' ? item.workerId : item.workerId._id;
        return [
          wId,
          resolveWorkerName(item.workerId),
          item.commissionScheme === 'seasonal_hourly' ? 'Thời vụ' : 'Chính thức',
          '',
          '',
        ];
      }),
    ];
    const csv =
      '\uFEFF' +
      rows.map((row) => row.map((value) => `"${String(value).replace(/"/g, '""')}"`).join(',')).join('\r\n');
    try {
      await saveExport(
        new TextEncoder().encode(csv),
        'mau-nhap-so-cong-doi-soat.csv',
        'text/csv;charset=utf-8',
      );
    } catch (cause) {
      showAppAlert({
        title: 'Không tạo được file mẫu',
        message: cause instanceof Error ? cause.message : 'Vui lòng thử lại.',
        tone: 'danger',
      });
    }
  }

  async function importSettlementFile() {
    try {
      const picked = await withAppLockSuspended(() =>
        DocumentPicker.getDocumentAsync({ type: ['text/csv'], copyToCacheDirectory: true }),
      );
      if (picked.canceled) return;
      const asset = picked.assets[0];
      if (!asset || !/\.csv$/i.test(asset.name) || (asset.size ?? 0) > 5 * 1024 * 1024) {
        throw new Error('Chọn file CSV tối đa 5 MB.');
      }
      const response = await fetch(asset.uri);
      if (!response.ok) throw new Error('Không đọc được file trên thiết bị.');
      const text = new TextDecoder().decode(await response.arrayBuffer());
      const rows: string[][] = [];
      let row: string[] = [];
      let cell = '';
      let quoted = false;
      for (let i = 0; i < text.length; i += 1) {
        const char = text[i];
        if (char === '"' && quoted && text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else if (char === '"') quoted = !quoted;
        else if (char === ',' && !quoted) {
          row.push(cell);
          cell = '';
        } else if ((char === '\n' || char === '\r') && !quoted) {
          if (char === '\r' && text[i + 1] === '\n') i += 1;
          row.push(cell);
          rows.push(row);
          row = [];
          cell = '';
        } else cell += char;
      }
      if (cell || row.length) {
        row.push(cell);
        rows.push(row);
      }
      const headers = (rows.shift() || []).map((value) =>
        value
          .trim()
          .toLocaleLowerCase('vi')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/đ/g, 'd'),
      );
      const idColumn = headers.findIndex((value) =>
        ['ma lao dong', 'worker id', 'workerid', 'id'].includes(value),
      );
      const hoursColumn = headers.findIndex((value) => value.includes('so gio') || value === 'hours');
      const monthsColumn = headers.findIndex((value) => value.includes('so thang') || value === 'months');
      if (idColumn < 0 || (hoursColumn < 0 && monthsColumn < 0)) {
        throw new Error('File cần có cột Mã lao động và Số giờ hoặc Số tháng.');
      }
      const byWorker = new Map(
        calcReferrals.map((item) => [
          typeof item.workerId === 'string' ? item.workerId : item.workerId._id,
          item,
        ]),
      );
      const values: Record<string, string> = {};
      const errors: string[] = [];
      let matched = 0;
      rows.forEach((cells, index) => {
        const workerId = String(cells[idColumn] || '').trim();
        if (!workerId) return;
        const referral = byWorker.get(workerId);
        if (!referral) {
          errors.push(`Dòng ${index + 2}: mã lao động không thuộc nguồn đang hiệu lực.`);
          return;
        }
        const valueColumn =
          referral.commissionScheme === 'seasonal_hourly' ? hoursColumn : monthsColumn;
        if (valueColumn < 0) {
          errors.push(
            `Dòng ${index + 2}: thiếu cột ${referral.commissionScheme === 'seasonal_hourly' ? 'Số giờ' : 'Số tháng'}.`,
          );
          return;
        }
        const value = Number(String(cells[valueColumn] || '').trim().replace(',', '.'));
        if (
          !Number.isFinite(value) ||
          value < 0 ||
          (referral.commissionScheme === 'official_monthly' && (!Number.isInteger(value) || value > 3))
        ) {
          errors.push(`Dòng ${index + 2}: số công không hợp lệ.`);
          return;
        }
        values[referral._id] = String(value);
        matched += 1;
      });
      setEntryValues((current) => ({ ...current, ...values }));
      showAppAlert({
        title: 'Đã nhập số công',
        message: `Đã nạp ${matched} dòng${errors.length ? `. ${errors.slice(0, 3).join(' ')}` : '.'}`,
        tone: errors.length ? 'info' : 'success',
      });
    } catch (cause) {
      showAppAlert({
        title: 'Không đọc được file',
        message: cause instanceof Error ? cause.message : 'Vui lòng kiểm tra lại định dạng CSV.',
        tone: 'danger',
      });
    }
  }

  const activeAdvancedFilterCount =
    (settlementSchemeFilter !== 'all' ? 1 : 0) +
    (periodStartFilter ? 1 : 0) +
    (periodEndFilter ? 1 : 0);

  const bottomPad = Math.max(insets.bottom, 20) + 84;

  const settlementMenuItems = useMemo<FullScreenHeaderMenuItem[] | undefined>(() => {
    if (!detail) return undefined;
    const items: FullScreenHeaderMenuItem[] = [];
    if (canManageSettlements && detail.status === 'calculated') {
      items.push({
        key: 'approve',
        label: 'Duyệt kỳ đối soát',
        icon: <CheckCircle2 size={19} color="#16885A" />,
        onPress: () => runSettlementAction('approve'),
      });
    }
    if (canPayout && ['approved', 'partially_paid'].includes(detail.status) && detail.balanceAmount > 0) {
      items.push({
        key: 'payout',
        label: 'Ghi nhận chi trả',
        icon: <Wallet size={19} color={colors.primary} />,
        onPress: () => {
          setPayoutAmount(formatVndInput(detail.balanceAmount));
          setPayoutOpen(true);
        },
      });
    }
    if (canManageSettlements && ['draft', 'calculated'].includes(detail.status)) {
      items.push({
        key: 'recalculate',
        label: 'Tính lại kỳ',
        icon: <RotateCcw size={19} color="#475569" />,
        onPress: () => runSettlementAction('recalculate'),
      });
    }
    if (canManageSettlements && detail.status !== 'void') {
      items.push({
        key: 'adjust',
        label: 'Tạo điều chỉnh',
        icon: <SlidersHorizontal size={19} color="#475569" />,
        onPress: () => setAdjustmentOpen(true),
      });
    }
    if (canManageSettlements && ['draft', 'calculated'].includes(detail.status)) {
      items.push({
        key: 'void',
        label: 'Hủy kỳ đối soát',
        icon: <HrTrashIcon size={20} />,
        destructive: true,
        onPress: () => runSettlementAction('void'),
      });
    }
    return items.length ? items : undefined;
  }, [canManageSettlements, canPayout, detail]);

  const referralMenuItems = useMemo<FullScreenHeaderMenuItem[] | undefined>(() => {
    if (!detailReferral || !canManage) return undefined;
    if (detailReferral.status === 'pending') {
      return [
        {
          key: 'confirm',
          label: 'Xác nhận nguồn',
          icon: <CheckCircle2 size={19} color="#16885A" />,
          onPress: () => mutateReferral(detailReferral, 'confirm'),
        },
      ];
    }
    if (detailReferral.status === 'active') {
      return [
        {
          key: 'end',
          label: 'Kết thúc hiệu lực',
          icon: <HrTrashIcon size={20} />,
          destructive: true,
          onPress: () => mutateReferral(detailReferral, 'end'),
        },
      ];
    }
    return undefined;
  }, [canManage, detailReferral]);

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: bottomPad }]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} tintColor={colors.primary} />
        }
      >
        {error ? <PopupError error={error} onRetry={() => void onRefresh()} /> : null}

        {tab === 'referrals' ? (
          <>
            {partners.length > 0 ? (
              <View style={styles.flatFormGroup}>
                <HrFormSelectRow
                  label="Đối tác"
                  sheetTitle="Chọn đối tác lao động"
                  value={partnerId}
                  placeholder="Chọn đối tác"
                  options={partners.map((p) => ({
                    value: p._id,
                    label: p.name,
                    subtitle: `${p.code}${p.phone ? ` · ${p.phone}` : ''}`,
                  }))}
                  onSelect={changePartner}
                  last
                />
              </View>
            ) : null}

            {overview ? (
              <View style={styles.summaryStrip}>
                <SummaryMetric label="Phát sinh" value={cash(overview.totals.accruedAmount)} />
                <View style={styles.summaryDivider} />
                <SummaryMetric label="Đã chi" value={cash(overview.totals.paidAmount)} />
                <View style={styles.summaryDivider} />
                <SummaryMetric label="Còn phải chi" value={cash(overview.totals.balanceAmount)} />
              </View>
            ) : null}

            <View style={styles.sectionSubhead}>
              <Text style={styles.sectionSubheadText}>
                {currentPartner ? `${currentPartner.code} · ${referrals.length} nguồn` : `${referrals.length} nguồn`}
              </Text>
            </View>

            <AnimatedFilterContent transitionKey={partnerId}>
              {busy ? (
                <CenteredPageLoader />
              ) : referrals.length > 0 ? (
                <View style={styles.listFlat}>
                  {referrals.map((referral) => {
                    const st = referralStatusMeta(referral.status);
                    const workerName = resolveWorkerName(referral.workerId);
                    const policyLabel = resolvePolicyLabel(referral.policyId);
                    return (
                      <Pressable
                        key={referral._id}
                        onPress={() => setDetailReferral(referral)}
                        style={({ pressed }) => [styles.cleanRow, pressed && styles.cleanRowPressed]}
                      >
                        <View style={styles.avatarCircle}>
                          <Text style={styles.avatarCircleText}>{getInitials(workerName)}</Text>
                        </View>
                        <View style={styles.cleanRowBody}>
                          <Text numberOfLines={1} style={styles.rowTitle}>
                            {workerName}
                          </Text>
                          <Text numberOfLines={1} style={styles.subMeta}>
                            {referral.commissionScheme === 'official_monthly' ? 'Chính thức · theo tháng' : 'Thời vụ · theo giờ'} ·{' '}
                            {referral.effectiveFrom}
                            {referral.effectiveTo ? ` → ${referral.effectiveTo}` : ''}
                          </Text>
                          <Text numberOfLines={1} style={styles.subMeta}>
                            Chính sách: {policyLabel}
                          </Text>
                          <Text style={[styles.cleanStatusText, { color: st.color }]}>{st.label}</Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              ) : !error ? (
                <IgenWorkerEmptyState message="Chưa có nguồn giới thiệu cho đối tác này." />
              ) : null}
            </AnimatedFilterContent>
          </>
        ) : null}

        {tab === 'kpi' ? (
          <>
            <View style={styles.monthBar}>
              <Pressable
                onPress={() => setMonth((current) => shiftMonth(current, -1))}
                style={({ pressed }) => [styles.monthStepBtn, pressed && { opacity: 0.6 }]}
                hitSlop={8}
              >
                <ChevronLeft size={18} color="#334155" />
              </Pressable>
              <Text style={styles.monthBarTitle}>{formatMonthLabel(month)}</Text>
              <Pressable
                onPress={() => setMonth((current) => shiftMonth(current, 1))}
                style={({ pressed }) => [styles.monthStepBtn, pressed && { opacity: 0.6 }]}
                hitSlop={8}
              >
                <ChevronRight size={18} color="#334155" />
              </Pressable>
            </View>

            <View style={styles.summaryStrip}>
              <SummaryMetric
                label="Tổng chỉ tiêu"
                value={String(kpi.reduce((sum, row) => sum + row.targetReferrals, 0))}
              />
              <View style={styles.summaryDivider} />
              <SummaryMetric
                label="Đã giới thiệu"
                value={String(kpi.reduce((sum, row) => sum + row.actualReferrals, 0))}
              />
              <View style={styles.summaryDivider} />
              <SummaryMetric
                label="Đạt KPI"
                value={String(kpi.filter((row) => row.status === 'achieved').length)}
                accent
              />
            </View>

            {busy ? (
              <CenteredPageLoader />
            ) : kpi.length > 0 ? (
              <View style={styles.listFlat}>
                {kpi.map((row) => {
                  const stColor =
                    row.status === 'achieved'
                      ? '#16885A'
                      : row.status === 'incomplete'
                        ? '#B45309'
                        : '#64748B';
                  const stLabel =
                    row.status === 'achieved'
                      ? 'Đạt KPI'
                      : row.status === 'incomplete'
                        ? 'Chưa đạt'
                        : 'Chưa đặt chỉ tiêu';
                  return (
                    <Pressable
                      key={row.partnerId}
                      onPress={() => {
                        if (canManage) openEditKpi(row);
                      }}
                      style={({ pressed }) => [
                        styles.cleanRow,
                        { alignItems: 'center' },
                        pressed && canManage && styles.cleanRowPressed,
                      ]}
                    >
                      <View style={styles.avatarCircle}>
                        <Text style={styles.avatarCircleText}>{getInitials(row.partner.name)}</Text>
                      </View>
                      <View style={styles.cleanRowBody}>
                        <Text numberOfLines={1} style={styles.cleanTitleLine}>
                          <Text style={styles.rowTitle}>{row.partner.name}</Text>
                        </Text>
                        <Text numberOfLines={1} style={styles.subMeta}>
                          Chỉ tiêu: {row.targetReferrals} · Thực tế: {row.actualReferrals}
                          {row.remainingReferrals != null ? ` · Thiếu: ${row.remainingReferrals}` : ''}
                        </Text>
                        <Text style={[styles.cleanStatusText, { color: stColor }]}>{stLabel}</Text>
                      </View>
                      {row.completionRate != null ? (
                        <Text style={styles.rateText}>{row.completionRate}%</Text>
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            ) : !error ? (
              <IgenWorkerEmptyState message="Chưa có đối tác để theo dõi KPI." />
            ) : null}
          </>
        ) : null}

        {tab === 'settlements' ? (
          <>
            <View style={[styles.flatFormGroup, { marginBottom: 2 }]}>
              <HrFormSelectRow
                label="Đối tác"
                sheetTitle="Chọn đối tác lao động"
                value={settlementPartnerId}
                placeholder="Tất cả đối tác"
                options={[
                  { value: '', label: 'Tất cả đối tác' },
                  ...partners.map((p) => ({
                    value: p._id,
                    label: p.name,
                    subtitle: p.phone || undefined,
                  })),
                ]}
                onSelect={(id) => {
                  setSettlementPartnerId(id);
                  if (id) changePartner(id);
                }}
                last
              />
            </View>

            <CenteringChipBar
              items={[
                { key: 'all', label: 'Mọi trạng thái' },
                { key: 'calculated', label: 'Đã tính' },
                { key: 'approved', label: 'Đã duyệt' },
                { key: 'partially_paid', label: 'Chi một phần' },
                { key: 'paid', label: 'Đã chi đủ' },
                { key: 'void', label: 'Đã hủy' },
              ]}
              activeKey={settlementStatusFilter}
              onSelect={(key) => setSettlementStatusFilter(key as LaborSettlement['status'] | 'all')}
              style={{ marginHorizontal: -14, marginBottom: 10 }}
            />

            <View style={styles.summaryStrip}>
              <SummaryMetric
                label="Phát sinh"
                value={cash(settlements.reduce((sum, item) => sum + item.totalAmount, 0))}
              />
              <View style={styles.summaryDivider} />
              <SummaryMetric
                label="Đã chi"
                value={cash(settlements.reduce((sum, item) => sum + item.paidAmount, 0))}
              />
              <View style={styles.summaryDivider} />
              <SummaryMetric
                label="Còn phải chi"
                value={cash(settlements.reduce((sum, item) => sum + item.balanceAmount, 0))}
              />
            </View>

            <View style={styles.settlementToolbar}>
              <Text style={styles.sectionSubheadText}>Kỳ đối soát ({settlements.length})</Text>
              <View style={styles.settlementToolbarActions}>
                <Pressable onPress={() => setFilterOpen(true)} style={styles.compactPillBtn}>
                  <SettlementFilterIcon color={activeAdvancedFilterCount > 0 ? colors.primary : '#475569'} />
                  <Text
                    style={[
                      styles.compactPillText,
                      activeAdvancedFilterCount > 0 && { color: colors.primary },
                    ]}
                  >
                    {activeAdvancedFilterCount > 0 ? `Lọc (${activeAdvancedFilterCount})` : 'Lọc'}
                  </Text>
                </Pressable>
                <Pressable onPress={() => void exportReport()} style={styles.compactPillBtn}>
                  <FileSpreadsheet size={13} color="#000000" />
                  <Text style={[styles.compactPillText, { color: '#000000' }]}>Xuất Excel</Text>
                </Pressable>
              </View>
            </View>

            {busy ? (
              <CenteredPageLoader />
            ) : settlements.length > 0 ? (
              <View style={styles.listFlat}>
                {settlements.map((item) => {
                  const st = settlementStatusMeta(item.status);
                  return (
                    <Pressable
                      key={item._id}
                      onPress={() => void openSettlement(item._id)}
                      style={({ pressed }) => [styles.cleanRow, pressed && styles.cleanRowPressed]}
                    >
                      <View style={styles.cleanRowBody}>
                        <Text numberOfLines={1} style={styles.cleanTitleLine}>
                          <Text style={styles.rowTitle}>{partnerName(item.partnerId)}</Text>
                        </Text>
                        <Text numberOfLines={1} style={styles.subMeta}>
                          {formatSettlementDate(item.periodStart)} – {formatSettlementDate(item.periodEnd)}
                        </Text>
                        <Text numberOfLines={1} style={styles.subMeta}>
                          Tổng {cash(item.totalAmount)} · Đã chi {cash(item.paidAmount)} · Còn{' '}
                          {cash(item.balanceAmount)}
                        </Text>
                        <Text style={[styles.cleanStatusText, { color: st.color }]}>{st.label}</Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            ) : !error ? (
              <IgenWorkerEmptyState message="Không có kỳ đối soát theo bộ lọc." />
            ) : null}
          </>
        ) : null}
      </ScrollView>

      {tab === 'referrals' && canManage && partnerId ? (
        <HrFab onPress={openCreateReferral} label="Thêm nguồn" />
      ) : null}
      {tab === 'settlements' && canManageSettlements ? (
        <HrFab onPress={openCalcModal} label="Tính kỳ đối soát" />
      ) : null}

      {/* Referral detail */}
      <FullScreenFormModal
        visible={Boolean(detailReferral)}
        title={detailReferral ? resolveWorkerName(detailReferral.workerId) : 'Chi tiết nguồn giới thiệu'}
        onClose={() => setDetailReferral(null)}
        menuItems={referralMenuItems}
      >
        {detailReferral ? (
          <View style={{ paddingBottom: 16 }}>
            <HrFormSectionTitle title="Thông tin nguồn giới thiệu" />
            <InfoRow label="Trạng thái" value={referralStatusMeta(detailReferral.status).label} />
            <InfoRow
              label="Cơ chế hoa hồng"
              value={
                detailReferral.commissionScheme === 'official_monthly'
                  ? 'Chính thức · theo tháng'
                  : 'Thời vụ · theo giờ'
              }
            />
            <InfoRow label="Chính sách" value={resolvePolicyLabel(detailReferral.policyId)} />
            <InfoRow label="Ngày giới thiệu" value={detailReferral.referredAt || '—'} />
            <InfoRow label="Ngày bắt đầu làm" value={detailReferral.employmentStartDate || '—'} />
            <InfoRow label="Hiệu lực từ" value={detailReferral.effectiveFrom || '—'} />
            {detailReferral.effectiveTo ? (
              <InfoRow label="Hiệu lực đến" value={detailReferral.effectiveTo} />
            ) : null}
            {detailReferral.note ? (
              <>
                <HrFormSectionTitle title="Ghi chú" style={{ marginTop: 18 }} />
                <Text style={styles.detailNote}>{detailReferral.note}</Text>
              </>
            ) : null}
          </View>
        ) : null}
      </FullScreenFormModal>

      {/* Create referral */}
      <FullScreenFormModal
        visible={referralFormOpen}
        title="Thêm nguồn giới thiệu"
        cancelLabel="Hủy"
        onSave={() => void saveReferral()}
        saving={savingReferral}
        onClose={() => {
          if (!savingReferral) setReferralFormOpen(false);
        }}
      >
        <View style={{ paddingBottom: 16 }}>
          <HrFormSectionTitle title="Thông tin nguồn" />
          <HrFormSelectRow
            label="Người lao động *"
            sheetTitle="Chọn người lao động"
            value={referralForm.workerId}
            placeholder="Chọn lao động"
            options={workers.map((worker) => ({
              value: worker._id,
              label: worker.fullName,
              subtitle: worker.code || worker.phone || undefined,
            }))}
            onSelect={(workerId) => setReferralForm((form) => ({ ...form, workerId }))}
          />
          <HrFormSelectRow
            label="Cơ chế hoa hồng"
            sheetTitle="Chọn cơ chế"
            value={referralForm.commissionScheme}
            options={[
              { value: 'official_monthly', label: 'Chính thức (theo tháng)' },
              { value: 'seasonal_hourly', label: 'Thời vụ (theo giờ)' },
            ]}
            onSelect={(value) => {
              const scheme = value as 'official_monthly' | 'seasonal_hourly';
              const nextPolicy = activePolicies.find((policy) =>
                scheme === 'official_monthly' ? policy.official.enabled : policy.seasonal.enabled,
              );
              setReferralForm((form) => ({
                ...form,
                commissionScheme: scheme,
                policyId: nextPolicy?._id || '',
              }));
            }}
          />
          <HrFormSelectRow
            label="Chính sách *"
            sheetTitle="Chọn chính sách đang hoạt động"
            value={referralForm.policyId}
            placeholder="Chọn chính sách"
            options={activePolicies
              .filter((policy) =>
                referralForm.commissionScheme === 'official_monthly'
                  ? policy.official.enabled
                  : policy.seasonal.enabled,
              )
              .map((policy) => ({
                value: policy._id,
                label: policy.name,
                subtitle: `Hiệu lực từ ${policy.effectiveFrom.slice(0, 10)}`,
              }))}
            onSelect={(policyId) => setReferralForm((form) => ({ ...form, policyId }))}
          />
          <HrFormDateRow
            label="Ngày giới thiệu"
            value={referralForm.referredAt}
            onChange={(referredAt) => setReferralForm((form) => ({ ...form, referredAt }))}
          />
          <HrFormDateRow
            label="Ngày bắt đầu làm"
            value={referralForm.employmentStartDate}
            onChange={(employmentStartDate) =>
              setReferralForm((form) => ({ ...form, employmentStartDate }))
            }
          />
          <HrFormDateRow
            label="Hiệu lực từ"
            value={referralForm.effectiveFrom}
            onChange={(effectiveFrom) => setReferralForm((form) => ({ ...form, effectiveFrom }))}
          />
          <HrFormInputRow
            label="Ghi chú"
            value={referralForm.note}
            onChangeText={(note) => setReferralForm((form) => ({ ...form, note }))}
            placeholder="Nhập ghi chú (tùy chọn)"
            multiline
            last
          />
        </View>
      </FullScreenFormModal>

      {/* Edit KPI */}
      <FullScreenFormModal
        visible={Boolean(editingKpi)}
        title="Cập nhật chỉ tiêu KPI"
        cancelLabel="Hủy"
        onSave={() => void saveTarget()}
        saving={savingKpi}
        onClose={() => {
          if (!savingKpi) setEditingKpi(null);
        }}
      >
        {editingKpi ? (
          <View style={{ paddingBottom: 16 }}>
            <HrFormSectionTitle title="Thông tin KPI" />
            <InfoRow label="Đối tác" value={`${editingKpi.partner.name} (${editingKpi.partner.code})`} />
            <InfoRow label="Tháng" value={formatMonthLabel(month)} />
            <InfoRow label="Thực tế đã giới thiệu" value={String(editingKpi.actualReferrals)} />
            <HrFormInputRow
              label="Chỉ tiêu tháng *"
              value={kpiTargetInput}
              onChangeText={setKpiTargetInput}
              placeholder="Nhập số lượng chỉ tiêu"
              keyboardType="numeric"
              last
            />
          </View>
        ) : null}
      </FullScreenFormModal>

      {/* Settlement advanced filters */}
      <FullScreenFormModal
        visible={filterOpen}
        title="Bộ lọc đối soát"
        cancelLabel="Đóng"
        saveLabel="Áp dụng"
        onSave={() => setFilterOpen(false)}
        onClose={() => setFilterOpen(false)}
      >
        <View style={{ paddingBottom: 16 }}>
          <HrFormSectionTitle title="Điều kiện lọc" />
          <HrFormSelectRow
            label="Cơ chế hoa hồng"
            sheetTitle="Chọn cơ chế"
            value={settlementSchemeFilter}
            options={[
              { value: 'all', label: 'Mọi cơ chế' },
              { value: 'official_monthly', label: 'Chính thức' },
              { value: 'seasonal_hourly', label: 'Thời vụ' },
            ]}
            onSelect={(value) =>
              setSettlementSchemeFilter(value as 'official_monthly' | 'seasonal_hourly' | 'all')
            }
          />
          <HrFormDateRow
            label="Từ ngày"
            value={periodStartFilter}
            onChange={setPeriodStartFilter}
            allowClear
          />
          <HrFormDateRow
            label="Đến ngày"
            value={periodEndFilter}
            onChange={setPeriodEndFilter}
            allowClear
            last
          />
          {activeAdvancedFilterCount > 0 ? (
            <Pressable
              onPress={() => {
                setSettlementSchemeFilter('all');
                setPeriodStartFilter('');
                setPeriodEndFilter('');
              }}
              style={styles.clearFilterBtn}
            >
              <Text style={styles.clearFilterText}>Đặt lại bộ lọc</Text>
            </Pressable>
          ) : null}
        </View>
      </FullScreenFormModal>

      {/* Calculate settlement modal */}
      <FullScreenFormModal
        visible={calcOpen}
        title="Tính kỳ đối soát"
        cancelLabel="Hủy"
        saveLabel="Tính kỳ"
        onSave={() => void calculate()}
        saving={calculating}
        onClose={() => {
          if (!calculating) setCalcOpen(false);
        }}
      >
        <View style={{ paddingBottom: 16 }}>
          <HrFormSectionTitle title="Thông tin kỳ" />
          <HrFormSelectRow
            label="Đối tác *"
            sheetTitle="Chọn đối tác lao động"
            value={calcPartnerId}
            placeholder="Chọn đối tác"
            options={partners.map((p) => ({
              value: p._id,
              label: p.name,
              subtitle: `${p.code}${p.phone ? ` · ${p.phone}` : ''}`,
            }))}
            onSelect={(id) => {
              setCalcPartnerId(id);
              setEntryValues({});
              void loadCalcReferrals(id);
            }}
          />
          <HrFormDateRow label="Ngày thuộc kỳ" value={periodAnchor} onChange={setPeriodAnchor} last />

          <View style={styles.csvActionRow}>
            <Pressable onPress={() => void downloadSettlementTemplate()} style={styles.compactPillBtn}>
              <Download size={13} color={colors.primary} />
              <Text style={[styles.compactPillText, { color: colors.primary }]}>Tải mẫu CSV</Text>
            </Pressable>
            <Pressable onPress={() => void importSettlementFile()} style={[styles.compactPillBtn, fileUploadStyles.button]}>
              <FileUp size={13} color={FILE_UPLOAD_COLOR} />
              <Text style={[[styles.compactPillText, { color: colors.primary }], fileUploadStyles.text]}>Nhập số công CSV</Text>
            </Pressable>
          </View>

          <HrFormSectionTitle title="Số liệu nguồn đang hiệu lực" style={{ marginTop: 14 }} />
          {calcLoadingReferrals ? (
            <CenteredPageLoader />
          ) : calcReferrals.length > 0 ? (
            calcReferrals.map((referral, index, arr) => (
              <HrFormInputRow
                key={referral._id}
                label={resolveWorkerName(referral.workerId)}
                value={entryValues[referral._id] || ''}
                onChangeText={(value) =>
                  setEntryValues((current) => ({ ...current, [referral._id]: value }))
                }
                keyboardType="decimal-pad"
                placeholder={
                  referral.commissionScheme === 'official_monthly' ? 'Tháng đạt (0–3)' : 'Số giờ trong kỳ'
                }
                last={index === arr.length - 1}
              />
            ))
          ) : (
            <Text style={styles.emptyDetail}>
              {calcPartnerId
                ? 'Đối tác này chưa có nguồn giới thiệu đang hiệu lực.'
                : 'Chọn một đối tác để nhập số liệu.'}
            </Text>
          )}
        </View>
      </FullScreenFormModal>

      {/* Settlement detail */}
      <FullScreenFormModal
        visible={Boolean(detail)}
        title="Chi tiết kỳ đối soát"
        onClose={() => setDetail(null)}
        menuItems={settlementMenuItems}
      >
        {detail ? (
          <View style={{ paddingBottom: 16 }}>
            <HrFormSectionTitle title="Tổng quan kỳ đối soát" />
            <InfoRow label="Đối tác" value={partnerName(detail.partnerId)} />
            <InfoRow label="Kỳ" value={`${formatSettlementDate(detail.periodStart)} – ${formatSettlementDate(detail.periodEnd)}`} />
            <InfoRow label="Trạng thái" value={settlementStatusMeta(detail.status).label} />
            <InfoRow label="Tổng hoa hồng" value={cash(detail.totalAmount)} />
            <InfoRow label="Chính thức" value={cash(detail.officialAmount)} />
            <InfoRow label="Thời vụ" value={cash(detail.seasonalAmount)} />
            <InfoRow label="Điều chỉnh" value={cash(detail.adjustmentAmount)} />
            <InfoRow label="Đã chi" value={cash(detail.paidAmount)} />
            <InfoRow label="Còn lại" value={cash(detail.balanceAmount)} />

            {detail.warnings?.length ? (
              <View style={styles.warningBox}>
                {detail.warnings.map((warning, index) => (
                  <Text key={index} style={styles.warningText}>
                    • {warning.message}
                  </Text>
                ))}
              </View>
            ) : null}

            <HrFormSectionTitle
              title={`Dòng hoa hồng (${detail.lines.length})`}
              style={{ marginTop: 18 }}
            />
            {detail.lines.length > 0 ? (
              detail.lines.map((line) => (
                <View key={line._id} style={styles.detailLineRow}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.rowTitle}>
                      {line.workerId ? resolveWorkerName(line.workerId as LaborReferral['workerId']) : 'Điều chỉnh đối tác'} ·{' '}
                      {line.scheme === 'official_monthly'
                        ? 'Chính thức'
                        : line.scheme === 'seasonal_hourly'
                          ? 'Thời vụ'
                          : 'Điều chỉnh'}
                    </Text>
                    <Text style={styles.subMeta}>{line.explanation}</Text>
                  </View>
                  <Text style={styles.rateText}>{cash(line.amount)}</Text>
                </View>
              ))
            ) : (
              <Text style={styles.emptyDetail}>Chưa có dòng hoa hồng.</Text>
            )}

            <HrFormSectionTitle
              title={`Lịch sử chi trả (${detail.payouts.length})`}
              style={{ marginTop: 18 }}
            />
            {detail.payouts.length > 0 ? (
              detail.payouts.map((payout) => (
                <View key={payout._id} style={styles.detailLineRow}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.rowTitle}>
                      {cash(payout.amount)} · {payout.method === 'cash' ? 'Tiền mặt' : 'Chuyển khoản'}
                    </Text>
                    <Text style={styles.subMeta}>
                      {payout.paidAt} · {payout.reference || 'Không có tham chiếu'}
                      {payout.reversalOfPayoutId ? ' · Giao dịch đảo' : ''}
                    </Text>
                  </View>
                  {canPayout && !payout.reversalOfPayoutId ? (
                    <Pressable onPress={() => reversePayout(payout._id)} hitSlop={8}>
                      <Text style={styles.dangerLink}>Hoàn tác</Text>
                    </Pressable>
                  ) : null}
                </View>
              ))
            ) : (
              <Text style={styles.emptyDetail}>Chưa có lịch sử chi trả.</Text>
            )}
          </View>
        ) : null}
      </FullScreenFormModal>

      {/* Payout */}
      <FullScreenFormModal
        visible={payoutOpen}
        title="Ghi nhận chi trả"
        cancelLabel="Hủy"
        onSave={() => void savePayout()}
        saving={savingPayout}
        onClose={() => {
          if (!savingPayout) setPayoutOpen(false);
        }}
      >
        <View style={{ paddingBottom: 16 }}>
          <HrFormSectionTitle title="Thông tin chi trả" />
          <HrFormInputRow
            label="Số tiền (VND) *"
            value={payoutAmount}
            onChangeText={(v) => setPayoutAmount(formatVndInput(v))}
            placeholder="0"
            keyboardType="numeric"
          />
          <HrFormSelectRow
            label="Hình thức"
            sheetTitle="Chọn hình thức chi trả"
            value={payoutMethod}
            options={[
              { value: 'bank_transfer', label: 'Chuyển khoản' },
              { value: 'cash', label: 'Tiền mặt' },
            ]}
            onSelect={(value) => setPayoutMethod(value as 'cash' | 'bank_transfer')}
          />
          <HrFormInputRow
            label="Mã tham chiếu"
            value={payoutReference}
            onChangeText={setPayoutReference}
            placeholder="Số chứng từ / mã giao dịch"
            last
          />
        </View>
      </FullScreenFormModal>

      {/* Adjustment */}
      <FullScreenFormModal
        visible={adjustmentOpen}
        title="Điều chỉnh đối soát"
        cancelLabel="Hủy"
        onSave={() => void saveAdjustment()}
        saving={savingAdjustment}
        onClose={() => {
          if (!savingAdjustment) setAdjustmentOpen(false);
        }}
      >
        <View style={{ paddingBottom: 16 }}>
          <HrFormSectionTitle title="Thông tin điều chỉnh" />
          <HrFormInputRow
            label="Số tiền (VND) *"
            value={adjustmentAmount}
            onChangeText={(v) => setAdjustmentAmount(formatVndInput(v, true))}
            placeholder="Số dương: trả thêm · số âm: giảm trừ"
            keyboardType="numbers-and-punctuation"
          />
          <HrFormInputRow
            label="Lý do điều chỉnh *"
            value={adjustmentReason}
            onChangeText={setAdjustmentReason}
            placeholder="Nhập lý do bắt buộc"
            multiline
            last
          />
        </View>
      </FullScreenFormModal>
    </View>
  );
}

function SummaryMetric({
  label,
  value,
  accent = false,
}: {
  label: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <View style={styles.summaryCell}>
      <Text numberOfLines={1} style={[styles.summaryValue, accent && { color: colors.primary }]}>
        {value}
      </Text>
      <Text numberOfLines={1} style={styles.summaryLabel}>
        {label}
      </Text>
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
  content: { paddingHorizontal: 14, paddingTop: 4 },
  flatFormGroup: { marginHorizontal: -14, paddingHorizontal: 16, marginBottom: 10 },
  monthBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E2E8F0',
    paddingHorizontal: 8,
    paddingVertical: 6,
    marginBottom: 10,
  },
  monthStepBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthBarTitle: { color: '#0F172A', fontSize: 14.5, fontWeight: '600' },
  summaryStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E2E8F0',
    paddingVertical: 10,
    paddingHorizontal: 6,
    marginBottom: 8,
  },
  summaryCell: { flex: 1, alignItems: 'center', paddingHorizontal: 4 },
  summaryValue: { color: '#0F172A', fontSize: 13.5, fontWeight: '600' },
  summaryLabel: { color: '#64748B', fontSize: 11.5, marginTop: 2 },
  summaryDivider: { width: StyleSheet.hairlineWidth, height: 26, backgroundColor: '#CBD5E1' },
  sectionSubhead: { paddingVertical: 6 },
  sectionSubheadText: { color: '#64748B', fontSize: 12.5, fontWeight: '500' },
  settlementToolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
    gap: 8,
  },
  settlementToolbarActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  compactPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: '#DCE5F2',
    backgroundColor: '#F8FAFC',
  },
  compactPillText: { color: '#475569', fontSize: 12.5, fontWeight: '500' },
  csvActionRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  clearFilterBtn: {
    alignSelf: 'center',
    marginTop: 16,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  clearFilterText: { color: '#DC2626', fontSize: 13.5, fontWeight: '500' },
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
    backgroundColor: colors.white,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#EEF2F7',
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
  cleanRowPressed: { backgroundColor: '#F8FAFC' },
  avatarCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
    flexShrink: 0,
  },
  avatarCircleText: { color: colors.primary, fontSize: 13, fontWeight: '600' },
  cleanRowBody: { flex: 1, minWidth: 0, gap: 3 },
  cleanTitleLine: { fontSize: 14.5 },
  rowTitle: { color: '#0F172A', fontSize: 14.5, fontWeight: '600' },
  rowKindMuted: { color: '#64748B', fontSize: 13, fontWeight: '400' },
  subMeta: { color: '#64748B', fontSize: 12.5, fontWeight: '400', flexShrink: 1 },
  cleanStatusText: { fontSize: 12, fontWeight: '400', marginTop: 1 },
  rateText: { color: '#0F172A', fontSize: 14.5, fontWeight: '600' },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#EEF2F7',
  },
  infoLabel: { color: '#64748B', fontSize: 13.5, fontWeight: '400' },
  infoValue: { flex: 1, textAlign: 'right', color: '#0F172A', fontSize: 13.5, fontWeight: '500' },
  detailNote: { color: '#334155', fontSize: 13.5, lineHeight: 20, paddingVertical: 10 },
  detailLineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#EEF2F7',
  },
  emptyDetail: { color: '#64748B', fontSize: 13, paddingVertical: 10 },
  dangerLink: { color: '#DC2626', fontSize: 12.5, fontWeight: '500', padding: 4 },
  warningBox: {
    marginTop: 12,
    padding: 12,
    borderRadius: 10,
    backgroundColor: '#FEF2F2',
    gap: 4,
  },
  warningText: { color: '#DC2626', fontSize: 12.5, lineHeight: 18 },
});
