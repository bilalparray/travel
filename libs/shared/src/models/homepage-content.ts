import type { PublicImage } from './public-catalogue.js';

export const HomepageSection = {
  DESTINATIONS: 'destinations',
  PACKAGES: 'packages',
  HOTELS: 'hotels',
  CARS: 'cars',
  VIDEOS: 'videos',
  GALLERY: 'gallery',
  BENEFITS: 'benefits',
  FAQS: 'faqs',
  CONTACT: 'contact',
} as const;
export type HomepageSection = typeof HomepageSection[keyof typeof HomepageSection];

export function homepageCtaPath(path: string) {
  return /^\/(?:contact|(?:destinations|packages|hotels|cars)(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)?)$/.test(path);
}

export function homepageYoutubeVideo(value: string): { youtubeId: string; isShort: boolean } | null {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:' || url.port || url.username || url.password) return null;
    const path = url.pathname.split('/').filter(Boolean);
    const isShort = path.length === 2 && path[0] === 'shorts';
    let id: string | null | undefined;
    if (url.hostname === 'youtu.be' && path.length === 1) id = path[0];
    if (['youtube.com', 'www.youtube.com', 'm.youtube.com', 'www.youtube-nocookie.com'].includes(url.hostname)) {
      if (url.pathname === '/watch' && url.searchParams.getAll('v').length === 1) id = url.searchParams.get('v');
      else if (path.length === 2 && (path[0] === 'embed' || isShort)) id = path[1];
    }
    return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? { youtubeId: id, isShort } : null;
  } catch {
    return null;
  }
}

export interface HomepageSectionView {
  type: HomepageSection;
  heading: string | null;
}

export interface HomepageSectionSetting extends HomepageSectionView {
  visible: boolean;
}

export function defaultHomepageSections(): HomepageSectionSetting[] {
  return Object.values(HomepageSection).map(type => ({ type, heading: null, visible: true }));
}

export interface HomepageBanner {
  id: string;
  title: string;
  subtitle: string | null;
  image: PublicImage;
  ctaLabel: string | null;
  ctaPath: string | null;
}

export interface HomepageVideo {
  youtubeId: string;
  title: string;
  description: string | null;
  format: 'LANDSCAPE' | 'SHORT';
}

export type BenefitIcon = 'compass' | 'map' | 'calendar' | 'car';

export interface HomepageContent {
  banners: HomepageBanner[];
  sections: HomepageSectionView[];
  videos: HomepageVideo[];
  gallery: PublicImage[];
  benefits: { title: string; description: string; icon: BenefitIcon }[];
  faqs: { question: string; answer: string }[];
}
