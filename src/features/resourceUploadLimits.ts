export type ResourceUploadLimits = { image: number; video: number; raw: number };

// Compatibility with ERP versions that do not yet expose /media/upload-limits.
export const DEFAULT_RESOURCE_UPLOAD_LIMITS: ResourceUploadLimits = {
  image: 10 * 1024 * 1024,
  video: 100 * 1024 * 1024,
  raw: 10 * 1024 * 1024,
};

export class ResourceUploadSizeError extends Error {}

function formatMegabytes(bytes: number) {
  return `${Number((bytes / (1024 * 1024)).toFixed(1)).toLocaleString('vi-VN')} MB`;
}

export function checkResourceUploadSize(
  asset: { name: string; mimeType?: string; size?: number },
  limits: ResourceUploadLimits,
) {
  const mime = (asset.mimeType || '').toLowerCase();
  const type = mime.startsWith('video/') || mime.startsWith('audio/') || /\.(mp4|mov|webm|avi|mkv|m4v|wmv|mp3|wav|flac|aac|m4a|ogg|opus|aiff)$/i.test(asset.name)
    ? 'video'
    : mime.startsWith('image/') || mime === 'application/pdf' || /\.(png|jpe?g|webp|gif|bmp|svg|tiff?|avif|heic|pdf)$/i.test(asset.name)
      ? 'image'
      : 'raw';
  const maxBytes = limits[type];
  if (typeof asset.size === 'number' && asset.size > maxBytes) {
    throw new ResourceUploadSizeError(
      `Tệp “${asset.name}” có dung lượng ${formatMegabytes(asset.size)}, vượt mức tối đa ${formatMegabytes(maxBytes)} mỗi tệp. Vui lòng nén hoặc chọn tệp nhỏ hơn.`,
    );
  }
}
