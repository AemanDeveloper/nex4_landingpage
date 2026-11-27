<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from "vue";
import AnalyticsPeriodPicker from "~/components/management/AnalyticsPeriodPicker.vue";
import {
  bucketLabel,
  bucketTitle,
  describeRange,
  formatChange,
  previousLabel,
  type AnalyticsBucket,
  type AnalyticsRange,
} from "~/composables/useAnalyticsPeriod";

type TrafficBucket = AnalyticsBucket & {
  uniqueVisitors: number;
  sessions: number;
};

type Totals = {
  pageViews: number;
  uniqueVisitors: number;
  sessions: number;
};

type TrafficSystem = {
  id: "landing" | "lms-owner" | "crm" | "nutritrack" | "lensa";
  name: string;
  connected: boolean;
  lastEventAt: string | null;
  totals: Totals;
  previousTotals: Totals;
  change: Record<keyof Totals, number | null>;
  visitorBreakdown: {
    newVisitors: number;
    returningVisitors: number;
    returningRate: number;
  };
  buckets: TrafficBucket[];
};

type InteractionMetric = {
  id: string;
  views: number;
  uniqueVisitors: number;
};

type DimensionMetric = {
  id: string;
  pageViews: number;
  uniqueVisitors: number;
};

type AnalyticsResponse = {
  range: AnalyticsRange;
  generatedAt: string;
  systems: TrafficSystem[];
  landing: {
    sections: InteractionMetric[];
    buttons: InteractionMetric[];
    devices: DimensionMetric[];
    sources: DimensionMetric[];
  };
  lms: {
    pages: DimensionMetric[];
  };
};

const { period, offset, query, quickLabel } = useAnalyticsPeriod();

const { data, error, status, refresh } = useFetch<AnalyticsResponse>(
  "/api/management/analytics",
  {
    cache: "no-store",
    lazy: true,
    server: false,
    query,
  },
);

const systems = computed(() => data.value?.systems ?? []);
const landing = computed(() => data.value?.landing);
const lms = computed(() => data.value?.lms);
const range = computed(() => data.value?.range);
const numberFormatter = new Intl.NumberFormat("en-MY", { notation: "compact" });
const updatedFormatter = new Intl.DateTimeFormat("en-MY", {
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Kuala_Lumpur",
});

// e.g. "Yesterday", "Last week", "This month".
const activeLabel = computed(() => quickLabel(period.value, offset.value));
const reportDateRange = computed(() => describeRange(range.value));
const comparedWith = computed(() => previousLabel(range.value));
const lastUpdated = computed(() =>
  data.value?.generatedAt
    ? `Updated ${updatedFormatter.format(new Date(data.value.generatedAt))}`
    : "",
);
// Long charts (24 hours, 30 days) hide the per-bar numbers and thin out the axis labels.
const compactChart = computed(() => (systems.value[0]?.buckets.length ?? 0) > 10);

function barHeight(system: TrafficSystem, value: number) {
  const maximum = Math.max(...system.buckets.map((bucket) => bucket.pageViews), 1);
  return `${Math.max((value / maximum) * 100, value > 0 ? 8 : 2)}%`;
}

function changeTone(change: number | null | undefined) {
  if (change === null || (change ?? 0) > 0) return "up";
  if ((change ?? 0) < 0) return "down";
  return "flat";
}

// Brand colour for each tracked project, as "r, g, b".
const accents: Record<TrafficSystem["id"], string> = {
  landing: "221, 168, 18",
  "lms-owner": "47, 179, 154",
  crm: "139, 123, 255",
  nutritrack: "47, 213, 115",
  lensa: "241, 118, 86",
};

// Share of the largest value in a list, used for the bars drawn behind each row.
function share(value: number, values: number[]) {
  return `${(value / Math.max(...values, 1)) * 100}%`;
}

function formatLabel(value: string) {
  const deviceLabels: Record<string, string> = {
    desktop: "Desktop / web",
    tablet: "Tablet",
    mobile: "Mobile",
    unknown: "Unknown",
    direct: "Direct",
    internal: "Internal",
    referral: "Referral",
  };
  if (deviceLabels[value]) return deviceLabels[value];
  if (value.startsWith("utm:")) return `Campaign · ${value.slice(4)}`;
  return value.replaceAll(":", " · ").replaceAll("-", " ");
}

