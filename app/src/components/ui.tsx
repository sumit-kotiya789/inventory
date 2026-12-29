import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useEffect, useState, type ComponentProps, type ReactNode } from 'react';
import {
  Animated,
  Easing,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  type RefreshControlProps,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { useT } from '../lib/i18n';
import { COIN, LogoCoin } from './brand';
import { font, GRADIENT, lift, OUT_LIP, radius, useColors, type Colors } from '../lib/theme';

export { BrandSplash, COIN, LogoCoin } from './brand';

// Shared components, built to "Namami Stock App v4" (Design System v1.0.4).

export type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];
export const Icon = MaterialCommunityIcons;

/** v4 easing for entries and bars: cubic-bezier(.2,.8,.2,1). */
const OUT = Easing.bezier(0.2, 0.8, 0.2, 1);
const native = { useNativeDriver: true } as const;

const sizes = {
  hero: { fontSize: 44, lineHeight: 50, fontFamily: font.bold, letterSpacing: -1 },
  title: { fontSize: 30, lineHeight: 38, fontFamily: font.bold, letterSpacing: -0.5 },
  h1: { fontSize: 26, lineHeight: 32, fontFamily: font.bold },
  h2: { fontSize: 18, lineHeight: 24, fontFamily: font.semibold },
  strong: { fontSize: 16, lineHeight: 22, fontFamily: font.semibold },
  body: { fontSize: 15, lineHeight: 22, fontFamily: font.regular },
  small: { fontSize: 13, lineHeight: 18, fontFamily: font.regular },
  label: { fontSize: 13, lineHeight: 18, fontFamily: font.medium },
};

type TxtProps = TextProps & { v?: keyof typeof sizes; c?: keyof Colors | (string & {}) };

export function Txt({ v = 'body', c = 'text', style, ...p }: TxtProps) {
  const colors = useColors();
  const color = (colors as Record<string, unknown>)[c] ?? c;
  return <Text {...p} style={[sizes[v], { color: color as string }, style]} />;
}

/** Number with Indian grouping (1,20,000); decimals only when needed. */
export const fmt = (n: number) => n.toLocaleString('en-IN', { maximumFractionDigits: 3 });

// One shared 1 ↔ 0.6 opacity loop (1.5 s) for everything that pulses: LOW badges, low numbers, skeletons.
let pulseValue: Animated.Value | null = null;
function usePulse() {
  const [v] = useState(() => {
    if (!pulseValue) {
      pulseValue = new Animated.Value(1);
      const ease = Easing.inOut(Easing.ease);
      Animated.loop(
        Animated.sequence([
          Animated.timing(pulseValue, { toValue: 0.6, duration: 750, easing: ease, ...native }),
          Animated.timing(pulseValue, { toValue: 1, duration: 750, easing: ease, ...native }),
        ]),
      ).start();
    }
    return pulseValue;
  });
  return v;
}

/** Text that pulses (low-stock numbers). */
export function PulseTxt(p: TxtProps) {
  const pulse = usePulse();
  return (
    <Animated.View style={{ opacity: pulse }}>
      <Txt {...p} />
    </Animated.View>
  );
}

/** The app's mark: the Namami logo coin. */
export function Monogram({ size = 44 }: { size?: number }) {
  return <Image source={COIN} style={{ width: size, height: size }} contentFit="contain" accessibilityLabel="Namami Stock" />;
}

/** A person's first letter on a blue circle. */
export function Avatar({ name, size = 56 }: { name?: string | null; size?: number }) {
  const c = useColors();
  return (
    <View style={[s.center, { width: size, height: size, borderRadius: size / 2, backgroundColor: c.accent }]}>
      <Text style={{ color: '#FFFFFF', fontFamily: font.semibold, fontSize: size * 0.39 }}>{(name ?? '?').slice(0, 1).toUpperCase()}</Text>
    </View>
  );
}

