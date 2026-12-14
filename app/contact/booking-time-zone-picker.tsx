import { Check, ChevronDown, Search } from 'lucide-react';
import { memo, useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  bookingZone, bookingZoneLabel, bookingZoneOffset, popularBookingTimeZoneIds, searchBookingTimeZones,
} from '../../lib/booking-time-zones';

type Zone = ReturnType<typeof bookingZone>;
const popular = new Set(popularBookingTimeZoneIds);
const optionBatchSize = 60;

const TimeZoneOption = memo(function TimeZoneOption({ zone, id, now, active, selected, position, groupSize, choose }: {
  zone: Zone; id: string; now: number; active: boolean; selected: boolean;
  position: number; groupSize: number; choose: (zone: string) => void;
}) {
  return <div id={id} className="rml-booking-zone-option" role="option" aria-selected={selected}
    aria-posinset={position} aria-setsize={groupSize} data-active={active || undefined}
    onMouseDown={(event) => event.preventDefault()} onClick={() => choose(zone.id)}>
    <div>
      <strong>{bookingZoneLabel(zone)}</strong>
      <span>{zone.id}</span>
    </div>
    <span className="rml-booking-zone-offset">{bookingZoneOffset(zone.id, now)}</span>
    {selected && <Check className="rml-booking-zone-selected" size={16} aria-hidden="true"/>}
  </div>;
});

export function BookingTimeZonePicker({ value, onChange }: { value: string; onChange: (zone: string) => void }) {
  const id = useId();
  const listId = id + '-options';
  const selectionId = id + '-selection';
  const list = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(-1);
  const [visibleCount, setVisibleCount] = useState(optionBatchSize);
  const [now, setNow] = useState(Date.now);
  const open = query !== null;
  const selected = value ? bookingZone(value) : undefined;
  const options = useMemo(() => query === null ? [] : searchBookingTimeZones(query, value, now), [query, value, now]);
  const popularLength = query?.trim() === '' ? options.filter(({ id }) => popular.has(id)).length : 0;

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    const refresh = () => { if (!document.hidden) setNow(Date.now()); };
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  useEffect(() => {
    const popup = list.current;
    const item = document.getElementById(listId + '-' + active);
    if (!popup || !item) return;
    const bounds = popup.getBoundingClientRect();
    const option = item.getBoundingClientRect();
    if (option.top < bounds.top) popup.scrollTop += option.top - bounds.top;
    if (option.bottom > bounds.bottom) popup.scrollTop += option.bottom - bounds.bottom;
  }, [active, options, listId]);

  const close = useCallback(() => {
    setQuery(null);
    setActive(-1);
  }, []);

  const choose = useCallback((zone: string) => {
    onChange(zone);
    close();
  }, [onChange, close]);

  function show() {
    if (open) return;
    setNow(Date.now());
    setQuery('');
    setVisibleCount(optionBatchSize);
  }

  function activate(index: number) {
    setActive(index);
    setVisibleCount((count) => Math.max(count, index + 1));
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      close();
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const forward = event.key === 'ArrowDown';
      if (!open) {
        show();
        const next = forward ? 0 : searchBookingTimeZones('', value).length - 1;
        activate(next);
        return;
      }
      if (!options.length) return;
      activate(active < 0 ? (forward ? 0 : options.length - 1)
        : (active + (forward ? 1 : -1) + options.length) % options.length);
    }
    if (event.key === 'Enter' && open) {
      event.preventDefault();
      const option = options[Math.max(active, 0)];
      if (option) choose(option.id);
    }
  }

  function renderOptions(start: number, end = options.length) {
    return options.slice(start, Math.min(end, visibleCount)).map((zone, index) => <TimeZoneOption key={zone.id}
      zone={zone} id={listId + '-' + (start + index)} now={now} active={active === start + index}
      selected={value === zone.id} position={index + 1} groupSize={end - start} choose={choose}/>);
  }

  return <div className="rml-booking-timezone">
    <label htmlFor={id}>Your time zone</label>
    <div className="rml-booking-zone-field">
      <Search className="rml-booking-zone-search" size={17} aria-hidden="true"/>
      <input id={id} role="combobox" type="text" aria-autocomplete="list" aria-expanded={open}
        aria-controls={open ? listId : undefined} aria-describedby={selectionId}
        aria-activedescendant={open && options[active] ? listId + '-' + active : undefined}
        autoComplete="off" spellCheck={false} placeholder="Search city, country, region or UTC offset"
        value={query ?? (selected ? bookingZoneLabel(selected) : '')} onFocus={show} onClick={show} onBlur={close} onKeyDown={onKeyDown}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(-1);
          setVisibleCount(optionBatchSize);
          if (list.current) list.current.scrollTop = 0;
        }}/>
      <ChevronDown className="rml-booking-zone-chevron" size={17} aria-hidden="true"/>
      {open && <div className="rml-booking-zone-popup">
        <div ref={list} id={listId} className="rml-booking-zone-list" role="listbox" aria-label="Time zones"
          onScroll={(event) => {
            const { scrollHeight, scrollTop, clientHeight } = event.currentTarget;
            if (scrollHeight - scrollTop < clientHeight * 2 && visibleCount < options.length) {
              setVisibleCount((count) => Math.min(count + optionBatchSize, options.length));
            }
          }}>
          {popularLength > 0 && <div role="group" aria-label="Popular time zones">
            <p className="rml-booking-zone-group" aria-hidden="true">Popular time zones</p>
            {renderOptions(0, popularLength)}
          </div>}
          {popularLength > 0 && <div role="group" aria-label="More time zones">
            <p className="rml-booking-zone-group" aria-hidden="true">More time zones</p>
            {renderOptions(popularLength)}
          </div>}
          {popularLength === 0 && renderOptions(0)}
        </div>
        {!options.length && <p className="rml-booking-zone-empty" role="status">No matching time zones.</p>}
      </div>}
    </div>
    <p className="rml-booking-zone-summary" id={selectionId}>{selected ? `${selected.id} (${bookingZoneOffset(value, now)})` : 'Select a time zone'}</p>
  </div>;
}
