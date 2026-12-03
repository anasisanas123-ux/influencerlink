/** Demo brands, creators and booking history. Every demo password is DEMO_PASSWORD. */

export const DEMO_PASSWORD = "demo1234";

export const GENUINE_COMMENTS = [
  "Where can I buy this in Karachi?", "Tried it after your last video, honestly worth it", "Bhai iski price kya hai?",
  "Can you review the cheaper version too?", "Your editing keeps getting better", "Ordered! Will tell you how it goes",
  "Is this halal certified?", "Mine arrived broken, how do I contact them?", "The colour looks different from the website",
  "Please do a part 2 with the full routine", "Lahore mein available hai?", "This saved me so much time, thank you",
  "Which camera do you shoot on?", "I prefer the old packaging honestly", "Made this for iftar, family loved it",
];
export const BOT_COMMENTS = ["Nice", "nice pic", "🔥🔥🔥", "😍😍😍", "Wow", "great post", "Nice", "Amazing", "follow back", "🔥🔥🔥", "Nice", "cool", "👍", "Superb", "Nice"];
/** Mostly generic but not copy-pasted: a "some warning signs" account. */
export const MIXED_COMMENTS = ["Nice video", "Wow", "Superb", "Very nice", "Love it", "Great content bro", "Amazing", "Where is this?", "Price?", "Good one", "Keep it up", "Beautiful", "Lovely", "Cool", "Following"];

type Platform = "instagram" | "tiktok" | "youtube" | "facebook";
export type DemoCreator = {
  name: string;
  display: string;
  city: string;
  niches: string[];
  ugc: number;
  dedicated: number;
  bio: string;
  accounts: { platform: Platform; handle: string; followers: number; viewRatio: number; er: number; pk: number }[];
  fake?: "bought_followers" | "bought_views" | "bot_comments" | "borderline";
  portfolio?: string[];
};

