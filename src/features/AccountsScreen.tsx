import { CenteredPageLoader } from '@/components/BrandLoader';
import { AnimatedFilterContent, CenteringChipBar } from '@/components/CenteringChipBar';
import { IgenEmptyState } from '@/components/EmptyStateIllustration';
import { PASTEL_BACKDROP_TOP_COLOR } from '@/components/PastelBackdrop';
import { PopupError } from '@/components/PopupError';
import { showAppAlert } from '@/features/hr/components/HrConfirmModal';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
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
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { Stack } from 'expo-router';
import { Check, ChevronDown, Search, ShieldCheck, X } from 'lucide-react-native';
import { useAuth } from '@/core/auth/AuthProvider';
import {
  listManagedAccounts,
  listAssignableRoles,
  updateManagedAccountRole,
  type ManagedAccount,
  type AssignableRole,
} from '@/features/accountsApi';
import type { FeatureScreenProps } from '@/features/modules/featureScreenRegistry';
import { colors } from '@/theme/colors';

const DEFAULT_ASSIGNABLE_ROLES = [
  { value: 'pt', label: 'PT', level: 4 },
  { value: 'user', label: 'Nhân viên', level: 4 },
  { value: 'teacher', label: 'Giáo viên', level: 4 },
  { value: 'pos_cashier', label: 'Nhân viên bán hàng POS', level: 5 },
  { value: 'manager', label: 'Quản lý', level: 3 },
  { value: 'branch_owner', label: 'Chủ chi nhánh', level: 2 },
] as const;

const ROLE_DISPLAY_MAP: Record<string, string> = {
  superadmin: 'Quản trị viên cấp cao',
  admin: 'Quản trị viên doanh nghiệp',
  branch_owner: 'Chủ chi nhánh',
  manager: 'Quản lý',
  pos_cashier: 'Nhân viên bán hàng POS',
  user: 'Nhân viên',
  staff: 'Nhân viên',
  teacher: 'Giáo viên',
  accountant: 'Kế toán',
  pt: 'PT',
};

function formatDate(value?: string) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('vi-VN');
}

function accountId(account: ManagedAccount) {
  return account._id || account.uid || account.id || '';
}

