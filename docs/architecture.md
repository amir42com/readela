# Architecture

Four small layers with plain data between them. Chrome and Firefox share all
of the code; only the manifest and one address in the stylesheet differ.
Microsoft Edge takes the Chrome package unchanged.
The feature the reader knows as **my place** (a bookmark, up to version 0.4.0)
is called the saved place in the code and in this document: one place per
conversation.
Supporting another site means adding one adapter, its host in the manifest as an
optional one, and its switch in the popup; the core and the preference model do not
change.

```
src/core/      portable rules            no DOM, no extension API, no UI
src/page/      page integration          DOM reading and marking, site adapter
src/browser/   browser integration       extension namespace, storage, messages
src/ui/        popup, first page         controls over the shared preferences
src/content/   content script entry      wires storage and messages -> page
src/background/ background component     passes the browser's commands to a page; writes the places;
                                          opens the first page once, after install
src/fonts/     packaged fonts            Inter, Vazirmatn and their licences
src/manifest/  base + per-browser keys
src/_locales/  the manifest name and description in the languages of the store pages
```

## Core (`src/core/`)

- `script.js`: `measureScripts(text)` counts the words of a text by writing
  direction. Digits, punctuation, symbols and addresses are not counted. The
  time it takes grows with the length of the text and no faster, also where a
  long text has no spaces. `isLeftToRightText(text)` says whether a text has
  letters and none of them right-to-left.
- `direction.js`: `decideDirection(counts, around)` and
  `resolveDirection({ counts, mode, context, parts, head })` return `"rtl"`,
  `"ltr"`, or nothing when the page should be left alone, which is always the
  case in the unchanged mode. Where the words of a list leave it in doubt its
  items decide (`parts`), and a list of names and terms (fewer than three
  words to an item on average) takes the direction of a right-to-left text
  before it; where the words of a table leave it in doubt its headings decide
  (`head`).
- `preferences.js`: the preference object (version 2), its validation
  (`normalizePreferences`, which is also the migration from version 1),
  reset, `changesPage`, the description of the packaged fonts, and
  `resolveTypography`, which turns choices into a font stack, a scale and a
  line height. The stored word for the unchanged state of every aspect is
  `"page"`; the popup calls it Original. Line spacing is 1.5, 1.75 or 2.0;
  the 1.6, 1.9 and 2.2 of earlier builds of this version are read as those.
  Text width (`width`) was added within version 2: stored preferences without
  it are read as Original. `LOOKS` names the four looks, each a value for
  every aspect except direction, and `lookOf` says which look the preferences
  amount to, or none. No look is stored; what is stored is always the single
  choices. `off`, also added within version 2, lists the sites Readela is
  switched off for; `isOnFor(preferences, siteId)` is the one question the
  reader asks: is it on at all, and for this site.
- `theme.js`: the Paper and Night palettes, the colours of the saved place,
  the WCAG contrast calculation the palettes are held to by the tests, and
  `colourAlpha`, which reads how opaque a colour is from the text a browser
  reports for it.
- `marker.js`: the saved place as data: fingerprints, the identity of a
  conversation, the record of a place, `locatePlace`, the bounded list of
  saved places with its rule at the limit (`canSave`), and `indexMarks`,
  which lets the reader ask for a conversation's place at the same cost
  however many are stored. See "Saved place" below.

Everything in and out is a string, number, boolean or plain object. The core
is tested with Node's built-in test runner and nothing else.

## Page integration (`src/page/`)

