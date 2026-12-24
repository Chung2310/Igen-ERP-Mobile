import { CenteredPageLoader } from '@/components/BrandLoader';
import { openFilePreview } from '@/components/FilePreviewHost';
import { PopupError } from '@/components/PopupError';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  BriefcaseBusiness,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  ExternalLink,
  MapPin,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
  X,
  XCircle,
} from 'lucide-react-native';
import { Card } from '@/components/Card';
import { AnimatedFilterContent, SlidingSegmentBar } from '@/components/CenteringChipBar';
import { IgenHrEmptyState } from '@/components/EmptyStateIllustration';
import { FullScreenFormModal } from '@/components/FullScreenFormModal';
import { HrApproveIcon, HrEditIcon, HrRejectIcon, HrScheduleIcon, HrTrashIcon } from '@/features/hr/components/HrActionIcons';
import {
  HrFormCustomRow,
  HrFormDateRow,
  HrFormInputRow,
  HrFormSectionTitle,
  HrFormSelectRow,
} from '@/features/hr/components/HrFormFields';
import { HrFab } from '@/features/hr/components/HrFab';
import { InlineCvPreview } from '@/features/hr/components/InlineCvPreview';
import { showHrConfirm } from '@/features/hr/components/HrConfirmModal';
import {
  changeRecruitmentJobStatus,
  createRecruitmentApplicant,
  createRecruitmentInterview,
  createRecruitmentJob,
  deleteRecruitmentApplicant,
  deleteRecruitmentInterview,
  deleteRecruitmentJob,
  getRecruitmentPipeline,
  listHrDepartments,
  listHrEmployees,
  listRecruitmentApplicantHistory,
  listRecruitmentApplicants,
  listRecruitmentInterviews,
  listRecruitmentJobs,
  transitionRecruitmentApplicant,
  updateRecruitmentApplicant,
  updateRecruitmentInterview,
  updateRecruitmentJob,
} from '@/features/hr/hrApi';
import type {
  HrDepartment,
  HrEmployee,
  HrRecruitmentApplicant,
  HrRecruitmentHistory,
  HrRecruitmentInterview,
  HrRecruitmentJob,
  HrRecruitmentJobStatus,
  HrRecruitmentPipeline,
} from '@/features/hr/types';
import { formatCompactMoney, getTodayKey } from '@/features/overview/overviewPeriod';
import { colors } from '@/theme/colors';

type RecruitmentView = 'jobs' | 'applicants' | 'interviews';

const JOB_STATUS_LABELS: Record<string, string> = {
  draft: 'Nháp',
  open: 'Đang tuyển',
  paused: 'Tạm dừng',
  closed: 'Đã đóng',
};

const OUTCOME_LABELS: Record<string, string> = {
  active: 'Đang xử lý',
  hired: 'Đã tuyển',
  rejected: 'Từ chối',
  withdrawn: 'Đã rút hồ sơ',
};

const WORKPLACE_LABELS = {
  onsite: 'Tại văn phòng',
  hybrid: 'Hybrid',
  remote: 'Từ xa',
} as const;

const INTERVIEW_FORMAT_LABELS = {
  onsite: 'Trực tiếp',
  online: 'Online',
  phone: 'Điện thoại',
} as const;

const INTERVIEW_STATUS_LABELS = {
  scheduled: 'Đã lên lịch',
  completed: 'Hoàn thành',
  cancelled: 'Đã hủy',
} as const;

function formatDate(val?: string | null): string | null {
  if (!val) return null;
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return val.slice(0, 10);
  return d.toLocaleDateString('vi-VN');
}