export const DEMO_CREATORS: DemoCreator[] = [
  { name: "Ayesha Khan", display: "Ayesha Glows", city: "Karachi", niches: ["Beauty", "Fashion"], ugc: 9000, dedicated: 18000, bio: "Skincare that works on Karachi humidity. Honest reviews only.", accounts: [{ platform: "instagram", handle: "ayeshaglows", followers: 84000, viewRatio: 0.45, er: 0.032, pk: 86 }, { platform: "tiktok", handle: "ayeshaglows", followers: 120000, viewRatio: 0.9, er: 0.075, pk: 81 }], portfolio: ["https://example.com/ayesha/glowco-serum", "https://example.com/ayesha/summer-spf"] },
  { name: "Hamza Ali", display: "Hamza Tech PK", city: "Lahore", niches: ["Tech", "Gaming"], ugc: 12000, dedicated: 35000, bio: "Phone and gadget reviews in Urdu. Budget picks every Friday.", accounts: [{ platform: "youtube", handle: "hamzatechpk", followers: 310000, viewRatio: 0.18, er: 0.045, pk: 78 }, { platform: "instagram", handle: "hamzatechpk", followers: 52000, viewRatio: 0.3, er: 0.022, pk: 80 }] },
  { name: "Sana Malik", display: "Sana's Kitchen", city: "Karachi", niches: ["Food", "Lifestyle"], ugc: 7000, dedicated: 14000, bio: "Desi recipes in under 15 minutes.", accounts: [{ platform: "instagram", handle: "sanaskitchen", followers: 46000, viewRatio: 0.5, er: 0.041, pk: 91 }, { platform: "facebook", handle: "sanaskitchenpk", followers: 150000, viewRatio: 0.12, er: 0.014, pk: 88 }] },
  { name: "Bilal Ahmed", display: "Bilal Lifts", city: "Islamabad", niches: ["Fitness", "Health"], ugc: 8000, dedicated: 16000, bio: "Natural training, desi diet plans.", accounts: [{ platform: "instagram", handle: "bilallifts", followers: 61000, viewRatio: 0.4, er: 0.029, pk: 74 }, { platform: "tiktok", handle: "bilallifts", followers: 95000, viewRatio: 1.1, er: 0.068, pk: 70 }] },
  { name: "Zainab Raza", display: "Zainab Wanders", city: "Lahore", niches: ["Travel", "Lifestyle"], ugc: 10000, dedicated: 22000, bio: "Northern areas, budget trips, hidden spots.", accounts: [{ platform: "instagram", handle: "zainabwanders", followers: 128000, viewRatio: 0.35, er: 0.019, pk: 72 }, { platform: "youtube", handle: "zainabwanders", followers: 89000, viewRatio: 0.2, er: 0.04, pk: 69 }] },
  { name: "Usman Tariq", display: "Usman Plays", city: "Rawalpindi", niches: ["Gaming", "Comedy"], ugc: 6000, dedicated: 12000, bio: "PUBG, Valorant and bad jokes.", accounts: [{ platform: "tiktok", handle: "usmanplays", followers: 210000, viewRatio: 0.8, er: 0.07, pk: 83 }, { platform: "youtube", handle: "usmanplays", followers: 64000, viewRatio: 0.25, er: 0.05, pk: 85 }] },
  { name: "Mahnoor Iqbal", display: "Mahnoor Styles", city: "Karachi", niches: ["Fashion", "Beauty"], ugc: 6500, dedicated: 11000, bio: "Eastern wear styling and lawn season hauls.", accounts: [{ platform: "instagram", handle: "mahnoorstyles", followers: 23000, viewRatio: 0.6, er: 0.055, pk: 93 }, { platform: "tiktok", handle: "mahnoorstyles", followers: 41000, viewRatio: 0.95, er: 0.08, pk: 90 }], portfolio: ["https://example.com/mahnoor/lawn-haul"] },
  { name: "Fahad Sheikh", display: "Fahad on Wheels", city: "Karachi", niches: ["Automotive", "Tech"], ugc: 11000, dedicated: 28000, bio: "Car reviews, ownership costs, modifications.", accounts: [{ platform: "youtube", handle: "fahadonwheels", followers: 175000, viewRatio: 0.22, er: 0.038, pk: 76 }] },
  { name: "Hira Nadeem", display: "Hira Teaches", city: "Lahore", niches: ["Education", "Parenting"], ugc: 5000, dedicated: 9000, bio: "Study tips for O/A levels and MDCAT.", accounts: [{ platform: "youtube", handle: "hirateaches", followers: 58000, viewRatio: 0.3, er: 0.05, pk: 89 }, { platform: "tiktok", handle: "hirateaches", followers: 77000, viewRatio: 0.7, er: 0.065, pk: 88 }] },
  { name: "Saad Qureshi", display: "Saad Eats Karachi", city: "Karachi", niches: ["Food", "Travel"], ugc: 8000, dedicated: 15000, bio: "Street food from Burns Road to Do Darya.", accounts: [{ platform: "instagram", handle: "saadeatskhi", followers: 98000, viewRatio: 0.42, er: 0.027, pk: 90 }, { platform: "tiktok", handle: "saadeatskhi", followers: 140000, viewRatio: 1.0, er: 0.07, pk: 87 }] },
  { name: "Noor Fatima", display: "Noor Home Diaries", city: "Islamabad", niches: ["Home & Decor", "Lifestyle"], ugc: 7500, dedicated: 13000, bio: "Small-space decor on a budget.", accounts: [{ platform: "instagram", handle: "noorhomediaries", followers: 34000, viewRatio: 0.5, er: 0.038, pk: 84 }] },
  { name: "Ali Raza", display: "Ali Money Talks", city: "Lahore", niches: ["Finance", "Education"], ugc: 9000, dedicated: 20000, bio: "Personal finance in Urdu: saving, investing, freelancing.", accounts: [{ platform: "youtube", handle: "alimoneytalks", followers: 120000, viewRatio: 0.2, er: 0.042, pk: 82 }, { platform: "instagram", handle: "alimoneytalks", followers: 41000, viewRatio: 0.3, er: 0.026, pk: 85 }] },
  { name: "Kiran Shah", display: "Kiran Fit Mom", city: "Karachi", niches: ["Fitness", "Parenting"], ugc: 6000, dedicated: 10000, bio: "Postpartum fitness and family meals.", accounts: [{ platform: "instagram", handle: "kiranfitmom", followers: 18000, viewRatio: 0.55, er: 0.06, pk: 92 }] },
  { name: "Daniyal Hassan", display: "Dani Laughs", city: "Lahore", niches: ["Comedy", "Lifestyle"], ugc: 9000, dedicated: 25000, bio: "Sketches about desi families.", accounts: [{ platform: "tiktok", handle: "danilaughs", followers: 480000, viewRatio: 0.7, er: 0.08, pk: 79 }, { platform: "facebook", handle: "danilaughs", followers: 260000, viewRatio: 0.15, er: 0.011, pk: 81 }] },
  { name: "Rabia Anwar", display: "Rabia Skin Notes", city: "Lahore", niches: ["Beauty", "Health"], ugc: 5500, dedicated: 9500, bio: "Dermatology student. Ingredients explained.", accounts: [{ platform: "instagram", handle: "rabiaskinnotes", followers: 12000, viewRatio: 0.7, er: 0.065, pk: 88 }, { platform: "tiktok", handle: "rabiaskinnotes", followers: 26000, viewRatio: 1.2, er: 0.09, pk: 85 }] },
  // --- added in the larger demo set ---
  { name: "Shahzaib Khan", display: "Shahzaib Treks", city: "Peshawar", niches: ["Travel", "Food"], ugc: 7000, dedicated: 14000, bio: "Swat, Chitral and Peshawari food trails.", accounts: [{ platform: "youtube", handle: "shahzaibtreks", followers: 92000, viewRatio: 0.24, er: 0.046, pk: 80 }, { platform: "instagram", handle: "shahzaibtreks", followers: 38000, viewRatio: 0.45, er: 0.035, pk: 83 }] },
  { name: "Maryam Siddiqui", display: "Maryam Wears", city: "Lahore", niches: ["Fashion", "Lifestyle"], ugc: 8000, dedicated: 16000, bio: "Modest fashion, Liberty market finds, wedding season looks.", accounts: [{ platform: "instagram", handle: "maryamwears", followers: 71000, viewRatio: 0.4, er: 0.031, pk: 89 }, { platform: "tiktok", handle: "maryamwears", followers: 58000, viewRatio: 0.9, er: 0.07, pk: 86 }] },
  { name: "Arslan Javed", display: "Arslan Codes", city: "Islamabad", niches: ["Tech", "Education"], ugc: 9000, dedicated: 18000, bio: "Freelancing, coding and laptops for students.", accounts: [{ platform: "youtube", handle: "arslancodes", followers: 145000, viewRatio: 0.19, er: 0.047, pk: 84 }] },
  { name: "Fatima Zahra", display: "Fatima Bakes", city: "Multan", niches: ["Food", "Parenting"], ugc: 5000, dedicated: 8500, bio: "Home baking with Multani twists. Kids' lunchbox ideas.", accounts: [{ platform: "instagram", handle: "fatimabakes", followers: 15000, viewRatio: 0.65, er: 0.058, pk: 94 }, { platform: "facebook", handle: "fatimabakespk", followers: 62000, viewRatio: 0.14, er: 0.017, pk: 95 }] },
  { name: "Omer Farooqi", display: "Omer Drives", city: "Lahore", niches: ["Automotive", "Travel"], ugc: 10000, dedicated: 24000, bio: "Road trips, bikes and car maintenance on a budget.", accounts: [{ platform: "youtube", handle: "omerdrives", followers: 128000, viewRatio: 0.21, er: 0.04, pk: 81 }, { platform: "tiktok", handle: "omerdrives", followers: 88000, viewRatio: 0.85, er: 0.064, pk: 80 }] },
  { name: "Iqra Hussain", display: "Iqra Wellness", city: "Hyderabad", niches: ["Health", "Fitness"], ugc: 5500, dedicated: 10000, bio: "Nutritionist. PCOS-friendly desi meals and walking challenges.", accounts: [{ platform: "instagram", handle: "iqrawellness", followers: 27000, viewRatio: 0.55, er: 0.05, pk: 90 }] },
  { name: "Talha Mirza", display: "Talha Games", city: "Faisalabad", niches: ["Gaming", "Tech"], ugc: 5000, dedicated: 9000, bio: "Mobile gaming and budget PC builds.", accounts: [{ platform: "tiktok", handle: "talhagames", followers: 133000, viewRatio: 0.75, er: 0.066, pk: 87 }, { platform: "youtube", handle: "talhagames", followers: 41000, viewRatio: 0.3, er: 0.055, pk: 88 }] },
  { name: "Amna Tariq", display: "Amna Decor", city: "Karachi", niches: ["Home & Decor", "Lifestyle"], ugc: 6500, dedicated: 12000, bio: "Rental-friendly makeovers and thrift flips.", accounts: [{ platform: "instagram", handle: "amnadecor", followers: 49000, viewRatio: 0.48, er: 0.036, pk: 88 }, { platform: "tiktok", handle: "amnadecor", followers: 64000, viewRatio: 1.0, er: 0.072, pk: 84 }] },
  { name: "Hassan Raza", display: "Hassan Invests", city: "Karachi", niches: ["Finance", "Tech"], ugc: 10000, dedicated: 22000, bio: "PSX basics, mutual funds and side incomes explained simply.", accounts: [{ platform: "youtube", handle: "hassaninvests", followers: 98000, viewRatio: 0.22, er: 0.043, pk: 91 }] },
  { name: "Sidra Baloch", display: "Sidra in Quetta", city: "Quetta", niches: ["Travel", "Food"], ugc: 6000, dedicated: 11000, bio: "Balochistan's food, coast and culture.", accounts: [{ platform: "instagram", handle: "sidrainquetta", followers: 21000, viewRatio: 0.6, er: 0.052, pk: 92 }, { platform: "tiktok", handle: "sidrainquetta", followers: 35000, viewRatio: 1.1, er: 0.081, pk: 90 }] },
  { name: "Ahmed Nawaz", display: "Ahmed Cricket Talk", city: "Sialkot", niches: ["Comedy", "Lifestyle"], ugc: 7000, dedicated: 15000, bio: "Cricket banter, match reactions and Sialkot sports gear.", accounts: [{ platform: "facebook", handle: "ahmedcrickettalk", followers: 310000, viewRatio: 0.12, er: 0.012, pk: 85 }, { platform: "tiktok", handle: "ahmedcrickettalk", followers: 170000, viewRatio: 0.7, er: 0.062, pk: 83 }] },
  // --- deliberately suspicious accounts (for the detector to catch) ---
  { name: "Faraz Mirza", display: "Faraz Luxe", city: "Karachi", niches: ["Fashion", "Lifestyle"], ugc: 15000, dedicated: 40000, bio: "Luxury lifestyle. DM for collabs.", fake: "bought_followers", accounts: [{ platform: "instagram", handle: "farazluxe", followers: 210000, viewRatio: 0.03, er: 0.003, pk: 22 }] },
  { name: "Mehwish Javed", display: "Mehwish Beauty World", city: "Karachi", niches: ["Beauty"], ugc: 8000, dedicated: 17000, bio: "Beauty, makeup, giveaways!", fake: "bot_comments", accounts: [{ platform: "instagram", handle: "mehwishbeautyworld", followers: 67000, viewRatio: 0.4, er: 0.03, pk: 61 }] },
  { name: "Taimoor Baig", display: "Taimoor Viral", city: "Lahore", niches: ["Tech", "Comedy"], ugc: 10000, dedicated: 30000, bio: "Viral videos every day.", fake: "bought_views", accounts: [{ platform: "tiktok", handle: "taimoorviral", followers: 150000, viewRatio: 2.5, er: 0.004, pk: 35 }] },
  { name: "Nida Akram", display: "Nida Glam", city: "Islamabad", niches: ["Beauty", "Fashion"], ugc: 7000, dedicated: 14000, bio: "Makeup looks and product hauls.", fake: "borderline", accounts: [{ platform: "instagram", handle: "nidaglam", followers: 88000, viewRatio: 0.2, er: 0.009, pk: 41 }] },
];

