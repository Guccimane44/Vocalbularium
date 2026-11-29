import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ButtonIcon } from './button-icon.tsx';
import { Crumbs } from './crumbs.tsx';
import { home } from './crumb-text.ts';
import type { CSSProperties, ReactNode } from 'react';
import type { Component, GenerationTarget, ModuleInstance, Page } from '@vocabularium/contracts';
import { CATALOG, isContentType, isModuleType, WINDOW_MODULES } from '@vocabularium/domain/page-modules';
import { mainKeyOf } from '@vocabularium/domain/pages';
import { parentContentOf } from '@vocabularium/domain/content';
import { offersCoreRetry } from '@vocabularium/domain/modules';
import type { ParentContent } from '@vocabularium/domain/content';
import { hasText } from '@vocabularium/domain/markdown';
import { CoreEditor, FacetEditor, LiveEditor, NoteEditor } from './live-editor.tsx';
import { facetsOf, isFacetOf, isParentType } from '@vocabularium/domain/parents';
import { coreLabel, facetName } from './catalog-text.ts';
import type { FacetType, ParentType } from '@vocabularium/domain/parents';
import type { FieldDraft, PageEditorDraft } from '../types/editor-drafts.js';
import { FacetTags } from './facet-tags.tsx';
import type { TagLayout } from './facet-tags.tsx';
import { FacetWindow, useFacetWindowState } from './facet-window.tsx';
import { openAbout } from './about-sheet.tsx';
import { FamilyIcon } from './families.tsx';
import { mainKeyTier } from './main-key.ts';
import { moduleLabel, numbered, ShapingArea } from './shaping.tsx';
import { countedBefore } from './placing.ts';
import type { RowParts } from './shaping.tsx';
import { listFormat, t } from './i18n.ts';
import { ClipsProvider } from './audio.tsx';
import { ActionIcon, CORE_PART, CORE_RETRY, Spark, Content, readContent, isSpokenModule, spokenOf, Reveal, ConfirmPanel, LandingCard, SettingsAction, SubmenuAction } from './card-content.tsx';
import type { FacetAsk, FacetControls } from './card-content.tsx';
// A module in the module window has a page (D20); the main key has none.
const isWindowModule = (type: string) => (WINDOW_MODULES as readonly string[]).includes(type);

// A deleted card pops where it stands, like a bubble, before it goes (0.6.3).
const POOF_MS = 240;

// The entries of a card's Settings; placeholders for now.

type Deck = { id: string; name: string; modules: ModuleInstance[] };
type Props = {
  page?: Page;
  deck?: Deck;
  draft?: PageEditorDraft;
  isNew: boolean;
  editing: boolean;
  busy: boolean;
  error?: string;
  pendingSaves: Array<{ operationId: string }>;
  retryPendingSave: (operationId: string) => Promise<void>;
  navigate: (hash: string) => void;
  begin: (componentId: string, facet?: string) => void;
  beginCore: (componentId: string) => void;
  persist: () => void;
  redraw: () => void;
  save: () => Promise<boolean>;
  cancel: () => Promise<void>;
  discardUnavailable: () => Promise<void>;
  deletePage: () => Promise<void>;
  generate: (target: GenerationTarget, confirmed?: boolean) => Promise<void>;
  addModule: (type: string, position?: number) => Promise<boolean>;
  moveComponent: (componentId: string, position: number) => Promise<boolean>;
  deleteComponent: (component: Component) => Promise<boolean | void>;
  addFacet: (componentId: string, parent: ParentType, facet: FacetType) => Promise<boolean>;
  deleteFacet: (componentId: string, parent: ParentType, facet: FacetType) => Promise<boolean>;
  moveFacet: (componentId: string, parent: ParentType, facet: FacetType, position: number) => Promise<boolean>;
};

// `error` is shown inside the empty field, in place of its text, until the
// user types; screen readers hear it once.
function TextField({ id, labelText, value, readOnly, multiline = true, error, onChange }:
  { id: string; labelText: string; value: string; readOnly: boolean; multiline?: boolean; error?: string; onChange: (value: string) => void }) {
  const field = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  useEffect(() => { if (error) field.current?.focus(); }, [error]);
  const props = { id, ref: field, defaultValue: value, readOnly, placeholder: error, 'aria-invalid': error ? true : undefined,
    className: error ? 'field-error' : undefined, onChange: (event: { target: { value: string } }) => onChange(event.target.value) };
  return <div className="component-field">
    <label htmlFor={id}>{labelText}</label>
    {multiline ? <textarea rows={6} dir="auto" {...props} /> : <input dir="auto" {...props} />}
    {error && <span className="visually-hidden" role="alert">{error}</span>}
  </div>;
}

