import React, { useState, useEffect } from 'react';
import { CookieBanner } from './components/CookieBanner';
import { Navbar } from './components/Navbar';
import { Hero } from './components/Hero';
import { IndexingPartners } from './components/IndexingPartners';
import { AboutSection } from './components/AboutSection';
import { JournalMetadataSection } from './components/JournalMetadataSection';
import { AuthorGuidelinesSection } from './components/AuthorGuidelinesSection';
import { EditorialBoardSection } from './components/EditorialBoardSection';
import { PoliciesSection } from './components/PoliciesSection';
import { IssnSection } from './components/IssnSection';
import { ArchivesSection } from './components/ArchivesSection';
import { ContactSection } from './components/ContactSection';
import { Footer } from './components/Footer';
import { ArticleArchiveView } from './components/ArticleArchiveView';
import { ArticleDetailView } from './components/ArticleDetailView';
import { NotificationsView } from './components/NotificationsView';
import { EditorialSubmissionsModal } from './components/EditorialSubmissionsModal';
import { ARTICLES } from './data/journalData';
import { Article } from './types';
import { cleanAddressBarUrl } from './utils/navigation';

const POLICY_SLUGS = new Set([
  'editorial-guidelines',
  'reviewer-guidelines',
  'plagiarism-guidelines',
  'withdrawal-policy',
  'legal-policy',
  'academic-publication-policy',
]);

