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
import {
  CalendarDays,
  Check,
  ChevronRight,
  ExternalLink,
  FileText,
  Paperclip,
  Plus,
  Search,
  Send,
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

function getInitials(name?: string): string {
  const clean = (name || '').trim();
  if (!clean) return 'NV';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase();
}

function toDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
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
      {/* Top search & actions */}
      <View style={styles.searchRow}>
        <View style={styles.searchBox}>
          <Search size={15} color="#94A3B8" />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Tìm nhân viên, loại đơn, lý do..."
            placeholderTextColor="#94A3B8"
            style={styles.searchInput}
          />
          {search.length > 0 ? (
            <Pressable onPress={() => setSearch('')} hitSlop={8}>
              <X size={14} color="#94A3B8" />
            </Pressable>
          ) : null}
        </View>
        <Pressable onPress={() => setTemplatesModalOpen(true)} style={styles.outlineBtn}>
          <FileText size={13} color={colors.primary} />
          <Text style={styles.outlineBtnText}>Mẫu ({templates.length})</Text>
        </Pressable>
      </View>

      {/* Personal Leave Balance Banner (compact executive strip) */}
      {myBalance ? (
        <Card style={styles.balanceCard}>
          <View style={styles.balanceTopRow}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.balanceTitle}>
                Phép năm {myBalance.year || new Date().getFullYear()}
              </Text>
              <Text style={styles.subMeta}>
                Đã dùng {myBalance.used ?? 0} · Chờ duyệt {myBalance.pending ?? 0} ngày
              </Text>
            </View>
            <View style={styles.balancePill}>
              <Text style={styles.balancePillValue}>{myBalance.remaining ?? 0}</Text>
              <Text style={styles.balancePillTotal}>/{myBalance.entitlement ?? 0} ngày</Text>
            </View>
          </View>
          {(myBalance.entitlement ?? 0) > 0 ? (
            <View style={styles.balanceTrack}>
              <View
                style={[
                  styles.balanceFill,
                  {
                    width: `${Math.min(
                      100,
                      Math.max(
                        0,
                        Math.round(
                          ((myBalance.remaining ?? 0) / Math.max(1, myBalance.entitlement ?? 1)) *
                            100,
                        ),
                      ),
                    )}%`,
                  },
                ]}
              />
            </View>
          ) : null}
        </Card>
      ) : null}

      {/* Status filter tabs (primary underline axis) */}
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

      {/* Request Kind filter pills (secondary pill axis — distinct visual hierarchy) */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.kindFilterRow}
        style={styles.kindFilterScroll}
      >
        {[
          { value: '' as '' | HrRequestKind, label: 'Tất cả loại' },
          ...REQUEST_KINDS,
        ].map((item) => {
          const active = kindFilter === item.value;
          return (
            <Pressable
              key={item.value || 'all-kind'}
              onPress={() => setKindFilter(item.value)}
              style={[styles.kindChip, active && styles.kindChipActive]}
            >
              <Text style={[styles.kindChipText, active && styles.kindChipTextActive]}>
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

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

            return (
              <Card key={app.id} onPress={() => setDetailApp(app)} style={styles.card}>
                <View style={styles.headRow}>
                  <View style={styles.applicantRow}>
                    <View style={styles.avatarCircle}>
                      <Text style={styles.avatarText}>{getInitials(applicant)}</Text>
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text numberOfLines={1} style={styles.rowTitle}>
                        {applicant}
                      </Text>
                      <View style={styles.badgeRow}>
                        <Text style={styles.kindBadge}>{getKindLabel(app.requestKind)}</Text>
                        <Text numberOfLines={1} style={styles.typeSubtle}>
                          {getTypeLabel(app.type || app.leaveType || app.templateName)}
                        </Text>
                      </View>
                    </View>
                  </View>

                  <View style={styles.cardRightCol}>
                    <Text
                      style={[
                        styles.statusBadge,
                        isApproved && styles.statusApproved,
                        isRejected && styles.statusRejected,
                      ]}
                    >
                      {isApproved ? 'Đã duyệt' : isRejected ? 'Từ chối' : 'Chờ duyệt'}
                    </Text>
                    {isPending && (isOwner || canApprove) ? (
                      <Pressable onPress={() => onDeleteApp(app)} hitSlop={8}>
                        <Trash2 size={14} color="#DC2626" />
                      </Pressable>
                    ) : (
                      <ChevronRight size={15} color="#CBD5E1" />
                    )}
                  </View>
                </View>

                <View style={styles.dateRow}>
                  <CalendarDays size={13} color="#64748B" />
                  <Text style={styles.dateText}>
                    {formatViDate(app.startDate)} → {formatViDate(app.endDate)}
                  </Text>
                  {durationLabel ? (
                    <Text style={styles.durationBadge}>{durationLabel}</Text>
                  ) : null}
                </View>

                {app.reason ? (
                  <Text numberOfLines={2} style={styles.muted}>
                    {app.reason}
                  </Text>
                ) : null}

                {isRejected && app.rejectReason ? (
                  <View style={styles.rejectBox}>
                    <Text style={styles.rejectBoxText}>Lý do từ chối: {app.rejectReason}</Text>
                  </View>
                ) : null}

                {attachments.length > 0 ? (
                  <View style={styles.attachWrap}>
                    {attachments.map((att, idx) => (
                      <Pressable
                        key={idx}
                        onPress={() => void Linking.openURL(att.url)}
                        style={styles.attachChip}
                      >
                        <Paperclip size={11} color={colors.primary} />
                        <Text numberOfLines={1} style={styles.attachText}>
                          {att.name || 'Xem tệp đính kèm'}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}

                {canApprove && isPending ? (
                  <View style={styles.decideRow}>
                    <Pressable
                      disabled={decidingId === app.id}
                      onPress={() => void onApprove(app)}
                      style={[styles.approveBtn, decidingId === app.id && styles.disabled]}
                    >
                      <Check size={14} color={colors.white} />
                      <Text style={styles.decideBtnText}>Phê duyệt</Text>
                    </Pressable>
                    <Pressable
                      disabled={decidingId === app.id}
                      onPress={() => {
                        setRejectTarget(app);
                        setRejectReason('');
                      }}
                      style={[styles.rejectBtn, decidingId === app.id && styles.disabled]}
                    >
                      <XCircle size={14} color={colors.white} />
                      <Text style={styles.decideBtnText}>Từ chối</Text>
                    </Pressable>
                  </View>
                ) : null}
              </Card>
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
        rightAction={
          canApprove ? (
            <Pressable onPress={openTemplateEditor} style={styles.primaryBtn}>
              <Plus size={13} color={colors.white} />
              <Text style={styles.primaryBtnText}>Thêm</Text>
            </Pressable>
          ) : undefined
        }
      >
        <View style={{ gap: 10, paddingBottom: 12 }}>
          {!templates.length ? (
            <IgenHrEmptyState compact message="Chưa có biểu mẫu nào được tải lên." />
          ) : (
            templates.map((tpl) => (
              <View key={tpl.id} style={styles.tplCard}>
                <View style={styles.headRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle}>{tpl.name}</Text>
                    <Text style={styles.subMeta}>{getKindLabel(tpl.requestKind)}</Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    {tpl.fileUrl ? (
                      <Pressable onPress={() => void Linking.openURL(tpl.fileUrl!)}>
                        <ExternalLink size={15} color={colors.primary} />
                      </Pressable>
                    ) : null}
                    {canApprove ? (
                      <Pressable onPress={() => onDeleteTemplate(tpl)}>
                        <Trash2 size={15} color="#B91C1C" />
                      </Pressable>
                    ) : null}
                  </View>
                </View>
              </View>
            ))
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
          <View style={{ gap: 8, paddingBottom: 12 }}>
            <Text style={styles.rowTitle}>
              {detailApp.employeeName || detailApp.applicantName || 'Nhân viên'}
            </Text>
            <Text style={styles.subMeta}>
              Nhóm yêu cầu: {getKindLabel(detailApp.requestKind)} · Loại đơn:{' '}
              {getTypeLabel(detailApp.type || detailApp.leaveType || detailApp.templateName)}
            </Text>
            <Text style={styles.subMeta}>
              Thời gian: {formatViDate(detailApp.startDate)} → {formatViDate(detailApp.endDate)}
            </Text>
            <Text style={styles.subMeta}>
              Trạng thái:{' '}
              {detailApp.status === 'approved'
                ? 'Đã duyệt'
                : detailApp.status === 'rejected'
                  ? 'Từ chối'
                  : 'Chờ duyệt'}
            </Text>
            {detailApp.reason ? (
              <>
                <Text style={styles.label}>Lý do / Nội dung</Text>
                <Text style={styles.muted}>{detailApp.reason}</Text>
              </>
            ) : null}
            {detailApp.status === 'rejected' && detailApp.rejectReason ? (
              <View style={styles.rejectBox}>
                <Text style={styles.rejectBoxText}>
                  Lý do từ chối: {detailApp.rejectReason}
                </Text>
              </View>
            ) : null}
            {((detailApp.attachments && detailApp.attachments.length > 0) ||
              detailApp.uploadedFileUrl) ? (
              <>
                <Text style={styles.label}>Tệp đính kèm</Text>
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
              </>
            ) : null}
          </View>
        ) : null}
      </FullScreenFormModal>
    </ScrollView>
    <HrFab label="Nộp đơn mới" onPress={openCreateModal} />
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
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F6F8FC',
    borderColor: '#DCE5F2',
    borderWidth: 1,
    borderRadius: 99,
    paddingHorizontal: 12,
    height: 40,
  },
  searchInput: { flex: 1, fontSize: 13.5, color: '#111827', paddingVertical: 0 },
  balanceCard: { ...HAIRLINE_CARD, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 8, backgroundColor: '#F5F9FF', borderColor: '#DCE7F7', gap: 7 },
  balanceTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  balanceTitle: { color: '#111827', fontSize: 13, fontWeight: '600' },
  balancePill: { flexDirection: 'row', alignItems: 'baseline', backgroundColor: colors.white, borderColor: '#DCE7F7', borderWidth: 1, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 4 },
  balancePillValue: { color: colors.primary, fontSize: 14, fontWeight: '700' },
  balancePillTotal: { color: '#64748B', fontSize: 11.5, fontWeight: '500' },
  balanceTrack: { height: 4, borderRadius: 99, backgroundColor: '#DCE7F7', overflow: 'hidden' },
  balanceFill: { height: '100%', borderRadius: 99, backgroundColor: colors.primary },
  kindFilterScroll: { marginHorizontal: -14, marginBottom: 10 },
  kindFilterRow: { paddingHorizontal: 14, gap: 7, alignItems: 'center' },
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
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  applicantRow: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 0 },
  avatarCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#EAF2FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: colors.primary, fontSize: 12, fontWeight: '700' },
  cardRightCol: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  typeSubtle: { color: '#64748B', fontSize: 11.5, fontWeight: '400', flexShrink: 1 },
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  dateText: { color: '#475569', fontSize: 12, fontWeight: '500' },
  durationBadge: {
    color: '#0369A1',
    backgroundColor: '#F0F9FF',
    fontSize: 10.5,
    fontWeight: '600',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    overflow: 'hidden',
  },
  kindBadge: { color: colors.primary, backgroundColor: '#EAF2FF', fontSize: 10.5, fontWeight: '500', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, overflow: 'hidden' },
  statusBadge: { color: '#B45309', backgroundColor: '#FFF3E5', fontSize: 10.5, fontWeight: '500', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, overflow: 'hidden' },
  statusApproved: { color: '#16885A', backgroundColor: '#E9F8F1' },
  statusRejected: { color: '#B91C1C', backgroundColor: '#FEE2E2' },
  rowTitle: { color: '#111827', fontSize: 14, fontWeight: '600' },
  muted: { color: '#6B7280', fontSize: 12.5, fontWeight: '400', lineHeight: 18 },
  subMeta: { color: '#6B7280', fontSize: 11.5, fontWeight: '400' },
  rejectBox: { backgroundColor: '#FEF2F2', borderColor: '#FECACA', borderWidth: StyleSheet.hairlineWidth, borderRadius: 9, paddingHorizontal: 10, paddingVertical: 7 },
  rejectBoxText: { color: '#B91C1C', fontSize: 12, fontWeight: '500' },
  attachWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 },
  attachChip: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#F5F9FF', borderColor: '#DCE7F7', borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, paddingHorizontal: 9, paddingVertical: 5, maxWidth: '100%' },
  attachText: { color: colors.primary, fontSize: 11, fontWeight: '500', flexShrink: 1 },
  uploadBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#F5F9FF', borderColor: '#9BC5FF', borderWidth: 1, borderStyle: 'dashed', borderRadius: 10, paddingVertical: 11, paddingHorizontal: 12 },
  uploadBtnText: { color: colors.primary, fontSize: 12.5, fontWeight: '600' },
  decideRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  approveBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, backgroundColor: '#16885A', minHeight: 38, borderRadius: 9 },
  rejectBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, backgroundColor: '#B91C1C', minHeight: 38, borderRadius: 9 },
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
  submitBtn: { backgroundColor: colors.primary, minHeight: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  submitBtnText: { color: colors.white, fontSize: 13.5, fontWeight: '600' },
  disabled: { opacity: 0.45 },
});

