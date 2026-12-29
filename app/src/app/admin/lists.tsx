import { useState } from 'react';
import { Alert, View } from 'react-native';

import { Banner, Btn, BusyVeil, Card, Chip, Field, IconBtn, Loading, Screen, Sheet, Thumb, Txt, Wrap } from '../../components/ui';
import { api, type Meta } from '../../lib/api';
import { queryClient } from '../../lib/auth';
import { putMeta, useMeta } from '../../lib/data';
import { appendPhoto } from '../../lib/form';
import { errorText, useT } from '../../lib/i18n';
import { goBack } from '../../lib/nav';
import { pickPhotos } from '../../lib/photos';
import { swatch } from '../../lib/theme';

/** One option list: kinds, types, colors, sizes, or one of the shop's own (key "field:<id>"). */
type OptionList = { key: string; title: string; options: string[]; max: number; fieldId?: string };

/** Manager: the choices in the item form (kind, type, colour, size and the shop's own lists) and their logos. */
export default function Lists() {
  const t = useT();
  const q = useMeta();
  const meta = q.data;
  const [option, setOption] = useState<{ list: OptionList; name: string } | null>(null);
  const [naming, setNaming] = useState<OptionList | 'new' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!meta) return q.isLoading ? <Loading /> : <Screen title={t('optionLists')} back={goBack}><Banner icon="alert-circle-outline" text={errorText(q.error)} onPress={() => void q.refetch()} /></Screen>;

  const fields = meta.fields ?? [];
  const lists: OptionList[] = [
    { key: 'kinds', title: t('kind'), options: meta.kinds, max: 40 },
    { key: 'types', title: t('type'), options: meta.types, max: 40 },
    { key: 'colors', title: t('color'), options: meta.colors, max: 30 },
    { key: 'sizes', title: t('size'), options: meta.sizes, max: 30 },
    ...fields.map((f) => ({ key: `field:${f.id}`, title: f.name, options: f.options, max: 40, fieldId: f.id })),
  ];

  /** Runs one change; the screen shows the server's fresh lists. Resolves false when it was refused. */
  async function run(work: () => Promise<Meta>) {
    setBusy(true);
    setError('');
    try {
      putMeta(await work());
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    } finally {
      setBusy(false);
    }
  }
  const putLists = (body: Record<string, unknown>) => run(() => api<Meta>('/meta', { method: 'PUT', body }));
  const saveOptions = (l: OptionList, options: string[]) =>
    l.fieldId ? putLists({ fields: fields.map((f) => (f.id === l.fieldId ? { ...f, options } : f)) }) : putLists({ [l.key]: options });
  const saveName = (l: OptionList | 'new', name: string) =>
    putLists({ fields: l === 'new' ? [...fields, { name, options: [] }] : fields.map((f) => (f.id === l.fieldId ? { ...f, name } : f)) });

  return (
    <Screen title={t('optionLists')} back={goBack} scroll right={<IconBtn name="plus" label={t('newList')} onPress={() => (setError(''), setNaming('new'))} />}>
      {!!error && !option && !naming && <Banner icon="alert-circle-outline" text={error} />}
      {lists.map((l) => (
        <ListCard
          key={l.key}
          list={l}
          logos={meta.logos?.[l.key]}
          onOption={(name) => (setError(''), setOption({ list: l, name }))}
          onAdd={(name) => saveOptions(l, [...l.options, name])}
          onName={l.fieldId ? () => (setError(''), setNaming(l)) : undefined}
        />
      ))}
      {option && (
        <OptionSheet
          // The list as it is now: moving an option changes it while the sheet is open.
          list={lists.find((l) => l.key === option.list.key) ?? option.list}
          name={option.name}
          logo={meta.logos?.[option.list.key]?.[option.name]}
          error={error}
          onClose={() => setOption(null)}
          onOptions={saveOptions}
          run={run}
          onError={setError}
        />
      )}
      {naming && (
        <NameSheet
          list={naming === 'new' ? null : naming}
          error={error}
          onClose={() => setNaming(null)}
          onSave={async (name) => (await saveName(naming, name)) && setNaming(null)}
          onDelete={async () => naming !== 'new' && (await putLists({ fields: fields.filter((f) => f.id !== naming.fieldId) })) && setNaming(null)}
        />
      )}
      <BusyVeil visible={busy} label={t('saving')} />
    </Screen>
  );
}

function ListCard({ list, logos, onOption, onAdd, onName }: { list: OptionList; logos?: Record<string, string>; onOption: (name: string) => void; onAdd: (name: string) => Promise<boolean>; onName?: () => void }) {
  const t = useT();
  const [text, setText] = useState('');
  const name = text.trim();
  const taken = list.options.some((o) => o.toLowerCase() === name.toLowerCase());
  const add = async () => {
    if (name && !taken && (await onAdd(name))) setText('');
  };
  return (
    <Card style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Txt v="h2" style={{ flex: 1 }}>
          {list.title}
        </Txt>
        {onName ? <IconBtn name="pencil-outline" label={t('renameList')} onPress={onName} /> : <Txt c="muted">{list.options.length}</Txt>}
      </View>
      {list.options.length ? (
        <Wrap>
          {list.options.map((o) => (
            <Chip key={o} label={o} logo={logos?.[o]} dot={list.key === 'colors' ? swatch(o) : undefined} onPress={() => onOption(o)} />
          ))}
        </Wrap>
      ) : (
        <Txt c="muted">{t('nothingHere')}</Txt>
      )}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Field value={text} onChangeText={setText} maxLength={list.max} placeholder={t('addTo', { n: list.title })} accessibilityLabel={t('addTo', { n: list.title })} error={taken ? t('alreadyInList') : undefined} returnKeyType="done" onSubmitEditing={() => void add()} />
        </View>
        <Btn label={t('add')} disabled={!name || taken} onPress={() => void add()} />
      </View>
    </Card>
  );
}

