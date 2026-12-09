export interface SiteMeta {
  readonly name: string;
  readonly tagline: string;
  readonly description: string;
  readonly defaultAppUrl: string;
  readonly instagramHandle: string;
  readonly instagramUrl: string;
  readonly youtubeHandle: string;
  readonly youtubeUrl: string;
  readonly linkedinRecommendationsUrl: string;
  readonly calendlyIntroUrl: string;
  readonly calendlyClassUrl: string;
  readonly learningNeedsFormUrl: string;
  readonly introVideoId: string;
  readonly introVideoPoster: string;
  readonly storyVideoId: string;
  readonly storyVideoPoster: string;
  readonly teachingFormat: string;
}

export interface StudentMilestone {
  readonly id: string;
  readonly label: string;
  readonly timeframe: string;
  readonly achievement: string;
}

export interface TeachingExpectation {
  readonly id: string;
  readonly title: string;
  readonly description: string;
}

export interface InesProfile {
  readonly name: string;
  readonly headline: string;
  readonly origin: string;
  readonly experience: string;
  readonly bio: string;
  readonly philosophy: string;
  readonly milestones: readonly StudentMilestone[];
  readonly expectations: readonly TeachingExpectation[];
  readonly funFacts: readonly string[];
}

export interface CourseItem {
  readonly id: string;
  readonly category: "general" | "customized";
  readonly title: string;
  readonly subtitle: string;
  readonly description: string;
  readonly audience: string;
  readonly levels: readonly string[];
  readonly levelSummary: string;
  readonly highlights: readonly string[];
}

export interface PricingTier {
  readonly id: "consultation" | "trial" | "pack-6" | "pack-10" | "pack-24";
  readonly name: string;
  readonly priceUsd: number;
  readonly duration?: string;
  readonly subtitle?: string;
  readonly priceNote?: string;
  readonly validity?: string;
  readonly totalUsd?: number;
  readonly badge?: string;
  readonly highlighted: boolean;
  readonly features: readonly string[];
}

export interface BookingStep {
  readonly step: number;
  readonly title: string;
  readonly description: string;
  readonly detail: string;
}

export interface WordToken {
  readonly traditional: string;
  readonly simplified: string;
  readonly pinyin: string;
  readonly meaning: string;
  readonly exampleTraditional: string;
  readonly exampleSimplified: string;
  readonly exampleTranslation: string;
}

export interface InteractiveSentence {
  readonly id: string;
  readonly level: string;
  readonly topic: string;
  readonly traditional: string;
  readonly simplified: string;
  readonly translation: string;
  readonly tokens: readonly WordToken[];
}

export interface AppShowcaseFeature {
  readonly id: string;
  readonly title: string;
  readonly description: string;
}

export interface AppShowcase {
  readonly name: string;
  readonly headline: string;
  readonly subheadline: string;
  readonly ctaLabel: string;
  readonly url: string;
  readonly features: readonly AppShowcaseFeature[];
}

export interface TestimonialItem {
  readonly id: string;
  readonly quote: string;
  readonly author: string;
  readonly role: string;
  readonly location: string;
  readonly course: string;
}

export interface FaqItem {
  readonly id: string;
  readonly category: "general" | "pricing";
  readonly question: string;
  readonly answer: string;
}

export const SITE_META: SiteMeta = {
  name: "Bubbly Chinese",
  tagline: "Learn real-life Chinese fun and fast with Ines",
  description:
    "1-on-1 online Mandarin coaching with Ines from Taiwan and an interactive reading app to help you speak, read, and live in real-life Chinese.",
  defaultAppUrl: "https://app.bubblychinese.academy",
  instagramHandle: "@bubbly.chinese",
  instagramUrl: "https://instagram.com/bubbly.chinese",
  youtubeHandle: "@bubblychinese",
  youtubeUrl: "https://www.youtube.com/@bubblychinese",
  linkedinRecommendationsUrl:
    "https://www.linkedin.com/in/ineslin/details/recommendations/?detailScreenTabIndex=0",
  calendlyIntroUrl: "https://calendly.com/bubblychinese/bubbly-chinese-intro-session",
  calendlyClassUrl: "https://calendly.com/bubblychinese/1-1-customized-chinese-class",
  learningNeedsFormUrl:
    "https://docs.google.com/forms/d/e/1FAIpQLSd8v_rnlQ7bhWGkqysjST-kbCIWyOBBI7JvN5FJsP5RYanbBA/viewform?usp=sf_link",
  introVideoId: "wNXbzgdjqE8",
  introVideoPoster: "/images/video-intro-poster.webp",
  storyVideoId: "cjjwHIi5vDI",
  storyVideoPoster: "/images/video-story-poster.webp",
  teachingFormat: "1-on-1 live classes on Zoom",
};

