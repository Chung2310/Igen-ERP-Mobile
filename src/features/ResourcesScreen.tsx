import { FILE_UPLOAD_COLOR, fileUploadStyles } from '@/theme/fileUpload';
import { withAppLockSuspended } from '@/core/auth/appLockSuspension';
import { CenteredPageLoader } from '@/components/BrandLoader';
import { FullScreenFormModal } from '@/components/FullScreenFormModal';
import { PopupError } from '@/components/PopupError';
import { HrFormInputRow, HrFormSectionTitle } from '@/features/hr/components/HrFormFields';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Image,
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
import * as DocumentPicker from 'expo-document-picker';
import {
  Check,
  ChevronDown,
  ChevronRight,
  EllipsisVertical,
  File,
  FileImage,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderPlus,
  HardDrive,
  LayoutGrid,
  List,
  Plus,
  Presentation,
  RefreshCw,
  Search,
  Upload,
  Users,
  X,
} from 'lucide-react-native';
import { showAppAlert, showHrConfirm } from '@/features/hr/components/HrConfirmModal';
import { useAuth } from '@/core/auth/AuthProvider';
import { getChatColleagues, getChatRooms } from '@/features/chat/chatApi';
import type { ChatColleague, ChatRoom } from '@/features/chat/types';
import {
  createResourceFolder,
  getResourceBreadcrumb,
  getResourceShares,
  getResourceUploadLimits,
  listResourceTrash,
  listResources,
  moveResource,
  removeResource,
  renameResource,
  restoreResource,
  updateResourceShares,
  uploadResourceFile,
  type ResourceBreadcrumb,
  type ResourceItem,
  type ResourceShare,
} from '@/features/resourcesApi';
import { colors } from '@/theme/colors';
import { checkResourceUploadSize, ResourceUploadSizeError } from './resourceUploadLimits';

type LocalView = 'mine' | 'shared' | 'trash';
type LayoutMode = 'list' | 'cards';

function formatBytes(value?: number) {
  const bytes = Number(value ?? 0);
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

function formatDate(value?: string) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium' }).format(date);
}

function fileIcon(mimeType?: string, isFolder = false) {
  if (isFolder) return { Icon: Folder, tint: '#FEF3C7', color: '#D97706', label: 'Thư mục' };
  const mime = (mimeType ?? '').toLowerCase();
  if (mime.includes('image')) return { Icon: FileImage, tint: '#FCE7F3', color: '#DB2777', label: 'Hình ảnh' };
  if (mime.includes('pdf')) return { Icon: FileText, tint: '#FEE2E2', color: '#DC2626', label: 'PDF' };
  if (mime.includes('spreadsheet') || mime.includes('excel') || mime.includes('csv')) {
    return { Icon: FileSpreadsheet, tint: '#DCFCE7', color: '#16A34A', label: 'Bảng tính' };
  }
  if (mime.includes('presentation') || mime.includes('powerpoint')) {
    return { Icon: Presentation, tint: '#FFEDD5', color: '#EA580C', label: 'Trình bày' };
  }
  if (mime.includes('word') || mime.includes('document')) {
    return { Icon: FileText, tint: '#DBEAFE', color: '#2563EB', label: 'Tài liệu' };
  }
  return { Icon: File, tint: '#F1F5F9', color: '#475569', label: 'Tệp' };
}

