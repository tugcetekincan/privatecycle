import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
} from 'react-native';
import { Lightbulb, LineChart, Flame, Zap, MessageCircle, Moon, Leaf, Utensils, Heart, Activity, Calendar } from 'lucide-react-native';
import { useFocusEffect } from 'expo-router';
import { emptyBleedingSummary, toPeriodRunContext } from '@/services/BleedingModel';
import { DataService } from '@/services/DataService';
import type { DailyData } from '@/services/DataService';
import { CyclePhase, expectedPeriodLabel, PHASE_LABELS } from '@/services/CycleModel';
import {
  CYCLE_PHASE_TIPS,
  getCurrentPhaseStatus,
  PHASE_ORDER,
  phaseDayRanges,
  TODAY_FOCUS,
  UNCERTAIN_PHASE_FOCUS,
} from '@/services/CyclePhaseTips';
import { buildNarrative, NarrativePattern } from '@/services/CycleNarrative';
import { buildTodayTips, hasTodayLog, summarizeTodayLog } from '@/services/TodayTips';
import { patternReadiness } from '@/services/JournalReadiness';
import { formatDateKey } from '@/services/dateKey';
import { useTheme } from '@/hooks/useTheme';
import { useOpenCalendar } from '@/hooks/useOpenCalendar';
import ScreenHeader from '@/components/ui/ScreenHeader';
import SectionHeader from '@/components/ui/SectionHeader';
import { Card, GradientCard } from '@/components/ui/Card';
import Pill from '@/components/ui/Pill';
import PrimaryButton from '@/components/ui/PrimaryButton';
import ScreenFade from '@/components/ui/ScreenFade';
import { radii, spacing, typography } from '@/design/tokens';

// Intentional accent for ovulation; keeps it distinct from period pink.
const OVULATION_COLOR = '#009688';

const PHASE_BADGE_LABELS: Record<CyclePhase, string> = {
  menstrual: 'MENSTRUAL',
  follicular: 'FOLLICULAR',
  ovulation: 'OVULATION',
  luteal: 'LUTEAL',
};

type InsightStats = Awaited<ReturnType<typeof DataService.getInsights>>;

const sentenceCase = (value: string): string =>
  value.length === 0 ? value : value.charAt(0).toUpperCase() + value.slice(1).toLowerCase();

function FocusGlyph({ phase, color }: { phase: CyclePhase | null; color: string }) {
  const props = { size: 16, color, strokeWidth: 1.7 };
  if (phase === 'menstrual') return <Flame {...props} />;
  if (phase === 'follicular') return <Zap {...props} />;
  if (phase === 'ovulation') return <MessageCircle {...props} />;
  if (phase === 'luteal') return <Moon {...props} />;
  return <Leaf {...props} />;
}

function TipGlyph({ label, color }: { label: string; color: string }) {
  const props = { size: 15, color, strokeWidth: 1.7 };
  const key = label.toLowerCase();
  if (key.includes('cramp')) return <Activity {...props} />;
  if (key.includes('mood')) return <Heart {...props} />;
  if (key.includes('sleep') || key.includes('tired')) return <Moon {...props} />;
  return <Leaf {...props} />;
}

function PatternGlyph({ id, color }: { id: string; color: string }) {
  const props = { size: 16, color, strokeWidth: 1.7 };
  if (id.startsWith('mood')) return <Heart {...props} />;
  if (id.startsWith('cycle')) return <Calendar {...props} />;
  return <Activity {...props} />;
}

function PhaseTipGlyph({ category, color }: { category: string; color: string }) {
  const props = { size: 15, color, strokeWidth: 1.7 };
  if (category === 'nutrition') return <Utensils {...props} />;
  if (category === 'movement') return <Activity {...props} />;
  if (category === 'wellness') return <Flame {...props} />;
  return <Moon {...props} />;
}

const EMPTY_STATS: InsightStats = {
  periodLength: emptyBleedingSummary(),
  nextPeriodIn: 0,
  totalPeriods: 0,
  moodSeries: [],
  moodPhases: [],
  recentMoods: [],
  periodStarts: [],
  ovulationDays: [],
  symptomPatterns: [],
  trackedDays: 0,
};