- `sites/`: one adapter per supported site, each plain data, and nothing else
  site-specific anywhere. An adapter says who owns what on the page; the
  contract is documented in `sites/index.js`:

  | Part of the page | Adapter field | Owner |
  | --- | --- | --- |
  | Application shell: navigation, headers, the composer and every editable field, controls, dialogs | `exclude` | the site; never read or changed, with the one exception below |
  | The links of conversations in the site's own lists | `rows`, `rowShown`, `rowPlacement` | the site; the address path of a link is read, and the link of a conversation with a saved place gets one attribute |
  | The conversation shown | `scope`, `conversation`, `scroller` | the site; read |
  | The reader's own message | `user`, `extraBlocks` | the site for its appearance, inside and out; direction and typography follow the reading settings |
  | The text of a response | `prose` | Readela, under Paper and Night; the only place a saved place can be |
  | A code block or other unit inside a response | `capsule` (a `pre` always) | the site, as a whole |
  | Inline code the site renders without a code element | `token` | presented as inline code; not counted as words of the sentence |
  | A turn's identifier, a row's number | `turn`, `turnElement`, `order` | the site; read for the saved place |
  | The widest width a site gives each block of a response, where the response itself has none | `blockColumn` | the site; Readela changes it only with Text width or Text size |

  Whatever an adapter does not name stays the site's. `siteFor(hostname)`
  selects the adapter by exact host; the manifest match patterns are exactly
  the adapters' hosts, those of an adapter marked `optional` as optional host
  permissions.
  - `chatgpt.js` reads direction and typography structurally (paragraph-like
    elements in the conversation region), because that site's styling class
    names change between front-end versions. The site keeps conversations
    opened earlier in the document, hidden, each with a region of its own;
    the region that is rendered is the conversation shown. Its inline code
    is a span, not a `code` element, which the adapter names as `token`.
  - `claude.js` reads only inside messages and rendered-Markdown containers,
    which that site marks with stable hooks; text elsewhere on the page is
    left alone. Its transcript is a virtual list: only the rows near the
    viewport are in the document. Most rows of its sidebar carry an address
    that does not name the conversation the page then shows; see "Saved
    conversations in the site's lists".
  - `gemini.js` reads only inside the site's own elements for a message and for
    the text of a reply. Its identifiers stand in the address and on each turn,
    and every row of its sidebar names its conversation, so it needs neither of
    the special cases above. A response there spans the whole region that
    scrolls, and each block in it has its own widest width; see "Text width".
  - `common.js` holds what is never touched on any site: editable fields,
    controls, navigation and dialogs.
- `reader.js` and the parts it puts together: the one object that touches the
  page. `page.js` holds the document, the state the parts share and the one way
  marks are written; `surface.js` says what in a response is Readela's;
  `column.js` sets how wide its text is and measures the room there is for it;
  `blocks.js` gives the blocks their direction, alignment and mirroring;
  `places.js` finds and shows the saved place; `search.js` looks for one that is
  not in the document; `rows.js` marks the site's lists; and `reader.js` follows
  the page and carries out what the reader asks for. Each part keeps its own
  state and is handed what it needs from the others.
  - **Blocks.** It gathers each block's text, asks the core for a direction
    and marks the block; the outermost reading blocks are marked as such for
    the typography rules, whatever the direction setting. A list or quotation
    that reads against the page's direction is compared under both
    directions: if the page's indentation and border did not move, they are
    pinned to a physical side and are re-expressed on logical sides; if they
    moved, the page's own layout is left as it is. An item or a cell of a
    right-to-left list or table whose own text is left-to-right only is
    marked (`data-readela-plain`, in Auto): its line is ordered by its own
    text, so "C++" does not become "++C", while its marker and its side stay
    those of the list or the table.
  - **Reading surface.** Described under "Reading themes".
  - **Text width.** Described under "Text width".
  - **Saved place.** Described under "Saved place".
  - **What the page holds.** Asked by the popup, and never by itself, the
    reader answers what it finds to read (`pageState`): replies (`ready`,
    also where the address names no conversation, as in a temporary or a
    shared one), no reply on a page that is no conversation (`elsewhere`), no
    reply on a page that is still changing (`waiting`), no reply but some text it can set (`part`),
    or nothing (`unread`). The popup turns that into plain words, so a site
    that has changed is said and not passed over in silence.
  - **Following the page.** Described under "What runs, and when".
    `apply` is idempotent; `stop` removes every mark and custom property
    and releases everything the reader holds.
- `style.js`: the whole stylesheet as text, keyed on the marks. It is static:
  without marks it has no effect. The build writes it to `content.css`.

### Reading themes

A theme is a small fixed set of rules, not a recolouring engine. Ownership
decides everything:

1. **The reading surface** is a root of response text that the adapter names
   (`prose`), and nothing else. It takes the theme's background and text
   colour, with shadows of the same colour as its margin (0.875rem above and
   below, 1.75rem to the sides), so nothing moves. A root in or around a message of the reader's own is not a
   surface. Somewhere to type inside a response (a draft the site lets the
   reader edit in place, a poll) does not make the response the site's: it is
   a unit of it (4). Where the adapter recognises no root, nothing is
   coloured.
