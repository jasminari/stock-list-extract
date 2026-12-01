import { useEffect, useState } from "react";
import {
  CandlestickSeries,
  HistogramSeries,
  LineSeries,
  LineStyle,
  ColorType,
  type IChartApi,
  type ISeriesApi,
} from "lightweight-charts";
import type { DailyCandle } from "./types";

/**
 * 일봉 차트를 그리는 여러 모달(시장 공부하기 미리보기, 관심종목 가격 알림)이
 * 공통으로 쓰는 조회/렌더링 로직. 한쪽에서 바뀐 스타일이 다른 쪽에서도 그대로
 * 유지되도록 여기서만 관리한다.
 */

export function formatPrice(price: number): string {
  return Math.round(price).toLocaleString("ko-KR");
}

/** 일봉 거래대금(키움 단위: 백만원)을 "8.7조", "3,120억"처럼 적는다 */
export function formatAmount(value: number): string {
  const eok = value / 100;
  if (eok >= 10000) return `${(eok / 10000).toFixed(1)}조`;
  return `${Math.round(eok).toLocaleString("ko-KR")}억`;
}

/** 캔들차트 공통 레이아웃/그리드/축 포맷 옵션 */
export function dailyChartOptions(width: number, height: number, { priceAxis = true }: { priceAxis?: boolean } = {}) {
  return {
    layout: {
      background: { type: ColorType.Solid, color: "#ffffff" },
      textColor: "#4e5968",
      fontSize: 11,
      // 가격과 거래대금을 위아래 두 칸으로 나누는 선
      panes: { separatorColor: "#d1d6db", separatorHoverColor: "#d1d6db", enableResize: false },
    },
    grid: {
      vertLines: { visible: false },
      horzLines: { color: "#f2f4f6" },
    },
    width,
    height,
    timeScale: { borderVisible: false },
    // priceAxis를 끄면 오른쪽 가격 눈금 없이 차트가 폭을 다 쓴다. 현재가는 addLastPriceLabel로 봉 위에 적는다
    rightPriceScale: { visible: priceAxis, borderVisible: false, minimumWidth: 68 },
    localization: { locale: "ko-KR" },
  };
}

/** 오른 날 빨강, 내린 날 파랑 — 캔들과 거래대금 막대가 같은 색을 쓴다 */
export const UP_COLOR = "#f04452";
export const DOWN_COLOR = "#3182f6";

/** 이동평균선. 차트 위 범례도 이 목록으로 그린다 */
export const MOVING_AVERAGES = [
  { days: 5, color: "#16a34a" },
  { days: 20, color: "#e5484d" },
  { days: 60, color: "#f97316" },
  { days: 120, color: "#8b5cf6" },
] as const;

function movingAverage(values: number[], days: number): (number | null)[] {
  let sum = 0;
  return values.map((value, i) => {
    sum += value;
    if (i >= days) sum -= values[i - days];
    return i >= days - 1 ? sum / days : null;
  });
}

const QUIET_LINE = {
  lineWidth: 1,
  priceLineVisible: false,
  lastValueVisible: false,
  crosshairMarkerVisible: false,
} as const;

/** 종가 이동평균선 5·20·60·120일. 캔들과 같은 가격 축에 얇게 그린다 */
export function addMovingAverages(chart: IChartApi, candles: DailyCandle[]) {
  const closes = candles.map((c) => c.close);
  for (const { days, color } of MOVING_AVERAGES) {
    const line = chart.addSeries(LineSeries, { ...QUIET_LINE, color });
    const averages = movingAverage(closes, days);
    line.setData(
      candles.flatMap((c, i) => (averages[i] === null ? [] : [{ time: c.date, value: averages[i] as number }]))
    );
  }
}

