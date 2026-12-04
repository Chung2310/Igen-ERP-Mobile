import { withAppLockSuspended } from '@/core/auth/appLockSuspension';
import { PopupError } from '@/components/PopupError';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  CalendarDays,
  Check,
  ChevronDown,
  ExternalLink,
  FileText,
  Folder,
  Paperclip,
  Plus,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react-native';
import { Card } from '@/components/Card';
import { AnimatedFilterContent, CenteringChipBar } from '@/components/CenteringChipBar';
import { IgenHrEmptyState } from '@/components/EmptyStateIllustration';
import { FullScreenFormModal } from '@/components/FullScreenFormModal';
import { HrApproveIcon, HrRejectIcon } from '@/features/hr/components/HrActionIcons';
import {
  HrFormCustomRow,
  HrFormInputRow,
  HrFormSectionTitle,
  HrFormSelectRow,
} from '@/features/hr/components/HrFormFields';
import { HrFab } from '@/features/hr/components/HrFab';
import { showHrConfirm } from '@/features/hr/components/HrConfirmModal';
import { useAuth } from '@/core/auth/AuthProvider';
import {
  createLeaveApplication,
  createLeaveTemplate,
  deleteLeaveApplication,
  deleteLeaveTemplate,
  getEmployeeLeaveBalance,
  listHrEmployees,
  listLeaveApplications,
  listLeaveTemplates,
  updateLeaveStatus,
  uploadHrMediaFile,
} from '@/features/hr/hrApi';
import type {
  HrEmployee,
  HrLeaveApplication,
  HrLeaveBalance,
  HrLeaveTemplate,
  HrRequestKind,
} from '@/features/hr/types';
import { getTodayKey } from '@/features/overview/overviewPeriod';
import { colors } from '@/theme/colors';

const REQUEST_KINDS: Array<{ value: HrRequestKind; label: string }> = [
  { value: 'leave', label: 'Nghỉ phép' },
  { value: 'wfh', label: 'Làm tại nhà' },
  { value: 'event', label: 'Tạo sự kiện' },
  { value: 'exception', label: 'Ngoại lệ' },
];

function getKindLabel(kind?: string): string {
  return REQUEST_KINDS.find((k) => k.value === kind)?.label || 'Nghỉ phép';
}

function getTypeLabel(type?: string): string {
  switch (type) {
    case 'leave':
      return 'Nghỉ phép';
    case 'late':
      return 'Đi trễ';
    case 'early':
      return 'Về sớm';
    case 'other':
      return 'Đơn khác';
    default:
      return type || 'Nghỉ phép';
  }
}

function formatViDate(val?: string): string {
  if (!val) return '—';
  const raw = val.slice(0, 10);
  const parts = raw.split('-');
  return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : raw;
}

function formatDurationDays(start?: string, end?: string): string | null {
  if (!start || !end) return null;
  const s = start.slice(0, 10);
  const e = end.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || !/^\d{4}-\d{2}-\d{2}$/.test(e)) return null;
  const startMs = Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)));
  const endMs = Date.UTC(Number(e.slice(0, 4)), Number(e.slice(5, 7)) - 1, Number(e.slice(8, 10)));
  if (endMs < startMs) return null;
  const days = Math.round((endMs - startMs) / 86400000) + 1;
  return `${days} ngày`;
}

function toDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function formatAttachmentLabel(rawName?: string, idx = 0): string {
  const name = String(rawName ?? '').trim();
  if (!name) return `Tệp đính kèm${idx > 0 ? ` ${idx + 1}` : ''}`;
  // Strip leading timestamp / numeric id prefixes like "1796355801476_1779561138323361861_"
  const stripped = name.replace(/^(?:\d{8,}[_-])+/, '');
  const base = stripped.replace(/\.[^.]+$/, '');
  const extMatch = name.match(/(\.[a-z0-9]{2,5})$/i);
  const ext = extMatch ? extMatch[1].toLowerCase() : '';
  // If what remains is still a long machine hash/id (mostly digits/hex/underscores), show a clean label
  if (!base || base.length > 26 && /^[a-z0-9_-]+$/i.test(base) && /\d{6,}/.test(base)) {
    return `Tệp đính kèm${idx > 0 ? ` ${idx + 1}` : ''}${ext}`;
  }
  return stripped || name;
}