/** Logo, rename, order and delete for one option. */
function OptionSheet({
  list,
  name,
  logo,
  error,
  onClose,
  onOptions,
  run,
  onError,
}: {
  list: OptionList;
  name: string;
  logo?: string;
  error: string;
  onClose: () => void;
  onOptions: (l: OptionList, options: string[]) => Promise<boolean>;
  run: (work: () => Promise<Meta>) => Promise<boolean>;
  onError: (e: string) => void;
}) {
  const t = useT();
  const [to, setTo] = useState(name);
  const at = list.options.indexOf(name);
  const move = (dir: -1 | 1) => {
    const next = [...list.options];
    [next[at], next[at + dir]] = [next[at + dir], next[at]];
    void onOptions(list, next);
  };
  const rename = async () => {
    const done = await run(async () => {
      await api('/meta/rename', { body: { list: list.key, from: name, to: to.trim() } });
      void queryClient.invalidateQueries({ queryKey: ['items'] }); // items that use it changed too
      return api<Meta>('/meta');
    });
    if (done) onClose();
  };
  const upload = async () => {
    try {
      const [uri] = await pickPhotos('gallery', 1);
      if (!uri) return;
      const form = new FormData();
      form.append('list', list.key);
      form.append('option', name);
      await appendPhoto(form, uri);
      await run(() => api<Meta>('/meta/logo', { form, timeout: 60000 }));
    } catch (e) {
      onError(errorText(e));
    }
  };
  const dropLogo = () => run(() => api<Meta>(`/meta/logo?list=${encodeURIComponent(list.key)}&option=${encodeURIComponent(name)}`, { method: 'DELETE' }));
  const remove = () =>
    Alert.alert(t('deleteOption'), t('deleteOptionConfirm', { n: name }), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('deleteOption'), style: 'destructive', onPress: async () => (await onOptions(list, list.options.filter((o) => o !== name))) && onClose() },
    ]);
  return (
    <Sheet visible onClose={onClose} title={`${list.title}: ${name}`}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <Thumb uri={logo} size={72} icon="image-outline" />
        <View style={{ flex: 1, gap: 8 }}>
          <Btn label={logo ? t('changeLogo') : t('addLogo')} icon="image-plus-outline" kind="soft" onPress={() => void upload()} />
          {!!logo && <Btn label={t('removeLogo')} icon="close" kind="ghost" onPress={() => void dropLogo()} />}
        </View>
      </View>
      <View style={{ gap: 4 }}>
        <Field label={t('name')} value={to} onChangeText={setTo} maxLength={list.max} />
        <Txt v="small" c="muted">
          {t('renameHint')}
        </Txt>
      </View>
      {!!error && <Banner icon="alert-circle-outline" text={error} />}
      <Btn label={t('save')} big disabled={!to.trim() || to.trim() === name} onPress={() => void rename()} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Btn label={t('moveEarlier')} icon="arrow-left" kind="soft" style={{ flex: 1 }} disabled={at <= 0} onPress={() => move(-1)} />
        <Btn label={t('moveLater')} icon="arrow-right" kind="soft" style={{ flex: 1 }} disabled={at < 0 || at === list.options.length - 1} onPress={() => move(1)} />
      </View>
      <Btn label={t('deleteOption')} icon="trash-can-outline" kind="danger" onPress={remove} />
    </Sheet>
  );
}

/** Name a new list of the shop's own, or rename or delete one. */
function NameSheet({ list, error, onClose, onSave, onDelete }: { list: OptionList | null; error: string; onClose: () => void; onSave: (name: string) => unknown; onDelete: () => unknown }) {
  const t = useT();
  const [name, setName] = useState(list?.title ?? '');
  const askDelete = () =>
    Alert.alert(t('deleteList'), t('deleteListConfirm', { n: list!.title }), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('deleteList'), style: 'destructive', onPress: () => void onDelete() },
    ]);
  return (
    <Sheet visible onClose={onClose} title={list ? t('renameList') : t('newList')}>
      {!list && <Txt c="muted">{t('newListHint')}</Txt>}
      <Field label={t('name')} required value={name} onChangeText={setName} maxLength={30} autoFocus />
      {!!error && <Banner icon="alert-circle-outline" text={error} />}
      <Btn label={list ? t('save') : t('add')} big disabled={!name.trim() || name.trim() === list?.title} onPress={() => void onSave(name.trim())} />
      {list && <Btn label={t('deleteList')} icon="trash-can-outline" kind="danger" onPress={askDelete} />}
    </Sheet>
  );
}
