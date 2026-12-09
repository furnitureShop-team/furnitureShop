import {
  Document,
  Line,
  Page,
  Rect,
  StyleSheet,
  Svg,
  Text,
  View,
} from '@react-pdf/renderer';
import type { ReportModel } from './reportModel';

const colors = {
  ink: '#1a1a1a',
  muted: '#6b7280',
  subtle: '#9ca3af',
  border: '#e5e7eb',
  soft: '#f9fafb',
  brand: '#c78912',
  up: '#15803d',
  down: '#b91c1c',
  info: '#1d4ed8',
};

const styles = StyleSheet.create({
  page: {
    paddingTop: 36,
    paddingBottom: 48,
    paddingHorizontal: 36,
    fontFamily: 'Inter',
    fontSize: 9.5,
    color: colors.ink,
    lineHeight: 1.35,
  },
  header: {
    borderBottomWidth: 2,
    borderBottomColor: colors.brand,
    paddingBottom: 12,
    marginBottom: 18,
  },
  store: {
    fontSize: 8,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    color: colors.brand,
    fontWeight: 600,
  },
  title: { fontSize: 20, fontWeight: 600, lineHeight: 1.25, marginTop: 4 },
  meta: { color: colors.muted, marginTop: 3 },
  section: { marginBottom: 18 },
  sectionTitle: { fontSize: 12, fontWeight: 600, marginBottom: 8 },
  sectionSubtitle: { color: colors.muted, marginTop: -4, marginBottom: 8 },
  table: { borderWidth: 1, borderColor: colors.border, borderRadius: 4 },
  row: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  headRow: { flexDirection: 'row', backgroundColor: colors.soft },
  headCell: {
    paddingVertical: 5,
    paddingHorizontal: 6,
    fontWeight: 600,
    color: colors.muted,
    fontSize: 8.5,
  },
  cell: { paddingVertical: 5, paddingHorizontal: 6 },
  right: { textAlign: 'right' },
  note: { color: colors.muted, fontStyle: 'normal' },
  columns: { flexDirection: 'row', gap: 16 },
  column: { flex: 1 },
  dot: { width: 7, height: 7, borderRadius: 4, marginRight: 6 },
  footer: {
    position: 'absolute',
    bottom: 20,
    left: 36,
    right: 36,
    flexDirection: 'row',
    justifyContent: 'space-between',
    color: colors.subtle,
    fontSize: 8,
  },
});

const trendColor = {
  up: colors.up,
  down: colors.down,
  flat: colors.muted,
  new: colors.info,
} as const;

function Table({
  headers,
  rows,
  widths,
  alignRight = [],
}: {
  headers: string[];
  rows: string[][];
  widths: number[];
  alignRight?: number[];
}) {
  return (
    <View style={styles.table}>
      <View style={styles.headRow} fixed>
        {headers.map((header, index) => (
          <Text
            key={header + index}
            style={[
              styles.headCell,
              { width: `${widths[index]}%` },
              alignRight.includes(index) ? styles.right : {},
            ]}
          >
            {header}
          </Text>
        ))}
      </View>
      {rows.map((row, rowIndex) => (
        <View key={rowIndex} style={styles.row} wrap={false}>
          {row.map((value, index) => (
            <Text
              key={index}
              style={[
                styles.cell,
                { width: `${widths[index]}%` },
                alignRight.includes(index) ? styles.right : {},
              ]}
            >
              {value}
            </Text>
          ))}
        </View>
      ))}
    </View>
  );
}

const CHART_WIDTH = 523;
const CHART_HEIGHT = 130;
const LABEL_WIDTH = 64;

function RevenueChart({ chart }: { chart: ReportModel['revenueChart'] }) {
  const max = Math.max(...chart.bars.map((bar) => bar.value), 0);
  const count = Math.max(chart.bars.length, 1);
  const slot = CHART_WIDTH / count;
  const barWidth = Math.max(Math.min(slot * 0.7, 28), 1);
  // Enough room for a label of LABEL_WIDTH between neighbouring labels.
  const labelEvery = Math.max(1, Math.ceil(LABEL_WIDTH / slot));

  return (
    <View wrap={false}>
      <Text style={[styles.note, { marginBottom: 4 }]}>{chart.maxLabel}</Text>
      <Svg width={CHART_WIDTH} height={CHART_HEIGHT}>
        {[0.25, 0.5, 0.75].map((share) => (
          <Line
            key={share}
            x1={0}
            x2={CHART_WIDTH}
            y1={CHART_HEIGHT * share}
            y2={CHART_HEIGHT * share}
            stroke={colors.border}
            strokeWidth={0.5}
          />
        ))}
        {chart.bars.map((bar, index) => {
          const height = max > 0 ? (bar.value / max) * (CHART_HEIGHT - 2) : 0;
          return (
            <Rect
              key={index}
              x={index * slot + (slot - barWidth) / 2}
              y={CHART_HEIGHT - height}
              width={barWidth}
              height={height}
              fill={chart.color}
            />
          );
        })}
        <Line
          x1={0}
          x2={CHART_WIDTH}
          y1={CHART_HEIGHT}
          y2={CHART_HEIGHT}
          stroke={colors.subtle}
          strokeWidth={0.75}
        />
      </Svg>
      <View style={{ position: 'relative', height: 12, marginTop: 4 }}>
        {chart.bars.map((bar, index) => {
          if (index % labelEvery !== 0) return null;
          const center = index * slot + slot / 2;
          const left = Math.min(
            Math.max(center - LABEL_WIDTH / 2, 0),
            CHART_WIDTH - LABEL_WIDTH,
          );
          return (
            <Text
              key={index}
              style={{
                position: 'absolute',
                left,
                width: LABEL_WIDTH,
                fontSize: 7,
                color: colors.muted,
                textAlign: 'center',
              }}
            >
              {bar.label}
            </Text>
          );
        })}
      </View>
    </View>
  );
}

