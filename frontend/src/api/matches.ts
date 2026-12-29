import axios, { AxiosProgressEvent } from 'axios';
import apiClient from './client';
import type { Match, MatchVideo, Paged } from '../types/match';

/** Matches the signed-in user owns, their video, and the public library. */

export interface CreateMatchInput {
  playerAName: string;
  playerBName: string;
  upperPlayer: string;
  lowerPlayer: string;
  matchDate?: string;
  title?: string;
  description?: string;
}

export type UpdateMatchInput = Partial<Pick<Match,
  'playerAName' | 'playerBName' | 'upperPlayer' | 'lowerPlayer' | 'matchDate' | 'title' | 'description'
  | 'startGame' | 'startScoreA' | 'startScoreB'>>;

/** Every published match (that matches search): the home page counts the library's real totals from them. */
export const listAllPublicMatches = async (search?: string): Promise<Match[]> => {
  const size = 100;
  const first = await listPublicMatches({ page: 0, size, search });
  const rest = await Promise.all(
    Array.from({ length: Math.max(0, first.pagination.totalPages - 1) }, (_, i) => listPublicMatches({ page: i + 1, size, search })),
  );
  return [first, ...rest].flatMap((page) => page.data);
};

export const getMatch = async (id: string | number) => (await apiClient.get<Match>(`/matches/${id}`)).data;

export const listMyMatches = async (params: { page: number; size: number; status?: string }) =>
  (await apiClient.get<Paged<Match>>('/matches', { params })).data;

export const createMatch = async (input: CreateMatchInput) => (await apiClient.post<Match>('/matches', input)).data;

export const updateMatch = async (id: string | number, input: UpdateMatchInput) =>
  (await apiClient.put<Match>(`/matches/${id}`, input)).data;

export const deleteMatch = async (id: string | number) => {
  await apiClient.delete(`/matches/${id}`);
};

export const getMatchVideo = async (id: string | number) =>
  (await apiClient.get<MatchVideo>(`/matches/${id}/video`)).data;

/** startSeconds/endSeconds pick the part to analyse, in seconds of the YouTube video; omit for the whole video. */
export const attachYoutubeVideo = async (
  id: string | number,
  url: string,
  segment: { startSeconds?: number | null; endSeconds?: number | null } = {},
) =>
  (await apiClient.post<MatchVideo>(`/matches/${id}/videos/youtube`, {
    url,
    startSeconds: segment.startSeconds ?? null,
    endSeconds: segment.endSeconds ?? null,
  })).data;

export interface UploadCallbacks {
  onStage: (stage: 'uploading' | 'verifying') => void;
  onProgress: (progress: UploadProgress) => void;
}

export interface UploadProgress {
  loaded: number;
  total: number;
  /** Averaged over the last seconds; 0 until it can be measured. */
  bytesPerSecond: number;
}

/** A connection that sends nothing for this long is taken as lost. */
const STALL_MS = 2 * 60_000;
/** Parts sent at once. A browser opens at most six connections to one host. */
const PARTS_AT_ONCE = 6;
/** A failed part is sent again this many times, not the whole file. */
const PART_RETRIES = 3;
/** After the last byte the server still has to store the file before it answers. */
const CONFIRM_MS = 10 * 60_000;

/**
 * Request options that report bytes and speed. There is no limit on the total time, since a 2 GB file on a
 * slow line needs more than any fixed limit: only a connection that has stopped moving is given up.
 */
const trackUpload = (file: File, onProgress: UploadCallbacks['onProgress']) => {
  const controller = new AbortController();
  let watchdog = window.setTimeout(() => controller.abort(), STALL_MS);
  let since = Date.now();
  let measured = 0;
  let bytesPerSecond = 0;
  const report = (loaded: number, total: number) => {
    upload.sent = loaded;
    window.clearTimeout(watchdog);
    watchdog = window.setTimeout(() => controller.abort(), loaded < total ? STALL_MS : CONFIRM_MS);
    const elapsed = (Date.now() - since) / 1000;
    if (elapsed >= 1) {
      const speed = Math.max(0, loaded - measured) / elapsed;
      bytesPerSecond = bytesPerSecond ? bytesPerSecond * 0.7 + speed * 0.3 : speed;
      since = Date.now();
      measured = loaded;
    }
    onProgress({ loaded, total, bytesPerSecond });
  };
  const upload = {
    sent: 0,
    report,
    abort: () => controller.abort(),
    stop: () => window.clearTimeout(watchdog),
    config: {
      timeout: 0,
      signal: controller.signal,
      onUploadProgress: (e: AxiosProgressEvent) => report(e.loaded, e.total ?? file.size),
    },
  };
  return upload;
};