export const INES_PROFILE: InesProfile = {
  name: "Ines",
  headline: "Your Mandarin tutor, coach, and friend from Taiwan",
  origin: "Taiwan",
  experience: "4+ years teaching & tutoring entrepreneurs and professionals from 15+ countries",
  bio: "Hi, I'm Ines! Born and raised in Taiwan, I've spent over four years helping entrepreneurs, travelers, and global professionals move past stiff textbook dialogues and actually speak natural, everyday Chinese.",
  philosophy:
    "Chinese doesn't have to feel intimidating or dry. I combine a clear, logical framework with real phrases locals actually use—so every lesson builds momentum you can use in real conversations the very same week.",
  milestones: [
    {
      id: "student-a",
      label: "Student A",
      timeframe: "After 3 months",
      achievement: "Delivered a confident public speech in Chinese in front of a live audience.",
    },
    {
      id: "student-b",
      label: "Student B",
      timeframe: "Within 3 months",
      achievement:
        "Confidently communicated with their Taiwanese date and navigated day-to-day life in Mandarin.",
    },
    {
      id: "student-c",
      label: "Student C",
      timeframe: "Business breakthrough",
      achievement: "Pitched and successfully closed a client project completely in Chinese.",
    },
  ],
  expectations: [
    {
      id: "mingle-with-locals",
      title: "Mingle with locals",
      description:
        "Learn natural phrasing, cultural nuance, and everyday expressions so you can connect effortlessly with native speakers.",
    },
    {
      id: "tutor-and-friend",
      title: "Gain a tutor and a friend",
      description:
        "Enjoy a warm, supportive space where making mistakes is encouraged and lessons feel like catching up with a friend.",
    },
    {
      id: "logical-systematic",
      title: "Logical & systematic learning",
      description:
        "Follow a structured roadmap tailored to your goals so grammar, tones, and characters click into place without guesswork.",
    },
  ],
  funFacts: [
    "Lived in Germany and Budapest, and currently based in Thailand.",
    "Won a Bachata dance competition in Budapest.",
    "Celebrated at Oktoberfest 3 times.",
    "Go-to comfort food is Korean instant noodles.",
    "Obsessed with grass jelly milk tea — half sugar, half ice (仙草奶茶半糖半冰).",
  ],
};

export const GENERAL_COURSES: readonly CourseItem[] = [
  {
    id: "survival-chinese",
    category: "general",
    title: "Survival Chinese",
    subtitle: "Essential Mandarin for short trips to Taiwan",
    description:
      "Get trip-ready fast with high-impact phrases for ordering night market food, asking for directions, taking the MRT or HSR, and chatting warmly with locals.",
    audience: "Travelers preparing for a short stay in Taiwan or Chinese-speaking cities",
    levels: ["Complete Beginner", "Beginner"],
    levelSummary: "Beginner",
    highlights: [
      "Ordering food, drinks, and night market favorites",
      "Asking for directions and navigating public transit",
      "Polite everyday etiquette and local cultural tips",
    ],
  },
  {
    id: "general-mandarin",
    category: "general",
    title: "General Mandarin",
    subtitle: "Structured 0-to-100 fluency with real-life phrases",
    description:
      "Build a rock-solid foundation from pronunciation and core grammar to fluent conversation, pairing reliable textbook structure with how people actually speak today.",
    audience: "Learners seeking steady, all-around speaking, listening, and reading progress",
    levels: ["Beginner", "Intermediate", "Upper-Intermediate"],
    levelSummary: "Beginner – Upper-Int.",
    highlights: [
      "Clear progression from tones and basics to natural fluency",
      "Textbook structure enriched with authentic everyday phrasing",
      "Guided speaking practice in every single 50-minute session",
    ],
  },
  {
    id: "decode-hanzi",
    category: "general",
    title: "Decode Hanzi",
    subtitle: "Master 78 must-learn radicals and 500 essential characters",
    description:
      "Stop memorizing strokes blindly. Learn the logic and stories behind 78 core radicals so you can recognize, remember, and read 500 high-frequency characters with ease.",
    audience: "Visual learners who want to read menus, messages, and articles confidently",
    levels: ["Beginner", "Intermediate"],
    levelSummary: "Beginner – Intermediate",
    highlights: [
      "78 foundational radicals explained logically",
      "500 essential characters for real-world reading",
      "Works for both Traditional and Simplified Chinese learners",
    ],
  },
];

