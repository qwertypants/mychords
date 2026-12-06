import { useRef, useState, useMemo, useEffect, useLayoutEffect, useCallback, type UIEvent } from "react";
import gsap from "gsap";
import { X, Search, SlidersHorizontal, ChevronDown } from "lucide-react";
import {
  findVoicings,
  roots,
  catalog,
} from "./catalog";
import { groupChords, inCategory, primaryCategories, extraCategories, type Category } from "./browse";
import { RootSelector } from "./RootSelector";
import { NeckPositionSelect } from "./NeckPositionSelect";
import { ChordGroups } from "./ChordGroups";
import { pianoVoicings } from "./piano";
import type { PlayableVoicing } from "./piano";
import { useInstrument } from "./instrument";
import { InstrumentToggle } from "./InstrumentToggle";
import { useMotion } from "../motion";
import { readPickerPreferences, writePickerPreferences, type SelectedCategory } from "./pickerPreferences";

type ChordAddition = { voicingId: string };

const menuHideTravel = 72;
const menuShowTravel = 12;
const firstTitleInset = 8;

export function ChordPicker({
  initialRoot,
  selectionAction = "Add",
  onHear,
  onAdd,
  onClose,
  sectionName,
  playback,
  activeEntryId,
  strumInterval,
  strumSpeedControl,
}: {
  initialRoot?: string;
  selectionAction?: "Add" | "Replace";
  onHear: (v: PlayableVoicing, stringIndex?: number) => void;
  onAdd: (v: PlayableVoicing) => boolean;
  onClose: () => void;
  sectionName: string;
  playback?: React.ReactNode;
  activeEntryId: string | null;
  strumInterval?: number;
  strumSpeedControl?: React.ReactNode;
}) {
  const { instrument } = useInstrument();
  const piano = instrument === "piano";
  const dialog = useRef<HTMLDialogElement>(null);
  const [dialogElement, setDialogElement] = useState<HTMLDialogElement | null>(null);
  const setDialogRef = useCallback((node: HTMLDialogElement | null) => {
    dialog.current = node;
    setDialogElement(node);
  }, []);
  const search = useRef<HTMLInputElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const lastScrollTop = useRef(0);
  const scrollTravel = useRef(0);
  const opener = useRef(
    document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null,
  );
  const [initial] = useState(() => {
    const saved = readPickerPreferences();
    return initialRoot === undefined ? saved : {
      ...saved, root: initialRoot, categories: [], region: "all",
      text: "", selectedGroupId: null,
    };
  });
  const [root, setRoot] = useState(initial.root);
  const [categories, setCategories] = useState<SelectedCategory[]>(initial.categories);
  const [more, setMore] = useState(initial.more);
  const [filtersExpanded, setFiltersExpanded] = useState(initial.filtersExpanded);
  const [searchExpanded, setSearchExpanded] = useState(true);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [compact, setCompact] = useState(() => window.matchMedia("(max-width: 600px), (max-height: 600px)").matches);
  const [menusHidden, setMenusHidden] = useState(false);
  const shapesHideMenus = compact && expanded !== null;
  const visibleSearch = searchExpanded && !shapesHideMenus;
  const visibleFilters = filtersExpanded && !shapesHideMenus;
  const [text, setText] = useState(initial.text);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(initial.selectedGroupId);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [activeSuggestion, setActiveSuggestion] = useState(0);
  const [region, setRegion] = useState(initial.region);
  const [limit, setLimit] = useState(24);
  const [categoryLimits, setCategoryLimits] = useState<Partial<Record<SelectedCategory, number>>>({});
  const [added, setAdded] = useState<ChordAddition | null>(null);
  const selectedOptions = [
    selectedGroupId ? { key: "chord", label: `Chord ${text}` } : root ? { key: "root", label: `Root ${root}` } : null,
    ...categories.map(category => ({ key: `category-${category}`, label: `Type ${category}` })),
    !piano && region !== "all" ? { key: "region", label: `Frets ${region}–${region === "0" ? "4" : region === "5" ? "9" : region === "10" ? "14" : "22"}` } : null,
  ].filter((option): option is { key: string; label: string } => option !== null);
  const hideMenus = () => {
    if (dialog.current?.querySelector(".picker-menu-stack")?.contains(document.activeElement)) {
      (document.activeElement as HTMLElement).blur();
    }
    setSuggestionsOpen(false);
    setMenusHidden(true);
  };
  const handleResultsScroll = ({ currentTarget: scroller }: UIEvent<HTMLDivElement>) => {
    const top = scroller.scrollTop;
    const delta = top - lastScrollTop.current;
    lastScrollTop.current = top;
    if (expanded || delta === 0) return;
    if (groups.length <= 2 || top <= 2) {
      scrollTravel.current = 0;
      setMenusHidden(false);
      return;
    }
    if (Math.sign(delta) !== Math.sign(scrollTravel.current)) scrollTravel.current = delta;
    else scrollTravel.current += delta;
    if (!menusHidden && scrollTravel.current >= menuHideTravel) {
      scrollTravel.current = 0;
      const firstChord = scroller.querySelector(".chord-group");
      const title = firstChord?.querySelector(".chord-fact-button");
      const viewportTop = scroller.getBoundingClientRect().top;
      if (firstChord && title && firstChord.getBoundingClientRect().bottom > viewportTop) {
        const titleTop = title.getBoundingClientRect().top;
        if (titleTop < viewportTop) {
          scroller.scrollTop = top + titleTop - viewportTop - firstTitleInset;
          lastScrollTop.current = scroller.scrollTop;
        }
      }
      hideMenus();
    } else if (menusHidden && scrollTravel.current <= -menuShowTravel) {
      scrollTravel.current = 0;
      setMenusHidden(false);
    }
  };
  useEffect(() => {
    writePickerPreferences({ root, categories, region, text, selectedGroupId, more, filtersExpanded });
  }, [root, categories, region, text, selectedGroupId, more, filtersExpanded]);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 600px), (max-height: 600px)");
    const update = () => {
      setCompact(media.matches);
      setMenusHidden(false);
      scrollTravel.current = 0;
    };
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  useLayoutEffect(() => {
    const el = dialog.current,
      returnTo = opener.current;
    el?.showModal();
    if (initialRoot !== undefined || window.matchMedia("(pointer: coarse)").matches)
      closeButton.current?.focus({ preventScroll: true });
    else search.current?.focus({ preventScroll: true });
    return () => {
      el?.close();
      queueMicrotask(() => {
        if (el?.isConnected && el.open) return;
        if (returnTo?.isConnected) returnTo.focus({ preventScroll: true });
        else
          document
            .getElementById("main-content")
            ?.focus({ preventScroll: true });
      });
    };
  }, [initialRoot]);
  useMotion(dialog, true, (element) => {
    const edge = element.querySelector(".picker-motion-edge");
    gsap.timeline({ defaults: { overwrite: "auto", ease: "power2.out" } })
      .fromTo(edge, { scaleY: 0, opacity: 0.9 }, { scaleY: 1, duration: 0.15 }, 0)
      .to(edge, { opacity: 0, duration: 0.07, clearProps: "transform,opacity" }, 0.15);
  });
  useEffect(() => {
    if (!added) return;
    const timer = setTimeout(() => setAdded(null), 1300);
    return () => clearTimeout(timer);
  }, [added]);
  const available = useMemo(
    () =>
      findVoicings({
        root,
        text,
        minFret: piano || region === "all" ? 0 : Number(region),
        maxFret:
          piano ? 22 : region === "0" ? 4 : region === "5" ? 9 : region === "10" ? 14 : 22,
      }),
    [root, text, region, piano],
  );
  const suggestions = useMemo(() => {
    const query = text.trim().toLowerCase();
    return groupChords(findVoicings({ text }))
      .sort((a, b) => Number(b.label.toLowerCase().startsWith(query)) - Number(a.label.toLowerCase().startsWith(query)) || a.label.localeCompare(b.label));
  }, [text]);
  useEffect(() => {
    if (!suggestionsOpen) return;
    const list = dialog.current?.querySelector<HTMLElement>("#chord-suggestions");
    const option = list?.children[activeSuggestion] as HTMLElement | undefined;
    if (!list || !option) return;
    if (option.offsetTop < list.scrollTop) list.scrollTop = option.offsetTop;
    else if (option.offsetTop + option.offsetHeight > list.scrollTop + list.clientHeight)
      list.scrollTop = option.offsetTop + option.offsetHeight - list.clientHeight;
  }, [suggestionsOpen, activeSuggestion, suggestions]);
  const results = useMemo(() => available.filter(v =>
    (categories.length === 0 || categories.some(category => inCategory(v.suffix, category))) && (!selectedGroupId || `${v.root}:${v.suffix}` === selectedGroupId)
  ), [available, categories, selectedGroupId]);
  const groups = groupChords(results).sort((a, b) => roots.indexOf(a.root) - roots.indexOf(b.root));
  const filter = (fn: () => void) => {
    if (selectedGroupId) setText("");
    setSelectedGroupId(null);
    fn();
    setLimit(24);
    setCategoryLimits({});
    setExpanded(null);
  };
  const toggleCategory = (category: Category) => filter(() => {
    setCategories(selected => category === "All" ? [] : selected.includes(category)
      ? selected.filter(value => value !== category)
      : [...primaryCategories, ...extraCategories].filter((value): value is SelectedCategory =>
        value !== "All" && (value === category || selected.includes(value))));
  });
  const selectSuggestion = (id: string, label: string) => {
    filter(() => {
      setText(label);
      setRoot("");
      setCategories([]);
      setRegion("all");
    });
    setSelectedGroupId(id);
    setSuggestionsOpen(false);
    search.current?.focus();
  };
  const renderRootSections = (source: typeof groups, shown: typeof groups, scope: string) => roots.map(r => {
    const visible = source.filter(group => group.root === r);
    const rootGroups = shown.filter(group => group.root === r);
    const expandedGroup = expanded?.startsWith(`${scope}|`) ? expanded.slice(scope.length + 1) : null;
    const showRootHeading = categories.length < 2 || !root;
    return rootGroups.length > 0 && <section key={r} className="chord-root-section" aria-label={showRootHeading ? r + " chords" : undefined}>
      {showRootHeading && <h3>{r} chords <span>{visible.length}</span></h3>}
      <ChordGroups selectionAction={selectionAction} groups={rootGroups} expanded={expandedGroup} dialog={dialogElement} onExpand={id => {
        setExpanded(id ? `${scope}|${id}` : null);
        if (id) {
          setSuggestionsOpen(false);
          setMenusHidden(false);
          scrollTravel.current = 0;
        }
      }}
        activeEntryId={activeEntryId} strumInterval={strumInterval} added={added} onHear={onHear}
        onAdd={v => { if (onAdd(v)) setAdded({ voicingId: v.id }); }} />
    </section>;
  });
  return (
    <dialog
      ref={setDialogRef}
      className="picker-dialog"
      onCancel={(e) => {
        e.preventDefault();
        if (expanded) {
          const trigger = dialog.current?.querySelector<HTMLButtonElement>('[aria-expanded="true"].shape-toggle');
          setExpanded(null);
          requestAnimationFrame(() => trigger?.focus({ preventScroll: true }));
          return;
        }
        onClose();
      }}
      aria-label={`Chord library for ${sectionName}`}
    >
      <span className="picker-motion-edge" aria-hidden="true" />
      <header className="picker-header" inert={expanded !== null}>
        <div className="picker-header-copy">
          <span className="eyebrow">THE CHORD LIBRARY</span>
          {selectedOptions.length > 0 && <div className="picker-selected-options" aria-label="Selected chord options">
            {selectedOptions.map(option => <span className="picker-selected-option" key={option.key}>{option.label}</span>)}
          </div>}
        </div>
        <InstrumentToggle onChange={() => {
          setExpanded(null);
          setAdded(null);
          setMenusHidden(false);
        }} />
        <button
          ref={closeButton}
          className="icon-button"
          onClick={onClose}
          aria-label="Close chord library"
        >
          <X size={21} />
        </button>
      </header>
      {menusHidden && expanded === null && strumSpeedControl && <div className="picker-speed-sticky">
        <div className="compact-speed-control">{strumSpeedControl}</div>
      </div>}
      <div className={`picker-menu-stack${menusHidden ? " is-hidden" : ""}`} inert={menusHidden || expanded !== null} aria-hidden={menusHidden}>
      <div className="picker-menu-content">
      <div className="picker-search-toolbar">
        <button
          className="picker-filter-toggle"
          type="button"
          aria-expanded={visibleSearch}
          aria-controls="picker-search-controls"
          onClick={() => {
            if (shapesHideMenus) {
              setExpanded(null);
              setSearchExpanded(true);
            } else setSearchExpanded(value => !value);
            setSuggestionsOpen(false);
          }}
        >
          <Search size={16} aria-hidden="true" />
          Search &amp; notes
          <ChevronDown size={16} className={visibleSearch ? "is-expanded" : ""} aria-hidden="true" />
        </button>
        <div id="picker-search-controls" hidden={!visibleSearch}>
        <div className="search-combobox">
        <div className="search-field">
          <Search size={18} />
          <input
            ref={search}
            aria-label="Search chords"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={suggestionsOpen && suggestions.length > 0}
            aria-controls="chord-suggestions"
            aria-activedescendant={suggestionsOpen && suggestions.length > 0 ? `chord-suggestion-${activeSuggestion}` : undefined}
            placeholder="Search a chord or quality…"
            value={text}
            onFocus={() => { setSuggestionsOpen(true); setActiveSuggestion(0); }}
            onBlur={() => window.setTimeout(() => {
              if (document.activeElement !== search.current) setSuggestionsOpen(false);
            }, 0)}
            onKeyDown={(e) => {
              if (e.key === "Tab") {
                e.preventDefault();
                setSuggestionsOpen(false);
                const next = e.shiftKey
                  ? closeButton.current
                  : dialog.current?.querySelector<HTMLButtonElement>(".root-tabs button");
                next?.focus();
                return;
              }
              if (e.key === "Escape" && suggestionsOpen) {
                e.preventDefault();
                e.stopPropagation();
                setSuggestionsOpen(false);
                return;
              }
              if (!suggestionsOpen || !suggestions.length) return;
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                setActiveSuggestion(index => (index + (e.key === "ArrowDown" ? 1 : -1) + suggestions.length) % suggestions.length);
              }
              if (e.key === "Enter") {
                e.preventDefault();
                const choice = suggestions[activeSuggestion];
                if (choice) selectSuggestion(choice.id, choice.label);
              }
            }}
            onChange={(e) =>
              filter(() => {
                setText(e.target.value);
                setSuggestionsOpen(true);
                setActiveSuggestion(0);
                if (e.target.value) {
                  setRoot("");
                  setCategories([]);
                  setRegion("all");
                }
              })
            }
          />
          {text && <button
            className="search-clear"
            type="button"
            aria-label="Clear search"
            onClick={() => {
              filter(() => {
                setRoot(""); setCategories([]); setText(""); setRegion("all");
              });
              setSuggestionsOpen(false);
              search.current?.focus();
            }}
          ><X size={16} aria-hidden="true" /></button>}
        </div>
        {suggestionsOpen && suggestions.length > 0 && (
          <ul id="chord-suggestions" className="chord-suggestions" role="listbox" aria-label="Chord suggestions">
            {suggestions.map((group, index) => (
              <li key={group.id} id={`chord-suggestion-${index}`} role="option"
                aria-selected={index === activeSuggestion}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => selectSuggestion(group.id, group.label)}>
                <span>{group.label}</span><small>{piano ? `${pianoVoicings(group.voicings[0]).length} voicings` : `${group.voicings.length} shapes`}</small>
              </li>
            ))}
          </ul>
        )}
        </div>
        <RootSelector value={root} onChange={value => filter(() => setRoot(value))} />
        </div>
        <button
          className="picker-filter-toggle"
          type="button"
          aria-expanded={visibleFilters}
          aria-controls="picker-filter-controls"
          onClick={() => {
            if (shapesHideMenus) {
              setExpanded(null);
              setFiltersExpanded(true);
            } else setFiltersExpanded(value => !value);
          }}
        >
          <SlidersHorizontal size={16} aria-hidden="true" />
          Filters
          <ChevronDown size={16} className={visibleFilters ? "is-expanded" : ""} aria-hidden="true" />
        </button>
      </div>
      <div id="picker-filter-controls" className="picker-filters" hidden={!visibleFilters}>
        <div className="category-tabs" role="group" aria-label="Chord categories">
          {primaryCategories.map(c => <button key={c} aria-pressed={c === "All" ? categories.length === 0 : categories.includes(c)}
            disabled={c !== "All" && !categories.includes(c) && !available.some(v => inCategory(v.suffix, c))}
            onClick={() => toggleCategory(c)}>{c}</button>)}
          <button aria-expanded={more} aria-controls="extra-categories" onClick={() => setMore(value => !value)}>More</button>
        </div>
        {more && <div id="extra-categories" className="category-tabs extra-categories" role="group" aria-label="More chord categories">
          {extraCategories.map(c => <button key={c} aria-pressed={categories.includes(c)}
            disabled={!categories.includes(c) && !available.some(v => inCategory(v.suffix, c))}
            onClick={() => toggleCategory(c)}>{c}</button>)}
        </div>}
        <div className="picker-option-groups">
          {!piano && <NeckPositionSelect value={region} onChange={value => filter(() => setRegion(value))} />}
          {strumSpeedControl && <div className="picker-strum-speed">{strumSpeedControl}</div>}
        </div>
      </div>
      </div>
      </div>
      <div className="picker-scroll" onScroll={handleResultsScroll} inert={expanded !== null} aria-hidden={expanded !== null}>
      {playback && <div className="picker-playback">{playback}</div>}
      <div className="picker-results">
        <div className="results-count" role="status">
          <span><span>{groups.length} chords</span><span className="summary-separator"> · </span>
            <span>{piano ? `${groups.reduce((count, group) => count + pianoVoicings(group.voicings[0]).length, 0)} voicings` : `${results.length} fingerings`}</span>
          </span>
          {!piano && <span className="tuning-summary"><span>Standard tuning</span><span className="summary-separator"> · </span><span>E A D G B e</span></span>}
        </div>
        {categories.length > 1 ? categories.map(category => {
          const matching = groups.filter(group => inCategory(group.voicings[0].suffix, category));
          if (!matching.length) return null;
          const categoryLimit = categoryLimits[category] ?? 24;
          const headingId = `picker-category-${category.toLowerCase().replace(/\s+/g, "-")}`;
          return <section key={category} className="chord-category-section" aria-labelledby={headingId}>
            <h2 id={headingId}>{category} <span>{matching.length}</span></h2>
            {renderRootSections(matching, matching.slice(0, categoryLimit), category)}
            {matching.length > categoryLimit && <button className="button show-more" onClick={() => setCategoryLimits(current => ({
              ...current, [category]: categoryLimit + 24,
            }))}>Show more {category} chords</button>}
          </section>;
        }) : renderRootSections(groups, groups.slice(0, limit), "all")}
        {!results.length && (
          <p className="empty-results">
            No matching chords.
            <button className="button" onClick={() => filter(() => {
              setRoot(""); setCategories([]); setText(""); setRegion("all");
            })}>Reset filters</button>
          </p>
        )}
        {categories.length <= 1 && groups.length > limit && (
          <button
            className="button show-more"
            onClick={() => setLimit((n) => n + 24)}
          >
            Show more chords
          </button>
        )}
        {!piano && <p className="catalog-note">
          {catalog.length.toLocaleString()} fingerings across the neck.
          Available voicings vary by chord. × muted, ○ open.
        </p>}
      </div>
      </div>
    </dialog>
  );
}
