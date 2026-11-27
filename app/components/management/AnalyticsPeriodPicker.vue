<script setup lang="ts">
import { computed } from "vue";
import { analyticsMaxOffsets, type AnalyticsPeriod } from "~/composables/useAnalyticsPeriod";

const { period, offset, select, quickLabel } = useAnalyticsPeriod();

const periodOptions: { id: AnalyticsPeriod; label: string }[] = [
  { id: "day", label: "Day" },
  { id: "week", label: "Week" },
  { id: "month", label: "Month" },
];

// Quick picks are the three most recent periods (e.g. Today, Yesterday, the day before).
// Once you step further back with the arrow, the three chips follow the selected period.
const quickOffsets = computed(() => {
  const max = analyticsMaxOffsets[period.value];
  const first = offset.value <= 2 ? 0 : Math.min(offset.value - 1, max - 2);
  return [first, first + 1, first + 2].filter((value) => value <= analyticsMaxOffsets[period.value]);
});

const canGoOlder = computed(() => offset.value < analyticsMaxOffsets[period.value]);
const canGoNewer = computed(() => offset.value > 0);
</script>

<template>
  <div class="period-picker">
    <div class="period-tabs" role="group" aria-label="Group analytics by">
      <button
        v-for="option in periodOptions"
        :key="option.id"
        type="button"
        :class="{ active: period === option.id }"
        :aria-pressed="period === option.id"
        @click="select(option.id, 0)"
      >
        {{ option.label }}
      </button>
    </div>

    <div class="period-steps" role="group" :aria-label="`Choose a ${period}`">
      <button
        class="step-arrow"
        type="button"
        :disabled="!canGoOlder"
        :aria-label="`Earlier ${period}`"
        @click="select(period, offset + 1)"
      >
        ‹
      </button>
      <button
        v-for="value in quickOffsets"
        :key="`${period}-${value}`"
        class="step-chip"
        type="button"
        :class="{ active: offset === value }"
        :aria-pressed="offset === value"
        @click="select(period, value)"
      >
        {{ quickLabel(period, value) }}
      </button>
      <button
        class="step-arrow"
        type="button"
        :disabled="!canGoNewer"
        :aria-label="`Later ${period}`"
        @click="select(period, offset - 1)"
      >
        ›
      </button>
    </div>
  </div>
</template>

<style scoped>
.period-picker { --pick-rgb: var(--mgmt-accent-rgb, 221, 168, 18); display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 10px; }
.period-tabs,
.period-steps { display: inline-flex; align-items: center; gap: 3px; padding: 3px; border: 1px solid rgba(255, 255, 255, 0.09); border-radius: 13px; background: rgba(5, 8, 15, 0.78); }
.period-tabs button,
.step-chip,
.step-arrow { min-height: 38px; padding: 0 14px; border: 0; border-radius: 10px; background: transparent; color: var(--nex4-text-muted); font-size: 12px; font-weight: 750; white-space: nowrap; cursor: pointer; transition: background 180ms ease, color 180ms ease, box-shadow 180ms ease; }
.period-tabs button { min-width: 64px; }
.period-tabs button:hover:not(.active),
.step-chip:hover:not(.active),
.step-arrow:hover:not(:disabled) { color: var(--nex4-text); background: rgba(255, 255, 255, 0.05); }
.period-tabs button.active,
.step-chip.active { color: var(--nex4-text); background: rgba(var(--pick-rgb), 0.16); box-shadow: inset 0 0 0 1px rgba(var(--pick-rgb), 0.3); }
.step-arrow { min-width: 34px; padding: 0 8px; font-size: 18px; line-height: 1; }
.step-arrow:disabled { opacity: 0.3; cursor: default; }

@media (max-width: 650px) {
  .period-picker,
  .period-tabs,
  .period-steps { width: 100%; }
  .period-tabs button,
  .step-chip { flex: 1; min-width: 0; padding: 0 8px; }
}
</style>
