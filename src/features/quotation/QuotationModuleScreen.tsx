import { FILE_UPLOAD_COLOR, fileUploadStyles } from '@/theme/fileUpload';
import { withAppLockSuspended } from '@/core/auth/appLockSuspension';
import { BrandLoader, CenteredPageLoader } from '@/components/BrandLoader';
import { AnimatedFilterContent, CenteringChipBar } from '@/components/CenteringChipBar';
import { IgenQuotationEmptyState } from '@/components/EmptyStateIllustration';
import {
  ModuleSectionSwitcher,
  useModuleSectionTransition,
  type ModuleSectionItem,
} from '@/components/ModuleSectionSwitcher';
import { BranchAppIcon } from '@/components/OverviewTabIcons';
import { PASTEL_BACKDROP_TOP_COLOR } from '@/components/PastelBackdrop';
import { PopupError } from '@/components/PopupError';
import { HrFab } from '@/features/hr/components/HrFab';
import {
  HrFormDateRow,
  HrFormInputRow,
  HrFormSectionTitle,
  HrFormSelectRow,
  HrFormSwitchRow,
} from '@/features/hr/components/HrFormFields';
import { DEFAULT_LOAD_MORE_LIMIT, isCloseToBottom } from '@/utils/scrollLoadMore';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  KeyboardAvoidingView,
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
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import {
  ArrowLeft,
  BriefcaseBusiness,
  BadgeCheck,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CircleDollarSign,
  Clock3,
  Ellipsis,
  FileText,
  Files,
  Mail,
  Package,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Trash2,
  UserRound,
  X,
  Paperclip,
} from 'lucide-react-native';
import { Stack } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import { Card } from '@/components/Card';
import { FullScreenFormModal } from '@/components/FullScreenFormModal';
import { showAppAlert, showHrConfirm } from '@/features/hr/components/HrConfirmModal';
import { useAuth } from '@/core/auth/AuthProvider';
import { fetchCompanyBranches, type ErpBranch } from '@/features/overview/overviewApi';
import {
  createDirectEstimate,
  returnToDraft,
  analyzeQuoteRequest,
  approveQuote,
  createCustomerQuote,
  createEstimateFromCustomerQuote,
  suggestCustomerQuote,
  createEstimate,
  createQuoteRequest,
  deleteQuote,
  getQuote,
  listQuotes,
  loadCatalog,
  loadQuoteTemplates,
  queueDraftEstimateExport,
  queueEstimateExport,
  rejectQuote,
  retryCustomerQuoteExport,
  searchErpQuotationCustomers,
  submitQuoteForReview,
  uploadQuoteRequestFile,
  updateQuote,
} from '@/features/quotation/quotationApi';
import type {
  AnalysisItem,
  CatalogItem,
  Quote,
  QuoteAnalysis,
  QuoteKind,
  QuoteListStats,
  QuoteStatus,
  QuoteTemplate,
  QuotationScope,
} from '@/features/quotation/types';
import { DateTimeField } from '@/features/quotation/DateTimeField';
import { BudgetPlannerPanel, CatalogPanel, ContractWorkflowPanel, GeneratedFilePanel, QuoteTemplatePanel, useGeneratedFileActions } from '@/features/quotation/QuotationExtraPanels';
import { colors } from '@/theme/colors';

import { ErpAssistantScreen } from '@/features/assistant/ErpAssistantScreen';
import { CloneForm, DraftForm, ProductPicker, type EditorTarget, type ProductRow } from './QuoteForms';

const emptyStats: QuoteListStats = {
  total: 0,
  drafts: 0,
  pending: 0,
  approved: 0,
  needsInfo: 0,
  rejected: 0,
  approvedRevenue: 0,
};

const filters: Array<{ label: string; value?: QuoteStatus }> = [
  { label: 'Tất cả' },
  { label: 'Bản nháp', value: 'draft' },
  { label: 'Chờ duyệt', value: 'pending_review' },
  { label: 'Cần bổ sung', value: 'needs_info' },
  { label: 'Đã duyệt', value: 'approved' },
  { label: 'Đã trả lại', value: 'rejected' },
];

function hasPermission(permissions: string[] | undefined, permission: string) {
  return Boolean(permissions?.includes('*') || permissions?.includes(permission)
    || (permission.endsWith(':read') && permissions?.includes(permission.replace(/:read$/, ':manage'))));
}

function makeIdempotencyKey() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 14)}`;
}

function statusLabel(status: QuoteStatus) {
  const labels: Record<QuoteStatus, string> = {
    draft: 'Bản nháp',
    needs_info: 'Cần bổ sung',
    pending_review: 'Chờ duyệt',
    approved: 'Đã duyệt',
    rejected: 'Đã trả lại',
  };
  return labels[status] ?? status;
}

function statusTextColor(status: QuoteStatus) {
  if (status === 'approved') return '#16885A';
  if (status === 'pending_review') return '#EA580C';
  if (status === 'needs_info' || status === 'rejected') return '#DC2626';
  return '#64748B';
}

function statusColor(status: QuoteStatus) {
  if (status === 'approved') return { color: '#16885A', backgroundColor: '#E8F7F0' };
  if (status === 'pending_review') return { color: '#EA580C', backgroundColor: '#FFF7ED' };
  if (status === 'needs_info' || status === 'rejected') return { color: '#B54745', backgroundColor: '#FDEDEC' };
  return { color: '#52627A', backgroundColor: '#EEF1F6' };
}

function normalizedMissingInformation(value: string) {
  return value.toLocaleLowerCase('vi').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
}

function isSupplementalQuestion(value: string) {
  return normalizedMissingInformation(value).trim().startsWith('cau hoi bo sung:');
}

function isTaxMissingInformation(value: string) {
  return !isSupplementalQuestion(value) && /\b(vat|thue|tax)\b/.test(normalizedMissingInformation(value));
}

function isShippingMissingInformation(value: string) {
  return !isSupplementalQuestion(value) && /\b(van chuyen|shipping|phi giao hang|delivery fee)\b/.test(normalizedMissingInformation(value));
}

function isSupplementalProductInformation(value: string) {
  const text = normalizedMissingInformation(value);
  return !text.startsWith('cau hoi bo sung:') && /\b(san pham|mat hang|hang muc|nhan cong|vat tu|don gia|gia|ma hang|ma san pham|product|item|labor|material|sku|price|pricing|mosaic|op lat|gach|trang tri|decoration|finishing|installation|thi cong|lap dat)\b/.test(text);
}

function formatDate(value?: string | null) {
  if (!value) return 'Chưa cập nhật';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Chưa cập nhật';
  return new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(date);
}

function formatMoney(amount: number, _currency = 'VND') {
  const num = Number(amount ?? 0);
  const safe = Number.isFinite(num) ? Math.round(num) : 0;
  const sign = safe < 0 ? '-' : '';
  const digits = Math.abs(safe).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}${digits} VND`;
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Không thể hoàn tất thao tác với ERP.';
}

type QuotationSection = 'assistant' | 'budget' | 'customerQuotes' | 'estimates' | 'contracts' | 'acceptance' | 'templates' | 'catalog';

const QUOTATION_ICON_PALETTE: Record<QuotationSection, { from: string; to: string; accent: string }> = {
  assistant: { from: '#6366F1', to: '#4338CA', accent: '#4338CA' },
  budget: { from: '#24B96E', to: '#128E52', accent: '#128E52' },
  customerQuotes: { from: '#2E8AF6', to: '#1D5FE0', accent: '#1D5FE0' },
  estimates: { from: '#4C7CF8', to: '#2852D6', accent: '#2852D6' },
  contracts: { from: '#8E63FA', to: '#5E38E8', accent: '#6C42EE' },
  acceptance: { from: '#16B5A3', to: '#0D8A7B', accent: '#0D8A7B' },
  templates: { from: '#F59E0B', to: '#D97706', accent: '#D97706' },
  catalog: { from: '#EC5B8A', to: '#CC2F65', accent: '#CC2F65' },
};

function QuotationTabIcon({ id, size = 34 }: { id: QuotationSection; size?: number }) {
  if (id === 'assistant') return <Sparkles size={size} color={QUOTATION_ICON_PALETTE.assistant.accent} />;
  const palette = QUOTATION_ICON_PALETTE[id];
  const gradId = `qtTab_${id}`;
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
      {id === 'budget' ? (
        <>
          <Circle cx="28" cy="28" r="11" fill="#FFFFFF" fillOpacity={0.94} />
          <Path d="M28 21.5V34.5M31 24.5C31 23.1 29.7 22.4 28 22.4C26.3 22.4 25 23.2 25 24.5C25 25.8 26.2 26.4 28 26.9C29.8 27.4 31.2 28.1 31.2 29.6C31.2 31.1 29.8 32 28 32C26.1 32 24.8 31.1 24.8 29.6" stroke={palette.accent} strokeWidth={2.2} strokeLinecap="round" />
        </>
      ) : id === 'customerQuotes' ? (
        <>
          <Rect x="16" y="15" width="24" height="26" rx="4.5" fill="#FFFFFF" fillOpacity={0.95} />
          <Path d="M21 22.5H35M21 28H35M21 33.5H29" stroke={palette.accent} strokeWidth={2.2} strokeLinecap="round" />
        </>
      ) : id === 'estimates' ? (
        <>
          <Rect x="16" y="14" width="24" height="28" rx="4.5" fill="#FFFFFF" fillOpacity={0.95} />
          <Rect x="20.5" y="19" width="15" height="5.5" rx="1.8" fill={palette.accent} fillOpacity={0.2} />
          <Circle cx="22.5" cy="29.5" r="1.7" fill={palette.accent} />
          <Circle cx="28" cy="29.5" r="1.7" fill={palette.accent} />
          <Circle cx="33.5" cy="29.5" r="1.7" fill={palette.accent} />
          <Circle cx="22.5" cy="35" r="1.7" fill={palette.accent} />
          <Circle cx="28" cy="35" r="1.7" fill={palette.accent} />
          <Circle cx="33.5" cy="35" r="1.7" fill={palette.accent} />
        </>
      ) : id === 'contracts' ? (
        <>
          <Path d="M17.5 14H31.5L38.5 21V39C38.5 40.6569 37.1569 42 35.5 42H17.5C15.8431 42 14.5 40.6569 14.5 39V17C14.5 15.3431 15.8431 14 17.5 14Z" fill="#FFFFFF" fillOpacity={0.95} />
          <Path d="M31.5 14V21H38.5" fill="#FFFFFF" fillOpacity={0.6} />
          <Rect x="19.5" y="25" width="13.5" height="2.6" rx="1.3" fill={palette.accent} fillOpacity={0.75} />
          <Rect x="19.5" y="30.5" width="9.5" height="2.6" rx="1.3" fill={palette.accent} fillOpacity={0.45} />
        </>
      ) : id === 'acceptance' ? (
        <>
          <Circle cx="28" cy="28" r="11.5" fill="#FFFFFF" fillOpacity={0.95} />
          <Path d="M22.5 28.2L26.2 31.9L33.8 24.3" stroke={palette.accent} strokeWidth={2.8} strokeLinecap="round" strokeLinejoin="round" />
        </>
      ) : id === 'templates' ? (
        <>
          <Rect x="19" y="14" width="21" height="25" rx="4" fill="#FFFFFF" fillOpacity={0.55} />
          <Rect x="15" y="18" width="21" height="25" rx="4" fill="#FFFFFF" fillOpacity={0.96} />
          <Path d="M20 25H31M20 30.5H31M20 36H26.5" stroke={palette.accent} strokeWidth={2.2} strokeLinecap="round" />
        </>
      ) : (
        <>
          <Rect x="15.5" y="16" width="25" height="24" rx="4.5" fill="#FFFFFF" fillOpacity={0.95} />
          <Path d="M15.5 23.5H40.5M23.5 23.5V40M32 23.5V40M15.5 31.5H40.5" stroke={palette.accent} strokeWidth={2} strokeLinecap="round" />
        </>
      )}
    </Svg>
  );
}

