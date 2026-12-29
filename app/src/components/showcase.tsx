import { Image } from 'expo-image';
import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { FlatList, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Ellipse, Path, Polygon, Rect } from 'react-native-svg';

import type { Shop, ShowItem } from '../lib/api';
import { useT } from '../lib/i18n';
import { openCall, openPeek, openWhatsapp } from '../lib/showcase';
import { font, lift, radius, swatch, useColors } from '../lib/theme';
import { fmt, Icon, PhotoZoom, Txt, type IconName } from './ui';

// Pieces of the customer showcase (home, shelf and box pages). Same v4 palette as the rest of the app, set quieter:
// serif headlines, photos on white, and gold only in small details.

// ---------- drawings, for items that have no photo yet ----------

type Art = 'box' | 'hamper' | 'tray' | 'jar';
const artFor = (section: string): Art => (/hamper|gift/i.test(section) ? 'hamper' : /thali|tray/i.test(section) ? 'tray' : /jar/i.test(section) ? 'jar' : 'box');

const JEWEL = ['#7B1E2B', '#0F5C70', '#5B2A57', '#2E5D43', '#1E3A8A', '#9A5B1E'];
/** The item's own colour when it (or its name) says one, else one of six that stays the same for that item. */
function artColor(item: Pick<ShowItem, 'id' | 'name' | 'color'>) {
  const named = [item.color, ...item.name.split(/[^A-Za-z]+/)].map((w) => swatch(w)).find(Boolean);
  return named && named !== '#FFFFFF' ? named : JEWEL[item.id % JEWEL.length];
}

const RIBBON = '#E6BE62';
const RIBBON_DARK = '#C08F2E';

function Drawing({ art, color, size }: { art: Art; color: string; size: number }) {
  const shade = (points: string, o: number, ink = '#000000') => <Polygon points={points} fill={ink} fillOpacity={o} />;
  return (
    <Svg width={size} height={size} viewBox="0 0 120 120">
      <Ellipse cx={60} cy={108} rx={44} ry={6} fill="#6E5032" fillOpacity={0.16} />
      {art === 'box' && (
        <>
          <Polygon points="20,54 60,72 100,54 100,88 60,106 20,88" fill={color} />
          {shade('60,72 100,54 100,88 60,106', 0.22)}
          <Polygon points="34,60 42,64 42,98 34,94" fill={RIBBON} />
          <Polygon points="86,60 78,64 78,98 86,94" fill={RIBBON_DARK} />
          <Polygon points="16,42 60,62 104,42 104,54 60,74 16,54" fill={color} />
          {shade('60,62 104,42 104,54 60,74', 0.26)}
          {shade('20,56 60,74 100,56 100,59 60,77 20,59', 0.22)}
          <Polygon points="16,42 60,22 104,42 60,62" fill={color} />
          {shade('16,42 60,22 104,42 60,62', 0.16, '#FFFFFF')}
          <Polygon points="34,50.2 42,53.8 42,65.8 34,62.2" fill={RIBBON} />
          <Polygon points="86,50.2 78,53.8 78,65.8 86,62.2" fill={RIBBON_DARK} />
          <Polygon points="34,50.2 42,53.8 86,33.8 78,30.2" fill={RIBBON} />
          <Polygon points="34,33.8 42,30.2 86,50.2 78,53.8" fill={RIBBON} />
          <Path d="M60 42 C50 20 30 24 38 36 C43 43 53 44 60 42 Z" fill={RIBBON} stroke={RIBBON_DARK} strokeWidth={1.4} />
          <Path d="M60 42 C70 20 90 24 82 36 C77 43 67 44 60 42 Z" fill={RIBBON} stroke={RIBBON_DARK} strokeWidth={1.4} />
          <Ellipse cx={60} cy={41} rx={5.5} ry={4.5} fill={RIBBON_DARK} />
        </>
      )}
      {art === 'hamper' && (
        <>
          <Path d="M28 62 C28 8 92 8 92 62" fill="none" stroke="#9C6B34" strokeWidth={5} />
          <Rect x={34} y={42} width={24} height={26} rx={3} fill={color} />
          <Rect x={43} y={42} width={5} height={26} fill={RIBBON} />
          <Rect x={62} y={36} width={24} height={32} rx={3} fill="#0F5C70" />
          <Rect x={62} y={48} width={24} height={5} fill={RIBBON} />
          <Circle cx={60} cy={58} r={9} fill={RIBBON} />
          <Path d="M20 62 H100 L91 104 Q90 107 86 107 H34 Q30 107 29 104 Z" fill="#B98A4E" />
          {[72, 83, 94].map((y) => (
            <Path key={y} d={`M${22 + (y - 62) * 0.22} ${y} H${98 - (y - 62) * 0.22}`} stroke="#8E6430" strokeWidth={2} strokeDasharray="8 5" />
          ))}
          <Rect x={16} y={58} width={88} height={9} rx={4.5} fill="#9C6B34" />
        </>
      )}
      {art === 'tray' && (
        <>
          <Ellipse cx={60} cy={76} rx={50} ry={27} fill={RIBBON_DARK} />
          <Ellipse cx={60} cy={71} rx={50} ry={27} fill={RIBBON} />
          <Ellipse cx={60} cy={71} rx={42} ry={21} fill="#F6E3B4" />
          {[
            [60, 58],
            [36, 68],
            [84, 68],
            [46, 82],
            [74, 82],
          ].map(([x, y], i) => (
            <Ellipse key={i} cx={x} cy={y} rx={10.5} ry={6} fill={i ? '#D8A548' : color} fillOpacity={i ? 0.75 : 1} />
          ))}
        </>
      )}
      {art === 'jar' && (
        <>
          <Path d="M32 42 H88 Q96 48 96 58 V94 Q96 106 84 106 H36 Q24 106 24 94 V58 Q24 48 32 42 Z" fill="#DCE9EA" />
          <Path d="M24 66 H96 V94 Q96 106 84 106 H36 Q24 106 24 94 Z" fill={color} fillOpacity={0.82} />
          <Rect x={40} y={70} width={40} height={24} rx={4} fill="#FDFBF7" />
          <Path d="M47 78 H73 M52 86 H68" stroke={RIBBON_DARK} strokeWidth={2.4} />
          <Rect x={28} y={24} width={64} height={18} rx={5} fill={RIBBON} />
          <Rect x={28} y={36} width={64} height={6} fill={RIBBON_DARK} />
        </>
      )}
    </Svg>
  );
}

