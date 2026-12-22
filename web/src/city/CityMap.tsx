import { useEffect, useRef, type ReactNode } from 'react';
import './city.css';
import './panel.css';
import { startCity, type CityEngine } from './engine.ts';

interface Props {
  /** False while a window covers the map. */
  active: boolean;
  /** Buttons of the open windows, for the bar at the bottom. */
  taskbar: ReactNode;
}

function toggleFullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen();
}

/**
 * The frame of the City Map. The engine fills the elements with an ID and changes their
 * text, so apart from `taskbar` everything React renders here must stay constant.
 */
export function CityMap({ active, taskbar }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const help = useRef<HTMLDialogElement>(null);
  const engine = useRef<CityEngine>(null);
  const closeHelp = () => help.current?.close();

  useEffect(() => {
    const city = startCity(root.current!);
    engine.current = city;
    return () => city.dispose();
  }, []);
  useEffect(() => engine.current?.setActive(active), [active]);

  return (
    <div ref={root} className="city" data-active={active}>
      <main id="map" tabIndex={-1} aria-label="Interactive city">
        <svg width="100%" height="100%">
          <g id="scene" />
        </svg>
        <div id="tags" />
      </main>

      <header>
        <div className="title">
          <span className="skyline" aria-hidden="true" />
          <h1>mayor.exe — New York Harbor</h1>
          <b id="demo" className="demo" hidden>
            DEMO · fictional data
          </b>
          <div className="space" />
          <button
            type="button"
            className="control"
            aria-label="City help"
            onClick={() => help.current?.showModal()}
          >
            ?
          </button>
          <button
            type="button"
            className="control"
            aria-label="Toggle fullscreen"
            onClick={toggleFullscreen}
          >
            □
          </button>
        </div>
        <nav aria-label="City">
          <button type="button" id="home" aria-label="City">
            <u>C</u>ity
          </button>
          <button type="button" id="crew" />
          <a href="/desk.html">Work desk</a>
          <a href="/desk.html#briefing" title="Since last check-in">
            Briefing
          </a>
          <a href="/district.html">3D district</a>
          <div className="space" />
          <div id="lenses" role="group" aria-label="Highlight agents" />
        </nav>
      </header>

      <aside id="panel" tabIndex={-1} aria-label="Inspector" hidden>
        <div className="title">
          District inspector
          <div className="space" />
          <button
            type="button"
            id="panel-minimize"
            className="control"
            aria-label="Minimize inspector"
            title="Minimize inspector"
          >
            _
          </button>
          <button
            type="button"
            id="panel-close"
            className="control"
            aria-label="Close and return to city"
            title="Close and return to city"
          >
            ×
          </button>
        </div>
        <div id="panel-content" />
      </aside>

      <footer>
        <div className="tasks-bar">
          <div id="key">
            <span>■</span> Codex　<i>■</i> Claude
          </div>
          <div className="taskbar">
            {taskbar}
            <button type="button" id="panel-restore" hidden />
          </div>
        </div>
        <div className="tools">
          <button type="button" id="motion">
            Pause
          </button>
          <button type="button" id="next" />
          <button type="button" id="fit" title="City overview">
            Overview
          </button>
          <button type="button" id="out" aria-label="Zoom out">
            −
          </button>
          <button type="button" id="in" aria-label="Zoom in">
            +
          </button>
        </div>
        <div id="clock">Connecting…</div>
      </footer>

      <dialog ref={help} aria-label="mayor.exe Help">
        <div className="title">
          mayor.exe Help
          <div className="space" />
          <button
            type="button"
            className="control"
            aria-label="Close help"
            onClick={closeHelp}
          >
            ×
          </button>
        </div>
        <section>
          <b>Local agent dashboard</b>
          <p>
            Monitored districts have one robot-topped building per open session. Select it
            for recent conversation history. Select a district for its full roster,
            including finished turns. Open the desk to restore hidden sessions.
          </p>
          <p>
            ! Error　 ? Possible input　 … Check progress
            <br />▶ Working　 Ⅱ Idle or interrupted
          </p>
          <p>
            Traffic queues mark errors and possible questions. Silence for ten minutes
            prompts a check. Status is inferred from local events.
          </p>
          <p>
            Use Send or ⌘ Enter to reply to a selected agent. Enter adds a new line.
            Select Working to see running sessions and their background agents. Green
            markers show active offices and the number of recent background agents. Press
            N for the next item, drag to pan, scroll to zoom and press 0 for the overview.
          </p>
          <p>
            The desk and the 3D district open as windows over the map. A minimized window
            or inspector waits in the bar at the bottom and returns as you left it.
          </p>
          <button type="button" onClick={closeHelp}>
            OK
          </button>
        </section>
      </dialog>
    </div>
  );
}
