import { useEffect, useState } from 'react';
import { getAnalysisStatus, getReplayEvents, getReplayRallies, getReplayStatistics } from '../api/analysis';
import { getMatch, getMatchVideo, getPublicMatch, getPublicMatchVideo } from '../api/matches';
import { errorMessage, isServerDown } from '../api/errors';
import type { MatchStatisticsData } from '../components/replay/StatisticsDashboard';
import type { Match, MatchVideo } from '../types/match';
import { AiEventData, AnalysisStatus, LIVE_ANALYSIS_STATES, RallyData } from '../types/replay';

/** While the AI still runs, new strokes and rallies are fetched this often. */
const LIVE_POLL_MS = 3000;

/**
 * Everything the Replay page shows for a match: the match, its video, the AI's stroke events, rallies and
 * statistics. While an analysis is still running (owner only) results arrive rally by rally, so the data is
 * re-fetched every few seconds until it completes; then onAnalysisDone is called once.
 */
export const useReplayData = (id: string | undefined, isPublic: boolean, onAnalysisDone: () => void) => {
  const [match, setMatch] = useState<Match | null>(null);
  const [video, setVideo] = useState<MatchVideo | null>(null);
  const [events, setEvents] = useState<AiEventData[]>([]);
  const [selectedEvent, setSelectedEvent] = useState<AiEventData | null>(null);
  const [rallies, setRallies] = useState<RallyData[]>([]);
  const [selectedRally, setSelectedRally] = useState<RallyData | null>(null);
  const [statistics, setStatistics] = useState<MatchStatisticsData | null>(null);
  const [statisticsFailed, setStatisticsFailed] = useState(false);
  const [analysisLive, setAnalysisLive] = useState<AnalysisStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [serverDown, setServerDown] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const isAnalysisLive = !isPublic && LIVE_ANALYSIS_STATES.includes(analysisLive?.status ?? '');

  useEffect(() => {
    if (!id) return;
    const load = async () => {
      try {
        setLoading(true);
        setError(null);
        setServerDown(false);
        setStatisticsFailed(false);
        // All at once: one after the other they add up to several seconds.
        const eventsRequest = getReplayEvents(id, isPublic);
        const ralliesRequest = getReplayRallies(id, isPublic);
        const statisticsRequest = getReplayStatistics(id, isPublic);
        // Awaited below; if the match itself fails first, their errors must not go unhandled.
        [eventsRequest, ralliesRequest, statisticsRequest].forEach(request => request.catch(() => undefined));

        const [loadedMatch, loadedVideo, status] = await Promise.all([
          isPublic ? getPublicMatch(id) : getMatch(id),
          isPublic ? getPublicMatchVideo(id) : getMatchVideo(id),
          isPublic ? null : getAnalysisStatus(id).catch(() => null),
        ]);
        setMatch(loadedMatch);
        setVideo(loadedVideo);
        setAnalysisLive(status);
        // A running analysis still opens the Replay, without waiting for the results: they appear as they come.
        const streaming = LIVE_ANALYSIS_STATES.includes(status?.status ?? '');
        if (streaming) setLoading(false);

        try {
          const loadedEvents = await eventsRequest;
          setEvents(loadedEvents);
          if (loadedEvents.length > 0) setSelectedEvent(loadedEvents[0]);
        } catch (eventsErr) {
          // Analysing but no rally yet: the video can still be watched.
          if (!streaming) throw eventsErr;
        }

        try {
          const loadedRallies = await ralliesRequest;
          setRallies(loadedRallies);
          if (loadedRallies.length > 0) setSelectedRally(loadedRallies[0]);
        } catch (ralliesErr) {
          console.warn('Chưa có dữ liệu Rallies:', ralliesErr);
        }

        try {
          setStatistics(await statisticsRequest);
        } catch (statsErr) {
          console.warn('Chưa có dữ liệu Thống kê:', statsErr);
          // While the analysis runs there are none yet; afterwards it is a failed request.
          setStatisticsFailed(!streaming);
        }
      } catch (err) {
        console.error('Lỗi khi tải dữ liệu Replay:', err);
        setServerDown(isServerDown(err));
        setError(errorMessage(err, 'Không thể tải dữ liệu trận đấu hoặc phiên phân tích.'));
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [id, isPublic, attempt]);

  // Streaming: while the AI runs, reload events and rallies; new markers appear as they come.
  useEffect(() => {
    if (!id || !isAnalysisLive) return;
    let cancelled = false;

    const refresh = async () => {
      try {
        const status = await getAnalysisStatus(id);
        if (cancelled) return;
        const done = status?.status === 'COMPLETED';
        const [nextEvents, nextRallies] = await Promise.all([
          getReplayEvents(id),
          getReplayRallies(id).catch(() => [] as RallyData[]),
        ]);
        if (cancelled) return;
        setEvents(nextEvents);
        // Partial results are rewritten each time (ids change): keep the selection by time and number.
        setSelectedEvent(prev => (prev ? nextEvents.find(e => e.timeSeconds === prev.timeSeconds) ?? prev : nextEvents[0] ?? null));
        setRallies(nextRallies);
        setSelectedRally(prev => (prev ? nextRallies.find(r => r.rallyNumber === prev.rallyNumber) ?? prev : nextRallies[0] ?? null));
        if (done) {
          try {
            const stats = await getReplayStatistics(id);
            if (!cancelled) setStatistics(stats);
          } catch {
            if (!cancelled) setStatisticsFailed(true);
          }
          onAnalysisDone();
        }
        setAnalysisLive(status);
      } catch {
        // A network hiccup: try again next round.
      }
    };

    const timer = setInterval(refresh, LIVE_POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [id, isAnalysisLive]); // eslint-disable-line react-hooks/exhaustive-deps

  const retryStatistics = async () => {
    if (!id) return;
    setStatisticsFailed(false);
    try {
      setStatistics(await getReplayStatistics(id, isPublic));
    } catch {
      setStatisticsFailed(true);
    }
  };

  return {
    match,
    video,
    events,
    selectedEvent,
    setSelectedEvent,
    rallies,
    selectedRally,
    setSelectedRally,
    statistics,
    statisticsFailed,
    retryStatistics,
    analysisLive,
    isAnalysisLive,
    loading,
    error,
    serverDown,
    retry: () => setAttempt(n => n + 1),
  };
};