/**
 * 지금 화면에 보이는 구간의 최고가·최저가에 "가격 (현재가 대비 %, 날짜)" 꼬리표를 단다.
 * 글자가 차트 밖으로 잘리지 않도록 차트 위에 따로 얹어 그리고, 좌우로 움직이면 다시 계산한다.
 * 돌려주는 함수를 부르면 꼬리표와 구독이 정리된다.
 */
export function addHighLowLabels(
  chart: IChartApi,
  series: ISeriesApi<"Candlestick">,
  candles: DailyCandle[],
  container: HTMLElement,
  /** 마지막 봉에 현재가 꼬리표가 따로 붙는 차트에서는, 최고·최저가 마지막 봉일 때 겹치지 않게 생략한다 */
  skipLastCandle = false
): () => void {
  const last = candles[candles.length - 1].close;
  const make = (color: string) => {
    const el = document.createElement("div");
    el.style.cssText = `position:absolute;z-index:3;pointer-events:none;white-space:nowrap;font-size:11px;line-height:14px;font-variant-numeric:tabular-nums;color:${color};visibility:hidden`;
    el.dataset.chartLabel = "1";
    container.appendChild(el);
    return el;
  };
  const highEl = make(UP_COLOR);
  const lowEl = make(DOWN_COLOR);
  const place = (el: HTMLElement, candle: DailyCandle, price: number, above: boolean) => {
    const x = chart.timeScale().timeToCoordinate(candle.date);
    const y = series.priceToCoordinate(price);
    if (x === null || y === null || (skipLastCandle && candle === candles[candles.length - 1])) {
      el.style.visibility = "hidden";
      return;
    }
    const rate = ((last - price) / price) * 100;
    const text = `${formatPrice(price)}원 (${rate >= 0 ? "+" : ""}${rate.toFixed(2)}%, ${candle.date.slice(2).replaceAll("-", ".")})`;
    el.textContent = above ? `${text} ▾` : `▴ ${text}`;
    const width = el.offsetWidth;
    const plotWidth = chart.timeScale().width();
    // 봉 가운데에 맞추되 차트 그리는 영역을 벗어나지 않게 한다
    const left = Math.max(2, Math.min(x - width / 2, plotWidth - width - 2));
    el.style.left = `${left}px`;
    el.style.top = `${above ? y - 18 : y + 4}px`;
    el.style.visibility = "visible";
  };
  let frame = 0;
  const update = () => {
    const range = chart.timeScale().getVisibleLogicalRange();
    if (!range) return;
    const from = Math.max(0, Math.ceil(range.from));
    const to = Math.min(candles.length - 1, Math.floor(range.to));
    if (to < from) return;
    let high = candles[from];
    let low = candles[from];
    for (let i = from + 1; i <= to; i++) {
      if (candles[i].high > high.high) high = candles[i];
      if (candles[i].low < low.low) low = candles[i];
    }
    place(highEl, high, high.high, true);
    place(lowEl, low, low.low, false);
  };
  // 가격 축이 자리를 잡은 다음 프레임에 계산해야 좌표가 맞는다
  const schedule = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(update);
  };
  chart.timeScale().subscribeVisibleLogicalRangeChange(schedule);
  chart.timeScale().subscribeSizeChange(schedule);
  // 차트 높이가 바뀌면 가격의 세로 위치도 달라진다
  const observer = new ResizeObserver(schedule);
  observer.observe(container);
  schedule();
  return () => {
    observer.disconnect();
    cancelAnimationFrame(frame);
    chart.timeScale().unsubscribeVisibleLogicalRangeChange(schedule);
    chart.timeScale().unsubscribeSizeChange(schedule);
    highEl.remove();
    lowEl.remove();
  };
}

/**
 * 마지막 봉 위에 종가와 전일 대비 등락률을 두 줄로 적는다(오른쪽 가격 눈금을 끈 차트용).
 * 마지막 봉이 화면 밖으로 나가면 숨긴다. 돌려주는 함수를 부르면 정리된다.
 */