export const CUSTOMIZED_COURSES: readonly CourseItem[] = [
  {
    id: "business-chinese",
    category: "customized",
    title: "Business Chinese",
    subtitle: "Speak, negotiate, and pitch with professional poise",
    description:
      "Tailored coaching for founders, operators, and professionals working with Chinese-speaking partners, suppliers, and clients across industries.",
    audience: "Entrepreneurs, executives, and international business professionals",
    levels: ["Beginner", "Intermediate", "Advanced"],
    levelSummary: "All Levels",
    highlights: [
      "General Business & International Business communication",
      "Dropshipping, Entrepreneur pitches, and client meetings",
      "Supply chain management terminology and negotiation",
    ],
  },
  {
    id: "topical-chinese",
    category: "customized",
    title: "Topical Chinese",
    subtitle: "Deep, engaging conversations on topics you genuinely care about",
    description:
      "Expand your vocabulary and express nuanced ideas naturally through curated discussions built around your interests, ambitions, and daily life.",
    audience: "Conversational learners ready to think and speak more deeply in Mandarin",
    levels: ["Beginner", "Intermediate", "Advanced"],
    levelSummary: "All Levels",
    highlights: [
      "World issues, daily news, and personal growth",
      "Hobbies including fitness, travel, and food",
      "Public speaking, cross-cultural perspectives, and relationships",
    ],
  },
];

export const ALL_COURSES: readonly CourseItem[] = [...GENERAL_COURSES, ...CUSTOMIZED_COURSES];

export function isCourseId(value: unknown): value is string {
  return typeof value === "string" && ALL_COURSES.some((course) => course.id === value);
}

export const PRICING_TIERS: readonly PricingTier[] = [
  {
    id: "consultation",
    name: "Free Learning Consultation",
    priceUsd: 0,
    duration: "30 mins",
    subtitle: "Chat about your goals, challenges, and learning vibe.",
    badge: "Free",
    highlighted: false,
    features: [
      "Live 1-on-1 video call on Zoom",
      "Quick level check & personalized study roadmap",
      "Zero pressure — find a pace that fits your schedule",
    ],
  },
  {
    id: "trial",
    name: "Trial Class",
    priceUsd: 20,
    duration: "50 mins",
    subtitle: "Try one full lesson to see if we're a great fit.",
    highlighted: false,
    features: [
      "Live 1-on-1 Zoom lesson tailored to your level",
      "Custom notes and takeaways after class",
      "Experience Ines's teaching style firsthand",
    ],
  },
  {
    id: "pack-6",
    name: "6 Classes",
    priceUsd: 38,
    priceNote: "per 50-min class",
    validity: "Complete within 6 weeks",
    totalUsd: 228,
    highlighted: false,
    features: [
      "Tailored 1-on-1 curriculum on Zoom",
      "Shared lesson notes and practice prompts",
      "Flexible weekly scheduling",
    ],
  },
  {
    id: "pack-10",
    name: "10 Classes",
    priceUsd: 35,
    priceNote: "per 50-min class",
    validity: "Complete within 10 weeks",
    totalUsd: 350,
    badge: "Most Popular",
    highlighted: true,
    features: [
      "Tailored 1-on-1 curriculum on Zoom",
      "Shared review notes, homework & speaking feedback",
      "Flexible weekly booking for your time zone",
    ],
  },
  {
    id: "pack-24",
    name: "24 Classes",
    priceUsd: 30,
    priceNote: "per 50-min class",
    validity: "Complete within 16 weeks",
    totalUsd: 720,
    badge: "Best Value",
    highlighted: false,
    features: [
      "Lowest per-class rate for committed fluency",
      "Tailored curriculum with regular milestone check-ins",
      "Shared review notes, homework & speaking feedback",
    ],
  },
];

