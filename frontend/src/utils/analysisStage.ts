import type { AnalysisStatus } from '../types/replay';

/**
 * currentStage is "code: text" (see backend AnalysisProgress). The code says where a run is:
 * starting/downloading/cutting/loading while the worker sets up, streaming once video is analysed,
 * finalizing when the whole video is read and the results are being put together.
 * The mock engine reports its own codes (hit_scan, …), which count as analysing.
 */
export const stageCode = (status?: AnalysisStatus): string =>
  (status?.currentStage ?? '').match(/^([a-z_]+):/i)?.[1]?.toLowerCase() ?? '';

/** "streaming: Đang phân tích..." -> "Đang phân tích...". */
export const stageText = (status?: AnalysisStatus): string => {
  if (!status) return 'Đang kết nối máy phân tích…';
  const raw = status.currentStage || '';
  const text = raw.replace(/^[a-z_]+:\s*/i, '').trim();
  if (!text || /^[a-z_]+$/i.test(text)) return status.status === 'QUEUED' ? 'Đang chờ trong hàng đợi' : 'Đang phân tích';
  return text;
};

export const ANALYSIS_PHASES = ['Hàng đợi', 'Tải video', 'Nạp AI', 'Phân tích', 'Tổng hợp', 'Hoàn tất'] as const;

/**
 * The percent only once video is being analysed. Before that the bar stands near 0 however long the queue or the
 * download takes, so a word says more than "0%"; stageText carries the download's own percent.
 */
export const progressLabel = (status?: AnalysisStatus): string => {
  const phase = analysisPhase(status);
  if (phase === 0) return 'Đang chờ';
  return phase < 3 ? 'Đang chuẩn bị' : `${status?.progressPercent ?? 0}%`;
};

/** Index into ANALYSIS_PHASES. Works for the mock engine and the GPU worker alike. */
export const analysisPhase = (status?: AnalysisStatus): number => {
  if (!status || status.status === 'QUEUED' || status.status === 'NONE') return 0;
  if (status.status === 'COMPLETED') return 5;
  const code = stageCode(status);
  if (code === 'starting' || code === 'downloading' || code === 'cutting') return 1;
  if (code === 'loading') return 2;
  if (code === 'finalizing') return 4;
  return 3;
};
