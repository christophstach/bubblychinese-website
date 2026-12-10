import {
  businessChineseJpgUrl,
  businessChineseWebpUrl,
  davisNguyenJpgUrl,
  davisNguyenWebpUrl,
  decodeHanziJpgUrl,
  decodeHanziWebpUrl,
  ericShrewsberryJpgUrl,
  ericShrewsberryWebpUrl,
  generalMandarinJpgUrl,
  generalMandarinWebpUrl,
  survivalChineseJpgUrl,
  survivalChineseWebpUrl,
  tammyHuieJpgUrl,
  tammyHuieWebpUrl,
  topicalChineseJpgUrl,
  topicalChineseWebpUrl,
  videoIntroPosterUrl,
  yasinTokatJpgUrl,
  yasinTokatWebpUrl,
} from "../lib/assets";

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
  readonly to: "/courses" | "/pricing" | "/about";
  readonly ctaLabel: string;
}

export type HomeFeatureTone = "mango" | "coral" | "matcha" | "caramel" | "peach";

export interface HomeFeatureItem {
  readonly id: "courses" | "reading-app" | "beginner-package" | "resources" | "student-login";
  readonly title: string;
  readonly subtitle: string;
  readonly subtitleAccent?: boolean;
  readonly tone: HomeFeatureTone;
  readonly to?: "/courses" | "/pricing" | "/about";
  readonly externalKind?: "app";
  readonly comingSoon?: boolean;
}

export interface ClassTopic {
  readonly id: string;
  readonly title: string;
  readonly levelSummary: string;
  readonly summary: string;
  readonly imageWebp: string;
  readonly imageJpg: string;
  readonly imageAlt: string;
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
  readonly detail: string;
  readonly avatarWebp: string;
  readonly avatarJpg: string;
  readonly avatarAlt: string;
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
    "Upbeat 1-on-1 Mandarin Chinese coaching on Zoom with Ines from Taiwan. Learn natural phrases, Traditional or Simplified Chinese, in fun, friendly lessons.",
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
  introVideoPoster: videoIntroPosterUrl,
  teachingFormat: "1-on-1 live classes on Zoom",
};

export const INES_PROFILE: InesProfile = {
  name: "Ines",
  headline: "Your tutor, coach, and friend from Taiwan",
  origin: "Taiwan",
  experience: "4+ years teaching · Students from 15+ countries",
  bio: "Hi, I’m Ines! Born and raised in Taiwan, I love helping travelers, founders, and curious learners ditch stiff textbooks and start speaking lively, everyday Chinese with a smile.",
  approach:
    "Every 50-minute Zoom session is upbeat, practical, and built around real-life Taiwanese Mandarin—in Traditional or Simplified Chinese—with clear explanations, shared lesson notes, and plenty of laughs along the way.",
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
      title: "Fun, zero-pressure vibe",
      description:
        "Mistakes are totally welcome—every lesson feels like catching up over boba with a cheerful friend.",
    },
  ],
};

export const HOME_FEATURES: readonly HomeFeatureItem[] = [
  {
    id: "courses",
    title: "Chinese Courses",
    subtitle: "Video lessons & practice",
    tone: "mango",
    to: "/courses",
  },
  {
    id: "reading-app",
    title: "Reading Web App",
    subtitle: "Read, listen & learn",
    tone: "coral",
    externalKind: "app",
  },
  {
    id: "beginner-package",
    title: "Beginner Package",
    subtitle: "From 0 to 1",
    subtitleAccent: true,
    tone: "matcha",
    to: "/pricing",
  },
  {
    id: "resources",
    title: "Resources",
    subtitle: "Worksheets, vocabulary & more",
    tone: "caramel",
    comingSoon: true,
  },
  {
    id: "student-login",
    title: "Student Login",
    subtitle: "Access your courses & materials",
    tone: "peach",
    comingSoon: true,
  },
];

