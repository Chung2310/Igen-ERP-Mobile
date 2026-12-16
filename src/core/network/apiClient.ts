import { clearAccessToken, getAccessToken, saveAccessToken } from '@/core/auth/authSession';
import { notifySessionInvalidation } from '@/core/auth/sessionInvalidation';
import { updateAuthSessionSocketToken } from '@/core/auth/sessionSocket';
import { requestAiConsentPrompt, type AiDisclosure } from './aiConsentPrompt';

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

type ApiRequestOptions = Omit<RequestInit, 'body'> & {
  body?: unknown;
  responseType?: 'json' | 'blob';
  accessToken?: string;
  /** Send this request without the current access token. */
  skipAuth?: boolean;
  /** Do not attempt refresh-token renewal after a 401 response. */
  skipRefresh?: boolean;
  /** Internal replay guard; only a pre-handler consent rejection may be retried. */
  consentRetried?: boolean;
};

const configuredUrl = process.env.EXPO_PUBLIC_API_URL?.replace(/\/+$/, '');
const apiBaseUrl = configuredUrl
  ? (/\/api\/v1$/i.test(configuredUrl) ? configuredUrl : `${configuredUrl}/api/v1`)
  : undefined;

let refreshInFlight: Promise<string | null> | null = null;

function getApiUrl(path: string) {
  if (!apiBaseUrl) {
    throw new Error('Thiếu EXPO_PUBLIC_API_URL. Hãy cấu hình địa chỉ dự án ERP trong tệp .env.');
  }
  return `${apiBaseUrl}/${path.replace(/^\/+/, '')}`;
}

async function parseResponse(response: Response): Promise<unknown> {
  const responseText = await response.text();
  if (!responseText) return undefined;
  try {
    return JSON.parse(responseText);
  } catch {
    return responseText;
  }
}

function messageFrom(result: unknown, fallback: string) {
  if (typeof result === 'object' && result !== null) {
    if ('message' in result && typeof result.message === 'string' && result.message.trim()) {
      return result.message;
    }
    if ('error' in result) {
      if (typeof result.error === 'string' && result.error.trim()) return result.error;
      if (typeof result.error === 'object' && result.error !== null && 'message' in result.error
        && typeof result.error.message === 'string' && result.error.message.trim()) {
        return result.error.message;
      }
    }
  }
  return fallback;
}

function sessionInvalidationFrom(result: unknown) {
  if (typeof result !== 'object' || result === null) return undefined;
  const value = result as { code?: unknown; message?: unknown };
  const code = typeof value.code === 'string' ? value.code : undefined;
  const message = typeof value.message === 'string' ? value.message : undefined;
  const replacedByAnotherDevice = message?.toLocaleLowerCase().includes('thiết bị khác')
    || message?.toLocaleLowerCase().includes('phiên đăng nhập đã được sử dụng');
  if (code === 'SESSION_REPLACED' || code === 'ACCOUNT_ACCESS_CHANGED' || replacedByAnotherDevice) {
    return {
      code: code || 'SESSION_REPLACED',
      message: message || 'Phiên đăng nhập đã được sử dụng trên thiết bị khác. Vui lòng đăng nhập lại.',
    };
  }
  return undefined;
}

async function refreshAccessToken(): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight;

  const pending = (async () => {
    try {
      const response = await fetch(getApiUrl('/auth/refresh-token'), {
        method: 'POST',
        credentials: 'include',
        headers: new Headers(),
      });
      const result = await parseResponse(response) as { accessToken?: string } | undefined;
      if (!response.ok || !result?.accessToken) {
        const invalidation = sessionInvalidationFrom(result);
        if (invalidation) notifySessionInvalidation(invalidation);
        await clearAccessToken();
        return null;
      }
      await saveAccessToken(result.accessToken);
      updateAuthSessionSocketToken(result.accessToken);
      return result.accessToken;
    } catch {
      return null;
    }
  })();

  refreshInFlight = pending;
  try {
    return await pending;
  } finally {
    if (refreshInFlight === pending) refreshInFlight = null;
  }
}