// A new page starts with the deck's modules: the user fills the main key and
// any Context and Text; content modules wait until generated.
function NewPageEditor({ draft, deck, busy, persist, save, cancel }: Pick<Props, 'persist' | 'save' | 'cancel' | 'busy'> & { draft: PageEditorDraft; deck: Deck }) {
  const locked = busy || Boolean(draft.pending && !draft.errorCode);
  const inputs = deck.modules.filter(module => module.type === 'context' || module.type === 'text');
  const content = deck.modules.filter(module => isContentType(module.type));
  return <section className="page-components">
    <TextField id="main-key" labelText={t('module.mainKey')} value={draft.mainKey ?? ''} readOnly={locked} multiline={false} error={draft.fieldError}
      onChange={value => { draft.mainKey = value; persist(); }} />
    {inputs.map(module => <TextField key={module.id} id={`input-${module.id}`} value={draft.inputs?.[module.id] ?? ''} readOnly={locked}
      labelText={module.type === 'context' ? t('page.new.contextOptional') : moduleLabel(module.type)}
      onChange={value => { draft.inputs = { ...draft.inputs, [module.id]: value }; persist(); }} />)}
    {content.length > 0 && <p className="muted">{t('page.new.contentHint', { modules: listFormat(content.map(module => moduleLabel(module.type))) })}</p>}
    <div className="dialog-actions">
      <button disabled={busy} onClick={() => void cancel()}>{t('common.cancel')}</button>
      <button className="primary" disabled={busy} onClick={() => void save()}>{!draft.pending && <ButtonIcon name="check" />}{draft.pending ? t('common.trySavingAgain') : t('common.save')}</button>
    </div>
    {draft.error && <p className="notice error" role="alert">{draft.error}</p>}
  </section>;
}

// A live-editor draft as plain lines, shown when its page or card is gone meanwhile.
const draftText = (fields: FieldDraft): string => [fields.core, ...Object.values(fields.facets)].filter(text => hasText(text)).join('\n\n');

function ComponentBody({ item, title, editable, draft, locked, persist, redraw, mainKey, controls, tools }: {
  item: Component; title: string; editable: boolean; draft?: PageEditorDraft; locked: boolean; persist: () => void; redraw: () => void; mainKey: string;
  controls?: FacetControls; tools?: ReactNode;
}) {
  // A parent in its live editor (D09), drawn from the content it opened with:
  // the card may be regenerating meanwhile.
  const fields = draft?.fields?.[item.id];
  // The core open on its own (0.16.2): the card as it reads, the core in its editor with its Save and Cancel.
  if (editable && fields && draft?.core && isParentType(item.moduleType)) {
    const { rendered } = readContent(item.moduleType, item.content);
    const node = <CoreEditor key={CORE_PART} parent={item.moduleType} title={title} fields={fields} redraw={redraw} persist={persist}
      opened={(draft.fieldStored?.[item.id] as ParentContent | undefined) ?? parentContentOf(item.content)} locked={locked || item.status === 'loading'}>
      {item.status === 'loading' && <p className="notice">{t('card.generatingDraft')}</p>}
      {tools}
    </CoreEditor>;
    return <Content type={item.moduleType} rendered={rendered} mainKey={mainKey} sources={item.sources} controls={controls && { ...controls, editing: { facet: CORE_PART, node } }} />;
  }
  // One facet open on its own (D10): the card as it reads, that facet in its editor with its Save and Cancel.
  if (editable && fields && draft?.facet && isParentType(item.moduleType)) {
    const { rendered } = readContent(item.moduleType, item.content);
    const facet = draft.facet as FacetType;
    const node = <FacetEditor key={facet} parent={item.moduleType} facet={facet} title={title} fields={fields} redraw={redraw} persist={persist}
      locked={locked || item.status === 'loading'}>
      {item.status === 'loading' && <p className="notice">{t('card.generatingDraft')}</p>}
      {tools}
    </FacetEditor>;
    return <Content type={item.moduleType} rendered={rendered} mainKey={mainKey} sources={item.sources} controls={controls && { ...controls, editing: { facet, node } }} />;
  }
  if (editable && fields && isParentType(item.moduleType)) return <>
    <LiveEditor parent={item.moduleType} title={title} fields={fields} redraw={redraw} persist={persist}
      opened={(draft?.fieldStored?.[item.id] as ParentContent | undefined) ?? parentContentOf(item.content)} locked={locked || item.status === 'loading'} />
    {item.status === 'loading' && <p className="notice">{t('card.generatingDraft')}</p>}
  </>;
  // Context and Text in the same toolbar editor (D10, amended a fourth time).
  if (editable && draft && (item.moduleType === 'context' || item.moduleType === 'text')) return <NoteEditor title={title} value={draft.texts[item.id] ?? ''}
    locked={locked} onChange={markdown => { draft.texts[item.id] = markdown; persist(); }} />;
  if (editable && draft) return <>
    <TextField id={`component-${item.id}`} labelText={t('action.editNamed', { name: title })} value={draft.texts[item.id]}
      error={item.moduleType === 'main-key' ? draft.fieldError : undefined}
      readOnly={locked || item.status === 'loading'} multiline={item.moduleType !== 'main-key' || mainKeyTier(draft.texts[item.id]) === 'passage'}
      onChange={value => { draft.texts[item.id] = value; persist(); }} />
    {item.status === 'loading' && <p className="notice">{t('card.generatingDraft')}</p>}
  </>;
  const { rendered, present } = readContent(item.moduleType, item.content);
  return present ? <Content type={item.moduleType} rendered={rendered} mainKey={mainKey} sources={item.sources} controls={controls}
    spoken={spokenOf(item, mainKey)} /> : null;
}

