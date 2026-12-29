import { Image } from 'expo-image';
import { useIsFocused, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { Animated, Pressable, StyleSheet, useWindowDimensions, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BoxCard, ContactBtns, Heading, Rail, ShowPhoto } from '../components/showcase';
import { Banner, Btn, Card, COIN, Empty, Icon, LoadingVeil, Refresh, Rise, Skeleton, Txt } from '../components/ui';
import type { ShowItem } from '../lib/api';
import { useRole, useSession } from '../lib/auth';
import { errorText, useT } from '../lib/i18n';
import { setLang, usePrefs } from '../lib/prefs';
import { useShowcase, type Section } from '../lib/showcase';
import { font, lift, radius, useColors } from '../lib/theme';

const SHOP = require('../../assets/brand/shop.jpg');
const GAP = 14;

/** The first screen, for everyone: the shop's showcase. Staff go on to the stock from the button at the top. */
export default function ShowcaseHome() {
  const t = useT();
  const c = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const loggedIn = useSession((s) => !!s.token);
  const manager = useRole('manager');
  const lang = usePrefs((s) => s.lang);
  const { shop, names, front, more, featured, data, isLoading, isRefetching, refetch, error } = useShowcase();
  const [y] = useState(() => new Animated.Value(0));
  const [overPhoto, setOverPhoto] = useState(true);
  const focused = useIsFocused(); // this screen stays mounted under the others, which need dark status bar icons

  const heroH = Math.min(430, width * 1.02) + insets.top;
  const barH = insets.top + 60;
  // The bar over the photo turns solid as the photo scrolls away.
  const solid = y.interpolate({ inputRange: [heroH - barH - 70, heroH - barH], outputRange: [0, 1], extrapolate: 'clamp' });
  const section = (i: ShowItem) => names.get(i.section_id) ?? '';
  const openShelf = (id: number | 'all') => router.push({ pathname: '/shelf/[id]', params: { id: String(id) } });
  const empty = !front.length && !more.length;

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Animated.ScrollView
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y } } }], {
          useNativeDriver: true,
          listener: (e: NativeSyntheticEvent<NativeScrollEvent>) => setOverPhoto(e.nativeEvent.contentOffset.y < heroH - barH - 35),
        })}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingBottom: insets.bottom + 28 }}
        refreshControl={<Refresh refreshing={isRefetching} onRefresh={() => void refetch()} progressViewOffset={insets.top + 50} />}
      >
        <View style={{ height: heroH, backgroundColor: c.text, overflow: 'hidden' }}>
          <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateY: y.interpolate({ inputRange: [0, heroH], outputRange: [0, heroH * 0.35], extrapolateLeft: 'clamp' }) }] }]}>
            <Image source={SHOP} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="top" accessibilityLabel="Namami Sweets" />
          </Animated.View>
          <View style={[StyleSheet.absoluteFill, { backgroundImage: 'linear-gradient(180deg, rgba(9,30,37,0.55) 0%, rgba(9,30,37,0) 28%, rgba(9,30,37,0.1) 46%, rgba(9,30,37,0.9) 68%, rgba(9,30,37,1) 100%)' }]} />
          <View style={st.heroText}>
            <Txt accessibilityRole="header" textBreakStrategy="balanced" style={[st.headline, { color: c.surface }]}>
              {shop.headline || t('headline')}
            </Txt>
          </View>
        </View>

        <Pressable onPress={() => openShelf('all')} accessibilityRole="search" accessibilityLabel={t('searchShow')} style={({ pressed }) => [st.search, { backgroundColor: c.surface }, lift, pressed && { opacity: 0.9 }]}>
          <Icon name="magnify" size={22} color={c.gold} />
          <Txt c="muted" numberOfLines={1} style={{ flex: 1 }}>
            {t('searchShow')}
          </Txt>
        </Pressable>

        {!!error && !data && (
          <View style={{ paddingHorizontal: 20, paddingTop: 20 }}>
            <Banner icon="alert-circle-outline" text={errorText(error)} onPress={() => void refetch()} />
          </View>
        )}
        {isLoading && !data ? (
          <LoadingVeil label={t('loading')}>
            <View style={{ flexDirection: 'row', gap: GAP, padding: 20 }}>
              <Skeleton h={260} w="62%" r={radius.lg} />
              <Skeleton h={260} w="62%" r={radius.lg} />
            </View>
          </LoadingVeil>
        ) : (
          <View style={{ gap: 40, paddingTop: 36 }}>
            {featured.length > 0 && (
              <Rise style={{ gap: 16 }}>
                <Heading title={t('favourites')} />
                <Rail items={featured} section={section} width={Math.min(320, width * 0.72)} ratio={1.12} big />
              </Rise>
            )}

            {front.map((s, i) => (
              <Rise key={s.id} i={i + 1} style={{ gap: 16 }}>
                <Heading title={s.title} link={s.items.length > 3 ? t('seeAll', { n: s.items.length }) : undefined} onLink={() => openShelf(s.id)} />
                {s.items.length >= 3 && s.items[0].photos.length > 0 ? (
                  <Window section={s} width={width - 40} />
                ) : s.items.length === 1 ? (
                  <BoxCard item={s.items[0]} section={s.title} width={width - 40} ratio={0.72} big style={{ marginHorizontal: 20 }} />
                ) : (
                  <Rail items={s.items.slice(0, 10)} section={section} width={Math.min(200, s.items.length === 2 ? (width - 40 - GAP) / 2 : width * 0.42)} />
                )}
              </Rise>
            ))}

            {more.length > 0 && (
              <View style={{ gap: 12 }}>
                <Heading title={front.length ? t('moreInShop') : t('everything')} />
                <Card style={{ marginHorizontal: 20, paddingVertical: 4 }}>
                  {more.map((s, i) => (
                    <Pressable
                      key={s.id}
                      onPress={() => openShelf(s.id)}
                      accessibilityRole="button"
                      style={({ pressed }) => [st.moreRow, i < more.length - 1 && { borderBottomWidth: 1, borderBottomColor: c.line }, pressed && { opacity: 0.6 }]}
                    >
                      <View style={st.moreThumb}>
                        <ShowPhoto item={s.items[0]} section={s.title} size={70} r={14} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Txt v="strong">{s.title}</Txt>
                        <Txt v="small" c="muted">
                          {s.items.length === 1 ? t('design1') : t('designs', { n: s.items.length })}
                        </Txt>
                      </View>
                      <Icon name="chevron-right" size={22} color={c.muted} />
                    </Pressable>
                  ))}
                </Card>
              </View>
            )}

            {empty && data && (
              <View style={{ paddingHorizontal: 20 }}>
                <Empty icon="storefront-outline" title={t('showEmpty')} text={t('showEmptyText')} />
                {manager && <Btn label={t('setUpShow')} icon="storefront-edit-outline" onPress={() => router.push('/admin/showcase')} />}
              </View>
            )}

            {(shop.whatsapp || shop.phone || shop.address) && (
              <View style={[st.visit, { backgroundColor: c.text }]}>
                <Image source={COIN} style={{ width: 64, height: 64 }} contentFit="contain" />
                <Txt style={[st.visitTitle, { color: c.surface }]}>{t('visitUs')}</Txt>
                {!!shop.address && <Txt style={{ color: 'rgba(253,251,247,0.78)', textAlign: 'center' }}>{shop.address}</Txt>}
                <View style={{ alignSelf: 'stretch', marginTop: 8 }}>
                  <ContactBtns shop={shop} onInk />
                </View>
              </View>
            )}
          </View>
        )}
      </Animated.ScrollView>

      <View style={[st.bar, { height: barH, paddingTop: insets.top }]} pointerEvents="box-none">
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: c.bg, opacity: solid, borderBottomWidth: 1, borderBottomColor: c.line }]} pointerEvents="none" />
        <Image source={COIN} style={{ width: 42, height: 42 }} contentFit="contain" accessibilityLabel={t('appName')} />
        <View style={{ flex: 1 }} pointerEvents="none">
          <Animated.View style={{ opacity: solid }}>
            <Txt style={{ fontFamily: font.display, fontSize: 21, lineHeight: 30 }} numberOfLines={1}>
              {t('appName')}
            </Txt>
          </Animated.View>
        </View>
        <Pressable
          onPress={() => setLang(lang === 'hi' ? 'en' : 'hi')}
          accessibilityRole="button"
          accessibilityLabel={lang === 'hi' ? 'English' : 'हिंदी'}
          hitSlop={6}
          style={({ pressed }) => [st.pill, { backgroundColor: c.surface }, lift, pressed && { opacity: 0.8 }]}
        >
          <Txt v="label">{lang === 'hi' ? 'English' : 'हिंदी'}</Txt>
        </Pressable>
        <Pressable
          onPress={() => router.push(loggedIn ? '/stock' : '/login')}
          accessibilityRole="button"
          accessibilityLabel={loggedIn ? t('openStock') : t('staffLogin')}
          hitSlop={6}
          style={({ pressed }) => [st.pill, { backgroundColor: c.surface }, lift, pressed && { opacity: 0.8 }]}
        >
          <Icon name={loggedIn ? 'package-variant-closed' : 'account-outline'} size={20} color={c.text} />
          {loggedIn && <Txt v="label">{t('openStock')}</Txt>}
        </Pressable>
      </View>
      <StatusBar style={focused && overPhoto ? 'light' : 'dark'} />
    </View>
  );
}

