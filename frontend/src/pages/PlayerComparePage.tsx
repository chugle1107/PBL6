import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeftRight, Users } from 'lucide-react';
import { fetchPlayerProfile, playerPath, replayPath, type PlayerProfile } from '../api/players';
import { PlayerPicker } from '../components/player/PlayerPicker';
import { CompareCourts } from '../components/compare/CompareCourts';
import { DuelTable } from '../components/compare/DuelTable';
import { RallyBubbles } from '../components/compare/RallyBubbles';
import { ShuttleRows } from '../components/compare/ShuttleRows';
import { EmptyState } from '../components/ui/EmptyState';
import { Notice } from '../components/ui/Notice';
import { formatDate } from '../utils/playerProfile';
import {
  MIN_STROKES, SIDE, headToHead, metOnlyOther, rallyRows, rallyWinRate, strokeRows, styleRows,
} from '../utils/playerCompare';
import { strokeLabel } from '../utils/strokeLabels';

const Section: React.FC<{ title: string; hint?: string; children: React.ReactNode }> = ({ title, hint, children }) => (
  <section className="pt-12">
    <h2 className="text-xl sm:text-2xl font-bold text-ink text-center">{title}</h2>
    {hint && <p className="text-sm text-ink/65 text-center mt-1.5 mb-6">{hint}</p>}
    {children}
  </section>
);

const NotEnough: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p className="text-sm text-ink/65 text-center py-6">{children}</p>
);

const HeroName: React.FC<{ profile: PlayerProfile; color: string; align: 'left' | 'right' }> = ({ profile, color, align }) => {
  const rate = rallyWinRate(profile);
  return (
    <div className={align === 'right' ? 'text-right' : ''}>
      <span className="inline-block h-1.5 w-9 rounded-full mb-3" style={{ background: color }} aria-hidden />
      <h2 className="font-score font-bold uppercase leading-[0.92] text-[2.6rem] sm:text-6xl md:text-7xl break-words">
        {profile.name}
      </h2>
      <p className="mt-3 text-xs sm:text-sm text-white/65">
        {profile.analyzedMatchCount} trận đã phân tích{rate != null && ` · thắng ${rate}% pha cầu`}
      </p>
    </div>
  );
};

