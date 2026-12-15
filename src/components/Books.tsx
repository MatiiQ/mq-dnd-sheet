// The Books group: which rules books a character is offered. In the menu for the open character, and in the creator.
import { bookOn, booksIn, setBook, type Books } from '../catalog/books';
import type { Catalog } from '../catalog/merge';
import { isLaterBook, SOURCES, type Src } from '../catalog/schema';

// Nothing without a book after the PHB in the loaded data. A book the data lacks is listed too, with a note.
export function BooksGroup({ title, cat, books, onChange }: { title: string; cat: Catalog; books?: Books; onChange: (books: Books | undefined) => void }) {
  const loaded = booksIn(cat);
  if (!loaded.length) return null;
  return (
    <div role="group" aria-label={title} className="col">
      <span className="label">{title}</span>
      {(Object.keys(SOURCES) as Src[]).map((src) => {
        const { name, rules } = SOURCES[src], later = isLaterBook(src);
        return (
          <label key={src} className="check" style={{ alignSelf: 'stretch' }}>
            <input type="checkbox" style={{ flexShrink: 0 }} checked={bookOn(src, books)} disabled={!later} onChange={(e) => onChange(setBook(books, src, e.target.checked))} />
            <span>{name + (rules === 2014 ? ' (2014 rules)' : '') + ('off' in SOURCES[src] ? ' (homebrew)' : '') + (later && !loaded.includes(src) ? ' · not in your book data' : '')}</span>
          </label>
        );
      })}
      <span className="small">A hidden book isn’t offered. What is already on the sheet stays. Books with 2014 rules and homebrew are hidden until you tick them.</span>
    </div>
  );
}