export function QuotationModuleScreen() {
  const insets = useSafeAreaInsets();
  const {
    user,
    activeBranchId: selectedBranchId,
    setActiveBranchId: setSelectedBranchId,
  } = useAuth();
  const [quoteForContract, setQuoteForContract] = useState<Quote | null>(null);
  const isAdmin = user?.role === 'superadmin' || user?.role === 'admin';
  const userBranchId = user?.branchId;
  const companyCode = user?.companyCode;
  const canSwitchBranch = isAdmin || !userBranchId;
  const [branches, setBranches] = useState<ErpBranch[]>([]);
  const [branchModalOpen, setBranchModalOpen] = useState(false);
  useEffect(() => {
    if (!companyCode || (!canSwitchBranch && userBranchId)) {
      if (userBranchId) setSelectedBranchId(userBranchId);
      return;
    }
    const controller = new AbortController();
    void fetchCompanyBranches(controller.signal).then((list) => {
      if (controller.signal.aborted) return;
      setBranches(list);
      setSelectedBranchId((current) => {
        if (current && list.some((branch) => branch._id === current)) return current;
        if (userBranchId && list.some((branch) => branch._id === userBranchId)) return userBranchId;
        return list[0]?._id ?? '';
      });
    }).catch(() => {});
    return () => controller.abort();
  }, [canSwitchBranch, userBranchId, companyCode]);
  const permissions = user?.permissions;
  const allNavigation: Array<{ key: QuotationSection; label: string; subtitle: string; permission: string }> = [
    { key: 'estimates', label: 'Dự toán', subtitle: 'Lập dự toán AI, duyệt & xuất mẫu', permission: 'quotation:read' },
    { key: 'customerQuotes', label: 'Báo giá khách', subtitle: 'Tạo báo giá gửi khách & chuyển dự toán', permission: 'quotation:read' },
    { key: 'assistant', label: 'Trợ lý báo giá', subtitle: 'Tra cứu, tạo và sửa chứng từ', permission: 'quotation:read' },
    { key: 'contracts', label: 'Hợp đồng', subtitle: 'Tạo, ký & xuất file hợp đồng', permission: 'quotation-contract:read' },
    { key: 'acceptance', label: 'Nghiệm thu', subtitle: 'Biên bản nghiệm thu & quyết toán', permission: 'quotation-acceptance:read' },
    { key: 'templates', label: 'Mẫu tài liệu', subtitle: 'Quản lý mẫu báo giá, dự toán, hợp đồng', permission: 'quotation-template:read' },
    { key: 'catalog', label: 'Bảng giá', subtitle: 'Danh mục sản phẩm, đơn giá & nhập Excel', permission: 'quotation-price-book:read' },
  ];
  const navigation = allNavigation.filter((item) => hasPermission(permissions, item.permission));
  const switcherItems = useMemo<ReadonlyArray<ModuleSectionItem<QuotationSection>>>(
    () =>
      navigation.map((item) => ({
        key: item.key,
        label: item.label,
        subtitle: item.subtitle,
        renderIcon: (size) => <QuotationTabIcon id={item.key} size={size} />,
      })),
    [navigation],
  );
  const [section, setSection] = useState<QuotationSection>('estimates');
  const activeSection = navigation.some((item) => item.key === section) ? section : navigation[0]?.key ?? 'estimates';
  const sectionTransition = useModuleSectionTransition(activeSection);
  const handleSectionChange = (next: QuotationSection) => {
    setSection(next);
  };
  const activeBranchId = selectedBranchId || user?.branchId || undefined;
  const activeBranchName = activeBranchId
    ? branches.find((branch) => branch._id === activeBranchId)?.name || (activeBranchId === user?.branchId ? user?.branchName : undefined) || 'Chọn chi nhánh'
    : 'Chọn chi nhánh';
  const scope = useMemo<QuotationScope>(() => ({ companyCode: user?.companyCode, branchId: activeBranchId }), [activeBranchId, user?.companyCode]);
  const sectionTitles: Record<QuotationSection, string> = {
    assistant: 'Trợ lý báo giá', budget: 'Ngân sách', customerQuotes: 'Báo giá khách', estimates: 'Dự toán', contracts: 'Hợp đồng', acceptance: 'Nghiệm thu', templates: 'Mẫu tài liệu', catalog: 'Bảng giá',
  };
  const sheetBottomPad = Math.max(insets.bottom, 16) + 12;

  return <View style={styles.moduleContainer}>
    <View pointerEvents="none" style={styles.topZoneBackdrop}>
      <Svg width="100%" height="100%" viewBox="0 0 360 96" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="qtTopBg" x1="0" y1="0" x2="0.15" y2="1">
            <Stop offset="0" stopColor="#D8EFFC" stopOpacity="1" />
            <Stop offset="0.45" stopColor="#EAF3FC" stopOpacity="1" />
            <Stop offset="1" stopColor="#F5FAFE" stopOpacity="1" />
          </LinearGradient>
          <RadialGradient id="qtGlowTR" cx="86%" cy="10%" rx="52%" ry="42%">
            <Stop offset="0" stopColor="#8FD3FA" stopOpacity="0.48" />
            <Stop offset="1" stopColor="#8FD3FA" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="360" height="96" fill="url(#qtTopBg)" />
        <Rect x="0" y="0" width="360" height="96" fill="url(#qtGlowTR)" />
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
        title: 'Báo giá',
        headerBackTitle: 'Trở lại',
        headerTintColor: colors.ink,
        headerStyle: { backgroundColor: PASTEL_BACKDROP_TOP_COLOR },
        headerShadowVisible: false,
        headerRight: branches.length > 0 && canSwitchBranch
          ? () => (
              <Pressable
                disabled={branches.length <= 1}
                onPress={() => setBranchModalOpen(true)}
                style={({ pressed }) => [styles.headerBranchBtn, pressed && branches.length > 1 && { opacity: 0.72 }]}
              >
                <View style={styles.branchBtnContent}>
                  <BranchAppIcon size={22} />
                  <Text numberOfLines={1} style={styles.branchBtnText}>{activeBranchName}</Text>
                  {branches.length > 1 ? <ChevronDown size={14} color={colors.ink} /> : null}
                </View>
              </Pressable>
            )
          : undefined,
      }}
    />
    {switcherItems.length > 0 ? (
      <ModuleSectionSwitcher
        items={switcherItems}
        activeKey={activeSection}
        transition={sectionTransition}
        onChange={handleSectionChange}
        modalTitle="Chọn tính năng Báo giá"
        style={styles.switcherBarWrap}
      />
    ) : null}
    <Animated.View style={[styles.moduleContent, sectionTransition.animatedStyle]}>
      {activeSection === 'assistant' && (scope.branchId
        ? <ErpAssistantScreen key={scope.branchId} embedded chatOnly quotationBranchId={scope.branchId} />
        : <Text style={styles.emptyCopy}>Chọn chi nhánh để sử dụng trợ lý báo giá.</Text>)}
      {activeSection === 'estimates' && <QuoteWorkspaceScreen key={scope.branchId} kind="estimate" scope={scope} onCreateContract={(quote) => { setQuoteForContract(quote); handleSectionChange('contracts'); }} />}
      {activeSection === 'customerQuotes' && <QuoteWorkspaceScreen key={scope.branchId} kind="customer" scope={scope} onEstimateCreated={() => handleSectionChange('estimates')} />}
      {activeSection === 'budget' && <BudgetPlannerPanel scope={scope} canManage={hasPermission(permissions, 'quotation:manage')} canManageCatalog={hasPermission(permissions, 'quotation-price-book:manage')} canUseAi={hasPermission(permissions, 'quotation-ai:manage')} />}
      {activeSection === 'contracts' && <ContractWorkflowPanel scope={scope} view="contracts" initialQuote={quoteForContract} onInitialQuoteHandled={() => setQuoteForContract(null)} canReadContracts={hasPermission(permissions, 'quotation-contract:read')} canReadAcceptances={hasPermission(permissions, 'quotation-acceptance:read')} canReadTemplates={hasPermission(permissions, 'quotation-template:read')} canManage={hasPermission(permissions, 'quotation-contract:manage')} canManageAcceptance={hasPermission(permissions, 'quotation-acceptance:manage')} canUseAi={hasPermission(permissions, 'quotation-ai:manage')} />}
      {activeSection === 'acceptance' && <ContractWorkflowPanel scope={scope} view="acceptances" canReadContracts={hasPermission(permissions, 'quotation-contract:read')} canReadAcceptances={hasPermission(permissions, 'quotation-acceptance:read')} canReadTemplates={hasPermission(permissions, 'quotation-template:read')} canManage={hasPermission(permissions, 'quotation-acceptance:manage')} canManageAcceptance={hasPermission(permissions, 'quotation-acceptance:manage')} canUseAi={hasPermission(permissions, 'quotation-ai:manage')} />}
      {activeSection === 'templates' && <QuoteTemplatePanel scope={scope} canManage={hasPermission(permissions, 'quotation-template:manage')} />}
      {activeSection === 'catalog' && <CatalogPanel scope={scope} canManage={hasPermission(permissions, 'quotation-price-book:manage')} />}
      {!navigation.length && <View style={styles.permissionState}><FileText size={25} color={colors.primary} /><Text style={styles.permissionTitle}>{sectionTitles[activeSection]}</Text><Text style={styles.permissionCopy}>Tài khoản chưa được cấp quyền truy cập các mục Báo giá.</Text></View>}
    </Animated.View>
    <Modal visible={branchModalOpen} transparent statusBarTranslucent animationType="slide" onRequestClose={() => setBranchModalOpen(false)}>
      <Pressable style={styles.branchBackdrop} onPress={() => setBranchModalOpen(false)}>
        <Pressable style={[styles.branchSheet, { paddingBottom: sheetBottomPad }]} onPress={() => {}}>
          <View style={styles.branchHandle} />
          <Text style={styles.branchSheetTitle}>Chọn chi nhánh</Text>
          <ScrollView style={styles.branchList} showsVerticalScrollIndicator={false}>
            {branches.map((branch) => {
              const selected = branch._id === activeBranchId;
              return (
                <Pressable
                  key={branch._id}
                  onPress={() => { setSelectedBranchId(branch._id); setBranchModalOpen(false); }}
                  style={({ pressed }) => [styles.branchRow, selected && styles.branchRowActive, pressed && { opacity: 0.75 }]}
                >
                  <Text numberOfLines={1} style={[styles.branchRowTitle, selected && styles.branchRowTitleActive]}>{branch.name}</Text>
                  {selected ? <Check size={17} strokeWidth={2.2} color={colors.primary} /> : null}
                </Pressable>
              );
            })}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  </View>;
}

function QuoteWorkspaceScreen({ kind, scope, onEstimateCreated, onCreateContract }: { kind: QuoteKind; scope: QuotationScope; onEstimateCreated?: () => void; onCreateContract?: (quote: Quote) => void }) {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const scopeReady = Boolean(scope.companyCode && scope.branchId);
  const permissions = user?.permissions;
  const canRead = hasPermission(permissions, 'quotation:read');
  const canManage = hasPermission(permissions, 'quotation:manage');
  const canApprove = hasPermission(permissions, 'quotation-approval:manage');
  const canUseAi = hasPermission(permissions, 'quotation-ai:manage');
  const canManageContract = hasPermission(permissions, 'quotation-contract:manage');
  const canCreate = canManage
    && (kind === 'estimate' || canUseAi)
    && hasPermission(permissions, 'quotation-template:read')
    && hasPermission(permissions, 'quotation-price-book:read');
  const canSelectErpCustomers = Boolean(user?.enabledModules?.includes('customer') && hasPermission(permissions, 'customer:read'));

  const [status, setStatus] = useState<QuoteStatus | undefined>();
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState<QuoteListStats>(emptyStats);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [creating, setCreating] = useState(false);
  const [cloneSource, setCloneSource] = useState<Quote | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailQuote, setDetailQuote] = useState<Quote | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [creatingEstimateFromQuote, setCreatingEstimateFromQuote] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    let active = true;
    if (!canRead || !user || !scopeReady) {
      setLoading(false);
      setLoadingMore(false);
      return () => { active = false; };
    }
    const append = page > 1;
    if (append) setLoadingMore(true);
    else setLoading(true);
    setError('');
    void listQuotes(scope, { kind, status, search: debouncedSearch, page, limit: DEFAULT_LOAD_MORE_LIMIT })
      .then((result) => {
        if (!active) return;
        const incoming = result.quotes ?? [];
        setQuotes((current) =>
          append ? [...current, ...incoming.filter((row) => !current.some((item) => item._id === row._id))] : incoming,
        );
        setTotalPages(result.totalPages || 1);
        setTotal(result.total || 0);
        setStats(result.stats ?? emptyStats);
      })
      .catch((cause) => { if (active) setError(errorMessage(cause)); })
      .finally(() => { if (active) { setLoading(false); setLoadingMore(false); setRefreshing(false); } });
    return () => { active = false; };
  }, [canRead, debouncedSearch, kind, page, reloadKey, scope, scopeReady, status, user]);

  useEffect(() => {
    if (!selectedId) {
      setDetailQuote(null);
      setDetailLoading(false);
      return;
    }
    let active = true;
    setDetailLoading(true);
    void getQuote(scope, selectedId)
      .then((quote) => { if (active) setDetailQuote(quote); })
      .catch((cause) => { if (active) showAppAlert({ title: 'Không tải được báo giá', message: errorMessage(cause), tone: 'danger' }); })
      .finally(() => { if (active) setDetailLoading(false); });
    return () => { active = false; };
  }, [scope, selectedId, reloadKey]);

  function refresh() {
    setRefreshing(true);
    setPage(1);
    setReloadKey((value) => value + 1);
  }

  function openCopy(copy: Quote, warning?: string) {
    setCloneSource(null);
    setDetailQuote(copy);
    setSelectedId(copy._id);
    refresh();
    if (warning) showAppAlert({ title: 'Đã nhân bản', message: warning, tone: 'info' });
  }

  function loadMoreQuotes() {
    if (loading || loadingMore || page >= totalPages) return;
    setPage((value) => value + 1);
  }

  async function runQuoteAction(action: 'return' | 'submit' | 'approve' | 'reject' | 'delete', reason?: string, changes?: Record<string, unknown>) {
    if (!detailQuote) return;
    setActionBusy(true);
    try {
      if (action === 'return') await returnToDraft(scope, detailQuote);
      if (action === 'submit') await submitQuoteForReview(scope, detailQuote);
      if (action === 'approve') {
        const target = changes ? await updateQuote(scope, detailQuote, changes) : detailQuote;
        await approveQuote(scope, target);
      }
      if (action === 'reject') await rejectQuote(scope, detailQuote, reason || '');
      if (action === 'delete') await deleteQuote(scope, detailQuote);
      setReloadKey((value) => value + 1);
      if (action === 'delete') setSelectedId(null);
    } catch (cause) {
      showAppAlert({ title: 'Chưa cập nhật được báo giá', message: errorMessage(cause), tone: 'danger' });
    } finally {
      setActionBusy(false);
    }
  }

  async function saveQuoteChanges(changes: Record<string, unknown>, recalculateWithAi = false) {
    if (!detailQuote) return;
    setActionBusy(true);
    try {
      const updated = await updateQuote(scope, detailQuote, { ...changes, ...(recalculateWithAi ? { recalculateWithAi: true } : {}) });
      setDetailQuote(updated);
      setReloadKey((value) => value + 1);
      showAppAlert({
        title: recalculateWithAi ? 'Đã tính lại dự toán' : 'Đã lưu báo giá',
        message: recalculateWithAi ? 'AI đã cập nhật dự toán theo thông tin mới.' : 'Các thay đổi đã được lưu vào ERP.',
        tone: 'success',
      });
    } catch (cause) { showAppAlert({ title: 'Chưa lưu được báo giá', message: errorMessage(cause), tone: 'danger' }); }
    finally { setActionBusy(false); }
  }

  function confirmDelete() {
    showHrConfirm({
      title: 'Xóa báo giá?',
      message: `Báo giá ${detailQuote?.quoteNumber ?? ''} sẽ bị xóa khỏi ERP.`,
      confirmLabel: 'Xóa',
      onConfirm: async () => {
        await runQuoteAction('delete');
      },
    });
  }

  if (!canRead) {
    return <View style={styles.permissionState}><FileText size={26} color={colors.primary} /><Text style={styles.permissionTitle}>Chưa có quyền xem Báo giá</Text><Text style={styles.permissionCopy}>Liên hệ quản trị ERP để được cấp quyền quotation:read.</Text></View>;
  }

  const bottomPad = Math.max(insets.bottom, 20) + 84;
  const activeStatusKey = status ?? 'all';

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: bottomPad }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} colors={[colors.primary]} />}
        scrollEventThrottle={16}
        onScroll={(event) => {
          if (isCloseToBottom(event)) loadMoreQuotes();
        }}
      >
        <View style={styles.searchRow}>
          <View style={[styles.searchBox, { backgroundColor: colors.white }]}>
            <Search size={17} color={colors.muted} />
            <TextInput
              accessibilityLabel={kind === 'estimate' ? 'Tìm kiếm dự toán' : 'Tìm kiếm báo giá'}
              value={search}
              onChangeText={(value) => { setSearch(value); setPage(1); }}
              placeholder={kind === 'estimate' ? 'Tìm mã dự toán, khách hàng...' : 'Tìm mã báo giá, khách hàng...'}
              placeholderTextColor={colors.muted}
              style={styles.searchInput}
              returnKeyType="search"
            />
            {search ? (
              <Pressable onPress={() => { setSearch(''); setPage(1); }} hitSlop={8} style={styles.clearSearchBtn} accessibilityRole="button" accessibilityLabel="Xóa tìm kiếm">
                <X size={15} color={colors.muted} />
              </Pressable>
            ) : null}
          </View>
        </View>

        {kind === 'estimate' ? (
          <View style={styles.summaryInlineLine}>
            <Text numberOfLines={1} style={styles.summaryInlineText}>
              Tổng: <Text style={styles.summaryInlineVal}>{stats.total}</Text>
              {'  ·  '}Chờ duyệt: <Text style={{ color: '#EA580C', fontWeight: '600' }}>{stats.pending}</Text>
              {stats.approvedRevenue > 0 ? (
                <>
                  {'  ·  '}Đã duyệt: <Text style={{ color: '#16885A', fontWeight: '600' }}>{formatMoney(stats.approvedRevenue)}</Text>
                </>
              ) : null}
            </Text>
          </View>
        ) : null}

        <CenteringChipBar
          items={filters.map((item) => ({
            key: item.value ?? 'all',
            label: item.label,
          }))}
          activeKey={activeStatusKey}
          onSelect={(key) => {
            setStatus(key === 'all' ? undefined : (key as QuoteStatus));
            setPage(1);
          }}
          style={{ marginHorizontal: -14, marginBottom: 8 }}
        />

        {!scopeReady && <PopupError error="Chưa xác định được doanh nghiệp hoặc chi nhánh làm việc trong ERP." title="Chưa có phạm vi làm việc" />}
        {!!error && <PopupError error={error} title="Không tải được báo giá" onRetry={refresh} />}

        <AnimatedFilterContent transitionKey={`${kind}:${activeStatusKey}`}>
          {loading ? (
            <CenteredPageLoader />
          ) : quotes.length > 0 ? (
            <View style={styles.listFlat}>
              {quotes.map((quote) => (
                <QuoteRow key={quote._id} quote={quote} onPress={() => setSelectedId(quote._id)}
                  onClone={canManage && (quote.lines?.length || quote.missingProducts?.length) ? () => setCloneSource(quote) : undefined} />
              ))}
            </View>
          ) : scopeReady && !error ? (
            <IgenQuotationEmptyState
              message={search || status ? 'Không có chứng từ phù hợp bộ lọc.' : kind === 'estimate' ? 'Chưa có dự toán nào.' : 'Chưa có báo giá khách nào.'}
            />
          ) : null}
        </AnimatedFilterContent>

        {loadingMore && <ActivityIndicator color={colors.primary} style={{ marginVertical: 14 }} />}
      </ScrollView>

      {canCreate ? (
        <HrFab
          onPress={() => setCreating(true)}
          label={kind === 'estimate' ? 'Tạo dự toán' : 'Tạo báo giá'}
        />
      ) : null}

      <NewQuoteSheet
        canUseAi={canUseAi}
        visible={creating}
        kind={kind}
        scope={scope}
        canSelectErpCustomers={canSelectErpCustomers}
        onClose={() => setCreating(false)}
        onCreated={() => {
          setCreating(false);
          setPage(1);
          setReloadKey((value) => value + 1);
        }}
      />

      {cloneSource && <CloneForm scope={scope} quote={cloneSource} onCreated={openCopy} onClose={() => setCloneSource(null)} />}
      <FullScreenFormModal visible={Boolean(selectedId)} title={kind === 'customer' ? 'Chi tiết báo giá' : 'Chi tiết dự toán'} onClose={() => setSelectedId(null)} scrollable={false}>
        <View style={{ flex: 1 }}>
          {detailLoading || !detailQuote ? <BrandLoader size={42} style={styles.loading} /> : <QuoteDetail
            key={detailQuote._id + detailQuote.updatedAt}
            canReadCatalog={hasPermission(permissions, 'quotation-price-book:read')}
            onReturn={() => void runQuoteAction('return')}
            onCloned={openCopy}
            quote={detailQuote}
            scope={scope}
            canManage={canManage}
            canApprove={canApprove}
            canManageContract={canManageContract}
            canUseAi={canUseAi}
            busy={actionBusy}
            onCreateEstimate={() => setCreatingEstimateFromQuote(true)}
            onCreateContract={() => { if (detailQuote) onCreateContract?.(detailQuote); }}
            onSave={(changes) => saveQuoteChanges(changes)}
            onRecalculate={(changes) => saveQuoteChanges(changes, true)}
            onSubmit={() => { void runQuoteAction('submit'); }}
            onApprove={(changes) => { void runQuoteAction('approve', undefined, changes); }}
            onReject={(reason) => { void runQuoteAction('reject', reason); }}
            onDelete={confirmDelete}
          />}
        </View>
      </FullScreenFormModal>

      {kind === 'customer' && detailQuote && <FullScreenFormModal visible={creatingEstimateFromQuote} title="Tạo dự toán từ báo giá khách" onClose={() => setCreatingEstimateFromQuote(false)} scrollable={false}>
        <EstimateFromCustomerQuoteSheet scope={scope} quote={detailQuote} onClose={() => setCreatingEstimateFromQuote(false)} onCreated={() => { setCreatingEstimateFromQuote(false); setSelectedId(null); onEstimateCreated?.(); }} />
      </FullScreenFormModal>}
    </View>
  );
}

