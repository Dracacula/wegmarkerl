# Interaction guide

How Wegmarkerl behaves, for every feature and page. Read it before designing or building UI. When the user decides something new, add it here in the same change.

Status: started with the decisions made for the journal. Whether a journal rule also applies to trips, atlas and settings is open until the inventory below is done.

## Decided for the journal

| Rule | Why | Reference |
|---|---|---|
| Nothing scrolls inside the book. What does not fit goes on more pages, or gets a better layout or size. Panels and sheets outside the book may scroll. | A scroll area breaks the feeling of a book | `frontend/src/components/book/domain/archivePages.ts` |
| A tap opens something or acts on an element. A swipe turns the page wherever it starts, while nothing is selected. | One gesture, one meaning | `render/useTurnGesture.ts`, `render/useOwnTouch.ts` |
| Text that does not fit ends with … and opens in full on a tap, on a page note and on a sticky note stuck onto the book alike; design mode marks it Cut off. | Nobody misses that there is more | `render/ClampedText.tsx`, `render/NoteViewer.tsx` |
| Turning the page lets go of what is selected on it. Nothing is ever added to or changed on a page that is not open. | An edit nobody sees looks like a lost one | `edit/useElementSession.tsx`, `edit/useMarkerSession.tsx` |
| Back closes what is open, innermost first, and only then leaves the page. Escape does the same. | Nobody loses their place | `frontend/src/lib/backLayers.tsx` |
| Controls sit in the top bar or inside the book. No title row above the book, no page buttons below it. | The book is the page | `render/deskHeader.tsx` |
| On desktop the open book always shows two sides at the archive. The archive follows the last page directly, left or right, whichever is free; a blank page without a number closes the book when it ends on the left. The phone gets no blank page. | A lone page does not look like a book, and an empty page before the archive separates it for no reason | `frontend/src/components/book/domain/archivePages.ts` |
| Overviews come first and link to what lies at the end. The archive is the last pages, its link the last entry of the contents. | The first page stays about the trips | `render/ContentsPage.tsx` |
| Deleting for good asks first, says what is lost, and puts the focus on "Keep". | No accidental loss | `render/archive/DeleteArchivedConfirm.tsx` |
| On the phone, what sticks out of the book (sticky notes, ribbons, tabs, the today ribbon) leaves with its page and comes back when you turn back. On the desktop it lies on the other side, showing its blank back. Today is always reachable through the "…" menu. | The phone shows one page: a turned page lies on the left, where nothing is shown, so what sticks out is still to come | `domain/markerLooks.ts`, `render/PhoneMenu.tsx` |
| Private text never becomes shared without asking; the safe choice is preselected. | Sharing cannot be taken back once someone has read it | `render/together/PrivateNoteQuestion.tsx` |

Short paths are below `frontend/src/components/book/`.

## Decided for the map of a trip

| Rule | Why | Reference |
|---|---|---|
| Fullscreen is the last button of the map's button column, on the computer and on the phone, with the same icon and words. | Same thing, same way | `frontend/src/components/map/TripMap.tsx` |
| On the phone it hides the top bar and the navigation. The days stay and float on the map without a bar, the search, the buttons and the card stay too. It lasts while the map is open: another day or an opened stop keeps it, another tab or the next visit starts without it. | More map, and nobody misses the navigation by surprise | `frontend/src/components/layout/TripLayout.tsx` |
| When the map shows a day, no pin lies under anything: bars, search, buttons or card. | A hidden stop looks like a missing one | `frontend/src/components/map/mapRoom.ts` |

## Inventory to do

Compare trips, atlas, journal, share pages and settings, on desktop and phone: page header, lists and empty states, dialogs and sheets, delete questions, Back and Escape, loading and error messages, button names. Record the approved form of each here, then list the deviations for the user.
