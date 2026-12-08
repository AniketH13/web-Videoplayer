import {
  STANDARD_QUALITY_TIERS,
  type VideoQualityTier,
  type VideoSource,
} from '../types/trivia';

export interface CloudinaryConfig {
  cloudName: string;
  uploadPreset: string;
}

export interface CloudinaryUploadResponse {
  public_id: string;
  version?: number;
  secure_url: string;
  playback_url?: string;
  width?: number;
  height?: number;
  duration?: number;
  bytes?: number;
  original_filename?: string;
  format?: string;
}

export interface UploadVideoOptions {
  file: File;
  cloudName: string;
  uploadPreset: string;
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
}

const CLOUD_NAME_STORAGE_KEY = 'quizstream_cloudinary_cloud_name';
const UPLOAD_PRESET_STORAGE_KEY = 'quizstream_cloudinary_upload_preset';

const TIER_LANDSCAPE_DIMENSIONS: Record<
  VideoQualityTier,
  { width: number; height: number }
> = {
  1080: { width: 1920, height: 1080 },
  720: { width: 1280, height: 720 },
  480: { width: 854, height: 480 },
  360: { width: 640, height: 360 },
};

export function loadCloudinaryConfig(): CloudinaryConfig {
  const envCloud =
    (import.meta.env.VITE_CLOUDINARY_CLOUD_NAME as string | undefined)?.trim() ??
    '';
  const envPreset =
    (
      import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET as string | undefined
    )?.trim() ?? '';

  return {
    cloudName: localStorage.getItem(CLOUD_NAME_STORAGE_KEY)?.trim() || envCloud,
    uploadPreset:
      localStorage.getItem(UPLOAD_PRESET_STORAGE_KEY)?.trim() || envPreset,
  };
}

export function saveCloudinaryConfig(config: CloudinaryConfig): void {
  const cloud = config.cloudName.trim();
  const preset = config.uploadPreset.trim();
  if (cloud) {
    localStorage.setItem(CLOUD_NAME_STORAGE_KEY, cloud);
  } else {
    localStorage.removeItem(CLOUD_NAME_STORAGE_KEY);
  }
  if (preset) {
    localStorage.setItem(UPLOAD_PRESET_STORAGE_KEY, preset);
  } else {
    localStorage.removeItem(UPLOAD_PRESET_STORAGE_KEY);
  }
}

/**
 * Computes effective 16:9 vertical quality height from raw pixel dimensions.
 * Handles landscape 16:9 (1920x1080 -> 1080), ultrawide cinema (1920x804 -> 1080),
 * and mobile portrait reels (1080x1920 -> 1080).
 */
export function normalizeVideoQualityHeight(
  width?: number,
  height?: number
): number | undefined {
  if (!width || !height || width <= 0 || height <= 0) {
    return height && height > 0 ? height : undefined;
  }

  if (height > width) {
    // Portrait video: short edge determines 360p/480p/720p/1080p tier
    return Math.max(width, Math.round((height * 9) / 16));
  }

  // Landscape or square video
  return Math.max(height, Math.round((width * 9) / 16));
}

/**
 * Returns quality tiers (from highest to lowest) that do not exceed maxHeight.
 * Always includes 360p as the minimum tier if a sub-360p clip is uploaded.
 */
export function getAvailableQualityTiers(
  maxHeight?: number
): VideoQualityTier[] {
  if (!maxHeight || maxHeight <= 0) {
    return [...STANDARD_QUALITY_TIERS];
  }

  // Allow small compression/cropping tolerance (e.g. 1072px counts as 1080p)
  const effectiveMax = maxHeight + 16;
  const tiers = STANDARD_QUALITY_TIERS.filter((tier) => tier <= effectiveMax);
  return tiers.length > 0 ? tiers : [360];
}

