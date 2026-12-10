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
  readonly introVideoId: string;
  readonly introVideoPoster: string;
  readonly teachingFormat: string;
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
  readonly approach: string;
  readonly expectations: readonly TeachingExpectation[];
}

export interface HomePathway {
  readonly id: string;
  readonly step: string;
  readonly title: string;
  readonly description: string;
  readonly to: "/classes" | "/pricing" | "/about";
  readonly ctaLabel: string;
}

export interface ClassTopic {
  readonly id: string;
  readonly title: string;
  readonly levelSummary: string;
  readonly summary: string;
}

export interface AppMention {
  readonly name: string;
  readonly eyebrow: string;
  readonly description: string;
  readonly ctaLabel: string;
  readonly url: string;
}

export interface PricingTier {
  readonly id: "consultation" | "trial" | "pack-6" | "pack-10" | "pack-24";
  readonly name: string;
  readonly priceUsd: number;
  readonly duration?: string;
  readonly priceNote?: string;
  readonly validity?: string;
  readonly totalUsd?: number;
  readonly summary?: string;
  readonly badge?: string;
  readonly highlighted: boolean;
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
  readonly question: string;
  readonly answer: string;
}

export const SITE_META: SiteMeta = {
  name: "Bubbly Chinese",
  tagline: "Learn real-life Chinese, fun and fast with Ines",
  description:
    "Warm 1-on-1 Mandarin Chinese coaching on Zoom with Ines from Taiwan. Learn natural phrases, Traditional or Simplified Chinese, at your own pace.",
  defaultAppUrl: "https://app.bubblychinese.academy",
  instagramHandle: "@bubbly.chinese",
  instagramUrl: "https://instagram.com/bubbly.chinese",
  youtubeHandle: "@bubblychinese",
  youtubeUrl: "https://www.youtube.com/@bubblychinese",
  linkedinRecommendationsUrl:
    "https://www.linkedin.com/in/ineslin/details/recommendations/?detailScreenTabIndex=0",
  calendlyIntroUrl: "https://calendly.com/bubblychinese/bubbly-chinese-intro-session",
  calendlyClassUrl: "https://calendly.com/bubblychinese/1-1-customized-chinese-class",
  introVideoId: "wNXbzgdjqE8",
  introVideoPoster: "/images/video-intro-poster.webp",
  teachingFormat: "1-on-1 live classes on Zoom",
};

export const INES_PROFILE: InesProfile = {
  name: "Ines",
  headline: "Your tutor, coach, and friend from Taiwan",
  origin: "Taiwan",
  experience: "4+ years teaching · Students from 15+ countries",
  bio: "Hi, I'm Ines! Born and raised in Taiwan, I help travelers, founders, and curious learners move past stiff textbooks and speak natural, everyday Chinese.",
  approach:
    "Every 50-minute Zoom session is built around real-life Taiwanese Mandarin—available in Traditional or Simplified Chinese—with clear explanations, shared lesson notes, and plenty of space to practice without pressure.",
  expectations: [
    {
      id: "speak-like-locals",
      title: "Speak like locals",
      description: "Learn natural phrases and cultural nuance people actually use today.",
    },
    {
      id: "structured-logical",
      title: "Structured & logical",
      description: "Follow a clear roadmap tailored to your goals so grammar and tones click.",
    },
    {
      id: "warm-low-pressure",
      title: "Warm, low-pressure space",
      description: "Mistakes are welcome—every session feels like catching up with a friend.",
    },
  ],
};

export const HOME_PATHWAYS: readonly HomePathway[] = [
  {
    id: "classes",
    step: "01",
    title: "Tailored 1-on-1 Classes",
    description:
      "From survival phrases for Taiwan trips to logical character reading and business meetings.",
    to: "/classes",
    ctaLabel: "Explore classes",
  },
  {
    id: "pricing",
    step: "02",
    title: "Simple, Flexible Pricing",
    description:
      "Begin with a free 30-minute intro call or $20 trial class, then pick a pace that fits your week.",
    to: "/pricing",
    ctaLabel: "See pricing & FAQs",
  },
  {
    id: "about",
    step: "03",
    title: "Meet Your Tutor, Ines",
    description:
      "Watch a quick intro video and see how calm, structured coaching helps Mandarin finally click.",
    to: "/about",
    ctaLabel: "Meet Ines",
  },
];

