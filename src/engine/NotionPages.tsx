import { useEffect, useState } from 'react';
import { ServiceLogo } from '../components/ServiceLogo';
import { useI18n } from '../i18n';
import { get, post } from './api';
import { useAction } from './useAction';
import { usePoll } from './usePoll';

export const notionEntry = (id: string, title: string) => `notion:${id}/${title}`;
export const notionTitle = (folder: string) => (folder.startsWith('notion:') ? folder.slice(folder.indexOf('/') + 1) : null);

/** Picks a page of the student's Notion, after they have allowed Tiwi in their browser. */
export function NotionPages({ search, taken, onFollow, onClose }: { search: string; taken: string[]; onFollow: (folder: string) => void; onClose: () => void }) {
  const { t } = useI18n();
  const [status] = usePoll<{ connected: boolean }>('/api/notion', 2000);
  const [query, setQuery] = useState(search);
  const [found, setFound] = useState<{ id: string; title: string }[] | null>(null);
  const [asked, setAsked] = useState(false);
  const [authorizationUrl, setAuthorizationUrl] = useState('');
  const action = useAction();
  const connected = status?.connected;

  const connect = () =>
    action.run(async () => {
      setAsked(true);
      const { url } = await post<{ url: string }>('/api/notion/connect', {});
      setAuthorizationUrl(url);
      window.open(url, '_blank', 'noopener');
    });

  useEffect(() => {
    if (connected === false && !asked) void connect();
  }, [connected]);

  // A short wait, so that a word being typed is not searched letter by letter
  useEffect(() => {
    if (!connected) return;
    let gone = false;
    const timer = window.setTimeout(
      () =>
        void action.run(async () => {
          const got = await get<{ pages: { id: string; title: string }[] }>(`/api/notion/search?q=${encodeURIComponent(query)}`);
          if (!gone) setFound(got.pages);
        }),
      400,
    );
    return () => {
      gone = true;
      window.clearTimeout(timer);
    };
  }, [connected, query]);

  return (
    <div className="kb-stack kb-tight">
      {connected ? (
        <>
          <div className="kb-row">
            <ServiceLogo name="notion" />
            <input className="tiwi-input kb-grow" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t.setup.notionSearch} aria-label={t.setup.notionSearch} />
          </div>
          {found?.filter((p) => !taken.some((f) => f.startsWith(`notion:${p.id}/`))).map((p) => (
            <div key={p.id} className="kb-row kb-split">
              <span>{p.title}</span>
              <button type="button" className="tiwi-btn" onClick={() => onFollow(notionEntry(p.id, p.title))}>{t.setup.follow}</button>
            </div>
          ))}
          {found && !found.length && query.trim() && <p className="kb-caption">{t.setup.notionNone}</p>}
        </>
      ) : authorizationUrl ? (
        <div>
          <p className="kb-caption kb-row" role="status">
            <ServiceLogo name="notion" />
            <span>{t.setup.notionAllow}</span>
          </p>
          <a className="kb-link kb-tap" href={authorizationUrl} target="_blank" rel="noreferrer">{t.start.openPage}</a>
        </div>
      ) : action.busy ? (
        <p className="kb-caption" role="status">{t.setup.notionConnecting}</p>
      ) : null}
      {action.error && <div className="tiwi-error" role="alert">{action.error}</div>}
      <div className="kb-row">
        {connected === false && action.error && <button type="button" className="tiwi-btn" onClick={() => void connect()}>{t.start.retry}</button>}
        <button type="button" className="kb-link kb-tap" onClick={onClose}>{connected ? t.common.close : t.common.cancel}</button>
      </div>
    </div>
  );
}
