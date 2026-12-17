import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import MoodFace from '@/components/MoodFace';
import { ChevronDown } from 'lucide-react-native';
import { useTheme } from '@/hooks/useTheme';
import { fonts, radii, spacing, typography } from '@/design/tokens';
import { MoodTag, MoodValue, MOOD_OPTIONS, MOOD_TAG_MAX_LEVEL, cycleMoodTag, removeMoodTag } from '@/services/MoodTags';

const MOOD_VALENCES = [
  { value: 1, label: 'Rough' },
  { value: 2, label: 'Low' },
  { value: 3, label: 'Okay' },
  { value: 4, label: 'Good' },
  { value: 5, label: 'Great' },
];

interface MoodPickerProps {
  valence: number;
  tags: MoodTag[];
  saved?: boolean;
  onChange: (next: MoodValue) => void;
  testIDPrefix?: string;
  compact?: boolean;
  collapsibleFeelings?: boolean;
  feelingsResetKey?: string;
}

function feelingsSummary(tags: MoodTag[]): string {
  const labels = tags.map((tag) => {
    const option = MOOD_OPTIONS.find((item) => item.id === tag.id);
    const label = option?.label ?? tag.id;
    return tag.level > 1 ? `${label} ×${tag.level}` : label;
  });
  const shown = labels.slice(0, 3).join(', ');
  const remaining = labels.length - 3;
  return `${tags.length} ${tags.length === 1 ? 'feeling' : 'feelings'} · ${shown}${
    remaining > 0 ? ` +${remaining} more` : ''
  }`;
}