const Comparison: React.FC<{ a: PlayerProfile; b: PlayerProfile }> = ({ a, b }) => {
  const h2h = useMemo(() => headToHead(a, b), [a, b]);
  const winners = useMemo(() => strokeRows(a, b, 'winners'), [a, b]);
  const errors = useMemo(() => strokeRows(a, b, 'errors'), [a, b]);
  const rallies = useMemo(() => rallyRows(a, b), [a, b]);
  const style = useMemo(() => styleRows(a, b), [a, b]);
  const haveRallies = rallies.some(r => r.a.rate != null || r.b.rate != null);

  return (
    <>
      <div className="relative -mx-4 sm:mx-0 sm:rounded-t-2xl overflow-hidden bg-mat text-white">
        <div className="relative grid grid-cols-[1fr_auto_1fr] items-end gap-3 sm:gap-6 px-5 sm:px-10 pt-9 pb-24">
          <HeroName profile={a} color={SIDE.a.onMat} align="left" />
          <span className="font-score text-xl sm:text-3xl text-white/45 pb-8">gặp</span>
          <HeroName profile={b} color={SIDE.b.onMat} align="right" />
        </div>
        <svg className="absolute bottom-0 left-0 w-full h-12" viewBox="0 0 1100 56" preserveAspectRatio="none" aria-hidden>
          <path d="M0 34C200 62 380 4 600 22S940 58 1100 20V56H0Z" fill="#EEF1EE" />
        </svg>
      </div>

      <div className="pt-2 text-center">
        {h2h ? (
          <>
            <div className="flex items-center justify-center gap-5 sm:gap-10 font-score font-bold tabular-nums">
              <span className="text-[5rem] sm:text-[8rem] leading-none" style={{ color: SIDE.a.ink }}>{h2h.won}</span>
              <span className="font-vn text-xs sm:text-sm font-normal text-ink/65 leading-relaxed">
                pha cầu rõ người thắng
                <br />
                khi đối đầu
                <br />
                {h2h.matches.length} trận
              </span>
              <span className="text-[5rem] sm:text-[8rem] leading-none" style={{ color: SIDE.b.ink }}>{h2h.lost}</span>
            </div>
            <p className="mt-2 text-xs text-ink/60">
              Chỉ đếm pha AI xác định được người thắng, nên thường ít hơn số điểm theo tỉ số trong báo cáo trinh sát.
            </p>
            <ul className="mt-3 flex flex-wrap justify-center gap-2 text-xs">
              {h2h.matches.slice(0, 6).map(m => (
                <li key={m.matchId}>
                  <Link
                    to={replayPath(m)}
                    className="inline-block rounded-full border border-ink/15 bg-sheet px-3 py-1 text-ink/75 hover:border-pitch hover:text-pitch-deep transition-colors"
                  >
                    {formatDate(m.matchDate)}
                    {m.title ? ` · ${m.title.split(':')[0]}` : ''}
                  </Link>
                </li>
              ))}
            </ul>
            {(metOnlyOther(a, b) || metOnlyOther(b, a)) && (
              <p className="mt-3 text-xs text-ink/60">
                Mọi trận đã phân tích của {metOnlyOther(a, b) ? a.name : b.name} trên web đều là trận gặp{' '}
                {metOnlyOther(a, b) ? b.name : a.name}, nên số liệu bên dưới phần lớn trùng với đối đầu.
              </p>
            )}
          </>
        ) : (
          <p className="py-10 text-sm text-ink/70">Hai vận động viên chưa gặp nhau trong các trận đã phân tích.</p>
        )}
      </div>

      <Section title="Ai ghi điểm tốt hơn bằng từng cú" hint="Quả cầu bay về phía người hơn. Càng xa lưới, chênh lệch càng lớn.">
        {winners.length > 0 ? (
          <div className="max-w-3xl mx-auto">
            <ShuttleRows rows={winners} nameA={a.name} nameB={b.name} />
            <p className="mt-2 text-center text-[11px] text-ink/55">
              Phần trăm số lần đánh cú đó kết thúc pha cầu bằng một điểm thắng. Chỉ so các loại cú mỗi người đánh từ {MIN_STROKES} lần.
            </p>
          </div>
        ) : (
          <NotEnough>Chưa đủ cú đánh để so sánh: mỗi loại cú cần ít nhất {MIN_STROKES} lần ở cả hai người.</NotEnough>
        )}
      </Section>

      <Section title="Pha ngắn, vừa và dài" hint="Vòng càng to, tỷ lệ thắng pha cầu càng cao.">
        {haveRallies ? (
          <RallyBubbles rows={rallies} nameA={a.name} nameB={b.name} />
        ) : (
          <NotEnough>Chưa đủ pha cầu để so sánh theo độ dài.</NotEnough>
        )}
      </Section>

      <div className="pt-14 grid md:grid-cols-2 gap-10 md:gap-14">
        <div className="rounded-3xl bg-sheet border border-ink/10 px-5 sm:px-7 py-6">
          <h2 className="text-xl font-bold text-ink text-center">Tự làm mất điểm</h2>
          <p className="text-sm text-ink/65 text-center mt-1 mb-5">Người hỏng ít hơn được tô màu.</p>
          {errors.length > 0 ? (
            <DuelTable
              rows={errors.map(r => ({ key: r.stroke, label: strokeLabel(r.stroke), a: r.a, b: r.b }))}
              unit="%"
              lowerIsBetter
            />
          ) : (
            <NotEnough>Chưa đủ cú đánh để so sánh.</NotEnough>
          )}
        </div>
        <div className="rounded-3xl bg-sheet border border-ink/10 px-5 sm:px-7 py-6">
          <h2 className="text-xl font-bold text-ink text-center">Lối chơi</h2>
          <p className="text-sm text-ink/65 text-center mt-1 mb-5">Thang 0–100, điểm cao hơn được tô màu.</p>
          {style.length > 0 ? (
            <DuelTable rows={style.map(r => ({ key: r.key, label: r.label, a: r.a, b: r.b }))} />
          ) : (
            <NotEnough>Chưa có chỉ số lối chơi của cả hai người.</NotEnough>
          )}
        </div>
      </div>

      <Section title="Cầu hay rơi ở đâu" hint="Ô càng vàng, cầu của người đó rơi vào càng nhiều. Vị trí là ước tính.">
        <CompareCourts a={a} b={b} />
      </Section>

      <p className="pt-12 text-center text-xs text-ink/55 max-w-2xl mx-auto leading-relaxed">
        Số liệu gộp từ các trận đã phân tích ({a.analyzedMatchCount} trận của {a.name}, {b.analyzedMatchCount} trận của {b.name}).
        Người thắng pha cầu và điểm rơi là ước tính của AI, ít trận thì kết luận chỉ mang tính tham khảo.{' '}
        <Link to={playerPath(a.name)} className="underline hover:text-pitch-deep">Hồ sơ {a.name}</Link>
        {' · '}
        <Link to={playerPath(b.name)} className="underline hover:text-pitch-deep">Hồ sơ {b.name}</Link>
      </p>
    </>
  );
};