let refreshTimer: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
  refreshTimer = setInterval(() => refresh(), 60_000);
});
onBeforeUnmount(() => clearInterval(refreshTimer));
</script>

<template>
  <section class="traffic-section" aria-labelledby="traffic-title">
    <div class="traffic-heading">
      <div>
        <p class="traffic-eyebrow">Traffic analytics</p>
        <h2 id="traffic-title">Traffic overview</h2>
      </div>
      <AnalyticsPeriodPicker />
    </div>

    <div class="report-context">
      <div>
        <strong>{{ activeLabel }}</strong>
        <span>{{ reportDateRange }}</span>
      </div>
      <span>{{ lastUpdated }} · Anonymous aggregate data only</span>
    </div>

    <div v-if="error" class="analytics-error" role="alert">
      Traffic analytics are temporarily unavailable.
    </div>

    <div class="traffic-grid" :aria-busy="status === 'pending'">
      <article v-for="(system, index) in systems" :key="system.id" class="traffic-card mgmt-card mgmt-enter" :style="{ '--i': index, '--mgmt-accent-rgb': accents[system.id] }" data-spotlight>
        <header>
          <h3>{{ system.name }}</h3>
          <div class="card-actions">
            <span :class="system.connected ? 'connected' : 'awaiting'">
              <i />
              {{ system.connected ? "Connected" : "Awaiting connection" }}
            </span>
            <NuxtLink :to="{ path: `/management/analytics/${system.id}`, query }" class="details-link">
              View details →
            </NuxtLink>
          </div>
        </header>

        <dl class="traffic-totals">
          <div>
            <dt>Page views <small>Total page loads</small></dt>
            <dd>
              {{ numberFormatter.format(system.totals.pageViews) }}
              <span
                v-if="formatChange(system.change.pageViews)"
                class="change"
                :class="`change--${changeTone(system.change.pageViews)}`"
                :title="`${numberFormatter.format(system.previousTotals.pageViews)} ${comparedWith}`"
              >{{ formatChange(system.change.pageViews) }}</span>
            </dd>
          </div>
          <div>
            <dt>Unique visitors <small>Estimated individual browsers</small></dt>
            <dd>
              {{ numberFormatter.format(system.totals.uniqueVisitors) }}
              <span
                v-if="formatChange(system.change.uniqueVisitors)"
                class="change"
                :class="`change--${changeTone(system.change.uniqueVisitors)}`"
                :title="`${numberFormatter.format(system.previousTotals.uniqueVisitors)} ${comparedWith}`"
              >{{ formatChange(system.change.uniqueVisitors) }}</span>
            </dd>
          </div>
          <div>
            <dt>Sessions <small>Separate browsing visits</small></dt>
            <dd>
              {{ numberFormatter.format(system.totals.sessions) }}
              <span
                v-if="formatChange(system.change.sessions)"
                class="change"
                :class="`change--${changeTone(system.change.sessions)}`"
                :title="`${numberFormatter.format(system.previousTotals.sessions)} ${comparedWith}`"
              >{{ formatChange(system.change.sessions) }}</span>
            </dd>
          </div>
        </dl>

        <div class="visitor-breakdown">
          <div class="visitor-breakdown-heading">
            <strong>Visitor mix</strong>
            <span>Based on first recorded anonymous visit</span>
          </div>
          <dl>
            <div>
              <dt>New visitors <small>First recorded in this period</small></dt>
              <dd>{{ numberFormatter.format(system.visitorBreakdown.newVisitors) }}</dd>
            </div>
            <div>
              <dt>Returning visitors <small>Seen before this period, then returned</small></dt>
              <dd>{{ numberFormatter.format(system.visitorBreakdown.returningVisitors) }}</dd>
            </div>
            <div>
              <dt>Returning rate <small>Returning share of unique visitors</small></dt>
              <dd>{{ system.visitorBreakdown.returningRate.toFixed(1) }}%</dd>
            </div>
          </dl>
          <div class="mix-bar" aria-hidden="true">
            <i class="mgmt-bar mgmt-bar--x" :style="{ width: `${system.visitorBreakdown.returningRate}%` }" />
          </div>
        </div>

        <div
          class="traffic-chart"
          :class="{ compact: compactChart }"
          :style="{ '--chart-days': system.buckets.length }"
          :aria-label="`${range?.bucket === 'hour' ? 'Hourly' : 'Daily'} page views for ${activeLabel.toLowerCase()}`"
        >
          <div
            v-for="(bucket, bucketIndex) in system.buckets"
            :key="bucket.start"
            class="bar-column"
            :class="{ future: bucket.future }"
            :title="bucketTitle(bucket, range)"
          >
            <span class="bar-value">{{ bucket.future ? "" : bucket.pageViews }}</span>
            <div class="bar-track">
              <i class="mgmt-bar" :style="{ height: barHeight(system, bucket.pageViews), '--i': bucketIndex }" />
            </div>
            <span class="bar-day">{{ bucketLabel(bucket, range, compactChart) }}</span>
          </div>
        </div>
      </article>
    </div>

    <div v-if="landing" class="landing-detail">
      <div class="detail-heading">
        <div>
          <p class="traffic-eyebrow">NEX4 landing engagement</p>
          <h3>Sections, actions and audience</h3>
        </div>
        <span>Counts reflect {{ activeLabel.toLowerCase() }} · {{ reportDateRange }}</span>
      </div>

      <div class="detail-grid">
        <article class="detail-card mgmt-card" data-spotlight>
          <h4>Section views</h4>
          <p class="detail-caption">Seen at least 30%, or filling half the screen</p>
          <ol v-if="landing.sections.length" class="metric-list">
            <li v-for="item in landing.sections" :key="item.id" :style="{ '--share': share(item.views, landing.sections.map((entry) => entry.views)) }">
              <span>{{ formatLabel(item.id) }}</span>
              <strong>{{ numberFormatter.format(item.views) }}</strong>
            </li>
          </ol>
          <p v-else class="empty-metric">Waiting for section views</p>
        </article>

        <article class="detail-card mgmt-card" data-spotlight>
          <h4>Button and link clicks</h4>
          <p class="detail-caption">Grouped by page area and label</p>
          <ol v-if="landing.buttons.length" class="metric-list">
            <li v-for="item in landing.buttons" :key="item.id" :style="{ '--share': share(item.views, landing.buttons.map((entry) => entry.views)) }">
              <span>{{ formatLabel(item.id) }}</span>
              <strong>{{ numberFormatter.format(item.views) }}</strong>
            </li>
          </ol>
          <p v-else class="empty-metric">Waiting for interactions</p>
        </article>

        <article class="detail-card mgmt-card" data-spotlight>
          <h4>Device usage</h4>
          <p class="detail-caption">Landing page views by viewport</p>
          <ol v-if="landing.devices.length" class="metric-list">
            <li v-for="item in landing.devices" :key="item.id" :style="{ '--share': share(item.pageViews, landing.devices.map((entry) => entry.pageViews)) }">
              <span>{{ formatLabel(item.id) }}</span>
              <strong>{{ numberFormatter.format(item.pageViews) }}</strong>
            </li>
          </ol>
          <p v-else class="empty-metric">Waiting for page views</p>
        </article>

        <article class="detail-card mgmt-card" data-spotlight>
          <h4>Traffic source</h4>
          <p class="detail-caption">UTM source, referrer host or direct</p>
          <ol v-if="landing.sources.length" class="metric-list">
            <li v-for="item in landing.sources" :key="item.id" :style="{ '--share': share(item.pageViews, landing.sources.map((entry) => entry.pageViews)) }">
              <span>{{ formatLabel(item.id) }}</span>
              <strong>{{ numberFormatter.format(item.pageViews) }}</strong>
            </li>
          </ol>
          <p v-else class="empty-metric">Waiting for page views</p>
        </article>
      </div>
    </div>

    <div v-if="lms" class="landing-detail">
      <div class="detail-heading">
        <div>
          <p class="traffic-eyebrow">LMS user behaviour</p>
          <h3>User pages only</h3>
        </div>
        <span>Owner Console activity is excluded</span>
      </div>

      <div class="detail-grid lms-detail-grid">
        <article class="detail-card mgmt-card" data-spotlight>
          <h4>Most viewed LMS pages</h4>
          <p class="detail-caption">All user-facing routes, grouped by page path</p>
          <ol v-if="lms.pages.length" class="metric-list">
            <li v-for="item in lms.pages" :key="item.id" :style="{ '--share': share(item.pageViews, lms.pages.map((entry) => entry.pageViews)) }">
              <span>{{ item.id }}</span>
              <strong>{{ numberFormatter.format(item.pageViews) }}</strong>
            </li>
          </ol>
          <p v-else class="empty-metric">Waiting for new LMS user activity</p>
        </article>
      </div>
    </div>
  </section>
