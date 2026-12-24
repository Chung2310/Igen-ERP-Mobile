import { CenteredPageLoader } from '@/components/BrandLoader';
import { useAuth } from '@/core/auth/AuthProvider';
import { hasPlanFeature } from '@/core/auth/planAccess';
import { PopupError } from '@/components/PopupError';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Lock,
  MoreHorizontal,
  Play,
  RotateCcw,
  Search,
  Send,
  X,
} from 'lucide-react-native';
import { Card } from '@/components/Card';
import { AnimatedFilterContent, SlidingSegmentBar } from '@/components/CenteringChipBar';
import { IgenHrEmptyState } from '@/components/EmptyStateIllustration';
import { FullScreenFormModal } from '@/components/FullScreenFormModal';
import { HrApproveIcon, HrRejectIcon } from '@/features/hr/components/HrActionIcons';
import { showHrConfirm } from '@/features/hr/components/HrConfirmModal';
import {
  HrFormInputRow,
  HrFormSectionTitle,
  HrFormSelectRow,
} from '@/features/hr/components/HrFormFields';
import { HrFab } from '@/features/hr/components/HrFab';
import {
  actMyPayrollReconciliation,
  approvePayrollAdjustment,
  closePayrollRun,
  closePayrollPeriod,
  calculatePayrollRun,
  createPayrollAdjustment,
  getPayrollMonthlyKpi,
  getPayrollPeriodResults,
  getPayrollRun,
  listHrEmployees,
  listMyPayrollReconciliations,
  listMyPayslips,
  listPayrollAdjustments,
  listPayrollPolicies,
  listPayrollReconciliation,
  markPayrollRunPaid,
  processPayrollPeriod,
  publishPayrollPayslips,
  publishPayrollReconciliation,
  rejectPayrollAdjustment,
  reopenPayrollRun,
  requestMyPayslipReview,
  reviewPayrollPeriod,
  reviewPayrollRun,
} from '@/features/hr/hrApi';
import type {
  HrEmployee,
  HrPayrollAdjustment,
  HrPayrollLine,
  HrPayrollPolicy,
  HrPayrollReconciliation,
  HrPayrollReconciliationField,
  HrPayrollRun,
  HrPayslip,
} from '@/features/hr/types';
import { formatCompactMoney } from '@/features/overview/overviewPeriod';
import { colors } from '@/theme/colors';

type PayrollSection = 'overview' | 'adjustments' | 'policies' | 'mine';

const STEPS = [
  { key: 'draft', label: 'Chuẩn bị' },
  { key: 'review', label: 'Kiểm tra' },
  { key: 'closed', label: 'Chốt' },
  { key: 'paid', label: 'Đã trả' },
] as const;

const ADJ_KINDS = [
  { value: 'bonus', label: 'Thưởng' },
  { value: 'allowance', label: 'Phụ cấp' },
  { value: 'deduction', label: 'Khấu trừ' },
  { value: 'advance', label: 'Tạm ứng' },
] as const;

const RECONCILIATION_FIELDS: ReadonlyArray<{ key: HrPayrollReconciliationField; label: string; unit: "minutes" | "money" }> = [
  { key: "workedMinutes", label: "Giờ công", unit: "minutes" },
  { key: "baseSalary", label: "Lương cơ bản", unit: "money" },
  { key: "adjustedBase", label: "Lương theo công", unit: "money" },
  { key: "overtime", label: "Tăng ca", unit: "money" },
  { key: "commission", label: "Hoa hồng", unit: "money" },
  { key: "bonusTotal", label: "Thưởng", unit: "money" },
  { key: "hiddenIncome", label: "Phụ cấp / thu nhập khác", unit: "money" },
  { key: "penaltyTotal", label: "Phạt", unit: "money" },
  { key: "socialInsurance", label: "BHXH", unit: "money" },
  { key: "healthInsurance", label: "BHYT", unit: "money" },
  { key: "unemploymentInsurance", label: "BHTN", unit: "money" },
  { key: "personalIncomeTax", label: "Thuế TNCN", unit: "money" },
  { key: "advances", label: "Tạm ứng", unit: "money" },
  { key: "otherDeductions", label: "Khấu trừ khác", unit: "money" },
  { key: "net", label: "Thực nhận", unit: "money" },
];

function formatReconciliationValue(key: HrPayrollReconciliationField, value?: number): string {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n)) return key === "workedMinutes" ? "0 giờ" : "0 ₫";
  if (key === "workedMinutes") {
    return `${(n / 60).toLocaleString("vi-VN", { maximumFractionDigits: 2 })} giờ`;
  }
  return formatVnd(n);
}

function getReconciliationStatus(rec: HrPayrollReconciliation): { label: string; color: string } {
  if (rec.stale) return { label: "Chờ bản mới", color: "#D97706" };
  if (rec.issues?.some((i) => i.status === "open")) return { label: "Có khiếu nại", color: "#DC2626" };
  if (rec.confirmedChecksum && rec.confirmedChecksum === rec.snapshot?.checksum) {
    return { label: "Đã xác nhận", color: "#16A34A" };
  }
  return { label: "Chờ xác nhận", color: colors.primary };
}

function formatVnd(val?: number): string {
  const n = Number(val ?? 0);
  if (!Number.isFinite(n)) return '0 ₫';
  return `${Math.round(n).toLocaleString('vi-VN')} ₫`;
}

