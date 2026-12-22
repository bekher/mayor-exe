import { PUBLIC_DEMO } from '../live/edition.ts';
import css from './GetLink.module.css';

export const REPOSITORY = 'https://github.com/bekher/mayor-exe';

/** Where the real thing is. Only for the public demo, since everyone else already has it. */
export const GetLink = () =>
  PUBLIC_DEMO ? (
    <a className={css.get} href={REPOSITORY} target="_blank" rel="noopener noreferrer">
      Get mayor.exe
    </a>
  ) : null;
