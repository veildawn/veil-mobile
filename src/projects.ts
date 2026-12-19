import type { Copy } from './copy.ts';
import type { PairedHost, Project, VeilThread } from './transport.ts';

export type Filter = 'all' | 'needsYou' | 'running';
export type Section = 'needsYou' | 'recent' | 'closed' | 'projects';
export type LibraryRow =
  | { kind: 'section'; key: Section; count: number; expanded: boolean; more?: boolean }
  | { kind: 'project'; key: string; name: string; count: number; expanded: boolean }
  | { kind: 'create'; key: string; project: Project }
  | { kind: 'attention'; key: string; count: number }
  | { kind: 'empty'; key: string }
  | { kind: 'thread'; key: string; thread: VeilThread; subtitle?: string; nested: boolean };

export function modelIcon(host: PairedHost) {
  const model = (host.model || host.name).toLowerCase().replace(/[ _-]/g, '');
  if (model.includes('macbookair')) return 'air';
  if (model.includes('macbook')) return 'pro';
  if (model.includes('macmini')) return 'mini';
  if (model.includes('macstudio')) return 'studio';
  if (model.includes('imac')) return 'imac';
  if (model.includes('macpro')) return 'tower';
  return 'unknown';
}

export function closed(thread: VeilThread) {
  return !!thread.lifecycle && thread.lifecycle !== 'active';
}

export function threadStatus({ lifecycle, status, needsYou, pending }: VeilThread) {
  if (lifecycle && lifecycle !== 'active') return lifecycle;
  if (!status || status === 'unknownStatus' || status === 'idle') {
    if (needsYou || pending) return 'needsYou';
    return status ?? 'unknownStatus';
  }
  return status;
}

export function inProgress(thread: VeilThread) {
  return ['queued', 'preparing', 'starting', 'running', 'waitingApproval', 'waitingAnswer']
    .includes(threadStatus(thread));
}

export function statusColor(state: ReturnType<typeof threadStatus>) {
  switch (state) {
    case 'failed': case 'limited': return 'danger';
    case 'running': case 'starting': case 'preparing': return 'addition';
    case 'waitingAnswer': case 'waitingApproval': case 'waitingGate': case 'handback':
    case 'cannotRun': case 'interrupted': case 'needsYou': return 'warning';
    default: return 'secondary';
  }
}

const projectOrder = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const previewSize = 5;

// Mirror VeilClientRuntime.SidebarPlan. The phone places Recent above Projects.
// Expanded project rows and attention rows must never also appear in Recent.
export function libraryRows(
  threads: readonly VeilThread[], filter: Filter, query: string,
  expansion: ReadonlyMap<string, boolean>, copy: Copy, projects: Project[] = [], canCreate = false,
): LibraryRow[] {
  const needle = query.trim().toLocaleLowerCase();
  const filtered = !!needle || filter !== 'all';
  const groups = new Map<string, { name: string; threads: VeilThread[] }>();
  for (const project of projects) {
    groups.set(project.id, { name: project.name || copy.unknownProject, threads: [] });
  }
  const rows: LibraryRow[] = [];
  const attentionOpen = expansion.get('needsYou') ?? true;
  const attentionCounts = new Map<string, number>();
  const recent: VeilThread[] = [], waiting: VeilThread[] = [], history: VeilThread[] = [];
  const sorted = [...threads].sort((a, b) =>
    Number(!closed(b) && !!b.pinned) - Number(!closed(a) && !!a.pinned) ||
    (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0) || (a.id === b.id ? 0 : a.id < b.id ? 1 : -1));
  const projectsOpen = expansion.get('projects') ?? true;
  const title = (t: VeilThread) => t.title || copy.untitled;
  const project = (t: VeilThread) => t.projectId ? t.projectName?.trim() || copy.unknownProject : copy.ungrouped;

  for (const t of sorted) {
    const id = t.projectId;
    if (id && !groups.has(id)) groups.set(id, { name: project(t), threads: [] });
    if (!filtered && t.delegated && !t.pinned && !closed(t)) continue;
    if (filter !== 'all' && closed(t)) continue;
    if (filter === 'needsYou' && !t.needsYou && !t.pending) continue;
    if (filter === 'running' && !inProgress(t)) continue;
    if (needle && ![title(t), project(t)].some(value => value.toLocaleLowerCase().includes(needle))) continue;
    if (filtered) recent.push(t);
    else if (closed(t)) history.push(t);
    else if (t.needsYou || (t.pinned && t.pending)) {
      waiting.push(t);
      if (id && attentionOpen) attentionCounts.set(id, (attentionCounts.get(id) ?? 0) + 1);
      else if (id) groups.get(id)?.threads.push(t);
    } else {
      if (id) groups.get(id)?.threads.push(t);
      if (!id || !projectsOpen || !expansion.get('p:' + id)) recent.push(t);
    }
  }

  function section(key: Section, count: number, more = false) {
    const expanded = expansion.get(key) ?? key !== 'closed';
    if (count) rows.push({ kind: 'section', key, count, expanded, more });
    return count > 0 && expanded;
  }
  function append(items: VeilThread[], nested = false, limit = items.length) {
    const first = new Map<string, string>(), duplicate = new Set<string>();
    for (const t of items) {
      const name = title(t), id = t.projectId || '';
      if (first.has(name) && first.get(name) !== id) duplicate.add(name);
      first.set(name, id);
    }
    for (const thread of items.slice(0, limit)) {
      const subtitle = filtered || duplicate.has(title(thread)) ? project(thread) : undefined;
      rows.push({ kind: 'thread', key: 't:' + thread.id, thread, subtitle, nested });
    }
  }
  if (filtered) {
    append(recent);
    return rows;
  }
  if (section('needsYou', waiting.length)) append(waiting);
  const truncate = groups.size > 0 && recent.length > previewSize;
  if (section('recent', recent.length, truncate)) {
    append(recent, false, truncate && !expansion.get('more') ? previewSize : recent.length);
  }
  if (section('projects', groups.size)) {
    for (const [id, group] of [...groups].sort((a, b) =>
      projectOrder.compare(a[1].name, b[1].name) || a[0].localeCompare(b[0]))) {
      const key = 'p:' + id, expanded = expansion.get(key) ?? false;
      const attention = attentionCounts.get(id) ?? 0;
      rows.push({ kind: 'project', key, name: group.name, count: group.threads.length + attention, expanded });
      if (expanded && canCreate) rows.push({ kind: 'create', key: 'new:' + id, project: { id, name: group.name } });
      if (expanded && attention) rows.push({ kind: 'attention', key: 'attention:' + id, count: attention });
      if (expanded && !attention && !group.threads.length) rows.push({ kind: 'empty', key: 'empty:' + id });
      if (expanded) append(group.threads, true);
    }
  }
  if (section('closed', history.length)) append(history);
  return rows;
}
