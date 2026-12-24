import { CenteredPageLoader } from '@/components/BrandLoader';
import { openFilePreview } from '@/components/FilePreviewHost';
import { FILE_UPLOAD_COLOR, fileUploadStyles } from '@/theme/fileUpload';
import { withAppLockSuspended } from '@/core/auth/appLockSuspension';
import { PopupError } from '@/components/PopupError';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as DocumentPicker from '@/core/files/documentPicker';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  CalendarDays,
  Check,
  ChevronDown,
  ExternalLink,
  FileText,
  Plus,
  Search,
  Upload,
  UserPlus,
  X,
} from 'lucide-react-native';
import { Card } from '@/components/Card';
import { SlidingSegmentBar } from '@/components/CenteringChipBar';
import { IgenHrEmptyState } from '@/components/EmptyStateIllustration';
import { FullScreenFormModal } from '@/components/FullScreenFormModal';
import { HrEditIcon, HrRenewIcon } from '@/features/hr/components/HrActionIcons';
import {
  HrFormCustomRow,
  HrFormInputRow,
  HrFormSectionTitle,
  HrFormSelectRow,
} from '@/features/hr/components/HrFormFields';
import { HrFab } from '@/features/hr/components/HrFab';
import {
  createHrContractExtension,
  fetchHrContractsOverview,
  listHrContractExtensions,
  saveHrContract,
  updateHrContractSettings,
  uploadHrContractFile,
} from '@/features/hr/hrApi';
import type {
  HrContract,
  HrContractExpiryAlert,
  HrContractExtension,
  HrContractStatus,
} from '@/features/hr/types';
import { getTodayKey } from '@/features/overview/overviewPeriod';
import { colors } from '@/theme/colors';

const STATUS_OPTIONS: Array<{ value: HrContractStatus; label: string }> = [
  { value: 'draft', label: 'Bản nháp' },
  { value: 'active', label: 'Còn hiệu lực' },
  { value: 'expired', label: 'Hết hạn' },
  { value: 'terminated', label: 'Đã chấm dứt' },
];

const CONTRACT_TYPES = [
  'Hợp đồng thử việc',
  'Hợp đồng xác định thời hạn',
  'Hợp đồng không xác định thời hạn',
  'Hợp đồng cộng tác viên',
];

function statusLabel(status?: string): string {
  return STATUS_OPTIONS.find((s) => s.value === status)?.label || status || 'Còn hiệu lực';
}

function formatViDate(val?: string): string {
  if (!val) return '—';
  const raw = val.slice(0, 10);
  const parts = raw.split('-');
  return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : raw;
}

function toDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function daysUntilExpiry(endDate?: string): number | null {
  if (!endDate) return null;
  const exp = new Date(endDate);
  if (Number.isNaN(exp.getTime())) return null;
  const now = new Date();
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const expUtc = Date.UTC(exp.getFullYear(), exp.getMonth(), exp.getDate());
  return Math.ceil((expUtc - todayUtc) / 86_400_000);
}