/** An item's main photo, whole, on white; or a drawing in its colour while it has none. Fills its parent. */
export function ShowPhoto({ item, section, size, full, r = radius.lg }: { item: ShowItem; section: string; size: number; full?: boolean; r?: number }) {
  const c = useColors();
  const p = item.photos[0];
  return (
    <View style={[StyleSheet.absoluteFill, st.center, { borderRadius: r, overflow: 'hidden', backgroundColor: p ? '#FFFFFF' : c.g1 }]}>
      {p ? (
        <Image source={p.card?.url ?? (full ? p.url : p.thumb_url)} style={{ width: '88%', height: '88%' }} contentFit="contain" transition={200} cachePolicy="memory-disk" />
      ) : (
        <Drawing art={artFor(section)} color={artColor(item)} size={size * 0.62} />
      )}
    </View>
  );
}

export const priceText = (item: ShowItem) => (item.price == null ? '' : `₹${fmt(item.price)}`);
export const facts = (item: ShowItem) => [item.type, item.color, item.size, item.capacity_ml && `${item.capacity_ml} ml`].filter(Boolean).join(' · ');

/** A box on a shelf: photo, name, then its price (or type, colour and size when no price is shown). A tap opens the popup. */
export function BoxCard({ item, section, width, ratio = 1, style, big }: { item: ShowItem; section: string; width: number; ratio?: number; style?: StyleProp<ViewStyle>; big?: boolean }) {
  const t = useT();
  const c = useColors();
  const photo = useRef<ComponentRef<typeof View>>(null);
  const price = priceText(item);
  const line = price || facts(item);
  return (
    <Pressable
      onPress={() => photo.current?.measureInWindow((x, y, w, h) => openPeek(item.id, w ? { x, y, width: w, height: h } : null))}
      accessibilityRole="button"
      accessibilityLabel={[item.name, price, !item.available && t('outNow')].filter(Boolean).join(', ')}
      style={({ pressed }) => [{ width, gap: 10 }, style, pressed && { opacity: 0.85, transform: [{ scale: 0.98 }] }]}
    >
      <View ref={photo} collapsable={false} style={[{ width, height: width * ratio, borderRadius: radius.lg, backgroundColor: c.surface }, lift]}>
        <ShowPhoto item={item} section={section} size={Math.min(width, width * ratio)} full={width > 220} />
        {!item.available && (
          <View style={[st.tag, { backgroundColor: c.surface }]}>
            <Txt v="label" style={{ fontSize: 12, lineHeight: 16 }}>
              {t('outNow')}
            </Txt>
          </View>
        )}
      </View>
      <View style={{ gap: 1, paddingHorizontal: 2 }}>
        <Txt v={big ? 'h2' : 'strong'} numberOfLines={2} style={big ? undefined : { fontSize: 15, lineHeight: 20 }}>
          {item.name}
        </Txt>
        {!!line && (
          <Txt v="small" c={price ? 'text' : 'muted'} numberOfLines={1} style={price ? { fontFamily: font.medium, fontSize: big ? 16 : 14, lineHeight: 22 } : undefined}>
            {line}
          </Txt>
        )}
      </View>
    </Pressable>
  );
}