/** A shop window of three boxes. A wide box lies across the top; a tall one (a hamper) stands on the left with two beside it. */
function Window({ section, width }: { section: Section; width: number }) {
  const [a, b, d] = section.items;
  if ((a.photos[0]?.card?.ratio ?? 1) >= 1.15) {
    const half = (width - GAP) / 2;
    return (
      <View style={{ gap: 18, paddingHorizontal: 20 }}>
        <BoxCard item={a} section={section.title} width={width} ratio={0.56} />
        <View style={{ flexDirection: 'row', gap: GAP }}>
          <BoxCard item={b} section={section.title} width={half} ratio={0.82} />
          <BoxCard item={d} section={section.title} width={half} ratio={0.82} />
        </View>
      </View>
    );
  }
  const big = Math.round((width - GAP) * 0.6);
  const small = width - GAP - big;
  return (
    <View style={{ flexDirection: 'row', gap: GAP, paddingHorizontal: 20 }}>
      <BoxCard item={a} section={section.title} width={big} ratio={(small * 2 + 74) / big} />
      <View style={{ gap: GAP }}>
        <BoxCard item={b} section={section.title} width={small} />
        <BoxCard item={d} section={section.title} width={small} />
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  heroText: { position: 'absolute', left: 20, right: 20, bottom: 48 },
  headline: { fontFamily: font.display, fontSize: 40, lineHeight: 50, maxWidth: 340 },
  search: { marginTop: -28, marginHorizontal: 20, height: 56, borderRadius: 28, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', gap: 12 },
  moreRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12 },
  moreThumb: { width: 60, height: 60 },
  visit: { marginHorizontal: 20, borderRadius: radius.xl, padding: 24, alignItems: 'center', gap: 8 },
  visitTitle: { fontFamily: font.display, fontSize: 27, lineHeight: 38 },
  bar: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16 },
  pill: { minWidth: 44, height: 40, borderRadius: 20, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
});
