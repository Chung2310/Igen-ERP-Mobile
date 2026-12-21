import { File as ExpoFile } from 'expo-file-system';
import { ApiError, apiRequest } from '@/core/network/apiClient';
import { getResourceUploadLimits } from '@/features/resourcesApi';
import { checkResourceUploadSize, ResourceUploadSizeError, type ResourceUploadLimits } from '@/features/resourceUploadLimits';
import type {
  ChatAttachment,
  ChatColleague,
  ChatMessage,
  ChatRoom,
} from '@/features/chat/types';

export async function getChatRooms(signal?: AbortSignal): Promise<ChatRoom[]> {
  const res = await apiRequest<{ data?: ChatRoom[] }>('/chat/rooms', { signal });
  return res?.data ?? [];
}

export async function getChatRoomById(roomId: string, signal?: AbortSignal): Promise<ChatRoom> {
  const res = await apiRequest<{ data: ChatRoom }>(`/chat/rooms/${encodeURIComponent(roomId)}`, {
    signal,
  });
  return res.data;
}

export async function createChatRoom(payload: {
  isGroup: boolean;
  memberIds: string[];
  name?: string;
}): Promise<ChatRoom> {
  const res = await apiRequest<{ data: ChatRoom }>('/chat/rooms', {
    method: 'POST',
    body: payload,
  });
  return res.data;
}

export async function getChatMessages(
  roomId: string,
  limit = 40,
  beforeDate?: string,
  signal?: AbortSignal,
): Promise<ChatMessage[]> {
  const qs = new URLSearchParams({ limit: String(limit) });
  if (beforeDate) qs.set('beforeDate', beforeDate);
  const res = await apiRequest<{ data?: ChatMessage[] }>(
    `/chat/rooms/${encodeURIComponent(roomId)}/messages?${qs.toString()}`,
    { signal },
  );
  const list = res?.data ?? [];
  // Server returns newest-first (createdAt: -1); normalize to chronological (oldest -> newest) for chat thread.
  return [...list].sort(
    (a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime(),
  );
}

export async function sendChatMessage(
  roomId: string,
  content: string,
  options: { attachments?: ChatAttachment[]; replyTo?: string } = {},
): Promise<ChatMessage> {
  const payload: {
    content: string;
    attachments?: ChatAttachment[];
    replyTo?: string;
  } = { content };
  if (options.attachments && options.attachments.length > 0) {
    payload.attachments = options.attachments;
  }
  if (options.replyTo) {
    payload.replyTo = options.replyTo;
  }
  const res = await apiRequest<{ data: ChatMessage }>(
    `/chat/rooms/${encodeURIComponent(roomId)}/messages`,
    {
      method: 'POST',
      body: payload,
    },
  );
  return res.data;
}

export async function markChatRoomAsRead(roomId: string): Promise<void> {
  try {
    await apiRequest(`/chat/rooms/${encodeURIComponent(roomId)}/read`, {
      method: 'POST',
    });
  } catch {
    // Non-blocking: server read marker failure should not break chat UI.
  }
}

export async function togglePinChatRoom(roomId: string): Promise<ChatRoom> {
  const res = await apiRequest<{ data: ChatRoom }>(
    `/chat/rooms/${encodeURIComponent(roomId)}/toggle-pin`,
    { method: 'POST' },
  );
  return res.data;
}

export async function pinChatMessage(roomId: string, messageId: string): Promise<void> {
  await apiRequest(`/chat/rooms/${encodeURIComponent(roomId)}/pin`, {
    method: 'POST',
    body: { messageId },
  });
}

export async function deleteChatMessage(roomId: string, messageId: string): Promise<ChatMessage> {
  const res = await apiRequest<{ data: ChatMessage }>(
    `/chat/rooms/${encodeURIComponent(roomId)}/messages/${encodeURIComponent(messageId)}`,
    { method: 'DELETE' },
  );
  return res.data;
}

export async function reactToChatMessage(
  roomId: string,
  messageId: string,
  emoji: string,
): Promise<ChatMessage> {
  const res = await apiRequest<{ data: ChatMessage }>(
    `/chat/rooms/${encodeURIComponent(roomId)}/messages/${encodeURIComponent(messageId)}/react`,
    {
      method: 'POST',
      body: { emoji },
    },
  );
  return res.data;
}

export async function getChatColleagues(signal?: AbortSignal): Promise<ChatColleague[]> {
  const res = await apiRequest<{ data?: ChatColleague[]; users?: ChatColleague[] }>(
    '/auth/users/colleagues',
    { signal },
  );
  return res?.data ?? res?.users ?? [];
}

export async function getChatUploadLimits(): Promise<ResourceUploadLimits> {
  return getResourceUploadLimits();
}

export { checkResourceUploadSize as checkChatUploadSize, ResourceUploadSizeError as ChatUploadSizeError };

function normalizeChatMimeType(mimeType?: string, fileName?: string): string {
  const raw = (mimeType || '').trim().toLowerCase();
  if (raw === 'audio/m4a' || raw === 'audio/x-m4a') return 'audio/mp4';
  if (raw && raw !== 'application/octet-stream') return raw;
  const ext = (fileName || '').split('?')[0].split('.').pop()?.toLowerCase();
  switch (ext) {
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'png':
      return 'image/png';
    case 'webp':
      return 'image/webp';
    case 'gif':
      return 'image/gif';
    case 'mp4':
      return 'video/mp4';
    case 'mov':
      return 'video/quicktime';
    case 'm4a':
      return 'audio/mp4';
    case 'mp3':
      return 'audio/mpeg';
    case 'wav':
      return 'audio/wav';
    case 'caf':
      return 'audio/x-caf';
    case '3gp':
      return 'audio/3gpp';
    case 'pdf':
      return 'application/pdf';
    default:
      return raw || 'application/octet-stream';
  }
}

async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Không đọc được dữ liệu tệp trên thiết bị.'));
    reader.onload = () => {
      const dataUrl = String(reader.result ?? '');
      const commaIdx = dataUrl.indexOf(',');
      if (commaIdx < 0) {
        reject(new Error('Không đọc được dữ liệu tệp trên thiết bị.'));
      } else {
        resolve(dataUrl.slice(commaIdx + 1));
      }
    };
    reader.readAsDataURL(blob);
  });
}

