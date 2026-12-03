// DEMO DATA ONLY — invented examples placed on approximate Sheffield streets.
// None of these works, closures or applications are real.
// The base map is a hand-drawn simplification (main roads, rivers, parks), not survey data.
// Dates are day offsets from today so the demo always looks current. Coordinates are [lat, lng].

window.SITELINE_DEMO = {
  city: "Sheffield",
  center: [53.3810, -1.4730],
  zoom: 15,
  schematic: true,
  detailUrl: "data/sheffield-detail.json",

  basemap: {
    roads: [
      { name: "Inner Ring Road", major: true, line: [[53.3843,-1.4580],[53.3815,-1.4605],[53.3790,-1.4625],[53.3760,-1.4640],[53.3738,-1.4680],[53.3735,-1.4720],[53.3745,-1.4775],[53.3760,-1.4815],[53.3790,-1.4825],[53.3820,-1.4820],[53.3845,-1.4805],[53.3865,-1.4785],[53.3890,-1.4745],[53.3885,-1.4700],[53.3880,-1.4660],[53.3872,-1.4615],[53.3843,-1.4580]] },
      { name: "Ecclesall Road", major: true, line: [[53.3745,-1.4775],[53.3720,-1.4815],[53.3695,-1.4865],[53.3672,-1.4930],[53.3650,-1.4995]] },
      { name: "London Road", major: true, line: [[53.3735,-1.4720],[53.3705,-1.4745],[53.3670,-1.4770],[53.3630,-1.4785],[53.3590,-1.4800]] },
      { name: "Abbeydale Road", line: [[53.3670,-1.4770],[53.3640,-1.4815],[53.3605,-1.4850],[53.3570,-1.4880]] },
      { name: "Glossop Road", line: [[53.3800,-1.4760],[53.3810,-1.4800],[53.3814,-1.4840],[53.3812,-1.4880],[53.3808,-1.4920],[53.3800,-1.4980]] },
      { name: "West Street", line: [[53.3812,-1.4720],[53.3810,-1.4760],[53.3800,-1.4760]] },
      { name: "Penistone Road", major: true, line: [[53.3890,-1.4745],[53.3925,-1.4775],[53.3960,-1.4805],[53.3995,-1.4825],[53.4035,-1.4850]] },
      { name: "Savile Street", line: [[53.3872,-1.4615],[53.3885,-1.4560],[53.3895,-1.4490],[53.3910,-1.4420]] },
      { name: "Sheaf Street", line: [[53.3815,-1.4605],[53.3790,-1.4625]] },
      { name: "Granville Road", line: [[53.3760,-1.4640],[53.3740,-1.4590],[53.3725,-1.4520]] },
      { name: "Fargate", pedestrian: true, line: [[53.3826,-1.4703],[53.3812,-1.4700],[53.3800,-1.4697]] },
      { name: "Division Street", line: [[53.3800,-1.4760],[53.3795,-1.4730],[53.3793,-1.4705]] },
      { name: "Shalesmoor", line: [[53.3890,-1.4745],[53.3905,-1.4700],[53.3915,-1.4650]] },
      { name: "Hanover Way", line: [[53.3745,-1.4775],[53.3760,-1.4815]] },
      { name: "Clarkehouse Road", line: [[53.3790,-1.4870],[53.3770,-1.4930],[53.3750,-1.4990]] }
    ],
    rivers: [
      { name: "River Don", line: [[53.3975,-1.4890],[53.3945,-1.4820],[53.3915,-1.4770],[53.3895,-1.4720],[53.3888,-1.4670],[53.3895,-1.4600],[53.3905,-1.4530],[53.3925,-1.4450],[53.3945,-1.4380]] },
      { name: "River Sheaf", line: [[53.3600,-1.4810],[53.3640,-1.4770],[53.3690,-1.4720],[53.3730,-1.4660],[53.3770,-1.4625],[53.3810,-1.4600],[53.3860,-1.4600],[53.3888,-1.4615]] }
    ],
    parks: [
      { name: "Weston Park", ring: [[53.3832,-1.4905],[53.3832,-1.4865],[53.3812,-1.4860],[53.3810,-1.4900]] },
      { name: "Botanical Gardens", ring: [[53.3725,-1.5010],[53.3727,-1.4965],[53.3700,-1.4960],[53.3698,-1.5005]] },
      { name: "Sheaf Valley Park", ring: [[53.3775,-1.4610],[53.3770,-1.4575],[53.3745,-1.4580],[53.3750,-1.4615]] },
      { name: "Peace Gardens", ring: [[53.3803,-1.4712],[53.3803,-1.4698],[53.3796,-1.4698],[53.3796,-1.4712]] }
    ],
    labels: [
      { text: "City Centre", at: [53.3768,-1.4705], big: true },
      { text: "Kelham Island", at: [53.3918,-1.4672] },
      { text: "Neepsend", at: [53.3955,-1.4770] },
      { text: "Broomhall", at: [53.3752,-1.4905] },
      { text: "Sharrow", at: [53.3650,-1.4840] },
      { text: "Park Hill", at: [53.3808,-1.4570] },
      { text: "Devonshire Quarter", at: [53.3785,-1.4785] },
      { text: "Station", at: [53.3779,-1.4645], small: true }
    ]
  },

  // "More info" links shown in each item's details. These are real official pages.
  // Live version: also link each item to its exact record (planning reference, permit number).
  links: {
    planning: [
      { label: "Sheffield planning applications", url: "https://www.sheffield.gov.uk/home/planning-development/search-view-comment",
        note: "Search by reference or address to see plans, documents and comments" },
      { label: "Planning history of a property", url: "https://www.sheffield.gov.uk/planning-development/planning-history",
        note: "What's been approved or refused at an address before" }
    ],
    roadworks: [
      { label: "Sheffield roadworks map", url: "https://www.sheffield.gov.uk/roadworks",
        note: "The council's official map of current and planned works" },
      { label: "one.network", url: "https://uk.one.network/",
        note: "National map of roadworks and traffic disruption" }
    ],
    construction: [
      { label: "Planning history of this site", url: "https://www.sheffield.gov.uk/planning-development/planning-history",
        note: "The approved plans and conditions, e.g. working hours" },
      { label: "Considerate Constructors Scheme", url: "https://www.ccscheme.org.uk/",
        note: "Raise a concern about how a registered site is behaving" }
    ]
  },

  // Sheffield landmarks for search. Postcodes and towns come from data/uk-places.json.
  places: [
    { name: "Sheffield station", kind: "Place", at: [53.3781, -1.4622] },
    { name: "Peace Gardens", kind: "Place", at: [53.3800, -1.4705] },
    { name: "Town Hall", kind: "Place", at: [53.3805, -1.4700] },
    { name: "Botanical Gardens", kind: "Place", at: [53.3712, -1.4985] },
    { name: "Weston Park", kind: "Place", at: [53.3822, -1.4882] },
    { name: "University of Sheffield", kind: "Place", at: [53.3810, -1.4880] },
    { name: "Sheffield Hallam University", kind: "Place", at: [53.3790, -1.4650] }
  ],

  // Invented demo items were removed: the app now loads real data (see README).
  items: []
};