/** Serif section heading with an optional link on the right. */
export function Heading({ title, link, onLink, style }: { title: string; link?: string; onLink?: () => void; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  return (
    <View style={[st.heading, style]}>
      <Txt accessibilityRole="header" style={st.headingText}>
        {title}
      </Txt>
      {!!link && (
        <Pressable onPress={onLink} hitSlop={12} accessibilityRole="link" accessibilityLabel={`${link}, ${title}`} style={({ pressed }) => [st.link, pressed && { opacity: 0.6 }]}>
          <Txt v="label" c="gold" style={{ fontFamily: font.semibold }}>
            {link}
          </Txt>
          <Icon name="arrow-right" size={16} color={c.gold} />
        </Pressable>
      )}
    </View>
  );
}

/** A sideways row of boxes that stops at each card. */
export function Rail({ items, section, width, ratio, big }: { items: ShowItem[]; section: (i: ShowItem) => string; width: number; ratio?: number; big?: boolean }) {
  return (
    <FlatList
      horizontal
      data={items}
      keyExtractor={(i) => String(i.id)}
      showsHorizontalScrollIndicator={false}
      snapToInterval={width + 14}
      decelerationRate="fast"
      contentContainerStyle={{ paddingHorizontal: 20, gap: 14, paddingBottom: 14 }}
      renderItem={({ item }) => <BoxCard item={item} section={section(item)} width={width} ratio={ratio} big={big} />}
    />
  );
}

/** Round button over a photo. */
export function RoundBtn({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      style={({ pressed }) => [st.round, st.center, { backgroundColor: c.surface }, lift, pressed && { transform: [{ scale: 0.94 }] }]}
    >
      <Icon name={icon} size={22} color={c.text} />
    </Pressable>
  );
}

/** Wide round button of the showcase: solid, or an outline. */
export function Pill({ icon, label, onPress, solid, grow, onInk }: { icon: IconName; label: string; onPress: () => void; solid?: boolean; grow?: boolean; onInk?: boolean }) {
  const c = useColors();
  const ink = !!solid === !!onInk ? c.text : c.surface;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        st.contact,
        grow && { flex: 1 },
        solid ? { backgroundColor: onInk ? c.goldOnInk : c.text } : { borderWidth: 1.5, borderColor: onInk ? 'rgba(253,251,247,0.35)' : c.text },
        pressed && { transform: [{ scale: 0.97 }] },
      ]}
    >
      <Icon name={icon} size={22} color={ink} />
      <Txt v="strong" numberOfLines={1} style={{ color: ink }}>
        {label}
      </Txt>
    </Pressable>
  );
}

/** WhatsApp and Call, each only when the owner saved a number for it. */
export function ContactBtns({ shop, item, onInk }: { shop: Shop; item?: string; onInk?: boolean }) {
  const t = useT();
  if (!shop.whatsapp && !shop.phone) return null;
  return (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      {!!shop.whatsapp && <Pill icon="whatsapp" label={onInk || shop.phone ? 'WhatsApp' : t('askWhatsapp')} solid grow onInk={onInk} onPress={() => openWhatsapp(shop.whatsapp!, item)} />}
      {!!shop.phone && <Pill icon="phone-outline" label={t('call')} solid={!shop.whatsapp} grow={!shop.whatsapp} onInk={onInk} onPress={() => openCall(shop.phone!)} />}
    </View>
  );
}

/** Which photo of several is showing. */
export function Dots({ n, at, bottom }: { n: number; at: number; bottom: number }) {
  const c = useColors();
  if (n < 2) return null;
  return (
    <View style={[st.dots, { bottom }]} pointerEvents="none">
      {Array.from({ length: n }, (_, i) => (
        <View key={i} style={{ width: i === at ? 20 : 7, height: 7, borderRadius: 4, backgroundColor: i === at ? c.text : c.line }} />
      ))}
    </View>
  );
}

/** Swipe through an item's photos; tap one for full screen. */
export function PhotoPager({ item, section, width, height, children }: { item: ShowItem; section: string; width: number; height: number; children?: ReactNode }) {
  const t = useT();
  const c = useColors();
  const [at, setAt] = useState(0);
  if (!item.photos.length)
    return (
      <View style={{ width, height, backgroundColor: c.g1 }}>
        <ShowPhoto item={item} section={section} size={width} r={0} />
        <Txt v="small" c="gold" style={st.artNote}>
          {t('sampleArt')}
        </Txt>
        {children}
      </View>
    );
  return (
    <View style={{ width, height, backgroundColor: '#FFFFFF' }}>
      <FlatList
        data={item.photos}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        keyExtractor={(p) => p.url}
        onScroll={(e) => setAt(Math.round(e.nativeEvent.contentOffset.x / width))}
        scrollEventThrottle={32}
        renderItem={({ item: p }) => (
          <View style={{ width, height, justifyContent: 'center', padding: 28 }}>
            <PhotoZoom uri={p.card?.url ?? p.url} radius={0} />
          </View>
        )}
      />
      <Dots n={item.photos.length} at={at} bottom={44} />
      {children}
    </View>
  );
}

const st = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  tag: { position: 'absolute', left: 10, bottom: 10, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  heading: { flexDirection: 'row', alignItems: 'baseline', gap: 12, paddingHorizontal: 20 },
  headingText: { flex: 1, fontFamily: font.display, fontSize: 27, lineHeight: 38 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  round: { width: 44, height: 44, borderRadius: 22 },
  contact: { minHeight: 54, borderRadius: 27, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  artNote: { position: 'absolute', left: 0, right: 0, bottom: 44, textAlign: 'center' },
  dots: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 6 },
});
