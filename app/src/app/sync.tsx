import { useState } from 'react';
import { View } from 'react-native';

import { MoveRow } from '../components/MoveRow';
import { Badge, Banner, Btn, BusyVeil, Card, Empty, Screen, Txt } from '../components/ui';
import { useSession } from '../lib/auth';
import { errorText, useT } from '../lib/i18n';
import { goBack } from '../lib/nav';
import { discardIssue, issueError, retryIssue, syncNow, useNet, useQueue } from '../lib/sync';

export default function SyncScreen() {
  const t = useT();
  const me = useSession((s) => s.user);
  const online = useNet((s) => s.online);
  const { moves, ops } = useQueue();
  const [busy, setBusy] = useState(false);

  const badMoves = moves.filter((m) => m.status === 'rejected');
  const badOps = ops.filter((o) => o.status === 'rejected');
  const waiting = moves.length - badMoves.length + ops.length - badOps.length;

  return (
    <Screen title={t('syncIssues')} back={goBack} scroll>
      {!online && <Banner text={t('offlineNote')} />}
      {waiting > 0 && (
        <Card style={{ gap: 10 }}>
          <Txt v="strong">{t('waiting', { n: waiting })}</Txt>
          <Btn
            label={t('syncNow')}
            icon="sync"
            loading={busy}
            onPress={async () => {
              setBusy(true);
              await syncNow().catch(() => undefined);
              setBusy(false);
            }}
          />
        </Card>
      )}
      {badMoves.length + badOps.length === 0 ? (
        waiting === 0 && <Empty icon="cloud-check-outline" text={t('allSynced')} />
      ) : (
        <Txt c="muted">{t('issuesHelp')}</Txt>
      )}

      {badMoves.map((m) => (
        <Card key={m.id} style={{ gap: 8 }}>
          <MoveRow m={{ ...m, user_name: me?.name }} showItem />
          <Banner icon="alert-circle-outline" text={errorText(issueError(m.error))} />
          <Actions onRetry={() => retryIssue('moves', m.id)} onDiscard={() => discardIssue('moves', m.id)} />
        </Card>
      ))}

      {badOps.map((o) => {
        const p = JSON.parse(o.payload) as { name?: string };
        return (
          <Card key={o.id} style={{ gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Txt v="strong" style={{ flex: 1 }}>
                {p.name ?? `#${o.item_id}`}
              </Txt>
              <Badge label={o.item_id ? t('editItem') : t('newItem')} kind="soft" />
            </View>
            <Banner icon="alert-circle-outline" text={errorText(issueError(o.error))} />
            <Actions onRetry={() => retryIssue('item_ops', o.id)} onDiscard={() => discardIssue('item_ops', o.id)} />
          </Card>
        );
      })}
      <BusyVeil visible={busy} label={t('pleaseWait')} />
    </Screen>
  );
}

function Actions({ onRetry, onDiscard }: { onRetry: () => void; onDiscard: () => void }) {
  const t = useT();
  return (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <Btn label={t('retry')} icon="refresh" kind="soft" style={{ flex: 1 }} onPress={onRetry} />
      <Btn label={t('discard')} icon="delete-outline" kind="danger" style={{ flex: 1 }} onPress={onDiscard} />
    </View>
  );
}
