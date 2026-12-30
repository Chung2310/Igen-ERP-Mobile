import { apiRequest } from '@/core/network/apiClient';

export type Campaign = {
  _id: string;
  title: string;
  status: string;
  startDate: string;
  endDate: string;
  platforms: string[];
  sourceBrief: string;
  waitingForIgenCut?: boolean;
  statistics: { totalSlots: number; publishedSlots: number; failedSlots: number };
};
export type Slot = {
  _id: string;
  scheduledAt: string;
  topicBrief: string;
  platform?: string;
  status: string;
  errorMessage?: string;
  publishedPostUrl?: string;
  draftContent?: { title?: string; bodyText?: string };
  content?: { title?: string; bodyText?: string; imageUrl?: string; videoUrl?: string; mediaUrls?: string[] };
};
export type Account = { _id: string; platform: string; displayName?: string; username?: string; isConnected: boolean; isMock?: boolean };
type CalendarSlot = Slot & { campaignId: string; campaignTitle: string };
type Plan = { brief: string; start: string; end: string; times: string[]; accounts: Account[] };
type Job = { state: 'running' | 'failed'; message: string } | { state: 'completed'; campaign: Campaign };

export function vnDate(date = new Date()) {
  return new Date(date.getTime() + 7 * 3600000).toISOString().slice(0, 10);
}

export function monthRange(month: string, offset = 0) {
  const date = new Date(month + '-01T00:00:00Z');
  date.setUTCMonth(date.getUTCMonth() + offset);
  const startDate = date.toISOString().slice(0, 10);
  date.setUTCMonth(date.getUTCMonth() + 1, 0);
  return { startDate, endDate: date.toISOString().slice(0, 10) };
}

export function buildPlan({ brief, start, end, times, accounts }: Plan) {
  if (brief.trim().length < 3) throw new Error('Nhập mục tiêu và nội dung chiến dịch.');
  if (start < vnDate() || end < start) throw new Error('Kiểm tra lại ngày bắt đầu và kết thúc.');
  if (!times.length || times.length > 5 || new Set(times).size !== times.length ||
      times.some(time => !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))) throw new Error('Chọn từ 1 đến 5 giờ đăng khác nhau.');
  if (Date.parse(start + 'T' + [...times].sort()[0] + ':00+07:00') < Date.now() + 900000) {
    throw new Error('Giờ đăng đầu tiên cần cách hiện tại ít nhất 15 phút.');
  }
  const days = 1 + (Date.parse(end) - Date.parse(start)) / 86400000;
  if (!Number.isInteger(days) || days < 1 || days > 93 || days * times.length > 450) {
    throw new Error('Một chiến dịch tối đa 93 ngày và 450 bài đăng.');
  }
  const integrationIds: Record<string, string[]> = {};
  for (const item of accounts) {
    if (!item.isConnected || !item._id || !['Facebook', 'Zalo'].includes(item.platform)) continue;
    (integrationIds[item.platform] ??= []).push(item._id);
  }
  const platforms = Object.keys(integrationIds);
  if (!platforms.length) throw new Error('Chọn tài khoản Facebook hoặc Zalo OA đã kết nối.');
  return {
    sourceBrief: brief.trim(), campaignType: 'campaign', startDate: start, endDate: end,
    postsPerDay: times.length, postingTimes: [...times].sort(), timezone: 'Asia/Bangkok',
    platforms, integrationIds, candidateCount: 3, publishMode: 'manual', publishNow: false,
    aiMediaTypes: Array<'image' | 'video'>(days * times.length).fill('image'),
    mediaPolicy: 'auto', imageMode: 'ai', studioImageRatio: '1:1',
  };
}

export type CampaignPlan = ReturnType<typeof buildPlan>;

export function schedule(plan: CampaignPlan) {
  return plan.aiMediaTypes.map((media, i) => {
    const day = Math.floor(i / plan.postsPerDay);
    return {
      day,
      date: new Date(Date.parse(plan.startDate) + day * 86400000).toISOString().slice(0, 10),
      time: plan.postingTimes[i % plan.postsPerDay],
      platform: plan.platforms[i % plan.platforms.length],
      media,
      index: i,
    };
  });
}

export function applyWeek(plan: CampaignPlan, week: number) {
  const posts = schedule(plan);
  const size = 7 * plan.postsPerDay;
  const aiMediaTypes = posts.map(post => {
    const source = posts[week * size + post.index % size];
    return post.platform === 'Zalo' ? 'image' as const : source?.media ?? post.media;
  });
  return { ...plan, aiMediaTypes };
}

async function request<T>(path: string, signal: AbortSignal, options: Parameters<typeof apiRequest>[1] = {}) {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal.aborted) cancel();
  signal.addEventListener('abort', cancel);
  const timeout = setTimeout(cancel, 45000);
  try {
    const response = await apiRequest<{ data: T }>('/marketing-campaigns' + path, { ...options, signal: controller.signal });
    return response.data;
  } catch (error) {
    if (controller.signal.aborted) throw new Error('Máy chủ chưa phản hồi. Hãy kiểm tra trạng thái trước khi thử lại.');
    throw error;
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener('abort', cancel);
  }
}

const id = encodeURIComponent;
export type Action = 'activate' | 'pause' | 'resume' | 'cancel';
export type PostAction = 'approve' | 'retry' | 'reject' | 'content';
export const campaigns = {
  list: (page: number, signal: AbortSignal) =>
    request<{ campaigns: Campaign[]; pagination: { totalPages: number; total: number } }>('?page=' + page + '&limit=15', signal),
  calendar: (month: string, signal: AbortSignal) => {
    const { startDate, endDate } = monthRange(month);
    return request<{ slots: CalendarSlot[] }>('/calendar?startDate=' + startDate + '&endDate=' + endDate, signal);
  },
  detail: (key: string, signal: AbortSignal) =>
    request<{ campaign: Campaign; slots: Slot[] }>('/' + id(key), signal),
  accounts: (signal: AbortSignal) => request<Account[]>('/accounts', signal),
  change: (key: string, action: Action, signal: AbortSignal) =>
    request('/' + id(key) + '/' + action, signal, { method: 'POST' }),
  post: (key: string, slot: string, action: PostAction, signal: AbortSignal, text = '') =>
    request('/' + id(key) + '/slots/' + id(slot) + '/' + action, signal, {
      method: action === 'content' ? 'PATCH' : 'POST',
      body: action === 'content' ? { bodyText: text.trim() } : action === 'reject' ? { reason: text.trim() } : {},
    }),
  estimate: (body: CampaignPlan, signal: AbortSignal) =>
    request<{ usesCredits: boolean; estimatedCredits: number; estimatedCalls: number; totalSlots: number }>(
      '/estimate-ai', signal, { method: 'POST', body }),
  async start(plan: ReturnType<typeof buildPlan>, key: string, signal: AbortSignal) {
    const result = await request<{ jobId: string }>('/creation-jobs', signal, {
      method: 'POST', headers: { 'Idempotency-Key': key }, body: plan,
    });
    if (result?.jobId !== key) throw new Error('Máy chủ chưa xác nhận lượt tạo. Kiểm tra lại trước khi thử tiếp.');
  },
  status: (key: string, signal: AbortSignal) => request<Job>('/creation-jobs/' + id(key), signal),
};
