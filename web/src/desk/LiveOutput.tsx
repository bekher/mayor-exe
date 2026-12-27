import type { Provider } from '../../../shared/contracts.ts';
import { ago, GROUPS, working } from '../../../shared/sessions.ts';
import { Reader } from '../inspector/Reader.tsx';
import type { City } from '../live/useCity.ts';
import ui from '../ui/ui.module.css';
import css from './LiveOutput.module.css';

export type Choices = Partial<Record<Provider, string>>;
interface Props {
  city: City;
  choices: Choices;
  onChoose(provider: Provider, id: string): void;
  onOpen(id: string): void;
}

export function LiveOutput(props: Props) {
  return (
    <main aria-label="Live output" className={css.pair}>
      <Output provider="Claude" {...props} />
      <Output provider="Codex" {...props} />
    </main>
  );
}

function Output({
  provider,
  city,
  choices,
  onChoose,
  onOpen,
}: Props & { provider: Provider }) {
  const { snapshot, sessions, now, connected } = city;
  const visible = sessions
    .filter((t) => !t.hidden && t.provider === provider)
    .sort((a, b) => b.at - a.at);
  const jobs = visible.filter(working);
  const chosen = visible.find((t) => t.id === choices[provider]);
  const session = chosen ?? jobs[0] ?? visible[0];
  const source = snapshot?.providers.find((p) => p.provider === provider);
  const name = provider === 'Claude' ? 'Claude Code' : provider;

  return (
    <section className={ui.sunken + ' ' + css.panel} aria-label={name}>
      <div className={css.top}>
        <h2 data-provider={provider}>{name}</h2>
        {session && (
          <>
            <small>{connected ? jobs.length + ' working' : 'Disconnected'}</small>
            <button className={ui.button} onClick={() => onOpen(session.id)}>
              Open in queue →
            </button>
          </>
        )}
      </div>
      {session ? (
        <>
          <select
            className={ui.field}
            aria-label={name + ' session'}
            value={chosen?.id ?? ''}
            onChange={(e) => onChoose(provider, e.target.value)}
          >
            <option value="">Auto · latest active or most recent</option>
            {visible.map((t) => (
              <option key={t.id} value={t.id}>
                {GROUPS[t.state]} · {t.project} · {t.text} · {t.thread.slice(-5)}
              </option>
            ))}
          </select>
          <div className={css.context}>
            <small>
              {session.project} · {session.label} · {GROUPS[session.state]} ·{' '}
              {ago(session.at, now)}
            </small>
            <h3>{session.text}</h3>
          </div>
          <Reader
            session={session}
            demo={snapshot?.demo}
            connected={connected}
            fill
            onInspect={chosen ? undefined : () => onChoose(provider, session.id)}
          />
        </>
      ) : (
        <p>
          {!snapshot
            ? city.status
            : !source
              ? name + ' is not configured.'
              : !source.available
                ? name + ' is unavailable.'
                : 'No visible sessions. Check Hidden in the queue.'}
        </p>
      )}
    </section>
  );
}
