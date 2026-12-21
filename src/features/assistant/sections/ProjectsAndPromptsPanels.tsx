import { FILE_UPLOAD_COLOR, fileUploadStyles } from '@/theme/fileUpload';
import { CenteredPageLoader } from '@/components/BrandLoader';
import { CenteringChipBar } from '@/components/CenteringChipBar';
import { IgenEmptyState } from '@/components/EmptyStateIllustration';
import { FullScreenFormModal } from '@/components/FullScreenFormModal';
import { PopupError } from '@/components/PopupError';
import { StatusBadge, type StatusBadgeTone } from '@/components/StatusBadge';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import {
  ChevronRight,
  Download,
  FilePlus2,
  FolderOpen,
  Pencil,
  Plus,
  Search,
  Star,
  Trash2,
} from 'lucide-react-native';
import { withAppLockSuspended } from '@/core/auth/appLockSuspension';
import {
  createPromptTemplate,
  downloadAssistantProjectFile,
  generateUuidV4,
  listAssistantProjects,
  listPromptTemplates,
  saveAssistantProjects,
  togglePromptTemplateFavorite,
  uploadAssistantProjectFile,
} from '@/features/assistant/assistantApi';
import type { AssistantProject, AssistantPromptTemplate } from '@/features/assistant/types';
import { saveAndShareExport } from '@/features/quotation/fileExport';
import { colors } from '@/theme/colors';

const CATEGORY_TONES: Record<string, StatusBadgeTone> = {
  'Kinh doanh': 'info',
  'Tài chính': 'success',
  'Nhân sự': 'warning',
  Marketing: 'purple',
  'Công nghệ thông tin': 'neutral',
};

function getCategoryTone(category: string): StatusBadgeTone {
  return CATEGORY_TONES[category] ?? 'info';
}

