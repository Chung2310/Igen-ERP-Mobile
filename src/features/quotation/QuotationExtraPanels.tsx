import { watchExport, transientFailure, type ExportState } from './exportMonitor';
import type { ExportReceipt } from './quotationApi';
import { FILE_UPLOAD_COLOR, fileUploadStyles } from '@/theme/fileUpload';
import { withAppLockSuspended } from '@/core/auth/appLockSuspension';
import { CenteredPageLoader } from '@/components/BrandLoader';
import { CenteringChipBar } from '@/components/CenteringChipBar';
import { IgenQuotationEmptyState } from '@/components/EmptyStateIllustration';
import { PopupError } from '@/components/PopupError';
import { HrFab } from '@/features/hr/components/HrFab';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as DocumentPicker from 'expo-document-picker';
import { strToU8, zipSync } from 'fflate';
import { ArrowDownWideNarrow, BadgeCheck, BriefcaseBusiness, Check, ChevronLeft, ChevronRight, CircleAlert, CircleDollarSign, Download, FileSpreadsheet, FileText, Files, Package, Pencil, Plus, RefreshCw, Search, Trash2, Upload, X } from 'lucide-react-native';
import { Card } from '@/components/Card';
import { FullScreenFormModal } from '@/components/FullScreenFormModal';
import { showAppAlert, showHrConfirm } from '@/features/hr/components/HrConfirmModal';
import {
  HrFormDateRow,
  HrFormInputRow,
  HrFormSectionTitle,
  HrFormSelectRow,
} from '@/features/hr/components/HrFormFields';
import {
  CATALOG_PAGE_SIZE,
  applyCatalogBulk,
  changeCatalogItemState,
  completeAcceptanceRecord,
  createAcceptanceRecord,
  createBudgetPlan,
  createCatalogItem,
  createContract,
  deleteQuotationTemplate,
  duplicateCatalogItem,
  downloadGeneratedFile,
  downloadPriceListFile,
  downloadQuotationTemplate,
  getAcceptanceRecord,
  getContract,
  getContractPrefill,
  getLatestGeneratedFile,
  listAcceptanceRecords,
  listAllQuoteTemplates,
  listBudgetPlans,
  listCatalogItems,
  listCatalogItemsPage,
  listContracts,
  listQuotes,
  loadCatalog,
  loadDocumentTemplates,
  loadQuoteTemplates,
  loadPriceLists,
  moveQuotationTemplate,
  previewCatalogBulk,
  previewPriceList,
  importPriceList,
  queueAcceptanceFile,
  queueBudgetExport,
  queueContractFile,
  signContract,
  updateAcceptanceRecord,
  updateContract,
  updateBudgetPlan,
  updateCatalogItem,
  uploadQuotationTemplate,
} from '@/features/quotation/quotationApi';
import type { PriceListColumnRole, PriceListSheetPreview } from '@/features/quotation/quotationApi';
import type {
  AcceptanceRecord,
  BudgetLine,
  CatalogItem,
  CompanyPrefill,
  QuotationContract,
  QuotationScope,
  QuotationTemplate,
  Quote,
  SavedBudgetPlan,
  TemplateCategory,
} from '@/features/quotation/types';
import { saveExport } from '@/features/quotation/fileExport';
import { DateTimeField } from '@/features/quotation/DateTimeField';
import { colors } from '@/theme/colors';

function messageOf(error: unknown) { return error instanceof Error ? error.message : 'Không thể hoàn tất thao tác với ERP.'; }
function money(value: number, _currency = 'VND') {
  const num = Number(value ?? 0);
  const safe = Number.isFinite(num) ? Math.round(num) : 0;
  const sign = safe < 0 ? '-' : '';
  const digits = Math.abs(safe).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}${digits} VND`;
}
function formatVndInput(raw: string | number | null | undefined) {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}
function parseVndInput(raw: string) {
  const digits = String(raw ?? '').replace(/\D/g, '');
  return digits ? Number(digits) : 0;
}
function date(value?: string | null) {
  if (!value) return 'Chưa cập nhật';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? 'Chưa cập nhật' : new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(d);
}
function today() { const value = new Date(); return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`; }
function messageAlert(title: string, cause: unknown) { showAppAlert({ title, message: messageOf(cause), tone: 'danger' }); }

function EmptyState({ text }: { text: string }) { return <IgenQuotationEmptyState message={text} />; }

type GeneratedFileOptions = {
  scope: QuotationScope;
  sourceId: string;
  kind: 'customer_quote' | 'budget' | 'contract' | 'acceptance' | 'settlement' | 'estimate' | 'estimate_draft';
  updatedAt?: string;
  canGenerate: boolean;
  blocked?: boolean;
  onGenerate: (signal: AbortSignal) => Promise<ExportReceipt>;
};