function isPreviewableImage(item: ResourceItem): boolean {
  if (!item.fileUrl || item.type === 'folder') return false;
  if ((item.mimeType || '').toLowerCase().includes('image')) return true;
  const cleanPath = item.fileUrl.split(/[?#]/)[0] || '';
  return /\.(png|jpe?g|webp|gif|bmp)$/i.test(cleanPath);
}

function shareTargetId(person: ChatColleague) {
  return person._id || person.id || person.uid || '';
}

function shareTargetName(person: ChatColleague) {
  return person.displayName || person.email || 'Thành viên';
}

export function ResourcesScreen() {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const canManage = Boolean(user?.permissions?.includes('resource:manage') || user?.role === 'admin' || user?.role === 'superadmin');
  const [localView, setLocalView] = useState<LocalView>('mine');
  const [layoutMode, setLayoutMode] = useState<LayoutMode>('list');
  const [fabOpen, setFabOpen] = useState(false);
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [spaceModal, setSpaceModal] = useState(false);
  const [folderId, setFolderId] = useState<string | null>(null);
  const [breadcrumb, setBreadcrumb] = useState<ResourceBreadcrumb[]>([]);
  const [items, setItems] = useState<ResourceItem[]>([]);
  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [uploading, setUploading] = useState(false);
  const uploadControllerRef = useRef<AbortController | null>(null);

  useEffect(() => () => {
    uploadControllerRef.current?.abort();
    uploadControllerRef.current = null;
  }, []);

  const [folderModal, setFolderModal] = useState(false);
  const [folderName, setFolderName] = useState('');
  const [savingFolder, setSavingFolder] = useState(false);
  const [actionItem, setActionItem] = useState<ResourceItem | null>(null);
  const [detailItem, setDetailItem] = useState<ResourceItem | null>(null);
  const [renameItem, setRenameItem] = useState<ResourceItem | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [renaming, setRenaming] = useState(false);

  const [sharingItem, setSharingItem] = useState<ResourceItem | null>(null);
  const [shareTargets, setShareTargets] = useState<ResourceShare[]>([]);
  const [colleagues, setColleagues] = useState<ChatColleague[]>([]);
  const [shareRooms, setShareRooms] = useState<ChatRoom[]>([]);
  const [shareTab, setShareTab] = useState<'users' | 'rooms'>('users');
  const [shareSearch, setShareSearch] = useState('');
  const [loadingShares, setLoadingShares] = useState(false);
  const [savingShares, setSavingShares] = useState(false);

  const [moveItem, setMoveItem] = useState<ResourceItem | null>(null);
  const [moveFolderId, setMoveFolderId] = useState<string | null>(null);
  const [moveFolders, setMoveFolders] = useState<ResourceItem[]>([]);
  const [moveBreadcrumb, setMoveBreadcrumb] = useState<ResourceBreadcrumb[]>([]);
  const [loadingMoveFolders, setLoadingMoveFolders] = useState(false);
  const [moving, setMoving] = useState(false);

  const activeRoom = rooms.find((room) => room._id === selectedRoomId);
  const detailIcon = detailItem ? fileIcon(detailItem.mimeType, detailItem.type === 'folder') : null;
  const DetailIcon = detailIcon?.Icon;
  const sheetBottomPad = Math.max(insets.bottom, 20) + 12;

  useEffect(() => {
    let active = true;
    if (!refreshing) setLoading(true);
    setError('');
    const request = localView === 'trash'
      ? listResourceTrash(selectedRoomId)
      : listResources(folderId, selectedRoomId);
    void request.then((rows) => {
      if (active) setItems(rows);
    }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : 'Không tải được tài nguyên từ ERP.');
    }).finally(() => {
      if (active) {
        setLoading(false);
        setRefreshing(false);
      }
    });
    return () => { active = false; };
  }, [folderId, localView, refreshKey, selectedRoomId]);

  useEffect(() => {
    let active = true;
    if (localView === 'trash' || !folderId) {
      setBreadcrumb([]);
      return () => { active = false; };
    }
    void getResourceBreadcrumb(folderId, selectedRoomId).then((trail) => {
      if (active) setBreadcrumb(trail);
    }).catch(() => {
      if (active) setBreadcrumb([]);
    });
    return () => { active = false; };
  }, [folderId, localView, selectedRoomId]);

  useEffect(() => {
    let active = true;
    if (!moveItem) return () => { active = false; };
    setLoadingMoveFolders(true);
    void Promise.all([
      listResources(moveFolderId, selectedRoomId),
      moveFolderId ? getResourceBreadcrumb(moveFolderId, selectedRoomId) : Promise.resolve([] as ResourceBreadcrumb[]),
    ]).then(([rows, trail]) => {
      if (!active) return;
      setMoveFolders(rows.filter((item) => item.type === 'folder' && item._id !== moveItem._id && item.managedType !== 'system'));
      setMoveBreadcrumb(trail);
    }).catch((cause: unknown) => {
      if (active) showAppAlert({ title: 'Không tải được thư mục', message: cause instanceof Error ? cause.message : 'ERP không trả về danh sách thư mục.', tone: 'danger' });
    }).finally(() => {
      if (active) setLoadingMoveFolders(false);
    });
    return () => { active = false; };
  }, [moveFolderId, moveItem, selectedRoomId]);

  const visibleItems = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase('vi');
    return items
      .filter((item) => !(item.isFixed && item.name.toLocaleUpperCase('vi') === '_GOOGLE DOCUMENTS'))
      .filter((item) => localView !== 'shared' || Boolean(folderId) || item.isShared)
      .filter((item) => localView !== 'mine' || Boolean(folderId) || Boolean(selectedRoomId) || !item.isShared)
      .filter((item) => !normalized || `${item.name} ${item.creatorName ?? ''} ${item.mimeType ?? ''}`.toLocaleLowerCase('vi').includes(normalized));
  }, [folderId, items, localView, query, selectedRoomId]);

  const counts = useMemo(() => ({
    folders: visibleItems.filter((item) => item.type === 'folder').length,
    files: visibleItems.filter((item) => item.type === 'file').length,
  }), [visibleItems]);

  const filteredColleagues = colleagues.filter((person) => {
    const id = shareTargetId(person);
    const isCurrentUser = id && id === (user?._id || user?.id);
    const value = `${person.displayName} ${person.email ?? ''}`.toLocaleLowerCase('vi');
    return !isCurrentUser && value.includes(shareSearch.trim().toLocaleLowerCase('vi'));
  });
  const filteredShareRooms = shareRooms.filter((room) => (room.name || '').toLocaleLowerCase('vi').includes(shareSearch.trim().toLocaleLowerCase('vi')));

  function refresh() {
    setRefreshKey((value) => value + 1);
  }

  function chooseView(view: LocalView) {
    setLocalView(view);
    setFabOpen(false);
    if (view === 'shared') setSelectedRoomId(null);
    setFolderId(null);
    setQuery('');
  }

  async function openSpacePicker() {
    setSpaceModal(true);
    if (rooms.length) return;
    setLoadingRooms(true);
    try {
      setRooms((await getChatRooms()).filter((room) => room.isGroup));
    } catch {
      setRooms([]);
    } finally {
      setLoadingRooms(false);
    }
  }

  async function pickAndUpload() {
    if (uploadControllerRef.current) return;
    const controller = new AbortController();
    uploadControllerRef.current = controller;
    let started = false;
    setFabOpen(false);
    try {
      const result = await withAppLockSuspended(() => DocumentPicker.getDocumentAsync({ type: '*/*', multiple: true, copyToCacheDirectory: true }));
      if (result.canceled || controller.signal.aborted) return;
      started = true;
      setUploading(true);
      const limits = await getResourceUploadLimits(controller.signal);
      if (controller.signal.aborted) return;
      for (const asset of result.assets) checkResourceUploadSize(asset, limits);
      let uploaded = 0;
      for (const asset of result.assets) {
        if (controller.signal.aborted) return;
        await uploadResourceFile(asset, folderId, selectedRoomId, controller.signal, limits);
        uploaded += 1;
      }
      if (controller.signal.aborted) return;
      showAppAlert({ title: 'Đã tải tệp lên', message: `${uploaded} tệp đã được lưu vào thư mục hiện tại.`, tone: 'success' });
    } catch (cause) {
      if (controller.signal.aborted) return;
      showAppAlert({ title: cause instanceof ResourceUploadSizeError ? 'Tệp vượt dung lượng cho phép' : 'Chưa tải được tệp', message: cause instanceof Error ? cause.message : 'ERP không xử lý được tệp đã chọn.', tone: 'danger' });
    } finally {
      if (uploadControllerRef.current === controller) {
        uploadControllerRef.current = null;
        setUploading(false);
        if (started) refresh();
      }
    }
  }

  async function saveFolder() {
    const name = folderName.trim();
    if (!name) return;
    setSavingFolder(true);
    try {
      await createResourceFolder(name, folderId, selectedRoomId);
      setFolderModal(false);
      setFolderName('');
      refresh();
    } catch (cause) {
      showAppAlert({ title: 'Chưa tạo được thư mục', message: cause instanceof Error ? cause.message : 'ERP không tạo được thư mục.', tone: 'danger' });
    } finally {
      setSavingFolder(false);
    }
  }

  async function openShare(item: ResourceItem) {
    setSharingItem(item);
    setShareSearch('');
    setShareTab('users');
    setLoadingShares(true);
    try {
      const [existing, people, chatRooms] = await Promise.all([getResourceShares(item._id), getChatColleagues(), getChatRooms()]);
      setShareTargets(existing);
      setColleagues(people);
      setShareRooms(chatRooms.filter((room) => room.isGroup));
    } catch (cause) {
      setSharingItem(null);
      showAppAlert({ title: 'Không tải được chia sẻ', message: cause instanceof Error ? cause.message : 'Không lấy được danh sách người và nhóm.', tone: 'danger' });
    } finally {
      setLoadingShares(false);
    }
  }

  function toggleUserShare(person: ChatColleague) {
    const id = shareTargetId(person);
    if (!id) return;
    const selected = shareTargets.some((target) => target.targetId === id && target.targetType === 'user');
    setShareTargets((current) => selected
      ? current.filter((target) => !(target.targetId === id && target.targetType === 'user'))
      : [...current, { targetId: id, targetType: 'user', targetName: shareTargetName(person) }]);
  }

  function toggleRoomShare(room: ChatRoom) {
    const selected = shareTargets.some((target) => target.targetId === room._id && target.targetType === 'room');
    setShareTargets((current) => selected
      ? current.filter((target) => !(target.targetId === room._id && target.targetType === 'room'))
      : [...current, { targetId: room._id, targetType: 'room', targetName: room.name || 'Nhóm' }]);
  }

  async function saveShares() {
    if (!sharingItem) return;
    setSavingShares(true);
    try {
      await updateResourceShares(sharingItem._id, shareTargets);
      setSharingItem(null);
      refresh();
      showAppAlert({ title: 'Đã cập nhật chia sẻ', message: 'Quyền truy cập tài nguyên đã được cập nhật.', tone: 'success' });
    } catch (cause) {
      showAppAlert({ title: 'Chưa cập nhật được chia sẻ', message: cause instanceof Error ? cause.message : 'ERP không lưu được thay đổi.', tone: 'danger' });
    } finally {
      setSavingShares(false);
    }
  }

  function confirmRemove(item: ResourceItem) {
    const permanent = localView === 'trash';
    setActionItem(null);
    showHrConfirm({
      title: permanent ? 'Xóa vĩnh viễn?' : 'Chuyển vào thùng rác?',
      message: `“${item.name}” sẽ ${permanent ? 'bị xóa vĩnh viễn' : 'được chuyển vào thùng rác'}.`,
      confirmLabel: permanent ? 'Xóa vĩnh viễn' : 'Xóa',
      onConfirm: async () => {
        try {
          await removeResource(item._id);
          refresh();
        } catch (cause: unknown) {
          showAppAlert({ title: 'Chưa xóa được tài nguyên', message: cause instanceof Error ? cause.message : 'ERP không xóa được mục này.', tone: 'danger' });
        }
      },
    });
  }

  async function restore(item: ResourceItem) {
    try {
      await restoreResource(item._id);
      setActionItem(null);
      refresh();
    } catch (cause) {
      showAppAlert({ title: 'Chưa khôi phục được', message: cause instanceof Error ? cause.message : 'ERP không khôi phục được tài nguyên.', tone: 'danger' });
    }
  }

  async function saveRename() {
    if (!renameItem || !renameValue.trim()) return;
    setRenaming(true);
    try {
      await renameResource(renameItem._id, renameValue.trim());
      setRenameItem(null);
      setActionItem(null);
      refresh();
    } catch (cause) {
      showAppAlert({ title: 'Chưa đổi được tên', message: cause instanceof Error ? cause.message : 'ERP không lưu được tên mới.', tone: 'danger' });
    } finally {
      setRenaming(false);
    }
  }

  async function saveMove() {
    if (!moveItem) return;
    setMoving(true);
    try {
      await moveResource(moveItem._id, moveFolderId);
      setMoveItem(null);
      setActionItem(null);
      refresh();
    } catch (cause) {
      showAppAlert({ title: 'Chưa di chuyển được', message: cause instanceof Error ? cause.message : 'ERP không di chuyển được mục này.', tone: 'danger' });
    } finally {
      setMoving(false);
    }
  }

  function openFile(item: ResourceItem) {
    if (!item.fileUrl) {
      showAppAlert({ title: 'Chưa có liên kết', message: 'Tài nguyên này chưa có đường dẫn để mở.', tone: 'info' });
      return;
    }
    void Linking.openURL(item.fileUrl).catch(() => showAppAlert({ title: 'Không mở được tệp', message: 'Thiết bị không mở được liên kết tài nguyên này.', tone: 'danger' }));
  }

  const showFab = canManage && localView === 'mine';

  return (
    <View style={styles.container}>
      {/* Top Drive-style Search Pill */}
      <View style={styles.topHeader}>
        <View style={styles.searchPill}>
          <Search size={18} strokeWidth={1.8} color="#64748B" />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Tìm trong tài nguyên..."
            placeholderTextColor="#64748B"
            style={styles.searchInput}
          />
          {query ? (
            <Pressable onPress={() => setQuery('')} hitSlop={8}>
              <X size={16} color="#64748B" />
            </Pressable>
          ) : (
            <Pressable onPress={refresh} hitSlop={8} accessibilityLabel="Tải lại danh sách">
              <RefreshCw size={16} strokeWidth={1.8} color="#64748B" />
            </Pressable>
          )}
        </View>

        {/* Drive-style Underline Tabs */}
        <View style={styles.underlineTabs}>
          {(
            [
              { key: 'mine', label: 'Kho lưu trữ' },
              { key: 'shared', label: 'Được chia sẻ' },
              { key: 'trash', label: 'Thùng rác' },
            ] as const
          ).map((tab) => {
            const active = localView === tab.key;
            return (
              <Pressable
                key={tab.key}
                onPress={() => chooseView(tab.key)}
                style={styles.underlineTabBtn}
              >
                <Text style={[styles.underlineTabText, active && styles.underlineTabTextActive]}>
                  {tab.label}
                </Text>
                <View style={[styles.underlineIndicator, active && styles.underlineIndicatorActive]} />
              </Pressable>
            );
          })}
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 20) + (showFab ? 92 : 24) }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              refresh();
            }}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        {/* Sub-header: Space selector / heading + List/Card view toggle */}
        <View style={styles.subHeaderRow}>
          {localView !== 'shared' ? (
            <Pressable
              onPress={() => { void openSpacePicker(); }}
              style={({ pressed }) => [styles.spaceChip, pressed && { opacity: 0.7 }]}
            >
              <HardDrive size={16} strokeWidth={1.7} color="#0F172A" />
              <Text style={styles.spaceChipText} numberOfLines={1}>
                {activeRoom?.name || 'Cá nhân'}
              </Text>
              <ChevronDown size={15} strokeWidth={1.8} color="#64748B" />
            </Pressable>
          ) : (
            <Text style={styles.sectionHeading}>Được chia sẻ</Text>
          )}

          {/* Drive-style pill segmented switcher: List vs Card preview */}
          <View style={styles.viewToggleGroup}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Chế độ danh sách"
              onPress={() => setLayoutMode('list')}
              style={[styles.viewToggleBtn, layoutMode === 'list' && styles.viewToggleBtnActive]}
            >
              <List size={16} strokeWidth={2} color={layoutMode === 'list' ? '#FFFFFF' : '#334155'} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Chế độ thẻ xem trước"
              onPress={() => setLayoutMode('cards')}
              style={[styles.viewToggleBtn, layoutMode === 'cards' && styles.viewToggleBtnActive]}
            >
              <LayoutGrid size={16} strokeWidth={1.9} color={layoutMode === 'cards' ? '#FFFFFF' : '#334155'} />
            </Pressable>
          </View>
        </View>

        {/* Breadcrumb trail when navigating folders */}
        {localView !== 'trash' && breadcrumb.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.breadcrumb}>
            <Pressable onPress={() => setFolderId(null)}>
              <Text style={styles.breadcrumbText}>Tài liệu</Text>
            </Pressable>
            {breadcrumb.map((entry, index) => (
              <View key={entry._id} style={styles.crumb}>
                <ChevronRight size={14} color="#94A3B8" style={styles.crumbDivider} />
                <Pressable onPress={() => setFolderId(entry._id)}>
                  <Text
                    style={[styles.breadcrumbText, index === breadcrumb.length - 1 && styles.breadcrumbCurrent]}
                    numberOfLines={1}
                  >
                    {entry.name}
                  </Text>
                </Pressable>
              </View>
            ))}
          </ScrollView>
        ) : null}

        {/* Subtle count meta */}
        {!loading && visibleItems.length > 0 ? (
          <Text style={styles.countMeta}>
            {counts.folders} thư mục · {counts.files} tệp
          </Text>
        ) : null}

        {uploading ? (
          <View style={styles.uploadingBanner}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={styles.uploadingText}>Đang tải tệp lên...</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Hủy tải tệp lên"
              onPress={() => uploadControllerRef.current?.abort()}
              hitSlop={8}
              style={styles.cancelUploadButton}
            >
              <X size={18} color={colors.primary} />
            </Pressable>
          </View>
        ) : null}

        {!!error && <PopupError error={error} onRetry={refresh} />}

        {loading ? (
          <CenteredPageLoader />
        ) : !error && visibleItems.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyText}>
              {query
                ? 'Không tìm thấy tài nguyên phù hợp.'
                : localView === 'trash'
                  ? 'Thùng rác đang trống.'
                  : localView === 'shared'
                    ? 'Chưa có tài nguyên nào được chia sẻ với bạn.'
                    : 'Thư mục này chưa có tài nguyên.'}
            </Text>
          </View>
        ) : layoutMode === 'list' ? (
          <View style={styles.driveList}>
            {visibleItems.map((item) => (
              <ResourceRow
                key={item._id}
                item={item}
                inTrash={localView === 'trash'}
                canManage={Boolean(canManage && localView === 'mine' && !item.isShared && item.managedType !== 'system' && !item.isFixed)}
                onOpen={() => {
                  if (item.type === 'folder' && localView !== 'trash') setFolderId(item._id);
                  else { setDetailItem(item); setActionItem(null); }
                }}
                onMore={() => { setActionItem(item); setDetailItem(null); }}
              />
            ))}
          </View>
        ) : (
          <View style={styles.cardList}>
            {visibleItems.map((item) => (
              <ResourcePreviewCard
                key={item._id}
                item={item}
                inTrash={localView === 'trash'}
                onOpen={() => {
                  if (item.type === 'folder' && localView !== 'trash') setFolderId(item._id);
                  else { setDetailItem(item); setActionItem(null); }
                }}
                onMore={() => { setActionItem(item); setDetailItem(null); }}
              />
            ))}
          </View>
        )}
      </ScrollView>

      {/* Google Drive Material 3 Floating '+' FAB & Speed Dial */}
      {showFab ? (
        <>
          {fabOpen ? (
            <Pressable style={styles.fabOverlay} onPress={() => setFabOpen(false)}>
              <View style={[styles.fabSpeedDial, { bottom: Math.max(insets.bottom, 16) + 78 }]}>
                <Pressable
                  disabled={uploading}
                  onPress={() => { void pickAndUpload(); }}
                  style={({ pressed }) => [[styles.fabPillItem, pressed && { opacity: 0.85 }], fileUploadStyles.button]}
                >
                  <Upload size={18} strokeWidth={1.9} color={FILE_UPLOAD_COLOR} />
                  <Text style={[styles.fabPillText, fileUploadStyles.text]}>Tải lên</Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    setFabOpen(false);
                    setFolderModal(true);
                  }}
                  style={({ pressed }) => [styles.fabPillItem, pressed && { opacity: 0.85 }]}
                >
                  <FolderPlus size={18} strokeWidth={1.9} color={colors.primary} />
                  <Text style={styles.fabPillText}>Thư mục</Text>
                </Pressable>
              </View>
            </Pressable>
          ) : null}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={fabOpen ? 'Đóng menu tạo mới' : 'Thêm tài nguyên'}
            onPress={() => setFabOpen((prev) => !prev)}
            style={({ pressed }) => [
              styles.fabMain,
              fabOpen && styles.fabMainOpen,
              { bottom: Math.max(insets.bottom, 16) + 12 },
              pressed && { opacity: 0.88 },
            ]}
          >
            {fabOpen ? (
              <X size={24} strokeWidth={2.1} color="#FFFFFF" />
            ) : (
              <Plus size={26} strokeWidth={2} color="#FFFFFF" />
            )}
          </Pressable>
        </>
      ) : null}

      {/* Space Picker Bottom Sheet */}
      <Modal visible={spaceModal} transparent statusBarTranslucent animationType="slide" onRequestClose={() => setSpaceModal(false)}>
        <BottomSheet onClose={() => setSpaceModal(false)} title="Chọn không gian" bottomPad={sheetBottomPad} scrollable>
          <ActionMenuButton
            label="Cá nhân"
            selected={!selectedRoomId}
            onPress={() => { setSelectedRoomId(null); setLocalView('mine'); setFolderId(null); setSpaceModal(false); }}
          />
          {loadingRooms && <ActivityIndicator color={colors.primary} style={styles.loadingInline} />}
          {rooms.map((room) => (
            <ActionMenuButton
              key={room._id}
              label={room.name || 'Nhóm chat'}
              selected={selectedRoomId === room._id}
              onPress={() => { setSelectedRoomId(room._id); setLocalView('mine'); setFolderId(null); setSpaceModal(false); }}
            />
          ))}
          {!loadingRooms && rooms.length === 0 && <Text style={styles.emptySmall}>Bạn chưa tham gia nhóm chat nào.</Text>}
        </BottomSheet>
      </Modal>

      {/* Create Folder Full-Screen Modal */}
      <FullScreenFormModal
        visible={folderModal}
        title="Tạo thư mục"
        cancelLabel="Hủy"
        saveLabel="Tạo"
        saving={savingFolder}
        onSave={folderName.trim() ? () => { void saveFolder(); } : undefined}
        onClose={() => setFolderModal(false)}
      >
        <View>
          <HrFormSectionTitle title="Thư mục mới" />
          <HrFormInputRow
            label="Tên thư mục *"
            value={folderName}
            onChangeText={setFolderName}
            placeholder="Nhập tên thư mục"
            autoFocus
            last
          />
        </View>
      </FullScreenFormModal>

      {/* Resource Detail Full-Screen Modal */}
      <FullScreenFormModal
        visible={Boolean(detailItem)}
        title={detailItem?.name || 'Chi tiết tài nguyên'}
        onClose={() => setDetailItem(null)}
        rightAction={
          detailItem?.fileUrl ? (
            <Pressable onPress={() => openFile(detailItem)} hitSlop={8}>
              <Text style={styles.headerActionText}>Mở tệp</Text>
            </Pressable>
          ) : undefined
        }
      >
        {detailItem && (
          <View>
            <View style={styles.detailHero}>
              <View style={[styles.fileIconContainer, { backgroundColor: detailIcon?.tint }]}>
                {DetailIcon && <DetailIcon size={20} color={detailIcon?.color || colors.primary} />}
              </View>
              <View style={styles.detailCopy}>
                <Text style={styles.detailName}>{detailItem.name}</Text>
                <Text style={styles.detailMeta}>{formatBytes(detailItem.size)}</Text>
              </View>
            </View>
            <HrFormSectionTitle title="Thông tin tệp" style={{ marginTop: 8 }} />
            <InfoLine label="Người tạo" value={detailItem.creatorName || detailItem.creatorUid || '—'} />
            <InfoLine label="Cập nhật" value={formatDate(detailItem.updatedAt)} />
            <InfoLine label="Loại tệp" value={detailItem.mimeType || (detailItem.type === 'folder' ? 'Thư mục' : 'Tệp')} />
            <InfoLine label="Chia sẻ" value={detailItem.shares?.length ? `${detailItem.shares.length} người/nhóm` : 'Chưa chia sẻ'} />
          </View>
        )}
      </FullScreenFormModal>

      {/* Item Actions Bottom Sheet */}
      <Modal visible={Boolean(actionItem)} transparent statusBarTranslucent animationType="slide" onRequestClose={() => setActionItem(null)}>
        {actionItem && (
          <BottomSheet onClose={() => setActionItem(null)} title={actionItem.name} bottomPad={sheetBottomPad}>
            <ActionMenuButton label="Chi tiết" onPress={() => { setDetailItem(actionItem); setActionItem(null); }} />
            {actionItem.type === 'file' && actionItem.fileUrl ? (
              <ActionMenuButton label="Mở tệp" onPress={() => { const target = actionItem; setActionItem(null); openFile(target); }} />
            ) : null}
            {localView === 'trash' && canManage && (
              <>
                <ActionMenuButton label="Khôi phục" onPress={() => { void restore(actionItem); }} />
                <ActionMenuButton label="Xóa vĩnh viễn" destructive onPress={() => confirmRemove(actionItem)} />
              </>
            )}
            {localView === 'mine' && canManage && !actionItem.isShared && actionItem.managedType !== 'system' && !actionItem.isFixed && (
              <>
                <ActionMenuButton label="Đổi tên" onPress={() => { setRenameItem(actionItem); setRenameValue(actionItem.name); setActionItem(null); }} />
                <ActionMenuButton label="Chia sẻ với người hoặc nhóm" onPress={() => { void openShare(actionItem); setActionItem(null); }} />
                <ActionMenuButton label="Di chuyển thư mục" onPress={() => { setMoveFolderId(null); setMoveItem(actionItem); setActionItem(null); }} />
                <ActionMenuButton label="Chuyển vào thùng rác" destructive onPress={() => confirmRemove(actionItem)} />
              </>
            )}
          </BottomSheet>
        )}
      </Modal>

      {/* Rename Full-Screen Modal */}
      <FullScreenFormModal
        visible={Boolean(renameItem)}
        title="Đổi tên"
        cancelLabel="Hủy"
        saveLabel="Lưu"
        saving={renaming}
        onSave={renameValue.trim() ? () => { void saveRename(); } : undefined}
        onClose={() => setRenameItem(null)}
      >
        {renameItem && (
          <View>
            <HrFormSectionTitle title="Đổi tên tài nguyên" />
            <HrFormInputRow
              label="Tên mới *"
              value={renameValue}
              onChangeText={setRenameValue}
              placeholder="Nhập tên mới"
              autoFocus
              last
            />
          </View>
        )}
      </FullScreenFormModal>

      {/* Share Full-Screen Modal */}
      <FullScreenFormModal
        visible={Boolean(sharingItem)}
        title="Chia sẻ tài nguyên"
        cancelLabel="Hủy"
        saveLabel="Lưu"
        saving={savingShares}
        onSave={!loadingShares ? () => { void saveShares(); } : undefined}
        onClose={() => setSharingItem(null)}
      >
        {sharingItem && (
          loadingShares ? <ActivityIndicator color={colors.primary} style={styles.loadingInline} /> : (
            <View>
              <Text style={styles.modalSubHeading} numberOfLines={1}>{sharingItem.name}</Text>
              <View style={styles.shareTabs}>
                <Pressable onPress={() => setShareTab('users')} style={[styles.shareTabBtn, shareTab === 'users' && styles.shareTabBtnActive]}>
                  <Text style={[styles.shareTabText, shareTab === 'users' && styles.shareTabTextActive]}>Thành viên</Text>
                </Pressable>
                <Pressable onPress={() => setShareTab('rooms')} style={[styles.shareTabBtn, shareTab === 'rooms' && styles.shareTabBtnActive]}>
                  <Text style={[styles.shareTabText, shareTab === 'rooms' && styles.shareTabTextActive]}>Nhóm chat</Text>
                </Pressable>
              </View>
              <View style={[styles.searchPill, { marginBottom: 10 }]}>
                <Search size={16} color="#64748B" />
                <TextInput
                  value={shareSearch}
                  onChangeText={setShareSearch}
                  placeholder="Tìm thành viên hoặc nhóm..."
                  placeholderTextColor="#64748B"
                  style={styles.searchInput}
                />
              </View>
              {(shareTab === 'users' ? filteredColleagues.length : filteredShareRooms.length) === 0 && (
                <Text style={styles.emptySmall}>Không có kết quả phù hợp.</Text>
              )}
              {shareTab === 'users'
                ? filteredColleagues.map((person) => {
                    const id = shareTargetId(person);
                    const checked = shareTargets.some((target) => target.targetId === id && target.targetType === 'user');
                    return <ShareChoice key={id || person.email} label={shareTargetName(person)} hint={person.email || 'Thành viên'} checked={checked} onPress={() => toggleUserShare(person)} />;
                  })
                : filteredShareRooms.map((room) => {
                    const checked = shareTargets.some((target) => target.targetId === room._id && target.targetType === 'room');
                    return <ShareChoice key={room._id} label={room.name || 'Nhóm chat'} hint={`${room.members.length} thành viên`} checked={checked} onPress={() => toggleRoomShare(room)} />;
                  })}
            </View>
          )
        )}
      </FullScreenFormModal>

      {/* Move Full-Screen Modal */}
      <FullScreenFormModal
        visible={Boolean(moveItem)}
        title="Di chuyển tài nguyên"
        cancelLabel="Hủy"
        saveLabel="Chuyển"
        saving={moving}
        onSave={() => { void saveMove(); }}
        onClose={() => setMoveItem(null)}
      >
        {moveItem && (
          <View>
            <Text style={styles.modalSubHeading} numberOfLines={1}>{moveItem.name}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.breadcrumb}>
              <Pressable onPress={() => setMoveFolderId(null)}>
                <Text style={[styles.breadcrumbText, !moveFolderId && styles.breadcrumbCurrent]}>Thư mục gốc</Text>
              </Pressable>
              {moveBreadcrumb.map((entry, index) => (
                <View key={entry._id} style={styles.crumb}>
                  <ChevronRight size={14} color="#94A3B8" style={styles.crumbDivider} />
                  <Pressable onPress={() => setMoveFolderId(entry._id)}>
                    <Text style={[styles.breadcrumbText, index === moveBreadcrumb.length - 1 && styles.breadcrumbCurrent]}>{entry.name}</Text>
                  </Pressable>
                </View>
              ))}
            </ScrollView>
            <Pressable style={styles.destinationButton} onPress={() => { void saveMove(); }} disabled={moving}>
              <Text style={styles.destinationText} numberOfLines={1}>
                {moveFolderId ? `Chuyển vào “${moveBreadcrumb[moveBreadcrumb.length - 1]?.name || 'thư mục này'}”` : 'Chuyển vào thư mục gốc'}
              </Text>
              <Check size={17} color={colors.primary} />
            </Pressable>
            {loadingMoveFolders ? (
              <ActivityIndicator color={colors.primary} style={styles.loadingInline} />
            ) : (
              moveFolders.map((folder) => (
                <ResourceRow
                  key={folder._id}
                  item={folder}
                  compact
                  onOpen={() => setMoveFolderId(folder._id)}
                  onMore={() => setMoveFolderId(folder._id)}
                />
              ))
            )}
            {!loadingMoveFolders && moveFolders.length === 0 && <Text style={styles.emptySmall}>Không có thư mục con.</Text>}
          </View>
        )}
      </FullScreenFormModal>
    </View>
  );
}

