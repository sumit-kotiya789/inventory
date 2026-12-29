import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, FlatList, Modal, PanResponder, Pressable, StyleSheet, useWindowDimensions, View, type GestureResponderEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Shop, ShowItem } from '../lib/api';
import { useT } from '../lib/i18n';
import { closePeek, usePeek, useShowcase, type Spot } from '../lib/showcase';
import { font, radius, useColors } from '../lib/theme';
import { ContactBtns, Dots, facts, Pill, priceText, RoundBtn, ShowPhoto } from './showcase';
import { fmt, Icon, Txt } from './ui';

const native = { useNativeDriver: true } as const;
const INFO = 250; // room kept for the panel under the photo, so the photo does not move while the panel is measured

/** The popup of the showcase: the tapped photo grows out of its card. Mounted once, in the root layout. */
export function Peek() {
  const id = usePeek((s) => s.id);
  const from = usePeek((s) => s.from);
  const { data, names, shop } = useShowcase();
  const item = id === null ? undefined : data?.items.find((i) => i.id === id);
  return item ? <Popup key={item.id} item={item} section={names.get(item.section_id) ?? ''} shop={shop} from={from} /> : null;
}

function Popup({ item, section, shop, from }: { item: ShowItem; section: string; shop: Shop; from: Spot | null }) {
  const t = useT();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const win = useWindowDimensions();
  const [room, setRoom] = useState({ width: win.width, height: win.height });
  const [open] = useState(() => new Animated.Value(0));
  const [at, setAt] = useState(0);
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((still) => {
      if (!live) return;
      if (still) open.setValue(1);
      else Animated.spring(open, { toValue: 1, damping: 22, stiffness: 230, mass: 0.9, ...native }).start();
    });
    return () => {
      live = false;
    };
  }, [open]);

  const close = (then?: () => void) =>
    Animated.timing(open, { toValue: 0, duration: 190, easing: Easing.in(Easing.quad), ...native }).start(() => {
      closePeek();
      then?.();
    });

  const w = Math.min(room.width - 32, 440);
  const h = Math.min(w, room.height * 0.5);
  const left = (room.width - w) / 2;
  const top = Math.max(insets.top + 12, (room.height - h - 10 - INFO) / 2);
  const grow = {
    x: from ? from.x + from.width / 2 - (left + w / 2) : 0,
    y: from ? from.y + from.height / 2 - (top + h / 2) : 24,
    s: from ? Math.min(from.width / w, from.height / h) : 0.92,
  };
  const to = (a: number, b: number) => open.interpolate({ inputRange: [0, 1], outputRange: [a, b] });
  const shown = open.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: 'clamp' });
  const late = open.interpolate({ inputRange: [0.45, 1], outputRange: [0, 1], extrapolate: 'clamp' });
  const price = priceText(item);
  const line = facts(item);
  const count = item.qty != null && item.unit ? t('inStockNow', { n: `${fmt(item.qty)} ${t(`u_${item.unit}`)}` }) : t('available');

  return (
    <Modal visible transparent animationType="none" onRequestClose={() => close()} statusBarTranslucent navigationBarTranslucent>
      <View style={{ flex: 1 }} accessibilityViewIsModal onLayout={(e) => setRoom({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(9,30,37,0.78)', opacity: shown }]}>
          <Pressable style={{ flex: 1 }} onPress={() => close()} accessible={false} />
        </Animated.View>

        <Animated.View
          style={[st.photo, { left, top, width: w, height: h, transform: [{ translateX: to(grow.x, 0) }, { translateY: to(grow.y, 0) }, { scale: to(grow.s, 1) }] }]}
        >
          {item.photos.length ? (
            <FlatList
              data={item.photos}
              horizontal
              pagingEnabled
              scrollEnabled={!zoomed}
              showsHorizontalScrollIndicator={false}
              keyExtractor={(p) => p.url}
              onScroll={(e) => setAt(Math.round(e.nativeEvent.contentOffset.x / w))}
              scrollEventThrottle={32}
              renderItem={({ item: p }) => (
                <ZoomPhoto key={`${w}x${top}`} url={p.card?.url ?? p.url} thumb={p.card ? undefined : p.thumb_url} label={item.name} w={w} h={h} cx={left + w / 2} cy={top + h / 2} onZoom={setZoomed} />
              )}
            />
          ) : (
            <>
              <ShowPhoto item={item} section={section} size={h} r={0} />
              <Txt v="small" c="gold" style={st.art}>
                {t('sampleArt')}
              </Txt>
            </>
          )}
          {!zoomed && <Dots n={item.photos.length} at={at} bottom={16} />}
          <Animated.View style={[st.x, { opacity: late }]}>
            <RoundBtn icon="close" label={t('close')} onPress={() => close()} />
          </Animated.View>
        </Animated.View>

        <Animated.View
          style={[st.info, { left, top: top + h + 10, width: w, backgroundColor: c.surface, opacity: late, transform: [{ translateY: late.interpolate({ inputRange: [0, 1], outputRange: [22, 0] }) }] }]}
        >
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 12 }}>
            <Txt accessibilityRole="header" numberOfLines={2} style={{ flex: 1, fontFamily: font.display, fontSize: 24, lineHeight: 33 }}>
              {item.name}
            </Txt>
            {!!price && <Txt style={{ fontFamily: font.semibold, fontSize: 20, lineHeight: 28, fontVariant: ['tabular-nums'] }}>{price}</Txt>}
          </View>
          {!!line && (
            <Txt c="muted" numberOfLines={1}>
              {line}
            </Txt>
          )}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 12 }}>
            <Icon name={item.available ? 'check-circle' : 'clock-outline'} size={18} color={item.available ? c.success : c.muted} />
            <Txt v="label" c={item.available ? 'text' : 'muted'}>
              {item.available ? count : t('outNow')}
            </Txt>
          </View>
          <View style={{ gap: 10 }}>
            <ContactBtns shop={shop} item={item.name} />
            <Pill icon="text-box-outline" label={t('seeDetails')} solid={!shop.whatsapp && !shop.phone} onPress={() => close(() => router.push({ pathname: '/box/[id]', params: { id: String(item.id) } }))} />
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

