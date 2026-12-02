import type {
  Destination,
  DestinationCategory,
  GeographicRegion,
  TravelCategory,
  VisitMonth,
  BudgetTierId,
  DurationBucketId,
} from "../types/destination";

export const TRAVEL_CATEGORIES: TravelCategory[] = [
  "All",
  "Mountains",
  "Beaches",
  "Spiritual",
  "Adventure",
  "Heritage",
  "Wildlife",
  "Snowfall",
  "Hidden Gems",
  "Relaxation",
  "Food & Culture",
];

export const GEOGRAPHIC_REGIONS: GeographicRegion[] = [
  "North India",
  "West India",
  "South India",
  "East & Northeast India",
  "Central India",
];

export const VISIT_MONTHS: VisitMonth[] = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export const BUDGET_OPTIONS: {
  id: BudgetTierId;
  label: string;
  rangeHint: string;
}[] = [
  { id: "budget", label: "Budget", rangeHint: "Hostels & local transit" },
  { id: "moderate", label: "Moderate", rangeHint: "Mid-range stays & dining" },
  { id: "luxury", label: "Luxury", rangeHint: "Boutique & resort stays" },
];

export const DURATION_OPTIONS: {
  id: DurationBucketId;
  label: string;
  minDays: number;
  maxDays: number;
}[] = [
  { id: "short", label: "1–3 days", minDays: 1, maxDays: 3 },
  { id: "medium", label: "4–6 days", minDays: 4, maxDays: 6 },
  { id: "extended", label: "7+ days", minDays: 7, maxDays: 30 },
];

