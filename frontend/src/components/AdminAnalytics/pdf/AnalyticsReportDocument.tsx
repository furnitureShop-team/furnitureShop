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
import type { ReportModel, ReportSection, Trend } from './reportModel';

const colors = {
  ink: '#1a1a1a',
  muted: '#6b7280',
  subtle: '#9ca3af',
  border: '#e5e7eb',
  soft: '#f9fafb',
  brand: '#c78912',
  good: '#15803d',
  bad: '#b91c1c',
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
  sectionTitle: { fontSize: 12, fontWeight: 600, marginBottom: 6 },
  subtitle: { color: colors.muted, marginBottom: 6 },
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
  note: { color: colors.muted },
  dot: { width: 7, height: 7, borderRadius: 4, marginRight: 6 },
  legend: { flexDirection: 'row', gap: 12, marginTop: 6 },
  legendItem: { flexDirection: 'row', alignItems: 'center' },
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

function trendColor(trend: Trend, good: boolean) {
  if (trend === 'new') return colors.info;
  if (trend === 'flat') return colors.muted;
  return good ? colors.good : colors.bad;
}

function KpiTable({
  section,
}: {
  section: Extract<ReportSection, { kind: 'kpis' }>;
}) {
  return (
    <View style={styles.table}>
      <View style={styles.headRow}>
        {section.headers.map((header, index) => (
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
      {section.rows.map((row) => (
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
                fontWeight: 600,
                color: trendColor(row.trend, row.good),
              },
            ]}
          >
            {row.change}
          </Text>
        </View>
      ))}
    </View>
  );
}

function DataTable({
  section,
}: {
  section: Extract<ReportSection, { kind: 'table' }>;
}) {
  if (section.rows.length === 0) {
    return <Text style={styles.note}>{section.empty ?? ''}</Text>;
  }

  return (
    <View style={styles.table}>
      <View style={styles.headRow} fixed>
        {section.headers.map((header, index) => (
          <Text
            key={header + index}
            style={[
              styles.headCell,
              { width: `${section.widths[index]}%` },
              section.alignRight.includes(index) ? styles.right : {},
            ]}
          >
            {header}
          </Text>
        ))}
      </View>
      {section.rows.map((row, rowIndex) => (
        <View key={rowIndex} style={styles.row} wrap={false}>
          {row.cells.map((value, index) => {
            const width = { width: `${section.widths[index]}%` };
            const align = section.alignRight.includes(index)
              ? styles.right
              : {};
            if (index === 0 && row.color) {
              return (
                <View
                  key={index}
                  style={[
                    styles.cell,
                    width,
                    { flexDirection: 'row', alignItems: 'center' },
                  ]}
                >
                  <View style={[styles.dot, { backgroundColor: row.color }]} />
                  <Text style={{ flex: 1 }}>{value}</Text>
                </View>
              );
            }
            return (
              <Text key={index} style={[styles.cell, width, align]}>
                {value}
              </Text>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const CHART_WIDTH = 523;
const CHART_HEIGHT = 130;
const LABEL_WIDTH = 64;

function BarChart({
  section,
}: {
  section: Extract<ReportSection, { kind: 'chart' }>;
}) {
  const seriesCount = Math.max(section.legend.length, 1);
  const max = Math.max(0, ...section.groups.flatMap((group) => group.values));
  const count = Math.max(section.groups.length, 1);
  const slot = CHART_WIDTH / count;
  const groupWidth = Math.max(Math.min(slot * 0.72, 18 * seriesCount + 8), 1);
  const barWidth = groupWidth / seriesCount;
  // Enough room for a label of LABEL_WIDTH between neighbouring labels.
  const labelEvery = Math.max(1, Math.ceil(LABEL_WIDTH / slot));

  return (
    <View wrap={false}>
      <Text style={[styles.note, { marginBottom: 4 }]}>{section.maxLabel}</Text>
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
        {section.groups.flatMap((group, index) =>
          group.values.map((value, seriesIndex) => {
            const height = max > 0 ? (value / max) * (CHART_HEIGHT - 2) : 0;
            return (
              <Rect
                key={`${index}-${seriesIndex}`}
                x={
                  index * slot +
                  (slot - groupWidth) / 2 +
                  seriesIndex * barWidth
                }
                y={CHART_HEIGHT - height}
                width={Math.max(barWidth - (seriesCount > 1 ? 1 : 0), 0.5)}
                height={height}
                fill={section.legend[seriesIndex]?.color ?? colors.brand}
              />
            );
          }),
        )}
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
        {section.groups.map((group, index) => {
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
              {group.label}
            </Text>
          );
        })}
      </View>
      {section.legend.length > 1 ? (
        <View style={styles.legend}>
          {section.legend.map((item) => (
            <View key={item.label} style={styles.legendItem}>
              <View style={[styles.dot, { backgroundColor: item.color }]} />
              <Text style={styles.note}>{item.label}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function Section({ section }: { section: ReportSection }) {
  const keepTogether = section.kind !== 'table' || section.rows.length <= 12;

  return (
    <View style={styles.section} wrap={!keepTogether}>
      <Text style={styles.sectionTitle} minPresenceAhead={60}>
        {section.title}
      </Text>
      {section.kind === 'table' && section.subtitle ? (
        <Text style={styles.subtitle}>{section.subtitle}</Text>
      ) : null}
      {section.kind === 'kpis' ? <KpiTable section={section} /> : null}
      {section.kind === 'chart' ? <BarChart section={section} /> : null}
      {section.kind === 'table' ? <DataTable section={section} /> : null}
      {section.kind === 'table' && section.note && section.rows.length > 0 ? (
        <Text style={[styles.note, { marginTop: 4 }]}>{section.note}</Text>
      ) : null}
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

        {model.sections.map((section, index) => (
          <Section key={`${section.kind}-${index}`} section={section} />
        ))}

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