export const HOME_PATHWAYS: readonly HomePathway[] = [
  {
    id: "courses",
    step: "01",
    title: "Tailored 1-on-1 Courses",
    description:
      "From survival phrases for Taiwan trips to logical character reading and business meetings.",
    to: "/courses",
    ctaLabel: "Explore courses",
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
      "Watch a quick intro video and see how upbeat, structured coaching makes Mandarin finally click!",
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
    imageWebp: survivalChineseWebpUrl,
    imageJpg: survivalChineseJpgUrl,
    imageAlt:
      "Bright editorial gouache illustration of a sunlit Taiwanese night market street with coral and mango lanterns, Taipei 101 in the blue sky, steaming xiaolongbao, iced pearl milk teas, and golden mango shaved ice",
  },
  {
    id: "general-mandarin",
    title: "General Mandarin",
    levelSummary: "Beginner – Upper-Int.",
    summary: "Structured 0-to-100 progress covering tones, grammar, and everyday conversation.",
    imageWebp: generalMandarinWebpUrl,
    imageJpg: generalMandarinJpgUrl,
    imageAlt:
      "Bright editorial gouache illustration of a sunlit Taipei study desk beside an open window with cherry blossoms and tiled roofs, colorful notebooks, highlighters, an iced boba tea, and a monstera plant",
  },
  {
    id: "decode-hanzi",
    title: "Decode Hanzi",
    levelSummary: "Beginner – Int.",
    summary:
      "Learn 78 core radicals and 500 high-frequency characters logically—no blind memorization.",
    imageWebp: decodeHanziWebpUrl,
    imageJpg: decodeHanziJpgUrl,
    imageAlt:
      "Bright editorial gouache illustration of four pastel flash cards showing Traditional Hanzi characters with icons (wood, water, bright, tea) beside a coral brush pen, yellow highlighter, and iced boba milk tea",
  },
  {
    id: "business-chinese",
    title: "Business Chinese",
    levelSummary: "All Levels",
    summary:
      "Client pitches, negotiations, supplier calls, and industry terminology tailored to your work.",
    imageWebp: businessChineseWebpUrl,
    imageJpg: businessChineseJpgUrl,
    imageAlt:
      "Bright editorial gouache illustration of two smiling professionals collaborating over a laptop, colorful sticky notes, and iced bubble tea in a sunlit Taipei studio cafe",
  },
  {
    id: "topical-chinese",
    title: "Topical Chinese",
    levelSummary: "All Levels",
    summary:
      "Natural, deeper conversations around news, culture, hobbies, and topics you care about.",
    imageWebp: topicalChineseWebpUrl,
    imageJpg: topicalChineseJpgUrl,
    imageAlt:
      "Bright editorial gouache illustration of two happy friends laughing at a sunlit outdoor Taipei cafe over pearl milk teas, golden pineapple cakes, a colorful retro camera, and a sketchbook under pink bougainvillea",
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
    id: "testimonial-davis",
    quote:
      "After 3 months of working with Ines just once a week, I was able to give a full speech in Chinese without any prior knowledge of the language. Ines is so awesome I've referred at least 17 students to her.",
    author: "Davis Nguyen",
    role: "Management Consulting Coach",
    detail: "Beginner to full speech in 3 months",
    avatarWebp: davisNguyenWebpUrl,
    avatarJpg: davisNguyenJpgUrl,
    avatarAlt: "Portrait of Davis Nguyen",
  },
  {
    id: "testimonial-tammy",
    quote:
      "Ines has been my private Chinese tutor for nearly 2 years, and I've progressed from a near beginner to comfortably conversational doing 1–2 lessons a week. She's versatile, fun to talk with, and keeps all our vocabulary organized in shared notes.",
    author: "Tammy Huie",
    role: "Co-founder & Expat in Taiwan",
    detail: "Near-beginner to conversational · 2 years",
    avatarWebp: tammyHuieWebpUrl,
    avatarJpg: tammyHuieJpgUrl,
    avatarAlt: "Portrait of Tammy Huie",
  },
  {
    id: "testimonial-eric",
    quote:
      "I've been taking lessons with Ines for about two years, and my Chinese has really improved. Each session is a great balance of chatting about our lives and reading native texts together at my own pace.",
    author: "Eric Shrewsberry",
    role: "Software Engineer",
    detail: "Intermediate conversation & reading · 2 years",
    avatarWebp: ericShrewsberryWebpUrl,
    avatarJpg: ericShrewsberryJpgUrl,
    avatarAlt: "Portrait of Eric Shrewsberry",
  },
  {
    id: "testimonial-yasin",
    quote:
      "Her dedication and encouragement made a real difference in my learning journey. Despite the challenges of learning Chinese, Ines made our sessions both fun and effective—I made significant progress.",
    author: "Yasin Tokat",
    role: "Purchasing Manager & Tech Policy",
    detail: "1-on-1 Mandarin coaching",
    avatarWebp: yasinTokatWebpUrl,
    avatarJpg: yasinTokatJpgUrl,
    avatarAlt: "Portrait of Yasin Tokat",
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
