import React, { useCallback, useEffect, useState, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import { 
  ArrowLeft, CheckCircle2, UploadCloud, AlertCircle, RefreshCw,
  Sparkles, Check, AlertTriangle, Ban, Play, Youtube, Link2, ArrowUpDown, Film, Scissors
} from 'lucide-react';
import { CameraCourt } from '../components/court/CameraCourt';
import { StartScoreForm } from '../components/match/StartScoreForm';
import { StepIndicator } from '../components/match/StepIndicator';
import { EditMatchInfo } from '../components/match/EditMatchInfo';
import { UploadProgressPanel } from '../components/match/UploadProgressPanel';
import { SegmentSlider } from '../components/match/SegmentSlider';
import { YouTubePicker, type YouTubePickerHandle } from '../components/match/YouTubePicker';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { ConnectionError } from '../components/ui/ConnectionError';
import { attachYoutubeVideo, getMatch, getMatchVideo, updateMatch, uploadMatchVideo } from '../api/matches';
import type { UploadProgress } from '../api/matches';
import { cancelAnalysis, dispatchAnalysis, getAnalysisStatus, retryAnalysis } from '../api/analysis';
import { errorMessage, isNetworkError, isServerDown } from '../api/errors';
import { can, canAny } from '../auth/session';
import type { Match, MatchVideo } from '../types/match';
import type { AnalysisStatus } from '../types/replay';
import { finishClockInput, formatClockInput, formatLongClock, parseClock, segmentLabel } from '../utils/clock';
import { ANALYSIS_PHASES, analysisPhase, stageText } from '../utils/analysisStage';
import { decimal1 } from '../utils/numbers';

/** Same patterns the backend accepts: watch?v=, youtu.be/, /shorts/, /live/ and /embed/ links. */
const YOUTUBE_ID = /^(?:https?:\/\/)?(?:(?:www\.|m\.|music\.)?youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|live\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})(?:[?&#/].*)?$/;
const parseYoutubeId = (url: string) => url.trim().match(YOUTUBE_ID)?.[1] ?? null;
/** The moment a link points at ("?t=600", "?t=1h2m3s", "&start=90") as field text, or ''. */
const linkedStart = (url: string) => {
  const [, h, m, sec] = url.match(/[?&#](?:t|start)=(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?(?=&|#|\s*$)/) ?? [];
  const total = Number(h ?? 0) * 3600 + Number(m ?? 0) * 60 + Number(sec ?? 0);
  return total > 0 ? formatLongClock(total) : '';
};
// Same floor as the backend (VideoService.MIN_SEGMENT_SECONDS): a few rallies
const MIN_SEGMENT_SECONDS = 30;

/** Same check as the backend (VideoService.looksLikeMp4), made before the upload instead of after it. */
const looksLikeMp4 = async (file: File) => {
  try {
    const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    return head.length === 12 && String.fromCharCode(...head.subarray(4, 8)) === 'ftyp';
  } catch {
    return false; // the browser could not read the file
  }
};

/** "Đã chạy 1:23", ticking every second, so the set-up steps visibly move between status polls. */
const ElapsedSince: React.FC<{ startedAt?: string | null }> = ({ startedAt }) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const started = startedAt ? new Date(startedAt).getTime() : NaN;
  if (!Number.isFinite(started)) return null;
  return <li className="ml-auto text-ink/55 tabular-nums">Đã chạy {formatLongClock((now - started) / 1000)}</li>;
};

const QUEUE_HINT_MS = 30_000;

/** Shown while a run waits in the queue: a worker normally takes it within seconds, so a longer wait needs a reason. */
const QueueHint: React.FC = () => {
  const [late, setLate] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setLate(true), QUEUE_HINT_MS);
    return () => window.clearTimeout(timer);
  }, []);
  if (!late) return null;
  return (
    <p className="px-3 py-2.5 rounded-md bg-pb/10 text-sm text-ink flex items-start gap-2" role="status">
      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-pb" aria-hidden />
      <span>
        Chưa có máy phân tích nào nhận trận này. Máy có thể đang tắt hoặc đang bận với trận khác. Trận vẫn giữ chỗ trong hàng đợi
        và tự chạy khi có máy, bạn có thể đóng trang này.
      </span>
    </p>
  );
};

/** Name plates laid over the video frame: upper (far) player at the top, lower (near) at the bottom. */
const SidePlates: React.FC<{ upper: string; lower: string }> = ({ upper, lower }) => (
  <div className="pointer-events-none absolute inset-0 flex flex-col justify-between items-start p-3 pb-14">
    <span className="rounded-md bg-pa/90 px-2.5 py-1 text-sm font-semibold text-white shadow">Sân trên · {upper}</span>
    <span className="rounded-md bg-pb/90 px-2.5 py-1 text-sm font-semibold text-white shadow">Sân dưới · {lower}</span>
  </div>
);