function ResourceRow({
  item,
  onOpen,
  onMore,
  inTrash = false,
  canManage = false,
  compact = false,
}: {
  item: ResourceItem;
  onOpen: () => void;
  onMore: () => void;
  inTrash?: boolean;
  canManage?: boolean;
  compact?: boolean;
}) {
  const icon = fileIcon(item.mimeType, item.type === 'folder');
  const Icon = icon.Icon;
  const metaText = [
    item.type === 'folder' ? 'Thư mục' : formatBytes(item.size),
    item.updatedAt ? formatDate(item.updatedAt) : null,
    inTrash ? 'Thùng rác' : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Pressable
      onPress={onOpen}
      style={({ pressed }) => [styles.driveRow, compact && styles.compactRow, pressed && styles.driveRowPressed]}
    >
      <View style={[styles.fileIconContainer, { backgroundColor: icon.tint }]}>
        <Icon size={20} strokeWidth={1.8} color={icon.color} />
      </View>
      <View style={styles.rowCopy}>
        <Text style={styles.rowTitle} numberOfLines={1}>{item.name}</Text>
        <View style={styles.rowMetaLine}>
          {item.isShared ? <Users size={12} color="#64748B" /> : null}
          <Text style={styles.rowMeta} numberOfLines={1}>{metaText}</Text>
        </View>
      </View>
      {(canManage || !compact) ? (
        <Pressable
          onPress={(event) => {
            event.stopPropagation();
            onMore();
          }}
          hitSlop={8}
          style={styles.moreButton}
          accessibilityLabel={`Thao tác với ${item.name}`}
        >
          <EllipsisVertical size={18} color="#64748B" />
        </Pressable>
      ) : (
        <ChevronRight size={17} color="#94A3B8" />
      )}
    </Pressable>
  );
}