export const BOOKING_STEPS: readonly BookingStep[] = [
  {
    step: 1,
    title: "Before-class consultation",
    description:
      "Pick a time directly on Calendly or send a quick message, and I'll reply within 24 hours to set up a relaxed 15–30 minute video call.",
    detail:
      "We'll discuss your goals, do a light Mandarin assessment, and map out your ideal course and pace.",
  },
  {
    step: 2,
    title: "Register & pay online",
    description:
      "Confirm your preferred trial class or lesson package and complete your payment securely online.",
    detail: "PayPal, Wise, and Taiwan bank transfer are all accepted.",
  },
  {
    step: 3,
    title: "Start your class on Zoom",
    description:
      "Receive your personal Zoom link and lesson space, then jump in and start speaking real Chinese right away.",
    detail: "Every class includes tailored notes so you can review effortlessly between sessions.",
  },
];

export const INTERACTIVE_SENTENCES: readonly InteractiveSentence[] = [
  {
    id: "love-learning-chinese",
    level: "Beginner · HSK 1",
    topic: "Daily Motivation",
    traditional: "我喜歡學習中文。",
    simplified: "我喜欢学习中文。",
    translation: "I love learning Chinese.",
    tokens: [
      {
        traditional: "我",
        simplified: "我",
        pinyin: "wǒ",
        meaning: "I, me",
        exampleTraditional: "我住在台北。",
        exampleSimplified: "我住在台北。",
        exampleTranslation: "I live in Taipei.",
      },
      {
        traditional: "喜歡",
        simplified: "喜欢",
        pinyin: "xǐhuān",
        meaning: "to like, to enjoy",
        exampleTraditional: "我很喜歡台灣料理。",
        exampleSimplified: "我很喜欢台湾料理。",
        exampleTranslation: "I really like Taiwanese food.",
      },
      {
        traditional: "學習",
        simplified: "学习",
        pinyin: "xuéxí",
        meaning: "to study, to learn",
        exampleTraditional: "每天學習十五分鐘就很有幫助。",
        exampleSimplified: "每天学习十五分钟就很有帮助。",
        exampleTranslation: "Studying 15 minutes a day helps a lot.",
      },
      {
        traditional: "中文",
        simplified: "中文",
        pinyin: "zhōngwén",
        meaning: "Chinese language",
        exampleTraditional: "你的中文說得很自然！",
        exampleSimplified: "你的中文说得很自然！",
        exampleTranslation: "Your Chinese sounds very natural!",
      },
    ],
  },
  {
    id: "bubble-tea-today",
    level: "Everyday · Taiwan Life",
    topic: "Drinks & Cafe",
    traditional: "今天喝珍珠奶茶。",
    simplified: "今天喝珍珠奶茶。",
    translation: "Drinking bubble tea today.",
    tokens: [
      {
        traditional: "今天",
        simplified: "今天",
        pinyin: "jīntiān",
        meaning: "today",
        exampleTraditional: "今天天氣很舒服。",
        exampleSimplified: "今天天气很舒服。",
        exampleTranslation: "The weather is really comfortable today.",
      },
      {
        traditional: "喝",
        simplified: "喝",
        pinyin: "hē",
        meaning: "to drink",
        exampleTraditional: "你想喝什麼飲料？",
        exampleSimplified: "你想喝什么饮料？",
        exampleTranslation: "What drink would you like to have?",
      },
      {
        traditional: "珍珠",
        simplified: "珍珠",
        pinyin: "zhēnzhū",
        meaning: "tapioca pearls, boba",
        exampleTraditional: "我要加珍珠，半糖去冰。",
        exampleSimplified: "我要加珍珠，半糖去冰。",
        exampleTranslation: "I'd like to add boba, half sugar, no ice.",
      },
      {
        traditional: "奶茶",
        simplified: "奶茶",
        pinyin: "nǎichá",
        meaning: "milk tea",
        exampleTraditional: "仙草奶茶是我的最愛。",
        exampleSimplified: "仙草奶茶是我的最爱。",
        exampleTranslation: "Grass jelly milk tea is my favorite.",
      },
    ],
  },
  {
    id: "old-street-stroll",
    level: "Intermediate · Story",
    topic: "Weekend Stroll",
    traditional: "老街上的人慢慢走著。",
    simplified: "老街上的人慢慢走着。",
    translation: "People on the old street walk slowly.",
    tokens: [
      {
        traditional: "老街",
        simplified: "老街",
        pinyin: "lǎojiē",
        meaning: "old street, historic street",
        exampleTraditional: "週末我們去九份老街逛逛吧。",
        exampleSimplified: "周末我们去九份老街逛逛吧。",
        exampleTranslation: "Let's stroll around Jiufen Old Street this weekend.",
      },
      {
        traditional: "上",
        simplified: "上",
        pinyin: "shàng",
        meaning: "on, along",
        exampleTraditional: "街上有很多傳統小吃。",
        exampleSimplified: "街上有很多传统小吃。",
        exampleTranslation: "There are lots of traditional snacks on the street.",
      },
      {
        traditional: "的",
        simplified: "的",
        pinyin: "de",
        meaning: "possessive / descriptive particle",
        exampleTraditional: "這裡的茶非常香。",
        exampleSimplified: "这里的茶非常香。",
        exampleTranslation: "The tea here is super fragrant.",
      },
      {
        traditional: "人",
        simplified: "人",
        pinyin: "rén",
        meaning: "people, person",
        exampleTraditional: "台灣人非常熱情友善。",
        exampleSimplified: "台湾人非常热情友善。",
        exampleTranslation: "Taiwanese people are very warm and friendly.",
      },
      {
        traditional: "慢慢",
        simplified: "慢慢",
        pinyin: "mànmàn",
        meaning: "slowly, unhurriedly",
        exampleTraditional: "別著急，我們慢慢來。",
        exampleSimplified: "别着急，我们慢慢来。",
        exampleTranslation: "No rush, let's take it step by step.",
      },
      {
        traditional: "走著",
        simplified: "走着",
        pinyin: "zǒuzhe",
        meaning: "walking (continuous action)",
        exampleTraditional: "他們一邊聊天一邊走著。",
        exampleSimplified: "他们一边聊天一边走着。",
        exampleTranslation: "They walked along while chatting.",
      },
    ],
  },
];