export function Screen({
  title,
  right,
  children,
  scroll,
  onRefresh,
  refreshing,
  back,
  logo,
}: {
  title?: string;
  right?: ReactNode;
  children: ReactNode;
  scroll?: boolean;
  onRefresh?: () => void;
  refreshing?: boolean;
  back?: () => void;
  logo?: boolean;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  let header: ReactNode = <View style={{ height: insets.top }} />;
  if (back)
    header = (
      <View style={[s.headerBack, { paddingTop: insets.top + 4 }]}>
        <Pressable onPress={back} hitSlop={8} style={s.backBtn} accessibilityRole="button" accessibilityLabel="Back">
          <Icon name="arrow-left" size={26} color={c.text} />
        </Pressable>
        <Txt v="h1" style={{ flex: 1, letterSpacing: -0.3 }} numberOfLines={1}>
          {title}
        </Txt>
        {right}
      </View>
    );
  else if (title)
    header = (
      <View style={[s.header, { paddingTop: insets.top + 4 }]}>
        {logo && <Monogram />}
        <Txt v="title" style={{ flex: 1 }} numberOfLines={1}>
          {title}
        </Txt>
        {right}
      </View>
    );
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      {header}
      {/* Apps are edge-to-edge on Android, so the window no longer shrinks for the keyboard: pad the body instead. */}
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      {scroll ? (
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 2, paddingBottom: 40, gap: 14 }}
          keyboardShouldPersistTaps="handled"
          refreshControl={onRefresh ? <Refresh onRefresh={onRefresh} refreshing={!!refreshing} /> : undefined}
        >
          {children}
        </ScrollView>
      ) : (
        children
      )}
      </KeyboardAvoidingView>
    </View>
  );
}

/** Themed RefreshControl. Forwards every prop: on Android the list is passed in as `children`. */
export function Refresh(p: RefreshControlProps) {
  const c = useColors();
  return <RefreshControl colors={[c.accent]} tintColor={c.accent} progressBackgroundColor={c.surface} {...p} />;
}

type BtnKind = 'primary' | 'in' | 'out' | 'soft' | 'ghost' | 'danger';

/**
 * primary: blue → cyan gradient on a 4dp lip that presses down. in / out: solid blue / coral on a lip.
 * soft: white secondary. ghost: outline. danger: coral outline. `done` turns it green with a check.
 */
export function Btn({
  label,
  onPress,
  kind = 'primary',
  icon,
  big,
  loading,
  disabled,
  done,
  style,
}: {
  label: string;
  onPress?: () => void;
  kind?: BtnKind;
  icon?: IconName;
  big?: boolean;
  loading?: boolean;
  disabled?: boolean;
  done?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useColors();
  const off = disabled || loading || done;
  const solid = (kind === 'primary' || kind === 'in' || kind === 'out') && !disabled && !done;
  const face: ViewStyle = disabled
    ? { backgroundColor: c.line }
    : done
      ? { backgroundColor: c.success }
      : {
          primary: { backgroundColor: c.accent, backgroundImage: GRADIENT },
          in: { backgroundColor: c.in },
          out: { backgroundColor: c.out },
          soft: { backgroundColor: c.surface, ...lift },
          ghost: { borderWidth: 1.5, borderColor: c.line },
          danger: { borderWidth: 1.5, borderColor: c.danger },
        }[kind];
  const fg = disabled ? c.muted : solid || done ? '#FFFFFF' : { primary: '#FFFFFF', in: '#FFFFFF', out: '#FFFFFF', soft: c.accent, ghost: c.text, danger: c.danger }[kind];
  const lip = kind === 'out' ? OUT_LIP : c.deep;
  return (
    <Pressable
      onPress={off ? undefined : onPress}
      disabled={!!disabled}
      accessibilityRole="button"
      accessibilityLabel={label || undefined}
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      style={({ pressed }) => [
        s.btn,
        big ? s.btnBig : null,
        face,
        solid && { boxShadow: `0px ${pressed && !off ? 1 : 4}px 0px ${lip}` },
        pressed && !off && { transform: solid ? [{ translateY: 3 }, { scale: 0.98 }] : [{ scale: 0.96 }] },
        style,
      ]}
    >
      {done ? (
        <CheckPop />
      ) : (
        <>
          {loading ? <Ring color={fg} /> : icon && <Icon name={icon} size={big ? 24 : 20} color={fg} />}
          {!!label && <Text style={[big ? s.btnTextBig : s.btnText, { color: fg }]}>{label}</Text>}
        </>
      )}
    </Pressable>
  );
}

/** The check that pops in when a Save turns green. */
function CheckPop() {
  const [a] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.spring(a, { toValue: 1, damping: 9, stiffness: 220, ...native }).start();
  }, [a]);
  return (
    <Animated.View
      style={{
        opacity: a.interpolate({ inputRange: [0, 0.4], outputRange: [0, 1], extrapolate: 'clamp' }),
        transform: [{ scale: a.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }) }, { rotate: a.interpolate({ inputRange: [0, 1], outputRange: ['-20deg', '0deg'] }) }],
      }}
    >
      <Icon name="check" size={32} color="#FFFFFF" />
    </Animated.View>
  );
}