function ResourcePreviewCard({
  item,
  onOpen,
  onMore,
  inTrash = false,
}: {
  item: ResourceItem;
  onOpen: () => void;
  onMore: () => void;
  inTrash?: boolean;
}) {
  const icon = fileIcon(item.mimeType, item.type === 'folder');
  const Icon = icon.Icon;
  const showImg = isPreviewableImage(item);

  return (
    <Pressable
      onPress={onOpen}
      style={({ pressed }) => [styles.previewCard, pressed && { opacity: 0.92 }]}
    >
      <View style={styles.previewCardHead}>
        <View style={[styles.previewCardIcon, { backgroundColor: icon.tint }]}>
          <Icon size={17} strokeWidth={1.9} color={icon.color} />
        </View>
        <Text style={styles.previewCardTitle} numberOfLines={1}>{item.name}</Text>
        <Pressable
          onPress={(event) => {
            event.stopPropagation();
            onMore();
          }}
          hitSlop={8}
          style={styles.moreButton}
          accessibilityLabel={`Thao tác với ${item.name}`}
        >
          <EllipsisVertical size={18} color="#64748B" />
        </Pressable>
      </View>

      <View style={styles.previewThumbnailBox}>
        {showImg && item.fileUrl ? (
          <Image source={{ uri: item.fileUrl }} style={styles.previewImage} resizeMode="cover" />
        ) : (
          <View style={styles.previewPlaceholder}>
            <View style={[styles.previewPlaceholderBadge, { backgroundColor: icon.tint }]}>
              <Icon size={30} strokeWidth={1.6} color={icon.color} />
            </View>
            <Text style={styles.previewPlaceholderText}>{icon.label}</Text>
          </View>
        )}
        {item.isShared ? (
          <View style={styles.previewSharedPill}>
            <Users size={12} color="#FFFFFF" />
          </View>
        ) : null}
      </View>

      <View style={styles.previewCardFoot}>
        <Text style={styles.previewFootMeta} numberOfLines={1}>
          {item.creatorName || (item.type === 'folder' ? 'Thư mục' : formatBytes(item.size))}
          {item.updatedAt ? ` · ${formatDate(item.updatedAt)}` : ''}
          {inTrash ? ' · Thùng rác' : ''}
        </Text>
      </View>
    </Pressable>
  );
}