function encodePublicIdPath(publicId: string): string {
  return publicId
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

export function buildCloudinaryVideoSource(params: {
  cloudName: string;
  uploadResult: CloudinaryUploadResponse;
  displayTitle?: string;
}): VideoSource {
  const cloud = encodeURIComponent(params.cloudName.trim());
  const { uploadResult } = params;
  const encodedId = encodePublicIdPath(uploadResult.public_id);
  const versionSegment = uploadResult.version ? `v${uploadResult.version}/` : '';
  const isPortrait =
    Boolean(uploadResult.width && uploadResult.height) &&
    (uploadResult.height ?? 0) > (uploadResult.width ?? 0);

  const maxHeight = normalizeVideoQualityHeight(
    uploadResult.width,
    uploadResult.height
  );
  const availableTiers = getAvailableQualityTiers(maxHeight);

  const qualityUrls: Partial<Record<VideoQualityTier, string>> = {};
  for (const tier of availableTiers) {
    const box = TIER_LANDSCAPE_DIMENSIONS[tier];
    const targetW = isPortrait ? box.height : box.width;
    const targetH = isPortrait ? box.width : box.height;
    qualityUrls[tier] =
      `https://res.cloudinary.com/${cloud}/video/upload/` +
      `c_limit,w_${targetW},h_${targetH},f_mp4,vc_h264,ac_aac,q_auto/` +
      `${versionSegment}${encodedId}.mp4`;
  }

  const hlsUrl =
    uploadResult.playback_url ||
    `https://res.cloudinary.com/${cloud}/video/upload/sp_auto/${versionSegment}${encodedId}.m3u8`;

  const preferredFallbackUrl =
    qualityUrls[720] ??
    qualityUrls[availableTiers[0]] ??
    uploadResult.secure_url;

  const fallbackName =
    uploadResult.original_filename || uploadResult.public_id.split('/').pop() || 'Cloud Video';

  return {
    type: 'cloud',
    id: `cld_${uploadResult.public_id.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
    title: params.displayTitle?.trim() || fallbackName,
    url: preferredFallbackUrl,
    hlsUrl,
    qualityUrls,
    maxHeight,
    fileSize: uploadResult.bytes,
  };
}

export function buildCustomHlsVideoSource(
  rawHlsUrl: string,
  customTitle?: string
): VideoSource | null {
  const trimmed = rawHlsUrl.trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    const fileLabel =
      parsed.pathname.split('/').filter(Boolean).pop()?.replace(/\.m3u8$/i, '') ||
      'HLS Stream';
    const idHash = btoa(trimmed).replace(/[^a-zA-Z0-9]/g, '').slice(0, 20);

    return {
      type: 'cloud',
      id: `hls_${idHash}`,
      title: customTitle?.trim() || `Stream (${fileLabel})`,
      url: trimmed,
      hlsUrl: trimmed,
    };
  } catch {
    return null;
  }
}

export function uploadVideoToCloudinary({
  file,
  cloudName,
  uploadPreset,
  onProgress,
  signal,
}: UploadVideoOptions): Promise<CloudinaryUploadResponse> {
  const cleanCloud = cloudName.trim();
  const cleanPreset = uploadPreset.trim();

  if (!cleanCloud || !cleanPreset) {
    return Promise.reject(
      new Error('Cloudinary Cloud Name and Unsigned Upload Preset are required.')
    );
  }

  return new Promise<CloudinaryUploadResponse>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(
      cleanCloud
    )}/video/upload`;

    xhr.open('POST', endpoint, true);

    const handleAbort = () => {
      xhr.abort();
      reject(new Error('Upload cancelled.'));
    };

    if (signal) {
      if (signal.aborted) {
        handleAbort();
        return;
      }
      signal.addEventListener('abort', handleAbort, { once: true });
    }

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        const pct = Math.min(100, Math.round((event.loaded / event.total) * 100));
        onProgress(pct);
      }
    };

    xhr.onload = () => {
      signal?.removeEventListener('abort', handleAbort);
      try {
        const body = JSON.parse(xhr.responseText);
        if (xhr.status >= 200 && xhr.status < 300 && body?.public_id) {
          onProgress?.(100);
          resolve(body as CloudinaryUploadResponse);
        } else {
          const apiMessage =
            body?.error?.message ||
            `Upload failed with status ${xhr.status}. Verify Cloud Name & Unsigned Upload Preset.`;
          reject(new Error(apiMessage));
        }
      } catch {
        reject(new Error('Unexpected response from Cloudinary upload endpoint.'));
      }
    };

    xhr.onerror = () => {
      signal?.removeEventListener('abort', handleAbort);
      reject(
        new Error('Network error while uploading video. Check your internet connection.')
      );
    };

    const formData = new FormData();
    formData.append('file', file);
    formData.append('upload_preset', cleanPreset);

    xhr.send(formData);
  });
}