function firstNumber(...values: unknown[]): number | undefined {
  for (const value of values) {
    if (value === null || value === undefined || value === '') continue;
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function shiftPeriod(periodKey: string, deltaMonths: number): string {
  const [y, m] = periodKey.split('-').map(Number);
  const d = new Date(y, (m || 1) - 1 + deltaMonths, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function formatPeriodDisplay(periodKey?: string): string {
  if (!periodKey) return '';
  const match = /^(\d{4})-(\d{1,2})$/.exec(periodKey.trim());
  if (!match) return periodKey;
  return `${match[2].padStart(2, '0')}/${match[1]}`;
}

export function HrPayrollPanel({
  companyCode,
  branchId,
  canViewAll,
  canManage,
  canViewPolicies = canViewAll,
  canPublishPayslips = canManage,
  canMarkPaid = canManage,
}: {
  companyCode?: string;
  branchId?: string;
  canViewAll: boolean;
  canManage: boolean;
  canViewPolicies?: boolean;
  canPublishPayslips?: boolean;
  canMarkPaid?: boolean;
}) {
  const { user } = useAuth();
  const canReconcile = hasPlanFeature(user, 'canReconcilePayroll');
  const [section, setSection] = useState<PayrollSection>(canViewAll ? 'overview' : 'mine');
  const previousCanViewAll = useRef(canViewAll);
  const [period, setPeriod] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });

  const [run, setRun] = useState<HrPayrollRun | null>(null);
  const [results, setResults] = useState<HrPayslip[]>([]);
  const [kpiByEmp, setKpiByEmp] = useState<Record<string, number | null>>({});
  const [adjustments, setAdjustments] = useState<HrPayrollAdjustment[]>([]);
  const [policies, setPolicies] = useState<HrPayrollPolicy[]>([]);
  const [myPayslips, setMyPayslips] = useState<HrPayslip[]>([]);
  const [myReconciliations, setMyReconciliations] = useState<HrPayrollReconciliation[]>([]);
  const [runReconciliations, setRunReconciliations] = useState<HrPayrollReconciliation[]>([]);
  const [employees, setEmployees] = useState<HrEmployee[]>([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  // Detail modals
  const [selectedSlip, setSelectedSlip] = useState<HrPayslip | null>(null);
  const [selectedRec, setSelectedRec] = useState<HrPayrollReconciliation | null>(null);
  const [recSubmitting, setRecSubmitting] = useState(false);
  const [recQuestionField, setRecQuestionField] = useState<HrPayrollReconciliationField>("net");
  const [recQuestionBody, setRecQuestionBody] = useState("");
  const [selectedAdj, setSelectedAdj] = useState<HrPayrollAdjustment | null>(null);
  const [selectedPolicy, setSelectedPolicy] = useState<HrPayrollPolicy | null>(null);
  const [reviewMsg, setReviewMsg] = useState('');
  const [sendingReview, setSendingReview] = useState(false);

  // Reopen modal, workflow action sheet & quick month picker
  const [reopenOpen, setReopenOpen] = useState(false);
  const [reopenReason, setReopenReason] = useState('');
  const [workflowSheetOpen, setWorkflowSheetOpen] = useState(false);
  const [periodPickerOpen, setPeriodPickerOpen] = useState(false);
  const [pickerYear, setPickerYear] = useState(() => Number(period.slice(0, 4)) || new Date().getFullYear());

  // Create adjustment modal
  const [adjOpen, setAdjOpen] = useState(false);
  const [adjEmpId, setAdjEmpId] = useState('');
  const [adjKind, setAdjKind] = useState<string>('bonus');
  const [adjAmount, setAdjAmount] = useState('');
  const [adjReason, setAdjReason] = useState('');

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError(null);
      try {
        if (section === 'mine' || !canViewAll) {
          const [slips, recs] = await Promise.all([
            listMyPayslips(branchId).catch(() => []),
            listMyPayrollReconciliations(branchId).catch(() => []),
          ]);
          setMyPayslips(slips);
          setMyReconciliations(recs);
        } else if (section === 'policies') {
          setPolicies(canViewPolicies ? await listPayrollPolicies(branchId) : []);
        } else if (section === 'adjustments') {
          const [adjList, empList] = await Promise.all([
            listPayrollAdjustments(period, branchId).catch(() => []),
            companyCode ? listHrEmployees(companyCode, branchId).catch(() => []) : Promise.resolve([]),
          ]);
          setAdjustments(adjList);
          setEmployees(empList);
        } else {
          const [r, lines, kpi] = await Promise.all([
            getPayrollRun(period, branchId),
            getPayrollPeriodResults(period, branchId).catch(() => []),
            getPayrollMonthlyKpi(period, branchId).catch(() => ({})),
          ]);
          setRun(r);
          setResults(lines);
          setKpiByEmp(kpi);
          if (r?._id && (r.status === 'draft' || r.status === 'review')) {
            const recRes = await listPayrollReconciliation(r._id, branchId).catch(() => null);
            setRunReconciliations(recRes?.items ?? []);
          } else {
            setRunReconciliations([]);
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Không tải được dữ liệu bảng lương.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [branchId, canViewAll, canViewPolicies, companyCode, period, section],
  );

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!canViewAll) setSection('mine');
    else if (!previousCanViewAll.current) setSection('overview');
    previousCanViewAll.current = canViewAll;
  }, [canViewAll]);

  useEffect(() => {
    if (!canViewPolicies && section === 'policies') setSection(canViewAll ? 'overview' : 'mine');
  }, [canViewAll, canViewPolicies, section]);

  const payrollRows = useMemo<HrPayslip[]>(() => {
    if (!run) return results;
    if (run.effectiveError) return [];
    const lines: HrPayrollLine[] = run.effectiveLines?.length ? run.effectiveLines : (run.lines ?? []);
    if (!lines.length) return [];
    const attendanceByEmployee = new Map(results.map((row) => [String(row.employeeId || ''), row]));
    return lines.map((line) => {
      const attendance = attendanceByEmployee.get(String(line.employeeId));
      const calculation = line.calculation ?? {};
      const values = line.effectiveValues ?? line.systemValues ?? {};
      const netSalary = firstNumber(line.netSalary, line.net, calculation.net);
      const totalDeductions = firstNumber(line.totalDeductions, line.deductionTotal, line.deductions, calculation.deductions);
      return {
        _id: line._id ?? attendance?._id,
        id: line.id ?? attendance?.id,
        runId: run._id,
        periodKey: run.periodKey,
        employeeId: line.employeeId,
        employeeName: line.employeeName ?? attendance?.employeeName,
        department: attendance?.department,
        baseSalary: firstNumber(line.baseSalary, values.baseSalary, calculation.monthlySalary, attendance?.baseSalary, attendance?.monthlySalary),
        grossSalary: firstNumber(line.grossSalary, line.gross, calculation.gross)
          ?? (netSalary !== undefined && totalDeductions !== undefined ? netSalary + totalDeductions : undefined),
        netSalary,
        totalDeductions,
        deductions: totalDeductions,
        actualWorkDays: attendance?.actualWorkDays ?? attendance?.workedDays,
        standardWorkDays: attendance?.standardWorkDays,
        workedDays: attendance?.workedDays,
        shortageDays: attendance?.shortageDays,
        workedMinutes: attendance?.workedMinutes,
        shortageMinutes: attendance?.shortageMinutes,
        status: run.status,
      };
    });
  }, [results, run]);

  const filteredResults = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return payrollRows;
    return payrollRows.filter(
      (r) =>
        (r.employeeName || '').toLowerCase().includes(q) ||
        (r.department || '').toLowerCase().includes(q) ||
        (r.employeeCode || '').toLowerCase().includes(q),
    );
  }, [payrollRows, search]);

  const totals = useMemo(() => {
    const sum = (getValue: (row: HrPayslip) => unknown) => payrollRows.reduce((total, row) => total + (firstNumber(getValue(row)) ?? 0), 0);
    const runTotals = run?.totals;
    return {
      count: payrollRows.length,
      gross: firstNumber(runTotals?.grossPay, run?.totalGross) ?? sum((row) => row.grossSalary),
      net: firstNumber(runTotals?.netPay, run?.totalNet) ?? sum((row) => row.netSalary),
      ded: firstNumber(runTotals?.deductions, run?.totalDeductions) ?? sum((row) => row.totalDeductions ?? row.deductions),
      base: sum((row) => row.baseSalary ?? row.monthlySalary),
      workedDays: sum((row) => row.actualWorkDays ?? row.workedDays),
      shortageEmployees: payrollRows.filter((row) => (firstNumber(row.shortageDays) ?? 0) > 0 || (firstNumber(row.shortageMinutes) ?? 0) > 0).length,
    };
  }, [payrollRows, run]);

  const runAction = useCallback(
    async (fn: () => Promise<void>, successMsg: string) => {
      setActionLoading(true);
      try {
        await fn();
        Alert.alert('Thành công', successMsg);
        void load(true);
      } catch (err) {
        Alert.alert('Lỗi', err instanceof Error ? err.message : 'Thao tác thất bại.');
      } finally {
        setActionLoading(false);
      }
    },
    [load],
  );

  const onCreateAdjustment = useCallback(async () => {
    const amountNum = Number(adjAmount.replace(/[^\d.-]/g, ''));
    if (!adjEmpId || !Number.isFinite(amountNum) || amountNum <= 0 || !adjReason.trim()) {
      Alert.alert('Thiếu thông tin', 'Hãy chọn nhân viên, nhập số tiền hợp lệ và lý do.');
      return;
    }
    await runAction(async () => {
      await createPayrollAdjustment(
        period,
        { employeeId: adjEmpId, kind: adjKind, amount: amountNum, reason: adjReason.trim() },
        branchId,
      );
      setAdjOpen(false);
      setAdjAmount('');
      setAdjReason('');
    }, 'Đã thêm khoản điều chỉnh lương.');
  }, [adjAmount, adjEmpId, adjKind, adjReason, branchId, period, runAction]);

  const onSendReviewRequest = useCallback(async () => {
    if (!selectedSlip?.runId || !reviewMsg.trim()) {
      Alert.alert('Thiếu nội dung', 'Hãy nhập nội dung thắc mắc / đối soát.');
      return;
    }
    setSendingReview(true);
    try {
      await requestMyPayslipReview(selectedSlip.runId, reviewMsg.trim(), branchId);
      setReviewMsg('');
      Alert.alert('Đã gửi', 'Yêu cầu đối soát phiếu lương đã được gửi tới bộ phận Nhân sự.');
    } catch (err) {
      Alert.alert('Lỗi', err instanceof Error ? err.message : 'Không thể gửi yêu cầu đối soát.');
    } finally {
      setSendingReview(false);
    }
  }, [branchId, reviewMsg, selectedSlip?.runId]);

  const runRecByEmp = useMemo(() => {
    const map: Record<string, HrPayrollReconciliation> = {};
    for (const item of runReconciliations) {
      if (item.employeeId) map[String(item.employeeId)] = item;
    }
    return map;
  }, [runReconciliations]);

  const onConfirmMyReconciliation = useCallback(
    async (rec: HrPayrollReconciliation) => {
      setRecSubmitting(true);
      try {
        const updated = await actMyPayrollReconciliation(rec.runId, rec.version, { action: 'confirm' }, branchId);
        const merged: HrPayrollReconciliation = { ...rec, ...updated, stale: false };
        setSelectedRec(merged);
        setMyReconciliations((prev) =>
          prev.map((item) => (item.runId === rec.runId && item.employeeId === rec.employeeId ? merged : item)),
        );
        Alert.alert('Đã xác nhận', 'Bạn đã xác nhận bảng lương tạm tính.');
      } catch (err) {
        Alert.alert('Lỗi', err instanceof Error ? err.message : 'Không thể xác nhận bảng lương.');
      } finally {
        setRecSubmitting(false);
      }
    },
    [branchId],
  );

  const onAskMyReconciliation = useCallback(
    async (rec: HrPayrollReconciliation) => {
      const body = recQuestionBody.trim();
      if (!body) {
        Alert.alert('Thiếu nội dung', 'Hãy nhập nội dung thắc mắc / khiếu nại.');
        return;
      }
      setRecSubmitting(true);
      try {
        const updated = await actMyPayrollReconciliation(
          rec.runId,
          rec.version,
          { action: 'question', field: recQuestionField, body },
          branchId,
        );
        const merged: HrPayrollReconciliation = { ...rec, ...updated, stale: false };
        setSelectedRec(merged);
        setRecQuestionBody("");
        setMyReconciliations((prev) =>
          prev.map((item) => (item.runId === rec.runId && item.employeeId === rec.employeeId ? merged : item)),
        );
        Alert.alert('Đã gửi khiếu nại', 'Thắc mắc đối soát đã được gửi tới bộ phận Nhân sự / Kế toán.');
      } catch (err) {
        Alert.alert('Lỗi', err instanceof Error ? err.message : 'Không thể gửi khiếu nại đối soát.');
      } finally {
        setRecSubmitting(false);
      }
    },
    [branchId, recQuestionBody, recQuestionField],
  );

  const stepIndex = run ? STEPS.findIndex((s) => s.key === run.status) : results.length ? 0 : -1;
  const effectiveDataAvailable = !run?.effectiveError;
  const currentStatusMeta = useMemo(() => {
    if (!run) {
      return results.length
        ? { label: 'Chuẩn bị', dot: colors.primary }
        : { label: 'Chưa tính', dot: '#94A3B8' };
    }
    if (run.status === 'draft') return { label: 'Chuẩn bị', dot: colors.primary };
    if (run.status === 'review') return { label: 'Kiểm tra', dot: '#D97706' };
    if (run.status === 'closed') return { label: 'Đã chốt', dot: '#0D9488' };
    return { label: 'Đã trả', dot: '#16A34A' };
  }, [results.length, run]);
  const subSections: Array<{ key: PayrollSection; label: string }> = [
    { key: 'overview', label: 'Bảng lương' },
    { key: 'adjustments', label: 'Điều chỉnh' },
    ...(canViewPolicies ? [{ key: 'policies' as const, label: 'Chính sách' }] : []),
    { key: 'mine', label: 'Phiếu lương' },
  ];

  return (
    <View style={{ flex: 1 }}>
    <ScrollView
      contentContainerStyle={[styles.content, { paddingBottom: 92 }]}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            void load(true);
          }}
          tintColor={colors.primary}
          colors={[colors.primary]}
        />
      }
    >
      {/* Sub-tabs */}
      {canViewAll ? (
        <SlidingSegmentBar
          items={subSections}
          activeKey={section}
          onSelect={setSection}
          style={{ marginHorizontal: -14, marginBottom: 6 }}
        />
      ) : null}

      <AnimatedFilterContent transitionKey={section}>
      {/* Minimalist 1-row Period & Status Header */}
      {canViewAll && (section === 'overview' || section === 'adjustments') ? (
        <View style={styles.periodHeaderRow}>
          <View style={styles.periodNavGroup}>
            <Pressable
              onPress={() => setPeriod((p) => shiftPeriod(p, -1))}
              hitSlop={10}
              style={({ pressed }) => [styles.periodNavBtn, pressed && { opacity: 0.5 }]}
            >
              <ChevronLeft size={18} strokeWidth={1.8} color="#475569" />
            </Pressable>
            <Pressable
              onPress={() => {
                setPickerYear(Number(period.slice(0, 4)) || new Date().getFullYear());
                setPeriodPickerOpen(true);
              }}
              hitSlop={6}
              style={({ pressed }) => [styles.periodTitleBtn, pressed && { opacity: 0.6 }]}
            >
              <Text style={styles.periodHeaderText}>Tháng {formatPeriodDisplay(period)}</Text>
              <ChevronDown size={14} strokeWidth={1.8} color="#64748B" />
            </Pressable>
            <Pressable
              onPress={() => setPeriod((p) => shiftPeriod(p, 1))}
              hitSlop={10}
              style={({ pressed }) => [styles.periodNavBtn, pressed && { opacity: 0.5 }]}
            >
              <ChevronRight size={18} strokeWidth={1.8} color="#475569" />
            </Pressable>
          </View>

          {section === 'overview' ? (
            <View style={styles.periodRightGroup}>
              <Pressable
                disabled={!canManage}
                onPress={() => setWorkflowSheetOpen(true)}
                style={({ pressed }) => [styles.statusInline, pressed && canManage && { opacity: 0.6 }]}
              >
                <View style={[styles.statusDot, { backgroundColor: currentStatusMeta.dot }]} />
                <Text style={styles.statusInlineText}>{currentStatusMeta.label}</Text>
              </Pressable>
              {canManage ? (
                <Pressable
                  accessibilityLabel="Thao tác kỳ lương"
                  disabled={actionLoading}
                  onPress={() => setWorkflowSheetOpen(true)}
                  hitSlop={8}
                  style={({ pressed }) => [styles.moreActionBtn, pressed && { opacity: 0.5 }]}
                >
                  {actionLoading ? (
                    <ActivityIndicator size="small" color={colors.primary} />
                  ) : (
                    <MoreHorizontal size={20} strokeWidth={1.8} color="#0F172A" />
                  )}
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}

      {loading ? (
        <CenteredPageLoader />
      ) : error ? (
        <Card style={styles.stateCard}>
          <PopupError error={error} />
          <Pressable onPress={() => void load()} style={styles.primaryBtn}>
            <Text style={styles.primaryBtnText}>Thử lại</Text>
          </Pressable>
        </Card>
      ) : section === 'mine' || !canViewAll ? (
        // ================= MY PAYSLIPS & RECONCILIATION =================
        !myPayslips.length && !myReconciliations.length ? (
          <View style={styles.stateCard}>
            <IgenHrEmptyState message="Chưa có bảng lương tạm tính hoặc phiếu lương nào được phát hành cho bạn." />
          </View>
        ) : (
          <View style={styles.list}>
            {myReconciliations.length > 0 ? (
              <>
                <Text style={styles.mineSectionHeading}>Bảng lương tạm tính (Đối soát)</Text>
                {myReconciliations.map((rec) => {
                  const st = getReconciliationStatus(rec);
                  return (
                    <Pressable
                      key={`rec-${rec.runId}-${rec.employeeId}`}
                      onPress={() => {
                        setRecQuestionBody("");
                        setRecQuestionField("net");
                        setSelectedRec(rec);
                      }}
                      style={({ pressed }) => [styles.empRow, pressed && styles.empRowPressed]}
                    >
                      <View style={styles.empRowLeft}>
                        <Text numberOfLines={1} style={styles.empName}>
                          Tháng {formatPeriodDisplay(rec.periodKey)}
                        </Text>
                        <Text numberOfLines={1} style={[styles.empMeta, { color: st.color, fontWeight: "600" }]}>
                          {st.label}
                        </Text>
                      </View>
                      <View style={styles.empRowRight}>
                        <Text style={styles.empAmount}>{formatVnd(rec.snapshot?.values?.net)}</Text>
                        <ChevronRight size={15} strokeWidth={1.7} color="#CBD5E1" />
                      </View>
                    </Pressable>
                  );
                })}
              </>
            ) : null}

            {myPayslips.length > 0 ? (
              <>
                {myReconciliations.length > 0 ? (
                  <Text style={[styles.mineSectionHeading, { marginTop: 14 }]}>Phiếu lương chính thức</Text>
                ) : null}
                {myPayslips.map((slip, idx) => (
                  <Pressable
                    key={slip._id || slip.id || slip.runId || idx}
                    onPress={() => setSelectedSlip(slip)}
                    style={({ pressed }) => [styles.empRow, pressed && styles.empRowPressed]}
                  >
                    <View style={styles.empRowLeft}>
                      <Text numberOfLines={1} style={styles.empName}>
                        Tháng {formatPeriodDisplay(slip.periodKey || period)}
                      </Text>
                      <Text numberOfLines={1} style={styles.empMeta}>
                        Thu nhập {formatCompactMoney(slip.grossSalary)} · Khấu trừ{' '}
                        {formatCompactMoney(slip.totalDeductions ?? slip.deductions ?? 0)}
                      </Text>
                    </View>
                    <View style={styles.empRowRight}>
                      <Text style={styles.empAmount}>{formatVnd(slip.netSalary ?? slip.grossSalary)}</Text>
                      <ChevronRight size={15} strokeWidth={1.7} color="#CBD5E1" />
                    </View>
                  </Pressable>
                ))}
              </>
            ) : null}
          </View>
        )
      ) : section === 'policies' ? (
        // ================= POLICIES =================
        !policies.length ? (
          <View style={styles.stateCard}>
            <IgenHrEmptyState message="Chưa có chính sách lương nào." />
          </View>
        ) : (
          <View style={styles.list}>
            {policies.map((pol) => {
              const dotColor =
                pol.status === 'active' ? '#16A34A' : pol.status === 'retired' ? '#94A3B8' : colors.primary;
              const statusText =
                pol.status === 'active'
                  ? 'Đang áp dụng'
                  : pol.status === 'retired'
                    ? 'Ngừng dùng'
                    : 'Bản nháp';
              const metaParts = [
                pol.code || null,
                pol.effectiveFrom
                  ? `${pol.effectiveFrom.slice(0, 10)}${pol.effectiveTo ? ` → ${pol.effectiveTo.slice(0, 10)}` : ''}`
                  : null,
              ].filter(Boolean);
              return (
                <Pressable
                  key={pol._id}
                  onPress={() => setSelectedPolicy(pol)}
                  style={({ pressed }) => [styles.empRow, pressed && styles.empRowPressed]}
                >
                  <View style={styles.empRowLeft}>
                    <Text numberOfLines={1} style={styles.empName}>{pol.name}</Text>
                    {metaParts.length ? (
                      <Text numberOfLines={1} style={styles.empMeta}>{metaParts.join(' · ')}</Text>
                    ) : null}
                  </View>
                  <View style={styles.empRowRight}>
                    <View style={styles.statusInline}>
                      <View style={[styles.statusDot, { backgroundColor: dotColor }]} />
                      <Text style={styles.statusInlineText}>{statusText}</Text>
                    </View>
                    <ChevronRight size={15} strokeWidth={1.7} color="#CBD5E1" />
                  </View>
                </Pressable>
              );
            })}
          </View>
        )
      ) : section === 'adjustments' ? (
        // ================= ADJUSTMENTS =================
        <>
          {!adjustments.length ? (
            <View style={styles.stateCard}>
              <IgenHrEmptyState message={`Chưa có khoản thưởng / phụ cấp / khấu trừ nào kỳ ${formatPeriodDisplay(period)}.`} />
            </View>
          ) : (
            <View style={styles.list}>
              {adjustments.map((adj) => {
                const kindLabel = ADJ_KINDS.find((k) => k.value === adj.kind)?.label || adj.kind;
                const dotColor =
                  adj.status === 'approved' ? '#16A34A' : adj.status === 'rejected' ? '#DC2626' : '#D97706';
                const statusText =
                  adj.status === 'approved'
                    ? 'Đã duyệt'
                    : adj.status === 'rejected'
                      ? 'Từ chối'
                      : 'Chờ duyệt';
                return (
                  <Pressable
                    key={adj._id}
                    onPress={() => setSelectedAdj(adj)}
                    style={({ pressed }) => [styles.empRow, pressed && styles.empRowPressed]}
                  >
                    <View style={styles.empRowLeft}>
                      <Text numberOfLines={1} style={styles.empName}>
                        {adj.employeeName || 'Nhân viên'}
                      </Text>
                      <View style={styles.adjMetaRow}>
                        <Text numberOfLines={1} style={styles.empMeta}>
                          {kindLabel}
                          {adj.reason ? ` · ${adj.reason}` : ''}
                        </Text>
                      </View>
                      <View style={styles.statusInlineTight}>
                        <View style={[styles.statusDot, { backgroundColor: dotColor }]} />
                        <Text style={styles.adjStatusText}>{statusText}</Text>
                      </View>
                    </View>
                    <View style={styles.empRowRight}>
                      <Text style={styles.empAmount}>{formatVnd(adj.amount)}</Text>
                      <ChevronRight size={15} strokeWidth={1.7} color="#CBD5E1" />
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}
        </>
      ) : (
        // ================= OVERVIEW (PERIOD RUN & RESULTS) =================
        <>
          {/* Clean Borderless Hero Summary */}
          {run?.effectiveError ? (
            <PopupError error={`Không thể xác thực số liệu bảng lương. Dữ liệu bị ẩn để tránh hiển thị sai. (${run.effectiveError.code || 'PAYROLL_EFFECTIVE_UNAVAILABLE'})`} />
          ) : (
            <View style={styles.heroSummary}>
              <Text style={styles.heroLabel}>
                {run ? 'Tổng thực lĩnh' : 'Tổng lương cơ bản'} · {totals.count} nhân sự
              </Text>
              <Text style={styles.heroAmount}>
                {formatVnd(run ? totals.net : totals.base)}
              </Text>
              <View style={styles.heroMetricsRow}>
                {run ? (
                  <>
                    <View style={styles.heroMetricCol}>
                      <Text style={styles.heroMetricLabel}>Tổng thu nhập</Text>
                      <Text style={styles.heroMetricVal}>{formatCompactMoney(totals.gross)}</Text>
                    </View>
                    <View style={styles.heroMetricSep} />
                    <View style={styles.heroMetricCol}>
                      <Text style={styles.heroMetricLabel}>Tổng khấu trừ</Text>
                      <Text style={styles.heroMetricVal}>{formatCompactMoney(totals.ded)}</Text>
                    </View>
                  </>
                ) : (
                  <>
                    <View style={styles.heroMetricCol}>
                      <Text style={styles.heroMetricLabel}>Tổng ngày công</Text>
                      <Text style={styles.heroMetricVal}>
                        {totals.workedDays.toLocaleString('vi-VN', { maximumFractionDigits: 2 })}
                      </Text>
                    </View>
                    <View style={styles.heroMetricSep} />
                    <View style={styles.heroMetricCol}>
                      <Text style={styles.heroMetricLabel}>Thiếu công</Text>
                      <Text style={styles.heroMetricVal}>{totals.shortageEmployees} nhân sự</Text>
                    </View>
                  </>
                )}
              </View>
            </View>
          )}

          <View style={styles.searchPill}>
            <Search size={15} strokeWidth={1.7} color="#94A3B8" />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Tìm nhân viên..."
              placeholderTextColor="#94A3B8"
              style={styles.searchField}
            />
            {search ? (
              <Pressable onPress={() => setSearch('')} hitSlop={8}>
                <X size={14} color="#94A3B8" />
              </Pressable>
            ) : null}
          </View>

          {run?.effectiveError ? null : !filteredResults.length ? (
            <View style={styles.stateCard}>
              <IgenHrEmptyState
                message={`Chưa có kết quả bảng lương kỳ ${formatPeriodDisplay(period)}.${canManage && (!run || run.status === 'draft') ? ' Chạm nút ••• ở góc trên để tính / xử lý lương.' : ''}`}
              />
            </View>
          ) : (
            <View style={styles.list}>
              {filteredResults.map((row, idx) => {
                const kpi = row.employeeId ? kpiByEmp[row.employeeId] : undefined;
                const recItem = row.employeeId ? runRecByEmp[String(row.employeeId)] : undefined;
                const recStatus = recItem ? getReconciliationStatus(recItem) : null;
                const dedVal = row.totalDeductions ?? row.deductions ?? 0;
                const metaParts = run
                  ? [
                      row.department || null,
                      row.actualWorkDays != null ? `Công ${row.actualWorkDays}` : null,
                      typeof kpi === 'number' ? `KPI ${kpi.toFixed(0)}%` : null,
                      dedVal > 0 ? `Khấu trừ ${formatCompactMoney(dedVal)}` : null,
                    ].filter(Boolean)
                  : [
                      row.department || null,
                      `Công ${row.workedDays ?? row.actualWorkDays ?? 0}`,
                      (row.shortageDays ?? 0) > 0 ? `Thiếu ${row.shortageDays}` : null,
                    ].filter(Boolean);
                return (
                  <Pressable
                    key={row._id || row.id || row.employeeId || idx}
                    onPress={() => setSelectedSlip(row)}
                    style={({ pressed }) => [styles.empRow, pressed && styles.empRowPressed]}
                  >
                    <View style={styles.empRowLeft}>
                      <Text numberOfLines={1} style={styles.empName}>
                        {row.employeeName || 'Nhân viên'}
                      </Text>
                      {metaParts.length || recStatus ? (
                        <Text numberOfLines={1} style={styles.empMeta}>
                          {metaParts.join(' · ')}
                          {recStatus ? (
                            <>
                              {metaParts.length ? ' · ' : ''}
                              <Text style={{ color: recStatus.color, fontWeight: "600" }}>{recStatus.label}</Text>
                            </>
                          ) : null}
                        </Text>
                      ) : null}
                    </View>
                    <View style={styles.empRowRight}>
                      <Text style={styles.empAmount}>
                        {run
                          ? formatVnd(row.netSalary ?? row.grossSalary)
                          : formatVnd(row.monthlySalary ?? row.baseSalary)}
                      </Text>
                      <ChevronRight size={15} strokeWidth={1.7} color="#CBD5E1" />
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}
        </>
      )}
      </AnimatedFilterContent>

      {/* Employee Reconciliation Detail Full-Screen Page */}
      <FullScreenFormModal
        visible={Boolean(selectedRec)}
        title="Đối soát bảng lương tạm tính"
        onClose={() => setSelectedRec(null)}
      >
        {selectedRec ? (() => {
          const st = getReconciliationStatus(selectedRec);
          const isConfirmed = Boolean(selectedRec.confirmedChecksum && selectedRec.confirmedChecksum === selectedRec.snapshot?.checksum && !selectedRec.stale);
          const hasOpenIssue = Boolean(selectedRec.issues?.some((i) => i.status === "open"));
          const canAct = selectedRec.runStatus === "draft" && !selectedRec.stale;
          const visibleFields = RECONCILIATION_FIELDS.filter((f) => {
            const val = Number(selectedRec.snapshot?.values?.[f.key] ?? 0);
            return f.key === "workedMinutes" || f.key === "baseSalary" || f.key === "adjustedBase" || f.key === "net" || val !== 0;
          });
          return (
            <View style={{ paddingBottom: 20 }}>
              <View style={styles.slipHero}>
                <Text style={styles.slipHeroSub}>
                  {selectedRec.employeeName || "Tôi"} · Tháng {formatPeriodDisplay(selectedRec.periodKey)}
                </Text>
                <Text style={styles.slipHeroAmount}>
                  {formatVnd(selectedRec.snapshot?.values?.net)}
                </Text>
                <Text style={[styles.slipHeroCaption, { color: st.color, fontWeight: "600" }]}>
                  {st.label}
                </Text>
              </View>

              <Text style={styles.slipSectionHeading}>Chi tiết bảng lương tạm tính</Text>
              {visibleFields.map((f, index) => (
                <View
                  key={f.key}
                  style={[styles.infoRow, index === visibleFields.length - 1 && { borderBottomWidth: 0 }]}
                >
                  <Text style={styles.muted}>{f.label}</Text>
                  <Text style={[styles.infoVal, f.key === "net" && { fontWeight: "700", color: colors.ink }]}>
                    {formatReconciliationValue(f.key, selectedRec.snapshot?.values?.[f.key])}
                  </Text>
                </View>
              ))}

              {selectedRec.stale ? (
                <View style={styles.reviewBox}>
                  <Text style={[styles.muted, { color: "#D97706" }]}>
                    Kế toán đã cập nhật số liệu mới. Vui lòng chờ phát hành lại bản tạm tính để xác nhận.
                  </Text>
                </View>
              ) : isConfirmed ? (
                <View style={styles.reviewBox}>
                  <Text style={[styles.muted, { color: "#16A34A", fontWeight: "600" }]}>
                    Bạn đã xác nhận bảng lương tạm tính này.
                  </Text>
                </View>
              ) : null}

              {canAct && !isConfirmed && !hasOpenIssue ? (
                <View style={{ marginTop: 14 }}>
                  <Pressable
                    disabled={recSubmitting}
                    onPress={() => {
                      showHrConfirm({
                        title: "Xác nhận bảng lương?",
                        message: `Xác nhận số liệu bảng lương tạm tính tháng ${formatPeriodDisplay(selectedRec.periodKey)} là chính xác?`,
                        confirmLabel: "Xác nhận",
                        onConfirm: () => { void onConfirmMyReconciliation(selectedRec); },
                      });
                    }}
                    style={[styles.submitBtn, recSubmitting && styles.disabled]}
                  >
                    <Text style={styles.submitBtnText}>
                      {recSubmitting ? "Đang xác nhận..." : "Xác nhận bảng lương"}
                    </Text>
                  </Pressable>
                </View>
              ) : null}

              {selectedRec.issues?.length ? (
                <View style={styles.reviewBox}>
                  <Text style={styles.slipSectionHeading}>Lịch sử thắc mắc / khiếu nại</Text>
                  {selectedRec.issues.map((issue) => {
                    const fLabel = RECONCILIATION_FIELDS.find((f) => f.key === issue.field)?.label || issue.field;
                    return (
                      <View key={issue.id} style={styles.recIssueCard}>
                        <View style={styles.infoRow}>
                          <Text style={styles.infoVal}>{fLabel}</Text>
                          <Text style={{ fontSize: 12, fontWeight: "600", color: issue.status === "open" ? "#DC2626" : "#16A34A" }}>
                            {issue.status === "open" ? "Đang mở" : "Đã giải quyết"}
                          </Text>
                        </View>
                        {issue.messages.map((m) => (
                          <Text key={m.id} style={styles.muted}>
                            {m.authorName}: {m.body}
                          </Text>
                        ))}
                      </View>
                    );
                  })}
                </View>
              ) : null}

              {canAct ? (
                <View style={styles.reviewBox}>
                  <Text style={styles.label}>Gửi thắc mắc / khiếu nại khoản lương</Text>
                  <HrFormSelectRow
                    label="Khoản mục"
                    value={recQuestionField}
                    options={RECONCILIATION_FIELDS.map((f) => ({ value: f.key, label: f.label }))}
                    onSelect={(v) => setRecQuestionField(v as HrPayrollReconciliationField)}
                  />
                  <TextInput
                    value={recQuestionBody}
                    onChangeText={setRecQuestionBody}
                    multiline
                    placeholder="Nhập nội dung cần kiểm tra lại..."
                    placeholderTextColor="#94A3B8"
                    style={[styles.field, { minHeight: 68, textAlignVertical: "top" }]}
                  />
                  <Pressable
                    disabled={recSubmitting}
                    onPress={() => void onAskMyReconciliation(selectedRec)}
                    style={[styles.secondarySubmitBtn, recSubmitting && styles.disabled]}
                  >
                    <Text style={styles.secondarySubmitBtnText}>
                      {recSubmitting ? "Đang gửi..." : "Gửi khiếu nại"}
                    </Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          );
        })() : null}
      </FullScreenFormModal>

      {/* Payslip Detail Full-Screen Page */}
      <FullScreenFormModal
        visible={Boolean(selectedSlip)}
        title="Chi tiết phiếu lương"
        onClose={() => setSelectedSlip(null)}
      >
        {selectedSlip ? (
          <View style={{ paddingBottom: 16 }}>
            <View style={styles.slipHero}>
              <Text style={styles.slipHeroSub}>
                {selectedSlip.employeeName || 'Tôi'} · Tháng {formatPeriodDisplay(selectedSlip.periodKey || period)}
              </Text>
              <Text style={styles.slipHeroAmount}>
                {formatVnd(selectedSlip.netSalary ?? selectedSlip.grossSalary)}
              </Text>
              <Text style={styles.slipHeroCaption}>Thực lĩnh (Net)</Text>
            </View>

            <Text style={styles.slipSectionHeading}>Chi tiết thu nhập & khấu trừ</Text>
            {selectedSlip.actualWorkDays != null ? (
              <View style={styles.infoRow}>
                <Text style={styles.muted}>Ngày công thực tế</Text>
                <Text style={styles.infoVal}>
                  {selectedSlip.actualWorkDays}
                  {selectedSlip.standardWorkDays ? ` / ${selectedSlip.standardWorkDays}` : ''}
                </Text>
              </View>
            ) : null}
            {selectedSlip.baseSalary != null ? (
              <View style={styles.infoRow}>
                <Text style={styles.muted}>Lương cơ bản</Text>
                <Text style={styles.infoVal}>{formatVnd(selectedSlip.baseSalary)}</Text>
              </View>
            ) : null}
            {selectedSlip.allowances ? (
              <View style={styles.infoRow}>
                <Text style={styles.muted}>Phụ cấp</Text>
                <Text style={styles.infoVal}>{formatVnd(selectedSlip.allowances)}</Text>
              </View>
            ) : null}
            {selectedSlip.bonus ? (
              <View style={styles.infoRow}>
                <Text style={styles.muted}>Thưởng</Text>
                <Text style={styles.infoVal}>{formatVnd(selectedSlip.bonus)}</Text>
              </View>
            ) : null}
            <View style={styles.infoRow}>
              <Text style={styles.muted}>Tổng thu nhập (Gross)</Text>
              <Text style={styles.infoVal}>{formatVnd(selectedSlip.grossSalary)}</Text>
            </View>
            <View style={[styles.infoRow, { borderBottomWidth: 0 }]}>
              <Text style={styles.muted}>Tổng khấu trừ</Text>
              <Text style={styles.infoVal}>
                -{formatVnd(selectedSlip.totalDeductions ?? selectedSlip.deductions ?? 0)}
              </Text>
            </View>

            {canReconcile && selectedSlip.runId && section === 'mine' ? (
              <View style={styles.reviewBox}>
                <Text style={styles.label}>Gửi thắc mắc / yêu cầu đối soát</Text>
                <TextInput
                  value={reviewMsg}
                  onChangeText={setReviewMsg}
                  multiline
                  placeholder="Nhập nội dung cần kiểm tra lại..."
                  placeholderTextColor="#94A3B8"
                  style={[styles.field, { minHeight: 68, textAlignVertical: 'top' }]}
                />
                <Pressable
                  disabled={sendingReview}
                  onPress={() => void onSendReviewRequest()}
                  style={[styles.submitBtn, sendingReview && styles.disabled]}
                >
                  <Text style={styles.submitBtnText}>
                    {sendingReview ? 'Đang gửi...' : 'Gửi yêu cầu đối soát'}
                  </Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        ) : null}
      </FullScreenFormModal>

      {/* Create Adjustment Full-Screen Page */}
      <FullScreenFormModal
        visible={adjOpen}
        title="Thêm điều chỉnh lương"
        cancelLabel="Hủy"
        onSave={() => void onCreateAdjustment()}
        saving={actionLoading}
        onClose={() => setAdjOpen(false)}
      >
        <View>
          <HrFormSectionTitle title="Thông tin điều chỉnh" />
          <HrFormSelectRow
            label="Nhân viên *"
            sheetTitle="Chọn nhân viên"
            value={adjEmpId}
            placeholder="Chọn nhân viên"
            options={employees.map((emp) => ({
              value: emp.uid || emp._id || emp.id || '',
              label: emp.displayName,
              subtitle: [emp.jobTitle || emp.position, emp.department].filter(Boolean).join(' · ') || undefined,
            }))}
            onSelect={setAdjEmpId}
          />
          <HrFormSelectRow
            label="Loại điều chỉnh"
            sheetTitle="Chọn loại điều chỉnh"
            value={adjKind}
            options={ADJ_KINDS.map((k) => ({ value: k.value, label: k.label }))}
            onSelect={(val) => setAdjKind(val as typeof adjKind)}
          />
          <HrFormInputRow
            label="Số tiền (VNĐ) *"
            value={adjAmount}
            onChangeText={setAdjAmount}
            keyboardType="numeric"
            placeholder="VD: 500000"
          />
          <HrFormInputRow
            label="Lý do *"
            value={adjReason}
            onChangeText={setAdjReason}
            placeholder="VD: Thưởng hoàn thành dự án..."
            last
          />
        </View>
      </FullScreenFormModal>

      {/* Reopen Run Full-Screen Page */}
      <FullScreenFormModal
        visible={reopenOpen}
        title={`Mở lại kỳ lương ${formatPeriodDisplay(period)}`}
        cancelLabel="Hủy"
        onSave={() => {
          if (!run || !reopenReason.trim()) return;
          void runAction(async () => {
            await reopenPayrollRun(run._id, run.version, reopenReason.trim(), branchId);
            setReopenOpen(false);
          }, 'Đã mở lại kỳ lương.');
        }}
        saveLabel="Xác nhận"
        saving={actionLoading}
        onClose={() => setReopenOpen(false)}
      >
        <View>
          <HrFormSectionTitle title="Thông tin mở lại kỳ lương" />
          <HrFormInputRow
            label="Lý do mở lại *"
            value={reopenReason}
            onChangeText={setReopenReason}
            multiline
            placeholder="Nhập lý do mở lại bảng lương..."
            last
          />
        </View>
      </FullScreenFormModal>

      {/* Adjustment Detail Full-Screen Page */}
      <FullScreenFormModal
        visible={Boolean(selectedAdj)}
        title="Chi tiết điều chỉnh lương"
        onClose={() => setSelectedAdj(null)}
        menuItems={
          selectedAdj && canManage && selectedAdj.status === 'pending'
            ? [
                {
                  key: 'approve',
                  label: 'Phê duyệt',
                  icon: <HrApproveIcon size={20} />,
                  onPress: () => {
                    const id = selectedAdj._id;
                    setSelectedAdj(null);
                    void runAction(
                      () => approvePayrollAdjustment(period, id, branchId),
                      'Đã phê duyệt điều chỉnh lương.',
                    );
                  },
                },
                {
                  key: 'reject',
                  label: 'Từ chối',
                  icon: <HrRejectIcon size={20} />,
                  destructive: true,
                  onPress: () => {
                    const id = selectedAdj._id;
                    setSelectedAdj(null);
                    void runAction(
                      () => rejectPayrollAdjustment(period, id, branchId),
                      'Đã từ chối điều chỉnh lương.',
                    );
                  },
                },
              ]
            : undefined
        }
      >
        {selectedAdj ? (
          <View style={{ gap: 8, paddingBottom: 12 }}>
            <View style={styles.infoRow}>
              <Text style={styles.muted}>Nhân viên</Text>
              <Text style={styles.infoVal}>{selectedAdj.employeeName || 'Nhân viên'}</Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.muted}>Loại điều chỉnh</Text>
              <Text style={styles.infoVal}>
                {ADJ_KINDS.find((k) => k.value === selectedAdj.kind)?.label || selectedAdj.kind}
              </Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.muted}>Số tiền</Text>
              <Text style={[styles.infoVal, { color: '#0F172A', fontWeight: '600', fontVariant: ['tabular-nums'] }]}>{formatVnd(selectedAdj.amount)}</Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.muted}>Trạng thái</Text>
              <Text style={styles.infoVal}>
                {selectedAdj.status === 'approved'
                  ? 'Đã duyệt'
                  : selectedAdj.status === 'rejected'
                    ? 'Từ chối'
                    : 'Chờ duyệt'}
              </Text>
            </View>
            {selectedAdj.reason ? (
              <>
                <Text style={styles.label}>Lý do</Text>
                <Text style={styles.muted}>{selectedAdj.reason}</Text>
              </>
            ) : null}
          </View>
        ) : null}
      </FullScreenFormModal>

      {/* Policy Detail Full-Screen Page */}
      <FullScreenFormModal
        visible={Boolean(selectedPolicy)}
        title="Chi tiết chính sách lương"
        onClose={() => setSelectedPolicy(null)}
      >
        {selectedPolicy ? (
          <View style={{ gap: 8, paddingBottom: 12 }}>
            <View style={styles.infoRow}>
              <Text style={styles.muted}>Mã chính sách</Text>
              <Text style={styles.infoVal}>{selectedPolicy.code}</Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.muted}>Tên chính sách</Text>
              <Text style={styles.infoVal}>{selectedPolicy.name}</Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.muted}>Trạng thái</Text>
              <Text style={styles.infoVal}>
                {selectedPolicy.status === 'active'
                  ? 'Đang áp dụng'
                  : selectedPolicy.status === 'retired'
                    ? 'Ngừng dùng'
                    : 'Bản nháp'}
              </Text>
            </View>
            {selectedPolicy.effectiveFrom ? (
              <View style={styles.infoRow}>
                <Text style={styles.muted}>Hiệu lực</Text>
                <Text style={styles.infoVal}>
                  {selectedPolicy.effectiveFrom.slice(0, 10)}
                  {selectedPolicy.effectiveTo ? ` → ${selectedPolicy.effectiveTo.slice(0, 10)}` : ''}
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}
      </FullScreenFormModal>
    </ScrollView>
    {canManage && section === 'adjustments' ? (
      <HrFab
        label="Thêm điều chỉnh lương"
        onPress={() => {
          setAdjEmpId(employees[0]?.uid || employees[0]?._id || '');
          setAdjOpen(true);
        }}
      />
    ) : null}

      {/* Minimalist Payroll Workflow Action Bottom Sheet */}
      <Modal
        visible={workflowSheetOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setWorkflowSheetOpen(false)}
      >
        <Pressable style={styles.workflowBackdrop} onPress={() => setWorkflowSheetOpen(false)}>
          <Pressable style={styles.workflowSheet} onPress={() => {}}>
            <View style={styles.workflowHandle} />
            <View style={styles.workflowHeader}>
              <Text style={styles.workflowTitle}>Tháng {formatPeriodDisplay(period)}</Text>
              <Pressable onPress={() => setWorkflowSheetOpen(false)} hitSlop={10}>
                <X size={20} strokeWidth={1.7} color="#64748B" />
              </Pressable>
            </View>

            {/* Minimalist Dot Stepper */}
            <View style={styles.stepperWrap}>
              {STEPS.map((st, idx) => {
                const done = stepIndex > idx;
                const current = stepIndex === idx;
                return (
                  <View key={st.key} style={styles.stepperItem}>
                    <View style={styles.stepperTrackRow}>
                      <View
                        style={[
                          styles.stepperLine,
                          idx === 0 && { backgroundColor: 'transparent' },
                          (done || current) && idx > 0 && { backgroundColor: '#0F172A' },
                        ]}
                      />
                      <View
                        style={[
                          styles.stepperDot,
                          done && styles.stepperDotDone,
                          current && styles.stepperDotCurrent,
                        ]}
                      />
                      <View
                        style={[
                          styles.stepperLine,
                          idx === STEPS.length - 1 && { backgroundColor: 'transparent' },
                          done && { backgroundColor: '#0F172A' },
                        ]}
                      />
                    </View>
                    <Text
                      style={[
                        styles.stepperLabel,
                        (done || current) && styles.stepperLabelActive,
                      ]}
                    >
                      {st.label}
                    </Text>
                  </View>
                );
              })}
            </View>

            <View style={styles.workflowActionList}>
              {!run || run.status === 'draft' ? (
                <Pressable
                  disabled={actionLoading}
                  onPress={() => {
                    setWorkflowSheetOpen(false);
                    void runAction(
                      () =>
                        run?.activeRevisionId
                          ? calculatePayrollRun(run._id, run.version, branchId)
                          : processPayrollPeriod(period, branchId),
                      `Đã tính bảng lương kỳ ${formatPeriodDisplay(period)}.`,
                    );
                  }}
                  style={({ pressed }) => [
                    styles.workflowRow,
                    pressed && styles.workflowRowPressed,
                    actionLoading && styles.disabled,
                  ]}
                >
                  <Play size={18} strokeWidth={1.7} color="#0F172A" />
                  <View style={styles.workflowRowText}>
                    <Text style={styles.workflowRowTitle}>Tính & xử lý lương</Text>
                    <Text style={styles.workflowRowSub}>Đồng bộ công và tính bảng lương kỳ này</Text>
                  </View>
                  <ChevronRight size={16} strokeWidth={1.7} color="#CBD5E1" />
                </Pressable>
              ) : null}

              {run?.status === 'draft' && effectiveDataAvailable ? (
                <Pressable
                  disabled={actionLoading}
                  onPress={() => {
                    setWorkflowSheetOpen(false);
                    showHrConfirm({
                      title: 'Phát hành đối soát tạm tính?',
                      message: `Gửi bảng lương tạm tính tháng ${formatPeriodDisplay(period)} tới nhân viên để kiểm tra và xác nhận trước khi chốt kỳ lương?`,
                      confirmLabel: 'Phát hành đối soát',
                      onConfirm: () => {
                        void runAction(
                          async () => { await publishPayrollReconciliation(run._id, run.version ?? 0, branchId); },
                          'Đã phát hành bảng lương tạm tính cho nhân viên đối soát.',
                        );
                      },
                    });
                  }}
                  style={({ pressed }) => [
                    styles.workflowRow,
                    pressed && styles.workflowRowPressed,
                    actionLoading && styles.disabled,
                  ]}
                >
                  <Send size={18} strokeWidth={1.7} color="#0F172A" />
                  <View style={styles.workflowRowText}>
                    <Text style={styles.workflowRowTitle}>Phát hành đối soát tạm tính</Text>
                    <Text style={styles.workflowRowSub}>Gửi bản tạm tính để nhân viên kiểm tra & xác nhận</Text>
                  </View>
                  <ChevronRight size={16} strokeWidth={1.7} color="#CBD5E1" />
                </Pressable>
              ) : null}

              {run?.status === 'draft' ? (
                <Pressable
                  disabled={actionLoading}
                  onPress={() => {
                    setWorkflowSheetOpen(false);
                    void runAction(
                      () =>
                        run.activeRevisionId
                          ? reviewPayrollRun(run._id, run.version, branchId)
                          : reviewPayrollPeriod(period, branchId),
                      'Đã chuyển bảng lương sang bước Kiểm tra.',
                    );
                  }}
                  style={({ pressed }) => [
                    styles.workflowRow,
                    pressed && styles.workflowRowPressed,
                    actionLoading && styles.disabled,
                  ]}
                >
                  <ClipboardCheck size={18} strokeWidth={1.7} color="#0F172A" />
                  <View style={styles.workflowRowText}>
                    <Text style={styles.workflowRowTitle}>Chuyển Kiểm tra</Text>
                    <Text style={styles.workflowRowSub}>Chuyển kỳ nháp sang bước rà soát số liệu</Text>
                  </View>
                  <ChevronRight size={16} strokeWidth={1.7} color="#CBD5E1" />
                </Pressable>
              ) : null}

              {run?.status === 'review' ? (
                <Pressable
                  disabled={actionLoading || !effectiveDataAvailable}
                  onPress={() => {
                    setWorkflowSheetOpen(false);
                    showHrConfirm({
                      title: 'Chốt bảng lương?',
                      message: `Xác nhận chốt bảng lương tháng ${formatPeriodDisplay(period)}? Sau khi chốt bạn sẽ không thể chỉnh sửa số liệu nếu không mở lại kỳ.`,
                      confirmLabel: 'Chốt bảng lương',
                      onConfirm: () => {
                        void runAction(
                          () =>
                            run.activeRevisionId
                              ? closePayrollRun(run._id, run.version, branchId)
                              : closePayrollPeriod(period, branchId),
                          'Đã chốt bảng lương kỳ này.',
                        );
                      },
                    });
                  }}
                  style={({ pressed }) => [
                    styles.workflowRow,
                    pressed && styles.workflowRowPressed,
                    (actionLoading || !effectiveDataAvailable) && styles.disabled,
                  ]}
                >
                  <Lock size={18} strokeWidth={1.7} color="#0F172A" />
                  <View style={styles.workflowRowText}>
                    <Text style={styles.workflowRowTitle}>Chốt bảng lương</Text>
                    <Text style={styles.workflowRowSub}>Xác nhận số liệu cuối cùng cho kỳ lương</Text>
                  </View>
                  <ChevronRight size={16} strokeWidth={1.7} color="#CBD5E1" />
                </Pressable>
              ) : null}

              {run?.status === 'closed' ? (
                <>
                  {canPublishPayslips && effectiveDataAvailable ? (
                    <Pressable
                      disabled={actionLoading}
                      onPress={() => {
                        setWorkflowSheetOpen(false);
                        showHrConfirm({
                          title: 'Phát hành phiếu lương?',
                          message: `Gửi phiếu lương tháng ${formatPeriodDisplay(period)} tới tất cả nhân sự trong kỳ để họ tự tra cứu?`,
                          confirmLabel: 'Phát hành',
                          onConfirm: () => {
                            void runAction(
                              () => publishPayrollPayslips(run._id, branchId),
                              'Đã phát hành phiếu lương cho nhân viên.',
                            );
                          },
                        });
                      }}
                      style={({ pressed }) => [
                        styles.workflowRow,
                        pressed && styles.workflowRowPressed,
                        actionLoading && styles.disabled,
                      ]}
                    >
                      <Send size={18} strokeWidth={1.7} color="#0F172A" />
                      <View style={styles.workflowRowText}>
                        <Text style={styles.workflowRowTitle}>Phát hành phiếu lương</Text>
                        <Text style={styles.workflowRowSub}>Gửi phiếu lương để nhân viên tự xem</Text>
                      </View>
                      <ChevronRight size={16} strokeWidth={1.7} color="#CBD5E1" />
                    </Pressable>
                  ) : null}

                  {canMarkPaid ? (
                    <Pressable
                      disabled={actionLoading}
                      onPress={() => {
                        setWorkflowSheetOpen(false);
                        showHrConfirm({
                          title: 'Đánh dấu đã trả lương?',
                          message: `Xác nhận đã hoàn tất chi trả lương tháng ${formatPeriodDisplay(period)} cho nhân sự?`,
                          confirmLabel: 'Xác nhận đã trả',
                          onConfirm: () => {
                            void runAction(
                              () => markPayrollRunPaid(run._id, run.version, branchId),
                              'Đã đánh dấu trả lương hoàn tất.',
                            );
                          },
                        });
                      }}
                      style={({ pressed }) => [
                        styles.workflowRow,
                        pressed && styles.workflowRowPressed,
                        actionLoading && styles.disabled,
                      ]}
                    >
                      <Check size={18} strokeWidth={1.7} color="#0F172A" />
                      <View style={styles.workflowRowText}>
                        <Text style={styles.workflowRowTitle}>Đánh dấu đã trả lương</Text>
                        <Text style={styles.workflowRowSub}>Hoàn tất chi trả lương cho kỳ này</Text>
                      </View>
                      <ChevronRight size={16} strokeWidth={1.7} color="#CBD5E1" />
                    </Pressable>
                  ) : null}

                  <Pressable
                    onPress={() => {
                      setWorkflowSheetOpen(false);
                      setReopenReason('');
                      setReopenOpen(true);
                    }}
                    style={({ pressed }) => [
                      styles.workflowRow,
                      pressed && styles.workflowRowPressed,
                    ]}
                  >
                    <RotateCcw size={18} strokeWidth={1.7} color="#B45309" />
                    <View style={styles.workflowRowText}>
                      <Text style={[styles.workflowRowTitle, { color: '#B45309' }]}>Mở lại kỳ lương</Text>
                      <Text style={styles.workflowRowSub}>Đưa bảng lương về nháp để chỉnh sửa</Text>
                    </View>
                    <ChevronRight size={16} strokeWidth={1.7} color="#CBD5E1" />
                  </Pressable>
                </>
              ) : null}

              {run?.status === 'paid' ? (
                <View style={styles.workflowDoneBox}>
                  <Text style={styles.muted}>Kỳ lương này đã hoàn tất chi trả.</Text>
                </View>
              ) : null}
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Quick Month / Year Picker Bottom Sheet */}
      <Modal
        visible={periodPickerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setPeriodPickerOpen(false)}
      >
        <Pressable style={styles.workflowBackdrop} onPress={() => setPeriodPickerOpen(false)}>
          <Pressable style={styles.workflowSheet} onPress={() => {}}>
            <View style={styles.workflowHandle} />
            <View style={styles.workflowHeader}>
              <View style={styles.periodNavGroup}>
                <Pressable
                  onPress={() => setPickerYear((y) => y - 1)}
                  hitSlop={10}
                  style={({ pressed }) => [styles.periodNavBtn, pressed && { opacity: 0.5 }]}
                >
                  <ChevronLeft size={18} strokeWidth={1.8} color="#475569" />
                </Pressable>
                <Text style={styles.workflowTitle}>Năm {pickerYear}</Text>
                <Pressable
                  onPress={() => setPickerYear((y) => y + 1)}
                  hitSlop={10}
                  style={({ pressed }) => [styles.periodNavBtn, pressed && { opacity: 0.5 }]}
                >
                  <ChevronRight size={18} strokeWidth={1.8} color="#475569" />
                </Pressable>
              </View>
              <Pressable
                onPress={() => {
                  const now = new Date();
                  const cur = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
                  setPeriod(cur);
                  setPeriodPickerOpen(false);
                }}
                hitSlop={8}
              >
                <Text style={styles.pickerTodayText}>Tháng này</Text>
              </Pressable>
            </View>

            <View style={styles.monthGrid}>
              {Array.from({ length: 12 }, (_, idx) => {
                const m = idx + 1;
                const key = `${pickerYear}-${String(m).padStart(2, '0')}`;
                const selected = key === period;
                return (
                  <Pressable
                    key={key}
                    onPress={() => {
                      setPeriod(key);
                      setPeriodPickerOpen(false);
                    }}
                    style={({ pressed }) => [
                      styles.monthCell,
                      selected && styles.monthCellActive,
                      pressed && !selected && { backgroundColor: '#F1F5F9' },
                    ]}
                  >
                    <Text style={[styles.monthCellText, selected && styles.monthCellTextActive]}>
                      Tháng {m}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const HAIRLINE_CARD = {
  backgroundColor: colors.white,
  borderRadius: 10,
  borderWidth: StyleSheet.hairlineWidth,
  borderColor: '#E5EAF2',
  shadowOpacity: 0,
  shadowRadius: 0,
  shadowOffset: { width: 0, height: 0 },
  elevation: 0,
} as const;

const styles = StyleSheet.create({
  content: { paddingHorizontal: 14, paddingBottom: 28, backgroundColor: colors.white },
  subTabPill: { backgroundColor: colors.white, borderColor: '#E5EAF2', borderWidth: StyleSheet.hairlineWidth, borderRadius: 99, paddingHorizontal: 12, paddingVertical: 7 },
  subTabPillActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  subTabText: { color: '#6B7280', fontSize: 12, fontWeight: '500' },
  subTabTextActive: { color: colors.white, fontWeight: '600' },

  periodHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    paddingBottom: 6,
    gap: 8,
  },
  periodNavGroup: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  periodNavBtn: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  periodTitleBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 2 },
  periodHeaderText: { color: '#0F172A', fontSize: 15, fontWeight: '600', letterSpacing: -0.2 },
  periodRightGroup: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  statusInline: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 },
  statusInlineTight: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  statusInlineText: { color: '#475569', fontSize: 12.5, fontWeight: '500' },
  adjMetaRow: { flexDirection: 'row', alignItems: 'center' },
  adjStatusText: { color: '#64748B', fontSize: 11.5, fontWeight: '500' },
  moreActionBtn: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },

  heroSummary: {
    paddingTop: 8,
    paddingBottom: 14,
  },
  heroLabel: { color: '#64748B', fontSize: 12.5, fontWeight: '400' },
  heroAmount: {
    color: '#0F172A',
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.6,
    marginTop: 4,
    fontVariant: ['tabular-nums'],
  },
  heroMetricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#F1F5F9',
  },
  heroMetricCol: { flex: 1, gap: 2 },
  heroMetricSep: {
    width: StyleSheet.hairlineWidth,
    height: 24,
    backgroundColor: '#E2E8F0',
    marginHorizontal: 14,
  },
  heroMetricLabel: { color: '#94A3B8', fontSize: 11.5, fontWeight: '400' },
  heroMetricVal: {
    color: '#0F172A',
    fontSize: 14,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },

  primaryBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, backgroundColor: colors.primary, minHeight: 38, paddingHorizontal: 12, borderRadius: 10 },
  primaryBtnText: { color: colors.white, fontSize: 12, fontWeight: '600' },

  searchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F4F6F9',
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 38,
    marginBottom: 10,
  },
  searchField: { flex: 1, minWidth: 0, fontSize: 13.5, color: '#0F172A', paddingVertical: 0 },
  empRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
    backgroundColor: colors.white,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#F1F5F9',
  },
  empRowPressed: { backgroundColor: '#F8FAFC' },
  empRowLeft: { flex: 1, minWidth: 0, gap: 3 },
  empName: { color: '#0F172A', fontSize: 14.5, fontWeight: '500' },
  empMeta: { color: '#64748B', fontSize: 12, fontWeight: '400' },
  empRowRight: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  empAmount: {
    color: '#0F172A',
    fontSize: 14.5,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  stateCard: { ...HAIRLINE_CARD, padding: 22, alignItems: 'center', gap: 10 },
  errorText: { color: '#B91C1C', fontSize: 12.5, textAlign: 'center' },
  list: {
    marginHorizontal: -14,
    backgroundColor: colors.white,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: '#EEF2F7',
    gap: 0,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: 0,
    borderWidth: 0,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#EEF2F7',
    shadowOpacity: 0,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 0 },
    elevation: 0,
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 4,
  },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  rowTitle: { color: '#111827', fontSize: 14, fontWeight: '600' },
  muted: { color: '#6B7280', fontSize: 12.5, fontWeight: '400', lineHeight: 18 },
  subMeta: { color: '#6B7280', fontSize: 11.5, fontWeight: '400' },
  moneyVal: { color: '#0F172A', fontSize: 14.5, fontWeight: '600', fontVariant: ['tabular-nums'] },
  badge: { color: colors.primary, backgroundColor: '#EAF2FF', fontSize: 10.5, fontWeight: '500', paddingHorizontal: 8, paddingVertical: 3.5, borderRadius: 8, overflow: 'hidden' },
  badgeGreen: { color: '#16885A', backgroundColor: '#E9F8F1' },
  badgeRed: { color: '#B91C1C', backgroundColor: '#FEE2E2' },
  badgeGray: { color: '#64748B', backgroundColor: '#F1F5F9' },

  workflowBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.32)',
    justifyContent: 'flex-end',
  },
  workflowSheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 28,
  },
  workflowHandle: {
    width: 36,
    height: 4,
    borderRadius: 99,
    backgroundColor: '#E2E8F0',
    alignSelf: 'center',
    marginBottom: 14,
  },
  workflowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  workflowTitle: { color: '#0F172A', fontSize: 16.5, fontWeight: '600', letterSpacing: -0.2 },
  stepperWrap: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 18,
    paddingBottom: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#F1F5F9',
  },
  stepperItem: { flex: 1, alignItems: 'center', gap: 6 },
  stepperTrackRow: { flexDirection: 'row', alignItems: 'center', width: '100%' },
  stepperLine: { flex: 1, height: 1.5, backgroundColor: '#E2E8F0' },
  stepperDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#E2E8F0',
  },
  stepperDotDone: { backgroundColor: '#0F172A' },
  stepperDotCurrent: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.primary,
  },
  stepperLabel: { color: '#94A3B8', fontSize: 11, fontWeight: '400' },
  stepperLabelActive: { color: '#0F172A', fontWeight: '500' },
  workflowActionList: { gap: 0 },
  workflowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#F1F5F9',
  },
  workflowRowPressed: { opacity: 0.6 },
  workflowRowText: { flex: 1, gap: 2 },
  workflowRowTitle: { color: '#0F172A', fontSize: 14.5, fontWeight: '500' },
  workflowRowSub: { color: '#64748B', fontSize: 12.5, fontWeight: '400' },
  workflowDoneBox: { paddingVertical: 14, alignItems: 'center' },
  pickerTodayText: { color: colors.primary, fontSize: 13, fontWeight: '500' },
  monthGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingBottom: 4 },
  monthCell: {
    width: '31%',
    paddingVertical: 11,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthCellActive: { backgroundColor: '#0F172A' },
  monthCellText: { color: '#334155', fontSize: 13, fontWeight: '500' },
  monthCellTextActive: { color: colors.white, fontWeight: '600' },
  slipHero: {
    alignItems: 'center',
    paddingTop: 8,
    paddingBottom: 20,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#F1F5F9',
    marginBottom: 12,
  },
  slipHeroSub: { color: '#64748B', fontSize: 13, fontWeight: '400' },
  slipHeroAmount: {
    color: '#0F172A',
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.6,
    marginTop: 6,
    fontVariant: ['tabular-nums'],
  },
  slipHeroCaption: { color: '#94A3B8', fontSize: 12, fontWeight: '400', marginTop: 2 },
  slipSectionHeading: {
    color: '#64748B',
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginBottom: 4,
  },

  backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.35)', justifyContent: 'center', padding: 16 },
  sheet: { backgroundColor: colors.white, borderRadius: 20, overflow: 'hidden', padding: 18, gap: 8, maxHeight: '88%' },
  sheetTitle: { color: '#111827', fontSize: 16, fontWeight: '600' },
  closeText: { color: colors.primary, fontSize: 13, fontWeight: '600' },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10, paddingVertical: 11, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#EEF2F7' },
  infoVal: { color: '#111827', fontSize: 13.5, fontWeight: '500', textAlign: 'right' },
  reviewBox: { marginTop: 8, backgroundColor: '#F5F9FF', borderColor: '#DCE7F7', borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, padding: 12, gap: 6 },
  label: { color: '#374151', fontSize: 12.5, fontWeight: '500', marginTop: 4 },
  field: { backgroundColor: '#F6F8FC', borderColor: '#DCE5F2', borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 13.5, color: '#111827' },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { backgroundColor: colors.white, borderColor: '#E5EAF2', borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 99 },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { color: '#6B7280', fontSize: 11.5, fontWeight: '500' },
  chipTextActive: { color: colors.white, fontWeight: '600' },
  mineSectionHeading: {
    fontSize: 12.5,
    fontWeight: "600",
    color: "#64748B",
    paddingHorizontal: 2,
    paddingBottom: 4,
  },
  recIssueCard: {
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#F1F5F9",
    gap: 4,
  },
  secondarySubmitBtn: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: "center",
    backgroundColor: "#FFFFFF",
  },
  secondarySubmitBtnText: {
    color: "#0F172A",
    fontSize: 14,
    fontWeight: "600",
  },
  submitBtn: { backgroundColor: colors.primary, minHeight: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  submitBtnText: { color: colors.white, fontSize: 13.5, fontWeight: '600' },
  disabled: { opacity: 0.45 },
});