// The page title: the main key in its tier; a passage is cut after six lines.
function MainKeyTitle({ text }: { text: string }) {
  const tier = mainKeyTier(text);
  const title = useRef<HTMLHeadingElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);
  useLayoutEffect(() => {
    const node = title.current;
    if (!node || tier !== 'passage') { setOverflows(false); return; }
    const measure = () => setOverflows(expanded || node.scrollHeight > node.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [text, tier, expanded]);
  return <>
    <h1 ref={title} className="main-key" dir="auto" data-tier={tier} data-expanded={expanded || undefined}>{text}</h1>
    {overflows && <button className="show-all" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? t('page.showLess') : t('page.showAll')}</button>}
  </>;
}

const PencilIcon = () => <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round"><path d="M4 20h4L19 9l-4-4L4 16v4z" /><path d="M14 6l4 4" /></svg>;
const TrashIcon = () => <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>;
const DotsIcon = () => <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><circle cx="5" cy="12" r="1.9" /><circle cx="12" cy="12" r="1.9" /><circle cx="19" cy="12" r="1.9" /></svg>;

// The page's ⋯ menu (0.16.1): Delete page, in the failed colour, opening the
// existing confirmation. It closes on Escape, a click outside or the focus leaving it.
function PageMenu({ disabled, onDelete }: { disabled: boolean; onDelete: () => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (disabled) setOpen(false); }, [disabled]);
  useEffect(() => {
    if (!open) return;
    first.current?.focus();
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  const close = () => { setOpen(false); trigger.current?.focus(); };
  return <div className="page-menu" ref={root}
    onKeyDown={event => { if (event.key === 'Escape' && open) { event.preventDefault(); event.stopPropagation(); close(); } }}
    onBlur={event => { if (open && !root.current?.contains(event.relatedTarget as Node | null)) setOpen(false); }}>
    <button ref={trigger} className="icon-button page-menu-trigger" aria-label={t('page.actions')} title={t('page.actions')}
      aria-haspopup="menu" aria-expanded={open} disabled={disabled} onClick={() => setOpen(!open)}><DotsIcon /></button>
    {open && <div className="page-menu-choices" role="menu" aria-label={t('page.actions')}>
      <button ref={first} role="menuitem" className="menu-danger" onClick={() => { close(); onDelete(); }}><TrashIcon />{t('page.delete')}</button>
    </div>}
  </div>;
}

function readFolded(key: string | null): ReadonlySet<string> {
  try {
    const saved: unknown = key ? JSON.parse(localStorage.getItem(key) ?? '[]') : [];
    return new Set(Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string') : []);
  } catch { return new Set(); }
}

export function PageView({ page, deck, draft, isNew, editing, busy, error, pendingSaves, retryPendingSave,
  navigate, begin, beginCore, persist, redraw, save, cancel, discardUnavailable, deletePage, generate, addModule, moveComponent, deleteComponent, addFacet, deleteFacet, moveFacet }: Props) {
  const [working, setWorking] = useState(false);
  // The card whose tab has ejected its actions; one at a time.
  const [opened, setOpened] = useState<string | null>(null);
  // The parent whose facet window is open (D13, 0.8.1); one at a time.
  // The parent whose facet window is open, kept while it closes; it closes with its card's actions.
  const facetWindow = useFacetWindowState(opened);
  // Cards popping away: a deleted card pops where it stands first, then goes;
  // under reduced motion it goes at once, and a failed delete brings it back.
  // It stays marked until the page read again no longer holds it, and modules
  // added or moved meanwhile are placed as if it were already gone.
  const [vanishing, setVanishing] = useState<ReadonlySet<string>>(new Set());
  const unmark = (id: string) => setVanishing(current => { const next = new Set(current); next.delete(id); return next; });
  const vanish = (item: Component) => {
    setVanishing(current => new Set(current).add(item.id));
    const remove = () => void run(async () => { if (await deleteComponent(item) === false) unmark(item.id); });
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) remove();
    else setTimeout(remove, POOF_MS);
  };
  const componentIds = (page?.components ?? []).map(item => item.id).join('|');
  useEffect(() => {
    const present = new Set(componentIds.split('|'));
    setVanishing(current => [...current].every(id => present.has(id)) ? current : new Set([...current].filter(id => present.has(id))));
  }, [componentIds]);
  // The facet asking "Are you sure?" before it is deleted, on which card.
  const [askingFacet, setAskingFacet] = useState<{ id: string; facet: FacetType; kind: FacetAsk } | null>(null);
  // The card asking whether to delete or retry it.
  const [confirming, setConfirming] = useState<{ id: string; kind: 'delete' | 'retry' } | null>(null);
  useEffect(() => { if (opened !== confirming?.id) setConfirming(null); }, [opened]);
  // Folded cards show only their tab on a slim band; remembered per page in
  // this browser, a convenience that never reaches the account (0.6.3).
  const foldKey = page ? `folded-${page.id}` : null;
  const [folded, setFolded] = useState<ReadonlySet<string>>(() => readFolded(foldKey));
  useEffect(() => { setFolded(readFolded(foldKey)); }, [foldKey]);
  const fold = (id: string, value: boolean) => {
    const next = new Set(folded);
    if (value) next.add(id); else next.delete(id);
    setFolded(next);
    try { if (foldKey) localStorage.setItem(foldKey, JSON.stringify([...next])); } catch { /* Remembering is a convenience. */ }
  };
  useEffect(() => {
    if (!opened) return;
    const outside = (event: PointerEvent) => {
      // Closing takes back a question too, so the card reopens on its actions.
      // The pages' sheet opens over the card from its facet window or About; its clicks, the backdrop's included, leave the card as it is.
      const target = event.target as Element;
      if (target.closest?.('.about-sheet')) return;
      if (!target.closest?.(`[data-component-id="${CSS.escape(opened)}"] .card-head`)) { setOpened(null); setConfirming(null); }
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [opened]);
  const run = async (action: () => Promise<void>) => {
    setWorking(true);
    try { await action(); } finally { setWorking(false); }
  };
  const notice = error && error !== draft?.error && <p className="notice error" role="alert">{error}</p>;
  if (!deck || (!page && !isNew)) return <>
    {notice}
    <h1>{t('page.unavailable.title')}</h1>
    <p>{t('page.unavailable.body')}</p>
    {draft && <>
      <p className="notice">{t('page.unavailable.draft')}</p>
      {[draft.mainKey, ...Object.values(draft.inputs ?? {}), ...Object.values(draft.texts), ...Object.values(draft.fields ?? {}).map(draftText)].filter(Boolean).map((text, index) => <pre key={index}>{text}</pre>)}
      <button onClick={() => void discardUnavailable()}>{t('common.discardDraft')}</button>
    </>}
  </>;
  // The trail from Home (0.16.2): the page named by its main key, cut to the crumbs' limit.
  const back = <Crumbs crumbs={[home(() => navigate('')), { label: deck.name, go: () => navigate(`deck/${deck.id}`), own: true },
    isNew || !page ? { label: t('nav.newPage') } : { label: mainKeyOf(page.components), own: true }]} />;
  if (isNew || !page) return <>
    {notice}{back}
    <h1>{t('page.new.title')}</h1>
    {draft && <NewPageEditor draft={draft} deck={deck} busy={busy} persist={persist} save={save} cancel={cancel} />}
  </>;

  const [key, ...rest] = page.components;
  const locked = busy || Boolean(draft?.pending && !draft.errorCode);
  const editingId = editing ? draft?.componentId : undefined;
  // Shaping waits while a card is being edited; its Save and Cancel are right there.
  const disabled = Boolean(editingId) || busy;
  const known = new Set(page.components.map(item => item.id));
  const lost = editing && draft ? [...Object.keys(draft.texts), ...Object.keys(draft.fields ?? {})].filter(id => !known.has(id)) : [];
  const items = numbered(rest.map(item => ({ id: item.id, type: item.moduleType, label: moduleLabel(item.moduleType), component: item })));
  const restIds = rest.map(item => item.id);

  const mainKey = mainKeyOf(page.components);
  // A card's actions are ejected from its tab when the tab is clicked (D07);
  // a failed card keeps its Retry beside the tab. Choosing one closes them.
  const actions = (item: Component, title: string) => {
    const generated = isContentType(item.moduleType);
    const open = opened === item.id;
    if (!open && !(item.status === 'failed' && generated)) return null;
    // The question ejects beside the entry that asked, the menu still open.
    const asking = (kind: 'delete' | 'retry', button: ReactNode) => <span className="action-entry">
      {button}
      {confirming?.id === item.id && confirming.kind === kind && <ConfirmPanel kind={kind} title={title} family={isModuleType(item.moduleType) ? CATALOG[item.moduleType].family ?? 'notes' : 'notes'}
        onCancel={() => setConfirming(null)}
        onConfirm={() => {
          setConfirming(null); setOpened(null);
          if (kind === 'delete') vanish(item);
          else void run(() => generate({ scope: 'component', componentId: item.id }, true));
        }} />}
    </span>;
    const ask = (kind: 'delete' | 'retry') => () => setConfirming({ id: item.id, kind });
    // A component with nothing in it has nothing to lose: Delete and Retry act at once.
    const hasContent = readContent(item.moduleType, item.content).present;
    // An empty component is already only its tab: there is nothing to fold.
    const foldable = hasContent || item.status === 'failed';
    const isFolded = folded.has(item.id);
    const choose = (action: () => void) => () => { setOpened(null); action(); };
    let index = 0;
    const order = () => ({ '--i': index++ }) as CSSProperties;
    let entry = 0;
    const drop = () => ({ '--j': entry++ }) as CSSProperties;
    // Retry shows in the menu even where there is nothing to generate, unavailable.
    const retry = (style: CSSProperties) => <button style={style} className={item.status === 'failed' ? 'action-failed' : undefined} aria-label={t('action.retryNamed', { name: title })}
      aria-expanded={open && hasContent ? confirming?.id === item.id && confirming.kind === 'retry' : undefined}
      disabled={!generated || working || Boolean(editingId) || item.status === 'loading'}
      onClick={hasContent && open ? ask('retry') : choose(() => void run(() => generate({ scope: 'component', componentId: item.id })))}>
      <ActionIcon name="retry" />{t('common.retry')}</button>;
    // Closed, a failed card keeps only its Retry beside the tab.
    if (!open) return generated ? <div id={`actions-${item.id}`} className="card-actions" role="group" aria-label={t('card.actions', { card: title })}>{retry(order())}</div> : null;
    return <div id={`actions-${item.id}`} className="card-actions" role="group" aria-label={t('card.actions', { card: title })} data-open>
      {/* Actions holds what changes the card: Edit, Retry, Fold and Delete, always all
          four, as in deck settings; one that cannot act here shows unavailable. */}
      <SubmenuAction index={index++} icon="actions" label={t('card.actionsMenu')} name={t('card.actionsMenuFor', { card: title })}>
        {/* An empty parent can be written by hand too (D10, amended a fourth time). A spoken core has no text to edit (D24). */}
        <button style={drop()} aria-label={t('action.editNamed', { name: title })} disabled={isSpokenModule(item.moduleType) || Boolean(editingId) || item.status === 'loading'}
          onClick={choose(() => { if (isFolded) fold(item.id, false); begin(item.id); })}>
          <ActionIcon name="edit" />{t('common.edit')}</button>
        {asking('retry', retry(drop()))}
        <button style={drop()} aria-label={t(isFolded ? 'card.unfoldNamed' : 'card.foldNamed', { card: title })} disabled={!foldable} onClick={choose(() => fold(item.id, !isFolded))}>
          <ActionIcon name={isFolded ? 'unfold' : 'fold'} />{isFolded ? t('card.unfold') : t('card.fold')}</button>
        {asking('delete', <button style={drop()} className="action-delete" aria-label={t('action.deleteNamed', { name: title })} disabled={disabled || working || item.status === 'loading'}
          aria-expanded={hasContent ? confirming?.id === item.id && confirming.kind === 'delete' : undefined}
          onClick={hasContent ? ask('delete') : choose(() => vanish(item))}>
          <ActionIcon name="delete" />{t('common.delete')}</button>)}
      </SubmenuAction>
      {/* A parent's facets are chosen in its facet window (D13, 0.8.1). */}
      {/* It unfolds below Facet, which stays lit while the row stays out. */}
      {isParentType(item.moduleType) && facetsOf(item.moduleType).length > 0 && <button style={order()} data-facet-trigger
        aria-label={t('card.facetsOf', { card: title })} aria-expanded={facetWindow.holder === item.id && !facetWindow.closing}
        disabled={disabled || working || item.status === 'loading'} onClick={() => facetWindow.toggle(item.id)}>
        <ActionIcon name="facet" />{t('card.facet')}</button>}
      {/* About opens the module's page in the pages' sheet (D20, 0.13.0). */}
      {isWindowModule(item.moduleType) && <button style={order()} aria-label={t('shaping.about', { name: title })} aria-haspopup="dialog"
        onClick={choose(() => openAbout({ kind: 'module', module: item.moduleType }))}><ActionIcon name="about" />{t('card.about')}</button>}
      <SettingsAction index={index++} name={title} />
    </div>;
  };
  const editor = (item: Component, title: string, controls?: FacetControls) => {
    if (editingId !== item.id || !draft) return null;
    const tools = <>
      <div className="component-tools">
        <button disabled={busy} onClick={() => void cancel()}>{t('common.cancel')}</button>
        <button className="primary" disabled={busy} onClick={() => void save()}>{!draft.pending && <ButtonIcon name="check" />}{draft.pending ? t('common.trySavingAgain') : t('common.save')}</button>
      </div>
      {draft.error && <p className="notice error" role="alert">{draft.error}</p>}
    </>;
    // A facet, or the core (0.16.2), open on its own keeps its Save and Cancel below it (D10).
    if (draft.facet || draft.core) return <ComponentBody item={item} title={title} editable draft={draft} locked={locked} persist={persist} redraw={redraw}
      mainKey={mainKey} controls={controls} tools={tools} />;
    return <>
      <ComponentBody item={item} title={title} editable draft={draft} locked={locked} persist={persist} redraw={redraw} mainKey={mainKey} />
      {tools}
    </>;
  };

  // One card: its index tab (the family and label, which drags the
  // card and, clicked, ejects its actions beside it), its status only while
  // unfinished, and its content. An empty component is only its tab. Editing
  // is one card at a time; Save and Cancel live in that card.
  const card = (item: Component, title: string, { drag }: RowParts) => {
    const family = isModuleType(item.moduleType) ? CATALOG[item.moduleType].family ?? 'notes' : 'notes';
    const read = readContent(item.moduleType, item.content);
    const empty = !read.present && item.status !== 'loading' && item.status !== 'failed' && editingId !== item.id;
    const removeFacet = (facet: FacetType) => void run(async () => { await deleteFacet(item.id, item.moduleType as ParentType, facet); });
    // Confirmed in its row when the facet has content, as a card's Retry is beside its tab.
    const retryFacet = (facet: FacetType) => void run(() => generate({ scope: 'facet', componentId: item.id, facet }, true));
    const controls: FacetControls | undefined = isParentType(item.moduleType) ? { title, disabled: disabled || working || item.status === 'loading',
      onDelete: removeFacet, onRetry: retryFacet, asking: askingFacet?.id === item.id ? askingFacet : null,
      // A facet edits on its own (D10, 0.7.5), an empty one too (amended a sixth time).
      onEdit: facet => { setAskingFacet(null); begin(item.id, facet); }, facets: item.facets ?? [],
      // The core's own Edit (0.16.2), on a card that generated and whose core is written, not spoken.
      ...(read.present && !isSpokenModule(item.moduleType) ? { onEditCore: () => { setAskingFacet(null); beginCore(item.id); } } : {}),
      // The core's own Retry (D28), on a written core for the current main key; confirmed in its row.
      ...(offersCoreRetry(item.moduleType, parentContentOf(item.content), mainKey)
        ? { onRetryCore: () => void run(() => generate({ scope: 'core', componentId: item.id }, true)) } : {}),
      // A facet's heading drags it among the card's facets (D26).
      onMoveFacet: (facet, position) => moveFacet(item.id, item.moduleType as ParentType, facet, position),
      setAsking: (facet, kind = 'delete') => setAskingFacet(facet ? { id: item.id, facet, kind } : null),
      retrying: item.retryingFacet, failed: item.failedFacet,
      onRetryCard: () => void run(() => generate({ scope: 'component', componentId: item.id }, true)) } : undefined;
    // While it generates, a card is only its tab, with a spark running round
    // its edge; its content opens once there is some (0.6.3). A facet
    // regenerating on its own keeps the card open (0.7.3).
    const generating = item.status === 'loading' && !item.retryingFacet && editingId !== item.id;
    const isFolded = !empty && !generating && folded.has(item.id) && editingId !== item.id;
    const gone = vanishing.has(item.id);
    // The parent's facets as tags on the card's edge, or hung from its tab while it is only its tab (0.7.1).
    const layout: TagLayout = empty || generating || isFolded ? 'folded' : 'edge';
    // Which facets have content: none on a card that is only its tab; on
    // content outside the parent's layout, the sections cannot be told apart,
    // so no tag is marked.
    const { rendered } = read;
    const hasContent = (facet: FacetType) => rendered.kind === 'parent' && rendered.facets.some(each => each.facet === facet);
    // A facet the card's language rules out (a grammar facet on a foreign word, D374) has no heading on the
    // card (owner, 2026-11-28), so no tag either, unless the card still holds it or it is regenerating.
    const ruled = rendered.kind === 'parent' ? rendered.ruledOut : {};
    const tagFacets = (item.facets ?? []).filter(facet => ruled[facet as FacetType] !== 'language' || hasContent(facet as FacetType) || item.retryingFacet === facet);
    const tagCount = tagFacets.length;
    const tagged = Boolean(controls && tagCount);
    // While it is edited, a tag shows whether its facet has text in the draft (D09).
    const fieldDraft = editingId === item.id ? draft?.fields?.[item.id] : undefined;
    const filled = fieldDraft ? Object.entries(fieldDraft.facets).filter(([, text]) => hasText(text)).map(([facet]) => facet)
      : generating || !read.present ? [] : rendered.kind === 'parent' ? rendered.facets.map(each => each.facet) : undefined;
    const tags = controls ? <FacetTags holderId={item.id} parent={item.moduleType as ParentType} facets={tagFacets} filled={filled}
      layout={layout} title={title} retrying={item.retryingFacet} failed={item.failedFacet} /> : null;
    const facets = controls && facetWindow.holder === item.id ? <FacetWindow key={facetWindow.round} closing={facetWindow.closing} onGone={facetWindow.gone} holderId={item.id} parent={item.moduleType as ParentType} title={title}
      facets={item.facets ?? []} disabled={controls.disabled} hasContent={hasContent}
      onAdd={facet => addFacet(item.id, item.moduleType as ParentType, facet)}
      onRemove={async facet => { let saved = true; await run(async () => { saved = await deleteFacet(item.id, item.moduleType as ParentType, facet); }); return saved; }}
      onClose={refocus => {
        facetWindow.close();
        if (refocus) document.querySelector<HTMLElement>(`[data-component-id="${CSS.escape(item.id)}"] [data-facet-trigger]`)?.focus();
      }} /> : null;
    return <article className={`component fam-${family}`} data-empty={empty || undefined} data-generating={generating || undefined}
      data-folded={isFolded || undefined} data-vanishing={gone || undefined} data-tagged={tagged ? layout : undefined}
      style={tagged ? { '--tags': tagCount } as CSSProperties : undefined}
      data-component-id={item.id} data-type={item.moduleType} data-status={item.status ?? undefined} data-editing={editingId === item.id || undefined}>
      <div className="card-head" onKeyDown={event => {
        if (event.key !== 'Escape' || opened !== item.id) return;
        setOpened(null); setConfirming(null);
        (event.currentTarget.querySelector('.tab-button') as HTMLElement | null)?.focus();
      }}>
        <div className="card-tab">
          <h2><button type="button" className="tab-button" {...drag} aria-disabled={undefined}
            aria-expanded={opened === item.id} aria-controls={opened === item.id ? `actions-${item.id}` : undefined}
            onClick={() => setOpened(opened === item.id ? null : item.id)}>
            <FamilyIcon family={family} />
            <span className="tab-label">{title}</span>
          </button></h2>
          <Spark active={generating} />
          {generating && <span className="visually-hidden" role="status">{t('card.generatingStatus', { card: title })}</span>}
        </div>
        {editingId !== item.id && actions(item, title)}
        {facets}
      </div>
      {!empty && <div className="card-fold"><div className="card-fold-inner" inert={isFolded || undefined}>
        {item.status === 'failed' && <p className="card-status"><span className="list-status" data-status="failed">{t('status.generationFailed')}</span></p>}
        {editor(item, title, controls) || <Reveal status={item.status} title={title} failedFacet={item.failedFacet}
          facet={item.retryingFacet && isParentType(item.moduleType) && isFacetOf(item.moduleType, item.retryingFacet)
            ? { id: item.retryingFacet, name: facetName(item.moduleType, item.retryingFacet) }
            : item.retryingFacet === CORE_RETRY && isParentType(item.moduleType) ? { id: CORE_RETRY, name: coreLabel(item.moduleType, parentContentOf(item.content)?.header.kind === 'sentence' ? 'sentence' : 'word_phrase') } : undefined}><ComponentBody item={item} title={title} editable={false} draft={draft} locked={locked} redraw={redraw} persist={persist} mainKey={mainKey} controls={controls} /></Reveal>}
      </div></div>}
      {tags}
    </article>;
  };

  return <>
    {notice}{back}
    <div className="page-header" data-component-id={key.id} data-type="main-key" data-editing={editingId === key.id || undefined}>
      <div className="page-title">
        {/* 0.16.1: a quiet pencil right after the key edits it, and a ⋯ menu at the row's end holds Delete page. */}
        {editingId === key.id ? editor(key, t('module.mainKey')) : <div className="title-line">
          <div className="title-text"><MainKeyTitle text={mainKey} /></div>
          <button className="icon-button title-edit" aria-label={t('action.editNamed', { name: t('module.mainKey') })} title={t('action.editNamed', { name: t('module.mainKey') })}
            disabled={Boolean(editingId)} onClick={() => begin(key.id)}><PencilIcon /></button>
        </div>}
      </div>
      <div className="title-actions">
        <PageMenu disabled={busy || Boolean(editingId)} onDelete={() => void deletePage()} />
      </div>
    </div>
    {/* The page's audio clips (D24), read again whenever a card changes. */}
    <ClipsProvider pageId={page.id} version={page.components.map(item => `${item.id}:${item.status}:${item.attemptId ?? ''}`).join('|')}>
    <ShapingArea items={items} types={page.components.map(item => item.moduleType)} disabled={disabled}
      label={t('page.components')} where="page"
      // The server appends a module sent without a position, after anything added meanwhile.
      onAdd={(type, before) => { const at = countedBefore(restIds, before, vanishing); return addModule(type, at === null ? undefined : at + 1); }}
      onMove={(id, before) => {
        const skip = new Set(vanishing).add(id);
        return moveComponent(id, (countedBefore(restIds, before, skip) ?? restIds.filter(other => !skip.has(other)).length) + 1);
      }}
      renderLanding={type => <LandingCard type={type} />}
      renderItem={(item, parts) => card(item.component, item.label, parts)} />
    </ClipsProvider>
    {lost.map(id => <div key={id}>
      <p className="notice">{t('page.lostComponent')}</p>
      <pre>{draft!.texts[id] ?? draftText(draft!.fields![id]!)}</pre>
      <button onClick={() => void cancel()}>{t('common.discardDraft')}</button>
    </div>)}
    {!editingId && pendingSaves.map(item => <div className="notice" key={item.operationId}>
      <p>{t('save.waiting')}</p>
      <button onClick={() => void retryPendingSave(item.operationId)}>{t('common.trySavingAgain')}</button>
    </div>)}
  </>;
}