export function IconBtn({ name, onPress, label, badge }: { name: IconName; onPress: () => void; label: string; badge?: number }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [s.iconBtn, { backgroundColor: c.surface }, lift, pressed && { transform: [{ scale: 0.94 }] }]}
    >
      <Icon name={name} size={22} color={c.accent} />
      {!!badge && (
        <View style={[s.dot, { backgroundColor: c.danger }]}>
          <Text style={[s.badgeText, { color: '#FFFFFF' }]}>{badge}</Text>
        </View>
      )}
    </Pressable>
  );
}

/** White surface, radius 20, the one soft shadow. Shrinks a little under the finger when tappable. */
export function Card({ children, style, onPress }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void }) {
  const c = useColors();
  const box = [s.card, { backgroundColor: c.surface }, lift, style];
  if (!onPress) return <View style={box}>{children}</View>;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [box, pressed && { transform: [{ scale: 0.98 }] }]}>
      {children}
    </Pressable>
  );
}

/** Pill chip. Selected: solid blue. `dot` shows a colour swatch before the label. */
export function Chip({
  label,
  selected,
  onPress,
  icon,
  iconColor,
  dot,
  logo,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: IconName;
  iconColor?: string;
  dot?: string;
  logo?: string;
}) {
  const c = useColors();
  const fg = selected ? c.onAccent : c.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      style={({ pressed }) => [s.chip, selected ? { backgroundColor: c.accent } : [{ backgroundColor: c.surface }, lift], pressed && { transform: [{ scale: 0.96 }] }]}
    >
      {logo ? (
        <Image source={logo} style={s.chipLogo} contentFit="cover" />
      ) : dot ? (
        <View style={[s.chipDot, { backgroundColor: dot, borderColor: c.line }]} />
      ) : icon ? (
        <Icon name={icon} size={18} color={iconColor ?? fg} />
      ) : null}
      <Text style={[s.chipText, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

/** A horizontally scrolling row of chips, with room below for their shadow. */
export function Chips({ children }: { children: ReactNode }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  );
}

export function Wrap({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{children}</View>;
}

/** Segmented control on a sunken track: the blue pill springs across to the chosen option. */
export function Segmented<K extends string>({
  options,
  value,
  onChange,
  big,
}: {
  options: { key: K; label: string }[];
  value: K;
  onChange: (key: K) => void;
  big?: boolean;
}) {
  const c = useColors();
  const [width, setWidth] = useState(0);
  const [x] = useState(() => new Animated.Value(0));
  const index = Math.max(0, options.findIndex((o) => o.key === value));
  const pill = width ? (width - 8) / options.length : 0;
  useEffect(() => {
    if (pill) Animated.spring(x, { toValue: index * pill, damping: 18, stiffness: 200, ...native }).start();
  }, [index, pill, x]);
  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={[s.seg, { backgroundColor: c.surface2 }]}>
      {pill > 0 && <Animated.View style={[s.segPill, { width: pill, backgroundColor: c.accent, transform: [{ translateX: x }] }]} />}
      {options.map((o) => (
        <Pressable key={o.key} onPress={() => onChange(o.key)} style={s.segBtn} accessibilityRole="button" accessibilityState={{ selected: o.key === value }}>
          <Text style={[s.segText, big && { fontSize: 15 }, { color: o.key === value ? c.onAccent : c.muted }]} numberOfLines={1}>
            {o.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

/** Sunken text field. Blue ring when focused, coral ring and a message under it on error. */
export function Field({
  label,
  required,
  error,
  icon,
  onClear,
  style,
  ...p
}: TextInputProps & { label?: string; required?: boolean; error?: string; icon?: IconName; onClear?: () => void }) {
  const c = useColors();
  const [focus, setFocus] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      {!!label && (
        <Text style={[s.fieldLabel, { color: c.muted }]}>
          {label}
          {required && <Text style={{ color: c.danger }}> *</Text>}
        </Text>
      )}
      <View style={[s.inputBox, { backgroundColor: c.surface2, borderColor: error ? c.danger : focus ? c.accent : 'transparent' }]}>
        {icon && <Icon name={icon} size={22} color={c.muted} />}
        <TextInput
          placeholderTextColor={c.muted}
          {...p}
          onFocus={(e) => (setFocus(true), p.onFocus?.(e))}
          onBlur={(e) => (setFocus(false), p.onBlur?.(e))}
          style={[s.input, { color: c.text }, style]}
        />
        {onClear && !!p.value && (
          <Pressable onPress={onClear} hitSlop={10} accessibilityRole="button" accessibilityLabel="Clear">
            <Icon name="close" size={20} color={c.muted} />
          </Pressable>
        )}
      </View>
      {!!error && (
        <Rise style={s.errRow}>
          <Icon name="alert-circle" size={16} color={c.danger} />
          <Text style={[s.errText, { color: c.danger }]}>{error}</Text>
        </Rise>
      )}
    </View>
  );
}

/** An on/off switch with its label and a hint; the whole row is the button. */
export function Toggle({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  const c = useColors();
  return (
    <Pressable onPress={() => onChange(!value)} accessibilityRole="switch" accessibilityLabel={label} aria-checked={value} style={s.toggle}>
      <View style={{ flex: 1 }}>
        <Txt v="strong">{label}</Txt>
        {!!hint && (
          <Txt v="small" c="muted">
            {hint}
          </Txt>
        )}
      </View>
      <View pointerEvents="none">
        <Switch value={value} trackColor={{ true: c.accent, false: c.line }} thumbColor="#FFFFFF" importantForAccessibility="no" {...(Platform.OS === 'web' && { activeThumbColor: '#FFFFFF' })} />
      </View>
    </Pressable>
  );
}

/** A menu row on a card: icon, label with a hint, and a chevron (or `right`). */
export function MenuRow({ icon, label, hint, onPress, right, last }: { icon: IconName; label: string; hint?: string; onPress: () => void; right?: ReactNode; last?: boolean }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [s.menuRow, !last && { borderBottomWidth: 1, borderBottomColor: c.line }, pressed && { opacity: 0.6 }]}>
      <Icon name={icon} size={24} color={c.accent} />
      <View style={{ flex: 1 }}>
        <Txt v="strong">{label}</Txt>
        {!!hint && (
          <Txt v="small" c="muted">
            {hint}
          </Txt>
        )}
      </View>
      {right ?? <Icon name="chevron-right" size={20} color={c.muted} />}
    </Pressable>
  );
}

/**
 * low: coral tag that pulses (LOW). pill: coral pill (≤ 12). soft: blue text on canvas (roles, Pending). ok: green.
 */
export function Badge({ label, kind = 'low' }: { label: string; kind?: 'low' | 'pill' | 'soft' | 'ok' }) {
  const c = useColors();
  const pulse = usePulse();
  if (kind === 'soft')
    return (
      <View style={[s.badgeSoft, { backgroundColor: c.bg }]}>
        <Text style={[s.badgeSoftText, { color: c.accent }]}>{label}</Text>
      </View>
    );
  return (
    <Animated.View style={[kind === 'pill' ? s.pill : s.badge, { backgroundColor: kind === 'ok' ? c.success : c.danger }, kind === 'low' && { opacity: pulse }]}>
      <Text style={[s.badgeText, { color: '#FFFFFF' }]}>{label}</Text>
    </Animated.View>
  );
}

export function Banner({ text, icon = 'cloud-off-outline', onPress }: { text: string; icon?: IconName; onPress?: () => void }) {
  const c = useColors();
  const tone = icon.startsWith('alert') ? c.danger : c.accent;
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={[s.banner, { backgroundColor: c.surface2 }]}>
      <Icon name={icon} size={20} color={tone} />
      <Txt v="label" style={{ flex: 1 }}>
        {text}
      </Txt>
      {onPress && <Icon name="chevron-right" size={20} color={c.muted} />}
    </Pressable>
  );
}

/** Square photo well on the sunken colour: the whole photo, never cropped. */
/** `crossfade`: a new uri fades in over the old photo instead of starting from blank (slideshows). `icon`: shown when there is no photo. */
export function Thumb({ uri, size, radius: r, crossfade, icon = 'package-variant' }: { uri?: string | null; size: number | '100%'; radius?: number; crossfade?: boolean; icon?: IconName }) {
  const c = useColors();
  const rr = r ?? (typeof size === 'number' ? Math.round(size * 0.28) : radius.lg);
  // A photo sits on white (most product shots have a white background), so wide and tall photos make the same even tile.
  const box = { width: size, height: size === '100%' ? undefined : size, aspectRatio: size === '100%' ? 1 : undefined, borderRadius: rr, backgroundColor: uri ? '#FFFFFF' : c.surface2 };
  if (!uri)
    return (
      <View style={[box, s.center]}>
        <Icon name={icon} size={typeof size === 'number' ? size * 0.46 : 72} color={c.accent} style={{ opacity: 0.6 }} />
      </View>
    );
  return (
    <View style={[box, { overflow: 'hidden' }]}>
      <Image source={uri} style={StyleSheet.absoluteFill} contentFit="contain" transition={crossfade ? 300 : 200} cachePolicy="memory-disk" recyclingKey={crossfade ? undefined : uri} />
    </View>
  );
}

/** Tap-to-open photo: square Thumb in the page, the whole photo full screen on tap. */
export function PhotoZoom({ uri, radius: r }: { uri: string; radius?: number }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="imagebutton">
        <Thumb uri={uri} size="100%" radius={r} />
        <View style={s.zoomHint}>
          <Icon name="arrow-expand" size={18} color="#FFF" />
        </View>
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={s.zoomBg} onPress={() => setOpen(false)}>
          <Image source={uri} style={{ width: '100%', height: '100%' }} contentFit="contain" />
          <View style={[s.zoomHint, { top: 40, right: 16, bottom: undefined }]}>
            <Icon name="close" size={22} color="#FFF" />
          </View>
        </Pressable>
      </Modal>
    </>
  );
}

/** Round icon "orb". With `bounce` it hops 5dp once, 300 ms after it appears. */
export function Orb({ icon, color, size = 44, bg, bounce = true }: { icon: IconName; color?: string; size?: number; bg?: string; bounce?: boolean }) {
  const c = useColors();
  const [a] = useState(() => new Animated.Value(bounce ? 0 : 1));
  useEffect(() => {
    if (bounce) Animated.timing(a, { toValue: 1, duration: 700, delay: 300, easing: Easing.linear, ...native }).start();
  }, [a, bounce]);
  const translateY = a.interpolate({ inputRange: [0, 0.35, 0.7, 1], outputRange: [0, -5, 1, 0] });
  return (
    <Animated.View style={[s.center, { width: size, height: size, borderRadius: size / 2, backgroundColor: bg ?? c.bg, transform: [{ translateY }] }]}>
      <Icon name={icon} size={Math.round(size * 0.48)} color={color ?? c.accent} />
    </Animated.View>
  );
}

export function Empty({ icon = 'package-variant', title, text }: { icon?: IconName; title?: string; text: string }) {
  const c = useColors();
  return (
    <Rise style={{ alignItems: 'center', paddingVertical: 40, paddingHorizontal: 32, gap: 12 }}>
      <Orb icon={icon} size={84} color={c.muted} bg={c.surface2} bounce={false} />
      {!!title && (
        <Txt v="h2" style={{ textAlign: 'center' }}>
          {title}
        </Txt>
      )}
      <Txt c="muted" style={{ textAlign: 'center', fontSize: 14, lineHeight: 20 }}>
        {text}
      </Txt>
    </Rise>
  );
}

/** Bottom sheet: scrim fades in, the panel springs up from the bottom. */
export function Sheet({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title?: string; children: ReactNode }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [y] = useState(() => new Animated.Value(700));
  useEffect(() => {
    if (visible) {
      y.setValue(700);
      Animated.spring(y, { toValue: 0, damping: 20, stiffness: 180, ...native }).start();
    }
  }, [visible, y]);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]} onPress={onClose} accessibilityLabel="Close" />
        <View style={{ flex: 1 }} pointerEvents="box-none" />
        <Animated.View style={[s.sheet, { backgroundColor: c.bg, paddingBottom: insets.bottom + 20, transform: [{ translateY: y }], maxHeight: '90%' }]}>
          <View style={[s.grab, { backgroundColor: c.line }]} />
          {title && (
            <Txt v="h2" style={{ fontSize: 19, marginBottom: 14, paddingTop: 4 }}>
              {title}
            </Txt>
          )}
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 14 }} bounces={false}>
            {children}
          </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Placeholder block for loading lists: sunken, pulsing. */
export function Skeleton({ h, w = '100%', r = radius.md }: { h: number; w?: number | `${number}%`; r?: number }) {
  const c = useColors();
  const pulse = usePulse();
  return <Animated.View style={{ height: h, width: w, borderRadius: r, backgroundColor: c.surface2, opacity: pulse }} />;
}

/** 0 → 1 over `ms`, again and again, for as long as the component lives. */
function useSpin(ms: number) {
  const [t] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(t, { toValue: 1, duration: ms, easing: Easing.linear, ...native }));
    loop.start();
    return () => loop.stop();
  }, [t, ms]);
  return t.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
}