export default function InsightsTab() {
  const { theme } = useTheme();
  const openCalendar = useOpenCalendar();
  const [stats, setStats] = useState<InsightStats>(EMPTY_STATS);
  const [todayLog, setTodayLog] = useState<DailyData | null>(null);
  const [selectedPhase, setSelectedPhase] = useState<CyclePhase | null>(null);
  const [loaded, setLoaded] = useState(false);

  const loadInsights = useCallback(async () => {
    const [data, today] = await Promise.all([
      DataService.getInsights(),
      DataService.getTodayData(formatDateKey(new Date())),
    ]);
    setStats(data);
    setTodayLog(today);
    setSelectedPhase(null);
    setLoaded(true);
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadInsights();
    }, [loadInsights])
  );

  const styles = createStyles(theme);
  const todayKey = formatDateKey(new Date());
  const currentStatus = getCurrentPhaseStatus(
    todayKey,
    stats.periodStarts,
    stats.ovulationDays,
    toPeriodRunContext(stats.periodLength)
  );
  const narrative = buildNarrative({
    symptomPatterns: stats.symptomPatterns,
    moodPhases: stats.moodPhases,
    periodStarts: stats.periodStarts,
  });
  const todayTips = buildTodayTips(todayLog);
  const todayHasLog = hasTodayLog(todayLog);
  const todaySummary = summarizeTodayLog(todayLog);
  const readiness = patternReadiness({
    periodStarts: stats.periodStarts,
    symptomPatterns: stats.symptomPatterns,
    moodPhases: stats.moodPhases,
    trackedDays: stats.trackedDays,
  });
  const todayLabel = new Date().toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  const phaseNote =
    stats.periodStarts.length === 0
      ? 'Cycle phase unavailable — no period start logged.'
      : 'Cycle phase unavailable right now.';

  const activePhase: CyclePhase | null =
    selectedPhase ?? currentStatus?.phase ?? null;
  const phaseInfo = activePhase ? CYCLE_PHASE_TIPS[activePhase] : null;
  const phaseRanges = currentStatus?.phase
    ? phaseDayRanges(currentStatus.window)
    : null;
  const activeDayRange = activePhase
    ? phaseRanges?.[activePhase] ?? 'Days vary'
    : 'Days vary';
  const currentPhaseInfo = currentStatus?.phase ? CYCLE_PHASE_TIPS[currentStatus.phase] : null;
  const todayFocus = currentStatus?.phase ? TODAY_FOCUS[currentStatus.phase] : UNCERTAIN_PHASE_FOCUS;
  const showPhaseSummary =
    Boolean(activePhase) && (!currentStatus || activePhase !== currentStatus.phase);

  const phaseColors: { [phase in CyclePhase]: string } = {
    menstrual: theme.colors.primary,
    follicular: theme.colors.success,
    ovulation: theme.colors.teal,
    luteal: theme.colors.warning,
  };

  const renderPatternVisual = (pattern: NarrativePattern) => {
    if (pattern.visual.type === 'phase') {
      return (
        <View>
          <View style={styles.miniPhaseBar}>
            {pattern.visual.shares
              .filter((entry) => entry.share > 0)
              .map((entry) => (
                <View
                  key={entry.phase}
                  style={{
                    flexGrow: entry.share,
                    flexBasis: 0,
                    backgroundColor: phaseColors[entry.phase],
                  }}
                />
              ))}
            {pattern.visual.unphasedShare > 0.01 && (
              <View
                style={{
                  flexGrow: pattern.visual.unphasedShare,
                  flexBasis: 0,
                  backgroundColor: theme.colors.border,
                }}
              />
            )}
          </View>
          <View style={styles.miniPhaseLegend}>
            {PHASE_ORDER.map((phase) => (
              <Text key={phase} style={styles.miniPhaseLegendText}>
                {PHASE_LABELS[phase]}
              </Text>
            ))}
          </View>
        </View>
      );
    }

    if (pattern.visual.type === 'mood') {
      return (
        <View style={styles.compareBars}>
          {pattern.visual.rows.map((row) => (
            <View key={row.phase} style={styles.compareRow}>
              <Text style={styles.compareLabel}>{row.label}</Text>
              <View style={styles.compareTrack}>
                <View
                  style={[
                    styles.compareFill,
                    {
                      width: `${(row.value / 5) * 100}%`,
                      backgroundColor: phaseColors[row.phase],
                    },
                  ]}
                />
              </View>
              <Text style={styles.compareValue}>{row.value.toFixed(1)}</Text>
            </View>
          ))}
        </View>
      );
    }

    const range = pattern.visual;
    const span = range.max - range.min;
    const averagePosition = span === 0 ? 50 : ((range.average - range.min) / span) * 100;

    return (
      <View style={styles.rangeStrip}>
        <View style={styles.rangeTrack}>
          <View style={styles.rangeFill} />
          <View
            style={[
              styles.rangeDot,
              { left: `${Math.min(100, Math.max(0, averagePosition))}%` },
            ]}
          />
        </View>
        <View style={styles.rangeLabels}>
          <Text style={styles.rangeLabel}>{range.min}d</Text>
          <Text style={styles.rangeLabel}>{range.max}d</Text>
        </View>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <ScreenFade>
        <ScrollView testID="insights-scroll" style={styles.scrollView}>
          <ScreenHeader
            title="Insights"
            subtitle="What your log is telling you"
            icon={<Lightbulb size={21} color={theme.colors.primary} />}
          />

          {/* Today */}
          <SectionHeader
            title="TODAY"
            meta={todayLabel}
            dotColor={theme.colors.primary}
            style={styles.todaySection}
          />

          {!loaded ? null : currentStatus ? (
            <GradientCard testID="insights-today-card" style={styles.todayCard}>
            <View style={styles.todayTop}>
              <Text style={styles.todayKicker}>TODAY</Text>
              <View testID="insights-current-phase-badge" style={styles.todayPill}>
                <Text style={styles.todayPillText}>
                  {currentStatus.phase
                    ? `ESTIMATED ${PHASE_BADGE_LABELS[currentStatus.phase]} · DAY ${currentStatus.cycleDay}`
                    : `PHASE UNCERTAIN · DAY ${currentStatus.cycleDay}`}
                </Text>
              </View>
            </View>
            <Text style={styles.todayTitle}>
              {currentPhaseInfo ? sentenceCase(currentPhaseInfo.tagline) : expectedPeriodLabel(currentStatus.daysUntilExpected)}
            </Text>
            <Text style={styles.todaySummary}>
              {currentPhaseInfo ? currentPhaseInfo.summary : 'An estimate is not a recorded period. Your cycle continues from your last logged start. Log a new period in Calendar when it begins.'}
            </Text>

            <View testID="insights-today-focus" style={styles.focusRow}>
              <View style={styles.focusIcon}>
                <FocusGlyph phase={currentStatus.phase} color={theme.colors.primary} />
              </View>
              <View style={styles.focusCopy}>
                <Text style={styles.focusLabel}>TODAY'S FOCUS</Text>
                <Text style={styles.focusTitle}>{todayFocus.title}</Text>
                <Text style={styles.focusDesc}>{todayFocus.description}</Text>
              </View>
            </View>

            {todayTips.length > 0 && (
              <View testID="insights-today-tips" style={styles.todayTipsBlock}>
                <Text style={styles.todayTipsLabel}>
                  {todayTips.length === 1 ? "TODAY'S TIP" : "TODAY'S TIPS"}
                </Text>
                {todayTips.map((tip) => (
                  <View
                    key={`${tip.label}-${tip.text}`}
                    testID={`insights-today-tip-${tip.label.toLowerCase().replace(/\s+/g, '-')}`}
                    style={styles.todayTipRow}>
                    <View style={styles.todayTipIcon}>
                      <TipGlyph label={tip.label} color={theme.colors.teal} />
                    </View>
                    <View style={styles.todayTipCopy}>
                      <Text style={styles.todayTipLabel}>{tip.label}</Text>
                      <Text style={styles.todayTipText}>{tip.text}</Text>
                    </View>
                  </View>
                ))}
              </View>
            )}
            </GradientCard>
          ) : todayHasLog ? (
            <GradientCard testID="insights-today-card" style={styles.todayCard}>
              <View style={styles.todayTop}>
                <Text style={styles.todayLoggedSource}>From today's log</Text>
                <Text testID="insights-today-date" style={styles.todayDateText}>
                  {todayLabel.toUpperCase()}
                </Text>
              </View>
              <Text style={styles.todayTitle}>
                {todaySummary?.headline ?? 'Today is logged'}
              </Text>

              {todayTips.length > 0 ? (
                <View testID="insights-today-tips" style={styles.todayTipsBlock}>
                  <Text style={styles.todayTipsLabel}>
                    {todayTips.length === 1 ? "TODAY'S TIP" : "TODAY'S TIPS"}
                  </Text>
                  {todayTips.map((tip) => (
                    <View
                      key={`${tip.label}-${tip.text}`}
                      testID={`insights-today-tip-${tip.label.toLowerCase().replace(/\s+/g, '-')}`}
                      style={styles.todayTipRow}>
                      <View style={styles.todayTipIcon}>
                        <TipGlyph label={tip.label} color={theme.colors.teal} />
                      </View>
                      <View style={styles.todayTipCopy}>
                        <Text style={styles.todayTipLabel}>{tip.label}</Text>
                        <Text style={styles.todayTipText}>{tip.text}</Text>
                      </View>
                    </View>
                  ))}
                </View>
              ) : (
                <Text testID="insights-today-logged" style={styles.todaySummary}>
                  {todaySummary?.detail} There is no phase-specific tip without a period
                  start.
                </Text>
              )}

              <View testID="insights-today-phase-note" style={styles.phaseNoteRow}>
                <View style={styles.phaseNoteDot} />
                <Text style={styles.phaseNoteText}>{phaseNote}</Text>
              </View>

              <View style={styles.todayActions}>
                <PrimaryButton
                  testID="insights-edit-today"
                  title="Edit today in Calendar"
                  variant="secondary"
                  onPress={() => openCalendar('today')}
                />
              </View>
            </GradientCard>
          ) : (
            <GradientCard testID="insights-today-empty" style={styles.todayCard}>
              <View style={styles.todayTop}>
                <Text style={styles.todayKicker}>Today · no entries yet</Text>
                <Text style={styles.todayDateText}>{todayLabel.toUpperCase()}</Text>
              </View>
              <Text style={styles.todayTitle}>Begin with a small note</Text>
              <Text style={styles.todaySummary}>
                Log a symptom or feeling for tips based on today. Add a period start for
                an estimated cycle phase.
              </Text>

              <View testID="insights-today-phase-note" style={styles.phaseNoteRow}>
                <View style={styles.phaseNoteDot} />
                <Text style={styles.phaseNoteText}>{phaseNote}</Text>
              </View>

              <View style={styles.todayActions}>
                <PrimaryButton
                  testID="insights-log-today"
                  title="Log today"
                  onPress={() => openCalendar('today')}
                />
                <PrimaryButton
                  testID="insights-start-period"
                  title="Add a period start"
                  variant="secondary"
                  onPress={() => openCalendar('last-period')}
                />
              </View>
            </GradientCard>
          )}

        {loaded && (
          <>
          {/* Patterns */}
          <SectionHeader
            title="YOUR PATTERNS"
            meta={
              stats.trackedDays > 0
                ? `${stats.trackedDays} logged ${stats.trackedDays === 1 ? 'day' : 'days'}`
                : 'No logged days yet'
            }
            dotColor={theme.colors.primary}
          />

        {narrative.patterns.length > 0 ? (
          <View style={styles.patternsList}>
            {narrative.patterns.map((pattern) => (
              <Card
                key={pattern.id}
                testID={`insights-pattern-${pattern.id}`}
                style={styles.patternCard}
                padding={14}>
                <View style={styles.patternTop}>
                  <View style={styles.patternIcon}>
                    <PatternGlyph id={pattern.id} color={theme.colors.textSecondary} />
                  </View>
                  <View style={styles.patternCopy}>
                    <Text style={styles.patternTitle}>{pattern.title}</Text>
                  </View>
                  <View style={styles.patternStat}>
                    <Text style={styles.patternStatValue}>{pattern.statValue}</Text>
                    <Text style={styles.patternStatLabel}>{pattern.statLabel}</Text>
                  </View>
                </View>
                <Text style={styles.patternBody}>{pattern.body}</Text>
                <Pill label={pattern.sampleLabel} tone="neutral" style={styles.samplePill} />

                {renderPatternVisual(pattern)}

                <View style={styles.patternTip}>
                  <Text style={styles.patternTipLabel}>{pattern.tipLabel}</Text>
                  <Text style={styles.patternTipText}>{pattern.tip}</Text>
                </View>
              </Card>
            ))}
          </View>
        ) : (
          <View style={styles.patternsEmptyWrap}>
            <Card testID="insights-patterns-empty" style={styles.patternContextCard} padding={15}>
              <View style={styles.patternContextTop}>
                <View style={styles.patternContextIcon}>
                  <LineChart size={16} color={theme.colors.textSecondary} />
                </View>
                <View style={styles.patternContextCopy}>
                  <Text style={styles.patternContextEyebrow}>AS YOUR HISTORY GROWS</Text>
                  <Text style={styles.patternContextTitle}>{readiness.title}</Text>
                </View>
              </View>
              <Text style={styles.patternContextBody}>{readiness.lead}</Text>
              <View testID="insights-patterns-requirements" style={styles.requirementList}>
                {readiness.rows.map((row) => (
                  <View key={row.label} style={styles.requirementRow}>
                    <Text style={styles.requirementLabel}>{row.label}</Text>
                    <Text style={styles.requirementDetail}>{row.detail}</Text>
                  </View>
                ))}
              </View>
              <View style={styles.patternContextLinks}>
                {readiness.action === 'add-period' ? (
                  <TouchableOpacity
                    testID="insights-patterns-add-period"
                    accessibilityRole="button"
                    onPress={() => openCalendar('last-period')}
                    style={styles.patternContextLink}>
                    <Text style={[typography.caption, styles.patternContextLinkText, { color: theme.colors.primaryText }]}>
                      Add a period start
                    </Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    testID="insights-patterns-open-calendar"
                    accessibilityRole="button"
                    onPress={() => openCalendar()}
                    style={styles.patternContextLink}>
                    <Text style={[typography.caption, styles.patternContextLinkText, { color: theme.colors.primaryText }]}>
                      Open Calendar
                    </Text>
                  </TouchableOpacity>
                )}
                {stats.trackedDays === 0 && (
                  <TouchableOpacity
                    testID="insights-patterns-import"
                    accessibilityRole="button"
                    onPress={() => openCalendar('import')}
                    style={styles.patternContextLink}>
                    <Text style={[typography.caption, styles.patternContextLinkText, { color: theme.colors.textSecondary }]}>
                      Import a backup
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            </Card>
          </View>
        )}

        {/* Phase guide */}
        <SectionHeader
          title="PHASE GUIDE"
          meta={currentStatus?.phase ? 'General wellness tips' : 'General · available now'}
          dotColor={theme.colors.teal}
        />

        <Card testID="insights-phase-tips-card" style={styles.phaseGuideCard} padding={16}>
          <View style={styles.phaseTabsRow}>
            {PHASE_ORDER.map((phase) => {
              const isSelected = activePhase === phase;
              const isCurrent = currentStatus?.phase === phase;
              return (
                <TouchableOpacity
                  key={phase}
                  testID={`insights-phase-tab-${phase}`}
                  style={[styles.phaseTab, isSelected && { backgroundColor: theme.colors.primarySoft, borderColor: phaseColors[phase] }]}
                  onPress={() => setSelectedPhase(phase)}
                  accessibilityRole="tab"
                  accessibilityLabel={`${PHASE_LABELS[phase]}${isCurrent ? ', current phase' : ''}`}
                  accessibilityState={{ selected: isSelected }}>
                  <Text
                    style={[
                      styles.phaseTabText,
                      isSelected && { color: theme.colors.text, fontFamily: 'DMSans_600SemiBold', fontWeight: '600' },
                    ]}>
                    {PHASE_LABELS[phase]}
                  </Text>
                  {isCurrent && (
                    <View
                      style={[
                        styles.currentPhaseDot,
                        { backgroundColor: phaseColors[phase] },
                      ]}
                    />
                  )}
                </TouchableOpacity>
              );
            })}
          </View>

          {!currentStatus?.phase && (
            <Text testID="insights-phase-no-data" style={styles.phaseNoData}>
              General guide — no current phase is assumed.
            </Text>
          )}

          {phaseInfo ? (
            <>
              <View style={styles.guidePhaseRow}>
                <View style={styles.guidePhaseMain}>
                  <Text testID="insights-phase-summary-title" style={styles.guidePhaseTitle}>
                    {phaseInfo.title}
                  </Text>
                  <Text style={styles.guideHormones}>Hormones · {phaseInfo.hormones}</Text>
                </View>
                <Text testID="insights-phase-day-range" style={styles.guideDayRange}>
                  {activeDayRange}
                </Text>
              </View>

              {showPhaseSummary && (
                <>
                  <Text style={styles.guideTagline}>{sentenceCase(phaseInfo.tagline)}</Text>
                  <Text style={styles.guideSummary}>{phaseInfo.summary}</Text>
                </>
              )}

              <View style={styles.tipsList}>
                {phaseInfo.tips.map((tip) => (
                  <View
                    key={tip.category}
                    testID={`insights-phase-tip-${tip.category}`}
                    style={styles.tipItem}>
                    <View style={styles.tipIcon}>
                      <PhaseTipGlyph category={tip.category} color={theme.colors.primary} />
                    </View>
                    <View style={styles.tipCopy}>
                      <Text style={styles.tipCategory}>{tip.categoryLabel}</Text>
                      <Text style={styles.tipTitle}>{tip.title}</Text>
                      <Text style={styles.tipDescription}>{tip.description}</Text>
                    </View>
                  </View>
                ))}
              </View>
            </>
          ) : (
            <View style={styles.guideGeneral}>
              <Text testID="insights-phase-summary-title" style={styles.guidePhaseTitle}>
                A general guide to the four phases
              </Text>
              <Text style={styles.guideHormones}>
                Choose a phase above to browse its typical patterns.
              </Text>
            </View>
          )}

          <Text testID="insights-phase-estimate-note" style={styles.guideNote}>
            {currentStatus?.phase
              ? 'Day ranges are typical for you, estimated from your logged cycles. '
              : 'Day ranges stay general until a current phase can be estimated. '}
            Phase timing is an estimate, not a hormone measurement. Observations come
            from your own log and are not medical advice.
          </Text>
        </Card>
          </>
        )}
        </ScrollView>
      </ScreenFade>
    </View>
  );
}

const createStyles = (theme: any) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },
    scrollView: {
      flex: 1,
    },
    todaySection: {
      marginTop: spacing.md,
    },
    todayCard: {
      marginHorizontal: 20,
      marginTop: 0,
    },
    todayTop: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: 8,
    },
    todayKicker: {
      ...typography.micro,
      color: theme.colors.textTertiary,
    },
    todayLoggedSource: {
      fontFamily: 'DMSans_600SemiBold',
      fontSize: 9,
      lineHeight: 13,
      fontWeight: '600',
      letterSpacing: 1.2,
      color: theme.colors.textTertiary,
    },
    todayDateText: {
      fontFamily: 'DMSans_400Regular',
      fontSize: 10,
      lineHeight: 13,
      fontWeight: '400',
      letterSpacing: 0,
      color: theme.colors.textTertiary,
    },
    phaseNoteRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.xs,
      marginTop: spacing.md,
    },
    phaseNoteDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
      marginTop: 4,
      backgroundColor: theme.colors.borderStrong,
    },
    phaseNoteText: {
      flex: 1,
      fontFamily: 'DMSans_400Regular',
      fontSize: 10,
      lineHeight: 15,
      color: theme.colors.textTertiary,
    },
    todayActions: {
      gap: spacing.xs,
      marginTop: spacing.base,
    },
    todayPill: {
      backgroundColor: 'transparent',
      borderWidth: 0,
      paddingHorizontal: 0,
      paddingVertical: 0,
    },
    todayPillText: {
      fontFamily: 'DMSans_600SemiBold',
      fontSize: 9,
      fontWeight: '600',
      letterSpacing: 1,
      color: theme.colors.primaryText,
    },
    todayTitle: {
      ...typography.todayTitle,
      color: theme.colors.text,
      marginTop: 10,
      marginBottom: 6,
    },
    todaySummary: {
      fontFamily: 'DMSans_400Regular',
      fontSize: 12,
      lineHeight: 18,
      color: theme.colors.textSecondary,
    },
    focusRow: {
      flexDirection: 'row',
      gap: 11,
      alignItems: 'flex-start',
      backgroundColor: 'transparent',
      borderTopWidth: 1,
      borderTopColor: theme.colors.border,
      paddingTop: 11,
      marginTop: 12,
    },
    focusIcon: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: theme.colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 1,
    },
    todayTipsBlock: {
      backgroundColor: 'transparent',
      borderTopWidth: 1,
      borderTopColor: theme.colors.border,
      paddingTop: 10,
      marginTop: 11,
      gap: 9,
    },
    todayTipsLabel: {
      ...typography.micro,
      color: theme.colors.tealText,
    },
    todayTipRow: {
      flexDirection: 'row',
      gap: 9,
      alignItems: 'flex-start',
    },
    todayTipIcon: {
      width: 28,
      height: 28,
      borderRadius: 14,
      backgroundColor: theme.colors.tealSoft,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 1,
    },
    todayTipCopy: {
      flex: 1,
    },
    todayTipLabel: {
      fontFamily: 'DMSans_600SemiBold',
      fontSize: 8.5,
      fontWeight: '600',
      letterSpacing: 1.1,
      color: theme.colors.tealText,
    },
    todayTipText: {
      fontFamily: 'DMSans_400Regular',
      fontSize: 10.5,
      lineHeight: 15,
      color: theme.colors.textSecondary,
      marginTop: 2,
    },
    focusCopy: {
      flex: 1,
    },
    focusLabel: {
      ...typography.micro,
      fontSize: 8.5,
      color: theme.colors.textTertiary,
    },
    focusTitle: {
      fontFamily: 'DMSans_600SemiBold',
      fontSize: 12,
      fontWeight: '600',
      color: theme.colors.text,
      marginTop: 2,
    },
    focusDesc: {
      fontFamily: 'DMSans_400Regular',
      fontSize: 11,
      lineHeight: 16,
      color: theme.colors.textSecondary,
      marginTop: 2,
    },
    patternsList: {
      gap: 8,
      marginHorizontal: 20,
    },
    patternCard: {
      marginBottom: 2,
    },
    patternTop: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 9,
    },
    patternIcon: {
      width: 28,
      height: 28,
      borderRadius: 14,
      backgroundColor: theme.colors.cardDeep,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 1,
    },
    patternCopy: {
      flex: 1,
    },
    patternTitle: {
      fontFamily: 'Fraunces_500Medium',
      fontSize: 16.5,
      fontWeight: '500',
      lineHeight: 20,
      letterSpacing: -0.2,
      color: theme.colors.text,
    },
    patternBody: {
      fontFamily: 'DMSans_400Regular',
      fontSize: 11.5,
      lineHeight: 17,
      color: theme.colors.textSecondary,
      marginTop: 7,
    },
    samplePill: {
      marginTop: 7,
    },
    patternStat: {
      alignItems: 'flex-end',
      paddingLeft: 4,
    },
    patternStatValue: {
      fontFamily: 'Fraunces_500Medium',
      fontSize: 23,
      fontWeight: '500',
      lineHeight: 25,
      letterSpacing: -0.4,
      color: theme.colors.text,
    },
    patternStatLabel: {
      fontFamily: 'DMSans_400Regular',
      fontSize: 9,
      color: theme.colors.textTertiary,
      marginTop: 1,
    },
    miniPhaseBar: {
      flexDirection: 'row',
      height: 6,
      gap: 2,
      borderRadius: 999,
      overflow: 'hidden',
      backgroundColor: theme.colors.cardDeep,
      marginTop: 9,
    },
    miniPhaseLegend: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginTop: 4,
    },
    miniPhaseLegendText: {
      fontFamily: 'DMSans_400Regular',
      fontSize: 9,
      color: theme.colors.textTertiary,
    },
    compareBars: {
      marginTop: 9,
      gap: 5,
    },
    compareRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
    },
    compareLabel: {
      width: 70,
      fontFamily: 'DMSans_400Regular',
      fontSize: 9.5,
      color: theme.colors.textTertiary,
    },
    compareTrack: {
      flex: 1,
      height: 5,
      borderRadius: 999,
      backgroundColor: theme.colors.cardDeep,
      overflow: 'hidden',
    },
    compareFill: {
      height: '100%',
      borderRadius: 999,
    },
    compareValue: {
      width: 26,
      textAlign: 'right',
      fontFamily: 'Fraunces_500Medium',
      fontSize: 12,
      fontWeight: '500',
      color: theme.colors.textSecondary,
    },
    rangeStrip: {
      marginTop: 10,
    },
    rangeTrack: {
      height: 5,
      borderRadius: 999,
      backgroundColor: theme.colors.cardDeep,
      position: 'relative',
    },
    rangeFill: {
      position: 'absolute',
      left: '12%',
      right: '12%',
      top: 0,
      bottom: 0,
      borderRadius: 999,
      backgroundColor: theme.colors.primaryWeak,
    },
    rangeDot: {
      position: 'absolute',
      top: '50%',
      width: 10,
      height: 10,
      marginLeft: -5,
      marginTop: -5,
      borderRadius: 5,
      backgroundColor: theme.colors.primary,
      borderWidth: 2,
      borderColor: theme.colors.surface,
    },
    rangeLabels: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginTop: 4,
    },
    rangeLabel: {
      fontFamily: 'DMSans_400Regular',
      fontSize: 9,
      color: theme.colors.textTertiary,
    },
    patternTip: {
      flexDirection: 'row',
      gap: 7,
      alignItems: 'flex-start',
      borderTopWidth: 1,
      borderTopColor: theme.colors.border,
      marginTop: 9,
      paddingTop: 8,
    },
    patternTipLabel: {
      fontFamily: 'DMSans_600SemiBold',
      fontSize: 8.5,
      fontWeight: '600',
      letterSpacing: 1,
      color: theme.colors.primaryText,
      paddingTop: 1,
    },
    patternTipText: {
      flex: 1,
      fontFamily: 'DMSans_400Regular',
      fontSize: 10.5,
      lineHeight: 15,
      color: theme.colors.textSecondary,
    },
    patternsEmptyWrap: {
      marginHorizontal: 20,
    },
    patternContextCard: {
      marginBottom: 0,
    },
    patternContextTop: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.sm,
    },
    patternContextIcon: {
      width: 32,
      height: 32,
      flexShrink: 0,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.cardDeep,
    },
    patternContextCopy: {
      flex: 1,
    },
    patternContextEyebrow: {
      fontFamily: 'DMSans_600SemiBold',
      fontSize: 8.5,
      lineHeight: 11,
      fontWeight: '600',
      letterSpacing: 1.2,
      color: theme.colors.textTertiary,
    },
    patternContextTitle: {
      fontFamily: 'Fraunces_500Medium',
      fontSize: 18,
      lineHeight: 22,
      fontWeight: '500',
      letterSpacing: -0.3,
      color: theme.colors.text,
      marginTop: 3,
    },
    patternContextBody: {
      fontFamily: 'DMSans_400Regular',
      fontSize: 11,
      lineHeight: 16,
      color: theme.colors.textSecondary,
      marginTop: spacing.xs,
    },
    requirementList: {
      marginTop: spacing.sm,
      borderTopWidth: 1,
      borderTopColor: theme.colors.border,
    },
    requirementRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: spacing.base,
      paddingVertical: 7,
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.border,
    },
    requirementLabel: {
      fontFamily: 'DMSans_600SemiBold',
      fontSize: 10.5,
      fontWeight: '600',
      color: theme.colors.text,
    },
    requirementDetail: {
      fontFamily: 'DMSans_400Regular',
      fontSize: 10,
      color: theme.colors.textTertiary,
      flex: 1,
      textAlign: 'right',
      lineHeight: 15,
    },
    patternContextLinks: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      columnGap: spacing.base,
      marginTop: spacing.xs,
    },
    patternContextLink: {
      minHeight: 44,
      justifyContent: 'center',
    },
    patternContextLinkText: {
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      fontSize: 11,
    },
    phaseGuideCard: {
      marginHorizontal: 20,
      marginBottom: 24,
    },
    phaseTabsRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
      marginBottom: 12,
    },
    phaseTab: {
      flex: 1,
      minHeight: 44,
      minWidth: 66,
      borderWidth: 1,
      borderColor: theme.colors.border,
      paddingVertical: 8,
      paddingHorizontal: 2,
      borderRadius: 999,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.surface,
    },
    phaseTabSelected: {
      backgroundColor: theme.colors.primary,
    },
    phaseTabText: {
      fontFamily: 'DMSans_500Medium',
      fontSize: 10.5,
      fontWeight: '500',
      color: theme.colors.textSecondary,
    },
    phaseTabTextSelected: {
      color: theme.colors.white,
    },
    currentPhaseDot: {
      width: 4,
      height: 4,
      borderRadius: 2,
      backgroundColor: theme.colors.primary,
      marginTop: 3,
    },
    currentPhaseDotSelected: {
      backgroundColor: theme.colors.white,
    },
    phaseNoData: {
      fontFamily: 'Fraunces_500Medium_Italic',
      fontSize: 11,
      lineHeight: 16,
      color: theme.colors.textTertiary,
      marginBottom: 12,
    },
    guidePhaseRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      alignItems: 'baseline',
      gap: 8,
      marginBottom: 8,
    },
    guidePhaseMain: {
      flex: 1,
    },
    guideGeneral: {
      marginTop: spacing.xs,
      marginBottom: spacing.sm,
    },
    guidePhaseTitle: {
      fontFamily: 'Fraunces_500Medium',
      fontSize: 18,
      lineHeight: 23,
      fontWeight: '500',
      letterSpacing: -0.3,
      color: theme.colors.text,
    },
    guideHormones: {
      fontFamily: 'DMSans_400Regular',
      fontSize: 10.5,
      color: theme.colors.textTertiary,
      marginTop: 2,
    },
    guideDayRange: {
      fontFamily: 'DMSans_400Regular',
      fontSize: 10,
      color: theme.colors.textTertiary,
    },
    guideTagline: {
      fontFamily: 'DMSans_600SemiBold',
      fontSize: 12,
      fontWeight: '600',
      color: theme.colors.primaryText,
      marginTop: 4,
    },
    guideSummary: {
      fontFamily: 'DMSans_400Regular',
      fontSize: 11.5,
      lineHeight: 17,
      color: theme.colors.textSecondary,
      marginTop: 4,
      marginBottom: 2,
    },
    tipsList: {
      marginTop: 10,
    },
    tipItem: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 10,
      paddingVertical: 10,
      borderTopWidth: 1,
      borderTopColor: theme.colors.border,
    },
    tipIcon: {
      width: 28,
      height: 28,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: theme.colors.border,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.surface,
    },
    tipCopy: {
      flex: 1,
    },
    tipCategory: {
      fontFamily: 'DMSans_600SemiBold',
      fontSize: 8.5,
      fontWeight: '600',
      letterSpacing: 1.1,
      color: theme.colors.textTertiary,
    },
    tipTitle: {
      fontFamily: 'DMSans_600SemiBold',
      fontSize: 12,
      fontWeight: '600',
      color: theme.colors.text,
      marginTop: 2,
    },
    tipDescription: {
      fontFamily: 'DMSans_400Regular',
      fontSize: 10.5,
      lineHeight: 15.5,
      color: theme.colors.textSecondary,
      marginTop: 2,
    },
    guideNote: {
      fontFamily: 'Fraunces_500Medium_Italic',
      fontSize: 10.5,
      lineHeight: 15,
      color: theme.colors.textTertiary,
      marginTop: 10,
      paddingTop: 10,
      borderTopWidth: 1,
      borderTopColor: theme.colors.border,
    },
  });
