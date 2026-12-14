import { apiRequest } from '@/core/network/apiClient';

export type ManagedAccount = {
  _id?: string;
  id?: string;
  uid?: string;
  displayName: string;
  email: string;
  role: string;
  photoURL?: string;
  createdAt?: string;
};

type AccountEnvelope = {
  data?: unknown;
  users?: ManagedAccount[];
  items?: ManagedAccount[];
};

function accountList(response: AccountEnvelope | ManagedAccount[]): ManagedAccount[] {
  if (Array.isArray(response)) return normalize(response);
  if (Array.isArray(response.data)) return normalize(response.data as ManagedAccount[]);
  if (response.data && typeof response.data === 'object') {
    const nested = response.data as { users?: ManagedAccount[]; items?: ManagedAccount[] };
    return normalize(nested.users ?? nested.items ?? []);
  }
  return normalize(response.users ?? response.items ?? []);
}

function normalize(rows: ManagedAccount[]) {
  return rows.map((account) => {
    const id = account._id || account.uid || account.id;
    return {
      _id: account._id,
      id,
      uid: id,
      displayName: account.displayName,
      email: account.email,
      role: account.role,
      photoURL: account.photoURL,
      createdAt: account.createdAt,
    };
  });
}

export async function listManagedAccounts(companyCode?: string, branchId?: string) {
  const query = new URLSearchParams();
  if (companyCode) query.set('companyCode', companyCode);
  if (branchId) query.set('branchId', branchId);
  const queryString = query.toString();
  const headers = branchId ? { 'x-branch-id': branchId } : undefined;
  const response = await apiRequest<AccountEnvelope | ManagedAccount[]>(
    `/auth/users${queryString ? `?${queryString}` : ''}`,
    { headers },
  );
  return accountList(response);
}

export async function updateManagedAccountRole(id: string, role: string, branchId?: string) {
  await apiRequest(`/auth/users/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: { role },
    headers: branchId ? { 'x-branch-id': branchId } : undefined,
  });
}

export type AssignableRole = {
  _id?: string;
  companyCode?: string;
  role: string;
  level: number;
  displayName?: string;
};

export async function listAssignableRoles(companyCode?: string): Promise<AssignableRole[]> {
  const query = companyCode ? `?companyCode=${encodeURIComponent(companyCode)}` : '';
  const response = await apiRequest<{ data?: AssignableRole[] } | AssignableRole[]>(`/role-permissions${query}`);
  const roles = Array.isArray(response) ? response : Array.isArray(response?.data) ? response.data : [];
  return roles.map((role) => ({
    _id: role._id,
    companyCode: role.companyCode,
    role: role.role,
    level: role.level,
    displayName: role.displayName,
  }));
}