/** A 270° arc whose tail fades out, like a conic gradient: the moving part of every spinner. */
function Arc({ size, stroke, color }: { size: number; stroke: number; color: string }) {
  const r = size / 2 - stroke / 2;
  const at = (deg: number) => {
    const a = ((deg - 90) * Math.PI) / 180;
    return `${size / 2 + r * Math.cos(a)} ${size / 2 + r * Math.sin(a)}`;
  };
  const N = 18; // 15° slices, each a little more solid than the last
  return (
    <Svg width={size} height={size}>
      {Array.from({ length: N }, (_, i) => (
        <Path
          key={i}
          d={`M ${at(i * 15)} A ${r} ${r} 0 0 1 ${at(i * 15 + 16)}`}
          stroke={color}
          strokeOpacity={(i + 1) / N}
          strokeWidth={stroke}
          strokeLinecap={i === N - 1 ? 'round' : 'butt'}
          fill="none"
        />
      ))}
    </Svg>
  );
}

/** Small turning ring: the spinner inside buttons (22 dp). */
export function Ring({ size = 22, color = '#FFFFFF' }: { size?: number; color?: string }) {
  const rotate = useSpin(800);
  return (
    <Animated.View style={{ width: size, height: size, transform: [{ rotate }] }}>
      <Arc size={size} stroke={3} color={color} />
    </Animated.View>
  );
}