export const CURATED_DESTINATIONS: Destination[] = [
  {
    id: "manali",
    name: "Manali",
    cities: ["Manali", "Old Manali", "Solang"],
    stateOrRegion: "Himachal Pradesh",
    region: "North India",
    country: "India",
    coverImage:
      "https://images.unsplash.com/photo-1626621341517-bbf3d9990a23?w=900&auto=format&fit=crop&q=80",
    shortDescription:
      "High-altitude Himalayan valley town known for pine forests, alpine passes, and mountain adventure sports.",
    categories: ["Mountains", "Adventure", "Snowfall"] as DestinationCategory[],
    recommendedMonths: ["Mar", "Apr", "May", "Jun", "Dec", "Jan", "Feb"],
    recommendedDuration: { minDays: 4, maxDays: 6, label: "4–6 days" },
    estimatedDailyExpenses: {
      currency: "INR",
      minPerPersonPerDay: 2200,
      maxPerPersonPerDay: 4500,
      tier: "moderate",
      note: "Local guesthouses, meals, and valley transport; excludes intercity travel.",
    },
    coordinates: { latitude: 32.2432, longitude: 77.1892 },
    majorAttractions: [
      "Solang Valley",
      "Hadimba Devi Temple",
      "Old Manali",
      "Atal Tunnel & Sissu",
    ],
    travelTips: [
      "Check highway status before crossing Rohtang or Atal Tunnel during winter months.",
      "Pack layered warm clothing even in spring, as evenings drop sharply.",
    ],
  },
  {
    id: "shimla",
    name: "Shimla",
    cities: ["Shimla", "Kufri", "Mashobra"],
    stateOrRegion: "Himachal Pradesh",
    region: "North India",
    country: "India",
    coverImage:
      "https://images.unsplash.com/photo-1597074866923-dc0589150358?w=900&auto=format&fit=crop&q=80",
    shortDescription:
      "Ridge-top former hill capital blending colonial-era architecture, cedar ridges, and panoramic Himalayan views.",
    categories: ["Mountains", "Heritage", "Snowfall"],
    recommendedMonths: ["Mar", "Apr", "May", "Jun", "Dec", "Jan"],
    recommendedDuration: { minDays: 3, maxDays: 4, label: "3–4 days" },
    estimatedDailyExpenses: {
      currency: "INR",
      minPerPersonPerDay: 2000,
      maxPerPersonPerDay: 4200,
      tier: "moderate",
      note: "Mid-range hill stays, local meals, and sightseeing; excludes Kalka–Shimla rail or road transit.",
    },
    coordinates: { latitude: 31.1048, longitude: 77.1734 },
    majorAttractions: [
      "The Ridge & Christ Church",
      "Mall Road",
      "Jakhoo Hill & Temple",
      "Kufri & Mashobra Trails",
    ],
    travelTips: [
      "Mall Road is pedestrian-only; choose stays close to lift access if carrying heavy luggage.",
      "Book Kalka–Shimla heritage toy train seats well ahead of holiday weekends.",
    ],
  },
  {
    id: "mussoorie",
    name: "Mussoorie",
    cities: ["Mussoorie", "Landour"],
    stateOrRegion: "Uttarakhand",
    region: "North India",
    country: "India",
    coverImage:
      "https://images.unsplash.com/photo-1589308078059-be1415eab4c3?w=900&auto=format&fit=crop&q=80",
    shortDescription:
      "Misty Garhwal hill station overlooking the Doon Valley with quiet cantonment walks in nearby Landour.",
    categories: ["Mountains", "Relaxation", "Food & Culture"],
    recommendedMonths: ["Mar", "Apr", "May", "Jun", "Sep", "Oct", "Nov"],
    recommendedDuration: { minDays: 2, maxDays: 4, label: "2–4 days" },
    estimatedDailyExpenses: {
      currency: "INR",
      minPerPersonPerDay: 2000,
      maxPerPersonPerDay: 4000,
      tier: "moderate",
      note: "Local stays, cafes, and short taxi hops; excludes travel from Dehradun.",
    },
    coordinates: { latitude: 30.4598, longitude: 78.0644 },
    majorAttractions: [
      "Landour & Char Dukan",
      "Camel's Back Road",
      "Lal Tibba Scenic Point",
      "Company Garden",
    ],
    travelTips: [
      "Start uphill drives from Dehradun early in the morning to avoid weekend bottlenecks.",
      "Explore Landour on foot—streets are narrow and parking is limited.",
    ],
  },
  {
    id: "rishikesh",
    name: "Rishikesh",
    cities: ["Rishikesh", "Tapovan", "Shivpuri"],
    stateOrRegion: "Uttarakhand",
    region: "North India",
    country: "India",
    coverImage:
      "https://images.unsplash.com/photo-1591018653367-9c01498b3320?w=900&auto=format&fit=crop&q=80",
    shortDescription:
      "Foothill town along the Ganga renowned for yoga ashrams, riverside ghats, and white-water rafting.",
    categories: ["Spiritual", "Adventure", "Relaxation"],
    recommendedMonths: ["Feb", "Mar", "Apr", "Oct", "Nov", "Dec"],
    recommendedDuration: { minDays: 2, maxDays: 4, label: "2–4 days" },
    estimatedDailyExpenses: {
      currency: "INR",
      minPerPersonPerDay: 1400,
      maxPerPersonPerDay: 3000,
      tier: "budget",
      note: "Ashram or Tapovan stays, vegetarian meals, and local activities; excludes intercity travel.",
    },
    coordinates: { latitude: 30.0869, longitude: 78.2676 },
    majorAttractions: [
      "Triveni Ghat Ganga Aarti",
      "Ram Jhula & Laxman Jhula Area",
      "Beatles Ashram (Chaurasi Kutia)",
      "Shivpuri River Rafting Stretch",
    ],
    travelTips: [
      "River rafting is typically closed during monsoon months (July–September).",
      "Dress modestly near temples and ashrams; alcohol and meat are restricted in central zones.",
    ],
  },
  {
    id: "haridwar",
    name: "Haridwar",
    cities: ["Haridwar", "Kankhal"],
    stateOrRegion: "Uttarakhand",
    region: "North India",
    country: "India",
    coverImage:
      "https://images.unsplash.com/photo-1627894483216-2138af692e32?w=900&auto=format&fit=crop&q=80",
    shortDescription:
      "Ancient pilgrimage city where the Ganga enters the plains, centered on evening ghat rituals and bazaars.",
    categories: ["Spiritual", "Heritage", "Food & Culture"],
    recommendedMonths: ["Feb", "Mar", "Oct", "Nov", "Dec"],
    recommendedDuration: { minDays: 1, maxDays: 3, label: "1–3 days" },
    estimatedDailyExpenses: {
      currency: "INR",
      minPerPersonPerDay: 1200,
      maxPerPersonPerDay: 2600,
      tier: "budget",
      note: "Guesthouses, traditional pure-veg dining, and local rickshaws; excludes train or highway travel.",
    },
    coordinates: { latitude: 29.9457, longitude: 78.1642 },
    majorAttractions: [
      "Har Ki Pauri Evening Aarti",
      "Mansa Devi Temple Ropeway",
      "Chandi Devi Temple",
      "Bara Bazaar",
    ],
    travelTips: [
      "Arrive at Har Ki Pauri 45 minutes before sunset for a clear view of the evening Ganga Aarti.",
      "Keep footwear in designated stalls and carry minimal valuables in crowded ghat lanes.",
    ],
  },
  {
    id: "jaipur",
    name: "Jaipur",
    cities: ["Jaipur", "Amer"],
    stateOrRegion: "Rajasthan",
    region: "North India",
    country: "India",
    coverImage:
      "https://images.unsplash.com/photo-1477587458883-47145ed94245?w=900&auto=format&fit=crop&q=80",
    shortDescription:
      "Rajasthan's Pink City featuring hilltop forts, royal observatories, and vibrant craft markets.",
    categories: ["Heritage", "Food & Culture"],
    recommendedMonths: ["Oct", "Nov", "Dec", "Jan", "Feb", "Mar"],
    recommendedDuration: { minDays: 3, maxDays: 4, label: "3–4 days" },
    estimatedDailyExpenses: {
      currency: "INR",
      minPerPersonPerDay: 2200,
      maxPerPersonPerDay: 5000,
      tier: "moderate",
      note: "Heritage or boutique hotels, monument entries, and local dining; excludes flights or trains.",
    },
    coordinates: { latitude: 26.9124, longitude: 75.7873 },
    majorAttractions: [
      "Amber Fort & Palace",
      "Hawa Mahal",
      "City Palace & Jantar Mantar",
      "Nahargarh Fort Sunset Point",
    ],
    travelTips: [
      "Visit Amber Fort right at opening time to explore courtyards before peak midday sun.",
      "Consider the composite monument ticket if visiting multiple state-managed heritage sites.",
    ],
  },
  {
    id: "udaipur",
    name: "Udaipur",
    cities: ["Udaipur"],
    stateOrRegion: "Rajasthan",
    region: "North India",
    country: "India",
    coverImage:
      "https://images.unsplash.com/photo-1585135497273-1a86b09fe70e?w=900&auto=format&fit=crop&q=80",
    shortDescription:
      "Lake-ringed city of marble palaces, Aravalli ridges, and atmospheric old-town rooftop dining.",
    categories: ["Heritage", "Relaxation", "Food & Culture"],
    recommendedMonths: ["Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"],
    recommendedDuration: { minDays: 3, maxDays: 4, label: "3–4 days" },
    estimatedDailyExpenses: {
      currency: "INR",
      minPerPersonPerDay: 3000,
      maxPerPersonPerDay: 7500,
      tier: "luxury",
      note: "Lake-view havelis or resort stays, boat rides, and dining; excludes flights or trains.",
    },
    coordinates: { latitude: 24.5854, longitude: 73.7125 },
    majorAttractions: [
      "City Palace Complex",
      "Lake Pichola & Jag Mandir",
      "Saheliyon-ki-Bari",
      "Sajjangarh (Monsoon Palace)",
    ],
    travelTips: [
      "Old City lanes around Lal Ghat are easiest to explore on foot or via auto-rickshaw.",
      "Post-monsoon months (September–November) offer full lakes and lush Aravalli hills.",
    ],
  },
  {
    id: "jaisalmer",
    name: "Jaisalmer",
    cities: ["Jaisalmer", "Sam", "Khuri"],
    stateOrRegion: "Rajasthan",
    region: "North India",
    country: "India",
    coverImage:
      "https://images.unsplash.com/photo-1589825744106-f1b61d145158?w=900&auto=format&fit=crop&q=80",
    shortDescription:
      "Golden sandstone desert citadel rising above the Thar Desert, paired with dune camps and carved havelis.",
    categories: ["Heritage", "Adventure", "Hidden Gems"],
    recommendedMonths: ["Nov", "Dec", "Jan", "Feb"],
    recommendedDuration: { minDays: 3, maxDays: 4, label: "3–4 days" },
    estimatedDailyExpenses: {
      currency: "INR",
      minPerPersonPerDay: 1800,
      maxPerPersonPerDay: 3800,
      tier: "moderate",
      note: "Fort havelis, desert camp overnight, and local food; excludes long-distance rail or flights.",
    },
    coordinates: { latitude: 26.9157, longitude: 70.9083 },
    majorAttractions: [
      "Jaisalmer Fort (Sonar Quila)",
      "Patwon Ki Haveli",
      "Gadisar Lake",
      "Sam & Khuri Sand Dunes",
    ],
    travelTips: [
      "Stay in eco-conscious homestays outside the living fort where possible to reduce water strain.",
      "Desert nights in December–January can be surprisingly cold; pack a warm outer jacket.",
    ],
  },
  {
    id: "goa",
    name: "Goa",
    cities: ["Panaji", "Anjuna", "Palolem", "Fontainhas"],
    stateOrRegion: "Goa",
    region: "West India",
    country: "India",
    coverImage:
      "https://images.unsplash.com/photo-1512343879784-a960bf40e7f2?w=900&auto=format&fit=crop&q=80",
    shortDescription:
      "Coastal state pairing palm-lined beaches and quiet southern coves with Indo-Portuguese quarters and cuisine.",
    categories: ["Beaches", "Relaxation", "Food & Culture"],
    recommendedMonths: ["Nov", "Dec", "Jan", "Feb", "Mar"],
    recommendedDuration: { minDays: 4, maxDays: 6, label: "4–6 days" },
    estimatedDailyExpenses: {
      currency: "INR",
      minPerPersonPerDay: 2500,
      maxPerPersonPerDay: 5800,
      tier: "moderate",
      note: "Boutique stays, local scooter rental, and coastal meals; excludes flights or trains.",
    },
    coordinates: { latitude: 15.2993, longitude: 74.124 },
    majorAttractions: [
      "Fontainhas Latin Quarter",
      "Basilica of Bom Jesus, Old Goa",
      "Palolem & Agonda Beaches",
      "Chapora & Aguada Forts",
    ],
    travelTips: [
      "Split North and South Goa bases if planning to explore both lively beaches and quiet coves.",
      "Carry a valid driving license and always wear helmets when renting two-wheelers.",
    ],
  },
  {
    id: "munnar",
    name: "Munnar",
    cities: ["Munnar", "Devikulam", "Mattupetty"],
    stateOrRegion: "Kerala",
    region: "South India",
    country: "India",
    coverImage:
      "https://images.unsplash.com/photo-1602216056096-3b40cc0c9944?w=900&auto=format&fit=crop&q=80",
    shortDescription:
      "Western Ghats hill station blanketed in rolling tea estates, shola forests, and mist-draped viewpoints.",
    categories: ["Mountains", "Wildlife", "Relaxation"],
    recommendedMonths: ["Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"],
    recommendedDuration: { minDays: 3, maxDays: 4, label: "3–4 days" },
    estimatedDailyExpenses: {
      currency: "INR",
      minPerPersonPerDay: 2200,
      maxPerPersonPerDay: 4500,
      tier: "moderate",
      note: "Hilltop cottages, local Kerala meals, and park entry; excludes Kochi airport transfers.",
    },
    coordinates: { latitude: 10.0889, longitude: 77.0595 },
    majorAttractions: [
      "Eravikulam National Park",
      "Tea Museum & Kolukkumalai Estates",
      "Mattupetty Dam & Echo Point",
      "Top Station Viewpoint",
    ],
    travelTips: [
      "Eravikulam National Park typically closes for Nilgiri Tahr calving in February–March; verify season dates.",
      "Book early-morning estate jeep slots for clear sunrise views at Kolukkumalai.",
    ],
  },
  {
    id: "alleppey",
    name: "Alleppey",
    cities: ["Alappuzha", "Kumarakom", "Mararikulam"],
    stateOrRegion: "Kerala",
    region: "South India",
    country: "India",
    coverImage:
      "https://images.unsplash.com/photo-1593693397690-362cb9666fc2?w=900&auto=format&fit=crop&q=80",
    shortDescription:
      "Tranquil network of palm-fringed backwater canals, village paddy islands, and Arabian Sea beaches.",
    categories: ["Relaxation", "Beaches", "Food & Culture"],
    recommendedMonths: ["Nov", "Dec", "Jan", "Feb", "Mar"],
    recommendedDuration: { minDays: 2, maxDays: 3, label: "2–3 days" },
    estimatedDailyExpenses: {
      currency: "INR",
      minPerPersonPerDay: 2800,
      maxPerPersonPerDay: 7000,
      tier: "luxury",
      note: "Backwater stays or private shikara/houseboat charters with meals; excludes transit from Kochi.",
    },
    coordinates: { latitude: 9.4981, longitude: 76.3388 },
    majorAttractions: [
      "Vembanad & Backwater Canals",
      "Marari Beach",
      "Kuttanad Paddy Fields",
      "Alleppey Lighthouse",
    ],
    travelTips: [
      "Opt for smaller canoe or shikara rides to reach narrow village canals large houseboats cannot enter.",
      "Pack mosquito repellent for calm dusk hours along the water.",
    ],
  },
  {
    id: "ooty",
    name: "Ooty",
    cities: ["Ooty", "Coonoor"],
    stateOrRegion: "Tamil Nadu",
    region: "South India",
    country: "India",
    coverImage:
      "https://images.unsplash.com/photo-1596005554384-d293674c91d7?w=900&auto=format&fit=crop&q=80",
    shortDescription:
      "Nilgiri Biosphere hill town known for botanical gardens, heritage mountain railway, and eucalyptus slopes.",
    categories: ["Mountains", "Relaxation", "Heritage"],
    recommendedMonths: ["Mar", "Apr", "May", "Oct", "Nov", "Dec"],
    recommendedDuration: { minDays: 3, maxDays: 4, label: "3–4 days" },
    estimatedDailyExpenses: {
      currency: "INR",
      minPerPersonPerDay: 1900,
      maxPerPersonPerDay: 3800,
      tier: "moderate",
      note: "Hill lodges, local meals, and Coonoor sightseeing; excludes intercity travel.",
    },
    coordinates: { latitude: 11.4102, longitude: 76.695 },
    majorAttractions: [
      "Nilgiri Mountain Railway",
      "Government Botanical Garden",
      "Doddabetta Peak",
      "Sim's Park & Dolphin's Nose, Coonoor",
    ],
    travelTips: [
      "Reserve Nilgiri Mountain Railway tickets online early for the scenic Mettupalayam–Coonoor stretch.",
      "Include Coonoor for quieter tea-garden trails and heritage bakeries.",
    ],
  },
  {
    id: "coorg",
    name: "Coorg",
    cities: ["Madikeri", "Kushalnagar", "Virajpet"],
    stateOrRegion: "Karnataka",
    region: "South India",
    country: "India",
    coverImage:
      "https://images.unsplash.com/photo-1616422285623-13ff0162193c?w=900&auto=format&fit=crop&q=80",
    shortDescription:
      "Misty coffee-plantation highlands of Kodagu offering forest hikes, waterfalls, and rich local cuisine.",
    categories: ["Mountains", "Wildlife", "Food & Culture"],
    recommendedMonths: ["Oct", "Nov", "Dec", "Jan", "Feb", "Mar"],
    recommendedDuration: { minDays: 3, maxDays: 4, label: "3–4 days" },
    estimatedDailyExpenses: {
      currency: "INR",
      minPerPersonPerDay: 2200,
      maxPerPersonPerDay: 4500,
      tier: "moderate",
      note: "Coffee-estate homestays, local dining, and cab sightseeing; excludes travel from Bengaluru/Mysuru.",
    },
    coordinates: { latitude: 12.3375, longitude: 75.8069 },
    majorAttractions: [
      "Abbey Falls & Raja's Seat",
      "Dubare Elephant Camp",
      "Namdroling Monastery (Bylakuppe)",
      "Mandalpatti Jeep Trail",
    ],
    travelTips: [
      "Estate homestays offer the best insight into local coffee cultivation and Kodava cooking.",
      "Carry leech socks and rain protection if trekking during post-monsoon greenery.",
    ],
  },
  {
    id: "kashmir",
    name: "Kashmir",
    cities: ["Srinagar", "Gulmarg", "Pahalgam", "Sonamarg"],
    stateOrRegion: "Jammu & Kashmir",
    region: "North India",
    country: "India",
    coverImage:
      "https://images.unsplash.com/photo-1595815771614-ade9d652a65d?w=900&auto=format&fit=crop&q=80",
    shortDescription:
      "Alpine meadows, Mughal-era gardens, and serene Dal Lake houseboats framed by the Pir Panjal range.",
    categories: ["Mountains", "Snowfall", "Relaxation"],
    recommendedMonths: ["Apr", "May", "Jun", "Sep", "Oct", "Dec", "Jan", "Feb"],
    recommendedDuration: { minDays: 5, maxDays: 7, label: "5–7 days" },
    estimatedDailyExpenses: {
      currency: "INR",
      minPerPersonPerDay: 3000,
      maxPerPersonPerDay: 6500,
      tier: "luxury",
      note: "Houseboats/hotels, local union cabs, and Kashmiri cuisine; excludes flights into Srinagar.",
    },
    coordinates: { latitude: 34.0837, longitude: 74.7973 },
    majorAttractions: [
      "Dal Lake & Mughal Gardens",
      "Gulmarg Gondola & Meadows",
      "Betaab & Aru Valleys, Pahalgam",
      "Thajiwas Glacier Trail, Sonamarg",
    ],
    travelTips: [
      "Note that prepaid SIM cards from outside J&K do not work in the region; carry a postpaid SIM.",
      "Pre-book Gulmarg Gondola phase tickets online during peak spring and winter seasons.",
    ],
  },
  {
    id: "leh",
    name: "Leh",
    cities: ["Leh", "Nubra Valley", "Pangong"],
    stateOrRegion: "Ladakh",
    region: "North India",
    country: "India",
    coverImage:
      "https://images.unsplash.com/photo-1581793745862-99fde7fa73d2?w=900&auto=format&fit=crop&q=80",
    shortDescription:
      "High-altitude trans-Himalayan plateau of stark passes, turquoise lakes, and cliffside Buddhist monasteries.",
    categories: ["Mountains", "Adventure", "Hidden Gems"],
    recommendedMonths: ["May", "Jun", "Jul", "Aug", "Sep"],
    recommendedDuration: { minDays: 6, maxDays: 9, label: "6–9 days" },
    // Intentionally omitted estimatedDailyExpenses: permit, union cab, and seasonal fuel costs vary significantly by route.
    coordinates: { latitude: 34.1526, longitude: 77.5771 },
    majorAttractions: [
      "Pangong Tso & Nubra Valley",
      "Thiksey & Hemis Monasteries",
      "Khardung La Pass",
      "Shanti Stupa & Leh Palace",
    ],
    travelTips: [
      "Rest for at least 24–48 hours in Leh town upon flying in to acclimatize to 3,500 m altitude.",
      "Apply for required Inner Line / environmental permits before departing for Nubra or Pangong.",
    ],
  },
  {
    id: "shillong",
    name: "Shillong",
    cities: ["Shillong", "Sohra (Cherrapunji)", "Dawki"],
    stateOrRegion: "Meghalaya",
    region: "East & Northeast India",
    country: "India",
    coverImage:
      "https://images.unsplash.com/photo-1623689046286-01d812cc8bad?w=900&auto=format&fit=crop&q=80",
    shortDescription:
      "Pine-clad Khasi Hills capital gateway to living root bridges, limestone caves, and emerald river gorges.",
    categories: ["Mountains", "Hidden Gems", "Adventure"],
    recommendedMonths: ["Oct", "Nov", "Dec", "Mar", "Apr", "May"],
    recommendedDuration: { minDays: 4, maxDays: 6, label: "4–6 days" },
    estimatedDailyExpenses: {
      currency: "INR",
      minPerPersonPerDay: 2000,
      maxPerPersonPerDay: 4000,
      tier: "moderate",
      note: "Homestays/guesthouses, local Khasi food, and shared/private day cabs; excludes Guwahati transit.",
    },
    coordinates: { latitude: 25.5788, longitude: 91.8933 },
    majorAttractions: [
      "Double Decker Living Root Bridge, Nongriat",
      "Umiam Lake & Shillong Peak",
      "Nohkalikai Falls, Sohra",
      "Umngot River, Dawki",
    ],
    travelTips: [
      "The hike to Nongriat's living root bridge involves ~3,500 stone steps each way; start early.",
      "Carry cash for village entry fees, parking, and small roadside cafes in rural Khasi Hills.",
    ],
  },
  {
    id: "darjeeling",
    name: "Darjeeling",
    cities: ["Darjeeling", "Kurseong", "Mirik"],
    stateOrRegion: "West Bengal",
    region: "East & Northeast India",
    country: "India",
    coverImage:
      "https://images.unsplash.com/photo-1544735716-392fe2489ffa?w=900&auto=format&fit=crop&q=80",
    shortDescription:
      "Steep tea-garden ridge facing Kanchenjunga, famed for its UNESCO heritage railway and misty bakeries.",
    categories: ["Mountains", "Heritage", "Food & Culture"],
    recommendedMonths: ["Mar", "Apr", "May", "Oct", "Nov", "Dec"],
    recommendedDuration: { minDays: 3, maxDays: 5, label: "3–5 days" },
    estimatedDailyExpenses: {
      currency: "INR",
      minPerPersonPerDay: 1800,
      maxPerPersonPerDay: 3600,
      tier: "moderate",
      note: "Heritage lodges, local Tibetan/Nepali dining, and shared jeeps; excludes NJP/Bagdogra transfers.",
    },
    coordinates: { latitude: 27.041, longitude: 88.2663 },
    majorAttractions: [
      "Tiger Hill Sunrise Viewpoint",
      "Darjeeling Himalayan Railway",
      "Happy Valley Tea Estate",
      "Padmaja Naidu Zoological Park",
    ],
    travelTips: [
      "Morning skies around October–November give the clearest views of Kanchenjunga.",
      "Wear sturdy walking shoes—streets and stairs between Chowrasta and Mall Road are steep.",
    ],
  },
  {
    id: "pachmarhi",
    name: "Pachmarhi",
    cities: ["Pachmarhi"],
    stateOrRegion: "Madhya Pradesh",
    region: "Central India",
    country: "India",
    coverImage:
      "https://images.unsplash.com/photo-1511497584788-876760111969?w=900&auto=format&fit=crop&q=80",
    shortDescription:
      "Satpura Biosphere's quiet forest plateau of sandstone canyons, ancient rock shelters, and shaded waterfalls.",
    categories: ["Hidden Gems", "Wildlife", "Mountains"],
    recommendedMonths: ["Oct", "Nov", "Dec", "Jan", "Feb", "Mar"],
    recommendedDuration: { minDays: 2, maxDays: 3, label: "2–3 days" },
    estimatedDailyExpenses: {
      currency: "INR",
      minPerPersonPerDay: 1500,
      maxPerPersonPerDay: 3200,
      tier: "budget",
      note: "MP Tourism cottages/stays, local meals, and Gypsy forest permits; excludes train transit via Pipariya.",
    },
    coordinates: { latitude: 22.4674, longitude: 78.4346 },
    majorAttractions: [
      "Bee Falls & Duchess Falls",
      "Dhoopgarh Sunset Point",
      "Jata Shankar & Pandava Caves",
      "Satpura Tiger Reserve Buffer Zones",
    ],
    travelTips: [
      "Certain forest waterfalls and Dhoopgarh require hiring registered local Gypsy vehicles with guides.",
      "Pipariya is the nearest railhead (~50 km); arrange onward taxis before late evening.",
    ],
  },
  {
    id: "varanasi",
    name: "Varanasi",
    cities: ["Varanasi", "Sarnath"],
    stateOrRegion: "Uttar Pradesh",
    region: "North India",
    country: "India",
    coverImage:
      "https://images.unsplash.com/photo-1561361513-2d000a50f0dc?w=900&auto=format&fit=crop&q=80",
    shortDescription:
      "One of the world's oldest living cities, defined by dawn river boats, sacred ghats, and silk-weaving alleys.",
    categories: ["Spiritual", "Heritage", "Food & Culture"],
    recommendedMonths: ["Oct", "Nov", "Dec", "Jan", "Feb", "Mar"],
    recommendedDuration: { minDays: 2, maxDays: 4, label: "2–4 days" },
    estimatedDailyExpenses: {
      currency: "INR",
      minPerPersonPerDay: 1500,
      maxPerPersonPerDay: 3500,
      tier: "budget",
      note: "Ghat-side guesthouses, street food, and morning boat rides; excludes flights or trains.",
    },
    coordinates: { latitude: 25.3176, longitude: 82.9739 },
    majorAttractions: [
      "Dashashwamedh & Assi Ghats",
      "Sunrise Boat Ride on the Ganga",
      "Kashi Vishwanath Corridor",
      "Sarnath Buddhist Complex",
    ],
    travelTips: [
      "Take a sunrise boat from Assi Ghat for calm river reflections and fewer crowds.",
      "Old City galis are narrow and vehicle-free; wear comfortable slip-on shoes.",
    ],
  },
  {
    id: "hampi",
    name: "Hampi",
    cities: ["Hampi", "Hospet", "Anegundi"],
    stateOrRegion: "Karnataka",
    region: "South India",
    country: "India",
    coverImage:
      "https://images.unsplash.com/photo-1600100397608-f010f423b971?w=900&auto=format&fit=crop&q=80",
    shortDescription:
      "UNESCO World Heritage boulder landscape scattered with 14th-century Vijayanagara temples and river ruins.",
    categories: ["Heritage", "Hidden Gems", "Adventure"],
    recommendedMonths: ["Oct", "Nov", "Dec", "Jan", "Feb"],
    recommendedDuration: { minDays: 2, maxDays: 4, label: "2–4 days" },
    estimatedDailyExpenses: {
      currency: "INR",
      minPerPersonPerDay: 1400,
      maxPerPersonPerDay: 3000,
      tier: "budget",
      note: "Homestays/guesthouses, bicycle or auto hire, and local meals; excludes intercity trains/buses.",
    },
    coordinates: { latitude: 15.335, longitude: 76.46 },
    majorAttractions: [
      "Vittala Temple & Stone Chariot",
      "Virupaksha Temple",
      "Matanga Hill Sunrise",
      "Royal Enclosure & Lotus Mahal",
    ],
    travelTips: [
      "Carry plenty of water and sun protection—open stone ruins hold heat from mid-morning onward.",
      "Rent a bicycle or hire a local auto for the day to cover the spread-out Sacred and Royal Centers.",
    ],
  },
];
