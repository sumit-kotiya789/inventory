import { Image } from 'expo-image';
import { useEffect, useId, useMemo, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { font, useColors } from '../lib/theme';

// Brand objects: the Namami logo coin as a real 3D object (login) and the cold-start splash built on it.
// React Native Animated only, so it runs in Expo Go.

/** The Namami Sweets logo coin (transparent outside the gold rim). */
export const COIN = require('../../assets/brand/coin.png');

type Num = Parameters<typeof Animated.modulo>[0];
const TAU = Math.PI * 2;
const native = { useNativeDriver: true } as const;
const sin = (x: number) => Math.sin(x * TAU);
const cos = (x: number) => Math.cos(x * TAU);
const arc = (u: number) => 4 * u * (1 - u); // 0 → 1 → 0: height of a toss
const smooth = (u: number) => u * u * (3 - 2 * u);

/**
 * Bakes f(x), x in 0..1, into an interpolation table so trig, arcs and jumps run on the native driver.
 * `cuts` are the x where f jumps: both sides of each get a sample.
 */
function table(f: (x: number) => number, steps = 72, cuts: number[] = []) {
  const xs = new Set<number>();
  for (let i = 0; i <= steps; i++) xs.add(i / steps);
  for (const x of cuts) {
    xs.add(x - 1e-4);
    xs.add(x + 1e-4);
  }
  const inputRange = [...xs].sort((a, b) => a - b);
  return { inputRange, outputRange: inputRange.map(f), extrapolate: 'clamp' as const };
}

// Gold for the coin's edge, back (dark) to front (light).
const EDGE = ['#5E3F0C', '#6E4B12', '#7E5718', '#8E631E', '#9E6F25', '#AE7C2C', '#BD8933', '#CB963B', '#D6A346', '#E0B154'];

/**
 * The logo as a solid 3D coin. Stacked gold rims show its thickness as it turns, the face darkens edge-on,
 * and a glint crosses it when it faces the light. `turn` counts whole turns (1 = 360°) and may grow without end.
 */
export function LogoCoin({ size, turn, depth = 0.09 }: { size: number; turn: Num; depth?: number }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const T = Math.max(2, size * depth);
  const n = Math.max(3, Math.min(EDGE.length, Math.round(T / 1.3)));
  const m = useMemo(() => {
    const p = Animated.modulo(turn, 1);
    const at = (f: (x: number) => number, cuts?: number[]) => p.interpolate(table(f, 72, cuts));
    const back = (x: number) => cos(x) < 0; // the far face is the one we see
    return {
      rotateY: p.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }),
      faceX: at((x) => (back(x) ? -T * sin(x) : 0), [0.25, 0.75]),
      flip: at((x) => (back(x) ? -1 : 1), [0.25, 0.75]),
      shade: at((x) => 0.55 * (1 - Math.abs(cos(x))) ** 1.5),
      glint: at((x) => {
        const d = (((x * 360 - 335) % 180) + 180) % 180;
        return 0.8 * Math.exp(-((Math.min(d, 180 - d) / 16) ** 2));
      }),
      // Farthest rim first, so nearer rims paint over it.
      layers: Array.from({ length: n }, (_, i) => at((x) => -((n - i) / n) * T * sin(x))),
      edgeX: at((x) => (-T / 2) * sin(x)),
      edgeW: at((x) => Math.max(0.001, Math.abs(sin(x)))),
    };
  }, [turn, T, n]);
  const box = { position: 'absolute', left: 0, top: 0, width: size, height: size } as const;
  const perspective = size * 5;
  const rimH = size * 0.9;
  return (
    <View style={{ width: size, height: size }}>
      {m.layers.map((x, i) => (
        <Animated.View
          key={i}
          style={[
            box,
            {
              borderRadius: size / 2,
              backgroundColor: EDGE[Math.round((i * (EDGE.length - 1)) / Math.max(1, n - 1))],
              transform: [{ perspective }, { translateX: x }, { rotateY: m.rotateY }, { scale: 0.985 }],
            },
          ]}
        />
      ))}
      {/* The edge seen side-on, when the faces are too thin to show it. */}
      <Animated.View style={{ position: 'absolute', left: (size - T) / 2, top: (size - rimH) / 2, transform: [{ translateX: m.edgeX }, { scaleX: m.edgeW }] }}>
        <Svg width={T} height={rimH}>
          <Defs>
            <LinearGradient id={`rim${id}`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#5E3F0C" />
              <Stop offset="0.5" stopColor="#E6BE62" />
              <Stop offset="1" stopColor="#5E3F0C" />
            </LinearGradient>
          </Defs>
          <Rect x={0} y={0} width={T} height={rimH} rx={T / 2} fill={`url(#rim${id})`} />
        </Svg>
      </Animated.View>
      <Animated.View style={[box, { transform: [{ perspective }, { translateX: m.faceX }, { rotateY: m.rotateY }] }]}>
        <Animated.View style={{ flex: 1, transform: [{ scaleX: m.flip }] }}>
          <Image source={COIN} style={{ width: size, height: size }} accessibilityLabel="Namami Sweets" />
          <Animated.View style={[box, { borderRadius: size / 2, backgroundColor: '#1C0802', opacity: m.shade }]} />
          <Animated.View style={[box, { opacity: m.glint }]}>
            <Svg width={size} height={size}>
              <Defs>
                <LinearGradient id={`gl${id}`} x1="0" y1="0" x2="1" y2="1">
                  <Stop offset="0.3" stopColor="#FFFFFF" stopOpacity={0} />
                  <Stop offset="0.5" stopColor="#FFF6DA" stopOpacity={0.85} />
                  <Stop offset="0.7" stopColor="#FFFFFF" stopOpacity={0} />
                </LinearGradient>
              </Defs>
              <Circle cx={size / 2} cy={size / 2} r={size * 0.48} fill={`url(#gl${id})`} />
            </Svg>
          </Animated.View>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

/**
 * Cold-start splash, laid over the app once. Starts exactly like the native splash (coin, 200 wide, centred),
 * then the coin turns twice in 3D as it rises, rings ripple out, the name comes up, and it all fades away.
 * Tap to skip. Removes itself when done.
 */
export function BrandSplash({ title, tagline }: { title: string; tagline: string }) {
  const [done, setDone] = useState(false);
  return done ? null : <SplashPlay title={title} tagline={tagline} onDone={() => setDone(true)} />;
}

function SplashPlay({ title, tagline, onDone }: { title: string; tagline: string; onDone: () => void }) {
  const c = useColors();
  const [v] = useState(() => ({
    go: new Animated.Value(0),
    turn: new Animated.Value(0),
    ring: new Animated.Value(0),
    rise: new Animated.Value(0),
    out: new Animated.Value(0),
  }));
  useEffect(() => {
    const anim = Animated.sequence([
      Animated.delay(150),
      Animated.parallel([
        Animated.timing(v.turn, { toValue: 2, duration: 1150, easing: Easing.inOut(Easing.cubic), ...native }),
        Animated.timing(v.go, { toValue: 1, duration: 1150, easing: Easing.linear, ...native }),
        Animated.sequence([
          Animated.delay(800),
          Animated.parallel([
            Animated.timing(v.ring, { toValue: 1, duration: 900, easing: Easing.out(Easing.cubic), ...native }),
            Animated.spring(v.rise, { toValue: 1, damping: 13, stiffness: 120, ...native }),
          ]),
        ]),
      ]),
      Animated.delay(350),
      Animated.timing(v.out, { toValue: 1, duration: 340, easing: Easing.in(Easing.quad), ...native }),
    ]);
    anim.start(({ finished }) => finished && onDone());
    return () => anim.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- play once on mount
  }, [v]);
  const skip = () => Animated.timing(v.out, { toValue: 1, duration: 180, ...native }).start(() => onDone());

  const UP = 74; // where the coin settles, above centre
  const y = v.go.interpolate(table((x) => -UP * smooth(x) - 46 * arc(x), 60));
  const scale = v.go.interpolate(table((x) => 1 - 0.3 * smooth(x), 30));
  const ring = (delay: number) => {
    const r = v.ring.interpolate({ inputRange: [0, delay, 1], outputRange: [0, 0, 1], extrapolate: 'clamp' });
    return {
      opacity: r.interpolate({ inputRange: [0, 0.01, 1], outputRange: [0, 0.55, 0] }),
      transform: [{ translateY: -UP }, { scale: r.interpolate({ inputRange: [0, 1], outputRange: [0.95, 1.9] }) }],
    };
  };
  return (
    <Animated.View
      style={[
        StyleSheet.absoluteFill,
        {
          backgroundColor: c.bg,
          zIndex: 100,
          opacity: v.out.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
          transform: [{ scale: v.out.interpolate({ inputRange: [0, 1], outputRange: [1, 1.06] }) }],
        },
      ]}
    >
      <Pressable style={[StyleSheet.absoluteFill, st.center]} onPress={skip} accessibilityRole="button" accessibilityLabel={title}>
        {[0, 0.25].map((d) => (
          <Animated.View key={d} style={[st.ring, { borderColor: d ? c.accent2 : c.accent }, ring(d)]} />
        ))}
        <Animated.View style={{ transform: [{ translateY: y }, { scale }] }}>
          <LogoCoin size={200} turn={v.turn} depth={0.08} />
        </Animated.View>
        <Animated.View
          style={[
            st.introText,
            {
              opacity: v.rise,
              transform: [{ translateY: v.rise.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }],
            },
          ]}
        >
          <Text style={{ fontFamily: font.bold, fontSize: 30, lineHeight: 38, letterSpacing: -0.5, color: c.text, textAlign: 'center' }}>{title}</Text>
          <Text style={{ fontFamily: font.regular, fontSize: 15, lineHeight: 22, color: c.muted, textAlign: 'center' }}>{tagline}</Text>
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}

const st = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', width: 150, height: 150, borderRadius: 75, borderWidth: 3 },
  introText: { position: 'absolute', left: 24, right: 24, top: '50%', marginTop: 20, alignItems: 'center', gap: 4 },
});