/** Brand spinner: a blue ring turning round the 3D logo coin, which flips on its own slower beat (72 dp: list and page loads). */
export function Spinner({ size = 72, label }: { size?: number; label?: string }) {
  const c = useColors();
  const rotate = useSpin(900);
  const [turn] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const flip = Animated.loop(
      Animated.sequence([Animated.timing(turn, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.cubic), ...native }), Animated.delay(450)]),
    );
    flip.start();
    return () => flip.stop();
  }, [turn]);
  return (
    <View style={{ alignItems: 'center', gap: 12 }} accessibilityRole="progressbar" accessibilityLabel={label}>
      <View style={{ width: size, height: size }}>
        <View style={[StyleSheet.absoluteFill, { borderRadius: size / 2, backgroundColor: c.surface }]} />
        <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ rotate }] }]}>
          <Arc size={size} stroke={6} color={c.accent} />
        </Animated.View>
        <View style={[StyleSheet.absoluteFill, s.center]}>
          <LogoCoin size={Math.round(size * 0.76)} turn={turn} />
        </View>
      </View>
      {!!label && (
        <Txt v="label" c="muted">
          {label}
        </Txt>
      )}
    </View>
  );
}

/**
 * Loading over a placeholder of what is coming: the placeholder goes soft behind a light veil, with the brand
 * spinner on top. Blur works on Android 12+ and web; elsewhere the veil alone does the job.
 */
