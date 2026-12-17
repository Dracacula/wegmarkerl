// Demo content: "Lisbon & Porto, 3 to 9 May 2026". One data set per direction,
// because the directions arrange the same material differently.
// spec = [type, x, y, w, h, rotDeg, props, extraClass] on the fixed 492x664 page.

const TITLE = { no: 'Chapter 4', title: 'Lisbon & Porto', dates: '3 to 9 May 2026', sub: 'Seven days by tram, train and on foot' };
const STATS = { items: [['7', 'days'], ['5', 'places'], ['23', 'stops'], ['412', 'km by rail']] };
const INTRO = 'First time in Portugal. Two cities, one long train ride, and far more pastéis de nata planned than is sensible.';
const N1 = 'Landed at noon, dropped the bags and walked straight uphill. Alfama is all stairs, laundry lines and cats. Fado at Tasca do Chico, standing room only. We stayed for three sets.';
const N2 = 'Queued 25 minutes for pastéis de Belém and would do it again. The cloister at Jerónimos was almost empty at nine. Walked the river to LX Factory for dinner.';
const S1 = [['17:40', 'Miradouro de Santa Luzia'], ['18:30', 'Sé de Lisboa'], ['20:00', 'Tasca do Chico']];
const S2 = [['09:00', 'Mosteiro dos Jerónimos'], ['11:15', 'Pastéis de Belém'], ['14:00', 'Torre de Belém'], ['19:30', 'LX Factory']];
const S3 = [['10:00', 'Palácio da Pena'], ['13:30', 'Quinta da Regaleira'], ['17:15', 'Cabo da Roca']];
const S4 = [['09:39', 'Santa Apolónia'], ['12:34', 'Porto Campanhã'], ['15:00', 'Cais da Ribeira']];
const CHECK = { title: 'Before we go', items: [[1, 'Seats reserved'], [1, 'Hotel in Ribeira booked'], [0, 'Book a port cellar tour']] };
const H = (day, title, date, upcoming) => ({ day, title, date, upcoming });

export const A = {
  opener: [
    ['title', 40, 44, 290, 116, 0, TITLE],
    ['map', 40, 178, 300, 230, -1.2],
    ['stamp', 334, 150, 126, 126, 11],
    ['sticker', 374, 322, 62, 62, -8, { kind: 'compass' }],
    ['stats', 40, 436, 412, 76, 0, STATS],
    ['note', 40, 536, 412, 72, 0, { text: INTRO }],
  ],
  day1: [
    ['head', 40, 34, 300, 64, 0, H('Day 1', 'Alfama', 'Sunday 3 May')],
    ['photo', 36, 108, 268, 208, -2, { scene: 'roofs', cap: 'From Santa Luzia, around six', tape: 't' }],
    ['weather', 326, 112, 130, 56, 0, { temp: '24°', text: 'Clear, light breeze' }],
    ['stops', 326, 190, 130, 150, 0, { title: 'Stops', items: S1 }],
    ['note', 40, 342, 250, 192, 0, { text: N1 }],
    ['photo', 306, 362, 150, 142, 4, { scene: 'tram', cap: 'Tram 28' }],
    ['pin', 40, 560, 240, 48, 0, { name: 'Largo das Portas do Sol', sub: '38.7117° N, 9.1302° W' }],
    ['sticker', 396, 530, 56, 56, 12, { kind: 'sun' }],
  ],
  day2: [
    ['head', 40, 34, 300, 64, 0, H('Day 2', 'Belém', 'Monday 4 May')],
    ['photo', 146, 180, 200, 146, 0, { scene: 'tower' }, 'is-sel'],
    ['weather', 366, 225, 90, 56, 0, { temp: '22°', text: 'Sunny' }, 'is-compact'],
    ['photo', 40, 352, 140, 142, -3, { scene: 'nata', cap: 'Worth the queue' }],
    ['sticker', 22, 346, 72, 20, -34, { kind: 'tape' }],
    ['note', 204, 350, 250, 148, 0, { text: N2 }],
    ['pin', 204, 508, 250, 46, 0, { name: 'Pastéis de Belém', sub: 'Baking since 1837' }],
    ['strip', 60, 572, 372, 60, 1, { scenes: ['tiles', 'tower', 'tram', 'roofs'] }],
  ],
  day3slots: [
    ['head', 40, 34, 300, 64, 0, H('Day 3', 'Sintra', 'Tuesday 5 May')],
    ['slot', 40, 108, 412, 226, 0, { icon: 'photo', label: 'Add a photo' }],
    ['slot', 40, 350, 198, 150, 0, { icon: 'photo', label: 'Drop it here' }, 'is-target'],
    ['slot', 254, 350, 198, 150, 0, { icon: 'note', label: 'Write a note' }],
    ['slot', 40, 516, 412, 104, 0, { icon: 'stops', label: 'Stops of the day' }],
  ],
  day3: [
    ['head', 40, 34, 300, 64, 0, H('Day 3', 'Sintra', 'Tuesday 5 May')],
    ['gallery', 36, 106, 420, 236, 0, { scenes: ['pena', 'coast', 'tiles'] }],
    ['quote', 48, 362, 396, 76, 0, { text: 'Every staircase here ends in a view.', by: 'overheard on the 434 bus' }],
    ['weather', 40, 462, 150, 56, 0, { temp: '21°', text: 'Sun, sea wind' }],
    ['sticker', 74, 534, 60, 60, -10, { kind: 'compass' }],
    ['stops', 216, 458, 236, 150, 0, { title: 'Stops', items: S3 }],
  ],
  up3: [
    ['head', 40, 34, 412, 64, 0, H('Day 3', 'Sintra', 'Tuesday 5 May', 'Upcoming')],
    ['stops', 40, 116, 240, 150, 0, { title: 'Planned', planned: true, items: S3 }],
    ['weather', 310, 120, 146, 56, 0, { pending: true, text: 'arrives 2 May' }],
    ['slot', 40, 290, 412, 200, 0, { icon: 'photo', label: 'Photos from this day land here' }, 'is-ghost'],
    ['sticker', 300, 280, 84, 22, -4, { kind: 'tape' }],
    ['note', 40, 514, 290, 96, 0, { text: 'Pena tickets are timed. Be at the gate by 9:45!' }],
    ['sticker', 372, 520, 64, 64, 8, { kind: 'sun' }],
  ],
  up4: [
    ['head', 40, 34, 412, 64, 0, H('Day 4', 'Train to Porto', 'Wednesday 6 May', 'Upcoming')],
    ['ticket', 40, 112, 412, 112, -1],
    ['checklist', 40, 252, 206, 150, 0, CHECK],
    ['stops', 266, 252, 190, 150, 0, { title: 'Planned', planned: true, items: S4 }],
    ['divider', 40, 424, 412, 16],
    ['slot', 40, 460, 412, 160, 0, { icon: 'photo', label: 'Photos from this day land here' }, 'is-ghost'],
  ],
};