function formatDateTime(val?: string | null): string {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return val;
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function HrRecruitmentPanel({
  companyCode,
  branchId,
  canManage,
}: {
  companyCode?: string;
  branchId?: string;
  canManage: boolean;
}) {
  const insets = useSafeAreaInsets();
  const [view, setView] = useState<RecruitmentView>('jobs');
  const [jobs, setJobs] = useState<HrRecruitmentJob[]>([]);
  const [departments, setDepartments] = useState<HrDepartment[]>([]);
  const [pipeline, setPipeline] = useState<HrRecruitmentPipeline | null>(null);
  const [applicants, setApplicants] = useState<HrRecruitmentApplicant[]>([]);
  const [interviews, setInterviews] = useState<HrRecruitmentInterview[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [jobStatusFilter, setJobStatusFilter] = useState<string>('');
  const [stageFilter, setStageFilter] = useState<string>('');
  const [ivStatusFilter, setIvStatusFilter] = useState<string>('');

  // Job detail & editor
  const [selectedJob, setSelectedJob] = useState<HrRecruitmentJob | null>(null);
  const [jobModalMode, setJobModalMode] = useState<'new' | 'edit' | null>(null);
  const [jobStatusSheetOpen, setJobStatusSheetOpen] = useState(false);
  const [jobDepartmentOpen, setJobDepartmentOpen] = useState(false);
  const [jTitle, setJTitle] = useState('');
  const [jDept, setJDept] = useState('');
  const [jLocation, setJLocation] = useState('');
  const [jHeadcount, setJHeadcount] = useState('1');
  const [jWorkplace, setJWorkplace] = useState<'onsite' | 'hybrid' | 'remote'>('onsite');
  const [jDesc, setJDesc] = useState('');
  const [jReq, setJReq] = useState('');
  const [jBenefits, setJBenefits] = useState('');
  const [jApplicationDeadline, setJApplicationDeadline] = useState('');
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);

  // Applicant detail & create/edit
  const [selectedApp, setSelectedApp] = useState<HrRecruitmentApplicant | null>(null);
  const [appStageSheetOpen, setAppStageSheetOpen] = useState(false);
  const [appHistory, setAppHistory] = useState<HrRecruitmentHistory[]>([]);
  const [transitionNote, setTransitionNote] = useState('');
  const [appModalOpen, setAppModalOpen] = useState(false);
  const [editingApp, setEditingApp] = useState<HrRecruitmentApplicant | null>(null);
  const [aJobId, setAJobId] = useState('');
  const [aDepartment, setADepartment] = useState('');
  const [appDepartmentOpen, setAppDepartmentOpen] = useState(false);
  const [appJobOpen, setAppJobOpen] = useState(false);
  const [aName, setAName] = useState('');
  const [aEmail, setAEmail] = useState('');
  const [aPhone, setAPhone] = useState('');
  const [aBirthDate, setABirthDate] = useState('');
  const [aAddress, setAAddress] = useState('');
  const [aExperience, setAExperience] = useState('');
  const [aEducation, setAEducation] = useState('');
  const [aSkills, setASkills] = useState('');
  const [aExpectedSalary, setAExpectedSalary] = useState('');
  const [aAvailableDate, setAAvailableDate] = useState('');
  const [aSource, setASource] = useState('LinkedIn');
  const [aNotes, setANotes] = useState('');

  // Interview detail / create / update
  const [employees, setEmployees] = useState<HrEmployee[]>([]);
  const [selectedInterview, setSelectedInterview] = useState<HrRecruitmentInterview | null>(null);
  const [ivStatusSheetOpen, setIvStatusSheetOpen] = useState(false);
  const [ivEvalModalOpen, setIvEvalModalOpen] = useState(false);
  const [ivResultDraft, setIvResultDraft] = useState('');
  const [ivNotesDraft, setIvNotesDraft] = useState('');
  const [ivModalOpen, setIvModalOpen] = useState(false);
  const [ivApplicantId, setIvApplicantId] = useState('');
  const [ivDate, setIvDate] = useState(() => getTodayKey());
  const [ivStart, setIvStart] = useState('09:00');
  const [ivEnd, setIvEnd] = useState('10:00');
  const [ivFormat, setIvFormat] = useState<'onsite' | 'online' | 'phone'>('onsite');
  const [ivLocation, setIvLocation] = useState('');
  const [ivLink, setIvLink] = useState('');
  const [ivStatus, setIvStatus] = useState<'scheduled' | 'completed' | 'cancelled'>('scheduled');
  const [ivResult, setIvResult] = useState('');
  const [ivInterviewerIds, setIvInterviewerIds] = useState<string[]>([]);
  const [ivNotes, setIvNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError(null);
      try {
        const [jobList, pipe, appList, ivList, departmentList, employeeList] = await Promise.all([
          listRecruitmentJobs(branchId),
          getRecruitmentPipeline(branchId),
          listRecruitmentApplicants(branchId),
          listRecruitmentInterviews(branchId).catch(() => []),
          companyCode ? listHrDepartments(companyCode).catch(() => []) : Promise.resolve([]),
          companyCode ? listHrEmployees(companyCode, branchId).catch(() => []) : Promise.resolve([]),
        ]);
        setJobs(jobList);
        setDepartments(departmentList.filter((department) => department.isActive !== false));
        setEmployees(employeeList.filter((emp) => (emp as HrEmployee & { isActive?: boolean }).isActive !== false));
        setPipeline(pipe);
        setApplicants(appList);
        setInterviews(ivList);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Không tải được dữ liệu tuyển dụng.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [branchId, companyCode],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const jobMap = useMemo(() => new Map(jobs.map((j) => [j.id, j])), [jobs]);
  const applicantDepartmentOptions = useMemo(() => {
    return [...new Set([
      'Chung',
      ...departments.map((department) => department.name),
      ...jobs.map((job) => job.department || 'Chung'),
      aDepartment,
    ].filter(Boolean))];
  }, [aDepartment, departments, jobs]);
  const applicantJobs = useMemo(() => {
    const openJobs = jobs.filter((job) => job.status === 'open');
    if (!aDepartment) return openJobs;
    const selectedDepartment = aDepartment.trim().toLowerCase();
    return openJobs.filter((job) => (job.department || 'Chung').trim().toLowerCase() === selectedDepartment);
  }, [aDepartment, jobs]);
  const appMap = useMemo(() => new Map(applicants.map((a) => [a.id, a])), [applicants]);
  const stages = useMemo(
    () => (pipeline?.stages || []).filter((s) => s.isActive).sort((a, b) => a.position - b.position),
    [pipeline],
  );
  const stageMap = useMemo(() => new Map(stages.map((s) => [s.id, s])), [stages]);

  const filteredJobs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return jobs.filter((j) => {
      if (jobStatusFilter && j.status !== jobStatusFilter) return false;
      if (!q) return true;
      return (
        j.title.toLowerCase().includes(q) ||
        (j.department || '').toLowerCase().includes(q) ||
        (j.location || '').toLowerCase().includes(q)
      );
    });
  }, [jobStatusFilter, jobs, search]);

  const filteredApplicants = useMemo(() => {
    const q = search.trim().toLowerCase();
    return applicants.filter((a) => {
      if (stageFilter && a.stageId !== stageFilter) return false;
      if (!q) return true;
      return (
        a.fullName.toLowerCase().includes(q) ||
        (a.email || '').toLowerCase().includes(q) ||
        (a.phone || '').toLowerCase().includes(q) ||
        (a.jobId && jobMap.get(a.jobId)?.title.toLowerCase().includes(q))
      );
    });
  }, [applicants, jobMap, search, stageFilter]);

  const filteredInterviews = useMemo(() => {
    const q = search.trim().toLowerCase();
    return interviews.filter((iv) => {
      if (ivStatusFilter && iv.status !== ivStatusFilter) return false;
      if (!q) return true;
      const app = appMap.get(iv.applicantId);
      const job = jobMap.get(iv.jobId);
      return (
        app?.fullName?.toLowerCase().includes(q) ||
        job?.title?.toLowerCase().includes(q) ||
        iv.location?.toLowerCase().includes(q) ||
        iv.notes?.toLowerCase().includes(q)
      );
    });
  }, [appMap, interviews, ivStatusFilter, jobMap, search]);

  const openJobEditor = useCallback((job?: HrRecruitmentJob) => {
    setJobDepartmentOpen(false);
    setSelectedJob(job || null);
    setJobModalMode(job ? 'edit' : 'new');
    setJTitle(job?.title || '');
    setJDept(job?.department || '');
    setJLocation(job?.location || '');
    setJHeadcount(String(job?.headcount ?? 1));
    setJWorkplace(job?.workplaceType || 'onsite');
    setJDesc(job?.description || '');
    setJReq(job?.requirements || '');
    setJBenefits(job?.benefits || '');
    setJApplicationDeadline(job?.applicationDeadline?.slice(0, 10) || '');
  }, []);

  const onSaveJob = useCallback(async () => {
    if (!jTitle.trim() || saving) {
      if (!jTitle.trim()) Alert.alert('Thiếu tiêu đề', 'Hãy nhập tiêu đề vị trí tuyển dụng.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        title: jTitle.trim(),
        department: jDept.trim() || 'Chung',
        location: jLocation.trim() || 'Văn phòng',
        headcount: Math.max(1, Number(jHeadcount) || 1),
        workplaceType: jWorkplace,
        employmentType: 'full_time',
        description: jDesc.trim(),
        requirements: jReq.trim(),
        benefits: jBenefits.trim(),
        applicationDeadline: jApplicationDeadline.trim() || null,
      };
      if (jobModalMode === 'edit' && selectedJob) {
        const updated = await updateRecruitmentJob(
          selectedJob.id,
          { ...payload, version: selectedJob.version ?? 1 },
          branchId,
        );
        setJobs((prev) => prev.map((j) => (j.id === updated.id ? updated : j)));
        setSelectedJob(updated);
      } else {
        const created = await createRecruitmentJob(payload, branchId);
        setJobs((prev) => [created, ...prev]);
      }
      setJobModalMode(null);
      Alert.alert('Thành công', 'Đã lưu tin tuyển dụng.');
    } catch (err) {
      Alert.alert('Lỗi', err instanceof Error ? err.message : 'Không thể lưu tin tuyển dụng.');
    } finally {
      setSaving(false);
    }
  }, [branchId, jApplicationDeadline, jBenefits, jDept, jDesc, jHeadcount, jLocation, jReq, jTitle, jWorkplace, jobModalMode, saving, selectedJob]);

  const onChangeJobStatus = useCallback(
    async (job: HrRecruitmentJob, status: HrRecruitmentJobStatus) => {
      if (status === 'open') {
        const missing = [
          !job.title?.trim() && 'Tên vị trí',
          !job.description?.trim() && 'Mô tả công việc',
          !job.requirements?.trim() && 'Yêu cầu ứng viên',
          (!Number.isFinite(Number(job.headcount)) || Number(job.headcount) <= 0) && 'Số lượng tuyển',
          !job.workplaceType && 'Hình thức làm việc',
          !job.location?.trim() && 'Địa điểm',
        ].filter((item): item is string => Boolean(item));
        const deadline = job.applicationDeadline ? new Date(job.applicationDeadline) : null;
        if (!deadline || Number.isNaN(deadline.valueOf()) || deadline <= new Date()) missing.push('Hạn ứng tuyển sau hôm nay');
        if (missing.length) {
          Alert.alert('Chưa đủ điều kiện mở tin', `Bổ sung: ${missing.join(', ')}.`);
          return;
        }
      }
      try {
        const updated = await changeRecruitmentJobStatus(job.id, job.version ?? 1, status, branchId);
        setJobs((prev) => prev.map((j) => (j.id === updated.id ? updated : j)));
        setSelectedJob(updated);
      } catch (err) {
        Alert.alert('Lỗi', err instanceof Error ? err.message : 'Không thể đổi trạng thái tin.');
      }
    },
    [branchId],
  );

  const onDeleteJob = useCallback(
    (job: HrRecruitmentJob) => {
      showHrConfirm({
        title: 'Xóa tin tuyển dụng?',
        message: `Bạn có chắc muốn xóa tin "${job.title}"?`,
        confirmLabel: 'Xóa tin',
        onConfirm: async () => {
          try {
            await deleteRecruitmentJob(job.id, job.version ?? 1, branchId);
            setJobs((prev) => prev.filter((j) => j.id !== job.id));
            setSelectedJob(null);
          } catch (err) {
            Alert.alert('Lỗi', err instanceof Error ? err.message : 'Không thể xóa tin.');
          }
        },
      });
    },
    [branchId],
  );

  const openApplicantDetail = useCallback((app: HrRecruitmentApplicant) => {
    setSelectedApp(app);
    setAppStageSheetOpen(false);
    setTransitionNote('');
    setAppHistory([]);
    void listRecruitmentApplicantHistory(app.id)
      .then(setAppHistory)
      .catch(() => setAppHistory([]));
  }, []);

  const openApplicantEditor = useCallback(
    (app?: HrRecruitmentApplicant) => {
      const initialJob = jobs.find((job) => job.id === app?.jobId) || jobs.find((job) => job.status === 'open');
      setEditingApp(app || null);
      setAJobId(app?.jobId || initialJob?.id || '');
      setADepartment(initialJob?.department || 'Chung');
      setAppDepartmentOpen(false);
      setAppJobOpen(false);
      setAName(app?.fullName || '');
      setAEmail(app?.email || '');
      setAPhone(app?.phone || '');
      setABirthDate(app?.birthDate ? app.birthDate.slice(0, 10) : '');
      setAAddress(app?.address || '');
      setAExperience(app?.experience || '');
      setAEducation(app?.education || '');
      setASkills((app?.skills || []).join(', '));
      setAExpectedSalary(app?.expectedSalary != null ? String(app.expectedSalary) : '');
      setAAvailableDate(app?.availableDate ? app.availableDate.slice(0, 10) : '');
      setASource(app?.source || 'LinkedIn');
      setANotes(app?.notes || '');
      setAppModalOpen(true);
    },
    [jobs],
  );

  const selectApplicantDepartment = (department: string) => {
    setADepartment(department);
    const matchingJob = jobs.find(
      (job) => job.status === 'open' && (job.department || 'Chung').trim().toLowerCase() === department.trim().toLowerCase(),
    );
    setAJobId(matchingJob?.id || '');
    setAppDepartmentOpen(false);
    setAppJobOpen(false);
  };

  const onSaveApplicant = useCallback(async () => {
    const selectedJobIsOpen = jobs.some((job) => job.id === aJobId && job.status === 'open');
    if ((!editingApp && !selectedJobIsOpen) || !aName.trim() || saving) {
      Alert.alert('Thiếu thông tin', 'Hãy chọn Vị trí tuyển dụng và nhập Họ tên ứng viên.');
      return;
    }
    const skillsArr = aSkills
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const salaryNum = aExpectedSalary.trim() ? Number(aExpectedSalary.replace(/[^\d.-]/g, '')) : null;
    setSaving(true);
    try {
      const commonPayload: Record<string, unknown> = {
        fullName: aName.trim(),
        email: aEmail.trim(),
        phone: aPhone.trim(),
        birthDate: aBirthDate.trim() || null,
        address: aAddress.trim(),
        experience: aExperience.trim(),
        education: aEducation.trim(),
        skills: skillsArr,
        expectedSalary: salaryNum !== null && Number.isFinite(salaryNum) ? salaryNum : null,
        availableDate: aAvailableDate.trim() || null,
        source: aSource.trim() || 'Khác',
        notes: aNotes.trim(),
      };

      if (editingApp) {
        const updated = await updateRecruitmentApplicant(
          editingApp.id,
          { ...commonPayload, version: editingApp.version ?? 1 },
          branchId,
        );
        setApplicants((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
        if (selectedApp?.id === updated.id) setSelectedApp(updated);
        Alert.alert('Đã lưu', 'Cập nhật thông tin ứng viên thành công.');
      } else {
        const created = await createRecruitmentApplicant(
          {
            ...commonPayload,
            jobId: aJobId,
            confirmDuplicate: true,
          },
          branchId,
        );
        setApplicants((prev) => [created, ...prev]);
        Alert.alert('Thành công', `Đã thêm ứng viên "${created.fullName}".`);
      }
      setAppModalOpen(false);
      setEditingApp(null);
    } catch (err) {
      Alert.alert('Lỗi', err instanceof Error ? err.message : 'Không thể lưu thông tin ứng viên.');
    } finally {
      setSaving(false);
    }
  }, [
    aAddress,
    aAvailableDate,
    aBirthDate,
    aEducation,
    aEmail,
    aExpectedSalary,
    aExperience,
    aJobId,
    aName,
    aNotes,
    aPhone,
    aSkills,
    aSource,
    branchId,
    editingApp,
    jobs,
    saving,
    selectedApp?.id,
  ]);

  const onDeleteApplicant = useCallback(
    (app: HrRecruitmentApplicant) => {
      showHrConfirm({
        title: 'Xóa hồ sơ ứng viên?',
        message: `Bạn có chắc muốn xóa ứng viên "${app.fullName}"?`,
        confirmLabel: 'Xóa ứng viên',
        onConfirm: async () => {
          try {
            await deleteRecruitmentApplicant(app.id, app.version ?? 1, branchId);
            setApplicants((prev) => prev.filter((a) => a.id !== app.id));
            if (selectedApp?.id === app.id) setSelectedApp(null);
          } catch (err) {
            Alert.alert('Lỗi xóa', err instanceof Error ? err.message : 'Không thể xóa ứng viên.');
          }
        },
      });
    },
    [branchId, selectedApp?.id],
  );

  const onTransitionApplicant = useCallback(
    async (stageId: string) => {
      if (!selectedApp || saving) return;
      setSaving(true);
      try {
        const updated = await transitionRecruitmentApplicant(
          selectedApp.id,
          selectedApp.version ?? 1,
          stageId,
          transitionNote.trim(),
          branchId,
        );
        setApplicants((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
        setSelectedApp(updated);
        setTransitionNote('');
        void listRecruitmentApplicantHistory(updated.id).then(setAppHistory).catch(() => { });
        Alert.alert('Đã chuyển vòng', `Ứng viên đã chuyển sang "${stageMap.get(stageId)?.name || stageId}".`);
      } catch (err) {
        Alert.alert('Lỗi chuyển vòng', err instanceof Error ? err.message : 'Vui lòng thử lại.');
      } finally {
        setSaving(false);
      }
    },
    [branchId, saving, selectedApp, stageMap, transitionNote],
  );

  const employeeMap = useMemo(() => {
    const map = new Map<string, string>();
    employees.forEach((emp) => {
      const id = emp.uid || emp.id || emp._id || '';
      if (id) map.set(id, emp.displayName || emp.email || id);
    });
    return map;
  }, [employees]);

  const openCreateInterview = useCallback((applicantId?: string) => {
    setIvApplicantId(applicantId || applicants[0]?.id || '');
    setIvDate(getTodayKey());
    setIvStart('09:00');
    setIvEnd('10:00');
    setIvFormat('onsite');
    setIvLocation('');
    setIvLink('');
    setIvStatus('scheduled');
    setIvResult('');
    setIvInterviewerIds([]);
    setIvNotes('');
    setIvModalOpen(true);
  }, [applicants]);

  const toggleInterviewer = useCallback((uid: string) => {
    setIvInterviewerIds((prev) => (prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]));
  }, []);

  const onCreateInterview = useCallback(async () => {
    const app = appMap.get(ivApplicantId);
    if (!app || !app.jobId || !ivDate.trim() || saving) {
      Alert.alert('Thiếu thông tin', 'Hãy chọn ứng viên và ngày phỏng vấn.');
      return;
    }
    const scheduledStart = `${ivDate.trim()}T${ivStart.trim() || '09:00'}:00`;
    const scheduledEnd = `${ivDate.trim()}T${ivEnd.trim() || '10:00'}:00`;
    if (new Date(scheduledEnd) <= new Date(scheduledStart)) {
      Alert.alert('Thời gian chưa hợp lệ', 'Thời gian kết thúc phải sau thời gian bắt đầu.');
      return;
    }
    setSaving(true);
    try {
      const created = await createRecruitmentInterview(
        {
          applicantId: app.id,
          jobId: app.jobId,
          scheduledStart,
          scheduledEnd,
          format: ivFormat,
          location: ivLocation.trim(),
          meetingLink: ivLink.trim(),
          status: ivStatus,
          result: ivResult.trim(),
          notes: ivNotes.trim(),
          interviewerIds: ivInterviewerIds,
        },
        branchId,
      );
      setInterviews((prev) => [created, ...prev]);
      setIvModalOpen(false);
      setIvNotes('');
      setIvResult('');
      setIvInterviewerIds([]);
      Alert.alert('Thành công', 'Đã tạo lịch phỏng vấn.');
    } catch (err) {
      Alert.alert('Lỗi', err instanceof Error ? err.message : 'Không thể tạo lịch phỏng vấn.');
    } finally {
      setSaving(false);
    }
  }, [appMap, branchId, ivApplicantId, ivDate, ivEnd, ivFormat, ivInterviewerIds, ivLink, ivLocation, ivNotes, ivResult, ivStart, ivStatus, saving]);

  const onUpdateInterviewStatus = useCallback(
    async (iv: HrRecruitmentInterview, status: 'scheduled' | 'completed' | 'cancelled') => {
      try {
        const updated = await updateRecruitmentInterview(
          iv.id,
          { status, version: iv.version ?? 1 },
          branchId,
        );
        setInterviews((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
        setSelectedInterview((cur) => (cur?.id === updated.id ? updated : cur));
      } catch (err) {
        Alert.alert('Lỗi', err instanceof Error ? err.message : 'Không thể cập nhật lịch phỏng vấn.');
      }
    },
    [branchId],
  );

  const onDeleteInterview = useCallback(
    (iv: HrRecruitmentInterview) => {
      showHrConfirm({
        title: 'Xóa lịch phỏng vấn?',
        message: 'Thao tác này không thể hoàn tác.',
        confirmLabel: 'Xóa lịch',
        onConfirm: async () => {
          try {
            await deleteRecruitmentInterview(iv.id, iv.version ?? 1, branchId);
            setInterviews((prev) => prev.filter((item) => item.id !== iv.id));
          } catch (err) {
            Alert.alert('Lỗi', err instanceof Error ? err.message : 'Không thể xóa lịch.');
          }
        },
      });
    },
    [branchId],
  );

  // ================= DETAIL MODALS: LỊCH PHỎNG VẤN & ỨNG VIÊN =================
  function renderRecruitmentDetailModals() {
    const ivApp = selectedInterview ? appMap.get(selectedInterview.applicantId) : undefined;
    const ivJob = selectedInterview ? jobMap.get(selectedInterview.jobId) : undefined;
    const interviewMenuItems =
      selectedInterview && canManage
        ? [
            {
              key: 'edit-eval',
              label: 'Cập nhật đánh giá',
              icon: <HrEditIcon size={20} />,
              onPress: () => {
                setIvResultDraft(selectedInterview.result || '');
                setIvNotesDraft(selectedInterview.notes || '');
                setIvEvalModalOpen(true);
              },
            },
            ...(selectedInterview.status === 'scheduled'
              ? [
                  {
                    key: 'complete',
                    label: 'Đánh dấu hoàn thành',
                    icon: <HrApproveIcon size={20} />,
                    onPress: () => {
                      void onUpdateInterviewStatus(selectedInterview, 'completed');
                      setSelectedInterview((cur) => (cur ? { ...cur, status: 'completed' } : cur));
                    },
                  },
                  {
                    key: 'cancel',
                    label: 'Hủy lịch phỏng vấn',
                    icon: <HrRejectIcon size={20} />,
                    destructive: true,
                    onPress: () => {
                      void onUpdateInterviewStatus(selectedInterview, 'cancelled');
                      setSelectedInterview((cur) => (cur ? { ...cur, status: 'cancelled' } : cur));
                    },
                  },
                ]
              : []),
            {
              key: 'delete',
              label: 'Xóa lịch phỏng vấn',
              icon: <HrTrashIcon size={20} />,
              destructive: true,
              onPress: () => {
                onDeleteInterview(selectedInterview);
                setSelectedInterview(null);
              },
            },
          ]
        : undefined;

    const currentStage = selectedApp?.stageId ? stageMap.get(selectedApp.stageId) : undefined;
    const appJob = selectedApp?.jobId ? jobMap.get(selectedApp.jobId) : undefined;
    const linkedInterviews = selectedApp
      ? interviews.filter((iv) => iv.applicantId === selectedApp.id)
      : [];
    const applicantMenuItems =
      selectedApp && canManage
        ? [
            {
              key: 'edit',
              label: 'Chỉnh sửa ứng viên',
              icon: <HrEditIcon size={20} />,
              onPress: () => openApplicantEditor(selectedApp),
            },
            {
              key: 'schedule-iv',
              label: 'Lên lịch phỏng vấn',
              icon: <HrScheduleIcon size={20} />,
              onPress: () => {
                const targetAppId = selectedApp.id;
                setIvApplicantId(targetAppId);
                setSelectedApp(null);
                setView('interviews');
                openCreateInterview(targetAppId);
              },
            },
            {
              key: 'delete',
              label: 'Xóa ứng viên',
              icon: <HrTrashIcon size={20} />,
              destructive: true,
              onPress: () => onDeleteApplicant(selectedApp),
            },
          ]
        : undefined;

    return (
      <>
        <FullScreenFormModal
          visible={Boolean(selectedInterview) && !ivEvalModalOpen}
          title={ivApp?.fullName || 'Chi tiết lịch phỏng vấn'}
          onClose={() => {
            setIvStatusSheetOpen(false);
            setIvEvalModalOpen(false);
            setSelectedInterview(null);
          }}
          menuItems={interviewMenuItems}
        >
          {selectedInterview ? (
            <View style={{ paddingBottom: 16 }}>
              <HrFormSectionTitle title="Thông tin buổi phỏng vấn" />

              {canManage ? (
                <Pressable
                  accessibilityRole="button"
                  disabled={saving}
                  onPress={() => setIvStatusSheetOpen(true)}
                  style={({ pressed }) => [styles.infoRow, pressed && styles.listItemPressed]}
                >
                  <Text style={styles.detailLabel}>Trạng thái</Text>
                  <View style={styles.statusValueRow}>
                    <Text style={styles.infoVal}>
                      {INTERVIEW_STATUS_LABELS[selectedInterview.status]}
                    </Text>
                    <ChevronRight size={15} strokeWidth={1.8} color="#94A3B8" />
                  </View>
                </Pressable>
              ) : (
                <View style={styles.infoRow}>
                  <Text style={styles.detailLabel}>Trạng thái</Text>
                  <Text style={styles.infoVal}>
                    {INTERVIEW_STATUS_LABELS[selectedInterview.status]}
                  </Text>
                </View>
              )}

              {ivApp ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setIvStatusSheetOpen(false);
                    setSelectedInterview(null);
                    openApplicantDetail(ivApp);
                  }}
                  style={({ pressed }) => [styles.infoRow, pressed && styles.listItemPressed]}
                >
                  <Text style={styles.detailLabel}>Ứng viên</Text>
                  <View style={styles.statusValueRow}>
                    <Text style={styles.infoVal}>{ivApp.fullName}</Text>
                    <ChevronRight size={15} strokeWidth={1.8} color="#94A3B8" />
                  </View>
                </Pressable>
              ) : (
                <View style={styles.infoRow}>
                  <Text style={styles.detailLabel}>Ứng viên</Text>
                  <Text style={[styles.infoVal, styles.infoValMuted]}>—</Text>
                </View>
              )}

              <View style={styles.infoRow}>
                <Text style={styles.detailLabel}>Vị trí ứng tuyển</Text>
                <Text
                  style={[
                    styles.infoVal,
                    !(ivJob?.title || ivApp?.jobTitle) && styles.infoValMuted,
                  ]}
                >
                  {ivJob?.title || ivApp?.jobTitle || '—'}
                </Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.detailLabel}>Bắt đầu</Text>
                <Text style={styles.infoVal}>{formatDateTime(selectedInterview.scheduledStart)}</Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.detailLabel}>Kết thúc</Text>
                <Text style={styles.infoVal}>{formatDateTime(selectedInterview.scheduledEnd)}</Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.detailLabel}>Hình thức</Text>
                <Text style={styles.infoVal}>{INTERVIEW_FORMAT_LABELS[selectedInterview.format]}</Text>
              </View>
              {selectedInterview.location ? (
                <View style={styles.infoRow}>
                  <Text style={styles.detailLabel}>Địa điểm</Text>
                  <Text style={styles.infoVal}>{selectedInterview.location}</Text>
                </View>
              ) : null}
              {selectedInterview.interviewerIds?.length ? (
                <View style={styles.infoRow}>
                  <Text style={styles.detailLabel}>Người phỏng vấn</Text>
                  <Text style={styles.infoVal}>
                    {selectedInterview.interviewerIds.map((id) => employeeMap.get(id) || id).join(', ')}
                  </Text>
                </View>
              ) : null}
              {selectedInterview.meetingLink ? (
                <View style={styles.detailBlock}>
                  <Text style={styles.detailLabel}>Link phỏng vấn</Text>
                  <Pressable
                    onPress={() => void Linking.openURL(selectedInterview.meetingLink!)}
                    style={styles.linkChip}
                  >
                    <ExternalLink size={12.5} color={colors.primary} />
                    <Text style={styles.linkText}>Mở link phỏng vấn online</Text>
                  </Pressable>
                </View>
              ) : null}

              <HrFormSectionTitle title="Đánh giá & Kết quả phỏng vấn" style={{ marginTop: 18 }} />
              <View style={styles.infoRow}>
                <Text style={styles.detailLabel}>Kết quả</Text>
                <Text style={[styles.infoVal, !selectedInterview.result && styles.infoValMuted]}>
                  {selectedInterview.result || 'Chưa có đánh giá'}
                </Text>
              </View>
              <View style={styles.detailBlock}>
                <Text style={styles.detailLabel}>Ghi chú phỏng vấn</Text>
                {selectedInterview.notes ? (
                  <Text style={styles.detailParagraph}>{selectedInterview.notes}</Text>
                ) : (
                  <Text style={styles.detailEmptyText}>Chưa có ghi chú phỏng vấn.</Text>
                )}
              </View>
            </View>
          ) : null}
        </FullScreenFormModal>

        <FullScreenFormModal
          visible={Boolean(selectedInterview) && ivEvalModalOpen}
          title="Cập nhật đánh giá"
          cancelLabel="Hủy"
          saving={saving}
          onClose={() => setIvEvalModalOpen(false)}
          onSave={async () => {
            if (!selectedInterview || saving) return;
            setSaving(true);
            try {
              const updated = await updateRecruitmentInterview(
                selectedInterview.id,
                {
                  result: ivResultDraft.trim(),
                  notes: ivNotesDraft.trim(),
                  version: selectedInterview.version ?? 1,
                },
                branchId,
              );
              setInterviews((prev) =>
                prev.map((it) => (it.id === updated.id ? updated : it)),
              );
              setSelectedInterview(updated);
              setIvEvalModalOpen(false);
              Alert.alert('Đã lưu', 'Cập nhật kết quả phỏng vấn thành công.');
            } catch (err) {
              Alert.alert('Lỗi', err instanceof Error ? err.message : 'Không thể cập nhật.');
            } finally {
              setSaving(false);
            }
          }}
        >
          <View>
            <HrFormSectionTitle title="Đánh giá & Kết quả phỏng vấn" />
            <HrFormInputRow
              label="Kết quả"
              value={ivResultDraft}
              onChangeText={setIvResultDraft}
              placeholder="VD: Đạt / Cần phỏng vấn vòng 2 / Không phù hợp..."
            />
            <HrFormInputRow
              label="Ghi chú phỏng vấn"
              value={ivNotesDraft}
              onChangeText={setIvNotesDraft}
              multiline
              placeholder="Nhận xét chi tiết về ứng viên..."
              last
            />
          </View>
        </FullScreenFormModal>

        <Modal
          visible={Boolean(selectedInterview) && ivStatusSheetOpen}
          transparent
          statusBarTranslucent
          animationType="slide"
          onRequestClose={() => setIvStatusSheetOpen(false)}
        >
          <Pressable
            style={styles.bottomSheetBackdrop}
            onPress={() => setIvStatusSheetOpen(false)}
          >
            <Pressable
              style={[styles.bottomSheet, { paddingBottom: Math.max(insets.bottom, 20) + 12 }]}
              onPress={() => {}}
            >
              <View style={styles.bottomSheetHandle} />
              {(['scheduled', 'completed', 'cancelled'] as const).map((st) => {
                const active = selectedInterview?.status === st;
                return (
                  <Pressable
                    key={st}
                    onPress={() => {
                      setIvStatusSheetOpen(false);
                      if (selectedInterview && selectedInterview.status !== st) {
                        void onUpdateInterviewStatus(selectedInterview, st);
                      }
                    }}
                    style={({ pressed }) => [
                      styles.bottomSheetOption,
                      active && styles.bottomSheetOptionActive,
                      pressed && { opacity: 0.75 },
                    ]}
                  >
                    <Text
                      style={[
                        styles.bottomSheetOptionText,
                        active && styles.bottomSheetOptionTextActive,
                      ]}
                    >
                      {INTERVIEW_STATUS_LABELS[st]}
                    </Text>
                    {active ? <Check size={17} strokeWidth={2} color={colors.primary} /> : null}
                  </Pressable>
                );
              })}
            </Pressable>
          </Pressable>
        </Modal>

        <FullScreenFormModal
          visible={Boolean(selectedApp) && !appModalOpen && !ivModalOpen}
          title={selectedApp?.fullName || 'Hồ sơ ứng viên'}
          onClose={() => {
            setAppStageSheetOpen(false);
            setSelectedApp(null);
          }}
          menuItems={applicantMenuItems}
        >
          {selectedApp ? (
            <View style={{ paddingBottom: 16 }}>
              <HrFormSectionTitle title="Thông tin ứng tuyển" />

              {canManage && stages.length > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  disabled={saving}
                  onPress={() => setAppStageSheetOpen(true)}
                  style={({ pressed }) => [styles.infoRow, pressed && styles.listItemPressed]}
                >
                  <Text style={styles.detailLabel}>Vòng tuyển dụng</Text>
                  <View style={styles.statusValueRow}>
                    <Text style={styles.infoVal}>
                      {currentStage?.name || selectedApp.stageName || OUTCOME_LABELS[selectedApp.outcome || 'active'] || 'Đang xử lý'}
                    </Text>
                    <ChevronRight size={15} strokeWidth={1.8} color="#94A3B8" />
                  </View>
                </Pressable>
              ) : (
                <View style={styles.infoRow}>
                  <Text style={styles.detailLabel}>Vòng tuyển dụng</Text>
                  <Text style={styles.infoVal}>
                    {currentStage?.name || selectedApp.stageName || OUTCOME_LABELS[selectedApp.outcome || 'active'] || 'Đang xử lý'}
                  </Text>
                </View>
              )}

              <View style={styles.infoRow}>
                <Text style={styles.detailLabel}>Kết quả</Text>
                <Text style={styles.infoVal}>
                  {OUTCOME_LABELS[selectedApp.outcome || 'active'] || selectedApp.outcome}
                </Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.detailLabel}>Vị trí ứng tuyển</Text>
                <Text
                  style={[
                    styles.infoVal,
                    !(appJob?.title || selectedApp.jobTitle) && styles.infoValMuted,
                  ]}
                >
                  {appJob?.title || selectedApp.jobTitle || 'Chưa gắn vị trí'}
                </Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.detailLabel}>Nguồn ứng viên</Text>
                <Text style={styles.infoVal}>{selectedApp.source || 'Khác'}</Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.detailLabel}>Ngày ứng tuyển</Text>
                <Text style={styles.infoVal}>{formatDateTime(selectedApp.createdAt)}</Text>
              </View>

              {selectedApp.cvUrl ? (
                <>
                  <HrFormSectionTitle title="CV ứng viên" style={{ marginTop: 18 }} />
                  <View style={{ paddingTop: 4, paddingBottom: 4 }}>
                    <InlineCvPreview url={selectedApp.cvUrl} height={440} />
                  </View>
                </>
              ) : null}

              <HrFormSectionTitle title="Thông tin cá nhân & liên hệ" style={{ marginTop: 18 }} />
              <View style={styles.infoRow}>
                <Text style={styles.detailLabel}>Email</Text>
                <Text style={[styles.infoVal, !selectedApp.email && styles.infoValMuted]}>
                  {selectedApp.email || 'Chưa cập nhật'}
                </Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.detailLabel}>Số điện thoại</Text>
                <Text style={[styles.infoVal, !selectedApp.phone && styles.infoValMuted]}>
                  {selectedApp.phone || 'Chưa cập nhật'}
                </Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.detailLabel}>Ngày sinh</Text>
                <Text style={[styles.infoVal, !selectedApp.birthDate && styles.infoValMuted]}>
                  {formatDate(selectedApp.birthDate) || 'Chưa cập nhật'}
                </Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.detailLabel}>Địa chỉ</Text>
                <Text style={[styles.infoVal, !selectedApp.address && styles.infoValMuted]}>
                  {selectedApp.address || 'Chưa cập nhật'}
                </Text>
              </View>

              <HrFormSectionTitle title="Hồ sơ chuyên môn" style={{ marginTop: 18 }} />
              <View style={styles.infoRow}>
                <Text style={styles.detailLabel}>Kinh nghiệm</Text>
                <Text style={[styles.infoVal, !selectedApp.experience && styles.infoValMuted]}>
                  {selectedApp.experience || 'Chưa cập nhật'}
                </Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.detailLabel}>Học vấn</Text>
                <Text style={[styles.infoVal, !selectedApp.education && styles.infoValMuted]}>
                  {selectedApp.education || 'Chưa cập nhật'}
                </Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.detailLabel}>Lương mong muốn</Text>
                <Text style={[styles.infoVal, !selectedApp.expectedSalary && styles.infoValMuted]}>
                  {selectedApp.expectedSalary ? formatCompactMoney(selectedApp.expectedSalary) : 'Thỏa thuận'}
                </Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.detailLabel}>Ngày nhận việc</Text>
                <Text style={[styles.infoVal, !selectedApp.availableDate && styles.infoValMuted]}>
                  {formatDate(selectedApp.availableDate) || 'Chưa cập nhật'}
                </Text>
              </View>
              {selectedApp.skills && selectedApp.skills.length > 0 ? (
                <View style={styles.detailBlock}>
                  <Text style={styles.detailLabel}>Kỹ năng</Text>
                  <View style={styles.wrapRow}>
                    {selectedApp.skills.map((sk) => (
                      <Text key={sk} style={styles.skillChip}>
                        {sk}
                      </Text>
                    ))}
                  </View>
                </View>
              ) : null}
              {selectedApp.notes ? (
                <View style={styles.detailBlock}>
                  <Text style={styles.detailLabel}>Ghi chú</Text>
                  <Text style={styles.detailParagraph}>{selectedApp.notes}</Text>
                </View>
              ) : null}

              <HrFormSectionTitle title={`Lịch phỏng vấn (${linkedInterviews.length})`} style={{ marginTop: 18 }} />
              {!linkedInterviews.length ? (
                <View style={styles.detailBlock}>
                  <Text style={styles.detailEmptyText}>Chưa có lịch phỏng vấn nào cho ứng viên này.</Text>
                </View>
              ) : (
                linkedInterviews.map((iv) => (
                  <Pressable
                    key={iv.id}
                    onPress={() => {
                      setSelectedApp(null);
                      setSelectedInterview(iv);
                      setIvResultDraft(iv.result || '');
                      setIvNotesDraft(iv.notes || '');
                    }}
                    style={({ pressed }) => [styles.detailBlock, pressed && styles.listItemPressed]}
                  >
                    <View style={styles.headRow}>
                      <Text style={styles.infoVal}>{formatDateTime(iv.scheduledStart)}</Text>
                      <View style={styles.statusValueRow}>
                        <Text style={styles.infoVal}>
                          {INTERVIEW_STATUS_LABELS[iv.status]}
                        </Text>
                        <ChevronRight size={15} strokeWidth={1.8} color="#94A3B8" />
                      </View>
                    </View>
                    <Text style={styles.subMeta}>
                      {INTERVIEW_FORMAT_LABELS[iv.format]}
                      {iv.location ? ` · ${iv.location}` : ''}
                    </Text>
                  </Pressable>
                ))
              )}

              <HrFormSectionTitle title={`Lịch sử chuyển vòng (${appHistory.length})`} style={{ marginTop: 18 }} />
              {!appHistory.length ? (
                <View style={styles.detailBlock}>
                  <Text style={styles.detailEmptyText}>Chưa có lịch sử chuyển vòng.</Text>
                </View>
              ) : (
                appHistory.map((h) => (
                  <View key={h._id} style={styles.detailBlock}>
                    <View style={styles.headRow}>
                      <Text style={styles.subMeta}>
                        {h.fromStageName ? `${h.fromStageName} → ` : ''}
                        <Text style={{ color: '#111827', fontWeight: '600' }}>{h.toStageName}</Text>
                      </Text>
                      <Text style={styles.detailMetaTime}>{formatDateTime(h.createdAt)}</Text>
                    </View>
                    {h.note ? <Text style={styles.detailParagraph}>{h.note}</Text> : null}
                  </View>
                ))
              )}
            </View>
          ) : null}
        </FullScreenFormModal>

        <Modal
          visible={Boolean(selectedApp) && appStageSheetOpen}
          transparent
          statusBarTranslucent
          animationType="slide"
          onRequestClose={() => setAppStageSheetOpen(false)}
        >
          <Pressable
            style={styles.bottomSheetBackdrop}
            onPress={() => setAppStageSheetOpen(false)}
          >
            <Pressable
              style={[styles.bottomSheet, { paddingBottom: Math.max(insets.bottom, 20) + 12 }]}
              onPress={() => {}}
            >
              <View style={styles.bottomSheetHandle} />
              <TextInput
                value={transitionNote}
                onChangeText={setTransitionNote}
                placeholder="Ghi chú chuyển vòng (tùy chọn)..."
                placeholderTextColor={colors.muted}
                style={[styles.field, { marginBottom: 10 }]}
              />
              <ScrollView style={{ maxHeight: 320 }} showsVerticalScrollIndicator={false}>
                {stages.map((st) => {
                  const active = selectedApp?.stageId === st.id;
                  return (
                    <Pressable
                      key={st.id}
                      disabled={saving}
                      onPress={() => {
                        setAppStageSheetOpen(false);
                        if (selectedApp && selectedApp.stageId !== st.id) {
                          void onTransitionApplicant(st.id);
                        }
                      }}
                      style={({ pressed }) => [
                        styles.bottomSheetOption,
                        active && styles.bottomSheetOptionActive,
                        pressed && { opacity: 0.75 },
                      ]}
                    >
                      <Text
                        style={[
                          styles.bottomSheetOptionText,
                          active && styles.bottomSheetOptionTextActive,
                        ]}
                      >
                        {st.name}
                      </Text>
                      {active ? <Check size={17} strokeWidth={2} color={colors.primary} /> : null}
                    </Pressable>
                  );
                })}
              </ScrollView>
            </Pressable>
          </Pressable>
        </Modal>
      </>
    );
  }

  function renderApplicantModal() {
    return (
      <FullScreenFormModal
        visible={appModalOpen}
        title={editingApp ? 'Chỉnh sửa thông tin ứng viên' : 'Thêm ứng viên mới'}
        cancelLabel="Hủy"
        onSave={() => void onSaveApplicant()}
        saving={saving}
        onClose={() => {
          setAppModalOpen(false);
          setEditingApp(null);
        }}
      >
        <View>
          <HrFormSectionTitle title="Thông tin ứng viên" />
          {!editingApp ? (
            <>
              <HrFormSelectRow
                label="Phòng ban *"
                sheetTitle="Chọn phòng ban"
                value={aDepartment}
                placeholder="Chọn phòng ban"
                options={applicantDepartmentOptions.map((department) => ({
                  value: department,
                  label: department,
                }))}
                onSelect={selectApplicantDepartment}
              />
              <HrFormSelectRow
                label="Vị trí ứng tuyển *"
                sheetTitle="Chọn vị trí ứng tuyển"
                value={aJobId}
                displayValue={jobMap.get(aJobId)?.title || ''}
                placeholder={
                  applicantJobs.length
                    ? 'Chọn vị trí tuyển dụng'
                    : 'Chưa có tin đang tuyển ở phòng ban này'
                }
                disabled={!applicantJobs.length}
                options={applicantJobs.map((job) => ({
                  value: job.id,
                  label: job.title,
                  subtitle: job.location || undefined,
                }))}
                onSelect={setAJobId}
              />
            </>
          ) : null}
          <HrFormInputRow label="Họ và tên *" value={aName} onChangeText={setAName} placeholder="Nguyễn Văn A" />
          <HrFormInputRow label="Email" value={aEmail} onChangeText={setAEmail} keyboardType="email-address" autoCapitalize="none" placeholder="email@domain.com" />
          <HrFormInputRow label="Số điện thoại" value={aPhone} onChangeText={setAPhone} keyboardType="phone-pad" placeholder="0987654321" />
          <HrFormDateRow label="Ngày sinh" mode="date" value={aBirthDate} onChange={setABirthDate} allowClear placeholder="Chọn ngày sinh" />
          <HrFormDateRow label="Ngày nhận việc" mode="date" value={aAvailableDate} onChange={setAAvailableDate} allowClear placeholder="Chọn ngày nhận việc" />
          <HrFormInputRow label="Địa chỉ" value={aAddress} onChangeText={setAAddress} placeholder="Quận/Huyện, Tỉnh/Thành..." />
          <HrFormInputRow label="Kinh nghiệm" value={aExperience} onChangeText={setAExperience} placeholder="VD: 3 năm kinh doanh B2B" />
          <HrFormInputRow label="Học vấn" value={aEducation} onChangeText={setAEducation} placeholder="VD: Đại học Kinh tế Quốc dân" />
          <HrFormInputRow label="Kỹ năng (ngăn cách bằng dấu phẩy)" value={aSkills} onChangeText={setASkills} placeholder="Excel, Giao tiếp, Bán hàng..." />
          <HrFormInputRow label="Lương mong muốn (VNĐ)" value={aExpectedSalary} onChangeText={setAExpectedSalary} keyboardType="numeric" placeholder="15000000" />
          <HrFormInputRow label="Nguồn ứng viên" value={aSource} onChangeText={setASource} placeholder="LinkedIn / TopCV" />
          <HrFormInputRow label="Ghi chú" value={aNotes} onChangeText={setANotes} multiline placeholder="Ghi chú thêm..." last />
        </View>
      </FullScreenFormModal>
    );
  }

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
        {/* 3 Sub-tabs matching web RecruitmentTab */}
        <SlidingSegmentBar
          items={[
            { key: 'jobs', label: `Tin (${jobs.length})` },
            { key: 'applicants', label: `Ứng viên (${applicants.length})` },
            { key: 'interviews', label: `Phỏng vấn (${interviews.length})` },
          ]}
          activeKey={view}
          onSelect={setView}
          style={{ marginHorizontal: -14, marginBottom: 10 }}
        />

        {/* Filter trigger matching Employee Directory "Tất cả phòng ban" */}
        {view === 'jobs' || (view === 'applicants' && stages.length > 0) || view === 'interviews' ? (
          <View style={styles.filterTopBar}>
            <Pressable
              accessibilityRole="button"
              onPress={() => setFilterSheetOpen(true)}
              style={({ pressed }) => [styles.filterTriggerBtn, pressed && { opacity: 0.65 }]}
            >
              {view === 'jobs' ? (
                <BriefcaseBusiness size={17} strokeWidth={1.6} color={colors.ink} />
              ) : view === 'applicants' ? (
                <Users size={17} strokeWidth={1.6} color={colors.ink} />
              ) : (
                <CalendarClock size={17} strokeWidth={1.6} color={colors.ink} />
              )}
              <Text numberOfLines={1} style={styles.filterTriggerText}>
                {view === 'jobs'
                  ? jobStatusFilter
                    ? JOB_STATUS_LABELS[jobStatusFilter] || jobStatusFilter
                    : 'Tất cả trạng thái'
                  : view === 'applicants'
                    ? stageFilter
                      ? stageMap.get(stageFilter)?.name || 'Tất cả vòng'
                      : 'Tất cả vòng'
                    : ivStatusFilter
                      ? INTERVIEW_STATUS_LABELS[ivStatusFilter as keyof typeof INTERVIEW_STATUS_LABELS] || ivStatusFilter
                      : 'Tất cả trạng thái'}
              </Text>
              <ChevronDown size={15} strokeWidth={1.7} color="#64748B" />
            </Pressable>
          </View>
        ) : null}

        {/* Search */}
        <View style={styles.searchRow}>
          <View style={styles.searchPill}>
            <Search size={15.5} strokeWidth={1.6} color="#94A3B8" />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder={
                view === 'jobs'
                  ? 'Tìm tin tuyển dụng...'
                  : view === 'applicants'
                    ? 'Tìm ứng viên, email, SĐT...'
                    : 'Tìm ứng viên, vị trí, địa điểm...'
              }
              placeholderTextColor="#94A3B8"
              style={styles.searchField}
            />
            {search ? (
              <Pressable onPress={() => setSearch('')} hitSlop={8}>
                <X size={14} color="#94A3B8" />
              </Pressable>
            ) : null}
          </View>
        </View>

        <AnimatedFilterContent transitionKey={view}>
        {loading ? (
          <CenteredPageLoader />
        ) : error ? (
          <Card style={styles.stateCard}>
            <PopupError error={error} />
            <Pressable onPress={() => void load()} style={styles.primaryBtn}>
              <Text style={styles.primaryBtnText}>Thử lại</Text>
            </Pressable>
          </Card>
        ) : view === 'jobs' ? (
          !filteredJobs.length ? (
            <View style={styles.stateCard}>
              <IgenHrEmptyState message="Chưa có tin tuyển dụng phù hợp." />
            </View>
          ) : (
            <View style={styles.list}>
              {filteredJobs.map((job) => (
                <Pressable
                  key={job.id}
                  onPress={() => setSelectedJob(job)}
                  style={({ pressed }) => [styles.listItem, pressed && styles.listItemPressed]}
                >
                  <Text numberOfLines={2} style={styles.rowTitle}>
                    {job.title}
                  </Text>
                  <Text numberOfLines={1} style={styles.subMeta}>
                    {job.department || 'Chung'} · {job.location || 'Văn phòng'}
                    {job.workplaceType ? ` · ${WORKPLACE_LABELS[job.workplaceType]}` : ''}
                  </Text>
                  <Text numberOfLines={1} style={styles.subMeta}>
                    Số lượng: {job.headcount ?? 1}
                    {job.showSalary && (job.salaryMin || job.salaryMax)
                      ? ` · Lương: ${formatCompactMoney(job.salaryMin ?? 0)}–${formatCompactMoney(job.salaryMax ?? 0)}`
                      : ''}
                  </Text>
                </Pressable>
              ))}
            </View>
          )
        ) : view === 'applicants' ? (
          !filteredApplicants.length ? (
            <View style={styles.stateCard}>
              <IgenHrEmptyState message="Chưa có hồ sơ ứng viên phù hợp." />
            </View>
          ) : (
            <View style={styles.list}>
              {filteredApplicants.map((app) => {
                const job = app.jobId ? jobMap.get(app.jobId) : undefined;
                return (
                  <Pressable
                    key={app.id}
                    onPress={() => openApplicantDetail(app)}
                    style={({ pressed }) => [styles.listItem, pressed && styles.listItemPressed]}
                  >
                    <Text numberOfLines={1} style={styles.rowTitle}>
                      {app.fullName}
                    </Text>
                    <Text numberOfLines={1} style={styles.subMeta}>
                      {job?.title || app.jobTitle || 'Vị trí tuyển dụng'}
                      {app.source ? ` · ${app.source}` : ''}
                    </Text>
                    <Text numberOfLines={1} style={styles.subMeta}>
                      {[app.phone, app.email].filter(Boolean).join(' · ') || 'Chưa có liên hệ'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )
        ) : !filteredInterviews.length ? (
          <View style={styles.stateCard}>
            <IgenHrEmptyState message="Chưa có lịch phỏng vấn nào." />
          </View>
        ) : (
          <View style={styles.list}>
            {filteredInterviews.map((iv) => {
              const app = appMap.get(iv.applicantId);
              const job = jobMap.get(iv.jobId);
              return (
                <Pressable
                  key={iv.id}
                  onPress={() => {
                    setSelectedInterview(iv);
                    setIvResultDraft(iv.result || '');
                    setIvNotesDraft(iv.notes || '');
                  }}
                  style={({ pressed }) => [styles.listItem, pressed && styles.listItemPressed]}
                >
                  <Text numberOfLines={1} ellipsizeMode="tail" style={styles.rowTitleLine}>
                    <Text style={styles.rowTitle}>{app?.fullName || 'Ứng viên'}</Text>
                    <Text style={styles.rowRoleMuted}> · {job?.title || 'Vị trí tuyển dụng'}</Text>
                  </Text>

                  <View style={styles.metaIconRow}>
                    <Clock size={13} strokeWidth={1.7} color="#64748B" />
                    <Text numberOfLines={1} style={styles.subMeta}>
                      {formatDateTime(iv.scheduledStart)} · {INTERVIEW_FORMAT_LABELS[iv.format]}
                    </Text>
                  </View>

                  {iv.location ? (
                    <View style={styles.metaIconRow}>
                      <MapPin size={13} strokeWidth={1.7} color="#64748B" />
                      <Text numberOfLines={1} style={styles.subMeta}>
                        {iv.location}
                      </Text>
                    </View>
                  ) : null}

                  {iv.notes ? (
                    <Text numberOfLines={1} ellipsizeMode="tail" style={styles.noteLine}>
                      {iv.notes}
                    </Text>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        )}
        </AnimatedFilterContent>

        {/* Job Detail Full-Screen Page */}
        <FullScreenFormModal
          visible={Boolean(selectedJob) && !jobModalMode}
          title={selectedJob?.title || 'Chi tiết tin tuyển dụng'}
          onClose={() => setSelectedJob(null)}
          menuItems={
            selectedJob && canManage
              ? [
                  {
                    key: 'edit',
                    label: 'Chỉnh sửa tin tuyển dụng',
                    icon: <HrEditIcon size={20} />,
                    onPress: () => openJobEditor(selectedJob),
                  },
                  {
                    key: 'delete',
                    label: 'Xóa tin tuyển dụng',
                    icon: <HrTrashIcon size={20} />,
                    destructive: true,
                    onPress: () => onDeleteJob(selectedJob),
                  },
                ]
              : undefined
          }
        >
          {selectedJob ? (
            <View style={{ paddingBottom: 16 }}>
              <HrFormSectionTitle title="Thông tin tuyển dụng" />

              {canManage ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setJobStatusSheetOpen(true)}
                  style={({ pressed }) => [styles.infoRow, pressed && styles.listItemPressed]}
                >
                  <Text style={styles.detailLabel}>Trạng thái</Text>
                  <View style={styles.statusValueRow}>
                    <Text style={styles.infoVal}>
                      {JOB_STATUS_LABELS[selectedJob.status || 'draft'] || selectedJob.status || 'Nháp'}
                    </Text>
                    <ChevronRight size={15} strokeWidth={1.8} color="#94A3B8" />
                  </View>
                </Pressable>
              ) : (
                <View style={styles.infoRow}>
                  <Text style={styles.detailLabel}>Trạng thái</Text>
                  <Text style={styles.infoVal}>
                    {JOB_STATUS_LABELS[selectedJob.status || 'draft'] || selectedJob.status || 'Nháp'}
                  </Text>
                </View>
              )}

              <View style={styles.infoRow}>
                <Text style={styles.detailLabel}>Phòng ban</Text>
                <Text style={styles.infoVal}>{selectedJob.department || '—'}</Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.detailLabel}>Địa điểm</Text>
                <Text style={styles.infoVal}>{selectedJob.location || '—'}</Text>
              </View>
              {selectedJob.workplaceType ? (
                <View style={styles.infoRow}>
                  <Text style={styles.detailLabel}>Hình thức</Text>
                  <Text style={styles.infoVal}>
                    {WORKPLACE_LABELS[selectedJob.workplaceType] || selectedJob.workplaceType}
                  </Text>
                </View>
              ) : null}
              <View style={styles.infoRow}>
                <Text style={styles.detailLabel}>Số lượng tuyển</Text>
                <Text style={styles.infoVal}>{selectedJob.headcount ?? 1}</Text>
              </View>
              {selectedJob.salaryMin || selectedJob.salaryMax ? (
                <View style={styles.infoRow}>
                  <Text style={styles.detailLabel}>Mức lương</Text>
                  <Text style={styles.infoVal}>
                    {selectedJob.salaryMin && selectedJob.salaryMax
                      ? `${formatCompactMoney(selectedJob.salaryMin)} – ${formatCompactMoney(selectedJob.salaryMax)}`
                      : formatCompactMoney(selectedJob.salaryMin || selectedJob.salaryMax || 0)}
                  </Text>
                </View>
              ) : null}
              <View style={styles.infoRow}>
                <Text style={styles.detailLabel}>Hạn ứng tuyển</Text>
                <Text
                  style={[
                    styles.infoVal,
                    !selectedJob.applicationDeadline && styles.infoValMuted,
                  ]}
                >
                  {selectedJob.applicationDeadline
                    ? new Date(selectedJob.applicationDeadline).toLocaleDateString('vi-VN')
                    : 'Chưa thiết lập'}
                </Text>
              </View>

              {(selectedJob.description ||
                selectedJob.requirements ||
                selectedJob.benefits ||
                selectedJob.jdFileUrl) ? (
                <>
                  <HrFormSectionTitle title="Nội dung tuyển dụng" style={{ marginTop: 18 }} />
                  {selectedJob.description ? (
                    <View style={styles.detailBlock}>
                      <Text style={styles.detailLabel}>Mô tả công việc</Text>
                      <Text style={styles.detailParagraph}>{selectedJob.description}</Text>
                    </View>
                  ) : null}
                  {selectedJob.requirements ? (
                    <View style={styles.detailBlock}>
                      <Text style={styles.detailLabel}>Yêu cầu ứng viên</Text>
                      <Text style={styles.detailParagraph}>{selectedJob.requirements}</Text>
                    </View>
                  ) : null}
                  {selectedJob.benefits ? (
                    <View style={styles.detailBlock}>
                      <Text style={styles.detailLabel}>Quyền lợi</Text>
                      <Text style={styles.detailParagraph}>{selectedJob.benefits}</Text>
                    </View>
                  ) : null}
                  {selectedJob.jdFileUrl ? (
                    <View style={styles.detailBlock}>
                      <Text style={styles.detailLabel}>Tài liệu đính kèm</Text>
                      <Pressable
                        onPress={() => openFilePreview({ url: selectedJob.jdFileUrl!, name: 'Tài liệu tuyển dụng' })}
                        style={styles.linkChip}
                      >
                        <ExternalLink size={12.5} color={colors.primary} />
                        <Text style={styles.linkText}>Xem file JD đính kèm</Text>
                      </Pressable>
                    </View>
                  ) : null}
                </>
              ) : null}
            </View>
          ) : null}
        </FullScreenFormModal>

        <Modal
          visible={Boolean(selectedJob) && jobStatusSheetOpen}
          transparent
          statusBarTranslucent
          animationType="slide"
          onRequestClose={() => setJobStatusSheetOpen(false)}
        >
          <Pressable
            style={styles.bottomSheetBackdrop}
            onPress={() => setJobStatusSheetOpen(false)}
          >
            <Pressable
              style={[styles.bottomSheet, { paddingBottom: Math.max(insets.bottom, 20) + 12 }]}
              onPress={() => {}}
            >
              <View style={styles.bottomSheetHandle} />
              {(['open', 'draft', 'paused', 'closed'] as const).map((st) => {
                const active = selectedJob?.status === st;
                return (
                  <Pressable
                    key={st}
                    onPress={() => {
                      setJobStatusSheetOpen(false);
                      if (selectedJob && selectedJob.status !== st) {
                        void onChangeJobStatus(selectedJob, st);
                      }
                    }}
                    style={({ pressed }) => [
                      styles.bottomSheetOption,
                      active && styles.bottomSheetOptionActive,
                      pressed && { opacity: 0.75 },
                    ]}
                  >
                    <Text
                      style={[
                        styles.bottomSheetOptionText,
                        active && styles.bottomSheetOptionTextActive,
                      ]}
                    >
                      {JOB_STATUS_LABELS[st]}
                    </Text>
                    {active ? <Check size={17} strokeWidth={2} color={colors.primary} /> : null}
                  </Pressable>
                );
              })}
            </Pressable>
          </Pressable>
        </Modal>

        {/* Create / Edit Job Full-Screen Page */}
        <FullScreenFormModal
          visible={Boolean(jobModalMode)}
          title={jobModalMode === 'edit' ? 'Sửa tin tuyển dụng' : 'Tạo tin tuyển dụng mới'}
          cancelLabel="Hủy"
          onSave={() => void onSaveJob()}
          saving={saving}
          onClose={() => setJobModalMode(null)}
        >
          <View>
            <HrFormSectionTitle title="Thông tin vị trí tuyển dụng" />
            <HrFormInputRow label="Tiêu đề vị trí *" value={jTitle} onChangeText={setJTitle} placeholder="VD: Chuyên viên Kinh doanh" />
            <HrFormSelectRow
              label="Phòng ban"
              sheetTitle="Chọn phòng ban"
              value={jDept}
              placeholder="Chọn phòng ban"
              options={[
                { value: 'Chung', label: 'Chung' },
                ...departments.map((department) => ({
                  value: department.name,
                  label: department.name,
                })),
              ]}
              onSelect={setJDept}
            />
            <HrFormInputRow label="Số lượng" value={jHeadcount} onChangeText={setJHeadcount} keyboardType="numeric" placeholder="1" />
            <HrFormInputRow label="Địa điểm làm việc" value={jLocation} onChangeText={setJLocation} placeholder="Hà Nội / TP.HCM" />
            <HrFormDateRow
              label="Hạn ứng tuyển"
              mode="date"
              value={jApplicationDeadline}
              onChange={setJApplicationDeadline}
              allowClear
              placeholder="Chọn hạn nhận hồ sơ"
            />
            <HrFormSelectRow
              label="Hình thức làm việc"
              sheetTitle="Chọn hình thức làm việc"
              value={jWorkplace}
              options={(['onsite', 'hybrid', 'remote'] as const).map((wp) => ({
                value: wp,
                label: WORKPLACE_LABELS[wp],
              }))}
              onSelect={(val) => setJWorkplace(val as typeof jWorkplace)}
            />
            <HrFormInputRow label="Mô tả công việc" value={jDesc} onChangeText={setJDesc} multiline placeholder="Nhập mô tả công việc..." />
            <HrFormInputRow label="Yêu cầu ứng viên" value={jReq} onChangeText={setJReq} multiline placeholder="Nhập yêu cầu ứng viên..." />
            <HrFormInputRow label="Quyền lợi" value={jBenefits} onChangeText={setJBenefits} multiline placeholder="Nhập quyền lợi..." last />
          </View>
        </FullScreenFormModal>

        {renderApplicantModal()}

        {/* Create Interview Full-Screen Page */}
        <FullScreenFormModal
          visible={ivModalOpen}
          title="Lên lịch phỏng vấn"
          cancelLabel="Hủy"
          onSave={() => void onCreateInterview()}
          saving={saving}
          onClose={() => setIvModalOpen(false)}
        >
          <View>
            <HrFormSectionTitle title="Thông tin lịch phỏng vấn" />
            <HrFormSelectRow
              label="Chọn ứng viên *"
              sheetTitle="Chọn ứng viên"
              value={ivApplicantId}
              placeholder="Chọn ứng viên"
              options={applicants.map((a) => ({
                value: a.id,
                label: a.fullName,
                subtitle: jobMap.get(a.jobId || '')?.title || a.phone || undefined,
              }))}
              onSelect={setIvApplicantId}
            />
            <HrFormInputRow
              label="Vị trí"
              value={jobMap.get(appMap.get(ivApplicantId)?.jobId || '')?.title || 'Tự động theo ứng viên'}
              onChangeText={() => { }}
              editable={false}
            />
            <HrFormDateRow label="Ngày phỏng vấn *" mode="date" value={ivDate} onChange={setIvDate} placeholder="Chọn ngày phỏng vấn" />
            <HrFormDateRow label="Giờ bắt đầu" mode="time" value={ivStart} onChange={setIvStart} placeholder="Chọn giờ bắt đầu" />
            <HrFormDateRow label="Giờ kết thúc" mode="time" value={ivEnd} onChange={setIvEnd} placeholder="Chọn giờ kết thúc" />
            <HrFormSelectRow
              label="Hình thức"
              sheetTitle="Chọn hình thức phỏng vấn"
              value={ivFormat}
              options={(['onsite', 'online', 'phone'] as const).map((f) => ({
                value: f,
                label: INTERVIEW_FORMAT_LABELS[f],
              }))}
              onSelect={(val) => setIvFormat(val as typeof ivFormat)}
            />
            {ivFormat === 'online' ? (
              <HrFormInputRow label="Link họp" value={ivLink} onChangeText={setIvLink} autoCapitalize="none" placeholder="https://meet.google.com/..." />
            ) : (
              <HrFormInputRow label="Địa điểm" value={ivLocation} onChangeText={setIvLocation} placeholder="Phòng họp tầng 3..." />
            )}
            <HrFormSelectRow
              label="Trạng thái"
              sheetTitle="Chọn trạng thái"
              value={ivStatus}
              options={(['scheduled', 'completed', 'cancelled'] as const).map((st) => ({
                value: st,
                label: INTERVIEW_STATUS_LABELS[st],
              }))}
              onSelect={(val) => setIvStatus(val as typeof ivStatus)}
            />
            <HrFormInputRow label="Kết quả" value={ivResult} onChangeText={setIvResult} placeholder="VD: Đạt / Cần phỏng vấn vòng 2..." />
            <HrFormCustomRow label={`Người phỏng vấn (${ivInterviewerIds.length})`}>
              <View style={[styles.wrapRow, { marginTop: 6 }]}>
                {employees.length ? employees.map((emp) => {
                  const empId = emp.uid || emp.id || emp._id || '';
                  if (!empId) return null;
                  const selected = ivInterviewerIds.includes(empId);
                  return (
                    <Pressable
                      key={empId}
                      onPress={() => toggleInterviewer(empId)}
                      style={[styles.chip, selected && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, selected && styles.chipTextActive]}>
                        {emp.displayName || emp.email || empId}
                      </Text>
                    </Pressable>
                  );
                }) : (
                  <Text style={styles.muted}>Chưa có danh sách người phỏng vấn</Text>
                )}
              </View>
            </HrFormCustomRow>
            <HrFormInputRow label="Ghi chú" value={ivNotes} onChangeText={setIvNotes} multiline placeholder="Nhập ghi chú..." last />
          </View>
        </FullScreenFormModal>

        {/* Filter bottom sheet matching Employee Directory */}
        <Modal
          visible={filterSheetOpen}
          transparent
          statusBarTranslucent
          animationType="slide"
          onRequestClose={() => setFilterSheetOpen(false)}
        >
          <Pressable style={styles.filterSheetBackdrop} onPress={() => setFilterSheetOpen(false)}>
            <Pressable
              style={[styles.filterSheet, { paddingBottom: Math.max(insets.bottom, 20) + 16 }]}
              onPress={() => { }}
            >
              <View style={styles.filterSheetHandle} />
              <ScrollView style={{ maxHeight: 340 }} showsVerticalScrollIndicator={false}>
                {view === 'jobs' ? (
                  (['', 'open', 'draft', 'paused', 'closed'] as const).map((st) => {
                    const selected = jobStatusFilter === st;
                    return (
                      <Pressable
                        key={st || 'all'}
                        onPress={() => {
                          setJobStatusFilter(st);
                          setFilterSheetOpen(false);
                        }}
                        style={[styles.filterSheetRow, selected && styles.filterSheetRowActive]}
                      >
                        <Text style={[styles.filterSheetRowText, selected && styles.filterSheetRowTextActive]}>
                          {st ? JOB_STATUS_LABELS[st] : 'Tất cả trạng thái'}
                        </Text>
                        {selected ? <Check size={17} color={colors.primary} /> : null}
                      </Pressable>
                    );
                  })
                ) : view === 'applicants' ? (
                  [{ id: '', name: 'Tất cả vòng' }, ...stages].map((st) => {
                    const selected = stageFilter === st.id;
                    return (
                      <Pressable
                        key={st.id || 'all'}
                        onPress={() => {
                          setStageFilter(st.id);
                          setFilterSheetOpen(false);
                        }}
                        style={[styles.filterSheetRow, selected && styles.filterSheetRowActive]}
                      >
                        <Text style={[styles.filterSheetRowText, selected && styles.filterSheetRowTextActive]}>
                          {st.name}
                        </Text>
                        {selected ? <Check size={17} color={colors.primary} /> : null}
                      </Pressable>
                    );
                  })
                ) : (
                  (['', 'scheduled', 'completed', 'cancelled'] as const).map((st) => {
                    const selected = ivStatusFilter === st;
                    return (
                      <Pressable
                        key={st || 'all'}
                        onPress={() => {
                          setIvStatusFilter(st);
                          setFilterSheetOpen(false);
                        }}
                        style={[styles.filterSheetRow, selected && styles.filterSheetRowActive]}
                      >
                        <Text style={[styles.filterSheetRowText, selected && styles.filterSheetRowTextActive]}>
                          {st ? INTERVIEW_STATUS_LABELS[st] : 'Tất cả trạng thái'}
                        </Text>
                        {selected ? <Check size={17} color={colors.primary} /> : null}
                      </Pressable>
                    );
                  })
                )}
              </ScrollView>
            </Pressable>
          </Pressable>
        </Modal>
      </ScrollView>
      {canManage ? (
        <HrFab
          label={view === 'jobs' ? 'Thêm tin tuyển dụng' : view === 'applicants' ? 'Thêm ứng viên' : 'Thêm lịch phỏng vấn'}
          onPress={() => {
            if (view === 'jobs') openJobEditor();
            else if (view === 'applicants') openApplicantEditor();
            else openCreateInterview();
          }}
        />
      ) : null}
      {renderRecruitmentDetailModals()}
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
  filterTopBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 2, paddingBottom: 10, gap: 10 },
  filterTriggerBtn: { flexDirection: 'row', alignItems: 'center', gap: 7, flex: 1 },
  filterTriggerText: { color: colors.ink, fontSize: 15, fontWeight: '400', flexShrink: 1 },
  filterSheetBackdrop: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.35)', justifyContent: 'flex-end' },
  filterSheet: { backgroundColor: colors.white, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 18, paddingTop: 10, paddingBottom: 26 },
  filterSheetHandle: { width: 38, height: 4, borderRadius: 99, backgroundColor: '#D6DFEC', alignSelf: 'center', marginBottom: 12 },
  filterSheetRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 13, borderRadius: 12, marginBottom: 4 },
  filterSheetRowActive: { backgroundColor: '#F0F6FF' },
  filterSheetRowText: { color: colors.ink, fontSize: 14.5, fontWeight: '400' },
  filterSheetRowTextActive: { color: colors.primary, fontWeight: '500' },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  searchPill: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#F6F8FC', borderColor: '#DCE5F2', borderWidth: 1, borderRadius: 99, paddingHorizontal: 14, height: 40 },
  searchField: { flex: 1, minWidth: 0, fontSize: 13.5, color: '#111827', paddingVertical: 0 },
  primaryBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, backgroundColor: colors.primary, minHeight: 40, paddingHorizontal: 12, borderRadius: 10 },
  primaryBtnText: { color: colors.white, fontSize: 12.5, fontWeight: '600' },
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
  listItem: {
    backgroundColor: colors.white,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#EEF2F7',
    paddingHorizontal: 16,
    paddingVertical: 13,
    gap: 4,
  },
  listItemPressed: { backgroundColor: '#F8FAFC' },
  card: { ...HAIRLINE_CARD, padding: 14, gap: 6 },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  rowTitleLine: { fontSize: 14.5 },
  rowTitle: { color: '#0F172A', fontSize: 14.5, fontWeight: '600' },
  rowRoleMuted: { color: '#64748B', fontSize: 13, fontWeight: '400' },
  metaIconRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  noteLine: { color: '#475569', fontSize: 12.5, fontWeight: '400', lineHeight: 18 },
  muted: { color: '#6B7280', fontSize: 12.5, fontWeight: '400', lineHeight: 18 },
  subMeta: { color: '#64748B', fontSize: 12.5, fontWeight: '400', flexShrink: 1 },
  badge: { color: colors.primary, backgroundColor: '#EAF2FF', fontSize: 10.5, fontWeight: '500', paddingHorizontal: 8, paddingVertical: 3.5, borderRadius: 8, overflow: 'hidden' },
  badgeGreen: { color: '#16885A', backgroundColor: '#E9F8F1' },
  badgeRed: { color: '#B91C1C', backgroundColor: '#FEE2E2' },
  badgeGray: { color: '#64748B', backgroundColor: '#F1F5F9' },
  linkChip: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#F5F9FF', borderColor: '#DCE7F7', borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5, alignSelf: 'flex-start' },
  linkText: { color: '#000000', fontSize: 11.5, fontWeight: '500' },
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  jobEditIconBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 8, backgroundColor: '#EAF2FF' },
  smallGreenBtn: { backgroundColor: '#E9F8F1', paddingHorizontal: 11, paddingVertical: 6.5, borderRadius: 8 },
  smallGreenText: { color: '#16885A', fontSize: 11.5, fontWeight: '600' },
  smallRedBtn: { backgroundColor: '#FEE2E2', paddingHorizontal: 11, paddingVertical: 6.5, borderRadius: 8 },
  smallRedText: { color: '#B91C1C', fontSize: 11.5, fontWeight: '600' },
  deleteBtn: { backgroundColor: '#FEE2E2', minHeight: 44, paddingHorizontal: 18, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  transitionBox: { backgroundColor: '#F5F9FF', borderColor: '#DCE7F7', borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, padding: 12, gap: 8, marginTop: 4 },
  historyRow: { backgroundColor: '#F6F8FC', borderColor: '#E5EAF2', borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, padding: 10, gap: 2 },
  detailHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  backBtn: { ...HAIRLINE_CARD, paddingHorizontal: 12, paddingVertical: 8 },
  backBtnText: { color: '#111827', fontSize: 12.5, fontWeight: '600' },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#EEF2F7' },
  infoVal: { color: '#111827', fontSize: 13.5, fontWeight: '500', flexShrink: 1, textAlign: 'right' },
  infoValMuted: { color: '#94A3B8', fontWeight: '400' },
  infoValLeft: { color: '#374151', fontSize: 13, lineHeight: 19 },
  detailLabel: { color: '#64748B', fontSize: 13, fontWeight: '400' },
  detailBlock: { gap: 6, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#EEF2F7' },
  detailParagraph: { color: '#111827', fontSize: 13.5, lineHeight: 21 },
  detailEmptyText: { color: '#94A3B8', fontSize: 13, fontWeight: '400' },
  detailStatusText: { color: colors.primary, fontSize: 13, fontWeight: '500' },
  detailMetaTime: { color: '#94A3B8', fontSize: 12, fontWeight: '400' },
  statusValueRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  bottomSheetBackdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.4)', justifyContent: 'flex-end' },
  bottomSheet: { backgroundColor: colors.white, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 16, paddingTop: 10 },
  bottomSheetHandle: { width: 38, height: 4, borderRadius: 99, backgroundColor: '#D6DFEC', alignSelf: 'center', marginBottom: 12 },
  bottomSheetOption: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 13, borderRadius: 12, marginBottom: 4 },
  bottomSheetOptionActive: { backgroundColor: '#F0F6FF' },
  bottomSheetOptionText: { color: '#111827', fontSize: 14.5, fontWeight: '400' },
  bottomSheetOptionTextActive: { color: colors.primary, fontWeight: '600' },
  skillChip: { backgroundColor: '#EAF2FF', color: colors.primary, fontSize: 11, fontWeight: '500', paddingHorizontal: 9, paddingVertical: 3.5, borderRadius: 99, overflow: 'hidden' },

  backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.35)', justifyContent: 'center', padding: 16 },
  sheet: { backgroundColor: colors.white, borderRadius: 20, overflow: 'hidden', padding: 18, gap: 8, maxHeight: '90%' },
  sheetTitle: { color: '#111827', fontSize: 16, fontWeight: '600' },
  closeText: { color: colors.primary, fontSize: 13, fontWeight: '600' },
  label: { color: '#374151', fontSize: 12.5, fontWeight: '500', marginTop: 4 },
  field: { backgroundColor: '#F6F8FC', borderColor: '#DCE5F2', borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 13.5, color: '#111827' },
  departmentDropdownButton: { backgroundColor: '#F6F8FC', borderColor: '#DCE5F2', borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  departmentDropdownText: { color: '#111827', fontSize: 13.5, flexShrink: 1 },
  departmentPlaceholder: { color: '#94A3B8' },
  departmentDropdownMenu: { maxHeight: 150, marginTop: 4, borderColor: '#DCE5F2', borderWidth: 1, borderRadius: 10, backgroundColor: colors.white, overflow: 'hidden' },
  departmentDropdownOption: { paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#EEF2F7' },
  departmentEmptyText: { color: '#6B7280', fontSize: 12, padding: 10 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { backgroundColor: colors.white, borderColor: '#E5EAF2', borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 99 },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { color: '#6B7280', fontSize: 11.5, fontWeight: '500' },
  chipTextActive: { color: colors.white, fontWeight: '600' },
  submitBtn: { backgroundColor: colors.primary, minHeight: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  submitBtnText: { color: colors.white, fontSize: 13.5, fontWeight: '600' },
  disabled: { opacity: 0.45 },
});