function getLeaveInitials(name?: string): string {
  const parts = String(name ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatShortDateRange(start?: string, end?: string): string {
  const s = formatViDate(start);
  const e = formatViDate(end);
  if (!e || s === e) return s;
  const sp = s.split('/');
  const ep = e.split('/');
  if (sp.length === 3 && ep.length === 3 && sp[2] === ep[2]) {
    return `${sp[0]}/${sp[1]} – ${e}`;
  }
  return `${s} – ${e}`;
}

export function HrLeavesPanel({
  companyCode,
  branchId,
  canApprove,
}: {
  companyCode?: string;
  branchId?: string;
  canApprove: boolean;
}) {
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const currentUid = user?._id || user?.id || '';

  const [apps, setApps] = useState<HrLeaveApplication[]>([]);
  const [templates, setTemplates] = useState<HrLeaveTemplate[]>([]);
  const [employees, setEmployees] = useState<HrEmployee[]>([]);
  const [myBalance, setMyBalance] = useState<HrLeaveBalance | null>(null);
  const [formBalance, setFormBalance] = useState<HrLeaveBalance | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [kindFilter, setKindFilter] = useState<'' | HrRequestKind>('');
  const [kindFilterOpen, setKindFilterOpen] = useState(false);

  // Detail modal
  const [detailApp, setDetailApp] = useState<HrLeaveApplication | null>(null);

  // Create application modal
  const [createOpen, setCreateOpen] = useState(false);
  const [appEmployeeId, setAppEmployeeId] = useState(currentUid);
  const [appRequestKind, setAppRequestKind] = useState<HrRequestKind>('leave');
  const [appType, setAppType] = useState('leave');
  const [startDate, setStartDate] = useState(() => getTodayKey());
  const [endDate, setEndDate] = useState(() => getTodayKey());
  const [activeApplicationDatePicker, setActiveApplicationDatePicker] = useState<{
    target: 'startDate' | 'endDate';
    value: Date;
  } | null>(null);
  const [reason, setReason] = useState('');
  const [appFiles, setAppFiles] = useState<DocumentPicker.DocumentPickerAsset[]>([]);
  const [saving, setSaving] = useState(false);

  const applyApplicationDate = (target: 'startDate' | 'endDate', date: Date) => {
    const value = toDateKey(date);
    if (target === 'startDate') setStartDate(value);
    else setEndDate(value);
  };

  const openApplicationDatePicker = (target: 'startDate' | 'endDate') => {
    const currentValue = target === 'startDate' ? startDate : endDate;
    const dateKey = currentValue.slice(0, 10);
    const [year, month, day] = dateKey.split('-').map(Number);
    const value = /^\d{4}-\d{2}-\d{2}$/.test(dateKey)
      ? new Date(year, month - 1, day, 12)
      : new Date();

    if (Platform.OS !== 'android') {
      setActiveApplicationDatePicker({ target, value });
      return;
    }

    DateTimePickerAndroid.open({
      value,
      mode: 'date',
      display: 'calendar',
      onChange: (event, selectedDate) => {
        if (event.type === 'set' && selectedDate) applyApplicationDate(target, selectedDate);
      },
    });
  };

  const savePickedApplicationDate = () => {
    if (!activeApplicationDatePicker) return;
    applyApplicationDate(activeApplicationDatePicker.target, activeApplicationDatePicker.value);
    setActiveApplicationDatePicker(null);
  };

  // Reject reason modal
  const [rejectTarget, setRejectTarget] = useState<HrLeaveApplication | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [decidingId, setDecidingId] = useState<string | null>(null);

  // Templates modal
  const [templatesModalOpen, setTemplatesModalOpen] = useState(false);
  const [templateEditorOpen, setTemplateEditorOpen] = useState(false);
  const [tplName, setTplName] = useState('');
  const [tplKind, setTplKind] = useState<HrRequestKind>('leave');
  const [tplUrl, setTplUrl] = useState('');
  const [tplFile, setTplFile] = useState<DocumentPicker.DocumentPickerAsset | null>(null);
  const [savingTpl, setSavingTpl] = useState(false);

  const openTemplateEditor = () => {
    setTplName('');
    setTplKind('leave');
    setTplUrl('');
    setTplFile(null);
    setTemplatesModalOpen(false);
    setTemplateEditorOpen(true);
  };

  const closeTemplateEditor = () => {
    if (savingTpl) return;
    setTemplateEditorOpen(false);
    setTemplatesModalOpen(true);
  };

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError(null);
      try {
        const year = new Date().getFullYear();
        const [appList, tplList, empList, bal] = await Promise.all([
          listLeaveApplications(companyCode, branchId),
          listLeaveTemplates(companyCode).catch(() => []),
          canApprove && companyCode ? listHrEmployees(companyCode, branchId).catch(() => []) : Promise.resolve([]),
          currentUid ? getEmployeeLeaveBalance(currentUid, year).catch(() => null) : Promise.resolve(null),
        ]);
        setApps(appList);
        setTemplates(tplList);
        setEmployees(empList);
        setMyBalance(bal);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Không tải được danh sách đơn từ.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [branchId, canApprove, companyCode, currentUid],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const counts = useMemo(() => {
    const q = search.trim().toLowerCase();
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    for (const a of apps) {
      if (kindFilter && (a.requestKind || 'leave') !== kindFilter) continue;
      if (q) {
        const matched =
          (a.employeeName || a.applicantName || '').toLowerCase().includes(q) ||
          getTypeLabel(a.type || a.leaveType || a.templateName).toLowerCase().includes(q) ||
          getKindLabel(a.requestKind).toLowerCase().includes(q) ||
          (a.reason || '').toLowerCase().includes(q) ||
          (a.rejectReason || '').toLowerCase().includes(q);
        if (!matched) continue;
      }
      if (a.status === 'approved') approved++;
      else if (a.status === 'rejected') rejected++;
      else pending++;
    }
    return { all: pending + approved + rejected, pending, approved, rejected };
  }, [apps, kindFilter, search]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return apps.filter((app) => {
      const st = app.status || 'pending';
      if (statusFilter !== 'all' && st !== statusFilter) return false;
      if (kindFilter && (app.requestKind || 'leave') !== kindFilter) return false;
      if (!q) return true;
      return (
        (app.employeeName || app.applicantName || '').toLowerCase().includes(q) ||
        getTypeLabel(app.type || app.leaveType || app.templateName).toLowerCase().includes(q) ||
        getKindLabel(app.requestKind).toLowerCase().includes(q) ||
        (app.reason || '').toLowerCase().includes(q) ||
        (app.rejectReason || '').toLowerCase().includes(q)
      );
    });
  }, [apps, kindFilter, search, statusFilter]);

  const openCreateModal = useCallback(() => {
    const firstTpl = templates[0];
    setAppEmployeeId(currentUid);
    setAppType(firstTpl ? firstTpl.name : 'other');
    setAppRequestKind(firstTpl?.requestKind || 'leave');
    const today = getTodayKey();
    setStartDate(today);
    setEndDate(today);
    setReason('');
    setAppFiles([]);
    setFormBalance(myBalance);
    setCreateOpen(true);
    if (currentUid) {
      void getEmployeeLeaveBalance(currentUid, new Date().getFullYear())
        .then(setFormBalance)
        .catch(() => {});
    }
  }, [currentUid, myBalance, templates]);

  const pickAppFiles = useCallback(async () => {
    try {
      const result = await withAppLockSuspended(() => DocumentPicker.getDocumentAsync({
        multiple: true,
        copyToCacheDirectory: true,
      }));
      if (!result.canceled && result.assets?.length) {
        setAppFiles((prev) => [...prev, ...result.assets]);
      }
    } catch (err) {
      Alert.alert('Lỗi chọn tệp', err instanceof Error ? err.message : 'Không mở được trình chọn tệp.');
    }
  }, []);

  const pickTplFile = useCallback(async () => {
    try {
      const result = await withAppLockSuspended(() => DocumentPicker.getDocumentAsync({
        multiple: false,
        copyToCacheDirectory: true,
      }));
      if (!result.canceled && result.assets?.[0]) {
        const picked = result.assets[0];
        setTplFile(picked);
        if (!tplName.trim()) {
          setTplName(picked.name.replace(/\.[^.]+$/, ''));
        }
      }
    } catch (err) {
      Alert.alert('Lỗi chọn tệp', err instanceof Error ? err.message : 'Không mở được trình chọn tệp.');
    }
  }, [tplName]);

  const handleSelectFormEmployee = useCallback(
    (empUid: string) => {
      setAppEmployeeId(empUid);
      const yr = Number(startDate.slice(0, 4)) || new Date().getFullYear();
      if (empUid) {
        void getEmployeeLeaveBalance(empUid, yr)
          .then(setFormBalance)
          .catch(() => setFormBalance(null));
      }
    },
    [startDate],
  );

  const onCreateApp = useCallback(async () => {
    if (!startDate.trim() || !endDate.trim()) {
      Alert.alert('Thiếu ngày', 'Vui lòng chọn đầy đủ Từ ngày và Đến ngày.');
      return;
    }
    const startDt = new Date(`${startDate.trim()}T00:00:00`);
    const endDt = new Date(`${endDate.trim()}T23:59:59`);
    if (Number.isNaN(startDt.getTime()) || Number.isNaN(endDt.getTime())) {
      Alert.alert('Ngày không hợp lệ', 'Vui lòng chọn ngày hợp lệ.');
      return;
    }
    if (endDt < startDt) {
      Alert.alert('Ngày không hợp lệ', 'Đến ngày phải lớn hơn hoặc bằng Từ ngày.');
      return;
    }

    setSaving(true);
    try {
      const uploadedAttachments = await Promise.all(
        appFiles.map((asset) => uploadHrMediaFile(asset, 'hr.leave')),
      );
      const targetEmp = employees.find((e) => (e.uid || e._id || e.id) === appEmployeeId);
      const created = await createLeaveApplication(
        {
          companyCode,
          employeeId: appEmployeeId || currentUid,
          employeeName: targetEmp?.displayName || user?.displayName || user?.email || 'Nhân viên',
          type: appType,
          requestKind: appRequestKind,
          startDate: startDt.toISOString(),
          endDate: endDt.toISOString(),
          reason: reason.trim() || `Đăng ký ${getKindLabel(appRequestKind).toLowerCase()}`,
          uploadedFileUrl: uploadedAttachments[0]?.url || '',
          uploadedFileName: uploadedAttachments[0]?.name || '',
          attachments: uploadedAttachments,
        },
        branchId,
      );
      setApps((prev) => [created, ...prev]);
      setAppFiles([]);
      setCreateOpen(false);
      Alert.alert('Thành công', `Đã gửi đơn "${getKindLabel(appRequestKind)}".`);
    } catch (err) {
      Alert.alert('Lỗi gửi đơn', err instanceof Error ? err.message : 'Vui lòng thử lại.');
    } finally {
      setSaving(false);
    }
  }, [
    appEmployeeId,
    appFiles,
    appRequestKind,
    appType,
    branchId,
    companyCode,
    currentUid,
    employees,
    endDate,
    reason,
    startDate,
    user?.displayName,
    user?.email,
  ]);

  const onApprove = useCallback(
    async (app: HrLeaveApplication) => {
      setDecidingId(app.id);
      try {
        const updated = await updateLeaveStatus(app.id, 'approved', branchId, {
          approvalType: 'justified',
          approvedBy: currentUid,
        });
        setApps((prev) => prev.map((a) => (a.id === app.id ? { ...a, ...updated, status: 'approved' } : a)));
      } catch (err) {
        Alert.alert('Lỗi phê duyệt', err instanceof Error ? err.message : 'Không thể phê duyệt đơn.');
      } finally {
        setDecidingId(null);
      }
    },
    [branchId, currentUid],
  );

  const onConfirmReject = useCallback(async () => {
    if (!rejectTarget) return;
    if (!rejectReason.trim()) {
      Alert.alert('Thiếu lý do', 'Vui lòng nhập lý do từ chối đơn.');
      return;
    }
    setDecidingId(rejectTarget.id);
    try {
      const updated = await updateLeaveStatus(rejectTarget.id, 'rejected', branchId, {
        rejectReason: rejectReason.trim(),
        approvedBy: currentUid,
      });
      setApps((prev) =>
        prev.map((a) =>
          a.id === rejectTarget.id
            ? { ...a, ...updated, status: 'rejected', rejectReason: rejectReason.trim() }
            : a,
        ),
      );
      setRejectTarget(null);
      setRejectReason('');
    } catch (err) {
      Alert.alert('Lỗi từ chối', err instanceof Error ? err.message : 'Không thể từ chối đơn.');
    } finally {
      setDecidingId(null);
    }
  }, [branchId, currentUid, rejectReason, rejectTarget]);

  const onDeleteApp = useCallback((app: HrLeaveApplication) => {
    showHrConfirm({
      title: 'Xóa đơn từ?',
      message: 'Hành động này không thể hoàn tác.',
      confirmLabel: 'Xóa đơn',
      onConfirm: async () => {
        try {
          await deleteLeaveApplication(app.id);
          setApps((prev) => prev.filter((a) => a.id !== app.id));
        } catch (err) {
          Alert.alert('Lỗi xóa', err instanceof Error ? err.message : 'Không thể xóa đơn.');
        }
      },
    });
  }, []);

  const onCreateTemplate = useCallback(async () => {
    if (!tplName.trim()) {
      Alert.alert('Thiếu tên biểu mẫu', 'Hãy nhập tên biểu mẫu.');
      return;
    }
    if (!tplFile && !tplUrl.trim()) {
      Alert.alert('Thiếu tệp biểu mẫu', 'Hãy chọn tệp biểu mẫu từ thiết bị hoặc nhập link tệp.');
      return;
    }
    setSavingTpl(true);
    try {
      let fileUrl = tplUrl.trim() || undefined;
      let fileName = fileUrl ? tplName.trim() : undefined;
      let uploadToken: string | undefined;

      if (tplFile) {
        const uploaded = await uploadHrMediaFile(tplFile, 'hr.leave');
        fileUrl = uploaded.url;
        fileName = uploaded.name;
        uploadToken = uploaded.uploadToken;
      }

      const created = await createLeaveTemplate({
        companyCode,
        name: tplName.trim(),
        requestKind: tplKind,
        fileUrl,
        fileName,
        uploadToken,
        uploadedBy: currentUid,
      });
      setTemplates((prev) => [created, ...prev]);
      setTplName('');
      setTplUrl('');
      setTplFile(null);
      setTemplateEditorOpen(false);
      setTemplatesModalOpen(true);
      Alert.alert('Thành công', 'Đã tải lên biểu mẫu mới.');
    } catch (err) {
      Alert.alert('Lỗi', err instanceof Error ? err.message : 'Không thể tải lên biểu mẫu.');
    } finally {
      setSavingTpl(false);
    }
  }, [companyCode, currentUid, tplFile, tplKind, tplName, tplUrl]);

  const onDeleteTemplate = useCallback((tpl: HrLeaveTemplate) => {
    showHrConfirm({
      title: 'Xóa biểu mẫu?',
      message: `Bạn có chắc muốn xóa biểu mẫu "${tpl.name}"?`,
      confirmLabel: 'Xóa',
      onConfirm: async () => {
        try {
          await deleteLeaveTemplate(tpl.id);
          setTemplates((prev) => prev.filter((t) => t.id !== tpl.id));
        } catch (err) {
          Alert.alert('Lỗi', err instanceof Error ? err.message : 'Không thể xóa biểu mẫu.');
        }
      },
    });
  }, []);

  const selectedTemplate = templates.find((t) => t.name === appType);

  return (
    <View style={{ flex: 1 }}>
    <ScrollView
      contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 20) + 84 }]}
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
      {/* Top inline filter & templates bar (matching Workflows & Training style) */}
      <View style={styles.topInlineBar}>
        <Pressable
          accessibilityRole="button"
          onPress={() => setKindFilterOpen(true)}
          style={({ pressed }) => [styles.topTriggerBtn, pressed && { opacity: 0.65 }]}
        >
          <Folder size={17} strokeWidth={1.6} color={colors.ink} />
          <Text numberOfLines={1} style={styles.topTriggerText}>
            {kindFilter ? getKindLabel(kindFilter) : 'Tất cả loại đơn'}
          </Text>
          <ChevronDown size={15} strokeWidth={1.7} color="#64748B" />
        </Pressable>

        <Pressable
          accessibilityRole="button"
          onPress={() => setTemplatesModalOpen(true)}
          hitSlop={8}
          style={({ pressed }) => [styles.topActionBtn, pressed && { opacity: 0.65 }]}
        >
          <FileText size={16} strokeWidth={1.6} color={colors.ink} />
          <Text style={styles.topActionText}>Mẫu ({templates.length})</Text>
        </Pressable>
      </View>

      {/* Search bar (matching HR Branches / Workflows / Training) */}
      <View style={styles.searchRow}>
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Tìm nhân viên, loại đơn, lý do..."
          placeholderTextColor="#94A3B8"
          style={styles.searchField}
        />
      </View>

      {/* Subtle 1-line personal leave balance info */}
      {myBalance ? (
        <View style={styles.balanceLine}>
          <Text style={styles.balanceLineText}>
            Phép năm {myBalance.year || new Date().getFullYear()}: Còn{' '}
            <Text style={styles.balanceHighlight}>
              {myBalance.remaining ?? 0}/{myBalance.entitlement ?? 0} ngày
            </Text>
          </Text>
          <Text style={styles.balanceLineSub}>
            Đã dùng {myBalance.used ?? 0}
          </Text>
        </View>
      ) : null}

      {/* Single status underline tab bar */}
      <CenteringChipBar
        items={[
          { key: 'all', label: `Tất cả (${counts.all})` },
          { key: 'pending', label: `Chờ duyệt (${counts.pending})` },
          { key: 'approved', label: `Đã duyệt (${counts.approved})` },
          { key: 'rejected', label: `Từ chối (${counts.rejected})` },
        ]}
        activeKey={statusFilter}
        onSelect={setStatusFilter}
        style={{ marginHorizontal: -14, marginBottom: 8 }}
      />

      <AnimatedFilterContent transitionKey={`${statusFilter}:${kindFilter}`}>
      {loading ? (
        <Card style={styles.stateCard}>
          <ActivityIndicator size="small" color={colors.primary} />
        </Card>
      ) : error ? (
        <Card style={styles.stateCard}>
          <PopupError error={error} />
          <Pressable onPress={() => void load()} style={styles.primaryBtn}>
            <Text style={styles.primaryBtnText}>Thử lại</Text>
          </Pressable>
        </Card>
      ) : !filtered.length ? (
        <View style={styles.stateCard}>
          <IgenHrEmptyState message="Chưa có đơn từ phù hợp." />
        </View>
      ) : (
        <View style={styles.list}>
          {filtered.map((app) => {
            const st = app.status || 'pending';
            const isPending = st === 'pending';
            const isApproved = st === 'approved';
            const isRejected = st === 'rejected';
            const isOwner = Boolean(currentUid && app.employeeId === currentUid);
            const attachments = app.attachments?.length
              ? app.attachments
              : app.uploadedFileUrl
                ? [{ url: app.uploadedFileUrl, name: app.uploadedFileName || 'Tệp đính kèm' }]
                : [];

            const durationLabel = formatDurationDays(app.startDate, app.endDate);
            const applicant = app.employeeName || app.applicantName || 'Nhân viên';
            const kindLabel = getKindLabel(app.requestKind);
            const typeLabel = getTypeLabel(app.type || app.leaveType || app.templateName);

            const statusColor = isApproved ? '#059669' : isRejected ? '#DC2626' : '#D97706';
            const statusText = isApproved ? 'Đã duyệt' : isRejected ? 'Từ chối' : 'Chờ duyệt';
            const dateRange = formatShortDateRange(app.startDate, app.endDate);
            const showKindSuffix =
              typeLabel && typeLabel !== kindLabel && typeLabel !== 'Đơn khác'
                ? `${kindLabel} (${typeLabel})`
                : kindLabel;

            return (
              <Pressable
                key={app.id}
                onPress={() => setDetailApp(app)}
                style={({ pressed }) => [styles.leaveRow, pressed && styles.leaveRowPressed]}
              >
                <View style={styles.leaveAvatar}>
                  <Text style={styles.leaveAvatarText}>{getLeaveInitials(applicant)}</Text>
                </View>

                <View style={styles.leaveBody}>
                  <View style={styles.headRow}>
                    <Text numberOfLines={1} ellipsizeMode="tail" style={styles.leaveTitleLine}>
                      <Text style={styles.rowTitle}>{applicant}</Text>
                      <Text style={styles.leaveKindMuted}> · {showKindSuffix}</Text>
                    </Text>
                    <View style={styles.statusInline}>
                      <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
                      <Text style={[styles.statusInlineText, { color: statusColor }]}>
                        {statusText}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.leaveMetaLine}>
                    <Text numberOfLines={1} style={styles.subMeta}>
                      {dateRange}
                      {durationLabel ? ` · ${durationLabel}` : ''}
                    </Text>
                    {attachments.length > 0 ? (
                      <View style={styles.attachCount}>
                        <Paperclip size={11.5} strokeWidth={1.8} color="#94A3B8" />
                        <Text style={styles.attachCountText}>{attachments.length}</Text>
                      </View>
                    ) : null}
                  </View>

                  {app.reason ? (
                    <Text numberOfLines={1} ellipsizeMode="tail" style={styles.reasonText}>
                      {app.reason}
                    </Text>
                  ) : null}

                  {isRejected && app.rejectReason ? (
                    <Text numberOfLines={1} ellipsizeMode="tail" style={styles.rejectInlineText}>
                      Từ chối: {app.rejectReason}
                    </Text>
                  ) : null}

                  {canApprove && isPending ? (
                    <View style={styles.decideRow}>
                      <Pressable
                        disabled={decidingId === app.id}
                        onPress={(e) => {
                          e.stopPropagation();
                          setRejectTarget(app);
                          setRejectReason('');
                        }}
                        hitSlop={4}
                        style={({ pressed }) => [
                          styles.rejectBtn,
                          decidingId === app.id && styles.disabled,
                          pressed && { opacity: 0.65 },
                        ]}
                      >
                        <Text style={styles.rejectBtnText}>Từ chối</Text>
                      </Pressable>
                      <Pressable
                        disabled={decidingId === app.id}
                        onPress={(e) => {
                          e.stopPropagation();
                          void onApprove(app);
                        }}
                        hitSlop={4}
                        style={({ pressed }) => [
                          styles.approveBtn,
                          decidingId === app.id && styles.disabled,
                          pressed && { opacity: 0.75 },
                        ]}
                      >
                        <Text style={styles.approveBtnText}>Duyệt</Text>
                      </Pressable>
                    </View>
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      )}
      </AnimatedFilterContent>

      {/* Create Application Full-Screen Page */}
      <FullScreenFormModal
        visible={createOpen}
        title="Nộp đơn từ mới"
        cancelLabel="Hủy"
        onSave={() => void onCreateApp()}
        saveLabel="Gửi"
        saving={saving}
        onClose={() => setCreateOpen(false)}
      >
        <View>
          <HrFormSectionTitle title="Thông tin đơn từ" />
          {canApprove && employees.length > 0 ? (
            <HrFormSelectRow
              label="Nhân viên đăng ký"
              sheetTitle="Chọn nhân viên đăng ký"
              value={appEmployeeId}
              placeholder="Chọn nhân viên"
              options={employees.map((emp) => ({
                value: emp.uid || emp._id || emp.id || '',
                label: emp.displayName,
                subtitle: [emp.jobTitle || emp.position, emp.department].filter(Boolean).join(' · ') || undefined,
              }))}
              onSelect={handleSelectFormEmployee}
            />
          ) : null}

          {formBalance ? (
            <View style={[styles.inlineBalance, { marginVertical: 8 }]}>
              <Text style={styles.subMeta}>
                Số dư phép năm: <Text style={{ color: colors.primary, fontWeight: '800' }}>{formBalance.remaining ?? 0}</Text> / {formBalance.entitlement ?? 0} ngày
              </Text>
            </View>
          ) : null}

          <HrFormSelectRow
            label="Nhóm yêu cầu *"
            sheetTitle="Chọn nhóm yêu cầu"
            value={appRequestKind}
            options={REQUEST_KINDS.map((k) => ({ value: k.value, label: k.label }))}
            onSelect={(val) => setAppRequestKind(val as typeof appRequestKind)}
          />

          <HrFormSelectRow
            label="Loại đơn / Biểu mẫu"
            sheetTitle="Chọn loại đơn / biểu mẫu"
            value={appType}
            options={[
              ...templates.map((tpl) => ({
                value: tpl.name,
                label: tpl.name,
                subtitle: tpl.requestKind ? getKindLabel(tpl.requestKind) : undefined,
              })),
              { value: 'other', label: 'Đơn khác' },
            ]}
            onSelect={(val) => {
              setAppType(val);
              const tpl = templates.find((t) => t.name === val);
              if (tpl?.requestKind) setAppRequestKind(tpl.requestKind);
            }}
          />

          {selectedTemplate?.fileUrl ? (
            <Pressable
              onPress={() => void Linking.openURL(selectedTemplate.fileUrl!)}
              style={[styles.attachChip, { marginTop: 8 }]}
            >
              <ExternalLink size={12} color={colors.primary} />
              <Text style={styles.attachText}>
                Mở biểu mẫu: {selectedTemplate.fileName || selectedTemplate.name}
              </Text>
            </Pressable>
          ) : null}

          <HrFormCustomRow label="Từ ngày *">
            <Pressable
              accessibilityRole="button"
              onPress={() => openApplicationDatePicker('startDate')}
              style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 2 }}
            >
              <Text style={{ color: '#111827', fontSize: 15, fontWeight: '500' }}>{formatViDate(startDate)}</Text>
              <CalendarDays size={16} color="#9CA3AF" />
            </Pressable>
          </HrFormCustomRow>

          <HrFormCustomRow label="Đến ngày *">
            <Pressable
              accessibilityRole="button"
              onPress={() => openApplicationDatePicker('endDate')}
              style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 2 }}
            >
              <Text style={{ color: '#111827', fontSize: 15, fontWeight: '500' }}>{formatViDate(endDate)}</Text>
              <CalendarDays size={16} color="#9CA3AF" />
            </Pressable>
          </HrFormCustomRow>

          <HrFormInputRow
            label="Lý do / Nội dung chi tiết"
            value={reason}
            onChangeText={setReason}
            multiline
            placeholder="Nhập lý do xin nghỉ, WFH hoặc đề xuất..."
          />

          <HrFormCustomRow label="Tệp đính kèm (PDF, ảnh, Word...)" last>
            <Pressable onPress={() => void pickAppFiles()} style={[styles.uploadBtn, { marginTop: 4 }]}>
              <Upload size={14} color={colors.primary} />
              <Text style={styles.uploadBtnText}>Chọn tệp từ thiết bị</Text>
            </Pressable>
            {appFiles.length > 0 ? (
              <View style={[styles.attachWrap, { marginTop: 8 }]}>
                {appFiles.map((file, idx) => (
                  <View key={`${file.uri}_${idx}`} style={styles.attachChip}>
                    <Paperclip size={11} color={colors.primary} />
                    <Text numberOfLines={1} style={[styles.attachText, { maxWidth: 180 }]}>
                      {file.name}
                    </Text>
                    <Pressable
                      onPress={() => showHrConfirm({
                        title: 'Xóa tệp đính kèm?',
                        message: `Bạn có chắc muốn xóa tệp "${file.name}"?`,
                        confirmLabel: 'Xóa tệp',
                        onConfirm: () => setAppFiles((prev) => prev.filter((_, i) => i !== idx)),
                      })}
                      hitSlop={6}
                    >
                      <X size={12} color="#B91C1C" />
                    </Pressable>
                  </View>
                ))}
              </View>
            ) : null}
          </HrFormCustomRow>
        </View>
      </FullScreenFormModal>

      {Platform.OS !== 'android' && activeApplicationDatePicker ? (
        <Modal
          visible
          transparent
          animationType="fade"
          onRequestClose={() => setActiveApplicationDatePicker(null)}
        >
          <Pressable
            style={styles.backdrop}
            onPress={() => setActiveApplicationDatePicker(null)}
          >
            <Pressable style={styles.sheet} onPress={() => {}}>
              <Text style={styles.sheetTitle}>
                {activeApplicationDatePicker.target === 'startDate'
                  ? 'Chọn ngày bắt đầu'
                  : 'Chọn ngày kết thúc'}
              </Text>
              <DateTimePicker
                value={activeApplicationDatePicker.value}
                mode="date"
                display="spinner"
                locale="vi-VN"
                onChange={(_event, selectedDate) => {
                  if (selectedDate) {
                    setActiveApplicationDatePicker((current) =>
                      current ? { ...current, value: selectedDate } : current,
                    );
                  }
                }}
              />
              <View style={styles.datePickerActions}>
                <Pressable
                  onPress={() => setActiveApplicationDatePicker(null)}
                  style={styles.outlineBtn}
                >
                  <Text style={styles.outlineBtnText}>Hủy</Text>
                </Pressable>
                <Pressable onPress={savePickedApplicationDate} style={styles.primaryBtn}>
                  <Text style={styles.primaryBtnText}>Xác nhận</Text>
                </Pressable>
              </View>
            </Pressable>
          </Pressable>
        </Modal>
      ) : null}

      {/* Reject Reason Full-Screen Page */}
      <FullScreenFormModal
        visible={Boolean(rejectTarget)}
        title="Từ chối đơn từ"
        cancelLabel="Hủy"
        onSave={() => void onConfirmReject()}
        saveLabel="Xác nhận"
        saving={Boolean(decidingId)}
        onClose={() => setRejectTarget(null)}
      >
        <View>
          <HrFormSectionTitle title="Thông tin từ chối" />
          <View style={{ paddingVertical: 10 }}>
            <Text style={styles.muted}>
              Đơn của {rejectTarget?.employeeName || rejectTarget?.applicantName} (
              {formatViDate(rejectTarget?.startDate)} → {formatViDate(rejectTarget?.endDate)})
            </Text>
          </View>
          <HrFormInputRow
            label="Lý do từ chối *"
            value={rejectReason}
            onChangeText={setRejectReason}
            multiline
            placeholder="Nhập lý do từ chối..."
            last
          />
        </View>
      </FullScreenFormModal>

      {/* Templates Full-Screen Page */}
      <FullScreenFormModal
        visible={templatesModalOpen}
        title={`Biểu mẫu đơn từ (${templates.length})`}
        onClose={() => setTemplatesModalOpen(false)}
        onSave={canApprove ? openTemplateEditor : undefined}
        saveLabel="Thêm"
      >
        <View style={{ paddingBottom: 12 }}>
          {!templates.length ? (
            <IgenHrEmptyState compact message="Chưa có biểu mẫu nào được tải lên." />
          ) : (
            <View style={styles.tplList}>
              {templates.map((tpl, idx) => (
                <Pressable
                  key={tpl.id}
                  onPress={() => {
                    if (tpl.fileUrl) void Linking.openURL(tpl.fileUrl);
                  }}
                  style={({ pressed }) => [
                    styles.tplRow,
                    idx === templates.length - 1 && { borderBottomWidth: 0 },
                    pressed && tpl.fileUrl && { opacity: 0.65 },
                  ]}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.rowTitle}>{tpl.name}</Text>
                    <Text style={styles.subMeta}>{getKindLabel(tpl.requestKind)}</Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                    {tpl.fileUrl ? (
                      <ExternalLink size={16} color={colors.primary} />
                    ) : null}
                    {canApprove ? (
                      <Pressable
                        onPress={(e) => {
                          e.stopPropagation();
                          onDeleteTemplate(tpl);
                        }}
                        hitSlop={8}
                      >
                        <Trash2 size={16} color="#DC2626" />
                      </Pressable>
                    ) : null}
                  </View>
                </Pressable>
              ))}
            </View>
          )}
        </View>
      </FullScreenFormModal>

      {/* Add template Full-Screen Page */}
      <FullScreenFormModal
        visible={templateEditorOpen}
        title="Thêm biểu mẫu mới"
        cancelLabel="Hủy"
        onSave={() => void onCreateTemplate()}
        saving={savingTpl}
        onClose={closeTemplateEditor}
      >
        <View>
          <HrFormSectionTitle title="Thông tin biểu mẫu" />
          <HrFormInputRow
            label="Tên biểu mẫu *"
            value={tplName}
            onChangeText={setTplName}
            placeholder="VD: Đơn xin nghỉ phép năm"
          />
          <HrFormSelectRow
            label="Nhóm yêu cầu"
            sheetTitle="Chọn nhóm yêu cầu"
            value={tplKind}
            options={REQUEST_KINDS.map((kind) => ({ value: kind.value, label: kind.label }))}
            onSelect={(val) => setTplKind(val as typeof tplKind)}
          />
          <HrFormCustomRow label="Tệp biểu mẫu *">
            <Pressable onPress={() => void pickTplFile()} style={[styles.uploadBtn, { marginTop: 4 }]}>
              <Upload size={14} color={colors.primary} />
              <Text style={styles.uploadBtnText}>
                {tplFile ? `Đã chọn: ${tplFile.name}` : 'Chọn tệp biểu mẫu từ thiết bị'}
              </Text>
            </Pressable>
            {tplFile ? (
              <Pressable onPress={() => setTplFile(null)} style={{ alignSelf: 'flex-start', marginTop: 6 }}>
                <Text style={{ color: '#B91C1C', fontSize: 11, fontWeight: '600' }}>
                  Bỏ tệp đã chọn
                </Text>
              </Pressable>
            ) : null}
          </HrFormCustomRow>
          <HrFormInputRow
            label="Hoặc dán link tệp (tùy chọn)"
            value={tplUrl}
            onChangeText={setTplUrl}
            autoCapitalize="none"
            placeholder="https://..."
            last
          />
        </View>
      </FullScreenFormModal>

      {/* Application Detail Full-Screen Page */}
      <FullScreenFormModal
        visible={Boolean(detailApp)}
        title="Chi tiết đơn từ"
        onClose={() => setDetailApp(null)}
        menuItems={
          detailApp
            ? (() => {
                const items = [];
                const detailIsPending = (detailApp.status || 'pending') === 'pending';
                const detailIsOwner = Boolean(currentUid && detailApp.employeeId === currentUid);
                if (canApprove && detailIsPending) {
                  items.push(
                    {
                      key: 'approve',
                      label: 'Phê duyệt',
                      icon: <HrApproveIcon size={20} />,
                      onPress: () => {
                        if (decidingId === detailApp.id) return;
                        const target = detailApp;
                        setDetailApp(null);
                        void onApprove(target);
                      },
                    },
                    {
                      key: 'reject',
                      label: 'Từ chối',
                      icon: <HrRejectIcon size={20} />,
                      destructive: true,
                      onPress: () => {
                        if (decidingId === detailApp.id) return;
                        const target = detailApp;
                        setDetailApp(null);
                        setRejectTarget(target);
                        setRejectReason('');
                      },
                    },
                  );
                }
                if (canApprove || (detailIsOwner && detailIsPending)) {
                  items.push({
                    key: 'delete',
                    label: 'Xóa đơn',
                    icon: <Trash2 size={18} color="#DC2626" />,
                    destructive: true,
                    onPress: () => {
                      const target = detailApp;
                      setDetailApp(null);
                      onDeleteApp(target);
                    },
                  });
                }
                return items.length ? items : undefined;
              })()
            : undefined
        }
      >
        {detailApp ? (
          <View style={{ paddingBottom: 16 }}>
            <HrFormSectionTitle title="Thông tin đơn từ" />
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Nhân viên</Text>
              <Text style={styles.detailValue}>
                {detailApp.employeeName || detailApp.applicantName || 'Nhân viên'}
              </Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Trạng thái</Text>
              <Text
                style={[
                  styles.statusBadge,
                  detailApp.status === 'approved' && styles.statusApproved,
                  detailApp.status === 'rejected' && styles.statusRejected,
                ]}
              >
                {detailApp.status === 'approved'
                  ? 'Đã duyệt'
                  : detailApp.status === 'rejected'
                    ? 'Từ chối'
                    : 'Chờ duyệt'}
              </Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Nhóm yêu cầu</Text>
              <Text style={styles.detailValue}>{getKindLabel(detailApp.requestKind)}</Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Loại đơn</Text>
              <Text style={styles.detailValue}>
                {getTypeLabel(detailApp.type || detailApp.leaveType || detailApp.templateName)}
              </Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Thời gian</Text>
              <Text style={styles.detailValue}>
                {formatViDate(detailApp.startDate)} → {formatViDate(detailApp.endDate)}
                {formatDurationDays(detailApp.startDate, detailApp.endDate)
                  ? ` (${formatDurationDays(detailApp.startDate, detailApp.endDate)})`
                  : ''}
              </Text>
            </View>
            {detailApp.reason ? (
              <View style={styles.detailBlock}>
                <Text style={styles.detailLabel}>Lý do / Nội dung</Text>
                <Text style={styles.detailParagraph}>{detailApp.reason}</Text>
              </View>
            ) : null}
            {detailApp.status === 'rejected' && detailApp.rejectReason ? (
              <View style={[styles.rejectBox, { marginTop: 12 }]}>
                <Text style={styles.rejectBoxText}>
                  Lý do từ chối: {detailApp.rejectReason}
                </Text>
              </View>
            ) : null}
            {((detailApp.attachments && detailApp.attachments.length > 0) ||
              detailApp.uploadedFileUrl) ? (
              <View style={styles.detailBlock}>
                <Text style={styles.detailLabel}>Tệp đính kèm</Text>
                <View style={styles.attachWrap}>
                  {(detailApp.attachments?.length
                    ? detailApp.attachments
                    : [
                        {
                          url: detailApp.uploadedFileUrl!,
                          name: detailApp.uploadedFileName || 'Tệp đính kèm',
                        },
                      ]
                  ).map((att, idx) => (
                    <Pressable
                      key={idx}
                      onPress={() => void Linking.openURL(att.url)}
                      style={styles.attachChip}
                    >
                      <Paperclip size={11} color={colors.primary} />
                      <Text style={styles.attachText}>
                        {att.name || 'Xem tệp đính kèm'}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}
          </View>
        ) : null}
      </FullScreenFormModal>
    </ScrollView>
    <HrFab label="Nộp đơn mới" onPress={openCreateModal} />

    {/* Request kind filter bottom sheet (matching HrWorkflowsPanel) */}
    <Modal
      visible={kindFilterOpen}
      transparent
      statusBarTranslucent
      animationType="slide"
      onRequestClose={() => setKindFilterOpen(false)}
    >
      <View style={styles.kindSheetBackdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => setKindFilterOpen(false)}
        />
        <View style={[styles.kindSheet, { paddingBottom: Math.max(insets.bottom, 20) + 12 }]}>
          <View style={styles.kindSheetHandle} />
          {[
            { value: '' as '' | HrRequestKind, label: 'Tất cả loại đơn' },
            ...REQUEST_KINDS,
          ].map((item) => {
            const active = kindFilter === item.value;
            return (
              <Pressable
                key={item.value || 'all-kind'}
                onPress={() => {
                  setKindFilter(item.value);
                  setKindFilterOpen(false);
                }}
                style={[styles.kindSheetRow, active && styles.kindSheetRowActive]}
              >
                <Text style={[styles.kindSheetRowText, active && styles.kindSheetRowTextActive]}>
                  {item.label}
                </Text>
                {active ? <Check size={16} color={colors.primary} /> : null}
              </Pressable>
            );
          })}
        </View>
      </View>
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
  topInlineBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 8,
  },
  topTriggerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
    flexShrink: 1,
  },
  topTriggerText: { color: colors.ink, fontSize: 14, fontWeight: '500', flexShrink: 1 },
  topActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 4,
    paddingHorizontal: 2,
  },
  topActionText: { color: colors.ink, fontSize: 13, fontWeight: '500' },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  searchField: {
    flex: 1,
    backgroundColor: '#F6F8FC',
    borderColor: '#DCE5F2',
    borderWidth: 1,
    borderRadius: 99,
    paddingHorizontal: 14,
    height: 40,
    fontSize: 13.5,
    color: '#111827',
  },
  balanceLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingVertical: 6,
    paddingHorizontal: 2,
    marginBottom: 4,
  },
  balanceLineText: { color: '#475569', fontSize: 12.5, fontWeight: '400' },
  balanceHighlight: { color: colors.primary, fontWeight: '600' },
  balanceLineSub: { color: '#94A3B8', fontSize: 11.5, fontWeight: '400' },
  kindSheetBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(15, 23, 42, 0.42)',
  },
  kindSheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  kindSheetHandle: {
    width: 38,
    height: 4,
    borderRadius: 99,
    backgroundColor: '#D6DFEC',
    alignSelf: 'center',
    marginBottom: 12,
  },
  kindSheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderRadius: 12,
    marginBottom: 4,
  },
  kindSheetRowActive: { backgroundColor: '#F0F6FF' },
  kindSheetRowText: { color: colors.ink, fontSize: 14.5, fontWeight: '400' },
  kindSheetRowTextActive: { color: colors.primary, fontWeight: '500' },
  inlineBalance: { backgroundColor: '#F5F9FF', borderColor: '#DCE7F7', borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, paddingHorizontal: 11, paddingVertical: 8 },
  primaryBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, backgroundColor: colors.primary, minHeight: 40, paddingHorizontal: 12, borderRadius: 10 },
  primaryBtnText: { color: colors.white, fontSize: 12.5, fontWeight: '600' },
  outlineBtn: { ...HAIRLINE_CARD, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, minHeight: 40, paddingHorizontal: 10 },
  outlineBtnText: { color: colors.primary, fontSize: 12, fontWeight: '600' },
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
    gap: 5,
  },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  kindBadge: { color: colors.primary, backgroundColor: '#EAF2FF', fontSize: 10.5, fontWeight: '500', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, overflow: 'hidden' },
  statusBadge: { color: '#B45309', backgroundColor: '#FFF3E5', fontSize: 10.5, fontWeight: '500', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, overflow: 'hidden' },
  statusApproved: { color: '#16885A', backgroundColor: '#E9F8F1' },
  statusRejected: { color: '#B91C1C', backgroundColor: '#FEE2E2' },
  leaveRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    backgroundColor: colors.white,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#EEF2F7',
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
  leaveRowPressed: {
    backgroundColor: '#F8FAFC',
  },
  leaveAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
    flexShrink: 0,
  },
  leaveAvatarText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '600',
  },
  leaveBody: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  leaveTitleLine: {
    flex: 1,
    fontSize: 14,
  },
  leaveKindMuted: {
    color: '#64748B',
    fontSize: 13,
    fontWeight: '400',
  },
  leaveMetaLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  attachCount: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  attachCountText: {
    color: '#94A3B8',
    fontSize: 11.5,
    fontWeight: '500',
  },
  rowTitle: { color: '#0F172A', fontSize: 14.5, fontWeight: '600' },
  statusInline: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 0 },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  statusInlineText: { fontSize: 12, fontWeight: '500' },
  muted: { color: '#6B7280', fontSize: 12.5, fontWeight: '400', lineHeight: 18 },
  reasonText: { color: '#475569', fontSize: 13, fontWeight: '400', lineHeight: 18 },
  subMeta: { color: '#64748B', fontSize: 12.5, fontWeight: '400', flexShrink: 1 },
  rejectInlineText: { color: '#DC2626', fontSize: 12, fontWeight: '400', lineHeight: 17 },
  rejectBox: { backgroundColor: '#FEF2F2', borderColor: '#FECACA', borderWidth: StyleSheet.hairlineWidth, borderRadius: 9, paddingHorizontal: 10, paddingVertical: 7 },
  rejectBoxText: { color: '#B91C1C', fontSize: 12, fontWeight: '500' },
  attachWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 2 },
  attachLink: { flexDirection: 'row', alignItems: 'center', gap: 5, maxWidth: '100%' },
  attachChip: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#F5F9FF', borderColor: '#DCE7F7', borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, paddingHorizontal: 9, paddingVertical: 5, maxWidth: '100%' },
  attachText: { color: colors.primary, fontSize: 12.5, fontWeight: '500', flexShrink: 1 },
  uploadBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#F5F9FF', borderColor: '#9BC5FF', borderWidth: 1, borderStyle: 'dashed', borderRadius: 10, paddingVertical: 11, paddingHorizontal: 12 },
  uploadBtnText: { color: colors.primary, fontSize: 12.5, fontWeight: '600' },
  decideRow: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 6 },
  approveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    paddingHorizontal: 16,
    height: 30,
    borderRadius: 99,
  },
  approveBtnText: { color: colors.white, fontSize: 12.5, fontWeight: '600' },
  rejectBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
    borderColor: '#E2E8F0',
    borderWidth: 1,
    paddingHorizontal: 14,
    height: 30,
    borderRadius: 99,
  },
  rejectBtnText: { color: '#DC2626', fontSize: 12.5, fontWeight: '500' },
  decideBtnText: { color: colors.white, fontSize: 12, fontWeight: '600' },

  chip: { backgroundColor: colors.white, borderColor: '#E5EAF2', borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 99 },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { color: '#6B7280', fontSize: 11.5, fontWeight: '500' },
  chipTextActive: { color: colors.white, fontWeight: '600' },
  kindChip: { backgroundColor: '#F1F5F9', borderColor: 'transparent', borderWidth: 1, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 99 },
  kindChipActive: { backgroundColor: '#EAF2FF', borderColor: colors.primary, borderWidth: 1 },
  kindChipText: { color: '#475569', fontSize: 12, fontWeight: '500' },
  kindChipTextActive: { color: colors.primary, fontWeight: '600' },

  backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.35)', justifyContent: 'center', padding: 16 },
  sheet: { backgroundColor: colors.white, borderRadius: 20, overflow: 'hidden', padding: 18, gap: 8, maxHeight: '90%' },
  sheetTitle: { color: '#111827', fontSize: 16, fontWeight: '600' },
  closeText: { color: colors.primary, fontSize: 13, fontWeight: '600' },
  label: { color: '#374151', fontSize: 12.5, fontWeight: '500', marginTop: 4 },
  field: { backgroundColor: '#F6F8FC', borderColor: '#DCE5F2', borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 13.5, color: '#111827' },
  datePickerField: { backgroundColor: '#F6F8FC', borderColor: '#DCE5F2', borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  datePickerText: { color: '#111827', fontSize: 13.5 },
  datePickerActions: { flexDirection: 'row', justifyContent: 'flex-end', alignSelf: 'stretch', gap: 8, marginTop: 8 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tplCard: { backgroundColor: '#F6F8FC', borderColor: '#E5EAF2', borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, padding: 12 },
  tplList: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: '#EEF2F7',
  },
  tplRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#EEF2F7',
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#EEF2F7',
  },
  detailLabel: { color: '#64748B', fontSize: 13, fontWeight: '400' },
  detailValue: { color: '#111827', fontSize: 13.5, fontWeight: '500', textAlign: 'right', flexShrink: 1 },
  detailBlock: {
    gap: 6,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#EEF2F7',
  },
  detailParagraph: { color: '#111827', fontSize: 13.5, lineHeight: 20 },
  submitBtn: { backgroundColor: colors.primary, minHeight: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  submitBtnText: { color: colors.white, fontSize: 13.5, fontWeight: '600' },
  disabled: { opacity: 0.45 },
});

