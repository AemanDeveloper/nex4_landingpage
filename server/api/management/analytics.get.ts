type SystemId = "landing" | "lms-owner" | "crm" | "nutritrack" | "lensa";

type BucketRow = {
  system_id: SystemId;
  bucket: string;
  future: boolean;
  page_views: number;
  unique_visitors: number;
  sessions: number;
};

type LastEventRow = {
  system_id: SystemId;
  last_event_at: string | null;
};

type AnalyticsTotalRow = {
  system_id: SystemId;
  page_views: number;
  unique_visitors: number;
  sessions: number;
};

type VisitorBreakdownRow = {
  system_id: SystemId;
  new_visitors: number;
  returning_visitors: number;
};

type InteractionRow = {
  event_type: "section_view" | "button_click";
  target_id: string;
  views: number;
  unique_visitors: number;
};

type DimensionRow = {
  dimension: string;
  page_views: number;
  unique_visitors: number;
};

const systemIds = ["landing", "lms-owner", "crm", "nutritrack", "lensa"] as const;
const systemNames: Record<SystemId, string> = {
  landing: "NEX4 Landing",
  "lms-owner": "NEX4 LMS",
  crm: "NEX4 CRM",
  nutritrack: "NEX4 NutriTrack",
  lensa: "Sebingkai Photobooth",
};