export function useGeneratedFileActions({ scope, sourceId, kind, updatedAt, canGenerate, blocked = false, onGenerate }: GeneratedFileOptions) {
  const [state, setState] = useState<ExportState>({ status: 'checking' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const current = useRef<AbortController | null>(null);
  const locked = useRef(false);
  const { status, file } = state;
  const outdated = Boolean(file && updatedAt && (!file.createdAt || Date.parse(file.createdAt) < Date.parse(updatedAt)));
  const generating = status === 'queued' || status === 'running' || status === 'checking';
  const downloadDisabled = busy || blocked;
  const generateDisabled = busy || blocked || generating || status === 'paused';
  const generateLabel = blocked ? 'Lưu thay đổi trước' : generating ? 'Đang xử lý…' : outdated ? 'Tạo file mới' : file ? 'Tạo lại file' : status === 'failed' ? 'Thử lại' : 'Tạo file';

  function track(controller: AbortController, expectedId?: string, uncertain = false, previousId?: string) {
    setState({ status: 'checking', jobId: expectedId });
    return watchExport({
      signal: controller.signal, expectedId, uncertain, previousId,
      latest: signal => getLatestGeneratedFile(scope, sourceId, kind, signal),
      publish: setState,
    });
  }

  useEffect(() => {
    const controller = new AbortController();
    current.current = controller;
    locked.current = false;
    setError('');
    setBusy(false);
    void track(controller);
    return () => { controller.abort(); current.current = null; };
  }, [kind, scope, sourceId, updatedAt]);

  function refresh() {
    const controller = current.current;
    if (!controller || locked.current || generating) return;
    locked.current = true;
    setError('');
    void track(controller).finally(() => { if (!controller.signal.aborted) locked.current = false; });
  }

  async function generate() {
    const controller = current.current;
    if (!controller || locked.current || !canGenerate || generateDisabled) return;
    locked.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await onGenerate(controller.signal);
      if (!controller.signal.aborted) await track(controller, result.jobId);
    } catch (cause) {
      if (controller.signal.aborted) return;
      // A lost response does not mean that the server rejected the request.
      if (transientFailure(cause)) await track(controller, undefined, true, state.jobId);
      else setError(messageOf(cause));
    } finally {
      if (!controller.signal.aborted) { locked.current = false; setBusy(false); }
    }
  }

  async function download() {
    const controller = current.current;
    if (!controller || locked.current || !file || outdated || downloadDisabled) return;
    locked.current = true;
    setBusy(true);
    setError('');
    try {
      const content = await downloadGeneratedFile(scope, file.id, controller.signal);
      if (!controller.signal.aborted) await saveExport(content, file.filename, file.mimeType);
    } catch (cause) {
      if (!controller.signal.aborted) setError(messageOf(cause));
    } finally {
      if (!controller.signal.aborted) { locked.current = false; setBusy(false); }
    }
  }

  return { file, status, message: state.message, error, busy, blocked, outdated, generating, canGenerate,
    canDownload: Boolean(file && !outdated), downloadDisabled, generateDisabled, generateLabel, generate, download, refresh };
}

export function GeneratedFileActions(props: GeneratedFileOptions & { label: string }) {
  const actions = useGeneratedFileActions(props);
  return <GeneratedFilePanel actions={actions} label={props.label} />;
}

export function GeneratedFilePanel({ actions, label, showActions = true }: { actions: ReturnType<typeof useGeneratedFileActions>; label: string; showActions?: boolean }) {
  const { file, status, error, busy, blocked, outdated, generating, canGenerate, canDownload, downloadDisabled, generateDisabled, generateLabel, generate, download } = actions;

  return <View style={styles.generatedFilePanel}>
    <View style={styles.warningHeading}><Files size={14} color={colors.primary} /><Text style={styles.rowTitle}>{label}</Text></View>
    <Text style={styles.mutedText}>{actions.message || (
      status === 'checking' ? 'Đang kiểm tra tiến độ…' : status === 'queued' ? 'ERP đã nhận yêu cầu, đang chờ tạo file…'
        : status === 'running' ? 'ERP đang tạo file…' : blocked ? 'Lưu thay đổi và tính lại dự toán trước khi tải hoặc tạo file.'
        : outdated ? 'Dữ liệu đã thay đổi sau lần xuất file gần nhất.' : file ? `Đã lưu: ${file.filename}` : 'Chưa có file đã lưu.'
    )}</Text>
    {(status === 'paused' || (status === 'empty' && actions.message)) && <Pressable onPress={actions.refresh} style={styles.secondaryButton}>
      <RefreshCw size={14} color={colors.primary} /><Text style={styles.secondaryText}>Kiểm tra lại trạng thái</Text>
    </Pressable>}
    {!!error && <PopupError error={error} title="Không xuất được tệp" />}
    {showActions && <View style={styles.actionRow}>
      {canDownload && <Pressable disabled={downloadDisabled} onPress={() => { void download(); }} style={[styles.secondaryButton, downloadDisabled && styles.disabled]}><Files size={14} color={colors.primary} /><Text style={styles.secondaryText}>Tải / chia sẻ</Text></Pressable>}
      {canGenerate && status !== 'paused' && <Pressable disabled={generateDisabled} onPress={() => { void generate(); }} style={[styles.secondaryButton, generateDisabled && styles.disabled]}>{busy || generating ? <ActivityIndicator size="small" color={colors.primary} /> : <RefreshCw size={14} color={colors.primary} />}<Text style={styles.secondaryText}>{generateLabel}</Text></Pressable>}
    </View>}
  </View>;
}

export function BudgetPlannerPanel({ scope, canManage, canManageCatalog, canUseAi }: { scope: QuotationScope; canManage: boolean; canManageCatalog: boolean; canUseAi: boolean }) {
  const [plans, setPlans] = useState<SavedBudgetPlan[]>([]);
  const [selected, setSelected] = useState<SavedBudgetPlan | null>(null);
  const [description, setDescription] = useState('');
  const [budget, setBudget] = useState('');
  const [area, setArea] = useState('');
  const [floors, setFloors] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [answer, setAnswer] = useState<Record<string, string>>({});
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [assumptionEdits, setAssumptionEdits] = useState<Record<number, string>>({});
  const [missingSelections, setMissingSelections] = useState<Record<string, string>>({});
  const [missingQuantities, setMissingQuantities] = useState<Record<string, string>>({});
  const [newProducts, setNewProducts] = useState<Record<string, { sku: string; unit: string; price: string }>>({});
  const [exportTemplates, setExportTemplates] = useState<QuotationTemplate[]>([]);
  const [exportTemplateId, setExportTemplateId] = useState('none');
  const [filter, setFilter] = useState<'all' | 'in_budget' | 'over_budget'>('all');

  async function refresh() {
    setLoading(true);
    try { setPlans(await listBudgetPlans(scope)); setError(''); }
    catch (cause) { setError(messageOf(cause)); }
    finally { setLoading(false); }
  }
  useEffect(() => { void refresh(); }, [scope]);

  useEffect(() => {
    if (!selected) return;
    let live = true;
    void Promise.all([loadCatalog(scope), listAllQuoteTemplates(scope, 'estimate')]).then(([items, templates]) => {
      if (!live) return;
      setCatalog(items);
      setExportTemplates(templates);
      setExportTemplateId((current) => templates.some((item) => item.id === current) ? current : 'none');
    }).catch(() => { if (live) { setCatalog([]); setExportTemplates([]); } });
    return () => { live = false; };
  }, [scope, selected?.id]);

  const stats = useMemo(() => ({
    inBudget: plans.filter((plan) => plan.result.difference !== null && plan.result.difference >= 0).length,
    overBudget: plans.filter((plan) => plan.result.difference !== null && plan.result.difference < 0).length,
    totalBudget: plans.reduce((sum, plan) => sum + plan.input.budget, 0),
  }), [plans]);
  const visible = useMemo(() => plans.filter((plan) => {
    const contentMatches = `${plan.input.description} ${plan.result.scope} ${plan.id} ${plan.input.budget}`.toLocaleLowerCase('vi').includes(search.trim().toLocaleLowerCase('vi'));
    const over = plan.result.difference !== null && plan.result.difference < 0;
    return contentMatches && (filter === 'all' || (filter === 'over_budget' ? over : plan.result.difference !== null && !over));
  }), [plans, search, filter]);

  async function create() {
    const amount = Number(budget.replace(/[,.\s]/g, ''));
    if (!canManage) { setError('Cần quyền quotation:manage để lập phương án.'); return; }
    const areaValue = area.trim() ? Number(area) : undefined;
    const floorValue = floors.trim() ? Number(floors) : undefined;
    if (!description.trim() || !Number.isFinite(amount) || amount <= 0 || (areaValue !== undefined && (!Number.isFinite(areaValue) || areaValue <= 0)) || (floorValue !== undefined && (!Number.isInteger(floorValue) || floorValue <= 0))) { setError('Nhập mô tả, ngân sách và quy mô hợp lệ.'); return; }
    setBusy('create'); setError('');
    try {
      const plan = await createBudgetPlan(scope, description.trim(), amount, areaValue, floorValue);
      setPlans((current) => [plan, ...current.filter((item) => item.id !== plan.id)]);
      setSelected(plan); setDescription(''); setBudget(''); setArea(''); setFloors('');
    } catch (cause) { setError(messageOf(cause)); }
    finally { setBusy(''); }
  }

  async function saveChange(key: string, change: Record<string, unknown>) {
    if (!selected) return;
    setBusy(key); setError('');
    try {
      const next = await updateBudgetPlan(scope, selected.id, change);
      setSelected(next); setPlans((current) => current.map((item) => item.id === next.id ? next : item));
      if (change.action === 'answer') setAnswer((current) => ({ ...current, [String(change.question)]: '' }));
    } catch (cause) { setError(messageOf(cause)); }
    finally { setBusy(''); }
  }

  return <View style={styles.container}>
    <ScrollView contentContainerStyle={styles.pageContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      <Card style={styles.formCard}>
        <Text style={styles.sectionTitle}>Lập phương án sơ bộ</Text>
        <TextInput value={description} onChangeText={setDescription} style={[styles.input, styles.multiline]} placeholder="Mô tả mục tiêu, phạm vi và yêu cầu..." placeholderTextColor={colors.muted} multiline maxLength={5000} />
        <TextInput value={budget} onChangeText={setBudget} style={styles.input} placeholder="Ngân sách dự kiến (VND)" placeholderTextColor={colors.muted} keyboardType="decimal-pad" />
        <View style={styles.twoColumns}><Field label="Diện tích (m², không bắt buộc)" value={area} onChangeText={setArea} keyboardType="decimal-pad" /><Field label="Số tầng (không bắt buộc)" value={floors} onChangeText={setFloors} keyboardType="number-pad" /></View>
        <Pressable disabled={!canManage || !canUseAi || busy === 'create'} onPress={() => { void create(); }} style={[styles.primaryButton, (!canManage || !canUseAi || busy === 'create') && styles.disabled]}>{busy === 'create' ? <ActivityIndicator size="small" color={colors.white} /> : <CircleDollarSign size={16} color={colors.white} />}<Text style={styles.primaryText}>{!canManage ? 'Cần quyền quotation:manage' : !canUseAi ? 'Cần quyền quotation-ai:manage' : busy === 'create' ? 'Đang tư vấn...' : 'Tạo phương án bằng AI'}</Text></Pressable>
      </Card>

      {!!error && <PopupError error={error} />}

      {selected && <Card style={styles.detailCard}>
        <View style={styles.detailTitleRow}><View style={styles.detailTitleCopy}><Text style={styles.sectionTitle}>Phương án đang xem</Text><Text style={styles.mutedText}>{selected.input.description}</Text></View><Pressable onPress={() => { setSelected(null); }}><X size={18} color={colors.muted} /></Pressable></View>
        <View style={styles.budgetTotals}><View><Text style={styles.metaLabel}>Ngân sách</Text><Text style={styles.metric}>{money(selected.input.budget, selected.result.currency)}</Text></View><View><Text style={styles.metaLabel}>Dự toán</Text><Text style={styles.metric}>{selected.result.total === null ? 'Chưa đủ dữ liệu' : money(selected.result.total, selected.result.currency)}</Text></View><View><Text style={styles.metaLabel}>Chênh lệch</Text><Text style={[styles.metric, selected.result.difference !== null && selected.result.difference < 0 ? styles.dangerText : styles.successText]}>{selected.result.difference === null ? 'Chưa xác định' : money(selected.result.difference, selected.result.currency)}</Text></View></View>
        {selected.result.lines.map((line: BudgetLine) => <View key={line.catalogItemId} style={styles.budgetLine}><View style={styles.budgetLineCopy}><Text style={styles.rowTitle}>{line.name}</Text><Text style={styles.mutedText}>{line.sku} · {money(line.unitPrice, line.currency)} / {line.unit}</Text><Text style={styles.mutedText}>{line.reason}{line.quantityNote ? ` · ${line.quantityNote}` : ''}</Text></View><View style={styles.quantityEditor}><TextInput value={quantities[line.catalogItemId] ?? String(line.quantity ?? '')} onChangeText={(value) => setQuantities((current) => ({ ...current, [line.catalogItemId]: value }))} keyboardType="decimal-pad" style={styles.quantityInput} placeholder="SL" placeholderTextColor={colors.muted} /><Pressable disabled={!canManage || busy === line.catalogItemId} onPress={() => { void saveChange(line.catalogItemId, { action: 'quantity', catalogItemId: line.catalogItemId, quantity: Number(quantities[line.catalogItemId] ?? line.quantity) }); }} style={[styles.smallButton, !canManage && styles.disabled]}><Check size={14} color={colors.primary} /></Pressable></View><Text style={styles.lineTotal}>{line.lineTotal === null ? 'Chưa tính' : money(line.lineTotal, line.currency)}</Text></View>)}
        {!!selected.result.questions.length && <View style={styles.subSection}><Text style={styles.sectionTitle}>Cần bạn xác nhận</Text>{selected.result.questions.map((question) => <View key={question} style={styles.questionCard}><Text style={styles.rowTitle}>{question}</Text><TextInput value={answer[question] ?? ''} onChangeText={(value) => setAnswer((current) => ({ ...current, [question]: value }))} style={styles.input} placeholder="Nhập câu trả lời..." placeholderTextColor={colors.muted} /><Pressable disabled={!canManage || !canUseAi || !answer[question]?.trim() || Boolean(busy)} onPress={() => { void saveChange(question, { action: 'answer', question, answer: answer[question] }); }} style={[styles.secondaryButton, (!canManage || !canUseAi || !answer[question]?.trim() || Boolean(busy)) && styles.disabled]}><Text style={styles.secondaryText}>Lưu và tính lại bằng AI</Text></Pressable></View>)}</View>}
        {!!selected.result.missingProducts.length && <View style={styles.subSection}><Text style={styles.sectionTitle}>Cần bổ sung vào bảng giá</Text>{selected.result.missingProducts.map((name) => {
          const candidates = catalog.filter((item) => `${item.name} ${item.sku}`.toLocaleLowerCase('vi').includes(name.toLocaleLowerCase('vi').trim()) || name.toLocaleLowerCase('vi').includes(item.name.toLocaleLowerCase('vi'))).slice(0, 8);
          const selection = missingSelections[name] ?? '';
          const draft = newProducts[name] ?? { sku: '', unit: '', price: '' };
          return <View key={name} style={styles.questionCard}><Text style={styles.rowTitle}>{name}</Text>
            {!!candidates.length && <View style={styles.choiceList}>{candidates.map((item) => <Pressable key={item._id} onPress={() => setMissingSelections((current) => ({ ...current, [name]: item._id }))} style={[styles.choiceRow, selection === item._id && styles.choiceSelected]}><Text numberOfLines={1} style={styles.rowTitle}>{item.sku} · {item.name} · {money(item.price, item.currency)}</Text>{selection === item._id && <Check size={13} color={colors.primary} />}</Pressable>)}</View>}
            {!!selection && <TextInput value={missingQuantities[name] ?? ''} onChangeText={(value) => setMissingQuantities((current) => ({ ...current, [name]: value }))} keyboardType="decimal-pad" style={styles.input} placeholder="Số lượng (không bắt buộc)" placeholderTextColor={colors.muted} />}
            <Pressable disabled={!canManage || !selection || busy === `missing-${name}`} onPress={() => { void saveChange(`missing-${name}`, { action: 'missing', name, catalogItemId: selection, quantity: missingQuantities[name] ? Number(missingQuantities[name]) : null }); }} style={[styles.secondaryButton, (!canManage || !selection) && styles.disabled]}><Check size={14} color={colors.primary} /><Text style={styles.secondaryText}>Dùng sản phẩm đã có</Text></Pressable>
            {canManageCatalog && <View style={styles.subSection}><Text style={styles.mutedText}>Hoặc thêm sản phẩm mới vào bảng giá</Text><View style={styles.twoColumns}><Field label="SKU mới *" value={draft.sku} onChangeText={(value) => setNewProducts((current) => ({ ...current, [name]: { ...draft, sku: value } }))} /><Field label="Đơn vị *" value={draft.unit} onChangeText={(value) => setNewProducts((current) => ({ ...current, [name]: { ...draft, unit: value } }))} /></View><Field label="Đơn giá *" value={draft.price} onChangeText={(value) => setNewProducts((current) => ({ ...current, [name]: { ...draft, price: value } }))} keyboardType="decimal-pad" /><Pressable disabled={!canManage || !draft.sku.trim() || !draft.unit.trim() || !draft.price.trim() || Boolean(busy)} onPress={() => { void saveChange(`new-${name}`, { action: 'missing', name, quantity: missingQuantities[name] ? Number(missingQuantities[name]) : null, newProduct: { sku: draft.sku.trim(), name, unit: draft.unit.trim(), price: Number(draft.price), active: true } }); }} style={[styles.secondaryButton, (!draft.sku.trim() || !draft.unit.trim() || !draft.price.trim()) && styles.disabled]}><Plus size={14} color={colors.primary} /><Text style={styles.secondaryText}>Thêm vào bảng giá và phương án</Text></Pressable></View>}
          </View>;
        })}</View>}
        {!!selected.result.assumptions.length && <View style={styles.subSection}><Text style={styles.sectionTitle}>Xác nhận giả định</Text>{selected.result.assumptions.map((item, index) => <View key={`${index}-${item}`} style={styles.questionCard}><TextInput value={assumptionEdits[index] ?? item} onChangeText={(value) => setAssumptionEdits((current) => ({ ...current, [index]: value }))} style={styles.input} multiline placeholder="Giả định" placeholderTextColor={colors.muted} /><Pressable disabled={!canManage || Boolean(busy) || !(assumptionEdits[index] ?? item).trim() || (selected.result.assumptionConfirmations?.[index] === true && (assumptionEdits[index] ?? item) === item)} onPress={() => { void saveChange(`assumption-${index}`, { action: 'assumption', index, text: (assumptionEdits[index] ?? item).trim() }); }} style={[styles.secondaryButton, (!canManage || !(assumptionEdits[index] ?? item).trim()) && styles.disabled]}><Check size={14} color={colors.primary} /><Text style={styles.secondaryText}>{selected.result.assumptionConfirmations?.[index] ? 'Đã xác nhận' : 'Xác nhận giả định'}</Text></Pressable></View>)}</View>}
        <View style={styles.actionRow}><Pressable disabled={!canManage || !canUseAi || Boolean(busy)} onPress={() => { void saveChange('recalculate', { action: 'recalculate' }); }} style={[styles.secondaryButton, (!canManage || !canUseAi || Boolean(busy)) && styles.disabled]}><RefreshCw size={14} color={colors.primary} /><Text style={styles.secondaryText}>Tính lại bằng AI</Text></Pressable></View>
        <Text style={styles.fieldLabel}>Mẫu xuất</Text><View style={styles.choiceList}><Pressable onPress={() => setExportTemplateId('none')} style={[styles.choiceRow, exportTemplateId === 'none' && styles.choiceSelected]}><Text style={styles.rowTitle}>Mẫu mặc định (Excel)</Text>{exportTemplateId === 'none' && <Check size={13} color={colors.primary} />}</Pressable>{exportTemplates.map((item) => <Pressable key={item.id} onPress={() => setExportTemplateId(item.id)} style={[styles.choiceRow, exportTemplateId === item.id && styles.choiceSelected]}><Text style={styles.rowTitle}>{item.name || item.originalFilename}</Text>{exportTemplateId === item.id && <Check size={13} color={colors.primary} />}</Pressable>)}</View>
        <GeneratedFileActions key={`budget-${selected.id}`} scope={scope} sourceId={selected.id} kind="budget" updatedAt={selected.updatedAt} label="File phương án ngân sách" canGenerate={canUseAi} onGenerate={signal => queueBudgetExport(scope, selected.id, exportTemplateId, signal)} />
      </Card>}

      <View style={styles.sectionHeader}><View><Text style={styles.sectionTitle}>Lịch sử phương án ({plans.length})</Text><Text style={styles.mutedText}>Trong ngân sách: {stats.inBudget} · Vượt ngân sách: {stats.overBudget} · Tổng: {money(stats.totalBudget)}</Text></View><Pressable onPress={() => { void refresh(); }} hitSlop={8}><RefreshCw size={16} color={colors.primary} /></Pressable></View>
      <View style={styles.searchRow}><View style={styles.searchBox}><Search size={16} strokeWidth={1.6} color="#94A3B8" /><TextInput value={search} onChangeText={setSearch} style={styles.searchInput} placeholder="Tìm phương án..." placeholderTextColor="#94A3B8" />{search ? <Pressable onPress={() => setSearch('')} hitSlop={8}><X size={14} color="#94A3B8" /></Pressable> : null}</View></View>
      <CenteringChipBar
        items={[
          { key: 'all', label: 'Tất cả' },
          { key: 'in_budget', label: 'Trong ngân sách' },
          { key: 'over_budget', label: 'Vượt ngân sách' },
        ]}
        activeKey={filter}
        onSelect={(key) => setFilter(key as 'all' | 'in_budget' | 'over_budget')}
        style={{ marginHorizontal: -14, marginBottom: 8 }}
      />
      {loading ? <CenteredPageLoader /> : visible.length > 0 ? (
        <View style={styles.listFlat}>
          {visible.map((plan) => {
            const diff = plan.result.difference;
            const stText = diff === null ? 'Đang xử lý' : diff >= 0 ? 'Trong ngân sách' : 'Vượt ngân sách';
            const stColor = diff === null ? '#64748B' : diff >= 0 ? '#16885A' : '#DC2626';
            return (
              <Pressable key={plan.id} onPress={() => setSelected(plan)} style={({ pressed }) => [styles.cleanRow, pressed && styles.cleanRowPressed]}>
                <View style={styles.cleanRowBody}>
                  <Text numberOfLines={2} style={styles.cleanRowTitle}>{plan.input.description}</Text>
                  <Text numberOfLines={1} style={styles.cleanSubMeta}>
                    <Text style={styles.cleanRowMoney}>{money(plan.input.budget, plan.result.currency)}</Text> · {date(plan.createdAt)}
                  </Text>
                  <Text style={[styles.cleanStatusText, { color: stColor }]}>{stText}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      ) : <EmptyState text="Chưa có phương án ngân sách." />}
    </ScrollView>
  </View>;
}

const templateCategories: Array<{ value: TemplateCategory; label: string }> = [
  { value: 'quote', label: 'Báo giá' }, { value: 'estimate', label: 'Dự toán' }, { value: 'contract', label: 'Hợp đồng' }, { value: 'acceptance', label: 'Nghiệm thu' }, { value: 'settlement', label: 'Quyết toán' },
];

export function QuoteTemplatePanel({ scope, canManage }: { scope: QuotationScope; canManage: boolean }) {
  const [category, setCategory] = useState<TemplateCategory>('quote');
  const [templates, setTemplates] = useState<QuotationTemplate[]>([]);
  const [defaultTemplateId, setDefaultTemplateId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [movingId, setMovingId] = useState('');
  const [downloadingId, setDownloadingId] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState<QuotationTemplate | null>(null);
  const [moveModalOpen, setMoveModalOpen] = useState(false);

  async function refresh(pull = false) {
    if (pull) setRefreshing(true);
    else setLoading(true);
    try {
      if (category === 'quote' || category === 'estimate') {
        const result = await loadQuoteTemplates(scope, category);
        setTemplates(result.templates as QuotationTemplate[]); setDefaultTemplateId(result.defaultTemplateId);
      } else {
        const items = await listAllQuoteTemplates(scope, category);
        setTemplates(items); setDefaultTemplateId(items[0]?.id ?? null);
      }
      setError('');
    }
    catch (cause) { setError(messageOf(cause)); }
    finally { setLoading(false); setRefreshing(false); }
  }
  useEffect(() => { void refresh(); }, [scope, category]);

  const visible = useMemo(() => templates.filter((item) => `${item.name} ${item.originalFilename} ${item.extension}`.toLocaleLowerCase('vi').includes(search.trim().toLocaleLowerCase('vi'))), [templates, search]);

  async function upload() {
    if (!canManage || busy) return;
    try {
      const picked = await withAppLockSuspended(() => DocumentPicker.getDocumentAsync({ type: category === 'contract' || category === 'acceptance' ? ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'] : ['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'], copyToCacheDirectory: true }));
      if (picked.canceled) return;
      const asset = picked.assets[0];
      if (!asset || (asset.size && asset.size > 10 * 1024 * 1024)) { showAppAlert({ title: 'File mẫu không hợp lệ', message: 'Chọn file Word, Excel hoặc PDF tối đa 10 MB.', tone: 'danger' }); return; }
      setBusy(true); setError('');
      const blob = await fetch(asset.uri).then((response) => response.blob());
      const filename = asset.name || 'mau-bao-gia';
      const name = filename.replace(/\.[^.]+$/, '');
      await uploadQuotationTemplate(scope, { file: blob, filename, name, category });
      await refresh();
    } catch (cause) { setError(messageOf(cause)); }
    finally { setBusy(false); }
  }

  function remove(item: QuotationTemplate) {
    showHrConfirm({
      title: 'Xóa mẫu tài liệu?',
      message: `${item.name || item.originalFilename} sẽ bị xóa khỏi danh sách mẫu.`,
      confirmLabel: 'Xóa',
      onConfirm: async () => {
        try {
          await deleteQuotationTemplate(scope, item.id);
          setSelectedTemplate((current) => (current?.id === item.id ? null : current));
          setMoveModalOpen(false);
          await refresh();
        } catch (cause) {
          setError(messageOf(cause));
        }
      },
    });
  }

  async function move(item: QuotationTemplate, next: TemplateCategory) {
    setMovingId(item.id); setError('');
    try {
      await moveQuotationTemplate(scope, item.id, next);
      setMoveModalOpen(false);
      setSelectedTemplate((current) => (current?.id === item.id ? null : current));
      await refresh();
    }
    catch (cause) { setError(messageOf(cause)); }
    finally { setMovingId(''); }
  }

  async function downloadTemplate(item: QuotationTemplate) {
    setDownloadingId(item.id); setError('');
    try { const blob = await downloadQuotationTemplate(scope, item.id); await saveExport(blob, item.originalFilename, blob.type); }
    catch (cause) { setError(messageOf(cause)); }
    finally { setDownloadingId(''); }
  }

  const insets = useSafeAreaInsets();
  const bottomPad = Math.max(insets.bottom, 20) + 84;
  return <View style={styles.container}><ScrollView contentContainerStyle={[styles.pageContent, { paddingBottom: bottomPad }]} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { void refresh(true); }} tintColor={colors.primary} colors={[colors.primary]} />}>
    <View style={styles.searchRow}><View style={styles.searchBox}><Search size={16} strokeWidth={1.6} color="#94A3B8" /><TextInput value={search} onChangeText={setSearch} style={styles.searchInput} placeholder="Tìm theo tên file..." placeholderTextColor="#94A3B8" />{search ? <Pressable onPress={() => setSearch('')} hitSlop={8}><X size={14} color="#94A3B8" /></Pressable> : null}</View></View>
    <CenteringChipBar
      items={templateCategories.map((item) => ({ key: item.value, label: item.label }))}
      activeKey={category}
      onSelect={(key) => { setCategory(key as TemplateCategory); setSearch(''); }}
      style={{ marginHorizontal: -14, marginBottom: 8 }}
    />
    {!!error && <ErrorCard error={error} />}
    {loading ? <CenteredPageLoader /> : visible.length > 0 ? (
      <View style={styles.listFlat}>
        {visible.map((item) => (
          <Pressable
            key={item.id}
            onPress={() => { setMoveModalOpen(false); setSelectedTemplate(item); }}
            style={({ pressed }) => [styles.cleanRow, pressed && { opacity: 0.7 }]}
          >
            <View style={styles.cleanRowBody}>
              <Text numberOfLines={1} style={styles.cleanRowTitle}>{item.name || item.originalFilename}</Text>
              <Text style={styles.cleanSubMeta}>{item.extension.toUpperCase()} · {Math.ceil((item.bytes ?? 0) / 1024)} KB · {date(item.createdAt)}</Text>
              {item.originalFilename !== item.name ? <Text numberOfLines={1} style={styles.cleanSubMeta}>{item.originalFilename}</Text> : null}
            </View>
          </Pressable>
        ))}
      </View>
    ) : <EmptyState text="Chưa có mẫu trong nhóm này." />}
  </ScrollView>
  {canManage ? <HrFab onPress={() => { void upload(); }} label={busy ? 'Đang tải...' : 'Tải mẫu'} variant="plain" icon={busy ? <ActivityIndicator color={FILE_UPLOAD_COLOR} /> : <Upload size={24} color={FILE_UPLOAD_COLOR} />} /> : null}
  <FullScreenFormModal
    visible={Boolean(selectedTemplate)}
    title={selectedTemplate?.name || selectedTemplate?.originalFilename || 'Chi tiết mẫu tài liệu'}
    onClose={() => { setSelectedTemplate(null); setMoveModalOpen(false); }}
    menuItems={
      selectedTemplate
        ? [
            {
              key: 'download',
              label: downloadingId === selectedTemplate.id ? 'Đang tải xuống...' : 'Tải xuống',
              icon: <Download size={18} color={colors.primary} />,
              onPress: () => { void downloadTemplate(selectedTemplate); },
            },
            ...(canManage
              ? [
                  {
                    key: 'move',
                    label: 'Chuyển nhóm mẫu',
                    icon: <Files size={18} color="#64748B" />,
                    onPress: () => setMoveModalOpen(true),
                  },
                  {
                    key: 'delete',
                    label: 'Xóa mẫu',
                    icon: <Trash2 size={18} color="#DC2626" />,
                    destructive: true,
                    onPress: () => remove(selectedTemplate),
                  },
                ]
              : []),
          ]
        : undefined
    }
  >
    {selectedTemplate ? (
      <View style={styles.formContent}>
        <View style={styles.budgetTotals}>
          <View>
            <Text style={styles.metaLabel}>Định dạng</Text>
            <Text style={styles.metric}>{selectedTemplate.extension.toUpperCase()}</Text>
          </View>
          <View>
            <Text style={styles.metaLabel}>Dung lượng</Text>
            <Text style={styles.metric}>{Math.ceil((selectedTemplate.bytes ?? 0) / 1024)} KB</Text>
          </View>
        </View>
        <Text style={styles.sectionTitle}>Thông tin mẫu tài liệu</Text>
        <InfoRow label="Tên mẫu" value={selectedTemplate.name || selectedTemplate.originalFilename} />
        <InfoRow label="Tên tệp gốc" value={selectedTemplate.originalFilename} />
        <InfoRow label="Nhóm mẫu" value={templateCategories.find((item) => item.value === category)?.label ?? category} />
        <InfoRow label="Ngày tải lên" value={date(selectedTemplate.createdAt)} />
        {downloadingId === selectedTemplate.id ? (
          <View style={styles.actionRow}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={styles.mutedText}>Đang tải xuống tệp mẫu...</Text>
          </View>
        ) : null}
        {moveModalOpen && canManage ? (
          <Card style={styles.moveCard}>
            <Text style={styles.rowTitle}>Chuyển mẫu sang nhóm</Text>
            <View style={styles.chipWrap}>
              {templateCategories
                .filter((item) => item.value !== category)
                .map((item) => (
                  <Pressable
                    key={item.value}
                    disabled={movingId === selectedTemplate.id}
                    onPress={() => { void move(selectedTemplate, item.value); }}
                    style={[styles.chip, movingId === selectedTemplate.id && styles.disabled]}
                  >
                    <Text style={styles.chipText}>{item.label}</Text>
                  </Pressable>
                ))}
            </View>
            <Pressable onPress={() => setMoveModalOpen(false)} style={styles.cancelButton}>
              <Text style={styles.cancelText}>Đóng</Text>
            </Pressable>
          </Card>
        ) : null}
      </View>
    ) : null}
  </FullScreenFormModal>
  </View>;
}

type CatalogStatus = 'all' | 'active' | 'upcoming' | 'expired' | 'inactive' | 'deleted';
type CatalogSort = 'default' | 'name_asc' | 'name_desc' | 'price_asc' | 'price_desc';
const catalogStatuses: Array<{ value: CatalogStatus; label: string }> = [
  { value: 'all', label: 'Tất cả' }, { value: 'active', label: 'Đang áp dụng' }, { value: 'upcoming', label: 'Chưa hiệu lực' }, { value: 'expired', label: 'Hết hiệu lực' }, { value: 'inactive', label: 'Ngừng áp dụng' }, { value: 'deleted', label: 'Đã xóa' },
];
const catalogSortOptions: Array<{ value: CatalogSort; label: string }> = [
  { value: 'default', label: 'Mặc định' }, { value: 'name_asc', label: 'Tên A → Z' }, { value: 'name_desc', label: 'Tên Z → A' }, { value: 'price_asc', label: 'Giá thấp đến cao' }, { value: 'price_desc', label: 'Giá cao đến thấp' },
];
function catalogStatusKey(item: CatalogItem, currentDate: string): CatalogStatus {
  if (item.deletedAt) return 'deleted';
  if (!item.active) return 'inactive';
  if (item.effectiveFrom && item.effectiveFrom > currentDate) return 'upcoming';
  if (item.effectiveTo && item.effectiveTo < currentDate) return 'expired';
  return 'active';
}
function catalogStatusLabel(item: CatalogItem, currentDate: string) {
  return catalogStatuses.find((entry) => entry.value === catalogStatusKey(item, currentDate))?.label ?? 'Đang áp dụng';
}
function excelColumn(index: number) {
  let label = '';
  for (let current = index; current >= 0; current = Math.floor(current / 26) - 1) label = String.fromCharCode((current % 26) + 65) + label;
  return label;
}
function xmlText(value: unknown) {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}
function makeCatalogWorkbook(rows: Array<Record<string, string | number>>, headers: string[]) {
  const table = [headers, ...rows.map((row) => headers.map((header) => row[header] ?? ''))];
  const columnWidths = headers.map((header) => Math.min(Math.max(header.length, ...rows.slice(0, 200).map((row) => String(row[header] ?? '').length)) + 2, 50));
  const columns = `<cols>${columnWidths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`).join('')}</cols>`;
  const sheetRows = table.map((row, rowIndex) => `<row r="${rowIndex + 1}">${row.map((value, columnIndex) => {
    const cellRef = `${excelColumn(columnIndex)}${rowIndex + 1}`;
    return typeof value === 'number' && Number.isFinite(value)
      ? `<c r="${cellRef}"><v>${value}</v></c>`
      : `<c r="${cellRef}" t="inlineStr"><is><t xml:space="preserve">${xmlText(value)}</t></is></c>`;
  }).join('')}</row>`).join('');
  const lastCell = `${excelColumn(Math.max(headers.length - 1, 0))}${table.length}`;
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'),
    '_rels/.rels': strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'),
    'xl/workbook.xml': strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Bảng giá" sheetId="1" r:id="rId1"/></sheets></workbook>'),
    'xl/_rels/workbook.xml.rels': strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'),
    'xl/worksheets/sheet1.xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:${lastCell}"/><sheetViews><sheetView workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/>${columns}<sheetData>${sheetRows}</sheetData><autoFilter ref="A1:${lastCell}"/></worksheet>`),
  };
  return zipSync(files, { level: 6 });
}

export function CatalogPanel({ scope, canManage }: { scope: QuotationScope; canManage: boolean }) {
  const [status, setStatus] = useState<CatalogStatus>('active');
  const [sortBy, setSortBy] = useState<CatalogSort>('default');
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [nextPage, setNextPage] = useState<number | null>(null);
  const [priceLists, setPriceLists] = useState<Array<{ _id: string; originalFilename: string; bytes: number; updatedAt?: string; productCount?: number; skippedRows?: number }>>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [editor, setEditor] = useState<CatalogItem | 'new' | null>(null);
  const [detailItem, setDetailItem] = useState<CatalogItem | null>(null);
  const [duplicateSource, setDuplicateSource] = useState<CatalogItem | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkPriceOpen, setBulkPriceOpen] = useState(false);
  const [pendingImport, setPendingImport] = useState<{ filename: string; file: Blob; sheets: Array<PriceListSheetPreview & { included: boolean; roles: PriceListColumnRole[] }> } | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  const [downloadingPriceList, setDownloadingPriceList] = useState('');
  const [exporting, setExporting] = useState(false);
  const [toolsSheetOpen, setToolsSheetOpen] = useState(false);
  const [bulkSheetOpen, setBulkSheetOpen] = useState(false);

  async function refresh(pull = false) {
    if (pull) setRefreshing(true);
    else setLoading(true);
    setLoadingMore(false);
    try {
      const [catalog, lists] = await Promise.all([listCatalogItemsPage(scope, 1, 'all', true), loadPriceLists(scope)]);
      setItems(catalog.items); setNextPage(catalog.nextPage); setPriceLists(lists); setError(''); setSelectedIds([]);
    } catch (cause) { setError(messageOf(cause)); }
    finally { setLoading(false); setRefreshing(false); }
  }
  useEffect(() => { void refresh(); }, [scope]);

  async function loadMore() {
    if (loading || loadingMore || nextPage === null) return;
    setLoadingMore(true);
    setError('');
    try {
      const result = await listCatalogItemsPage(scope, nextPage, 'all', true);
      setItems((current) => {
        const loadedIds = new Set(current.map((item) => item._id));
        return [...current, ...result.items.filter((item) => !loadedIds.has(item._id))];
      });
      setNextPage(result.nextPage);
    } catch (cause) { setError(messageOf(cause)); }
    finally { setLoadingMore(false); }
  }

  const currentDate = today();
  const activeDetailItem = useMemo(
    () => (detailItem ? items.find((entry) => entry._id === detailItem._id) ?? detailItem : null),
    [detailItem, items],
  );
  const filtered = useMemo(() => {
    let result = items.filter((item) => status === 'deleted' ? Boolean(item.deletedAt) : !item.deletedAt);
    if (status !== 'all') result = result.filter((item) => catalogStatusKey(item, currentDate) === status);
    const query = search.trim().toLocaleLowerCase('vi');
    if (query) result = result.filter((item) => `${item.sku} ${item.name} ${item.description ?? ''} ${item.unit} ${Object.entries(item.attributes ?? {}).flat().join(' ')}`.toLocaleLowerCase('vi').includes(query));
    if (sortBy === 'name_asc') result = [...result].sort((a, b) => a.name.localeCompare(b.name, 'vi'));
    if (sortBy === 'name_desc') result = [...result].sort((a, b) => b.name.localeCompare(a.name, 'vi'));
    if (sortBy === 'price_asc') result = [...result].sort((a, b) => a.price - b.price);
    if (sortBy === 'price_desc') result = [...result].sort((a, b) => b.price - a.price);
    return result;
  }, [currentDate, items, search, sortBy, status]);
  useEffect(() => { setSelectedIds([]); }, [search, sortBy, status]);

  function chooseSort() {
    Alert.alert('Sắp xếp sản phẩm', 'Chọn cách hiển thị bảng giá.', [
      ...catalogSortOptions.map((item) => ({ text: `${sortBy === item.value ? '✓ ' : ''}${item.label}`, onPress: () => setSortBy(item.value) })),
      { text: 'Hủy', style: 'cancel' },
    ]);
  }

  async function exportExcel(selectionOnly = false) {
    if (exporting) return;
    setExporting(true); setError('');
    try {
      const source = selectionOnly ? filtered.filter((item) => selectedIds.includes(item._id)) : await listCatalogItems(scope, 'all', true);
      let exportedProducts = source.filter((item) => status === 'deleted' ? Boolean(item.deletedAt) : !item.deletedAt);
      if (status !== 'all') exportedProducts = exportedProducts.filter((item) => catalogStatusKey(item, currentDate) === status);
      const query = search.trim().toLocaleLowerCase('vi');
      if (query) exportedProducts = exportedProducts.filter((item) => `${item.sku} ${item.name} ${item.description ?? ''} ${item.unit} ${Object.entries(item.attributes ?? {}).flat().join(' ')}`.toLocaleLowerCase('vi').includes(query));
      if (sortBy === 'name_asc') exportedProducts = [...exportedProducts].sort((a, b) => a.name.localeCompare(b.name, 'vi'));
      if (sortBy === 'name_desc') exportedProducts = [...exportedProducts].sort((a, b) => b.name.localeCompare(a.name, 'vi'));
      if (sortBy === 'price_asc') exportedProducts = [...exportedProducts].sort((a, b) => a.price - b.price);
      if (sortBy === 'price_desc') exportedProducts = [...exportedProducts].sort((a, b) => b.price - a.price);
      if (!exportedProducts.length) { showAppAlert({ title: 'Không có sản phẩm', message: 'Không có sản phẩm phù hợp với bộ lọc hiện tại.', tone: 'info' }); return; }
      const attributeKeys = [...new Set(exportedProducts.flatMap((item) => Object.keys(item.attributes ?? {})))];
      const headers = ['Mã hàng', 'Tên sản phẩm', 'Quy cách / mô tả', 'Đơn vị', 'Đơn giá', 'Tiền tệ', 'Trạng thái', 'Hiệu lực từ', 'Hiệu lực đến', ...attributeKeys.map((key) => `Thuộc tính: ${key}`)];
      const rows: Array<Record<string, string | number>> = exportedProducts.map((item) => ({
        'Mã hàng': item.sku, 'Tên sản phẩm': item.name, 'Quy cách / mô tả': item.description ?? '', 'Đơn vị': item.unit,
        'Đơn giá': item.price, 'Tiền tệ': item.currency, 'Trạng thái': catalogStatusLabel(item, currentDate),
        'Hiệu lực từ': item.effectiveFrom ?? '', 'Hiệu lực đến': item.effectiveTo ?? '',
        ...Object.fromEntries(attributeKeys.map((key) => [`Thuộc tính: ${key}`, item.attributes?.[key] ?? ''])),
      }));
      const bytes = makeCatalogWorkbook(rows, headers);
      const filename = `bang-gia-${currentDate}${selectionOnly ? '-da-chon' : ''}.xlsx`;
      await saveExport(bytes, filename, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      showAppAlert({ title: 'Đã xuất Excel', message: `${exportedProducts.length} sản phẩm đã được xuất theo bộ lọc hiện tại.`, tone: 'success' });
    } catch (cause) { setError(messageOf(cause)); }
    finally { setExporting(false); }
  }

  async function saveDraft(draft: CatalogDraft) {
    setError('');
    try {
      const parsedAttributes = Object.fromEntries(draft.attributes.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => { const [key, ...value] = line.split('='); return [key.trim(), value.join('=').trim()]; }).filter(([key, value]) => key && value));
      const values = { sku: draft.sku.trim(), name: draft.name.trim(), description: draft.description.trim(), unit: draft.unit.trim(), price: parseVndInput(draft.price), currency: draft.currency.trim().toUpperCase() || 'VND', active: duplicateSource ? false : draft.active, effectiveFrom: draft.effectiveFrom || undefined, effectiveTo: draft.effectiveTo || undefined, attributes: parsedAttributes };
      if (!values.sku || !values.name || !values.unit || !Number.isFinite(values.price) || values.price < 0) throw new Error('Nhập mã, tên, đơn vị và đơn giá hợp lệ.');
      if (duplicateSource) await duplicateCatalogItem(scope, duplicateSource, values);
      else if (editor !== 'new' && editor?._id) await updateCatalogItem(scope, editor, values);
      else await createCatalogItem(scope, values);
      setEditor(null); setDuplicateSource(null); await refresh();
    } catch (cause) { setError(messageOf(cause)); }
  }

  function remove(item: CatalogItem) {
    showHrConfirm({
      title: 'Xóa mềm sản phẩm?',
      message: `${item.sku} · ${item.name} sẽ được chuyển sang mục Đã xóa.`,
      confirmLabel: 'Xóa',
      onConfirm: async () => {
        try {
          await changeCatalogItemState(scope, item, 'delete');
          setDetailItem((current) => (current?._id === item._id ? null : current));
          await refresh();
        } catch (cause) {
          setError(messageOf(cause));
        }
      },
    });
  }

  async function toggleActive(item: CatalogItem) {
    try { await updateCatalogItem(scope, item, { active: !item.active }); await refresh(); }
    catch (cause) { setError(messageOf(cause)); }
  }

  async function restore(item: CatalogItem) {
    try {
      await changeCatalogItemState(scope, item, 'restore');
      setDetailItem((current) => (current?._id === item._id ? null : current));
      await refresh();
    }
    catch (cause) { setError(messageOf(cause)); }
  }

  async function runBulkAction(action: 'activate' | 'deactivate' | 'delete' | 'restore' | 'price', adjustment?: { mode: 'amount' | 'percent'; value: number }) {
    const selected = filtered.filter((item) => selectedIds.includes(item._id));
    if (!selected.length) return;
    setBulkBusy(true); setError('');
    try {
      const preview = await previewCatalogBulk(scope, action, selected, adjustment);
      const changes = preview.rows.slice(0, 4).map((row) => `${row.sku}: ${money(Number(row.before.price), row.currency)} → ${money(Number(row.after.price), row.currency)}`).join('\n');
      const labels = { activate: 'sẽ được kích hoạt', deactivate: 'sẽ ngừng áp dụng', delete: 'sẽ chuyển vào mục đã xóa', restore: 'sẽ được khôi phục', price: 'sẽ được điều chỉnh giá' };
      setBulkBusy(false);
      showHrConfirm({
        title: 'Xem trước thao tác',
        message: `${preview.rows.length} sản phẩm ${labels[action]}.${changes ? `\n\n${changes}${preview.rows.length > 4 ? '\n…' : ''}` : ''}`,
        confirmLabel: 'Áp dụng',
        destructive: action === 'delete',
        onConfirm: async () => {
          setBulkBusy(true);
          try {
            await applyCatalogBulk(scope, action, selected, preview.previewHash, adjustment);
            await refresh();
            showAppAlert({ title: 'Đã cập nhật bảng giá', message: `${selected.length} sản phẩm đã được cập nhật.`, tone: 'success' });
          } catch (cause) {
            setError(messageOf(cause));
          } finally {
            setBulkBusy(false);
          }
        },
      });
    } catch (cause) { setError(messageOf(cause)); setBulkBusy(false); }
  }

  async function choosePriceList() {
    if (!canManage || importBusy) return;
    try {
      const picked = await withAppLockSuspended(() => DocumentPicker.getDocumentAsync({ type: ['text/csv', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-excel'], copyToCacheDirectory: true }));
      if (picked.canceled) return;
      const asset = picked.assets[0];
      if (!asset || (asset.size && asset.size > 5 * 1024 * 1024) || !/\.(csv|xlsx|xls)$/i.test(asset?.name ?? '')) { showAppAlert({ title: 'File bảng giá không hợp lệ', message: 'Chọn file CSV, XLSX hoặc XLS tối đa 5 MB.', tone: 'danger' }); return; }
      setImportBusy(true); setError('');
      const blob = await fetch(asset.uri).then((response) => response.blob());
      const result = await previewPriceList(scope, blob, asset.name);
      const sheets = result.preview.sheets.map((sheet) => {
        const header = sheet.headerRows.find((row) => row.row === sheet.headerRow);
        const roles = header?.roles ?? [];
        return { ...sheet, roles, included: roles.includes('name') && roles.includes('price') };
      });
      if (!sheets.length) throw new Error('Không tìm thấy sheet có thể nhập trong file này.');
      setPendingImport({ filename: asset.name, file: blob, sheets });
    } catch (cause) { setError(messageOf(cause)); }
    finally { setImportBusy(false); }
  }

  async function downloadPriceList(file: { _id: string; originalFilename: string }) {
    setDownloadingPriceList(file._id); setError('');
    try { const blob = await downloadPriceListFile(scope, file._id); await saveExport(blob, file.originalFilename, blob.type); }
    catch (cause) { setError(messageOf(cause)); }
    finally { setDownloadingPriceList(''); }
  }

  function updateImportSheet(sheetName: string, update: (sheet: PriceListSheetPreview & { included: boolean; roles: PriceListColumnRole[] }) => PriceListSheetPreview & { included: boolean; roles: PriceListColumnRole[] }) {
    setPendingImport((current) => current ? { ...current, sheets: current.sheets.map((sheet) => sheet.sheet === sheetName ? update(sheet) : sheet) } : current);
  }

  async function confirmPriceListImport() {
    if (!pendingImport || importBusy || !canManage) return;
    const selected = pendingImport.sheets.filter((sheet) => sheet.included);
    if (!selected.length || selected.some((sheet) => {
      const requiredRoles = sheet.roles.filter((role) => role === 'name' || role === 'price');
      const uniqueRoles = sheet.roles.filter((role) => role !== 'attribute' && role !== 'ignore');
      return requiredRoles.filter((role) => role === 'name').length !== 1 || requiredRoles.filter((role) => role === 'price').length !== 1 || new Set(uniqueRoles).size !== uniqueRoles.length || sheet.roles.filter((role) => role === 'attribute').length > 50;
    })) { showAppAlert({ title: 'Cần ghép cột bảng giá', message: 'Chọn ít nhất một sheet, ghép đúng một cột tên và đơn giá; mỗi cột dữ liệu chỉ dùng một lần.', tone: 'info' }); return; }
    setImportBusy(true); setError('');
    try {
      const result = await importPriceList(scope, pendingImport.file, pendingImport.filename, selected.map((sheet) => ({ sheet: sheet.sheet, headerRow: sheet.headerRow, roles: sheet.roles })));
      setPendingImport(null);
      await refresh();
      showAppAlert({ title: 'Đã nhập bảng giá', message: `Thêm ${result.imported.inserted}, cập nhật ${result.imported.updated}${result.imported.skippedRows ? `, bỏ qua ${result.imported.skippedRows} dòng` : ''}.`, tone: 'success' });
    } catch (cause) { setError(messageOf(cause)); }
    finally { setImportBusy(false); }
  }

  const insets = useSafeAreaInsets();
  const bottomPad = Math.max(insets.bottom, 20) + 84;
  const sheetBottomPad = Math.max(insets.bottom, 16) + 12;
  return <View style={styles.container}><ScrollView contentContainerStyle={[styles.pageContent, { paddingBottom: bottomPad }]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { void refresh(true); }} tintColor={colors.primary} colors={[colors.primary]} />}>
    <View style={styles.searchRow}>
      <View style={styles.searchBox}>
        <Search size={16} strokeWidth={1.6} color="#94A3B8" />
        <TextInput value={search} onChangeText={setSearch} style={styles.searchInput} placeholder="Tìm mã, tên, đơn vị, mô tả..." placeholderTextColor="#94A3B8" />
        {search ? <Pressable onPress={() => setSearch('')} hitSlop={8}><X size={14} color="#94A3B8" /></Pressable> : null}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Sắp xếp và nhập xuất Excel"
        onPress={() => setToolsSheetOpen(true)}
        style={({ pressed }) => [styles.searchIconBtn, sortBy !== 'default' && styles.searchIconBtnActive, pressed && { opacity: 0.7 }]}
      >
        <ArrowDownWideNarrow size={18} strokeWidth={1.7} color={sortBy !== 'default' ? colors.primary : colors.ink} />
      </Pressable>
    </View>
    <CenteringChipBar
      items={catalogStatuses.map((item) => ({ key: item.value, label: item.label }))}
      activeKey={status}
      onSelect={(key) => setStatus(key as CatalogStatus)}
      style={{ marginHorizontal: -14, marginBottom: canManage && filtered.length > 0 ? 0 : 8 }}
    />
    {canManage && filtered.length > 0 ? (() => {
      const filteredIds = filtered.map((item) => item._id);
      const allSelected = filteredIds.length > 0 && filteredIds.every((id) => selectedIds.includes(id));
      return (
        <View style={styles.pageSelectBar}>
          <Pressable
            disabled={loading || loadingMore}
            onPress={() => {
              if (allSelected) { setSelectedIds((current) => current.filter((id) => !filteredIds.includes(id))); return; }
              const nextIds = [...selectedIds, ...filteredIds.filter((id) => !selectedIds.includes(id))];
              if (nextIds.length > 200) { showAppAlert({ title: 'Giới hạn chọn sản phẩm', message: 'Có thể chọn tối đa 200 sản phẩm cho mỗi thao tác.', tone: 'info' }); return; }
              setSelectedIds(nextIds);
            }}
            hitSlop={6}
            style={({ pressed }) => [styles.pageSelectLeft, pressed && { opacity: 0.7 }]}
          >
            <View style={[styles.checkbox, allSelected && styles.checkboxActive]}>
              {allSelected ? <Check size={12} color={colors.white} /> : null}
            </View>
            <Text style={styles.selectAllText}>
              {allSelected ? 'Bỏ chọn hết' : 'Chọn hết'}
              {selectedIds.length > 0 ? ` (${selectedIds.length})` : ''}
            </Text>
          </Pressable>
          {selectedIds.length > 0 ? (
            <Pressable onPress={() => setBulkSheetOpen(true)} hitSlop={8} style={({ pressed }) => [pressed && { opacity: 0.7 }]}>
              <Text style={styles.bulkActionTrigger}>Thao tác</Text>
            </Pressable>
          ) : null}
        </View>
      );
    })() : null}
    {!!error && <ErrorCard error={error} />}
    {loading ? <CenteredPageLoader /> : filtered.length > 0 ? (
      <View style={styles.listFlat}>
        {filtered.map((item) => (
          <View key={item._id} style={styles.cleanRow}>
            {canManage && <Pressable onPress={() => { if (selectedIds.includes(item._id)) setSelectedIds((ids) => ids.filter((id) => id !== item._id)); else if (selectedIds.length >= 200) showAppAlert({ title: 'Giới hạn chọn sản phẩm', message: 'Có thể chọn tối đa 200 sản phẩm cho mỗi thao tác.', tone: 'info' }); else setSelectedIds((ids) => [...ids, item._id]); }} style={[styles.checkbox, selectedIds.includes(item._id) && styles.checkboxActive, { marginTop: 2 }]}>{selectedIds.includes(item._id) && <Check size={12} color={colors.white} />}</Pressable>}
            <Pressable onPress={() => setDetailItem(item)} style={styles.cleanRowBody}>
              <Text style={styles.cleanRowTitle}>{item.name}</Text>
              <Text style={styles.cleanSubMeta}>{item.sku} · {item.unit} · <Text style={styles.cleanRowMoney}>{money(item.price, item.currency)}</Text></Text>
              {Boolean(Object.keys(item.attributes ?? {}).length) && <Text numberOfLines={2} style={styles.cleanSubMeta}>{Object.entries(item.attributes ?? {}).map(([key, value]) => `${key}: ${value}`).join(' · ')}</Text>}
            </Pressable>
          </View>
        ))}
      </View>
    ) : <EmptyState text={nextPage !== null ? 'Chưa tìm thấy sản phẩm trong phần đã tải. Hãy tải thêm để tìm tiếp.' : 'Không có sản phẩm trong nhóm này.'} />}
    {!loading && nextPage !== null && <View style={styles.catalogPagination}>
      <Text style={styles.mutedText}>Đã tải {items.length} sản phẩm</Text>
      <Pressable disabled={loadingMore} onPress={() => { void loadMore(); }} style={[styles.secondaryButton, loadingMore && styles.disabled]}>{loadingMore ? <ActivityIndicator size="small" color={colors.primary} /> : <Plus size={14} color={colors.primary} />}<Text style={styles.secondaryText}>{loadingMore ? 'Đang tải...' : `Tải thêm ${CATALOG_PAGE_SIZE}`}</Text></Pressable>
    </View>}
  </ScrollView>
  {canManage ? <HrFab onPress={() => { setDuplicateSource(null); setEditor('new'); }} label="Thêm sản phẩm" /> : null}
  <Modal visible={toolsSheetOpen} transparent statusBarTranslucent animationType="slide" onRequestClose={() => setToolsSheetOpen(false)}>
    <Pressable style={styles.sheetBackdrop} onPress={() => setToolsSheetOpen(false)}>
      <Pressable style={[styles.sheetModal, { paddingBottom: sheetBottomPad, maxHeight: '82%' }]} onPress={() => {}}>
        <View style={styles.sheetHandle} />
        <ScrollView showsVerticalScrollIndicator={false}>
          <Text style={styles.sheetSectionLabel}>Sắp xếp bảng giá</Text>
          {catalogSortOptions.map((option) => {
            const active = sortBy === option.value;
            return (
              <Pressable
                key={option.value}
                onPress={() => { setSortBy(option.value); setToolsSheetOpen(false); }}
                style={({ pressed }) => [styles.sheetRow, active && styles.sheetRowActive, pressed && { opacity: 0.75 }]}
              >
                <Text style={[styles.sheetRowText, active && styles.sheetRowTextActive]}>{option.label}</Text>
                {active ? <Check size={17} strokeWidth={2.2} color={colors.primary} /> : null}
              </Pressable>
            );
          })}
          <View style={styles.sheetDivider} />
          <Text style={styles.sheetSectionLabel}>Tệp Excel</Text>
          <Pressable
            disabled={exporting || loading}
            onPress={() => { setToolsSheetOpen(false); void exportExcel(); }}
            style={({ pressed }) => [styles.sheetActionRow, (exporting || loading) && styles.disabled, pressed && { opacity: 0.75 }]}
          >
            {exporting ? <ActivityIndicator size="small" color={colors.primary} /> : <FileSpreadsheet size={18} strokeWidth={1.7} color={colors.primary} />}
            <Text style={styles.sheetActionText}>{exporting ? 'Đang xuất Excel...' : 'Xuất Excel bảng giá'}</Text>
          </Pressable>
          {canManage ? (
            <Pressable
              disabled={importBusy}
              onPress={() => { setToolsSheetOpen(false); void choosePriceList(); }}
              style={({ pressed }) => [[styles.sheetActionRow, priceLists.length === 0 && styles.sheetActionRowLast, importBusy && styles.disabled, pressed && { opacity: 0.75 }], fileUploadStyles.button]}
            >
              {importBusy ? <ActivityIndicator size="small" color={FILE_UPLOAD_COLOR} /> : <Upload size={18} strokeWidth={1.7} color={FILE_UPLOAD_COLOR} />}
              <Text style={[styles.sheetActionText, fileUploadStyles.text]}>{importBusy ? 'Đang đọc tệp bảng giá...' : 'Nhập từ Excel / CSV'}</Text>
            </Pressable>
          ) : null}
          {priceLists.length > 0 ? (
            <>
              <View style={styles.sheetDivider} />
              <Text style={styles.sheetSectionLabel}>Bảng giá đã nạp ({priceLists.length})</Text>
              {priceLists.map((file, idx) => (
                <View key={file._id} style={[styles.sheetActionRow, idx === priceLists.length - 1 && styles.sheetActionRowLast]}>
                  <View style={styles.cleanRowBody}>
                    <Text numberOfLines={1} style={styles.sheetActionText}>{file.originalFilename}</Text>
                    <Text style={styles.cleanSubMeta}>
                      {date(file.updatedAt)} · {Math.ceil(file.bytes / 1024)} KB{file.productCount !== undefined ? ` · ${file.productCount} sản phẩm` : ''}
                    </Text>
                  </View>
                  <Pressable disabled={downloadingPriceList === file._id} onPress={() => { void downloadPriceList(file); }} style={styles.iconButton}>
                    {downloadingPriceList === file._id ? <ActivityIndicator size="small" color={colors.primary} /> : <Download size={17} color={colors.primary} />}
                  </Pressable>
                </View>
              ))}
            </>
          ) : null}
        </ScrollView>
      </Pressable>
    </Pressable>
  </Modal>
  <Modal visible={bulkSheetOpen && selectedIds.length > 0} transparent statusBarTranslucent animationType="slide" onRequestClose={() => setBulkSheetOpen(false)}>
    <Pressable style={styles.sheetBackdrop} onPress={() => setBulkSheetOpen(false)}>
      <Pressable style={[styles.sheetModal, { paddingBottom: sheetBottomPad }]} onPress={() => {}}>
        <View style={styles.sheetHandle} />
        <Text style={styles.sheetSectionLabel}>Thao tác cho {selectedIds.length} sản phẩm đã chọn</Text>
        <Pressable
          disabled={exporting || !filtered.some((item) => selectedIds.includes(item._id))}
          onPress={() => { setBulkSheetOpen(false); void exportExcel(true); }}
          style={({ pressed }) => [styles.sheetActionRow, (exporting || !filtered.some((item) => selectedIds.includes(item._id))) && styles.disabled, pressed && { opacity: 0.75 }]}
        >
          <FileSpreadsheet size={18} strokeWidth={1.7} color={colors.primary} />
          <Text style={styles.sheetActionText}>Xuất Excel đã chọn</Text>
        </Pressable>
        {status === 'deleted' ? (
          <Pressable
            disabled={bulkBusy}
            onPress={() => { setBulkSheetOpen(false); void runBulkAction('restore'); }}
            style={({ pressed }) => [styles.sheetActionRow, styles.sheetActionRowLast, bulkBusy && styles.disabled, pressed && { opacity: 0.75 }]}
          >
            <RefreshCw size={18} strokeWidth={1.7} color={colors.primary} />
            <Text style={styles.sheetActionText}>Khôi phục sản phẩm</Text>
          </Pressable>
        ) : (
          <>
            <Pressable
              disabled={bulkBusy}
              onPress={() => { setBulkSheetOpen(false); void runBulkAction('activate'); }}
              style={({ pressed }) => [styles.sheetActionRow, bulkBusy && styles.disabled, pressed && { opacity: 0.75 }]}
            >
              <Check size={18} strokeWidth={1.7} color="#16885A" />
              <Text style={styles.sheetActionText}>Kích hoạt</Text>
            </Pressable>
            <Pressable
              disabled={bulkBusy}
              onPress={() => { setBulkSheetOpen(false); void runBulkAction('deactivate'); }}
              style={({ pressed }) => [styles.sheetActionRow, bulkBusy && styles.disabled, pressed && { opacity: 0.75 }]}
            >
              <X size={18} strokeWidth={1.7} color="#64748B" />
              <Text style={styles.sheetActionText}>Ngừng áp dụng</Text>
            </Pressable>
            <Pressable
              disabled={bulkBusy}
              onPress={() => { setBulkSheetOpen(false); setBulkPriceOpen(true); }}
              style={({ pressed }) => [styles.sheetActionRow, bulkBusy && styles.disabled, pressed && { opacity: 0.75 }]}
            >
              <CircleDollarSign size={18} strokeWidth={1.7} color={colors.primary} />
              <Text style={styles.sheetActionText}>Điều chỉnh giá hàng loạt</Text>
            </Pressable>
            <Pressable
              disabled={bulkBusy}
              onPress={() => { setBulkSheetOpen(false); void runBulkAction('delete'); }}
              style={({ pressed }) => [styles.sheetActionRow, styles.sheetActionRowLast, bulkBusy && styles.disabled, pressed && { opacity: 0.75 }]}
            >
              <Trash2 size={18} strokeWidth={1.7} color="#DC2626" />
              <Text style={[styles.sheetActionText, styles.dangerText]}>Xóa ({selectedIds.length})</Text>
            </Pressable>
          </>
        )}
      </Pressable>
    </Pressable>
  </Modal>
  {pendingImport && <PriceListImportSheet pending={pendingImport} busy={importBusy} error={error} onClose={() => { if (!importBusy) setPendingImport(null); }} onUpdate={updateImportSheet} onConfirm={() => { void confirmPriceListImport(); }} />}
  <BulkPriceAdjustmentSheet visible={bulkPriceOpen} busy={bulkBusy} onClose={() => setBulkPriceOpen(false)} onApply={(adjustment) => { setBulkPriceOpen(false); void runBulkAction('price', adjustment); }} />
  <FullScreenFormModal
    visible={Boolean(activeDetailItem) && editor === null}
    title={activeDetailItem?.name || 'Chi tiết sản phẩm'}
    onClose={() => setDetailItem(null)}
    menuItems={
      activeDetailItem && canManage
        ? activeDetailItem.deletedAt
          ? [
              {
                key: 'restore',
                label: 'Khôi phục sản phẩm',
                icon: <RefreshCw size={18} color={colors.primary} />,
                onPress: () => { void restore(activeDetailItem); },
              },
            ]
          : [
              {
                key: 'edit',
                label: 'Chỉnh sửa',
                icon: <Pencil size={18} color={colors.ink} />,
                onPress: () => { setDuplicateSource(null); setEditor(activeDetailItem); },
              },
              {
                key: 'toggle',
                label: activeDetailItem.active ? 'Ngừng áp dụng' : 'Kích hoạt',
                icon: <BadgeCheck size={18} color={activeDetailItem.active ? '#64748B' : '#16885A'} />,
                onPress: () => { void toggleActive(activeDetailItem); },
              },
              {
                key: 'duplicate',
                label: 'Nhân bản',
                icon: <Files size={18} color={colors.primary} />,
                onPress: () => { setDetailItem(null); setDuplicateSource(activeDetailItem); setEditor('new'); },
              },
              {
                key: 'delete',
                label: 'Xóa sản phẩm',
                icon: <Trash2 size={18} color="#DC2626" />,
                destructive: true,
                onPress: () => remove(activeDetailItem),
              },
            ]
        : undefined
    }
  >
    {activeDetailItem ? (
      <View style={styles.formContent}>
        <View style={styles.budgetTotals}>
          <View>
            <Text style={styles.metaLabel}>Đơn giá</Text>
            <Text style={styles.metric}>{money(activeDetailItem.price, activeDetailItem.currency)}</Text>
          </View>
          <View>
            <Text style={styles.metaLabel}>Đơn vị</Text>
            <Text style={styles.metric}>{activeDetailItem.unit}</Text>
          </View>
          <StatusPill
            label={catalogStatusLabel(activeDetailItem, currentDate)}
            complete={catalogStatusKey(activeDetailItem, currentDate) === 'active'}
          />
        </View>
        <Text style={styles.sectionTitle}>Thông tin sản phẩm</Text>
        <InfoRow label="Mã SKU" value={activeDetailItem.sku} />
        <InfoRow label="Tên sản phẩm" value={activeDetailItem.name} />
        <InfoRow label="Mô tả" value={activeDetailItem.description ?? ''} />
        <InfoRow label="Đơn vị" value={activeDetailItem.unit} />
        <InfoRow label="Đơn giá" value={`${money(activeDetailItem.price, activeDetailItem.currency)} (${activeDetailItem.currency})`} />
        <InfoRow label="Hiệu lực từ" value={activeDetailItem.effectiveFrom ? date(activeDetailItem.effectiveFrom) : 'Ngay lập tức'} />
        <InfoRow label="Hiệu lực đến" value={activeDetailItem.effectiveTo ? date(activeDetailItem.effectiveTo) : 'Không thời hạn'} />
        {Object.keys(activeDetailItem.attributes ?? {}).length > 0 ? (
          <View style={styles.subSection}>
            <Text style={styles.sectionTitle}>Thuộc tính mở rộng</Text>
            {Object.entries(activeDetailItem.attributes ?? {}).map(([key, value]) => (
              <InfoRow key={key} label={key} value={value} />
            ))}
          </View>
        ) : null}
      </View>
    ) : null}
  </FullScreenFormModal>
  <CatalogEditor visible={editor !== null} item={editor !== 'new' ? editor : null} duplicate={duplicateSource} onClose={() => { setEditor(null); setDuplicateSource(null); }} onSave={saveDraft} />
  </View>;
}

const priceListRoleLabels: Array<{ value: PriceListColumnRole; label: string }> = [
  { value: 'ignore', label: 'Bỏ qua' }, { value: 'sku', label: 'Mã hàng' }, { value: 'name', label: 'Tên sản phẩm' },
  { value: 'unit', label: 'Đơn vị' }, { value: 'price', label: 'Đơn giá' }, { value: 'currency', label: 'Tiền tệ' },
  { value: 'description', label: 'Mô tả' }, { value: 'effectiveFrom', label: 'Hiệu lực từ' },
  { value: 'effectiveTo', label: 'Hiệu lực đến' }, { value: 'attribute', label: 'Thuộc tính riêng' },
];

function PriceListImportSheet({ pending, busy, error, onClose, onUpdate, onConfirm }: {
  pending: { filename: string; file: Blob; sheets: Array<PriceListSheetPreview & { included: boolean; roles: PriceListColumnRole[] }> };
  busy: boolean;
  error: string;
  onClose: () => void;
  onUpdate: (sheetName: string, update: (sheet: PriceListSheetPreview & { included: boolean; roles: PriceListColumnRole[] }) => PriceListSheetPreview & { included: boolean; roles: PriceListColumnRole[] }) => void;
  onConfirm: () => void;
}) {
  return <FullScreenFormModal visible title="Nhập bảng giá" onClose={() => { if (!busy) onClose(); }}><View style={styles.formContent}>
    <Text style={styles.sheetSubtitle}>{pending.filename}</Text>
    <Text style={styles.mutedText}>Chọn sheet, dòng tiêu đề và ghép cột trước khi ghi sản phẩm vào bảng giá.</Text>
    {pending.sheets.map((sheet) => {
      const header = sheet.headerRows.find((row) => row.row === sheet.headerRow);
      const samples = sheet.rows.filter((row) => row.row > sheet.headerRow).slice(0, 2);
      return <Card key={sheet.sheet} style={styles.importSheetCard}>
        <Pressable onPress={() => onUpdate(sheet.sheet, (current) => ({ ...current, included: !current.included }))} style={styles.workflowTop}><View style={[styles.checkbox, sheet.included && styles.checkboxActive]}>{sheet.included && <Check size={12} color={colors.white} />}</View><View style={styles.rowCopy}><Text style={styles.rowTitle}>{sheet.sheet}</Text><Text style={styles.mutedText}>{sheet.rows.length} dòng · tiêu đề dòng {sheet.headerRow}</Text></View></Pressable>
        <Text style={styles.fieldLabel}>Dòng tiêu đề</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>{sheet.headerRows.map((row) => <Pressable key={row.row} onPress={() => onUpdate(sheet.sheet, (current) => ({ ...current, headerRow: row.row, roles: row.roles, included: current.included || (row.roles.includes('name') && row.roles.includes('price')) }))} style={[styles.chip, sheet.headerRow === row.row && styles.chipActive]}><Text style={[styles.chipText, sheet.headerRow === row.row && styles.chipTextActive]}>Dòng {row.row}: {row.cells.filter(Boolean).join(' · ').slice(0, 50)}</Text></Pressable>)}</ScrollView>
        {header?.cells.map((cell, index) => <View key={`${index}-${cell}`} style={styles.mappingColumn}><Text numberOfLines={2} style={styles.rowTitle}>{cell || `Cột ${index + 1}`}</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.roleOptions}>{priceListRoleLabels.map((role) => <Pressable key={role.value} onPress={() => onUpdate(sheet.sheet, (current) => ({ ...current, roles: current.roles.map((value, roleIndex) => roleIndex === index ? role.value : value) }))} style={[styles.chip, sheet.roles[index] === role.value && styles.chipActive]}><Text style={[styles.chipText, sheet.roles[index] === role.value && styles.chipTextActive]}>{role.label}</Text></Pressable>)}</ScrollView></View>)}
        {!!samples.length && <View style={styles.subSection}><Text style={styles.fieldLabel}>Dữ liệu mẫu</Text>{samples.map((row) => <Text key={row.row} style={styles.mutedText}>{row.cells.map((cell, index) => sheet.roles[index] === 'ignore' ? '' : `${header?.cells[index] || `Cột ${index + 1}`}: ${cell}`).filter(Boolean).join(' · ')}</Text>)}</View>}
      </Card>;
    })}
    {!!error && <ErrorCard error={error} />}
    <View style={styles.modalActions}><Pressable disabled={busy} onPress={onClose} style={styles.cancelButton}><Text style={styles.cancelText}>Hủy</Text></Pressable><Pressable disabled={busy} onPress={onConfirm} style={[styles.primaryButton, busy && styles.disabled, fileUploadStyles.button]}>{busy ? <ActivityIndicator size="small" color={FILE_UPLOAD_COLOR} /> : <Check size={15} color={FILE_UPLOAD_COLOR} />}<Text style={[styles.primaryText, fileUploadStyles.text]}>{busy ? 'Đang nhập...' : 'Xác nhận nhập'}</Text></Pressable></View>
  </View></FullScreenFormModal>;
}

function BulkPriceAdjustmentSheet({ visible, busy, onClose, onApply }: {
  visible: boolean;
  busy: boolean;
  onClose: () => void;
  onApply: (adjustment: { mode: 'amount' | 'percent'; value: number }) => void;
}) {
  const [mode, setMode] = useState<'amount' | 'percent'>('percent');
  const [direction, setDirection] = useState<1 | -1>(1);
  const [value, setValue] = useState('');
  const amount = Number(value);
  const valid = value.trim() !== '' && Number.isFinite(amount) && amount >= 0 && (mode !== 'percent' || amount <= 100);
  return <FullScreenFormModal visible={visible} title="Điều chỉnh giá hàng loạt" onClose={() => { if (!busy) onClose(); }}><View style={styles.formContent}>
    <Text style={styles.mutedText}>Xem trước từng sản phẩm trước khi áp dụng thay đổi.</Text>
    <Text style={styles.fieldLabel}>Hướng điều chỉnh</Text><View style={styles.chipWrap}><Pressable onPress={() => setDirection(1)} style={[styles.chip, direction === 1 && styles.chipActive]}><Text style={[styles.chipText, direction === 1 && styles.chipTextActive]}>Tăng giá</Text></Pressable><Pressable onPress={() => setDirection(-1)} style={[styles.chip, direction === -1 && styles.chipActive]}><Text style={[styles.chipText, direction === -1 && styles.chipTextActive]}>Giảm giá</Text></Pressable></View>
    <Text style={styles.fieldLabel}>Cách tính</Text><View style={styles.chipWrap}><Pressable onPress={() => setMode('percent')} style={[styles.chip, mode === 'percent' && styles.chipActive]}><Text style={[styles.chipText, mode === 'percent' && styles.chipTextActive]}>Theo phần trăm (%)</Text></Pressable><Pressable onPress={() => setMode('amount')} style={[styles.chip, mode === 'amount' && styles.chipActive]}><Text style={[styles.chipText, mode === 'amount' && styles.chipTextActive]}>Theo số tiền</Text></Pressable></View>
    <Field label={mode === 'percent' ? 'Mức điều chỉnh (0–100%)' : 'Mức điều chỉnh'} value={value} onChangeText={setValue} keyboardType="decimal-pad" />
    <View style={styles.modalActions}><Pressable disabled={busy} onPress={onClose} style={styles.cancelButton}><Text style={styles.cancelText}>Hủy</Text></Pressable><Pressable disabled={busy || !valid} onPress={() => onApply({ mode, value: direction * amount })} style={[styles.primaryButton, (busy || !valid) && styles.disabled]}>{busy ? <ActivityIndicator size="small" color={colors.white} /> : <Check size={15} color={colors.white} />}<Text style={styles.primaryText}>Xem trước thay đổi</Text></Pressable></View>
  </View></FullScreenFormModal>;
}

type CatalogDraft = { sku: string; name: string; description: string; unit: string; price: string; currency: string; active: boolean; effectiveFrom: string; effectiveTo: string; attributes: string };

function CatalogEditor({ visible, item, duplicate, onClose, onSave }: { visible: boolean; item: CatalogItem | null; duplicate: CatalogItem | null; onClose: () => void; onSave: (draft: CatalogDraft) => Promise<void> }) {
  const [draft, setDraft] = useState<CatalogDraft>({ sku: '', name: '', description: '', unit: '', price: '', currency: 'VND', active: true, effectiveFrom: '', effectiveTo: '', attributes: '' });
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    const source = item ?? duplicate;
    setDraft(source ? { sku: duplicate ? `${source.sku}-COPY` : source.sku, name: duplicate ? `${source.name} (bản sao)` : source.name, description: source.description ?? '', unit: source.unit, price: formatVndInput(source.price), currency: source.currency, active: source.active, effectiveFrom: source.effectiveFrom ?? '', effectiveTo: source.effectiveTo ?? '', attributes: Object.entries(source.attributes ?? {}).map(([key, value]) => `${key}=${value}`).join('\n') } : { sku: '', name: '', description: '', unit: '', price: '', currency: 'VND', active: true, effectiveFrom: '', effectiveTo: '', attributes: '' });
  }, [item, duplicate, visible]);
  function update<K extends keyof CatalogDraft>(key: K, value: CatalogDraft[K]) { setDraft((current) => ({ ...current, [key]: value })); }
  async function submit() { setSaving(true); try { await onSave(draft); } finally { setSaving(false); } }
  return (
    <FullScreenFormModal
      visible={visible}
      title={duplicate ? 'Nhân bản sản phẩm' : item ? 'Sửa sản phẩm' : 'Thêm sản phẩm'}
      cancelLabel="Hủy"
      onSave={() => { void submit(); }}
      saveLabel="Lưu"
      saving={saving}
      onClose={() => { if (!saving) onClose(); }}
    >
      <View style={{ paddingBottom: 16 }}>
        <HrFormSectionTitle title="Thông tin sản phẩm" />
        <HrFormInputRow
          label="Mã SKU *"
          value={draft.sku}
          onChangeText={(value) => update('sku', value)}
          placeholder="Nhập mã SKU"
          autoCapitalize="characters"
        />
        <HrFormInputRow
          label="Tên sản phẩm *"
          value={draft.name}
          onChangeText={(value) => update('name', value)}
          placeholder="Nhập tên sản phẩm"
        />
        <HrFormInputRow
          label="Mô tả"
          value={draft.description}
          onChangeText={(value) => update('description', value)}
          placeholder="Nhập mô tả sản phẩm"
          multiline
          last
        />

        <HrFormSectionTitle title="Đơn giá & hiệu lực" style={{ marginTop: 18 }} />
        <HrFormInputRow
          label="Đơn vị *"
          value={draft.unit}
          onChangeText={(value) => update('unit', value)}
          placeholder="Ví dụ: cái, m, bộ"
        />
        <HrFormInputRow
          label="Đơn giá (VND) *"
          value={draft.price}
          onChangeText={(value) => update('price', formatVndInput(value))}
          placeholder="0"
          keyboardType="number-pad"
        />
        <HrFormInputRow
          label="Tiền tệ"
          value={draft.currency}
          onChangeText={(value) => update('currency', value)}
          placeholder="VND"
          autoCapitalize="characters"
        />
        <HrFormDateRow
          label="Hiệu lực từ"
          mode="date"
          value={draft.effectiveFrom}
          onChange={(value) => update('effectiveFrom', value)}
          allowClear
        />
        <HrFormDateRow
          label="Hiệu lực đến"
          mode="date"
          value={draft.effectiveTo}
          onChange={(value) => update('effectiveTo', value)}
          allowClear
          last
        />

        <HrFormSectionTitle title="Thuộc tính mở rộng" style={{ marginTop: 18 }} />
        <HrFormInputRow
          label="Thuộc tính (mỗi dòng: tên=giá trị)"
          value={draft.attributes}
          onChangeText={(value) => update('attributes', value)}
          placeholder="Ví dụ: bảo hành=12 tháng"
          multiline
          last
        />
      </View>
    </FullScreenFormModal>
  );
}

function normalizeWorkflowSearch(value: string) {
  return value.toLocaleLowerCase('vi').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
}

export function ContractWorkflowPanel({ scope, view, initialQuote, onInitialQuoteHandled, canReadContracts, canReadAcceptances, canReadTemplates, canManage, canManageAcceptance, canUseAi }: { scope: QuotationScope; view: 'contracts' | 'acceptances'; initialQuote?: Quote | null; onInitialQuoteHandled?: () => void; canReadContracts: boolean; canReadAcceptances: boolean; canReadTemplates: boolean; canManage: boolean; canManageAcceptance: boolean; canUseAi: boolean }) {
  const [search, setSearch] = useState('');
  const [contracts, setContracts] = useState<QuotationContract[]>([]);
  const visibleContracts = useMemo(() => {
    const query = normalizeWorkflowSearch(search.trim());
    return contracts.filter((contract) => normalizeWorkflowSearch([
      contract.contractNumber, contract.quoteNumber, contract.customerName,
      contract.customerPhone, contract.customerEmail, contract.projectName,
    ].join(' ')).includes(query));
  }, [contracts, search]);
  const [records, setRecords] = useState<AcceptanceRecord[]>([]);
  const visibleRecords = useMemo(() => {
    const query = normalizeWorkflowSearch(search.trim());
    const matchingContractIds = new Set(visibleContracts.map((contract) => contract._id));
    return records.filter((record) => matchingContractIds.has(record.contractId) || normalizeWorkflowSearch([
      record.acceptanceNumber, record.contractNumber, record.location,
    ].join(' ')).includes(query));
  }, [records, search, visibleContracts]);
  const [approvedQuotes, setApprovedQuotes] = useState<Quote[]>([]);
  const [templates, setTemplates] = useState<QuotationTemplate[]>([]);
  const [acceptanceTemplates, setAcceptanceTemplates] = useState<QuotationTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [preselectedQuoteId, setPreselectedQuoteId] = useState('');
  const [selected, setSelected] = useState<QuotationContract | null>(null);
  const [selectedRecord, setSelectedRecord] = useState<AcceptanceRecord | null>(null);
  const [recordContract, setRecordContract] = useState<QuotationContract | null>(null);
  const [acceptanceContractToCreate, setAcceptanceContractToCreate] = useState<QuotationContract | null>(null);
  const [recordFormOpen, setRecordFormOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [company, setCompany] = useState<CompanyPrefill | null>(null);
  const handledInitialQuote = useRef('');

  async function refresh(pull = false) {
    if (pull) setRefreshing(true);
    else setLoading(true);
    setError('');
    try {
      const [contractList, recordList] = await Promise.all([
        canReadContracts ? listContracts(scope) : Promise.resolve([] as QuotationContract[]),
        canReadAcceptances ? listAcceptanceRecords(scope) : Promise.resolve([] as AcceptanceRecord[]),
      ]);
      setContracts(contractList); setRecords(recordList);
      if (view === 'contracts') {
        const [quotes, docTemplates, acceptTemplates, settlementTemplates] = await Promise.all([
          listQuotes(scope, { kind: 'estimate', status: 'approved', page: 1 }),
          canReadTemplates ? loadDocumentTemplates(scope, 'contract') : Promise.resolve([] as QuotationTemplate[]),
          canReadTemplates ? loadDocumentTemplates(scope, 'acceptance') : Promise.resolve([] as QuotationTemplate[]),
          canReadTemplates ? loadDocumentTemplates(scope, 'settlement') : Promise.resolve([] as QuotationTemplate[]),
        ]);
        setApprovedQuotes(quotes.quotes.filter((quote) => quote.lines.length > 0)); setTemplates(docTemplates);
        setAcceptanceTemplates([...acceptTemplates, ...settlementTemplates]);
      } else {
        const [acceptanceTemplates, settlementTemplates] = await Promise.all([
          canReadTemplates ? loadDocumentTemplates(scope, 'acceptance') : Promise.resolve([] as QuotationTemplate[]),
          canReadTemplates ? loadDocumentTemplates(scope, 'settlement') : Promise.resolve([] as QuotationTemplate[]),
        ]);
        setTemplates([...acceptanceTemplates, ...settlementTemplates]); setAcceptanceTemplates([...acceptanceTemplates, ...settlementTemplates]);
      }
    } catch (cause) { setError(messageOf(cause)); }
    finally { setLoading(false); setRefreshing(false); }
  }
  useEffect(() => { void refresh(); }, [scope, view, canReadContracts, canReadAcceptances, canReadTemplates]);

  useEffect(() => {
    if (view !== 'contracts' || !initialQuote) return;
    setApprovedQuotes((current) => current.some((quote) => quote._id === initialQuote._id) ? current : [initialQuote, ...current]);
    if (loading || handledInitialQuote.current === initialQuote._id) return;
    handledInitialQuote.current = initialQuote._id;
    void getContractPrefill(scope).then((details) => {
      setCompany(details);
      setPreselectedQuoteId(initialQuote._id);
      setCreating(true);
    }).catch((cause) => setError(messageOf(cause))).finally(() => onInitialQuoteHandled?.());
  }, [initialQuote, loading, onInitialQuoteHandled, scope, view]);

  async function openCreateContract() {
    if (!canManage) return;
    try { setPreselectedQuoteId(''); setCompany(await getContractPrefill(scope)); setCreating(true); }
    catch (cause) { setError(messageOf(cause)); }
  }

  async function openContract(id: string) {
    try { setSelected(await getContract(scope, id)); }
    catch (cause) { setError(messageOf(cause)); }
  }

  async function openAcceptanceRecord(id: string) {
    try {
      const detail = await getAcceptanceRecord(scope, id);
      setSelectedRecord(detail.record); setRecordContract(detail.contract);
    } catch (cause) { setError(messageOf(cause)); }
  }

  async function saveContract(form: Record<string, string>, quote: Quote, templateId: string) {
    setBusy(true); setError('');
    try {
      const contract = await createContract(scope, { ...form, quoteId: quote._id, templateId: templateId || undefined, depositAmount: Number(form.depositAmount || 0) });
      try { await queueContractFile(scope, contract._id); } catch (cause) { showAppAlert({ title: 'Đã lưu hợp đồng', message: `Hợp đồng đã được lưu. ${messageOf(cause)}`, tone: 'info' }); }
      setCreating(false); await refresh(); setSelected(await getContract(scope, contract._id));
    } catch (cause) { setError(messageOf(cause)); }
    finally { setBusy(false); }
  }

  async function saveContractDraft(form: ContractForm, contract: QuotationContract) {
    setBusy(true); setError('');
    try { const updated = await updateContract(scope, contract, contractPayload(form)); setSelected(updated); setContracts((items) => items.map((item) => item._id === updated._id ? updated : item)); showAppAlert({ title: 'Đã lưu hợp đồng', message: 'Bản nháp đã được cập nhật.', tone: 'success' }); }
    catch (cause) { setError(messageOf(cause)); }
    finally { setBusy(false); }
  }

  async function signDraft(form: ContractForm, contract: QuotationContract) {
    showHrConfirm({
      title: 'Xác nhận hợp đồng đã ký?',
      message: `${contract.contractNumber} sẽ được khóa nội dung.`,
      confirmLabel: 'Xác nhận đã ký',
      destructive: false,
      tone: 'success',
      onConfirm: async () => {
        setBusy(true); setError('');
        try {
          const saved = await updateContract(scope, contract, contractPayload(form));
          const updated = await signContract(scope, saved, form.signedDate || today());
          try { await queueContractFile(scope, updated._id); }
          catch (cause) { showAppAlert({ title: 'Đã ký hợp đồng', message: messageOf(cause), tone: 'info' }); }
          await refresh();
          setSelected(updated);
        } catch (cause) {
          setError(messageOf(cause));
        } finally {
          setBusy(false);
        }
      },
    });
  }

  async function saveAcceptance(form: AcceptanceForm, contract: QuotationContract, templateId: string) {
    setBusy(true); setError('');
    try {
      const record = await createAcceptanceRecord(scope, { ...form, contractId: contract._id, templateId: templateId || undefined, settlementAmount: Number(form.settlementAmount), amountPaid: Number(form.amountPaid), paymentDueDays: form.paymentDueDays ? Number(form.paymentDueDays) : null, lines: form.lines.map((line) => ({ ...line, acceptedQuantity: Number(line.acceptedQuantity) })) });
      try { await queueAcceptanceFile(scope, record._id); } catch (cause) { showAppAlert({ title: 'Đã lưu nghiệm thu', message: `Biên bản đã được lưu. ${messageOf(cause)}`, tone: 'info' }); }
      setRecordFormOpen(false); setSelected(null); setAcceptanceContractToCreate(null); await refresh(); await openAcceptanceRecord(record._id);
    } catch (cause) { setError(messageOf(cause)); }
    finally { setBusy(false); }
  }

  async function saveAcceptanceDraft(form: AcceptanceForm, record: AcceptanceRecord) {
    setBusy(true); setError('');
    try {
      const updated = await updateAcceptanceRecord(scope, record, acceptancePayload(form));
      setSelectedRecord(updated); setRecords((items) => items.map((item) => item._id === updated._id ? updated : item));
      showAppAlert({ title: 'Đã lưu nghiệm thu', message: 'Bản nháp đã được cập nhật.', tone: 'success' });
    } catch (cause) { setError(messageOf(cause)); }
    finally { setBusy(false); }
  }

  async function completeAcceptance(form: AcceptanceForm, record: AcceptanceRecord) {
    showHrConfirm({
      title: 'Hoàn tất nghiệm thu?',
      message: `${record.acceptanceNumber} sẽ được khóa để đối chiếu.`,
      confirmLabel: 'Hoàn tất',
      destructive: false,
      tone: 'success',
      onConfirm: async () => {
        setBusy(true); setError('');
        try {
          const saved = await updateAcceptanceRecord(scope, record, acceptancePayload(form));
          const completed = await completeAcceptanceRecord(scope, saved);
          setRecords((items) => items.map((item) => item._id === completed._id ? completed : item));
          try { await queueAcceptanceFile(scope, completed._id); }
          catch (cause) { showAppAlert({ title: 'Đã hoàn tất nghiệm thu', message: messageOf(cause), tone: 'info' }); }
          setSelectedRecord(completed);
        } catch (cause) {
          setError(messageOf(cause));
        } finally {
          setBusy(false);
        }
      },
    });
  }

  const signedContractsWithoutRecord = visibleContracts.filter((contract) => contract.status === 'signed' && !records.some((record) => record.contractId === contract._id));
  const createAcceptanceFor = async (contract: QuotationContract) => {
    if (!canManageAcceptance || !canReadContracts) return;
    try {
      const detail = await getContract(scope, contract._id);
      setSelected(null);
      setAcceptanceContractToCreate(detail);
      setRecordFormOpen(true);
    } catch (cause) {
      setError(messageOf(cause));
    }
  };

  const insets = useSafeAreaInsets();
  const bottomPad = Math.max(insets.bottom, 20) + 84;
  return <View style={styles.container}><ScrollView contentContainerStyle={[styles.pageContent, { paddingBottom: bottomPad }]} showsVerticalScrollIndicator={false} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { void refresh(true); }} tintColor={colors.primary} colors={[colors.primary]} />}>
    <View style={styles.searchRow}>
      <View style={[styles.searchBox, { backgroundColor: colors.white }]}>
        <Search size={17} color={colors.muted} />
        <TextInput value={search} onChangeText={setSearch} accessibilityLabel={view === 'contracts' ? 'Tìm kiếm hợp đồng' : 'Tìm kiếm nghiệm thu'} placeholder={view === 'contracts' ? 'Tìm mã hợp đồng, khách hàng, công trình...' : 'Tìm biên bản, khách hàng, địa điểm...'} placeholderTextColor={colors.muted} style={styles.searchInput} returnKeyType="search" />
        {search ? <Pressable onPress={() => setSearch('')} accessibilityRole="button" accessibilityLabel="Xóa tìm kiếm" hitSlop={8} style={styles.clearSearchBtn}><X size={15} color={colors.muted} /></Pressable> : null}
      </View>
    </View>
    {!!error && <ErrorCard error={error} />}
    {loading ? <CenteredPageLoader /> : view === 'contracts' ? (
      visibleContracts.length > 0 ? (
        <View style={styles.listFlat}>
          {visibleContracts.map((contract) => {
            const rawProject = (contract.projectName || '').trim();
            const projectName =
              rawProject && !/^(không có|chưa có|none|n\/a|-)$/i.test(rawProject)
                ? rawProject
                : '';
            return (
              <Pressable key={contract._id} onPress={() => { void openContract(contract._id); }} style={({ pressed }) => [styles.cleanRow, pressed && styles.cleanRowPressed]}>
                <View style={styles.cleanRowBody}>
                  <Text numberOfLines={1} style={styles.cleanTitleLine}>
                    <Text style={styles.cleanRowTitle}>{contract.customerName}</Text>
                  </Text>
                  <Text numberOfLines={1} style={styles.cleanSubMeta}>
                    {projectName ? `${projectName} · ` : ''}
                    <Text style={styles.cleanRowMoney}>{money(contract.total, contract.currency)}</Text>
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      ) : <EmptyState text={search.trim() ? 'Không tìm thấy hợp đồng phù hợp.' : 'Chưa có hợp đồng.'} />
    ) : (
      <>
        {visibleRecords.length > 0 ? (
          <View style={styles.listFlat}>
            {visibleRecords.map((record) => (
              <Pressable key={record._id} onPress={() => { void openAcceptanceRecord(record._id); }} style={({ pressed }) => [styles.cleanRow, pressed && styles.cleanRowPressed]}>
                <View style={styles.cleanRowBody}>
                  <Text numberOfLines={1} style={styles.cleanTitleLine}>
                    <Text style={styles.cleanRowTitle}>{record.acceptanceNumber}</Text>
                  </Text>
                  <Text numberOfLines={1} style={styles.cleanSubMeta}>
                    {date(record.acceptedDate)}{record.location ? ` · ${record.location}` : ''} · <Text style={styles.cleanRowMoney}>{money(record.settlementAmount)}</Text>
                  </Text>
                  <Text style={[styles.cleanStatusText, { color: record.status === 'completed' ? '#16885A' : '#64748B' }]}>
                    {record.status === 'completed' ? 'Hoàn tất' : 'Bản nháp'}
                  </Text>
                </View>
              </Pressable>
            ))}
          </View>
        ) : !(canReadContracts && signedContractsWithoutRecord.length > 0) ? (
          <EmptyState text={search.trim() ? 'Không tìm thấy nghiệm thu phù hợp.' : 'Chưa có biên bản nghiệm thu.'} />
        ) : null}
        {canReadContracts && signedContractsWithoutRecord.length > 0 ? (
          <View style={[styles.subSection, { marginTop: visibleRecords.length > 0 ? 16 : 4 }]}>
            <View style={styles.listFlat}>
              {signedContractsWithoutRecord.map((contract) => (
                <Pressable key={contract._id} onPress={() => { void createAcceptanceFor(contract); }} style={({ pressed }) => [styles.cleanRow, pressed && styles.cleanRowPressed]}>
                  <View style={styles.cleanRowBody}>
                    <Text style={styles.cleanRowTitle}>{contract.customerName}</Text>
                    <Text style={styles.cleanSubMeta}>{money(contract.total, contract.currency)}</Text>
                  </View>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}
      </>
    )}
  </ScrollView>
  {view === 'contracts' && canManage ? <HrFab onPress={() => { void openCreateContract(); }} label="Tạo hợp đồng" /> : null}
  {view === 'acceptances' && canManageAcceptance && signedContractsWithoutRecord.length > 0 ? <HrFab onPress={() => setRecordFormOpen(true)} label="Tạo nghiệm thu" /> : null}

  {view === 'contracts' && <ContractCreateSheet visible={creating} quotes={approvedQuotes} preselectedQuoteId={preselectedQuoteId} templates={templates} company={company} busy={busy} error={error} onClose={() => setCreating(false)} onSave={saveContract} />}
  <AcceptanceCreateSheet visible={recordFormOpen} contracts={signedContractsWithoutRecord} selectedContract={acceptanceContractToCreate ?? (view === 'acceptances' ? selected : null)} templates={acceptanceTemplates.length ? acceptanceTemplates : templates} busy={busy} error={error} onClose={() => { setRecordFormOpen(false); setSelected(null); setAcceptanceContractToCreate(null); }} onSave={saveAcceptance} />
  {view === 'contracts' && selected && <ContractDetailSheet scope={scope} contract={selected} canManage={canManage} canManageAcceptance={canManageAcceptance} canUseAi={canUseAi} busy={busy} error={error} onClose={() => setSelected(null)} onSave={saveContractDraft} onSign={signDraft} onCreateAcceptance={() => createAcceptanceFor(selected)} />}
  {selectedRecord && recordContract && <AcceptanceDetailSheet scope={scope} record={selectedRecord} contract={recordContract} canManage={canManageAcceptance} canUseAi={canUseAi} busy={busy} error={error} onClose={() => { setSelectedRecord(null); setRecordContract(null); }} onSave={saveAcceptanceDraft} onComplete={completeAcceptance} />}
  </View>;
}

function contractPayload(form: ContractForm) {
  return { scope: form.scope ?? '', projectName: form.projectName ?? '', projectAddress: form.projectAddress ?? '', deliverables: form.deliverables ?? '', depositAmount: Number(form.depositAmount || 0), bankDetails: form.bankDetails ?? '', otherTerms: form.otherTerms ?? '', paymentTerms: form.paymentTerms ?? '', deliveryTerms: form.deliveryTerms ?? '', signingPlace: form.signingPlace ?? '', signedDate: form.signedDate || today() };
}

function acceptancePayload(form: AcceptanceForm) {
  return { acceptedDate: form.acceptedDate, startTime: form.startTime, endTime: form.endTime, location: form.location, result: form.result, handoverDetails: form.handoverDetails, qualityAssessment: form.qualityAssessment, settlementAmount: Number(form.settlementAmount), amountPaid: Number(form.amountPaid), paymentDueDays: form.paymentDueDays ? Number(form.paymentDueDays) : null, notes: form.notes, lines: form.lines.map((line) => ({ lineIndex: line.lineIndex, acceptedQuantity: Number(line.acceptedQuantity || 0), acceptedDetails: line.acceptedDetails })) };
}

function ContractDetailSheet({ scope, contract, canManage, canManageAcceptance, canUseAi, busy, error, onClose, onSave, onSign, onCreateAcceptance }: {
  scope: QuotationScope;
  contract: QuotationContract;
  canManage: boolean;
  canManageAcceptance: boolean;
  canUseAi: boolean;
  busy: boolean;
  error: string;
  onClose: () => void;
  onSave: (form: ContractForm, contract: QuotationContract) => Promise<void>;
  onSign: (form: ContractForm, contract: QuotationContract) => void;
  onCreateAcceptance: () => void;
}) {
  const [form, setForm] = useState<ContractForm>({});
  const editable = canManage && contract.status === 'draft';
  useEffect(() => setForm({
    scope: contract.scope ?? '', projectName: contract.projectName ?? '', projectAddress: contract.projectAddress ?? '', deliverables: contract.deliverables ?? '',
    depositAmount: String(contract.depositAmount ?? 0), bankDetails: contract.bankDetails ?? '', otherTerms: contract.otherTerms ?? '', paymentTerms: contract.paymentTerms ?? '',
    deliveryTerms: contract.deliveryTerms ?? '', signingPlace: contract.signingPlace ?? '', signedDate: contract.signedDate ?? today(),
  }), [contract._id, contract.updatedAt]);
  function set(key: string, value: string) { setForm((current) => ({ ...current, [key]: value })); }
  const fields: Array<[string, string, boolean?]> = [
    ['projectName', 'Tên công trình / dự án *'], ['projectAddress', 'Địa điểm thực hiện *'], ['signingPlace', 'Địa điểm ký *'],
    ['signedDate', 'Ngày ký dự kiến *'], ['scope', 'Phạm vi công việc *', true], ['deliverables', 'Hồ sơ / sản phẩm bàn giao *', true],
    ['depositAmount', 'Tiền đặt cọc / tạm ứng'], ['bankDetails', 'Thông tin tài khoản'], ['paymentTerms', 'Điều khoản thanh toán *', true],
    ['deliveryTerms', 'Tiến độ và bàn giao *', true], ['otherTerms', 'Điều khoản bổ sung', true],
  ];
  return <FullScreenFormModal visible title={contract.contractNumber} onClose={onClose}><View style={styles.formContent}>
    <Text style={styles.sheetSubtitle}>{contract.customerName} · Dự toán {contract.quoteNumber}</Text>
    <View style={styles.budgetTotals}><View><Text style={styles.metaLabel}>Giá trị hợp đồng</Text><Text style={styles.metric}>{money(contract.total, contract.currency)}</Text></View><View><Text style={styles.metaLabel}>Đặt cọc</Text><Text style={styles.metric}>{money(contract.depositAmount ?? 0, contract.currency)}</Text></View><StatusPill label={contract.status === 'signed' ? 'Đã ký' : 'Bản nháp'} complete={contract.status === 'signed'} /></View>
    <Text style={styles.sectionTitle}>Thông tin hai bên</Text>
    {[['Khách hàng', contract.customerName], ['Địa chỉ khách hàng', contract.customerAddress], ['Người đại diện', contract.customerRepresentative], ['Email / điện thoại', [contract.customerEmail, contract.customerPhone].filter(Boolean).join(' · ')], ['Đơn vị thực hiện', contract.companyName], ['Đại diện bên thực hiện', contract.companyRepresentative], ['Địa chỉ đơn vị', contract.companyAddress], ['MST đơn vị', contract.companyTaxId]].map(([label, value]) => <InfoRow key={label} label={label} value={value} />)}
    <View style={styles.sectionHeader}><Text style={styles.sectionTitle}>Hạng mục hợp đồng ({contract.lines.length})</Text></View>
    {contract.lines.map((line, index) => <View key={`${line.catalogItemId}-${index}`} style={styles.budgetLine}><View style={styles.budgetLineCopy}><Text style={styles.rowTitle}>{line.name}</Text><Text style={styles.mutedText}>{line.quantity} {line.unit} · {money(line.unitPrice, line.currency)}</Text></View><Text style={styles.lineTotal}>{money(line.lineTotal || (Number(line.quantity) || 0) * (Number(line.unitPrice) || 0), line.currency)}</Text></View>)}
    <View style={styles.subSection}><Text style={styles.sectionTitle}>Điều khoản</Text>{fields.map(([key, label, multiline]) => editable ? (key === 'signedDate' ? <DateTimeField key={key} label={label} mode="date" value={form[key] ?? ''} onChange={(value) => set(key, value)} /> : <Field key={key} label={label} value={form[key] ?? ''} onChangeText={(value) => set(key, value)} multiline={multiline} keyboardType={key === 'depositAmount' ? 'decimal-pad' : undefined} />) : <InfoRow key={key} label={label.replace(' *', '')} value={key === 'depositAmount' ? money(contract.depositAmount ?? 0, contract.currency) : key === 'signedDate' ? date(form[key]) : form[key] ?? ''} />)}</View>
    {!!contract.template && <InfoRow label="Mẫu sử dụng" value={contract.template.name || contract.template.originalFilename} />}
    {!!error && <ErrorCard error={error} />}
    {canUseAi && <GeneratedFileActions scope={scope} sourceId={contract._id} kind="contract" updatedAt={contract.updatedAt} label="File hợp đồng" blocked={busy} canGenerate onGenerate={signal => queueContractFile(scope, contract._id, signal)} />}
    <View style={styles.actionRow}>{contract.status === 'signed' && canManageAcceptance && <Pressable disabled={busy} onPress={onCreateAcceptance} style={styles.secondaryButton}><BadgeCheck size={14} color={colors.primary} /><Text style={styles.secondaryText}>Tạo nghiệm thu</Text></Pressable>}{editable && <Pressable disabled={busy} onPress={() => { void onSave(form, contract); }} style={[styles.secondaryButton, busy && styles.disabled]}><Check size={14} color={colors.primary} /><Text style={styles.secondaryText}>Lưu nội dung</Text></Pressable>}</View>
    {editable && <Pressable disabled={busy} onPress={() => onSign(form, contract)} style={[styles.primaryButton, busy && styles.disabled]}><BadgeCheck size={15} color={colors.white} /><Text style={styles.primaryText}>Xác nhận đã ký</Text></Pressable>}
  </View></FullScreenFormModal>;
}

function AcceptanceDetailSheet({ scope, record, contract, canManage, canUseAi, busy, error, onClose, onSave, onComplete }: {
  scope: QuotationScope;
  record: AcceptanceRecord;
  contract: QuotationContract;
  canManage: boolean;
  canUseAi: boolean;
  busy: boolean;
  error: string;
  onClose: () => void;
  onSave: (form: AcceptanceForm, record: AcceptanceRecord) => Promise<void>;
  onComplete: (form: AcceptanceForm, record: AcceptanceRecord) => void;
}) {
  const [form, setForm] = useState<AcceptanceForm>({ acceptedDate: '', startTime: '', endTime: '', location: '', result: '', handoverDetails: '', qualityAssessment: '', settlementAmount: '', amountPaid: '', paymentDueDays: '', notes: '', lines: [] });
  const editable = canManage && record.status === 'draft';
  useEffect(() => setForm({
    acceptedDate: record.acceptedDate, startTime: record.startTime, endTime: record.endTime, location: record.location, result: record.result,
    handoverDetails: record.handoverDetails, qualityAssessment: record.qualityAssessment, settlementAmount: String(record.settlementAmount ?? contract.total),
    amountPaid: String(record.amountPaid ?? contract.depositAmount ?? 0), paymentDueDays: record.paymentDueDays == null ? '' : String(record.paymentDueDays), notes: record.notes,
    lines: contract.lines.map((line, index) => { const saved = record.lines.find((item) => item.lineIndex === index); return { lineIndex: index, acceptedQuantity: String(saved?.acceptedQuantity ?? 0), acceptedDetails: saved?.acceptedDetails ?? '' }; }),
  }), [record._id, record.updatedAt, contract._id]);
  function set(key: keyof Omit<AcceptanceForm, 'lines'>, value: string) { setForm((current) => ({ ...current, [key]: value })); }
  const due = Math.max(0, Number(form.settlementAmount || 0) - Number(form.amountPaid || 0));
  return <FullScreenFormModal visible title={record.acceptanceNumber} onClose={onClose}><View style={styles.formContent}>
    <Text style={styles.sheetSubtitle}>Hợp đồng {contract.contractNumber} · {contract.customerName}</Text>
    <View style={styles.budgetTotals}><View><Text style={styles.metaLabel}>Giá trị quyết toán</Text><Text style={styles.metric}>{money(record.settlementAmount, contract.currency)}</Text></View><View><Text style={styles.metaLabel}>Còn phải thu</Text><Text style={styles.metric}>{money(Math.max(0, record.settlementAmount - record.amountPaid), contract.currency)}</Text></View><StatusPill label={record.status === 'completed' ? 'Hoàn tất' : 'Bản nháp'} complete={record.status === 'completed'} /></View>
    {editable ? <>
      <View style={styles.twoColumns}><DateTimeField label="Ngày nghiệm thu *" mode="date" value={form.acceptedDate} onChange={(value) => set('acceptedDate', value)} /><Field label="Địa điểm nghiệm thu *" value={form.location} onChangeText={(value) => set('location', value)} /></View>
      <View style={styles.twoColumns}><DateTimeField label="Giờ bắt đầu *" mode="time" value={form.startTime} onChange={(value) => set('startTime', value)} /><DateTimeField label="Giờ kết thúc *" mode="time" value={form.endTime} onChange={(value) => set('endTime', value)} /></View>
      <Field label="Kết quả nghiệm thu *" value={form.result} onChangeText={(value) => set('result', value)} multiline />
      <Field label="Hồ sơ / sản phẩm bàn giao *" value={form.handoverDetails} onChangeText={(value) => set('handoverDetails', value)} multiline />
      <Field label="Đánh giá chất lượng *" value={form.qualityAssessment} onChangeText={(value) => set('qualityAssessment', value)} multiline />
      <View style={styles.twoColumns}><Field label="Giá trị quyết toán *" value={form.settlementAmount} onChangeText={(value) => set('settlementAmount', value)} keyboardType="decimal-pad" /><Field label="Đã thanh toán *" value={form.amountPaid} onChangeText={(value) => set('amountPaid', value)} keyboardType="decimal-pad" /></View>
      <Field label="Hạn thanh toán còn lại (ngày)" value={form.paymentDueDays} onChangeText={(value) => set('paymentDueDays', value)} keyboardType="number-pad" />
      <Text style={styles.mutedText}>Còn phải thanh toán: {money(due, contract.currency)}</Text>
      <Field label="Ghi chú / tồn tại" value={form.notes} onChangeText={(value) => set('notes', value)} multiline />
    </> : <>
      {[["Ngày nghiệm thu", date(record.acceptedDate)], ["Địa điểm", record.location], ["Thời gian", `${record.startTime} – ${record.endTime}`], ["Kết quả", record.result], ["Hồ sơ bàn giao", record.handoverDetails], ["Đánh giá chất lượng", record.qualityAssessment], ["Giá trị quyết toán", money(record.settlementAmount, contract.currency)], ["Đã thanh toán", money(record.amountPaid, contract.currency)], ["Còn phải thanh toán", money(Math.max(0, record.settlementAmount - record.amountPaid), contract.currency)], ["Hạn thanh toán", record.paymentDueDays == null ? 'Chưa chốt' : `${record.paymentDueDays} ngày`], ["Ghi chú", record.notes]].map(([label, value]) => <InfoRow key={label} label={label} value={value} />)}
    </>}
    <View style={styles.subSection}><Text style={styles.sectionTitle}>Khối lượng nghiệm thu</Text>{contract.lines.map((line, index) => {
      const accepted = form.lines[index] ?? { lineIndex: index, acceptedQuantity: '0', acceptedDetails: '' };
      return <View key={`${line.catalogItemId}-${index}`} style={styles.acceptanceLine}><View style={styles.rowCopy}><Text style={styles.rowTitle}>{line.name}</Text><Text style={styles.mutedText}>Hợp đồng: {line.quantity} {line.unit} · {money(Number(accepted.acceptedQuantity || 0) * line.unitPrice, contract.currency)}</Text>{editable ? <TextInput value={accepted.acceptedDetails} onChangeText={(value) => setForm((current) => ({ ...current, lines: current.lines.map((item) => item.lineIndex === index ? { ...item, acceptedDetails: value } : item) }))} style={[styles.input, styles.lineDetailInput]} placeholder="Thông tin nghiệm thu" placeholderTextColor={colors.muted} /> : !!accepted.acceptedDetails && <Text style={styles.mutedText}>{accepted.acceptedDetails}</Text>}</View><TextInput editable={editable} value={accepted.acceptedQuantity} onChangeText={(value) => setForm((current) => ({ ...current, lines: current.lines.map((item) => item.lineIndex === index ? { ...item, acceptedQuantity: value } : item) }))} style={styles.quantityInput} keyboardType="decimal-pad" /></View>;
    })}</View>
    {!!record.template && <InfoRow label="Mẫu sử dụng" value={record.template.name || record.template.originalFilename} />}
    {!!error && <ErrorCard error={error} />}
    {canUseAi && <GeneratedFileActions scope={scope} sourceId={record._id} kind="acceptance" updatedAt={record.updatedAt} label="File biên bản nghiệm thu" blocked={busy} canGenerate onGenerate={signal => queueAcceptanceFile(scope, record._id, signal)} />}
    <View style={styles.actionRow}>{editable && <Pressable disabled={busy} onPress={() => { void onSave(form, record); }} style={[styles.secondaryButton, busy && styles.disabled]}><Check size={14} color={colors.primary} /><Text style={styles.secondaryText}>Lưu bản nháp</Text></Pressable>}</View>
    {editable && <Pressable disabled={busy || !form.lines.some((line) => Number(line.acceptedQuantity) > 0)} onPress={() => onComplete(form, record)} style={[styles.primaryButton, busy && styles.disabled]}><BadgeCheck size={15} color={colors.white} /><Text style={styles.primaryText}>Hoàn tất nghiệm thu</Text></Pressable>}
  </View></FullScreenFormModal>;
}

type ContractForm = Record<string, string>;
function ContractCreateSheet({ visible, quotes, preselectedQuoteId, templates, company, busy, error, onClose, onSave }: { visible: boolean; quotes: Quote[]; preselectedQuoteId: string; templates: QuotationTemplate[]; company: CompanyPrefill | null; busy: boolean; error: string; onClose: () => void; onSave: (form: ContractForm, quote: Quote, templateId: string) => Promise<void> }) {
  const [quoteId, setQuoteId] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [form, setForm] = useState<ContractForm>({});
  useEffect(() => {
    const quote = quotes.find((item) => item._id === preselectedQuoteId) ?? quotes.find((item) => item._id === quoteId) ?? quotes[0];
    if (!visible || !quote) return;
    setQuoteId(quote._id); setTemplateId(templates[0]?.id ?? '');
    setForm({ customerName: quote.customerName, customerEmail: quote.customerEmail, customerPhone: quote.customerPhone ?? '', customerAddress: '', customerTaxId: '', customerRepresentative: '', companyName: company?.name ?? '', companyAddress: company?.address ?? '', companyTaxId: company?.taxId ?? '', companyRepresentative: company?.representativeName ?? '', companyPhone: company?.phone ?? '', companyEmail: company?.email ?? '', scope: '', projectName: '', projectAddress: '', deliverables: '', paymentTerms: '', deliveryTerms: '', signingPlace: '', signedDate: today(), depositAmount: '0', bankDetails: '', otherTerms: '' });
  }, [visible, quotes, templates, company, preselectedQuoteId]);
  const quote = quotes.find((item) => item._id === quoteId);
  function set(key: string, value: string) { setForm((current) => ({ ...current, [key]: value })); }
  const quoteOptions = quotes.map((item) => ({
    value: item._id,
    label: `${item.quoteNumber} · ${item.customerName}`,
    subtitle: money(item.total, item.currency),
  }));
  const templateOptions = (templates ?? []).map((item) => ({
    value: item.id,
    label: item.name || item.originalFilename,
    subtitle: (item.extension ?? '').toUpperCase() || undefined,
  }));
  if (!visible) return null;
  return (
    <FullScreenFormModal
      visible={visible}
      title="Tạo hợp đồng từ dự toán"
      cancelLabel="Hủy"
      onSave={() => { if (quote && !busy) void onSave(form, quote, templateId); }}
      saveLabel="Tạo"
      saving={busy}
      onClose={() => { if (!busy) onClose(); }}
    >
      <View style={{ paddingBottom: 16 }}>
        {!!error && <View style={{ marginBottom: 12 }}><ErrorCard error={error} /></View>}

        <HrFormSectionTitle title="Dự toán & mẫu hợp đồng" />
        <HrFormSelectRow
          label="Dự toán đã duyệt *"
          sheetTitle="Chọn dự toán đã duyệt"
          value={quoteId}
          options={quoteOptions}
          onSelect={(value) => {
            const picked = quotes.find((item) => item._id === value);
            setQuoteId(value);
            if (picked) {
              setForm((current) => ({
                ...current,
                customerName: picked.customerName,
                customerEmail: picked.customerEmail,
                customerPhone: picked.customerPhone ?? '',
              }));
            }
          }}
          last={templateOptions.length === 0}
        />
        {templateOptions.length > 0 ? (
          <HrFormSelectRow
            label="Mẫu hợp đồng"
            sheetTitle="Chọn mẫu hợp đồng"
            value={templateId}
            options={templateOptions}
            onSelect={setTemplateId}
            last
          />
        ) : null}

        <HrFormSectionTitle title="Thông tin khách hàng" style={{ marginTop: 18 }} />
        <HrFormInputRow label="Tên khách hàng *" value={form.customerName ?? ''} onChangeText={(value) => set('customerName', value)} placeholder="Nhập tên khách hàng" />
        <HrFormInputRow label="Địa chỉ khách hàng *" value={form.customerAddress ?? ''} onChangeText={(value) => set('customerAddress', value)} placeholder="Nhập địa chỉ khách hàng" />
        <HrFormInputRow label="Người đại diện khách hàng *" value={form.customerRepresentative ?? ''} onChangeText={(value) => set('customerRepresentative', value)} placeholder="Nhập tên người đại diện" />
        <HrFormInputRow label="Mã số thuế khách hàng" value={form.customerTaxId ?? ''} onChangeText={(value) => set('customerTaxId', value)} placeholder="Nhập mã số thuế" />
        <HrFormInputRow label="Điện thoại khách hàng" value={form.customerPhone ?? ''} onChangeText={(value) => set('customerPhone', value)} placeholder="Nhập số điện thoại" keyboardType="phone-pad" />
        <HrFormInputRow label="Email khách hàng" value={form.customerEmail ?? ''} onChangeText={(value) => set('customerEmail', value)} placeholder="Nhập email" keyboardType="email-address" autoCapitalize="none" last />

        <HrFormSectionTitle title="Công trình & ký kết" style={{ marginTop: 18 }} />
        <HrFormInputRow label="Tên công trình / dự án *" value={form.projectName ?? ''} onChangeText={(value) => set('projectName', value)} placeholder="Nhập tên công trình hoặc dự án" />
        <HrFormInputRow label="Địa điểm thực hiện *" value={form.projectAddress ?? ''} onChangeText={(value) => set('projectAddress', value)} placeholder="Nhập địa điểm thực hiện" />
        <HrFormDateRow label="Ngày ký dự kiến *" mode="date" value={form.signedDate ?? ''} onChange={(value) => set('signedDate', value)} />
        <HrFormInputRow label="Địa điểm ký *" value={form.signingPlace ?? ''} onChangeText={(value) => set('signingPlace', value)} placeholder="Nhập địa điểm ký" last />

        <HrFormSectionTitle title="Phạm vi & điều khoản" style={{ marginTop: 18 }} />
        <HrFormInputRow label="Phạm vi công việc *" value={form.scope ?? ''} onChangeText={(value) => set('scope', value)} placeholder="Mô tả phạm vi công việc" multiline />
        <HrFormInputRow label="Hồ sơ / sản phẩm bàn giao *" value={form.deliverables ?? ''} onChangeText={(value) => set('deliverables', value)} placeholder="Mô tả hồ sơ hoặc sản phẩm bàn giao" multiline />
        <HrFormInputRow label="Điều khoản thanh toán *" value={form.paymentTerms ?? ''} onChangeText={(value) => set('paymentTerms', value)} placeholder="Nhập điều khoản thanh toán" multiline />
        <HrFormInputRow label="Tiến độ / điều khoản giao hàng *" value={form.deliveryTerms ?? ''} onChangeText={(value) => set('deliveryTerms', value)} placeholder="Nhập tiến độ hoặc điều khoản giao hàng" multiline />
        <HrFormInputRow label="Tiền đặt cọc" value={form.depositAmount ?? ''} onChangeText={(value) => set('depositAmount', value)} placeholder="0" keyboardType="decimal-pad" />
        <HrFormInputRow label="Thông tin tài khoản" value={form.bankDetails ?? ''} onChangeText={(value) => set('bankDetails', value)} placeholder="Nhập thông tin tài khoản ngân hàng" multiline />
        <HrFormInputRow label="Điều khoản bổ sung" value={form.otherTerms ?? ''} onChangeText={(value) => set('otherTerms', value)} placeholder="Nhập điều khoản bổ sung (nếu có)" multiline last />
      </View>
    </FullScreenFormModal>
  );
}

type AcceptanceForm = { acceptedDate: string; startTime: string; endTime: string; location: string; result: string; handoverDetails: string; qualityAssessment: string; settlementAmount: string; amountPaid: string; paymentDueDays: string; notes: string; lines: Array<{ lineIndex: number; acceptedQuantity: string; acceptedDetails: string }> };
function AcceptanceCreateSheet({ visible, contracts, selectedContract, templates, busy, error, onClose, onSave }: { visible: boolean; contracts: QuotationContract[]; selectedContract: QuotationContract | null; templates: QuotationTemplate[]; busy: boolean; error: string; onClose: () => void; onSave: (form: AcceptanceForm, contract: QuotationContract, templateId: string) => Promise<void> }) {
  const [contractId, setContractId] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [form, setForm] = useState<AcceptanceForm>({ acceptedDate: today(), startTime: '09:00', endTime: '17:00', location: '', result: '', handoverDetails: '', qualityAssessment: '', settlementAmount: '0', amountPaid: '0', paymentDueDays: '', notes: '', lines: [] });
  const safeContracts = contracts ?? [];
  const seenTemplateIds = new Set<string>();
  const safeTemplates = (templates ?? []).filter((item) => {
    const ext = (item?.extension ?? '').toLowerCase();
    if (ext !== 'docx' && ext !== 'xlsx') return false;
    const key = item.id || item.originalFilename;
    if (key && seenTemplateIds.has(key)) return false;
    if (key) seenTemplateIds.add(key);
    return true;
  });
  useEffect(() => {
    const targetContract = selectedContract || safeContracts.find((item) => item._id === contractId) || safeContracts[0];
    if (!visible || !targetContract) return;
    const contractLines = targetContract.lines ?? [];
    setContractId(targetContract._id);
    setTemplateId(safeTemplates[0]?.id ?? '');
    setForm((current) => ({
      ...current,
      acceptedDate: today(),
      settlementAmount: String(targetContract.total ?? 0),
      amountPaid: String(targetContract.depositAmount ?? 0),
      lines: contractLines.map((line, index) => ({
        lineIndex: index,
        acceptedQuantity: String(line?.quantity ?? 0),
        acceptedDetails: '',
      })),
    }));
  }, [visible, selectedContract, contracts, templates]);
  const contract = selectedContract ?? safeContracts.find((item) => item._id === contractId) ?? undefined;
  const contractLines = contract?.lines ?? [];
  function set(key: keyof Omit<AcceptanceForm, 'lines'>, value: string) { setForm((current) => ({ ...current, [key]: value })); }
  const contractOptions = safeContracts.map((item) => ({
    value: item._id,
    label: `${item.contractNumber} · ${item.customerName}`,
    subtitle: money(item.total, item.currency),
  }));
  const templateOptions = safeTemplates.map((item) => ({
    value: item.id,
    label: item.name || item.originalFilename,
    subtitle: (item.extension ?? '').toUpperCase() || undefined,
  }));
  if (!visible) return null;
  return (
    <FullScreenFormModal
      visible={visible}
      title="Tạo biên bản nghiệm thu"
      cancelLabel="Hủy"
      onSave={() => { if (contract && !busy) void onSave(form, contract, templateId); }}
      saveLabel="Lưu"
      saving={busy}
      onClose={() => { if (!busy) onClose(); }}
    >
      <View style={{ paddingBottom: 16 }}>
        {!!error && <View style={{ marginBottom: 12 }}><ErrorCard error={error} /></View>}

        <HrFormSectionTitle title="Hợp đồng & mẫu biên bản" />
        <HrFormSelectRow
          label="Hợp đồng đã ký *"
          sheetTitle="Chọn hợp đồng đã ký"
          value={contractId}
          options={contractOptions}
          onSelect={(value) => {
            const picked = safeContracts.find((item) => item._id === value);
            setContractId(value);
            if (picked) {
              const itemLines = picked.lines ?? [];
              setForm((current) => ({
                ...current,
                settlementAmount: String(picked.total ?? 0),
                amountPaid: String(picked.depositAmount ?? 0),
                lines: itemLines.map((line, index) => ({
                  lineIndex: index,
                  acceptedQuantity: String(line?.quantity ?? 0),
                  acceptedDetails: '',
                })),
              }));
            }
          }}
          last={templateOptions.length === 0}
        />
        {templateOptions.length > 0 ? (
          <HrFormSelectRow
            label="Mẫu nghiệm thu / quyết toán"
            sheetTitle="Chọn mẫu nghiệm thu"
            value={templateId}
            options={templateOptions}
            onSelect={setTemplateId}
            last
          />
        ) : null}

        <HrFormSectionTitle title="Thời gian & địa điểm" style={{ marginTop: 18 }} />
        <HrFormDateRow label="Ngày nghiệm thu *" mode="date" value={form.acceptedDate} onChange={(value) => set('acceptedDate', value)} />
        <HrFormDateRow label="Giờ bắt đầu *" mode="time" value={form.startTime} onChange={(value) => set('startTime', value)} />
        <HrFormDateRow label="Giờ kết thúc *" mode="time" value={form.endTime} onChange={(value) => set('endTime', value)} />
        <HrFormInputRow label="Địa điểm nghiệm thu *" value={form.location} onChangeText={(value) => set('location', value)} placeholder="Nhập địa điểm nghiệm thu" last />

        <HrFormSectionTitle title="Nội dung nghiệm thu" style={{ marginTop: 18 }} />
        <HrFormInputRow label="Kết quả nghiệm thu *" value={form.result} onChangeText={(value) => set('result', value)} placeholder="Nhập kết quả nghiệm thu" multiline />
        <HrFormInputRow label="Hồ sơ bàn giao *" value={form.handoverDetails} onChangeText={(value) => set('handoverDetails', value)} placeholder="Nhập chi tiết hồ sơ bàn giao" multiline />
        <HrFormInputRow label="Đánh giá chất lượng *" value={form.qualityAssessment} onChangeText={(value) => set('qualityAssessment', value)} placeholder="Nhập đánh giá chất lượng" multiline last />

        <HrFormSectionTitle title="Quyết toán & ghi chú" style={{ marginTop: 18 }} />
        <HrFormInputRow label="Giá trị quyết toán" value={form.settlementAmount} onChangeText={(value) => set('settlementAmount', value)} placeholder="0" keyboardType="decimal-pad" />
        <HrFormInputRow label="Đã thanh toán" value={form.amountPaid} onChangeText={(value) => set('amountPaid', value)} placeholder="0" keyboardType="decimal-pad" />
        <HrFormInputRow label="Hạn thanh toán (ngày)" value={form.paymentDueDays} onChangeText={(value) => set('paymentDueDays', value)} placeholder="Để trống nếu chưa chốt" keyboardType="number-pad" />
        <HrFormInputRow label="Ghi chú" value={form.notes} onChangeText={(value) => set('notes', value)} placeholder="Nhập ghi chú (nếu có)" multiline last />

        {!!contract && contractLines.length > 0 ? (
          <View style={{ marginTop: 18 }}>
            <HrFormSectionTitle title="Khối lượng nghiệm thu" />
            {contractLines.map((line, index) => (
              <View
                key={`${line.catalogItemId || 'line'}-${index}`}
                style={[
                  styles.acceptanceRowClean,
                  index === contractLines.length - 1 && { borderBottomWidth: 0 },
                ]}
              >
                <View style={styles.acceptanceCopyClean}>
                  <Text style={styles.rowTitle}>{line.name}</Text>
                  <Text style={styles.mutedText}>Theo hợp đồng: {line.quantity} {line.unit}</Text>
                </View>
                <TextInput
                  value={form.lines[index]?.acceptedQuantity ?? '0'}
                  onChangeText={(value) => setForm((current) => ({ ...current, lines: current.lines.map((entry) => entry.lineIndex === index ? { ...entry, acceptedQuantity: value } : entry) }))}
                  style={styles.quantityInput}
                  keyboardType="decimal-pad"
                />
              </View>
            ))}
          </View>
        ) : null}
      </View>
    </FullScreenFormModal>
  );
}

function StatusPill({ label, complete }: { label: string; complete: boolean }) {
  return <Text style={[styles.cleanStatusText, { color: complete ? '#16885A' : '#64748B' }]}>{label}</Text>;
}

function Field({ label, value, onChangeText, multiline, keyboardType }: { label: string; value: string; onChangeText: (value: string) => void; multiline?: boolean; keyboardType?: 'decimal-pad' | 'number-pad' | 'email-address' | 'phone-pad' | 'default' }) {
  return <View style={styles.field}><Text style={styles.fieldLabel}>{label}</Text><TextInput value={value} onChangeText={onChangeText} style={[styles.input, multiline && styles.multiline]} placeholder={label.replace(/\s*\*$/, '')} placeholderTextColor={colors.muted} multiline={multiline} keyboardType={keyboardType} autoCapitalize={label.toLowerCase().includes('email') ? 'none' : undefined} />{multiline && <View style={styles.multilineSpacer} />}</View>;
}

function InfoRow({ label, value }: { label: string; value: string }) { return <View style={styles.infoRow}><Text style={styles.metaLabel}>{label}</Text><Text style={styles.infoValue}>{value || 'Chưa cập nhật'}</Text></View>; }
function ErrorCard({ error }: { error: string }) { return <PopupError error={error} />; }

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.white },
  pageContent: { paddingHorizontal: 14, paddingTop: 8, paddingBottom: 32 },
  formCard: { padding: 14, marginBottom: 14, borderRadius: 14, borderColor: '#EEF2F7', gap: 8 },
  sectionTitle: { color: '#0F172A', fontSize: 14, fontWeight: '600' },
  input: { minHeight: 42, color: '#111827', fontSize: 14, paddingHorizontal: 12, paddingVertical: 9, borderWidth: 1, borderColor: '#DCE5F2', borderRadius: 12, backgroundColor: colors.white },
  multiline: { minHeight: 76, textAlignVertical: 'top' },
  field: { flex: 1, marginBottom: 10 },
  fieldLabel: { color: '#334155', fontSize: 13, fontWeight: '500', marginBottom: 6 },
  multilineSpacer: { height: 1 },
  twoColumns: { flexDirection: 'row', gap: 8 },
  primaryButton: { minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingHorizontal: 16, marginTop: 10, borderRadius: 12, backgroundColor: colors.primary },
  primaryText: { color: colors.white, fontSize: 13.5, fontWeight: '600' },
  secondaryButton: { minHeight: 36, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10, backgroundColor: '#F0F6FF', borderWidth: 1, borderColor: '#DCE5F2' },
  secondaryText: { color: colors.primary, fontSize: 12.5, fontWeight: '500' },
  cancelButton: { minHeight: 42, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, marginTop: 10, borderRadius: 12, backgroundColor: '#F1F5F9' },
  cancelText: { color: '#334155', fontSize: 13.5, fontWeight: '500' },
  disabled: { opacity: 0.5 },
  warningCard: { padding: 12, marginTop: 10, borderColor: '#FDE68A', backgroundColor: '#FFFBEB', borderRadius: 14 },
  warningHeading: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  warningTitle: { color: '#92400E', fontSize: 13, fontWeight: '600', marginBottom: 4 },
  dangerText: { color: '#DC2626' },
  successText: { color: '#16885A' },
  mutedText: { color: '#64748B', fontSize: 12.5, lineHeight: 18, marginTop: 3 },
  metaLabel: { color: '#64748B', fontSize: 12.5 },
  metric: { color: '#0F172A', fontSize: 13.5, fontWeight: '500', marginTop: 3 },
  loader: { paddingVertical: 28 },
  detailCard: { padding: 14, marginBottom: 16, borderColor: '#DCE5F2', borderRadius: 14 },
  detailTitleRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  detailTitleCopy: { flex: 1 },
  budgetTotals: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, paddingVertical: 12, marginTop: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderTopWidth: StyleSheet.hairlineWidth, borderColor: '#EEF2F7' },
  budgetLine: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#EEF2F7' },
  budgetLineCopy: { flex: 1 },
  quantityEditor: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  quantityInput: { width: 52, minHeight: 34, textAlign: 'center', color: '#111827', fontSize: 13, borderWidth: 1, borderColor: '#DCE5F2', borderRadius: 8 },
  smallButton: { padding: 7 },
  lineTotal: { color: '#111827', fontSize: 13, fontWeight: '400' },
  subSection: { marginTop: 14, gap: 8 },
  questionCard: { padding: 12, borderWidth: 1, borderColor: '#EEF2F7', backgroundColor: colors.white, borderRadius: 12, gap: 8 },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  rowCopy: { flex: 1, marginHorizontal: 8 },
  rowTitle: { color: '#0F172A', fontSize: 13.5, fontWeight: '400' },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 14, marginBottom: 8 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  clearSearchBtn: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F1F5F9' },
  searchBox: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, height: 40, paddingHorizontal: 14, backgroundColor: '#F6F8FC', borderWidth: 1, borderColor: '#DCE5F2', borderRadius: 99 },
  searchInput: { flex: 1, minWidth: 0, color: '#111827', fontSize: 13.5, paddingVertical: 0 },
  searchIconBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#F6F8FC', borderWidth: 1, borderColor: '#DCE5F2', alignItems: 'center', justifyContent: 'center' },
  searchIconBtnActive: { backgroundColor: '#F0F6FF', borderColor: '#BFDBFE' },
  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.35)', justifyContent: 'flex-end' },
  sheetModal: { backgroundColor: colors.white, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 18, paddingTop: 10 },
  sheetHandle: { width: 38, height: 4, borderRadius: 99, backgroundColor: '#D6DFEC', alignSelf: 'center', marginBottom: 12 },
  sheetSectionLabel: { color: '#64748B', fontSize: 12.5, fontWeight: '500', marginBottom: 6, paddingHorizontal: 4 },
  sheetRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 12, borderRadius: 12, marginBottom: 2 },
  sheetRowActive: { backgroundColor: '#F0F6FF' },
  sheetRowText: { color: '#111827', fontSize: 14.5, fontWeight: '400' },
  sheetRowTextActive: { color: colors.primary, fontWeight: '500' },
  sheetDivider: { height: StyleSheet.hairlineWidth, backgroundColor: '#EEF2F7', marginVertical: 10 },
  sheetActionRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 10, paddingVertical: 13, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#EEF2F7' },
  sheetActionRowLast: { borderBottomWidth: 0 },
  sheetActionText: { color: '#111827', fontSize: 14.5, fontWeight: '500' },
  summaryInlineLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 5, paddingHorizontal: 2, marginBottom: 6 },
  summaryInlineText: { color: '#64748B', fontSize: 12.5, fontWeight: '400' },
  listFlat: { marginHorizontal: -14, backgroundColor: colors.white, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#EEF2F7' },
  cleanRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, backgroundColor: colors.white, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#EEF2F7', paddingHorizontal: 16, paddingVertical: 13 },
  cleanRowPressed: { backgroundColor: '#F8FAFC' },
  cleanRowBody: { flex: 1, minWidth: 0, gap: 3 },
  cleanTitleLine: { fontSize: 14.5 },
  cleanRowTitle: { color: '#0F172A', fontSize: 14.5, fontWeight: '500' },
  cleanRowCode: { color: '#64748B', fontSize: 13, fontWeight: '400' },
  cleanSubMeta: { color: '#64748B', fontSize: 12.5, fontWeight: '400' },
  cleanRowMoney: { color: '#111827', fontSize: 12.5, fontWeight: '400' },
  cleanStatusText: { fontSize: 12, fontWeight: '400', marginTop: 1 },
  rowActionsInline: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  chips: { gap: 8, paddingBottom: 10 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderWidth: 1, borderColor: '#DCE5F2', borderRadius: 99, backgroundColor: colors.white },
  chipActive: { borderColor: '#BFDBFE', backgroundColor: '#F0F6FF' },
  chipText: { color: '#475569', fontSize: 12.5, fontWeight: '500' },
  chipTextActive: { color: colors.primary },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  iconButton: { padding: 7 },
  moveCard: { padding: 12, marginTop: 10, borderRadius: 14, borderColor: '#EEF2F7', gap: 8 },
  bulkActions: { gap: 8, paddingVertical: 8 },
  dangerButton: { backgroundColor: '#FEF2F2', borderColor: '#FECACA' },
  catalogToolbar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 8 },
  pageSelectBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: -14, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: '#F8FAFC', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#EEF2F7' },
  pageSelectLeft: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  selectAllText: { color: colors.ink, fontSize: 13.5, fontWeight: '400' },
  bulkActionTrigger: { color: colors.primary, fontSize: 13.5, fontWeight: '400' },
  catalogPagination: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingVertical: 12, marginTop: 6 },
  checkbox: { width: 20, height: 20, borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  checkboxActive: { borderColor: colors.primary, backgroundColor: colors.primary },
  statusPill: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 99, backgroundColor: '#F1F5F9' },
  statusPillComplete: { backgroundColor: '#E8F7F0' },
  statusPillText: { color: '#64748B', fontSize: 12, fontWeight: '400' },
  statusPillTextComplete: { color: '#16885A' },
  alignStart: { alignSelf: 'flex-start', marginTop: 10 },
  choiceList: { gap: 4, marginTop: 4 },
  choiceRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingHorizontal: 12, paddingVertical: 11, marginTop: 6, borderWidth: 1, borderColor: '#EEF2F7', borderRadius: 12, backgroundColor: colors.white },
  choiceSelected: { borderColor: '#BFDBFE', backgroundColor: '#F0F6FF' },
  lineDetailInput: { minHeight: 38, marginTop: 6, fontSize: 13 },
  importSheetCard: { padding: 12, marginTop: 10, borderRadius: 14, borderColor: '#EEF2F7' },
  workflowTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sheetSubtitle: { color: '#64748B', fontSize: 12.5, marginBottom: 8 },
  mappingColumn: { paddingTop: 8, marginTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderColor: '#EEF2F7' },
  roleOptions: { gap: 6, paddingVertical: 6 },
  formContent: { paddingTop: 8, paddingBottom: 24 },
  modalActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 10, paddingTop: 12 },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#EEF2F7' },
  infoValue: { flex: 1, color: '#111827', fontSize: 13.5, fontWeight: '400', textAlign: 'right' },
  acceptanceLine: { flexDirection: 'row', alignItems: 'center', padding: 10, borderWidth: 1, borderColor: '#EEF2F7', borderRadius: 12, backgroundColor: colors.white },
  acceptanceRowClean: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#EEF2F7' },
  acceptanceCopyClean: { flex: 1, minWidth: 0 },
  generatedFilePanel: { padding: 12, marginTop: 10, borderWidth: 1, borderColor: '#DCE5F2', borderRadius: 14, backgroundColor: '#F8FAFC', gap: 6 },
});