export const CLASS_TOPICS: readonly ClassTopic[] = [
  {
    id: "survival-chinese",
    title: "Survival Chinese",
    levelSummary: "Beginner",
    summary:
      "Essential phrases for trips to Taiwan—ordering food, transit, and chatting with locals.",
  },
  {
    id: "general-mandarin",
    title: "General Mandarin",
    levelSummary: "Beginner – Upper-Int.",
    summary: "Structured 0-to-100 progress covering tones, grammar, and everyday conversation.",
  },
  {
    id: "decode-hanzi",
    title: "Decode Hanzi",
    levelSummary: "Beginner – Int.",
    summary:
      "Learn 78 core radicals and 500 high-frequency characters logically—no blind memorization.",
  },
  {
    id: "business-chinese",
    title: "Business Chinese",
    levelSummary: "All Levels",
    summary:
      "Client pitches, negotiations, supplier calls, and industry terminology tailored to your work.",
  },
  {
    id: "topical-chinese",
    title: "Topical Chinese",
    levelSummary: "All Levels",
    summary:
      "Natural, deeper conversations around news, culture, hobbies, and topics you care about.",
  },
];

export const APP_MENTION: AppMention = {
  name: "Bubbly Chinese Academy",
  eyebrow: "Companion App",
  description:
    "Practice between Zoom lessons with bite-sized graded stories, audio, and tap-to-translate in Traditional or Simplified Chinese.",
  ctaLabel: "Open Learning App",
  url: SITE_META.defaultAppUrl,
};

export const PRICING_TIERS: readonly PricingTier[] = [
  {
    id: "consultation",
    name: "Free Intro Call",
    priceUsd: 0,
    duration: "30 mins",
    summary: "Chat about your goals, check your level, and map out a study plan.",
    badge: "Free",
    highlighted: false,
  },
  {
    id: "trial",
    name: "Trial Class",
    priceUsd: 20,
    duration: "50 mins",
    summary: "Try one full 1-on-1 Zoom lesson tailored to your level with shared notes.",
    highlighted: false,
  },
  {
    id: "pack-6",
    name: "6 Classes",
    priceUsd: 38,
    priceNote: "/ class",
    validity: "6 weeks",
    totalUsd: 228,
    highlighted: false,
  },
  {
    id: "pack-10",
    name: "10 Classes",
    priceUsd: 35,
    priceNote: "/ class",
    validity: "10 weeks",
    totalUsd: 350,
    badge: "Most Popular",
    highlighted: true,
  },
  {
    id: "pack-24",
    name: "24 Classes",
    priceUsd: 30,
    priceNote: "/ class",
    validity: "16 weeks",
    totalUsd: 720,
    badge: "Best Value",
    highlighted: false,
  },
];

export const TESTIMONIALS: readonly TestimonialItem[] = [
  {
    id: "testimonial-entrepreneur",
    quote:
      "Ines helped me go from basic introductions to pitching and closing a real project with our manufacturing partner in Chinese. Practical, structured, and genuinely fun.",
    author: "Daniel K.",
    role: "E-commerce Founder",
    location: "Germany",
    course: "Business Chinese",
  },
  {
    id: "testimonial-taiwan-life",
    quote:
      "Within three months I could keep up with my Taiwanese partner's family at dinner and order everything at the night market without switching to English.",
    author: "Marcus T.",
    role: "Product Designer",
    location: "United Kingdom",
    course: "General Mandarin",
  },
  {
    id: "testimonial-hanzi",
    quote:
      "Decode Hanzi completely changed how I see reading—once the radicals clicked, street signs and menus started making sense right away.",
    author: "Sophie L.",
    role: "UX Researcher",
    location: "Canada",
    course: "Decode Hanzi",
  },
];

export const FAQS: readonly FaqItem[] = [
  {
    id: "beginners",
    question: "I'm a complete beginner with zero Chinese experience. Can I start with you?",
    answer:
      "Yes! Many students start from zero. We begin with clear pronunciation, tones, and useful everyday phrases so you speak real sentences from your first lessons.",
  },
  {
    id: "traditional-vs-simplified",
    question: "Do you teach Traditional or Simplified Chinese?",
    answer:
      "Both. I'm from Taiwan so Traditional Chinese (with Pinyin or Zhuyin) is second nature, and I also teach Simplified Chinese depending on your goals.",
  },
  {
    id: "zoom-scheduling",
    question: "How do classes and scheduling work?",
    answer:
      "All 1-on-1 lessons happen live on Zoom with shared lesson notes. We pick flexible weekly slots that fit your time zone, and package validity keeps your momentum steady.",
  },
  {
    id: "payment-methods",
    question: "What payment methods do you accept?",
    answer:
      "You can pay via PayPal, Wise, or Taiwan bank transfer—only after we confirm your schedule together.",
  },
];