export const DEMO_BRANDS = [
  { name: "Sara Ahmed", company: "GlowCo Skincare", industry: "Beauty", city: "Karachi", email: "brand@glowco.pk", website: "https://example.com/glowco", about: "Karachi-made skincare for humid weather. Dermatologist-tested, cruelty-free, priced for students." },
  { name: "Omar Farooq", company: "Desi Masala Co.", industry: "Food", city: "Lahore", email: "brand@desimasala.pk", website: "https://example.com/desimasala", about: "Family spice recipes since 1987, now in ready-to-cook packs for busy homes." },
  { name: "Imran Siddiqui", company: "VoltPhone", industry: "Tech", city: "Karachi", email: "brand@voltphone.pk", website: "https://example.com/voltphone", about: "Affordable smartphones and accessories assembled in Pakistan." },
  { name: "Hina Rashid", company: "Lahore Threads", industry: "Fashion", city: "Lahore", email: "brand@lahorethreads.pk", website: "https://example.com/lahorethreads", about: "Ready-to-wear lawn and khaddar, designed in Lahore and shipped nationwide." },
  { name: "Kamran Yousuf", company: "FitFuel PK", industry: "Health", city: "Islamabad", email: "brand@fitfuel.pk", website: "https://example.com/fitfuel", about: "Protein bars and meal plans made with local ingredients." },
  { name: "Rubina Shah", company: "Roshni Home", industry: "Home & Decor", city: "Karachi", email: "brand@roshnihome.pk", website: "https://example.com/roshnihome", about: "Handmade lamps, cushions and block-print décor from Sindhi artisans." },
] as const;

