# Changelog

All notable changes to Wegmarkerl will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## Upgrade Policy

- Database migrations run automatically on container startup.
- Always back up your PostgreSQL database (`wegmarkerl_pgdata`) and uploads volume (`wegmarkerl_data`) before upgrading.
- Downgrading to an older release after a schema migration is **not supported**; restore from backup instead.

---

## [Unreleased]

## [0.5.0] - 2026-12-26

### Added
- Wegmarkerl for Android (Android 10 or newer). By default it needs no server, no account and no internet: trips, photos, journal and packing lists are kept on the device. New map areas, place search, routes and weather need a connection, and routes made without one are calculated later by themselves.
- The Android app can also open your own Wegmarkerl server. You can switch between the device and the server at any time without losing anything, and copy trips from the device to the server (packing lists stay on the device).
- The Android app saves everything to one backup file and restores it, also on a new device.
- The Android app looks for new versions and installs them after you agree. The download is checked before it is installed.
- Every release has the Android app (APK) attached, and every pull request builds one to try out.
- The map on the phone has a fullscreen button. It hides the top bar and the navigation; the days, the search and the card with the stops stay. Visitors of a shared trip have it too.
- Journal: lists of stops, checklists, notes and quotes have a "Scrollable" switch in the design tray. It is off at first. When it is on, what does not fit scrolls inside the element, and "+12 more" counts down on the way.
- Journal: a tap on a list of stops, a checklist or a quote that does not fit opens it in full, as notes already did.

### Changed
- Journal: lists and texts that do not fit show whole rows only, followed by a line that says how many are left, such as "+12 more" or "+9 more lines". Lists use the whole height of their box instead of stopping after 8 stops, and that line is no longer cut off.
- On the phone the map shows a day so that no stop is hidden under the search field, the buttons or the card.
- Trip covers and stop photos load in the size they are shown in. The trips page now needs about a tenth of the data on an ordinary computer screen and about a third on a phone. The first visit after the update makes the smaller pictures once.
- Large trips, shared trips and the journal are sent compressed, so they open much faster on slow connections.
- The first visit to a trip needs less data before the plan appears, because the map loads separately. Taps on stops and routes answer a little faster.

### Fixed
- Long trips on a computer: the list of days now scrolls when it is longer than the screen. Before, the last days, the button to add a day and the lower part of the map could not be reached.
- Changing between light and dark while a trip's map is open no longer ends on the error page. The stops also stay on the map when the language changes.

## [0.4.0] - 2026-12-24