function BottomSheet({
  children,
  title,
  onClose,
  bottomPad,
  scrollable = false,
}: {
  children: ReactNode;
  title: string;
  onClose: () => void;
  bottomPad: number;
  scrollable?: boolean;
}) {
  return (
    <Pressable style={styles.sheetBackdrop} onPress={onClose}>
      <Pressable style={[styles.sheetModal, { paddingBottom: bottomPad }]} onPress={() => {}}>
        <View style={styles.sheetHandle} />
        <View style={styles.sheetHeader}>
          <Text style={styles.sheetTitle} numberOfLines={1}>{title}</Text>
          <Pressable onPress={onClose} hitSlop={8} accessibilityLabel="Đóng">
            <X size={19} color="#64748B" />
          </Pressable>
        </View>
        {scrollable ? (
          <ScrollView style={{ maxHeight: 380 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {children}
          </ScrollView>
        ) : (
          <View>{children}</View>
        )}
      </Pressable>
    </Pressable>
  );
}

function ActionMenuButton({
  label,
  onPress,
  destructive = false,
  selected = false,
}: {
  label: string;
  onPress: () => void;
  destructive?: boolean;
  selected?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.menuAction,
        selected && styles.menuActionSelected,
        pressed && { opacity: 0.72 },
      ]}
    >
      <Text
        style={[
          styles.menuActionText,
          destructive && styles.destructiveText,
          selected && styles.menuActionTextSelected,
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
      {selected ? <Check size={17} color={colors.primary} /> : <ChevronRight size={16} color={destructive ? '#DC2626' : '#94A3B8'} />}
    </Pressable>
  );
}

function ShareChoice({ label, hint, checked, onPress }: { label: string; hint: string; checked: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.shareChoice}>
      <View style={styles.shareChoiceCopy}>
        <Text style={styles.shareChoiceName} numberOfLines={1}>{label}</Text>
        <Text style={styles.shareChoiceHint} numberOfLines={1}>{hint}</Text>
      </View>
      <View style={[styles.checkbox, checked && styles.checkboxActive]}>
        {checked && <Check size={13} color={colors.white} />}
      </View>
    </Pressable>
  );
}

function InfoLine({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoLine}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue} numberOfLines={2}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F7F9FC' },
  topHeader: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    paddingTop: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E5EAF2',
  },
  searchPill: {
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    borderRadius: 99,
    backgroundColor: '#EFF3F8',
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    color: '#0F172A',
    fontSize: 14.5,
    paddingVertical: 0,
  },
  underlineTabs: {
    flexDirection: 'row',
    marginTop: 8,
  },
  underlineTabBtn: {
    flex: 1,
    alignItems: 'center',
    paddingTop: 8,
  },
  underlineTabText: {
    color: '#64748B',
    fontSize: 13.5,
    fontWeight: '500',
    paddingBottom: 9,
  },
  underlineTabTextActive: {
    color: colors.primary,
    fontWeight: '600',
  },
  underlineIndicator: {
    height: 3,
    width: 56,
    borderTopLeftRadius: 3,
    borderTopRightRadius: 3,
    backgroundColor: 'transparent',
  },
  underlineIndicatorActive: {
    backgroundColor: colors.primary,
  },
  content: {
    paddingHorizontal: 14,
    paddingTop: 12,
  },
  subHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    gap: 10,
  },
  spaceChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingVertical: 6,
    paddingHorizontal: 4,
    flexShrink: 1,
  },
  spaceChipText: {
    color: '#0F172A',
    fontSize: 15.5,
    fontWeight: '500',
    flexShrink: 1,
  },
  sectionHeading: {
    color: '#0F172A',
    fontSize: 15.5,
    fontWeight: '500',
  },
  viewToggleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EAF2FF',
    borderRadius: 99,
    padding: 3,
    gap: 2,
  },
  viewToggleBtn: {
    width: 40,
    height: 32,
    borderRadius: 99,
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewToggleBtnActive: {
    backgroundColor: colors.primary,
  },
  breadcrumb: {
    alignItems: 'center',
    paddingBottom: 10,
    paddingRight: 14,
  },
  crumb: { flexDirection: 'row', alignItems: 'center' },
  crumbDivider: { marginHorizontal: 6 },
  breadcrumbText: { maxWidth: 160, color: '#64748B', fontSize: 13, fontWeight: '500' },
  breadcrumbCurrent: { color: colors.primary, fontWeight: '600' },
  countMeta: {
    color: '#64748B',
    fontSize: 12.5,
    marginBottom: 8,
    paddingHorizontal: 2,
  },
  uploadingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#EFF6FF',
    marginBottom: 10,
  },
  uploadingText: { flex: 1, color: colors.primary, fontSize: 13, fontWeight: '500' },
  cancelUploadButton: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  driveList: {
    gap: 8,
  },
  driveRow: {
    minHeight: 66,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  driveRowPressed: {
    backgroundColor: '#F1F5F9',
  },
  compactRow: {
    minHeight: 54,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#EEF2F7',
    borderRadius: 0,
    paddingHorizontal: 4,
  },
  fileIconContainer: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  rowCopy: { flex: 1, minWidth: 0, marginLeft: 12 },
  rowTitle: { color: '#0F172A', fontSize: 15, fontWeight: '500' },
  rowMetaLine: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 3 },
  rowMeta: { color: '#64748B', fontSize: 12.5, fontWeight: '400', flexShrink: 1 },
  moreButton: {
    width: 34,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 4,
  },
  cardList: {
    gap: 12,
  },
  previewCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 12,
    gap: 10,
  },
  previewCardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  previewCardIcon: {
    width: 32,
    height: 32,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewCardTitle: {
    flex: 1,
    color: '#0F172A',
    fontSize: 15,
    fontWeight: '500',
  },
  previewThumbnailBox: {
    height: 148,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  previewImage: {
    width: '100%',
    height: '100%',
  },
  previewPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  previewPlaceholderBadge: {
    width: 56,
    height: 56,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewPlaceholderText: {
    color: '#64748B',
    fontSize: 12.5,
    fontWeight: '500',
  },
  previewSharedPill: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewCardFoot: {
    paddingHorizontal: 2,
  },
  previewFootMeta: {
    color: '#64748B',
    fontSize: 12.5,
    fontWeight: '400',
  },
  emptyBox: {
    paddingVertical: 48,
    paddingHorizontal: 20,
    alignItems: 'center',
  },
  emptyText: {
    color: '#64748B',
    textAlign: 'center',
    fontSize: 14,
    lineHeight: 20,
  },
  emptySmall: {
    paddingVertical: 20,
    color: '#64748B',
    textAlign: 'center',
    fontSize: 13.5,
  },
  fabOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.88)',
    zIndex: 20,
  },
  fabSpeedDial: {
    position: 'absolute',
    right: 16,
    alignItems: 'flex-end',
    gap: 10,
  },
  fabPillItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#EAF2FF',
    borderWidth: 1,
    borderColor: '#C9DAFF',
    paddingHorizontal: 20,
    height: 50,
    borderRadius: 25,
    shadowColor: colors.primary,
    shadowOpacity: 0.14,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  fabPillText: {
    color: '#1E3A8A',
    fontSize: 15,
    fontWeight: '500',
  },
  fabMain: {
    position: 'absolute',
    right: 16,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.primary,
    borderWidth: 1,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.primary,
    shadowOpacity: 0.24,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
    zIndex: 25,
  },
  fabMainOpen: {
    borderRadius: 28,
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.35)',
    justifyContent: 'flex-end',
  },
  sheetModal: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 10,
  },
  sheetHandle: {
    width: 38,
    height: 4,
    borderRadius: 99,
    backgroundColor: '#D6DFEC',
    alignSelf: 'center',
    marginBottom: 12,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#EEF2F7',
    marginBottom: 4,
  },
  sheetTitle: {
    flex: 1,
    color: '#0F172A',
    fontSize: 16,
    fontWeight: '600',
  },
  menuAction: {
    minHeight: 48,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#EEF2F7',
  },
  menuActionSelected: {
    backgroundColor: '#F0F6FF',
    borderRadius: 10,
    paddingHorizontal: 10,
    borderBottomWidth: 0,
    marginVertical: 2,
  },
  menuActionText: {
    flex: 1,
    color: '#0F172A',
    fontSize: 14.5,
    fontWeight: '400',
  },
  menuActionTextSelected: {
    color: colors.primary,
    fontWeight: '600',
  },
  destructiveText: {
    color: '#DC2626',
  },
  headerActionText: {
    color: colors.primary,
    fontSize: 15,
    fontWeight: '600',
  },
  detailHero: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    gap: 12,
  },
  detailCopy: { flex: 1, minWidth: 0 },
  detailName: { color: '#0F172A', fontSize: 15.5, fontWeight: '600' },
  detailMeta: { color: '#64748B', fontSize: 13, marginTop: 3 },
  infoLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#EEF2F7',
  },
  infoLabel: { color: '#64748B', fontSize: 13 },
  infoValue: { color: '#111827', fontSize: 13.5, fontWeight: '500', flexShrink: 1, textAlign: 'right' },
  modalSubHeading: {
    color: '#0F172A',
    fontSize: 14.5,
    fontWeight: '600',
    marginBottom: 10,
  },
  shareTabs: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
  shareTabBtn: {
    flex: 1,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shareTabBtnActive: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: colors.primary,
  },
  shareTabText: { color: '#475569', fontSize: 13.5, fontWeight: '500' },
  shareTabTextActive: { color: colors.primary, fontWeight: '600' },
  shareChoice: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#EEF2F7',
  },
  shareChoiceCopy: { flex: 1, minWidth: 0, paddingRight: 10 },
  shareChoiceName: { color: '#0F172A', fontSize: 14.5, fontWeight: '500' },
  shareChoiceHint: { color: '#64748B', fontSize: 12.5, marginTop: 2 },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  destinationButton: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#EFF6FF',
    borderRadius: 12,
    paddingHorizontal: 14,
    marginBottom: 10,
    gap: 8,
  },
  destinationText: { flex: 1, color: colors.primary, fontSize: 13.5, fontWeight: '600' },
  loadingInline: { paddingVertical: 20 },
});
