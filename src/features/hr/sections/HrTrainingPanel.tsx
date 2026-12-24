import { CenteredPageLoader } from '@/components/BrandLoader';
import { PopupError } from '@/components/PopupError';
import { FullScreenFormModal } from '@/components/FullScreenFormModal';
import { File as ExpoFile } from 'expo-file-system';
import * as DocumentPicker from '@/core/files/documentPicker';
import { withAppLockSuspended } from '@/core/auth/appLockSuspension';
import { fileUploadStyles, FILE_UPLOAD_COLOR } from '@/theme/fileUpload';
import { checkResourceUploadSize, ResourceUploadSizeError, type ResourceUploadLimits } from '@/features/resourceUploadLimits';
import { getResourceUploadLimits } from '@/features/resourcesApi';
import {
  HrFormCustomRow,
  HrFormInputRow,
  HrFormSectionTitle,
  HrFormSelectRow,
  HrFormSwitchRow,
} from '@/features/hr/components/HrFormFields';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  Check,
  Circle,
  CircleCheck,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Clock3,
  Eye,
  FileText,
  Paperclip,
  Pencil,
  Play,
  Plus,
  Trash2,
  Upload,
  UserRound,
  Video,
  X,
} from 'lucide-react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { Card } from '@/components/Card';
import { IgenHrEmptyState } from '@/components/EmptyStateIllustration';
import { HrEditIcon, HrTrashIcon } from '@/features/hr/components/HrActionIcons';
import { InlineLessonFilePreview } from '@/features/hr/components/InlineLessonFilePreview';
import { openFilePreview } from '@/components/FilePreviewHost';
import { showHrConfirm } from '@/features/hr/components/HrConfirmModal';
import { HrFab } from '@/features/hr/components/HrFab';
import { HrNoticeHost, showHrNotice } from '@/features/hr/components/HrNoticeModal';
import { useAuth } from '@/core/auth/AuthProvider';
import { ApiError } from '@/core/network/apiClient';
import {
  createTrainingCourse,
  createTrainingEnrollment,
  deleteTrainingCourse,
  listHrEmployees,
  listTrainingCourses,
  listTrainingEnrollments,
  updateTrainingCourse,
  updateTrainingEnrollment,
  uploadHrMediaFile,
} from '@/features/hr/hrApi';
import type {
  HrEmployee,
  HrTrainingCourse,
  HrTrainingEnrollment,
  HrTrainingLesson,
  HrTrainingQuiz,
} from '@/features/hr/types';
import { colors } from '@/theme/colors';

const CATEGORIES = ['Văn hóa', 'Kỹ thuật', 'Kinh doanh', 'Công nghệ'] as const;

function formatDate(value?: string): string {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('vi-VN');
}

function lessonAttachments(lesson: HrTrainingLesson) {
  return lesson.attachments?.length
    ? lesson.attachments
    : lesson.url && (lesson.fileName || (lesson.type !== 'video' && lesson.type !== 'youtube'))
      ? [{ url: lesson.url, fileName: lesson.fileName || lesson.title, uploadToken: lesson.uploadToken }]
      : [];
}

function savedLessonFilesMatch(saved: HrTrainingCourse, requested: HrTrainingLesson[]): boolean {
  return requested.every((lesson, index) => {
    const expected = lessonAttachments(lesson);
    if (!expected.length) return true;
    const actual = saved.lessons?.[index];
    if (!actual) return false;
    const savedFiles = lessonAttachments(actual);
    return expected.every((file) => savedFiles.some((persisted) => persisted.url === file.url));
  });
}

async function ensureLessonFilesSaved(saved: HrTrainingCourse, requested: HrTrainingLesson[]) {
  if (savedLessonFilesMatch(saved, requested)) return { course: saved, onlyFirstFileSaved: false };
  const legacyLessons = requested.map((lesson) => {
    const first = lessonAttachments(lesson)[0];
    return first ? { ...lesson, url: first.url, fileName: first.fileName, uploadToken: first.uploadToken, attachments: undefined } : lesson;
  });
  const retried = await updateTrainingCourse(saved.id, { lessons: legacyLessons });
  if (!savedLessonFilesMatch(retried, legacyLessons)) {
    throw new Error('Chưa lưu được tệp bài giảng. Vui lòng thử lại.');
  }
  return { course: retried, onlyFirstFileSaved: requested.some((lesson) => lessonAttachments(lesson).length > 1) };
}

function lessonUploadErrorMessage(cause: unknown, fileName: string) {
  const raw = cause instanceof Error ? cause.message : `Không tải được tệp “${fileName}”.`;
  if (cause instanceof ResourceUploadSizeError) return raw;
  if (cause instanceof ApiError) {
    if (cause.status === 0) return 'Chưa kết nối được để tải tệp. Kiểm tra mạng rồi thử lại.';
    if (cause.status === 413) return raw;
    if (cause.status === 401) return 'Phiên đăng nhập đã hết hạn. Đăng nhập lại rồi thử tải tệp.';
    if (cause.status === 403) return 'Bạn chưa có quyền tải tệp lên bài giảng.';
    return `Chưa tải được tệp “${fileName}”. Vui lòng thử lại sau.`;
  }
  if (/UnknownHostException|Unable to resolve host|No address associated with hostname/i.test(raw)) {
    return 'Chưa kết nối được để tải tệp. Kiểm tra mạng rồi thử lại.';
  }
  if (/Network request failed|fetch failed/i.test(raw)) {
    return 'Chưa kết nối được để tải tệp. Kiểm tra mạng rồi thử lại.';
  }
  if (/^(Không đọc được tệp|Không chuyển được tệp|Tệp không có dữ liệu|Không đọc được dung lượng tệp)/.test(raw)) return raw;
  return `Chưa tải được tệp “${fileName}”. Vui lòng thử lại sau.`;
}


function getYoutubeThumbnailUrl(rawUrl?: string): string | null {
  if (!rawUrl) return null;
  const match = rawUrl
    .trim()
    .match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/|v\/))([A-Za-z0-9_-]{11})/i);
  return match?.[1] ? `https://img.youtube.com/vi/${match[1]}/hqdefault.jpg` : null;
}

function IntroCourseIcon({ size = 17, color = colors.ink }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {/* Clean course overview card with info dot & structured intro lines */}
      <Rect
        x="3.5"
        y="4"
        width="17"
        height="16"
        rx="3"
        stroke={color}
        strokeWidth="1.65"
      />
      {/* Top header divider */}
      <Path d="M3.5 9H20.5" stroke={color} strokeWidth="1.5" />
      {/* Mini header dots */}
      <Path d="M6.8 6.5H7.2" stroke={color} strokeWidth="2" strokeLinecap="round" />
      <Path d="M9.8 6.5H10.2" stroke={color} strokeWidth="2" strokeLinecap="round" />
      {/* Small info "i" mark on left + intro text lines on right */}
      <Path d="M7.5 12.2H7.55" stroke={color} strokeWidth="2" strokeLinecap="round" />
      <Path d="M7.5 14.6V17" stroke={color} strokeWidth="1.65" strokeLinecap="round" />
      <Path d="M11 13H17.2" stroke={color} strokeWidth="1.6" strokeLinecap="round" />
      <Path d="M11 16.3H15.5" stroke={color} strokeWidth="1.6" strokeLinecap="round" />
    </Svg>
  );
}

function LessonCountIcon({ size = 14, color = colors.muted }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {/* Stacked book / lesson cover with bookmark & page detail lines */}
      <Rect
        x="4"
        y="3.5"
        width="16"
        height="17"
        rx="2.4"
        stroke={color}
        strokeWidth="1.85"
      />
      {/* Left binding spine */}
      <Path d="M8 3.5V20.5" stroke={color} strokeWidth="1.75" />
      {/* Bookmark tab at top-right */}
      <Path
        d="M14.5 3.5V9.2L16.25 7.9L18 9.2V3.5"
        stroke={color}
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Crisp lesson text lines */}
      <Path d="M11 12.2H17" stroke={color} strokeWidth="1.65" strokeLinecap="round" />
      <Path d="M11 15.6H15.5" stroke={color} strokeWidth="1.65" strokeLinecap="round" />
    </Svg>
  );
}

function CourseCategoryIcon({ size = 14, color = colors.muted }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x="3.5" y="3.5" width="7" height="7" rx="1.8" stroke={color} strokeWidth="1.75" />
      <Rect x="13.5" y="3.5" width="7" height="7" rx="1.8" stroke={color} strokeWidth="1.75" />
      <Rect x="3.5" y="13.5" width="7" height="7" rx="1.8" stroke={color} strokeWidth="1.75" />
      <Rect x="13.5" y="13.5" width="7" height="7" rx="3.5" stroke={color} strokeWidth="1.75" />
    </Svg>
  );
}

