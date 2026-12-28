import { useRef, useState } from 'react';
import { E, save } from './engine.js';
import { Icon } from './parts.jsx';
import { msg, plural, t } from './words.js';

const V = E.views;

/* Named views of the activity table. They last as long as the tab, unless the
   reader saves them to a file. */
export function Views({ views, setViews, now, apply }) {
  const [name, setName] = useState('');
  const [said, setSaid] = useState(null);
  const file = useRef(null);
  const menu = useRef(null);
  const field = useRef(null);
  const keep = event => {
    event.preventDefault();
    const next = V.put(views, { ...now, name });
    if (next) { setViews(next); setName(''); setSaid([msg('Saved: {name}'), { name: name.trim() }]); }
    else setSaid([name.trim() ? msg('There is no room for another view. Delete one first.') : msg('Give the view a name.')]);
  };
  const open = async f => {
    const found = f.size > V.LONGEST.file ? null : V.load(await f.text());
    const next = found && found.reduce((list, view) => list && V.put(list, view), views);
    if (next) setViews(next);
    setSaid(next ? [msg('{n} opened.'), { n: () => plural(found.length, 'view') }] : [found ? msg('There is no room for these views. Delete some first.') : msg('This file does not hold saved views.')]);
  };
  const use = view => { apply(view); menu.current.open = false; menu.current.querySelector('summary').focus(); };
  const remove = view => { setViews(views.filter(v => v !== view)); setSaid([msg('Deleted: {name}'), { name: view.name }]); field.current.focus(); };
  return (
    <details className="menu views" ref={menu} onKeyDown={e => { if (e.key === 'Escape' && menu.current.open) { e.stopPropagation(); menu.current.open = false; menu.current.querySelector('summary').focus(); } }}>
      <summary className="button">{t('Views')}</summary>
      <div>
        {views.length > 0 && <ul>{views.map(v => <li key={v.name}><button type="button" className="link" onClick={() => use(v)}><bdi>{v.name}</bdi></button><button type="button" className="icon-button" aria-label={t('Delete {name}', { name: v.name })} onClick={() => remove(v)}><Icon name="close" /></button></li>)}</ul>}
        <form onSubmit={keep}><div className="field"><label htmlFor="view-name">{t('Name this view')}</label><input id="view-name" ref={field} dir="auto" autoComplete="off" maxLength={V.LONGEST.name} value={name} onChange={e => setName(e.target.value)} aria-describedby="view-hint" /></div>
          <button type="submit" className="button">{t('Save view')}</button></form>
        <p id="view-hint">{t('A view keeps the columns, order, grouping and filters. Closing the tab deletes it, so save your views to a file to use them again.')}</p>
        <div className="actions"><button type="button" className="button" onClick={() => file.current.click()}>{t('Open views file')}</button><input ref={file} type="file" hidden accept=".json" onChange={e => { const f = e.target.files[0]; e.target.value = ''; if (f) open(f); }} />
          {views.length > 0 && <button type="button" className="button" onClick={() => save(V.save(views), 'schedule-views.json', 'application/json')}>{t('Save to a file')}</button>}</div>
        <p role="status">{said && t(...said)}</p>
      </div>
    </details>
  );
}
