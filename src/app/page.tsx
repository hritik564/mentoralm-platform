import type { Metadata } from 'next';
import { Navbar } from '@/components/navigation/Navbar';
import { Footer } from '@/components/layout/Footer';
import { MotionObserver } from '@/components/motion/MotionObserver';
import { HomepageHero } from '@/components/home/homepage/HomepageHero';
import { MarketplacePreview } from '@/components/marketplace/MarketplacePreview';
import { Purpose } from '@/components/home/Purpose';
import { HumanStories } from '@/components/home/HumanStories';
import { ProgramCategories } from '@/components/home/ProgramCategories';
import { LmsShowcase } from '@/components/home/LmsShowcase';
import '@/styles/public-homepage-completion.css';

export const metadata: Metadata = {
  title: { absolute: 'Courses, Learning and Guidance | MentoraLM' },
  description:
    'Explore published MentoraLM programs and access your learning in one focused platform.',
  openGraph: {
    type: 'website',
    locale: 'en_IN',
    siteName: 'MentoraLM',
    title: 'Courses, Learning and Guidance | MentoraLM',
    description:
      'Explore published MentoraLM programs and access your learning in one focused platform.',
  },
  twitter: {
    card: 'summary',
    title: 'Courses, Learning and Guidance | MentoraLM',
    description:
      'Explore published MentoraLM programs and access your learning in one focused platform.',
  },
};
export default function Home() {
  return (
    <div id="top" className="homepage-page">
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>
      <Navbar />
      <main id="main-content">
        <HomepageHero />
        <MarketplacePreview />
        <Purpose />
        <ProgramCategories />
        <LmsShowcase />
        <HumanStories />
      </main>
      <Footer />
      <MotionObserver />
    </div>
  );
}