2. **Reading text** is the reading blocks directly on a surface and what is
   inside them. It takes the theme's text colour and gives up backgrounds made
   for the site's own theme. What a part of the text means stays visible
   through tokens of its own: links (also underlined); inline code, keyboard
   and sample text, the same on every site (a text colour at 7:1 or better on
   a ground tinted away from the surface, inside a line at 3:1 or better
   against the surface, drawn inside the box so nothing moves; an outline in
   the system's text colour where colours are forced); table lines and header
   cells; the bar of a
   quotation; secondary text (list markers, small and struck text, captions);
   highlighted text and selected text. Table lines are 3:1 or better against
   the surface and against a header cell. The bar of a quotation is coloured
   where it is the quotation's border and where a site draws it as the border
   of a generated box.
   Borders are recoloured only on tables and quotations, so the lines a
   formula is drawn with keep the text's colour; a formula keeps its own font.
3. **A wrapper that only holds reading blocks** (around a table, say), and no
   text of its own, is part of the surface, at whatever width the site gives
   it. A wrapper that carries text outside reading blocks is not one: it is a
   unit (4). Neither is one that holds reading blocks together with an
   application of its own (a field to type in, a frame, a canvas), so a card
   with its labels and its form is never taken apart; unless it holds all the
   reading text there is where it stands, which makes it the response's own
   structure, and then the part of it that holds no reading text is the unit.
   Where it is wider than
   the text, the outermost wrapper carries the surface with it: the surface's
   ground, the surface's margin to its two sides and the surface's corners, so
   no strip or square corner shows beyond the text. Wrappers inside it paint
   nothing. Nothing is clipped and its scrolling is untouched.
4. **Everything else in a response is a unit that stays the site's, whole**: a
   code block with its header, controls and syntax colours, a `pre`, an
   image, a card, a grid of figures, a chart or a diagram, a form with its
   options and its button, and anything Readela does not know. A unit is
   never coloured in part: no rule for reading text reaches into it, nothing
   inside it is read as text, and nothing inside it is given a direction, a
   font or a size, so the site's own layout decides there. An adapter names
   the units a site has (`capsule`); on ChatGPT, where a reply can be a tree
   of the site's own components, the adapter names the kinds that are text
   and every other kind, known or not, is a unit. What a response is made
   of is one decision (`partsOf` in the reader), read from the document's
   structure alone and asked for by everything that needs it: the colours of
   a theme, direction, font and size, and where a place can be saved. It
   is therefore the same with a reading theme and with Original appearance; a
   unit the reader found itself carries `data-readela-unit="found"` where it
   holds anything that could be taken for reading text. The reader notes on
   the unit what it needs, after reading the unit's own colours once:
   - `surface`: the site's own measured background is put behind it, so
     what it shows is seen on the ground it was made for: where it shows
     text, the label of a control included; where it holds a drawing larger
     than an icon, also one that is an image with a clear ground; and where
     it has a see-through tint of its own (a divider). A unit with an opaque
     background of its own needs none, and neither does one that shows
     nothing but icons (a row of controls);
   - `round`: in the unit's own corner radii where its shape is rounded, so
     no corner of another colour shows around it;
   - `text`: where its text takes its colour from around it, it keeps the
     site's measured text colour; a unit that sets a colour of its own keeps
     that.

   A unit with an opaque background and a colour of its own gets a bare mark
   and no rule at all. A unit whose content changes is examined again. No rule
   sets `overflow`, so nothing a unit shows outside its box is cut.

   Reading a unit's own colours makes the browser lay the page out, so it
   waits for the next pass (60 ms). Until then a unit that shows text stands
   on the site's measured background in the site's measured text colour,
   which needs no measurement: text made for the site's ground is readable
   from the first frame the browser paints, whether the unit arrives with its
   response or by itself in a response already shown.

The site's own background is the first fully opaque background from the
conversation region outwards (`colourAlpha` decides; opaque black is opaque),
or the browser's page colour where nothing is painted. It is measured again
when the site changes its theme, and when the system changes between light
and dark.

### Text width

Original, Narrow, Wide or Full, on the roots of response text (`prose`) and on
nothing else. The site's column, the reader's own messages, the composer and
every control stay where the site put them.

- **Narrow** is the smaller of the site's width and 36rem. It needs nothing
  measured.
- **Wide** and **Full** go beyond the site's column evenly on both sides, up
  to 60rem or as far as there is room, and never narrower than the site's own
  width. The room is measured once for the conversation: the space between
  whatever would cut the text off (every ancestor that clips, a sidebar beside
  the region that scrolls), less 44px at each side. That margin holds the
  site's own habit of setting a table up to 40px wider than its text. The room
  is one custom property on the root element, so a response that arrives later
  is laid out with it at once and nothing is measured for it again.
- A root that is not in the conversation's column (text inside a card) is
  noted (`data-readela-column="own"`) and keeps the site's width.
- **Where the site sets the width on each block** (`blockColumn`, Gemini), a
  response has no column of its own to widen. The mark is then
  `data-readela-column="blocks"` and the stylesheet gives the blocks the width
  the root would have had elsewhere, from the site's own block width
  (`--readela-column`) and the chosen text size (`--readela-scale`), because
  the size enlarges a block with its width. The rules are there only while a
  size or a width is chosen, and with Original for both the blocks are as the
  site laid them out. A saved place there gets its mark in the margin of the
  block (`data-readela-gutter`).
- While Wide or Full is on, one `ResizeObserver` on the column's holder and on
  the nearest ancestor that clips measures again when the space changes (a
  smaller window, a sidebar opened). With Original or Narrow there is none.

**Footprint in the page.** Only `data-readela-*` attributes, plus
`--readela-*` custom properties in three places: on a list or quotation whose
physical indentation has to be mirrored, on a rounded unit that keeps the
site's presentation under a theme (its corner radii), and on the root element
(the two measured site colours while a reading theme is on, the measured site
font while Readela Sans is on, the measured room while the text is set wide or
full, the site's block width and the scale while a size or width is chosen where
the site sets the width on each block). The attributes are on elements of the
conversation (one of them, `data-readela-token`, on what a site renders as
inline code without a `code` element), on the root element, and, as the one
mark outside the conversation, on the sidebar links of conversations that
have a saved place.
No element is added, and no text node, element structure, page-owned attribute
or page-owned style is written, which is what makes "off" exact.

### Saved place

One place per conversation, in the text of a response.

**Identity of a conversation.** The identifier is taken from the address path
by the adapter's patterns (`/c/<id>` on ChatGPT, also inside a project or a
custom assistant; `/chat/<id>` on Claude), so every route to one conversation
agrees and different conversations stay apart; on Gemini `/app/<id>` and
`/gem/<name>/<id>`, also below an account's number. A page that shows no
conversation has no identity and nothing can be saved on it. What is stored is
a fingerprint of the site and the identifier.