function getInitials(name?: string) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'IG';
  if (parts.length === 1) return parts[0].slice(0, 2).toLocaleUpperCase('vi');
  return `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toLocaleUpperCase('vi');
}

export function AccountManagementScreen(_props: FeatureScreenProps) {
  const insets = useSafeAreaInsets();
  const { user, activeBranchId } = useAuth();
  const canManage = user?.role === 'admin' || user?.role === 'superadmin';

  const [accounts, setAccounts] = useState<ManagedAccount[]>([]);
  const [availableRoles, setAvailableRoles] = useState<AssignableRole[]>([]);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  // Role change bottom sheet
  const [roleTarget, setRoleTarget] = useState<ManagedAccount | null>(null);
  const [roleChangingId, setRoleChangingId] = useState<string | null>(null);

  const loadData = useCallback(async (showSpinner = true) => {
    if (!canManage) {
      setLoading(false);
      return;
    }
    if (showSpinner) setLoading(true);
    try {
      const [rows, rolesList] = await Promise.all([
        listManagedAccounts(user?.companyCode, activeBranchId || user?.branchId),
        listAssignableRoles(user?.companyCode).catch(() => []),
      ]);
      setAccounts(rows);
      setAvailableRoles(rolesList);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không tải được danh sách tài khoản từ IGen-ERP.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [activeBranchId, canManage, user?.branchId, user?.companyCode]);

  useEffect(() => { void loadData(); }, [loadData]);

  const roleNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const [k, v] of Object.entries(ROLE_DISPLAY_MAP)) map.set(k.toLowerCase(), v);
    for (const role of availableRoles) {
      if (role.role && role.displayName && role.displayName !== role.role) {
        map.set(role.role.toLowerCase(), role.displayName);
      }
    }
    return map;
  }, [availableRoles]);

  const getRoleLabel = useCallback(
    (role?: string) => {
      if (!role) return 'Chưa gán vai trò';
      return roleNameMap.get(role.toLowerCase()) || role;
    },
    [roleNameMap],
  );

  const assignableRoleOptions = useMemo(() => {
    const defaults: Array<{ value: string; label: string; level: number }> = [...DEFAULT_ASSIGNABLE_ROLES];
    if (user?.role === 'superadmin') {
      defaults.push(
        { value: 'admin', label: getRoleLabel('admin'), level: 2 },
        { value: 'superadmin', label: getRoleLabel('superadmin'), level: 1 },
      );
    }

    const builtInRoles = new Set(['user', 'pt', 'teacher', 'pos_cashier', 'manager', 'branch_owner', 'admin', 'superadmin']);
    const customRoles = availableRoles
      .filter((role) => role.role && !builtInRoles.has(role.role))
      .map((role) => ({ value: role.role, label: getRoleLabel(role.role), level: role.level ?? 99 }));
    const callerLevel = user?.role === 'superadmin' ? 1 : 2;
    const optionsByRole = new Map([...defaults, ...customRoles].map((role) => [role.value, role]));

    return [...optionsByRole.values()]
      .filter((role) => role.level >= callerLevel)
      .sort((a, b) => a.level - b.level)
      .map(({ value, label }) => ({ value, label }));
  }, [availableRoles, getRoleLabel, user?.role]);

  const filterRoles = useMemo(() => {
    const values = new Set(accounts.map((account) => account.role).filter(Boolean));
    return ['all', ...[...values].sort()];
  }, [accounts]);

  const roleCounts = useMemo(() => {
    const map: Record<string, number> = { all: accounts.length };
    for (const acc of accounts) {
      if (acc.role) map[acc.role] = (map[acc.role] || 0) + 1;
    }
    return map;
  }, [accounts]);

  const visibleAccounts = useMemo(() => {
    const normalized = search.trim().toLocaleLowerCase('vi');
    return accounts.filter((account) => {
      const matchesSearch =
        !normalized ||
        [account.displayName, account.email, getRoleLabel(account.role)].some((value) =>
          value?.toLocaleLowerCase('vi').includes(normalized),
        );
      return matchesSearch && (roleFilter === 'all' || account.role === roleFilter);
    });
  }, [accounts, getRoleLabel, roleFilter, search]);

  async function onQuickChangeRole(account: ManagedAccount, nextRole: string) {
    const id = accountId(account);
    if (!id || account.role === nextRole) {
      setRoleTarget(null);
      return;
    }
    setRoleTarget(null);
    setRoleChangingId(id);
    try {
      await updateManagedAccountRole(id, nextRole, activeBranchId || user?.branchId);
      setAccounts((prev) => prev.map((item) => (accountId(item) === id ? { ...item, role: nextRole } : item)));
      showAppAlert({
        title: 'Đã đổi vai trò',
        message: 'Tài khoản cần đăng nhập lại để áp dụng vai trò mới.',
        tone: 'success',
      });
    } catch (cause) {
      showAppAlert({
        title: 'Không đổi được vai trò',
        message: cause instanceof Error ? cause.message : 'IGen-ERP không thể cập nhật vai trò.',
        tone: 'danger',
      });
    } finally {
      setRoleChangingId(null);
    }
  }

  const bottomPad = Math.max(insets.bottom, 20) + 24;
  const sheetBottomPad = Math.max(insets.bottom, 16) + 12;

  if (!canManage) {
    return (
      <View style={styles.permissionState}>
        <ShieldCheck size={30} color={colors.primary} />
        <Text style={styles.permissionTitle}>Chỉ quản trị viên mới được dùng chức năng này</Text>
        <Text style={styles.permissionCopy}>
          Tài khoản hiện tại cần vai trò Admin hoặc Super Admin để quản lý thành viên và vai trò.
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View pointerEvents="none" style={styles.topZoneBackdrop}>
        <Svg width="100%" height="100%" viewBox="0 0 360 96" preserveAspectRatio="none">
          <Defs>
            <LinearGradient id="accTopBg" x1="0" y1="0" x2="0.15" y2="1">
              <Stop offset="0" stopColor="#D8EFFC" stopOpacity="1" />
              <Stop offset="0.45" stopColor="#EAF3FC" stopOpacity="1" />
              <Stop offset="1" stopColor="#F5FAFE" stopOpacity="1" />
            </LinearGradient>
            <RadialGradient id="accGlowTR" cx="86%" cy="10%" rx="52%" ry="42%">
              <Stop offset="0" stopColor="#8FD3FA" stopOpacity="0.48" />
              <Stop offset="1" stopColor="#8FD3FA" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width="360" height="96" fill="url(#accTopBg)" />
          <Rect x="0" y="0" width="360" height="96" fill="url(#accGlowTR)" />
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
          headerStyle: { backgroundColor: PASTEL_BACKDROP_TOP_COLOR },
          headerShadowVisible: false,
        }}
      />

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: bottomPad }]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => { setRefreshing(true); void loadData(false); }}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.searchRow}>
          <View style={styles.searchBox}>
            <Search size={16} strokeWidth={1.6} color="#94A3B8" />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Tìm tên hoặc email..."
              placeholderTextColor="#94A3B8"
              style={styles.searchInput}
              returnKeyType="search"
            />
            {search.length > 0 ? (
              <Pressable onPress={() => setSearch('')} hitSlop={8} accessibilityLabel="Xóa nội dung tìm kiếm">
                <X size={14} color="#94A3B8" />
              </Pressable>
            ) : null}
          </View>
        </View>

        {filterRoles.length > 2 ? (
          <CenteringChipBar
            items={filterRoles.map((role) => ({
              key: role,
              label: `${role === 'all' ? 'Tất cả' : getRoleLabel(role)} (${roleCounts[role] || 0})`,
            }))}
            activeKey={roleFilter}
            onSelect={setRoleFilter}
            style={{ marginHorizontal: -14, marginBottom: 8 }}
          />
        ) : null}

        {error ? <PopupError error={error} onRetry={() => void loadData()} /> : null}

        <AnimatedFilterContent transitionKey={roleFilter}>
          {loading ? (
            <CenteredPageLoader />
          ) : visibleAccounts.length > 0 ? (
            <View style={styles.listFlat}>
              {visibleAccounts.map((account) => {
                const id = accountId(account);
                const isSelf = id === (user?._id || user?.id);
                const roleLocked = isSelf || account.role === 'superadmin' || (user?.role === 'admin' && account.role === 'admin');
                const changing = roleChangingId === id;
                const createdText = formatDate(account.createdAt);
                return (
                  <View key={id || account.email} style={styles.cleanRow}>
                    <View style={styles.avatarCircle}>
                      {account.photoURL ? (
                        <Image source={{ uri: account.photoURL }} style={styles.avatarImage} />
                      ) : (
                        <Text style={styles.avatarCircleText}>{getInitials(account.displayName)}</Text>
                      )}
                    </View>
                    <View style={styles.cleanRowBody}>
                      <View style={styles.nameRow}>
                        <Text numberOfLines={1} style={styles.rowTitle}>{account.displayName}</Text>
                        {isSelf ? (
                          <View style={styles.selfBadge}>
                            <Text style={styles.selfBadgeText}>Bạn</Text>
                          </View>
                        ) : null}
                      </View>
                      <Text numberOfLines={1} style={styles.subMeta}>
                        {account.email}
                        {createdText ? ` · ${createdText}` : ''}
                      </Text>
                      <View style={styles.roleActionRow}>
                        {!roleLocked ? (
                          <Pressable
                            disabled={changing}
                            onPress={() => setRoleTarget(account)}
                            accessibilityRole="button"
                            accessibilityLabel={`Đổi vai trò của ${account.displayName || account.email}`}
                            style={({ pressed }) => [styles.rolePillBtn, pressed && { opacity: 0.75 }]}
                          >
                            {changing ? (
                              <ActivityIndicator size="small" color={colors.primary} />
                            ) : (
                              <>
                                <Text numberOfLines={1} style={styles.rolePillText}>{getRoleLabel(account.role)}</Text>
                                <ChevronDown size={13} strokeWidth={1.9} color="#64748B" />
                              </>
                            )}
                          </Pressable>
                        ) : (
                          <Text style={styles.roleStaticText}>{getRoleLabel(account.role)}</Text>
                        )}
                      </View>
                    </View>
                    {roleLocked ? (
                      <View style={styles.protectedTag}>
                        <ShieldCheck size={15} color="#94A3B8" />
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </View>
          ) : !error ? (
            <IgenEmptyState
              message={accounts.length ? 'Không tìm thấy tài khoản phù hợp.' : 'Chưa có tài khoản nào.'}
            />
          ) : null}
        </AnimatedFilterContent>
      </ScrollView>

      {/* Quick Role Switcher Bottom Sheet */}
      <Modal
        visible={Boolean(roleTarget)}
        transparent
        statusBarTranslucent
        animationType="slide"
        onRequestClose={() => setRoleTarget(null)}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setRoleTarget(null)}>
          <Pressable style={[styles.sheetModal, { paddingBottom: sheetBottomPad }]} onPress={() => {}}>
            <View style={styles.sheetHandle} />
            <ScrollView style={{ maxHeight: 360 }} showsVerticalScrollIndicator={false}>
              {assignableRoleOptions.map((option) => {
                const active = roleTarget?.role === option.value;
                return (
                  <Pressable
                    key={option.value}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: active }}
                    onPress={() => {
                      if (roleTarget) void onQuickChangeRole(roleTarget, option.value);
                    }}
                    style={({ pressed }) => [styles.sheetRow, active && styles.sheetRowActive, pressed && { opacity: 0.75 }]}
                  >
                    <Text style={[styles.sheetRowText, active && styles.sheetRowTextActive]}>{option.label}</Text>
                    {active ? <Check size={17} strokeWidth={2.2} color={colors.primary} /> : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.white },
  topZoneBackdrop: { position: 'absolute', top: 0, left: 0, right: 0, height: 96, overflow: 'hidden' },
  content: { paddingHorizontal: 14, paddingTop: 8, paddingBottom: 28 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  searchBox: {
    flex: 1,
    height: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: '#DCE5F2',
    backgroundColor: '#F6F8FC',
  },
  searchInput: { flex: 1, minWidth: 0, color: '#111827', fontSize: 13.5, paddingVertical: 0 },
  listFlat: {
    marginHorizontal: -14,
    backgroundColor: colors.white,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: '#EEF2F7',
  },
  cleanRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    backgroundColor: colors.white,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#EEF2F7',
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
  avatarCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    overflow: 'hidden',
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
    flexShrink: 0,
  },
  avatarImage: { width: '100%', height: '100%' },
  avatarCircleText: { color: colors.primary, fontSize: 13, fontWeight: '600' },
  cleanRowBody: { flex: 1, minWidth: 0, gap: 4 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowTitle: { color: '#0F172A', fontSize: 14.5, fontWeight: '600', flexShrink: 1 },
  selfBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10, backgroundColor: '#E0F2FE' },
  selfBadgeText: { color: '#0284C7', fontSize: 11.5, lineHeight: 15, fontWeight: '500' },
  subMeta: { color: '#64748B', fontSize: 12.5, fontWeight: '400', flexShrink: 1 },
  roleActionRow: { flexDirection: 'row', alignItems: 'center', marginTop: 2 },
  rolePillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 5,
    maxWidth: '100%',
  },
  rolePillText: { color: '#111827', fontSize: 12.5, fontWeight: '400', flexShrink: 1 },
  roleStaticText: { color: '#64748B', fontSize: 12.5, fontWeight: '400' },
  protectedTag: { padding: 7, marginTop: 2, alignItems: 'center', justifyContent: 'center' },
  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.35)', justifyContent: 'flex-end' },
  sheetModal: { backgroundColor: colors.white, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 18, paddingTop: 10 },
  sheetHandle: { width: 38, height: 4, borderRadius: 99, backgroundColor: '#D6DFEC', alignSelf: 'center', marginBottom: 12 },
  sheetRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 13, borderRadius: 12, marginBottom: 4 },
  sheetRowActive: { backgroundColor: '#F0F6FF' },
  sheetRowText: { color: '#111827', fontSize: 14.5, fontWeight: '400' },
  sheetRowTextActive: { color: colors.primary, fontWeight: '500' },
  permissionState: { flex: 1, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 10 },
  permissionTitle: { color: '#0F172A', fontSize: 16, fontWeight: '600', textAlign: 'center' },
  permissionCopy: { color: '#64748B', fontSize: 13, lineHeight: 19, textAlign: 'center' },
});