export function addLastPriceLabel(
  chart: IChartApi,
  series: ISeriesApi<"Candlestick">,
  candles: DailyCandle[],
  container: HTMLElement
): () => void {
  const last = candles[candles.length - 1];
  const prev = candles[candles.length - 2];
  const rate = prev ? ((last.close - prev.close) / prev.close) * 100 : 0;
  const el = document.createElement("div");
  el.style.cssText =
    "position:absolute;z-index:3;pointer-events:none;white-space:nowrap;text-align:center;font-variant-numeric:tabular-nums;visibility:hidden";
  const priceEl = document.createElement("div");
  priceEl.style.cssText = "font-size:12px;line-height:15px;font-weight:700;color:#191f28";
  priceEl.textContent = formatPrice(last.close);
  const rateEl = document.createElement("div");
  rateEl.style.cssText = `font-size:11px;line-height:14px;font-weight:600;color:${rate > 0 ? UP_COLOR : rate < 0 ? DOWN_COLOR : "#6b7684"}`;
  rateEl.textContent = `${rate > 0 ? "+" : ""}${rate.toFixed(2)}%`;
  el.dataset.chartLabel = "1";
  el.append(priceEl, rateEl);
  container.appendChild(el);

  let frame = 0;
  const update = () => {
    const x = chart.timeScale().timeToCoordinate(last.date);
    const y = series.priceToCoordinate(last.high);
    const plotWidth = chart.timeScale().width();
    if (x === null || y === null || x < 0 || x > plotWidth) {
      el.style.visibility = "hidden";
      return;
    }
    const width = el.offsetWidth;
    el.style.left = `${Math.max(2, Math.min(x - width / 2, plotWidth - width - 2))}px`;
    // 봉 위에 뉴스 점이 찍히는 날이 많아, 그 점 위로 한 칸 더 띄운다
    el.style.top = `${Math.max(0, y - 50)}px`;
    el.style.visibility = "visible";
  };
  const schedule = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(update);
  };
  chart.timeScale().subscribeVisibleLogicalRangeChange(schedule);
  chart.timeScale().subscribeSizeChange(schedule);
  const observer = new ResizeObserver(schedule);
  observer.observe(container);
  schedule();
  return () => {
    observer.disconnect();
    cancelAnimationFrame(frame);
    chart.timeScale().unsubscribeVisibleLogicalRangeChange(schedule);
    chart.timeScale().unsubscribeSizeChange(schedule);
    el.remove();
  };
}

export interface NewsDay {
  date: string;
  /** 그날의 키워드. 없으면 알약 없이 점만 찍는다 */
  keyword: string | null;
}

const NEWS_COLOR = "#10b981";
const SELECTED_COLOR = "#6366f1";
/** 알약(키워드)을 다는 날의 수 — 화면에 보이는 구간에서 거래대금이 가장 크게 몰린 날 */
const HIGHLIGHT_DAYS = 3;
const MINOR_COLOR = "#8b95a1";
/** 작은 날 글자가 놓이는 세 줄의 위쪽 위치(px). 알약 두 줄(2~45px) 바로 아래 */
const MINOR_ROWS = [49, 62, 75];

/**
 * 뉴스가 있는 날을 가격 칸 맨 아래 한 줄에 점으로 찍고, 그중 거래대금이 평소(직전 20일 평균)보다
 * 가장 크게 몰린 날에는 차트 맨 위에 키워드 알약을 달아 점선으로 잇는다.
 * 봉 위에 점을 얹지 않으므로 봉과 이동평균선이 가려지지 않는다.
 */
