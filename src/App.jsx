import { useEffect, useRef, useState } from 'react';
import { supabase } from './lib/supabase';
import * as api from './lib/api';
import { useI18n } from './lib/i18n';
import { resolveFunctionError } from './lib/functionError';
import AlbumsPanel from './components/AlbumsPanel';
import PreviewEditor from './components/PreviewEditor';
import BrandMark from './components/BrandMark';
import Modal from './components/Modal';
import BackButton from './components/BackButton';
import PasswordInput from './components/PasswordInput';

const REFERENCE_DISPLAY_COUNT = 8;
const SEEN_REFERENCE_IDS_CAP = 80;
const THEME_STORAGE_KEY = 'kadrix.theme';
const NOTIFICATIONS_STORAGE_KEY = 'kadrix.notificationsEnabled';

const sidebarItems = ['home', 'photos', 'generations', 'favorites', 'profile'];

const fallbackReferenceCards = [
  {
    id: 'dark-luxury',
    title: 'Dark luxury',
    caption: 'Премиальный noir с холодной подсветкой',
    accent: '#e3c088',
  },
  {
    id: 'cinematic',
    title: 'Cinematic contrast',
    caption: 'Сильные тени и драматический свет',
    accent: '#b6a4ff',
  },
  {
    id: 'neon',
    title: 'Neon minimal',
    caption: 'Глубокий фон и аккуратный неоновый акцент',
    accent: '#7fe6da',
  },
];

const GENERATION_COST_TOKENS = 1;

const pluralizeRuTokens = (count) => {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return 'токен';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return 'токена';
  return 'токенов';
};

const formatTokens = (count, lang) => (
  lang === 'ru' ? `${count} ${pluralizeRuTokens(count)}` : `${count} ${count === 1 ? 'token' : 'tokens'}`
);

const formatDuration = (seconds) => {
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const restMinutes = minutes % 60;
  return hours ? `${hours} ч ${restMinutes} мин` : `${minutes} мин`;
};