export const MatchDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [match, setMatch] = useState<Match | null>(null);
  const [video, setVideo] = useState<MatchVideo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [serverDown, setServerDown] = useState(false);

  // Analysis State
  const [analysisStatus, setAnalysisStatus] = useState<AnalysisStatus | null>(null);
  const [dispatchingAnalysis, setDispatchingAnalysis] = useState(false);
  const [cancellingAnalysis, setCancellingAnalysis] = useState(false);
  const [retryingAnalysis, setRetryingAnalysis] = useState(false);
  const [cancelSuccessMsg, setCancelSuccessMsg] = useState<string | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<'again' | 'cancel' | null>(null);

  // Upload state
  const [uploadProgress, setUploadProgress] = useState<UploadProgress>({ loaded: 0, total: 0, bytesPerSecond: 0 });
  const [uploadStatus, setUploadStatus] = useState<'idle' | 'presigning' | 'uploading' | 'verifying' | 'error'>('idle');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  /** The coach picked the wrong video, or the analysis of this one failed: choose another. */
  const [changingVideo, setChangingVideo] = useState(false);
  // A YouTube link instead of a file
  const [videoSource, setVideoSource] = useState<'file' | 'youtube'>('file');
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [youtubeSaving, setYoutubeSaving] = useState(false);
  const [youtubeError, setYoutubeError] = useState<string | null>(null);
  const youtubeId = parseYoutubeId(youtubeUrl);
  // Optional part of the YouTube video to analyse, typed as "30:00" or "30" (minutes)
  const [segmentStart, setSegmentStart] = useState('');
  const [segmentEnd, setSegmentEnd] = useState('');
  const pickerRef = useRef<YouTubePickerHandle>(null);
  /** Length of the linked video; null while the player does not know it or cannot play it. */
  const [videoLength, setVideoLength] = useState<number | null>(null);
  const segmentTypedRef = useRef(false);
  const editingSegment = changingVideo && video?.videoSourceType === 'YOUTUBE' && youtubeId === video.youtubeVideoId;

  // Local preview of the chosen file, before anything is uploaded
  const [dragOver, setDragOver] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [swappingSides, setSwappingSides] = useState(false);
  const [swapError, setSwapError] = useState<string | null>(null);
  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);
  const uploadBusy = uploadStatus === 'presigning' || uploadStatus === 'uploading' || uploadStatus === 'verifying';

  const fetchAnalysisStatus = useCallback(async () => {
    try {
      const status = await getAnalysisStatus(id!);
      setAnalysisStatus(status);
      return status;
    } catch (err) {
      console.error('Không thể lấy trạng thái phân tích AI:', err);
      return null;
    }
  }, [id]);

  const fetchMatchDetails = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      setServerDown(false);
      const loaded = await getMatch(id!);
      setMatch(loaded);

      // Nếu match đã READY, ANALYZING hoặc COMPLETED, thử lấy metadata video
      if (loaded.status !== 'DRAFT') {
        try {
          setVideo(await getMatchVideo(id!));
        } catch {
          // Bỏ qua nếu chưa có video
        }

        // Lấy thông tin phân tích AI
        await fetchAnalysisStatus();
      }
    } catch (err) {
      setServerDown(isServerDown(err));
      setError(errorMessage(err, 'Không thể tải thông tin trận đấu.'));
    } finally {
      setLoading(false);
    }
  }, [id, fetchAnalysisStatus]);

  // Polling tiến trình phân tích khi status đang là QUEUED hoặc PROCESSING
  const matchStatus = match?.status;
  useEffect(() => {
    let intervalId: ReturnType<typeof setInterval> | undefined;
    if (matchStatus && (matchStatus === 'ANALYZING' || analysisStatus?.status === 'QUEUED' || analysisStatus?.status === 'PROCESSING')) {
      intervalId = setInterval(async () => {
        const latest = await fetchAnalysisStatus();
        if (latest && (latest.status === 'COMPLETED' || latest.status === 'FAILED' || latest.status === 'CANCELLED')) {
          clearInterval(intervalId);
          // Cập nhật lại trạng thái match
          setMatch(await getMatch(id!));
        }
      }, 2000);
    }

    return () => {
      if (intervalId) clearInterval(intervalId);
    };
  }, [id, matchStatus, analysisStatus?.status, fetchAnalysisStatus]);

  const handleStartAnalysis = async () => {
    if (!id) return;
    setConfirming(null);
    setDispatchingAnalysis(true);
    setAnalysisError(null);
    setCancelSuccessMsg(null);

    try {
      await dispatchAnalysis(id);
      // Lập tức chuyển match sang trạng thái ANALYZING
      if (match) {
        setMatch({ ...match, status: 'ANALYZING' });
      }
      await fetchAnalysisStatus();
    } catch (err) {
      setAnalysisError(errorMessage(err, 'Không thể khởi động phân tích AI. Vui lòng thử lại.'));
    } finally {
      setDispatchingAnalysis(false);
    }
  };

  const handleCancelAnalysis = async () => {
    if (!id) return;
    setConfirming(null);

    setCancellingAnalysis(true);
    setAnalysisError(null);

    try {
      setAnalysisStatus(await cancelAnalysis(id));
      if (match) {
        setMatch({ ...match, status: 'READY' });
      }
      setCancelSuccessMsg('Đã hủy phiên phân tích AI thành công.');
      setTimeout(() => setCancelSuccessMsg(null), 4000);
    } catch (err) {
      setAnalysisError(errorMessage(err, 'Không thể hủy phiên phân tích. Vui lòng thử lại.'));
    } finally {
      setCancellingAnalysis(false);
    }
  };

  const handleRetryAnalysis = async () => {
    if (!id) return;
    setRetryingAnalysis(true);
    setAnalysisError(null);
    setCancelSuccessMsg(null);

    try {
      await retryAnalysis(id);
      if (match) {
        setMatch({ ...match, status: 'ANALYZING' });
      }
      await fetchAnalysisStatus();
    } catch (err) {
      setAnalysisError(errorMessage(err, 'Không thể thử lại phân tích AI. Vui lòng thử lại.'));
    } finally {
      setRetryingAnalysis(false);
    }
  };

  useEffect(() => {
    if (id) {
      fetchMatchDetails();
    }
  }, [id, fetchMatchDetails]);

  const acceptFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.type && file.type !== 'video/mp4') {
      setUploadError('Chỉ nhận video MP4. Hãy chuyển định dạng rồi chọn lại.');
      return;
    }
    if (file.size > 2 * 1024 * 1024 * 1024) {
      setUploadError('Video lớn hơn 2 GB. Hãy cắt ngắn hoặc giảm độ phân giải rồi chọn lại.');
      return;
    }
    if (!(await looksLikeMp4(file))) {
      setUploadError('File này bị hỏng hoặc không phải video MP4. Hãy chọn file khác.');
      return;
    }

    setSelectedFile(file);
    setUploadError(null);
    setUploadStatus('idle');
    setUploadProgress({ loaded: 0, total: file.size, bytesPerSecond: 0 });
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    acceptFile(e.target.files?.[0]);
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    acceptFile(e.dataTransfer.files?.[0]);
  };

  // The coach confirms sides against the preview; a wrong side mislabels every stroke later.
  const handleSwapSides = async () => {
    if (!id || !match) return;
    setSwappingSides(true);
    setSwapError(null);
    try {
      setMatch(await updateMatch(id, { upperPlayer: match.lowerPlayer, lowerPlayer: match.upperPlayer }));
    } catch (err) {
      setSwapError(errorMessage(err, 'Chưa đổi được sân. Hãy thử lại.'));
    } finally {
      setSwappingSides(false);
    }
  };

  /** The last run was about the previous video, so its result no longer applies. */
  const videoReplaced = () => {
    setAnalysisStatus(null);
    setChangingVideo(false);
  };

  const keepCurrentVideo = () => {
    setChangingVideo(false);
    setSelectedFile(null);
    setUploadStatus('idle');
    setUploadError(null);
    setYoutubeUrl('');
    setYoutubeError(null);
  };

  const changeYoutubeUrl = (url: string) => {
    const nextId = parseYoutubeId(url);
    if (nextId && nextId !== youtubeId) {
      setSegmentStart(linkedStart(url));
      setSegmentEnd('');
    }
    setYoutubeUrl(url);
    setYoutubeError(null);
  };

  /** Opens the form again with the saved link and times, to correct only the part to analyse. */
  const editSegment = () => {
    setVideoSource('youtube');
    setYoutubeUrl(video?.youtubeUrl ?? '');
    setSegmentStart(video?.segmentStartSeconds ? formatLongClock(Number(video.segmentStartSeconds)) : '');
    setSegmentEnd(video?.segmentEndSeconds != null ? formatLongClock(Number(video.segmentEndSeconds)) : '');
    setYoutubeError(null);
    setChangingVideo(true);
  };

  /** What is wrong with the chosen part, or null. Checked on every change and again before saving. */
  const segmentProblem = (startText: string, endText: string, length = videoLength): string | null => {
    const start = parseClock(startText);
    const end = parseClock(endText);
    if (Number.isNaN(start) || Number.isNaN(end)) {
      return 'Thời điểm chưa đúng. Phút và giây phải dưới 60, ví dụ 9:10 hoặc 1:05:30.';
    }
    // The player rounds the length, so a second over is still the end of the video.
    if (length && (end ?? 0) > length + 1) {
      return `Video chỉ dài ${formatLongClock(length)}. Để trống ô Đến nếu muốn phân tích đến hết video.`;
    }
    if (length && start && start > length - MIN_SEGMENT_SECONDS) {
      return `Video chỉ dài ${formatLongClock(length)}. Hãy chọn thời điểm bắt đầu sớm hơn.`;
    }
    if (end != null && end - (start ?? 0) < MIN_SEGMENT_SECONDS) {
      return 'Thời điểm kết thúc phải sau thời điểm bắt đầu ít nhất 30 giây.';
    }
    return null;
  };

  // Times from the link or an earlier save can lie outside the video; that shows once its length is known.
  useEffect(() => {
    if (videoLength != null && (segmentStart || segmentEnd)) setYoutubeError(segmentProblem(segmentStart, segmentEnd));
  }, [videoLength]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Sets one end of the part and says at once when the two do not fit. */
  const changeSegment = (key: 'start' | 'end', text: string) => {
    (key === 'start' ? setSegmentStart : setSegmentEnd)(text);
    const problem = key === 'start' ? segmentProblem(text, segmentEnd) : segmentProblem(segmentStart, text);
    setYoutubeError(problem);
    return problem;
  };

  /** A handle was dragged: the ends of the video are the empty fields. */
  const dragSegment = (key: 'start' | 'end', seconds: number) => {
    const atTheEnd = key === 'start' ? seconds <= 0 : videoLength != null && seconds >= videoLength;
    changeSegment(key, atTheEnd ? '' : formatLongClock(seconds));
    pickerRef.current?.seek(seconds);
  };

  const handleUseYoutube = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id) return;
    if (!youtubeId) {
      setYoutubeError('Link chưa đúng. Hãy dán link dạng youtube.com/watch?v=… hoặc youtu.be/…');
      return;
    }
    const startSeconds = parseClock(segmentStart);
    const endSeconds = parseClock(segmentEnd);
    const problem = segmentProblem(segmentStart, segmentEnd);
    if (problem) {
      setYoutubeError(problem);
      return;
    }
    setYoutubeSaving(true);
    setYoutubeError(null);
    try {
      setVideo(await attachYoutubeVideo(id, youtubeUrl.trim(), { startSeconds, endSeconds }));
      if (match) setMatch({ ...match, status: 'READY' });
      videoReplaced();
      setYoutubeUrl('');
      setSegmentStart('');
      setSegmentEnd('');
    } catch (err) {
      setYoutubeError(errorMessage(err, 'Không lưu được link YouTube. Hãy thử lại.'));
    } finally {
      setYoutubeSaving(false);
    }
  };

  const handleUpload = async () => {
    if (!selectedFile || !id) return;

    setUploadStatus('presigning');
    setUploadError(null);
    setUploadProgress({ loaded: 0, total: selectedFile.size, bytesPerSecond: 0 });

    try {
      const uploaded = await uploadMatchVideo(id, selectedFile, {
        onStage: setUploadStatus,
        onProgress: setUploadProgress,
      });
      setVideo(uploaded);
      if (match) {
        setMatch({ ...match, status: 'READY' });
      }
      videoReplaced();
      setUploadStatus('idle');
      setSelectedFile(null);
    } catch (err) {
      console.error('Lỗi trong tiến trình upload video:', err);
      setUploadStatus('error');
      setUploadError(
        errorMessage(
          err,
          isNetworkError(err)
            ? 'Mất kết nối trong lúc tải video lên. Hãy kiểm tra mạng rồi bấm "Thử tải lại".'
            : 'Upload video không thành công. Vui lòng kiểm tra lại file.',
        ),
      );
    }
  };

  if (loading) {
    return (
      <div className="min-h-[calc(100vh-140px)] flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-pitch border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (serverDown) return <ConnectionError onRetry={fetchMatchDetails} />;

  if (error || !match) {
    return (
      <div className="min-h-[calc(100vh-140px)] flex flex-col items-center justify-center px-4 text-center">
        <div className="w-12 h-12 rounded-full bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-700 mb-4">
          <AlertCircle className="w-6 h-6" />
        </div>
        <h2 className="text-xl font-bold text-ink mb-2">Không tìm thấy trận đấu</h2>
        <p className="text-ink/70 text-sm max-w-md mb-6">{error || 'Trận đấu không tồn tại hoặc đã bị xóa.'}</p>
        <Link
          to="/my-matches"
          className="px-6 py-2.5 rounded-full bg-pitch hover:bg-pitch-deep text-white text-sm font-semibold transition-colors"
        >
          Về danh sách trận đấu
        </Link>
      </div>
    );
  }

  // The same permissions the server checks for each action.
  const mayEdit = canAny('MATCH_MANAGE', 'ADMIN_MATCH_EDIT');
  const mayUpload = canAny('VIDEO_UPLOAD', 'ADMIN_MATCH_EDIT');
  const mayAnalyze = can('ANALYSIS_RUN');
  const mayControlRun = canAny('ANALYSIS_RUN', 'ADMIN_AI_MANAGE');
  const analyzed = match.status === 'ANALYZED' || match.status === 'COMPLETED' || match.status === 'PUBLISHED';
  const analyzing = match.status === 'ANALYZING';
  const upperName = match.upperPlayer === 'PLAYER_B' ? match.playerBName : match.playerAName;
  const lowerName = match.upperPlayer === 'PLAYER_B' ? match.playerAName : match.playerBName;
  const players = `${match.playerAName} gặp ${match.playerBName}`;
  const subtitle = match.title && match.title !== players ? match.title : null;
  // Nothing to lose in a finished analysis without rallies: the video or its part was the wrong one.
  const nothingFound = (match.status === 'ANALYZED' || match.status === 'COMPLETED') && match.totalRallies === 0;
  const choosingVideo = match.status === 'DRAFT' || ((match.status === 'READY' || nothingFound) && changingVideo);
  const step = choosingVideo ? 2 : analyzed ? 4 : 3;
  const progress = analysisStatus?.progressPercent ?? 0;
  const lastRunFailed = analysisStatus?.status === 'FAILED' || analysisStatus?.status === 'UNSUPPORTED';

  // Beside what is wrong: under the link while the link is not readable, else by the times and the button.
  const youtubeErrorBox = youtubeError && (
    <div
      ref={el => el?.scrollIntoView({ block: 'nearest' })}
      className="px-3 py-2.5 rounded-md bg-loss/10 text-sm text-loss flex items-center gap-2"
      role="alert"
    >
      <AlertCircle className="w-4 h-4 shrink-0" aria-hidden />
      <span>{youtubeError}</span>
    </div>
  );

  return (
    <div className="w-full py-8 max-w-6xl mx-auto space-y-6 font-vn">
      <header className="space-y-3">
        <Link to="/my-matches" className="inline-flex items-center gap-1.5 text-sm text-ink/70 hover:text-ink transition-colors">
          <ArrowLeft className="w-4 h-4" />
          <span>Trận của tôi</span>
        </Link>
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-ink leading-tight">
            {upperName} <span className="font-normal text-ink/65">gặp</span> {lowerName}
          </h1>
          <p className="text-sm text-ink/70 mt-1">
            {match.matchDate ? new Intl.DateTimeFormat('vi-VN', { dateStyle: 'long' }).format(new Date(match.matchDate)) : null}
            {subtitle && <> · {subtitle}</>}
          </p>
        </div>
        {!analyzing && mayEdit && <EditMatchInfo match={match} onSaved={setMatch} />}
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* What to do next: the only part of this page that changes */}
        <section className={`${choosingVideo ? 'lg:col-span-8' : 'lg:col-span-7'} rounded-lg bg-sheet border border-ink/10 p-6 space-y-5`} aria-label="Bước tiếp theo">
          {(!analyzed || choosingVideo) && <StepIndicator current={step} />}

          {cancelSuccessMsg && (
            <div className="px-3 py-2.5 rounded-md bg-pitch-soft text-sm text-pitch-deep flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{cancelSuccessMsg}</span>
            </div>
          )}
          {analysisError && (
            <div className="px-3 py-2.5 rounded-md bg-loss/10 text-sm text-loss flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{analysisError}</span>
            </div>
          )}

          {choosingVideo && !mayUpload && (
            <p className="text-sm text-ink/70">Trận chưa có video. Vai trò của bạn không có quyền tải video lên.</p>
          )}
          {choosingVideo && mayUpload && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold text-ink">{editingSegment ? 'Sửa đoạn phân tích' : changingVideo ? 'Đổi video khác' : 'Video trận đấu'}</h2>
                  <p className="text-sm text-ink/70 mt-1">
                    {videoSource === 'file'
                      ? 'MP4, tối đa 2 GB. Giữ trang này mở cho đến khi tải xong.'
                      : 'Dán link một video YouTube công khai, rồi chọn cả video hoặc chỉ một đoạn để phân tích.'}
                  </p>
                </div>
                <div role="tablist" aria-label="Nguồn video" className="inline-flex self-start shrink-0 p-1 rounded-lg bg-ink/[0.06]">
                  {([
                    { key: 'file', label: 'Tải file lên', icon: UploadCloud },
                    { key: 'youtube', label: 'Link YouTube', icon: Youtube },
                  ] as const).map(tab => (
                    <button
                      key={tab.key}
                      type="button"
                      role="tab"
                      aria-selected={videoSource === tab.key}
                      onClick={() => setVideoSource(tab.key)}
                      disabled={uploadBusy || youtubeSaving}
                      className={`flex items-center gap-1.5 px-3 h-8 rounded-md text-sm font-medium transition-colors disabled:opacity-50 ${
                        videoSource === tab.key ? 'bg-sheet text-ink shadow-sm' : 'text-ink/70 hover:text-ink'
                      }`}
                    >
                      <tab.icon className="w-4 h-4" aria-hidden />
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* One 16:9 frame for both sources: the picture the coach will check sides against */}
              {videoSource === 'file' ? (
                <>
                  <input ref={fileInputRef} type="file" accept="video/mp4" onChange={handleFileSelect} className="hidden" />
                  {previewUrl ? (
                    <div className="relative aspect-video rounded-lg overflow-hidden bg-ink">
                      <video src={previewUrl} controls muted playsInline preload="metadata" className="w-full h-full object-contain" />
                      <SidePlates upper={upperName} lower={lowerName} />
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      onDragOver={e => { e.preventDefault(); setDragOver(true); }}
                      onDragLeave={() => setDragOver(false)}
                      onDrop={handleDrop}
                      className={`w-full aspect-video rounded-lg border-2 border-dashed flex flex-col items-center justify-center gap-3 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pitch/50 ${
                        dragOver ? 'border-pitch bg-pitch-soft' : 'border-ink/20 bg-ground/60 hover:border-pitch/60 hover:bg-pitch-soft/50'
                      }`}
                    >
                      <span className="w-14 h-14 rounded-full bg-pitch text-white flex items-center justify-center">
                        <UploadCloud className="w-7 h-7" aria-hidden />
                      </span>
                      <span className="text-base font-semibold text-ink">{dragOver ? 'Thả video vào đây' : 'Kéo video vào đây, hoặc bấm để chọn'}</span>
                      <span className="text-sm text-ink/70">MP4, tối đa 2 GB · xem trước ngay, chưa tải lên</span>
                      {uploadError && !selectedFile && (
                        <span className="px-3 py-2 rounded-md bg-loss/10 text-sm text-loss flex items-center gap-2" role="alert">
                          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden />
                          {uploadError}
                        </span>
                      )}
                    </button>
                  )}

                  {selectedFile && (
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span className="min-w-0 truncate text-ink">
                        <Film className="inline w-4 h-4 mr-1.5 -mt-0.5 text-ink/65" aria-hidden />
                        {selectedFile.name}
                        <span className="text-ink/65 tabular-nums"> · {decimal1(selectedFile.size / (1024 * 1024))} MB</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={uploadBusy}
                        className="shrink-0 font-medium text-pitch hover:text-pitch-deep disabled:opacity-50"
                      >
                        Chọn video khác
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <form id="youtube-form" onSubmit={handleUseYoutube} className="space-y-3">
                  <label htmlFor="youtube-url" className="sr-only">Link YouTube</label>
                  <div className="relative">
                    <Link2 className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink/65" aria-hidden />
                    <input
                      id="youtube-url"
                      name="youtubeUrl"
                      type="url"
                      inputMode="url"
                      autoComplete="off"
                      spellCheck={false}
                      value={youtubeUrl}
                      onChange={e => changeYoutubeUrl(e.target.value)}
                      placeholder="https://www.youtube.com/watch?v=…"
                      className="w-full h-11 pl-9 pr-3 rounded-md bg-sheet border border-ink/15 text-sm text-ink placeholder:text-ink/55 focus:outline-none focus:border-pitch focus:ring-2 focus:ring-pitch/20"
                    />
                  </div>
                  {!youtubeId && youtubeErrorBox}
                  <div className="relative aspect-video rounded-lg overflow-hidden bg-ink flex items-center justify-center">
                    {youtubeId ? (
                      <>
                        <YouTubePicker
                          ref={pickerRef}
                          videoId={youtubeId}
                          startSeconds={parseClock(segmentStart) || 0}
                          onDuration={setVideoLength}
                        />
                        <SidePlates upper={upperName} lower={lowerName} />
                      </>
                    ) : (
                      <span className="text-sm text-white/70 px-6 text-center">
                        {youtubeUrl.trim() && !youtubeError
                          ? 'Chưa nhận ra link. Link cần có dạng youtube.com/watch?v=… hoặc youtu.be/…'
                          : 'Dán link vào ô trên để xem trước video.'}
                      </span>
                    )}
                  </div>
                  {youtubeId && (
                    <fieldset className="space-y-2">
                      <legend className="text-sm font-medium text-ink">
                        Đoạn cần phân tích <span className="font-normal text-ink/65">(không bắt buộc)</span>
                      </legend>
                      {videoLength != null && videoLength > MIN_SEGMENT_SECONDS && (
                        <SegmentSlider
                          duration={videoLength}
                          start={Math.min(parseClock(segmentStart) || 0, videoLength)}
                          end={Math.min(parseClock(segmentEnd) || videoLength, videoLength)}
                          minSeconds={MIN_SEGMENT_SECONDS}
                          onStart={seconds => dragSegment('start', seconds)}
                          onEnd={seconds => dragSegment('end', seconds)}
                        />
                      )}
                      <div className="grid grid-cols-2 gap-3">
                        {([
                          { key: 'start', label: 'Từ', value: segmentStart, set: setSegmentStart, placeholder: '0:00' },
                          { key: 'end', label: 'Đến', value: segmentEnd, set: setSegmentEnd, placeholder: 'Hết video' },
                        ] as const).map(field => (
                          <div key={field.key} className="space-y-1.5">
                            <label className="flex items-center gap-2 text-sm text-ink/70">
                              <span className="shrink-0 w-7">{field.label}</span>
                              <input
                                name={`segment-${field.key}`}
                                inputMode="numeric"
                                autoComplete="off"
                                value={field.value}
                                onChange={e => {
                                  field.set(formatClockInput(e.target.value));
                                segmentTypedRef.current = true;
                                  setYoutubeError(null);
                                }}
                                onBlur={e => {
                                  const text = finishClockInput(e.target.value);
                                  if (!segmentTypedRef.current) return;
                                  segmentTypedRef.current = false;
                                  const problem = changeSegment(field.key, text);
                                  // Show the picture at the typed time, so a slip is seen at once.
                                  const seconds = parseClock(text);
                                  if (!problem && seconds != null) pickerRef.current?.seek(seconds);
                                }}
                                placeholder={field.placeholder}
                                className="w-full h-10 px-3 rounded-md bg-sheet border border-ink/15 text-sm text-ink tabular-nums placeholder:text-ink/55 focus:outline-none focus:border-pitch focus:ring-2 focus:ring-pitch/20"
                              />
                            </label>
                            <button
                              type="button"
                              disabled={videoLength == null}
                              onClick={() => {
                                const at = pickerRef.current?.currentTime();
                                if (at == null) return;
                                changeSegment(field.key, formatLongClock(at));
                              }}
                              className="ml-9 text-sm font-medium text-pitch-deep hover:underline disabled:opacity-50 disabled:no-underline"
                            >
                              Lấy thời điểm đang xem
                            </button>
                          </div>
                        ))}
                      </div>
                      {videoLength != null && !segmentProblem(segmentStart, segmentEnd) && (
                        <p className="text-sm text-ink tabular-nums">
                          {segmentLabel(parseClock(segmentStart), parseClock(segmentEnd))
                            ? <>AI sẽ phân tích <strong>{formatLongClock(Math.min(parseClock(segmentEnd) ?? videoLength, videoLength) - (parseClock(segmentStart) ?? 0))}</strong> trong video dài {formatLongClock(videoLength)}.</>
                            : <>AI sẽ phân tích cả video, dài <strong>{formatLongClock(videoLength)}</strong>.</>}
                        </p>
                      )}
                      <p className="text-xs text-ink/65">
                        {videoLength != null && 'Kéo hai đầu thanh để chọn, video tua theo. '}
                        Gõ số để chỉnh từng giây: 910 là 9:10, 1:5 là 1:05, 30 là phút 30.
                        Trang xem lại vẫn phát cả video YouTube.
                      </p>
                    </fieldset>
                  )}
                  {youtubeId && youtubeErrorBox}
                </form>
              )}

              {/* Sides are wrong more often than anything else; settle them while the picture is on screen */}
              {mayEdit && (previewUrl || (videoSource === 'youtube' && youtubeId)) && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-ground px-4 py-3">
                  <p className="text-sm text-ink">
                    Người ở <strong>nửa sân trên</strong>, xa camera, là <strong className="text-pa">{upperName}</strong>?
                  </p>
                  <button
                    type="button"
                    onClick={handleSwapSides}
                    disabled={swappingSides || uploadBusy || youtubeSaving}
                    className="inline-flex items-center gap-1.5 rounded-full border border-ink/15 bg-sheet px-3 h-8 text-sm font-medium text-ink hover:border-pitch hover:text-pitch-deep transition-colors disabled:opacity-50"
                  >
                    <ArrowUpDown className="w-4 h-4" aria-hidden />
                    {swappingSides ? 'Đang đổi…' : 'Sai, đổi sân'}
                  </button>
                  {swapError && <p className="w-full text-sm text-loss" role="alert">{swapError}</p>}
                </div>
              )}

              {videoSource === 'file' && uploadStatus !== 'idle' && (
                <UploadProgressPanel status={uploadStatus} progress={uploadProgress} />
              )}

              {videoSource === 'file' && uploadError && selectedFile && (
                <div className="px-3 py-2.5 rounded-md bg-loss/10 text-sm text-loss flex items-center gap-2" role="alert">
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden />
                  <span>{uploadError}</span>
                </div>
              )}

              {videoSource === 'file' ? (
                selectedFile && (
                  <button
                    type="button"
                    onClick={handleUpload}
                    disabled={uploadStatus === 'error' ? false : uploadStatus !== 'idle'}
                    className="w-full h-11 rounded-md bg-pitch hover:bg-pitch-deep disabled:opacity-60 text-white font-semibold transition-colors flex items-center justify-center gap-2 text-sm"
                  >
                    {uploadBusy ? (
                      <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" aria-hidden />
                    ) : uploadStatus === 'error' ? (
                      <RefreshCw className="w-4 h-4" aria-hidden />
                    ) : (
                      <UploadCloud className="w-4 h-4" aria-hidden />
                    )}
                    {uploadBusy ? 'Đang tải lên…' : uploadStatus === 'error' ? 'Thử tải lại' : 'Đúng rồi, tải video lên'}
                  </button>
                )
              ) : (
                youtubeId && (
                  <button
                    type="submit"
                    form="youtube-form"
                    disabled={youtubeSaving}
                    className="w-full h-11 rounded-md bg-pitch hover:bg-pitch-deep disabled:opacity-60 text-white font-semibold transition-colors flex items-center justify-center gap-2 text-sm"
                  >
                    {youtubeSaving ? (
                      <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" aria-hidden />
                    ) : (
                      <Youtube className="w-4 h-4" aria-hidden />
                    )}
                    {youtubeSaving ? 'Đang lưu…' : editingSegment ? 'Lưu đoạn này' : 'Đúng rồi, dùng video này'}
                  </button>
                )
              )}
              {changingVideo && (
                <button
                  type="button"
                  onClick={keepCurrentVideo}
                  disabled={uploadBusy || youtubeSaving}
                  className="text-sm text-ink/70 hover:text-ink transition-colors disabled:opacity-50"
                >
                  Giữ video hiện tại
                </button>
              )}
            </div>
          )}

          {match.status === 'READY' && !changingVideo && (
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-semibold text-ink">Video đã sẵn sàng</h2>
                <p className="text-sm text-ink/70 mt-1">
                  AI sẽ tìm từng cú đánh và pha cầu. Bạn xem được trận ngay khi AI bắt đầu, kết quả hiện dần theo từng pha.
                </p>
                {segmentLabel(video?.segmentStartSeconds, video?.segmentEndSeconds) && (
                  <p className="text-sm text-ink mt-2">
                    Chỉ phân tích đoạn{' '}
                    <strong className="tabular-nums">{segmentLabel(video?.segmentStartSeconds, video?.segmentEndSeconds)}</strong>{' '}
                    của video YouTube.
                  </p>
                )}
              </div>
              {analysisStatus?.status === 'CANCELLED' && mayAnalyze && (
                <p className="text-sm text-ink/70">Lần phân tích trước đã dừng. Bấm bên dưới để phân tích lại.</p>
              )}
              {lastRunFailed && (
                <div className="px-3 py-2.5 rounded-md bg-loss/10 text-sm text-loss flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Lần phân tích trước không thành công.{' '}
                    {analysisStatus?.errorMessage || 'Hãy thử lại, hoặc đổi video khác.'}
                  </span>
                </div>
              )}
              {(lastRunFailed ? mayControlRun : mayAnalyze) && (
                <button
                  type="button"
                  onClick={lastRunFailed ? handleRetryAnalysis : handleStartAnalysis}
                  disabled={dispatchingAnalysis || retryingAnalysis}
                  className="w-full h-11 rounded-md bg-pitch hover:bg-pitch-deep disabled:opacity-50 text-white font-semibold transition-colors flex items-center justify-center gap-2 text-sm"
                >
                  {dispatchingAnalysis || retryingAnalysis ? (
                    <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>Phân tích trận đấu</span>
                    </>
                  )}
                </button>
              )}
              {mayUpload && (
                <div className="flex flex-wrap gap-x-5 gap-y-2">
                {video?.videoSourceType === 'YOUTUBE' && (
                  <button
                    type="button"
                    onClick={editSegment}
                    disabled={dispatchingAnalysis || retryingAnalysis}
                    className="inline-flex items-center gap-1.5 text-sm text-ink/70 hover:text-ink transition-colors disabled:opacity-50"
                  >
                    <Scissors className="w-3.5 h-3.5" aria-hidden />
                    <span>{segmentLabel(video.segmentStartSeconds, video.segmentEndSeconds) ? 'Sửa đoạn phân tích' : 'Chỉ phân tích một đoạn'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setChangingVideo(true)}
                  disabled={dispatchingAnalysis || retryingAnalysis}
                  className="inline-flex items-center gap-1.5 text-sm text-ink/70 hover:text-ink transition-colors disabled:opacity-50"
                >
                  <Film className="w-3.5 h-3.5" aria-hidden />
                  <span>Đổi video khác</span>
                </button>
                </div>
              )}
            </div>
          )}

          {analyzing && (
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-semibold text-ink">AI đang phân tích</h2>
                <p className="text-sm text-ink/70 mt-1">Bạn có thể xem trận ngay, các pha cầu hiện dần khi AI phân tích tới.</p>
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="text-ink/70 truncate">{stageText(analysisStatus ?? undefined)}</span>
                  {analysisPhase(analysisStatus ?? undefined) >= 3 && <span className="text-ink font-semibold tabular-nums">{progress}%</span>}
                </div>
                <div
                  className="relative w-full h-2 rounded-full bg-ink/10 overflow-hidden"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={progress}
                >
                  <div className="h-full bg-pitch transition-[width] duration-700 rounded-full" style={{ width: `${Math.max(3, progress)}%` }} />
                  <div className="absolute inset-0 bg-[linear-gradient(90deg,transparent,rgba(255,255,255,.55),transparent)] animate-[shimmer_1.8s_infinite] bg-[length:40%_100%] bg-no-repeat" />
                </div>
                <ol className="flex flex-wrap gap-x-3 gap-y-1 text-xs" aria-label="Các bước phân tích">
                  {ANALYSIS_PHASES.slice(0, 5).map((label, i) => {
                    const phase = analysisPhase(analysisStatus ?? undefined);
                    return (
                      <li key={label} className="flex items-center gap-1.5">
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${i < phase ? 'bg-pitch' : i === phase ? 'bg-pb animate-pulse' : 'bg-ink/15'}`}
                          aria-hidden
                        />
                        <span className={i === phase ? 'text-ink font-medium' : i < phase ? 'text-ink/65' : 'text-ink/45'}>{label}</span>
                      </li>
                    );
                  })}
                  <ElapsedSince startedAt={analysisStatus?.startedAt} />
                </ol>
              </div>
              {analysisStatus?.status === 'QUEUED' && <QueueHint />}
              <Link
                to={`/matches/${id}/replay`}
                className="w-full h-11 rounded-md bg-pitch hover:bg-pitch-deep text-white font-semibold transition-colors flex items-center justify-center gap-2 text-sm"
              >
                <Play className="w-4 h-4 fill-white" />
                <span>Xem ngay</span>
              </Link>
              {mayControlRun && (
                <button
                  type="button"
                  onClick={() => setConfirming('cancel')}
                  disabled={cancellingAnalysis}
                  className="inline-flex items-center gap-1.5 text-sm text-ink/70 hover:text-loss transition-colors disabled:opacity-50"
                >
                  <Ban className="w-3.5 h-3.5" />
                  <span>{cancellingAnalysis ? 'Đang dừng...' : 'Dừng phân tích'}</span>
                </button>
              )}
            </div>
          )}

          {analyzed && !choosingVideo && (
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-semibold text-ink">{nothingFound ? 'Không tìm thấy pha cầu nào' : 'Đã phân tích xong'}</h2>
                <p className="text-sm text-ink/70 mt-1">
                  {nothingFound
                    ? 'AI đã xem hết video nhưng không thấy pha cầu nào. Có thể đây là đoạn giới thiệu, hoặc video không quay trọn sân. Hãy đổi video hoặc chọn đoạn khác.'
                    : 'Xem lại trận, những điểm bị mất và các pha cầu đáng chú ý.'}
                </p>
              </div>
              {nothingFound && mayUpload && (
                <button
                  type="button"
                  onClick={video?.videoSourceType === 'YOUTUBE' ? editSegment : () => setChangingVideo(true)}
                  disabled={dispatchingAnalysis}
                  className="w-full h-11 rounded-md bg-pitch hover:bg-pitch-deep disabled:opacity-50 text-white font-semibold transition-colors flex items-center justify-center gap-2 text-sm"
                >
                  <Film className="w-4 h-4" aria-hidden />
                  <span>Đổi video hoặc đoạn khác</span>
                </button>
              )}
              {!nothingFound && (
              <Link
                to={`/matches/${id}/replay`}
                className="w-full h-11 rounded-md bg-pitch hover:bg-pitch-deep text-white font-semibold transition-colors flex items-center justify-center gap-2 text-sm"
              >
                <Play className="w-4 h-4 fill-white" />
                <span>Xem lại trận đấu</span>
              </Link>
              )}
              {mayAnalyze && (
                <button
                  type="button"
                  onClick={() => setConfirming('again')}
                  disabled={dispatchingAnalysis}
                  className="inline-flex items-center gap-1.5 text-sm text-ink/70 hover:text-ink transition-colors disabled:opacity-50"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{dispatchingAnalysis ? 'Đang gửi...' : 'Phân tích lại'}</span>
                </button>
              )}
            </div>
          )}
        </section>

        {/* Who plays on which side: while the video is still missing, as the camera will show it */}
        {choosingVideo ? (
          <aside className="lg:col-span-4 lg:sticky lg:top-16 space-y-4">
            <div className="rounded-lg bg-sheet border border-ink/10 p-5 space-y-3">
              <h2 className="text-lg font-semibold text-ink">Như trong video</h2>
              <CameraCourt upperName={upperName} lowerName={lowerName} />
            </div>
            <div className="rounded-lg bg-sheet border border-ink/10 p-5">
              <h2 className="text-sm font-semibold text-ink">Video để AI phân tích tốt</h2>
              <ul className="mt-3 space-y-2.5 text-sm text-ink/70">
                {[
                  'Quay từ phía sau một đầu sân, như truyền hình.',
                  'Thấy trọn cả hai nửa sân trong khung hình.',
                  'Một trận liền mạch, không cắt ghép hay quay chậm.',
                  'Rõ nét từ 720p trở lên.',
                ].map(item => (
                  <li key={item} className="flex items-start gap-2">
                    <Check className="w-4 h-4 shrink-0 mt-0.5 text-pitch" aria-hidden />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </aside>
        ) : (
        <aside className="lg:col-span-5 rounded-lg bg-sheet border border-ink/10 p-6 space-y-4">
          <h2 className="text-sm font-semibold text-ink/70">Hai vận động viên</h2>
          <ul className="space-y-3">
            {[
              { name: upperName, side: 'Sân trên, phía xa camera', bar: 'bg-pa' },
              { name: lowerName, side: 'Sân dưới, gần camera', bar: 'bg-pb' },
            ].map(row => (
              <li key={row.side} className="flex items-center gap-3">
                <span className={`w-1 h-9 rounded-full ${row.bar}`} />
                <span>
                  <span className="block font-semibold text-ink">{row.name}</span>
                  <span className="block text-xs text-ink/70">{row.side}</span>
                </span>
              </li>
            ))}
          </ul>
          {/* Scores are attributed to players when read, so fixing the sides needs no new analysis */}
          {!analyzing && mayEdit && (
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={handleSwapSides}
                disabled={swappingSides}
                className="inline-flex items-center gap-1.5 rounded-full border border-ink/15 bg-sheet px-3 h-8 text-sm font-medium text-ink hover:border-pitch hover:text-pitch-deep transition-colors disabled:opacity-50"
              >
                <ArrowUpDown className="w-4 h-4" aria-hidden />
                {swappingSides ? 'Đang đổi…' : 'Đổi sân hai người'}
              </button>
              <p className="text-xs text-ink/60">
                Tên bị ngược so với bảng điểm trong video? Đổi sân là tỉ số và thống kê tự tính lại, không cần phân tích lại.
              </p>
              {swapError && <p className="text-sm text-loss" role="alert">{swapError}</p>}
            </div>
          )}
          {match.description && (
            <p className="text-sm text-ink/70 leading-relaxed border-t border-ink/10 pt-4">{match.description}</p>
          )}
          {mayEdit && (
            <StartScoreForm
              matchId={match.id}
              playerAName={match.playerAName}
              playerBName={match.playerBName}
              startGame={match.startGame}
              startScoreA={match.startScoreA}
              startScoreB={match.startScoreB}
              onSaved={setMatch}
              segmentStartText={video?.segmentStartSeconds ? formatLongClock(Number(video.segmentStartSeconds)) : null}
            />
          )}
          {video && match.status === 'READY' && (
            video.videoSourceType === 'YOUTUBE' && video.youtubeVideoId ? (
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${video.youtubeVideoId}?rel=0&start=${Math.floor(Number(video.segmentStartSeconds ?? 0))}`}
                title="Video trận đấu trên YouTube"
                allow="encrypted-media; picture-in-picture"
                allowFullScreen
                className="w-full rounded-md bg-black aspect-video"
              />
            ) : (
              <video src={video.videoUrl} controls preload="metadata" className="w-full rounded-md bg-black aspect-video" />
            )
          )}
        </aside>
        )}
      </div>

      {confirming === 'again' && (
        <ConfirmDialog
          title="Phân tích lại từ đầu?"
          confirmLabel="Phân tích lại"
          busyLabel="Đang gửi…"
          busy={false}
          onConfirm={handleStartAnalysis}
          onCancel={() => setConfirming(null)}
        >
          AI xem lại cả video, thường mất nhiều phút. Kết quả hiện tại (pha cầu, tỉ số, thống kê) sẽ không còn hiển thị ngay khi bắt
          đầu, và được thay bằng kết quả mới.
        </ConfirmDialog>
      )}
      {confirming === 'cancel' && (
        <ConfirmDialog
          title="Dừng phân tích?"
          confirmLabel="Dừng phân tích"
          busyLabel="Đang dừng…"
          danger
          busy={false}
          onConfirm={handleCancelAnalysis}
          onCancel={() => setConfirming(null)}
        >
          Phần AI đã phân tích của lần này sẽ không dùng tiếp được. Muốn có kết quả, bạn phải phân tích lại từ đầu.
        </ConfirmDialog>
      )}
    </div>
  );
};