function getInitials(name?: string): string {
  const parts = String(name ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getStatusTone(status?: string): { bg: string; fg: string; dot: string } {
  switch (status) {
    case 'active':
      return { bg: '#ECFDF5', fg: '#15803D', dot: '#16A34A' };
    case 'expired':
      return { bg: '#FEF2F2', fg: '#DC2626', dot: '#EF4444' };
    case 'terminated':
      return { bg: '#F1F5F9', fg: '#475569', dot: '#64748B' };
    case 'draft':
    default:
      return { bg: '#F8FAFC', fg: '#64748B', dot: '#94A3B8' };
  }
}

export function HrContractsPanel({
  companyCode,
  branchId,
  canManage,
}: {
  companyCode?: string;
  branchId?: string;
  canManage: boolean;
}) {
  const insets = useSafeAreaInsets();
  const [subTab, setSubTab] = useState<'contracts' | 'extensions'>('contracts');
  const [statusFilter, setStatusFilter] = useState<'all' | HrContractStatus | 'without_contract'>('all');
  const [statusFilterOpen, setStatusFilterOpen] = useState(false);
  const [contracts, setContracts] = useState<HrContract[]>([]);
  const [extensions, setExtensions] = useState<HrContractExtension[]>([]);
  const [expiryAlerts, setExpiryAlerts] = useState<HrContractExpiryAlert[]>([]);
  const [expiryAlertDays, setExpiryAlertDays] = useState(20);
  const [employees, setEmployees] = useState<Array<{ _id: string; displayName?: string; email?: string; department?: string }>>([]);
  const [withoutContract, setWithoutContract] = useState<Array<{ id: string; name: string }>>([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  // Detail modals
  const [detailContract, setDetailContract] = useState<HrContract | null>(null);
  const [detailExtension, setDetailExtension] = useState<HrContractExtension | null>(null);

  // Create / Edit Contract Modal
  const [editing, setEditing] = useState<HrContract | 'new' | null>(null);
  const [cType, setCType] = useState('Hợp đồng xác định thời hạn');
  const [cEmployeeId, setCEmployeeId] = useState('');
  const [cStartDate, setCStartDate] = useState(() => getTodayKey());
  const [cEndDate, setCEndDate] = useState('');
  const [activeContractDatePicker, setActiveContractDatePicker] = useState<{
    target: 'start' | 'end';
    value: Date;
  } | null>(null);
  const [cStatus, setCStatus] = useState<HrContractStatus>('active');
  const [cNote, setCNote] = useState('');
  const [cFileUrl, setCFileUrl] = useState('');
  const [cFileName, setCFileName] = useState('');
  const [cFileMime, setCFileMime] = useState('');
  const [cFileSize, setCFileSize] = useState(0);
  const [cFileToken, setCFileToken] = useState('');
  const [cSignedUrl, setCSignedUrl] = useState('');
  const [cSignedName, setCSignedName] = useState('');
  const [cSignedMime, setCSignedMime] = useState('');
  const [cSignedSize, setCSignedSize] = useState(0);
  const [cSignedToken, setCSignedToken] = useState('');
  const [uploadingKind, setUploadingKind] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const openContractDatePicker = (target: 'start' | 'end') => {
    const currentDate = target === 'start' ? cStartDate : cEndDate;
    const dateKey = currentDate.slice(0, 10);
    const [year, month, day] = dateKey.split('-').map(Number);
    const value = /^\d{4}-\d{2}-\d{2}$/.test(dateKey)
      ? new Date(year, month - 1, day, 12)
      : new Date();

    if (Platform.OS !== 'android') {
      setActiveContractDatePicker({ target, value });
      return;
    }

    DateTimePickerAndroid.open({
      value,
      mode: 'date',
      display: 'calendar',
      onChange: (event, selectedDate) => {
        if (event.type !== 'set' || !selectedDate) return;
        const selectedDateKey = toDateKey(selectedDate);
        if (target === 'start') setCStartDate(selectedDateKey);
        else setCEndDate(selectedDateKey);
      },
    });
  };

  const savePickedContractDate = () => {
    if (!activeContractDatePicker) return;
    const selectedDateKey = toDateKey(activeContractDatePicker.value);
    if (activeContractDatePicker.target === 'start') setCStartDate(selectedDateKey);
    else setCEndDate(selectedDateKey);
    setActiveContractDatePicker(null);
  };

  // Extension Modal
  const [extOpen, setExtOpen] = useState(false);
  const [extContractId, setExtContractId] = useState('');
  const [extDate, setExtDate] = useState(() => getTodayKey());
  const [extNewEndDate, setExtNewEndDate] = useState('');
  const [activeExtensionDatePicker, setActiveExtensionDatePicker] = useState<{
    target: 'extensionDate' | 'newEndDate';
    value: Date;
  } | null>(null);
  const [extReason, setExtReason] = useState('');
  const [extFileUrl, setExtFileUrl] = useState('');
  const [extFileName, setExtFileName] = useState('');
  const [extFileMime, setExtFileMime] = useState('');
  const [extFileSize, setExtFileSize] = useState(0);
  const [extFileToken, setExtFileToken] = useState('');

  const openExtensionDatePicker = (target: 'extensionDate' | 'newEndDate') => {
    const currentDate = target === 'extensionDate' ? extDate : extNewEndDate;
    const dateKey = currentDate.slice(0, 10);
    const [year, month, day] = dateKey.split('-').map(Number);
    const value = /^\d{4}-\d{2}-\d{2}$/.test(dateKey)
      ? new Date(year, month - 1, day, 12)
      : new Date();

    if (Platform.OS !== 'android') {
      setActiveExtensionDatePicker({ target, value });
      return;
    }

    DateTimePickerAndroid.open({
      value,
      mode: 'date',
      display: 'calendar',
      onChange: (event, selectedDate) => {
        if (event.type !== 'set' || !selectedDate) return;
        const selectedDateKey = toDateKey(selectedDate);
        if (target === 'extensionDate') setExtDate(selectedDateKey);
        else setExtNewEndDate(selectedDateKey);
      },
    });
  };

  const savePickedExtensionDate = () => {
    if (!activeExtensionDatePicker) return;
    const selectedDateKey = toDateKey(activeExtensionDatePicker.value);
    if (activeExtensionDatePicker.target === 'extensionDate') setExtDate(selectedDateKey);
    else setExtNewEndDate(selectedDateKey);
    setActiveExtensionDatePicker(null);
  };

  // Settings Modal
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingDaysStr, setSettingDaysStr] = useState('20');
  const [savingSettings, setSavingSettings] = useState(false);

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError(null);
      try {
        const [overview, extList] = await Promise.all([
          fetchHrContractsOverview({ companyCode, branchId, search: search.trim() || undefined }),
          listHrContractExtensions(companyCode, branchId).catch(() => []),
        ]);
        setContracts(overview.contracts);
        setExpiryAlerts(overview.expiryAlerts);
        setExpiryAlertDays(overview.expiryAlertDays);
        setSettingDaysStr(String(overview.expiryAlertDays));
        setEmployees(overview.employees);
        setWithoutContract(overview.withoutContractEmployees);
        setExtensions(extList);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Không tải được dữ liệu hợp đồng.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [branchId, companyCode, search],
  );

  useEffect(() => {
    const t = setTimeout(() => void load(), 250);
    return () => clearTimeout(t);
  }, [load]);

  const openContractModal = useCallback((contract?: HrContract, presetEmployeeId?: string) => {
    setEditing(contract || 'new');
    setCType(contract?.contractType || 'Hợp đồng xác định thời hạn');
    setCEmployeeId(contract?.employeeId || presetEmployeeId || '');
    setCStartDate(contract?.startDate ? contract.startDate.slice(0, 10) : getTodayKey());
    setCEndDate(contract?.endDate ? contract.endDate.slice(0, 10) : '');
    setCStatus((contract?.status as HrContractStatus) || 'active');
    setCNote(contract?.note || '');
    setCFileUrl(contract?.contractFileUrl || '');
    setCFileName(contract?.contractFileName || '');
    setCFileMime(contract?.contractFileMimeType || '');
    setCFileSize(contract?.contractFileSize || 0);
    setCFileToken('');
    setCSignedUrl(contract?.signedImageUrl || '');
    setCSignedName(contract?.signedImageName || '');
    setCSignedMime(contract?.signedImageMimeType || '');
    setCSignedSize(contract?.signedImageSize || 0);
    setCSignedToken('');
  }, []);

  const pickAndUpload = useCallback(
    async (kind: 'contract' | 'signed' | 'extension') => {
      try {
        const result = await withAppLockSuspended(() => DocumentPicker.getDocumentAsync({
          multiple: false,
          copyToCacheDirectory: true,
        }));
        if (result.canceled || !result.assets?.[0]) return;
        const asset = result.assets[0];
        if ((asset.size ?? 0) > 10 * 1024 * 1024) {
          Alert.alert('Tệp quá lớn', 'Tệp tải lên không được vượt quá 10 MB.');
          return;
        }
        setUploadingKind(kind);
        const uploaded = await uploadHrContractFile(asset, kind, companyCode, branchId);
        if (kind === 'contract') {
          setCFileUrl(uploaded.url);
          setCFileName(uploaded.name);
          setCFileMime(uploaded.mimeType);
          setCFileSize(uploaded.size);
          setCFileToken(uploaded.uploadToken || '');
        } else if (kind === 'signed') {
          setCSignedUrl(uploaded.url);
          setCSignedName(uploaded.name);
          setCSignedMime(uploaded.mimeType);
          setCSignedSize(uploaded.size);
          setCSignedToken(uploaded.uploadToken || '');
        } else {
          setExtFileUrl(uploaded.url);
          setExtFileName(uploaded.name);
          setExtFileMime(uploaded.mimeType);
          setExtFileSize(uploaded.size);
          setExtFileToken(uploaded.uploadToken || '');
        }
        Alert.alert('Đã tải lên', `Đã tải "${uploaded.name}" thành công.`);
      } catch (err) {
        Alert.alert('Tải tệp thất bại', err instanceof Error ? err.message : 'Vui lòng thử lại.');
      } finally {
        setUploadingKind(null);
      }
    },
    [branchId, companyCode],
  );

  const onSaveContract = useCallback(async () => {
    if (!cEmployeeId || !cType.trim() || !cStartDate.trim() || !cEndDate.trim()) {
      Alert.alert('Thiếu thông tin', 'Hãy chọn Nhân viên, Loại hợp đồng, Ngày bắt đầu và Ngày kết thúc.');
      return;
    }
    setSaving(true);
    try {
      await saveHrContract(
        {
          contractType: cType.trim(),
          employeeId: cEmployeeId,
          startDate: cStartDate.trim(),
          endDate: cEndDate.trim(),
          status: cStatus,
          note: cNote.trim(),
          contractFileUrl: cFileUrl,
          contractFileName: cFileName,
          contractFileMimeType: cFileMime,
          contractFileSize: cFileSize,
          contractFileUploadToken: cFileToken,
          signedImageUrl: cSignedUrl,
          signedImageName: cSignedName,
          signedImageMimeType: cSignedMime,
          signedImageSize: cSignedSize,
          signedImageUploadToken: cSignedToken,
        },
        editing && editing !== 'new' ? editing._id : undefined,
        companyCode,
        branchId,
      );
      setEditing(null);
      Alert.alert('Thành công', 'Đã lưu hợp đồng lao động.');
      void load(true);
    } catch (err) {
      Alert.alert('Lỗi lưu hợp đồng', err instanceof Error ? err.message : 'Vui lòng thử lại.');
    } finally {
      setSaving(false);
    }
  }, [
    branchId,
    cEmployeeId,
    cEndDate,
    cFileMime,
    cFileName,
    cFileSize,
    cFileToken,
    cFileUrl,
    cNote,
    cSignedMime,
    cSignedName,
    cSignedSize,
    cSignedToken,
    cSignedUrl,
    cStartDate,
    cStatus,
    cType,
    companyCode,
    editing,
    load,
  ]);

  const openExtendModal = useCallback((contract?: HrContract) => {
    setExtContractId(contract?._id || '');
    setExtDate(getTodayKey());
    setExtNewEndDate(contract?.endDate ? contract.endDate.slice(0, 10) : '');
    setExtReason('');
    setExtFileUrl('');
    setExtFileName('');
    setExtFileMime('');
    setExtFileSize(0);
    setExtFileToken('');
    setExtOpen(true);
  }, []);

  const onSaveExtension = useCallback(async () => {
    if (!extContractId || !extNewEndDate.trim()) {
      Alert.alert('Thiếu thông tin', 'Hãy chọn hợp đồng và ngày hết hạn mới.');
      return;
    }
    setSaving(true);
    try {
      await createHrContractExtension(
        extContractId,
        {
          extensionDate: extDate.trim() || getTodayKey(),
          newEndDate: extNewEndDate.trim(),
          reason: extReason.trim(),
          extensionFileUrl: extFileUrl,
          extensionFileName: extFileName,
          extensionFileMimeType: extFileMime,
          extensionFileSize: extFileSize,
          extensionFileUploadToken: extFileToken,
        },
        companyCode,
        branchId,
      );
      setExtOpen(false);
      Alert.alert('Thành công', 'Đã gia hạn hợp đồng.');
      void load(true);
    } catch (err) {
      Alert.alert('Lỗi gia hạn', err instanceof Error ? err.message : 'Vui lòng thử lại.');
    } finally {
      setSaving(false);
    }
  }, [
    branchId,
    companyCode,
    extContractId,
    extDate,
    extFileMime,
    extFileName,
    extFileSize,
    extFileToken,
    extFileUrl,
    extNewEndDate,
    extReason,
    load,
  ]);

  const onSaveSettings = useCallback(async () => {
    const days = Number(settingDaysStr);
    if (!Number.isInteger(days) || days < 1 || days > 365) {
      Alert.alert('Không hợp lệ', 'Số ngày báo trước phải là số nguyên từ 1 đến 365.');
      return;
    }
    setSavingSettings(true);
    try {
      const updated = await updateHrContractSettings(days, companyCode, branchId);
      setExpiryAlertDays(updated);
      setSettingsOpen(false);
      Alert.alert('Đã lưu', `Cảnh báo trước ${updated} ngày khi hợp đồng sắp hết hạn.`);
      void load(true);
    } catch (err) {
      Alert.alert('Lỗi', err instanceof Error ? err.message : 'Không thể lưu cài đặt.');
    } finally {
      setSavingSettings(false);
    }
  }, [branchId, companyCode, load, settingDaysStr]);

  const activeContracts = useMemo(
    () => contracts.filter((c) => c.status !== 'terminated'),
    [contracts],
  );

  const statusCounts = useMemo(() => {
    const counts: Record<HrContractStatus, number> = {
      active: 0,
      expired: 0,
      draft: 0,
      terminated: 0,
    };
    for (const c of contracts) {
      const st = (c.status as HrContractStatus) || 'active';
      if (counts[st] !== undefined) counts[st] += 1;
    }
    return counts;
  }, [contracts]);

  const filteredContracts = useMemo(
    () =>
      statusFilter === 'all'
        ? contracts
        : statusFilter === 'without_contract'
          ? []
          : contracts.filter((c) => ((c.status as HrContractStatus) || 'active') === statusFilter),
    [contracts, statusFilter],
  );

  const filteredWithoutContract = useMemo(() => {
    const q = search.trim().toLowerCase();
    const empMap = new Map(employees.map((e) => [e._id, e]));
    return withoutContract
      .map((item) => {
        const emp = empMap.get(item.id);
        return {
          id: item.id,
          name: item.name,
          email: emp?.email,
          department: emp?.department,
        };
      })
      .filter((item) => {
        if (!q) return true;
        return (
          item.name.toLowerCase().includes(q) ||
          (item.email || '').toLowerCase().includes(q) ||
          (item.department || '').toLowerCase().includes(q)
        );
      });
  }, [employees, search, withoutContract]);

  const filteredExtensions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return extensions;
    return extensions.filter(
      (ext) =>
        (ext.employeeName || '').toLowerCase().includes(q) ||
        (ext.reason || '').toLowerCase().includes(q) ||
        formatViDate(ext.extensionDate).includes(q) ||
        formatViDate(ext.newEndDate).includes(q),
    );
  }, [extensions, search]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.white }}>
    <ScrollView
      contentContainerStyle={[
        styles.content,
        { paddingBottom: Math.max(insets.bottom, 16) + 96 },
      ]}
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
      {/* Sub-tabs: Hợp đồng | Gia hạn (underline tabs) */}
      <SlidingSegmentBar
        items={[
          { key: 'contracts', label: `Hợp đồng (${contracts.length})` },
          { key: 'extensions', label: `Gia hạn (${extensions.length})` },
        ]}
        activeKey={subTab}
        onSelect={setSubTab}
        style={{ marginHorizontal: -14, marginTop: -6, marginBottom: 10 }}
      />

      {/* Status filter dropdown matching Employee Directory ("Tất cả phòng ban") */}
      {subTab === 'contracts' && (contracts.length > 0 || withoutContract.length > 0) ? (
        <View style={styles.filterTopBar}>
          <Pressable
            accessibilityRole="button"
            onPress={() => setStatusFilterOpen(true)}
            style={({ pressed }) => [styles.filterTriggerBtn, pressed && { opacity: 0.65 }]}
          >
            <FileText size={17} strokeWidth={1.6} color={colors.ink} />
            <Text numberOfLines={1} style={styles.filterTriggerText}>
              {statusFilter === 'all'
                ? 'Tất cả tình trạng'
                : statusFilter === 'without_contract'
                  ? 'Chưa có hợp đồng'
                  : statusLabel(statusFilter)}
            </Text>
            <ChevronDown size={15} strokeWidth={1.7} color="#64748B" />
          </Pressable>
        </View>
      ) : null}

      {/* Search & expiry alert settings */}
      <View style={styles.searchRow}>
        <View style={styles.searchBox}>
          <Search size={15} color="#94A3B8" strokeWidth={1.9} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder={
              subTab === 'extensions'
                ? 'Tìm nhân viên, lý do gia hạn...'
                : 'Tìm theo tên nhân viên, loại hợp đồng...'
            }
            placeholderTextColor="#94A3B8"
            style={styles.searchField}
          />
          {search ? (
            <Pressable onPress={() => setSearch('')} hitSlop={8}>
              <X size={15} color="#94A3B8" />
            </Pressable>
          ) : null}
        </View>
        {canManage ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Cài đặt cảnh báo hết hạn"
            onPress={() => setSettingsOpen(true)}
            style={({ pressed }) => [styles.iconActionBtn, pressed && { opacity: 0.7 }]}
          >
            <BellRing size={16} color={colors.primary} strokeWidth={1.9} />
          </Pressable>
        ) : null}
      </View>

      {/* Expiry alert banner */}
      {subTab === 'contracts' && expiryAlerts.length > 0 ? (
        <Card style={styles.alertBanner}>
          <View style={styles.headRow}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
              <AlertTriangle size={15} color="#B45309" />
              <Text style={styles.alertTitle}>
                {expiryAlerts.length} hợp đồng sắp hết hạn (trong {expiryAlertDays} ngày)
              </Text>
            </View>
          </View>
          {expiryAlerts.slice(0, 3).map((al) => (
            <Text key={al.id} style={styles.alertItem}>
              • {al.employeeName}: hết hạn {formatViDate(al.endDate)} (còn {al.daysRemaining} ngày)
            </Text>
          ))}
        </Card>
      ) : null}

      {/* Notice line for employees without contract — tap to switch filter */}
      {subTab === 'contracts' && statusFilter !== 'without_contract' && withoutContract.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => setStatusFilter('without_contract')}
          style={({ pressed }) => [styles.missingNoticeRow, pressed && { opacity: 0.65 }]}
        >
          <Text style={styles.missingNoticeText}>
            Chú ý: hiện đang có{' '}
            <Text style={styles.missingNoticeCount}>{withoutContract.length}</Text> nhân sự chưa có
            hợp đồng
          </Text>
        </Pressable>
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
      ) : subTab === 'contracts' ? (
        statusFilter === 'without_contract' ? (
          !filteredWithoutContract.length ? (
            <View style={styles.stateCard}>
              <IgenHrEmptyState message="Tất cả nhân sự đều đã có hợp đồng." />
            </View>
          ) : (
            <View style={styles.list}>
              {filteredWithoutContract.map((emp) => (
                <Card
                  key={emp.id}
                  onPress={canManage ? () => openContractModal(undefined, emp.id) : undefined}
                  style={styles.card}
                >
                  <View style={styles.itemRow}>
                    <View style={[styles.avatar, { backgroundColor: '#F1F5F9' }]}>
                      <Text style={[styles.avatarText, { color: '#475569' }]}>
                        {getInitials(emp.name)}
                      </Text>
                    </View>
                    <View style={styles.itemBody}>
                      <Text numberOfLines={1} style={styles.rowTitle}>
                        {emp.name}
                      </Text>
                      {emp.department || emp.email ? (
                        <Text numberOfLines={1} style={styles.contractTypeText}>
                          {[emp.department, emp.email].filter(Boolean).join(' · ')}
                        </Text>
                      ) : null}
                      <Text numberOfLines={1} style={styles.statusLine}>
                        Tình trạng:{' '}
                        <Text style={styles.statusLineValue}>Chưa có hợp đồng</Text>
                      </Text>
                    </View>
                  </View>
                </Card>
              ))}
            </View>
          )
        ) : !filteredContracts.length ? (
          <View style={styles.stateCard}>
            <IgenHrEmptyState
              message={
                statusFilter !== 'all'
                  ? 'Không có hợp đồng nào thuộc trạng thái này.'
                  : 'Chưa có hợp đồng lao động nào.'
              }
            />
          </View>
        ) : (
          <View style={styles.list}>
            {filteredContracts.map((c) => {
              const rem = daysUntilExpiry(c.endDate);
              const expiringSoon =
                c.status === 'active' && rem !== null && rem >= 1 && rem <= expiryAlertDays;
              const tone = getStatusTone(c.status);
              const displayName = c.employeeName || c.employeeEmail || 'Nhân sự';
              return (
                <Card key={c._id} onPress={() => setDetailContract(c)} style={styles.card}>
                  <View style={styles.itemRow}>
                    <View style={[styles.avatar, { backgroundColor: tone.bg }]}>
                      <Text style={[styles.avatarText, { color: tone.fg }]}>
                        {getInitials(displayName)}
                      </Text>
                    </View>
                    <View style={styles.itemBody}>
                      <Text numberOfLines={1} style={styles.rowTitle}>
                        {displayName}
                      </Text>

                      <Text numberOfLines={1} style={styles.contractTypeText}>
                        {c.contractType || 'Hợp đồng lao động'}
                      </Text>

                      <View style={styles.dateMetaRow}>
                        <CalendarDays size={12.5} color="#94A3B8" strokeWidth={1.8} />
                        <Text style={styles.dateMetaText}>{formatViDate(c.startDate)}</Text>
                        <ArrowRight size={11} color="#CBD5E1" strokeWidth={2} />
                        <Text style={styles.dateMetaText}>{formatViDate(c.endDate)}</Text>
                      </View>

                      {c.note ? (
                        <Text numberOfLines={2} style={styles.muted}>
                          {c.note}
                        </Text>
                      ) : null}

                      <Text numberOfLines={1} style={styles.statusLine}>
                        Tình trạng:{' '}
                        <Text style={styles.statusLineValue}>
                          {statusLabel(c.status)}
                          {expiringSoon ? ` · Còn ${rem} ngày` : ''}
                        </Text>
                      </Text>

                      {(c.contractFileUrl || c.signedImageUrl || c.electronicSignatureUrl) ? (
                        <View style={[styles.wrapRow, { marginTop: 4 }]}>
                          {c.contractFileUrl ? (
                            <Pressable
                              onPress={() => openFilePreview({ url: c.contractFileUrl!, name: c.contractFileName, mimeType: c.contractFileMimeType })}
                              style={styles.fileChip}
                            >
                              <FileText size={11} color={colors.primary} />
                              <Text numberOfLines={1} style={styles.fileChipText}>
                                {c.contractFileName || 'File hợp đồng'}
                              </Text>
                            </Pressable>
                          ) : null}
                          {c.signedImageUrl ? (
                            <Pressable
                              onPress={() => openFilePreview({ url: c.signedImageUrl!, name: c.signedImageName, type: 'image' })}
                              style={styles.fileChip}
                            >
                              <ExternalLink size={11} color="#16885A" />
                              <Text numberOfLines={1} style={styles.fileChipText}>
                                Ảnh đã ký
                              </Text>
                            </Pressable>
                          ) : null}
                          {c.electronicSignatureUrl ? (
                            <Pressable
                              onPress={() => openFilePreview({ url: c.electronicSignatureUrl!, type: 'image' })}
                              style={styles.fileChip}
                            >
                              <ExternalLink size={11} color="#7C3AED" />
                              <Text numberOfLines={1} style={styles.fileChipText}>
                                Chữ ký điện tử
                              </Text>
                            </Pressable>
                          ) : null}
                        </View>
                      ) : null}
                    </View>
                  </View>
                </Card>
              );
            })}
          </View>
        )
      ) : !filteredExtensions.length ? (
        <View style={styles.stateCard}>
          <IgenHrEmptyState
            message={
              search.trim()
                ? 'Không tìm thấy lịch sử gia hạn phù hợp.'
                : 'Chưa có lịch sử gia hạn hợp đồng nào.'
            }
          />
        </View>
      ) : (
        <View style={styles.list}>
          {filteredExtensions.map((ext) => (
            <Card key={ext._id} onPress={() => setDetailExtension(ext)} style={styles.card}>
              <View style={styles.itemRow}>
                <View style={[styles.avatar, { backgroundColor: '#ECFDF5' }]}>
                  <Text style={[styles.avatarText, { color: '#15803D' }]}>
                    {getInitials(ext.employeeName)}
                  </Text>
                </View>
                <View style={styles.itemBody}>
                  <Text numberOfLines={1} style={styles.rowTitle}>
                    {ext.employeeName}
                  </Text>

                  <View style={styles.dateMetaRow}>
                    <CalendarDays size={12.5} color="#94A3B8" strokeWidth={1.8} />
                    <Text style={styles.dateMetaText}>{formatViDate(ext.previousEndDate)}</Text>
                    <ArrowRight size={11} color="#CBD5E1" strokeWidth={1.8} />
                    <Text style={styles.dateMetaText}>{formatViDate(ext.newEndDate)}</Text>
                  </View>

                  {ext.reason ? (
                    <Text numberOfLines={2} style={styles.muted}>
                      Lý do: {ext.reason}
                    </Text>
                  ) : null}

                  <Text numberOfLines={1} style={styles.statusLine}>
                    Tình trạng:{' '}
                    <Text style={styles.statusLineValue}>
                      Gia hạn {formatViDate(ext.extensionDate)}
                    </Text>
                  </Text>

                  {ext.extensionFileUrl ? (
                    <Pressable
                      onPress={() => openFilePreview({ url: ext.extensionFileUrl!, name: ext.extensionFileName })}
                      style={[styles.fileChip, { alignSelf: 'flex-start', marginTop: 4 }]}
                    >
                      <FileText size={11} color={colors.primary} />
                      <Text style={styles.fileChipText}>
                        {ext.extensionFileName || 'Phụ lục gia hạn'}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              </View>
            </Card>
          ))}
        </View>
      )}

      {/* Create / Edit Contract Full-Screen Page */}
      <FullScreenFormModal
        visible={Boolean(editing)}
        title={editing === 'new' ? 'Thêm hợp đồng mới' : 'Chỉnh sửa hợp đồng'}
        cancelLabel="Hủy"
        onSave={() => void onSaveContract()}
        saving={saving || Boolean(uploadingKind)}
        onClose={() => setEditing(null)}
      >
        <View>
          <HrFormSectionTitle title="Thông tin hợp đồng" />
          <HrFormSelectRow
            label="Nhân viên *"
            sheetTitle="Chọn nhân viên"
            value={cEmployeeId}
            placeholder="Chọn nhân viên"
            options={employees.map((emp) => ({
              value: emp._id,
              label: emp.displayName || emp.email || emp._id,
              subtitle: [emp.department, emp.email].filter(Boolean).join(' · ') || undefined,
            }))}
            onSelect={setCEmployeeId}
          />
          <HrFormSelectRow
            label="Loại hợp đồng *"
            sheetTitle="Chọn loại hợp đồng"
            value={cType}
            placeholder="Chọn loại hợp đồng"
            options={CONTRACT_TYPES.map((t) => ({ value: t, label: t }))}
            onSelect={setCType}
          />
          <HrFormCustomRow label="Ngày bắt đầu *">
            <Pressable
              accessibilityRole="button"
              onPress={() => openContractDatePicker('start')}
              style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 2 }}
            >
              <Text style={{ color: cStartDate ? '#111827' : '#9CA3AF', fontSize: 15, fontWeight: cStartDate ? '500' : '400' }}>
                {cStartDate ? formatViDate(cStartDate) : 'Chọn ngày'}
              </Text>
              <CalendarDays size={16} color="#9CA3AF" />
            </Pressable>
          </HrFormCustomRow>
          <HrFormCustomRow label="Ngày kết thúc *">
            <Pressable
              accessibilityRole="button"
              onPress={() => openContractDatePicker('end')}
              style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 2 }}
            >
              <Text style={{ color: cEndDate ? '#111827' : '#9CA3AF', fontSize: 15, fontWeight: cEndDate ? '500' : '400' }}>
                {cEndDate ? formatViDate(cEndDate) : 'Chọn ngày'}
              </Text>
              <CalendarDays size={16} color="#9CA3AF" />
            </Pressable>
          </HrFormCustomRow>
          <HrFormSelectRow
            label="Trạng thái"
            sheetTitle="Chọn trạng thái hợp đồng"
            value={cStatus}
            options={STATUS_OPTIONS.map((st) => ({ value: st.value, label: st.label }))}
            onSelect={(val) => setCStatus(val as typeof cStatus)}
          />
          <HrFormCustomRow label="Tệp hợp đồng (PDF / DOC / DOCX)">
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 }}>
              <Pressable
                disabled={Boolean(uploadingKind)}
                onPress={() => {
                  if (cFileUrl) {
                    openFilePreview({ url: cFileUrl, name: cFileName || 'Tệp hợp đồng', mimeType: cFileMime });
                  } else {
                    void pickAndUpload('contract');
                  }
                }}
                style={[[styles.uploadBtn, { flex: 1 }], fileUploadStyles.button]}
              >
                {cFileUrl ? <FileText size={13} color={FILE_UPLOAD_COLOR} /> : <Upload size={13} color={FILE_UPLOAD_COLOR} />}
                <Text numberOfLines={1} style={[styles.uploadBtnText, fileUploadStyles.text, { flexShrink: 1 }]}>
                  {uploadingKind === 'contract'
                    ? 'Đang tải tệp...'
                    : cFileName || (cFileUrl ? 'Xem tệp hợp đồng' : 'Tải tệp hợp đồng lên')}
                </Text>
              </Pressable>
              {(cFileUrl || cFileName) && uploadingKind !== 'contract' ? (
                <>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Thay tệp hợp đồng"
                    hitSlop={8}
                    onPress={() => void pickAndUpload('contract')}
                    style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: '#EFF6FF', alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Upload size={14} color={FILE_UPLOAD_COLOR} />
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Xóa tệp hợp đồng"
                    hitSlop={8}
                    onPress={() => {
                      setCFileUrl('');
                      setCFileName('');
                      setCFileMime('');
                      setCFileSize(0);
                      setCFileToken('');
                    }}
                    style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: '#FEF2F2', alignItems: 'center', justifyContent: 'center' }}
                  >
                    <X size={16} color="#DC2626" />
                  </Pressable>
                </>
              ) : null}
            </View>
          </HrFormCustomRow>
          <HrFormCustomRow label="Ảnh bản cứng đã ký (JPG / PNG)">
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 }}>
              <Pressable
                disabled={Boolean(uploadingKind)}
                onPress={() => {
                  if (cSignedUrl) {
                    openFilePreview({ url: cSignedUrl, name: cSignedName || 'Ảnh bản cứng đã ký', mimeType: cSignedMime, type: 'image' });
                  } else {
                    void pickAndUpload('signed');
                  }
                }}
                style={[[styles.uploadBtn, { flex: 1 }], fileUploadStyles.button]}
              >
                {cSignedUrl ? <FileText size={13} color={FILE_UPLOAD_COLOR} /> : <Upload size={13} color={FILE_UPLOAD_COLOR} />}
                <Text numberOfLines={1} style={[styles.uploadBtnText, fileUploadStyles.text, { flexShrink: 1 }]}>
                  {uploadingKind === 'signed'
                    ? 'Đang tải ảnh...'
                    : cSignedName || (cSignedUrl ? 'Xem ảnh bản cứng đã ký' : 'Tải ảnh đã ký lên')}
                </Text>
              </Pressable>
              {(cSignedUrl || cSignedName) && uploadingKind !== 'signed' ? (
                <>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Thay ảnh bản cứng đã ký"
                    hitSlop={8}
                    onPress={() => void pickAndUpload('signed')}
                    style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: '#EFF6FF', alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Upload size={14} color={FILE_UPLOAD_COLOR} />
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Xóa ảnh bản cứng đã ký"
                    hitSlop={8}
                    onPress={() => {
                      setCSignedUrl('');
                      setCSignedName('');
                      setCSignedMime('');
                      setCSignedSize(0);
                      setCSignedToken('');
                    }}
                    style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: '#FEF2F2', alignItems: 'center', justifyContent: 'center' }}
                  >
                    <X size={16} color="#DC2626" />
                  </Pressable>
                </>
              ) : null}
            </View>
          </HrFormCustomRow>
          <HrFormInputRow
            label="Ghi chú"
            value={cNote}
            onChangeText={setCNote}
            multiline
            placeholder="Ghi chú thêm về hợp đồng..."
            last
          />
        </View>
      </FullScreenFormModal>

      {Platform.OS !== 'android' && activeContractDatePicker ? (
        <Modal
          visible
          transparent
          animationType="fade"
          onRequestClose={() => setActiveContractDatePicker(null)}
        >
          <Pressable style={styles.backdrop} onPress={() => setActiveContractDatePicker(null)}>
            <Pressable style={styles.sheet} onPress={() => {}}>
              <Text style={styles.sheetTitle}>
                {activeContractDatePicker.target === 'start'
                  ? 'Chọn ngày bắt đầu'
                  : 'Chọn ngày kết thúc'}
              </Text>
              <DateTimePicker
                value={activeContractDatePicker.value}
                mode="date"
                display="spinner"
                locale="vi-VN"
                onChange={(_event, selectedDate) => {
                  if (selectedDate) {
                    setActiveContractDatePicker((current) =>
                      current ? { ...current, value: selectedDate } : current,
                    );
                  }
                }}
              />
              <View style={styles.datePickerActions}>
                <Pressable
                  onPress={() => setActiveContractDatePicker(null)}
                  style={styles.outlineBtn}
                >
                  <Text style={styles.outlineBtnText}>Hủy</Text>
                </Pressable>
                <Pressable onPress={savePickedContractDate} style={styles.primaryBtn}>
                  <Text style={styles.primaryBtnText}>Xác nhận</Text>
                </Pressable>
              </View>
            </Pressable>
          </Pressable>
        </Modal>
      ) : null}

      {/* Extend Contract Full-Screen Page */}
      <FullScreenFormModal
        visible={extOpen}
        title="Gia hạn hợp đồng"
        cancelLabel="Hủy"
        onSave={() => void onSaveExtension()}
        saving={saving || Boolean(uploadingKind)}
        onClose={() => setExtOpen(false)}
      >
        <View>
          <HrFormSectionTitle title="Thông tin gia hạn" />
          <HrFormSelectRow
            label="Chọn hợp đồng *"
            sheetTitle="Chọn hợp đồng cần gia hạn"
            value={extContractId}
            placeholder="Chọn hợp đồng"
            options={activeContracts.map((c) => ({
              value: c._id,
              label: c.employeeName || c._id,
              subtitle: `Hạn hiện tại: ${formatViDate(c.endDate)}`,
            }))}
            onSelect={(id) => {
              setExtContractId(id);
              const found = activeContracts.find((c) => c._id === id);
              if (!extNewEndDate && found?.endDate) setExtNewEndDate(found.endDate.slice(0, 10));
            }}
          />
          <HrFormCustomRow label="Ngày gia hạn">
            <Pressable
              accessibilityRole="button"
              onPress={() => openExtensionDatePicker('extensionDate')}
              style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 2 }}
            >
              <Text style={{ color: '#111827', fontSize: 15, fontWeight: '500' }}>{formatViDate(extDate)}</Text>
              <CalendarDays size={16} color="#9CA3AF" />
            </Pressable>
          </HrFormCustomRow>
          <HrFormCustomRow label="Hạn mới *">
            <Pressable
              accessibilityRole="button"
              onPress={() => openExtensionDatePicker('newEndDate')}
              style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 2 }}
            >
              <Text style={{ color: extNewEndDate ? '#111827' : '#9CA3AF', fontSize: 15, fontWeight: extNewEndDate ? '500' : '400' }}>
                {extNewEndDate ? formatViDate(extNewEndDate) : 'Chọn ngày'}
              </Text>
              <CalendarDays size={16} color="#9CA3AF" />
            </Pressable>
          </HrFormCustomRow>
          <HrFormInputRow
            label="Lý do gia hạn"
            value={extReason}
            onChangeText={setExtReason}
            multiline
            placeholder="Ghi chú lý do gia hạn..."
          />
          <HrFormCustomRow label="Phụ lục gia hạn (PDF / DOC)" last>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 }}>
              <Pressable
                disabled={Boolean(uploadingKind)}
                onPress={() => {
                  if (extFileUrl) {
                    openFilePreview({ url: extFileUrl, name: extFileName || 'File phụ lục gia hạn', mimeType: extFileMime });
                  } else {
                    void pickAndUpload('extension');
                  }
                }}
                style={[[styles.uploadBtn, { flex: 1 }], fileUploadStyles.button]}
              >
                {extFileUrl ? <FileText size={13} color={FILE_UPLOAD_COLOR} /> : <Upload size={13} color={FILE_UPLOAD_COLOR} />}
                <Text numberOfLines={1} style={[styles.uploadBtnText, fileUploadStyles.text, { flexShrink: 1 }]}>
                  {uploadingKind === 'extension'
                    ? 'Đang tải...'
                    : extFileName || 'Tải file phụ lục gia hạn'}
                </Text>
              </Pressable>
              {(extFileUrl || extFileName) && uploadingKind !== 'extension' ? (
                <>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Thay file phụ lục gia hạn"
                    hitSlop={8}
                    onPress={() => void pickAndUpload('extension')}
                    style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: '#EFF6FF', alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Upload size={14} color={FILE_UPLOAD_COLOR} />
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Xóa file phụ lục gia hạn"
                    hitSlop={8}
                    onPress={() => {
                      setExtFileUrl('');
                      setExtFileName('');
                      setExtFileMime('');
                      setExtFileSize(0);
                      setExtFileToken('');
                    }}
                    style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: '#FEF2F2', alignItems: 'center', justifyContent: 'center' }}
                  >
                    <X size={16} color="#DC2626" />
                  </Pressable>
                </>
              ) : null}
            </View>
          </HrFormCustomRow>
        </View>
      </FullScreenFormModal>

      {Platform.OS !== 'android' && activeExtensionDatePicker ? (
        <Modal
          visible
          transparent
          animationType="fade"
          onRequestClose={() => setActiveExtensionDatePicker(null)}
        >
          <Pressable style={styles.backdrop} onPress={() => setActiveExtensionDatePicker(null)}>
            <Pressable style={styles.sheet} onPress={() => {}}>
              <Text style={styles.sheetTitle}>
                {activeExtensionDatePicker.target === 'extensionDate'
                  ? 'Chọn ngày gia hạn'
                  : 'Chọn hạn mới'}
              </Text>
              <DateTimePicker
                value={activeExtensionDatePicker.value}
                mode="date"
                display="spinner"
                locale="vi-VN"
                onChange={(_event, selectedDate) => {
                  if (selectedDate) {
                    setActiveExtensionDatePicker((current) =>
                      current ? { ...current, value: selectedDate } : current,
                    );
                  }
                }}
              />
              <View style={styles.datePickerActions}>
                <Pressable
                  onPress={() => setActiveExtensionDatePicker(null)}
                  style={styles.outlineBtn}
                >
                  <Text style={styles.outlineBtnText}>Hủy</Text>
                </Pressable>
                <Pressable onPress={savePickedExtensionDate} style={styles.primaryBtn}>
                  <Text style={styles.primaryBtnText}>Xác nhận</Text>
                </Pressable>
              </View>
            </Pressable>
          </Pressable>
        </Modal>
      ) : null}

      {/* Settings Full-Screen Page */}
      <FullScreenFormModal
        visible={settingsOpen}
        title="Cài đặt cảnh báo hết hạn"
        cancelLabel="Hủy"
        onSave={() => void onSaveSettings()}
        saving={savingSettings}
        onClose={() => setSettingsOpen(false)}
      >
        <View>
          <HrFormSectionTitle title="Cấu hình cảnh báo" />
          <HrFormInputRow
            label="Báo trước số ngày (1–365)"
            value={settingDaysStr}
            onChangeText={setSettingDaysStr}
            keyboardType="numeric"
            placeholder="30"
            last
          />
        </View>
      </FullScreenFormModal>

      {/* Contract Detail Full-Screen Page */}
      <FullScreenFormModal
        visible={Boolean(detailContract)}
        title="Chi tiết hợp đồng"
        onClose={() => setDetailContract(null)}
        menuItems={
          detailContract && canManage
            ? [
                {
                  key: 'edit',
                  label: 'Chỉnh sửa hợp đồng',
                  icon: <HrEditIcon size={20} />,
                  onPress: () => {
                    const target = detailContract;
                    setDetailContract(null);
                    openContractModal(target);
                  },
                },
                {
                  key: 'extend',
                  label: 'Gia hạn hợp đồng',
                  icon: <HrRenewIcon size={20} />,
                  onPress: () => {
                    const target = detailContract;
                    setDetailContract(null);
                    openExtendModal(target);
                  },
                },
              ]
            : undefined
        }
      >
        {detailContract ? (
          <View style={{ gap: 8, paddingBottom: 12 }}>
            <Text style={styles.rowTitle}>
              {detailContract.employeeName || detailContract.employeeEmail || 'Nhân sự'}
            </Text>
            <Text style={styles.subMeta}>
              Loại hợp đồng: {detailContract.contractType || 'Hợp đồng lao động'}
            </Text>
            <Text style={styles.subMeta}>
              Trạng thái: {statusLabel(detailContract.status)}
            </Text>
            <Text style={styles.subMeta}>
              Thời hạn: {formatViDate(detailContract.startDate)} →{' '}
              {formatViDate(detailContract.endDate)}
            </Text>
            {detailContract.note ? (
              <>
                <Text style={styles.label}>Ghi chú</Text>
                <Text style={styles.muted}>{detailContract.note}</Text>
              </>
            ) : null}
            {(detailContract.contractFileUrl ||
              detailContract.signedImageUrl ||
              detailContract.electronicSignatureUrl) ? (
              <>
                <Text style={styles.label}>Tệp đính kèm</Text>
                <View style={styles.wrapRow}>
                  {detailContract.contractFileUrl ? (
                    <Pressable
                      onPress={() => openFilePreview({ url: detailContract.contractFileUrl!, name: detailContract.contractFileName, mimeType: detailContract.contractFileMimeType })}
                      style={styles.fileChip}
                    >
                      <FileText size={12} color={colors.primary} />
                      <Text style={styles.fileChipText}>
                        {detailContract.contractFileName || 'File hợp đồng'}
                      </Text>
                    </Pressable>
                  ) : null}
                  {detailContract.signedImageUrl ? (
                    <Pressable
                      onPress={() => openFilePreview({ url: detailContract.signedImageUrl!, name: detailContract.signedImageName, type: 'image' })}
                      style={styles.fileChip}
                    >
                      <ExternalLink size={12} color="#16885A" />
                      <Text style={styles.fileChipText}>
                        Ảnh đã ký
                      </Text>
                    </Pressable>
                  ) : null}
                  {detailContract.electronicSignatureUrl ? (
                    <Pressable
                      onPress={() =>
                        openFilePreview({ url: detailContract.electronicSignatureUrl!, type: 'image' })
                      }
                      style={styles.fileChip}
                    >
                      <ExternalLink size={12} color="#7C3AED" />
                      <Text style={styles.fileChipText}>
                        Chữ ký điện tử
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              </>
            ) : null}
          </View>
        ) : null}
      </FullScreenFormModal>

      {/* Extension Detail Full-Screen Page */}
      <FullScreenFormModal
        visible={Boolean(detailExtension)}
        title="Chi tiết gia hạn hợp đồng"
        onClose={() => setDetailExtension(null)}
      >
        {detailExtension ? (
          <View style={{ gap: 8, paddingBottom: 12 }}>
            <Text style={styles.rowTitle}>{detailExtension.employeeName}</Text>
            <Text style={styles.subMeta}>
              Ngày gia hạn: {formatViDate(detailExtension.extensionDate)}
            </Text>
            <Text style={styles.subMeta}>
              Hạn cũ: {formatViDate(detailExtension.previousEndDate)} → Hạn mới:{' '}
              {formatViDate(detailExtension.newEndDate)}
            </Text>
            {detailExtension.reason ? (
              <Text style={styles.muted}>Lý do: {detailExtension.reason}</Text>
            ) : null}
            {detailExtension.extensionFileUrl ? (
              <Pressable
                onPress={() => openFilePreview({ url: detailExtension.extensionFileUrl!, name: detailExtension.extensionFileName })}
                style={[styles.fileChip, { alignSelf: 'flex-start' }]}
              >
                <FileText size={12} color={colors.primary} />
                <Text style={styles.fileChipText}>
                  {detailExtension.extensionFileName || 'Phụ lục gia hạn'}
                </Text>
              </Pressable>
            ) : null}
            {detailExtension.signedImageUrl ? (
              <Pressable
                onPress={() => openFilePreview({ url: detailExtension.signedImageUrl!, name: detailExtension.signedImageName, type: 'image' })}
                style={[styles.fileChip, { alignSelf: 'flex-start' }]}
              >
                <ExternalLink size={12} color="#16885A" />
                <Text style={styles.fileChipText}>
                  Ảnh gia hạn đã ký
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </FullScreenFormModal>

      {/* Status Filter Bottom Sheet matching OrgChartPanel */}
      <Modal
        visible={statusFilterOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setStatusFilterOpen(false)}
      >
        <Pressable
          style={styles.filterSheetBackdrop}
          onPress={() => setStatusFilterOpen(false)}
        >
          <Pressable
            style={[styles.filterSheet, { paddingBottom: Math.max(insets.bottom, 16) + 10 }]}
            onPress={() => {}}
          >
            <View style={styles.filterSheetHandle} />
            <ScrollView style={{ maxHeight: 340 }} showsVerticalScrollIndicator={false}>
              {[
                { key: 'all' as const, label: 'Tất cả tình trạng', visible: true },
                {
                  key: 'active' as const,
                  label: 'Còn hiệu lực',
                  visible: statusCounts.active > 0 || statusFilter === 'active',
                },
                {
                  key: 'expired' as const,
                  label: 'Hết hạn',
                  visible: statusCounts.expired > 0 || statusFilter === 'expired',
                },
                {
                  key: 'draft' as const,
                  label: 'Bản nháp',
                  visible: statusCounts.draft > 0 || statusFilter === 'draft',
                },
                {
                  key: 'terminated' as const,
                  label: 'Đã chấm dứt',
                  visible: statusCounts.terminated > 0 || statusFilter === 'terminated',
                },
                {
                  key: 'without_contract' as const,
                  label: 'Chưa có hợp đồng',
                  visible: withoutContract.length > 0 || statusFilter === 'without_contract',
                },
              ]
                .filter((item) => item.visible)
                .map((item) => {
                  const selected = statusFilter === item.key;
                  return (
                    <Pressable
                      key={item.key}
                      onPress={() => {
                        setStatusFilter(item.key);
                        setStatusFilterOpen(false);
                      }}
                      style={[styles.filterSheetRow, selected && styles.filterSheetRowActive]}
                    >
                      <Text
                        style={[
                          styles.filterSheetRowText,
                          selected && styles.filterSheetRowTextActive,
                        ]}
                      >
                        {item.label}
                      </Text>
                      {selected ? <Check size={17} color={colors.primary} /> : null}
                    </Pressable>
                  );
                })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </ScrollView>
    {canManage ? (
      <HrFab
        label={subTab === 'extensions' ? 'Thêm gia hạn' : 'Thêm hợp đồng'}
        onPress={() => (subTab === 'extensions' ? openExtendModal() : openContractModal())}
      />
    ) : null}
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
  content: { paddingHorizontal: 14, paddingTop: 6, paddingBottom: 28, backgroundColor: colors.white },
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
    paddingHorizontal: 13,
    height: 40,
  },
  searchField: { flex: 1, fontSize: 13.5, color: '#111827', paddingVertical: 0 },
  iconActionBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#DBEAFE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
    paddingTop: 2,
    paddingBottom: 10,
    gap: 10,
  },
  filterTriggerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flex: 1,
  },
  filterTriggerText: {
    color: colors.ink,
    fontSize: 15,
    fontWeight: '400',
    flexShrink: 1,
  },
  filterSheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.35)',
    justifyContent: 'flex-end',
  },
  filterSheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 10,
  },
  filterSheetHandle: {
    width: 38,
    height: 4,
    borderRadius: 99,
    backgroundColor: '#D6DFEC',
    alignSelf: 'center',
    marginBottom: 12,
  },
  filterSheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderRadius: 12,
    marginBottom: 4,
  },
  filterSheetRowActive: {
    backgroundColor: '#F0F6FF',
  },
  filterSheetRowText: {
    color: colors.ink,
    fontSize: 14.5,
    fontWeight: '400',
  },
  filterSheetRowTextActive: {
    color: colors.primary,
    fontWeight: '500',
  },
  primaryBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, backgroundColor: colors.primary, minHeight: 40, paddingHorizontal: 12, borderRadius: 10 },
  primaryBtnText: { color: colors.white, fontSize: 12.5, fontWeight: '600' },
  alertBanner: { ...HAIRLINE_CARD, backgroundColor: '#FFFBEB', borderColor: '#FDE68A', padding: 12, marginBottom: 10, gap: 4 },
  alertTitle: { color: '#92400E', fontSize: 12.5, fontWeight: '600', flex: 1 },
  alertItem: { color: '#92400E', fontSize: 11.5 },
  missingNoticeRow: {
    paddingVertical: 4,
    paddingHorizontal: 2,
    marginBottom: 8,
  },
  missingNoticeText: {
    color: '#64748B',
    fontSize: 12.5,
    fontWeight: '400',
  },
  missingNoticeCount: {
    color: colors.primary,
    fontWeight: '600',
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
    paddingHorizontal: 14,
    paddingVertical: 13,
    gap: 4,
  },
  itemRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 11 },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  avatarText: { fontSize: 12.5, fontWeight: '700' },
  itemBody: { flex: 1, minWidth: 0, gap: 3 },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  rowTitle: { color: '#0F172A', fontSize: 14.5, fontWeight: '600' },
  contractTypeText: { color: '#475569', fontSize: 12.5, fontWeight: '400' },
  dateMetaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 5, marginTop: 2 },
  dateMetaText: { color: '#64748B', fontSize: 12, fontWeight: '400' },
  statusLine: {
    color: '#64748B',
    fontSize: 12,
    fontWeight: '400',
    marginTop: 2,
  },
  statusLineValue: {
    color: '#334155',
    fontWeight: '500',
  },
  muted: { color: '#64748B', fontSize: 12, fontWeight: '400', lineHeight: 17, marginTop: 1 },
  subMeta: { color: '#64748B', fontSize: 12, fontWeight: '400' },
  fileChip: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#F5F9FF', borderColor: '#DCE7F7', borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, paddingHorizontal: 9, paddingVertical: 5 },
  fileChipText: { color: '#000000', fontSize: 11, fontWeight: '500', maxWidth: 150 },
  actionRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  smallEditBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#EAF2FF', paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8 },
  smallEditBtnText: { color: colors.primary, fontSize: 12, fontWeight: '600' },
  smallExtendBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#E9F8F1', paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8 },
  smallExtendBtnText: { color: '#16885A', fontSize: 12, fontWeight: '600' },

  backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.35)', justifyContent: 'center', padding: 16 },
  sheet: { backgroundColor: colors.white, borderRadius: 20, overflow: 'hidden', padding: 18, gap: 8, maxHeight: '90%' },
  sheetTitle: { color: '#111827', fontSize: 16, fontWeight: '600' },
  closeText: { color: colors.primary, fontSize: 13, fontWeight: '600' },
  label: { color: '#374151', fontSize: 12.5, fontWeight: '500', marginTop: 4 },
  field: { backgroundColor: '#F6F8FC', borderColor: '#DCE5F2', borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 13.5, color: '#111827' },
  datePickerField: { backgroundColor: '#F6F8FC', borderColor: '#DCE5F2', borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  datePickerText: { color: '#111827', fontSize: 13.5 },
  datePickerActions: { flexDirection: 'row', justifyContent: 'flex-end', alignSelf: 'stretch', gap: 8, marginTop: 8 },
  outlineBtn: { ...HAIRLINE_CARD, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 11, paddingVertical: 8 },
  outlineBtnText: { color: colors.primary, fontSize: 12, fontWeight: '600' },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { backgroundColor: colors.white, borderColor: '#E5EAF2', borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 99 },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { color: '#6B7280', fontSize: 11.5, fontWeight: '500' },
  chipTextActive: { color: colors.white, fontWeight: '600' },
  uploadBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#F5F9FF', borderColor: '#9BC5FF', borderWidth: 1, borderStyle: 'dashed', borderRadius: 10, paddingVertical: 11, paddingHorizontal: 12 },
  uploadBtnText: { color: colors.primary, fontSize: 12.5, fontWeight: '600' },
  submitBtn: { backgroundColor: colors.primary, minHeight: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  submitBtnText: { color: colors.white, fontSize: 13.5, fontWeight: '600' },
  disabled: { opacity: 0.45 },
});

