import React from 'react';
import Svg, { Path, Circle } from 'react-native-svg';

interface MoodFaceProps {
  value: number;
  size?: number;
  color: string;
}

/** Custom line faces (1 Rough .. 5 Great) replacing emoji everywhere. */
export default function MoodFace({ value, size = 27, color }: MoodFaceProps) {
  const stroke = { stroke: color, strokeWidth: 1.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' };
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32">
      {value <= 1 && (
        <>
          <Path d="M10.5 14l2.6 1.2M21.5 14l-2.6 1.2" {...stroke} />
          <Path d="M11 23Q16 18.5 21 23" {...stroke} />
        </>
      )}
      {value === 2 && (
        <>
          <Circle cx={12} cy={15} r={1} fill={color} />
          <Circle cx={20} cy={15} r={1} fill={color} />
          <Path d="M12 22.5Q16 20 20 22.5" {...stroke} />
        </>
      )}
      {value === 3 && (
        <>
          <Circle cx={12} cy={15} r={1} fill={color} />
          <Circle cx={20} cy={15} r={1} fill={color} />
          <Path d="M12.5 21.8h7" {...stroke} />
        </>
      )}
      {value === 4 && (
        <>
          <Circle cx={12} cy={15} r={1} fill={color} />
          <Circle cx={20} cy={15} r={1} fill={color} />
          <Path d="M11 20Q16 25.5 21 20" {...stroke} />
        </>
      )}
      {value >= 5 && (
        <>
          <Path d="M10.5 16.2q2-2.2 4 0M17.5 16.2q2-2.2 4 0" {...stroke} />
          <Path d="M10.5 19.8Q16 26.5 21.5 19.8" {...stroke} />
        </>
      )}
    </Svg>
  );
}