export function addNewsLane(
  chart: IChartApi,
  series: ISeriesApi<"Candlestick">,
  candles: DailyCandle[],
  container: HTMLElement,
  days: NewsDay[],
  onSelect: (date: string) => void
): { setActive: (date: string | undefined) => void; remove: () => void } {
  const indexOf = new Map(candles.map((c, i) => [c.date, i]));
  // 평소 대비 거래대금 배수
  const items = days.flatMap((day) => {
    const i = indexOf.get(day.date);
    if (i === undefined) return [];
    const before = candles.slice(Math.max(0, i - 20), i);
    const average = before.length ? before.reduce((sum, c) => sum + c.amount, 0) / before.length : 0;
    return [{ ...day, index: i, ratio: average > 0 ? candles[i].amount / average : 1 }];
  });
  const layer = document.createElement("div");
  layer.style.cssText = "position:absolute;inset:0;z-index:2;pointer-events:none;overflow:hidden";
  container.appendChild(layer);
  let active: string | undefined;
  let frame = 0;

  const update = () => {
    layer.textContent = "";
    const range = chart.timeScale().getVisibleLogicalRange();
    const pane = chart.panes()[0];
    if (!range || !pane) return;
    const plotWidth = chart.timeScale().width();
    const laneY = pane.getHeight() - 10;
    const visible = items.filter((item) => item.index >= range.from && item.index <= range.to);
    const highlighted = new Set(
      // 키워드가 있는 날 가운데, 거래대금이 평소 이상이었던 날을 큰 순서로 고른다
      visible.filter((item) => item.keyword && item.ratio >= 1).sort((a, b) => b.ratio - a.ratio).slice(0, HIGHLIGHT_DAYS).map((item) => item.date)
    );
    const put = (css: string) => {
      const el = document.createElement("div");
      el.style.cssText = `position:absolute;${css}`;
      layer.appendChild(el);
      return el;
    };
    // 알약은 두 줄까지 쓴다. 윗줄에서 앞 알약과 겹치면 아랫줄로 내린다
    const rowRight = [-Infinity, -Infinity];
    // 작은 날 글자가 최고가·최저가·현재가 글자를 덮지 않도록 그 자리들을 먼저 알아 둔다
    const box = container.getBoundingClientRect();
    const taken = [...container.querySelectorAll<HTMLElement>("[data-chart-label]")]
      .filter((el) => el.style.visibility === "visible")
      .map((el) => {
        const r = el.getBoundingClientRect();
        return { left: r.left - box.left, right: r.right - box.left, top: r.top - box.top, bottom: r.bottom - box.top };
      });
    const minorRight = MINOR_ROWS.map(() => -Infinity);
    const minor: { item: (typeof items)[number]; x: number }[] = [];
    for (const item of visible) {
      const x = chart.timeScale().timeToCoordinate(item.date);
      if (x === null || x < 0 || x > plotWidth) continue;
      const selected = item.date === active;
      const big = highlighted.has(item.date);
      const color = selected ? SELECTED_COLOR : NEWS_COLOR;
      // 고른 날: 키워드가 있으면 글자·알약에서 내려오는 선이 봉 위쪽을 맡고, 여기서는 봉에서 뉴스 줄까지만 긋는다
      if (selected) {
        const selectedHigh = item.keyword ? series.priceToCoordinate(candles[item.index].high) : null;
        const from = selectedHigh === null ? 48 : selectedHigh;
        if (laneY > from) put(`left:${x}px;top:${from}px;width:1px;height:${laneY - from}px;background:${SELECTED_COLOR};opacity:.35`);
      }
      const size = selected ? 11 : big ? 9 : 5;
      put(`left:${x - size / 2}px;top:${laneY - size / 2}px;width:${size}px;height:${size}px;border-radius:50%;background:${color};opacity:${selected || big ? 1 : 0.5}`);
      if (!big && item.keyword) minor.push({ item, x });
      if (!big || !item.keyword) continue;
      const pill = put(
        `top:2px;height:20px;padding:0 8px;border-radius:10px;font-size:11px;line-height:20px;font-weight:700;white-space:nowrap;pointer-events:auto;cursor:pointer;` +
          (selected ? `background:${SELECTED_COLOR};color:#fff` : "background:#d6f5ea;color:#0f8f66")
      );
      pill.textContent = item.keyword.length > 12 ? `${item.keyword.slice(0, 12)}…` : item.keyword;
      pill.addEventListener("click", () => onSelect(item.date));
      const width = pill.offsetWidth;
      const left = Math.max(2, Math.min(x - width / 2, plotWidth - width - 2));
      const row = rowRight.findIndex((right) => left >= right + 6);
      // 두 줄 모두 자리가 없으면 이 날은 알약 없이 큰 점만 남긴다
      if (row < 0) {
        pill.remove();
        continue;
      }
      const pillTop = 2 + row * 23;
      pill.style.left = `${left}px`;
      pill.style.top = `${pillTop}px`;
      rowRight[row] = left + width;
      const high = series.priceToCoordinate(candles[item.index].high);
      const isLast = item.index === candles.length - 1;
      const end = high === null ? 22 : high - (isLast ? 54 : 5);
      if (end > pillTop + 22) {
        put(`left:${x}px;top:${pillTop + 21}px;width:0;height:${end - pillTop - 21}px;border-left:1px dashed ${selected ? SELECTED_COLOR : NEWS_COLOR};opacity:.7`);
      }
    }
    // 작은 날: 알약 아래 세 줄에 회색 글자로 키워드를 적고, 그날 봉 꼭대기까지 옅은 점선으로 잇는다
    // 고른 날의 글자는 사라지지 않게 가장 먼저 자리를 잡고, 보라색으로 진하게 바꾼다
    minor.sort((a, b) => Number(b.item.date === active) - Number(a.item.date === active));
    for (const { item, x } of minor) {
      const selected = item.date === active;
      const label = put(
        `font-size:10px;line-height:12px;font-weight:${selected ? 700 : 500};white-space:nowrap;color:${selected ? SELECTED_COLOR : MINOR_COLOR};pointer-events:auto;cursor:pointer`
      );
      label.textContent = item.keyword!.length > 9 ? `${item.keyword!.slice(0, 9)}…` : item.keyword;
      label.addEventListener("click", () => onSelect(item.date));
      const width = label.offsetWidth;
      const left = Math.max(2, Math.min(x - width / 2, plotWidth - width - 2));
      const row = MINOR_ROWS.findIndex(
        (top, r) =>
          left >= minorRight[r] + 5 &&
          !taken.some((t) => left < t.right + 4 && left + width > t.left - 4 && top < t.bottom + 2 && top + 12 > t.top - 2)
      );
      if (row < 0) {
        label.remove();
        continue;
      }
      const top = MINOR_ROWS[row];
      label.style.left = `${left}px`;
      label.style.top = `${top}px`;
      minorRight[row] = left + width;
      const high = series.priceToCoordinate(candles[item.index].high);
      if (high === null) continue;
      const end = high - 5;
      // 글자가 옆으로 밀려 그날 바로 위에 있지 않으면 선을 한 번 꺾는다
      const from = Math.max(left + 2, Math.min(x, left + width - 2));
      const line = selected ? `border-color:${SELECTED_COLOR};opacity:.9` : `border-color:${MINOR_COLOR};opacity:.55`;
      let startY = top + 13;
      if (from !== x) {
        put(`left:${Math.min(from, x)}px;top:${startY + 3}px;width:${Math.abs(x - from)}px;height:0;border-top:1px dotted;${line}`);
        put(`left:${from}px;top:${startY}px;width:0;height:3px;border-left:1px dotted;${line}`);
        startY += 3;
      }
      if (end > startY) put(`left:${x}px;top:${startY}px;width:0;height:${end - startY}px;border-left:1px dotted;${line}`);
    }
  };
  const schedule = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(update);
  };
  chart.timeScale().subscribeVisibleLogicalRangeChange(schedule);
  chart.timeScale().subscribeSizeChange(schedule);
  const observer = new ResizeObserver(schedule);
  observer.observe(container);
  schedule();
  return {
    setActive(date) {
      active = date;
      schedule();
    },
    remove() {
      observer.disconnect();
      cancelAnimationFrame(frame);
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(schedule);
      chart.timeScale().unsubscribeSizeChange(schedule);
      layer.remove();
    },
  };
}

