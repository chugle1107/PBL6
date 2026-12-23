import React, { useEffect, useState } from 'react';
import { can, isSignedIn } from '../../auth/session';
import { ArrowRight, Minus, PlayCircle, Target, TrendingDown, TrendingUp } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  fetchPlayerProgress, replayPath,
  type PlayerProgress, type ProgressMetric, type ProgressMetricKey, type TrainingTrend,
} from '../../api/players';
import { formatDate } from '../../utils/playerProfile';
import { strokeLabel, strokeLabelLower } from '../../utils/strokeLabels';
import { Evidence } from '../ui/Evidence';
import { Notice } from '../ui/Notice';
import { ProgressChart } from './ProgressChart';

const METRICS: Record<Exclude<ProgressMetricKey, 'STROKE'>, { label: string; meaning: string; up: string; down: string }> = {
  WIN_RATE: {
    label: 'Thắng điểm', meaning: 'Trong 100 pha cầu, thắng bao nhiêu pha',
    up: 'Thắng nhiều điểm hơn', down: 'Thắng ít điểm hơn',
  },
  OWN_ERRORS: {
    label: 'Tự đánh hỏng', meaning: 'Trong 100 pha cầu, mất bao nhiêu pha ngay sau cú đánh của mình. Càng thấp càng tốt',
    up: 'Tự đánh hỏng nhiều hơn', down: 'Tự đánh hỏng ít hơn',
  },
  WINNERS: {
    label: 'Tự dứt điểm', meaning: 'Trong 100 pha cầu, ghi điểm bao nhiêu pha bằng cú đánh của mình',
    up: 'Dứt điểm tốt hơn', down: 'Dứt điểm kém hơn',
  },
  SHORT_RALLIES: {
    label: 'Pha ngắn (1–4 cú)', meaning: 'Tỉ lệ thắng khi pha cầu kết thúc nhanh: giao cầu, trả giao cầu',
    up: 'Thắng nhiều pha ngắn hơn', down: 'Thắng ít pha ngắn hơn',
  },
  LONG_RALLIES: {
    label: 'Pha dài (10+ cú)', meaning: 'Tỉ lệ thắng khi phải đánh bền, cần thể lực và sự kiên nhẫn',
    up: 'Thắng nhiều pha dài hơn', down: 'Thắng ít pha dài hơn',
  },
};

const TREND: Record<TrainingTrend, { label: string; chip: string }> = {
  IMPROVING: { label: 'Tốt lên', chip: 'bg-pitch-soft text-pitch-deep' },
  WORSENING: { label: 'Kém đi', chip: 'bg-loss/10 text-loss' },
  STABLE: { label: 'Chưa đổi rõ', chip: 'bg-ink/[0.06] text-ink/70' },
  NOT_ENOUGH_DATA: { label: 'Chưa đủ dữ liệu', chip: 'bg-ink/[0.04] text-ink/65' },
};

const rose = (m: ProgressMetric) => (m.latest?.rate ?? 0) > (m.baseline?.rate ?? 0);

const metricLabel = (m: ProgressMetric) => (m.key === 'STROKE' ? `Cú ${strokeLabelLower(m.stroke)}` : METRICS[m.key].label);

const changeTitle = (m: ProgressMetric) =>
  m.key === 'STROKE'
    ? `Cú ${strokeLabelLower(m.stroke)} ${rose(m) ? 'hiệu quả hơn' : 'kém hiệu quả hơn'}`
    : METRICS[m.key][rose(m) ? 'up' : 'down'];