**The record.** Ten small values, and for some places an eleventh, none of
them readable text:

| Field | Meaning |
| --- | --- |
| `k` | fingerprint of the site and the conversation's identifier |
| `m` | fingerprint of the identifier the site gives the turn that holds the response, or null |
| `s` | where `m` is null: fingerprint of all of the response's block fingerprints |
| `t` | kind of block: paragraph, list item, heading, cell, other |
| `f` | fingerprint of the block's text |
| `i` | the block's position in its response |
| `b`, `a` | fingerprints of the blocks before and after it in the response, or null at an edge |
| `n` | the row number the site gives the response, or null |
| `p` | where the block was along the conversation, in thousandths |
| `r` | only where the site needs it: fingerprint of the address path of the conversation's row in the site's list (see "Saved conversations in the site's lists"). A place without it is stored without the field |

A fingerprint is a 64-bit one-way hash. These are local matching metadata; they
are neither anonymisation nor encryption.

**Finding it (`locatePlace`).** A place is trusted only inside the response it
was saved in.

- The response is the one whose turn carries the saved identifier. Without an
  identifier, it is the one response that is unchanged as a whole (and whose
  row number, where there is one, does not contradict the saved one).
  Identical text in any other response is never a candidate.
- In that response the saved block is the only block with its text and kind,
  or, among several, the only one whose two neighbours also agree: `exact`.
- If the block's text is gone, the response is identified by the site and
  exactly one block stands between the two unchanged neighbours:
  `approximate`.
- Otherwise there is no place: `absent` (the response is not on the page),
  `ambiguous` (identical candidates), or `changed`. A position or a row number
  never decides; they are hints for where to look.

**Saving.** A selection in view says exactly which block: the readable block
that holds it. Without one, the block is the first readable block of a
response that begins clearly in the reading area, so the reader sees all of
what was saved; a block that only reaches into view from above is passed over.
Only where no block begins in view (one long paragraph fills the screen) is it
the block being read at the top. Readable means paragraph-like, with text,
larger than an element kept only for screen readers, not hidden, and outside
every kept unit. A place that could not be told from an identical one is not
saved.

**The reading area.** It is the conversation's scrolling region less whatever
the site keeps over its top and bottom edges, less 8px. A cover is found from
the page's geometry, not by asking what a pointer would hit, because a header
can lie over the text and let the pointer through: a positioned element
(fixed, sticky, or absolute outside the scrolled content) that lies within 8px
of an edge of the region, spans at least 30% of its width and at most 40% of
its height. No site's header height is written down anywhere. Something
painted behind the text can be taken for a cover; the only cost is a place a
little further down. Only the application around the conversation is
measured for this: what a response or a message of the reader's own holds
scrolls with the conversation and covers nothing, and a conversation the
site keeps hidden is not on screen. A return works the area out once.

**Capacity.** A thousand conversations can have a place. At the limit a place
for a further conversation is refused; a conversation that has one can still
move or remove it. No place is dropped to make room.

**Returning.** Only when the reader chooses Return:

