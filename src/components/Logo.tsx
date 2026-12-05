import { Platform, View } from 'react-native';
import Svg, { Circle, G, Path } from 'react-native-svg';

import { colors, fonts } from '@/theme';
import { Txt } from './ui';

const ARM = 'M 0 0 C 0 -48 40 -70 70 -58';

/** The InstaSupply mark (three arms around a hub), optically centred. */
export function LogoMark({ size = 32, color = colors.onInk, background }: { size?: number; color?: string; background?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 200 200">
      {background ? <Path d="M44 0h112a44 44 0 0 1 44 44v112a44 44 0 0 1-44 44H44A44 44 0 0 1 0 156V44A44 44 0 0 1 44 0z" fill={background} /> : null}
      <G transform={`translate(${100 + 7.5 * 0.72},${100 - 15 * 0.72}) scale(0.72)`}>
        <G fill="none" stroke={color} strokeWidth={30} strokeLinecap="round">
          <Path d={ARM} />
          <Path d={ARM} transform="rotate(120)" />
          <Path d={ARM} transform="rotate(240)" />
        </G>
        <Circle r={15} fill={color} />
      </G>
    </Svg>
  );
}

/** Mark + "InstaSupply" wordmark. */
export function Logo({ size = 28, color = colors.onInk }: { size?: number; color?: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: size * 0.3 }}>
      <LogoMark size={size} color={color} />
      <Txt color={color} style={{
          fontFamily: fonts['800'],
          fontSize: size * 0.72,
          letterSpacing: -0.6,
          // iOS clips to the line height; the body style's 21 is too short at larger sizes.
          ...(Platform.OS === 'ios' ? { lineHeight: Math.ceil(size * 0.72 * 1.3) } : null),
        }}>
        InstaSupply
      </Txt>
    </View>
  );
}