const TrendChip: React.FC<{ metric: ProgressMetric }> = ({ metric }) => {
  const t = TREND[metric.trend];
  // The arrow is the direction of the number; the colour and the words say whether that is good.
  const Icon = metric.trend === 'IMPROVING' || metric.trend === 'WORSENING' ? (rose(metric) ? TrendingUp : TrendingDown) : Minus;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${t.chip}`}>
      <Icon className="w-3 h-3" aria-hidden /> {t.label}
    </span>
  );
};

/** "40% → 46%": the earlier matches, then the latest one. */
const BeforeAfter: React.FC<{ metric: ProgressMetric; large?: boolean }> = ({ metric, large }) => (
  <span className="inline-flex items-baseline gap-1.5 font-score font-bold tabular-nums whitespace-nowrap">
    <span className={`${large ? 'text-2xl' : 'text-lg'} text-ink/55`}>{metric.baseline ? `${metric.baseline.rate}%` : '–'}</span>
    <ArrowRight className="w-3.5 h-3.5 text-ink/40 self-center" aria-label="đến" />
    <span className={`${large ? 'text-3xl' : 'text-2xl'} text-ink`}>{metric.latest ? `${metric.latest.rate}%` : '–'}</span>
  </span>
);

const ChangeList: React.FC<{ title: string; tone: 'good' | 'bad'; metrics: ProgressMetric[] }> = ({ title, tone, metrics }) => (
  <div className={`rounded-lg border p-4 ${tone === 'good' ? 'border-pitch/30 bg-pitch-soft/40' : 'border-loss/25 bg-loss/[0.04]'}`}>
    <h3 className={`text-sm font-bold ${tone === 'good' ? 'text-pitch-deep' : 'text-loss'}`}>{title}</h3>
      <ul className="mt-2 divide-y divide-ink/10">
        {metrics.map(m => (
          <li key={`${m.key}-${m.stroke}`} className="py-2.5 first:pt-1 last:pb-0">
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-semibold text-ink">{changeTitle(m)}</span>
              <BeforeAfter metric={m} />
            </div>
            {m.baseline && m.latest && (
              <Evidence className="mt-1">
                trước {m.baseline.count}/{m.baseline.total} pha, trận mới {m.latest.count}/{m.latest.total} pha
              </Evidence>
            )}
          </li>
        ))}
      </ul>
  </div>
);

const headline = (better: number, worse: number) => {
  if (better && worse) return `${better} mặt tốt lên, ${worse} mặt kém đi`;
  if (better) return `Đang tiến bộ ở ${better} mặt`;
  if (worse) return `${worse} mặt kém đi, cần chú ý`;
  return 'Phong độ giữ nguyên, chưa có thay đổi rõ';
};

const card = 'rounded-xl bg-sheet border border-ink/10 p-5 sm:p-6';

/** "Tiến bộ": is the player better in the latest match than before, at what, and on what evidence. */
export const PlayerProgressPanel: React.FC<{ name: string; onShowWeaknesses: () => void }> = ({ name, onShowWeaknesses }) => {
  const [data, setData] = useState<PlayerProgress | null>(null);
  const [failed, setFailed] = useState(false);
  // undefined: not chosen yet, so a rematch in the latest match picks that opponent; '' is everyone.
  const [opponent, setOpponent] = useState<string | undefined>(undefined);
  const [selected, setSelected] = useState<ProgressMetricKey>('WIN_RATE');

  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    const load = async () => {
      const result = await fetchPlayerProgress(name, opponent);
      const last = result.matches[result.matches.length - 1];
      const rival = opponent === undefined && last && result.rivals.find(r => r.name === last.opponent);
      return rival ? fetchPlayerProgress(name, rival.name) : result;
    };
    load()
      .then(d => !cancelled && setData(d))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [name, opponent]);

  if (failed) {
    return (
      <Notice tone="error" action={{ label: 'Tải lại', onClick: () => window.location.reload() }}>
        Không tải được dữ liệu tiến bộ.
      </Notice>
    );
  }
  if (!data) return <div className="h-96 rounded-xl bg-sheet border border-ink/10 animate-pulse" aria-busy="true" aria-label="Đang tải" />;

  const latest = data.matches[data.matches.length - 1];
  if (!latest || data.matches.length < 2) {
    return (
      <section className={`${card} text-center py-12`}>
        <TrendingUp className="w-8 h-8 mx-auto text-ink/35" aria-hidden />
        <h2 className="text-base font-bold text-ink mt-3">Cần ít nhất 2 trận để thấy sự tiến bộ</h2>
        <p className="text-sm text-ink/70 mt-1.5 max-w-md mx-auto">
          {latest
            ? `${data.player} mới có 1 trận đủ dữ liệu. Phân tích thêm một trận nữa, hệ thống sẽ tự so sánh hai trận.`
            : `${data.player} chưa có trận nào đủ dữ liệu.`}
          {data.skippedMatches > 0 && ` ${data.skippedMatches} trận bị bỏ qua vì có dưới 15 pha cầu xác định được người thắng.`}
        </p>
        {(!isSignedIn() || can('MATCH_MANAGE')) && (
          <Link to="/matches/create" className="inline-flex items-center h-9 px-4 mt-4 rounded-lg bg-pitch text-white text-sm font-semibold hover:bg-pitch-deep">
            Phân tích thêm trận
          </Link>
        )}
      </section>
    );
  }

  const better = data.metrics.filter(m => m.trend === 'IMPROVING');
  const worse = data.metrics.filter(m => m.trend === 'WORSENING');
  const general = data.metrics.filter(m => m.key !== 'STROKE');
  const strokes = data.metrics.filter(m => m.key === 'STROKE');
  const current = general.find(m => m.key === selected) ?? general[0];
  const earlier = data.matches.length - 1;

  return (
    <div className="space-y-5">
      <section className={card} aria-live="polite">
        {data.rivals.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 mb-5" role="group" aria-label="Chọn các trận để so sánh">
            <span className="text-xs text-ink/70 mr-1">So sánh các trận:</span>
            {[{ name: '', label: 'Gặp mọi đối thủ' }, ...data.rivals.map(r => ({ name: r.name, label: `Chỉ gặp ${r.name} (${r.matches} trận)` }))].map(o => {
              const active = (data.opponent ?? '') === o.name;
              return (
                <button key={o.name} type="button" aria-pressed={active} onClick={() => setOpponent(o.name)}
                  className={`h-8 px-3 rounded-full text-xs font-semibold border transition-colors ${
                    active ? 'bg-ink text-white border-ink' : 'border-ink/15 text-ink/75 hover:border-ink/40'
                  }`}>
                  {o.label}
                </button>
              );
            })}
          </div>
        )}

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold text-ink leading-tight">{headline(better.length, worse.length)}</h2>
            <p className="text-sm text-ink/70 mt-1">
              Trận mới nhất ({formatDate(latest.matchDate)}, gặp {latest.opponent}) so với {earlier} trận trước đó
              {data.opponent ? ` cũng gặp ${data.opponent}` : ''}.
            </p>
          </div>
          <Link to={replayPath(latest)}
            className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg border border-pitch/30 text-sm font-semibold text-pitch hover:bg-pitch-soft">
            <PlayCircle className="w-4 h-4" /> Xem lại trận mới nhất
          </Link>
        </div>

        {better.length + worse.length > 0 && (
          <div className={`grid gap-4 mt-5 items-start ${better.length && worse.length ? 'md:grid-cols-2' : ''}`}>
            {better.length > 0 && <ChangeList title="Tốt lên" tone="good" metrics={better} />}
            {worse.length > 0 && <ChangeList title="Cần chú ý" tone="bad" metrics={worse} />}
          </div>
        )}
        {better.length > 0 && worse.length === 0 && <p className="text-sm text-ink/70 mt-3">Không có mặt nào kém đi rõ rệt.</p>}
        {worse.length > 0 && better.length === 0 && <p className="text-sm text-ink/70 mt-3">Chưa có mặt nào tốt lên rõ rệt.</p>}
        <button type="button" onClick={onShowWeaknesses}
          className="inline-flex items-center gap-1.5 mt-4 text-sm font-semibold text-pitch hover:text-pitch-deep">
          <Target className="w-4 h-4" /> Nên tập gì tiếp? Xem các cách mất điểm kèm clip
        </button>
      </section>

      <section className={card}>
        <h2 className="text-base font-bold text-ink">Thay đổi qua từng trận</h2>
        <p className="text-xs text-ink/70 mt-0.5">Chọn một chỉ số để xem biểu đồ. Số bên trái là các trận trước, bên phải là trận mới nhất.</p>
        <div className="grid lg:grid-cols-12 gap-5 mt-4">
          <div className="lg:col-span-5 space-y-1.5" role="group" aria-label="Chỉ số">
            {general.map(m => {
              const active = m.key === current.key;
              return (
                <button key={m.key} type="button" aria-pressed={active} onClick={() => setSelected(m.key)}
                  className={`w-full flex items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-left transition-colors ${
                    active ? 'border-pitch bg-pitch-soft/50' : 'border-ink/10 hover:border-ink/30'
                  }`}>
                  <span>
                    <span className="block text-sm font-semibold text-ink mb-1">{metricLabel(m)}</span>
                    <TrendChip metric={m} />
                  </span>
                  <BeforeAfter metric={m} />
                </button>
              );
            })}
          </div>
          <div className="lg:col-span-7">
            <div className="mb-2">
              <h3 className="text-sm font-bold text-ink">{metricLabel(current)}</h3>
              {current.key !== 'STROKE' && <p className="text-xs text-ink/70 mt-0.5">{METRICS[current.key].meaning}.</p>}
            </div>
            <ProgressChart metric={current} matches={data.matches} label={metricLabel(current)} />
          </div>
        </div>
      </section>

      {strokes.length > 0 && (
        <section className={card}>
          <h2 className="text-base font-bold text-ink">Từng cú đánh</h2>
          <p className="text-xs text-ink/70 mt-0.5">
            Khi pha cầu kết thúc bằng cú này của {data.player}, bao nhiêu phần trăm là ghi điểm (còn lại là mất điểm).
          </p>
          <ul className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 mt-4">
            {strokes.map(m => (
              <li key={m.stroke} className="rounded-lg border border-ink/10 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-ink">{strokeLabel(m.stroke)}</span>
                  <TrendChip metric={m} />
                </div>
                <div className="mt-2"><BeforeAfter metric={m} large /></div>
                <Evidence className="mt-1.5">
                  {m.baseline ? `trước ${m.baseline.count}/${m.baseline.total} pha` : 'trước quá ít pha'}
                  {m.latest && `, trận mới ${m.latest.count}/${m.latest.total} pha`}
                </Evidence>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="text-xs text-ink/65 leading-relaxed">
        Chỉ ghi “tốt lên” hoặc “kém đi” khi mỗi bên có ít nhất 10 pha, mức thay đổi từ 5 điểm phần trăm trở lên và lớn hơn dao động ngẫu nhiên thông thường.
        Kết quả còn phụ thuộc đối thủ, nên so các trận gặp cùng một người là công bằng nhất.
        Số liệu do AI đọc từ video, hãy xem lại trận để kiểm chứng.
        {data.skippedMatches > 0 && ` Đã bỏ qua ${data.skippedMatches} trận có dưới 15 pha cầu xác định được người thắng.`}
      </p>
    </div>
  );
};