export const B = {
  opener: [
    ['title', 44, 56, 404, 104, 0, TITLE],
    ['map', 44, 176, 404, 236, 0, { vb: '-52 -3 404 236' }],
    ['stats', 44, 430, 404, 62, 0, STATS],
    ['note', 44, 520, 262, 92, 0, { text: INTRO }],
    ['stamp', 338, 508, 106, 106, -9],
  ],
  day1: [
    ['head', 44, 56, 404, 52, 0, H('Day 1', 'Alfama', 'Sunday 3 May')],
    ['photo', 44, 124, 404, 252, 0, { scene: 'roofs', cap: 'Alfama from the Miradouro de Santa Luzia' }],
    ['note', 44, 402, 238, 200, 0, { text: N1 }],
    ['stops', 306, 402, 142, 140, 0, { title: 'Stops', items: S1 }],
    ['weather', 306, 558, 142, 44, 0, { temp: '24°', text: 'Clear, light breeze' }],
  ],
  day2: [
    ['head', 44, 56, 404, 52, 0, H('Day 2', 'Belém', 'Monday 4 May')],
    ['photo', 44, 124, 265, 196, 0, { scene: 'tower' }, 'is-sel'],
    ['stops', 321, 124, 127, 196, 0, { title: 'Stops', items: S2 }],
    ['photo', 44, 344, 127, 142, 0, { scene: 'nata', cap: 'Pastéis de Belém' }],
    ['note', 183, 344, 265, 142, 0, { text: N2 }],
    ['strip', 44, 512, 404, 92, 0, { scenes: ['tiles', 'tram', 'roofs', 'bridge'] }],
  ],
  day3slots: [
    ['head', 44, 56, 404, 52, 0, H('Day 3', 'Sintra', 'Tuesday 5 May')],
    ['slot', 44, 124, 196, 252, 0, { icon: 'photo', label: 'Add a photo' }],
    ['slot', 252, 124, 196, 252, 0, { icon: 'photo', label: 'Drop it here' }, 'is-target'],
    ['slot', 44, 392, 404, 104, 0, { icon: 'note', label: 'Write a note' }],
    ['slot', 44, 512, 404, 92, 0, { icon: 'stops', label: 'Stops of the day' }],
  ],
  day3: [
    ['head', 44, 56, 404, 52, 0, H('Day 3', 'Sintra', 'Tuesday 5 May')],
    ['gallery', 44, 124, 404, 252, 0, { scenes: ['pena', 'coast', 'tiles'] }],
    ['quote', 64, 398, 364, 78, 0, { text: 'Every staircase here ends in a view.', by: 'Overheard on the 434 bus' }],
    ['stops', 44, 498, 240, 106, 0, { title: 'Stops', items: S3 }],
    ['weather', 306, 498, 142, 44, 0, { temp: '21°', text: 'Sun, sea wind' }],
    ['sticker', 396, 552, 52, 52, 0, { kind: 'compass' }],
  ],
  up3: [
    ['head', 44, 56, 404, 52, 0, H('Day 3', 'Sintra', 'Tuesday 5 May', 'Upcoming')],
    ['slot', 44, 124, 404, 220, 0, { icon: 'photo', label: 'Photos from this day land here' }, 'is-ghost'],
    ['stops', 44, 368, 240, 116, 0, { title: 'Planned', planned: true, items: S3 }],
    ['weather', 306, 368, 142, 44, 0, { pending: true, text: 'arrives 2 May' }],
    ['note', 44, 508, 300, 80, 0, { text: 'Pena tickets are timed. Be at the gate by 9:45.' }],
    ['sticker', 392, 520, 56, 56, 0, { kind: 'sun' }],
  ],
  up4: [
    ['head', 44, 56, 404, 52, 0, H('Day 4', 'Train to Porto', 'Wednesday 6 May', 'Upcoming')],
    ['ticket', 44, 124, 404, 104],
    ['stops', 44, 254, 190, 130, 0, { title: 'Planned', planned: true, items: S4 }],
    ['checklist', 258, 254, 190, 130, 0, CHECK],
    ['divider', 44, 404, 404, 14],
    ['slot', 44, 436, 404, 168, 0, { icon: 'photo', label: 'Photos from this day land here' }, 'is-ghost'],
  ],
};