function QuoteRow({ quote, onPress, onClone }: { quote: Quote; onPress: () => void; onClone?: () => void }) {
  const stColor = statusTextColor(quote.status);
  return (
    <View style={styles.cleanRow}>
      <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.cleanRowBody, pressed && styles.cleanRowPressed]}>
        <View style={styles.cleanRowTopLine}>
          <Text numberOfLines={1} ellipsizeMode="tail" style={styles.cleanTitleLine}>
            <Text style={styles.quoteRowTitle}>{quote.customerName || 'Khách hàng chưa xác định'}</Text>
          </Text>
        </View>
        <Text style={styles.cleanSubMeta}>
          {quote.quoteNumber} · {formatDate(quote.createdAt)} · {(quote.lines?.length ?? 0) + (quote.missingProducts?.length ?? 0)} hạng mục
          {quote.kind !== 'customer' && <Text style={styles.cleanRowMoney}> · {formatMoney(quote.total, quote.currency)}</Text>}
        </Text>
        <Text style={[styles.cleanStatusText, { color: stColor }]}>{statusLabel(quote.status)}</Text>
      </Pressable>
      {onClone && <Pressable accessibilityRole="button" accessibilityLabel={'Nhân bản ' + quote.quoteNumber}
        onPress={onClone} style={styles.cloneButton}>
        <Files size={16} color={colors.primary} />
        <Text style={styles.flatAddLinkText}>Nhân bản</Text>
      </Pressable>}
    </View>
  );
}