</template>

<style scoped>
.traffic-section { margin-top: 72px; }
.traffic-heading,
.detail-heading {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px;
  margin-bottom: 22px;
}
.traffic-eyebrow {
  margin-bottom: 6px;
  color: var(--nex4-green-bright);
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 1.4px;
  text-transform: uppercase;
}
.traffic-heading h2 {
  font-family: "Manrope", sans-serif;
  font-size: 30px;
  letter-spacing: -1px;
}
.range-switcher {
  display: inline-grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  overflow: hidden;
  padding: 3px;
  border: 1px solid rgba(255, 255, 255, 0.09);
  border-radius: 13px;
  background: rgba(5, 8, 15, 0.78);
}
.range-switcher button {
  min-width: 104px;
  padding: 8px 13px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: var(--nex4-text-muted);
  text-align: left;
  transition: background 180ms ease, color 180ms ease;
}
.range-switcher button span,
.range-switcher button small { display: block; }
.range-switcher button span { font-size: 12px; font-weight: 750; }
.range-switcher button small { margin-top: 1px; font-size: 11px; opacity: 0.65; }
.range-switcher button.active {
  background: rgba(221, 168, 18, 0.14);
  color: var(--nex4-text);
  box-shadow: inset 0 0 0 1px rgba(221, 168, 18, 0.24);
}
.report-context {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  margin: -8px 0 22px;
  color: var(--nex4-text-muted);
  font-size: 12px;
}
.report-context > div { display: flex; align-items: center; gap: 9px; }
.report-context strong { color: var(--nex4-text-secondary); font-size: 12px; }
.privacy-note,
.detail-heading > span,
.detail-caption,
.empty-metric {
  color: var(--nex4-text-muted);
  font-size: 12px;
}
.traffic-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 20px;
}
.traffic-card,
.detail-card {
  padding: 24px;
}
.traffic-card header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.traffic-card h3,
.detail-heading h3 {
  font-family: "Manrope", sans-serif;
  font-size: 16px;
}
.detail-heading h3 { font-size: 24px; }
.traffic-card header span {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 700;
}
.traffic-card header i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
}
.connected { color: #6ee7b7; }
.connected i { background: #34d399; }
.awaiting { color: #fbbf24; }
.awaiting i { background: #f59e0b; }
.traffic-totals {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
  margin: 24px 0 28px;
}
.traffic-totals dt { color: var(--nex4-text-muted); font-size: 12px; line-height: 1.35; }
.traffic-totals dt small { display: block; margin-top: 2px; font-size: 11px; opacity: 0.65; }
.traffic-totals dd {
  margin-top: 5px;
  font-family: "Manrope", sans-serif;
  font-size: 20px;
  font-weight: 750;
}
.card-actions { display: flex; align-items: flex-end; flex-direction: column; gap: 7px; }
.details-link {
  color: var(--nex4-green-bright);
  font-size: 11px;
  font-weight: 750;
  letter-spacing: .3px;
}
.details-link:hover { color: var(--nex4-text); }
.visitor-breakdown {
  margin: -8px 0 26px;
  padding: 14px 16px;
  border: 1px solid rgba(221, 168, 18, 0.14);
  border-radius: 13px;
  background: rgba(221, 168, 18, 0.035);
}
.visitor-breakdown-heading {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 13px;
}
.visitor-breakdown-heading strong {
  color: var(--nex4-text-secondary);
  font-size: 12px;
}
.visitor-breakdown-heading span {
  color: var(--nex4-text-muted);
  font-size: 11px;
}
.visitor-breakdown dl {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}
.visitor-breakdown dt {
  color: var(--nex4-text-muted);
  font-size: 11px;
  line-height: 1.35;
}
.visitor-breakdown dt small {
  display: block;
  margin-top: 2px;
  font-size: 10px;
  opacity: 0.65;
}
.visitor-breakdown dd {
  margin-top: 5px;
  color: var(--nex4-gold, #dda812);
  font-family: "Manrope", sans-serif;
  font-size: 16px;
  font-weight: 750;
}
.traffic-chart {
  height: 118px;
  display: grid;
  grid-template-columns: repeat(var(--chart-days), minmax(28px, 1fr));
  gap: 8px;
  overflow-x: auto;
  padding-bottom: 4px;
}
.traffic-chart.single-day { grid-template-columns: minmax(48px, 72px); }
.bar-column {
  min-width: 0;
  display: grid;
  grid-template-rows: 16px 1fr 16px;
  gap: 5px;
  text-align: center;
}
.bar-value,
.bar-day {
  overflow: hidden;
  color: var(--nex4-text-muted);
  font-size: 11px;
  text-overflow: ellipsis;
}
.bar-track {
  position: relative;
  overflow: hidden;
  border-radius: 5px;
  background: rgba(255, 255, 255, 0.035);
}
.bar-track i {
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  border-radius: 5px;
  background: linear-gradient(to top, var(--nex4-green), var(--nex4-green-bright));
  opacity: 0.85;
}
.landing-detail { margin-top: 34px; }
.detail-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 20px;
}
.lms-detail-grid { grid-template-columns: minmax(0, 1fr); }
.detail-card h4 { font-family: "Manrope", sans-serif; font-size: 15px; }
.detail-caption { margin-top: 5px; }
.metric-list {
  display: grid;
  gap: 8px;
  margin-top: 18px;
  list-style: none;
}
.metric-list li {
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding-bottom: 8px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.055);
}
.metric-list li:last-child { padding-bottom: 0; border-bottom: 0; }
.metric-list span {
  overflow: hidden;
  color: var(--nex4-text-secondary);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.metric-list strong {
  color: var(--nex4-green-bright);
  font-family: "Manrope", sans-serif;
  font-size: 13px;
}
.empty-metric { margin-top: 20px; }
.analytics-error {
  margin-bottom: 16px;
  padding: 14px 18px;
  border: 1px solid rgba(248, 113, 113, 0.2);
  border-radius: 12px;
  color: #fca5a5;
  font-size: 12px;
}
@media (max-width: 1000px) {
  .traffic-grid,
  .detail-grid { grid-template-columns: 1fr; }
}
@media (max-width: 650px) {
  .traffic-heading,
  .detail-heading { align-items: flex-start; flex-direction: column; }
  .traffic-card,
  .detail-card { padding: 20px; }
  .range-switcher { width: 100%; }
  .range-switcher button { min-width: 0; padding: 8px; text-align: center; }
  .report-context { align-items: flex-start; flex-direction: column; gap: 5px; }
  .traffic-totals { grid-template-columns: 1fr; }
  .traffic-totals > div { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
  .traffic-totals dd { margin-top: 0; }
  .visitor-breakdown-heading { align-items: flex-start; flex-direction: column; gap: 3px; }
  .visitor-breakdown dl { grid-template-columns: 1fr; }
  .visitor-breakdown dl > div { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
  .visitor-breakdown dd { margin-top: 0; }
}

/* --- refreshed console styling --- */
.traffic-heading h2 { font-size: 34px; }
.range-switcher button { cursor: pointer; }
.range-switcher button:hover:not(.active) { color: var(--nex4-text); background: rgba(255, 255, 255, 0.04); }
.connected i { position: relative; }
.connected i::after { content: ""; position: absolute; inset: 0; border-radius: 50%; background: #34d399; animation: mgmt-ping 2s ease-out infinite; }
.traffic-card h3 { font-size: 18px; }
.traffic-totals dd { font-size: 26px; font-variant-numeric: tabular-nums; }
.visitor-breakdown dd { font-size: 18px; }
.details-link { transition: color 0.2s ease, letter-spacing 0.3s ease; }
.details-link:hover { letter-spacing: 0.8px; }
/* New versus returning visitors as one split bar. */
.mix-bar { height: 5px; margin-top: 14px; overflow: hidden; border-radius: 999px; background: rgba(255, 255, 255, 0.08); }
.mix-bar i { display: block; height: 100%; border-radius: inherit; background: var(--nex4-gradient); }
.traffic-chart { height: 140px; }
.bar-column .bar-value { transition: color 0.2s ease; }
.bar-column:hover .bar-value { color: var(--nex4-text); }
.bar-column:hover .bar-track i { opacity: 1; box-shadow: 0 0 14px rgba(221, 168, 18, 0.6); }
/* Each row carries a faint bar showing its share of the top value. */
.metric-list li { position: relative; padding: 8px 10px; border-bottom: 0; border-radius: 8px; isolation: isolate; }
.metric-list li:last-child { padding-bottom: 8px; }
.metric-list li::before { content: ""; position: absolute; z-index: -1; inset: 0 auto 0 0; width: var(--share, 0%); min-width: 3px; border-radius: inherit; background: linear-gradient(90deg, rgba(221, 168, 18, 0.2), rgba(221, 168, 18, 0.05)); transform-origin: left; animation: mgmt-bar-grow-x 0.9s var(--motion-ease) backwards; }
.metric-list { gap: 4px; }
.metric-list span { font-size: 13px; text-transform: capitalize; }
.lms-detail-grid .metric-list span { text-transform: none; }
.metric-list strong { font-size: 14px; font-variant-numeric: tabular-nums; }
/* Each project card is tinted with its own brand colour. */
.traffic-card { background: radial-gradient(circle at 0 0, rgba(var(--mgmt-accent-rgb), 0.11), transparent 42%), linear-gradient(145deg, rgba(18, 26, 43, 0.82), rgba(7, 10, 18, 0.9)); }
.traffic-card[data-spotlight]::before { background: radial-gradient(420px circle at var(--mx, 50%) var(--my, 50%), rgba(var(--mgmt-accent-rgb), 0.14), transparent 62%); }
.traffic-card h3::before { content: ""; display: inline-block; width: 9px; height: 9px; margin-right: 10px; border-radius: 3px; background: rgb(var(--mgmt-accent-rgb)); box-shadow: 0 0 12px rgba(var(--mgmt-accent-rgb), 0.8); }
.traffic-card .bar-track i { background: linear-gradient(to top, rgba(var(--mgmt-accent-rgb), 0.55), rgb(var(--mgmt-accent-rgb))); }
.traffic-card .bar-column:hover .bar-track i { box-shadow: 0 0 14px rgba(var(--mgmt-accent-rgb), 0.7); }
.traffic-card .details-link,
.traffic-card .visitor-breakdown dd { color: rgb(var(--mgmt-accent-rgb)); }
.traffic-card .visitor-breakdown { border-color: rgba(var(--mgmt-accent-rgb), 0.2); background: rgba(var(--mgmt-accent-rgb), 0.04); }
.traffic-card .mix-bar i { background: rgb(var(--mgmt-accent-rgb)); }
/* --- period picker, comparisons and long charts --- */
.traffic-heading { align-items: flex-end; flex-wrap: wrap; }
.traffic-totals dd { display: flex; align-items: baseline; flex-wrap: wrap; gap: 8px; }
.change { padding: 2px 7px; border-radius: 999px; font-family: "DM Sans", sans-serif; font-size: 11px; font-weight: 750; letter-spacing: 0; cursor: help; }
.change--up { background: rgba(52, 211, 153, 0.12); color: #6ee7b7; }
.change--down { background: rgba(248, 113, 113, 0.12); color: #fca5a5; }
.change--flat { background: rgba(255, 255, 255, 0.06); color: var(--nex4-text-muted); }
.traffic-chart { grid-template-columns: repeat(var(--chart-days), minmax(0, 1fr)); overflow: visible; }
.traffic-chart.compact { gap: 3px; }
.traffic-chart.compact .bar-value { visibility: hidden; }
.traffic-chart.compact .bar-column:hover .bar-value { visibility: visible; overflow: visible; color: var(--nex4-text); }
/* Labels may be wider than a thin bar; let them spill over without widening the bar itself. */
.bar-column { grid-template-columns: minmax(0, 1fr); }
.bar-day,
.bar-value { justify-self: center; white-space: nowrap; overflow: visible; }
.bar-column.future .bar-track { background: repeating-linear-gradient(135deg, rgba(255, 255, 255, 0.03) 0 4px, transparent 4px 8px); }
.bar-column.future .bar-track i { display: none; }
</style>
