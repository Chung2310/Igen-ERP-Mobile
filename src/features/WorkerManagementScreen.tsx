import { FILE_UPLOAD_COLOR, fileUploadStyles } from '@/theme/fileUpload';
import { withAppLockSuspended } from '@/core/auth/appLockSuspension';
import { BrandLoader, CenteredPageLoader } from '@/components/BrandLoader';
import { AnimatedFilterContent, CenteringChipBar } from '@/components/CenteringChipBar';
import { IgenWorkerEmptyState } from '@/components/EmptyStateIllustration';
import {
  ModuleSectionSwitcher,
  useModuleSectionTransition,
  type ModuleSectionItem,
} from '@/components/ModuleSectionSwitcher';
import { BranchAppIcon } from '@/components/OverviewTabIcons';
import { PASTEL_BACKDROP_TOP_COLOR } from '@/components/PastelBackdrop';
import { PopupError } from '@/components/PopupError';
import { FullScreenFormModal } from '@/components/FullScreenFormModal';
import { showHrConfirm } from '@/features/hr/components/HrConfirmModal';
import { HrFab } from '@/features/hr/components/HrFab';
import {
  HrFormCustomRow,
  HrFormDateRow,
  HrFormInputRow,
  HrFormSectionTitle,
  HrFormSelectRow,
  HrFormSwitchRow,
} from '@/features/hr/components/HrFormFields';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { FeatureScreenProps } from '@/features/modules/featureScreenRegistry';
import { Stack } from 'expo-router';
import { ActivityIndicator, Alert, Animated, BackHandler, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import * as DocumentPicker from '@/core/files/documentPicker';
import * as Location from 'expo-location';
import QRCode from 'react-native-qrcode-svg';
import { Check, CheckSquare, ChevronDown, Clock, Download, FileText, FileUp, History, MapPin, Pencil, QrCode, RefreshCw, Search, Trash2, UserPlus, Users, X } from 'lucide-react-native';
import { useAuth } from '@/core/auth/AuthProvider';
import { hasPlanFeature } from '@/core/auth/planAccess';
import { getErpWebUrl } from '@/core/network/erpWebLinks';
import { colors } from '@/theme/colors';
import { createLaborReferral, listLaborCommissionPolicies, listLaborPartners, listLaborReferralsForWorker, updateLaborReferralStatus, type LaborCommissionPolicy, type LaborPartner, type LaborReferral } from '@/features/laborPartnersApi';
import { fetchCompanyBranches, type ErpBranch } from '@/features/overview/overviewApi';
import { saveExport } from '@/features/quotation/fileExport';
import {
  addWorkersToProject, adjustWorkerAttendance, bulkImportWorkers, bulkRemoveWorkers, closeWorkerQrSession, createWorkerNotification, createWorkerQrSession,
  getLaborContractAlerts, getLaborContractHistory, getWorkerQrStatus, getWorkerQrToken, listLaborContracts, listWorkerAttendance, listWorkerCompanies, listWorkerNotifications,
  listWorkerProjects, listWorkers, markWorkerAttendance, removeLaborContract, removeWorker, removeWorkerFromProject, removeWorkerProject, renewLaborContract,
  saveLaborContract, saveWorker, saveWorkerProject,
  type LaborContract, type LaborContractInput, type LaborContractStatus, type Worker, type WorkerAttendance, type WorkerInput,
  type WorkerLaborType, type WorkerNotification, type WorkerProject, type WorkerProjectInput, type WorkerScope,
} from '@/features/workerManagementApi';

type Tab = 'projects' | 'workers' | 'contracts' | 'notifications';

const WORKER_TAB_PALETTES: Record<Tab, { from: string; to: string; accent: string }> = {
  projects: { from: '#3E7EFF', to: '#1E54E8', accent: '#2860EE' },
  workers: { from: '#86DA1C', to: '#4BB60B', accent: '#5DC210' },
  contracts: { from: '#8E63FA', to: '#5E38E8', accent: '#6C42EE' },
  notifications: { from: '#FF9E2C', to: '#EB6209', accent: '#F27814' },
};

function WorkerTabIcon({ id, size = 24 }: { id: Tab; size?: number }) {
  const palette = WORKER_TAB_PALETTES[id];
  const gradId = `worker_tab_bg_${id}`;
  return (
    <Svg width={size} height={size} viewBox="0 0 56 56" fill="none">
      <Defs>
        <LinearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0%" stopColor={palette.from} />
          <Stop offset="100%" stopColor={palette.to} />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="56" height="56" rx="15.5" fill={`url(#${gradId})`} />
      {id === 'projects' ? (
        <>
          <Path
            d="M22 18.8V16.8C22 15.1 23.4 13.8 25 13.8H31C32.6 13.8 34 15.1 34 16.8V18.8"
            stroke="#FFFFFF"
            strokeOpacity={0.82}
            strokeWidth="3"
            strokeLinecap="round"
            fill="none"
          />
          <Rect x="13" y="18.8" width="30" height="22.4" rx="5.5" fill="#FFFFFF" />
          <Path d="M13 27.6H43" stroke={palette.accent} strokeOpacity={0.3} strokeWidth="2.2" />
          <Rect x="24.2" y="25.2" width="7.6" height="5.2" rx="2.2" fill={palette.accent} />
        </>
      ) : id === 'workers' ? (
        <>
          <Path
            d="M16.5 28.5V26.2C16.5 20.1 21.4 15.2 27.5 15.2H28.5C34.6 15.2 39.5 20.1 39.5 26.2V28.5H16.5Z"
            fill="#FFFFFF"
          />
          <Rect x="26.1" y="13.5" width="3.8" height="10.5" rx="1.9" fill="#FFFFFF" />
          <Rect x="13.2" y="27.2" width="29.6" height="4.1" rx="2.05" fill="#FFFFFF" />
          <Path
            d="M18.2 34.8C20.5 38.4 24 40.3 28 40.3C32 40.3 35.5 38.4 37.8 34.8"
            stroke="#FFFFFF"
            strokeOpacity={0.88}
            strokeWidth="3.6"
            strokeLinecap="round"
            fill="none"
          />
        </>
      ) : id === 'contracts' ? (
        <>
          <Path
            d="M16 17.2C16 14.6 18.1 12.5 20.7 12.5H31.2L39.5 20.8V38.8C39.5 41.4 37.4 43.5 34.8 43.5H20.7C18.1 43.5 16 41.4 16 38.8V17.2Z"
            fill="#FFFFFF"
          />
          <Path
            d="M31.2 12.5V18.3C31.2 19.7 32.3 20.8 33.7 20.8H39.5L31.2 12.5Z"
            fill={palette.accent}
            fillOpacity={0.35}
          />
          <Rect x="20.8" y="24" width="13.4" height="2.7" rx="1.35" fill={palette.accent} />
          <Rect x="20.8" y="29.5" width="9.5" height="2.7" rx="1.35" fill={palette.accent} fillOpacity={0.72} />
          <Rect x="20.8" y="35" width="6.5" height="2.7" rx="1.35" fill={palette.accent} fillOpacity={0.5} />
        </>
      ) : (
        <>
          <Path
            d="M28 13.5C22.8 13.5 19 17.4 19 22.5V28.4L16.3 32.4C15.7 33.3 16.3 34.5 17.4 34.5H38.6C39.7 34.5 40.3 33.3 39.7 32.4L37 28.4V22.5C37 17.4 33.2 13.5 28 13.5Z"
            fill="#FFFFFF"
          />
          <Path
            d="M24.2 37.5C24.8 39.6 26.3 41 28 41C29.7 41 31.2 39.6 31.8 37.5H24.2Z"
            fill="#FFFFFF"
            fillOpacity={0.86}
          />
          <Circle cx="35.8" cy="18.2" r="3.4" fill={palette.accent} />
          <Circle cx="35.8" cy="18.2" r="2.2" fill="#FFFFFF" />
        </>
      )}
    </Svg>
  );
}

function CsvFileIcon({ size = 17, color = colors.ink }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M14 2.5H6.8A1.8 1.8 0 0 0 5 4.3v15.4a1.8 1.8 0 0 0 1.8 1.8h10.4a1.8 1.8 0 0 0 1.8-1.8V7.5L14 2.5Z"
        stroke={color}
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M14 2.5v5h5"
        stroke={color}
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Rect
        x="8"
        y="11"
        width="8"
        height="6.8"
        rx="1"
        stroke={color}
        strokeWidth={1.35}
      />
      <Path
        d="M8 14.4h8M12 11v6.8"
        stroke={color}
        strokeWidth={1.35}
        strokeLinecap="round"
      />
    </Svg>
  );
}