export default function MoodPicker({ valence, tags, saved, onChange, testIDPrefix = 'mood', compact = false, collapsibleFeelings = false, feelingsResetKey }: MoodPickerProps) {
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const [feelingsOpen, setFeelingsOpen] = useState(false);
  const primary = theme.colors.primary;
  const faceColor = theme.colors.textSecondary;

  useEffect(() => { setFeelingsOpen(false); }, [feelingsResetKey]);

  const handleFacePress = (value: number) => onChange({ valence: valence === value ? 0 : value, tags });
  const handleTagPress = (id: string) => onChange({ valence, tags: cycleMoodTag(tags, id) });
  const handleTagRemove = (id: string) => onChange({ valence, tags: removeMoodTag(tags, id) });

  const selectedTagCount = tags.length;
  const feelingsTitle = collapsibleFeelings
    ? selectedTagCount > 0
      ? 'Edit feelings'
      : feelingsOpen
        ? 'Hide feelings'
        : 'Add feelings'
    : 'FEELINGS — TAP AGAIN FOR STRENGTH';
  const feelingsCaption = collapsibleFeelings
    ? selectedTagCount > 0
      ? feelingsSummary(tags)
      : feelingsOpen
        ? 'Tap a feeling, tap again for strength'
        : `Optional · ${MOOD_OPTIONS.length} feelings`
    : null;
  const feelingsA11yLabel = collapsibleFeelings
    ? `${feelingsOpen ? 'Hide' : selectedTagCount > 0 ? 'Edit' : 'Add'} feelings${
        selectedTagCount > 0 ? `, ${selectedTagCount} selected` : ''
      }`
    : null;

  const renderFace = (face: (typeof MOOD_VALENCES)[number]) => {
    const selected = valence === face.value;
    const button = (
      <TouchableOpacity
        key={face.value}
        testID={`${testIDPrefix}-valence-${face.value}`}
        accessibilityRole="button"
        accessibilityLabel={`Overall mood: ${face.label}`}
        accessibilityState={{ selected }}
        style={[styles.face, selected && styles.faceSelected]}
        onPress={() => handleFacePress(face.value)}>
        <MoodFace value={face.value} size={27} color={selected ? theme.colors.primaryText : faceColor} />
      </TouchableOpacity>
    );
    if (!collapsibleFeelings) return button;
    return (
      <View key={face.value} style={styles.faceColumn}>
        {button}
        <Text accessible={false} style={[styles.faceLabel, selected && { color: theme.colors.primaryText, fontFamily: fonts.sansSemi }]}>
          {face.label}
        </Text>
      </View>
    );
  };

  const renderFeelings = () => (
    <View style={styles.chipsWrap}>
      {MOOD_OPTIONS.map((option) => {
        const tag = tags.find((t) => t.id === option.id);
        const selected = tag !== undefined;
        const solid = tag?.level === MOOD_TAG_MAX_LEVEL;
        return (
          <View key={option.id} style={[styles.chipWrapper, selected && styles.chipGroupSelected]}>
            <TouchableOpacity
              testID={`${testIDPrefix}-tag-${option.id}`}
              accessibilityRole="button"
              accessibilityLabel={selected ? `${option.label}, strength ${tag!.level} of 3` : option.label}
              accessibilityState={{ selected }}
              style={[styles.chip, selected && styles.chipSelected]}
              onPress={() => handleTagPress(option.id)}>
              <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{option.label}</Text>
              {selected && (
                <View style={styles.dots}>
                  {[1, 2, 3].map((dot) => (
                    <View key={dot} style={[styles.dot, dot <= tag!.level && styles.dotOn]} />
                  ))}
                </View>
              )}
            </TouchableOpacity>
            {selected && (
              <TouchableOpacity
                testID={`${testIDPrefix}-tag-${option.id}-clear`}
                accessibilityRole="button"
                accessibilityLabel={`Remove ${option.label}`}
                hitSlop={4}
                style={styles.clearBadge}
                onPress={() => handleTagRemove(option.id)}>
                <Text style={styles.clearText}>×</Text>
              </TouchableOpacity>
            )}
          </View>
        );
      })}
    </View>
  );

  return (
    <View style={styles.card}>
      <View style={styles.titleRow}>
        <Text style={[styles.cardTitle, compact && styles.cardTitleCompact]}>Mood</Text>
        <Text testID={saved ? `${testIDPrefix}-saved` : undefined} accessibilityLiveRegion="polite" style={[styles.savedPill, !saved && { color: theme.colors.textSecondary, backgroundColor: theme.colors.cardDeep }, saved && { color: theme.colors.successText, backgroundColor: theme.colors.successSoft }]}>
          {saved ? '✓ Saved' : 'Auto-saves'}
        </Text>
      </View>

      {!collapsibleFeelings && <Text style={styles.sectionLabel}>THE DAY, OVERALL</Text>}
      <View style={collapsibleFeelings ? styles.facesGrid : styles.facesRow}>
        {MOOD_VALENCES.map(renderFace)}
      </View>
      {!collapsibleFeelings && (
        <View style={styles.faceLegend}>
          <Text style={styles.legendText}>Rough</Text>
          <Text style={styles.legendText}>Great</Text>
        </View>
      )}

      {collapsibleFeelings ? (
        <>
          <TouchableOpacity
            testID={`${testIDPrefix}-feelings-toggle`}
            accessibilityRole="button"
            accessibilityLabel={feelingsA11yLabel ?? undefined}
            accessibilityState={{ expanded: feelingsOpen }}
            aria-expanded={feelingsOpen}
            onPress={() => setFeelingsOpen((open) => !open)}
            activeOpacity={0.7}
            style={styles.feelingsToggle}>
            <View style={styles.feelingsToggleCopy}>
              <Text style={styles.feelingsToggleTitle}>{feelingsTitle}</Text>
              {feelingsCaption ? (
                <Text testID={`${testIDPrefix}-feelings-summary`} style={styles.feelingsToggleCaption}>{feelingsCaption}</Text>
              ) : null}
            </View>
            <View style={[styles.feelingsChevron, feelingsOpen && styles.feelingsChevronOpen]}>
              <ChevronDown size={17} color={theme.colors.textTertiary} />
            </View>
          </TouchableOpacity>
          {feelingsOpen && (
            <>
              <Text style={styles.sectionLabel}>FEELINGS — TAP AGAIN FOR STRENGTH</Text>
              {renderFeelings()}
            </>
          )}
        </>
      ) : (
        <>
          <View style={styles.divider} />
          <Text style={styles.sectionLabel}>FEELINGS — TAP AGAIN FOR STRENGTH</Text>
          {renderFeelings()}
        </>
      )}
    </View>
  );
}

