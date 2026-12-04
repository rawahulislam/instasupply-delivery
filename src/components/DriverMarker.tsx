import { Scooter } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';

import { colors } from '@/theme';

const SIZE = 44;
const BOX = 84; // room for the pulse and the heading arrow

/**
 * The driver on the map: a scooter badge with a pulsing "live" ring and, when
 * the GPS reports one, an arrow showing the direction of travel.
 */
export function DriverMarker({ heading }: { heading?: number | null }) {
  const [pulse] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(pulse, { toValue: 1, duration: 1600, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  const hasHeading = typeof heading === 'number' && heading >= 0;
  return (
    <View style={styles.box} pointerEvents="none">
      <Animated.View
        style={[
          styles.pulse,
          {
            opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0] }),
            transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1.9] }) }],
          },
        ]}
      />
      {hasHeading ? (
        <View style={[StyleSheet.absoluteFill, styles.center, { transform: [{ rotate: `${heading}deg` }] }]}>
          <View style={styles.arrow} />
        </View>
      ) : null}
      <View style={styles.badge}>
        <Scooter size={22} color={colors.onInk} strokeWidth={2.25} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { width: BOX, height: BOX, alignItems: 'center', justifyContent: 'center' },
  center: { alignItems: 'center' },
  pulse: {
    position: 'absolute',
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    backgroundColor: colors.accent,
  },
  arrow: {
    marginTop: (BOX - SIZE) / 2 - 11,
    width: 0,
    height: 0,
    borderLeftWidth: 7,
    borderRightWidth: 7,
    borderBottomWidth: 10,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderBottomColor: colors.accent,
  },
  badge: {
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    backgroundColor: colors.ink,
    borderWidth: 3,
    borderColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 6,
  },
});
