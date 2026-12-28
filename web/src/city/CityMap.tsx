import { APPS } from '../desktop/routes.ts';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { DistrictRenderer } from '../district/renderer/renderer.ts';
import { StatsPanel } from '../district/StatsPanel.tsx';
import { MapTools } from './MapTools.tsx';
import './city.css';
import './perspective.css';
import './panel.css';
import { GetLink } from '../launch/GetLink.tsx';
import { Manual } from '../launch/Manual.tsx';
import { startCity, type CityEngine, type OnCounts } from './engine.ts';

interface Props {
  /** False while a window covers the map. */
  active: boolean;
  /** Buttons of the open windows, for the bar at the bottom. */
  taskbar: ReactNode;
  /** Starts the tour, from Help. */
  onTour?(): void;
  /** Shows the boot screen again. Given from the start or never, like all of the frame. */
  onReplay?(): void;
  /** Receives the numbers on the map. The engine keeps the callback it starts with. */
  onCounts?: OnCounts;
}

function toggleFullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen();
}

/**
 * The frame of the City Map. The engine fills the elements with an ID and changes their
 * text, so the frame stays mounted as the camera and taskbar change.
 */
export function CityMap({ active, taskbar, onTour, onReplay, onCounts }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const help = useRef<HTMLDialogElement>(null);
  const [stats, setStats] = useState<DistrictRenderer | null>(null);
  const engine = useRef<CityEngine>(null);
  const closeHelp = () => help.current?.close();
  /** The dialog hands the focus back first, so what comes next can take it. */
  const leaveHelp = (next?: () => void) => () => {
    closeHelp();
    next?.();
  };

  useEffect(() => {
    const city = startCity(root.current!, setStats, onCounts);
    engine.current = city;
    return () => city.dispose();
  }, []);
  useEffect(() => engine.current?.setActive(active), [active]);

  return (
    <div ref={root} className="city" data-active={active}>
      <main id="map" tabIndex={-1} aria-label="Interactive city">
        <div id="harbor">
          <svg width="100%" height="100%">
            <g id="scene" />
          </svg>
          <div id="tags" />
        </div>
        <div id="district-view" hidden>
          <canvas tabIndex={0} role="application" aria-describedby="district-help" />
          <div id="labels" aria-hidden="true" />
          <p id="district-help" className="spoken">
            Use Q and E to turn, arrows to pan, plus and minus to zoom, F to recenter and
            0 to see the whole city. The inspector lists every session in this district.
          </p>
          {stats && active && <StatsPanel renderer={stats} />}
        </div>
        <div id="camera-status" role="status" className="spoken" />
        <div id="camera-error" role="alert" hidden>
          <span />
          <button type="button" className="control" aria-label="Dismiss camera message">
            ×
          </button>
        </div>
      </main>

      <header>
        <div className="title">
          <span className="skyline" aria-hidden="true" />
          <h1>mayor.exe — New York Harbor</h1>
          <b id="demo" className="demo" hidden>
            DEMO · fictional data
          </b>
          <div className="space" />
          <GetLink />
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
          <a href={APPS.desk.path}>Work desk</a>
          <a href={APPS.desk.path + '#briefing'} title="Since last check-in">
            Briefing
          </a>
          <div className="space" />
          <MapTools />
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
        <small id="missing-session" role="status" hidden>
          The linked session is no longer available.
        </small>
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
          <Manual />
          <div className="choices">
            <button type="button" onClick={leaveHelp(onTour)}>
              Show me around
            </button>
            {onReplay && (
              <button type="button" onClick={leaveHelp(onReplay)}>
                Replay the boot
              </button>
            )}
            <button type="button" onClick={closeHelp}>
              OK
            </button>
          </div>
        </section>
      </dialog>
    </div>
  );
}