function QuoteDetail({
  quote,
  scope,
  canManage,
  canApprove,
  canManageContract,
  canReadCatalog, onReturn, onCloned,
  canUseAi,
  busy,
  onCreateEstimate,
  onCreateContract,
  onSubmit,
  onApprove,
  onReject,
  onDelete,
  onSave,
  onRecalculate,
}: {
  quote: Quote;
  scope: QuotationScope;
  canManage: boolean;
  canApprove: boolean;
  canManageContract: boolean;
  canReadCatalog: boolean;
  onReturn: () => void;
  onCloned: (copy: Quote, warning?: string) => void;
  canUseAi: boolean;
  busy: boolean;
  onCreateEstimate: () => void;
  onCreateContract: () => void;
  onSubmit: () => void;
  onApprove: (changes?: Record<string, unknown>) => void;
  onReject: (reason: string) => void;
  onDelete: () => void;
  onSave: (changes: Record<string, unknown>) => void;
  onRecalculate: (changes: Record<string, unknown>) => void;
}) {
  const [rejectOpen, setRejectOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [supplementalProducts, setSupplementalProducts] = useState<Array<{ id: string; informationField?: string; name: string; description: string; unit: string; quantity: string; unitPrice: string; priceUnavailable?: boolean }>>([]);
  const [customerName, setCustomerName] = useState(quote.customerName);
  const [customerEmail, setCustomerEmail] = useState(quote.customerEmail);
  const [customerPhone, setCustomerPhone] = useState(quote.customerPhone ?? '');
  const [taxRate, setTaxRate] = useState(String((quote.taxRate ?? 0) * 100));
  const [taxConfirmed, setTaxConfirmed] = useState(quote.taxRateConfirmed ?? !quote.informationNeeded.some(isTaxMissingInformation));
  const [shippingMode, setShippingMode] = useState<'unconfirmed' | 'free' | 'paid'>(quote.shippingFeeConfirmed === false || quote.shippingFeeConfirmed === undefined && quote.shippingFee == null && quote.informationNeeded.some(isShippingMissingInformation) ? 'unconfirmed' : (quote.shippingFee ?? 0) > 0 ? 'paid' : 'free');
  const [shippingFee, setShippingFee] = useState(quote.shippingFee == null ? '' : String(quote.shippingFee));
  const [validityDays, setValidityDays] = useState(quote.validityDays == null ? '' : String(quote.validityDays));
  const [completionDate, setCompletionDate] = useState(quote.completionDate ?? '');
  const [additionalInformation, setAdditionalInformation] = useState<Record<string, string>>(quote.additionalInformation ?? {});
  const [revisionRequirements, setRevisionRequirements] = useState(quote.revisionRequirements ?? '');
  const [actionSheetOpen, setActionSheetOpen] = useState(false);
  const insets = useSafeAreaInsets();
  const badge = statusColor(quote.status);
  const canApproveThis = canApprove && (quote.status === 'draft' || quote.status === 'needs_info' || quote.status === 'pending_review' || (quote.kind === 'customer' && quote.status === 'rejected'));
  const [cloning, setCloning] = useState(false);
  const [editor, setEditor] = useState<EditorTarget | null>(null);
  const customerDraft = canManage && quote.kind === 'customer' && quote.status === 'draft';
  const canEditProducts = customerDraft || (canManage && quote.kind !== 'customer' && ['draft', 'needs_info'].includes(quote.status));
  const canClone = canManage && !!(quote.lines.length || quote.missingProducts?.length);
  const canReturn = canApprove && quote.status === 'approved';
  const editable = quote.kind !== 'customer' && canManage && (quote.status === 'draft' || quote.status === 'needs_info' || quote.status === 'pending_review' || quote.status === 'rejected');
  const hasUnpricedSupplemental = supplementalProducts.some((item) => item.priceUnavailable || !item.unitPrice.trim());
  const hasIncompleteSupplementalProduct = supplementalProducts.some((item) => {
    const hasContent = Boolean(item.name.trim() || item.description.trim() || item.unit.trim() || item.quantity.trim() || item.unitPrice.trim());
    if (!hasContent) return false;
    const quantity = Number(item.quantity);
    const price = Number(item.unitPrice);
    return !item.name.trim() || !item.unit.trim() || !Number.isFinite(quantity) || quantity <= 0
      || (!item.unitPrice.trim() && !canUseAi) || (item.unitPrice.trim() && (!Number.isFinite(price) || price < 0));
  });
  const unresolvedInformation = quote.informationNeeded.filter((field) => {
    if (isTaxMissingInformation(field) || isShippingMissingInformation(field)) return false;
    if (isSupplementalProductInformation(field)) return !supplementalProducts.some((item) => item.informationField === field
      && item.name.trim() && item.unit.trim() && Number(item.quantity) > 0 && item.unitPrice.trim() && Number.isFinite(Number(item.unitPrice)) && Number(item.unitPrice) >= 0);
    return !additionalInformation[field]?.trim();
  });
  const savedTaxConfirmed = quote.taxRateConfirmed ?? !quote.informationNeeded.some(isTaxMissingInformation);
  const savedShippingConfirmed = quote.shippingFeeConfirmed ?? (quote.shippingFee != null || !quote.informationNeeded.some(isShippingMissingInformation));
  const shippingFeeIsConfirmed = shippingMode === 'free' || (shippingMode === 'paid' && Boolean(shippingFee.trim()) && Number.isFinite(Number(shippingFee)) && Number(shippingFee) > 0);
  const savedShippingFee = savedShippingConfirmed ? quote.shippingFee ?? 0 : null;
  const currentShippingFee = shippingMode === 'unconfirmed' ? null : shippingMode === 'free' ? 0 : shippingFee.trim() ? Number(shippingFee) : null;
  const additionalInformationChanged = [...new Set([...Object.keys(quote.additionalInformation ?? {}), ...Object.keys(additionalInformation)])]
    .some((field) => (quote.additionalInformation?.[field] ?? '').trim() !== (additionalInformation[field] ?? '').trim());
  const supplementalSnapshot = (items: typeof supplementalProducts) => items.filter((item) => item.name.trim() || item.description.trim() || item.unit.trim() || item.quantity.trim() || item.unitPrice.trim())
    .map((item) => ({ informationField: item.informationField ?? '', name: item.name.trim(), description: item.description.trim(), unit: item.unit.trim(), quantity: item.quantity.trim(), unitPrice: item.unitPrice.trim() }));
  const savedSupplementalProducts = quote.lines.filter((line) => line.source === 'supplemental').map((line, index) => ({
    id: line.catalogItemId || `saved-${index}`, informationField: line.supplementalFor, name: line.name, description: line.description ?? '', unit: line.unit,
    quantity: String(line.quantity), unitPrice: line.priceUnavailable ? '' : String(line.unitPrice), priceUnavailable: line.priceUnavailable,
  }));
  const hasUnsavedChanges = quote.lines.some((line) => line.source !== 'supplemental' && String(quantities[line.catalogItemId] ?? line.quantity) !== String(line.quantity))
    || JSON.stringify(supplementalSnapshot(supplementalProducts)) !== JSON.stringify(supplementalSnapshot(savedSupplementalProducts))
    || customerName !== quote.customerName || customerEmail !== quote.customerEmail || customerPhone !== (quote.customerPhone ?? '')
    || Number(taxRate || 0) !== (quote.taxRate ?? 0) * 100 || taxConfirmed !== savedTaxConfirmed
    || shippingFeeIsConfirmed !== savedShippingConfirmed || currentShippingFee !== savedShippingFee
    || (validityDays.trim() ? Number(validityDays) : null) !== (quote.validityDays ?? null)
    || (completionDate || null) !== (quote.completionDate ?? null) || additionalInformationChanged
    || revisionRequirements.trim() !== (quote.revisionRequirements ?? '');
  const needsAiRecalculation = quote.requiresAiRecalculation === true || additionalInformationChanged || revisionRequirements.trim() !== (quote.revisionRequirements ?? '');
  const approvalBlockers = quote.kind !== 'customer' && (
    unresolvedInformation.some((field) => !isSupplementalQuestion(field)) || !taxConfirmed || !taxRate.trim()
    || !shippingFeeIsConfirmed || needsAiRecalculation || hasUnpricedSupplemental || quote.lines.some((line) => line.priceUnavailable && line.source !== 'supplemental')
  );
  const hasUnresolvedInformation = unresolvedInformation.length > 0 || !taxConfirmed || !taxRate.trim() || !shippingFeeIsConfirmed || needsAiRecalculation || hasUnpricedSupplemental;
  const liveSubtotal = quote.lines.filter((line) => line.source !== 'supplemental').reduce((sum, line) => {
    const quantity = Number(quantities[line.catalogItemId] ?? line.quantity) || 0;
    return sum + Math.round((quantity * line.unitPrice + Number.EPSILON) * 100) / 100;
  }, 0) + supplementalProducts.reduce((sum, item) => {
    const quantity = Number(item.quantity), unitPrice = Number(item.unitPrice);
    return sum + (quantity > 0 && Number.isFinite(quantity) && unitPrice >= 0 && Number.isFinite(unitPrice) ? Math.round((quantity * unitPrice + Number.EPSILON) * 100) / 100 : 0);
  }, 0);
  const liveTax = taxConfirmed && taxRate.trim() ? Math.round((liveSubtotal * Number(taxRate) / 100 + Number.EPSILON) * 100) / 100 : 0;
  const liveShipping = shippingFeeIsConfirmed && shippingMode === 'paid' ? Number(shippingFee) : 0;
  const liveTotal = liveSubtotal + liveTax + liveShipping;
  const editableInformationFields = [...new Set([...quote.informationNeeded, ...Object.keys(additionalInformation)])]
    .filter((field) => !isTaxMissingInformation(field) && !isShippingMissingInformation(field) && !isSupplementalProductInformation(field));
  const approvalItems = [...unresolvedInformation.filter((field) => !isSupplementalQuestion(field)),
  ...(!taxConfirmed || !taxRate.trim() ? ['VAT'] : []), ...(!shippingFeeIsConfirmed ? ['Phí vận chuyển'] : []),
  ...(needsAiRecalculation ? ['Cần tính lại dự toán bằng AI'] : []),
  ...(hasUnpricedSupplemental ? ['Một số hạng mục chưa có đơn giá; nhập giá hoặc tính lại bằng AI'] : [])];

  useEffect(() => {
    setQuantities(Object.fromEntries(quote.lines.filter((line) => line.source !== 'supplemental').map((line) => [line.catalogItemId, String(line.quantity)])));
    const productDrafts = quote.lines.filter((line) => line.source === 'supplemental').map((line, index) => ({ id: line.catalogItemId || `saved-${index}`, informationField: line.supplementalFor, name: line.name, description: line.description ?? '', unit: line.unit, quantity: String(line.quantity), unitPrice: line.priceUnavailable ? '' : String(line.unitPrice), priceUnavailable: line.priceUnavailable }));
    for (const field of [...new Set(quote.informationNeeded.filter(isSupplementalProductInformation))]) {
      if (productDrafts.some((item) => item.informationField === field)) continue;
      const suggestion = quote.suggestedProducts?.find((item) => item.informationField === field);
      productDrafts.push({ id: `new-${Date.now()}-${productDrafts.length}`, informationField: field, name: suggestion?.name ?? '', description: suggestion?.description ?? '', unit: suggestion?.unit ?? '', quantity: suggestion?.quantity && suggestion.quantity > 0 ? String(suggestion.quantity) : '', unitPrice: '', priceUnavailable: true });
    }
    setSupplementalProducts(productDrafts);
    setCustomerName(quote.customerName); setCustomerEmail(quote.customerEmail); setCustomerPhone(quote.customerPhone ?? '');
    setTaxRate(String((quote.taxRate ?? 0) * 100)); setTaxConfirmed(quote.taxRateConfirmed ?? !quote.informationNeeded.some(isTaxMissingInformation));
    setShippingMode(quote.shippingFeeConfirmed === false || quote.shippingFeeConfirmed === undefined && quote.shippingFee == null && quote.informationNeeded.some(isShippingMissingInformation) ? 'unconfirmed' : (quote.shippingFee ?? 0) > 0 ? 'paid' : 'free');
    setShippingFee(quote.shippingFee == null ? '' : String(quote.shippingFee)); setValidityDays(quote.validityDays == null ? '' : String(quote.validityDays));
    setCompletionDate(quote.completionDate ?? ''); setAdditionalInformation(quote.additionalInformation ?? {}); setRevisionRequirements(quote.revisionRequirements ?? '');
  }, [quote._id, quote.updatedAt]);

  function quoteEditPayload(recalculateWithAi = false) {
    const products = supplementalProducts.filter((item) => item.name.trim() || item.description.trim() || item.unit.trim() || item.quantity.trim() || item.unitPrice.trim());
    const tax = Number(taxRate || 0);
    if (!Number.isFinite(tax) || tax < 0 || tax > 100) throw new Error('Thuế suất phải nằm trong khoảng 0–100%.');
    if (validityDays.trim() && (!Number.isInteger(Number(validityDays)) || Number(validityDays) < 1 || Number(validityDays) > 3650)) throw new Error('Thời hạn báo giá phải từ 1 đến 3.650 ngày.');
    if (quote.lines.some((line) => line.source !== 'supplemental' && (!Number.isFinite(Number(quantities[line.catalogItemId] ?? line.quantity)) || Number(quantities[line.catalogItemId] ?? line.quantity) <= 0))) throw new Error('Số lượng từng sản phẩm phải lớn hơn 0.');
    if (shippingMode === 'paid' && shippingFee.trim() && (!Number.isFinite(Number(shippingFee)) || Number(shippingFee) <= 0)) throw new Error('Phí vận chuyển phải lớn hơn 0; chọn miễn phí nếu không thu phí.');
    if (products.some((item) => !item.name.trim() || !item.unit.trim() || !Number(item.quantity) || Number(item.quantity) <= 0 || (!recalculateWithAi && (item.priceUnavailable || !item.unitPrice.trim())))) {
      throw new Error('Mỗi hạng mục bổ sung cần tên, đơn vị, số lượng và đơn giá hợp lệ; để AI xác định đơn giá, chọn “Tính lại bằng AI”.');
    }
    return {
      items: quote.lines.filter((line) => line.source !== 'supplemental').map((line) => ({ catalogItemId: line.catalogItemId, quantity: Number(quantities[line.catalogItemId] ?? line.quantity) })),
      supplementalProducts: products.map((item) => ({ ...(item.id.startsWith('supplemental:') ? { id: item.id } : {}), ...(item.informationField ? { informationField: item.informationField } : {}), name: item.name.trim(), description: item.description.trim(), unit: item.unit.trim(), quantity: Number(item.quantity), unitPrice: item.unitPrice.trim() ? Number(item.unitPrice) : 0, ...(recalculateWithAi && (item.priceUnavailable || !item.unitPrice.trim()) ? { priceUnavailable: true } : {}) })),
      taxRate: tax / 100, taxRateConfirmed: taxConfirmed && Boolean(taxRate.trim()),
      shippingFee: shippingMode === 'unconfirmed' ? null : shippingMode === 'free' ? 0 : shippingFee.trim() ? Number(shippingFee) : null,
      shippingFeeConfirmed: shippingMode !== 'unconfirmed' && (shippingMode === 'free' || (Boolean(shippingFee.trim()) && Number(shippingFee) > 0)),
      validityDays: validityDays.trim() ? Number(validityDays) : null, completionDate: completionDate || null,
      additionalInformation: Object.fromEntries(Object.entries(additionalInformation).filter(([, value]) => value.trim()).map(([key, value]) => [key, value.trim()])),
      revisionRequirements: revisionRequirements.trim(), customerName: customerName.trim(), customerEmail: customerEmail.trim(), customerPhone: customerPhone.trim(),
      ...(recalculateWithAi ? { informationConfirmed: false } : {}),
    };
  }

  function saveEdits(recalculateWithAi = false) {
    try { void (recalculateWithAi ? onRecalculate(quoteEditPayload(true)) : onSave(quoteEditPayload(false))); }
    catch (cause) { showAppAlert({ title: 'Thông tin chưa hợp lệ', message: errorMessage(cause), tone: 'danger' }); }
  }

  function approveCurrentQuote() {
    if (approvalBlockers || hasIncompleteSupplementalProduct) {
      showAppAlert({
        title: 'Cần hoàn tất thông tin',
        message: approvalItems.concat(hasIncompleteSupplementalProduct ? ['Hoàn thiện tên, đơn vị, số lượng và đơn giá cho hạng mục bổ sung'] : []).join('\n'),
        tone: 'info',
      });
      return;
    }
    try {
      const changes = editable && hasUnsavedChanges ? quoteEditPayload(false) : undefined;
      showHrConfirm({
        title: 'Duyệt báo giá?',
        message: quote.kind === 'customer' ? `${quote.quoteNumber} · ${quote.customerName}` : `${quote.quoteNumber} · ${quote.customerName}\nTổng tạm tính: ${formatMoney(liveTotal, quote.currency)}${changes ? '\nCác thay đổi sẽ được lưu trước khi duyệt.' : ''}`,
        confirmLabel: 'Duyệt báo giá',
        destructive: false,
        tone: 'success',
        onConfirm: () => onApprove(changes),
      });
    }
    catch (cause) { showAppAlert({ title: 'Thông tin chưa hợp lệ', message: errorMessage(cause), tone: 'danger' }); }
  }

  function updateSupplemental(index: number, changes: Partial<(typeof supplementalProducts)[number]>) {
    setSupplementalProducts((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, ...changes } : item));
  }

  const extraSupplementals = supplementalProducts
    .map((item, supplementalIndex) => ({ item, supplementalIndex }))
    .filter(
      ({ item }) =>
        !quote.lines?.some(
          (line) => line.source === 'supplemental' && line.catalogItemId === item.id,
        ),
    );

  const documentFile = useGeneratedFileActions({
    scope,
    sourceId: quote._id,
    kind: quote.kind === 'customer' ? 'customer_quote' : quote.status === 'approved' ? 'estimate' : 'estimate_draft',
    updatedAt: quote.updatedAt,
    canGenerate: canUseAi,
    blocked: quote.kind !== 'customer' && (hasUnsavedChanges || needsAiRecalculation),
    onGenerate: signal => quote.kind === 'customer'
      ? retryCustomerQuoteExport(scope, quote._id, signal)
      : queueEstimateExport(scope, quote._id, quote.status !== 'approved', signal),
  });

  function saveProducts(changes: Record<string, unknown>) {
    try { onSave(customerDraft ? changes : { ...quoteEditPayload(), ...changes }); }
    catch (cause) { showAppAlert({ title: 'Chưa thể lưu', message: errorMessage(cause), tone: 'danger' }); }
  }

  function productActions(index: number, missingName?: string) {
    if (!canEditProducts || (missingName !== undefined && !customerDraft)) return null;
    const line = quote.lines[index];
    const canRemove = quote.lines.length + (quote.missingProducts?.length ?? 0) > 1;
    return <View style={{ flexDirection: 'row', gap: 20, paddingVertical: 8 }}>
      {missingName === undefined && <Pressable disabled={busy} hitSlop={6} onPress={() => setEditor(index)}>
        <Text style={styles.flatAddLinkText}>Sửa</Text>
      </Pressable>}
      {customerDraft && !canRemove && <Text style={[styles.cleanSubMeta, { flex: 1 }]}>Báo giá cần ít nhất một sản phẩm.</Text>}
      {canRemove && <Pressable disabled={busy} hitSlop={6} onPress={() => showHrConfirm({
        title: 'Xóa sản phẩm khỏi chứng từ?', message: missingName ?? [line.name, line.sku].filter(Boolean).join(' · '), confirmLabel: 'Xóa sản phẩm',
        destructive: true, tone: 'danger', onConfirm: () => {
          if (customerDraft) {
            const remove = missingName === undefined ? { index, catalogItemId: line.catalogItemId } : { index, missingName };
            saveProducts({ customerProduct: { remove } });
          } else {
            saveProducts({ editProducts: true, items: quote.lines.filter(l => l !== line && l.source !== 'supplemental')
              .map(l => ({ catalogItemId: l.catalogItemId, quantity: Number(quantities[l.catalogItemId] ?? l.quantity) })) });
          }
        },
      })}><Text style={{ color: '#B42318' }}>Xóa</Text></Pressable>}
    </View>;
  }

  const hasAnyAction = Boolean(
    canClone || canReturn ||
    (quote.kind !== 'customer' && (documentFile.canDownload || (canUseAi && documentFile.status !== 'paused'))) ||
    editable ||
      (quote.kind === 'customer' && canManage && canUseAi) ||
      (quote.status === 'approved' && quote.kind !== 'customer' && canManageContract) ||
      (canManage && quote.status === 'draft') ||
      canApproveThis ||
      (canApprove && quote.status === 'pending_review') ||
      (canManage && quote.status !== 'approved'),
  );

  return <View style={{ flex: 1 }}>
  <ScrollView style={styles.detailScroll} contentContainerStyle={styles.detailContentFlat} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
    <HrFormSectionTitle title="Thông tin chung" />
    <View style={styles.detailInfoList}>
      <InfoLine label="Số chứng từ" value={quote.quoteNumber} />
      <View style={styles.infoLine}>
        <Text style={styles.infoLabel}>Trạng thái</Text>
        <Text style={[styles.infoValue, { color: statusTextColor(quote.status) }]}>{statusLabel(quote.status)}</Text>
      </View>
      <InfoLine label="Khách hàng" value={quote.customerName || 'Chưa xác định'} />
      <InfoLine label="Email" value={quote.customerEmail || 'Chưa cập nhật'} />
      <InfoLine label="Điện thoại" value={quote.customerPhone || 'Chưa cập nhật'} />
      <InfoLine label="Ngày tạo" value={formatDate(quote.createdAt)} />
      <InfoLine label="Cập nhật" value={formatDate(quote.updatedAt)} />
      {quote.sourceQuote ? <InfoLine label="Từ báo giá khách" value={quote.sourceQuote.quoteNumber} /> : null}
    </View>

    {customerDraft && <Pressable disabled={busy} onPress={() => setEditor('recipient')}><Text style={styles.flatAddLinkText}>Sửa thông tin khách hàng</Text></Pressable>}
    {!!quote.sourceRequirements && <><HrFormSectionTitle title="Yêu cầu và ngân sách" /><Text style={styles.lineMeta}>{quote.sourceRequirements}</Text></>}
    {editable ? (
      <View style={styles.flatSectionBlock}>
        <HrFormSectionTitle title="Thông tin có thể chỉnh sửa" />
        <HrFormInputRow
          label="Khách hàng *"
          value={customerName}
          onChangeText={setCustomerName}
          placeholder="Tên khách hàng *"
          editable={!busy}
        />
        <HrFormInputRow
          label="Email"
          value={customerEmail}
          onChangeText={setCustomerEmail}
          placeholder="Email"
          keyboardType="email-address"
          autoCapitalize="none"
          editable={!busy}
        />
        <HrFormInputRow
          label="Điện thoại"
          value={customerPhone}
          onChangeText={setCustomerPhone}
          placeholder="Điện thoại"
          keyboardType="phone-pad"
          editable={!busy}
        />
        <HrFormInputRow
          label="VAT (%)"
          value={taxRate}
          onChangeText={setTaxRate}
          placeholder="0"
          keyboardType="decimal-pad"
          editable={!busy}
        />
        <HrFormSwitchRow
          label="Đã xác nhận VAT"
          value={taxConfirmed}
          onValueChange={setTaxConfirmed}
        />
        <HrFormSelectRow
          label="Vận chuyển"
          sheetTitle="Hình thức vận chuyển"
          value={shippingMode}
          options={[
            { value: 'unconfirmed', label: 'Chưa chốt' },
            { value: 'free', label: 'Miễn phí' },
            { value: 'paid', label: 'Có phí' },
          ]}
          onSelect={(value) => setShippingMode(value as 'unconfirmed' | 'free' | 'paid')}
          disabled={busy}
        />
        {shippingMode === 'paid' ? (
          <HrFormInputRow
            label="Phí vận chuyển"
            value={shippingFee}
            onChangeText={setShippingFee}
            placeholder="Nhập phí vận chuyển"
            keyboardType="decimal-pad"
            editable={!busy}
          />
        ) : null}
        <HrFormInputRow
          label="Hiệu lực (ngày)"
          value={validityDays}
          onChangeText={setValidityDays}
          placeholder="Không giới hạn"
          keyboardType="number-pad"
          editable={!busy}
        />
        <HrFormDateRow
          label="Ngày hoàn thành"
          value={completionDate}
          onChange={setCompletionDate}
          placeholder="Chọn ngày"
          disabled={busy}
          allowClear
          last={!editableInformationFields.length && quote.kind === 'customer'}
        />
        {editableInformationFields.length ? (
          <>
            <HrFormSectionTitle title="Thông tin cần bổ sung" />
            {editableInformationFields.map((field, idx) => (
              <HrFormInputRow
                key={field}
                label={field}
                value={additionalInformation[field] ?? ''}
                onChangeText={(value) => setAdditionalInformation((current) => ({ ...current, [field]: value }))}
                placeholder="Nhập thông tin bổ sung"
                editable={!busy}
                last={quote.kind === 'customer' && idx === editableInformationFields.length - 1}
              />
            ))}
          </>
        ) : null}
        {quote.kind !== 'customer' ? (
          <HrFormInputRow
            label="Yêu cầu chỉnh sửa để AI tính lại"
            value={revisionRequirements}
            onChangeText={setRevisionRequirements}
            placeholder="Mô tả thay đổi về quy cách, số lượng, thời gian hoặc phạm vi..."
            multiline
            maxLength={10000}
            editable={!busy}
            last
          />
        ) : null}
      </View>
    ) : null}

    <View style={styles.flatSectionHeaderRow}>
      <Text style={styles.flatSectionHeading}>Hạng mục ({(quote.lines?.length ?? 0) + (quote.kind === 'customer' ? quote.missingProducts?.length ?? 0 : extraSupplementals.length)})</Text>
      {editable ? (
        <Pressable
          onPress={() => setSupplementalProducts((current) => [...current, { id: `new-${Date.now()}`, name: '', description: '', unit: '', quantity: '1', unitPrice: '' }])}
          hitSlop={8}
          style={({ pressed }) => [styles.flatAddLink, pressed && { opacity: 0.65 }]}
        >
          <Plus size={15} color={colors.primary} />
          <Text style={styles.flatAddLinkText}>Thêm hạng mục</Text>
        </Pressable>
      ) : null}
    </View>

    {canEditProducts && canReadCatalog && <Pressable disabled={busy} onPress={() => setEditor('add')} style={styles.flatAddLink}>
      <Plus size={15} color={colors.primary} /><Text style={styles.flatAddLinkText}>Thêm từ bảng giá</Text>
    </Pressable>}
    <View style={styles.flatLinesWrap}>
      {quote.lines?.length || extraSupplementals.length ? (
        <>
          {quote.lines?.map((line, index) => {
            const supplementalIndex = supplementalProducts.findIndex((item) => item.id === line.catalogItemId);
            if (editable && line.source === 'supplemental' && supplementalIndex >= 0) {
              const item = supplementalProducts[supplementalIndex];
              return (
                <View key={`${line.catalogItemId}-${index}`} style={[styles.lineEditCard, index > 0 && styles.lineBorder]}>
                  <View style={styles.editLineHeader}>
                    <Text style={styles.lineName}>{item.informationField || 'Hạng mục bổ sung'}</Text>
                    <Pressable onPress={() => setSupplementalProducts((current) => current.filter((_, itemIndex) => itemIndex !== supplementalIndex))} hitSlop={8}>
                      <X size={16} color="#DC2626" />
                    </Pressable>
                  </View>
                  <TextInput value={item.name} onChangeText={(value) => updateSupplemental(supplementalIndex, { name: value })} style={styles.flatInlineInput} placeholder="Tên sản phẩm *" placeholderTextColor="#9CA3AF" />
                  <View style={styles.twoInputs}>
                    <TextInput value={item.unit} onChangeText={(value) => updateSupplemental(supplementalIndex, { unit: value })} style={[styles.flatInlineInput, styles.halfInput]} placeholder="Đơn vị *" placeholderTextColor="#9CA3AF" />
                    <TextInput value={item.quantity} onChangeText={(value) => updateSupplemental(supplementalIndex, { quantity: value })} style={[styles.flatInlineInput, styles.halfInput]} keyboardType="decimal-pad" placeholder="Số lượng *" placeholderTextColor="#9CA3AF" />
                  </View>
                  <View style={styles.twoInputs}>
                    <TextInput value={item.unitPrice} onChangeText={(value) => updateSupplemental(supplementalIndex, { unitPrice: value, priceUnavailable: false })} style={[styles.flatInlineInput, styles.halfInput]} keyboardType="decimal-pad" placeholder="Đơn giá *" placeholderTextColor="#9CA3AF" />
                    <Text style={[styles.lineAmount, styles.halfInput, { alignSelf: 'center' }]}>{item.unitPrice ? formatMoney(Number(item.unitPrice) * Number(item.quantity), quote.currency) : 'Chưa có giá'}</Text>
                  </View>
                </View>
              );
            }
            const quantity = quantities[line.catalogItemId] ?? String(line.quantity);
            return (
              <View key={`${line.catalogItemId}-${index}`} style={[styles.lineRow, index > 0 && styles.lineBorder]}>
                <View style={styles.lineCopy}>
                  <Text style={styles.lineName}>{line.name}</Text>
                  {!!line.description && <Text style={styles.lineMeta}>{line.description}</Text>}
                  {!!line.attributes?.['Ghi chú'] && <Text style={styles.lineMeta}>{line.attributes['Ghi chú']}</Text>}
                  {productActions(index)}
                  <Text style={styles.lineMeta}>{line.sku} · {quote.kind !== 'customer' && quantity + ' '}{line.unit} · {line.priceUnavailable ? 'Chưa có giá' : formatMoney(line.unitPrice, line.currency)}</Text>
                </View>
                {quote.kind === 'customer' ? null : editable && line.source !== 'supplemental' ? (
                  <View style={styles.quantityAmount}>
                    <TextInput
                      value={quantity}
                      onChangeText={(value) => setQuantities((current) => ({ ...current, [line.catalogItemId]: value }))}
                      style={styles.quantityInput}
                      keyboardType="decimal-pad"
                    />
                    <Text style={styles.lineAmount}>{formatMoney((Number(quantity) || 0) * line.unitPrice, line.currency)}</Text>
                  </View>
                ) : (
                  <Text style={styles.lineAmount}>{formatMoney(line.lineTotal || (Number(line.quantity) || 0) * (Number(line.unitPrice) || 0), line.currency)}</Text>
                )}
              </View>
            );
          })}
          {editable ? extraSupplementals.map(({ item, supplementalIndex }, extraIndex) => (
            <View
              key={item.id || `extra-${extraIndex}`}
              style={[styles.lineEditCard, ((quote.lines?.length ?? 0) > 0 || extraIndex > 0) && styles.lineBorder]}
            >
              <View style={styles.editLineHeader}>
                <Text style={styles.lineName}>{item.informationField || 'Hạng mục bổ sung'}</Text>
                <Pressable onPress={() => setSupplementalProducts((current) => current.filter((_, itemIndex) => itemIndex !== supplementalIndex))} hitSlop={8}>
                  <X size={16} color="#DC2626" />
                </Pressable>
              </View>
              <TextInput value={item.name} onChangeText={(value) => updateSupplemental(supplementalIndex, { name: value })} style={styles.flatInlineInput} placeholder="Tên sản phẩm *" placeholderTextColor="#9CA3AF" />
              <View style={styles.twoInputs}>
                <TextInput value={item.unit} onChangeText={(value) => updateSupplemental(supplementalIndex, { unit: value })} style={[styles.flatInlineInput, styles.halfInput]} placeholder="Đơn vị *" placeholderTextColor="#9CA3AF" />
                <TextInput value={item.quantity} onChangeText={(value) => updateSupplemental(supplementalIndex, { quantity: value })} style={[styles.flatInlineInput, styles.halfInput]} keyboardType="decimal-pad" placeholder="Số lượng *" placeholderTextColor="#9CA3AF" />
              </View>
              <View style={styles.twoInputs}>
                <TextInput value={item.unitPrice} onChangeText={(value) => updateSupplemental(supplementalIndex, { unitPrice: value, priceUnavailable: false })} style={[styles.flatInlineInput, styles.halfInput]} keyboardType="decimal-pad" placeholder="Đơn giá *" placeholderTextColor="#9CA3AF" />
                <Text style={[styles.lineAmount, styles.halfInput, { alignSelf: 'center' }]}>{item.unitPrice ? formatMoney(Number(item.unitPrice) * Number(item.quantity), quote.currency) : 'Chưa có giá'}</Text>
              </View>
            </View>
          )) : null}
        </>
      ) : <Text style={styles.emptyLine}>Chưa có dòng hàng trong báo giá.</Text>}

      {quote.kind !== 'customer' && <>
        <View style={styles.totalLine}>
          <Text style={styles.totalLabel}>Tạm tính</Text>
          <Text style={styles.totalValue}>{formatMoney(liveSubtotal, quote.currency)}</Text>
        </View>
        {(quote.taxAmount > 0 || Number(taxRate) > 0) ? (
          <View style={styles.totalLine}>
            <Text style={styles.totalLabel}>Thuế</Text>
            <Text style={styles.totalValue}>{formatMoney(liveTax, quote.currency)}</Text>
          </View>
        ) : null}
        {(liveShipping > 0 || shippingMode === 'paid') ? (
          <View style={styles.totalLine}>
            <Text style={styles.totalLabel}>Vận chuyển</Text>
            <Text style={styles.totalValue}>{formatMoney(liveShipping, quote.currency)}</Text>
          </View>
        ) : null}
        <View style={styles.grandTotal}>
          <Text style={styles.grandTotalLabel}>Tổng cộng tạm tính</Text>
          <Text style={styles.grandTotalValue}>{formatMoney(liveTotal, quote.currency)}</Text>
        </View>
      </>}
    </View>

    {!!quote.missingProducts?.length && (
      <View style={styles.flatNoticeWarn}>
        <Text style={styles.warningTitle}>Sản phẩm chưa có trong bảng giá</Text>
        {quote.missingProducts.map((item, index) => <View key={index}><Text style={styles.warningItem}>• {item}</Text>{productActions(index, item)}</View>)}
      </View>
    )}

    {quote.kind !== 'customer' && !!(hasUnresolvedInformation || hasIncompleteSupplementalProduct) && (
      <View style={styles.flatNoticeWarn}>
        <View style={styles.warningHeading}>
          <CircleAlert size={15} color="#B45309" />
          <Text style={styles.warningTitle}>{approvalBlockers || hasIncompleteSupplementalProduct ? 'Cần xác nhận trước khi duyệt' : 'Thông tin cần bổ sung'}</Text>
        </View>
        {[...new Set([...approvalItems, ...unresolvedInformation.filter(isSupplementalQuestion), ...(hasIncompleteSupplementalProduct ? ['Hoàn thiện các hạng mục bổ sung'] : [])])].map((item, index) => (
          <View key={`${item}-${index}`} style={styles.warningListItem}>
            <CircleAlert size={12} color="#B45309" />
            <Text style={styles.warningItem}>{item}</Text>
          </View>
        ))}
        {needsAiRecalculation && <Text style={styles.helperText}>Lưu và tính lại bằng AI để áp dụng các câu trả lời hoặc yêu cầu chỉnh sửa.</Text>}
      </View>
    )}

    {!!quote.rejectionReason && (
      <View style={styles.flatNoticeDanger}>
        <Text style={styles.rejectionTitle}>Lý do trả lại</Text>
        <Text style={styles.rejectionCopy}>{quote.rejectionReason}</Text>
      </View>
    )}

    {!!(quote.requestText || quote.requestFile) && (
      <View style={styles.flatSectionBlock}>
        <HrFormSectionTitle title="Yêu cầu ban đầu" />
        <Text style={styles.flatBodyCopy}>
          {quote.requestText?.trim() || `Yêu cầu được gửi kèm file: ${quote.requestFile?.originalFilename}`}
        </Text>
      </View>
    )}

    <GeneratedFilePanel actions={documentFile}
      label={quote.kind === 'customer' ? 'File báo giá theo mẫu' : 'File dự toán theo mẫu'}
      showActions={quote.kind === 'customer'} />

    {rejectOpen ? (
      <View style={styles.flatSectionBlock}>
        <HrFormSectionTitle title={quote.kind === 'customer' ? 'Trả lại báo giá' : 'Trả lại dự toán'} />
        <HrFormInputRow
          label="Lý do trả lại *"
          value={reason}
          onChangeText={setReason}
          placeholder="Nhập nội dung cần chỉnh sửa..."
          multiline
          maxLength={1000}
          last
        />
        <Pressable
          disabled={!reason.trim() || busy}
          onPress={() => { onReject(reason.trim()); setRejectOpen(false); }}
          style={[styles.primaryButton, { marginTop: 10 }, (!reason.trim() || busy) && styles.buttonDisabled]}
        >
          <Text style={styles.primaryButtonText}>{busy ? 'Đang gửi...' : 'Gửi lý do trả lại'}</Text>
        </Pressable>
      </View>
    ) : null}
  </ScrollView>

  {hasAnyAction ? (
    <HrFab
      label={quote.kind === 'customer' ? 'Tùy chọn báo giá' : 'Tùy chọn dự toán'}
      icon={<Ellipsis size={24} strokeWidth={2.2} color={colors.white} />}
      onPress={() => setActionSheetOpen(true)}
    />
  ) : null}

  {cloning && <CloneForm scope={scope} quote={quote} onCreated={onCloned} onClose={() => setCloning(false)} />}
  {editor !== null && <DraftForm target={editor} quantities={quantities} quote={quote} scope={scope} busy={busy} onClose={() => setEditor(null)} onSave={saveProducts} />}
  {actionSheetOpen ? (
    <Pressable style={styles.inlineSheetBackdrop} onPress={() => setActionSheetOpen(false)}>
      <Pressable
        style={[styles.bottomSheetCard, { paddingBottom: Math.max(insets.bottom + 14, 24) }]}
        onPress={() => {}}
      >
        <View style={styles.bottomSheetHandle} />

        {canClone && <Pressable disabled={busy} style={styles.actionSheetRow} onPress={() => {
          setActionSheetOpen(false);
          if (editable && hasUnsavedChanges) return showHrConfirm({
            title: 'Nhân bản dự toán đã lưu?', message: 'Các thay đổi chưa lưu sẽ không có trong bản sao. Khi mở bản sao, các thay đổi này sẽ bị mất.',
            confirmLabel: 'Dùng bản đã lưu', onConfirm: () => setCloning(true),
          });
          setCloning(true);
        }}><Files size={18} color={colors.ink} /><Text style={styles.actionSheetRowText}>Nhân bản</Text></Pressable>}
        {canReturn && <Pressable disabled={busy} style={styles.actionSheetRow} onPress={() => {
          setActionSheetOpen(false);
          showHrConfirm({ title: 'Chuyển về nháp?', message: quote.quoteNumber + ' sẽ cần được duyệt lại.', confirmLabel: 'Chuyển về nháp', onConfirm: onReturn });
        }}><RefreshCw size={18} color={colors.ink} /><Text style={styles.actionSheetRowText}>Chuyển về nháp</Text></Pressable>}
        {quote.kind !== 'customer' && documentFile.canDownload ? (
          <Pressable
            accessibilityRole="button"
            disabled={documentFile.downloadDisabled}
            onPress={() => { setActionSheetOpen(false); void documentFile.download(); }}
            style={({ pressed }) => [styles.actionSheetRow, pressed && styles.actionSheetRowPressed, documentFile.downloadDisabled && styles.disabled]}
          >
            <Files size={18} strokeWidth={1.6} color={colors.ink} />
            <Text style={styles.actionSheetRowText}>Tải / chia sẻ</Text>
          </Pressable>
        ) : null}

        {quote.kind !== 'customer' && canUseAi && documentFile.status !== 'paused' ? (
          <Pressable
            accessibilityRole="button"
            disabled={documentFile.generateDisabled}
            onPress={() => { setActionSheetOpen(false); void documentFile.generate(); }}
            style={({ pressed }) => [styles.actionSheetRow, pressed && styles.actionSheetRowPressed, documentFile.generateDisabled && styles.disabled]}
          >
            {documentFile.busy || documentFile.generating ? <ActivityIndicator size="small" color={colors.ink} /> : <RefreshCw size={18} strokeWidth={1.6} color={colors.ink} />}
            <Text style={styles.actionSheetRowText}>{documentFile.generateLabel}</Text>
          </Pressable>
        ) : null}

        {editable ? (
          <Pressable
            disabled={busy}
            onPress={() => { setActionSheetOpen(false); saveEdits(false); }}
            style={({ pressed }) => [styles.actionSheetRow, pressed && styles.actionSheetRowPressed, busy && styles.disabled]}
          >
            <Check size={18} strokeWidth={1.6} color={colors.ink} />
            <Text style={styles.actionSheetRowText}>Lưu thay đổi</Text>
          </Pressable>
        ) : null}

        {editable && quote.kind !== 'customer' && canUseAi ? (
          <Pressable
            disabled={busy}
            onPress={() => { setActionSheetOpen(false); saveEdits(true); }}
            style={({ pressed }) => [styles.actionSheetRow, pressed && styles.actionSheetRowPressed, busy && styles.disabled]}
          >
            <RefreshCw size={18} strokeWidth={1.6} color={colors.ink} />
            <Text style={styles.actionSheetRowText}>Tính lại bằng AI</Text>
          </Pressable>
        ) : null}

        {canManage && quote.status === 'draft' ? (
          <Pressable
            disabled={busy}
            onPress={() => { setActionSheetOpen(false); onSubmit(); }}
            style={({ pressed }) => [styles.actionSheetRow, pressed && styles.actionSheetRowPressed, busy && styles.disabled]}
          >
            <Send size={18} strokeWidth={1.6} color={colors.primary} />
            <Text style={[styles.actionSheetRowText, { color: colors.primary }]}>Gửi duyệt</Text>
          </Pressable>
        ) : null}

        {canApproveThis ? (
          <Pressable
            disabled={busy || approvalBlockers || hasIncompleteSupplementalProduct}
            onPress={() => { setActionSheetOpen(false); approveCurrentQuote(); }}
            style={({ pressed }) => [styles.actionSheetRow, pressed && styles.actionSheetRowPressed, (busy || approvalBlockers || hasIncompleteSupplementalProduct) && styles.disabled]}
          >
            <BadgeCheck size={18} strokeWidth={1.6} color="#1F8A4C" />
            <Text style={[styles.actionSheetRowText, { color: '#1F8A4C' }]}>{quote.kind === 'customer' ? 'Duyệt báo giá' : 'Duyệt dự toán'}</Text>
          </Pressable>
        ) : null}

        {canApprove && quote.status === 'pending_review' ? (
          <Pressable
            disabled={busy}
            onPress={() => { setActionSheetOpen(false); setRejectOpen((value) => !value); }}
            style={({ pressed }) => [styles.actionSheetRow, pressed && styles.actionSheetRowPressed, busy && styles.disabled]}
          >
            <ArrowLeft size={18} strokeWidth={1.6} color={colors.ink} />
            <Text style={styles.actionSheetRowText}>Trả lại</Text>
          </Pressable>
        ) : null}

        {quote.kind === 'customer' && canManage && canUseAi ? (
          <Pressable
            disabled={busy}
            onPress={() => { setActionSheetOpen(false); onCreateEstimate(); }}
            style={({ pressed }) => [styles.actionSheetRow, pressed && styles.actionSheetRowPressed, busy && styles.disabled]}
          >
            <FileText size={18} strokeWidth={1.6} color={colors.ink} />
            <Text style={styles.actionSheetRowText}>Tạo dự toán</Text>
          </Pressable>
        ) : null}

        {quote.status === 'approved' && quote.kind !== 'customer' && canManageContract ? (
          <Pressable
            disabled={busy}
            onPress={() => { setActionSheetOpen(false); onCreateContract(); }}
            style={({ pressed }) => [styles.actionSheetRow, pressed && styles.actionSheetRowPressed, busy && styles.disabled]}
          >
            <BriefcaseBusiness size={18} strokeWidth={1.6} color={colors.primary} />
            <Text style={[styles.actionSheetRowText, { color: colors.primary }]}>Tạo / xem hợp đồng</Text>
          </Pressable>
        ) : null}

        {canManage && quote.status !== 'approved' ? (
          <Pressable
            disabled={busy}
            onPress={() => { setActionSheetOpen(false); onDelete(); }}
            style={({ pressed }) => [styles.actionSheetRow, pressed && styles.actionSheetRowPressed, busy && styles.disabled]}
          >
            <Trash2 size={18} strokeWidth={1.6} color="#DC2626" />
            <Text style={[styles.actionSheetRowText, { color: '#DC2626' }]}>{quote.kind === 'customer' ? 'Xóa báo giá' : 'Xóa dự toán'}</Text>
          </Pressable>
        ) : null}
      </Pressable>
    </Pressable>
  ) : null}
  </View>;
}

