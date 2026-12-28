import { COMPASS } from '../district/scene/view.ts';

/** The camera stays beside the district picker, including on the harbor overview. */
export function MapTools() {
  return (
    <div id="map-tools" role="group" aria-label="Map camera">
      <select id="district-picker" aria-label="District" title="Focus a district" />
      <div className="projection">
        <button type="button" id="flat" title="Show the 2D map">
          2D
        </button>
        <button type="button" id="depth" title="Explore this district in 3D">
          3D
        </button>
      </div>
      <div className="rotation" role="group" aria-label="Rotate district">
        {turn('left', 'Q')}
        <div className="compass">
          <svg width="12" height="20" viewBox="0 0 12 20" aria-hidden="true">
            <path fill="#bd301e" d="M6 0 11 10 6 8 1 10Z" />
            <path fill="#000080" d="M6 20 11 10 6 8 1 10Z" />
          </svg>
          <b aria-hidden="true" id="bearing">
            N
          </b>
          <select id="direction" aria-label="Direction at the top">
            {[0, 3, 2, 1].map((stop) => (
              <option value={stop} key={stop}>
                {COMPASS[stop]}
              </option>
            ))}
          </select>
        </div>
        {turn('right', 'E')}
      </div>
      <button
        type="button"
        id="center"
        aria-label="Recenter map"
        title="Recenter on the selection (F)"
        aria-keyshortcuts="F"
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <path d="M1 7V2H7M13 2H19V7M19 13V18H13M7 18H1V13" />
          <circle cx="10" cy="10" r="3" fill="currentColor" />
        </svg>
      </button>
    </div>
  );
}

function turn(side: 'left' | 'right', key: string) {
  const label = 'Turn ' + side;
  return (
    <button
      type="button"
      id={'turn-' + side}
      aria-label={label}
      aria-keyshortcuts={key}
      title={label + ' in 3D (' + key + ')'}
    >
      <svg
        width="20"
        height="20"
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        aria-hidden="true"
      >
        <path
          transform={side === 'right' ? 'translate(20 0) scale(-1 1)' : undefined}
          d="M3 3V9H9 M3 9A7 7 0 1 1 6 16"
        />
      </svg>
    </button>
  );
}