/** Completed bookings spread over the last six months: [brand, creator, niche, price, rating, daysAgo]. */
export const DEMO_HISTORY: [brand: number, creator: string, niche: string, price: number, rating: number, daysAgo: number][] = [
  [0, "Ayesha Glows", "Beauty", 18000, 5, 170], [0, "Ayesha Glows", "Beauty", 18000, 5, 120], [0, "Ayesha Glows", "Beauty", 16000, 4, 60],
  [0, "Rabia Skin Notes", "Beauty", 9500, 5, 95], [0, "Mahnoor Styles", "Beauty", 11000, 4, 45], [0, "Rabia Skin Notes", "Beauty", 9500, 5, 30],
  [1, "Sana's Kitchen", "Food", 14000, 5, 160], [1, "Sana's Kitchen", "Food", 14000, 5, 80], [1, "Saad Eats Karachi", "Food", 15000, 4, 55],
  [1, "Fatima Bakes", "Food", 8500, 5, 40], [1, "Shahzaib Treks", "Food", 14000, 4, 25],
  [2, "Hamza Tech PK", "Tech", 35000, 5, 150], [2, "Hamza Tech PK", "Tech", 35000, 4, 70], [2, "Fahad on Wheels", "Tech", 28000, 3, 100],
  [2, "Arslan Codes", "Tech", 18000, 5, 35], [2, "Talha Games", "Gaming", 9000, 4, 20],
  [3, "Maryam Wears", "Fashion", 16000, 5, 140], [3, "Mahnoor Styles", "Fashion", 11000, 5, 90], [3, "Maryam Wears", "Fashion", 16000, 4, 50],
  [3, "Ayesha Glows", "Fashion", 18000, 4, 28],
  [4, "Bilal Lifts", "Fitness", 16000, 5, 130], [4, "Iqra Wellness", "Health", 10000, 5, 75], [4, "Kiran Fit Mom", "Fitness", 10000, 4, 42],
  [4, "Bilal Lifts", "Fitness", 16000, 5, 18],
  [5, "Noor Home Diaries", "Home & Decor", 13000, 5, 110], [5, "Amna Decor", "Home & Decor", 12000, 5, 65], [5, "Amna Decor", "Home & Decor", 12000, 4, 22],
  [1, "Sidra in Quetta", "Food", 11000, 5, 15], [2, "Hassan Invests", "Finance", 22000, 4, 58], [0, "Mahnoor Styles", "Beauty", 11000, 5, 12],
];

