"use client";

import { LoadingIcon } from "@/components/ui/loading-icon";

import { useEffect, useRef, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { createChart, type IChartApi, type MouseEventParams, type ISeriesApi } from "lightweight-charts";
import {
  dailyChartOptions,
  addCandleSeries,
  addVolumeSeries,
  addMovingAverages,
  addHighLowLabels,
  addLastPriceLabel,
  addNewsLane,
  MOVING_AVERAGES,
  useDailyChartData,
} from "@/lib/dailyChart";

interface StockEventChartProps {
  code: string;
  name: string;
  /** 차트 영역 높이 (CSS 값). 대화상자와 차트 탭이 서로 다른 높이를 쓴다 */
  chartHeight?: string;
  /** 부모(세로 flex)의 남는 높이를 차트가 모두 채운다. chartHeight는 무시한다 */
  fill?: boolean;
}

/**
 * 일봉 차트 + 뉴스가 기록된 날의 점 + 선택한 날의 요약.
 * 차트 대화상자(StockChartModal)와 차트 탭이 함께 쓴다.
 */
/** 수집 과정에서 이유를 못 찾으면 "미확인"으로 적힌다 — 내용이 없는 것으로 본다 */
const hasText = (value: string | null | undefined) => !!value?.trim() && value.trim() !== "미확인";

/** 마지막 봉 오른쪽에 두는 여백(봉 개수). 현재가 글자가 잘리지 않을 만큼만 */
const RIGHT_GAP_BARS = 3;

export default function StockEventChart({ code, name, chartHeight = "min(360px, 38dvh)", fill = false }: StockEventChartProps) {
  const laneRef = useRef<ReturnType<typeof addNewsLane> | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const seriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const { candles, articles, error, loading } = useDailyChartData(code);

  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const summaryDates = useMemo(() => {
    // 내용이 "미확인"뿐이고 기사 링크도 없는 날은 뉴스가 있는 날로 치지 않는다
    return [...new Set(articles.filter((a) => hasText(a.reason) || a.sourceUrl?.trim()).map((a) => a.date))].sort();
  }, [articles]);
  const newsDays = useMemo(() => summaryDates.map((date) => ({
    date,
    keyword: articles.find((a) => a.date === date && hasText(a.keyword))?.keyword?.trim() ?? null,
  })), [articles, summaryDates]);
  const activeDate = selectedDate && summaryDates.includes(selectedDate)
    ? selectedDate : summaryDates.at(-1);
  const activeArticles = articles.filter((a) => a.date === activeDate);
  useEffect(() => { setSelectedDate(null); }, [code]);
  const activeIndex = activeDate ? summaryDates.indexOf(activeDate) : -1;
  const navigateSummary = (direction: -1 | 1) => {
    const date = summaryDates[activeIndex + direction];
    const chart = chartRef.current;
    if (!date) return;
    setSelectedDate(date);
    if (!chart || !candles) return;
    const index = candles.findIndex((c) => c.date === date);
    if (index < 0) return;
    const range = chart.timeScale().getVisibleLogicalRange();
    const span = range ? range.to - range.from : Math.min(63, candles.length);
    // 이미 화면에 보이는 날짜면 차트를 움직이지 않는다. 안 보이면 가운데로 옮기되,
    // 최근 날짜에서 오른쪽이 텅 비지 않도록 양 끝을 넘지 않게 한다.
    const visible = range && index >= range.from + 1 && index <= range.to - 1;
    if (!visible) {
      const maxTo = candles.length + RIGHT_GAP_BARS;
      const to = Math.max(Math.min(index + span / 2, maxTo), Math.min(span - 0.5, maxTo));
      chart.timeScale().setVisibleLogicalRange({ from: to - span, to });
    }
    if (seriesRef.current) chart.setCrosshairPosition(candles[index].close, date, seriesRef.current);
  };

  // 캔들차트 렌더링
  useEffect(() => {
    if (!candles || candles.length === 0 || !containerRef.current) return;

    const chart = createChart(
      containerRef.current,
      dailyChartOptions(containerRef.current.clientWidth, containerRef.current.clientHeight, { priceAxis: false })
    );
    chartRef.current = chart;

    const series = addCandleSeries(chart, candles);
    seriesRef.current = series;
    addMovingAverages(chart, candles);
    addVolumeSeries(chart, candles);
    const removeHighLow = addHighLowLabels(chart, series, candles, containerRef.current, true);
    const removeLastPrice = addLastPriceLabel(chart, series, candles, containerRef.current);

    // 맨 위 키워드 알약 두 줄, 작은 날 글자 세 줄, 현재가 글자가 들어갈 자리를 위쪽에, 뉴스 점 줄이 들어갈 자리를 아래쪽에 둔다
    series.priceScale().applyOptions({ scaleMargins: { top: 0.38, bottom: 0.14 } });
    laneRef.current = addNewsLane(chart, series, candles, containerRef.current, newsDays, setSelectedDate);

    const selectSummary = (event: MouseEventParams) => {
      const time = event.time;
      const date = typeof time === "string" ? time : time && typeof time === "object"
        ? `${time.year}-${String(time.month).padStart(2, "0")}-${String(time.day).padStart(2, "0")}` : null;
      if (date && summaryDates.includes(date)) setSelectedDate(date);
    };
    chart.subscribeClick(selectSummary);

    // 1년치를 다 로드해두고, 초기 화면은 최근 3개월(약 63영업일)만 보여준다.
    // 왼쪽으로 스크롤하면 이미 로드된 과거 구간이 추가 요청 없이 바로 드러난다.
    const total = candles.length;
    const visibleBars = Math.min(63, total);
    chart.timeScale().setVisibleLogicalRange({
      from: total - visibleBars - 0.5,
      // 마지막 봉 위 현재가 글자가 잘리지 않게 오른쪽에 봉 두세 개만큼 자리를 둔다
      to: total + RIGHT_GAP_BARS,
    });

    const handleResize = () => {
      if (!containerRef.current) return;
      chart.applyOptions({
        width: containerRef.current.clientWidth,
        height: containerRef.current.clientHeight,
      });
    };
    window.addEventListener("resize", handleResize);
    // 위쪽 기사 상자 높이가 바뀌면 차트가 쓸 수 있는 높이도 바뀐다
    const observer = new ResizeObserver(handleResize);
    observer.observe(containerRef.current);

    return () => {
      window.removeEventListener("resize", handleResize);
      observer.disconnect();
      removeHighLow();
      removeLastPrice();
      laneRef.current?.remove();
      laneRef.current = null;
      chart.unsubscribeClick(selectSummary);
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
    };
  }, [candles, newsDays, summaryDates]);

  // 선택 상태만 갱신해 차트의 확대 비율과 스크롤 위치를 유지한다.
  useEffect(() => {
    laneRef.current?.setActive(activeDate);
  }, [activeDate, candles, newsDays]);

  return (
    <>
            {loading && (
              <div role="status" className="flex flex-col items-center gap-3 py-16">
                  <LoadingIcon className="h-20 w-20 text-primary" decorative />
                <span className="sr-only">차트를 불러오는 중…</span>
              </div>
            )}
            {error && (
              <div className="py-16 text-center text-sm text-muted-foreground">{error}</div>
            )}
            {!loading && !error && candles?.length === 0 && (
              <div className="py-16 text-center text-sm text-muted-foreground">
                표시할 차트 데이터가 없습니다
              </div>
            )}
            {!loading && !error && !activeDate && (
              <section
                aria-label="뉴스 요약"
                aria-live="polite"
                className="mb-4 rounded-xl border border-border bg-muted/50"
              >
                <p className="px-4 py-6 text-center text-sm text-muted-foreground">
                  표시할 뉴스 없음
                </p>
              </section>
            )}
            {!loading && !error && activeDate && (
              <section
                aria-label={`${activeDate} 뉴스 요약`}
                aria-live="polite"
                className="mb-4 rounded-xl border border-border bg-muted/50"
              >
                {/* 차트가 남는 높이를 채우는 화면에서는 글 길이에 따라 차트가 늘었다 줄지 않게 상자 높이를 고정한다 */}
                <div className={`${fill ? "h-24" : "max-h-28"} overflow-y-auto px-4 py-3 space-y-2`}>
                {activeArticles.filter((article, index, all) => all.findIndex((a) => a.reason?.trim() === article.reason?.trim() && a.sourceUrl === article.sourceUrl) === index).map((article) => (
                  <div key={article.entryId} className="flex items-start gap-3">
                    <div className="min-w-0 flex-1 space-y-1 text-sm leading-relaxed">
                      {article.reason?.trim() && <p className="whitespace-pre-line text-foreground/80">{article.reason.trim()}</p>}
                      {article.sourceUrl && /^https?:\/\//i.test(article.sourceUrl) && (
                        <a href={article.sourceUrl} target="_blank" rel="noopener noreferrer"
                          className="block text-primary hover:underline">
                          {article.sourceTitle?.trim() || `${name} 관련 기사 원문`} ↗
                        </a>
                      )}
                    </div>

                  </div>
                ))}
                </div>
                <div className="flex items-center justify-between px-3 pb-3 pt-1">
                  <div className="flex items-center gap-1.5">
                    <time dateTime={activeDate} className="pl-1 text-xs tabular-nums font-medium text-primary">{activeDate.replaceAll("-", ". ")}</time>
                    {activeArticles.filter((article, index, all) => all.findIndex((a) => a.reason?.trim() === article.reason?.trim() && a.sourceUrl === article.sourceUrl) === index).map((article) => (
                      <a
                        key={article.entryId}
                        href={`/dashboard/history?resultId=${article.resultId}&entryId=${article.entryId}`}
                        aria-label={`${name} ${activeDate} 원본 데이터로 이동`}
                        title="원본 데이터로 이동"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-primary/70 transition-colors hover:bg-accent hover:text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
                      >
                        <svg aria-hidden="true" className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M4 5h16M4 10h10M4 15h6M4 20h6M14 17h7m-3-3 3 3-3 3" />
                        </svg>
                      </a>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <Button variant="outline" size="icon" aria-label="이전 뉴스 요약" disabled={activeIndex <= 0} onClick={() => navigateSummary(-1)}>&lt;</Button>
                    <Button variant="outline" size="icon" aria-label="다음 뉴스 요약" disabled={activeIndex >= summaryDates.length - 1} onClick={() => navigateSummary(1)}>&gt;</Button>
                  </div>
                </div>
              </section>
            )}
            <div className={`relative ${fill ? (candles && candles.length > 0 ? "min-h-[220px] flex-1" : "hidden") : ""}`}>
              <div
                ref={containerRef}
                className={fill ? "absolute inset-0" : "w-full"}
                style={fill ? undefined : { height: candles && candles.length > 0 ? chartHeight : 0 }}
              />
            </div>
            {candles && candles.length > 0 && (
              <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  이동평균선
                  {MOVING_AVERAGES.map((ma) => (
                    <span key={ma.days} className="tabular-nums font-medium" style={{ color: ma.color }}>{ma.days}</span>
                  ))}
                </span>
                {summaryDates.length > 0 && (
                  <>
                    <span className="flex items-center gap-1.5"><span className="inline-block h-2 w-2 rounded-full bg-emerald-500" />뉴스 있는 날</span>
                    <span className="flex items-center gap-1.5"><span className="inline-block h-2 w-2 rounded-full bg-indigo-500" />선택한 날</span>
                  </>
                )}
              </p>
            )}
    </>
  );
}