export function LoadingVeil({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <View>
      <View style={{ filter: 'blur(5px)' }}>{children}</View>
      <View style={[StyleSheet.absoluteFill, s.center, { backgroundColor: 'rgba(244,239,233,0.5)' }]}>
        <Spinner label={label} />
      </View>
    </View>
  );
}

/**
 * The brand spinner on a card over the dimmed screen while a tap's work runs (saving, uploading, signing in).
 * It waits 250 ms first, so quick actions do not flash it, and it blocks a second tap while it shows.
 */
export function BusyVeil({ visible, label }: { visible: boolean; label?: string }) {
  const c = useColors();
  const [late, setLate] = useState(false);
  const [a] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(() => setLate(true), 250);
    return () => {
      clearTimeout(timer);
      setLate(false);
    };
  }, [visible]);
  const shown = visible && late;
  useEffect(() => {
    if (!shown) return;
    a.setValue(0);
    Animated.spring(a, { toValue: 1, damping: 14, stiffness: 180, ...native }).start();
  }, [shown, a]);
  return (
    <Modal visible={shown} transparent animationType="fade" statusBarTranslucent onRequestClose={() => undefined}>
      <View style={[s.center, { flex: 1, backgroundColor: 'rgba(28,25,23,0.3)' }]}>
        <Animated.View
          style={[s.veilCard, { backgroundColor: c.surface }, lift, { opacity: a, transform: [{ scale: a.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }] }]}
        >
          <Spinner label={label} />
        </Animated.View>
      </View>
    </Modal>
  );
}

