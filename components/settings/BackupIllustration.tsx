import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import { useTheme } from '@/hooks/useTheme';
import {
  tidemarkPrivacyGeometry,
  tidemarkPrivacyMarker,
} from '@/components/onboarding/tidemarkGeometry';

/**
 * Small decorative Tidemark phone + folded paper for the Settings backup card.
 * Uses the same arcs, marker, phone and paper geometry as onboarding step 3,
 * cropped tightly. Hidden from assistive tech.
 */
export default function BackupIllustration() {
  const { theme } = useTheme();
  const { center, arcs, marker } = tidemarkPrivacyGeometry;
  const outline = theme.colors.primary;
  const arcLine = theme.colors.primaryWeak;

  return (
    <View
      testID="settings-backup-illustration"
      accessible={false}
      accessibilityElementsHidden
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      style={styles.art}>
      <Svg
        width="100%"
        height="100%"
        viewBox="35 18 275 212"
        preserveAspectRatio="xMidYMid meet">
        {arcs.map((arc, index) => (
          <Circle
            key={index}
            cx={center.cx}
            cy={center.cy}
            r={arc.radius}
            fill="none"
            stroke={arcLine}
            strokeWidth={Math.max(arc.width * 2, 2)}
            opacity={Math.min(arc.opacity + 0.25, 0.95)}
          />
        ))}

        <Circle
          cx={tidemarkPrivacyMarker.x}
          cy={tidemarkPrivacyMarker.y}
          r={marker.haloRadius}
          fill="none"
          stroke={outline}
          strokeWidth={1.8}
          opacity={0.85}
        />
        <Circle
          cx={tidemarkPrivacyMarker.x}
          cy={tidemarkPrivacyMarker.y}
          r={marker.dotRadius + 0.8}
          fill={outline}
        />

        <G transform="rotate(-7 99 162)">
          <Path
            d="M56 110h58l28 28v72a8 8 0 0 1-8 8H56a8 8 0 0 1-8-8v-92a8 8 0 0 1 8-8z"
            fill={theme.colors.surface}
            stroke={outline}
            strokeWidth={2.6}
            strokeLinejoin="round"
          />
          <Path
            d="M114 110v28h28"
            fill="none"
            stroke={outline}
            strokeWidth={2.3}
            strokeLinejoin="round"
          />
          <Path
            d="M64 152h54M64 166h54M64 180h34"
            fill="none"
            stroke={outline}
            strokeWidth={2.2}
            strokeLinecap="round"
            opacity={0.8}
          />
          <Rect
            x={64}
            y={126}
            width={21}
            height={7}
            rx={3.5}
            fill={outline}
            opacity={0.7}
          />
        </G>

        <Rect
          x={208}
          y={34}
          width={88}
          height={164}
          rx={18}
          fill={theme.colors.surface}
          stroke={outline}
          strokeWidth={2.8}
        />
        <Rect
          x={216}
          y={46}
          width={72}
          height={140}
          rx={10}
          fill={theme.colors.primarySoft}
          opacity={0.6}
        />
        <Path
          d="M240 40h24"
          fill="none"
          stroke={outline}
          strokeWidth={2.8}
          strokeLinecap="round"
        />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  art: {
    width: 92,
    height: 70,
    flexShrink: 0,
  },
});
