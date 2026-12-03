// DEMO DATA ONLY — invented examples placed on approximate Manchester streets.
// None of these works, closures or applications are real.
// Dates are given as day offsets from today so the demo always looks current.
//
// Real sources to replace this with (see README.md):
//   roadworks / closures  -> DfT Street Manager (England, Open Government Licence)
//   planning applications -> council planning portals or an aggregator
//   construction progress -> developer-submitted project pages + planning documents
//
// Coordinates are [lat, lng].

window.SITELINE_DEMO = {
  center: [53.4794, -2.2453],
  zoom: 14,
  items: [
    // ---------- ROAD CLOSURES (red lines) ----------
    {
      id: "rc-1", type: "closure",
      title: "Full road closure – Great Ancoats Street (section)",
      why: "Gas main replacement",
      plain: "The gas network is replacing an old cast-iron main under the road. The street is fully closed to traffic between the two junctions; pavements stay open.",
      who: "Gas network operator",
      startOffset: -12, endOffset: 9,
      diversion: "Signed diversion via Oldham Road and Pollard Street.",
      line: [[53.4846, -2.2297], [53.4833, -2.2268], [53.4818, -2.2240]]
    },
    {
      id: "rc-2", type: "closure",
      title: "Overnight closures – Portland Street",
      why: "Resurfacing",
      plain: "The council is resurfacing the road. Closed 8pm–6am only; open as normal during the day.",
      who: "City council highways",
      startOffset: -2, endOffset: 4,
      hours: "20:00–06:00",
      line: [[53.4790, -2.2385], [53.4771, -2.2355], [53.4756, -2.2333]]
    },

    // ---------- ROADWORKS (orange lines: lane closures, temporary lights) ----------
    {
      id: "rw-1", type: "roadworks",
      title: "Lane closure – Oxford Road",
      why: "New fibre broadband ducts",
      plain: "A telecoms company is laying ducts for full-fibre broadband. One lane is closed in each direction while they dig in short sections.",
      who: "Telecoms provider",
      startOffset: -20, endOffset: 16,
      line: [[53.4745, -2.2390], [53.4725, -2.2378], [53.4703, -2.2368]]
    },
    {
      id: "rw-2", type: "roadworks",
      title: "Temporary traffic lights – Chester Road",
      why: "Water leak repair",
      plain: "Emergency repair to a leaking water pipe. Expect short delays at temporary lights.",
      who: "Water company",
      startOffset: -1, endOffset: 2,
      line: [[53.4710, -2.2560], [53.4702, -2.2585]]
    },

    // ---------- CONSTRUCTION SITES (active building work) ----------
    {
      id: "cs-1", type: "construction",
      title: "Residential tower – 32 storeys",
      why: "New homes",
      plain: "A 32-storey block of 410 flats with shops on the ground floor. Currently building the upper floors; the tower crane stays until the structure is complete.",
      who: "Example Developments Ltd (demo)",
      startOffset: -540, endOffset: 290,
      stage: "Superstructure (building upwards)",
      hours: "Mon–Fri 08:00–18:00, Sat 08:00–13:00",
      contact: "Site liaison: community@example.com",
      verified: true,
      point: [53.4762, -2.2490]
    },
    {
      id: "cs-2", type: "construction",
      title: "School extension",
      why: "Extra classrooms",
      plain: "A two-storey extension adding 6 classrooms. Noisy groundworks are finished; work is now mostly indoors.",
      who: "City council education (demo)",
      startOffset: -150, endOffset: 45,
      stage: "Fit-out (indoor work)",
      hours: "Mon–Fri 08:00–17:00",
      point: [53.4858, -2.2385]
    },
    {
      id: "cs-3", type: "construction",
      title: "Office refurbishment and new facade",
      why: "Modernising an older office building",
      plain: "Stripping and re-cladding a 1970s office block. Scaffolding covers the building and the pavement has a covered walkway.",
      who: "Private owner (demo)",
      startOffset: -60, endOffset: 240,
      stage: "Strip-out and scaffolding",
      hours: "Mon–Fri 07:30–18:00",
      estimated: true,
      point: [53.4815, -2.2440]
    },

    // ---------- PLANNING APPLICATIONS (future potential developments) ----------
    {
      id: "pa-1", type: "planning", status: "pending",
      title: "Proposed: 14 flats replacing a car park",
      why: "New homes",
      plain: "Someone has applied to build a 5-storey block of 14 flats on the existing surface car park. Nothing has been decided yet. Anyone can comment.",
      ref: "DEMO/12345/FUL",
      receivedOffset: -10, commentsCloseOffset: 11, decisionOffset: 46,
      point: [53.4835, -2.2340]
    },
    {
      id: "pa-2", type: "planning", status: "approved",
      title: "Approved: hotel extension (+40 rooms)",
      why: "More hotel rooms",
      plain: "Permission granted for a rear extension adding 40 rooms. Work must start within 3 years of approval or the permission expires. No start date announced yet.",
      ref: "DEMO/11002/FUL",
      decidedOffset: -95, expiresOffset: 1000,
      point: [53.4776, -2.2410]
    },
    {
      id: "pa-3", type: "planning", status: "pending",
      title: "Proposed: change of use from shop to café",
      why: "Change of use",
      plain: "Application to turn a ground-floor shop into a café with outdoor seating. Minor building work only.",
      ref: "DEMO/12401/COU",
      receivedOffset: -3, commentsCloseOffset: 18, decisionOffset: 53,
      point: [53.4808, -2.2378]
    },
    {
      id: "pa-4", type: "planning", status: "refused",
      title: "Refused: 9-storey office block",
      why: "Offices",
      plain: "Permission was refused because of the building's height next to a conservation area. The applicant could appeal or submit a new design.",
      ref: "DEMO/10877/FUL",
      decidedOffset: -30,
      point: [53.4740, -2.2455]
    }
  ]
};
