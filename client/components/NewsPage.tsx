import { useEffect, useState } from 'react';
import { Newspaper } from 'lucide-react';
import type { NewsEvent, Paginated } from '../../shared/types';
import type { GamePageProps } from '../lib/page';
import { api } from '../lib/api';
import { formatDate } from '../lib/format';
import { LoadingBlock, Pagination } from './ui';

export function NewsPage({ dashboard }: GamePageProps) {
  const [result, setResult] = useState<Paginated<NewsEvent> | null>(null);
  const [page, setPage] = useState(1);
  const [error, setError] = useState('');
  const saveId = dashboard.save.id;

  useEffect(() => {
    let active = true;
    api.news(saveId, page).then((data) => { if (active) setResult(data); }).catch((reason) => { if (active) setError(reason.message); });
    return () => { active = false; };
  }, [saveId, page, dashboard.save.updatedAt]);

  const [lead, ...stories] = result?.items ?? [];
  return (
    <div className="news-page">
      <header className="newspaper-masthead"><span>NEW YORK · ART & CULTURE</span><h2>The Gallery Wire</h2><p>Edizione simulata · settimana {dashboard.save.week} · {formatDate(dashboard.save.gameDate, true)}</p></header>
      {error && <div className="form-error">{error}</div>}
      {!result ? <LoadingBlock label="Composizione del giornale" /> : <>
        {lead && <article className="lead-story"><div className="lead-story-label"><Newspaper size={17} /> IN PRIMO PIANO · {lead.category}</div><h2>{lead.headline}</h2><p>{lead.body}</p><footer>Settimana {lead.week} · {formatDate(lead.gameDate, true)}</footer></article>}
        <div className="news-story-grid">{stories.map((story) => <article className="news-story" key={story.id}><span className="eyebrow">{story.category}</span><h3>{story.headline}</h3><p>{story.body}</p><footer><span className={`news-tone ${story.tone}`} /> Settimana {story.week} · {formatDate(story.gameDate)}</footer></article>)}</div>
        {result.items.length === 0 && <p className="panel-note">Non ci sono notizie in archivio.</p>}
        <Pagination page={result.page} totalPages={result.totalPages} onPage={setPage} />
      </>}
    </div>
  );
}
