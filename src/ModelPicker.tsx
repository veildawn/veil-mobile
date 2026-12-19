import { useLayoutEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  Keyboard, Platform, Pressable, ScrollView, SectionList, StyleSheet, Text, TextInput, View, useWindowDimensions,
} from 'react-native';
import { Icon, IconButton, LoadingRows, Menu, Notice, shared, target, ToolbarButton, useUI } from './chrome';
import { Agent } from './LibraryIcons';
import { EffortButton, EffortOptions, OptionsOverlay } from './ModelOptions';
import {
  filterModels, matches, modelLabel, modelSections, pickerAccounts, selectionCaption, selectRoute, type Choice,
} from './modelCatalog';
import type { ModelRoute } from './transport';

type Props = {
  busy: boolean; loading: boolean; close: () => void; reload: () => void; failed: boolean;
  runtimeMode?: string; choices: Choice[]; item?: Choice; route?: ModelRoute; apply?: () => void;
  setRoute: (route: ModelRoute) => void; locked: boolean;
};

type Section = ReturnType<typeof modelSections>[number];

export function ModelPicker({ busy, loading, close, reload, choices, item, route, setRoute, locked,
  apply, failed, runtimeMode }: Props) {
  const { copy, t } = useUI();
  const [query, search] = useState('');
  const [browse, setBrowse] = useState<string>();
  const [showEffort, setShowEffort] = useState(false);
  const [footerHeight, setFooterHeight] = useState(52);
  const levels = item?.model.efforts;
  const effortOpen = showEffort && !locked && !!levels && levels.length > 1;
  const { fontScale, width, height } = useWindowDimensions();
  const sections = useMemo(() => modelSections(choices, copy), [choices, copy]);
  const accounts = useMemo(() => pickerAccounts(sections, copy), [sections, copy]);
  const selected = accounts.find(a => a.provider.id === route?.instanceId);
  const account = browse === '' ? undefined : accounts.find(a => a.provider.id === browse) ?? selected;
  const modes = account?.provider.capabilities?.permissionModes;
  const incompatible = !locked && runtimeMode && modes?.length && !modes.includes(runtimeMode);
  const searching = !!query.trim();
  const mixed = searching || !account;
  const results = filterModels(sections, query, account?.provider.id);
  const tabs = width / fontScale < 350 || fontScale > 1.25;
  const railRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const listRef = useRef<SectionList<Section['data'][number], Section>>(null);
  const retry = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const progress = useRef({ measured: -1, stalls: 0 });
  const listKey = searching ? 'search' : account?.provider.id ?? 'all';
  useLayoutEffect(() => {
    progress.current = { measured: -1, stalls: 0 };
    return () => clearTimeout(retry.current);
  }, [listKey, route?.model, loading]);

  function revealSelection() {
    if (mixed || account !== selected || !item) return;
    const sectionIndex = results.findIndex(s => s.data.some(row => row.choice === item));
    const rowIndex = results[sectionIndex]?.data.findIndex(row => row.choice === item);
    if (rowIndex == null || rowIndex < 0) return;
    // SectionList counts the section header as its first cell.
    listRef.current?.scrollToLocation({ sectionIndex, itemIndex: rowIndex + 1, viewPosition: 0.5, animated: false });
  }

  const header = <View style={[shared.bar, s.heading]}>
    <ToolbarButton name="close" testID="model-close" label={copy.close} disabled={busy} onPress={close} />
    <Text accessibilityRole="header" style={[shared.flex, shared.label, s.title, { color: t.ink }]}>{copy.selectModel}</Text>
    <View style={[s.confirm, apply && { backgroundColor: t.action }]}>
      {apply && <IconButton name="check" label={copy.finishSelection} strong color={t.actionInk}
        testID="model-apply" busy={busy} onPress={apply} />}
    </View>
  </View>;

  function browseAccount(id: string) {
    Keyboard.dismiss();
    setBrowse(id);
  }

  const rail = !searching && accounts.length > 1 && <ScrollView ref={railRef} horizontal={tabs} showsHorizontalScrollIndicator={false}
    keyboardShouldPersistTaps="handled" accessibilityLabel={copy.modelAccounts}
    style={[tabs ? s.tabs : s.rail, { backgroundColor: t.paper }]} contentContainerStyle={s.accounts}>
    {[...accounts, undefined].map(entry => {
      const active = entry === account;
      const checked = !!entry && entry === selected;
      const id = entry?.provider.id ?? '';
      return <Pressable key={id} testID={'account-' + id} accessibilityRole="tab" disabled={busy}
        accessibilityLabel={entry ? [entry.name, entry.detail, checked && copy.current].filter(Boolean).join(', ') : copy.allAccounts}
        onLayout={active ? ({ nativeEvent: { layout } }) => {
          railRef.current?.scrollTo({ x: tabs ? Math.max(0, layout.x - 5) : 0,
            y: tabs ? 0 : Math.max(0, layout.y - 5), animated: false });
        } : undefined}
        accessibilityState={{ selected: active }} onPress={() => browseAccount(id)}
        style={({ pressed }) => [shared.bar, s.account, tabs && s.tab,
          { backgroundColor: pressed ? t.tint : active ? t.canvas : 'transparent' }]}>
        {entry ? <Agent driver={entry.provider.driver} size={20} /> : <Icon name="model" size={19} />}
        <View style={shared.flex}>
          <Text numberOfLines={2} ellipsizeMode="middle" style={[s.accountName, active && s.selected, { color: t.ink }]}>
            {entry?.name ?? copy.allAccounts}
          </Text>
          {!!entry?.detail && <Text numberOfLines={2} style={[s.caption, { color: t.secondary }]}>{entry.detail}</Text>}
        </View>
        {checked && <Icon name="check" size={13} color={t.disclosure} strong />}
      </Pressable>;
    })}
  </ScrollView>;

  const footer = item && route && <>
    <View style={[shared.bar, s.footer, { borderColor: t.line }]} onLayout={e => setFooterHeight(e.nativeEvent.layout.height)}>
      <View style={[shared.bar, shared.flex]}>
        <Agent driver={item.provider.driver} size={19} />
        <View style={shared.flex}>
          <Text numberOfLines={1} ellipsizeMode="middle" style={[s.accountName, s.selected, { color: t.ink }]}>
            {modelLabel(item.model, item.provider.driver) || copy.defaultModel}
          </Text>
          {selected && <Text numberOfLines={2} ellipsizeMode="middle" style={[shared.small, { color: t.secondary }]}>
            {selectionCaption(sections, item, selected.name)}
          </Text>}
        </View>
      </View>
      {!!levels?.length && <EffortButton inPicker value={route.effort} expanded={effortOpen}
        open={!locked && levels.length > 1 ? () => { Keyboard.dismiss(); setShowEffort(true); } : undefined} />}
    </View>
    {effortOpen && <OptionsOverlay anchor="picker" bottom={footerHeight + 14} close={() => setShowEffort(false)}>
      <EffortOptions levels={levels} value={route.effort} choose={value => {
        setShowEffort(false);
        setRoute(selectRoute(item, value));
      }} />
    </OptionsOverlay>}
  </>;

  function dismiss() {
    if (busy) return;
    if (Platform.OS === 'android' && effortOpen) setShowEffort(false);
    else close();
  }

  return <Menu expandable large={tabs || height < 700 || width >= 700} virtualized busy={busy} title={copy.selectModel}
    header={header} close={dismiss} footer={footer}>
    {loading ? <LoadingRows /> : !item || !route ? <Notice message={copy.noModels} retry={reload} /> :
      <>
        {!!incompatible && !searching && <Notice message={copy.incompatibleMode} />}
        {failed && <Notice message={copy.modelFailed} retry={reload} />}
        <View style={[shared.bar, s.searchRow]}>
          <View style={[shared.bar, shared.flex, s.search, { backgroundColor: t.paper }]}>
            <Icon name="search" size={17} color={t.secondary} />
            <TextInput value={query} onChangeText={search} testID="model-search" accessibilityLabel={copy.searchModels}
              placeholder={copy.searchModels} placeholderTextColor={t.secondary} autoCapitalize="none" autoCorrect={false}
              returnKeyType="search" style={[shared.flex, s.input, { color: t.ink }]} />
            {!!query && <IconButton name="clear" size={17} color={t.secondary} label={copy.clear} onPress={() => search('')} />}
          </View>
        </View>
        <View style={[shared.flex, s.panes, tabs && s.stacked]}>
          {rail}
          <SectionList ref={listRef} key={listKey} sections={results} extraData={route} maxToRenderPerBatch={24}
            onLayout={revealSelection} onScrollBeginDrag={() => clearTimeout(retry.current)}
            onScrollToIndexFailed={({ index, averageItemLength, highestMeasuredFrameIndex }) => {
              // A variable-height list can only scroll through the measured rows.
              // Keep going while the next batches load, stopping if they stall.
              clearTimeout(retry.current);
              const last = progress.current;
              const stalls = highestMeasuredFrameIndex > last.measured ? 0 : last.stalls + 1;
              if (stalls > 4) return;
              progress.current = { measured: highestMeasuredFrameIndex, stalls };
              listRef.current?.getScrollResponder()?.scrollTo({ y: index * averageItemLength, animated: false });
              retry.current = setTimeout(revealSelection, 80);
            }}
            style={shared.flex} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets
            stickySectionHeadersEnabled={false} keyExtractor={row => row.choice.model.id}
            ListEmptyComponent={<Text style={[shared.meta, s.empty, { color: t.secondary }]}>{copy.noMatches}</Text>}
            renderSectionHeader={({ section }) => mixed || section.data[0]?.choice.model.providerId ?
              <View style={[shared.bar, s.section]}>
                {mixed && <Agent driver={section.provider.driver} size={19} />}
                <Text style={[shared.meta, shared.flex, s.selected, { color: t.secondary }]}>
                  {mixed ? [section.name, section.detail].filter(Boolean).join(' · ') : section.name}
                </Text>
              </View> : null}
            renderItem={({ item: row, section }) => {
              const checked = matches(row.choice, route);
              return <Pressable disabled={locked} accessibilityRole="radio" accessibilityState={{ checked, disabled: locked }}
                accessibilityLabel={[row.label, section.name, section.detail].filter(Boolean).join(', ')}
                testID={'model-' + row.choice.provider.id + '-' + row.choice.model.id}
                onPress={() => {
                  Keyboard.dismiss();
                  search('');
                  setBrowse(row.choice.provider.id);
                  setRoute(selectRoute(row.choice, route.effort));
                }}
                style={({ pressed }) => [shared.bar, s.row,
                  { backgroundColor: pressed ? t.tint : checked ? t.prompt : 'transparent' }]}>
                <Text style={[shared.flex, s.model, checked && s.selected, { color: checked ? t.promptInk : t.ink }]}>{row.label}</Text>
                {checked && <Icon name="check" size={16} color={t.disclosure} strong />}
              </Pressable>;
            }} />
        </View>
      </>}
  </Menu>;
}