type ZoomBox = { w: number; h: number; cx: number; cy: number; onZoom: (on: boolean) => void };

/** Pinch, drag and double tap for one photo of size w × h whose centre is at (cx, cy) on the screen. */
function makeZoom({ w, h, cx, cy, onZoom }: ZoomBox) {
  const v = { s: new Animated.Value(1), x: new Animated.Value(0), y: new Animated.Value(0) };
  let now = { s: 1, x: 0, y: 0 };
  let grip: { n: number; x: number; y: number; d: number; from: typeof now } | null = null; // where the fingers took hold
  let lastTap = 0;

  const put = (s: number, x: number, y: number, glide?: boolean) => {
    const k = Math.min(4, Math.max(1, s));
    const mx = ((k - 1) * w) / 2; // the photo never leaves its frame
    const my = ((k - 1) * h) / 2;
    const next = { s: k, x: Math.min(mx, Math.max(-mx, x)), y: Math.min(my, Math.max(-my, y)) };
    if (next.s > 1 !== now.s > 1) onZoom(next.s > 1);
    now = next;
    for (const key of ['s', 'x', 'y'] as const) {
      if (glide) Animated.spring(v[key], { toValue: next[key], damping: 24, stiffness: 240, ...native }).start();
      else v[key].setValue(next[key]);
    }
  };
  /** Scale to s, keeping the point that was at (fx, fy) under (tx, ty). */
  const around = (from: typeof now, s: number, fx: number, fy: number, tx: number, ty: number, glide?: boolean) => {
    const k = Math.min(4, Math.max(1, s)) / from.s;
    put(from.s * k, tx - (fx - from.x) * k, ty - (fy - from.y) * k, glide);
  };
  const toggle = (x = 0, y = 0) => (now.s > 1 ? put(1, 0, 0, true) : around(now, 2.5, x, y, x, y, true));
  const move = (e: GestureResponderEvent) => {
    const f = e.nativeEvent.touches;
    if (!f.length) return;
    const two = f.length > 1;
    const x = (two ? (f[0].pageX + f[1].pageX) / 2 : f[0].pageX) - cx;
    const y = (two ? (f[0].pageY + f[1].pageY) / 2 : f[0].pageY) - cy;
    const d = two ? Math.hypot(f[0].pageX - f[1].pageX, f[0].pageY - f[1].pageY) : 1;
    if (!grip || grip.n !== f.length) grip = { n: f.length, x, y, d: d || 1, from: now };
    else around(grip.from, two ? (grip.from.s * d) / grip.d : grip.from.s, grip.x, grip.y, x, y);
  };
  const end = () => {
    grip = null;
    if (now.s < 1.08) put(1, 0, 0, true);
  };
  const pan = PanResponder.create({
    // One finger at normal size is left to the row of photos; two fingers, or a drag on a zoomed photo, are ours.
    onStartShouldSetPanResponderCapture: (e) => e.nativeEvent.touches.length > 1,
    onMoveShouldSetPanResponderCapture: (e, g) => e.nativeEvent.touches.length > 1 || (now.s > 1 && Math.hypot(g.dx, g.dy) > 4),
    onPanResponderGrant: (e) => {
      grip = null;
      move(e);
    },
    onPanResponderMove: move,
    onPanResponderRelease: end,
    onPanResponderTerminate: end,
    onPanResponderTerminationRequest: () => false,
    onShouldBlockNativeResponder: () => true,
  });
  const tap = (e: GestureResponderEvent) => {
    const t = Date.now();
    if (t - lastTap < 300) {
      lastTap = 0;
      toggle(e.nativeEvent.pageX - cx, e.nativeEvent.pageY - cy);
    } else lastTap = t;
  };
  return { v, handlers: pan.panHandlers, tap, toggle };
}