const createStyles = (theme: any) =>
  StyleSheet.create({
    card: {
      backgroundColor: 'transparent',
      marginHorizontal: 20,
      paddingHorizontal: 2,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.border,
    },
    titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    cardTitle: { fontFamily: fonts.serif, fontSize: 19, lineHeight: 24, fontWeight: '500', letterSpacing: -0.2, color: theme.colors.text },
    cardTitleCompact: { fontSize: 19 },
    savedPill: {
      overflow: 'hidden',
      fontFamily: fonts.sansSemi,
      fontSize: 9.5,
      fontWeight: '600',
      letterSpacing: 0.3,
      borderRadius: radii.pill,
      paddingHorizontal: 9,
      paddingVertical: 4,
    },
    sectionLabel: { ...typography.micro, color: theme.colors.textTertiary, marginTop: spacing.base, marginBottom: spacing.sm },
    facesRow: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 2 },
    facesGrid: { flexDirection: 'row', columnGap: 2, marginTop: spacing.base },
    faceColumn: { flex: 1, alignItems: 'center', gap: 6 },
    faceLabel: { fontFamily: fonts.sans, fontSize: 9.5, lineHeight: 13, color: theme.colors.textTertiary, textAlign: 'center' },
    face: {
      width: 43,
      height: 43,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.surface,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    faceSelected: { backgroundColor: theme.colors.primarySoft, borderColor: theme.colors.primary },
    faceLegend: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6, paddingHorizontal: 6 },
    legendText: { fontFamily: fonts.sans, fontSize: 10, color: theme.colors.textTertiary },
    divider: { height: 1, backgroundColor: theme.colors.border, marginTop: 12 },
    chipWrapper: {
      flexDirection: 'row',
      alignItems: 'center',
      borderRadius: radii.pill,
      overflow: 'hidden',
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    chipGroupSelected: { borderColor: theme.colors.primary, backgroundColor: theme.colors.primarySoft },
    chip: {
      minHeight: 44,
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 7,
      paddingHorizontal: 12,
      gap: 6,
    },
    chipSelected: { paddingRight: 10 },
    chipText: { fontFamily: fonts.sansMedium, fontSize: 11.5, fontWeight: '500', color: theme.colors.textSecondary },
    chipTextSelected: { color: theme.colors.primaryText, fontFamily: fonts.sansSemi, fontWeight: '600' },
    chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 8, rowGap: 8, paddingTop: 2 },
    feelingsToggle: {
      minHeight: 48,
      marginTop: 12,
      paddingHorizontal: 13,
      paddingVertical: 9,
      borderRadius: 14,
      backgroundColor: 'transparent',
      borderWidth: 1,
      borderColor: theme.colors.border,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
    },
    feelingsToggleCopy: { flex: 1, minWidth: 0 },
    feelingsToggleTitle: { ...typography.rowTitle, fontWeight: '600', color: theme.colors.text },
    feelingsToggleCaption: { fontFamily: fonts.sans, fontSize: 10, color: theme.colors.textTertiary, marginTop: 2 },
    feelingsChevron: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
    feelingsChevronOpen: { transform: [{ rotate: '180deg' }] },
    dots: { flexDirection: 'row', alignItems: 'center', gap: 3, marginLeft: 2 },
    dot: { width: 4, height: 4, borderRadius: 2, backgroundColor: theme.colors.borderStrong },
    dotOn: { backgroundColor: theme.colors.primary },
    clearBadge: { width: 34, height: 44, alignItems: 'center', justifyContent: 'center', borderLeftWidth: 1, borderColor: theme.colors.primary },
    clearText: { fontFamily: fonts.sans, fontSize: 18, lineHeight: 22, color: theme.colors.primaryText },
  });