/** Sends the parts of a file to their own links, several at a time. */
const uploadParts = async (file: File, partSize: number, urls: string[], track: ReturnType<typeof trackUpload>) => {
  const sent = urls.map(() => 0);
  const sendPart = async (index: number) => {
    const part = file.slice(index * partSize, (index + 1) * partSize);
    for (let attempt = 0; ; attempt += 1) {
      try {
        await axios.put(urls[index], part, {
          timeout: 0,
          signal: track.config.signal,
          onUploadProgress: (e: AxiosProgressEvent) => {
            sent[index] = Math.min(e.loaded, part.size);
            track.report(sent.reduce((sum, bytes) => sum + bytes, 0), file.size);
          },
        });
        return;
      } catch (err) {
        if (track.config.signal.aborted || attempt >= PART_RETRIES) throw err;
        sent[index] = 0;
        await new Promise((resolve) => window.setTimeout(resolve, 1000 * 2 ** attempt));
      }
    }
  };
  let next = 0;
  const sendRemaining = async () => {
    while (next < urls.length) {
      const index = next;
      next += 1;
      await sendPart(index);
    }
  };
  try {
    await Promise.all(Array.from({ length: PARTS_AT_ONCE }, sendRemaining));
  } catch (err) {
    track.abort();
    throw err;
  }
};

interface PresignedUpload {
  uploadUrl: string;
  storagePath: string;
  /** Set for files larger than one part. */
  uploadId?: string | null;
  partSize?: number | null;
  partUrls?: string[] | null;
}

/**
 * Uploads a video straight to object storage with a presigned URL (NFR-VID-04), then registers it. When
 * presigning fails or the storage refuses the file, it goes through the backend instead. A connection lost
 * halfway is reported, not silently started again from 0%, and a failure while registering does not upload
 * the whole video a second time.
 */
export const uploadMatchVideo = async (id: string | number, file: File, cb: UploadCallbacks): Promise<MatchVideo> => {
  let storagePath: string;
  let uploadId: string | undefined;
  const toStorage = trackUpload(file, cb.onProgress);
  try {
    const presigned = (await apiClient.post<PresignedUpload>(
      `/matches/${id}/videos/upload-url`,
      { fileName: file.name, fileSize: file.size, mimeType: file.type || 'video/mp4' },
    )).data;
    storagePath = presigned.storagePath;
    cb.onStage('uploading');
    if (presigned.uploadId && presigned.partUrls && presigned.partSize) {
      uploadId = presigned.uploadId;
      await uploadParts(file, presigned.partSize, presigned.partUrls, toStorage);
    } else {
      await axios.put(presigned.uploadUrl, file, toStorage.config);
    }
  } catch (presignErr) {
    const refused = axios.isAxiosError(presignErr) && presignErr.response;
    if (toStorage.sent > 0 && !refused) throw presignErr;
    console.warn('Presigned PUT không khả dụng, tự động chuyển sang Direct Upload:', presignErr);
    toStorage.stop();
    cb.onProgress({ loaded: 0, total: file.size, bytesPerSecond: 0 });
    cb.onStage('uploading');
    const toBackend = trackUpload(file, cb.onProgress);
    const form = new FormData();
    form.append('file', file);
    try {
      return (await apiClient.post<MatchVideo>(`/matches/${id}/videos/direct-upload`, form, {
        ...toBackend.config,
        headers: { 'Content-Type': 'multipart/form-data' },
      })).data;
    } finally {
      toBackend.stop();
    }
  } finally {
    toStorage.stop();
  }

  cb.onStage('verifying');
  return (await apiClient.post<MatchVideo>(`/matches/${id}/videos/complete`, {
    storagePath,
    fileName: file.name,
    fileSize: file.size,
    uploadId,
  })).data;
};

export const listPublicMatches = async (params: { page: number; size: number; search?: string }) =>
  (await apiClient.get<Paged<Match>>('/public-matches', { params })).data;

export const getPublicMatch = async (id: string | number) =>
  (await apiClient.get<Match>(`/public-matches/${id}`)).data;

export const getPublicMatchVideo = async (id: string | number) =>
  (await apiClient.get<MatchVideo>(`/public-matches/${id}/video`)).data;
