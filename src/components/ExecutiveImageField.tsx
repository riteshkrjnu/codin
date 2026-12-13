import { useEffect, useRef, useState } from 'react';
import { PhotoUpload } from '../features/writing/Blocks';
import { safeUrl } from '../site/data';
import { DetailDialog, Image } from '../site/ui';

type LibraryImage = { id: string; name: string; url: string; thumbnail: string };

function ImageLibrary({ choose }: { choose: (url: string) => void }) {
  const [images, setImages] = useState<LibraryImage[]>([]);
  const [next, setNext] = useState('');
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const request = useRef<AbortController | null>(null);
  const failedPage = useRef('');
  async function load(cursor = '') {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const query = cursor ? '?' + new URLSearchParams({ cursor }) : '';
      const response = await fetch('/api/cloudinary/images' + query, { signal: controller.signal }).catch(() => null);
      const result = await response?.json().catch(() => null);
      if (!response?.ok || !Array.isArray(result?.images)) throw Error(result?.error || 'The image library is temporarily unavailable.');
      if (controller.signal.aborted) return;
      setImages(current => cursor ? [...current, ...result.images.filter((image: LibraryImage) => !current.some(item => item.id === image.id))] : result.images);
      setNext(result.nextCursor || '');
      setNotice(typeof result.notice === 'string' ? result.notice : '');
    } catch (failure) {
      if (controller.signal.aborted) return;
      failedPage.current = cursor;
      setError((failure as Error).message || 'The image library is unavailable.');
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  useEffect(() => {
    load();
    return () => request.current?.abort();
  }, []);

  const visible = images.filter(image => image.name.toLowerCase().includes(filter.trim().toLowerCase()));
  return <div className="executive-image-library">
    {!!images.length && <label>Filter images shown<input type="search" value={filter} onChange={event => setFilter(event.target.value)} /></label>}
    {!!visible.length && <ul>{visible.map(image => <li key={image.id}>
      <button type="button" onClick={() => choose(image.url)}>
        <img src={image.thumbnail} alt="" loading="lazy" /><span>{image.name}</span>
      </button>
    </li>)}</ul>}
    {busy && <p role="status">Loading images…</p>}
    {error && <div><p role="alert">{error}</p><button type="button" onClick={() => load(failedPage.current)}>Try again</button></div>}
    {!busy && !error && notice && <p role="status">{notice}</p>}
    {!busy && !error && !notice && !visible.length && <p>{images.length ? 'No images shown match your search.' : 'No images are available in the library yet.'}</p>}
    {!!next && !error && <button type="button" disabled={busy} onClick={() => load(next)}>Load more images</button>}
  </div>;
}

export default function ExecutiveImageField({ label, value = '', onChange, onBusy }: {
  key?: string; label: string; value?: string; onChange: (url: string) => void; onBusy: (busy: boolean) => void;
}) {
  const [showLink, setShowLink] = useState(false);
  const [source, setSource] = useState<HTMLButtonElement | null>(null);
  const [uploading, setUploading] = useState(false);
  function uploadState(busy: boolean) {
    setUploading(busy);
    onBusy(busy);
  }
  return <div className="executive-image-field" role="group" aria-label={label}>
    <strong>{label}</strong>
    {safeUrl(value) && <Image src={value} alt={label + ' preview'} />}
    <div className="executive-image-actions">
      <PhotoUpload label="Upload image" onUpload={onChange} onBusy={uploadState} />
      <button type="button" disabled={uploading} onClick={event => setSource(event.currentTarget)}>Choose from Cloudinary</button>
      <button type="button" disabled={uploading} aria-expanded={showLink} onClick={() => setShowLink(open => !open)}>Use an image link</button>
      {value && <button type="button" disabled={uploading} onClick={() => onChange('')}>Remove image</button>}
    </div>
    {showLink && <label>{label} link<input value={value} disabled={uploading} onChange={event => onChange(event.target.value)}
      placeholder="https://…" inputMode="url" /></label>}
    {source && <DetailDialog title={'Choose ' + label.toLowerCase()} source={source} onClose={() => setSource(null)}>
      <ImageLibrary choose={url => { onChange(url); setSource(null); }} />
    </DetailDialog>}
  </div>;
}