1. If the place is in the document, it is brought into view.
2. If its response is not in the document, the conversation's own scrolling
   region is searched. Positions are distances from the beginning of the
   conversation whichever way the site lays it out: a region laid out from its
   end (ChatGPT) counts `scrollTop` from 0 at the end into negative numbers,
   and a positive value does nothing there.
   - Where the site numbers its rows (Claude), at most ten jumps go straight
     towards the saved row; the number only says which way and roughly how
     far.
   - Then a walk in the direction the place is expected in (by row number, or
     by where the place was when it was saved), and after that in the other,
     each from where the reader was. A walk goes one stretch at a time. A
     stretch ends at the edge of the unbroken run of turns the site has in the
     document on that side, so nothing lies between two stops that was never
     in the document; where nothing is, it is four fifths of a screen.
   - At the beginning of what is loaded, the page is given 2.5 seconds to load
     what came before (ChatGPT loads a few earlier turns each time its
     beginning is shown). If the conversation grows, the walk goes on.
   - After each stop the reader waits for the page to settle (at least 120 ms,
     up to 360 ms for a first change, then 100 ms of quiet, at most 700 ms)
     and asks again, reading only the turns' identifiers until the right one
     is there.
3. Limits: 90 stops and 30 seconds. Thirty seconds reach back in the order of
   a hundred turns on a site that loads its earlier part a few turns at a
   time; what was loaded stays loaded, so a second Return goes further.
4. The search ends at once when the reader does anything (wheel, touch,
   pointer or key), when the conversation changes and when Readela is turned
   off; then nothing more is moved.
5. Unless the place was found or the reader took over, the conversation is put
   back where it was.
6. Arrival: the block is placed with its beginning a fifth of the reading area
   (at most 120px) below the top of that area, so it is clear of the site's
   header and some of what precedes it stays in view; a block taller than the
   room begins at the top of the area. A return is reported only after the
   place has been looked up again and begins clearly in the reading area; the
   placement is corrected up to three times where the page moves it. A reader
   who does anything meanwhile is not pulled back: nothing more is moved.

A place that is not found stays saved. Nothing but Remove, or saving another
place in the same conversation, removes it.

The end of the scrolling region is where the position says so within two
pixels, or where a move no longer moves: a browser reports the region's size
in whole pixels and its position in parts of one, so the two rarely agree
exactly.

**How it looks.** The saved block has a soft tint and a ribbon before it, the
same shape its conversation has in the site's list; an approximate place has a
broken ribbon. In a window narrower than 40rem the ribbon is smaller and
stands closer to the text. Both are drawn outside the text box, so nothing
moves.

**Keeping it shown.** While a place is saved the mark is kept on its block: it
is looked for again when its element is replaced, when the text in it changes,
and when the conversation changes.

**Saved conversations in the site's lists.** The link of a conversation that
has a saved place gets `data-readela-saved`, and the stylesheet draws a small
filled bookmark, about 8 by 14 pixels, at the start of its row from it: a
pseudo-element of the link, positioned in the row, taking no part in the
row's layout and no pointer input. It is the same bookmark on every site;
where a site's row leaves no room before its text the adapter says so
(`rowPlacement: "edge"`) and the bookmark sits 4px further out, on the row's
edge. Rows are found by the hook the adapter names (`rows`). A link whose
row is not the box it is positioned in is left unmarked. Off removes every
mark. A row is recognised in one of two ways:

- **By its address.** Where the address path of the link names the
  conversation (ChatGPT; Gemini; older conversations on Claude), it gives the
  conversation's identifier and from it the same key the place is stored
  under.
- **By the site's own mark on the row shown.** Claude lists most
  conversations under an address that does not name them
  (`/cowork/cse_<id>` for a conversation shown at `/chat/<uuid>`), and
  nothing in the page ties the two. There the adapter names how the site
  marks the row of the conversation shown (`rowShown`:
  `aria-current="page"`), and a one-way fingerprint of that row's address
  path is kept with the place (`r`). A row whose fingerprint a stored place
  names is marked. The fingerprint is written when the reader saves or
  updates, and once more by itself when the list shows which row is this
  conversation's and the stored place names none or another: that row has to
  be the only one marked as shown, and has to be seen so on two looks half a
  second or more apart. Only that one value of the place changes. The site's
  own navigation uses the same link hook; only links under a row of a
  conversation are rows.

No title, label or address is kept. Rows are looked at when a place is saved
or removed, when the stored places change, and when a row link is added to
the document or its address changes; not on a clock.

**The browser's commands.** The manifest declares three commands with no
key: `bookmark` (save or update), `bookmark-return` and `bookmark-remove`.
The reader may give each one a key in the browser's own shortcut settings;
the browser stores the key, refuses combinations it does not allow and
delivers the command. The background component passes it to the page in the
active tab as one message, and the page does what the popup's button of
that name does, through the same function. After a save the saved
paragraph shows the brief emphasis once the place is stored, and after a
return the paragraph returned to does. The page listens for no key of its
own, and Readela adds no control of its own to a site's page.

