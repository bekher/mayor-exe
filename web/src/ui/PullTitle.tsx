/** Demo PRs belong to a made-up organisation, so their addresses are never links. */
export const PullTitle = ({
  url,
  title,
  demo,
}: {
  url: string;
  title: string;
  demo?: boolean;
}) =>
  demo ? (
    <b>{title}</b>
  ) : (
    <a href={url} target="_blank" rel="noopener noreferrer">
      {title} ↗
    </a>
  );