async function uriToDataUrl(
  uri: string,
  mimeType: string,
  fileName: string,
  limits: ResourceUploadLimits,
): Promise<{ dataUrl: string; byteSize: number }> {
  const checkSize = (size: number) => checkResourceUploadSize({ name: fileName, mimeType, size }, limits);
  const base64Bytes = (value: string) => Math.max(0, Math.floor(value.length * 3 / 4) - (value.endsWith('==') ? 2 : value.endsWith('=') ? 1 : 0));
  if (uri.startsWith('data:')) {
    const commaIdx = uri.indexOf(',');
    const b64 = commaIdx >= 0 ? uri.slice(commaIdx + 1) : '';
    const byteSize = base64Bytes(b64);
    checkSize(byteSize);
    return { dataUrl: uri, byteSize };
  }

  let knownSize = 0;
  try {
    const localFile = new ExpoFile(uri);
    if (localFile.exists && typeof localFile.size === 'number' && localFile.size > 0) {
      knownSize = localFile.size;
    }
  } catch {
    // Ignore stat errors on provider-backed URIs; size will be checked below.
  }
  checkSize(knownSize);

  let base64 = '';
  try {
    const response = await fetch(uri);
    if (response.ok) {
      const blob = await response.blob();
      checkSize(blob.size);
      if (!knownSize && blob.size > 0) {
        knownSize = blob.size;
      }
      base64 = await blobToBase64(blob);
    }
  } catch (err) {
    if (err instanceof ResourceUploadSizeError) {
      throw err;
    }
    // Fall back to ExpoFile below if fetch is unsupported for this URI.
  }

  if (!base64) {
    const localFile = new ExpoFile(uri);
    base64 = await localFile.base64();
  }
  if (!base64) {
    throw new Error('Không đọc được dữ liệu tệp trên thiết bị.');
  }
  const byteSize = Math.max(knownSize, base64Bytes(base64));
  checkSize(byteSize);
  return {
    dataUrl: `data:${mimeType};base64,${base64}`,
    byteSize,
  };
}

export async function uploadChatAttachment(file: {
  uri: string;
  name: string;
  mimeType?: string;
  size?: number;
}, uploadLimits?: ResourceUploadLimits): Promise<ChatAttachment> {
  const mimeType = normalizeChatMimeType(file.mimeType, file.name);
  const limits = uploadLimits || await getChatUploadLimits();
  checkResourceUploadSize({ ...file, mimeType }, limits);
  const { dataUrl, byteSize } = await uriToDataUrl(file.uri, mimeType, file.name, limits);
  const finalSize =
    typeof file.size === 'number' && Number.isFinite(file.size) && file.size > 0
      ? Math.max(file.size, byteSize)
      : byteSize;

  const res = await apiRequest<{
    url?: string;
    uploadToken?: string;
    data?: { url?: string; uploadToken?: string };
  }>('/media/upload', {
    method: 'POST',
    body: {
      file: dataUrl,
      sourceType: 'chat.attachment',
      fileName: file.name,
      mimeType,
      size: finalSize,
    },
  }).catch((cause: unknown) => {
    if (cause instanceof ApiError && cause.status === 413) {
      throw new ResourceUploadSizeError(`Không thể gửi tệp “${file.name}”. ${cause.message}`);
    }
    throw cause;
  });
  const url = res?.url ?? res?.data?.url;
  const uploadToken = res?.uploadToken ?? res?.data?.uploadToken;
  if (!url) throw new Error('Máy chủ không trả về đường dẫn tệp.');
  return {
    url,
    name: file.name,
    type: mimeType,
    size: finalSize,
    ...(uploadToken ? { uploadToken } : {}),
  };
}