// --- 1. Projects Panel ---
export function ProjectsPanel({
  branchId,
  onOpenProjectChat,
}: {
  branchId?: string;
  onOpenProjectChat: (project: AssistantProject) => void;
}) {
  const [projects, setProjects] = useState<AssistantProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [instructions, setInstructions] = useState('');
  const [saving, setSaving] = useState(false);
  const [editingProject, setEditingProject] = useState<AssistantProject | null>(null);
  const [expandedProject, setExpandedProject] = useState<string | null>(null);
  const [uploadingProjectId, setUploadingProjectId] = useState<string | null>(null);
  const [projectSearch, setProjectSearch] = useState('');
  const [filterTab, setFilterTab] = useState<'all' | 'favorites'>('all');

  const favoriteCount = useMemo(
    () => projects.filter((project) => project.favorite).length,
    [projects],
  );

  const visibleProjects = useMemo(
    () =>
      projects.filter(
        (project) =>
          (filterTab !== 'favorites' || project.favorite) &&
          `${project.name} ${project.instructions}`
            .toLocaleLowerCase('vi')
            .includes(projectSearch.trim().toLocaleLowerCase('vi')),
      ),
    [filterTab, projectSearch, projects],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await listAssistantProjects({ branchId });
      setProjects(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được danh sách dự án.');
    } finally {
      setLoading(false);
    }
  }, [branchId]);

  useEffect(() => {
    void load();
  }, [load]);

  const openEditor = useCallback((project?: AssistantProject) => {
    setEditingProject(project ?? null);
    setName(project?.name ?? '');
    setInstructions(project?.instructions ?? '');
    setCreateOpen(true);
  }, []);

  const onCreate = useCallback(async () => {
    if (!name.trim()) {
      Alert.alert('Thiếu tên dự án', 'Hãy nhập tên dự án mới.');
      return;
    }
    setSaving(true);
    try {
      const next: AssistantProject = editingProject
        ? { ...editingProject, name: name.trim(), instructions: instructions.trim() }
        : {
            id: generateUuidV4(),
            name: name.trim(),
            icon: 'folder',
            tone: 'primary',
            favorite: false,
            instructions: instructions.trim(),
            model: 'iGenAI',
            conversations: [],
            files: [],
            createdAt: new Date().toISOString(),
          };
      const updated = await saveAssistantProjects(
        editingProject
          ? projects.map((project) => (project.id === editingProject.id ? next : project))
          : [next, ...projects],
        { branchId },
      );
      setProjects(updated);
      setCreateOpen(false);
      setName('');
      setInstructions('');
    } catch (err) {
      Alert.alert('Lỗi', err instanceof Error ? err.message : 'Không thể lưu dự án.');
    } finally {
      setSaving(false);
    }
  }, [branchId, editingProject, instructions, name, projects]);

  const onDelete = useCallback(
    async (projectId: string) => {
      Alert.alert(
        'Xóa dự án?',
        'Các cuộc hội thoại và tệp gắn với dự án này sẽ bị xóa khỏi danh sách dự án.',
        [
          { text: 'Hủy', style: 'cancel' },
          {
            text: 'Xóa',
            style: 'destructive',
            onPress: () => {
              void (async () => {
                try {
                  const updated = await saveAssistantProjects(
                    projects.filter((p) => p.id !== projectId),
                    { branchId },
                  );
                  setProjects(updated);
                } catch (err) {
                  Alert.alert('Lỗi', err instanceof Error ? err.message : 'Không thể xóa dự án.');
                }
              })();
            },
          },
        ],
      );
    },
    [branchId, projects],
  );

  const onToggleFavorite = useCallback(
    async (project: AssistantProject) => {
      try {
        const updated = await saveAssistantProjects(
          projects.map((item) =>
            item.id === project.id ? { ...item, favorite: !item.favorite } : item,
          ),
          { branchId },
        );
        setProjects(updated);
      } catch (err) {
        Alert.alert('Lỗi', err instanceof Error ? err.message : 'Không thể cập nhật dự án.');
      }
    },
    [branchId, projects],
  );

  const onUploadFile = useCallback(
    async (project: AssistantProject) => {
      try {
        const picked = await withAppLockSuspended(() =>
          DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true }),
        );
        if (picked.canceled || !picked.assets[0]) return;
        setUploadingProjectId(project.id);
        const uploaded = await uploadAssistantProjectFile(project.id, picked.assets[0], {
          branchId,
        });
        setProjects((prev) =>
          prev.map((item) =>
            item.id === project.id ? { ...item, files: [...item.files, uploaded] } : item,
          ),
        );
      } catch (err) {
        Alert.alert('Lỗi', err instanceof Error ? err.message : 'Không thể tải tệp lên dự án.');
      } finally {
        setUploadingProjectId(null);
      }
    },
    [branchId],
  );

  const onDownloadFile = useCallback(
    async (project: AssistantProject, file: AssistantProject['files'][number]) => {
      try {
        const blob = await downloadAssistantProjectFile(project.id, file.id, { branchId });
        await saveAndShareExport(blob, file.name, blob.type || 'application/octet-stream');
      } catch (err) {
        Alert.alert('Lỗi', err instanceof Error ? err.message : 'Không thể tải tệp dự án.');
      }
    },
    [branchId],
  );

  return (
    <ScrollView
      style={styles.page}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.toolbarRow}>
        <View style={styles.searchBox}>
          <Search size={16} strokeWidth={1.8} color="#64748B" />
          <TextInput
            value={projectSearch}
            onChangeText={setProjectSearch}
            placeholder="Tìm kiếm dự án..."
            placeholderTextColor="#94A3B8"
            style={styles.searchInput}
          />
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => openEditor()}
          style={({ pressed }) => [styles.primaryPillBtn, pressed && styles.pressed]}
        >
          <Plus size={15} strokeWidth={2.2} color={colors.white} />
          <Text style={styles.primaryPillBtnText}>Tạo dự án</Text>
        </Pressable>
      </View>

      {projects.length > 0 ? (
        <CenteringChipBar
          items={[
            { key: 'all', label: `Tất cả (${projects.length})` },
            { key: 'favorites', label: `Yêu thích (${favoriteCount})` },
          ]}
          activeKey={filterTab}
          onSelect={(key) => setFilterTab(key as 'all' | 'favorites')}
          style={styles.chipBar}
        />
      ) : null}

      {loading ? (
        <CenteredPageLoader />
      ) : error ? (
        <PopupError error={error} onRetry={() => void load()} />
      ) : !projects.length ? (
        <View style={styles.emptyWrap}>
          <IgenEmptyState message="Chưa có dự án nào. Tạo dự án để nhóm hội thoại và chỉ dẫn riêng." />
          <Pressable
            onPress={() => openEditor()}
            style={({ pressed }) => [styles.primaryPillBtn, pressed && styles.pressed]}
          >
            <Plus size={15} strokeWidth={2.2} color={colors.white} />
            <Text style={styles.primaryPillBtnText}>Tạo dự án đầu tiên</Text>
          </Pressable>
        </View>
      ) : !visibleProjects.length ? (
        <View style={styles.emptyWrap}>
          <IgenEmptyState
            compact
            message={
              filterTab === 'favorites'
                ? 'Chưa có dự án yêu thích nào.'
                : 'Không tìm thấy dự án phù hợp.'
            }
          />
          <Pressable
            onPress={() => {
              setProjectSearch('');
              setFilterTab('all');
            }}
            style={({ pressed }) => [styles.softPillBtn, pressed && styles.pressed]}
          >
            <Text style={styles.softPillBtnText}>Xóa bộ lọc</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.cardList}>
          {visibleProjects.map((project) => {
            const isExpanded = expandedProject === project.id;
            return (
              <View key={project.id} style={styles.itemCard}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => onOpenProjectChat(project)}
                  style={({ pressed }) => [styles.itemMain, pressed && styles.itemPressed]}
                >
                  <View style={styles.projectIconWrap}>
                    <FolderOpen size={20} strokeWidth={1.8} color="#4F46E5" />
                  </View>
                  <View style={styles.itemBody}>
                    <Text numberOfLines={1} style={styles.itemTitle}>
                      {project.name}
                    </Text>
                    <Text numberOfLines={2} style={styles.itemDesc}>
                      {project.instructions || 'Chưa có chỉ dẫn riêng cho dự án này.'}
                    </Text>
                    <Text style={styles.itemMeta}>
                      {project.conversations.length} hội thoại · {project.files.length} tệp
                    </Text>
                  </View>
                  <ChevronRight size={18} strokeWidth={1.8} color="#94A3B8" />
                </Pressable>

                <View style={styles.itemFooter}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() =>
                      setExpandedProject((current) =>
                        current === project.id ? null : project.id,
                      )
                    }
                    style={({ pressed }) => [
                      styles.footerChipBtn,
                      isExpanded && styles.footerChipBtnActive,
                      pressed && styles.pressed,
                    ]}
                  >
                    <FilePlus2 size={14} strokeWidth={1.8} color={colors.primary} />
                    <Text style={styles.footerChipText}>
                      {isExpanded ? 'Ẩn tệp' : `Tệp dự án (${project.files.length})`}
                    </Text>
                  </Pressable>

                  <View style={styles.iconActions}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={project.favorite ? 'Bỏ yêu thích' : 'Yêu thích'}
                      onPress={() => void onToggleFavorite(project)}
                      hitSlop={8}
                      style={styles.iconActionBtn}
                    >
                      <Star
                        size={17}
                        strokeWidth={1.7}
                        color={project.favorite ? '#D97706' : '#94A3B8'}
                        fill={project.favorite ? '#F59E0B' : 'transparent'}
                      />
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Sửa ${project.name}`}
                      onPress={() => openEditor(project)}
                      hitSlop={8}
                      style={styles.iconActionBtn}
                    >
                      <Pencil size={16} strokeWidth={1.7} color={colors.primary} />
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Xóa ${project.name}`}
                      onPress={() => void onDelete(project.id)}
                      hitSlop={8}
                      style={styles.iconActionBtn}
                    >
                      <Trash2 size={16} strokeWidth={1.7} color="#DC2626" />
                    </Pressable>
                  </View>
                </View>

                {isExpanded ? (
                  <View style={styles.projectFilesPanel}>
                    <View style={styles.fileHead}>
                      <Text style={styles.fileSectionTitle}>Tệp đính kèm</Text>
                      <Pressable
                        disabled={uploadingProjectId === project.id}
                        onPress={() => void onUploadFile(project)}
                        style={({ pressed }) => [[
                          styles.softPillBtn,
                          uploadingProjectId === project.id && styles.disabled,
                          pressed && styles.pressed,
                        ], fileUploadStyles.button]}
                      >
                        <FilePlus2 size={13} strokeWidth={1.9} color={FILE_UPLOAD_COLOR} />
                        <Text style={[styles.softPillBtnText, fileUploadStyles.text]}>
                          {uploadingProjectId === project.id ? 'Đang tải…' : 'Tải tệp lên'}
                        </Text>
                      </Pressable>
                    </View>
                    {project.files.length ? (
                      project.files.map((file) => (
                        <View key={file.id} style={styles.fileRow}>
                          <Text numberOfLines={1} style={styles.fileName}>
                            {file.name}
                          </Text>
                          <Pressable
                            accessibilityLabel={`Tải ${file.name}`}
                            onPress={() => void onDownloadFile(project, file)}
                            hitSlop={8}
                            style={styles.iconActionBtn}
                          >
                            <Download size={16} strokeWidth={1.8} color={colors.primary} />
                          </Pressable>
                        </View>
                      ))
                    ) : (
                      <Text style={styles.emptyFilesText}>Chưa có tệp nào trong dự án.</Text>
                    )}
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      )}

      <FullScreenFormModal
        visible={createOpen}
        title={editingProject ? 'Sửa dự án' : 'Tạo dự án mới'}
        onClose={() => setCreateOpen(false)}
        footer={
          <Pressable
            disabled={saving}
            onPress={() => void onCreate()}
            style={[styles.submitBtn, saving && styles.disabled]}
          >
            {saving ? (
              <ActivityIndicator size="small" color={colors.white} />
            ) : (
              <Text style={styles.submitBtnText}>
                {editingProject ? 'Lưu thay đổi' : 'Tạo dự án'}
              </Text>
            )}
          </Pressable>
        }
      >
        <View style={styles.formBody}>
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>Tên dự án</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="VD: Kế hoạch quý 4"
              placeholderTextColor="#94A3B8"
              style={styles.field}
            />
          </View>
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>Chỉ dẫn ngữ cảnh cho AI</Text>
            <TextInput
              value={instructions}
              onChangeText={setInstructions}
              placeholder="Nhập vai trò, mục tiêu hoặc nguyên tắc trả lời riêng cho dự án này..."
              placeholderTextColor="#94A3B8"
              multiline
              style={[styles.field, styles.fieldMulti]}
            />
          </View>
        </View>
      </FullScreenFormModal>
    </ScrollView>
  );
}