export const PlayerComparePage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const nameA = params.get('a');
  const nameB = params.get('b');
  const [pair, setPair] = useState<{ a: PlayerProfile; b: PlayerProfile } | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  const setName = (key: 'a' | 'b', value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };
  const swap = () => {
    const next = new URLSearchParams();
    if (nameB) next.set('a', nameB);
    if (nameA) next.set('b', nameA);
    setParams(next, { replace: true });
  };

  useEffect(() => {
    if (!nameA || !nameB) {
      setPair(null);
      setFailed(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setFailed(false);
    Promise.all([fetchPlayerProfile(nameA), fetchPlayerProfile(nameB)])
      .then(([a, b]) => !cancelled && setPair({ a, b }))
      .catch(() => {
        if (!cancelled) {
          setPair(null);
          setFailed(true);
        }
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [nameA, nameB]);

  const notAnalyzed = pair && (pair.a.analyzedMatchCount === 0 || pair.b.analyzedMatchCount === 0);

  return (
    <div className="max-w-5xl mx-auto pb-20 pt-2 font-vn">
      <header className="mb-5">
        <h1 className="text-2xl sm:text-3xl font-bold text-ink">So sánh vận động viên</h1>
        <p className="text-sm text-ink/70 mt-1">Đặt hai người cạnh nhau: đối đầu, cú ghi điểm, độ dài pha cầu và vùng sân.</p>
      </header>

      <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-end gap-3 mb-6">
        <div>
          <label htmlFor="compare-a" className="flex items-center gap-2 text-xs font-semibold text-ink/70 mb-1.5">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: SIDE.a.ink }} aria-hidden /> Vận động viên thứ nhất
          </label>
          <PlayerPicker id="compare-a" value={nameA} onChange={n => setName('a', n)} exclude={nameB} placeholder="Tìm vận động viên" />
        </div>
        <button
          type="button"
          onClick={swap}
          disabled={!nameA && !nameB}
          className="hidden sm:flex h-12 w-12 items-center justify-center rounded-lg border border-ink/15 bg-sheet text-ink/70 hover:text-pitch-deep hover:border-pitch disabled:opacity-40"
          aria-label="Đổi chỗ hai vận động viên"
        >
          <ArrowLeftRight className="h-4 w-4" />
        </button>
        <div>
          <label htmlFor="compare-b" className="flex items-center gap-2 text-xs font-semibold text-ink/70 mb-1.5">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: SIDE.b.ink }} aria-hidden /> Vận động viên thứ hai
          </label>
          <PlayerPicker id="compare-b" value={nameB} onChange={n => setName('b', n)} exclude={nameA} placeholder="Tìm vận động viên" />
        </div>
      </div>

      {failed ? (
        <Notice tone="error" action={{ label: 'Thử lại', onClick: () => window.location.reload() }}>
          Không tải được hồ sơ vận động viên.
        </Notice>
      ) : !nameA || !nameB ? (
        <EmptyState
          icon={Users}
          title="Chọn hai vận động viên để so sánh"
          description="Gõ tên vào hai ô phía trên. Chỉ so sánh được những người đã có trận được phân tích."
        />
      ) : loading || !pair ? (
        <div className="h-[420px] rounded-2xl bg-sheet border border-ink/10 animate-pulse" aria-busy="true" aria-label="Đang tải" />
      ) : notAnalyzed ? (
        <Notice tone="info">
          {pair.a.analyzedMatchCount === 0 ? pair.a.name : pair.b.name} chưa có trận nào được phân tích xong, nên chưa so sánh được.
        </Notice>
      ) : (
        <Comparison a={pair.a} b={pair.b} />
      )}
    </div>
  );
};