function EstimateFromCustomerQuoteSheet({ scope, quote, onClose, onCreated }: { scope: QuotationScope; quote: Quote; onClose: () => void; onCreated: () => void }) {
  const [templates, setTemplates] = useState<QuoteTemplate[]>([]);
  const [templateId, setTemplateId] = useState('');
  const [requirements, setRequirements] = useState(quote.sourceRequirements ?? '');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [idempotencyKey] = useState(makeIdempotencyKey);

  useEffect(() => {
    let active = true;
    void loadQuoteTemplates(scope, 'estimate').then((result) => {
      if (!active) return;
      setTemplates(result.templates);
      setTemplateId(result.templates.find((item) => item.id === result.defaultTemplateId)?.id ?? result.templates[0]?.id ?? '');
    }).catch((cause) => { if (active) setError(errorMessage(cause)); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [scope]);

  async function create() {
    if (!templateId || !requirements.trim()) { setError('Chọn mẫu dự toán và nhập yêu cầu cụ thể để AI tính dự toán.'); return; }
    setBusy(true); setError('');
    try {
      const estimate = await createEstimateFromCustomerQuote(scope, { sourceQuoteId: quote._id, templateId, sourceRequirements: requirements.trim(), idempotencyKey });
      let exportWarning = '';
      try { await queueDraftEstimateExport(scope, estimate._id); } catch (cause) { exportWarning = errorMessage(cause); }
      if (exportWarning) showAppAlert({ title: 'Đã tạo dự toán', message: `Dự toán đã được lưu. ${exportWarning}`, tone: 'info' });
      else showAppAlert({ title: 'Đã tạo dự toán', message: `${estimate.quoteNumber} đã được tạo từ ${quote.quoteNumber}.`, tone: 'success' });
      onCreated();
    } catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(false); }
  }

  return <ScrollView contentContainerStyle={[styles.createContent, { paddingHorizontal: 16 }]} keyboardShouldPersistTaps="handled">
      <Text style={styles.sheetSubtitle}>{quote.quoteNumber} · {quote.customerName}</Text>
      <Card style={styles.sourceQuoteCard}><FileText size={16} color={colors.primary} /><View style={styles.rowCopy}><Text style={styles.rowTitle}>{quote.quoteNumber}</Text><Text style={styles.mutedText}>{quote.lines.length + (quote.missingProducts?.length ?? 0)} hạng mục · {formatMoney(quote.total, quote.currency)}</Text></View></Card>
      <Text style={styles.fieldLabel}>Yêu cầu cụ thể để tính dự toán *</Text><TextInput value={requirements} onChangeText={setRequirements} style={[styles.input, styles.multilineInput]} placeholder="Nêu số lượng, quy cách, vật liệu, lắp đặt hoặc thời hạn cần đáp ứng..." placeholderTextColor={colors.muted} multiline maxLength={10000} />
      <Text style={styles.helperText}>AI sẽ điều chỉnh hạng mục và đơn giá theo yêu cầu; nội dung vẫn cần được kiểm tra trước khi gửi khách.</Text>
      <Text style={styles.fieldLabel}>Mẫu dự toán</Text>{loading ? <ActivityIndicator color={colors.primary} style={styles.loading} /> : templates.length ? templates.map((item) => <Pressable key={item.id} onPress={() => setTemplateId(item.id)} style={[styles.choiceRow, templateId === item.id && styles.choiceSelected]}><Text numberOfLines={1} style={styles.rowTitle}>{item.name || item.originalFilename} · {item.extension?.toUpperCase()}</Text>{templateId === item.id && <Check size={14} color={colors.primary} />}</Pressable>) : <Text style={styles.emptyCopy}>Chưa có mẫu dự toán trong ERP.</Text>}
      {!!error && <View style={styles.formError}><CircleAlert size={15} color="#B54745" /><PopupError error={error} /></View>}
      <View style={styles.footerActions}><Pressable onPress={onClose} disabled={busy} style={styles.cancelButton}><Text style={styles.cancelText}>Hủy</Text></Pressable><Pressable onPress={() => { void create(); }} disabled={busy || loading || !templateId || !requirements.trim()} style={[styles.primaryButton, (busy || loading || !templateId || !requirements.trim()) && styles.buttonDisabled]}>{busy ? <ActivityIndicator size="small" color={colors.white} /> : <Check size={15} color={colors.white} />}<Text style={styles.primaryButtonText}>{busy ? 'Đang tạo...' : 'Tạo dự toán'}</Text></Pressable></View>
    </ScrollView>;
}

function InfoLine({ label, value }: { label: string; value: string }) {
  return <View style={styles.infoLine}><Text style={styles.infoLabel}>{label}</Text><Text numberOfLines={2} style={styles.infoValue}>{value}</Text></View>;
}

function ActionButton({ icon: Icon, label, onPress, busy, primary, destructive }: { icon: typeof Send; label: string; onPress: () => void; busy: boolean; primary?: boolean; destructive?: boolean }) {
  return <Pressable disabled={busy} onPress={onPress} style={[styles.actionButton, primary && styles.actionPrimary, destructive && styles.actionDestructive, busy && styles.buttonDisabled]}><Icon size={15} color={primary ? colors.white : destructive ? '#B54745' : colors.ink} /><Text style={[styles.actionText, primary && styles.actionTextPrimary, destructive && styles.actionTextDestructive]}>{label}</Text></Pressable>;
}

function NewQuoteSheet({ visible, kind, scope, canUseAi, canSelectErpCustomers, onClose, onCreated }: { visible: boolean; canUseAi: boolean; kind: QuoteKind; scope: QuotationScope; canSelectErpCustomers: boolean; onClose: () => void; onCreated: () => void }) {
  const [templates, setTemplates] = useState<QuoteTemplate[]>([]);
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [templateId, setTemplateId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [requirements, setRequirements] = useState('');
  const [requestFile, setRequestFile] = useState<DocumentPicker.DocumentPickerAsset | null>(null);
  const [uploadedRequestFile, setUploadedRequestFile] = useState<{ uri: string; id: string } | null>(null);
  const [templateLoading, setTemplateLoading] = useState(true);
  const [catalogLoading, setCatalogLoading] = useState(kind === 'customer');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [selectedCatalogIds, setSelectedCatalogIds] = useState<string[]>([]);
  const [manualEstimate, setManualEstimate] = useState(true);
  const [rows, setRows] = useState<ProductRow[]>([]);
  const [extras, setExtras] = useState<ProductRow[]>([]);
  const [suggestedQuantities, setSuggestedQuantities] = useState<Record<string, number>>({});
  const [customerMode, setCustomerMode] = useState<'manual' | 'ai'>('manual');
  const [aiSuggested, setAiSuggested] = useState(false);
  const [aiSuggestedIds, setAiSuggestedIds] = useState<string[]>([]);
  const [manualPickerOpen, setManualPickerOpen] = useState(false);
  const [missingProducts, setMissingProducts] = useState<string[]>([]);
  const [suggestionNotes, setSuggestionNotes] = useState<string[]>([]);
  const [suggestionQuestions, setSuggestionQuestions] = useState<string[]>([]);
  const [requestId, setRequestId] = useState('');
  const [requestKey, setRequestKey] = useState(makeIdempotencyKey);
  const [quoteKey, setQuoteKey] = useState(makeIdempotencyKey);
  const [analysis, setAnalysis] = useState<QuoteAnalysis | null>(null);
  const [candidates, setCandidates] = useState<CatalogItem[]>([]);
  const [selectedAnalysisItems, setSelectedAnalysisItems] = useState<AnalysisItem[]>([]);

  useEffect(() => {
    if (!visible) {
      setError('');
      setSearch('');
      setSelectedCatalogIds([]);
      setManualEstimate(true);
      setRows([]);
      setExtras([]);
      setSuggestedQuantities({});
      setRequestKey(makeIdempotencyKey());
      setQuoteKey(makeIdempotencyKey());
      setCustomerMode('manual');
      setAiSuggested(false);
      setAiSuggestedIds([]);
      setManualPickerOpen(false);
      setMissingProducts([]);
      setSuggestionNotes([]);
      setSuggestionQuestions([]);
      setCustomerName('');
      setCustomerEmail('');
      setCustomerPhone('');
      setRequirements('');
      setRequestFile(null);
      setUploadedRequestFile(null);
      setAnalysis(null);
      setRequestId('');
      setCandidates([]);
      setSelectedAnalysisItems([]);
      return;
    }
    let active = true;
    setTemplateLoading(true);
    setCatalog([]);
    setTemplates([]);
    setTemplateId('');
    setCatalogLoading(true);
    void loadQuoteTemplates(scope, kind === 'estimate' ? 'estimate' : 'quote')
      .then((result) => {
        if (!active) return;
        setTemplates(result.templates);
        setTemplateId(result.templates.find((item) => item.id === result.defaultTemplateId)?.id ?? result.templates[0]?.id ?? '');
      })
      .catch((cause) => { if (active) setError(errorMessage(cause)); })
      .finally(() => { if (active) setTemplateLoading(false); });
    void loadCatalog(scope)
      .then((items) => { if (active) setCatalog(items); })
      .catch((cause) => { if (active) setError(errorMessage(cause)); })
      .finally(() => { if (active) setCatalogLoading(false); });
    return () => { active = false; };
  }, [kind, scope, visible]);

  const visibleCatalog = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('vi');
    return catalog.filter((item) => !query || `${item.sku} ${item.name} ${item.description ?? ''}`.toLocaleLowerCase('vi').includes(query)).slice(0, 100);
  }, [catalog, search]);

  const selectedCatalogItems = useMemo(
    () => catalog.filter((item) => selectedCatalogIds.includes(item._id)),
    [catalog, selectedCatalogIds],
  );

  function invalidateAnalysis() {
    setAnalysis(null);
    setExtras([]);
    setRequestId('');
    setCandidates([]);
    setSelectedAnalysisItems([]);
    setRequestKey(makeIdempotencyKey());
    setQuoteKey(makeIdempotencyKey());
  }

  async function analyze() {
    if (!templateId || (!requirements.trim() && !requestFile)) {
      setError('Chọn mẫu dự toán và nhập yêu cầu hoặc tải file yêu cầu.');
      return;
    }
    if (requestFile && requestFile.size !== undefined && requestFile.size > 10 * 1024 * 1024) {
      setError('File yêu cầu không được vượt quá 10 MB.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      let requestFileId = uploadedRequestFile && requestFile && uploadedRequestFile.uri === requestFile.uri ? uploadedRequestFile.id : undefined;
      if (requestFile && !requestFileId) {
        const file = await fetch(requestFile.uri).then((response) => {
          if (!response.ok) throw new Error('Không đọc được file yêu cầu.');
          return response.blob();
        });
        const uploaded = await uploadQuoteRequestFile(scope, { file, filename: requestFile.name });
        requestFileId = uploaded.file.id;
        setUploadedRequestFile({ uri: requestFile.uri, id: requestFileId });
      }
      const created = await createQuoteRequest(scope, {
        templateId,
        requestText: requirements.trim(),
        ...(requestFileId ? { requestFileId } : {}),
        customerName: customerName.trim(),
        customerEmail: customerEmail.trim(),
        customerPhone: customerPhone.trim(),
        idempotencyKey: requestKey,
      });
      setRequestId(created.request._id);
      const result = await analyzeQuoteRequest(scope, created.request._id);
      setAnalysis(result.analysis);
      setCandidates(result.candidates ?? []);
      setSelectedAnalysisItems(result.analysis.items ?? []);
      if (!customerName.trim() && result.analysis.customerName) setCustomerName(result.analysis.customerName);
      if (!customerEmail.trim() && result.analysis.customerEmail) setCustomerEmail(result.analysis.customerEmail);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  function toggleAnalysisItem(item: CatalogItem) {
    setSelectedAnalysisItems((current) => {
      const existing = current.find((line) => line.catalogItemId === item._id);
      if (existing) return current.filter((line) => line.catalogItemId !== item._id);
      const matched = analysis?.items.find((line) => line.catalogItemId === item._id);
      return [...current, matched ?? { catalogItemId: item._id, quantity: 1, unit: item.unit, attributes: {}, evidence: 'Chọn từ danh mục' }];
    });
  }

  function changeQuantity(id: string, value: string) {
    const quantity = Number(value);
    setSelectedAnalysisItems((current) => current.map((item) => item.catalogItemId === id ? { ...item, quantity: Number.isFinite(quantity) && quantity > 0 ? quantity : 1 } : item));
  }

  async function saveEstimate() {
    if (!manualEstimate && (!requestId || !analysis)) return;
    const added = manualEstimate ? rows : extras;
    if ((manualEstimate && !rows.length) || added.some(row => !(Number(row.quantity) > 0 && Number(row.quantity) <= 1e6))) {
      setError('Chọn sản phẩm và nhập số lượng lớn hơn 0, tối đa 1.000.000.');
      return;
    }
    if (!customerName.trim()) {
      setError('Nhập tên khách hàng trước khi tạo dự toán.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const additions = added.map(({ item, quantity, note }) => ({
        catalogItemId: item._id, quantity: Number(quantity), unit: item.unit,
        catalogUpdatedAt: item.updatedAt || item.createdAt || '', note: note.trim(), attributes: {},
      }));
      const quote = manualEstimate ? await createDirectEstimate(scope, {
        templateId,
        customerName: customerName.trim(),
        customerEmail: customerEmail.trim(),
        customerPhone: customerPhone.trim(),
        idempotencyKey: quoteKey,
        items: additions,
      }) : await createEstimate(scope, {
        requestId,
        customerName: customerName.trim(),
        customerEmail: customerEmail.trim(),
        customerPhone: customerPhone.trim(),
        idempotencyKey: quoteKey,
        items: selectedAnalysisItems.map((line) => {
          const item = candidates.find((candidate) => candidate._id === line.catalogItemId);
          return {
            catalogItemId: line.catalogItemId,
            quantity: line.quantity,
            unit: line.unit,
            attributes: line.attributes,
            catalogUpdatedAt: item?.updatedAt || item?.createdAt || '',
          };
        }).concat(additions),
      });
      let exportWarning = '';
      try {
        await queueDraftEstimateExport(scope, quote._id);
      } catch (cause) {
        exportWarning = errorMessage(cause);
      }
      onCreated();
      if (exportWarning) showAppAlert({ title: 'Đã lưu dự toán', message: `Dự toán đã được lưu. ${exportWarning}`, tone: 'info' });
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function saveCustomerQuote() {
    if (!customerName.trim() || !templateId) {
      setError('Nhập tên khách hàng và chọn mẫu báo giá.');
      return;
    }
    const selected = selectedCatalogIds.map(id => catalog.find(item => item._id === id)).filter((item): item is CatalogItem => !!item);
    if (!selected.length && !missingProducts.length) {
      setError('Chọn sản phẩm hoặc dùng AI để đề xuất hạng mục.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await createCustomerQuote(scope, {
        templateId,
        idempotencyKey: quoteKey,
        customerName: customerName.trim(),
        customerEmail: customerEmail.trim(),
        customerPhone: customerPhone.trim(),
        sourceRequirements: requirements.trim(),
        missingProducts,
        items: selected.map((item) => ({
          catalogItemId: item._id,
          quantity: suggestedQuantities[item._id] || 1,
          unit: item.unit,
          catalogUpdatedAt: item.updatedAt || item.createdAt || '',
        })),
      });
      onCreated();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function suggestCustomerItems() {
    if (!requirements.trim()) { setError('Mô tả yêu cầu của khách trước khi dùng AI.'); return; }
    setBusy(true); setError('');
    try {
      const result = await suggestCustomerQuote(scope, requirements.trim());
      const matchedIds = result.items
        .map((item) => item.catalogItemId)
        .filter((id) => catalog.some((item) => item._id === id));
      setSelectedCatalogIds(matchedIds);
      setSuggestedQuantities(Object.fromEntries(result.items.map(item => [item.catalogItemId, item.quantity || 1])));
      setAiSuggestedIds(matchedIds);
      setAiSuggested(true);
      setManualPickerOpen(false);
      setSearch('');
      setMissingProducts(result.missingProducts ?? []);
      setSuggestionNotes(result.notes ?? []);
      setSuggestionQuestions(result.questions ?? []);
    } catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(false); }
  }

  async function chooseRequestFile() {
    try {
      const result = await withAppLockSuspended(() => DocumentPicker.getDocumentAsync({
        type: ['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'text/plain', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-excel', 'text/csv'],
        multiple: false,
        copyToCacheDirectory: true,
      }));
      if (result.canceled) return;
      const asset = result.assets[0];
      const extension = asset.name.split('.').pop()?.toLowerCase();
      if (asset.size === 0 || (asset.size !== undefined && asset.size > 10 * 1024 * 1024)) {
        setError('File yêu cầu phải có nội dung và không vượt quá 10 MB.');
        return;
      }
      if (!['pdf', 'docx', 'txt', 'xlsx', 'xls', 'csv'].includes(extension ?? '')) {
        setError('Chỉ nhận PDF, Word, TXT, Excel hoặc CSV.');
        return;
      }
      setRequestFile(asset);
      setUploadedRequestFile(null);
      setError('');
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }

  function toggleCatalogItem(item: CatalogItem) {
    const selected = selectedCatalogIds.includes(item._id);
    if (selected) {
      setSuggestedQuantities(current => {
        const next = { ...current };
        delete next[item._id];
        return next;
      });
      setAiSuggestedIds(ids => ids.filter(id => id !== item._id));
    }
    setSelectedCatalogIds((ids) => selected ? ids.filter((id) => id !== item._id) : [...ids, item._id]);
  }

  const visibleCandidates = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('vi');
    return candidates.filter(item => !extras.some(row => row.item._id === item._id)).filter((item) => !query || `${item.sku} ${item.name} ${item.description ?? ''}`.toLocaleLowerCase('vi').includes(query)).slice(0, 100);
  }, [candidates, extras, search]);

  const canSaveFromHeader =
    !templateLoading &&
    templates.length > 0 &&
    (kind === 'estimate' && !manualEstimate ? Boolean(analysis) : !catalogLoading);

  return (
    <FullScreenFormModal
      visible={visible}
      title={kind === 'estimate' ? 'Tạo dự toán' : 'Tạo báo giá khách'}
      cancelLabel="Hủy"
      onSave={canSaveFromHeader ? () => { void (kind === 'estimate' ? saveEstimate() : saveCustomerQuote()); } : undefined}
      saveLabel={kind === 'estimate' ? 'Tạo dự toán' : 'Tạo báo giá'}
      saving={busy}
      onClose={() => { if (!busy) onClose(); }}
      scrollable={false}
    >
      <View style={{ flex: 1 }}>
        <ScrollView style={styles.createScroll} contentContainerStyle={[styles.createContent, { paddingHorizontal: 16 }]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {!!error && <View style={styles.formError}><CircleAlert size={15} color="#B54745" /><PopupError error={error} /></View>}

          {templateLoading ? <ActivityIndicator color={colors.primary} style={styles.loading} /> : <>
            <HrFormSectionTitle title="Mẫu tài liệu" />
            {templates.length ? (
              <HrFormSelectRow
                label="Mẫu tài liệu *"
                sheetTitle="Chọn mẫu tài liệu"
                value={templateId}
                options={templates.map((template) => ({
                  value: template.id,
                  label: template.name || template.originalFilename,
                }))}
                onSelect={(value) => {
                  setTemplateId(value);
                  invalidateAnalysis();
                }}
                last
              />
            ) : (
              <Text style={styles.emptyCopy}>ERP chưa có mẫu phù hợp cho loại chứng từ này.</Text>
            )}

            <HrFormSectionTitle title="Khách hàng" style={{ marginTop: 18 }} />
            <ErpCustomerPicker enabled={canSelectErpCustomers} disabled={busy} scope={scope} onSelect={(customer) => { setCustomerName(customer.name); setCustomerEmail(customer.email ?? ''); setCustomerPhone(customer.phone ?? ''); }} />
            <HrFormInputRow
              label="Tên khách hàng *"
              value={customerName}
              onChangeText={setCustomerName}
              placeholder="Nhập tên khách hàng"
              autoCapitalize="words"
            />
            <HrFormInputRow
              label="Email"
              value={customerEmail}
              onChangeText={setCustomerEmail}
              placeholder="name@company.vn"
              keyboardType="email-address"
              autoCapitalize="none"
            />
            <HrFormInputRow
              label="Điện thoại"
              value={customerPhone}
              onChangeText={setCustomerPhone}
              placeholder="Nhập số điện thoại"
              keyboardType="phone-pad"
              last={kind === 'customer' && customerMode === 'ai'}
            />

            {kind === 'estimate' ? <>
              {canUseAi && <View style={styles.customerModeTabs}>
                {[true, false].map(manual => <Pressable key={String(manual)} disabled={busy}
                  onPress={() => setManualEstimate(manual)} style={[styles.customerModeTab, manualEstimate === manual && styles.customerModeTabActive]}>
                  <Text style={[styles.customerModeText, manualEstimate === manual && styles.customerModeTextActive]}>{manual ? 'Chọn sản phẩm' : 'AI phân tích'}</Text>
                </Pressable>)}
              </View>}
              {manualEstimate ? catalogLoading ? <ActivityIndicator /> : <ProductPicker catalog={catalog} rows={rows} setRows={setRows} /> : <>
              <HrFormSectionTitle title="Yêu cầu khách hàng" style={{ marginTop: 18 }} />
              <HrFormInputRow
                label="Mô tả yêu cầu"
                value={requirements}
                onChangeText={(value) => { setRequirements(value); invalidateAnalysis(); }}
                placeholder="Mô tả nhu cầu, sản phẩm, số lượng và điều kiện..."
                multiline
                maxLength={10000}
                last
              />
              <View style={styles.requestFileRow}>
                <Pressable disabled={busy || Boolean(requestId)} onPress={() => { void chooseRequestFile(); }} style={[[styles.secondaryButton, (busy || Boolean(requestId)) && styles.disabled], fileUploadStyles.button]}><Paperclip size={14} color={FILE_UPLOAD_COLOR} /><Text style={[styles.secondaryText, fileUploadStyles.text]}>{requestFile ? 'Thay file yêu cầu' : 'Đính kèm file yêu cầu'}</Text></Pressable>
                <Text numberOfLines={1} style={styles.requestFileName}>{requestFile?.name ?? 'PDF, DOCX, TXT, XLSX, XLS, CSV · tối đa 10 MB'}</Text>
                {!!requestFile && !requestId && <Pressable accessibilityLabel="Bỏ file yêu cầu" onPress={() => { setRequestFile(null); setUploadedRequestFile(null); }}><X size={16} color={colors.muted} /></Pressable>}
              </View>
              {!analysis ? <Pressable disabled={busy || templateLoading || !templates.length || (!requirements.trim() && !requestFile)} onPress={() => { void analyze(); }} style={[styles.primaryButton, { marginTop: 14 }, (busy || !templates.length || (!requirements.trim() && !requestFile)) && styles.buttonDisabled]}>{busy ? <ActivityIndicator size="small" color={colors.white} /> : <Search size={16} color={colors.white} />}<Text style={styles.primaryButtonText}>{busy ? 'Đang phân tích...' : 'Phân tích yêu cầu'}</Text></Pressable> : <>
                <View style={styles.analysisHeading}><View><Text style={styles.sectionTitle}>Sản phẩm ghép được</Text><Text style={styles.helperText}>Chọn dòng hàng và kiểm tra số lượng trước khi lưu.</Text></View><Pressable onPress={invalidateAnalysis} style={styles.reanalyzeButton}><RefreshCw size={14} color={colors.primary} /><Text style={styles.reanalyzeText}>Phân tích lại</Text></Pressable></View>
                {!!analysis.missingFields?.length && <View style={styles.analysisNotice}><CircleAlert size={15} color="#9A6500" /><Text style={styles.analysisNoticeText}>{analysis.missingFields.join(' · ')}</Text></View>}
                <View style={styles.searchBox}><Search size={15} color={colors.muted} /><TextInput value={search} onChangeText={setSearch} style={styles.searchInput} placeholder="Tìm trong danh mục gợi ý..." placeholderTextColor={colors.muted} /></View>
                {visibleCandidates.map((item) => {
                  const chosen = selectedAnalysisItems.find((line) => line.catalogItemId === item._id);
                  return <Pressable key={item._id} onPress={() => toggleAnalysisItem(item)} style={styles.catalogRow}><View style={[styles.checkbox, chosen && styles.checkboxActive]}>{chosen && <Check size={13} color={colors.white} />}</View><View style={styles.catalogCopy}><Text style={styles.catalogName}>{item.name}</Text><Text style={styles.catalogMeta}>{item.sku} · {item.unit} · {formatMoney(item.price, item.currency)}</Text></View>{chosen ? <TextInput value={String(chosen.quantity)} onChangeText={(value) => changeQuantity(item._id, value)} keyboardType="decimal-pad" onPressIn={(event) => event.stopPropagation()} style={styles.quantityInput} /> : <ChevronRight size={15} color={colors.muted} />}</Pressable>;
                })}
                <HrFormSectionTitle title="Bổ sung từ bảng giá" />
                <ProductPicker catalog={catalog} rows={extras} setRows={setExtras}
                  exclude={selectedAnalysisItems.map(line => line.catalogItemId)}
                  currency={candidates.find(item => selectedAnalysisItems.some(line => line.catalogItemId === item._id))?.currency} />
                {!visibleCandidates.length && <Text style={styles.emptyCopy}>Không có sản phẩm khớp. Bạn vẫn có thể lưu yêu cầu để bổ sung sau.</Text>}
              </>}
              </>}
            </> : <>
              {customerMode === 'manual' && (
                <HrFormInputRow
                  label="Nội dung báo giá (không bắt buộc)"
                  value={requirements}
                  onChangeText={setRequirements}
                  placeholder="Mô tả phạm vi hoặc lưu ý cho khách hàng..."
                  multiline
                  maxLength={10000}
                  last
                />
              )}

              <HrFormSectionTitle title="Sản phẩm báo giá" style={{ marginTop: 18 }} />
              <View style={styles.customerModeTabs}>
                <Pressable onPress={() => setCustomerMode('manual')} style={[styles.customerModeTab, customerMode === 'manual' && styles.customerModeTabActive]}><Package size={14} color={customerMode === 'manual' ? colors.primary : colors.muted} /><Text style={[styles.customerModeText, customerMode === 'manual' && styles.customerModeTextActive]}>Chọn sản phẩm</Text></Pressable>
                <Pressable onPress={() => setCustomerMode('ai')} style={[styles.customerModeTab, customerMode === 'ai' && styles.customerModeTabActive]}><Sparkles size={14} color={customerMode === 'ai' ? colors.primary : colors.muted} /><Text style={[styles.customerModeText, customerMode === 'ai' && styles.customerModeTextActive]}>AI gợi ý</Text></Pressable>
              </View>
              {customerMode === 'ai' ? <>
                <View style={styles.aiSuggestionCard}>
                  <HrFormInputRow
                    label="Yêu cầu báo giá và ngân sách (nếu có)"
                    value={requirements}
                    onChangeText={setRequirements}
                    placeholder="Ví dụ: Lắp camera cho nhà 3 tầng, ngân sách tối đa 20 triệu đồng."
                    multiline
                    maxLength={3000}
                    last
                  />
                  <Pressable disabled={busy || !requirements.trim()} onPress={() => { void suggestCustomerItems(); }} style={[styles.secondaryButton, (busy || !requirements.trim()) && styles.disabled]}>{busy ? <ActivityIndicator size="small" color={colors.primary} /> : <Sparkles size={14} color={colors.primary} />}<Text style={styles.secondaryText}>{busy ? 'AI đang gợi ý...' : 'Gợi ý hạng mục'}</Text></Pressable>
                  {!!suggestionNotes.length && <Text style={styles.helperText}>{suggestionNotes.join(' · ')}</Text>}
                  {!!suggestionQuestions.length && <View style={styles.analysisNotice}><CircleAlert size={14} color="#9A6500" /><Text style={styles.analysisNoticeText}>AI cần thêm thông tin: {suggestionQuestions.join(' · ')}</Text></View>}
                  {!!missingProducts.length && <View style={styles.missingProductNotice}><Text style={styles.rowTitle}>Chưa có trong bảng giá</Text>{missingProducts.map((name) => <Text key={name} style={styles.mutedText}>• {name}</Text>)}</View>}
                </View>

                <View style={styles.sectionHeadingRow}>
                  <View style={styles.sectionHeadingLeft}>
                    <Package size={16} color={colors.primary} />
                    <Text style={styles.sectionTitle}>{aiSuggested ? 'Sản phẩm AI gợi ý' : 'Hạng mục đã chọn'}</Text>
                    <Text style={styles.countPill}>{selectedCatalogIds.length + missingProducts.length}</Text>
                  </View>
                  <Pressable onPress={() => { setSearch(''); setManualPickerOpen(true); }} style={styles.addProductButton}>
                    <Plus size={14} color={colors.primary} />
                    <Text style={styles.addProductButtonText}>Thêm sản phẩm</Text>
                  </Pressable>
                </View>

                {catalogLoading ? <ActivityIndicator color={colors.primary} style={styles.loading} /> : selectedCatalogItems.length ? selectedCatalogItems.map((item) => {
                  const isFromAi = aiSuggestedIds.includes(item._id);
                  return (
                    <View key={item._id} style={styles.catalogRow}>
                      <View style={[styles.checkbox, styles.checkboxActive]}><Check size={13} color={colors.white} /></View>
                      <View style={styles.catalogCopy}>
                        <View style={styles.catalogNameRow}>
                          <Text numberOfLines={2} style={styles.catalogName}>{item.name}</Text>
                          {isFromAi && <View style={styles.aiTag}><Sparkles size={10} color={colors.primary} /><Text style={styles.aiTagText}>AI</Text></View>}
                        </View>
                        <Text style={styles.catalogMeta}>{item.sku} · {suggestedQuantities[item._id] || 1} {item.unit} · {formatMoney(item.price, item.currency)}</Text>
                      </View>
                      <Pressable onPress={() => toggleCatalogItem(item)} style={styles.removeProductButton} accessibilityLabel={`Bỏ ${item.name}`}>
                        <X size={15} color="#B54745" />
                      </Pressable>
                    </View>
                  );
                }) : (
                  <View style={styles.emptySuggestionBox}>
                    <Text style={styles.emptyCopy}>
                      {aiSuggested
                        ? 'AI chưa tìm thấy sản phẩm khớp trong bảng giá. Bấm “Thêm sản phẩm” để chọn thủ công.'
                        : 'Bấm “Gợi ý hạng mục” để AI đề xuất sản phẩm, hoặc bấm “Thêm sản phẩm” để chọn thủ công.'}
                    </Text>
                  </View>
                )}
              </> : <>
                <View style={styles.sectionHeading}><Package size={16} color={colors.primary} /><Text style={styles.sectionTitle}>Hạng mục đã chọn</Text><Text style={styles.countPill}>{selectedCatalogIds.length + missingProducts.length}</Text></View>
                <View style={styles.searchBox}><Search size={15} color={colors.muted} /><TextInput value={search} onChangeText={setSearch} style={styles.searchInput} placeholder="Tìm tên hoặc mã sản phẩm..." placeholderTextColor={colors.muted} /></View>
                {catalogLoading ? <ActivityIndicator color={colors.primary} style={styles.loading} /> : visibleCatalog.map((item) => {
                  const chosen = selectedCatalogIds.includes(item._id);
                  return <Pressable key={item._id} onPress={() => toggleCatalogItem(item)} style={styles.catalogRow}><View style={[styles.checkbox, chosen && styles.checkboxActive]}>{chosen && <Check size={13} color={colors.white} />}</View><View style={styles.catalogCopy}><Text style={styles.catalogName}>{item.name}</Text><Text style={styles.catalogMeta}>{item.sku} · {item.unit} · {formatMoney(item.price, item.currency)}</Text></View>{chosen && <Check size={14} color={colors.primary} />}</Pressable>;
                })}
              </>}
            </>}
          </>}
        </ScrollView>
        {manualPickerOpen && (
          <View style={styles.pickerOverlay}>
            <Pressable style={StyleSheet.absoluteFill} onPress={() => setManualPickerOpen(false)} />
            <View style={styles.pickerCard}>
              <View style={styles.sheetHeader}>
                <View>
                  <Text style={styles.sheetTitle}>Thêm sản phẩm</Text>
                  <Text style={styles.sheetSubtitle}>Đã chọn {selectedCatalogIds.length} sản phẩm</Text>
                </View>
                <Pressable onPress={() => setManualPickerOpen(false)} style={styles.closeButton} accessibilityLabel="Đóng chọn sản phẩm">
                  <X size={18} color={colors.muted} />
                </Pressable>
              </View>
              <View style={[styles.searchBox, styles.pickerSearch]}>
                <Search size={15} color={colors.muted} />
                <TextInput value={search} onChangeText={setSearch} style={styles.searchInput} placeholder="Tìm tên hoặc mã sản phẩm..." placeholderTextColor={colors.muted} />
              </View>
              <ScrollView style={styles.pickerList} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                {catalogLoading ? <ActivityIndicator color={colors.primary} style={styles.loading} /> : visibleCatalog.length ? visibleCatalog.map((item) => {
                  const chosen = selectedCatalogIds.includes(item._id);
                  return (
                    <Pressable key={item._id} onPress={() => toggleCatalogItem(item)} style={styles.catalogRow}>
                      <View style={[styles.checkbox, chosen && styles.checkboxActive]}>{chosen && <Check size={13} color={colors.white} />}</View>
                      <View style={styles.catalogCopy}>
                        <Text style={styles.catalogName}>{item.name}</Text>
                        <Text style={styles.catalogMeta}>{item.sku} · {item.unit} · {formatMoney(item.price, item.currency)}</Text>
                      </View>
                      {chosen && <Check size={14} color={colors.primary} />}
                    </Pressable>
                  );
                }) : <Text style={styles.emptyCopy}>Không tìm thấy sản phẩm phù hợp.</Text>}
              </ScrollView>
              <Pressable onPress={() => setManualPickerOpen(false)} style={styles.pickerDoneButton}>
                <Check size={15} color={colors.white} />
                <Text style={styles.primaryButtonText}>Xong ({selectedCatalogIds.length})</Text>
              </Pressable>
            </View>
          </View>
        )}
      </View>
    </FullScreenFormModal>
  );
}

function ErpCustomerPicker({ enabled, disabled, scope, onSelect }: { enabled: boolean; disabled: boolean; scope: QuotationScope; onSelect: (customer: { _id: string; customerCode: string; name: string; phone: string; email?: string }) => void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [customers, setCustomers] = useState<Array<{ _id: string; customerCode: string; name: string; phone: string; email?: string }>>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open || !enabled) return;
    let active = true;
    const timer = setTimeout(() => {
      setLoading(true);
      void searchErpQuotationCustomers(scope, query).then((items) => {
        if (active) { setCustomers(items); setError(''); }
      }).catch((cause) => {
        if (active) { setCustomers([]); setError(errorMessage(cause)); }
      }).finally(() => { if (active) setLoading(false); });
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [enabled, open, query, scope]);

  if (!enabled) return null;
  return <View style={styles.customerPicker}>
    <Pressable disabled={disabled} onPress={() => setOpen((value) => !value)} style={styles.customerPickerToggle}>
      <UserRound size={14} color={colors.primary} />
      <Text style={styles.customerPickerToggleText}>{open ? 'Ẩn danh sách khách ERP' : 'Chọn khách hàng từ ERP'}</Text>
      <ChevronRight size={14} color={colors.muted} style={open ? styles.customerPickerChevronOpen : undefined} />
    </Pressable>
    {open && <View style={styles.customerPickerMenu}>
      <View style={styles.searchBox}><Search size={14} color={colors.muted} /><TextInput value={query} onChangeText={setQuery} style={styles.searchInput} placeholder="Tìm theo tên, mã hoặc điện thoại" placeholderTextColor={colors.muted} editable={!disabled} /></View>
      {loading ? <ActivityIndicator color={colors.primary} style={styles.loading} /> : customers.slice(0, 20).map((customer) => <Pressable key={customer._id} disabled={disabled} onPress={() => { onSelect(customer); setOpen(false); }} style={styles.customerResult}>
        <View style={styles.customerResultCopy}><Text numberOfLines={1} style={styles.rowTitle}>{customer.name}</Text><Text numberOfLines={1} style={styles.mutedText}>{[customer.customerCode, customer.phone, customer.email].filter(Boolean).join(' · ')}</Text></View>
        <ChevronRight size={14} color={colors.muted} />
      </Pressable>)}
      {!!error && <PopupError error={error} />}
      {!loading && !error && !customers.length && <Text style={styles.emptyCopy}>Không tìm thấy khách hàng phù hợp.</Text>}
    </View>}
  </View>;
}

const styles = StyleSheet.create({
  moduleContainer: { flex: 1, backgroundColor: colors.white },
  topZoneBackdrop: { position: 'absolute', top: 0, left: 0, right: 0, height: 96, overflow: 'hidden' },
  switcherBarWrap: { paddingHorizontal: 14, paddingTop: 10, paddingBottom: 10 },
  headerBranchBtn: { paddingHorizontal: 4, paddingVertical: 4, maxWidth: 185 },
  branchBtnContent: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  branchBtnText: { color: colors.ink, fontSize: 13, fontWeight: '600', flexShrink: 1 },
  branchBackdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.35)', justifyContent: 'flex-end' },
  branchSheet: { backgroundColor: colors.white, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 18, paddingTop: 10, maxHeight: '78%' },
  branchHandle: { width: 38, height: 4, borderRadius: 99, backgroundColor: '#D6DFEC', alignSelf: 'center', marginBottom: 12 },
  branchSheetTitle: { color: '#111827', fontSize: 16, fontWeight: '600', marginBottom: 10 },
  branchList: { flexGrow: 0, maxHeight: 320 },
  branchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 13, borderRadius: 12, marginBottom: 4 },
  branchRowActive: { backgroundColor: '#F0F6FF' },
  branchRowTitle: { flex: 1, color: colors.ink, fontSize: 14.5, fontWeight: '400' },
  branchRowTitleActive: { color: colors.primary, fontWeight: '500' },
  moduleContent: { flex: 1, backgroundColor: colors.white },
  container: { flex: 1, backgroundColor: colors.white },
  content: { paddingHorizontal: 14, paddingTop: 8, paddingBottom: 28 },
  permissionState: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 },
  permissionTitle: { color: '#0F172A', fontSize: 16, fontWeight: '600', marginTop: 12 },
  permissionCopy: { color: '#64748B', fontSize: 13, lineHeight: 19, textAlign: 'center', marginTop: 6 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  clearSearchBtn: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F1F5F9' },
  searchBox: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, height: 40, paddingHorizontal: 14, backgroundColor: '#F6F8FC', borderWidth: 1, borderColor: '#DCE5F2', borderRadius: 99 },
  searchInput: { flex: 1, minWidth: 0, color: '#111827', fontSize: 13.5, paddingVertical: 0 },
  summaryInlineLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 5, paddingHorizontal: 2, marginBottom: 4 },
  summaryInlineText: { color: '#475569', fontSize: 12.5, fontWeight: '400' },
  summaryInlineVal: { color: '#0F172A', fontWeight: '600' },
  listFlat: { marginHorizontal: -14, backgroundColor: colors.white, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#EEF2F7' },
  cleanRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, backgroundColor: colors.white, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#EEF2F7', paddingHorizontal: 16, paddingVertical: 13 },
  cleanRowPressed: { backgroundColor: '#F8FAFC' },
  cloneButton: { alignSelf: 'center', minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 5 },
  cleanRowBody: { flex: 1, minWidth: 0, gap: 3 },
  cleanRowTopLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cleanTitleLine: { fontSize: 14.5 },
  quoteRowTitle: { color: '#0F172A', fontSize: 14.5, fontWeight: '600' },
  quoteRowCode: { color: '#64748B', fontSize: 13, fontWeight: '400' },
  cleanSubMeta: { color: '#64748B', fontSize: 12.5, fontWeight: '400' },
  cleanRowMoney: { color: '#111827', fontSize: 12.5, fontWeight: '500' },
  cleanStatusText: { fontSize: 12, fontWeight: '400', marginTop: 1 },
  customerPicker: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#EEF2F7' },
  customerPickerToggle: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10 },
  customerPickerToggleText: { flex: 1, color: colors.primary, fontSize: 14, fontWeight: '500' },
  customerPickerChevronOpen: { transform: [{ rotate: '90deg' }] },
  customerPickerMenu: { marginTop: 6, padding: 10, borderWidth: 1, borderColor: '#EEF2F7', borderRadius: 12, backgroundColor: colors.white, gap: 6 },
  customerResult: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 9, paddingHorizontal: 4, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#EEF2F7' },
  customerResultCopy: { flex: 1 },
  requestFileRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  requestFileName: { flex: 1, color: '#64748B', fontSize: 12 },
  rowCopy: { flex: 1, marginHorizontal: 8 },
  rowTitle: { color: '#0F172A', fontSize: 13.5, fontWeight: '600' },
  mutedText: { color: '#64748B', fontSize: 12.5, lineHeight: 18, marginTop: 3 },
  secondaryText: { color: colors.primary, fontSize: 13, fontWeight: '500' },
  loading: { flex: 1, minHeight: 320, alignItems: 'center', justifyContent: 'center', paddingVertical: 26, paddingBottom: 100 },
  emptyCopy: { color: '#64748B', fontSize: 13, lineHeight: 19, textAlign: 'center', marginTop: 6 },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#EEF2F7' },
  sheetTitle: { color: '#111827', fontSize: 16, fontWeight: '600' },
  sheetSubtitle: { color: '#64748B', fontSize: 12.5, marginTop: 3 },
  closeButton: { width: 34, height: 34, borderRadius: 12, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' },
  detailScroll: { flex: 1 },
  detailContent: { paddingTop: 6, paddingBottom: 24 },
  detailInfoList: { marginBottom: 4 },
  infoLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#EEF2F7' },
  infoLabel: { color: '#64748B', fontSize: 13, fontWeight: '400' },
  infoValue: { flex: 1, color: '#111827', fontSize: 13.5, fontWeight: '400', textAlign: 'right' },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 18, marginBottom: 8 },
  sectionTitle: { color: '#0F172A', fontSize: 14, fontWeight: '600' },
  linesCard: { paddingHorizontal: 14, paddingTop: 4, paddingBottom: 12, borderRadius: 14, borderColor: '#EEF2F7' },
  lineRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11 },
  quantityAmount: { alignItems: 'flex-end', gap: 5 },
  lineBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#EEF2F7' },
  lineCopy: { flex: 1 },
  lineName: { color: '#0F172A', fontSize: 13.5, fontWeight: '400' },
  lineMeta: { color: '#64748B', fontSize: 12, marginTop: 3 },
  lineAmount: { color: '#111827', fontSize: 13, fontWeight: '400' },
  emptyLine: { color: '#64748B', fontSize: 13, paddingVertical: 12 },
  totalLine: { flexDirection: 'row', justifyContent: 'space-between', paddingTop: 8 },
  totalLabel: { color: '#64748B', fontSize: 13 },
  totalValue: { color: '#111827', fontSize: 13, fontWeight: '400' },
  grandTotal: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 10, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#E2E8F0' },
  grandTotalLabel: { color: '#0F172A', fontSize: 14, fontWeight: '500' },
  grandTotalValue: { color: colors.primary, fontSize: 15, fontWeight: '600' },
  warningCard: { padding: 13, marginTop: 10, borderColor: '#FDE68A', backgroundColor: '#FFFBEB', borderRadius: 14 },
  warningHeading: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  warningTitle: { color: '#92400E', fontSize: 13, fontWeight: '600' },
  warningListItem: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginTop: 6 },
  warningItem: { flex: 1, color: '#92400E', fontSize: 12.5, lineHeight: 18 },
  rejectionCard: { padding: 13, marginTop: 10, borderColor: '#FECACA', backgroundColor: '#FEF2F2', borderRadius: 14 },
  rejectionTitle: { color: '#B91C1C', fontSize: 13, fontWeight: '600' },
  rejectionCopy: { color: '#991B1B', fontSize: 13, lineHeight: 19, marginTop: 5 },
  requestCard: { padding: 13, marginTop: 10, borderRadius: 14, borderColor: '#EEF2F7' },
  requestTitle: { color: '#0F172A', fontSize: 13.5, fontWeight: '600' },
  requestCopy: { color: '#475569', fontSize: 13, lineHeight: 19, marginTop: 5 },
  exportCard: { padding: 13, marginTop: 10, gap: 8, borderRadius: 14, borderColor: '#EEF2F7' },
  editCard: { padding: 14, marginTop: 12, gap: 6, borderRadius: 14, borderColor: '#EEF2F7' },
  topInput: { marginTop: 8 },
  confirmChip: { flex: 1, minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1, borderColor: '#DCE5F2', borderRadius: 12, backgroundColor: colors.white },
  confirmChipActive: { borderColor: '#A7DEC5', backgroundColor: '#E8F7F0' },
  confirmChipText: { color: '#111827', fontSize: 13, fontWeight: '500' },
  subSection: { marginTop: 12, gap: 8 },
  lineEditCard: { gap: 8, paddingVertical: 10 },
  editLineHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  addSupplementalButton: { minHeight: 38, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 10, borderWidth: 1, borderColor: '#DCE5F2', borderRadius: 10, backgroundColor: '#F8FAFC' },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  secondaryButton: { minHeight: 38, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: '#DCE5F2', backgroundColor: '#F8FAFC' },
  disabled: { opacity: 0.55 },
  detailActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 },
  actionButton: { minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: '#DCE5F2', backgroundColor: colors.white },
  actionPrimary: { backgroundColor: colors.primary, borderColor: colors.primary },
  actionDestructive: { borderColor: '#FECACA', backgroundColor: '#FEF2F2' },
  actionText: { color: '#111827', fontSize: 13, fontWeight: '500' },
  actionTextPrimary: { color: colors.white, fontWeight: '600' },
  actionTextDestructive: { color: '#DC2626' },
  rejectEditor: { padding: 13, marginTop: 10, borderRadius: 14, backgroundColor: colors.white, borderWidth: 1, borderColor: '#EEF2F7' },
  fieldLabel: { color: '#334155', fontSize: 13, fontWeight: '500', marginTop: 12, marginBottom: 6 },
  input: { minHeight: 42, paddingHorizontal: 12, paddingVertical: 9, color: '#111827', fontSize: 14, backgroundColor: colors.white, borderWidth: 1, borderColor: '#DCE5F2', borderRadius: 12 },
  multilineInput: { minHeight: 86, textAlignVertical: 'top' },
  secondaryAction: { alignSelf: 'flex-end', paddingHorizontal: 14, paddingVertical: 9, marginTop: 8, borderRadius: 10, backgroundColor: '#EEF4FF' },
  secondaryActionText: { color: colors.primary, fontSize: 13, fontWeight: '600' },
  buttonDisabled: { opacity: 0.55 },
  createScroll: { flex: 1 },
  createContent: { paddingTop: 4, paddingBottom: 24 },
  templateOptions: { gap: 8 },
  templateOption: { maxWidth: 230, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 9, borderWidth: 1, borderColor: '#DCE5F2', borderRadius: 12, backgroundColor: colors.white },
  templateOptionActive: { backgroundColor: '#F0F6FF', borderColor: '#BFDBFE' },
  templateText: { flexShrink: 1, color: '#475569', fontSize: 13, fontWeight: '400' },
  templateTextActive: { color: colors.primary, fontWeight: '500' },
  twoInputs: { flexDirection: 'row', gap: 8, marginTop: 8 },
  halfInput: { flex: 1 },
  requirementInput: { minHeight: 72, textAlignVertical: 'top' },
  customerModeTabs: { flexDirection: 'row', gap: 8, marginTop: 12 },
  customerModeTab: { flex: 1, minHeight: 40, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: '#DCE5F2', borderRadius: 12, backgroundColor: colors.white },
  customerModeTabActive: { borderColor: '#BFDBFE', backgroundColor: '#F0F6FF' },
  customerModeText: { color: '#64748B', fontSize: 13, fontWeight: '500' },
  customerModeTextActive: { color: colors.primary },
  aiSuggestionCard: { padding: 12, marginTop: 10, borderWidth: 1, borderColor: '#D8E5FC', borderRadius: 14, backgroundColor: '#F7FAFF' },
  missingProductNotice: { padding: 10, marginTop: 8, borderRadius: 10, backgroundColor: '#FFFBEB' },
  sourceQuoteCard: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, marginTop: 10, borderRadius: 12, borderColor: '#EEF2F7' },
  choiceRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingHorizontal: 12, paddingVertical: 11, marginTop: 6, borderWidth: 1, borderColor: '#EEF2F7', borderRadius: 12, backgroundColor: colors.white },
  choiceSelected: { borderColor: '#BFDBFE', backgroundColor: '#F0F6FF' },
  analysisHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 16, marginBottom: 8 },
  helperText: { color: '#64748B', fontSize: 12, marginTop: 3, lineHeight: 17 },
  reanalyzeButton: { flexDirection: 'row', alignItems: 'center', gap: 4, padding: 6 },
  reanalyzeText: { color: colors.primary, fontSize: 12.5, fontWeight: '500' },
  analysisNotice: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 10, marginBottom: 8, borderRadius: 10, backgroundColor: '#FFFBEB' },
  analysisNoticeText: { flex: 1, color: '#92400E', fontSize: 12.5, lineHeight: 18 },
  catalogRow: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#EEF2F7', backgroundColor: colors.white },
  checkbox: { width: 20, height: 20, borderRadius: 6, borderWidth: 1, borderColor: '#CBD5E1', alignItems: 'center', justifyContent: 'center' },
  checkboxActive: { borderColor: colors.primary, backgroundColor: colors.primary },
  catalogCopy: { flex: 1 },
  catalogName: { color: '#0F172A', fontSize: 13.5, fontWeight: '500' },
  catalogMeta: { color: '#64748B', fontSize: 12, marginTop: 3 },
  quantityInput: { width: 52, height: 34, color: '#111827', fontSize: 13, textAlign: 'center', padding: 4, borderRadius: 8, borderWidth: 1, borderColor: '#DCE5F2' },
  countPill: { minWidth: 22, overflow: 'hidden', color: colors.primary, backgroundColor: '#EAF2FF', fontSize: 12, fontWeight: '600', textAlign: 'center', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 99 },
  formError: { flexDirection: 'row', gap: 6, padding: 10, marginTop: 10, borderRadius: 10, backgroundColor: '#FEF2F2' },
  footerActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 10, marginTop: 16, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#EEF2F7' },
  cancelButton: { minHeight: 42, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, borderRadius: 12, backgroundColor: '#F1F5F9' },
  cancelText: { color: '#334155', fontSize: 13.5, fontWeight: '500' },
  primaryButton: { minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingHorizontal: 16, borderRadius: 12, backgroundColor: colors.primary },
  primaryButtonText: { color: colors.white, fontSize: 13.5, fontWeight: '600' },
  sectionHeadingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 16, marginBottom: 8 },
  sectionHeadingLeft: { flexDirection: 'row', alignItems: 'center', gap: 7, flexShrink: 1 },
  addProductButton: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 11, paddingVertical: 6, borderRadius: 10, backgroundColor: '#F0F6FF', borderWidth: 1, borderColor: '#BFDBFE' },
  addProductButtonText: { color: colors.primary, fontSize: 12.5, fontWeight: '500' },
  catalogNameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  aiTag: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 99, backgroundColor: '#EAF2FF' },
  aiTagText: { color: colors.primary, fontSize: 10.5, fontWeight: '600' },
  removeProductButton: { width: 30, height: 30, borderRadius: 9, backgroundColor: '#FEF2F2', alignItems: 'center', justifyContent: 'center' },
  emptySuggestionBox: { padding: 14, borderRadius: 12, borderWidth: 1, borderColor: '#EEF2F7', backgroundColor: '#F8FAFC', marginTop: 4 },
  pickerOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'center', padding: 16, backgroundColor: 'rgba(15, 23, 42, 0.4)', zIndex: 20 },
  pickerCard: { maxHeight: '82%', backgroundColor: colors.white, borderRadius: 24, overflow: 'hidden', padding: 16 },
  pickerSearch: { marginTop: 10, marginBottom: 6 },
  pickerList: { maxHeight: 380 },
  pickerDoneButton: { minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 12, borderRadius: 12, backgroundColor: colors.primary },
  detailContentFlat: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 108, backgroundColor: colors.white },
  flatSectionBlock: { marginTop: 12 },
  flatSectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 18,
    paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#EEF2F7',
  },
  flatSectionHeading: { color: '#111827', fontSize: 15, fontWeight: '600' },
  flatAddLink: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 2 },
  flatAddLinkText: { color: colors.primary, fontSize: 13.5, fontWeight: '500' },
  flatLinesWrap: { paddingTop: 2 },
  flatInlineInput: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#DCE5F2',
    paddingVertical: 8,
    fontSize: 14,
    color: '#111827',
  },
  flatBodyCopy: { color: '#374151', fontSize: 14, lineHeight: 21, paddingVertical: 8 },
  flatBodyMuted: { color: '#64748B', fontSize: 13, lineHeight: 19, paddingVertical: 6 },
  flatFileActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, paddingTop: 6, paddingBottom: 4 },
  flatFileActionBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6 },
  flatFileActionText: { color: colors.primary, fontSize: 13.5, fontWeight: '500' },
  flatNoticeWarn: {
    marginTop: 12,
    padding: 12,
    borderRadius: 10,
    backgroundColor: '#FFFBEB',
    gap: 4,
  },
  flatNoticeDanger: {
    marginTop: 12,
    padding: 12,
    borderRadius: 10,
    backgroundColor: '#FEF2F2',
    gap: 4,
  },
  inlineSheetBackdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 50,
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
});