function CourseRequirementIcon({
  size = 14,
  color = colors.muted,
  variant = 'optional',
}: {
  size?: number;
  color?: string;
  variant?: 'done' | 'required' | 'optional';
}) {
  if (variant === 'done') {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path
          d="M12 3.2L19 6.2V11.8C19 16.1 16 19.6 12 20.8C8 19.6 5 16.1 5 11.8V6.2L12 3.2Z"
          stroke={color}
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
        <Path
          d="M8.8 12.1L11 14.3L15.4 9.9"
          stroke={color}
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    );
  }
  if (variant === 'required') {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path
          d="M12 3.2L19 6.2V11.8C19 16.1 16 19.6 12 20.8C8 19.6 5 16.1 5 11.8V6.2L12 3.2Z"
          stroke={color}
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
        <Path d="M12 8.6V12.6" stroke={color} strokeWidth="1.85" strokeLinecap="round" />
        <Path d="M12 15.6H12.05" stroke={color} strokeWidth="2.1" strokeLinecap="round" />
      </Svg>
    );
  }
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M6.5 4.2C6.5 3.65 6.95 3.2 7.5 3.2H16.5C17.05 3.2 17.5 3.65 17.5 4.2V20.2L12 16.7L6.5 20.2V4.2Z"
        stroke={color}
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function HrTrainingPanel({
  companyCode,
  canManage,
}: {
  companyCode?: string;
  canManage: boolean;
}) {
  const { user } = useAuth();
  const currentUid = user?._id || user?.id || '';
  const userLevel = (user as { level?: number } | null)?.level;
  const roleLower = String(user?.role || '').toLowerCase();
  const isAdmin = roleLower === 'admin' || roleLower === 'superadmin';
  const isSupervisor =
    canManage ||
    isAdmin ||
    roleLower === 'manager' ||
    roleLower === 'branch_owner' ||
    (typeof userLevel === 'number' && userLevel <= 3);

  const [courses, setCourses] = useState<HrTrainingCourse[]>([]);
  const [myEnrollments, setMyEnrollments] = useState<HrTrainingEnrollment[]>([]);
  const [companyEnrollments, setCompanyEnrollments] = useState<HrTrainingEnrollment[]>([]);
  const [employees, setEmployees] = useState<HrEmployee[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // List filters
  const [search, setSearch] = useState('');
  const [monitorUid, setMonitorUid] = useState<string>('');
  const [monitorModalOpen, setMonitorModalOpen] = useState(false);

  // Study / Detail screen state
  const [selectedCourse, setSelectedCourse] = useState<HrTrainingCourse | null>(null);
  const [activeIndex, setActiveIndex] = useState<number>(-1); // -1 = intro, 0..n-1 = lesson, n = quiz
  const [studyDirection, setStudyDirection] = useState<'forward' | 'back'>('forward');
  const [quizAnswers, setQuizAnswers] = useState<Record<number, number>>({});
  const [quizSubmitted, setQuizSubmitted] = useState(false);
  const [quizErrors, setQuizErrors] = useState<Record<number, boolean>>({});
  const [submittingProgress, setSubmittingProgress] = useState(false);

  // Create / Edit Course modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<HrTrainingCourse | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formCategory, setFormCategory] = useState<string>('Văn hóa');
  const [formDuration, setFormDuration] = useState('');
  const [formRequired, setFormRequired] = useState(false);
  const [formAutoOnboarding, setFormAutoOnboarding] = useState(false);
  const [formLessons, setFormLessons] = useState<HrTrainingLesson[]>([]);
  const [formQuizzes, setFormQuizzes] = useState<HrTrainingQuiz[]>([]);
  const [contentEditorOpen, setContentEditorOpen] = useState(false);
  const [contentEditorKind, setContentEditorKind] = useState<'lesson' | 'quiz'>('lesson');
  const [editingContentIndex, setEditingContentIndex] = useState<number | null>(null);
  const [lessonDraft, setLessonDraft] = useState<HrTrainingLesson>({ title: '', type: 'text', url: '', content: '' });
  const [selectedLessonFileUrl, setSelectedLessonFileUrl] = useState<string | null>(null);
  const [uploadingLessonFiles, setUploadingLessonFiles] = useState(false);
  const lessonUploadController = useRef<AbortController | null>(null);
  const lessonUploadQueue = useRef<{ id: number; asset: DocumentPicker.DocumentPickerAsset }[]>([]);
  const lessonUploadRunning = useRef(false);
  const nextLessonUploadId = useRef(0);
  const [currentLessonFile, setCurrentLessonFile] = useState<string | null>(null);
  const [queuedLessonFiles, setQueuedLessonFiles] = useState<{ id: number; name: string }[]>([]);
  const [quizDraft, setQuizDraft] = useState<HrTrainingQuiz>({ question: '', options: ['', ''], correctOptionIndex: 0 });
  const [savingCourse, setSavingCourse] = useState(false);

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError(null);
      try {
        const [courseList, mine, compEnrolls, empList] = await Promise.all([
          listTrainingCourses(companyCode),
          currentUid ? listTrainingEnrollments({ uid: currentUid }).catch(() => []) : Promise.resolve([]),
          isSupervisor && companyCode
            ? listTrainingEnrollments({ companyCode }).catch(() => [])
            : Promise.resolve([]),
          isSupervisor && companyCode ? listHrEmployees(companyCode).catch(() => []) : Promise.resolve([]),
        ]);
        setCourses(courseList);
        setMyEnrollments(mine);
        setCompanyEnrollments(compEnrolls);
        setEmployees(empList);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Không tải được dữ liệu đào tạo.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [companyCode, currentUid, isSupervisor],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const activeEnrollList = monitorUid ? companyEnrollments : myEnrollments;
  const targetUid = monitorUid || currentUid;

  const findEnrollment = useCallback(
    (courseId: string) => activeEnrollList.find((e) => e.courseId === courseId && e.uid === targetUid),
    [activeEnrollList, targetUid],
  );

  const filteredCourses = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return courses;
    return courses.filter(
      (c) =>
        (c.title || c.name || '').toLowerCase().includes(q) ||
        (c.category || '').toLowerCase().includes(q) ||
        (c.instructor || '').toLowerCase().includes(q),
    );
  }, [courses, search]);

  const openCourseDetail = useCallback(
    async (course: HrTrainingCourse) => {
      setSelectedCourse(course);
      setQuizAnswers({});
      setQuizSubmitted(false);
      setQuizErrors({});

      const existing = myEnrollments.find((e) => e.courseId === course.id && e.uid === currentUid);
      if (!existing && !monitorUid && currentUid) {
        // Tự động ghi danh như bản web khi bấm vào học
        try {
          const created = await createTrainingEnrollment({
            courseId: course.id,
            courseTitle: course.title || course.name || 'Khóa học',
            uid: currentUid,
            userName: user?.displayName || user?.email || 'Nhân viên',
            companyCode: course.companyCode || companyCode,
          });
          setMyEnrollments((prev) => [...prev, created]);
          void updateTrainingCourse(course.id, {
            enrolledCount: (course.enrolledCount || 0) + 1,
          }).catch(() => undefined);
          setCourses((prev) =>
            prev.map((c) =>
              c.id === course.id ? { ...c, enrolledCount: (c.enrolledCount || 0) + 1 } : c,
            ),
          );
          setActiveIndex(-1);
        } catch {
          setActiveIndex(-1);
        }
        return;
      }

      if (existing) {
        const completed = existing.completedLessons || [];
        const lessons = course.lessons || [];
        let nextIdx = -1;
        for (let i = 0; i < lessons.length; i++) {
          if (!completed.includes(`lesson_${i}`)) {
            nextIdx = i;
            break;
          }
        }
        if (nextIdx === -1 && lessons.length > 0 && !existing.quizPassed && (course.quizzes?.length ?? 0) > 0) {
          nextIdx = lessons.length;
        }
        setActiveIndex(nextIdx);
      } else {
        setActiveIndex(-1);
      }
    },
    [companyCode, currentUid, monitorUid, myEnrollments, user?.displayName, user?.email],
  );

  const ensureMyEnrollment = useCallback(
    async (course: HrTrainingCourse): Promise<HrTrainingEnrollment | null> => {
      const existing = myEnrollments.find((e) => e.courseId === course.id && e.uid === currentUid);
      if (existing) return existing;
      if (!currentUid) return null;
      const created = await createTrainingEnrollment({
        courseId: course.id,
        courseTitle: course.title || course.name || 'Khóa học',
        uid: currentUid,
        userName: user?.displayName || user?.email || 'Nhân viên',
        companyCode: course.companyCode || companyCode,
      });
      setMyEnrollments((prev) => [...prev, created]);
      return created;
    },
    [companyCode, currentUid, myEnrollments, user?.displayName, user?.email],
  );

  const handleMarkLessonComplete = useCallback(
    async (lessonIdx: number) => {
      if (!selectedCourse || submittingProgress) return;
      const lessons = selectedCourse.lessons || [];
      const hasQuiz = (selectedCourse.quizzes?.length ?? 0) > 0;

      setSubmittingProgress(true);
      try {
        const enroll = await ensureMyEnrollment(selectedCourse);
        if (!enroll) return;
        const completed = enroll.completedLessons || [];
        const key = `lesson_${lessonIdx}`;
        const alreadyCourseDone = (enroll.progress ?? 0) >= 100 || enroll.status === 'completed';

        if (!completed.includes(key)) {
          const nextCompleted = [...completed, key];
          const totalItems = lessons.length + (hasQuiz ? 1 : 0);
          const finishedItems = nextCompleted.length + (enroll.quizPassed ? 1 : 0);
          const progress = Math.round((finishedItems / (totalItems || 1)) * 100);
          const isDone = progress >= 100;
          const status = isDone ? 'completed' : 'in_progress';

          await updateTrainingEnrollment(enroll.id, {
            completedLessons: nextCompleted,
            progress,
            status,
            ...(isDone ? { completedAt: new Date().toISOString() } : {}),
          });

          setMyEnrollments((prev) =>
            prev.map((e) =>
              e.id === enroll.id ? { ...e, completedLessons: nextCompleted, progress, status } : e,
            ),
          );
        }

        if (lessonIdx < lessons.length - 1) {
          setStudyDirection('forward');
          setActiveIndex(lessonIdx + 1);
        } else if (hasQuiz) {
          setStudyDirection('forward');
          setActiveIndex(lessons.length);
        } else {
          if (!alreadyCourseDone) {
            showHrNotice('Chúc mừng', `Bạn đã hoàn thành khóa học "${selectedCourse.title || selectedCourse.name}"!`);
          }
          setSelectedCourse(null);
          void load(true);
        }
      } catch (err) {
        showHrNotice('Lỗi', err instanceof Error ? err.message : 'Không thể lưu tiến độ bài học.');
      } finally {
        setSubmittingProgress(false);
      }
    },
    [ensureMyEnrollment, load, selectedCourse, submittingProgress],
  );

  const handleSubmitQuiz = useCallback(async () => {
    if (!selectedCourse || submittingProgress) return;
    const quizzes = selectedCourse.quizzes || [];
    if (!quizzes.length) return;

    const unanswered = quizzes.some((_, idx) => quizAnswers[idx] === undefined);
    if (unanswered) {
      showHrNotice('Chưa hoàn tất', 'Vui lòng trả lời đầy đủ tất cả các câu hỏi trắc nghiệm.');
      return;
    }

    let allCorrect = true;
    const errs: Record<number, boolean> = {};
    for (let i = 0; i < quizzes.length; i++) {
      if (quizAnswers[i] !== quizzes[i].correctOptionIndex) {
        allCorrect = false;
        errs[i] = true;
      }
    }

    setQuizSubmitted(true);
    setQuizErrors(errs);

    if (!allCorrect) {
      showHrNotice('Chưa đạt', 'Có câu trả lời chưa đúng. Hãy kiểm tra lại các câu được đánh dấu đỏ.');
      return;
    }

    setSubmittingProgress(true);
    try {
      const enroll = await ensureMyEnrollment(selectedCourse);
      if (!enroll) return;
      const totalItems = (selectedCourse.lessons?.length ?? 0) + 1;
      const finishedItems = (enroll.completedLessons?.length ?? 0) + 1;
      const progress = Math.round((finishedItems / (totalItems || 1)) * 100);
      const isDone = progress >= 100;
      const status = isDone ? 'completed' : 'in_progress';

      await updateTrainingEnrollment(enroll.id, {
        quizPassed: true,
        progress,
        status,
        ...(isDone ? { completedAt: new Date().toISOString() } : {}),
      });

      setMyEnrollments((prev) =>
        prev.map((e) => (e.id === enroll.id ? { ...e, quizPassed: true, progress, status } : e)),
      );
      showHrNotice('Xuất sắc!', 'Bạn đã trả lời đúng 100% các câu hỏi trắc nghiệm!');
    } catch (err) {
      if (err instanceof ApiError && [502, 503, 504].includes(err.status)) {
        showHrNotice('ERP đang tạm thời gián đoạn', 'Câu trả lời của bạn vẫn được giữ lại. Hãy thử nộp lại sau giây lát.', 'error');
      } else {
        showHrNotice('Lỗi', err instanceof Error ? err.message : 'Không thể lưu kết quả bài thi.', 'error');
      }
    } finally {
      setSubmittingProgress(false);
    }
  }, [ensureMyEnrollment, quizAnswers, selectedCourse, submittingProgress]);

  const handleCompleteDirectly = useCallback(async () => {
    if (!selectedCourse || submittingProgress) return;
    setSubmittingProgress(true);
    try {
      const enroll = await ensureMyEnrollment(selectedCourse);
      if (!enroll) return;
      await updateTrainingEnrollment(enroll.id, {
        progress: 100,
        status: 'completed',
        completedAt: new Date().toISOString(),
      });
      setMyEnrollments((prev) =>
        prev.map((e) => (e.id === enroll.id ? { ...e, progress: 100, status: 'completed' } : e)),
      );
      showHrNotice('Hoàn thành', `Đã đánh dấu hoàn thành khóa học "${selectedCourse.title || selectedCourse.name}".`);
      setSelectedCourse(null);
      void load(true);
    } catch (err) {
      showHrNotice('Lỗi', err instanceof Error ? err.message : 'Không thể hoàn thành khóa học.');
    } finally {
      setSubmittingProgress(false);
    }
  }, [ensureMyEnrollment, load, selectedCourse, submittingProgress]);

  const openCreateCourse = useCallback(() => {
    setEditingCourse(null);
    setFormTitle('');
    setFormDesc('');
    setFormCategory('Văn hóa');
    setFormDuration('');
    setFormRequired(false);
    setFormAutoOnboarding(false);
    setFormLessons([]);
    setFormQuizzes([]);
    setContentEditorOpen(false);
    setFormOpen(true);
  }, []);

  const openEditCourse = useCallback((course: HrTrainingCourse) => {
    setEditingCourse(course);
    setFormTitle(course.title || course.name || '');
    setFormDesc(course.description || '');
    setFormCategory(course.category || 'Văn hóa');
    setFormDuration(course.duration || '');
    setFormRequired(Boolean(course.isRequired));
    setFormAutoOnboarding(Boolean(course.autoAssignOnboarding));
    setFormLessons(course.lessons ? course.lessons.map((l) => ({ ...l })) : []);
    setFormQuizzes(
      course.quizzes ? course.quizzes.map((q) => ({ ...q, options: [...q.options] })) : [],
    );
    setContentEditorOpen(false);
    setFormOpen(true);
  }, []);

  const openLessonEditor = useCallback((index?: number) => {
    const lesson = typeof index === 'number' ? formLessons[index] : undefined;
    setContentEditorKind('lesson');
    setEditingContentIndex(typeof index === 'number' ? index : null);
    setLessonDraft(lesson ? { ...lesson } : { title: '', type: 'text', url: '', content: '' });
    setContentEditorOpen(true);
  }, [formLessons]);

  const drainLessonUploadQueue = useCallback(async () => {
    if (lessonUploadRunning.current) return;
    lessonUploadRunning.current = true;
    setUploadingLessonFiles(true);
    let uploadLimits: Awaited<ReturnType<typeof getResourceUploadLimits>> | null = null;
    try {
      while (lessonUploadQueue.current.length) {
        const next = lessonUploadQueue.current.shift()!;
        setQueuedLessonFiles((current) => current.filter((item) => item.id !== next.id));
        setCurrentLessonFile(next.asset.name);
        const controller = new AbortController();
        lessonUploadController.current = controller;
        let uploadStep: 'check-size' | 'send-file' = 'check-size';
        try {
          // The allowance is the same for the whole batch. Avoid an extra
          // network request for every selected document.
          const limits: ResourceUploadLimits = uploadLimits || await getResourceUploadLimits(controller.signal);
          uploadLimits = limits;
          let size = next.asset.size || 0;
          try {
            const localFile = new ExpoFile(next.asset.uri);
            if (localFile.exists) size = Math.max(size, localFile.size || 0);
          } catch {
            // Some document providers return a valid size but no readable file metadata.
          }
          if (!size) throw new Error(`Không đọc được dung lượng tệp “${next.asset.name}”. Vui lòng chọn lại tệp.`);
          checkResourceUploadSize({ name: next.asset.name, mimeType: next.asset.mimeType, size }, limits);
          uploadStep = 'send-file';
          const file = await uploadHrMediaFile({ ...next.asset, size }, 'hr.training', controller.signal);
          if (controller.signal.aborted) continue;
          setLessonDraft((current) => ({
            ...current,
            ...(current.type === 'video' || current.type === 'youtube' ? {} : { url: '', fileName: undefined, uploadToken: undefined }),
            attachments: [...lessonAttachments(current), { url: file.url, fileName: file.name, uploadToken: file.uploadToken }],
          }));
        } catch (cause) {
          if (!controller.signal.aborted) {
            console.warn('[hr.training] lesson upload failed', {
              step: uploadStep,
              extension: next.asset.name.match(/\.[a-z0-9]+$/i)?.[0] || '',
              mimeType: next.asset.mimeType,
              size: next.asset.size,
              status: cause instanceof ApiError ? cause.status : undefined,
              reason: cause instanceof Error ? cause.message : String(cause),
            });
            const message = lessonUploadErrorMessage(cause, next.asset.name);
            showHrNotice(message.includes('vượt mức tối đa') ? 'Tệp vượt dung lượng cho phép' : 'Không tải được tệp', message, 'error');
          }
        } finally {
          if (lessonUploadController.current === controller) lessonUploadController.current = null;
          setCurrentLessonFile(null);
        }
      }
    } finally {
      lessonUploadRunning.current = false;
      setUploadingLessonFiles(false);
    }
  }, []);

  const pickLessonFiles = useCallback(async () => {
    try {
      // On Android Expo Go, DocumentPicker's shared cache may be outside
      // this project's filesystem scope. Keep the URI granted by the picker.
      const result = await withAppLockSuspended(() => DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: Platform.OS !== 'android' }));
      if (result.canceled || !result.assets?.length) return;
      const selected = result.assets.map((asset) => ({ id: ++nextLessonUploadId.current, asset }));
      lessonUploadQueue.current.push(...selected);
      setQueuedLessonFiles((current) => [...current, ...selected.map(({ id, asset }) => ({ id, name: asset.name }))]);
      void drainLessonUploadQueue();
    } catch (cause) {
      showHrNotice('Không chọn được tệp', cause instanceof Error ? cause.message : 'Vui lòng thử lại.', 'error');
    }
  }, [drainLessonUploadQueue]);

  const cancelLessonUpload = useCallback(() => {
    if (!lessonUploadController.current || lessonUploadController.current.signal.aborted || !currentLessonFile) return;
    lessonUploadController.current.abort();
    showHrNotice('Đã hủy tải tệp', `Đã dừng tải “${currentLessonFile}”. Các tệp còn trong hàng đợi sẽ tiếp tục.`, 'success');
  }, [currentLessonFile]);

  const removeQueuedLessonFile = useCallback((id: number) => {
    const file = lessonUploadQueue.current.find((item) => item.id === id);
    if (!file) return;
    lessonUploadQueue.current = lessonUploadQueue.current.filter((item) => item.id !== id);
    setQueuedLessonFiles((current) => current.filter((item) => item.id !== id));
    showHrNotice('Đã bỏ tệp khỏi hàng đợi', `Tệp “${file.asset.name}” sẽ không được tải lên.`, 'success');
  }, []);

  const removeLessonFile = useCallback((fileIndex: number) => {
    setLessonDraft((current) => ({
      ...current,
      url: current.type === 'video' || current.type === 'youtube' ? current.url : '',
      fileName: undefined,
      uploadToken: undefined,
      attachments: lessonAttachments(current).filter((_, index) => index !== fileIndex),
    }));
  }, []);

  const openQuizEditor = useCallback((index?: number) => {
    const quiz = typeof index === 'number' ? formQuizzes[index] : undefined;
    setContentEditorKind('quiz');
    setEditingContentIndex(typeof index === 'number' ? index : null);
    setQuizDraft(quiz ? { ...quiz, options: [...quiz.options] } : { question: '', options: ['', ''], correctOptionIndex: 0 });
    setContentEditorOpen(true);
  }, [formQuizzes]);

  const saveLessonDraft = useCallback(() => {
    if (uploadingLessonFiles) return;
    const title = lessonDraft.title.trim();
    if (!title) {
      showHrNotice('Thiếu tên bài giảng', 'Vui lòng nhập tên bài giảng.');
      return;
    }
    const lesson = {
      ...lessonDraft,
      title,
      url: lessonDraft.url?.trim() || '',
      content: lessonDraft.content?.trim() || '',
    };
    setFormLessons((prev) =>
      editingContentIndex == null
        ? [...prev, lesson]
        : prev.map((item, index) => (index === editingContentIndex ? lesson : item)),
    );
    setContentEditorOpen(false);
  }, [editingContentIndex, lessonDraft, uploadingLessonFiles]);

  const saveQuizDraft = useCallback(() => {
    const question = quizDraft.question.trim();
    const validOptions = quizDraft.options
      .map((option, index) => ({ text: option.trim(), index }))
      .filter((option) => option.text);
    if (!question) {
      showHrNotice('Thiếu câu hỏi', 'Vui lòng nhập nội dung câu hỏi.');
      return;
    }
    if (validOptions.length < 2) {
      showHrNotice('Thiếu đáp án', 'Mỗi câu hỏi cần ít nhất hai đáp án.');
      return;
    }
    const correctOptionIndex = Math.max(0, validOptions.findIndex((option) => option.index === quizDraft.correctOptionIndex));
    const quiz = {
      question,
      options: validOptions.map((option) => option.text),
      correctOptionIndex,
    };
    setFormQuizzes((prev) =>
      editingContentIndex == null
        ? [...prev, quiz]
        : prev.map((item, index) => (index === editingContentIndex ? quiz : item)),
    );
    setContentEditorOpen(false);
  }, [editingContentIndex, quizDraft]);

  const handleSaveCourse = useCallback(async () => {
    if (!formTitle.trim() || savingCourse) {
      if (!formTitle.trim()) showHrNotice('Thiếu tên khóa học', 'Vui lòng nhập tên khóa học.');
      return;
    }
    const comp = companyCode || user?.companyCode || '';
    if (!comp) {
      showHrNotice('Lỗi', 'Không xác định được mã doanh nghiệp.');
      return;
    }
    const cleanLessons = formLessons
      .filter((l) => l.title.trim())
      .map((l) => ({ ...l, title: l.title.trim(), url: (l.url || '').trim(), content: l.content || '' }));
    const cleanQuizzes = formQuizzes
      .filter((q) => q.question.trim() && q.options.filter((o) => o.trim()).length >= 2)
      .map((q) => ({
        question: q.question.trim(),
        options: q.options.map((o) => o.trim()),
        correctOptionIndex: Math.min(q.correctOptionIndex, q.options.length - 1),
      }));

    setSavingCourse(true);
    try {
      const payload = {
        title: formTitle.trim(),
        description: formDesc.trim(),
        category: formCategory,
        tags: formRequired ? ['Bắt buộc'] : [formCategory],
        isRequired: formRequired,
        autoAssignOnboarding: formAutoOnboarding,
        duration: formDuration.trim() || 'Chưa xác định',
        instructor: user?.displayName || user?.email || 'iGen Academy',
        companyCode: comp,
        lessons: cleanLessons,
        quizzes: cleanQuizzes,
      };

      if (editingCourse) {
        const updated = await updateTrainingCourse(editingCourse.id, payload);
        const { course: persisted, onlyFirstFileSaved } = await ensureLessonFilesSaved(updated, cleanLessons);
        setCourses((prev) => prev.map((c) => (c.id === editingCourse.id ? { ...c, ...persisted } : c)));
        if (selectedCourse?.id === editingCourse.id) {
          setSelectedCourse((prev) => (prev ? { ...prev, ...persisted } : prev));
        }
        showHrNotice('Đã lưu', onlyFirstFileSaved
          ? 'Hệ thống hiện chỉ lưu được tệp đầu tiên trong mỗi bài giảng. Các tệp còn lại chưa được lưu.'
          : 'Cập nhật khóa học thành công.');
      } else {
        const created = await createTrainingCourse({
          ...payload,
          icon: 'book',
          creatorUid: currentUid,
          enrolledCount: 0,
          companyProgress: 0,
        });
        setEditingCourse(created);
        setCourses((prev) => [created, ...prev]);
        const { course: persisted, onlyFirstFileSaved } = await ensureLessonFilesSaved(created, cleanLessons);
        setCourses((prev) => prev.map((c) => (c.id === created.id ? { ...c, ...persisted } : c)));
        showHrNotice('Thành công', onlyFirstFileSaved
          ? `Đã tạo khóa học "${persisted.title}". Hệ thống hiện chỉ lưu được tệp đầu tiên trong mỗi bài giảng; các tệp còn lại chưa được lưu.`
          : `Đã tạo khóa học "${persisted.title}".`);
      }
      setFormOpen(false);
    } catch (err) {
      showHrNotice('Lỗi lưu khóa học', err instanceof Error ? err.message : 'Vui lòng thử lại.');
    } finally {
      setSavingCourse(false);
    }
  }, [
    companyCode,
    currentUid,
    editingCourse,
    formAutoOnboarding,
    formCategory,
    formDesc,
    formDuration,
    formLessons,
    formQuizzes,
    formRequired,
    formTitle,
    savingCourse,
    selectedCourse?.id,
    user?.companyCode,
    user?.displayName,
    user?.email,
  ]);

  const handleDeleteCourse = useCallback(
    (course: HrTrainingCourse) => {
      showHrConfirm({
        title: 'Xóa khóa học?',
        message: `Bạn có chắc muốn xóa "${course.title || course.name}"?`,
        confirmLabel: 'Xóa khóa học',
        onConfirm: async () => {
          try {
            await deleteTrainingCourse(course.id);
            setCourses((prev) => prev.filter((c) => c.id !== course.id));
            if (selectedCourse?.id === course.id) setSelectedCourse(null);
          } catch (err) {
            showHrNotice('Lỗi xóa', err instanceof Error ? err.message : 'Không thể xóa khóa học.');
          }
        },
      });
    },
    [selectedCourse?.id],
  );

  // ================= DETAIL / STUDY ROOM MODAL =================
  function renderCourseDetailModal() {
    const lessons = selectedCourse?.lessons || [];
    const quizzes = selectedCourse?.quizzes || [];
    const enroll = selectedCourse
      ? myEnrollments.find((e) => e.courseId === selectedCourse.id && e.uid === currentUid)
      : undefined;
    const progress = enroll?.progress ?? 0;
    const completedLessons = enroll?.completedLessons || [];
    const isLessonsDone = lessons.every((_, idx) => completedLessons.includes(`lesson_${idx}`));
    const isQuizPassed = Boolean(enroll?.quizPassed);
    const isCourseDone = progress >= 100 || enroll?.status === 'completed';
    const isQuizReviewed = isQuizPassed || isCourseDone;
    const canEditThis = isSupervisor;
    const isViewingLesson = Boolean(selectedCourse) && activeIndex >= 0 && activeIndex < lessons.length;
    const isViewingQuiz = Boolean(selectedCourse) && activeIndex === lessons.length && quizzes.length > 0;

    const detailTitle = isViewingLesson
      ? lessons[activeIndex]?.title || `Bài ${activeIndex + 1}`
      : isViewingQuiz
        ? 'Bài thi cuối khóa'
        : selectedCourse?.title || selectedCourse?.name || 'Chi tiết khóa học';

    const handleCloseDetail = () => {
      if (isViewingLesson) {
        setStudyDirection('back');
        setActiveIndex((prev) => prev - 1);
        return;
      }
      if (isViewingQuiz) {
        setStudyDirection('back');
        setActiveIndex(lessons.length > 0 ? lessons.length - 1 : -1);
        return;
      }
      setSelectedCourse(null);
    };

    const detailRightAction = isViewingLesson ? (
      <Pressable
        accessibilityRole="button"
        disabled={submittingProgress}
        onPress={() => void handleMarkLessonComplete(activeIndex)}
        hitSlop={8}
        style={({ pressed }) => [
          styles.lessonNextBtn,
          submittingProgress && styles.disabled,
          pressed && { opacity: 0.65 },
        ]}
      >
        <Text style={styles.lessonNextText}>
          {submittingProgress
            ? 'Đang lưu...'
            : isCourseDone && activeIndex === lessons.length - 1 && quizzes.length === 0
              ? 'Hoàn thành'
              : 'Tiếp theo'}
        </Text>
        {!submittingProgress ? (
          <ChevronRight size={18} strokeWidth={1.8} color={colors.primary} />
        ) : null}
      </Pressable>
    ) : isViewingQuiz ? (
      isQuizReviewed ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setSelectedCourse(null);
            void load(true);
          }}
          hitSlop={8}
          style={({ pressed }) => [styles.lessonNextBtn, pressed && { opacity: 0.65 }]}
        >
          <Text style={styles.lessonNextText}>Hoàn thành</Text>
          <ChevronRight size={18} strokeWidth={1.8} color={colors.primary} />
        </Pressable>
      ) : (
        <Pressable
          accessibilityRole="button"
          disabled={submittingProgress}
          onPress={() => void handleSubmitQuiz()}
          hitSlop={8}
          style={({ pressed }) => [
            styles.lessonNextBtn,
            submittingProgress && styles.disabled,
            pressed && { opacity: 0.65 },
          ]}
        >
          <Text style={styles.lessonNextText}>
            {submittingProgress ? 'Đang chấm...' : 'Nộp bài'}
          </Text>
          {!submittingProgress ? (
            <ChevronRight size={18} strokeWidth={1.8} color={colors.primary} />
          ) : null}
        </Pressable>
      )
    ) : undefined;

    const detailMenuItems =
      !isViewingLesson && !isViewingQuiz && selectedCourse && canEditThis
        ? [
            {
              key: 'edit',
              label: 'Sửa khóa học',
              icon: <HrEditIcon size={20} />,
              onPress: () => openEditCourse(selectedCourse),
            },
            {
              key: 'delete',
              label: 'Xóa khóa học',
              icon: <HrTrashIcon size={20} />,
              destructive: true,
              onPress: () => handleDeleteCourse(selectedCourse),
            },
          ]
        : undefined;

    return (
      <FullScreenFormModal
        visible={Boolean(selectedCourse) && !formOpen}
        title={detailTitle}
        pageKey={`${selectedCourse?.id ?? ''}:${activeIndex}`}
        pageDirection={studyDirection}
        onClose={handleCloseDetail}
        rightAction={detailRightAction}
        menuItems={detailMenuItems}
      >
        {selectedCourse ? (
          <>
            {/* Course Header, Syllabus & Overview (hidden once learning starts) */}
            {activeIndex === -1 ? (
              <>
                <Card style={styles.heroCard}>
                  <Text style={styles.heroTitle}>{selectedCourse.title || selectedCourse.name}</Text>
                  <View style={styles.headRow}>
                    <View style={[styles.courseMetaRow, { flex: 1 }]}>
                      <UserRound size={13} color={colors.muted} />
                      <Text numberOfLines={1} style={[styles.subMeta, { flexShrink: 1 }]}>
                        Giảng viên: {selectedCourse.instructor || 'Chưa cập nhật'}
                      </Text>
                    </View>
                    {selectedCourse.duration ? (
                      <View style={styles.courseMetaRow}>
                        <Clock3 size={13} color={colors.muted} />
                        <Text style={styles.subMeta}>{selectedCourse.duration}</Text>
                      </View>
                    ) : null}
                  </View>
                  <View style={styles.courseMetaRow}>
                    <CourseCategoryIcon size={14} color={colors.muted} />
                    <Text style={styles.subMeta}>Danh mục: {selectedCourse.category || 'Đào tạo'}</Text>
                  </View>
                  <View style={styles.courseMetaRow}>
                    <CourseRequirementIcon
                      size={14}
                      variant={isCourseDone ? 'done' : selectedCourse.isRequired ? 'required' : 'optional'}
                      color={isCourseDone ? '#16885A' : selectedCourse.isRequired ? '#EF4444' : colors.muted}
                    />
                    <Text style={styles.subMeta}>
                      {isCourseDone ? (
                        <>Tình trạng: <Text style={styles.statusDoneText}>Hoàn thành</Text></>
                      ) : selectedCourse.isRequired ? (
                        <>Yêu cầu: <Text style={styles.statusRequiredText}>Bắt buộc</Text></>
                      ) : (
                        'Yêu cầu: Tự chọn'
                      )}
                    </Text>
                  </View>

                  <View style={styles.progressSection}>
                    <View style={styles.headRow}>
                      <Text style={styles.progressLabel}>Tiến độ hoàn thành</Text>
                      <Text style={styles.progressPct}>{progress}%</Text>
                    </View>
                    <View style={styles.progressTrack}>
                      <View style={[styles.progressFill, { width: `${Math.min(100, progress)}%` }]} />
                    </View>
                  </View>

                  {isSupervisor && progress < 100 ? (
                    <Pressable
                      disabled={submittingProgress}
                      onPress={() => void handleCompleteDirectly()}
                      style={({ pressed }) => [styles.startCourseBtn, pressed && { opacity: 0.72 }]}
                    >
                      <Text style={styles.startCourseBtnText}>Bỏ qua</Text>
                    </Pressable>
                  ) : null}
                </Card>

                {/* Full inline syllabus list (read-only overview; use "Bắt đầu học" to start) */}
                <Text style={styles.sectionTitle}>Mục lục khóa học</Text>
                <View style={styles.syllabusCard}>
                  <View style={styles.syllabusListRow}>
                    <IntroCourseIcon size={17} color={colors.ink} />
                    <Text
                      numberOfLines={1}
                      style={styles.syllabusSheetRowText}
                    >
                      Giới thiệu
                    </Text>
                  </View>

                  {lessons.map((les, idx) => {
                    const done = completedLessons.includes(`lesson_${idx}`);
                    const isLast = idx === lessons.length - 1 && quizzes.length === 0;
                    return (
                      <View
                        key={idx}
                        style={[
                          styles.syllabusListRow,
                          isLast && styles.syllabusListRowLast,
                        ]}
                      >
                        {done ? (
                          <CircleCheck size={17} strokeWidth={1.6} color="#16885A" />
                        ) : les.type === 'video' || les.type === 'youtube' ? (
                          <Video size={17} strokeWidth={1.6} color={colors.ink} />
                        ) : (
                          <FileText size={17} strokeWidth={1.6} color={colors.ink} />
                        )}
                        <Text
                          numberOfLines={2}
                          style={styles.syllabusSheetRowText}
                        >
                          Bài {idx + 1}: {les.title}
                        </Text>
                      </View>
                    );
                  })}

                  {quizzes.length > 0 ? (
                    <View
                      style={[
                        styles.syllabusListRow,
                        styles.syllabusListRowLast,
                        !isLessonsDone && styles.disabled,
                      ]}
                    >
                      {isQuizPassed ? (
                        <CircleCheck size={17} strokeWidth={1.6} color="#16885A" />
                      ) : (
                        <ClipboardList size={17} strokeWidth={1.6} color={colors.ink} />
                      )}
                      <Text
                        numberOfLines={1}
                        style={styles.syllabusSheetRowText}
                      >
                        Thi trắc nghiệm ({quizzes.length})
                      </Text>
                    </View>
                  ) : null}
                </View>

                {/* Section 1: Overview / Intro */}
                <Card style={styles.studyCard}>
                  <Text style={styles.studyHeading}>Giới thiệu khóa học</Text>
                  <Text style={styles.studyBody}>
                    {selectedCourse.description || 'Khóa học chưa có mô tả chi tiết.'}
                  </Text>

                  <View style={styles.overviewBox}>
                    <Text style={styles.overviewTitle}>Nội dung học</Text>
                    <View style={styles.overviewBulletRow}>
                      <Circle size={5} color={colors.primary} fill={colors.primary} />
                      <Text style={styles.overviewBullet}>{lessons.length} bài giảng</Text>
                    </View>
                    <View style={styles.overviewBulletRow}>
                      <Circle size={5} color={colors.primary} fill={colors.primary} />
                      <Text style={styles.overviewBullet}>
                        {quizzes.length > 0
                          ? `Đạt 100% bài kiểm tra trắc nghiệm (${quizzes.length} câu)`
                          : 'Hoàn thành tất cả bài giảng'}
                      </Text>
                    </View>
                  </View>

                  <Pressable
                    onPress={() => {
                      if (lessons.length > 0) {
                        setStudyDirection('forward');
                        setActiveIndex(0);
                      } else if (quizzes.length > 0) {
                        setStudyDirection('forward');
                        setActiveIndex(0);
                      } else {
                        showHrNotice('Thông báo', 'Khóa học chưa có nội dung bài giảng.');
                      }
                    }}
                    style={({ pressed }) => [styles.startCourseBtn, pressed && { opacity: 0.72 }]}
                  >
                    <View style={styles.iconButtonContent}>
                      {isCourseDone ? (
                        <>
                          <Eye size={14} color={colors.ink} />
                          <Text style={styles.startCourseBtnText}>Xem kết quả</Text>
                        </>
                      ) : (
                        <>
                          <Play size={14} color={colors.ink} />
                          <Text style={styles.startCourseBtnText}>Bắt đầu học</Text>
                        </>
                      )}
                    </View>
                  </Pressable>
                </Card>
              </>
            ) : null}

            {/* Section 2: Active Lesson */}
            {isViewingLesson ? (() => {
              const les = lessons[activeIndex];
              const isVideo = les.type === 'video' || les.type === 'youtube';
              const youtubeThumb = les.url ? getYoutubeThumbnailUrl(les.url) : null;
              const files = lessonAttachments(les);
              const selectedFile = files.find((file) => file.url === selectedLessonFileUrl) || files[0];
              const openLessonLink = () => {
                if (!les.url) return;
                void Linking.openURL(les.url).catch(() =>
                  showHrNotice('Không mở được liên kết', 'Vui lòng kiểm tra lại đường dẫn bài giảng.', 'error'),
                );
              };
              return (
                <View style={styles.lessonFlatWrap}>
                  {les.url && isVideo && !files.length ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Mở video bài giảng"
                        onPress={openLessonLink}
                        style={({ pressed }) => [styles.videoThumbWrap, pressed && { opacity: 0.9 }]}
                      >
                        {youtubeThumb ? (
                          <Image
                            source={{ uri: youtubeThumb }}
                            style={styles.videoThumbImage}
                            resizeMode="cover"
                          />
                        ) : null}
                        <View style={styles.videoThumbOverlay}>
                          <View style={styles.videoPlayCircle}>
                            <Play size={22} color={colors.white} fill={colors.white} />
                          </View>
                        </View>
                      </Pressable>
                  ) : null}

                  {selectedFile ? (
                    <View style={styles.lessonPreviewSection}>
                      {files.length > 1 ? (
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.lessonFileTabs}>
                          {files.map((file, index) => (
                            <Pressable
                              key={`${file.url}-${index}`}
                              accessibilityRole="button"
                              accessibilityLabel={`Xem tệp ${file.fileName}`}
                              onPress={() => setSelectedLessonFileUrl(file.url)}
                              style={[styles.lessonFileTab, selectedFile.url === file.url && styles.lessonFileTabActive]}
                            >
                              <Text numberOfLines={1} style={[styles.lessonFileTabText, selectedFile.url === file.url && styles.lessonFileTabTextActive]}>{file.fileName}</Text>
                            </Pressable>
                          ))}
                        </ScrollView>
                      ) : null}
                      <Text numberOfLines={2} style={styles.lessonPreviewTitle}>{selectedFile.fileName}</Text>
                      <InlineLessonFilePreview key={selectedFile.url} url={selectedFile.url} fileName={selectedFile.fileName} />
                    </View>
                  ) : null}

                  {les.content ? (
                    <Text style={styles.lessonBodyText}>{les.content}</Text>
                  ) : !les.url && !files.length ? (
                    <Text style={styles.muted}>Bài giảng này chưa có nội dung hoặc tài liệu đính kèm.</Text>
                  ) : null}
                </View>
              );
            })() : null}

            {/* Section 3: Quiz */}
            {isViewingQuiz ? (
              <View style={styles.lessonFlatWrap}>
                <Text style={styles.muted}>
                  {isQuizReviewed
                    ? `Đã hoàn thành bài kiểm tra (${quizzes.length}/${quizzes.length} câu đúng).`
                    : `Trả lời đúng 100% số câu hỏi (${quizzes.length} câu) để hoàn thành khóa học.`}
                </Text>

                <View style={{ gap: 4 }}>
                  {quizzes.map((q, qIdx) => {
                    const isErr = !isQuizReviewed && quizSubmitted && quizErrors[qIdx];
                    const isLast = qIdx === quizzes.length - 1;
                    return (
                      <View
                        key={qIdx}
                        style={[styles.quizFlatItem, isLast && styles.quizFlatItemLast]}
                      >
                        <Text style={[styles.quizQuestion, isErr && { color: '#B91C1C' }]}>
                          Câu {qIdx + 1}: {q.question}
                        </Text>
                        <View style={{ gap: 6, marginTop: 8 }}>
                          {q.options.map((opt, oIdx) => {
                            const chosen = isQuizReviewed
                              ? oIdx === q.correctOptionIndex
                              : quizAnswers[qIdx] === oIdx;
                            return (
                              <Pressable
                                key={oIdx}
                                disabled={isQuizReviewed}
                                onPress={() => {
                                  setQuizAnswers((prev) => ({ ...prev, [qIdx]: oIdx }));
                                  if (quizSubmitted) {
                                    setQuizErrors((prev) => ({ ...prev, [qIdx]: false }));
                                  }
                                }}
                                style={[styles.quizOption, chosen && styles.quizOptionActive]}
                              >
                                <View style={[styles.radioOuter, chosen && styles.radioOuterActive]}>
                                  {chosen ? <View style={styles.radioInner} /> : null}
                                </View>
                                <Text style={[styles.quizOptionText, chosen && styles.quizOptionTextActive]}>
                                  {opt}
                                </Text>
                              </Pressable>
                            );
                          })}
                        </View>
                        {isErr ? (
                          <Text style={styles.quizErrorText}>Câu trả lời chưa đúng</Text>
                        ) : null}
                      </View>
                    );
                  })}
                </View>
              </View>
            ) : null}
          </>
        ) : null}
      </FullScreenFormModal>
    );
  }

  // ================= CREATE / EDIT COURSE MODAL =================
  function renderCourseFormModal() {
    return (
      <>
      <FullScreenFormModal
        visible={formOpen}
        title={editingCourse ? 'Cập nhật khóa học' : 'Tạo khóa học mới'}
        cancelLabel="Hủy"
        onSave={() => void handleSaveCourse()}
        saving={savingCourse}
        onClose={() => setFormOpen(false)}
      >
        <View>
          <HrFormSectionTitle title="Thông tin khóa học" />
          <HrFormInputRow
            label="Tên khóa học *"
            value={formTitle}
            onChangeText={setFormTitle}
            placeholder="VD: Quy chế bảo mật & văn hóa công ty"
          />
          <HrFormInputRow
            label="Mô tả tóm tắt"
            value={formDesc}
            onChangeText={setFormDesc}
            multiline
            placeholder="Nội dung chính khóa học..."
          />
          <HrFormSelectRow
            label="Danh mục đào tạo"
            sheetTitle="Chọn danh mục đào tạo"
            value={formCategory}
            options={CATEGORIES.map((cat) => ({ value: cat, label: cat }))}
            onSelect={setFormCategory}
          />
          <HrFormInputRow
            label="Thời lượng học"
            value={formDuration}
            onChangeText={setFormDuration}
            placeholder="VD: 2 giờ 30 phút"
          />
          <HrFormSwitchRow
            label="Khóa học bắt buộc"
            value={formRequired}
            onValueChange={setFormRequired}
          />
          <HrFormSwitchRow
            label="Tự động giao khi có nhân sự mới"
            value={formAutoOnboarding}
            onValueChange={setFormAutoOnboarding}
            last
          />

          {/* Lessons builder */}
          <View style={styles.builderFlatHeader}>
            <Text style={styles.builderFlatSectionTitle}>Bài giảng ({formLessons.length})</Text>
            <Pressable
              onPress={() => openLessonEditor()}
              hitSlop={8}
              style={({ pressed }) => [styles.builderAddLink, pressed && { opacity: 0.65 }]}
            >
              <Plus size={15} strokeWidth={1.9} color={colors.primary} />
              <Text style={styles.builderAddLinkText}>Thêm bài</Text>
            </Pressable>
          </View>
          {formLessons.length === 0 ? (
            <Text style={[styles.muted, { paddingVertical: 10 }]}>Chưa có bài giảng nào.</Text>
          ) : (
            formLessons.map((les, idx) => {
              const isLast = idx === formLessons.length - 1;
              return (
                <View
                  key={`lesson-${idx}`}
                  style={[styles.builderFlatRow, isLast && styles.builderFlatRowLast]}
                >
                  <Pressable
                    onPress={() => openLessonEditor(idx)}
                    style={({ pressed }) => [styles.builderFlatCopy, pressed && { opacity: 0.65 }]}
                  >
                    <Text numberOfLines={1} style={styles.builderFlatTitle}>
                      Bài {idx + 1}: {les.title || 'Chưa có tên bài giảng'}
                    </Text>
                    <Text numberOfLines={1} style={styles.builderFlatSub}>
                      {les.type === 'video' || les.type === 'youtube' ? 'Video' : 'Văn bản / Tài liệu'}
                      {lessonAttachments(les).length ? ` · ${lessonAttachments(les).length} tệp` : ''}
                    </Text>
                  </Pressable>
                  <View style={styles.builderFlatActions}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Xóa bài ${idx + 1}`}
                      onPress={() => showHrConfirm({
                        title: 'Xóa bài giảng?',
                        message: `Bạn có chắc muốn xóa bài giảng "${les.title || `Bài ${idx + 1}`}"?`,
                        confirmLabel: 'Xóa bài giảng',
                        onConfirm: () => setFormLessons((prev) => prev.filter((_, i) => i !== idx)),
                      })}
                      hitSlop={8}
                      style={({ pressed }) => [{ padding: 4 }, pressed && { opacity: 0.55 }]}
                    >
                      <Trash2 size={16} strokeWidth={1.7} color="#DC2626" />
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Sửa bài ${idx + 1}`}
                      onPress={() => openLessonEditor(idx)}
                      hitSlop={8}
                    >
                      <ChevronRight size={16} strokeWidth={1.7} color="#9CA3AF" />
                    </Pressable>
                  </View>
                </View>
              );
            })
          )}

          {/* Quiz builder */}
          <View style={styles.builderFlatHeader}>
            <Text style={styles.builderFlatSectionTitle}>Câu hỏi trắc nghiệm ({formQuizzes.length})</Text>
            <Pressable
              onPress={() => openQuizEditor()}
              hitSlop={8}
              style={({ pressed }) => [styles.builderAddLink, pressed && { opacity: 0.65 }]}
            >
              <Plus size={15} strokeWidth={1.9} color={colors.primary} />
              <Text style={styles.builderAddLinkText}>Thêm câu hỏi</Text>
            </Pressable>
          </View>
          {formQuizzes.length === 0 ? (
            <Text style={[styles.muted, { paddingVertical: 10 }]}>Chưa có câu hỏi trắc nghiệm nào.</Text>
          ) : (
            formQuizzes.map((q, qIdx) => {
              const isLast = qIdx === formQuizzes.length - 1;
              return (
                <View
                  key={`quiz-${qIdx}`}
                  style={[styles.builderFlatRow, isLast && styles.builderFlatRowLast]}
                >
                  <Pressable
                    onPress={() => openQuizEditor(qIdx)}
                    style={({ pressed }) => [styles.builderFlatCopy, pressed && { opacity: 0.65 }]}
                  >
                    <Text numberOfLines={2} style={styles.builderFlatTitle}>
                      Câu {qIdx + 1}: {q.question || 'Chưa có nội dung câu hỏi'}
                    </Text>
                    <Text numberOfLines={1} style={styles.builderFlatSub}>
                      {q.options.filter((option) => option.trim()).length} đáp án
                      {q.options[q.correctOptionIndex]?.trim() ? ` · Đúng: ${q.options[q.correctOptionIndex].trim()}` : ''}
                    </Text>
                  </Pressable>
                  <View style={styles.builderFlatActions}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Xóa câu ${qIdx + 1}`}
                      onPress={() => showHrConfirm({
                        title: 'Xóa câu hỏi?',
                        message: `Bạn có chắc muốn xóa câu hỏi "${q.question || `Câu ${qIdx + 1}`}"?`,
                        confirmLabel: 'Xóa câu hỏi',
                        onConfirm: () => setFormQuizzes((prev) => prev.filter((_, i) => i !== qIdx)),
                      })}
                      hitSlop={8}
                      style={({ pressed }) => [{ padding: 4 }, pressed && { opacity: 0.55 }]}
                    >
                      <Trash2 size={16} strokeWidth={1.7} color="#DC2626" />
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Sửa câu ${qIdx + 1}`}
                      onPress={() => openQuizEditor(qIdx)}
                      hitSlop={8}
                    >
                      <ChevronRight size={16} strokeWidth={1.7} color="#9CA3AF" />
                    </Pressable>
                  </View>
                </View>
              );
            })
          )}
        </View>
      </FullScreenFormModal>
      <FullScreenFormModal
        visible={contentEditorOpen}
        title={
          contentEditorKind === 'lesson'
            ? editingContentIndex == null ? 'Thêm bài giảng' : 'Cập nhật bài giảng'
            : editingContentIndex == null ? 'Thêm câu trắc nghiệm' : 'Cập nhật câu trắc nghiệm'
        }
        cancelLabel="Hủy"
        onSave={contentEditorKind === 'lesson' ? saveLessonDraft : saveQuizDraft}
        saving={uploadingLessonFiles}
        rightAction={contentEditorKind === 'lesson' && uploadingLessonFiles ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Hủy tệp đang tải"
            onPress={cancelLessonUpload}
            hitSlop={10}
            style={styles.lessonCancelHeaderButton}
          >
            <Text style={styles.lessonCancelHeaderText}>Hủy tải</Text>
            <X size={20} color={colors.ink} />
          </Pressable>
        ) : undefined}
        onClose={() => { if (!uploadingLessonFiles) setContentEditorOpen(false); }}
      >
        {contentEditorKind === 'lesson' ? (
          <View>
            <HrFormSectionTitle title="Nội dung bài giảng" />
            <HrFormInputRow
              label="Tên bài giảng *"
              value={lessonDraft.title}
              onChangeText={(title) => setLessonDraft((prev) => ({ ...prev, title }))}
              placeholder="Ví dụ: Quy trình an toàn lao động"
            />
            <HrFormSelectRow
              label="Loại bài giảng"
              sheetTitle="Chọn loại bài giảng"
              value={lessonDraft.type === 'video' || lessonDraft.type === 'youtube' ? 'video' : 'text'}
              options={[
                { value: 'text', label: 'Văn bản / Tài liệu' },
                { value: 'video', label: 'Video' },
              ]}
              onSelect={(type) => setLessonDraft((prev) => ({ ...prev, type: type as 'text' | 'video' }))}
            />
            <View style={styles.lessonFilesSection}>
              <Text style={styles.label}>Tệp bài giảng</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Chọn nhiều tệp bài giảng"
                onPress={() => void pickLessonFiles()}
                style={[styles.lessonFileUploadButton, fileUploadStyles.button]}
              >
                <Upload size={17} color={FILE_UPLOAD_COLOR} />
                <Text style={[styles.lessonFileUploadText, fileUploadStyles.text]}>{uploadingLessonFiles ? 'Chọn thêm tệp' : 'Tải tệp bài giảng'}</Text>
              </Pressable>
              {currentLessonFile ? (
                <View style={styles.lessonFileRow}>
                  <ActivityIndicator size="small" color={FILE_UPLOAD_COLOR} />
                  <Text numberOfLines={1} style={styles.lessonFileName}>Đang tải: {currentLessonFile}</Text>
                  <Pressable accessibilityRole="button" accessibilityLabel={`Hủy tải tệp ${currentLessonFile}`} onPress={cancelLessonUpload} hitSlop={8}>
                    <X size={18} color={colors.ink} />
                  </Pressable>
                </View>
              ) : null}
              {queuedLessonFiles.map((file) => (
                <View key={file.id} style={styles.lessonFileRow}>
                  <Text numberOfLines={1} style={styles.lessonFileName}>Chờ tải: {file.name}</Text>
                  <Pressable accessibilityRole="button" accessibilityLabel={`Bỏ tệp chờ tải ${file.name}`} onPress={() => removeQueuedLessonFile(file.id)} hitSlop={8}>
                    <X size={18} color={colors.ink} />
                  </Pressable>
                </View>
              ))}
              {lessonAttachments(lessonDraft).map((file, index) => (
                <View key={`${file.url}-${index}`} style={styles.lessonFileRow}>
                  <Paperclip size={15} color={colors.muted} />
                  <Pressable accessibilityRole="button" accessibilityLabel={`Xem ${file.fileName}`} onPress={() => openFilePreview({ url: file.url, name: file.fileName })} style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={styles.lessonFileName}>{file.fileName}</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Gỡ tệp ${file.fileName}`}
                    disabled={uploadingLessonFiles}
                    onPress={() => removeLessonFile(index)}
                    hitSlop={8}
                  >
                    <X size={18} color={colors.ink} />
                  </Pressable>
                </View>
              ))}
            </View>
            {lessonDraft.type !== 'video' && lessonDraft.type !== 'youtube' ? (
              <HrFormInputRow
                label="Nội dung bài giảng"
                value={lessonDraft.content || ''}
                onChangeText={(content) => setLessonDraft((prev) => ({ ...prev, content }))}
                multiline
                placeholder="Nhập nội dung lý thuyết..."
                last
              />
            ) : null}
          </View>
        ) : (
          <View>
            <HrFormInputRow
              label="Nội dung câu hỏi *"
              value={quizDraft.question}
              onChangeText={(question) => setQuizDraft((prev) => ({ ...prev, question }))}
              multiline
              placeholder="Nhập câu hỏi trắc nghiệm..."
            />
            <HrFormCustomRow label="Các đáp án · Chọn nút tròn cạnh đáp án đúng" last>
              <View style={{ gap: 8, marginTop: 6 }}>
                {quizDraft.options.map((option, optionIndex) => {
                  const isCorrect = quizDraft.correctOptionIndex === optionIndex;
                  return (
                    <View
                      key={`option-${optionIndex}`}
                      style={[styles.quizOption, isCorrect && styles.quizOptionActive]}
                    >
                      <Pressable
                        accessibilityRole="radio"
                        accessibilityState={{ checked: isCorrect }}
                        onPress={() => setQuizDraft((prev) => ({ ...prev, correctOptionIndex: optionIndex }))}
                        hitSlop={6}
                        style={[styles.radioOuter, isCorrect && styles.radioOuterActive]}
                      >
                        {isCorrect ? <View style={styles.radioInner} /> : null}
                      </Pressable>
                      <TextInput
                        value={option}
                        onChangeText={(value) => setQuizDraft((prev) => {
                          const options = [...prev.options];
                          options[optionIndex] = value;
                          return { ...prev, options };
                        })}
                        placeholder={`Đáp án ${optionIndex + 1}`}
                        placeholderTextColor="#9CA3AF"
                        style={[styles.quizEditorInput, isCorrect && styles.quizOptionTextActive]}
                      />
                      {quizDraft.options.length > 2 ? (
                        <Pressable
                          onPress={() => showHrConfirm({
                            title: 'Xóa đáp án?',
                            message: `Bạn có chắc muốn xóa đáp án "${option.trim() || `Đáp án ${optionIndex + 1}`}"?`,
                            confirmLabel: 'Xóa đáp án',
                            onConfirm: () => setQuizDraft((prev) => {
                              const options = prev.options.filter((_, index) => index !== optionIndex);
                              const correctOptionIndex = prev.correctOptionIndex === optionIndex
                                ? Math.min(optionIndex, options.length - 1)
                                : prev.correctOptionIndex > optionIndex
                                  ? prev.correctOptionIndex - 1
                                  : prev.correctOptionIndex;
                              return { ...prev, options, correctOptionIndex };
                            }),
                          })}
                          hitSlop={8}
                          style={({ pressed }) => [pressed && { opacity: 0.6 }]}
                        >
                          <Trash2 size={15} strokeWidth={1.7} color="#DC2626" />
                        </Pressable>
                      ) : null}
                    </View>
                  );
                })}
                <Pressable
                  onPress={() => setQuizDraft((prev) => ({ ...prev, options: [...prev.options, ''] }))}
                  hitSlop={6}
                  style={({ pressed }) => [styles.builderAddLink, { marginTop: 2 }, pressed && { opacity: 0.65 }]}
                >
                  <Plus size={15} strokeWidth={1.9} color={colors.primary} />
                  <Text style={styles.builderAddLinkText}>Thêm đáp án</Text>
                </Pressable>
              </View>
            </HrFormCustomRow>
          </View>
        )}
      </FullScreenFormModal>
      </>
    );
  }

  // ================= COURSE CATALOG LIST =================
  const monitoredEmployee = monitorUid
    ? employees.find((e) => (e.uid || e._id || e.id) === monitorUid)
    : undefined;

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
      {isSupervisor ? (
        <View style={styles.monitorBar}>
          <Pressable
            accessibilityRole="button"
            onPress={() => setMonitorModalOpen(true)}
            style={({ pressed }) => [styles.monitorTriggerBtn, pressed && { opacity: 0.65 }]}
          >
            <Eye size={17} strokeWidth={1.6} color={colors.ink} />
            <Text numberOfLines={1} style={styles.monitorTriggerText}>
              {monitoredEmployee ? `Tiến độ: ${monitoredEmployee.displayName}` : 'Giám sát tiến độ nhân viên'}
            </Text>
            <ChevronDown size={15} strokeWidth={1.7} color="#64748B" />
          </Pressable>
        </View>
      ) : null}

      <View style={styles.searchRow}>
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Tìm theo tên, danh mục, giảng viên..."
          placeholderTextColor="#94A3B8"
          style={styles.searchField}
        />
      </View>

      {loading ? (
        <CenteredPageLoader />
      ) : error ? (
        <Card style={styles.stateCard}>
          <PopupError error={error} />
          <Pressable onPress={() => void load()} style={styles.primaryBtn}>
            <Text style={styles.primaryBtnText}>Thử lại</Text>
          </Pressable>
        </Card>
      ) : !filteredCourses.length ? (
        <View style={styles.stateCard}>
          <IgenHrEmptyState message="Chưa có khóa học đào tạo nào." />
        </View>
      ) : (
        <View style={styles.list}>
          {filteredCourses.map((course) => {
            const enroll = findEnrollment(course.id);
            const progress = enroll?.progress ?? 0;
            const isDone = enroll?.status === 'completed';
            const createdLabel = formatDate(course.createdAt);
            return (
              <Card
                key={course.id}
                onPress={() => {
                  if (!monitorUid) void openCourseDetail(course);
                }}
                style={styles.card}
              >
                <View style={styles.headRow}>
                  <Text numberOfLines={1} ellipsizeMode="tail" style={[styles.rowTitle, { flex: 1 }]}>
                    {course.title || course.name}
                  </Text>
                </View>

                <View style={styles.headRow}>
                  <View style={[styles.courseMetaRow, { flex: 1 }]}>
                    <LessonCountIcon size={14} color={colors.muted} /><Text style={styles.subMeta}>{course.lessons?.length ?? 0} bài học</Text>
                    {(course.quizzes?.length ?? 0) > 0 ? <><ClipboardList size={13} color={colors.muted} /><Text style={styles.subMeta}>{course.quizzes?.length} câu thi</Text></> : null}
                  </View>
                  {createdLabel ? <Text style={styles.subMeta}>{createdLabel}</Text> : null}
                </View>

                <View style={styles.courseMetaRow}>
                  <CourseCategoryIcon size={14} color={colors.muted} />
                  <Text style={styles.subMeta}>Danh mục: {course.category || 'Đào tạo'}</Text>
                </View>

                <View style={styles.courseMetaRow}>
                  <CourseRequirementIcon
                    size={14}
                    variant={isDone ? 'done' : course.isRequired ? 'required' : 'optional'}
                    color={isDone ? '#16885A' : course.isRequired ? '#EF4444' : colors.muted}
                  />
                  <Text style={styles.subMeta}>
                    {isDone ? (
                      <>Tình trạng: <Text style={styles.statusDoneText}>Hoàn thành</Text></>
                    ) : course.isRequired ? (
                      <>Yêu cầu: <Text style={styles.statusRequiredText}>Bắt buộc</Text></>
                    ) : (
                      'Yêu cầu: Tự chọn'
                    )}
                  </Text>
                </View>

                <View style={styles.cardFooter}>
                  <View style={{ flex: 1, gap: 4 }}>
                    <View style={styles.progressTrack}>
                      <View style={[styles.progressFill, { width: `${Math.min(100, progress)}%` }]} />
                    </View>
                  </View>
                  <Text style={styles.subMeta}>{progress}%</Text>
                </View>
              </Card>
            );
          })}
        </View>
      )}

      {/* Employee monitor picker bottom sheet matching Employee Directory */}
      <Modal
        visible={monitorModalOpen}
        transparent
        statusBarTranslucent
        animationType="slide"
        onRequestClose={() => setMonitorModalOpen(false)}
      >
        <Pressable style={styles.monitorSheetBackdrop} onPress={() => setMonitorModalOpen(false)}>
          <Pressable style={styles.monitorSheet} onPress={() => {}}>
            <View style={styles.monitorSheetHandle} />
            <ScrollView style={{ maxHeight: 360 }} showsVerticalScrollIndicator={false}>
              <Pressable
                onPress={() => {
                  setMonitorUid('');
                  setMonitorModalOpen(false);
                }}
                style={[styles.monitorSheetRow, !monitorUid && styles.monitorSheetRowActive]}
              >
                <Text style={[styles.monitorSheetRowText, !monitorUid && styles.monitorSheetRowTextActive]}>
                  Khóa học của tôi
                </Text>
                {!monitorUid ? <Check size={17} color={colors.primary} /> : null}
              </Pressable>
              {employees.map((emp) => {
                const uid = emp.uid || emp._id || emp.id || '';
                const selected = monitorUid === uid;
                return (
                  <Pressable
                    key={uid}
                    onPress={() => {
                      setMonitorUid(uid);
                      setMonitorModalOpen(false);
                    }}
                    style={[styles.monitorSheetRow, selected && styles.monitorSheetRowActive]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.monitorSheetRowText, selected && styles.monitorSheetRowTextActive]}>
                        {emp.displayName}
                      </Text>
                      <Text style={styles.subMeta}>{emp.jobTitle || emp.role || 'Nhân viên'}</Text>
                    </View>
                    {selected ? <Check size={17} color={colors.primary} /> : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

    </ScrollView>
    {isSupervisor ? <HrFab label="Thêm khóa học" onPress={openCreateCourse} /> : null}
    {renderCourseDetailModal()}
    {renderCourseFormModal()}
    <HrNoticeHost />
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
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  searchField: { flex: 1, backgroundColor: '#F6F8FC', borderColor: '#DCE5F2', borderWidth: 1, borderRadius: 99, paddingHorizontal: 14, height: 40, fontSize: 13.5, color: '#111827' },
  monitorBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 6, paddingBottom: 12, gap: 10 },
  monitorTriggerBtn: { flexDirection: 'row', alignItems: 'center', gap: 7, flex: 1 },
  monitorTriggerText: { color: colors.ink, fontSize: 15, fontWeight: '400', flexShrink: 1 },
  monitorChip: { backgroundColor: colors.white, borderColor: '#DCE5F2', borderWidth: 1, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 99 },
  monitorChipText: { color: colors.primary, fontSize: 12, fontWeight: '500' },
  monitorSheetBackdrop: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.35)', justifyContent: 'flex-end' },
  monitorSheet: { backgroundColor: colors.white, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 18, paddingTop: 10, paddingBottom: 26 },
  monitorSheetHandle: { width: 38, height: 4, borderRadius: 99, backgroundColor: '#D6DFEC', alignSelf: 'center', marginBottom: 12 },
  monitorSheetRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 13, borderRadius: 12, marginBottom: 4, gap: 10 },
  monitorSheetRowActive: { backgroundColor: '#F0F6FF' },
  monitorSheetRowText: { color: colors.ink, fontSize: 14.5, fontWeight: '400' },
  monitorSheetRowTextActive: { color: colors.primary, fontWeight: '500' },
  primaryBtn: { backgroundColor: colors.primary, minHeight: 40, paddingHorizontal: 13, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  primaryBtnText: { color: colors.white, fontSize: 12.5, fontWeight: '600' },
  iconButtonContent: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  courseMetaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 5 },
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
  badgeRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 5 },
  categoryBadge: { color: colors.primary, backgroundColor: '#EAF2FF', fontSize: 10.5, fontWeight: '500', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, overflow: 'hidden' },
  requiredBadge: { color: '#B45309', backgroundColor: '#FFF3E5', fontSize: 10.5, fontWeight: '500', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, overflow: 'hidden' },
  doneBadge: { color: '#16885A', backgroundColor: '#E9F8F1', fontSize: 10.5, fontWeight: '500', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, overflow: 'hidden' },
  statusDoneText: { color: '#16885A', fontWeight: '500' },
  statusRequiredText: { color: '#EF4444', fontWeight: '500' },
  codeBadge: { color: colors.primary, backgroundColor: '#EAF2FF', fontSize: 10.5, fontWeight: '500', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, overflow: 'hidden' },
  rowTitle: { color: '#111827', fontSize: 14, fontWeight: '600' },
  muted: { color: '#6B7280', fontSize: 12.5, fontWeight: '400', lineHeight: 18 },
  subMeta: { color: '#6B7280', fontSize: 11.5, fontWeight: '400' },
  cardFooter: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  progressTrack: { height: 6, backgroundColor: '#E8EDF4', borderRadius: 99, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: colors.primary, borderRadius: 99 },
  actionBtn: { backgroundColor: colors.primary, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 9 },
  actionBtnDone: { backgroundColor: '#16885A' },
  actionBtnText: { color: colors.white, fontSize: 12, fontWeight: '600' },

  // Detail / Study Room
  detailTopBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  backBtn: { ...HAIRLINE_CARD, paddingHorizontal: 12, paddingVertical: 8 },
  backBtnText: { color: '#111827', fontSize: 12.5, fontWeight: '600' },
  smallEditBtn: { backgroundColor: '#EAF2FF', paddingHorizontal: 12, paddingVertical: 7, borderRadius: 9 },
  smallEditBtnText: { color: colors.primary, fontSize: 12, fontWeight: '600' },
  smallDelBtn: { backgroundColor: '#FEE2E2', paddingHorizontal: 12, paddingVertical: 7, borderRadius: 9 },
  smallDelBtnText: { color: '#B91C1C', fontSize: 12, fontWeight: '600' },
  heroCard: { ...HAIRLINE_CARD, padding: 14, gap: 6, marginBottom: 12 },
  heroTitle: { color: '#111827', fontSize: 15.5, fontWeight: '700', lineHeight: 22 },
  progressSection: { gap: 5, marginTop: 4 },
  progressLabel: { color: '#374151', fontSize: 12, fontWeight: '500' },
  progressPct: { color: colors.primary, fontSize: 12.5, fontWeight: '600' },
  bypassBtn: { marginTop: 6, borderColor: '#E5EAF2', borderWidth: 1, borderRadius: 10, paddingVertical: 8, alignItems: 'center' },
  bypassBtnText: { color: '#6B7280', fontSize: 12, fontWeight: '500' },
  sectionTitle: { color: '#111827', fontSize: 14, fontWeight: '700', marginBottom: 8 },
  syllabusPill: { backgroundColor: colors.white, borderColor: '#E5EAF2', borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, maxWidth: 190 },
  syllabusPillActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  syllabusText: { color: '#111827', fontSize: 12, fontWeight: '500' },
  syllabusTextActive: { color: colors.white, fontWeight: '600' },
  syllabusTrigger: {
    ...HAIRLINE_CARD,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 11,
    marginBottom: 12,
    gap: 10,
  },
  syllabusTriggerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 0,
  },
  syllabusTriggerCaption: {
    color: '#64748B',
    fontSize: 11,
    fontWeight: '400',
  },
  syllabusTriggerValue: {
    color: '#111827',
    fontSize: 13.5,
    fontWeight: '600',
    marginTop: 1,
  },
  bottomSheetBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(15, 23, 42, 0.42)',
  },
  bottomSheetCard: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  bottomSheetHandle: {
    alignSelf: 'center',
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#CBD5E1',
    marginBottom: 12,
  },
  bottomSheetTitle: {
    color: '#111827',
    fontSize: 15,
    fontWeight: '600',
    paddingHorizontal: 6,
    marginBottom: 8,
  },
  syllabusCard: {
    ...HAIRLINE_CARD,
    overflow: 'hidden',
    marginBottom: 12,
  },
  syllabusListRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#EEF2F7',
  },
  syllabusListRowLast: {
    borderBottomWidth: 0,
  },
  syllabusSheetRowText: {
    flex: 1,
    color: colors.ink,
    fontSize: 14.5,
    fontWeight: '400',
  },
  actionSheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderRadius: 12,
  },
  actionSheetRowPressed: {
    backgroundColor: '#F8FAFC',
  },
  actionSheetRowText: {
    color: colors.ink,
    fontSize: 14.5,
    fontWeight: '400',
  },
  studyCard: { ...HAIRLINE_CARD, padding: 15, gap: 10 },
  lessonCounter: { color: colors.primary, fontSize: 11.5, fontWeight: '600' },
  studyHeading: { color: '#111827', fontSize: 15, fontWeight: '600', lineHeight: 21 },
  studyBody: { color: '#374151', fontSize: 13, lineHeight: 20 },
  overviewBox: { backgroundColor: '#F6F8FC', borderColor: '#E5EAF2', borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, padding: 12, gap: 5 },
  overviewTitle: { color: '#111827', fontSize: 13, fontWeight: '600' },
  overviewBullet: { color: '#6B7280', fontSize: 12.5 },
  overviewBulletRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  resourceBox: { backgroundColor: '#F5F9FF', borderColor: '#DCE7F7', borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, padding: 12, gap: 4 },
  resourceTitle: { color: colors.primary, fontSize: 13, fontWeight: '600' },
  resourceUrl: { color: '#6B7280', fontSize: 11.5 },
  lessonPreviewSection: { gap: 10 },
  lessonPreviewTitle: { color: '#000000', fontSize: 13, fontWeight: '500' },
  lessonFileTabs: { gap: 8, paddingVertical: 2 },
  lessonFileTab: { maxWidth: 220, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, borderWidth: StyleSheet.hairlineWidth, borderColor: '#CBD5E1' },
  lessonFileTabActive: { borderColor: colors.primary, backgroundColor: '#EFF6FF' },
  lessonFileTabText: { color: '#64748B', fontSize: 12 },
  lessonFileTabTextActive: { color: colors.primary, fontWeight: '600' },
  lessonFilesSection: { gap: 10, marginTop: 10, marginBottom: 10 },
  lessonCancelHeaderButton: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, paddingHorizontal: 2 },
  lessonCancelHeaderText: { color: colors.ink, fontSize: 13, fontWeight: '500' },
  lessonFileUploadButton: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 8, minHeight: 44, paddingHorizontal: 4 },
  lessonFileUploadText: { fontSize: 13, fontWeight: '500' },
  lessonFileRow: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 42, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#E5EAF2' },
  lessonFileName: { flex: 1, color: '#000000', fontSize: 13 },
  videoThumbWrap: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#0F172A',
    position: 'relative',
  },
  videoThumbImage: { width: '100%', height: '100%' },
  videoThumbOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoPlayCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.85)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingLeft: 3,
  },
  lessonContentBox: { backgroundColor: '#F6F8FC', borderColor: '#E5EAF2', borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, padding: 12 },
  lessonFlatWrap: { gap: 12, paddingTop: 2 },
  lessonHeaderBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E5EAF2',
  },
  lessonHeaderLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  lessonBackBtn: { paddingVertical: 2, paddingRight: 2 },
  lessonHeaderTitle: { flex: 1, color: '#111827', fontSize: 16, fontWeight: '600', lineHeight: 22 },
  lessonNextBtn: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingVertical: 4, paddingLeft: 6 },
  lessonNextText: { color: colors.primary, fontSize: 14, fontWeight: '400' },
  lessonBodyText: { color: '#1F2937', fontSize: 14.5, lineHeight: 23 },
  studyFooter: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#EEF2F7' },

  // Quiz
  quizTag: { color: '#16885A', fontSize: 10.5, fontWeight: '600', letterSpacing: 0.3 },
  quizBox: { backgroundColor: '#F6F8FC', borderColor: '#E5EAF2', borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, padding: 12 },
  quizBoxError: { backgroundColor: '#FEF2F2', borderColor: '#FECACA' },
  quizFlatItem: { paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#EEF2F7' },
  quizFlatItemLast: { borderBottomWidth: 0 },
  quizQuestion: { color: '#111827', fontSize: 13, fontWeight: '600', lineHeight: 19 },
  quizOption: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.white, borderColor: '#E5EAF2', borderWidth: 1, borderRadius: 10, padding: 10 },
  quizOptionActive: { backgroundColor: '#EAF2FF', borderColor: colors.primary },
  quizOptionText: { color: '#111827', fontSize: 12.5, flex: 1 },
  quizOptionTextActive: { color: colors.primary, fontWeight: '600' },
  quizErrorText: { color: '#B91C1C', fontSize: 11.5, fontWeight: '500', marginTop: 6 },
  radioOuter: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: '#CBD5E1', alignItems: 'center', justifyContent: 'center' },
  radioOuterActive: { borderColor: colors.primary },
  radioInner: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.primary },

  // Modal & Form
  backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.35)', justifyContent: 'center', padding: 16 },
  sheet: { backgroundColor: colors.white, borderRadius: 20, overflow: 'hidden', padding: 18, gap: 10, maxHeight: '90%' },
  sheetTitle: { color: '#111827', fontSize: 16, fontWeight: '600' },
  closeText: { color: colors.primary, fontSize: 13, fontWeight: '600' },
  label: { color: '#374151', fontSize: 12.5, fontWeight: '500', marginTop: 4 },
  field: { backgroundColor: '#F6F8FC', borderColor: '#DCE5F2', borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 13.5, color: '#111827' },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { backgroundColor: colors.white, borderColor: '#E5EAF2', borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 99 },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { color: '#6B7280', fontSize: 11.5, fontWeight: '500' },
  chipTextActive: { color: colors.white, fontWeight: '600' },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 2 },
  builderHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#EEF2F7' },
  builderCard: { backgroundColor: '#F6F8FC', borderColor: '#E5EAF2', borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, padding: 11, gap: 7 },
  builderEntry: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  builderEntryMain: { flex: 1 },
  deleteEntryBtn: { minHeight: 38, justifyContent: 'center', paddingHorizontal: 8 },
  builderFlatHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
    paddingTop: 14,
    paddingBottom: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#EEF2F7',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#EEF2F7',
  },
  builderFlatSectionTitle: { color: '#111827', fontSize: 15, fontWeight: '600' },
  builderAddLink: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingVertical: 2 },
  builderAddLinkText: { color: colors.primary, fontSize: 13.5, fontWeight: '500' },
  builderFlatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    gap: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#EEF2F7',
  },
  builderFlatRowLast: { borderBottomWidth: 0 },
  builderFlatCopy: { flex: 1, gap: 3 },
  builderFlatTitle: { color: '#111827', fontSize: 14.5, fontWeight: '500', lineHeight: 20 },
  builderFlatSub: { color: '#6B7280', fontSize: 12.5, fontWeight: '400' },
  builderFlatActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  editorForm: { gap: 8, paddingBottom: 14 },
  editorTextArea: { minHeight: 90, textAlignVertical: 'top' },
  editorActionRow: { flexDirection: 'row', gap: 8, marginTop: 8 },
  editorAction: { flex: 1 },
  quizEditorInput: {
    flex: 1,
    paddingVertical: 0,
    paddingHorizontal: 0,
    backgroundColor: 'transparent',
    fontSize: 14,
    color: '#111827',
  },
  addSmallBtn: { backgroundColor: '#EAF2FF', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  addSmallBtnText: { color: colors.primary, fontSize: 11.5, fontWeight: '600' },
  pickerRow: { padding: 12, borderRadius: 10, backgroundColor: '#F6F8FC', marginBottom: 6 },
  pickerRowActive: { backgroundColor: '#EAF2FF' },
  submitBtn: { backgroundColor: colors.primary, minHeight: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginTop: 6, paddingHorizontal: 14 },
  submitBtnText: { color: colors.white, fontSize: 13.5, fontWeight: '600' },
  startCourseBtn: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    minHeight: 36,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
    paddingHorizontal: 12,
  },
  startCourseBtnText: { color: colors.ink, fontSize: 12.5, fontWeight: '500' },
  deleteCourseBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    minHeight: 42,
    borderRadius: 10,
    marginTop: 14,
    paddingHorizontal: 14,
  },
  deleteCourseBtnText: { color: '#DC2626', fontSize: 13.5, fontWeight: '600' },
  cancelBtn: { backgroundColor: '#F1F5F9', minHeight: 44, paddingHorizontal: 14, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  cancelBtnText: { color: '#374151', fontSize: 13, fontWeight: '600' },
  disabled: { opacity: 0.45 },
});

