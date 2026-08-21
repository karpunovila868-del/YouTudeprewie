import { useEffect, useRef, useState } from 'react';
import Modal from './Modal';
import AlbumCover from './AlbumCover';
import BackButton from './BackButton';
import * as api from '../lib/api';
import { useI18n } from '../lib/i18n';

function AlbumFormModal({ initialAlbum, onClose, onSaved }) {
  const { t } = useI18n();
  const [name, setName] = useState(initialAlbum?.name || '');
  const [description, setDescription] = useState(initialAlbum?.description || '');
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!name.trim()) {
      setError(t('albums.nameRequired'));
      return;
    }

    setIsSaving(true);
    setError('');
    try {
      if (initialAlbum) {
        const updated = await api.updateAlbum(initialAlbum.id, { name: name.trim(), description: description.trim() });
        onSaved(updated);
      } else {
        const created = await api.createAlbum({ name: name.trim(), description: description.trim() });
        onSaved(created);
      }
      onClose();
    } catch (err) {
      setError(err.message || t('albums.saveError'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal title={initialAlbum ? t('albums.formTitleEdit') : t('albums.formTitleNew')} onClose={onClose}>
      <form className="auth-form" onSubmit={handleSubmit}>
        <label>
          <span>{t('albums.nameLabel')}</span>
          <input type="text" value={name} onChange={(event) => setName(event.target.value)} placeholder={t('albums.namePlaceholder')} />
        </label>
        <label>
          <span>{t('albums.descriptionLabel')}</span>
          <textarea
            rows={3}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder={t('albums.descriptionPlaceholder')}
          />
        </label>
        {error && <p className="auth-error">{error}</p>}
        <button type="submit" className="primary-btn auth-submit" disabled={isSaving}>
          {isSaving ? t('albums.saving') : t('albums.save')}
        </button>
      </form>
    </Modal>
  );
}

function AlbumDetail({ album, onBack, onAlbumUpdated, onAlbumDeleted }) {
  const { t } = useI18n();
  const [photos, setPhotos] = useState([]);
  const [signedUrls, setSignedUrls] = useState({});
  const [isLoading, setIsLoading] = useState(true);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState('');
  const [showEdit, setShowEdit] = useState(false);
  const fileInputRef = useRef(null);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      setIsLoading(true);
      setError('');
      try {
        const data = await api.listPhotos(album.id);
        if (cancelled) return;
        setPhotos(data);
        const entries = await Promise.all(
          data.map(async (photo) => [photo.id, await api.getSignedPhotoUrl(photo.image_url)]),
        );
        if (cancelled) return;
        setSignedUrls(Object.fromEntries(entries));
      } catch (err) {
        if (!cancelled) setError(err.message || t('albums.loadPhotosError'));
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    load();
    return () => { cancelled = true; };
  }, [album.id, t]);

  const handleFilesSelected = async (event) => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (files.length === 0) return;

    setIsUploading(true);
    setError('');
    try {
      for (const file of files) {
        const photo = await api.uploadPhoto(file, album.id);
        const signedUrl = await api.getSignedPhotoUrl(photo.image_url);
        setPhotos((current) => [photo, ...current]);
        setSignedUrls((current) => ({ ...current, [photo.id]: signedUrl }));
      }
    } catch (err) {
      setError(err.message || t('albums.uploadError'));
    } finally {
      setIsUploading(false);
    }
  };

  const handleDeletePhoto = async (photo) => {
    if (!window.confirm(t('albums.deletePhotoConfirm'))) return;
    try {
      await api.deletePhoto(photo);
      setPhotos((current) => current.filter((item) => item.id !== photo.id));
    } catch (err) {
      setError(err.message || t('albums.deletePhotoError'));
    }
  };

  const handleDeleteAlbum = async () => {
    if (!window.confirm(t('albums.deleteAlbumConfirm', { name: album.name }))) return;
    try {
      await api.deleteAlbum(album.id);
      onAlbumDeleted(album.id);
    } catch (err) {
      setError(err.message || t('albums.deleteAlbumError'));
    }
  };

  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <BackButton onClick={onBack} label={t('albums.backAll')} className="panel-back-btn" />
          <h3>{album.name}</h3>
          {album.description && <p className="album-description">{album.description}</p>}
        </div>
        <div className="album-detail-actions">
          <button type="button" className="ghost-btn small-btn" onClick={() => setShowEdit(true)}>{t('albums.edit')}</button>
          <button type="button" className="ghost-btn small-btn" onClick={handleDeleteAlbum}>{t('albums.deleteAlbum')}</button>
          <button
            type="button"
            className="primary-btn small-btn"
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading}
          >
            {isUploading ? t('albums.uploading') : t('albums.uploadPhoto')}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={handleFilesSelected}
          />
        </div>
      </div>

      {error && <p className="auth-error">{error}</p>}
      {isLoading && <p className="popup-empty">{t('albums.loading')}</p>}

      {!isLoading && photos.length === 0 && <p className="popup-empty">{t('albums.noPhotos')}</p>}

      <div className="photo-grid">
        {photos.map((photo) => (
          <div key={photo.id} className="photo-tile">
            {signedUrls[photo.id] && (
              <div className="photo-tile-image" style={{ backgroundImage: `url(${signedUrls[photo.id]})` }} />
            )}
            <button type="button" className="photo-tile-remove" onClick={() => handleDeletePhoto(photo)}>×</button>
          </div>
        ))}
      </div>

      {showEdit && (
        <AlbumFormModal
          initialAlbum={album}
          onClose={() => setShowEdit(false)}
          onSaved={(updated) => onAlbumUpdated(updated)}
        />
      )}
    </section>
  );
}