/** 캔들 시리즈 생성. 거래대금은 아래 칸에 따로 그린다 */
export function addCandleSeries(
  chart: IChartApi,
  candles: DailyCandle[]
): ISeriesApi<"Candlestick"> {
  const series = chart.addSeries(CandlestickSeries, {
    upColor: UP_COLOR,
    downColor: DOWN_COLOR,
    borderVisible: false,
    wickUpColor: UP_COLOR,
    wickDownColor: DOWN_COLOR,
    priceLineStyle: LineStyle.Dotted,
    priceFormat: { type: "custom", formatter: formatPrice, minMove: 1 },
  });
  series.priceScale().applyOptions({ scaleMargins: { top: 0.16, bottom: 0.14 } });
  series.setData(
    candles.map((c) => ({
      time: c.date,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
    }))
  );
  return series;
}

/** 거래대금(억원) 막대와 20일 평균선. 가격 아래 별도 칸에 그린다 */
export function addVolumeSeries(chart: IChartApi, candles: DailyCandle[]) {
  const amountFormat = { type: "custom" as const, formatter: formatAmount, minMove: 1 };
  const volumeSeries = chart.addSeries(HistogramSeries, { priceFormat: amountFormat, priceLineVisible: false }, 1);
  volumeSeries.priceScale().applyOptions({ scaleMargins: { top: 0.12, bottom: 0 } });
  volumeSeries.setData(
    candles.map((c) => ({
      time: c.date,
      value: c.amount,
      color: c.close >= c.open ? UP_COLOR : DOWN_COLOR,
    }))
  );
  const average = chart.addSeries(LineSeries, { ...QUIET_LINE, color: "#4593fc", priceFormat: amountFormat }, 1);
  const averages = movingAverage(candles.map((c) => c.amount), 20);
  average.setData(
    candles.flatMap((c, i) => (averages[i] === null ? [] : [{ time: c.date, value: averages[i] as number }]))
  );
  // 위 칸(가격)을 아래 칸(거래대금)보다 세 배쯤 크게
  const [pricePane, volumePane] = chart.panes();
  pricePane?.setStretchFactor(3.2);
  volumePane?.setStretchFactor(1);
  return volumeSeries;
}