function ZoomPhoto({ url, thumb, label, w, h, cx, cy, onZoom }: { url: string; thumb?: string; label: string } & ZoomBox) {
  const t = useT();
  const [big, setBig] = useState(false);
  const [zoom] = useState(() =>
    makeZoom({
      w,
      h,
      cx,
      cy,
      onZoom: (on) => {
        setBig(on);
        onZoom(on);
      },
    }),
  );
  return (
    <View style={{ width: w, height: h, overflow: 'hidden' }} {...zoom.handlers}>
      <Pressable onPress={zoom.tap} style={{ flex: 1 }} accessibilityRole="image" accessibilityLabel={label}>
        <Animated.View style={[StyleSheet.absoluteFill, { padding: 18, transform: [{ translateX: zoom.v.x }, { translateY: zoom.v.y }, { scale: zoom.v.s }] }]}>
          <Image source={url} placeholder={thumb ? { uri: thumb } : undefined} placeholderContentFit="contain" style={{ flex: 1 }} contentFit="contain" transition={150} cachePolicy="memory-disk" />
        </Animated.View>
      </Pressable>
      <View style={st.plus}>
        <RoundBtn icon={big ? 'magnify-minus-outline' : 'magnify-plus-outline'} label={big ? t('zoomOut') : t('zoomIn')} onPress={() => zoom.toggle()} />
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  photo: { position: 'absolute', borderRadius: radius.xl, overflow: 'hidden', backgroundColor: '#FFFFFF' },
  info: { position: 'absolute', borderRadius: radius.xl, padding: 20, gap: 4 },
  art: { position: 'absolute', left: 0, right: 0, bottom: 14, textAlign: 'center' },
  x: { position: 'absolute', top: 12, right: 12 },
  plus: { position: 'absolute', right: 12, bottom: 12 },
});