function FilterSlidersIcon({ size = 17, color = colors.ink }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M4.5 4.5H19.5A1 1 0 0 1 20.28 6.12L14.35 13.54A1.5 1.5 0 0 0 14 14.48V18.4A1 1 0 0 1 13.45 19.3L11.15 20.45A0.8 0.8 0 0 1 10 19.73V14.48A1.5 1.5 0 0 0 9.65 13.54L3.72 6.12A1 1 0 0 1 4.5 4.5Z"
        stroke={color}
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

const workerSections: ReadonlyArray<ModuleSectionItem<Tab>> = [
  {
    key: 'projects',
    label: 'Dự án',
    subtitle: 'Dự án, phân công & điểm danh QR',
    renderIcon: (size) => <WorkerTabIcon id="projects" size={size} />,
  },
  {
    key: 'workers',
    label: 'Lao động',
    subtitle: 'Hồ sơ, phân loại & nhập xuất CSV',
    renderIcon: (size) => <WorkerTabIcon id="workers" size={size} />,
  },
  {
    key: 'contracts',
    label: 'Hợp đồng',
    subtitle: 'Hợp đồng, gia hạn & cảnh báo',
    renderIcon: (size) => <WorkerTabIcon id="contracts" size={size} />,
  },
  {
    key: 'notifications',
    label: 'Thông báo',
    subtitle: 'Thông báo gửi tới lao động',
    renderIcon: (size) => <WorkerTabIcon id="notifications" size={size} />,
  },
];
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
function shiftDateKey(value: string, days: number) {
  const date = new Date(`${value.slice(0, 10)}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return today();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
function addCalendarYear(value: string) {
  const [year, month, day] = value.slice(0, 10).split('-').map(Number);
  if (![year, month, day].every(Number.isFinite)) return today();
  const targetYear = year + 1;
  const lastDay = new Date(Date.UTC(targetYear, month, 0)).getUTCDate();
  return `${targetYear}-${String(month).padStart(2, '0')}-${String(Math.min(day, lastDay)).padStart(2, '0')}`;
}
const workerStatusLabel = (value: string) => ({ active: 'Đang tuyển', inactive: 'Ngừng xử lý', placed: 'Đã trúng tuyển' } as Record<string, string>)[value] || value;
const workerStatusColor = (value: string) => ({ active: '#2463EB', placed: '#059669', inactive: '#64748B' } as Record<string, string>)[value] || '#64748B';
const laborTypeLabel = (value?: string) => ({ official: 'Chính thức', seasonal: 'Thời vụ', foreign: 'Người nước ngoài' } as Record<string, string>)[value || ''] || 'Chưa phân loại';
const contractStatusLabel = (value: LaborContractStatus) => ({ draft: 'Nháp', active: 'Đang hiệu lực', renewed: 'Đã gia hạn', expired: 'Hết hạn', terminated: 'Đã chấm dứt' } as const)[value];
const contractStatusColor = (value: LaborContractStatus) => ({ draft: '#64748B', active: '#334155', renewed: '#64748B', expired: '#D97706', terminated: '#DC2626' } as const)[value] || '#64748B';
const projectStatusColor = (value: string) => ({ planned: '#D97706', active: '#2463EB', completed: '#059669' } as Record<string, string>)[value] || '#64748B';
function getInitials(name?: string): string {
  const parts = String(name ?? '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
function formatViDate(val?: string): string {
  if (!val) return '—';
  const raw = val.slice(0, 10);
  const parts = raw.split('-');
  return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : raw;
}
function formatAttendanceTime(value?: string | null): string {
  const raw = value?.trim();
  if (!raw) return '—';
  if (/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(raw)) return raw;
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date);
}
function attendanceTimeToIso(value: string, workDate: string): string | null {
  const time = value.trim();
  if (!time) return null;
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time) || !/^\d{4}-\d{2}-\d{2}$/.test(workDate)) {
    throw new Error('Giờ chấm công phải có định dạng HH:mm.');
  }
  return new Date(`${workDate}T${time}:00+07:00`).toISOString();
}
function manualAttendanceState(logs: WorkerAttendance[], workerId: string, workDate: string): 'check-in' | 'check-out' | 'completed' {
  const log = logs.find((item) => item.workerId === workerId && item.date?.slice(0, 10) === workDate);
  if (log?.checkOut?.time) return 'completed';
  return log?.checkIn?.time ? 'check-out' : 'check-in';
}
function formatShortDateRange(start?: string, end?: string): string {
  const s = formatViDate(start);
  const e = formatViDate(end);
  if (!e || e === '—' || s === e) return s;
  const sp = s.split('/');
  const ep = e.split('/');
  if (sp.length === 3 && ep.length === 3 && sp[2] === ep[2]) {
    return `${sp[0]}/${sp[1]} – ${e}`;
  }
  return `${s} – ${e}`;
}
function formatNotificationDate(value?: string) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(date);
}
const blankWorker = (): WorkerInput => ({ fullName: '', phone: '', email: '', idCard: '', birthday: '', address: '', status: 'active', laborType: 'official', nationality: '', workPermitNumber: '', workPermitExpiry: '', registrationDate: today(), note: '' });
const blankProject = (): WorkerProjectInput => ({ code: '', name: '', quota: 0, workerIds: [], daysOfWeek: [1, 2, 3, 4, 5], startTime: '08:00', endTime: '17:00', location: '', geoLocation: null, startDate: today(), endDate: today(), status: 'planned', note: '' });
const blankContract = (): LaborContractInput => ({ workerId: '', code: '', clientName: '', startDate: today(), endDate: today(), status: 'draft', note: '' });
const normalize = (value: string) => value.trim().toLocaleLowerCase('vi').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');

function parseCsv(text: string) {
  const rows: string[][] = []; let row: string[] = []; let cell = ''; let quoted = false;
  text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (char === '"' && quoted && text[i + 1] === '"') { cell += '"'; i += 1; }
    else if (char === '"') quoted = !quoted;
    else if (char === ',' && !quoted) { row.push(cell); cell = ''; }
    else if ((char === '\n' || char === '\r') && !quoted) { if (char === '\r' && text[i + 1] === '\n') i += 1; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += char;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
function csv(rows: unknown[][]) { return '\uFEFF' + rows.map((row) => row.map((value) => `"${String(value ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n'); }

export function WorkerManagementScreen(_props: FeatureScreenProps) {
  const insets = useSafeAreaInsets();
  const { user, activeBranchId, setActiveBranchId } = useAuth();
  const canManage = Boolean(user?.role === 'admin' || user?.role === 'superadmin' || user?.permissions?.includes('*') || user?.permissions?.includes('people:manage'));
  const canRead = canManage || Boolean(user?.permissions?.includes('people:read'));
  const isSuperAdmin = user?.role === 'superadmin';
  const canSwitchBranch = user?.role === 'admin' || isSuperAdmin;
  const [companies, setCompanies] = useState<Array<{ code: string; name: string }>>([]);
  const [companyCode, setCompanyCode] = useState(user?.companyCode || '');
  const [companyPickerOpen, setCompanyPickerOpen] = useState(false);
  const [branches, setBranches] = useState<ErpBranch[]>([]);
  const [branchPickerOpen, setBranchPickerOpen] = useState(false);
  const [branchesLoading, setBranchesLoading] = useState(false);
  const branchId = activeBranchId || user?.branchId || undefined;
  const branchName = branchId
    ? branches.find((branch) => branch._id === branchId)?.name || (branchId === user?.branchId ? user?.branchName : undefined) || 'Chọn chi nhánh'
    : 'Chọn chi nhánh';
  const scope = useMemo<WorkerScope | undefined>(() => companyCode ? { companyCode, ...(activeBranchId || user?.branchId ? { branchId: activeBranchId || user?.branchId } : {}) } : undefined, [activeBranchId, companyCode, user?.branchId]);
  const [tab, setTab] = useState<Tab>('projects');
  const sectionTransition = useModuleSectionTransition(tab);
  const handleTabChange = useCallback((nextTab: Tab) => {
    setTab(nextTab);
  }, []);
  const [workers, setWorkers] = useState<Worker[]>([]); const [projects, setProjects] = useState<WorkerProject[]>([]);
  const [contracts, setContracts] = useState<LaborContract[]>([]); const [notifications, setNotifications] = useState<WorkerNotification[]>([]);
  const [loading, setLoading] = useState(true); const [refreshing, setRefreshing] = useState(false); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState(''); const [statusFilter, setStatusFilter] = useState('all'); const [laborTypeFilter, setLaborTypeFilter] = useState('all'); const [workerProjectFilter, setWorkerProjectFilter] = useState('all');
  const [registrationFrom, setRegistrationFrom] = useState(''); const [registrationTo, setRegistrationTo] = useState('');
  const [workerFiltersOpen, setWorkerFiltersOpen] = useState(false);
  const [workerToolsSheetOpen, setWorkerToolsSheetOpen] = useState(false);
  const [contractToolsSheetOpen, setContractToolsSheetOpen] = useState(false);
  const [workerSelectionMode, setWorkerSelectionMode] = useState(false);

  useEffect(() => {
    if (tab !== 'workers' && workerSelectionMode) {
      setWorkerSelectionMode(false);
      setSelectedWorkerIds([]);
    }
  }, [tab, workerSelectionMode]);

  useEffect(() => {
    if (!workerSelectionMode) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setWorkerSelectionMode(false);
      setSelectedWorkerIds([]);
      return true;
    });
    return () => sub.remove();
  }, [workerSelectionMode]);
  const [workerModal, setWorkerModal] = useState(false); const [editingWorker, setEditingWorker] = useState<Worker | null>(null); const [workerForm, setWorkerForm] = useState<WorkerInput>(blankWorker()); const [workerDetail, setWorkerDetail] = useState<Worker | null>(null);
  const [laborPartners, setLaborPartners] = useState<LaborPartner[]>([]); const [laborPartnerPolicies, setLaborPartnerPolicies] = useState<LaborCommissionPolicy[]>([]); const [laborPartnersLoading, setLaborPartnersLoading] = useState(false); const [laborPartnerLoadError, setLaborPartnerLoadError] = useState(''); const [workerPartnerId, setWorkerPartnerId] = useState(''); const [laborPartnerPickerOpen, setLaborPartnerPickerOpen] = useState(false); const [laborPartnerSearch, setLaborPartnerSearch] = useState(''); const [workerFormError, setWorkerFormError] = useState('');
  const [selectedWorkerIds, setSelectedWorkerIds] = useState<string[]>([]); const [importProjectId, setImportProjectId] = useState(''); const [importPreview, setImportPreview] = useState<Array<{ row: number; worker: { fullName: string; phone: string; partnerCode?: string; email?: string; idCard?: string; birthday?: string; address?: string; note?: string; registrationDate?: string; laborType?: WorkerLaborType; commissionScheme?: 'official_monthly' | 'seasonal_hourly'; nationality?: string; workPermitNumber?: string; workPermitExpiry?: string }; error?: string }> | null>(null);
  const [projectModal, setProjectModal] = useState(false); const [editingProject, setEditingProject] = useState<WorkerProject | null>(null); const [projectForm, setProjectForm] = useState<WorkerProjectInput>(blankProject()); const [projectDetail, setProjectDetail] = useState<WorkerProject | null>(null); const [projectWorkerPicker, setProjectWorkerPicker] = useState(false); const [projectWorkerSelection, setProjectWorkerSelection] = useState<string[]>([]);
  const [locatingProjectGps, setLocatingProjectGps] = useState(false);
  const [projectGpsStatus, setProjectGpsStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [projectSearch, setProjectSearch] = useState(''); const [projectStatusFilter, setProjectStatusFilter] = useState('all');
  const [attendanceProject, setAttendanceProject] = useState<WorkerProject | null>(null); const [attendance, setAttendance] = useState<WorkerAttendance[]>([]); const [attendanceFrom] = useState(today().slice(0, 7) + '-01'); const [attendanceTo] = useState(today()); const [attendanceEdit, setAttendanceEdit] = useState<WorkerAttendance | null>(null); const [attendanceCheckIn, setAttendanceCheckIn] = useState(''); const [attendanceCheckOut, setAttendanceCheckOut] = useState(''); const [attendanceNote, setAttendanceNote] = useState(''); const [qrSession, setQrSession] = useState<{ id: string; checkinUrl: string; expiresAt: number } | null>(null);
  const [contractSearch, setContractSearch] = useState(''); const [contractStatus, setContractStatus] = useState('all'); const [contractAlertOnly, setContractAlertOnly] = useState(false); const [contractClient, setContractClient] = useState('all'); const [contractClients, setContractClients] = useState<string[]>([]); const [contractAlerts, setContractAlerts] = useState<{ expiringCount: number; expiredCount: number } | null>(null);
  const [contractFiltersOpen, setContractFiltersOpen] = useState(false);
  const [contractModal, setContractModal] = useState<'create' | 'edit' | 'renew' | null>(null); const [editingContract, setEditingContract] = useState<LaborContract | null>(null); const [contractForm, setContractForm] = useState<LaborContractInput>(blankContract()); const [contractDetail, setContractDetail] = useState<LaborContract | null>(null); const [contractHistory, setContractHistory] = useState<LaborContract[] | null>(null);
  const [notificationTitle, setNotificationTitle] = useState(''); const [notificationContent, setNotificationContent] = useState(''); const [notificationModal, setNotificationModal] = useState(false); const [notificationError, setNotificationError] = useState('');
  const [projectWorkerSearch, setProjectWorkerSearch] = useState('');
  const [qrOnly, setQrOnly] = useState(false);

  useEffect(() => {
    if (!isSuperAdmin) { setCompanyCode(user?.companyCode || ''); return; }
    let alive = true;
    void listWorkerCompanies().then((items) => {
      if (!alive) return;
      const valid = items.filter((item): item is { code: string; name: string } => Boolean(item.code)).map((item) => ({ code: item.code!, name: item.name || item.code! }));
      setCompanies(valid); setCompanyCode((current) => current || user?.companyCode || valid[0]?.code || '');
    }).catch((cause) => { if (alive) setError(cause instanceof Error ? cause.message : 'Không tải được danh sách cơ sở.'); });
    return () => { alive = false; };
  }, [isSuperAdmin, user?.companyCode]);

  useEffect(() => {
    if (!canSwitchBranch || !companyCode) {
      setBranches([]);
      return;
    }
    const controller = new AbortController();
    setBranchesLoading(true);
    void fetchCompanyBranches(controller.signal, companyCode).then((list) => {
      if (controller.signal.aborted) return;
      setBranches(list);
      setActiveBranchId((current) => {
        if (current && list.some((branch) => branch._id === current)) return current;
        if (user?.branchId && list.some((branch) => branch._id === user.branchId)) return user.branchId;
        return list[0]?._id;
      });
    }).catch((cause) => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Không tải được danh sách chi nhánh.');
    }).finally(() => {
      if (!controller.signal.aborted) setBranchesLoading(false);
    });
    return () => controller.abort();
  }, [canSwitchBranch, companyCode, setActiveBranchId, user?.branchId]);

  const loadWorkers = useCallback(async () => { if (!scope) return; setWorkers(await listWorkers(scope)); }, [scope]);
  const loadProjects = useCallback(async () => { if (!scope) return; setProjects(await listWorkerProjects(scope, { page: 1, limit: 100 })); }, [scope]);
  const loadContracts = useCallback(async () => {
    if (!scope) return;
    const [list, alerts] = await Promise.all([listLaborContracts(scope, { page: 1, limit: 100, search: contractSearch || undefined, status: contractStatus === 'all' ? undefined : contractStatus, alert: contractAlertOnly ? 'any' : undefined }), getLaborContractAlerts(scope)]);
    const rows = list.data || [];
    const apiClients = (list.clients || []).map((c) => c.trim()).filter(Boolean);
    const derivedClients = rows.map((c) => c.clientName?.trim()).filter((v): v is string => Boolean(v));
    setContracts(rows);
    setContractClients((prev) => Array.from(new Set([...(apiClients.length ? apiClients : prev), ...derivedClients])).sort((a, b) => a.localeCompare(b, 'vi')));
    setContractAlerts(alerts ? { expiringCount: alerts.expiringCount, expiredCount: alerts.expiredCount } : null);
  }, [contractAlertOnly, contractSearch, contractStatus, scope]);
  const loadNotifications = useCallback(async () => setNotifications(await listWorkerNotifications(scope)), [scope]);
  const loadActive = useCallback(async (showSpinner = true) => {
    if (!canRead) { setLoading(false); setRefreshing(false); return; }
    if (!scope && tab !== 'notifications') { setError(isSuperAdmin ? 'Chọn cơ sở để tải dữ liệu lao động.' : 'Tài khoản chưa có mã công ty.'); setLoading(false); setRefreshing(false); return; }
    if (showSpinner) setLoading(true); setError('');
    try {
      if (tab === 'workers') await Promise.all([loadWorkers(), loadProjects()]);
      else if (tab === 'projects') await Promise.all([loadProjects(), loadWorkers()]);
      else if (tab === 'contracts') { await Promise.all([loadContracts(), loadWorkers()]); }
      else await loadNotifications();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Không tải được dữ liệu phân hệ Lao động.'); }
    finally { setLoading(false); setRefreshing(false); }
  }, [canRead, isSuperAdmin, loadContracts, loadNotifications, loadProjects, loadWorkers, scope, tab]);
  useEffect(() => { void loadActive(); }, [loadActive]);
  useEffect(() => {
    if (!qrSession) return;
    let active = true;
    const poll = async () => {
      try {
        const status = await getWorkerQrStatus(scope, qrSession.id);
        if (active && status?.closed) setQrSession(null);
      } catch { /* Poll errors should not interrupt the active QR session. */ }
    };
    void poll();
    const timer = setInterval(() => { void poll(); }, 4000);
    const expiry = setTimeout(() => { if (active) { setQrSession(null);  } }, Math.max(0, qrSession.expiresAt - Date.now()));
    return () => { active = false; clearInterval(timer); clearTimeout(expiry); };
  }, [qrSession, scope]);
  const refresh = () => { setRefreshing(true); void loadActive(false); };

  const activeLaborPartners = useMemo(() => laborPartners.filter((partner) => partner.status === 'active'), [laborPartners]);
  const availableProjectWorkers = useMemo(
    () => workers.filter((worker) => !projectDetail?.workerIds.includes(worker._id)),
    [projectDetail?.workerIds, workers],
  );
  const filteredProjectWorkers = useMemo(() => {
    const query = normalize(projectWorkerSearch);
    return availableProjectWorkers.filter((worker) => !query || normalize(`${worker.fullName} ${worker.phone || ''} ${worker.email || ''}`).includes(query));
  }, [availableProjectWorkers, projectWorkerSearch]);
  const selectedLaborPartner = activeLaborPartners.find((partner) => partner._id === workerPartnerId);
  useEffect(() => {
    if (!workerModal) return;
    if (!scope) { setLaborPartners([]); setLaborPartnerPolicies([]); setLaborPartnerLoadError('Chưa chọn phạm vi công ty/chi nhánh.'); return; }
    let alive = true;
    setLaborPartnersLoading(true);
    setLaborPartnerLoadError('');
    void Promise.all([listLaborPartners(scope), listLaborCommissionPolicies(scope)]).then(([partners, policies]) => {
      if (!alive) return;
      setLaborPartners(partners);
      setLaborPartnerPolicies(policies);
    }).catch((cause) => {
      if (alive) { setLaborPartners([]); setLaborPartnerPolicies([]); setLaborPartnerLoadError(cause instanceof Error ? cause.message : 'Không tải được danh sách đối tác lao động.'); }
    }).finally(() => { if (alive) setLaborPartnersLoading(false); });
    return () => { alive = false; };
  }, [scope, workerModal]);
  useEffect(() => {
    if (!workerModal) return;
    if (!editingWorker) { setWorkerPartnerId(''); return; }
    const partner = laborPartners.find((item) => item.code === editingWorker.partnerCode || item.name === editingWorker.partnerName);
    setWorkerPartnerId(partner?._id || '');
  }, [editingWorker, laborPartners, workerModal]);
  const visibleWorkers = useMemo(() => workers.filter((worker) => {
    const query = search.trim().toLocaleLowerCase('vi');
    const matchesSearch = !query || `${worker.fullName} ${worker.phone || ''} ${worker.email || ''} ${worker.idCard || ''}`.toLocaleLowerCase('vi').includes(query);
    const matchesProject = workerProjectFilter === 'all' || worker.projectIds?.includes(workerProjectFilter);
    const registrationDate = worker.registrationDate?.slice(0, 10) || '';
    const matchesDate = (!registrationFrom || registrationDate >= registrationFrom) && (!registrationTo || registrationDate <= registrationTo);
    return matchesSearch && matchesProject && matchesDate && (statusFilter === 'all' || worker.status === statusFilter) && (laborTypeFilter === 'all' || worker.laborType === laborTypeFilter);
  }), [laborTypeFilter, registrationFrom, registrationTo, search, statusFilter, workerProjectFilter, workers]);
  const visibleProjects = useMemo(() => projects.filter((project) => {
    const query = projectSearch.trim().toLocaleLowerCase('vi');
    return (!query || `${project.code} ${project.name} ${project.location || ''}`.toLocaleLowerCase('vi').includes(query)) && (projectStatusFilter === 'all' || project.status === projectStatusFilter);
  }), [projectSearch, projectStatusFilter, projects]);
  const contractWorkersAvailable = useMemo(() => {
    if (contractModal !== 'create') return workers;
    const todayValue = today();
    const assigned = new Set(contracts.filter((contract) => ['draft', 'active'].includes(contract.status) && contract.endDate.slice(0, 10) >= todayValue).map((contract) => contract.workerId));
    return workers.filter((worker) => !assigned.has(worker._id));
  }, [contractModal, contracts, workers]);

  function openWorkerCreate() { setEditingWorker(null); setWorkerForm(blankWorker()); setWorkerPartnerId(''); setWorkerFormError(''); setWorkerModal(true); }
  function openWorkerEdit(worker: Worker) { const { _id, partnerCode, partnerName, projectIds, ...input } = worker; void _id; void partnerCode; void partnerName; void projectIds; setWorkerDetail(null); setEditingWorker(worker); setWorkerForm({ ...blankWorker(), ...input, projectId: '' }); setWorkerFormError(''); setWorkerModal(true); }
  async function saveWorkerForm() {
    if (!scope || !workerForm.fullName.trim() || !workerForm.phone?.trim()) { setWorkerFormError('Nhập họ tên và số điện thoại lao động.'); return; }
    const selectedPartner = workerPartnerId ? activeLaborPartners.find((partner) => partner._id === workerPartnerId) : undefined;
    if (workerPartnerId && !selectedPartner) { setWorkerFormError('Đối tác giới thiệu không còn hoạt động hoặc không tồn tại.'); return; }
    setBusy(true);
    setWorkerFormError('');
    setError('');
    try {
      let currentReferral: LaborReferral | undefined;
      let currentPartnerId = '';
      if (editingWorker && !laborPartnerLoadError) {
        const referrals = await listLaborReferralsForWorker(scope, editingWorker._id);
        currentReferral = referrals.find((referral) => referral.status === 'pending' || referral.status === 'active');
        if (currentReferral) currentPartnerId = typeof currentReferral.partnerId === 'string' ? currentReferral.partnerId : currentReferral.partnerId._id;
      }
      const nextPartnerId = selectedPartner?._id || '';
      const referralChanged = editingWorker ? !laborPartnerLoadError && currentPartnerId !== nextPartnerId : Boolean(selectedPartner);
      let referralSettings: { policyId: string; commissionScheme: 'official_monthly' | 'seasonal_hourly' } | undefined;
      if (selectedPartner && referralChanged) {
        const commissionScheme = workerForm.laborType === 'seasonal' ? 'seasonal_hourly' : 'official_monthly';
        const configuredPolicy = (commissionScheme === 'seasonal_hourly' ? selectedPartner.defaultSeasonalPolicyId : selectedPartner.defaultOfficialPolicyId) || selectedPartner.defaultPolicyId;
        const configuredPolicyId = typeof configuredPolicy === 'string' ? configuredPolicy : configuredPolicy?._id || '';
        const compatiblePolicy = laborPartnerPolicies.find((policy) => policy._id === configuredPolicyId && policy.status === 'active' && (commissionScheme === 'seasonal_hourly' ? policy.seasonal.enabled : policy.official.enabled));
        if (!compatiblePolicy) {
          setWorkerFormError('Đối tác chưa có chính sách hoa hồng đang hoạt động phù hợp với loại lao động này. Hãy cấu hình chính sách trước.');
          return;
        }
        referralSettings = { policyId: compatiblePolicy._id, commissionScheme };
      }
      const savedWorker = await saveWorker(scope, { ...workerForm, fullName: workerForm.fullName.trim(), phone: workerForm.phone.trim() }, editingWorker?._id);
      let referralError = '';
      if (referralChanged) {
        try {
          if (currentReferral && currentPartnerId) {
            const currentEffectiveFrom = currentReferral.effectiveFrom.slice(0, 10);
            const effectiveTo = today() < currentEffectiveFrom ? currentEffectiveFrom : today();
            await updateLaborReferralStatus(scope, currentPartnerId, currentReferral._id, 'end', effectiveTo);
          }
          if (selectedPartner && referralSettings) {
            const effectiveDate = (workerForm.registrationDate || today()).slice(0, 10);
            await createLaborReferral(scope, selectedPartner._id, { workerId: savedWorker._id, policyId: referralSettings.policyId, commissionScheme: referralSettings.commissionScheme, referredAt: effectiveDate, employmentStartDate: effectiveDate, effectiveFrom: effectiveDate, confirmationSource: 'manual' });
          }
        } catch (cause) {
          referralError = cause instanceof Error ? cause.message : 'Không cập nhật được đối tác giới thiệu.';
        }
      }
      if (referralError && !editingWorker) {
        setWorkerModal(false);
        setEditingWorker(null);
        await Promise.all([loadWorkers(), loadProjects()]).catch(() => undefined);
        Alert.alert('Đã lưu hồ sơ lao động', `Hồ sơ đã được tạo nhưng chưa gắn được đối tác giới thiệu: ${referralError}`);
        return;
      }
      if (referralError) {
        setWorkerFormError(`Hồ sơ đã lưu nhưng chưa cập nhật được đối tác giới thiệu: ${referralError}`);
        await Promise.all([loadWorkers(), loadProjects()]).catch(() => undefined);
        return;
      }
      setWorkerModal(false);
      setEditingWorker(null);
      setWorkerPartnerId('');
      await Promise.all([loadWorkers(), loadProjects()]);
    } catch (cause) {
      setWorkerFormError(cause instanceof Error ? cause.message : 'Không lưu được hồ sơ lao động.');
    } finally {
      setBusy(false);
    }
  }
  function confirmWorkerDelete(worker: Worker) {
    showHrConfirm({
      title: 'Xóa hồ sơ lao động?',
      message: `Bạn có chắc muốn xóa hồ sơ "${worker.fullName}"? Hành động này không thể hoàn tác.`,
      confirmLabel: 'Xóa hồ sơ',
      onConfirm: async () => {
        if (!scope) return;
        setBusy(true);
        try {
          await removeWorker(scope, worker._id);
          setWorkerDetail(null);
          await loadWorkers();
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : 'Không xóa được hồ sơ.');
        } finally {
          setBusy(false);
        }
      },
    });
  }
  async function deleteSelectedWorkers() {
    if (!scope || !selectedWorkerIds.length) return;
    showHrConfirm({
      title: 'Xóa lao động đã chọn?',
      message: `Xóa ${selectedWorkerIds.length} hồ sơ lao động đã chọn? Hành động này không thể hoàn tác.`,
      confirmLabel: 'Xóa đã chọn',
      onConfirm: async () => {
        setBusy(true);
        try {
          await bulkRemoveWorkers(scope, selectedWorkerIds);
          setSelectedWorkerIds([]);
          setWorkerSelectionMode(false);
          await loadWorkers();
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : 'Không xóa được các hồ sơ đã chọn.');
        } finally {
          setBusy(false);
        }
      },
    });
  }
  async function exportWorkers() {
    const header = ['Họ tên', 'Điện thoại', 'Mã đối tác giới thiệu', 'Ngày sinh', 'CCCD/CMND', 'Email', 'Địa chỉ', 'Ngày tiếp nhận', 'Loại lao động', 'Quốc tịch', 'Số GPLĐ/visa', 'Ngày hết hạn GPLĐ/visa', 'Ghi chú', 'Trạng thái'];
    await saveExport(new TextEncoder().encode(csv([header, ...visibleWorkers.map((worker) => [worker.fullName, worker.phone, worker.partnerCode, worker.birthday, worker.idCard, worker.email, worker.address, worker.registrationDate, laborTypeLabel(worker.laborType), worker.nationality, worker.workPermitNumber, worker.workPermitExpiry, worker.note, workerStatusLabel(worker.status)])])), 'danh-sach-lao-dong.csv', 'text/csv;charset=utf-8');
  }
  async function exportWorkerTemplate() {
    const header = ['Họ và tên', 'Số điện thoại', 'Mã đối tác giới thiệu', 'Ngày sinh', 'CCCD / CMND', 'Email', 'Địa chỉ', 'Ngày tiếp nhận', 'Loại lao động', 'Cơ chế hoa hồng (tùy chọn)', 'Quốc tịch', 'Số GPLĐ / visa', 'Ngày hết hạn GPLĐ / visa', 'Ghi chú'];
    await saveExport(new TextEncoder().encode(csv([header])), 'mau-nhap-lao-dong.csv', 'text/csv;charset=utf-8');
  }
  async function chooseWorkerImport() {
    if (!scope) return;
    try {
      const picked = await withAppLockSuspended(() => DocumentPicker.getDocumentAsync({ type: ['text/csv'], copyToCacheDirectory: true }));
      if (picked.canceled) return;
      const asset = picked.assets[0]; if (!asset || !/\.csv$/i.test(asset.name)) throw new Error('Chọn tệp CSV để nhập lao động.');
      const response = await fetch(asset.uri); if (!response.ok) throw new Error('Không đọc được tệp trên thiết bị.');
      const rows = parseCsv(new TextDecoder().decode(await response.arrayBuffer())); const headers = (rows.shift() || []).map(normalize);
      const findColumn = (...names: string[]) => headers.findIndex((value) => names.includes(value));
      const nameIndex = findColumn('ho ten', 'ho va ten', 'ten lao dong', 'full name', 'fullname');
      const phoneIndex = findColumn('dien thoai', 'so dien thoai', 'phone', 'sdt');
      if (nameIndex < 0 || phoneIndex < 0) throw new Error('File cần cột Họ tên và Điện thoại.');
      const columns = {
        partnerCode: findColumn('ma doi tac gioi thieu', 'ma doi tac', 'partner code'), email: findColumn('email', 'thu dien tu'),
        idCard: findColumn('cccd', 'cmnd', 'cccd cmnd', 'so giay to'), birthday: findColumn('ngay sinh', 'birthday'),
        address: findColumn('dia chi', 'address'), registrationDate: findColumn('ngay tiep nhan', 'ngay dang ky', 'registration date'),
        laborType: findColumn('loai lao dong', 'labor type'), commissionScheme: findColumn('co che hoa hong', 'commission scheme'),
        nationality: findColumn('quoc tich', 'nationality'), workPermitNumber: findColumn('so gpld visa', 'so gpld', 'giay phep lao dong', 'visa'),
        workPermitExpiry: findColumn('ngay het han gpld visa', 'han gpld', 'ngay het han', 'work permit expiry'), note: findColumn('ghi chu', 'note'),
      };
      const cell = (row: string[], index: number) => index < 0 ? '' : String(row[index] || '').trim();
      const preview = rows.map((row, index) => {
        const laborTypeRaw = normalize(cell(row, columns.laborType));
        const laborType: 'official' | 'seasonal' | 'foreign' = laborTypeRaw.includes('thoi vu') || laborTypeRaw === 'seasonal' ? 'seasonal' : laborTypeRaw.includes('nuoc ngoai') || laborTypeRaw === 'foreign' ? 'foreign' : 'official';
        const commissionRaw = normalize(cell(row, columns.commissionScheme));
        const commissionInvalid = Boolean(commissionRaw) && !['chinh thuc', 'official_monthly', 'thoi vu', 'seasonal_hourly'].some((value) => commissionRaw.includes(value));
        const commissionScheme: 'seasonal_hourly' | 'official_monthly' | undefined = commissionRaw ? (commissionRaw.includes('thoi vu') || commissionRaw === 'seasonal_hourly' ? 'seasonal_hourly' : 'official_monthly') : undefined;
        const worker = {
          fullName: cell(row, nameIndex), phone: cell(row, phoneIndex), partnerCode: cell(row, columns.partnerCode).toUpperCase(),
          email: cell(row, columns.email), idCard: cell(row, columns.idCard), birthday: cell(row, columns.birthday), address: cell(row, columns.address),
          registrationDate: cell(row, columns.registrationDate), laborType, ...(commissionScheme ? { commissionScheme } : {}), nationality: cell(row, columns.nationality),
          workPermitNumber: cell(row, columns.workPermitNumber), workPermitExpiry: cell(row, columns.workPermitExpiry), note: cell(row, columns.note),
        };
        return { row: index + 2, worker, error: !worker.fullName || !worker.phone ? 'Thiếu họ tên hoặc số điện thoại.' : commissionInvalid ? 'Cơ chế hoa hồng chỉ nhận Chính thức hoặc Thời vụ.' : undefined };
      }).filter((item) => item.worker.fullName || item.worker.phone);
      setImportProjectId('');
      setImportPreview(preview);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Không đọc được tệp nhập.'); }
  }
  async function commitWorkerImport() {
    if (!scope || !importPreview) return;
    const valid = importPreview.filter((item) => !item.error).map((item) => item.worker);
    if (!valid.length) return;
    setBusy(true);
    try {
      const result = await bulkImportWorkers(scope, valid, importProjectId || undefined);
      setImportPreview(null);
      const details = [
        `Đã nhập ${result.importedCount}; bỏ qua ${result.skippedCount}; lỗi ${result.errors?.length || 0}.`,
        ...(result.errors || []).slice(0, 4).map((item) => `Dòng ${item.row}: ${item.reason}`),
        ...(result.referralErrors || []).slice(0, 3).map((item) => `Đối tác ${item.partnerCode}: ${item.reason}`),
      ].join('\n');
      Alert.alert('Kết quả nhập lao động', details);
      await loadWorkers();
    }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Không nhập được danh sách lao động.'); }
    finally { setBusy(false); }
  }

  async function fetchCurrentProjectGps() {
    setLocatingProjectGps(true);
    setProjectGpsStatus(null);
    try {
      const servicesEnabled = await Location.hasServicesEnabledAsync();
      if (!servicesEnabled) {
        const msg = 'Dịch vụ định vị (GPS) trên điện thoại đang tắt. Vui lòng bật GPS rồi thử lại.';
        setProjectGpsStatus({ type: 'error', message: msg });
        Alert.alert('GPS đang tắt', msg);
        return;
      }
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') {
        const msg = 'Vui lòng cấp quyền truy cập vị trí cho ứng dụng để lấy tọa độ GPS hiện tại.';
        setProjectGpsStatus({ type: 'error', message: msg });
        Alert.alert('Chưa cấp quyền vị trí', msg);
        return;
      }
      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const lat = Number(position.coords.latitude.toFixed(6));
      const lng = Number(position.coords.longitude.toFixed(6));
      setProjectForm((current) => ({
        ...current,
        geoLocation: {
          latitude: lat,
          longitude: lng,
          radiusMeters: current.geoLocation?.radiusMeters && current.geoLocation.radiusMeters > 0 ? current.geoLocation.radiusMeters : 100,
        },
      }));
      setProjectGpsStatus({ type: 'success', message: `Đã lấy vị trí GPS thành công (${lat}, ${lng}).` });
      Alert.alert('Đã lấy vị trí GPS', `Vĩ độ: ${lat}\nKinh độ: ${lng}`);
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : 'Không thể xác định vị trí GPS hiện tại. Bạn có thể thử lại hoặc nhập thủ công.';
      setProjectGpsStatus({ type: 'error', message: msg });
      Alert.alert('Không lấy được vị trí', msg);
    } finally {
      setLocatingProjectGps(false);
    }
  }
  function openProjectCreate() { setEditingProject(null); setProjectForm(blankProject()); setProjectGpsStatus(null); setProjectModal(true); }
  function openProjectEdit(project: WorkerProject) {
    setProjectDetail(null);
    setEditingProject(project);
    setProjectGpsStatus(null);
    setProjectForm({
      ...blankProject(),
      code: project.code,
      name: project.name,
      quota: project.quota,
      workerIds: Array.isArray(project.workerIds) ? project.workerIds : [],
      daysOfWeek: Array.isArray(project.daysOfWeek) ? project.daysOfWeek : blankProject().daysOfWeek,
      startTime: project.startTime || '08:00',
      endTime: project.endTime || '17:00',
      location: project.location || '',
      geoLocation: project.geoLocation || null,
      startDate: project.startDate || today(),
      endDate: project.endDate || today(),
      status: project.status || 'planned',
      note: project.note || '',
    });
    setProjectModal(true);
  }
  async function saveProjectForm() {
    if (!scope || !projectForm.code.trim() || !projectForm.name.trim()) { setError('Mã và tên dự án là bắt buộc.'); return; }
    setBusy(true); setError('');
    try { await saveWorkerProject(scope, { ...projectForm, code: projectForm.code.trim(), name: projectForm.name.trim(), quota: Number(projectForm.quota) || 0 }, editingProject?._id); setProjectModal(false); await loadProjects(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Không lưu được dự án.'); }
    finally { setBusy(false); }
  }
  function openProjectWorkerPicker() {
    setProjectWorkerSelection([]);
    setProjectWorkerSearch('');
    setProjectWorkerPicker(true);
  }
  async function saveProjectWorkers() {
    if (!scope || !projectDetail || !projectWorkerSelection.length) return;
    setBusy(true);
    try { const updated = await addWorkersToProject(scope, projectDetail._id, projectWorkerSelection); if (updated) setProjectDetail(updated); setProjectWorkerPicker(false); setProjectWorkerSelection([]); await Promise.all([loadProjects(), loadWorkers()]); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Không thêm được lao động vào dự án.'); }
    finally { setBusy(false); }
  }
  function confirmDetachWorker(project: WorkerProject, workerId: string) {
    if (!scope || !canManage || busy) return;
    const workerName = workers.find((worker) => worker._id === workerId)?.fullName || 'lao động này';
    showHrConfirm({
      title: 'Gỡ lao động khỏi dự án?',
      message: `Bạn có muốn gỡ ${workerName} khỏi dự án "${project.name}"?`,
      confirmLabel: 'Gỡ khỏi dự án',
      cancelLabel: 'Hủy',
      destructive: true,
      onConfirm: async () => {
        setBusy(true); setError('');
        try {
          const updated = await removeWorkerFromProject(scope, project._id, workerId);
          if (updated) setProjectDetail(updated);
          await Promise.all([loadProjects(), loadWorkers()]);
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : 'Không gỡ được lao động khỏi dự án.');
        } finally { setBusy(false); }
      },
    });
  }
  function confirmProjectDelete(project: WorkerProject) {
    showHrConfirm({
      title: 'Xóa dự án?',
      message: `Bạn có chắc muốn xóa dự án "${project.name}"?`,
      confirmLabel: 'Xóa dự án',
      onConfirm: async () => {
        if (!scope) return;
        try {
          await removeWorkerProject(scope, project._id);
          setProjectDetail(null);
          await loadProjects();
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : 'Không xóa được dự án.');
        }
      },
    });
  }
  async function openAttendance(project: WorkerProject, showQrOnly = false) {
    setQrOnly(showQrOnly);
    setAttendanceProject(project);
    setQrSession(null);
    setError('');
    if (!showQrOnly) await loadAttendance(project._id);
  }
  async function loadAttendance(projectId = attendanceProject?._id) {
    if (!projectId) return;
    try { const response = await listWorkerAttendance(scope, projectId, attendanceFrom, attendanceTo); setAttendance(response.data || []); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Không tải được chấm công dự án.'); }
  }
  function openAttendanceEdit(log: WorkerAttendance) { setAttendanceEdit(log); setAttendanceCheckIn(log.checkIn?.time ? formatAttendanceTime(log.checkIn.time) : ''); setAttendanceCheckOut(log.checkOut?.time ? formatAttendanceTime(log.checkOut.time) : ''); setAttendanceNote(log.note || ''); }
  async function saveAttendanceEdit() {
    if (!attendanceEdit || !attendanceProject) return;
    setBusy(true);
    try { await adjustWorkerAttendance(scope, attendanceEdit._id, attendanceProject._id, { checkInAt: attendanceTimeToIso(attendanceCheckIn, attendanceEdit.date.slice(0, 10)), checkOutAt: attendanceTimeToIso(attendanceCheckOut, attendanceEdit.date.slice(0, 10)), note: attendanceNote }); setAttendanceEdit(null); await loadAttendance(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Không cập nhật được chấm công.'); }
    finally { setBusy(false); }
  }
  async function manualMarkAttendance(workerId: string) {
    if (!attendanceProject) return;
    setBusy(true); setError('');
    try { await markWorkerAttendance(scope, attendanceProject._id, workerId); await loadAttendance(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Không ghi nhận được chấm công.'); }
    finally { setBusy(false); }
  }
  async function startQrSession(project: WorkerProject | null = attendanceProject) {
    if (!project) return;
    setBusy(true);
    try {
      setError('');
      if (qrSession) await closeWorkerQrSession(scope, qrSession.id);
      const created = await createWorkerQrSession(scope, project._id, today(), 60);
      if (!created?.id) throw new Error('IGen-ERP không trả về phiên điểm danh QR.');
      try {
        const { token } = await getWorkerQrToken(scope, created.id);
        const checkinUrl = getErpWebUrl(`worker/checkin/${encodeURIComponent(token)}`);
        if (!checkinUrl) throw new Error('Chưa cấu hình địa chỉ web IGen-ERP để tạo liên kết điểm danh.');
        setQrSession({ id: created.id, checkinUrl, expiresAt: created.expiresAt });
      } catch (cause) {
        await closeWorkerQrSession(scope, created.id).catch(() => undefined);
        throw cause;
      }
    }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Không tạo được phiên QR.'); }
    finally { setBusy(false); }
  }
  async function stopQrSession() {
    if (!qrSession) return;
    try { await closeWorkerQrSession(scope, qrSession.id); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Không đóng được phiên QR.'); }
    finally { setQrSession(null); }
  }
  async function closeAttendance() {
    if (qrSession) await stopQrSession();
    setAttendanceProject(null);
  }
  async function openProjectQr(project: WorkerProject) {
    await openAttendance(project, true);
    await startQrSession(project);
  }

  function openContractCreate() { setEditingContract(null); setContractForm(blankContract()); setContractModal('create'); }
  function openContractEdit(contract: LaborContract) { setContractDetail(null); setEditingContract(contract); setContractForm({ workerId: contract.workerId, code: contract.code, clientName: contract.clientName, startDate: contract.startDate.slice(0, 10), endDate: contract.endDate.slice(0, 10), status: contract.status, note: contract.note || '' }); setContractModal('edit'); }
  function openContractRenew(contract: LaborContract) { setContractDetail(null); const startDate = shiftDateKey(contract.endDate, 1); setEditingContract(contract); setContractForm({ workerId: contract.workerId, code: '', clientName: contract.clientName, startDate, endDate: addCalendarYear(startDate), status: 'draft', note: '' }); setContractModal('renew'); }
  async function saveContractForm() {
    if (!scope || !contractForm.workerId || !contractForm.code.trim() || !contractForm.clientName.trim() || contractForm.startDate >= contractForm.endDate) { setError('Kiểm tra lao động, mã hợp đồng, đơn vị sử dụng và thời hạn hợp đồng. Ngày kết thúc phải sau ngày bắt đầu.'); return; }
    if (contractModal === 'renew' && editingContract) {
      const currentEndDate = editingContract.endDate.slice(0, 10);
      if (contractForm.startDate <= currentEndDate || contractForm.endDate <= currentEndDate) { setError('Kỳ gia hạn phải bắt đầu và kết thúc sau ngày kết thúc hợp đồng hiện tại.'); return; }
    }
    setError('');
    setBusy(true);
    try { if (contractModal === 'renew' && editingContract) await renewLaborContract(scope, editingContract._id, contractForm); else await saveLaborContract(scope, contractForm, contractModal === 'edit' ? editingContract?._id : undefined); setContractModal(null); await loadContracts(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Không lưu được hợp đồng.'); }
    finally { setBusy(false); }
  }
  async function showContractHistory(contract: LaborContract) {
    if (!scope) return;
    try { setContractHistory(await getLaborContractHistory(scope, contract.rootContractId || contract._id)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Không tải được lịch sử hợp đồng.'); }
  }
  function confirmContractDelete(contract: LaborContract) {
    showHrConfirm({
      title: 'Xóa hợp đồng?',
      message: `Bạn có chắc muốn xóa hợp đồng "${contract.code}"?`,
      confirmLabel: 'Xóa hợp đồng',
      onConfirm: async () => {
        if (!scope) return;
        try {
          await removeLaborContract(scope, contract._id);
          setContractDetail(null);
          await loadContracts();
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : 'Không xóa được hợp đồng.');
        }
      },
    });
  }
  const visibleContracts = useMemo(() => (
    contractClient === 'all'
      ? contracts
      : contracts.filter((c) => (c.clientName || '').trim() === contractClient)
  ), [contractClient, contracts]);

  async function exportContracts() { await saveExport(new TextEncoder().encode(csv([['Mã hợp đồng', 'Người lao động', 'Khách hàng/đơn vị', 'Ngày bắt đầu', 'Ngày kết thúc', 'Trạng thái', 'Ghi chú'], ...visibleContracts.map((contract) => [contract.code, workers.find((worker) => worker._id === contract.workerId)?.fullName || contract.workerId, contract.clientName, contract.startDate, contract.endDate, contractStatusLabel(contract.status), contract.note])])), 'hop-dong-lao-dong.csv', 'text/csv;charset=utf-8'); }
  async function sendNotification() {
    if (!notificationTitle.trim() || !notificationContent.trim()) {
      setNotificationError('Nhập tiêu đề và nội dung thông báo.');
      return;
    }
    setBusy(true);
    setNotificationError('');
    try {
      await createWorkerNotification(scope, { title: notificationTitle.trim(), content: notificationContent.trim() });
      setNotificationTitle('');
      setNotificationContent('');
      setNotificationModal(false);
      setNotificationError('');
      try {
        await loadNotifications();
      } catch (cause) {
        setError(cause instanceof Error ? `Đã gửi thông báo, nhưng không tải lại được danh sách: ${cause.message}` : 'Đã gửi thông báo, nhưng không tải lại được danh sách.');
      }
    } catch (cause) {
      setNotificationError(cause instanceof Error ? cause.message : 'Không gửi được thông báo.');
    } finally {
      setBusy(false);
    }
  }

  const workerFilterSummary = useMemo(() => {
    const parts: string[] = [];
    if (laborTypeFilter !== 'all') parts.push(laborTypeLabel(laborTypeFilter));
    if (workerProjectFilter !== 'all') {
      const pName = projects.find((p) => p._id === workerProjectFilter)?.name;
      if (pName) parts.push(pName);
    }
    if (registrationFrom || registrationTo) parts.push('Theo ngày tiếp nhận');
    return parts.length ? parts.join(' · ') : 'Bộ lọc nâng cao';
  }, [laborTypeFilter, projects, registrationFrom, registrationTo, workerProjectFilter]);

  const contractFilterSummary = useMemo(() => {
    const parts: string[] = [];
    if (contractClient !== 'all') parts.push(contractClient);
    if (contractAlertOnly) parts.push('Cần chú ý');
    return parts.length ? parts.join(' · ') : 'Bộ lọc hợp đồng';
  }, [contractAlertOnly, contractClient]);

  const workerCounts = useMemo(() => {
    const c = { all: workers.length, active: 0, placed: 0, inactive: 0 };
    for (const w of workers) {
      if (w.status === 'active') c.active += 1;
      else if (w.status === 'placed') c.placed += 1;
      else if (w.status === 'inactive') c.inactive += 1;
    }
    return c;
  }, [workers]);

  const projectCounts = useMemo(() => {
    const c = { all: projects.length, active: 0, planned: 0, completed: 0 };
    for (const p of projects) {
      if (p.status === 'active') c.active += 1;
      else if (p.status === 'planned') c.planned += 1;
      else if (p.status === 'completed') c.completed += 1;
    }
    return c;
  }, [projects]);

  const bottomPad = Math.max(insets.bottom, 20) + 84;
  const sheetBottomPad = Math.max(insets.bottom, 16) + 12;

  if (!canRead) return <View style={styles.center}><Users color={colors.primary} size={28} /><Text style={styles.heading}>Bạn chưa được cấp quyền sử dụng module Lao động</Text><Text style={styles.muted}>Cần quyền people:read hoặc people:manage.</Text></View>;
  if (!scope && tab !== 'notifications') return <ScrollView contentContainerStyle={styles.center}><Text style={styles.heading}>Chọn cơ sở lao động</Text><Text style={styles.muted}>Cần có mã công ty để tải hồ sơ, dự án và hợp đồng.</Text>{isSuperAdmin ? companies.map((item) => <Pressable key={item.code} style={[styles.card, { alignSelf: 'stretch' }]} onPress={() => setCompanyCode(item.code)}><Text style={styles.cardTitle}>{item.name}</Text><Text style={styles.muted}>{item.code}</Text></Pressable>) : null}{isSuperAdmin && !companies.length && <Text style={styles.muted}>{error || 'Đang tải danh sách cơ sở…'}</Text>}</ScrollView>;

  return <View style={styles.container}>
    <View pointerEvents="none" style={styles.topZoneBackdrop}>
      <Svg width="100%" height="100%" viewBox="0 0 360 96" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="workerTopBg" x1="0" y1="0" x2="0.15" y2="1">
            <Stop offset="0" stopColor="#D8EFFC" stopOpacity="1" />
            <Stop offset="0.45" stopColor="#EAF3FC" stopOpacity="1" />
            <Stop offset="1" stopColor="#F5FAFE" stopOpacity="1" />
          </LinearGradient>
          <RadialGradient id="workerGlowTR" cx="86%" cy="10%" rx="52%" ry="42%">
            <Stop offset="0" stopColor="#8FD3FA" stopOpacity="0.48" />
            <Stop offset="1" stopColor="#8FD3FA" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="360" height="96" fill="url(#workerTopBg)" />
        <Rect x="0" y="0" width="360" height="96" fill="url(#workerGlowTR)" />
        <Path d="M 190 96 C 242 66, 298 58, 360 36 L 360 96 Z" fill="#2463EB" fillOpacity={0.04} />
        <Circle cx="328" cy="14" r="54" fill="none" stroke="#2463EB" strokeOpacity={0.075} strokeWidth={1.2} />
        <Circle cx="328" cy="14" r="32" fill="none" stroke="#2463EB" strokeOpacity={0.065} strokeWidth={1} />
        <Circle cx="246" cy="18" r="2.1" fill="#2463EB" fillOpacity={0.11} />
        <Circle cx="260" cy="12" r="1.7" fill="#2463EB" fillOpacity={0.08} />
        <Circle cx="258" cy="26" r="1.5" fill="#2463EB" fillOpacity={0.09} />
      </Svg>
    </View>
    {isSuperAdmin && <Pressable style={styles.companySelect} onPress={() => setCompanyPickerOpen(true)}><Text style={styles.muted}>Cơ sở: </Text><Text style={styles.companyName}>{companies.find((item) => item.code === companyCode)?.name || companyCode || 'Chọn cơ sở'}</Text></Pressable>}
    <Stack.Screen options={{
      headerStyle: { backgroundColor: PASTEL_BACKDROP_TOP_COLOR },
      headerShadowVisible: false,
      headerRight: branches.length > 0 && canSwitchBranch ? () => (
        <Pressable
          disabled={branches.length <= 1}
          onPress={() => setBranchPickerOpen(true)}
          style={({ pressed }) => [styles.headerBranchBtn, pressed && branches.length > 1 && { opacity: 0.72 }]}
          accessibilityRole="button"
          accessibilityLabel="Chọn chi nhánh để xem dữ liệu lao động"
        >
          <View style={styles.branchBtnContent}>
            <BranchAppIcon size={22} />
            <Text numberOfLines={1} style={styles.branchBtnText}>{branchesLoading ? 'Đang tải…' : branchName}</Text>
            {branches.length > 1 ? <ChevronDown size={14} color={colors.ink} /> : null}
          </View>
        </Pressable>
      ) : undefined,
    }} />
    <ModuleSectionSwitcher
      items={workerSections}
      activeKey={tab}
      transition={sectionTransition}
      onChange={handleTabChange}
      modalTitle="Chọn tính năng Lao động"
      style={styles.switcherBarWrap}
    />
    {error ? <PopupError error={error} /> : null}{busy ? <CenteredPageLoader /> : null}

    <Animated.View style={[{ flex: 1 }, sectionTransition.animatedStyle]}>
    {tab === 'workers' && (
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: bottomPad }]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} colors={[colors.primary]} />}
      >
        <View style={styles.topInlineBar}>
          <Pressable accessibilityRole="button" onPress={() => setWorkerFiltersOpen(true)} style={({ pressed }) => [styles.topTriggerBtn, pressed && { opacity: 0.65 }]}>
            <FilterSlidersIcon size={17} color={colors.ink} />
            <Text numberOfLines={1} style={styles.topTriggerText}>{workerFilterSummary}</Text>
            <ChevronDown size={15} strokeWidth={1.7} color="#64748B" />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="CSV" onPress={() => setWorkerToolsSheetOpen(true)} hitSlop={8} style={({ pressed }) => [styles.topActionBtn, pressed && { opacity: 0.65 }]}>
            <CsvFileIcon size={19} color={colors.ink} />
          </Pressable>
        </View>

        <View style={styles.searchRow}>
          <View style={styles.search}>
            <Search color="#94A3B8" size={16} strokeWidth={1.6} />
            <TextInput value={search} onChangeText={setSearch} placeholder="Tìm tên, điện thoại, email, CCCD..." placeholderTextColor="#94A3B8" style={styles.searchInput} />
            {search ? <Pressable onPress={() => setSearch('')} hitSlop={8}><X size={14} color={colors.muted} /></Pressable> : null}
          </View>
        </View>

        <CenteringChipBar
          items={[
            { key: 'all', label: `Tất cả (${workerCounts.all})` },
            { key: 'active', label: `Đang tuyển (${workerCounts.active})` },
            { key: 'placed', label: `Trúng tuyển (${workerCounts.placed})` },
            { key: 'inactive', label: `Ngừng xử lý (${workerCounts.inactive})` },
          ]}
          activeKey={statusFilter}
          onSelect={setStatusFilter}
          style={{ marginHorizontal: -14, marginBottom: workerSelectionMode && canManage ? 0 : 8 }}
        />

        {workerSelectionMode && canManage ? (() => {
          const allVisibleSelected = visibleWorkers.length > 0 && visibleWorkers.every((w) => selectedWorkerIds.includes(w._id));
          return (
            <View style={styles.selectionBar}>
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: allVisibleSelected }}
                disabled={visibleWorkers.length === 0}
                onPress={() => {
                  if (allVisibleSelected) {
                    setSelectedWorkerIds((current) => current.filter((id) => !visibleWorkers.some((w) => w._id === id)));
                  } else {
                    setSelectedWorkerIds((current) => Array.from(new Set([...current, ...visibleWorkers.map((w) => w._id)])));
                  }
                }}
                hitSlop={6}
                style={({ pressed }) => [styles.selectionSelectAllBtn, pressed && { opacity: 0.7 }]}
              >
                <View style={[styles.checkbox, allVisibleSelected && styles.checkboxSelected]}>
                  {allVisibleSelected ? <Check size={13} color={colors.white} /> : null}
                </View>
                <Text style={styles.selectionBarText}>
                  {allVisibleSelected ? 'Bỏ chọn hết' : 'Chọn hết'}
                  {selectedWorkerIds.length > 0 ? ` (${selectedWorkerIds.length})` : ''}
                </Text>
              </Pressable>
              {selectedWorkerIds.length > 0 ? (
                <Pressable onPress={() => void deleteSelectedWorkers()} hitSlop={6}>
                  <Text style={styles.selectionDeleteText}>Xóa ({selectedWorkerIds.length})</Text>
                </Pressable>
              ) : null}
            </View>
          );
        })() : null}

        <AnimatedFilterContent transitionKey={`${statusFilter}:${laborTypeFilter}:${workerProjectFilter}`}>
          {loading ? <Loading /> : visibleWorkers.length > 0 ? (
            <View style={styles.listFlat}>
              {visibleWorkers.map((worker) => {
                const selected = selectedWorkerIds.includes(worker._id);
                const stColor = workerStatusColor(worker.status);
                return (
                  <Pressable
                    key={worker._id}
                    onPress={() => {
                      if (workerSelectionMode && canManage) {
                        setSelectedWorkerIds((current) => current.includes(worker._id) ? current.filter((id) => id !== worker._id) : [...current, worker._id]);
                      } else {
                        setWorkerDetail(worker);
                      }
                    }}
                    onLongPress={() => {
                      if (!canManage) return;
                      setWorkerSelectionMode(true);
                      setSelectedWorkerIds((current) => current.includes(worker._id) ? current : [...current, worker._id]);
                    }}
                    style={({ pressed }) => [styles.cleanRow, pressed && styles.cleanRowPressed]}
                  >
                    {workerSelectionMode && canManage ? (
                      <View style={[styles.checkbox, selected && styles.checkboxSelected, { marginTop: 9 }]}>
                        {selected ? <Check size={13} color={colors.white} /> : null}
                      </View>
                    ) : null}
                    <View style={styles.avatarCircle}>
                      <Text style={styles.avatarCircleText}>{getInitials(worker.fullName)}</Text>
                    </View>
                    <View style={styles.cleanRowBody}>
                      <Text numberOfLines={1} ellipsizeMode="tail" style={styles.cleanTitleLine}>
                        <Text style={styles.rowTitle}>{worker.fullName}</Text>
                        <Text style={styles.rowKindMuted}> · {laborTypeLabel(worker.laborType)}</Text>
                      </Text>
                      <Text numberOfLines={1} style={styles.subMeta}>
                        {worker.phone || 'Chưa có SĐT'}
                        {worker.email ? ` · ${worker.email}` : worker.idCard ? ` · ${worker.idCard}` : ''}
                      </Text>
                      <View style={styles.statusInline}>
                        <Text style={[styles.statusInlineText, { color: stColor }]}>{workerStatusLabel(worker.status)}</Text>
                        {worker.partnerName || worker.partnerCode ? (
                          <Text numberOfLines={1} style={styles.subMeta}> · ĐT: {worker.partnerName || worker.partnerCode}</Text>
                        ) : null}
                      </View>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ) : <Empty text="Chưa có hồ sơ lao động phù hợp." />}
        </AnimatedFilterContent>
      </ScrollView>
    )}

    {tab === 'projects' && (
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: bottomPad }]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} colors={[colors.primary]} />}
      >
        <View style={styles.searchRow}>
          <View style={styles.search}>
            <Search color="#94A3B8" size={16} strokeWidth={1.6} />
            <TextInput value={projectSearch} onChangeText={setProjectSearch} placeholder="Tìm mã, tên, địa điểm dự án..." placeholderTextColor="#94A3B8" style={styles.searchInput} />
            {projectSearch ? <Pressable onPress={() => setProjectSearch('')} hitSlop={8}><X size={14} color={colors.muted} /></Pressable> : null}
          </View>
        </View>

        <CenteringChipBar
          items={[
            { key: 'all', label: `Tất cả (${projectCounts.all})` },
            { key: 'active', label: `Đang hoạt động (${projectCounts.active})` },
            { key: 'planned', label: `Sắp triển khai (${projectCounts.planned})` },
            { key: 'completed', label: `Hoàn thành (${projectCounts.completed})` },
          ]}
          activeKey={projectStatusFilter}
          onSelect={setProjectStatusFilter}
          style={{ marginHorizontal: -14, marginBottom: 8 }}
        />

        <AnimatedFilterContent transitionKey={projectStatusFilter}>
          {loading ? <Loading /> : visibleProjects.length > 0 ? (
            <View style={styles.listFlat}>
              {visibleProjects.map((project) => {
                const stColor = projectStatusColor(project.status);
                return (
                  <Pressable
                    key={project._id}
                    onPress={() => setProjectDetail(project)}
                    style={({ pressed }) => [styles.cleanRow, pressed && styles.cleanRowPressed]}
                  >
                    <View style={styles.cleanRowBody}>
                      <Text numberOfLines={1} ellipsizeMode="tail" style={styles.cleanTitleLine}>
                        <Text style={styles.rowTitle}>{project.name}</Text>
                      </Text>
                      <Text numberOfLines={1} style={styles.subMeta}>
                        {formatShortDateRange(project.startDate, project.endDate)} · {project.workerIds.length}/{project.quota || '∞'} LĐ · {project.startTime}–{project.endTime}
                      </Text>
                      {project.location ? (
                        <Text numberOfLines={1} ellipsizeMode="tail" style={styles.reasonText}>
                          {project.location}
                        </Text>
                      ) : null}
                      <Text style={[styles.projectStatusText, { color: stColor }]}>
                        {projectStatusLabel(project.status)}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ) : <Empty text="Không có dự án phù hợp." />}
        </AnimatedFilterContent>
      </ScrollView>
    )}

    {tab === 'contracts' && (
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: bottomPad }]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} colors={[colors.primary]} />}
      >
        <View style={styles.topInlineBar}>
          <Pressable accessibilityRole="button" onPress={() => setContractFiltersOpen(true)} style={({ pressed }) => [styles.topTriggerBtn, pressed && { opacity: 0.65 }]}>
            <FilterSlidersIcon size={17} color={colors.ink} />
            <Text numberOfLines={1} style={styles.topTriggerText}>{contractFilterSummary}</Text>
            <ChevronDown size={15} strokeWidth={1.7} color="#64748B" />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="CSV" onPress={() => setContractToolsSheetOpen(true)} hitSlop={8} style={({ pressed }) => [styles.topActionBtn, pressed && { opacity: 0.65 }]}>
            <CsvFileIcon size={17} color={colors.ink} />
          </Pressable>
        </View>

        <View style={styles.searchRow}>
          <View style={styles.search}>
            <Search color="#94A3B8" size={16} strokeWidth={1.6} />
            <TextInput value={contractSearch} onChangeText={setContractSearch} placeholder="Tìm mã, lao động, khách hàng..." placeholderTextColor="#94A3B8" style={styles.searchInput} />
            {contractSearch ? <Pressable onPress={() => setContractSearch('')} hitSlop={8}><X size={14} color={colors.muted} /></Pressable> : null}
          </View>
        </View>

        {contractAlerts && (contractAlerts.expiringCount > 0 || contractAlerts.expiredCount > 0) ? (
          <Pressable
            onPress={() => setContractAlertOnly((prev) => !prev)}
            style={({ pressed }) => [styles.alertInlineLine, pressed && { opacity: 0.65 }]}
          >
            <Text style={styles.alertInlineText}>
              Sắp hết hạn: <Text style={{ color: '#D97706', fontWeight: '600' }}>{contractAlerts.expiringCount}</Text>
              {'  ·  '}
              Đã hết hạn: <Text style={{ color: '#DC2626', fontWeight: '600' }}>{contractAlerts.expiredCount}</Text>
            </Text>
            <Text style={styles.alertInlineToggle}>
              {contractAlertOnly ? 'Đang lọc' : 'Lọc cảnh báo'}
            </Text>
          </Pressable>
        ) : null}

        <CenteringChipBar
          items={[
            { key: 'all', label: 'Tất cả' },
            { key: 'active', label: 'Đang hiệu lực' },
            { key: 'draft', label: 'Nháp' },
            { key: 'renewed', label: 'Đã gia hạn' },
            { key: 'expired', label: 'Hết hạn' },
            { key: 'terminated', label: 'Đã chấm dứt' },
          ]}
          activeKey={contractStatus}
          onSelect={setContractStatus}
          style={{ marginHorizontal: -14, marginBottom: 8 }}
        />

        <AnimatedFilterContent transitionKey={`${contractStatus}:${contractAlertOnly}:${contractClient}`}>
          {loading ? <Loading /> : visibleContracts.length > 0 ? (
            <View style={styles.listFlat}>
              {visibleContracts.map((contract) => {
                const workerName = workers.find((worker) => worker._id === contract.workerId)?.fullName || contract.workerId;
                const stColor = contractStatusColor(contract.status);
                return (
                  <Pressable
                    key={contract._id}
                    onPress={() => setContractDetail(contract)}
                    style={({ pressed }) => [styles.cleanRow, pressed && styles.cleanRowPressed]}
                  >
                    <View style={styles.cleanRowBody}>
                      <Text numberOfLines={1} ellipsizeMode="tail" style={styles.cleanTitleLine}>
                        <Text style={styles.rowTitle}>{workerName}</Text>
                      </Text>
                      <Text numberOfLines={1} style={styles.subMeta}>{contract.clientName}</Text>
                      <Text numberOfLines={1} style={styles.subMeta}>
                        {formatShortDateRange(contract.startDate, contract.endDate)}
                      </Text>
                      <View style={styles.statusInline}>
                        <Text style={[styles.statusInlineText, { color: stColor }]}>{contractStatusLabel(contract.status)}</Text>
                        {contract.alertLevel === 'expiring' ? (
                          <Text style={[styles.statusInlineText, { color: '#D97706' }]}> · Sắp hết hạn</Text>
                        ) : contract.alertLevel === 'expired' && contract.status !== 'expired' ? (
                          <Text style={[styles.statusInlineText, { color: '#DC2626' }]}> · Đã hết hạn</Text>
                        ) : null}
                      </View>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ) : <Empty text="Không có hợp đồng phù hợp bộ lọc." />}
        </AnimatedFilterContent>
      </ScrollView>
    )}

    {tab === 'notifications' && (
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: bottomPad }]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} colors={[colors.primary]} />}
      >
        {loading ? <Loading /> : notifications.length > 0 ? (
          <View style={styles.listFlat}>
            {notifications.map((item, index) => (
              <View key={item._id || `${item.title}-${index}`} style={styles.cleanRow}>
                <View style={styles.cleanRowBody}>
                  <Text style={styles.rowTitle}>{item.title || item.subject || 'Thông báo'}</Text>
                  <Text style={styles.subMeta}>{formatNotificationDate(item.sentAt || item.createdAt) || 'Chưa ghi nhận thời gian'}</Text>
                  <Text style={styles.reasonText}>{item.content || item.message || 'Không có nội dung.'}</Text>
                </View>
              </View>
            ))}
          </View>
        ) : <Empty text="Chưa có thông báo." />}
      </ScrollView>
    )}
    </Animated.View>

    {canManage ? (
      <HrFab
        label={tab === 'projects' ? 'Thêm dự án' : tab === 'workers' ? 'Thêm lao động' : tab === 'contracts' ? 'Tạo hợp đồng' : 'Gửi thông báo'}
        onPress={() => {
          if (tab === 'projects') openProjectCreate();
          else if (tab === 'workers') openWorkerCreate();
          else if (tab === 'contracts') openContractCreate();
          else { setNotificationError(''); setNotificationModal(true); }
        }}
      />
    ) : null}

    {/* Worker CSV & bulk tools bottom sheet */}
    <Modal visible={workerToolsSheetOpen} transparent statusBarTranslucent animationType="slide" onRequestClose={() => setWorkerToolsSheetOpen(false)}>
      <Pressable style={styles.sheetBackdrop} onPress={() => setWorkerToolsSheetOpen(false)}>
        <Pressable style={[styles.sheetModal, { paddingBottom: sheetBottomPad }]} onPress={() => {}}>
          <View style={styles.sheetHandle} />
          <Pressable
            onPress={() => { setWorkerToolsSheetOpen(false); void exportWorkers(); }}
            style={styles.toolSheetRow}
          >
            <Download size={17} strokeWidth={1.7} color={colors.primary} />
            <Text style={styles.toolSheetRowText}>Xuất danh sách CSV</Text>
          </Pressable>
          <Pressable
            onPress={() => { setWorkerToolsSheetOpen(false); void exportWorkerTemplate(); }}
            style={styles.toolSheetRow}
          >
            <FileText size={17} strokeWidth={1.7} color={colors.primary} />
            <Text style={styles.toolSheetRowText}>Tải tệp mẫu CSV</Text>
          </Pressable>
          {canManage ? (
            <>
              <Pressable
                onPress={() => { setWorkerToolsSheetOpen(false); void chooseWorkerImport(); }}
                style={[styles.toolSheetRow, fileUploadStyles.button]}
              >
                <FileUp size={17} strokeWidth={1.7} color={FILE_UPLOAD_COLOR} />
                <Text style={[styles.toolSheetRowText, fileUploadStyles.text]}>Nhập danh sách từ CSV</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setWorkerToolsSheetOpen(false);
                  setWorkerSelectionMode((prev) => {
                    if (prev) setSelectedWorkerIds([]);
                    return !prev;
                  });
                }}
                style={styles.toolSheetRow}
              >
                <CheckSquare size={17} strokeWidth={1.7} color={colors.ink} />
                <Text style={styles.toolSheetRowText}>{workerSelectionMode ? 'Tắt chế độ chọn nhiều' : 'Chọn nhiều để xóa'}</Text>
              </Pressable>
            </>
          ) : null}
        </Pressable>
      </Pressable>
    </Modal>

    {/* Contract CSV bottom sheet */}
    <Modal visible={contractToolsSheetOpen} transparent statusBarTranslucent animationType="slide" onRequestClose={() => setContractToolsSheetOpen(false)}>
      <Pressable style={styles.sheetBackdrop} onPress={() => setContractToolsSheetOpen(false)}>
        <Pressable style={[styles.sheetModal, { paddingBottom: sheetBottomPad }]} onPress={() => {}}>
          <View style={styles.sheetHandle} />
          <Pressable
            onPress={() => { setContractToolsSheetOpen(false); void exportContracts(); }}
            style={styles.toolSheetRow}
          >
            <Download size={17} strokeWidth={1.7} color={colors.primary} />
            <Text style={styles.toolSheetRowText}>Xuất danh sách hợp đồng CSV</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>

    <Modal visible={branchPickerOpen} transparent statusBarTranslucent animationType="slide" onRequestClose={() => setBranchPickerOpen(false)}>
      <Pressable style={styles.sheetBackdrop} onPress={() => setBranchPickerOpen(false)}>
        <Pressable style={[styles.sheetModal, { paddingBottom: sheetBottomPad }]} onPress={() => {}}>
          <View style={styles.sheetHandle} />
          <ScrollView showsVerticalScrollIndicator={false} style={{ flexGrow: 0 }}>{branches.map((branch) => {
            const selected = branch._id === branchId;
            return <Pressable key={branch._id} onPress={() => {
              if (!selected) {
                setActiveBranchId(branch._id);
                setWorkers([]); setProjects([]); setContracts([]); setNotifications([]); setAttendance([]);
                setWorkerDetail(null); setProjectDetail(null); setContractDetail(null); setAttendanceProject(null); setQrSession(null);
                setError('');
              }
              setBranchPickerOpen(false);
            }} style={[styles.sheetRow, selected && styles.sheetRowActive]}>
              <BranchAppIcon size={38} />
              <View style={{ flex: 1 }}>
                <Text style={styles.sheetRowTitle}>{branch.name}</Text>
                {branch.code ? <Text numberOfLines={1} style={styles.sheetRowSub}>Mã chi nhánh: {branch.code}</Text> : null}
              </View>
              {selected ? <Check size={17} color={colors.primary} /> : null}
            </Pressable>;
          })}</ScrollView>
        </Pressable>
      </Pressable>
    </Modal>

    <Modal visible={companyPickerOpen} transparent statusBarTranslucent animationType="slide" onRequestClose={() => setCompanyPickerOpen(false)}>
      <Pressable style={styles.sheetBackdrop} onPress={() => setCompanyPickerOpen(false)}>
        <Pressable style={[styles.sheetModal, { paddingBottom: sheetBottomPad }]} onPress={() => {}}>
          <View style={styles.sheetHandle} />
          <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 420 }}>
            {companies.map((item) => {
              const selected = item.code === companyCode;
              return (
                <Pressable key={item.code} onPress={() => { setCompanyCode(item.code); setCompanyPickerOpen(false); }} style={[styles.filterSheetRow, selected && styles.sheetRowActive]}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.filterSheetRowText, selected && styles.filterSheetRowTextActive]}>{item.name}</Text>
                    <Text style={styles.sheetRowSub}>{item.code}</Text>
                  </View>
                  {selected ? <Check size={17} color={colors.primary} /> : null}
                </Pressable>
              );
            })}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>

    <Modal visible={contractFiltersOpen} transparent statusBarTranslucent animationType="slide" onRequestClose={() => setContractFiltersOpen(false)}>
      <Pressable style={styles.sheetBackdrop} onPress={() => setContractFiltersOpen(false)}>
        <Pressable style={[styles.filterSheetModal, { paddingBottom: sheetBottomPad }]} onPress={() => {}}>
          <View style={styles.sheetHandle} />
          <View style={styles.filterSheetHeader}>
            <Pressable
              disabled={!contractAlertOnly && contractClient === 'all'}
              onPress={() => { setContractAlertOnly(false); setContractClient('all'); }}
              hitSlop={8}
              style={styles.filterHeaderSide}
            >
              <Text
                style={[
                  styles.filterHeaderReset,
                  (!contractAlertOnly && contractClient === 'all') && styles.filterHeaderResetMuted,
                ]}
              >
                Đặt lại
              </Text>
            </Pressable>
            <Text style={styles.filterSheetTitle}>Bộ lọc hợp đồng</Text>
            <Pressable
              onPress={() => setContractFiltersOpen(false)}
              hitSlop={8}
              style={[styles.filterHeaderSide, { alignItems: 'flex-end' }]}
            >
              <Text style={styles.filterHeaderDone}>Xong</Text>
            </Pressable>
          </View>
          <ScrollView style={{ maxHeight: 460 }} contentContainerStyle={styles.filterSheetBody} showsVerticalScrollIndicator={false}>
            <View style={styles.filterBlock}>
              <View style={{ marginHorizontal: -14 }}>
                {['all', ...contractClients].map((client) => {
                  const selected = contractClient === client;
                  return (
                    <Pressable
                      key={client}
                      onPress={() => setContractClient(client)}
                      style={({ pressed }) => [
                        styles.filterSheetRow,
                        selected && styles.sheetRowActive,
                        pressed && { opacity: 0.75 },
                      ]}
                    >
                      <Text
                        numberOfLines={1}
                        style={[styles.filterSheetRowText, selected && styles.filterSheetRowTextActive]}
                      >
                        {client === 'all' ? 'Tất cả khách hàng' : client}
                      </Text>
                      {selected ? <Check size={16} strokeWidth={2.2} color={colors.primary} /> : null}
                    </Pressable>
                  );
                })}
              </View>
            </View>
            <HrFormSwitchRow
              label="Chỉ hiển thị hợp đồng cần chú ý"
              subtitle="Sắp hết hạn hoặc đã hết hạn"
              value={contractAlertOnly}
              onValueChange={setContractAlertOnly}
              last
            />
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>

    <Modal visible={workerFiltersOpen} transparent statusBarTranslucent animationType="slide" onRequestClose={() => setWorkerFiltersOpen(false)}>
      <Pressable style={styles.sheetBackdrop} onPress={() => setWorkerFiltersOpen(false)}>
        <Pressable style={[styles.filterSheetModal, { paddingBottom: sheetBottomPad }]} onPress={() => {}}>
          <View style={styles.sheetHandle} />
          <View style={styles.filterSheetHeader}>
            <Pressable
              disabled={laborTypeFilter === 'all' && workerProjectFilter === 'all' && !registrationFrom && !registrationTo}
              onPress={() => { setLaborTypeFilter('all'); setWorkerProjectFilter('all'); setRegistrationFrom(''); setRegistrationTo(''); }}
              hitSlop={8}
              style={styles.filterHeaderSide}
            >
              <Text
                style={[
                  styles.filterHeaderReset,
                  (laborTypeFilter === 'all' && workerProjectFilter === 'all' && !registrationFrom && !registrationTo) && styles.filterHeaderResetMuted,
                ]}
              >
                Đặt lại
              </Text>
            </Pressable>
            <Text style={styles.filterSheetTitle}>Bộ lọc nâng cao</Text>
            <Pressable
              onPress={() => setWorkerFiltersOpen(false)}
              hitSlop={8}
              style={[styles.filterHeaderSide, { alignItems: 'flex-end' }]}
            >
              <Text style={styles.filterHeaderDone}>Xong</Text>
            </Pressable>
          </View>
          <ScrollView style={{ maxHeight: 480 }} contentContainerStyle={styles.filterSheetBody} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <View style={styles.filterBlock}>
              <Text style={styles.filterFieldLabel}>Loại lao động</Text>
              <View style={styles.filterGrid}>
                {(['all', 'official', 'seasonal', 'foreign'] as const).map((value) => {
                  const selected = laborTypeFilter === value;
                  return (
                    <Pressable
                      key={value}
                      onPress={() => setLaborTypeFilter(value)}
                      style={({ pressed }) => [
                        styles.filterTile,
                        selected && styles.filterTileActive,
                        pressed && { opacity: 0.75 },
                      ]}
                    >
                      <Text
                        numberOfLines={1}
                        style={[styles.filterTileText, selected && styles.filterTileTextActive]}
                      >
                        {value === 'all' ? 'Mọi loại' : laborTypeLabel(value)}
                      </Text>
                      {selected ? <Check size={14} strokeWidth={2.2} color={colors.primary} /> : null}
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <HrFormSelectRow
              label="Dự án"
              sheetTitle="Chọn dự án"
              value={workerProjectFilter}
              options={[
                { value: 'all', label: 'Mọi dự án' },
                ...projects.map((project) => ({
                  value: project._id,
                  label: project.name,
                  subtitle: project.code || undefined,
                })),
              ]}
              onSelect={setWorkerProjectFilter}
            />

            <HrFormDateRow
              label="Tiếp nhận từ"
              mode="date"
              value={registrationFrom}
              onChange={setRegistrationFrom}
              allowClear
              placeholder="Chọn ngày bắt đầu"
            />
            <HrFormDateRow
              label="Đến ngày"
              mode="date"
              value={registrationTo}
              onChange={setRegistrationTo}
              allowClear
              placeholder="Chọn ngày kết thúc"
              last
            />
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>

    {/* Create / Edit Worker Full-Screen Form (HR primitives) */}
    <FullScreenFormModal
      visible={workerModal}
      title={editingWorker ? 'Cập nhật hồ sơ lao động' : 'Thêm lao động'}
      cancelLabel="Hủy"
      onSave={canManage && !laborPartnersLoading ? () => void saveWorkerForm() : undefined}
      saveLabel="Lưu"
      saving={busy}
      onClose={() => setWorkerModal(false)}
    >
      <View>
        <HrFormSectionTitle title="Thông tin cơ bản" />
        <HrFormInputRow label="Họ và tên *" value={workerForm.fullName} onChangeText={(value) => setWorkerForm((current) => ({ ...current, fullName: value }))} placeholder="Nhập họ và tên" />
        <HrFormInputRow label="Số điện thoại *" value={workerForm.phone || ''} onChangeText={(value) => setWorkerForm((current) => ({ ...current, phone: value }))} placeholder="Nhập số điện thoại" keyboardType="phone-pad" />
        <HrFormInputRow label="Email" value={workerForm.email || ''} onChangeText={(value) => setWorkerForm((current) => ({ ...current, email: value }))} placeholder="example@domain.com" keyboardType="email-address" />
        <HrFormInputRow label="CCCD / CMND" value={workerForm.idCard || ''} onChangeText={(value) => setWorkerForm((current) => ({ ...current, idCard: value }))} placeholder="Số giấy tờ tùy thân" />
        <HrFormDateRow label="Ngày sinh" mode="date" value={workerForm.birthday || ''} onChange={(value) => setWorkerForm((current) => ({ ...current, birthday: value }))} allowClear placeholder="Chọn ngày sinh" />
        <HrFormInputRow label="Địa chỉ" value={workerForm.address || ''} onChangeText={(value) => setWorkerForm((current) => ({ ...current, address: value }))} placeholder="Địa chỉ thường trú / hiện tại" last />

        <HrFormSectionTitle title="Phân loại & Tiếp nhận" style={{ marginTop: 18 }} />
        <HrFormSelectRow
          label="Loại lao động"
          value={workerForm.laborType || 'official'}
          options={[
            { value: 'official', label: 'Chính thức' },
            { value: 'seasonal', label: 'Thời vụ' },
            { value: 'foreign', label: 'Người nước ngoài' },
          ]}
          onSelect={(value) => setWorkerForm((current) => ({ ...current, laborType: value as WorkerLaborType }))}
        />
        <HrFormSelectRow
          label="Trạng thái"
          value={workerForm.status || 'active'}
          options={[
            { value: 'active', label: 'Đang tuyển' },
            { value: 'placed', label: 'Đã trúng tuyển' },
            { value: 'inactive', label: 'Ngừng xử lý' },
          ]}
          onSelect={(value) => setWorkerForm((current) => ({ ...current, status: value as WorkerInput['status'] }))}
        />
        <HrFormDateRow label="Ngày tiếp nhận" mode="date" value={workerForm.registrationDate || ''} onChange={(value) => setWorkerForm((current) => ({ ...current, registrationDate: value }))} placeholder="Chọn ngày tiếp nhận" />
        <Pressable
          disabled={laborPartnersLoading || activeLaborPartners.length === 0}
          onPress={() => { setLaborPartnerSearch(''); setLaborPartnerPickerOpen(true); }}
          style={[styles.formSelectPressRow, (laborPartnersLoading || activeLaborPartners.length === 0) && styles.disabled]}
        >
          <Text style={styles.formSelectLabel}>Đối tác giới thiệu (tùy chọn)</Text>
          <View style={styles.formSelectValRow}>
            <Text numberOfLines={1} style={[styles.formSelectValText, !selectedLaborPartner && { color: '#9CA3AF', fontWeight: '400' }]}>
              {selectedLaborPartner ? `${selectedLaborPartner.code} · ${selectedLaborPartner.name}` : laborPartnersLoading ? 'Đang tải đối tác...' : 'Không chọn đối tác'}
            </Text>
            <ChevronDown size={16} color="#9CA3AF" />
          </View>
        </Pressable>
        {laborPartnerLoadError ? <PopupError error={laborPartnerLoadError} /> : null}

        <HrFormSectionTitle title="Giấy phép & Ghi chú" style={{ marginTop: 18 }} />
        <HrFormInputRow label="Quốc tịch" value={workerForm.nationality || ''} onChangeText={(value) => setWorkerForm((current) => ({ ...current, nationality: value }))} placeholder="VD: Việt Nam" />
        <HrFormInputRow label="Số giấy phép lao động / Visa" value={workerForm.workPermitNumber || ''} onChangeText={(value) => setWorkerForm((current) => ({ ...current, workPermitNumber: value }))} placeholder="Nhập số giấy phép (nếu có)" />
        <HrFormDateRow label="Hạn giấy phép" mode="date" value={workerForm.workPermitExpiry || ''} onChange={(value) => setWorkerForm((current) => ({ ...current, workPermitExpiry: value }))} allowClear placeholder="Chọn ngày hết hạn" />
        <HrFormInputRow label="Ghi chú" value={workerForm.note || ''} onChangeText={(value) => setWorkerForm((current) => ({ ...current, note: value }))} placeholder="Ghi chú thêm..." multiline last />
        {workerFormError ? <PopupError error={workerFormError} /> : null}
      </View>
    </FullScreenFormModal>

    <Modal visible={laborPartnerPickerOpen} transparent statusBarTranslucent animationType="slide" onRequestClose={() => setLaborPartnerPickerOpen(false)}>
      <Pressable style={styles.sheetBackdrop} onPress={() => setLaborPartnerPickerOpen(false)}>
        <Pressable style={[styles.sheetModal, { paddingBottom: sheetBottomPad }]} onPress={() => {}}>
          <View style={styles.sheetHandle} />
          <View style={styles.searchRow}>
            <View style={styles.search}>
              <Search color="#94A3B8" size={16} strokeWidth={1.6} />
              <TextInput value={laborPartnerSearch} onChangeText={setLaborPartnerSearch} placeholder="Tìm mã hoặc tên đối tác..." placeholderTextColor="#94A3B8" style={styles.searchInput} />
            </View>
          </View>
          <ScrollView style={{ maxHeight: 380 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <Pressable onPress={() => { setWorkerPartnerId(''); setLaborPartnerPickerOpen(false); }} style={[styles.filterSheetRow, !workerPartnerId && styles.sheetRowActive]}>
              <Text style={[styles.filterSheetRowText, !workerPartnerId && styles.filterSheetRowTextActive]}>Không chọn đối tác</Text>
              {!workerPartnerId ? <Check size={17} color={colors.primary} /> : null}
            </Pressable>
            {activeLaborPartners.filter((partner) => !laborPartnerSearch.trim() || normalize(`${partner.code} ${partner.name} ${partner.phone}`).includes(normalize(laborPartnerSearch))).map((partner) => {
              const selected = workerPartnerId === partner._id;
              return (
                <Pressable key={partner._id} onPress={() => { setWorkerPartnerId(partner._id); setWorkerFormError(''); setLaborPartnerPickerOpen(false); }} style={[styles.filterSheetRow, selected && styles.sheetRowActive]}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.filterSheetRowText, selected && styles.filterSheetRowTextActive]}>{partner.code} · {partner.name}</Text>
                    {partner.phone ? <Text style={styles.sheetRowSub}>{partner.phone}</Text> : null}
                  </View>
                  {selected ? <Check size={17} color={colors.primary} /> : null}
                </Pressable>
              );
            })}
            {!activeLaborPartners.some((partner) => !laborPartnerSearch.trim() || normalize(`${partner.code} ${partner.name} ${partner.phone}`).includes(normalize(laborPartnerSearch))) && <Empty compact text="Không tìm thấy đối tác phù hợp." />}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>

    {/* Worker Detail Full-Screen Modal (HR clean style + overflow menu) */}
    <FullScreenFormModal
      visible={workerDetail !== null}
      title="Chi tiết lao động"
      onClose={() => setWorkerDetail(null)}
      menuItems={
        workerDetail && canManage
          ? [
              {
                key: 'edit',
                label: 'Chỉnh sửa hồ sơ',
                icon: <Pencil size={16} color={colors.ink} />,
                onPress: () => openWorkerEdit(workerDetail),
              },
              {
                key: 'delete',
                label: 'Xóa hồ sơ',
                icon: <Trash2 size={16} color="#DC2626" />,
                destructive: true,
                onPress: () => confirmWorkerDelete(workerDetail),
              },
            ]
          : undefined
      }
    >
      {workerDetail ? (
        <View>
          <View style={styles.detailHero}>
            <View style={[styles.avatarCircle, { width: 48, height: 48, borderRadius: 24 }]}>
              <Text style={[styles.avatarCircleText, { fontSize: 16 }]}>{getInitials(workerDetail.fullName)}</Text>
            </View>
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={styles.detailHeroTitle}>{workerDetail.fullName}</Text>
              <View style={styles.statusInline}>
                <Text style={[styles.statusInlineText, { color: workerStatusColor(workerDetail.status) }]}>{workerStatusLabel(workerDetail.status)}</Text>
                <Text style={styles.subMeta}> · {laborTypeLabel(workerDetail.laborType)}</Text>
              </View>
            </View>
          </View>
          <Detail label="Điện thoại" value={workerDetail.phone} />
          <Detail label="Email" value={workerDetail.email} />
          <Detail label="CCCD / CMND" value={workerDetail.idCard} />
          <Detail label="Ngày sinh" value={workerDetail.birthday ? formatViDate(workerDetail.birthday) : undefined} />
          <Detail label="Địa chỉ" value={workerDetail.address} />
          <Detail label="Quốc tịch" value={workerDetail.nationality} />
          <Detail label="Giấy phép LĐ" value={workerDetail.workPermitNumber} />
          <Detail label="Hạn giấy phép" value={workerDetail.workPermitExpiry ? formatViDate(workerDetail.workPermitExpiry) : undefined} />
          <Detail label="Ngày tiếp nhận" value={workerDetail.registrationDate ? formatViDate(workerDetail.registrationDate) : undefined} />
          <Detail label="Đối tác giới thiệu" value={workerDetail.partnerName || workerDetail.partnerCode} />
          {hasPlanFeature(user, 'canUseCustomFields') && Object.entries(workerDetail.customFields || {}).map(([key, value]) => (
            <Detail key={key} label={key} value={typeof value === 'string' ? value : JSON.stringify(value)} />
          ))}
          {workerDetail.note ? (
            <View style={styles.detailBlock}>
              <Text style={styles.detailLabel}>Ghi chú</Text>
              <Text style={styles.detailParagraph}>{workerDetail.note}</Text>
            </View>
          ) : null}
        </View>
      ) : null}
    </FullScreenFormModal>

    <FullScreenFormModal
      visible={importPreview !== null}
      title="Xem trước nhập lao động"
      cancelLabel="Đóng"
      onSave={importPreview?.some((item) => !item.error) ? () => void commitWorkerImport() : undefined}
      saveLabel={`Nhập (${importPreview?.filter((item) => !item.error).length || 0})`}
      saving={busy}
      onClose={() => setImportPreview(null)}
    >
      <View style={{ gap: 10 }}>
        <HrFormSelectRow
          label="Gán dự án cho lao động vừa nhập"
          value={importProjectId}
          placeholder="Không gán dự án"
          options={[
            { value: '', label: 'Không gán dự án' },
            ...projects.map((p) => ({ value: p._id, label: p.name, subtitle: p.code })),
          ]}
          onSelect={setImportProjectId}
        />
        <View style={styles.listFlat}>
          {importPreview?.map((item) => (
            <View key={item.row} style={styles.cleanRow}>
              <View style={styles.cleanRowBody}>
                <Text style={styles.rowTitle}>Dòng {item.row}: {item.worker.fullName || 'Thiếu tên'}</Text>
                <Text style={item.error ? styles.errorInline : styles.subMeta}>
                  {item.error || `${item.worker.phone}${item.worker.partnerCode ? ` · Đối tác ${item.worker.partnerCode}` : ''}`}
                </Text>
                {item.worker.email || item.worker.idCard || item.worker.address ? (
                  <Text style={styles.subMeta}>{item.worker.email || item.worker.idCard || item.worker.address}</Text>
                ) : null}
              </View>
            </View>
          ))}
        </View>
      </View>
    </FullScreenFormModal>

    {/* Create / Edit Project Full-Screen Form (HR primitives) */}
    <FullScreenFormModal
      visible={projectModal}
      title={editingProject ? 'Chỉnh sửa dự án' : 'Tạo dự án mới'}
      cancelLabel="Hủy"
      onSave={canManage ? () => void saveProjectForm() : undefined}
      saveLabel="Lưu"
      saving={busy}
      onClose={() => setProjectModal(false)}
    >
      <View>
        <HrFormSectionTitle title="Thông tin dự án" />
        <HrFormInputRow label="Mã dự án *" value={projectForm.code} onChangeText={(value) => setProjectForm((current) => ({ ...current, code: value }))} placeholder="VD: DA-001" />
        <HrFormInputRow label="Tên dự án *" value={projectForm.name} onChangeText={(value) => setProjectForm((current) => ({ ...current, name: value }))} placeholder="Nhập tên dự án" />
        <HrFormInputRow label="Số lao động tối đa" value={String(projectForm.quota)} onChangeText={(value) => setProjectForm((current) => ({ ...current, quota: Number(value.replace(/\D/g, '')) || 0 }))} keyboardType="number-pad" placeholder="0 = không giới hạn" />
        <HrFormInputRow label="Địa điểm" value={projectForm.location || ''} onChangeText={(value) => setProjectForm((current) => ({ ...current, location: value }))} placeholder="Địa chỉ triển khai" />
        <HrFormSelectRow
          label="Trạng thái"
          value={projectForm.status}
          options={[
            { value: 'planned', label: 'Sắp triển khai' },
            { value: 'active', label: 'Đang hoạt động' },
            { value: 'completed', label: 'Hoàn thành' },
          ]}
          onSelect={(value) => setProjectForm((current) => ({ ...current, status: value as WorkerProjectInput['status'] }))}
          last
        />

        <HrFormSectionTitle title="Lịch làm việc & GPS" style={{ marginTop: 18 }} />
        <HrFormDateRow label="Từ ngày" mode="date" value={projectForm.startDate} onChange={(value) => setProjectForm((current) => ({ ...current, startDate: value }))} placeholder="Chọn ngày bắt đầu" />
        <HrFormDateRow label="Đến ngày" mode="date" value={projectForm.endDate} onChange={(value) => setProjectForm((current) => ({ ...current, endDate: value }))} placeholder="Chọn ngày kết thúc" />
        <HrFormDateRow label="Giờ bắt đầu" mode="time" value={projectForm.startTime} onChange={(value) => setProjectForm((current) => ({ ...current, startTime: value }))} placeholder="Chọn giờ bắt đầu" />
        <HrFormDateRow label="Giờ kết thúc" mode="time" value={projectForm.endTime} onChange={(value) => setProjectForm((current) => ({ ...current, endTime: value }))} placeholder="Chọn giờ kết thúc" />
        <HrFormCustomRow label="Ngày làm trong tuần">
          <View style={[styles.chips, { marginTop: 4 }]}>
            {['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'].map((label, day) => (
              <Chip key={day} label={label} selected={projectForm.daysOfWeek.includes(day)} onPress={() => setProjectForm((current) => ({ ...current, daysOfWeek: current.daysOfWeek.includes(day) ? current.daysOfWeek.filter((value) => value !== day) : [...current.daysOfWeek, day].sort() }))} />
            ))}
          </View>
        </HrFormCustomRow>
        <HrFormSwitchRow
          label="Chấm công theo vị trí GPS"
          subtitle="Giới hạn phạm vi quét QR theo tọa độ"
          value={Boolean(projectForm.geoLocation)}
          onValueChange={(enabled) => {
            if (enabled) {
              setProjectForm((current) => ({ ...current, geoLocation: current.geoLocation ?? { latitude: 0, longitude: 0, radiusMeters: 100 } }));
              void fetchCurrentProjectGps();
            } else {
              setProjectGpsStatus(null);
              setProjectForm((current) => ({ ...current, geoLocation: null }));
            }
          }}
        />
        {projectForm.geoLocation ? (
          <>
            <HrFormCustomRow label="Tọa độ GPS">
              <Pressable
                disabled={locatingProjectGps}
                onPress={() => void fetchCurrentProjectGps()}
                style={({ pressed }) => [{
                  flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
                  marginTop: 6, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 10,
                  backgroundColor: locatingProjectGps ? '#DBEAFE' : '#EFF6FF',
                  borderWidth: 1, borderColor: locatingProjectGps ? '#93C5FD' : '#BFDBFE',
                  transform: [{ scale: pressed ? 0.98 : 1 }],
                }]}
              >
                {locatingProjectGps ? (
                  <BrandLoader size={16} />
                ) : (
                  <MapPin size={15} color={colors.primary} />
                )}
                <Text style={{ fontSize: 13.5, fontWeight: '600', color: colors.primary }}>
                  {locatingProjectGps ? 'Đang lấy vị trí hiện tại...' : 'Lấy vị trí hiện tại'}
                </Text>
              </Pressable>
              {projectGpsStatus ? (
                <Text
                  style={{
                    marginTop: 6,
                    fontSize: 12.5,
                    fontWeight: '500',
                    color: projectGpsStatus.type === 'success' ? '#16A34A' : '#DC2626',
                  }}
                >
                  {projectGpsStatus.message}
                </Text>
              ) : null}
            </HrFormCustomRow>
            <HrFormInputRow label="Vĩ độ (Latitude)" value={String(projectForm.geoLocation.latitude)} onChangeText={(value) => setProjectForm((current) => ({ ...current, geoLocation: current.geoLocation ? { ...current.geoLocation, latitude: Number(value) || 0 } : null }))} keyboardType="decimal-pad" />
            <HrFormInputRow label="Kinh độ (Longitude)" value={String(projectForm.geoLocation.longitude)} onChangeText={(value) => setProjectForm((current) => ({ ...current, geoLocation: current.geoLocation ? { ...current.geoLocation, longitude: Number(value) || 0 } : null }))} keyboardType="decimal-pad" />
            <HrFormInputRow label="Bán kính cho phép (m)" value={String(projectForm.geoLocation.radiusMeters)} onChangeText={(value) => setProjectForm((current) => ({ ...current, geoLocation: current.geoLocation ? { ...current.geoLocation, radiusMeters: Number(value) || 0 } : null }))} keyboardType="number-pad" />
          </>
        ) : null}
        <HrFormInputRow label="Ghi chú" value={projectForm.note || ''} onChangeText={(value) => setProjectForm((current) => ({ ...current, note: value }))} placeholder="Ghi chú dự án..." multiline last />
      </View>
    </FullScreenFormModal>

    {/* Project Detail Full-Screen Modal (HR clean style + overflow menu) */}
    <FullScreenFormModal
      visible={projectDetail !== null}
      title={projectDetail?.name || 'Chi tiết dự án'}
      onClose={() => setProjectDetail(null)}
      menuItems={
        projectDetail
          ? [
              {
                key: 'attendance',
                label: 'Chấm công & Điểm danh QR',
                icon: <Clock size={16} color={colors.ink} />,
                onPress: () => void openAttendance(projectDetail),
              },
              ...(canManage
                ? [
                    {
                      key: 'qr',
                      label: 'Tạo mã QR chấm công',
                      icon: <QrCode size={16} color={colors.primary} />,
                      onPress: () => void openProjectQr(projectDetail),
                    },
                    {
                      key: 'add-worker',
                      label: 'Thêm lao động',
                      icon: <UserPlus size={16} color={colors.ink} />,
                      onPress: openProjectWorkerPicker,
                    },
                    {
                      key: 'edit',
                      label: 'Chỉnh sửa dự án',
                      icon: <Pencil size={16} color={colors.ink} />,
                      onPress: () => openProjectEdit(projectDetail),
                    },
                    {
                      key: 'delete',
                      label: 'Xóa dự án',
                      icon: <Trash2 size={16} color="#DC2626" />,
                      destructive: true,
                      onPress: () => confirmProjectDelete(projectDetail),
                    },
                  ]
                : []),
            ]
          : undefined
      }
    >
      {projectDetail ? (
        <View>
          <Detail label="Mã dự án" value={projectDetail.code} />
          <Detail label="Trạng thái" value={projectStatusLabel(projectDetail.status)} />
          <Detail label="Địa điểm" value={projectDetail.location} />
          <Detail label="Thời gian" value={`${formatViDate(projectDetail.startDate)} – ${formatViDate(projectDetail.endDate)}`} />
          <Detail label="Khung giờ" value={`${projectDetail.startTime} – ${projectDetail.endTime}`} />
          <Detail label="Sức chứa" value={`${projectDetail.workerIds.length}/${projectDetail.quota || '∞'} lao động`} />
          <Detail label="Ngày làm" value={projectDetail.daysOfWeek.map((day) => ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'][day]).join(', ')} />
          {projectDetail.geoLocation ? (
            <Detail label="Vùng GPS" value={`${projectDetail.geoLocation.latitude}, ${projectDetail.geoLocation.longitude} (${projectDetail.geoLocation.radiusMeters}m)`} />
          ) : null}
          {projectDetail.note ? (
            <View style={styles.detailBlock}>
              <Text style={styles.detailLabel}>Ghi chú</Text>
              <Text style={styles.detailParagraph}>{projectDetail.note}</Text>
            </View>
          ) : null}

          <View style={styles.detailSectionHeader}>
            <Text style={styles.section}>Lao động trong dự án ({projectDetail.workerIds.length})</Text>
            {canManage ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Thêm lao động vào dự án"
                onPress={openProjectWorkerPicker}
                hitSlop={8}
                style={({ pressed }) => [styles.detailAddIconBtn, pressed && { opacity: 0.7 }]}
              >
                <UserPlus size={17} strokeWidth={1.9} color={colors.primary} />
              </Pressable>
            ) : null}
          </View>
          {projectDetail.workerIds.length > 0 ? (
            <View style={styles.detailList}>
              {projectDetail.workerIds.map((id) => {
                const worker = workers.find((item) => item._id === id);
                return (
                  <View key={id} style={styles.detailMemberRow}>
                    <View style={[styles.avatarCircle, { width: 32, height: 32, borderRadius: 16 }]}>
                      <Text style={[styles.avatarCircleText, { fontSize: 11 }]}>{getInitials(worker?.fullName || id)}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowTitle}>{worker?.fullName || id}</Text>
                      {worker?.phone ? <Text style={styles.subMeta}>{worker.phone}</Text> : null}
                    </View>
                    {canManage ? (
                      <Pressable accessibilityRole="button" accessibilityLabel={`Gỡ ${worker?.fullName || 'lao động'} khỏi dự án`} disabled={busy} onPress={() => confirmDetachWorker(projectDetail, id)} hitSlop={8}>
                        <X size={16} color="#DC2626" />
                      </Pressable>
                    ) : null}
                  </View>
                );
              })}
            </View>
          ) : <Empty compact text="Chưa có lao động trong dự án." />}
        </View>
      ) : null}
    </FullScreenFormModal>

    <Modal visible={projectWorkerPicker} transparent statusBarTranslucent animationType="slide" onRequestClose={() => setProjectWorkerPicker(false)}>
      <Pressable style={styles.sheetBackdrop} onPress={() => setProjectWorkerPicker(false)}>
        <Pressable style={[styles.sheetModal, { paddingBottom: sheetBottomPad }]} onPress={() => {}}>
          <View style={styles.sheetHandle} />
          <Text style={styles.sheetTitle}>Thêm lao động vào dự án</Text>
          <View style={[styles.searchRow, { marginTop: 8 }]}>
            <View style={styles.search}>
              <Search size={16} strokeWidth={1.6} color="#94A3B8" />
              <TextInput
                accessibilityLabel="Tìm lao động để thêm vào dự án"
                value={projectWorkerSearch}
                onChangeText={setProjectWorkerSearch}
                placeholder="Tìm tên, điện thoại hoặc email..."
                placeholderTextColor="#94A3B8"
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="search"
                style={styles.searchInput}
              />
              {projectWorkerSearch ? (
                <Pressable accessibilityRole="button" accessibilityLabel="Xóa tìm kiếm lao động" onPress={() => setProjectWorkerSearch('')} hitSlop={8}>
                  <X size={16} color={colors.ink} />
                </Pressable>
              ) : null}
            </View>
          </View>
          <ScrollView style={{ maxHeight: 380 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}>
            {filteredProjectWorkers.length > 0 ? (
              filteredProjectWorkers.map((worker) => {
                const checked = projectWorkerSelection.includes(worker._id);
                return (
                  <Pressable key={worker._id} onPress={() => setProjectWorkerSelection((current) => current.includes(worker._id) ? current.filter((id) => id !== worker._id) : [...current, worker._id])} style={[styles.filterSheetRow, checked && styles.sheetRowActive]}>
                    <View style={[styles.checkbox, checked && styles.checkboxSelected, { marginRight: 10 }]}>
                      {checked ? <Check color={colors.white} size={13} /> : null}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.filterSheetRowText}>{worker.fullName}</Text>
                      {worker.phone ? <Text style={styles.sheetRowSub}>{worker.phone}</Text> : null}
                    </View>
                  </Pressable>
                );
              })
            ) : <Empty compact text={availableProjectWorkers.length ? 'Không tìm thấy lao động phù hợp.' : 'Không còn lao động khả dụng để thêm.'} />}
          </ScrollView>
          <View style={{ marginTop: 12 }}>
            <Pressable
              disabled={!projectWorkerSelection.length || busy}
              onPress={() => void saveProjectWorkers()}
              style={[styles.primaryFullBtn, (!projectWorkerSelection.length || busy) && styles.disabled]}
            >
              <Text style={styles.primaryFullBtnText}>Thêm {projectWorkerSelection.length} lao động</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>

    <FullScreenFormModal
      visible={attendanceProject !== null}
      title={qrOnly ? 'Mã QR chấm công' : `Chấm công · ${attendanceProject?.code || ''}`}
      onClose={() => void closeAttendance()}
      scrollable={!qrOnly}
    >
      {qrOnly ? (
        <View style={styles.qrContent}>
          {qrSession ? (
            <QRCode value={qrSession.checkinUrl} size={240} backgroundColor={colors.white} color={colors.ink} />
          ) : busy ? (
            <CenteredPageLoader />
          ) : error ? (
            <PopupError error={error} />
          ) : (
            <Text style={styles.muted}>Mã QR đã hết hạn. Mở lại để tạo mã mới.</Text>
          )}
        </View>
      ) : (
      <View style={{ gap: 12 }}>
        {error ? <PopupError error={error} /> : null}
        <Text style={styles.section}>Chấm công thủ công</Text>
        <View style={styles.detailList}>
          {attendanceProject?.workerIds.map((workerId) => {
            const worker = workers.find((item) => item._id === workerId);
            const markState = manualAttendanceState(attendance, workerId, today());
            return (
              <View key={workerId} style={styles.detailMemberRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>{worker?.fullName || workerId}</Text>
                  <Text style={styles.subMeta}>{worker?.phone || 'Chưa có số điện thoại'}</Text>
                </View>
                <Action label={markState === 'completed' ? 'Đã chấm đủ' : markState === 'check-out' ? 'Chấm giờ ra' : 'Chấm giờ vào'} onPress={() => void manualMarkAttendance(workerId)} disabled={!canManage || busy || markState === 'completed'} />
              </View>
            );
          })}
        </View>
        <Text style={styles.section}>Lịch sử chấm công</Text>
        {attendance.length > 0 ? (
          <View style={styles.detailList}>
            {attendance.map((item) => (
              <Pressable key={item._id} disabled={!canManage} onPress={() => openAttendanceEdit(item)} style={styles.detailMemberRow}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.rowTitle}>{workers.find((worker) => worker._id === item.workerId)?.fullName || item.workerId} · {formatViDate(item.date)}</Text>
                  <Text style={styles.subMeta}>Vào {formatAttendanceTime(item.checkIn?.time)} · Ra {formatAttendanceTime(item.checkOut?.time)} · {attendanceLabel(item.status)} · {item.workedMinutes ?? 0} phút</Text>
                </View>
                {canManage ? <Pencil size={15} color={colors.primary} /> : null}
              </Pressable>
            ))}
          </View>
        ) : <Empty compact text="Không có dữ liệu chấm công trong khoảng ngày." />}
      </View>
      )}
    </FullScreenFormModal>

    <FullScreenFormModal
      visible={attendanceEdit !== null}
      title="Điều chỉnh chấm công"
      cancelLabel="Hủy"
      onSave={() => void saveAttendanceEdit()}
      saveLabel="Lưu"
      saving={busy}
      onClose={() => setAttendanceEdit(null)}
    >
      <View>
        <HrFormSectionTitle title="Giờ chấm công" />
        <HrFormInputRow label="Giờ vào" value={attendanceCheckIn} onChangeText={setAttendanceCheckIn} placeholder="VD: 08:00" />
        <HrFormInputRow label="Giờ ra" value={attendanceCheckOut} onChangeText={setAttendanceCheckOut} placeholder="VD: 17:00" />
        <HrFormInputRow label="Ghi chú" value={attendanceNote} onChangeText={setAttendanceNote} placeholder="Lý do điều chỉnh..." multiline last />
      </View>
    </FullScreenFormModal>

    {/* Contract Detail Full-Screen Modal (NEW — HR clean style + overflow menu) */}
    <FullScreenFormModal
      visible={contractDetail !== null}
      title="Chi tiết hợp đồng"
      onClose={() => setContractDetail(null)}
      menuItems={
        contractDetail
          ? [
              {
                key: 'history',
                label: 'Lịch sử hợp đồng',
                icon: <History size={16} color={colors.ink} />,
                onPress: () => {
                  const target = contractDetail;
                  setContractDetail(null);
                  void showContractHistory(target);
                },
              },
              ...(canManage
                ? [
                    {
                      key: 'renew',
                      label: 'Gia hạn hợp đồng',
                      icon: <RefreshCw size={16} color={colors.primary} />,
                      onPress: () => openContractRenew(contractDetail),
                    },
                    {
                      key: 'edit',
                      label: 'Chỉnh sửa hợp đồng',
                      icon: <Pencil size={16} color={colors.ink} />,
                      onPress: () => openContractEdit(contractDetail),
                    },
                    {
                      key: 'delete',
                      label: 'Xóa hợp đồng',
                      icon: <Trash2 size={16} color="#DC2626" />,
                      destructive: true,
                      onPress: () => confirmContractDelete(contractDetail),
                    },
                  ]
                : []),
            ]
          : undefined
      }
    >
      {contractDetail ? (
        <View>
          <Detail label="Mã hợp đồng" value={contractDetail.code} />
          <Detail label="Người lao động" value={workers.find((w) => w._id === contractDetail.workerId)?.fullName || contractDetail.workerId} />
          <Detail label="Khách hàng / Đơn vị" value={contractDetail.clientName} />
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Trạng thái</Text>
            <View style={styles.statusInline}>
              <Text style={[styles.statusInlineText, { color: contractStatusColor(contractDetail.status) }]}>
                {contractStatusLabel(contractDetail.status)}
              </Text>
            </View>
          </View>
          <Detail label="Ngày bắt đầu" value={formatViDate(contractDetail.startDate)} />
          <Detail label="Ngày kết thúc" value={formatViDate(contractDetail.endDate)} />
          {contractDetail.alertLevel ? (
            <Detail label="Cảnh báo" value={contractDetail.alertLevel === 'expiring' ? 'Sắp hết hạn' : 'Đã hết hạn'} />
          ) : null}
          {contractDetail.note ? (
            <View style={styles.detailBlock}>
              <Text style={styles.detailLabel}>Ghi chú</Text>
              <Text style={styles.detailParagraph}>{contractDetail.note}</Text>
            </View>
          ) : null}
        </View>
      ) : null}
    </FullScreenFormModal>

    {/* Create / Edit / Renew Contract Full-Screen Form (HR primitives) */}
    <FullScreenFormModal
      visible={contractModal !== null}
      title={contractModal === 'renew' ? 'Gia hạn hợp đồng' : contractModal === 'edit' ? 'Chỉnh sửa hợp đồng' : 'Tạo hợp đồng'}
      cancelLabel="Hủy"
      onSave={canManage ? () => void saveContractForm() : undefined}
      saveLabel={contractModal === 'renew' ? 'Gia hạn' : 'Lưu'}
      saving={busy}
      onClose={() => setContractModal(null)}
    >
      <View>
        <HrFormSectionTitle title="Thông tin hợp đồng" />
        <HrFormSelectRow
          label="Người lao động *"
          value={contractForm.workerId || ''}
          placeholder={contractModal === 'create' && contractWorkersAvailable.length === 0 ? 'Không còn lao động đủ điều kiện' : 'Chọn người lao động'}
          disabled={contractModal === 'edit' || contractModal === 'renew' || (contractModal === 'create' && contractWorkersAvailable.length === 0)}
          options={contractWorkersAvailable.map((worker) => ({
            value: worker._id,
            label: worker.fullName,
            subtitle: worker.phone || undefined,
          }))}
          onSelect={(value) => setContractForm((current) => ({ ...current, workerId: value }))}
        />
        <HrFormInputRow label="Mã hợp đồng *" value={contractForm.code} onChangeText={(value) => setContractForm((current) => ({ ...current, code: value }))} placeholder="VD: HD-2026-001" />
        <HrFormInputRow label="Khách hàng / Đơn vị sử dụng *" value={contractForm.clientName} onChangeText={(value) => setContractForm((current) => ({ ...current, clientName: value }))} placeholder="Nhập tên đơn vị" />
        <HrFormDateRow label="Ngày bắt đầu" mode="date" value={contractForm.startDate} onChange={(value) => setContractForm((current) => ({ ...current, startDate: value }))} placeholder="Chọn ngày bắt đầu" />
        <HrFormDateRow label="Ngày kết thúc" mode="date" value={contractForm.endDate} onChange={(value) => setContractForm((current) => ({ ...current, endDate: value }))} placeholder="Chọn ngày kết thúc" />
        <HrFormInputRow label="Ghi chú" value={contractForm.note || ''} onChangeText={(value) => setContractForm((current) => ({ ...current, note: value }))} placeholder="Ghi chú hợp đồng..." multiline last />
      </View>
    </FullScreenFormModal>

    <FullScreenFormModal
      visible={contractHistory !== null}
      title="Lịch sử hợp đồng"
      onClose={() => setContractHistory(null)}
    >
      {contractHistory?.length ? (
        <View style={styles.listFlat}>
          {contractHistory.map((item) => {
            const stColor = contractStatusColor(item.status);
            return (
              <View key={item._id} style={styles.cleanRow}>
                <View style={styles.cleanRowBody}>
                  <Text style={styles.rowTitle}>{item.code} · Kỳ {item.sequence}</Text>
                  <Text style={styles.subMeta}>{formatViDate(item.startDate)} – {formatViDate(item.endDate)}</Text>
                  <Text style={styles.subMeta}>{item.clientName}</Text>
                  <View style={styles.statusInline}>
                    <Text style={[styles.statusInlineText, { color: stColor }]}>{contractStatusLabel(item.status)}</Text>
                  </View>
                </View>
              </View>
            );
          })}
        </View>
      ) : <Empty compact text="Chưa có lịch sử hợp đồng." />}
    </FullScreenFormModal>

    <FullScreenFormModal
      visible={notificationModal}
      title="Gửi thông báo"
      cancelLabel="Hủy"
      onSave={notificationTitle.trim() && notificationContent.trim() ? () => void sendNotification() : undefined}
      saveLabel="Gửi"
      saving={busy}
      onClose={() => { setNotificationModal(false); setNotificationError(''); }}
    >
      <View>
        <HrFormSectionTitle title="Nội dung thông báo" />
        <HrFormInputRow label="Tiêu đề *" value={notificationTitle} onChangeText={(value) => { setNotificationTitle(value); setNotificationError(''); }} placeholder="Nhập tiêu đề thông báo" maxLength={120} />
        <HrFormInputRow label="Nội dung *" value={notificationContent} onChangeText={(value) => { setNotificationContent(value); setNotificationError(''); }} placeholder="Nhập nội dung thông báo" multiline maxLength={4000} last />
        {notificationError ? <PopupError error={notificationError} /> : null}
      </View>
    </FullScreenFormModal>
  </View>;
}

function projectStatusLabel(value: string) { return ({ planned: 'Sắp triển khai', active: 'Đang hoạt động', completed: 'Hoàn thành' } as Record<string, string>)[value] || value; }
function attendanceLabel(value: string) { return ({ present: 'Có mặt', late: 'Đi muộn', 'left-early': 'Về sớm', 'late-left-early': 'Muộn, về sớm', 'missing-checkout': 'Thiếu giờ ra' } as Record<string, string>)[value] || value; }
function Action({ label, icon, onPress, disabled = false, danger = false, primary = false }: { label: string; icon?: ReactNode; onPress: () => void; disabled?: boolean; danger?: boolean; primary?: boolean }) { return <Pressable disabled={disabled} onPress={onPress} style={[styles.action, primary && styles.primaryButton, danger && styles.dangerButton, disabled && styles.disabled]}>{icon}<Text style={[styles.actionText, primary && styles.primaryText, danger && styles.dangerText]}>{label}</Text></Pressable>; }
function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) { return <Pressable onPress={onPress} style={[styles.chip, selected && styles.chipSelected]}><Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text></Pressable>; }
function Detail({ label, value }: { label: string; value?: string | null }) { return <View style={styles.detailRow}><Text style={styles.detailLabel}>{label}</Text><Text style={styles.detailValue}>{value || '—'}</Text></View>; }
function Loading() { return <CenteredPageLoader />; }
function Empty({ text, compact = false }: { text: string; compact?: boolean }) { return <View style={compact ? styles.emptyCompact : styles.center}><IgenWorkerEmptyState message={text} compact={compact} /></View>; }

const styles = StyleSheet.create({
  topZoneBackdrop: { position: 'absolute', top: 0, left: 0, right: 0, height: 78, overflow: 'hidden' },
  headerBranchBtn: { paddingVertical: 4, paddingLeft: 4, maxWidth: 190 },
  branchBtnContent: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  branchBtnText: { color: colors.ink, fontSize: 13, fontWeight: '700', flexShrink: 1 },
  container: { flex: 1, backgroundColor: colors.white },
  content: { paddingHorizontal: 14, paddingTop: 2, paddingBottom: 28, backgroundColor: colors.white },
  switcherBarWrap: { marginHorizontal: 14, marginTop: 4, marginBottom: 10 },
  companySelect: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 6 },
  companyName: { color: '#111827', fontSize: 12.5, fontWeight: '600' },

  /* Top inline filter & action bar (matches HrLeavesPanel / HrWorkflowsPanel) */
  topInlineBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 8 },
  topTriggerBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4, flexShrink: 1 },
  topTriggerText: { color: colors.ink, fontSize: 14, fontWeight: '500', flexShrink: 1 },
  topActionBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 4, paddingHorizontal: 2 },
  topActionText: { color: colors.ink, fontSize: 13, fontWeight: '500' },

  /* Search pill (matches HR searchField) */
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  search: { height: 40, flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, borderWidth: 1, borderColor: '#DCE5F2', borderRadius: 99, backgroundColor: '#F6F8FC' },
  searchInput: { flex: 1, minWidth: 0, color: '#111827', fontSize: 13.5, paddingVertical: 0 },

  /* Subtle 1-line inline bars (contract alert summary & bulk selection) */
  alertInlineLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingVertical: 6, paddingHorizontal: 2, marginBottom: 4 },
  alertInlineText: { color: '#475569', fontSize: 12.5, fontWeight: '400' },
  alertInlineToggle: { color: '#000000', fontSize: 12, fontWeight: '400' },
  selectionBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: -14, paddingVertical: 10, paddingHorizontal: 16, backgroundColor: '#F8FAFC', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#EEF2F7' },
  selectionSelectAllBtn: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  selectionBarText: { color: colors.ink, fontSize: 13.5, fontWeight: '400' },
  selectionDeleteText: { color: '#DC2626', fontSize: 13, fontWeight: '400' },

  /* Clean HR hairline list rows (matches HrLeavesPanel) */
  listFlat: { marginHorizontal: -14, backgroundColor: colors.white, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#EEF2F7' },
  cleanRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, backgroundColor: colors.white, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#EEF2F7', paddingHorizontal: 16, paddingVertical: 13 },
  cleanRowPressed: { backgroundColor: '#F8FAFC' },
  avatarCircle: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#EFF6FF', alignItems: 'center', justifyContent: 'center', marginTop: 1, flexShrink: 0 },
  avatarCircleText: { color: colors.primary, fontSize: 13, fontWeight: '600' },
  cleanRowBody: { flex: 1, minWidth: 0, gap: 3 },
  cleanTitleLine: { fontSize: 14 },
  rowTitle: { color: '#0F172A', fontSize: 14.5, fontWeight: '600' },
  rowKindMuted: { color: '#64748B', fontSize: 13, fontWeight: '400' },
  subMeta: { color: '#64748B', fontSize: 12.5, fontWeight: '400', flexShrink: 1 },
  reasonText: { color: '#475569', fontSize: 13, fontWeight: '400', lineHeight: 18 },
  statusInline: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 0, marginTop: 1 },
  statusInlineText: { fontSize: 12, fontWeight: '400' },
  projectStatusText: { fontSize: 12.5, fontWeight: '400', marginTop: 1 },

  /* Bottom sheets (matches HR sheets) */
  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.35)', justifyContent: 'flex-end' },
  sheetModal: { backgroundColor: colors.white, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 18, paddingTop: 10, maxHeight: '78%' },
  filterSheetModal: { backgroundColor: colors.white, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 10, maxHeight: '82%' },
  filterSheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingBottom: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#EEF2F7' },
  filterHeaderSide: { minWidth: 58 },
  filterSheetTitle: { color: '#0F172A', fontSize: 16, fontWeight: '600', textAlign: 'center', flex: 1 },
  filterHeaderReset: { color: '#DC2626', fontSize: 14.5, fontWeight: '500' },
  filterHeaderResetMuted: { color: '#CBD5E1' },
  filterHeaderDone: { color: colors.primary, fontSize: 14.5, fontWeight: '600' },
  filterSheetBody: { paddingHorizontal: 18, paddingTop: 4, paddingBottom: 8 },
  filterBlock: { paddingVertical: 12, gap: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#EEF2F7' },
  filterFieldLabel: { color: '#6B7280', fontSize: 12.5, fontWeight: '400' },
  filterGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  filterTile: { width: '48.5%', minHeight: 42, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: '#E2E8F0', backgroundColor: '#F8FAFC', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  filterTileActive: { backgroundColor: '#EFF6FF', borderColor: colors.primary },
  filterTileText: { color: '#334155', fontSize: 13.5, fontWeight: '400', flexShrink: 1 },
  filterTileTextActive: { color: colors.primary, fontWeight: '600' },
  sheetHandle: { width: 38, height: 4, borderRadius: 99, backgroundColor: '#D6DFEC', alignSelf: 'center', marginBottom: 12 },
  sheetTitle: { color: '#111827', fontSize: 16, fontWeight: '600', marginBottom: 4 },
  sheetRow: { flexDirection: 'row', alignItems: 'center', padding: 11, borderRadius: 14, gap: 12, marginBottom: 6 },
  sheetRowActive: { backgroundColor: '#F0F6FF' },
  sheetRowTitle: { color: '#111827', fontSize: 13.5, fontWeight: '600' },
  sheetRowSub: { color: '#6B7280', fontSize: 11, marginTop: 2 },
  filterSheetRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 13, borderRadius: 12, marginBottom: 4 },
  filterSheetRowText: { color: colors.ink, fontSize: 14.5, fontWeight: '400' },
  filterSheetRowTextActive: { color: colors.primary, fontWeight: '500' },
  toolSheetRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#EEF2F7' },
  toolSheetRowText: { color: '#111827', fontSize: 14.5, fontWeight: '500' },

  /* Form & Detail primitives (matches HrFormFields & HrLeavesPanel) */
  formSelectPressRow: { paddingVertical: 12, gap: 5, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#EEF2F7' },
  formSelectLabel: { color: '#6B7280', fontSize: 12.5, fontWeight: '400' },
  formSelectValRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  formSelectValText: { flex: 1, color: '#111827', fontSize: 15, fontWeight: '500', paddingVertical: 2 },
  detailHero: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingBottom: 14, marginBottom: 2, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#EEF2F7' },
  detailHeroTitle: { color: '#0F172A', fontSize: 17, fontWeight: '600' },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#EEF2F7' },
  detailLabel: { color: '#64748B', fontSize: 13, fontWeight: '400' },
  detailValue: { color: '#111827', fontSize: 13.5, fontWeight: '500', textAlign: 'right', flexShrink: 1 },
  detailBlock: { gap: 6, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#EEF2F7' },
  detailParagraph: { color: '#111827', fontSize: 13.5, lineHeight: 20 },
  detailSectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 16, marginBottom: 6 },
  detailAddIconBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#EFF6FF', alignItems: 'center', justifyContent: 'center' },
  inlineLinkText: { color: colors.primary, fontSize: 13, fontWeight: '600' },
  detailList: { borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#EEF2F7' },
  detailMemberRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#EEF2F7' },

  /* Shared controls */
  primaryFullBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: colors.primary, minHeight: 46, borderRadius: 12, paddingHorizontal: 16 },
  primaryFullBtnText: { color: colors.white, fontSize: 14, fontWeight: '600' },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 99, backgroundColor: colors.white, borderWidth: StyleSheet.hairlineWidth, borderColor: '#E5EAF2' },
  chipSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { color: '#6B7280', fontSize: 12, fontWeight: '500' },
  chipTextSelected: { color: colors.white, fontWeight: '600' },
  card: { padding: 14, gap: 6, borderWidth: StyleSheet.hairlineWidth, borderColor: '#E5EAF2', borderRadius: 12, backgroundColor: colors.white },
  qrContent: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  cardTitle: { color: '#111827', fontSize: 14, fontWeight: '600' },
  heading: { color: '#111827', fontSize: 15, fontWeight: '700' },
  section: { marginTop: 4, color: '#111827', fontSize: 13.5, fontWeight: '600' },
  muted: { color: '#6B7280', fontSize: 12.5, fontWeight: '400', lineHeight: 18 },
  cardActions: { flexDirection: 'row', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  action: { minHeight: 34, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: '#E5EAF2', borderRadius: 9, backgroundColor: '#F6F8FC' },
  actionText: { color: colors.primary, fontSize: 12, fontWeight: '600' },
  primaryButton: { borderColor: colors.primary, backgroundColor: colors.primary },
  primaryText: { color: colors.white },
  dangerButton: { borderColor: '#FECACA', backgroundColor: '#FFF1F0' },
  dangerText: { color: '#B42318' },
  disabled: { opacity: 0.45 },
  errorInline: { color: '#DC2626', fontSize: 12.5, fontWeight: '500' },
  checkbox: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 6 },
  checkboxSelected: { borderColor: colors.primary, backgroundColor: colors.primary },
  center: { flex: 1, minHeight: 320, alignItems: 'center', justifyContent: 'center', padding: 24, paddingBottom: 160, gap: 8 },
  emptyCompact: { alignItems: 'center', justifyContent: 'center', paddingVertical: 12 },
});