export interface ChartArticle {
  resultId: number;
  entryId: number;
  date: string;
  reason: string | null;
  keyword: string | null;
  sourceUrl: string | null;
  sourceTitle: string | null;
}

interface DailyChartData {
  articles: ChartArticle[];
  candles: DailyCandle[] | null;
  /** 상승이유 기사가 붙었던 날짜 (YYYY-MM-DD) */
  articleDates: string[];
  error: string | null;
  loading: boolean;
}

/** 종목 일봉 + 상승이유 기사일 조회. code가 바뀔 때마다 다시 가져온다 */
export function useDailyChartData(code: string): DailyChartData {
  const [candles, setCandles] = useState<DailyCandle[] | null>(null);
  const [articles, setArticles] = useState<ChartArticle[]>([]);
  const [articleDates, setArticleDates] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setCandles(null);
    setArticleDates([]);
    setArticles([]);

    fetch(`/api/stock/chart/${code}`)
      .then(async (res) => {
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok || data.error) {
          setError(data.error || "차트를 불러오지 못했습니다");
        } else {
          setCandles(data.candles || []);
          setArticleDates(data.articleDates || []);
          setArticles(data.articles || []);
        }
      })
      .catch(() => {
        if (!cancelled) setError("차트를 불러오지 못했습니다");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [code]);

  return { candles, articleDates, articles, error, loading };
}