/** Full-screen loading state: the brand spinner. */
export function Loading({ label }: { label?: string }) {
  const c = useColors();
  const t = useT();
  return (
    <View style={[s.center, { flex: 1, backgroundColor: c.bg }]}>
      <Spinner label={label ?? t('loading')} />
    </View>
  );
}

/** Animated number that counts up to its value (600 ms, cubic out). */
export function CountUp({ value, prefix = '', v = 'h1', c }: { value: number; prefix?: string; v?: TxtProps['v']; c?: TxtProps['c'] }) {
  const [a] = useState(() => new Animated.Value(0));
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const id = a.addListener(({ value: x }) => setShown(x));
    Animated.timing(a, { toValue: value, duration: 600, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
    return () => a.removeListener(id);
  }, [a, value]);
  const whole = Number.isInteger(value);
  return (
    <Txt v={v} c={c} style={{ fontVariant: ['tabular-nums'] }}>
      {prefix}
      {fmt(whole ? Math.round(shown) : Math.round(shown * 100) / 100)}
    </Txt>
  );
}

/** A share bar on a sunken track that grows from the left (sheet rows). Gradient unless `color` is given. */
export function Bar({ pct, color, delay = 0 }: { pct: number; color?: string; delay?: number }) {
  const c = useColors();
  const [a] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(a, { toValue: 1, duration: 500, delay, easing: OUT, ...native }).start();
  }, [a, delay]);
  return (
    <View style={[s.track, { backgroundColor: c.surface2 }]}>
      <Animated.View
        style={[
          s.fill,
          { width: `${Math.max(1.5, Math.min(100, pct))}%`, transformOrigin: 'left', transform: [{ scaleX: a }] },
          color ? { backgroundColor: color } : { backgroundColor: c.accent, backgroundImage: GRADIENT },
        ]}
      />
    </View>
  );
}

// Confetti round the success check.
const BITS = Array.from({ length: 12 }, (_, n) => ({ ang: (n / 12) * Math.PI * 2 + 0.3, d: n % 3 === 0 ? 14 : 9, tone: n % 3 }));

/** Big check that pops over the screen after a successful entry, throwing out dots. Change `k` to play it. */
export function SuccessBurst({ k, color, label }: { k: number; color: string; label?: string }) {
  const c = useColors();
  const [a] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!k) return;
    a.setValue(0);
    Animated.sequence([
      Animated.spring(a, { toValue: 1, damping: 9, stiffness: 160, ...native }),
      Animated.delay(550),
      Animated.timing(a, { toValue: 2, duration: 260, ...native }),
    ]).start();
  }, [k, a]);
  if (!k) return null;
  const scale = a.interpolate({ inputRange: [0, 1, 2], outputRange: [0.3, 1, 1.15] });
  const opacity = a.interpolate({ inputRange: [0, 0.3, 1, 2], outputRange: [0, 1, 1, 0] });
  const tones = [color, c.accent2, c.accent];
  return (
    <Animated.View style={[StyleSheet.absoluteFill, s.center, { opacity, pointerEvents: 'none' }]}>
      {BITS.map((b, n) => {
        const dist = a.interpolate({ inputRange: [0, 1, 2], outputRange: [0, 112, 150] });
        return (
          <Animated.View
            key={n}
            style={{
              position: 'absolute',
              width: b.d,
              height: b.d,
              borderRadius: b.d / 2,
              backgroundColor: tones[b.tone],
              opacity: a.interpolate({ inputRange: [0, 0.2, 1.4, 2], outputRange: [0, 1, 1, 0] }),
              transform: [{ translateX: Animated.multiply(dist, Math.cos(b.ang)) }, { translateY: Animated.multiply(dist, Math.sin(b.ang)) }],
            }}
          />
        );
      })}
      <Animated.View style={[s.burst, { backgroundColor: color, transform: [{ scale }] }]}>
        <Icon name="check" size={72} color="#FFFFFF" />
      </Animated.View>
      {label && (
        <Animated.View style={{ transform: [{ scale }], marginTop: 14 }}>
          <View style={[s.burstLabel, { backgroundColor: color }]}>
            <Txt v="h2" style={{ color: '#FFFFFF' }}>
              {label}
            </Txt>
          </View>
        </Animated.View>
      )}
    </Animated.View>
  );
}

