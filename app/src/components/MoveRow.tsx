import { StyleSheet, View } from 'react-native';

import type { Reason } from '../lib/api';
import { istTime } from '../lib/data';
import { useT } from '../lib/i18n';
import { usePrefs } from '../lib/prefs';
import { font, useColors } from '../lib/theme';
import { Badge, fmt, Icon, Txt } from './ui';

export type MoveLike = {
  qty_delta: number;
  reason: Reason;
  note: string | null;
  created_at: string;
  item_name?: string | null;
  user_name?: string | null;
  pending?: boolean;
};

/** One stock entry: in/out orb, what and who, and the change in blue (in) or coral (out). */
export function MoveRow({ m, showItem, last }: { m: MoveLike; showItem?: boolean; last?: boolean }) {
  const t = useT();
  const c = useColors();
  const lang = usePrefs((s) => s.lang);
  const up = m.qty_delta > 0;
  const color = up ? c.in : c.out;
  const reason = t(`r_${m.reason}`);
  return (
    <View style={[st.row, !last && { borderBottomWidth: 1, borderBottomColor: c.line }]}>
      <View style={[st.icon, { backgroundColor: c.surface2 }]}>
        <Icon name={up ? 'download' : 'upload'} size={20} color={color} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Txt v="strong" numberOfLines={1} style={st.name}>
            {showItem ? m.item_name : reason}
          </Txt>
          {m.pending && <Badge label={t('pendingTag')} kind="soft" />}
        </View>
        {showItem && (
          <Txt v="small" c="muted" numberOfLines={1}>
            {reason}
          </Txt>
        )}
        <Txt c="muted" numberOfLines={2} style={st.by}>
          {[m.user_name, istTime(m.created_at, lang), m.note !== reason && m.note].filter(Boolean).join(' · ')}
        </Txt>
      </View>
      <Txt style={[st.delta, { color }]}>
        {up ? '+' : '−'}
        {fmt(Math.abs(m.qty_delta))}
      </Txt>
    </View>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 15, lineHeight: 21, flexShrink: 1 },
  by: { fontSize: 12, lineHeight: 17 },
  delta: { fontSize: 18, lineHeight: 24, fontFamily: font.bold },
});
