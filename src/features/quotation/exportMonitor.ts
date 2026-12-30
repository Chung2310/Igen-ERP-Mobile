import type { GeneratedExportJob, GeneratedFileRef } from './quotationApi';

export const EXPORT_WAIT_MS = 15 * 60_000;
export const EXPORT_REQUEST_MS = 30_000;
const POLL_MS = 2_000;

export class ExportTimeout extends Error {}

// Also settle when a native transport, token refresh or response reader ignores abort.
export async function boundedRequest<T>(
  run: (signal: AbortSignal) => Promise<T>, ms: number, message: string, parent?: AbortSignal,
): Promise<T> {
  if (parent?.aborted) throw new Error('Đã dừng theo dõi.');
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let cancel: () => void;
  const limit = new Promise<never>((_, reject) => {
    cancel = () => { reject(new Error('Đã dừng theo dõi.')); controller.abort(); };
    parent?.addEventListener('abort', cancel, { once: true });
    timer = setTimeout(() => { reject(new ExportTimeout(message)); controller.abort(); }, ms);
  });
  try {
    return await Promise.race([run(controller.signal), limit]);
  } finally {
    clearTimeout(timer);
    parent?.removeEventListener('abort', cancel!);
  }
}

function pause(ms: number, signal: AbortSignal) {
  return new Promise<void>(resolve => {
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    signal.addEventListener('abort', finish, { once: true });
    if (signal.aborted) finish();
  });
}

export type ExportResult = { job: GeneratedExportJob | null; file: GeneratedFileRef | null };
export type ExportState = {
  status: 'checking' | 'paused' | 'empty' | GeneratedExportJob['status'];
  jobId?: string;
  file?: GeneratedFileRef;
  message?: string;
};

export function transientFailure(error: unknown) {
  const status = (error as { status?: number } | null)?.status;
  return !status || status === 408 || status === 429 || status >= 500;
}

export async function watchExport({
  signal, latest, publish, expectedId, uncertain, previousId,
}: {
  signal: AbortSignal;
  latest: (signal: AbortSignal) => Promise<ExportResult>;
  publish: (state: ExportState) => void;
  expectedId?: string;
  uncertain?: boolean;
  previousId?: string;
}) {
  const deadline = Date.now() + EXPORT_WAIT_MS;
  let failures = 0;
  let missing = 0;
  let jobId = expectedId;
  const stop = (message: string) => publish({ status: 'paused', jobId, message });
  while (!signal.aborted && Date.now() < deadline) {
    let delay = POLL_MS;
    try {
      const { job, file } = await boundedRequest(latest,
        Math.min(EXPORT_REQUEST_MS, deadline - Date.now()), 'Kiểm tra tiến độ quá thời gian chờ.', signal);
      if (signal.aborted) return;
      if (Date.now() >= deadline) break;
      if (job && !['queued', 'running', 'completed', 'failed'].includes(job.status)) {
        return stop('Trạng thái tạo file không hợp lệ. Hãy kiểm tra lại.');
      }
      const pending = job?.status === 'queued' || job?.status === 'running';
      // An old completed file must not be mistaken for the result of a new request.
      if ((jobId && job?.id !== jobId) || (uncertain && !pending && (!job || job.id === previousId))) {
        if (++missing >= 4) {
          if (jobId) return stop('Chưa tìm thấy tác vụ vừa gửi. Kiểm tra lại trạng thái chứng từ.');
          return publish({ status: 'empty', message: 'Chưa xác nhận được yêu cầu tạo file. Hãy kiểm tra lại trước khi gửi yêu cầu mới.' });
        }
        publish({ status: 'checking', jobId, message: 'Đang kiểm tra xem ERP đã nhận yêu cầu tạo file chưa…' });
      } else if (job?.status === 'failed') {
        return publish({ status: 'failed', jobId: job.id, message: job.error || 'ERP không tạo được file.' });
      } else if (pending) {
        jobId = job.id;
        uncertain = false;
        missing = 0;
        publish({ status: job.status, jobId });
      } else if (file?.id) {
        return publish({ status: 'completed', jobId: job?.id, file });
      } else if (job?.status === 'completed') {
        if (++missing >= 4) return stop('ERP đã xử lý xong nhưng file chưa sẵn sàng để tải.');
        publish({ status: 'checking', jobId: job.id, message: 'Đang chờ file sẵn sàng…' });
      } else {
        return publish({ status: 'empty' });
      }
      failures = 0;
    } catch (error) {
      if (signal.aborted) return;
      if (Date.now() >= deadline) break;
      if (!transientFailure(error)) return stop(error instanceof Error ? error.message : 'Không xem được tiến độ.');
      if (++failures >= 4) return stop('Mất kết nối với ERP. File có thể vẫn đang được tạo.');
      delay *= 2 ** (failures - 1);
      publish({ status: 'checking', jobId, message: 'Kết nối gián đoạn. Đang thử kiểm tra lại…' });
    }
    await pause(Math.min(delay, Math.max(0, deadline - Date.now())), signal);
  }
  if (!signal.aborted) stop('Đã chờ 15 phút. ERP có thể vẫn đang tạo file. Bạn có thể kiểm tra lại sau.');
}