export function AnalyticsReportDocument({ model }: { model: ReportModel }) {
  return (
    <Document
      title={`${model.title} — ${model.periodText}`}
      author={model.storeName}
    >
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <Text style={styles.store}>{model.storeName}</Text>
          <Text style={styles.title}>{model.title}</Text>
          <Text style={styles.meta}>{model.periodText}</Text>
          <Text style={styles.meta}>{model.comparisonText}</Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{model.kpis.title}</Text>
          <View style={styles.table}>
            <View style={styles.headRow}>
              {model.kpis.headers.map((header, index) => (
                <Text
                  key={header}
                  style={[
                    styles.headCell,
                    { width: index === 0 ? '34%' : '22%' },
                    index > 0 ? styles.right : {},
                  ]}
                >
                  {header}
                </Text>
              ))}
            </View>
            {model.kpis.rows.map((row) => (
              <View key={row.label} style={styles.row} wrap={false}>
                <Text style={[styles.cell, { width: '34%' }]}>{row.label}</Text>
                <Text
                  style={[
                    styles.cell,
                    styles.right,
                    { width: '22%', fontWeight: 600 },
                  ]}
                >
                  {row.current}
                </Text>
                <Text style={[styles.cell, styles.right, { width: '22%' }]}>
                  {row.previous}
                </Text>
                <Text
                  style={[
                    styles.cell,
                    styles.right,
                    {
                      width: '22%',
                      color: trendColor[row.trend],
                      fontWeight: 600,
                    },
                  ]}
                >
                  {row.change}
                </Text>
              </View>
            ))}
          </View>
        </View>

        <View style={styles.section} wrap={false}>
          <Text style={styles.sectionTitle}>{model.revenueChart.title}</Text>
          <RevenueChart chart={model.revenueChart} />
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{model.topProducts.title}</Text>
          {model.topProducts.unavailable || model.topProducts.empty ? (
            <Text style={styles.note}>
              {model.topProducts.unavailable ?? model.topProducts.empty}
            </Text>
          ) : (
            <Table
              headers={model.topProducts.headers}
              rows={model.topProducts.rows}
              widths={[7, 53, 15, 25]}
              alignRight={[0, 2, 3]}
            />
          )}
        </View>

        <View style={[styles.section, styles.columns]} wrap={false}>
          <View style={styles.column}>
            <Text style={styles.sectionTitle}>{model.statuses.title}</Text>
            <View style={styles.table}>
              <View style={styles.headRow}>
                <Text style={[styles.headCell, { width: '52%' }]}>
                  {model.statuses.headers[0]}
                </Text>
                <Text style={[styles.headCell, styles.right, { width: '24%' }]}>
                  {model.statuses.headers[1]}
                </Text>
                <Text style={[styles.headCell, styles.right, { width: '24%' }]}>
                  {model.statuses.headers[2]}
                </Text>
              </View>
              {model.statuses.rows.map((row) => (
                <View key={row.label} style={styles.row}>
                  <View
                    style={[
                      styles.cell,
                      {
                        width: '52%',
                        flexDirection: 'row',
                        alignItems: 'center',
                      },
                    ]}
                  >
                    <View
                      style={[styles.dot, { backgroundColor: row.color }]}
                    />
                    <Text>{row.label}</Text>
                  </View>
                  <Text style={[styles.cell, styles.right, { width: '24%' }]}>
                    {row.count}
                  </Text>
                  <Text style={[styles.cell, styles.right, { width: '24%' }]}>
                    {row.share}
                  </Text>
                </View>
              ))}
            </View>
          </View>

          <View style={styles.column}>
            <Text style={styles.sectionTitle}>{model.lowStock.title}</Text>
            {model.lowStock.subtitle ? (
              <Text style={styles.sectionSubtitle}>
                {model.lowStock.subtitle}
              </Text>
            ) : null}
            {model.lowStock.unavailable || model.lowStock.empty ? (
              <Text style={styles.note}>
                {model.lowStock.unavailable ?? model.lowStock.empty}
              </Text>
            ) : (
              <Table
                headers={model.lowStock.headers}
                rows={model.lowStock.rows}
                widths={[76, 24]}
                alignRight={[1]}
              />
            )}
            {model.lowStock.more ? (
              <Text style={[styles.note, { marginTop: 4 }]}>
                {model.lowStock.more}
              </Text>
            ) : null}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle} minPresenceAhead={60}>
            {model.series.title}
          </Text>
          <Table
            headers={model.series.headers}
            rows={model.series.rows}
            widths={[28, 15, 17, 16, 24]}
            alignRight={[1, 2, 3, 4]}
          />
        </View>

        <View style={styles.footer} fixed>
          <Text>{model.generatedText}</Text>
          <Text
            render={({ pageNumber, totalPages }) =>
              model.pageLabel
                .replace('{page}', String(pageNumber))
                .replace('{total}', String(totalPages))
            }
          />
        </View>
      </Page>
    </Document>
  );
}
