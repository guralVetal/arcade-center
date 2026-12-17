import { useCallback, useEffect, useState } from "react";
import { Button, Spin, Tag } from "antd";
import { CalendarOutlined, CaretRightOutlined, LeftOutlined, RightOutlined } from "@ant-design/icons";
import { sudokuLevel, type SudokuCalendar, type SudokuDailyInfo, type SudokuDailyStatus } from "@pkg/shared";
import { api } from "../../../api/endpoints.js";
import { formatClock } from "../../../lib/format-duration.js";

export const DAILY_STATUS: Record<SudokuDailyStatus, { text: string; color: string; icon: string }> = {
  available: { text: "Доступно", color: "blue", icon: "▶" },
  in_progress: { text: "Розпочато", color: "gold", icon: "⏳" },
  completed: { text: "Розв'язано", color: "green", icon: "✓" },
  failed: { text: "Не вдалося", color: "red", icon: "✗" },
  used: { text: "Спробу використано", color: "default", icon: "–" },
  missed: { text: "Пропущено", color: "default", icon: "" },
};

const WEEKDAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Нд"];
const monthTitle = (month: string) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString("uk-UA", { month: "long", year: "numeric", timeZone: "UTC" });
const shiftMonth = (month: string, by: number) => {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return d.toISOString().slice(0, 7);
};
const dayTitle = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("uk-UA", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

export interface DailyPanelProps {
  /** Bumped by the page after a daily game ends, to reload status and leaderboard. */
  refreshKey: number;
  busy: boolean;
  onPlay: () => void;
  onContinue: () => void;
}

/**
 * Daily Sudoku: today's status and personal result, the day's leaderboard, and a calendar of
 * past days (viewable, never playable — no results after the fact). Dates are UTC.
 */
export const DailyPanel = ({ refreshKey, busy, onPlay, onContinue }: DailyPanelProps) => {
  const [info, setInfo] = useState<SudokuDailyInfo | null>(null);
  const [calendar, setCalendar] = useState<SudokuCalendar | null>(null);
  const [month, setMonth] = useState<string | null>(null);
  const [date, setDate] = useState<string | undefined>(undefined);
  const [error, setError] = useState(false);

  const load = useCallback(async (d?: string) => {
    try {
      setInfo(await api.games.sudokuDaily(d));
      setError(false);
    } catch {
      setError(true);
    }
  }, []);

  useEffect(() => { void load(date); }, [load, date, refreshKey]);
  useEffect(() => {
    let cancelled = false;
    api.games.sudokuCalendar(month ?? undefined)
      .then((c) => { if (!cancelled) { setCalendar(c); if (!month) setMonth(c.month); } })
      .catch(() => { /* calendar is optional */ });
    return () => { cancelled = true; };
  }, [month, refreshKey]);

  if (error && !info) return <p className="game-muted">Daily Sudoku зараз недоступне.</p>;
  if (!info) return <Spin size="small" />;

  const status = DAILY_STATUS[info.status];
  const firstDay = calendar ? (new Date(`${calendar.month}-01T00:00:00Z`).getUTCDay() + 6) % 7 : 0;
  const atCurrentMonth = calendar ? calendar.month === calendar.today.slice(0, 7) : true;

  return (
    <div className="sdk-daily">
      <div className="sdk-daily__head">
        <div>
          <b className="sdk-daily__date">{dayTitle(info.date)}</b>
          <div className="game-muted">{info.today ? "Сьогодні (UTC)" : "Архів"} · складність <b>{sudokuLevel(info.difficulty).name}</b></div>
        </div>
        <Tag color={status.color}>{status.text}</Tag>
      </div>

      {info.result && (
        <dl className="sdk-daily__result">
          <div><dt>Час</dt><dd>{formatClock(info.result.durationMs)}</dd></div>
          <div><dt>Очки</dt><dd>{info.result.score.toLocaleString("uk-UA")}</dd></div>
          <div><dt>Помилки</dt><dd>{info.result.mistakes}</dd></div>
          <div><dt>Місце</dt><dd>{info.rank ? `${info.rank} / ${info.totalPlayers}` : "—"}</dd></div>
        </dl>
      )}

      {info.today && info.status === "available" && (
        <Button type="primary" block icon={<CaretRightOutlined />} loading={busy} onClick={onPlay}>Грати Daily Sudoku</Button>
      )}
      {info.today && info.status === "in_progress" && (
        <Button type="primary" block icon={<CaretRightOutlined />} loading={busy} onClick={onContinue}>Продовжити Daily</Button>
      )}
      {!info.today && <Button block size="small" onClick={() => setDate(undefined)}>До сьогоднішнього завдання</Button>}

      <div className="sdk-daily__board">
        <b>Рейтинг дня</b> <span className="game-muted">({info.totalPlayers} розв'язали)</span>
        {info.leaderboard.length === 0 ? (
          <p className="game-muted">Ще ніхто не розв'язав.</p>
        ) : (
          <ol className="sdk-daily__list">
            {info.leaderboard.map((e) => (
              <li key={e.userId} className={e.isMe ? "is-me" : ""}>
                <span className="sdk-daily__rank">{e.rank}</span>
                <span className="sdk-daily__name">{e.displayName}</span>
                <span className="sdk-daily__time">{formatClock(e.extra.durationMs ?? 0)}</span>
              </li>
            ))}
          </ol>
        )}
      </div>

      {calendar && (
        <div className="sdk-cal" aria-label="Календар щоденних завдань">
          <div className="sdk-cal__nav">
            <Button size="small" type="text" icon={<LeftOutlined />} aria-label="Попередній місяць" onClick={() => setMonth(shiftMonth(calendar.month, -1))} />
            <span><CalendarOutlined /> {monthTitle(calendar.month)}</span>
            <Button size="small" type="text" icon={<RightOutlined />} aria-label="Наступний місяць" disabled={atCurrentMonth} onClick={() => setMonth(shiftMonth(calendar.month, 1))} />
          </div>
          <div className="sdk-cal__grid">
            {WEEKDAYS.map((w) => <span key={w} className="sdk-cal__wd">{w}</span>)}
            {Array.from({ length: firstDay }, (_, i) => <span key={`e${i}`} />)}
            {calendar.days.map((d) => (
              <button
                key={d.date}
                type="button"
                className={`sdk-cal__day sdk-cal__day--${d.status}${d.date === info.date ? " is-active" : ""}`}
                title={`${d.date} · ${sudokuLevel(d.difficulty).name} · ${DAILY_STATUS[d.status].text}`}
                onClick={() => setDate(d.date === calendar.today ? undefined : d.date)}
              >
                {Number(d.date.slice(8))}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
