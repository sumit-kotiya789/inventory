import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Animated, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ContactBtns, Heading, PhotoPager, priceText, Rail, RoundBtn } from '../../components/showcase';
import { Empty, Icon, Loading, Rise, Screen, Txt } from '../../components/ui';
import { useRole, useSession } from '../../lib/auth';
import { useT } from '../../lib/i18n';
import { goBack } from '../../lib/nav';
import { useShowcase } from '../../lib/showcase';
import { font, lift, radius, swatch, useColors } from '../../lib/theme';

/** One box, as a customer sees it: photos, price, what it is, and how to ask for it. Staff get a pencil, never the stock count. */
export default function BoxPage() {
  const t = useT();
  const c = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, names, all, shop, isLoading } = useShowcase();
  const loggedIn = useSession((s) => !!s.token);
  const manager = useRole('manager');
  const item = data?.items.find((i) => i.id === Number(id));
  const [y] = useState(() => new Animated.Value(0));

  if (!item)
    return isLoading ? (
      <Loading />
    ) : (
      <Screen title="" back={goBack}>
        <Empty icon="storefront-outline" text={t('notOnShow')} />
      </Screen>
    );

  const section = names.get(item.section_id) ?? '';
  const category = names.get(item.category_id) ?? '';
  const price = priceText(item);
  const rows = [
    { label: t('category'), value: category && category !== section ? `${section} › ${category}` : section },
    { label: t('type'), value: item.type },
    { label: t('color'), value: item.color, dot: swatch(item.color) },
    { label: t('size'), value: item.size },
    { label: t('capacity'), value: item.capacity_ml },
  ].filter((r) => r.value);
  const others = (all.find((s) => s.id === item.section_id)?.items ?? []).filter((i) => i.id !== item.id).slice(0, 10);
  const contact = !!(shop.whatsapp || shop.phone);
  const photoH = Math.min(width * 1.08, height * 0.58) + insets.top;
  const barH = insets.top + 60;
  // A bar with the name takes over at the top once the name itself scrolls under the buttons.
  const solid = y.interpolate({ inputRange: [photoH - barH - 20, photoH - barH + 20], outputRange: [0, 1], extrapolate: 'clamp' });

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Animated.ScrollView
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y } } }], { useNativeDriver: true })}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingBottom: contact ? 32 : insets.bottom + 32 }}
      >
        <PhotoPager item={item} section={section} width={width} height={photoH} />
        <View style={[st.sheet, { backgroundColor: c.bg }]}>
          <Rise style={{ gap: 10, paddingHorizontal: 20 }}>
            <Txt accessibilityRole="header" style={st.name}>
              {item.name}
            </Txt>
            {!!price && <Txt style={st.price}>{price}</Txt>}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Icon name={item.available ? 'check-circle' : 'clock-outline'} size={18} color={item.available ? c.success : c.muted} />
              <Txt v="label" c={item.available ? 'text' : 'muted'} style={{ flexShrink: 1 }}>
                {item.available ? t('available') : t('outNowLong')}
              </Txt>
            </View>
            {!!item.about && <Txt style={{ fontSize: 16, lineHeight: 25, marginTop: 4 }}>{item.about}</Txt>}
          </Rise>

          <Rise i={2} style={{ paddingHorizontal: 20 }}>
            {rows.map((r, i) => (
              <View key={r.label} style={[st.row, { borderTopWidth: i ? 1 : 0, borderTopColor: c.line }]}>
                <Txt c="muted">{r.label}</Txt>
                <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 8 }}>
                  {!!r.dot && <View style={[st.dot, { backgroundColor: r.dot, borderColor: c.line }]} />}
                  <Txt style={{ fontFamily: font.medium, textAlign: 'right', flexShrink: 1 }}>{r.value}</Txt>
                </View>
              </View>
            ))}
          </Rise>

          {others.length > 0 && (
            <View style={{ gap: 14 }}>
              <Heading title={t('moreLike', { n: section })} />
              <Rail items={others} section={() => section} width={Math.min(180, width * 0.4)} />
            </View>
          )}
        </View>
      </Animated.ScrollView>

      <View style={[st.top, { height: barH, paddingTop: insets.top }]} pointerEvents="box-none">
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: c.bg, opacity: solid, borderBottomWidth: 1, borderBottomColor: c.line }]} pointerEvents="none" />
        <RoundBtn icon="arrow-left" label={t('back')} onPress={goBack} />
        <Animated.View style={{ flex: 1, opacity: solid }} pointerEvents="none" aria-hidden>
          <Txt numberOfLines={1} style={{ fontFamily: font.display, fontSize: 21, lineHeight: 30 }}>
            {item.name}
          </Txt>
        </Animated.View>
        {loggedIn && (
          <RoundBtn
            icon={manager ? 'pencil-outline' : 'package-variant-closed'}
            label={manager ? t('edit') : t('openStock')}
            onPress={() => router.push(manager ? { pathname: '/item/edit', params: { id: String(item.id) } } : { pathname: '/item/[id]', params: { id: String(item.id) } })}
          />
        )}
      </View>

      {contact && (
        <View style={[st.cta, { backgroundColor: c.surface, paddingBottom: insets.bottom + 14 }, lift]}>
          <ContactBtns shop={shop} item={item.name} />
        </View>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  sheet: { marginTop: -28, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingTop: 26, gap: 26 },
  name: { fontFamily: font.display, fontSize: 31, lineHeight: 42 },
  price: { fontFamily: font.semibold, fontSize: 24, lineHeight: 32, fontVariant: ['tabular-nums'] },
  row: { flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 50 },
  dot: { width: 16, height: 16, borderRadius: 8, borderWidth: 1 },
  top: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12 },
  cta: { paddingHorizontal: 20, paddingTop: 14, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
});
