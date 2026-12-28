// What the inspector shows: a district, the crews, running work or one session.
import {
  activityLabel,
  ago,
  group,
  GROUPS,
  resumeCommand,
  working,
  type SessionView,
} from '../../../shared/sessions.ts';
import { hasBuilding as isOpen } from '../district/scene/scene.ts';
import { PUBLIC_DEMO } from '../live/edition.ts';
import { createComposers } from './composer.ts';
import { button, el } from './dom.ts';
import type { CityData } from './feed.ts';
import { NEIGHBORHOODS } from './harbor.ts';
import type { createReader } from './reader.ts';

export type Subject =
  | { kind: 'district'; i: number }
  | { kind: 'session'; i: number; id: string }
  | { kind: 'crews' }
  | { kind: 'working' };

export interface PanelEvents {
  onOpen(subject: Subject): void;
  /** Hides a session until a time, or restores it. Returns false when storage is blocked. */
  onHide(t: SessionView, until: number | null): boolean;
}

/** Sessions with an office: neither finished nor hidden. */
export { isOpen };

const HOUR = 3600000;

export function createPanel(
  content: HTMLElement,
  reader: ReturnType<typeof createReader>,
  { onOpen, onHide }: PanelEvents,
) {
  const composer = createComposers();
  /** The session whose details are unfolded. */
  let infoFor: string | null = null;

  function row(t: SessionView) {
    const meta = [
      GROUPS[group(t)],
      t.provider,
      ago(t.at, Date.now()),
      ...(!isOpen(t) ? ['no building'] : []),
    ].join(' · ');
    const node = button('', () => onOpen({ kind: 'session', i: t.i, id: t.id }), 'row');
    node.append(el('small', '', meta), t.text);
    if (working(t)) {
      node.append(el('strong', 'activity', '▶ ' + activityLabel(t)));
      for (const task of t.background ?? []) node.append(el('br'), task.name);
    }
    return node;
  }

  function district(i: number, { sessions, districts }: CityData) {
    const local = sessions.filter((t) => t.i === i && !t.hidden);
    const finished = local.filter((t) => t.state === 'done').length;
    return [
      el('small', '', NEIGHBORHOODS[i]),
      el('h2', '', districts[i].name),
      el(
        'p',
        '',
        districts[i].monitored
          ? local.length + ' sessions · ' + finished + ' finished'
          : 'Outside the local observer',
      ),
      ...local.map(row),
    ];
  }

  function crews({ sessions, districts }: CityData) {
    const open = sessions.filter(isOpen);
    return [
      el('h2', '', 'City crews'),
      el('small', '', 'Blue · Codex　Orange · Claude'),
      ...districts.flatMap(({ name }, i) => {
        const team = open.filter((t) => t.i === i);
        return team.length ? [el('h3', '', name), ...team.map(row)] : [];
      }),
    ];
  }

  function running({ sessions }: CityData) {
    const active = sessions.filter((t) => isOpen(t) && working(t));
    return [
      el('h2', '', 'Working now'),
      ...(active.length ? [] : ['No recent work detected.']),
      ...active.flatMap((t) => [el('h3', '', t.project), row(t)]),
    ];
  }

  function session(t: SessionView, demo: boolean) {
    const meta = el(
      'div',
      'session-meta',
      el('small', '', t.reason),
      el('small', '', new Date(t.at).toLocaleString() + ' · ' + t.cwd),
      el('small', '', t.thread),
    );
    const info = button('Session info', () => {
      infoFor = infoFor === t.id ? null : t.id;
      showInfo();
    });

    function showInfo() {
      meta.hidden = infoFor !== t.id;
      info.setAttribute('aria-expanded', String(!meta.hidden));
    }
    showInfo();

    const back = button('‹ ' + t.project, () => onOpen({ kind: 'district', i: t.i }));
    const body = el(
      'div',
      'inspector-body',
      el('div', '', back, info),
      el('small', '', [t.provider, t.label, GROUPS[t.state]].join(' · ')),
      el('h2', '', t.text),
      ...tasks(t),
      meta,
      reader.show(t),
    );
    return [body, composer(t, demo), actions(t, demo)];
  }

  function tasks(t: SessionView) {
    if (!t.background?.length) return [];
    return [
      el(
        'div',
        'tasks',
        el('b', '', '▶ ' + activityLabel(t)),
        ...t.background.map((task) => {
          const tool = task.tool ? 'Last tool · ' + task.tool + ' · ' : '';
          return el(
            'div',
            '',
            task.name,
            el('small', '', tool + ago(task.at, Date.now())),
          );
        }),
      ),
    ];
  }

  function actions(t: SessionView, demo: boolean) {
    const bar = el('div', 'session-actions');

    // Fictional sessions have nothing to open or resume.
    if (!PUBLIC_DEMO && !demo) {
      if (t.provider === 'Codex') {
        const link = el('a', '', 'Open in Codex ↗');
        link.href = 'codex://threads/' + t.thread;
        bar.append(link);
      }
      const command = resumeCommand(t);
      const copy = button('Copy resume command', async () => {
        try {
          await navigator.clipboard.writeText(command);
          copy.textContent = 'Copied';
        } catch {
          bar.append(el('code', '', command));
        }
      });
      copy.title = 'Resume manually in a terminal. Check for an existing session first.';
      bar.append(copy);
    }

    const hide = (label: string, until: () => number | null) =>
      button(label, () => {
        if (!onHide(t, until())) bar.append(el('p', '', 'Browser storage unavailable'));
      });
    if (t.hidden) bar.append(hide('Restore locally', () => null));
    else
      bar.append(
        hide('Snooze 1h', () => Date.now() + HOUR),
        hide('Dismiss locally', () => Number.MAX_SAFE_INTEGER),
      );
    return bar;
  }

  function nodes(subject: Subject, data: CityData): (Node | string)[] {
    switch (subject.kind) {
      case 'district':
        return district(subject.i, data);
      case 'crews':
        return crews(data);
      case 'working':
        return running(data);
      case 'session': {
        const t = data.sessions.find((t) => t.id === subject.id);
        return t ? session(t, data.demo) : [];
      }
    }
  }

  return {
    show(subject: Subject, data: CityData) {
      content.replaceChildren(...nodes(subject, data));
    },

    clear() {
      content.replaceChildren();
    },

    /** A short name for the bar at the bottom. */
    title(subject: Subject, { sessions, districts }: CityData) {
      switch (subject.kind) {
        case 'district':
          return districts[subject.i].name;
        case 'crews':
          return 'City crews';
        case 'working':
          return 'Working now';
        case 'session':
          return sessions.find((t) => t.id === subject.id)?.text ?? 'Session';
      }
    },
  };
}