### Added
- Sharing a journal chapter is now by invitation. The owner turns sharing on, and everyone who can edit the trip accepts or declines, on a card in the book or in the new "Together" panel. There the owner also invites again, withdraws an invitation or removes someone. The chapter's first page says who designs it with you.
- Before a chapter that holds your old private trip note is shared, the journal asks whether to share the note too, also when you have edited the note in the book. By default it is left out, stays readable only to you under "Old private note" in the "Together" panel, and undo cannot put it back into the shared chapter.
- Whoever leaves a shared chapter, is removed, or is in it when sharing is turned off can go on alone in a copy as it was at that moment, right away or later. Changes in that copy never flow back, and a removed person's last unsaved changes go into their copy.
- The journal has an archive: your own chapter is kept there when you join a shared one. The archive is the last pages of the book, sorted by trip, and the last entry of the contents leads there. Archived chapters can be read and deleted, and share links to them go on working until you delete the chapter.
- People who design a shared journal chapter together see each other's changes within a few seconds, without reloading. Edits to different things are combined, also when two people save at the same moment; if both changed the same thing, the later save counts. Undo and redo only take back your own changes, and nothing moves while you drag an item or type in it. "This chapter was changed somewhere else" no longer appears for chapters.
- Photos in the journal can be fitted into their frame: after picking or uploading one, a "Fit photo" step moves and zooms it (drag, pinch, slider, mouse wheel or keys) and sets portrait, landscape or square and small, medium or large. The original is never cut, and "Fit photo" in the toolbox changes the fit later. In a gallery each photo can be moved and zoomed.
- The photo on the journal's cover gets the "Fit photo" step too: after picking one you move and zoom it in the cover's window, and "Fit" beside "Replace" opens it again. Share links show the same crop.
- A journal note that does not fit its box, or a sticky note stuck onto the book, ends with "…", and a tap on it opens the whole text on the note's own paper, also on share links and in the archive. Design mode marks such a note "Cut off".
- Sticky notes come in six designs (plain, taped, lined, folded, pinned, torn), for the notes stuck on the book and for page notes in the sticky style. Every note has a Header switch: off, the text starts at the top with no band and no title.
- Sticky notes can lie across the middle of the journal book and move from one page to the other. They always lie on top, also over the chapter tabs.
- The journal's today ribbon is a shortcut: its ends stick out above and below the book on every page (on a phone until its page is turned) and on the closed cover, and a press opens today's page ("Today: Day 3"). On that page the whole band shows, and while designing it can be moved sideways and take a colour; the book remembers both.
- Ribbons, chapter tabs and sticky notes that reach past a page edge stay visible on the whole journal, like in a real notebook: on every page, on the other side once their page is turned (on a phone they leave with it), and on the closed book, on share links too. A press on one opens its page. Ribbons run from top to bottom and come in every tab colour.
- The journal's toolbox has a Markers tab with ribbon, chapter tab and sticky note: tap one to add it on the outer edge of the page you are on, or drag it onto any page of the spread. A selected marker gets its own tab with its colour or paper, a sticky note's rotation, a chapter tab's label, and delete (also with the Delete key). Press a selected sticky note once more to write on it in place. Every change undoes like any edit.
- The journal's fore-edge chapter tabs take a colour per chapter (forest, navy, oxblood, sand, charcoal or brass) and a divider style (index, folder or flag), picked in the toolbox's Chapter tab and undoable like any edit. The contents page uses the same colour, labels wrap to three lines, and the opener page shows a matching edge band. On a phone the tabs fold into thin colour flags at the book's edge; tapping them opens the chapter list.
- The journal's bookplate page is designable like the contents: a Bookplate tab in the toolbox picks Ex libris (double-ruled plate with the compass), Luggage tag (a kraft tag on a brass thread with a second line for a return note) or Library card (an index card with a red head rule and ruled lines), the note is typed in place, and photos and stickers can be placed on the page as decor.
- The journal's contents page has three designs, Ledger, Route (a dashed travel line with a waypoint per chapter and the days as numbered stops) and Index (big folios, a colour key and days collapsed to a range), and a Days setting (None, Current chapter, All). Both are picked in the toolbox's Contents tab and undo like any edit. Without a choice, a book of more than six chapters lists no days. "+N more" opens that chapter. The "Today" marker shows on the day of today only, and the dotted leader no longer collapses next to a long title.
- The toolbox's tab row and tile rows fade out at the edge that has more content beyond it, and the toolbar of a selected journal item shows icons only (names as tooltips) and opens below the item when it starts in the top third of the page.
- On a phone the journal has one top bar, in reading and designing: the app mark, an icon-only Read/Design switch, Add, the page counter and a `…` that opens a bottom sheet with the save status, Share, chapter settings, Atlas, the journal list and Settings (designing swaps Add for undo and redo and ends with the green Done). A save in progress shows as a thin brass line under the bar, a failed one as a red dot on `…`. The old title row and app header on the phone are gone.
- Journal stamps default to a new visa-box design (a passport page with country, entry date, ISO code and the trip's name), listed first in the stamp options; stored round, rectangle, oval, diamond and wax-seal stamps keep their look. A country not yet unlocked shows as brass foil in the shape of the chosen design with "Unlock on Atlas"; pressing it opens the Atlas on that country, unlocking presses the stamp in, and a locked stamp offers the design picker but no ink colours.
- On the journal cover in design mode the materials, label and photo are edited in the toolbox (tabs Material, Label, Photo) instead of samples beside the book; the cover label now sits sunk into the board.
- Designing a journal item opens its options in the toolbox: a leading tab in the item's colour (green for trip data, navy for stamps, brass for the rest) shows picture tiles for styles, round swatches for colours and text chips for the rest (fonts in their own face). It opens when you press the item on the page and goes away when you deselect it; the item tag keeps only quick actions, and on touch its buttons are 44 px targets.
- Held sideways, a phone shows the journal book as a spread fitted to the height with a 44 px top bar, and the design toolbox docks to the right edge as a side sheet.
- The journal's design top bar is leaner: save status, undo, redo, Share and a green check for Done (undo and redo show their shortcuts), no Quick add (the toolbox is the place to add), and Atlas and the view switch only while reading. Chapter settings now live inside the Share menu (viewers, who cannot share, keep a settings button), and on a phone designing has one bar instead of two: the Read/Design switch, the saved check, undo, redo, Share (or chapter settings) and a green check for Done, all with 44 px targets, while the page menu (duplicate, move, delete, fill mode) moves to the page strip next to the add-page button.
- The journal book's add-page buttons on the spine and the fore-edge are a flat pencil ring (dashed, solid on hover) instead of a glossy brass disc.
- The journal book turns pages from a small paper curl in the bottom outer corner of each page, beside the page number: click it, drag it, or focus it and press Enter. It grows under the pointer. Dragging the page with a mouse or pen turns it too, except from text while reading, which selects it. Touch keeps swipe and edge tap.
- Journal share links open the new journal book: the closed linen cover (the owner's own title, linen, foil and emblem), then the chapter's pages with the same page turning on a desktop and a phone, with photos opening full size. A link opened before the trip starts shows the opener with the date the journal begins.
- The journal book's cover, bookplate and contents page are edited in place in design mode: tap the cover title or name line to type (up to 80 characters, pasted text keeps only its words), pick linen, foil, emblem and front from material samples beside the book (in a footer on phones; the photo front lists the photos of all your trips), write your own wording on the bookplate (it follows the cover again with one tap), type the contents heading and dedication, rename a chapter in the contents or hide it (struck through while designing, with a way back), and decorate the contents page with photos and stickers from the tray. Everything is saved with the book and can be undone, and none of it appears on share links. Escape puts a field back as it was, a photo front without a photo shows an empty window to tap, and the contents page carries its own tab in design mode. Hidden chapters that no longer fit the contents page fold into one row that shows them again.
- Pages of the journal book are managed in the book itself: in design mode each page carries a flag with its day, page number and whether you arranged it, brass "+" buttons on the spine and the fore-edge (and under the phone page strip) add a page with a layout of your choice or a blank one or bring back a day page you deleted, and a page's "…" menu changes its layout, arranges it again, duplicates it, moves it earlier or later or deletes it (after a confirmation that lists what goes with the page and what stays in the trip); every step can be undone. The flags and buttons keep a readable size however far the book is scaled down. Each chapter has a fill mode (Autopilot, Assist or Manual, set from the chapter opener's flag) that decides how new day pages fill, without touching the pages you have arranged. A chapter that reaches its page limit says so on its last page.
- The journal book on a phone has a header with the chapter and "Day N of M", a strip of numbered page boxes under the pager (upcoming days outlined), and a bottom bar with Contents, Chapters and Add to today; on a desktop the pager has a "Go to today" link that falls back to the last day that has begun. A chapter that has not started yet shows two status pills above the book (when it starts, and that share links skip upcoming days). Restoring a deleted day page reads the journal again once the change is saved, so the server's fill shows. A swipe that starts on a photo now turns the page, and a tap still opens it.
- The journal book's design mode has a tray under the book (a bottom sheet on phones) with four tabs: layouts for the current page (Assist mode marks the suggested ones), things from the trip (map, stamps, stops, stats, weather, location), memories (photo, gallery, photo strip, note, quote, checklist, ticket) and decor (divider and the sticker pack). Tap an item to put it into the first free slot or drag it onto a page; a map is offered once per chapter and a stamp once per unlocked country, and an item that cannot be added says why. A weather item dropped on a past day shows that day's stored weather. Photos can be picked from the day or uploaded, and the item tag can replace the photo of a photo item. A notepad beside the book (a button on narrow screens) adds a note or photos to today's page without entering design mode; while designing, the tray takes over. A save that did not go through, in either mode, shows in the desk bar and offers to load the latest or overwrite. On phones the tray is one row of tiles that the handle pulls up to the whole group; the page's current layout is marked and listed first, and tray labels wrap to two lines.
- Design mode for the journal book: switch it on in the desk bar, tap or click an item to hang it on stitched thread with brass corner pins, a rotate knob and a paper tag (layer forward or back, duplicate, move to page, delete), drag it onto any page of the open spread, hold it at the book's outer edge to turn the spread while you carry it, nudge it with the arrow keys, snap it to chalk guide lines, and undo or redo every change
- The journal opens as one linen-bound book on a desk: two pages side by side on a desktop and one page on a phone, with chapter tabs on the fore-edge, a ribbon on today's page, arrow-key and edge-tap page turning, and a full-size view for photos. Pages keep the same proportions at every window size, and leaving the journal while a change could not be saved asks first.
- The journal remembers each day's weather: the server stores a snapshot for every trip day while it is happening (when a member opens the day, and in the background every 3 hours), places it on the day's journal page, and keeps it in trip exports and the admin backup
- Journal share links now show your book cover and only the pages of days that have already arrived: upcoming and undated days (their pages, stops, countries and photos) stay out of the link, a link opened before the trip starts shows only the opening page with the start date, and ticket booking references never appear unless the link includes tickets
- The journal book's cover, bookplate and contents page now belong to your account and sync between your devices; they are saved together in one per-user book document that is also part of the admin backup
- The journal book's closed cover now shows your linen, foil, emblem, title and name line (or photo), the inside cover carries a bookplate with your name, and the contents page lists your chapters with page numbers and today marked, folding out the days of the open chapter; chapters now start on the left page, facing their first day, and the left half of the book stays empty desk while the cover swings open
- The travel journal now has a chapter for every trip you are a member of, including planned trips (with draft pages for each day) and trips without dates, which are listed after the dated ones
- Interactive golden-foiled passport stamps for un-scratched countries (clicking opens the Atlas directly to that country to scratch) that transform into authentic vintage ink passport stamps once scratched
- Rich Keepsake widgets (`stats` journey ledger, `weather` log, `quote` card, and `ticket` stub) alongside route map, passport stamp, live stops, photo gallery, single photos, 4 note styles, and 19 bespoke SVG travel stickers & tapes
- Collaborative trip journal chapters (Owner toggle with opt-in/opt-out per Editor and optimistic concurrency conflict resolution)
- Public read-only Travel Journal share links (`Journal` scope and `Include travel journal` on `FullTrip` links), with scoped image access and automatic revocation when a member is removed or demoted
- Tap-to-check PWA updates on the Settings version label with `Cache-Control: no-cache` on `/sw.js`, `/index.html`, and `/manifest.webmanifest`

### Fixed
- Share links open reliably for people who are not signed in. Before, the page could stay on its grey placeholders on a repeated visit.
- A journal share link no longer shows the ticket of the return journey before that day arrives, and such a ticket carries its own date.
- The journal stays open when refreshing it in the background fails, for example on a weak connection.
- Journal share links with many photos no longer run into the request limit while someone flips through the book.
- On a phone, the first tap after swiping to another journal page counts; it used to need a second one.
- When another owner turns the shared journal chapter on while you still have unsaved changes in your own, the app now says that your last changes could not be saved.
- Captions of journal photos without a print frame ("Clean", "Taped") are readable in the dark theme, and so is the caption hint while designing.
- The Back button in the journal closes an open panel, menu, photo, archived chapter or question first, and only then leaves the page.
- A journal page whose day was removed from the trip keeps its date on share links when the page is deleted and brought back with undo. Before, a link could show it too early.
- Undo no longer reaches into the chapter you had before switching between your own and the shared one.
- A journal page with an impossibly high day number no longer makes the journal and its share links fail for everyone on the trip.
- A note taken over from the old journal stays on share links once you have edited it, also after further changes; undoing the edit makes it private again.
- An outdated app version that still saves the old journal note no longer replaces a note you wrote in the journal book.
- Editors who joined the shared journal chapter, or have not chosen yet, see the links to their personal chapter that are still open in the Share dialog, and can copy or revoke them.
- Day maps in the journal show their stops again after a trip is exported and imported.
- Importing a file that is far too small to be a trip ZIP says that the archive is invalid instead of showing a server error.
- Copying a share link or ticket code from a dialog works over plain HTTP (for example a LAN address) too, and "Copied" only shows when the text was really copied.
- Letters like g, j and y are no longer cut off at the bottom in the journal's cover title, page titles, dates and sticky note titles.
- Sticky notes and marker tabs no longer show a strip of the chapter tab beside them: chapter tabs now start at the paper edge like the notes do, and go under the cover of the closed journal instead of lying on it.
- Phone photos taken upright no longer lie on their side after an upload or a trip import. Location and all other metadata are still removed. Photos uploaded before need to be uploaded again or rotated.
- The journal's chapter tabs keep their size whichever chapter is open.
- Opening the journal's cover and turning a page end without a jump: depth and shading ease to the flat page.
- On a phone, the journal's chapter flags no longer cover the page's outer edge: in design mode a tap there selects the item under it, its handles and toolbar stay reachable, and a swipe that starts on the flags turns the page.
- A double-click (or double-tap) on a journal note opens it for editing again when the first press changes the toolbox's height; the book used to shift between the two presses.
- A journal share link for a shared chapter shows the cover and markers of the member who made the link, not those of another Owner.
- In the journal's design mode, Enter on a focused button presses that button instead of editing the selected marker, and Delete or the arrow keys no longer change a selected item that is not on the open pages.
- On phones, the journal toolbox scrolls to the tab that just opened, so a selected item's tab is always in view.
- In the journal's Markers tab, a chapter tab can be added to a chapter that has no pages yet.
- Saving a journal chapter without a page list is rejected as invalid instead of failing with a server error.
- A journal photo that fails to load is no longer clickable, is skipped when you page through a gallery or photo strip in the full-size viewer, and shows a quiet placeholder if it fails inside the viewer.
- Choosing "Overwrite" in the journal after a photo was deleted meanwhile now saves (the deleted photo is simply left out) instead of failing again and again, in chapters and in the book.
- Deleting a photo while a journal save happens at the same moment no longer fails with a server error; the delete retries, and a chapter cleaned after a delete is stored with the current document version.
- An Owner moved to Editor or Viewer, or removed from the trip, loses the journal links they created as Owner: the links stop working, no longer show as active, and do not come back if they become Owner again. Full-trip links of an Owner moved to Editor keep showing the trip, but no longer its journal.
- A journal page kept from a deleted future day no longer shows on share links before that day's date; a kept page of a deleted day without a date stays off links.
- Turning a trip's shared journal off no longer overwrites anyone's personal chapter, also on trips with several Owners: personal chapters stay as they were, and only members without one get a copy of the shared chapter. Turning it on again resumes the shared chapter where it was left instead of replacing it with the Owner's personal one.
- Journal pages: a cover with a photo front but no photo reads like it does in design (title and name line, no white plate); a ticket with no text is left out in reading and on share links (designing still shows it); washi tape on photos and maps no longer reaches over the day's date line; the smallest page text (stop lists, times, small caps labels, ticket details) is larger, about 11 px on a desktop spread.
- Buttons, tabs, menu items, summaries and links show a pointer cursor across the app, and the mouse wheel scrolls the journal toolbox's tabs and Decor row sideways.
- In the journal book, an item dropped across the spine now belongs to the page under its centre instead of hanging out past its page, a note added from the tray lands on free paper instead of on top of the map, and the round stop markers are no longer cut off at their left edge.
- In the journal book Ctrl/Cmd+Z undoes and Ctrl/Cmd+Shift+Z or Ctrl+Y redoes, in reading mode too; inside a text field the browser's own undo still applies. A double-click (or double-tap) on a note edits it while reading, when you may edit the chapter; it is saved and can be undone like any other change, and it stays closed on share links and on locked notes.
- In the journal book a mouse click turns a page only on the corner curl; dragging the page turns it with mouse, pen or finger: a press on empty paper while something is selected only deselects, and no page turns while a note is being edited. The invisible strips along the page edges are gone; on a phone, tapping empty paper at the outer page edge turns the page
- A journal share link made by an Owner serves that Owner's own personal chapter (or the shared chapter while shared mode is on), also on a trip with several Owners. A link stops working when its creator is deleted or is no longer an Owner, instead of showing another chapter.
- Turning the shared journal off and on again no longer replaces your personal journal edits with an older shared copy.
- Importing a trip archive whose journal has a photo strip no longer fails.
- A journal link opened before the trip starts shows only the opening page, also when you placed extra pages in front of the day pages.
- Deleting a photo that sits on a journal page removes it from the page, so the chapter keeps saving; a photo that cannot load shows a quiet placeholder instead of a broken image.
- In the journal's design mode, Duplicate is no longer offered for a map or a stamp (the chapter keeps one of each), and closing the tab warns while an edit is still waiting to be saved. A failed save of the cover, bookplate or contents now shows in the header, and Done, undo and redo are round like their neighbours.
- Undoing the delete of a journal page keeps its stamps, also when the stamp's country is locked again or the stamp is an old one without a country.
- A journal note you wrote before the journal book existed (the old single note per trip) no longer shows up on share links after it moves into your book. It stays private until you edit that note's text in the book; spill pages made only of it are left out too.

### Changed
- The metal inside the journal follows the foil of its cover: knobs, pins, threads, lines, the scratch foil of locked stamps and the today ribbon are silver in a book with silver foil, and ink and cloth in one with blind embossing. Tabs and page ribbons you set to brass stay brass; the today ribbon goes by the cover unless you give it another colour.
- On a phone, ribbons, chapter tabs and sticky notes leave with their page when you turn it, the today ribbon too, and come back when you turn back. What sticks out belongs to pages still to come. "Today: Day 3" in the "…" menu opens today's page from anywhere.
- The app loads much faster, above all on a phone: scripts, styles and the map outlines are sent compressed, the map library loads only where there is a map, and trip, share and admin pages load on demand.
- Journal pages load small versions of photos; the original loads when a photo is opened large, with the small one showing until it is there. The server makes the small versions on first view, also for photos already uploaded, and keeps them in a `derived` folder beside the uploads.
- Turning a journal page takes much less work, so it runs smoothly on phones (measured on a real one), and a page's map is there from the first frame.
- Journal pages follow the finger closely and land faster, and quick swipes or key presses in a row each turn a page instead of being ignored while one is still landing. The pages beside the open one, with their photos and maps, are ready before you turn.
- Designing the journal: a first press only selects an item; moving, resizing and writing need it selected. The browser no longer marks text or pictures while you drag, resize or turn a page.
- The journal's toolbox keeps one height in every tab, with tiles and thumbnails of one size in a row that scrolls sideways, so the book no longer changes size.
- The journal toolbox has a 1 px hairline edge and a soft shadow instead of the coloured top border, and is as tall as its tab needs (up to 210 px on desktop, 40 % of the screen on a phone, then it scrolls), so the book gets the freed space; the phone cover toolbox wraps its groups onto rows instead of cutting "Silver" at the screen edge. The element toolbar uses distinct icons (bring forward and send backward as up and down arrows, move to page as a file-in icon) grouped by hairlines, and sheets, menus, popovers and the toolbox use the app sans for titles and rows (page numbers in Barlow Semi Condensed), keeping Fraunces and Kalam on paper and cover only.
- In dark mode the journal's pages are a warm, lamp-lit brown instead of blue-grey, matching the light paper and the desk, with warm rules and text tones that keep their contrast.
- The journal's header and bars are tidier: no Done button (the Read toggle ends design mode), an eye icon for Read, the same segmented control for Read/Design and the toolbox tabs (no green dot), 40 px circles in the phone top bar with flat disabled undo/redo, and a desk header with fixed slots (save status, one Quick add or Undo/Redo slot, Share, always shown and quiet where there is nothing to share).
- Journal chrome copy and menus: the phone menu's "Journal list" is now "Trips" with the trips icon; the save status shows in Read mode only while saving or after a failure (Design mode unchanged); an "Open trip" entry in the chapter's menu (desktop Share and chapter settings menus, phone menu sheet) opens the trip; the design page flag no longer repeats the page number; an upcoming day's empty note says "Notes for this day"; the foil stamp says "Open Atlas" instead of "Press me" and the Atlas navigation label reads "n countries to unlock".
- On a phone the journal's page strip, the `+` and page menu under the book and the bottom bar are gone. A page counter ("2 / 6", in the top bar) opens a bottom sheet with the chapter's pages, Contents and Chapters; while designing it also adds a page, moves it earlier or later, deletes it and keeps the page menu's other actions. The book takes the freed height, Add to today is a button in the top bar, and the shared journal gets the counter too.
- The journal toolbox on a desktop shows ink swatches and font choices in one row that fills the width and wraps as a whole group when it gets narrow; the full-height divider between option groups is gone.
- The journal desk has no bar, title or page-turn row any more: the book grows into the freed height. Read/Design sits in the app header's centre, with Quick add, the save status and, while designing, undo, redo and Done at its right (they shrink to icons as the window narrows). Pages turn with the arrow keys, the edges or a button in each bottom corner; the page numbers are the folios on the pages. An upcoming chapter is announced by paper slips on the page tops. The Atlas and Journal buttons in the app header are icons on every page.
- The old journal studio (its toolbox, spread overview and auto-arrange) is gone; the journal is the Fieldbook book above. Fraunces, Plus Jakarta Sans, Instrument Sans, Kalam and Barlow Semi Condensed are served by the app itself, so the journal loads no outside fonts and the Content-Security-Policy stays strict.
- Journal pages without a layout (old scrapbook pages) keep their header clear: content blocks never start under a day's title or the opener title. Old pages are fixed once, the first time a chapter is saved after the update, and a block you drag, move or resize into the header stops just below it. A long opener title wraps over two lines instead of being cut off. On an upcoming day a long title ends before the "Upcoming" mark, and German compound words in the book's labels are hyphenated.
- Journal chapters use schema v2: existing chapters upgrade automatically, chapters hold up to 120 pages, and a new passport stamp is only accepted for a country the trip has already unlocked (one stamp per country; stored stamps stay)
- Atlas country foil now unlocks on departure day (and per country on the first day visited, Advent-calendar style), while the Travel Journal opens immediately on `/journal` without foil gating and includes upcoming trips in its customizable Index
- Designing the journal on a touch screen: swiping over photos, notes, stickers, ribbons, tabs and title fields turns the page like swiping over empty paper. Only a tap selects something; what is selected is moved with the finger as before. While nothing is selected, a swipe turns the page wherever it starts, also while reading: on stamps, photos, checkboxes, links, buttons and the invitation card. A tap still opens or edits what is under it.

## [0.3.0] - 2026-12-16

### Added
- Add timeline schedule consistency, fixed times, and previewed reflow
- Add optional stop opening hours and schedule warnings

### Fixed
- Clamp tall popovers within viewport bounds with contained scroll

### Dependencies
- Remove unused @radix-ui/react-tooltip

## [0.2.0] - 2026-12-16

### Added
- Narrow `Wegmarkerl__TrustedProviderHosts` (`TRUSTED_PROVIDER_HOSTS`) SSRF allowlist so Docker-internal providers like `http://valhalla:8002` work without enabling global `ALLOW_PRIVATE_PROVIDER_URLS`, and trusted local routers are exempt from the 60/min public-demo routing call budget.
- Same-origin self-hosted PMTiles basemap support (`GET/HEAD /api/map/selfhosted/{fileName}` with HTTP Range requests, optional `/api/map/selfhosted/fonts/{fontstack}/{range}` local glyphs—falling back to `protomaps.github.io` glyphs and v4 sprites when `/data/tiles/fonts/` is empty, and stripping sprite icons when running air-gapped with local fonts—plus client-side light/dark Protomaps vector styling in TripMap and AtlasMap).
- Opt-in `routing` (Valhalla) and `tiles` (`tiles-fetch` regional PMTiles extractor) profiles in `deploy/docker-compose.yml`, documented in `docs/DEPLOYMENT.md` and `deploy/.env.example`.
- **MOTIS 2 / Transitous** transit routing (`TransitRoutingProvider: "motis"`, default `https://api.transitous.org`) enabled by default so fresh installs pair road routing with keyless open-source `Transit` and `Train` routing (switchable to `none` for manual-only).
- Admin bulk route recalculation endpoint (`POST /api/admin/routing/recalculate?onlyFallback=true|false`) and **Retry fallback routes** / **Recalculate all routes** buttons in Admin Settings.

### Fixed
- Inserting or reordering stops now preserves attachments from replaced legs by moving them to the parent trip (visible in the Tickets panel and full-trip shares, rather than day-scoped shares) instead of deleting them, and new legs infer their default travel mode from straight-line distance (`<=3 km Walk`, `<=300 km Car`, `>300 km Flight`).
- Valhalla routing now returns full GeoJSON route geometry (via `format=osrm, shape_format=geojson` with polyline6 fallback) instead of drawing straight lines.
- OSRM routing now supports `{profile}` URL templates (defaulting to `https://routing.openstreetmap.de/routed-{profile}`) so Walk, Bike, and Car calculate distinct routes instead of car-only routes on `router.project-osrm.org`.
- Clicking **Recalculate** on an individual leg now forces a fresh route lookup (including on `Fallback` and already-calculated legs), and **Recalculate day routes** now bypasses the 20-minute in-memory route cache and only charges the routing budget for routable legs with coordinates.
- Switching a leg to an unsupported mode (`Flight`, `Custom`, or `Transit`/`Train` on OSM routers) clears stale road geometry and estimates, moving a stop clears stale polylines on manual legs, and switching back to a road mode no longer leaves manual override stuck on.
- Google Transit/Train routing now forwards future leg `departureTime` values (converted using an approximate longitude-derived local timezone offset) and no longer forces manual mode in the timeline popover.
- Straight-line legs across the antimeridian (e.g. trans-Pacific flights) now wrap across the Pacific instead of crossing Europe.
- Custom vector style URLs using Martin's `/style/<id>` path are now detected as vector styles.

### Changed
- Atlas and Travel Journal trip routes now draw solid lines for in-country segments and unclipped dashed great-circle arcs for cross-border and over-ocean hops (on the Atlas globe, once both endpoint countries are scratched, while waiting `UnderFoil` countries still cover lines passing beneath them).
- Scratching countries on the Atlas globe is now significantly smoother: scratch progress updates incrementally per segment (`O(1)` instead of re-rasterizing all prior strokes on every pointer move), projected country polygons and `Path2D` geometry are cached while the camera is stationary, and sub-3px pointer micro-moves are filtered out.
- Clicking a stop card, route pill, or route line on the map now smoothly flies/fits the map camera to that location or route.
- Improved the timeline day header layout so long day titles span the full header width above date/stop metadata and narrower, bottom-right-aligned day action controls.
- OpenFreeMap automatically switches to its dark vector style (`styles/dark`) when dark mode is active.
- Admin Settings now fills sensible provider default URLs when switching between OSRM, Valhalla, and OpenRouteService (updated to `https://api.heigit.org/openrouteservice`).

## [0.1.2] - 2026-12-15

### Fixed
- The scratch map's country outlines (`frontend/public/data/countries.json`) were missing from the 0.1.0 and 0.1.1 images, so the Atlas could not load. A too broad `data/` ignore rule had dropped the file.

## [0.1.1] - 2026-12-15

### Security
- Updated EF Core / ASP.NET Core packages to 10.0.16, Npgsql to 10.0.4 and IdentityModel to 8.25, and pinned `Microsoft.Bcl.Cryptography` 10.0.16 (GHSA-jhxf-6qff-p2jg); frontend dependencies updated within their current major versions.
- GIF uploads lose comment and XMP/application blocks (the animation loop block is kept); GIFs that cannot be parsed are rejected.
- Routing calls share an instance-wide ceiling (`RateLimiting:RoutingGlobalPermitLimit`, `ROUTING_GLOBAL_LIMIT` in compose, default 60/min) on top of the per-user budget. *Recalculate day routes* now draws on both budgets for the whole day up front and answers 429 without touching any leg when they don't cover it.
- Known trade-off: share and invite tokens are stored in plaintext; revoke them if a database dump leaks.

### Added
- `SECURITY.md` with private vulnerability reporting, `CONTRIBUTING.md`, issue and pull request templates, and a GitHub Release page for every version tag, built from this changelog.

## [0.1.0] - 2026-12-15

### Security
- Creating the first admin account on a fresh instance now requires a one-time setup token (printed in the server log on startup, or set via `WEGMARKERL_SETUP_TOKEN`), so nobody who reaches a new deployment first can claim it.
- When `WEGMARKERL_PUBLIC_URL` is `https://`, session and OIDC cookies are always `Secure` and HSTS is sent, even when forwarded headers from the reverse proxy are not trusted.
- `ALLOW_PRIVATE_PROVIDER_URLS=true` still blocks cloud metadata hosts and link-local, unspecified and multicast addresses for OIDC and provider URLs.
- Pinned `SQLitePCLRaw.bundle_e_sqlite3` 2.1.14 to pick up the bundled SQLite fix (GHSA-2m69-gcr7-jv3q).
- Adding a trip member by email now sends a pending invitation that the person accepts or declines on their trips page (`trip_email_invitations` migration, `GET /api/invitations`, `POST /api/invitations/{id}/accept|decline`, `GET/DELETE /api/trips/{tripId}/members/invitations`). The response no longer reveals whether an account exists, and only accounts that existed when the invitation was sent (or re-sent) can accept it. Joining by link, leaving or being removed withdraws any pending email invitation for that person.
- Renaming shared packing categories and items is limited to their creator, the bringer, or Editors/Owners, like deleting.
- Route recalculation caused by stop edits draws on a per-user budget (`RateLimiting:StopRoutingPermitLimit`, default 60/min); over budget, legs fall back to straight lines and the edit still succeeds.
- Failed logins are throttled per account and client network (`RateLimiting:LoginFailureLimit`, default 10 per `RateLimiting:LoginFailureWindowMinutes`, default 15) with a per-account ceiling across all networks (`RateLimiting:LoginAccountFailureLimit`, default 100), so a guesser elsewhere cannot lock the owner out; IPv6 clients are rate-limited per /64.
- OIDC sign-in requires a non-empty `sub` in the ID token and userinfo.
- EXIF/XMP metadata is stripped from WebP uploads and from images restored by trip ZIP import.
- Logout and user switches also clear the cached weather forecasts and the last-visited page.
- Updated i18next 26, react-i18next 16 and vitest 5; `npm audit` reports no known vulnerabilities.

### Added
- Shareable named packing categories on multi-member trips (`GroupPackingCategories` migration, `PUT/DELETE /api/trips/{tripId}/packing/group/categories/{categoryId}`, `POST .../share`, and `POST .../unshare`): add, name, rename, delete, and toggle any category card between Personal and Shared with atomic item conversion, combined personal+claimed bag/dock totals, and pinned offline caching.
- Always-accessible Edit Trip dialog (`EditTripDialog`) from the Trip Workspace header/menu and Trips Dashboard cards to update title, description, start/end dates, and shift itinerary day dates anytime.
- Separate toggleable Atlas (globe + waiting dot) and Journal (book) header icons that open their view and return to the previous page when clicked again; full-size heirloom photo-album Travel Journal styling with woven bookcloth cover, stacked page edges, cotton-rag grain, archival photo mounts, and dynamic 3D page-turn lighting/shadows.
- Shared Group Packing Card on multi-member trips (`/api/trips/{tripId}/packing/group`, `GroupPackingItems` migration): tinted first card on desktop and first section on phone where any trip member (including Viewers) can add, rename, claim, or hand back shared items; claimed items integrate directly into the bringer's own bags, drag-and-drop, swipe, and packed totals while keeping bag assignments private from other members; items are automatically freed when a member leaves, is removed, or is deleted, and cached for offline reading on pinned trips.
- Travel Journal book at `/atlas/journal` and `/atlas/journal/:tripId` (`GET /api/atlas/journal`, `PUT /api/trips/{tripId}/journal-note`, `JournalNotes` migration): responsive spread and single-page book with 3D leaf turns, folded corners, horizontal swipe and keyboard navigation, fitted country map plates with routes and First Visit / repeat-visit stamps, Polaroid trip photo pages with Editor/Owner uploads and lightbox, ruled-line personal notes with debounced autosave and overflow continuation, under-foil gold sheets linking to the globe, full light/dark themes, and EN/DE localization.
- Interactive Scratch Map globe at `/atlas` (lazy-loaded MapLibre globe with vector, raster, Google proxy, and offline outline fallback; country-locked gold foil canvas; drag-to-scratch coin with 95% mainland reveal and keyboard "Reveal for me"; clipped over-trip routes and passport stamps; `AppHeader` waiting-country dot; full EN/DE localization).
- Offline Natural Earth country lookup on trip stop coordinates, one-time startup country-code backfill, personal Scratch Map Atlas endpoints (`/api/atlas`, scratch save, reveal), and `atlasWaiting` count on `/api/auth/me`.
- Personal packing lists per trip member (`/api/trips/{tripId}/packing`), including categories, items, multiple bags, fill preview and import/undo from earlier trips, and reusable saved lists (`/api/packing/lists`).
- Multi-architecture container image build support (`linux/amd64`, `linux/arm64`) with native `.NET 10` cross-compilation, OCI image labels, SBOM, and SLSA v1.0 build provenance attestations.
- GitHub Actions CI workflow (`.github/workflows/ci.yml`), GHCR multi-arch release workflow (`.github/workflows/release.yml`), and weekly Dependabot configuration (`.github/dependabot.yml`).
- Compliance documentation: `THIRD-PARTY-NOTICES.txt` and `docs/EXTERNAL_SERVICES.md`.

### Changed
- Upgraded Scratch Map frontend country outlines to Natural Earth 1:10m topology-preserving geometry with Mercator-space globe edge subdivision and exact MapLibre canvas backing-store alignment; removed the top-left country summary card and streamlined the scratch progress bar into a compact pill.
- Hardened `deploy/docker-compose.yml` and `deploy/.env.example`: removed the silent default PostgreSQL password fallback in favor of fail-fast validation, added explicit Docker volume names (`wegmarkerl_pgdata`, `wegmarkerl_data`), and documented reverse-proxy forwarded-header settings (`WEGMARKERL_BIND`, `TRUST_FORWARDED_HEADERS`, `KNOWN_PROXIES`, `KNOWN_NETWORKS`).