/**
 * Row entry: fades in and rises 8 dp (250 ms). `i` staggers a list by 40 ms; only the first 10 wait,
 * so rows that scroll into view later come in at once.
 */
export function Rise({ i = 0, children, style }: { i?: number; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const [a] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(a, { toValue: 1, duration: 250, delay: i < 10 ? i * 40 : 0, easing: OUT, ...native }).start();
  }, [a, i]);
  const translateY = a.interpolate({ inputRange: [0, 1], outputRange: [8, 0] });
  return <Animated.View style={[style, { opacity: a, transform: [{ translateY }] }]}>{children}</Animated.View>;
}

const s = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingBottom: 14, gap: 12 },
  headerBack: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingBottom: 8, gap: 4 },
  backBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  zoomHint: { position: 'absolute', right: 12, bottom: 12, width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
  zoomBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.94)' },
  btn: { minHeight: 52, borderRadius: 18, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  btnBig: { minHeight: 56, borderRadius: radius.lg },
  btnText: { fontSize: 15, lineHeight: 20, fontFamily: font.semibold },
  btnTextBig: { fontSize: 17, lineHeight: 22, fontFamily: font.semibold },
  iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  dot: { position: 'absolute', top: -4, right: -4, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center' },
  card: { borderRadius: radius.lg, padding: 16 },
  chip: { height: 40, paddingHorizontal: 16, borderRadius: 999, flexDirection: 'row', alignItems: 'center', gap: 8 },
  chipText: { fontSize: 14, lineHeight: 20, fontFamily: font.medium },
  chipDot: { width: 14, height: 14, borderRadius: 7, borderWidth: 1 },
  chipLogo: { width: 22, height: 22, borderRadius: 6 },
  chips: { gap: 8, paddingHorizontal: 20, paddingTop: 2, paddingBottom: 12 },
  veilCard: { minWidth: 168, paddingVertical: 26, paddingHorizontal: 30, borderRadius: 28, alignItems: 'center' },
  seg: { flexDirection: 'row', padding: 4, borderRadius: radius.md },
  segPill: { position: 'absolute', top: 4, left: 4, height: 40, borderRadius: radius.sm },
  segBtn: { flex: 1, height: 40, alignItems: 'center', justifyContent: 'center' },
  segText: { fontSize: 13, fontFamily: font.semibold },
  fieldLabel: { fontSize: 13, lineHeight: 18, fontFamily: font.regular },
  inputBox: { minHeight: 52, borderRadius: radius.md, borderWidth: 1.5, paddingHorizontal: 15, flexDirection: 'row', alignItems: 'center', gap: 10 },
  input: { flex: 1, minWidth: 0, alignSelf: 'stretch', fontSize: 15, fontFamily: font.regular, paddingVertical: 12 },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 66, paddingVertical: 10 },
  errRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  errText: { fontSize: 12, lineHeight: 16, fontFamily: font.regular },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.xs, alignSelf: 'flex-start' },
  pill: { paddingHorizontal: 8, paddingVertical: 1, borderRadius: 999, alignSelf: 'flex-end' },
  badgeText: { fontSize: 11, lineHeight: 14, fontFamily: font.semibold, letterSpacing: 0.5 },
  badgeSoft: { paddingHorizontal: 10, paddingVertical: 2, borderRadius: radius.xs, alignSelf: 'flex-start' },
  badgeSoftText: { fontSize: 12, lineHeight: 17, fontFamily: font.medium },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 12, borderRadius: radius.md },
  sheet: { borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingHorizontal: 20, paddingTop: 10 },
  grab: { width: 44, height: 5, borderRadius: 3, alignSelf: 'center', marginBottom: 10 },
  track: { height: 8, borderRadius: 999, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 999 },
  burst: { width: 140, height: 140, borderRadius: 70, alignItems: 'center', justifyContent: 'center', elevation: 12 },
  burstLabel: { paddingHorizontal: 18, paddingVertical: 8, borderRadius: 20 },
});