export const BRAND_REVIEW_TEXT: Record<number, string> = {
  5: "Delivered on time and the content performed really well.",
  4: "Good work, small delays.",
  3: "Okay result, needed several revisions.",
};
export const CREATOR_REVIEW_TEXT = ["Clear brief and quick approvals.", "Paid promptly through escrow, easy to work with.", "Great product and friendly team.", "Brief changed once but they were fair about it."];

export const DEMO_CHAT: [from: "brand" | "creator", body: string][] = [
  ["brand", "Hi! Excited to work together. Any questions about the brief?"],
  ["creator", "Thanks! Can I shoot it outdoors? The light is better in the evening."],
  ["brand", "Sure, as long as the pack is clearly visible."],
  ["creator", "Perfect, I'll share the draft by Thursday."],
];

export const DEMO_CONTACT = [
  { name: "Asad Mehmood", email: "asad@example.pk", topic: "Brand enquiry", message: "We're a Rawalpindi bakery chain. Can we run a campaign with 10 food creators at once?", handled: false },
  { name: "Zoya Khan", email: "zoya@example.pk", topic: "Creator support", message: "My Instagram username changed. How do I update it without losing my reviews?", handled: false },
  { name: "Bilal Haider", email: "bilal.h@example.pk", topic: "Payment or refund", message: "How long does a refund take after a dispute is resolved?", handled: true },
] as const;