export default defineEventHandler(async (event) => {
  setResponseHeader(event, "Cache-Control", "no-store");

  const range = resolveAnalyticsRange(event);

  const [
    bucketRows,
    totalRows,
    previousTotalRows,
    lastEventRows,
    interactionRows,
    deviceRows,
    sourceRows,
    lmsPageRows,
    visitorBreakdownRows,
  ] = await runManagementQuery(event, (sql) => {
    // Period bounds as instants: local midnight in Malaysia at the start and (exclusive) end.
    const startsAt = sql`(${range.start}::date::timestamp at time zone 'Asia/Kuala_Lumpur')`;
    const endsAt = sql`(${range.end}::date::timestamp at time zone 'Asia/Kuala_Lumpur')`;
    const previousStartsAt = sql`(${range.previousStart}::date::timestamp at time zone 'Asia/Kuala_Lumpur')`;
    const inRange = sql`occurred_at >= ${startsAt} and occurred_at < ${endsAt}`;

    const totals = (from: typeof startsAt, to: typeof endsAt) => sql<AnalyticsTotalRow[]>`
      select
        source.system_id,
        count(traffic.id)::int as page_views,
        count(distinct traffic.visitor_hash)::int as unique_visitors,
        count(distinct traffic.session_hash)::int as sessions
      from management.analytics_sources source
      left join management.traffic_events traffic
        on traffic.system_id = source.system_id
        and traffic.event_type = 'page_view'
        and (source.system_id <> 'lms-owner' or traffic.source = 'lms-user')
        and traffic.occurred_at >= ${from}
        and traffic.occurred_at < ${to}
      where source.is_active = true
      group by source.system_id
    `;

    return Promise.all([
      sql<BucketRow[]>`
        with buckets as (
          select generate_series(
            ${range.start}::date::timestamp,
            ${range.end}::date::timestamp - ${range.step}::interval,
            ${range.step}::interval
          ) as bucket_local
        )
        select
          source.system_id,
          to_char(buckets.bucket_local, 'YYYY-MM-DD"T"HH24:MI') as bucket,
          buckets.bucket_local > (now() at time zone 'Asia/Kuala_Lumpur') as future,
          count(traffic.id)::int as page_views,
          count(distinct traffic.visitor_hash)::int as unique_visitors,
          count(distinct traffic.session_hash)::int as sessions
        from management.analytics_sources source
        cross join buckets
        left join management.traffic_events traffic
          on traffic.system_id = source.system_id
          and traffic.event_type = 'page_view'
          and (source.system_id <> 'lms-owner' or traffic.source = 'lms-user')
          and traffic.occurred_at >= (buckets.bucket_local at time zone 'Asia/Kuala_Lumpur')
          and traffic.occurred_at < ((buckets.bucket_local + ${range.step}::interval) at time zone 'Asia/Kuala_Lumpur')
        where source.is_active = true
        group by source.system_id, buckets.bucket_local
        order by source.system_id, buckets.bucket_local
      `,
      totals(startsAt, endsAt),
      totals(previousStartsAt, startsAt),
      sql<LastEventRow[]>`
        select system_id, max(occurred_at)::text as last_event_at
        from management.traffic_events
        where system_id <> 'lms-owner' or source = 'lms-user'
        group by system_id
      `,
      sql<InteractionRow[]>`
        select
          event_type,
          target_id,
          count(*)::int as views,
          count(distinct visitor_hash)::int as unique_visitors
        from management.traffic_events
        where system_id = 'landing'
          and event_type in ('section_view', 'button_click')
          and ${inRange}
        group by event_type, target_id
        order by views desc, target_id
      `,
      sql<DimensionRow[]>`
        select
          device_type as dimension,
          count(*)::int as page_views,
          count(distinct visitor_hash)::int as unique_visitors
        from management.traffic_events
        where system_id = 'landing'
          and event_type = 'page_view'
          and ${inRange}
        group by device_type
        order by page_views desc, device_type
      `,
      sql<DimensionRow[]>`
        select
          source as dimension,
          count(*)::int as page_views,
          count(distinct visitor_hash)::int as unique_visitors
        from management.traffic_events
        where system_id = 'landing'
          and event_type = 'page_view'
          and ${inRange}
        group by source
        order by page_views desc, source
        limit 12
      `,
      sql<DimensionRow[]>`
        select
          path as dimension,
          count(*)::int as page_views,
          count(distinct visitor_hash)::int as unique_visitors
        from management.traffic_events
        where system_id = 'lms-owner'
          and event_type = 'page_view'
          and source = 'lms-user'
          and ${inRange}
        group by path
        order by page_views desc, path
        limit 12
      `,
      sql<VisitorBreakdownRow[]>`
        with range_visitors as (
          select distinct traffic.system_id, traffic.visitor_hash
          from management.traffic_events traffic
          where traffic.event_type = 'page_view'
            and (traffic.system_id <> 'lms-owner' or traffic.source = 'lms-user')
            and traffic.occurred_at >= ${startsAt}
            and traffic.occurred_at < ${endsAt}
        )
        select
          range_visitors.system_id,
          count(*) filter (where profile.first_seen_at >= ${startsAt})::int as new_visitors,
          count(*) filter (where profile.first_seen_at < ${startsAt})::int as returning_visitors
        from range_visitors
        join management.analytics_visitors profile using (system_id, visitor_hash)
        group by range_visitors.system_id
      `,
    ]);
  });

  const toTotals = (row?: AnalyticsTotalRow) => ({
    pageViews: Number(row?.page_views ?? 0),
    uniqueVisitors: Number(row?.unique_visitors ?? 0),
    sessions: Number(row?.sessions ?? 0),
  });
  const totalsBySystem = new Map(totalRows.map((row) => [row.system_id, row]));
  const previousBySystem = new Map(previousTotalRows.map((row) => [row.system_id, row]));
  const lastEventBySystem = new Map(lastEventRows.map((row) => [row.system_id, row.last_event_at]));

  const grouped = new Map<SystemId, BucketRow[]>();
  for (const row of bucketRows) {
    const existing = grouped.get(row.system_id) ?? [];
    existing.push(row);
    grouped.set(row.system_id, existing);
  }

  const visitorBreakdownBySystem = new Map(
    visitorBreakdownRows.map((row) => [row.system_id, {
      newVisitors: Number(row.new_visitors),
      returningVisitors: Number(row.returning_visitors),
    }]),
  );

  const interactions = (eventType: InteractionRow["event_type"]) => interactionRows
    .filter((row) => row.event_type === eventType)
    .slice(0, 12)
    .map((row) => ({
      id: row.target_id,
      views: Number(row.views),
      uniqueVisitors: Number(row.unique_visitors),
    }));

  return {
    range,
    generatedAt: new Date().toISOString(),
    systems: systemIds.map((systemId) => {
      const visitorBreakdown = visitorBreakdownBySystem.get(systemId) ?? {
        newVisitors: 0,
        returningVisitors: 0,
      };
      const visitorTotal = visitorBreakdown.newVisitors + visitorBreakdown.returningVisitors;
      const totals = toTotals(totalsBySystem.get(systemId));
      const previous = toTotals(previousBySystem.get(systemId));
      const lastEventAt = lastEventBySystem.get(systemId) ?? null;

      return {
        id: systemId,
        name: systemNames[systemId],
        // Connected means the project has ever sent traffic, not just in the selected period.
        connected: lastEventAt !== null,
        lastEventAt,
        totals,
        previousTotals: previous,
        change: {
          pageViews: percentChange(totals.pageViews, previous.pageViews),
          uniqueVisitors: percentChange(totals.uniqueVisitors, previous.uniqueVisitors),
          sessions: percentChange(totals.sessions, previous.sessions),
        },
        visitorBreakdown: {
          ...visitorBreakdown,
          returningRate: visitorTotal > 0
            ? Math.round((visitorBreakdown.returningVisitors / visitorTotal) * 1000) / 10
            : 0,
        },
        buckets: (grouped.get(systemId) ?? []).map((row) => ({
          start: row.bucket,
          future: Boolean(row.future),
          pageViews: Number(row.page_views),
          uniqueVisitors: Number(row.unique_visitors),
          sessions: Number(row.sessions),
        })),
      };
    }),
    landing: {
      sections: interactions("section_view"),
      buttons: interactions("button_click"),
      devices: deviceRows.map((row) => ({
        id: row.dimension,
        pageViews: Number(row.page_views),
        uniqueVisitors: Number(row.unique_visitors),
      })),
      sources: sourceRows.map((row) => ({
        id: row.dimension,
        pageViews: Number(row.page_views),
        uniqueVisitors: Number(row.unique_visitors),
      })),
    },
    lms: {
      pages: lmsPageRows.map((row) => ({
        id: row.dimension,
        pageViews: Number(row.page_views),
        uniqueVisitors: Number(row.unique_visitors),
      })),
    },
  };
});