function App() {
  const { t, lang, setLang } = useI18n();
  const locale = lang === 'en' ? 'en-US' : 'ru-RU';

  const [view, setView] = useState('login');
  const [activeTab, setActiveTab] = useState('home');
  const [selectedReference, setSelectedReference] = useState(fallbackReferenceCards[0]);
  const [referenceCards, setReferenceCards] = useState(fallbackReferenceCards);
  const [isLoadingReferences, setIsLoadingReferences] = useState(false);
  const [referencesError, setReferencesError] = useState('');
  const [referencesUpdatedAt, setReferencesUpdatedAt] = useState(null);
  const [freshReferenceCount, setFreshReferenceCount] = useState(null);
  const [form, setForm] = useState({ email: '', password: '', confirmPassword: '' });
  const [authError, setAuthError] = useState('');
  const [authNotice, setAuthNotice] = useState('');
  const [userEmail, setUserEmail] = useState('');
  const [showEditor, setShowEditor] = useState(false);
  const [generations, setGenerations] = useState([]);
  const [isLoadingGenerations, setIsLoadingGenerations] = useState(false);
  const [generationsError, setGenerationsError] = useState('');
  const [generationThumbs, setGenerationThumbs] = useState({});
  const [favoriteGenerationIds, setFavoriteGenerationIds] = useState(() => new Set());
  const [favoriteRows, setFavoriteRows] = useState([]);
  const [isLoadingFavorites, setIsLoadingFavorites] = useState(false);
  const [favoritesError, setFavoritesError] = useState('');
  const [profile, setProfile] = useState(null);
  const [isLoadingProfile, setIsLoadingProfile] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [balanceTokens, setBalanceTokens] = useState(null);
  const [displayNameInput, setDisplayNameInput] = useState('');
  const [nameSaveState, setNameSaveState] = useState({ error: '', success: '' });
  const [passwordForm, setPasswordForm] = useState({ next: '', confirm: '' });
  const [passwordSaveState, setPasswordSaveState] = useState({ error: '', success: '' });
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [avatarSaveState, setAvatarSaveState] = useState({ error: '', success: '' });
  const seenReferenceIds = useRef([]);
  const avatarFileInputRef = useRef(null);

  const [theme, setTheme] = useState(() => (
    typeof window !== 'undefined' && localStorage.getItem(THEME_STORAGE_KEY) === 'light' ? 'light' : 'dark'
  ));
  const [notificationsEnabled, setNotificationsEnabled] = useState(() => (
    typeof window !== 'undefined' && localStorage.getItem(NOTIFICATIONS_STORAGE_KEY) === 'true'
  ));
  const [notificationsBlocked, setNotificationsBlocked] = useState(false);
  const [cacheCleared, setCacheCleared] = useState(false);

  const [showProfilePopover, setShowProfilePopover] = useState(false);
  const [showTariffsModal, setShowTariffsModal] = useState(false);
  const [donateNotice, setDonateNotice] = useState('');
  const profilePopoverRef = useRef(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  }, [theme]);

  useEffect(() => {
    if (!showProfilePopover) return undefined;
    const handleClickOutside = (event) => {
      if (profilePopoverRef.current && !profilePopoverRef.current.contains(event.target)) {
        setShowProfilePopover(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showProfilePopover]);

  useEffect(() => {
    const loadSession = async () => {
      if (!supabase) return;

      const { data } = await supabase.auth.getSession();
      if (data.session) {
        setUserEmail(data.session.user.email || '');
        setView('dashboard');
        loadYoutubeReferences();
        loadGenerations();
        loadBalance();
      }
    };

    loadSession();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadYoutubeReferences = async () => {
    if (!supabase || isLoadingReferences) return;

    setIsLoadingReferences(true);
    setReferencesError('');

    const { data, error } = await supabase.functions.invoke('youtube-references', {
      body: { regionCode: 'US', excludeIds: seenReferenceIds.current },
    });

    setIsLoadingReferences(false);

    if (error) {
      setReferencesError(await resolveFunctionError(error, t('referencesPanel.error')));
      return;
    }

    if (!data?.references?.length) {
      setReferencesError(t('referencesPanel.error'));
      return;
    }

    const pool = data.references.slice(0, REFERENCE_DISPLAY_COUNT);

    seenReferenceIds.current = [...seenReferenceIds.current, ...pool.map((reference) => reference.id)]
      .slice(-SEEN_REFERENCE_IDS_CAP);

    const nextReferences = pool.map((reference) => ({
      ...reference,
      caption: `${reference.channelTitle} · ${formatDuration(reference.durationSeconds)} · ${new Intl.NumberFormat(locale, { notation: 'compact' }).format(reference.viewCount)}`,
      accent: '#b6a4ff',
    }));

    setReferenceCards(nextReferences);
    setSelectedReference((current) => nextReferences.find((item) => item.id === current?.id) || nextReferences[0]);
    setFreshReferenceCount(data.freshCount ?? pool.length);
    setReferencesUpdatedAt(data.refreshedAt ? new Date(data.refreshedAt) : new Date());
  };

  const loadGenerations = async () => {
    if (!supabase) return;
    setIsLoadingGenerations(true);
    setGenerationsError('');
    try {
      const rows = await api.listGenerations();
      setGenerations(rows);
      const missing = rows.filter((row) => row.result_image_urls?.[0] && !generationThumbs[row.id]);
      if (missing.length > 0) {
        const entries = await Promise.all(
          missing.map(async (row) => [row.id, await api.getSignedGenerationUrl(row.result_image_urls[0])]),
        );
        setGenerationThumbs((current) => ({ ...current, ...Object.fromEntries(entries) }));
      }
    } catch (err) {
      setGenerationsError(err.message || t('generationsPanel.loadError'));
    } finally {
      setIsLoadingGenerations(false);
    }
  };

  const loadFavorites = async () => {
    if (!supabase) return;
    setIsLoadingFavorites(true);
    setFavoritesError('');
    try {
      const rows = await api.listFavorites();
      setFavoriteRows(rows);
      setFavoriteGenerationIds(new Set(rows.map((row) => row.generation_id)));
      const missing = rows.filter((row) => row.generations?.result_image_urls?.[0] && !generationThumbs[row.generation_id]);
      if (missing.length > 0) {
        const entries = await Promise.all(
          missing.map(async (row) => [row.generation_id, await api.getSignedGenerationUrl(row.generations.result_image_urls[0])]),
        );
        setGenerationThumbs((current) => ({ ...current, ...Object.fromEntries(entries) }));
      }
    } catch (err) {
      setFavoritesError(err.message || t('favoritesPanel.error'));
    } finally {
      setIsLoadingFavorites(false);
    }
  };

  const loadBalance = async () => {
    if (!supabase) return;
    try {
      setBalanceTokens(await api.getBalanceTokens());
    } catch {
      // Non-fatal: balance just won't show until the next successful load.
    }
  };

  const loadProfile = async () => {
    if (!supabase) return;
    setIsLoadingProfile(true);
    setProfileError('');
    try {
      const { data: authData } = await supabase.auth.getUser();
      const row = await api.getProfile();
      const nextProfile = {
        email: authData.user?.email || '',
        createdAt: authData.user?.created_at || null,
        fullName: row?.full_name || '',
        avatarUrl: row?.avatar_url || '',
      };
      setProfile(nextProfile);
      setDisplayNameInput(nextProfile.fullName);
    } catch (err) {
      setProfileError(err.message || t('profile.loadError'));
    } finally {
      setIsLoadingProfile(false);
    }
  };

  const handleSaveDisplayName = async (event) => {
    event.preventDefault();
    setNameSaveState({ error: '', success: '' });
    try {
      await api.updateProfileName(displayNameInput.trim());
      setProfile((current) => (current ? { ...current, fullName: displayNameInput.trim() } : current));
      setNameSaveState({ error: '', success: t('settings.nameCard.saved') });
    } catch (err) {
      setNameSaveState({ error: err.message || t('settings.nameCard.error'), success: '' });
    }
  };

  const handleAvatarFileSelected = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setIsUploadingAvatar(true);
    setAvatarSaveState({ error: '', success: '' });
    try {
      const avatarUrl = await api.uploadAvatar(file);
      setProfile((current) => (current ? { ...current, avatarUrl } : current));
      setAvatarSaveState({ error: '', success: t('settings.avatarCard.saved') });
    } catch (err) {
      setAvatarSaveState({ error: err.message || t('settings.avatarCard.error'), success: '' });
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  const handleChangePassword = async (event) => {
    event.preventDefault();
    setPasswordSaveState({ error: '', success: '' });

    if (passwordForm.next.length < 6) {
      setPasswordSaveState({ error: t('settings.passwordCard.errorLength'), success: '' });
      return;
    }

    if (passwordForm.next !== passwordForm.confirm) {
      setPasswordSaveState({ error: t('settings.passwordCard.errorMismatch'), success: '' });
      return;
    }

    try {
      await api.updatePassword(passwordForm.next);
      setPasswordForm({ next: '', confirm: '' });
      setPasswordSaveState({ error: '', success: t('settings.passwordCard.saved') });
    } catch (err) {
      setPasswordSaveState({ error: err.message || t('settings.passwordCard.error'), success: '' });
    }
  };

  const handleToggleNotifications = async (event) => {
    const next = event.target.checked;
    if (next) {
      if (typeof Notification === 'undefined') {
        setNotificationsBlocked(true);
        return;
      }
      const permission = Notification.permission === 'granted'
        ? 'granted'
        : await Notification.requestPermission();
      if (permission !== 'granted') {
        setNotificationsBlocked(true);
        setNotificationsEnabled(false);
        localStorage.setItem(NOTIFICATIONS_STORAGE_KEY, 'false');
        return;
      }
    }
    setNotificationsBlocked(false);
    setNotificationsEnabled(next);
    localStorage.setItem(NOTIFICATIONS_STORAGE_KEY, String(next));
  };

  const handleClearCache = () => {
    setGenerationThumbs({});
    setCacheCleared(true);
    setTimeout(() => setCacheCleared(false), 2500);
  };

  const openDashboard = () => {
    setView('dashboard');
    setActiveTab('home');
  };

  const handleAuthSubmit = async (event) => {
    event.preventDefault();
    setAuthError('');
    setAuthNotice('');

    if (!supabase) {
      setAuthError(t('auth.configMissing'));
      return;
    }

    const { email, password, confirmPassword } = form;
    const isRegister = view === 'register';
    const isForgot = view === 'forgot';

    if (isForgot) {
      const { error } = await supabase.auth.resetPasswordForEmail(email || form.email, {
        redirectTo: `${window.location.origin}/reset-password`,
      });

      if (error) {
        setAuthError(error.message);
        return;
      }

      setAuthNotice(t('auth.resetSent'));
      setView('login');
      return;
    }

    if (isRegister) {
      if (!email.trim() || password.length < 6) {
        setAuthError(t('auth.registerHint'));
        return;
      }

      if (password !== confirmPassword) {
        setAuthError(t('auth.passwordMismatch'));
        return;
      }

      const { data, error } = await supabase.auth.signUp({
        email: email.trim().toLowerCase(),
        password,
      });

      if (error) {
        setAuthError(error.message);
        return;
      }

      if (!data.session) {
        setAuthError(t('auth.confirmEmail'));
        setView('login');
        return;
      }

      setUserEmail(data.user?.email || email);
      openDashboard();
      loadYoutubeReferences();
      loadGenerations();
      loadBalance();
      return;
    }

    const { data, error } = await supabase.auth.signInWithPassword({ email, password });

    if (error) {
      setAuthError(error.message);
      return;
    }

    if (data.user) {
      setUserEmail(data.user.email || email);
    }

    openDashboard();
    loadYoutubeReferences();
    loadGenerations();
    loadBalance();
  };

  const handleLogout = async () => {
    if (supabase) await supabase.auth.signOut();
    setUserEmail('');
    setView('login');
    setShowProfilePopover(false);
  };

  const toggleFavorite = async (generationId) => {
    const isCurrentlyFavorite = favoriteGenerationIds.has(generationId);
    try {
      if (isCurrentlyFavorite) {
        await api.removeFavorite(generationId);
      } else {
        await api.addFavorite(generationId);
      }
      setFavoriteGenerationIds((current) => {
        const next = new Set(current);
        if (isCurrentlyFavorite) next.delete(generationId); else next.add(generationId);
        return next;
      });
      if (activeTab === 'favorites') loadFavorites();
    } catch (err) {
      setFavoritesError(err.message || t('favoritesPanel.error'));
    }
  };

  const handleTabChange = (tab) => {
    setActiveTab(tab);
    if (tab === 'generations' && generations.length === 0) loadGenerations();
    if (tab === 'favorites') loadFavorites();
    if (tab === 'profile') {
      loadProfile();
      if (generations.length === 0) loadGenerations();
      loadFavorites();
      loadBalance();
    }
  };

  const renderAuthScreen = () => {
    const isRegister = view === 'register';
    const isForgot = view === 'forgot';

    return (
      <div className="auth-screen">
        <div className="auth-card">
          {(isRegister || isForgot) && (
            <BackButton
              className="auth-back-btn"
              label={t('auth.back')}
              onClick={() => {
                setAuthError('');
                setAuthNotice('');
                setView('login');
              }}
            />
          )}

          <div className="brand-block auth-brand">
            <BrandMark />
            <div>
              <p className="eyebrow">{t('brand.tagline')}</p>
              <h1>{t('brand.name')}</h1>
            </div>
          </div>

          <h2>{isForgot ? t('auth.forgotTitle') : isRegister ? t('auth.registerTitle') : t('auth.loginTitle')}</h2>

          <form className="auth-form" onSubmit={handleAuthSubmit}>
            {!isForgot && (
              <label>
                <span>{t('auth.email')}</span>
                <input
                  type="email"
                  value={form.email}
                  onChange={(event) => setForm({ ...form, email: event.target.value })}
                  placeholder="you@example.com"
                />
              </label>
            )}

            {!isForgot && (
              <label>
                <span>{t('auth.password')}</span>
                <PasswordInput
                  value={form.password}
                  onChange={(event) => setForm({ ...form, password: event.target.value })}
                  placeholder="••••••••"
                  autoComplete={isRegister ? 'new-password' : 'current-password'}
                />
              </label>
            )}

            {isRegister && (
              <label>
                <span>{t('auth.confirmPassword')}</span>
                <PasswordInput
                  value={form.confirmPassword}
                  onChange={(event) => setForm({ ...form, confirmPassword: event.target.value })}
                  placeholder="••••••••"
                  autoComplete="new-password"
                />
              </label>
            )}

            {isForgot && (
              <label>
                <span>{t('auth.forgotEmail')}</span>
                <input
                  type="email"
                  value={form.email}
                  onChange={(event) => setForm({ ...form, email: event.target.value })}
                  placeholder="you@example.com"
                />
              </label>
            )}

            {authNotice && <p className="auth-notice">{authNotice}</p>}
            {authError && <p className="auth-error">{authError}</p>}

            <button type="submit" className="primary-btn auth-submit">
              {isForgot ? t('auth.sendCode') : isRegister ? t('auth.register') : t('auth.login')}
            </button>
          </form>

          <div className="auth-links">
            {!isForgot && (
              <button
                type="button"
                className="link-btn"
                onClick={() => {
                  setAuthError('');
                  setAuthNotice('');
                  setView('forgot');
                }}
              >
                {t('auth.forgotLink')}
              </button>
            )}

            <button
              type="button"
              className="link-btn"
              onClick={() => {
                setAuthError('');
                setAuthNotice('');
                setView(isRegister ? 'login' : isForgot ? 'login' : 'register');
              }}
            >
              {isForgot ? t('auth.backToLogin') : isRegister ? t('auth.haveAccount') : t('auth.noAccount')}
            </button>
          </div>
        </div>
      </div>
    );
  };

  const statusLabel = (status) => t(`generationsPanel.status.${status}`) || status;

  const renderDashboard = () => {
    return (
      <div className="app-shell">
        <aside className="sidebar">
          <div className="brand-block">
            <BrandMark />
            <div>
              <p className="eyebrow">{t('brand.tagline')}</p>
              <h1>{t('brand.name')}</h1>
            </div>
          </div>

          <nav className="nav">
            {sidebarItems.map((item) => (
              <button
                key={item}
                className={item === activeTab ? 'nav-item active' : 'nav-item'}
                onClick={() => handleTabChange(item)}
              >
                {t(`nav.${item}`)}
              </button>
            ))}
          </nav>

          <div className="profile-mini-wrap" ref={profilePopoverRef}>
            <button
              type="button"
              className="profile-mini"
              onClick={() => setShowProfilePopover((current) => !current)}
              aria-expanded={showProfilePopover}
            >
              <div
                className={profile?.avatarUrl ? 'avatar has-image' : 'avatar'}
                style={profile?.avatarUrl ? { backgroundImage: `url(${profile.avatarUrl})` } : undefined}
              >
                {!profile?.avatarUrl && (userEmail || '?').charAt(0).toUpperCase()}
              </div>
              <div>
                <strong>{userEmail || t('profileMini.guestEmail')}</strong>
                <span>{t('profileMini.label')}</span>
              </div>
            </button>

            {showProfilePopover && (
              <div className="profile-popover">
                <div className="profile-popover-email">{userEmail || t('profileMini.guestEmail')}</div>
                <button
                  type="button"
                  className="profile-popover-item"
                  onClick={() => {
                    handleTabChange('profile');
                    setShowProfilePopover(false);
                  }}
                >
                  {t('profilePopover.settings')}
                </button>
                <button
                  type="button"
                  className="profile-popover-item"
                  onClick={() => {
                    setShowTariffsModal(true);
                    setShowProfilePopover(false);
                    loadBalance();
                  }}
                >
                  {t('profilePopover.tariffs')}
                </button>
                <button type="button" className="profile-popover-item danger" onClick={handleLogout}>
                  {t('profilePopover.logout')}
                </button>
              </div>
            )}
          </div>
        </aside>

        <main className="main-panel">
          <header className="topbar">
            <div>
              <p className="eyebrow">{t('brand.name')} Studio</p>
              <h2>{activeTab === 'home' ? t('topbar.title.home') : t(`nav.${activeTab}`)}</h2>
            </div>
            <div className="topbar-actions">
              {balanceTokens != null && (
                <button
                  type="button"
                  className="ghost-btn small-btn"
                  onClick={() => { setShowTariffsModal(true); loadBalance(); }}
                >
                  {t('topbar.balance', { amount: formatTokens(balanceTokens, lang) })}
                </button>
              )}
              <button className="primary-btn" onClick={() => setShowEditor(true)}>
                {t('topbar.createButton')}
              </button>
            </div>
          </header>

          {activeTab === 'home' && (
            <>
              <section className="hero-card">
                <div>
                  <p className="eyebrow">{t('hero.eyebrow')}</p>
                  <h3>{t('hero.title')}</h3>
                  <p>{t('hero.body')}</p>
                </div>
                <button className="ghost-btn" onClick={() => setShowEditor(true)}>
                  {t('hero.open')}
                </button>
              </section>

              <section className="stats-strip">
                <div className="stat-card">
                  <strong>{generations.length}</strong>
                  <span>{t('stats.generations')}</span>
                </div>
                <div className="stat-card">
                  <strong>{favoriteGenerationIds.size}</strong>
                  <span>{t('stats.favorites')}</span>
                </div>
                <div className="stat-card">
                  <strong>{referenceCards.length}</strong>
                  <span>{t('stats.referencesNow')}</span>
                </div>
                <div className="stat-card">
                  <strong>{freshReferenceCount ?? '—'}</strong>
                  <span>{t('stats.freshReferences')}</span>
                </div>
              </section>

              <section className="panel-grid">
                <div className="panel">
                  <div className="panel-header">
                    <h3>{t('referencesPanel.title')}</h3>
                    <button className="link-btn" type="button" onClick={loadYoutubeReferences} disabled={isLoadingReferences}>
                      {isLoadingReferences ? t('referencesPanel.loading') : t('referencesPanel.refresh')}
                    </button>
                  </div>

                  {referencesError && <p className="auth-error">{referencesError}</p>}
                  {referencesUpdatedAt && !referencesError && (
                    <p className="references-updated">
                      {freshReferenceCount != null && <span className="pill">{freshReferenceCount} {t('referencesPanel.fresh')}</span>}
                      {t('referencesPanel.updatedAt')} {referencesUpdatedAt.toLocaleTimeString(locale, {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </p>
                  )}

                  <div className="reference-list">
                    {referenceCards.map((card) => (
                      <a
                        key={card.id}
                        className={selectedReference.id === card.id ? 'reference-card selected' : 'reference-card'}
                        onClick={() => setSelectedReference(card)}
                        href={card.videoUrl || undefined}
                        target={card.videoUrl ? '_blank' : undefined}
                        rel={card.videoUrl ? 'noreferrer' : undefined}
                      >
                        <div
                          className="reference-preview"
                          style={card.thumbnailUrl ? { backgroundImage: `url(${card.thumbnailUrl})` } : { background: `linear-gradient(135deg, #0b0d12 0%, ${card.accent} 100%)` }}
                        />
                        <div>
                          <h4>{card.title}</h4>
                          <p>{card.caption}</p>
                        </div>
                      </a>
                    ))}
                  </div>
                </div>

                <div className="panel">
                  <div className="panel-header">
                    <h3>{t('generationsPanel.title')}</h3>
                    <button className="link-btn" type="button" onClick={() => handleTabChange('generations')}>{t('generationsPanel.all')}</button>
                  </div>

                  <div className="mini-list">
                    {isLoadingGenerations && <p className="popup-empty">{t('generationsPanel.loading')}</p>}
                    {!isLoadingGenerations && generations.length === 0 && (
                      <p className="popup-empty">{t('generationsPanel.empty')}</p>
                    )}
                    {generations.slice(0, 5).map((item) => (
                      <div key={item.id} className="mini-item">
                        <div
                          className="mini-thumb"
                          style={generationThumbs[item.id] ? { backgroundImage: `url(${generationThumbs[item.id]})`, backgroundSize: 'cover', backgroundPosition: 'center' } : undefined}
                        />
                        <div>
                          <strong>{new Date(item.created_at).toLocaleDateString(locale)}</strong>
                          <span>{statusLabel(item.status)}</span>
                        </div>
                        <em>{item.text_overlay || t('generationsPanel.noText')}</em>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            </>
          )}

          {activeTab === 'generations' && (
            <section className="panel">
              <div className="panel-header">
                <h3>{t('myGenerations.title')}</h3>
                <button className="primary-btn small-btn" type="button" onClick={() => setShowEditor(true)}>{t('myGenerations.newButton')}</button>
              </div>

              {generationsError && <p className="auth-error">{generationsError}</p>}
              {isLoadingGenerations && <p className="popup-empty">{t('myGenerations.loading')}</p>}
              {!isLoadingGenerations && generations.length === 0 && <p className="popup-empty">{t('myGenerations.empty')}</p>}

              <div className="mini-list">
                {generations.map((item) => (
                  <div key={item.id} className="mini-item">
                    <div
                      className="mini-thumb"
                      style={generationThumbs[item.id] ? { backgroundImage: `url(${generationThumbs[item.id]})`, backgroundSize: 'cover', backgroundPosition: 'center' } : undefined}
                    />
                    <div>
                      <strong>{new Date(item.created_at).toLocaleDateString(locale)}</strong>
                      <span>{statusLabel(item.status)}</span>
                    </div>
                    <em>{item.text_overlay || t('generationsPanel.noText')}</em>
                    <button className="favorite-button" type="button" onClick={() => toggleFavorite(item.id)}>
                      {favoriteGenerationIds.has(item.id) ? '★' : '☆'}
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {activeTab === 'photos' && <AlbumsPanel />}

          {activeTab === 'favorites' && (
            <section className="panel">
              <div className="panel-header">
                <h3>{t('favoritesPanel.title')}</h3>
              </div>

              {favoritesError && <p className="auth-error">{favoritesError}</p>}
              {isLoadingFavorites && <p className="popup-empty">{t('favoritesPanel.loading')}</p>}
              {!isLoadingFavorites && favoriteRows.length === 0 && <p className="popup-empty">{t('favoritesPanel.empty')}</p>}

              <div className="mini-list">
                {favoriteRows.map((row) => (
                  <div key={row.id} className="mini-item favorite-item">
                    <div
                      className="mini-thumb"
                      style={generationThumbs[row.generation_id] ? { backgroundImage: `url(${generationThumbs[row.generation_id]})`, backgroundSize: 'cover', backgroundPosition: 'center' } : undefined}
                    />
                    <div>
                      <strong>{new Date(row.generations.created_at).toLocaleDateString(locale)}</strong>
                      <span>{statusLabel(row.generations.status)}</span>
                    </div>
                    <em>{row.generations.text_overlay || t('generationsPanel.noText')}</em>
                    <button className="favorite-button" type="button" onClick={() => toggleFavorite(row.generation_id)}>
                      {favoriteGenerationIds.has(row.generation_id) ? '★' : '☆'}
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {activeTab === 'profile' && (
            <section className="panel profile-panel">
              {profileError && <p className="auth-error">{profileError}</p>}
              {isLoadingProfile && !profile && <p className="popup-empty">{t('profile.loading')}</p>}

              <div className="profile-card">
                <div className="avatar-upload-wrap">
                  <div
                    className={profile?.avatarUrl ? 'avatar large-avatar has-image' : 'avatar large-avatar'}
                    style={profile?.avatarUrl ? { backgroundImage: `url(${profile.avatarUrl})` } : undefined}
                  >
                    {!profile?.avatarUrl && (profile?.fullName || profile?.email || userEmail || '?').charAt(0).toUpperCase()}
                  </div>
                  <button
                    type="button"
                    className="avatar-upload-btn"
                    onClick={() => avatarFileInputRef.current?.click()}
                    disabled={isUploadingAvatar}
                    aria-label={t('settings.avatarCard.change')}
                  >
                    {isUploadingAvatar ? (
                      <span className="avatar-upload-spinner" />
                    ) : (
                      <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                        <path d="M6 6.5 8 3.5h4l2 3h2.5A1.5 1.5 0 0 1 18 8v7A1.5 1.5 0 0 1 16.5 16.5h-13A1.5 1.5 0 0 1 2 15V8a1.5 1.5 0 0 1 1.5-1.5H6Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
                        <circle cx="10" cy="11" r="3" stroke="currentColor" strokeWidth="1.4" />
                      </svg>
                    )}
                  </button>
                  <input
                    ref={avatarFileInputRef}
                    type="file"
                    accept="image/*"
                    hidden
                    onChange={handleAvatarFileSelected}
                  />
                </div>
                <div>
                  <h3>{profile?.fullName || t('profile.noName')}</h3>
                  <p>{profile?.email || userEmail}</p>
                  <p>
                    {t('profile.registeredAt')}: {profile?.createdAt
                      ? new Date(profile.createdAt).toLocaleDateString(locale)
                      : '—'}
                  </p>
                  {avatarSaveState.error && <p className="settings-feedback error">{avatarSaveState.error}</p>}
                  {avatarSaveState.success && <p className="settings-feedback success">{avatarSaveState.success}</p>}
                </div>
              </div>

              <div className="stats-strip">
                <div className="stat-card">
                  <strong>{generations.length}</strong>
                  <span>{t('stats.generations')}</span>
                </div>
                <div className="stat-card">
                  <strong>{favoriteGenerationIds.size}</strong>
                  <span>{t('stats.favorites')}</span>
                </div>
                <div className="stat-card">
                  <strong>{balanceTokens ?? '—'}</strong>
                  <span>{t('tariffs.balanceLabel')}</span>
                </div>
              </div>

              <div className="settings-grid">
                <div className="settings-card">
                  <h4>{t('settings.nameCard.title')}</h4>
                  <p>{t('settings.nameCard.desc')}</p>
                  <form onSubmit={handleSaveDisplayName}>
                    <input
                      type="text"
                      value={displayNameInput}
                      onChange={(event) => setDisplayNameInput(event.target.value)}
                      placeholder={t('settings.nameCard.placeholder')}
                    />
                    {nameSaveState.error && <p className="settings-feedback error">{nameSaveState.error}</p>}
                    {nameSaveState.success && <p className="settings-feedback success">{nameSaveState.success}</p>}
                    <button className="primary-btn small-btn" type="submit">{t('settings.nameCard.save')}</button>
                  </form>
                </div>

                <div className="settings-card">
                  <h4>{t('settings.passwordCard.title')}</h4>
                  <p>{t('settings.passwordCard.desc')}</p>
                  <form onSubmit={handleChangePassword}>
                    <PasswordInput
                      value={passwordForm.next}
                      onChange={(event) => setPasswordForm({ ...passwordForm, next: event.target.value })}
                      placeholder={t('settings.passwordCard.placeholderNext')}
                      autoComplete="new-password"
                    />
                    <PasswordInput
                      value={passwordForm.confirm}
                      onChange={(event) => setPasswordForm({ ...passwordForm, confirm: event.target.value })}
                      placeholder={t('settings.passwordCard.placeholderConfirm')}
                      autoComplete="new-password"
                    />
                    {passwordSaveState.error && <p className="settings-feedback error">{passwordSaveState.error}</p>}
                    {passwordSaveState.success && <p className="settings-feedback success">{passwordSaveState.success}</p>}
                    <button className="primary-btn small-btn" type="submit">{t('settings.passwordCard.save')}</button>
                  </form>
                </div>

                <div className="settings-card">
                  <h4>{t('settings.appearanceCard.title')}</h4>
                  <p>{t('settings.appearanceCard.desc')}</p>
                  <div className="segmented-control">
                    <button type="button" className={theme === 'dark' ? 'active' : ''} onClick={() => setTheme('dark')}>
                      {t('settings.appearanceCard.dark')}
                    </button>
                    <button type="button" className={theme === 'light' ? 'active' : ''} onClick={() => setTheme('light')}>
                      {t('settings.appearanceCard.light')}
                    </button>
                  </div>
                </div>

                <div className="settings-card">
                  <h4>{t('settings.languageCard.title')}</h4>
                  <p>{t('settings.languageCard.desc')}</p>
                  <div className="segmented-control">
                    <button type="button" className={lang === 'ru' ? 'active' : ''} onClick={() => setLang('ru')}>
                      {t('settings.languageCard.ru')}
                    </button>
                    <button type="button" className={lang === 'en' ? 'active' : ''} onClick={() => setLang('en')}>
                      {t('settings.languageCard.en')}
                    </button>
                  </div>
                </div>

                <div className="settings-card">
                  <h4>{t('settings.notificationsCard.title')}</h4>
                  <p>{t('settings.notificationsCard.desc')}</p>
                  <label className="toggle-row">
                    <input type="checkbox" checked={notificationsEnabled} onChange={handleToggleNotifications} />
                    <span>{t('settings.notificationsCard.enable')}</span>
                  </label>
                  {notificationsBlocked && <p className="settings-feedback error">{t('settings.notificationsCard.blocked')}</p>}
                </div>

                <div className="settings-card">
                  <h4>{t('settings.cacheCard.title')}</h4>
                  <p>{t('settings.cacheCard.desc')}</p>
                  <button type="button" className="ghost-btn small-btn" onClick={handleClearCache}>{t('settings.cacheCard.clear')}</button>
                  {cacheCleared && <p className="settings-feedback success">{t('settings.cacheCard.cleared')}</p>}
                </div>
              </div>

              <div className="profile-actions">
                <button className="ghost-btn" type="button" onClick={handleLogout}>
                  {t('profile.logout')}
                </button>
              </div>
            </section>
          )}
        </main>

        {showEditor && (
          <PreviewEditor
            referenceCards={referenceCards}
            onClose={() => setShowEditor(false)}
            onGenerationSaved={loadGenerations}
            onBalanceChange={setBalanceTokens}
            onOpenTariffs={() => setShowTariffsModal(true)}
          />
        )}

        {showTariffsModal && (
          <Modal title={t('tariffs.title')} onClose={() => { setShowTariffsModal(false); setDonateNotice(''); }}>
            <div className="stats-strip">
              <div className="stat-card">
                <strong>{balanceTokens ?? '—'}</strong>
                <span>{t('tariffs.balanceLabel')}</span>
              </div>
              <div className="stat-card">
                <strong>{formatTokens(GENERATION_COST_TOKENS, lang)}</strong>
                <span>{t('tariffs.costLabel')}</span>
              </div>
            </div>
            <p className="popup-hint">{t('tariffs.body')}</p>
            <button
              type="button"
              className="primary-btn"
              onClick={() => setDonateNotice(t('tariffs.donateSoon'))}
            >
              {t('tariffs.donate')}
            </button>
            {donateNotice && <p className="settings-feedback success">{donateNotice}</p>}
          </Modal>
        )}
      </div>
    );
  };

  return view === 'dashboard' ? renderDashboard() : renderAuthScreen();
}

export default App;