// --- 2. Prompt Library Panel ---
const PROMPT_CATEGORIES = [
  'Tất cả',
  'Yêu thích',
  'Kinh doanh',
  'Tài chính',
  'Nhân sự',
  'Marketing',
  'Công nghệ thông tin',
];

export function PromptLibraryPanel({
  onUsePrompt,
}: {
  onUsePrompt: (prompt: string) => void;
}) {
  const [templates, setTemplates] = useState<AssistantPromptTemplate[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState('Tất cả');
  const [search, setSearch] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [newCategory, setNewCategory] = useState('Kinh doanh');
  const [promptText, setPromptText] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await listPromptTemplates();
      setTemplates(res.templates);
      setFavoriteIds(res.favoriteIds);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được thư viện câu lệnh.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const onToggleFav = useCallback(
    async (id: string) => {
      const isFav = favoriteIds.includes(id);
      try {
        await togglePromptTemplateFavorite(id, !isFav);
        setFavoriteIds((prev) =>
          isFav ? prev.filter((item) => item !== id) : [...prev, id],
        );
      } catch (err) {
        Alert.alert(
          'Lỗi',
          err instanceof Error ? err.message : 'Không thể cập nhật câu lệnh yêu thích.',
        );
      }
    },
    [favoriteIds],
  );

  const onCreate = useCallback(async () => {
    if (!title.trim() || !promptText.trim()) {
      Alert.alert('Thiếu thông tin', 'Hãy nhập tiêu đề và nội dung câu lệnh.');
      return;
    }
    setSaving(true);
    try {
      const created = await createPromptTemplate({
        title: title.trim(),
        description: desc.trim() || title.trim(),
        category: newCategory,
        prompt: promptText.trim(),
      });
      setTemplates((prev) => [created, ...prev]);
      setCreateOpen(false);
      setTitle('');
      setDesc('');
      setPromptText('');
    } catch (err) {
      Alert.alert('Lỗi', err instanceof Error ? err.message : 'Không thể lưu câu lệnh.');
    } finally {
      setSaving(false);
    }
  }, [desc, newCategory, promptText, title]);

  const promptCategories = useMemo(() => {
    const dynamic = Array.from(
      new Set(templates.map((item) => (item.category || '').trim()).filter(Boolean)),
    );
    const merged = dynamic.length
      ? dynamic
      : PROMPT_CATEGORIES.filter((c) => c !== 'Tất cả' && c !== 'Yêu thích');
    return ['Tất cả', 'Yêu thích', ...merged];
  }, [templates]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return templates.filter((item) => {
      if (category === 'Yêu thích' && !favoriteIds.includes(item.id)) return false;
      if (category !== 'Tất cả' && category !== 'Yêu thích' && item.category !== category) {
        return false;
      }
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.prompt.toLowerCase().includes(q)
      );
    });
  }, [category, favoriteIds, search, templates]);

  return (
    <ScrollView
      style={styles.page}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.toolbarRow}>
        <View style={styles.searchBox}>
          <Search size={16} strokeWidth={1.8} color="#64748B" />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Tìm mẫu câu lệnh..."
            placeholderTextColor="#94A3B8"
            style={styles.searchInput}
          />
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => setCreateOpen(true)}
          style={({ pressed }) => [styles.primaryPillBtn, pressed && styles.pressed]}
        >
          <Plus size={15} strokeWidth={2.2} color={colors.white} />
          <Text style={styles.primaryPillBtnText}>Thêm mẫu</Text>
        </Pressable>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.catRow}
        style={styles.catScroll}
      >
        {promptCategories.map((cat) => {
          const active = category === cat;
          return (
            <Pressable
              key={cat}
              onPress={() => setCategory(cat)}
              style={[styles.catChip, active && styles.catChipActive]}
            >
              <Text style={[styles.catChipText, active && styles.catChipTextActive]}>
                {cat}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {loading ? (
        <CenteredPageLoader />
      ) : error ? (
        <PopupError error={error} onRetry={() => void load()} />
      ) : !filtered.length ? (
        <View style={styles.emptyWrap}>
          <IgenEmptyState compact message="Không có mẫu câu lệnh phù hợp." />
        </View>
      ) : (
        <View style={styles.cardList}>
          {filtered.map((item) => {
            const isFav = favoriteIds.includes(item.id);
            return (
              <View key={item.id} style={styles.promptCard}>
                <View style={styles.promptTop}>
                  <StatusBadge label={item.category || 'Chung'} tone={getCategoryTone(item.category)} />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={isFav ? 'Bỏ yêu thích' : 'Yêu thích'}
                    onPress={() => void onToggleFav(item.id)}
                    hitSlop={8}
                    style={styles.iconActionBtn}
                  >
                    <Star
                      size={18}
                      strokeWidth={1.7}
                      color={isFav ? '#D97706' : '#94A3B8'}
                      fill={isFav ? '#F59E0B' : 'transparent'}
                    />
                  </Pressable>
                </View>

                <Text style={styles.itemTitle}>{item.title}</Text>
                <Text numberOfLines={2} style={styles.itemDesc}>
                  {item.description}
                </Text>

                <View style={styles.promptFooter}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => onUsePrompt(item.prompt)}
                    style={({ pressed }) => [styles.softPillBtn, pressed && styles.pressed]}
                  >
                    <Text style={styles.softPillBtnText}>Dùng câu lệnh này</Text>
                    <ChevronRight size={14} strokeWidth={2} color={colors.primary} />
                  </Pressable>
                </View>
              </View>
            );
          })}
        </View>
      )}

      <FullScreenFormModal
        visible={createOpen}
        title="Thêm mẫu câu lệnh"
        onClose={() => setCreateOpen(false)}
        footer={
          <Pressable
            disabled={saving}
            onPress={() => void onCreate()}
            style={[styles.submitBtn, saving && styles.disabled]}
          >
            {saving ? (
              <ActivityIndicator size="small" color={colors.white} />
            ) : (
              <Text style={styles.submitBtnText}>Lưu mẫu câu lệnh</Text>
            )}
          </Pressable>
        }
      >
        <View style={styles.formBody}>
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>Tiêu đề</Text>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="VD: Tóm tắt báo cáo tuần"
              placeholderTextColor="#94A3B8"
              style={styles.field}
            />
          </View>
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>Mô tả ngắn</Text>
            <TextInput
              value={desc}
              onChangeText={setDesc}
              placeholder="Mô tả mục đích sử dụng"
              placeholderTextColor="#94A3B8"
              style={styles.field}
            />
          </View>
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>Danh mục</Text>
            <TextInput
              value={newCategory}
              onChangeText={setNewCategory}
              placeholder="Kinh doanh, Tài chính, Nhân sự..."
              placeholderTextColor="#94A3B8"
              style={styles.field}
            />
          </View>
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>Nội dung câu lệnh</Text>
            <TextInput
              value={promptText}
              onChangeText={setPromptText}
              placeholder="Nhập nội dung câu lệnh chi tiết..."
              placeholderTextColor="#94A3B8"
              multiline
              style={[styles.field, styles.fieldMulti]}
            />
          </View>
        </View>
      </FullScreenFormModal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: colors.white,
  },
  content: {
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 32,
  },
  toolbarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 40,
    paddingHorizontal: 14,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: '#DCE5F2',
    backgroundColor: '#F6F8FC',
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    color: '#111827',
    fontSize: 13.5,
    paddingVertical: 0,
  },
  primaryPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 40,
    paddingHorizontal: 14,
    borderRadius: 99,
    backgroundColor: colors.primary,
  },
  primaryPillBtnText: {
    color: colors.white,
    fontSize: 13,
    fontWeight: '600',
  },
  softPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    backgroundColor: '#F0F6FF',
  },
  softPillBtnText: {
    color: colors.primary,
    fontSize: 12.5,
    fontWeight: '500',
  },
  chipBar: {
    marginHorizontal: -14,
    marginBottom: 12,
  },
  catScroll: {
    marginHorizontal: -14,
    marginBottom: 12,
  },
  catRow: {
    paddingHorizontal: 14,
    gap: 7,
  },
  catChip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: '#DCE5F2',
    backgroundColor: colors.white,
  },
  catChipActive: {
    backgroundColor: '#F0F6FF',
    borderColor: '#BFDBFE',
  },
  catChipText: {
    color: '#475569',
    fontSize: 12.5,
    fontWeight: '500',
  },
  catChipTextActive: {
    color: colors.primary,
  },
  emptyWrap: {
    alignItems: 'center',
    gap: 12,
    paddingVertical: 16,
  },
  cardList: {
    gap: 12,
  },
  itemCard: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: colors.white,
    overflow: 'hidden',
  },
  itemMain: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
  },
  itemPressed: {
    backgroundColor: '#F8FAFC',
  },
  projectIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 13,
    backgroundColor: '#EEF2FF',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  itemBody: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  itemTitle: {
    color: '#0F172A',
    fontSize: 15,
    fontWeight: '600',
  },
  itemDesc: {
    color: '#64748B',
    fontSize: 13,
    lineHeight: 18,
  },
  itemMeta: {
    color: '#64748B',
    fontSize: 12,
    fontWeight: '500',
    marginTop: 2,
  },
  itemFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#EEF2F7',
    backgroundColor: '#FAFCFF',
  },
  footerChipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 99,
    backgroundColor: '#F0F6FF',
  },
  footerChipBtnActive: {
    backgroundColor: '#DBEAFE',
  },
  footerChipText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '500',
  },
  iconActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  iconActionBtn: {
    padding: 6,
  },
  projectFilesPanel: {
    padding: 14,
    gap: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#EEF2F7',
    backgroundColor: '#F8FAFC',
  },
  fileHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  fileSectionTitle: {
    color: '#0F172A',
    fontSize: 13.5,
    fontWeight: '600',
  },
  fileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  fileName: {
    flex: 1,
    color: '#0F172A',
    fontSize: 13,
  },
  emptyFilesText: {
    color: '#64748B',
    fontSize: 12.5,
  },
  promptCard: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: colors.white,
    padding: 14,
    gap: 6,
  },
  promptTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  promptFooter: {
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
  },
  formBody: {
    gap: 14,
  },
  fieldGroup: {
    gap: 6,
  },
  fieldLabel: {
    color: '#0F172A',
    fontSize: 13,
    fontWeight: '600',
  },
  field: {
    backgroundColor: '#F8FAFC',
    borderColor: '#DCE5F2',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 14,
    color: colors.ink,
  },
  fieldMulti: {
    minHeight: 104,
    textAlignVertical: 'top',
  },
  submitBtn: {
    backgroundColor: colors.primary,
    minHeight: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitBtnText: {
    color: colors.white,
    fontSize: 14.5,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.78,
  },
  disabled: {
    opacity: 0.5,
  },
});