export default function AlbumsPanel() {
  const { t } = useI18n();
  const [albums, setAlbums] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [selectedAlbumId, setSelectedAlbumId] = useState(null);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      setIsLoading(true);
      setError('');
      try {
        const data = await api.listAlbums();
        if (!cancelled) setAlbums(data);
      } catch (err) {
        if (!cancelled) setError(err.message || t('albums.loadAlbumsError'));
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    load();
    return () => { cancelled = true; };
  }, [t]);

  const selectedAlbum = albums.find((album) => album.id === selectedAlbumId);

  if (selectedAlbum) {
    return (
      <AlbumDetail
        album={selectedAlbum}
        onBack={() => setSelectedAlbumId(null)}
        onAlbumUpdated={(updated) => {
          setAlbums((current) => current.map((album) => (album.id === updated.id ? { ...album, ...updated } : album)));
        }}
        onAlbumDeleted={(id) => {
          setAlbums((current) => current.filter((album) => album.id !== id));
          setSelectedAlbumId(null);
        }}
      />
    );
  }

  return (
    <section className="panel">
      <div className="panel-header">
        <h3>{t('albums.title')}</h3>
        <button type="button" className="primary-btn small-btn" onClick={() => setShowCreate(true)}>{t('albums.create')}</button>
      </div>

      {error && <p className="auth-error">{error}</p>}
      {isLoading && <p className="popup-empty">{t('albums.loading')}</p>}
      {!isLoading && albums.length === 0 && <p className="popup-empty">{t('albums.empty')}</p>}

      <div className="album-grid">
        {albums.map((album) => (
          <button type="button" key={album.id} className="album-card" onClick={() => setSelectedAlbumId(album.id)}>
            <AlbumCover seed={album.id} className="album-thumb" />
            <strong>{album.name}</strong>
            <span>{album.photoCount} {t('albums.photoCount')}</span>
          </button>
        ))}
      </div>

      {showCreate && (
        <AlbumFormModal
          onClose={() => setShowCreate(false)}
          onSaved={(created) => setAlbums((current) => [created, ...current])}
        />
      )}
    </section>
  );
}