### What runs, and when

Readela is meant to stay switched on, so what it runs is kept to what a
change needs:

- **Off**, and **every aspect Original with no saved place**: nothing.
  No observer, no timer, no listener; the content script waits for a change
  to what is stored.
- **Otherwise**, three things keep it current, and a settled page runs
  nothing at all where the browser reports changes of address:
  - *Changes to the document.* One `MutationObserver` on the document
    gathers them and they are handled together 60 ms later. A response or a
    message that arrives whole (a conversation shown, an earlier part
    loaded, a row scrolled into the document) is marked as it arrives
    instead, in the same turn of the browser, so the browser styles and lays
    it out once, with the marks, and not a second time for them. Marking
    only reads the document and writes marks; whatever has to be measured
    (alignment, the mirroring of a list, what a unit needs) waits for the
    60 ms and is read together, after every mark is written. A change in an
    editable field (what the reader types) is dropped as it arrives. Only
    what changed is looked at again: the blocks in and around it; the rows of
    the site's lists only when a row link was added or the address of one
    changed. Two attributes are observed: `href`, for those rows, and
    `contenteditable`, so that an element that becomes somewhere to type
    where it stands is let go at once.
  - *A change of address.* A site changes conversation without loading a
    page. Where the browser reports that itself (the Navigation API's
    `currententrychange`: Chrome, and Firefox from version 147), nothing
    runs until it does. Where it does not (Firefox 140 to 146), the address
    path is compared with the one last seen on a beat, once a second, while
    the page is in view. Either way, after a change, and when the stored
    places change, the conversation region and the row shown are looked at
    on the next few beats, a second apart, and then the beats stop again
    where the browser reports changes. While the page is out of view there
    is no beat; it is looked at once when it comes back.
  - *The stored preferences and places*, as they change.

  With the text set wide or full, the browser also reports when the space
  around the text changes; see "Text width". It reports nothing on a page
  that keeps its size.
- The stored places are held as an index by conversation, built when they
  change, so asking for this conversation's place costs the same with one
  place or a thousand.
- A search for a place (Return) runs only on the reader's request and ends
  by itself.
- The packaged fonts are fetched by the browser from the extension only when
  Readela Sans is on and text of that script, and in that style, is shown.
- The background component runs only for a command or a change of the
  stored places, and holds nothing between two.

`docs/evidence/` records the measurements these statements rest on, and
`test/perf/run.mjs` repeats them.

## Browser integration (`src/browser/`)

- `api.js` resolves the extension namespace (`browser` or `chrome`) and
  detects an invalidated extension context.
- `storage.js` loads, saves and watches the two stored objects, the
  preferences and the saved places, in local extension storage.
  `changeMarks` reads the stored object, applies one change, writes, reads
  again and answers with what is stored, so a copy taken earlier is never
  written back and nothing is reported as saved or cleared before the browser
  has stored it. A failed read or write rejects. This storage has no
  transaction, and two such changes at the same moment would interleave; so
  they are made in one place only. `createMarkWriter` is the one writer: it
  takes requests (save, remove, note a row), turns each into a change with
  `changeFor` from the core, and makes them one after another, each against
  what is stored when its turn comes. It keeps nothing but their order. It
  runs in the background component, and a page asks it; no page and no popup
  writes the places.
- `messages.js` holds the two exchanges inside the extension. A page asks
  the background component for a change of the stored places
  (`askWriter`, `answerMarkChanges`) and is answered with what is stored
  afterwards, or with a failure; the browser keeps the component running
  until the answer is given. The other is between the extension's own pages
  and a page. Settings never travel this way: the popup saves, and the content
  script reacts to the stored change. A saved place belongs to the
  conversation in one tab, so the popup asks the content script of the
  active tab to report, save, return or clear, and the background component
  asks it to save for the browser's command. `tabs.query` for the active tab
  and `tabs.sendMessage` to a tab that runs this extension's content script
  need no permission. The content script answers only requests from this
  extension, and each answer is given when it is true. The first question
  (`status`) is also answered with what the page holds. `reloadPage` reloads
  the active tab when the reader presses the popup's button for it: Chrome
  starts a content script only in a page loaded after the install, so a
  conversation that was already open does not run Readela until then.
  `tabs.reload` needs no permission.