const s = StyleSheet.create({
  heading: { paddingHorizontal: 7, minHeight: 50, marginBottom: 9 },
  title: { textAlign: 'center' },
  confirm: { width: target, height: target, borderRadius: target / 2 },
  searchRow: { marginHorizontal: 6, marginBottom: 12 },
  search: { paddingLeft: 13, borderRadius: 22, gap: 8 },
  input: { minHeight: target, fontSize: 16, paddingVertical: 8, paddingRight: 6 },
  panes: { height: 0, flexShrink: 1, flexDirection: 'row', gap: 8, marginHorizontal: 3, marginBottom: 10 },
  stacked: { flexDirection: 'column' },
  rail: { width: '38%', maxWidth: 200, flexGrow: 0, flexShrink: 0, borderRadius: 17 },
  tabs: { flexGrow: 0, borderRadius: 17 },
  accounts: { padding: 5, gap: 3 },
  tab: { minWidth: 140, maxWidth: 240 },
  account: { minHeight: 52, paddingVertical: 8, paddingHorizontal: 7, gap: 5, borderRadius: 12 },
  accountName: { fontSize: 15, lineHeight: 20 },
  caption: { fontSize: 12, lineHeight: 17 },
  section: { paddingHorizontal: 10, paddingVertical: 10, gap: 7 },
  row: { minHeight: 50, paddingHorizontal: 12, paddingVertical: 10, gap: 5, borderRadius: 13 },
  model: { fontSize: 16, lineHeight: 22 },
  selected: { fontWeight: '600' },
  empty: { paddingVertical: 35, textAlign: 'center' },
  footer: { marginHorizontal: 8, borderTopWidth: StyleSheet.hairlineWidth, minHeight: 52, paddingTop: 8, flexWrap: 'wrap' },
});
