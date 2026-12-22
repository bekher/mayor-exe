import ui from './ui.module.css';

/** For title bars. Keeps fictional data from passing as real work. */
export const DemoMarker = ({ demo }: { demo?: boolean }) =>
  demo ? <strong className={ui.demo}>DEMO · fictional data</strong> : null;