export const APP_SHOWCASE: AppShowcase = {
  name: "Bubbly Chinese Academy",
  headline: "Read it. Hear it. Learn it. Play it.",
  subheadline:
    "Pair your 1-on-1 lessons with our calm, story-driven Chinese reading app designed to turn daily reading into a habit you actually look forward to.",
  ctaLabel: "Try the Learning App",
  url: SITE_META.defaultAppUrl,
  features: [
    {
      id: "graded-stories",
      title: "Stories at your level",
      description: "Bite-sized stories written for real learners—no constant dictionary lookups.",
    },
    {
      id: "tap-to-translate",
      title: "Tap any word for pinyin & meaning",
      description: "Instant definitions and pinyin right inside every sentence.",
    },
    {
      id: "natural-audio",
      title: "Natural sentence audio",
      description: "Sentence-by-sentence native Mandarin audio to train your ear and tones.",
    },
    {
      id: "post-article-quizzes",
      title: "Post-article quizzes",
      description: "Quick, playful check-ins after every story to lock in new vocabulary.",
    },
    {
      id: "calm-streaks",
      title: "Calm daily streaks",
      description: "Low-stress daily reading streaks that celebrate steady momentum.",
    },
    {
      id: "script-toggle",
      title: "Simplified & Traditional",
      description: "Switch between Traditional and Simplified characters anytime.",
    },
  ],
};