/** Shared API entry point for the ERP server. EXPO_PUBLIC_API_URL may be an origin or end in /api/v1. */
export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const { accessToken, skipAuth = false, skipRefresh = false, responseType = 'json', consentRetried = false, body, headers: requestHeaders, ...requestOptions } = options;

  const send = (token?: string) => {
    const headers = new Headers(requestHeaders);
    if (token && !skipAuth) headers.set('Authorization', `Bearer ${token}`);

    let requestBody: BodyInit | undefined;
    if (body !== undefined) {
      const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;
      const isBlob = typeof Blob !== 'undefined' && body instanceof Blob;
      if (isFormData || isBlob || typeof body === 'string') {
        requestBody = body as BodyInit;
      } else {
        headers.set('Content-Type', 'application/json');
        requestBody = JSON.stringify(body);
      }
    }

    return fetch(getApiUrl(path), {
      ...requestOptions,
      credentials: requestOptions.credentials ?? 'include',
      headers,
      body: requestBody,
    });
  };

  const currentToken = skipAuth ? undefined : (accessToken ?? getAccessToken() ?? undefined);
  const needsQuotationConsent = /^\/quotation\//.test(path) && /\/(?:analyze|suggest)(?:\?|$)/.test(path) && requestOptions.method === 'POST';
  if (needsQuotationConsent) {
    const state = await apiRequest<{ data: { accepted: boolean } }>('/privacy/ai-consents');
    if (!state.data.accepted) {
      const disclosure = await apiRequest<{ data: AiDisclosure }>('/privacy/ai-disclosures');
      const accepted = await requestAiConsentPrompt(disclosure.data);
      if (!accepted) throw new ApiError('Bạn chưa đồng ý chia sẻ dữ liệu AI. Chưa gửi yêu cầu phân tích.', 428);
    }
    if (!currentToken || currentToken !== getAccessToken() || requestOptions.signal?.aborted) throw new ApiError('Phiên đăng nhập đã thay đổi hoặc yêu cầu đã hủy. Hãy thử lại.', 401);
  }
  let response = await send(currentToken);

  if (response.status === 401 && !skipAuth && !skipRefresh && !/\/auth\/(login|refresh-token|logout)\b/i.test(path)) {
    const renewedToken = await refreshAccessToken();
    if (renewedToken) response = await send(renewedToken);
  }

  if (!response.ok) {
    const result = await parseResponse(response);
    if (response.status === 428 && !consentRetried && (result as { code?: string })?.code === 'AI_CONSENT_REQUIRED') {
      const originalToken = getAccessToken();
      const accepted = await requestAiConsentPrompt((result as { disclosure?: AiDisclosure }).disclosure);
      if (accepted && originalToken && getAccessToken() === originalToken && !requestOptions.signal?.aborted) {
        // A disclosure in the response proves rejection occurred in the pre-handler middleware.
        if ((result as { disclosure?: AiDisclosure }).disclosure) return apiRequest<T>(path, { ...options, consentRetried: true });
        throw new ApiError('Đã lưu đồng ý. Hãy gửi lại yêu cầu sau khi kiểm tra kết quả trước đó.', 428);
      }
    }
    const invalidation = sessionInvalidationFrom(result);
    if (invalidation) notifySessionInvalidation(invalidation);
    const isOverloadStatus = response.status >= 500 || response.status === 429;
    const errorMessage = isOverloadStatus
      ? 'Hệ thống đang quá tải, vui lòng thử lại sau.'
      : messageFrom(result, 'Không thể xử lý yêu cầu, vui lòng thử lại sau.');
    throw new ApiError(errorMessage, response.status, result);
  }

  if (responseType === 'blob') return await response.blob() as T;

  const result = await parseResponse(response);
  return result as T;
}