export default function App() {
  const [currentView, setCurrentView] = useState<'main' | 'archive' | 'article' | 'notifications'>('main');
  const [selectedArticle, setSelectedArticle] = useState<Article | null>(null);
  const [isSubmissionsModalOpen, setIsSubmissionsModalOpen] = useState(false);
  const [pendingScrollTarget, setPendingScrollTarget] = useState<string | null>(null);

  useEffect(() => {
    document.body.classList.remove('bg-[#120404]');
    document.body.classList.remove('bg-[#ede4dc]');
    document.body.classList.add('bg-[#ffffff]');
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const initialHash = window.location.hash ? window.location.hash.slice(1) : '';

    // Always strip any # hash from the address bar immediately
    cleanAddressBarUrl();

    const handleHashChange = () => {
      const hashTarget = window.location.hash ? window.location.hash.slice(1) : '';
      cleanAddressBarUrl();
      if (hashTarget) {
        if (hashTarget === 'top') {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        } else if (POLICY_SLUGS.has(hashTarget)) {
          window.dispatchEvent(new CustomEvent('sgrcr-select-policy', { detail: hashTarget }));
          document.getElementById('policies')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else {
          document.getElementById(hashTarget)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
    };

    window.addEventListener('hashchange', handleHashChange);

    const handlePopState = () => {
      const nextParams = new URLSearchParams(window.location.search);
      const nextArticle = nextParams.get('article');
      if (nextArticle) {
        const foundArticle = ARTICLES.find(
          (a) => a.id === nextArticle || String(a.articleNumber) === nextArticle
        );
        if (foundArticle) {
          setSelectedArticle(foundArticle);
          setCurrentView('article');
          return;
        }
      }
      if (nextParams.get('view') === 'archive' || nextParams.get('tab') === 'archive') {
        setSelectedArticle(null);
        setCurrentView('archive');
        return;
      }
      if (
        nextParams.get('view') === 'notifications' ||
        nextParams.get('tab') === 'notifications' ||
        nextParams.get('tab') === 'cfp' ||
        nextParams.get('view') === 'cfp'
      ) {
        setSelectedArticle(null);
        setCurrentView('notifications');
        return;
      }
      setSelectedArticle(null);
      setCurrentView('main');
    };

    window.addEventListener('popstate', handlePopState);

    const cleanupListeners = () => {
      window.removeEventListener('hashchange', handleHashChange);
      window.removeEventListener('popstate', handlePopState);
    };

    const articleParam = params.get('article');
    if (articleParam) {
      const found = ARTICLES.find(
        (a) => a.id === articleParam || String(a.articleNumber) === articleParam
      );
      if (found) {
        setSelectedArticle(found);
        setCurrentView('article');
        return cleanupListeners;
      }
    }
    if (params.get('view') === 'archive' || params.get('tab') === 'archive') {
      setCurrentView('archive');
      return cleanupListeners;
    }
    if (
      params.get('view') === 'notifications' ||
      params.get('tab') === 'notifications' ||
      params.get('tab') === 'cfp' ||
      params.get('view') === 'cfp' ||
      initialHash === 'notifications' ||
      initialHash === 'call-for-papers'
    ) {
      setCurrentView('notifications');
      return cleanupListeners;
    }
    if (params.get('modal') === 'submissions' || params.get('view') === 'submissions') {
      setIsSubmissionsModalOpen(true);
    }

    if (initialHash) {
      setTimeout(() => {
        if (initialHash === 'top') {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        } else if (initialHash === 'notifications' || initialHash === 'call-for-papers') {
          setCurrentView('notifications');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        } else if (POLICY_SLUGS.has(initialHash)) {
          window.dispatchEvent(new CustomEvent('sgrcr-select-policy', { detail: initialHash }));
          document.getElementById('policies')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else {
          document.getElementById(initialHash)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }, 100);
    }

    return cleanupListeners;
  }, []);

  useEffect(() => {
    const handleOpenNotif = () => {
      setSelectedArticle(null);
      setCurrentView('notifications');
      cleanAddressBarUrl(['article']);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    window.addEventListener('sgrcr-open-notifications', handleOpenNotif);
    return () => window.removeEventListener('sgrcr-open-notifications', handleOpenNotif);
  }, []);

  useEffect(() => {
    const handleSectionNav = (e: Event) => {
      const sectionId = (e as CustomEvent<string>).detail;
      cleanAddressBarUrl(['article', 'view', 'tab']);
      if (sectionId === 'notifications' || sectionId === 'call-for-papers') {
        setSelectedArticle(null);
        setCurrentView('notifications');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      if (currentView !== 'main') {
        setSelectedArticle(null);
        setCurrentView('main');
        setPendingScrollTarget(sectionId || 'top');
      }
    };
    window.addEventListener('sgrcr-navigate-section', handleSectionNav);
    return () => window.removeEventListener('sgrcr-navigate-section', handleSectionNav);
  }, [currentView]);

  useEffect(() => {
    if (currentView === 'main' && pendingScrollTarget) {
      const targetId = pendingScrollTarget;
      setPendingScrollTarget(null);
      setTimeout(() => {
        if (targetId === 'top') {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        } else if (POLICY_SLUGS.has(targetId)) {
          window.dispatchEvent(new CustomEvent('sgrcr-select-policy', { detail: targetId }));
          document.getElementById('policies')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else {
          document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }, 60);
    }
  }, [currentView, pendingScrollTarget]);

  const handleOpenArticlePage = (article: Article) => {
    setSelectedArticle(article);
    setCurrentView('article');
    try {
      const url = new URL(window.location.href);
      url.hash = '';
      url.searchParams.set('article', article.id);
      window.history.pushState({}, '', url.pathname + url.search);
    } catch {
      // Ignored if history API restricted
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleBackFromArticle = () => {
    setSelectedArticle(null);
    setCurrentView('main');
    cleanAddressBarUrl(['article']);
  };

  const handleOpenArticleArchive = () => {
    setCurrentView('archive');
    cleanAddressBarUrl(['article']);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenNotifications = () => {
    setSelectedArticle(null);
    setCurrentView('notifications');
    cleanAddressBarUrl(['article']);
    try {
      const url = new URL(window.location.href);
      url.hash = '';
      url.searchParams.set('tab', 'notifications');
      window.history.pushState({}, '', url.pathname + url.search);
    } catch {
      // Ignored
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleBackToMain = () => {
    setSelectedArticle(null);
    setCurrentView('main');
    cleanAddressBarUrl(['article', 'view', 'tab']);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenSubmitManuscript = () => {
    setSelectedArticle(null);
    setCurrentView('main');
    cleanAddressBarUrl(['article', 'view', 'tab']);
    setPendingScrollTarget('submit-manuscript');
  };

  return (
    <div className="w-full bg-[#ffffff] text-[#1f0707] min-h-screen transition-colors duration-200 overflow-x-hidden">
      {currentView === 'article' && selectedArticle ? (
        <div className="flex flex-col min-h-screen w-full max-w-full overflow-x-hidden">
          <ArticleDetailView
            article={selectedArticle}
            onBack={handleBackFromArticle}
            onSelectArticle={handleOpenArticlePage}
          />
          <Footer
            onOpenArticleArchive={handleOpenArticleArchive}
            onOpenSubmissionsLog={() => setIsSubmissionsModalOpen(true)}
            onOpenNotifications={handleOpenNotifications}
          />
        </div>
      ) : currentView === 'archive' ? (
        <ArticleArchiveView
          onBackToMain={handleBackToMain}
          onOpenArticlePage={handleOpenArticlePage}
        />
      ) : currentView === 'notifications' ? (
        <div className="flex flex-col min-h-screen w-full max-w-full overflow-x-hidden">
          <Navbar
            onOpenArticleArchive={handleOpenArticleArchive}
            onOpenSubmissionsLog={() => setIsSubmissionsModalOpen(true)}
            onOpenNotifications={handleOpenNotifications}
          />
          <NotificationsView
            onBackToMain={handleBackToMain}
            onOpenSubmissionsModal={handleOpenSubmitManuscript}
          />
          <Footer
            onOpenArticleArchive={handleOpenArticleArchive}
            onOpenSubmissionsLog={() => setIsSubmissionsModalOpen(true)}
            onOpenNotifications={handleOpenNotifications}
          />
          <EditorialSubmissionsModal
            isOpen={isSubmissionsModalOpen}
            onClose={() => setIsSubmissionsModalOpen(false)}
          />
        </div>
      ) : (
        <div className="flex flex-col min-h-screen w-full max-w-full overflow-x-hidden">
          <CookieBanner />
          <Navbar
            onOpenArticleArchive={handleOpenArticleArchive}
            onOpenSubmissionsLog={() => setIsSubmissionsModalOpen(true)}
            onOpenNotifications={handleOpenNotifications}
          />
          <main className="flex-1 w-full max-w-full overflow-x-hidden">
            <Hero
              onOpenArticleArchive={handleOpenArticleArchive}
              onOpenNotifications={handleOpenNotifications}
            />
            <IndexingPartners />
            <AboutSection />
            <JournalMetadataSection />
            <AuthorGuidelinesSection onOpenSubmissionsLog={() => setIsSubmissionsModalOpen(true)} />
            <EditorialBoardSection />
            <PoliciesSection />
            <IssnSection />
            <ArchivesSection
              onOpenArchives={handleOpenArticleArchive}
              onOpenArticlePage={handleOpenArticlePage}
            />
            <ContactSection />
          </main>
          <Footer
            onOpenArticleArchive={handleOpenArticleArchive}
            onOpenSubmissionsLog={() => setIsSubmissionsModalOpen(true)}
            onOpenNotifications={handleOpenNotifications}
          />

          <EditorialSubmissionsModal
            isOpen={isSubmissionsModalOpen}
            onClose={() => setIsSubmissionsModalOpen(false)}
          />
        </div>
      )}
    </div>
  );
}