- `access.js` holds everything about the site that is optional. The popup and the
  first page ask whether access is given, ask the browser for it from the
  reader's own press (a browser refuses the question otherwise) and give it
  back. The background component registers the same content script and
  stylesheet the manifest names, for the optional sites; the registration
  outlives a restart of the browser, which runs it only while access is given.
  Chrome drops registrations when an extension is updated, so it is made again
  at every installation and update. The files are named relative to the
  extension, which is what both browsers accept: Firefox gives the manifest's
  own files back as absolute addresses, and refuses those here.
- `shortcut.js` names the three commands and what each asks of the page,
  reads the keys the browser holds for them (`commands.getAll`) and opens
  the browser's own shortcut settings:
  `commands.openShortcutSettings` in Firefox, the page
  `chrome://extensions/shortcuts` in a new tab in Chrome. Microsoft Edge
  opens its own page, `edge://extensions/shortcuts`, for that address. Neither needs a
  permission. Readela stores no key and offers no field to type one.

## Background component (`src/background/`)

One file, `main.js`, built to `background.js`: a service worker in Chrome, a
script that is not kept running in Firefox. It does two things for the saved
place, and two around an installation: when Readela is installed, and never
after an update, it opens the first page (`welcome/welcome.html`, the
extension's own) in a tab; and at an installation, an update of Readela or an
update of the browser it registers the content script for the optional site
(`access.js`). It does that again when access is given, in case it failed before,
and when access is taken back, wherever that was done, it adds the site to `off`:
a content script that already runs in an open page goes on without access, and
the stored choice is what it follows.

It hears the commands, and passes a command to the tab the browser names (or
the active tab of the window last in front) as the message the popup's button
of that name sends (`quick` for a save, which also shows the emphasis; `go`;
`clear`). A tab that is not a supported page has no one to answer, and
nothing happens.

And it is the one writer of the stored places (DEC-144). A page that
saves, updates or removes a place, or learns which row of the site's list
a conversation is in, asks this component, which makes the change and
answers once the browser has stored it. Changes asked for at the same moment
by two tabs are made one after another, so neither is lost. What it accepts
is a request of one of three kinds with a valid key and a valid place, from
this extension only; anything else is refused.

It keeps nothing between two changes but their order, sets no timer, makes
no request and uses no permission beyond `storage` and `scripting`. The browser starts it for a command or a request and lets it go; one
that is stopped leaves nothing undone, and the next starts from what is
stored. A change that could not be stored is answered as a failure, and the
page says so. What it does not give: a change that the browser itself loses
half-way (a crash between the write and the answer) is reported as failed
though it may have been stored; the page then shows what is stored.

## UI (`src/ui/`)

Two pages of native controls, the popup and the page that opens once after
install. `shared.css` holds the colours and the parts both use, `looks.js` the
look buttons and the sample. The build puts the packaged fonts and
`shared.css` before each page's own styles, in one file.

**The popup** has three layers, so that the common act takes one tap:

1. *A look.* Original, Comfort, Paper or Night. Each sets appearance, font,
   text size, line spacing and text width together, and never direction, which
   follows the language of the text and not the reader's taste. Above them a
   sample in English and Persian shows the choice. It is an example, not text
   of the page. A mix of the reader's own is named "Your mix"; a look that
   replaces one can be undone while the popup is open.
2. *Adjust*, closed until it is opened: one row for each aspect, in the order
   Appearance, Direction, Font, Text size, Line spacing, Text width, its
   choices beside its name and Original always first. The rows are radio
   groups. A choice shown as a drawing has its name for a screen reader and as
   a tooltip.
3. *My place.* One button where the conversation has no place (Save my
   place). Where it has one: Return to my place first, then Move here and
   Remove. The buttons are shown only where they can do something. A line
   under them says what an action did; one that did not do what was asked is
   shown as a warning, with a sign before the words and a colour of its own.

Beside the main switch, which turns Readela off everywhere, stands a row of three
small switches, one for each site. They store `off`; the one for Gemini shows as
on only while access is given too. Switched on, it asks the browser from that very
press; where the answer is no, it goes back and a line says so. Switched off, it
gives the access back. The row is hidden while Readela is off altogether.

Under the name, one line says what Readela is doing on this page, from what
the page answered. Where it is doing nothing, a card says why and what helps:
open a conversation, reload the tab, or, where the replies are not recognised,
that the site has probably changed, with a link to report it. The popup cannot
read a tab's address, so it does not claim to know which site it is on. A page
that is still loading is asked again for up to six seconds before anything is
said to be missing.

Help is a view of its own: what the choices mean, the keys the browser holds
for the commands with the way to the browser's shortcut settings, how many
conversations have a place, a link to report a problem, the publisher and the
version. Where the browser reports no commands, nothing is said of them.

The popup wears the appearance that is chosen: the Paper palette, the Night
palette, or for Original the browser's own light or dark scheme. Settings are
stored as they are chosen, so nothing is said when that worked and only a
failure is reported. A choice is never narrower than its word; where the text
is much enlarged or the room very small, choices go on to a second line whole.
At the browser's ordinary zoom the popup is shown whole in each of its views.

**The first page** asks for a look, shows the same sample larger, and links to
ChatGPT and Claude. For Gemini it has a button that asks for access and turns the
site's switch on, and becomes a link once both are so. A choice there is stored like one made in the popup. It says
that a conversation already open has to be reloaded once.

The links in both pages are ordinary links; nothing is requested until one is
followed.

## Packaged fonts

`src/fonts/` holds the official Inter variable fonts (upright and italic), the
official Vazirmatn Non-Latin variable font and their licences;
`src/fonts/README.md` records the upstream versions, files and digests. The
stylesheet declares each font by `@font-face`, limited by `unicode-range` to
the characters of its own script: Inter for Latin and Latin Extended,
Vazirmatn for Arabic script. A script is therefore never shown in the other's
font, and text in neither falls through to the device's fonts. The browser
loads a file from the extension itself, and only when such text is shown in
Readela Sans. For a page to use them, the three files are the manifest's
web-accessible resources, limited to the supported hosts.

The space and the marks of a sentence belong to both scripts. Given to Inter
alone, they make a Persian sentence change font at every space, and the
browser shapes it in dozens of pieces instead of one, which costs layout work
and memory on a long conversation. Vazirmatn is therefore declared a second
time, under a name of its own and with those characters added (the space,
the no-break space, `! ( ) - . / : [ ] « »` and the two dashes; never a
letter or a digit of the Latin script). A fourth `@font-face` rule names the
same file, which the browser fetches once. Which declaration applies is
decided by the stylesheet alone, from the direction Readela gave the nearest
block: a custom property, `--readela-font`, carries the fonts of right-to-left
text on a block marked right-to-left and those of left-to-right text on one
marked left-to-right and on a web address kept whole, and the one rule that
sets the reading font reads it. No text is wrapped, no text node is looked at
for this, and nothing is written to the page. In text Readela gave no
direction (Direction set to Original) the fonts are as they are declared for
left-to-right text.

The two Inter faces are declared with `font-feature-settings: "kern" 0`.
Inter's kerning is most of what it costs the browser to lay Latin text out,
enough to make frames long on a page that is being written, and long frames
are what left the page's memory in pieces. Without it Latin letters stand
within a fraction of a pixel of where they stood. Vazirmatn keeps its own
kerning, which Persian needs. A site that asks for kerning by name on its
text gets it back.

Readela Sans applies to reading text. Code, keyboard input, sample text and
mathematics are left to their own fonts, and a unit the site presents as a
whole is given the site's own font back, which the reader measures on the
conversation region.

## Browser differences

| | Chrome | Firefox |
| --- | --- | --- |
| Manifest | `minimum_chrome_version`; `background.service_worker` | `browser_specific_settings.gecko` (ID, minimum version, data-collection declaration); `author` and `developer`, which Chrome does not use; `background.scripts` |
| Shortcut settings | opened as the page `chrome://extensions/shortcuts`; the popup reads the key again each time it opens | opened by `commands.openShortcutSettings` |
| Font addresses in `content.css` | spelled out with the extension's identifier (`__MSG_@@extension_id__`), because a relative address is resolved against the page | relative, because it is resolved against the stylesheet |
| Code | identical | identical |

Microsoft Edge has no column: it is given the Chrome package byte for byte. It
reads `minimum_chrome_version`, accepts the `chrome-extension://` addresses and
shows its own page for `chrome://extensions/shortcuts`. The end-to-end suite runs
there as well (`--browser edge`).

## Build

`scripts/build.mjs` bundles the content script, the background component and
the scripts of the two pages into classic scripts (content scripts cannot be
ES modules), writes `content.css` from `style.js` and a style file for each
page, copies static files, the fonts and their licences and `_locales/`, and
merges the manifest. `_locales/` holds the manifest name and description in each
language; the popup is in English and reads nothing from it. Output is not
minified. `scripts/lib/zip.mjs` writes deterministic archives.

## Reuse outside the browser extension

A client on another platform can reuse `src/core/` as-is wherever it can run
JavaScript modules, or implement the same small contract (`measureScripts`,
`resolveDirection`, the preference object, the palettes, the saved place) in
its own language. Everything in `src/page/`, `src/browser/` and `src/ui/` is
tied to the DOM and the extension APIs and does not carry over: reading the
host application's text, applying direction, colours and typography, storing
preferences and presenting controls are platform-specific work.