export const TESTIMONIALS: readonly TestimonialItem[] = [
  {
    id: "testimonial-entrepreneur",
    quote:
      "Ines helped me go from hesitating over basic introductions to pitching and closing a real project with our manufacturing partner in Chinese. Her lessons are practical, structured, and genuinely fun.",
    author: "Daniel K.",
    role: "E-commerce Founder",
    location: "Germany",
    course: "Business Chinese",
  },
  {
    id: "testimonial-taiwan-life",
    quote:
      "Within three months I could actually keep up with my Taiwanese partner's family at dinner and order everything at the night market without switching to English. Ines feels like both a sharp coach and a good friend.",
    author: "Marcus T.",
    role: "Product Designer",
    location: "United Kingdom",
    course: "General Mandarin",
  },
  {
    id: "testimonial-hanzi",
    quote:
      "I used to think Chinese characters were impossible to memorize. Decode Hanzi completely changed how I see reading—once the radicals clicked, street signs and menus started making sense right away.",
    author: "Sophie L.",
    role: "UX Researcher",
    location: "Canada",
    course: "Decode Hanzi",
  },
  {
    id: "testimonial-speech",
    quote:
      "Preparing for a Chinese speech in three months sounded intimidating, but Ines broke every session down logically and refined my phrasing until it sounded natural. I walked off stage grinning.",
    author: "Alex R.",
    role: "Operations Lead",
    location: "Australia",
    course: "Topical Chinese",
  },
];

export const FAQS: readonly FaqItem[] = [
  {
    id: "beginners",
    category: "general",
    question: "I'm a complete beginner with zero Chinese experience. Can I start with you?",
    answer:
      "Absolutely! Many of my students start from zero. We begin with clear pronunciation, tones, and high-frequency everyday expressions so you can start speaking real sentences from your very first lessons.",
  },
  {
    id: "traditional-vs-simplified",
    category: "general",
    question: "Do you teach Traditional or Simplified Chinese?",
    answer:
      "Both! I'm originally from Taiwan so I'm completely comfortable with Traditional Chinese (and Zhuyin or Pinyin), and I also teach Simplified Chinese for students working with Mainland China or Singapore. You choose what fits your goals.",
  },
  {
    id: "payment-methods",
    category: "pricing",
    question: "What payment methods do you accept?",
    answer:
      "You can pay online via PayPal, Wise, or a local Taiwan bank transfer. We'll sort out the details right after your free consultation or whenever you're ready to book.",
  },
  {
    id: "zoom-classes",
    category: "pricing",
    question: "How do the online classes work?",
    answer:
      "All 1-on-1 lessons take place live on Zoom. Once you register, you'll receive your personal Zoom link and a shared notes document where we track new vocabulary, grammar patterns, and homework.",
  },
  {
    id: "scheduling-validity",
    category: "pricing",
    question: "How flexible is scheduling, and how long are lesson packages valid?",
    answer:
      "We find recurring or flexible weekly slots that fit your time zone. Package validity is designed to keep your momentum steady: 6 classes within 6 weeks, 10 classes within 10 weeks, and 24 classes within 16 weeks.",
  },
  {
    id: "learning-app",
    category: "general",
    question: "How does the Bubbly Chinese Academy learning app fit with 1-on-1 classes?",
    answer:
      "The Bubbly Chinese Academy app (app.bubblychinese.academy) is the ideal companion between live sessions. You can read graded stories in Traditional or Simplified Chinese, tap any word for pinyin and meaning, listen to natural audio, and take quick quizzes to reinforce what we practice on Zoom.",
  },
];

export const HOME_FAQS: readonly FaqItem[] = FAQS.filter((faq) => faq.category === "general");
export const PRICING_FAQS: readonly FaqItem[] = FAQS.filter((faq) => faq.category === "pricing");
