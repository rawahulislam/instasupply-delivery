import { useEffect, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';

import { colors, fonts } from '@/theme';
import { LogoMark } from './Logo';
import { Txt } from './ui';

/**
 * Picks up where the native splash (the mark on black) leaves off: the mark
 * turns and rises, the wordmark fades in, then the whole layer fades into the
 * app. About a second, and it never blocks touches once it starts fading.
 */
export function BrandIntro() {
  const [done, setDone] = useState(false);
  const [spin] = useState(() => new Animated.Value(0));
  const [words] = useState(() => new Animated.Value(0));
  const [fade] = useState(() => new Animated.Value(1));

  useEffect(() => {
    Animated.sequence([
      Animated.parallel([
        Animated.timing(spin, { toValue: 1, duration: 650, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        Animated.timing(words, { toValue: 1, duration: 450, delay: 250, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      ]),
      Animated.delay(350),
      Animated.timing(fade, { toValue: 0, duration: 300, easing: Easing.in(Easing.quad), useNativeDriver: true }),
    ]).start(() => setDone(true));
  }, [spin, words, fade]);

  if (done) return null;
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.root, { opacity: fade }]}>
      <Animated.View
        style={{
          transform: [
            { translateY: spin.interpolate({ inputRange: [0, 1], outputRange: [0, -18] }) },
            { rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '120deg'] }) },
          ],
        }}>
        <LogoMark size={104} color={colors.onInk} />
      </Animated.View>
      <Animated.View
        style={{
          alignItems: 'center',
          gap: 6,
          opacity: words,
          transform: [{ translateY: words.interpolate({ inputRange: [0, 1], outputRange: [12, -6] }) }],
        }}>
        <Txt color={colors.onInk} style={{ fontFamily: fonts['800'], fontSize: 30, letterSpacing: -0.8, ...IOS_WORDMARK }}>
          InstaSupply
        </Txt>
        <View style={styles.tagline}>
          <Txt variant="caption" color={colors.inkMuted}>
            Building supplies to your jobsite
          </Txt>
        </View>
      </Animated.View>
    </Animated.View>
  );
}

// iOS clips text to its line height, and the body style's 21 is too short for
// a 30 pt wordmark: give it a full line (Android already draws it whole).
const IOS_WORDMARK = Platform.OS === 'ios' ? { lineHeight: 38 } : null;

const styles = StyleSheet.create({
  root: { backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center', zIndex: 100 },
  tagline: { paddingTop: 2 },
});
