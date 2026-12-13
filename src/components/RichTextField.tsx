import { useId, useRef, useState } from 'react';
import ExecutiveImageField from './ExecutiveImageField';
import { safeUrl } from '../site/data';
import { RichText } from '../site/ui';
import './rich-text-field.css';

const formatting = [
  ['Bold', '**', '**', 'bold text'],
  ['Italic', '*', '*', 'italic text'],
  ['Heading', '\n\n## ', '\n\n', 'Heading'],
  ['List', '\n\n- ', '\n\n', 'List item'],
] as const;

function videoPlayer(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:') return '';
    if (['youtu.be', 'youtube.com', 'www.youtube.com', 'www.youtube-nocookie.com'].includes(url.hostname)) {
      const id = url.searchParams.get('v') || url.pathname.split('/').filter(Boolean).at(-1);
      if (id && /^[\w-]{11}$/.test(id)) return 'https://www.youtube-nocookie.com/embed/' + id;
    }
    if (['vimeo.com', 'www.vimeo.com', 'player.vimeo.com'].includes(url.hostname)) {
      const id = url.pathname.split('/').filter(Boolean).at(-1);
      if (id && /^\d+$/.test(id)) return 'https://player.vimeo.com/video/' + id;
    }
  } catch { /* Incomplete link. */ }
  return '';
}

const markdownUrl = (value: string) => safeUrl(value.trim()) && !/[\s"<>\\]/.test(value.trim())
  ? value.trim().replaceAll('(', '%28').replaceAll(')', '%29') : '';
const markdownLabel = (value: string) => value.replace(/[\r\n\[\]<>]/g, ' ').trim();

export default function RichTextField({ label, value = '', onChange, onBusy, rows = 4, placeholder }: {
  key?: string; label: string; value?: string; onChange: (value: string) => void; onBusy?: (busy: boolean) => void;
  rows?: number; placeholder?: string;
}) {
  const id = useId();
  const textarea = useRef<HTMLTextAreaElement>(null);
  const selection = useRef({ start: 0, end: 0 });
  const [preview, setPreview] = useState(false);
  const [tool, setTool] = useState<'Link' | 'Image' | 'Video'>();
  const [address, setAddress] = useState('');
  const [caption, setCaption] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  function rememberSelection() {
    if (textarea.current) selection.current = { start: textarea.current.selectionStart, end: textarea.current.selectionEnd };
  }
  function insert(before: string, after = '', fallback = '', useSelection = true) {
    const { start, end } = selection.current;
    const content = useSelection ? value.slice(start, end) || fallback : fallback;
    onChange(value.slice(0, start) + before + content + after + value.slice(end));
    const from = start + before.length + (useSelection ? 0 : after.length);
    requestAnimationFrame(() => {
      textarea.current?.focus();
      textarea.current?.setSelectionRange(from, from + content.length);
      rememberSelection();
    });
  }
  function toggleTool(next: typeof tool) {
    rememberSelection();
    setTool(tool === next ? undefined : next);
    setAddress('');
    setCaption(next === 'Link' ? value.slice(selection.current.start, selection.current.end) : '');
    setError('');
  }
  function insertMedia() {
    if (tool === 'Video') {
      const player = videoPlayer(address.trim());
      if (!player) return setError('Enter an HTTPS link to a YouTube or Vimeo video.');
      insert('\n\n<iframe src="' + player + '" title="' + (markdownLabel(caption).replaceAll('"', '') || 'Embedded video') + '" allowfullscreen></iframe>\n\n', '', '', false);
    } else {
      const link = markdownUrl(address);
      if (!link) return setError('Enter a valid link.');
      const content = '[' + (markdownLabel(caption) || (tool === 'Image' ? '' : link)) + '](' + link + ')';
      insert(tool === 'Image' ? '\n\n!' + content + '\n\n' : content, '', '', false);
    }
    setTool(undefined);
  }
  return <div className="w2m-rich-editor" role="group" aria-labelledby={id + '-label'}>
    <label id={id + '-label'} htmlFor={preview ? undefined : id}>{label}</label>
    <div className="w2m-rich-toolbar">
      {!preview && formatting.map(([name, before, after, fallback]) =>
        <button type="button" key={name} disabled={busy} onClick={() => { rememberSelection(); insert(before, after, fallback); }}>{name}</button>)}
      {!preview && (['Link', 'Image', 'Video'] as const).map(name =>
        <button type="button" key={name} disabled={busy} aria-expanded={tool === name} onClick={() => toggleTool(name)}>{name}</button>)}
      <button type="button" className="w2m-rich-preview-button" disabled={busy} onClick={() => { setPreview(!preview); setTool(undefined); }}>{preview ? 'Back to editing' : 'Preview'}</button>
    </div>
    {!preview && tool && <div className="w2m-rich-media">
      {tool === 'Image' ? <ExecutiveImageField label="Image for this text" value={address} onChange={setAddress}
        onBusy={uploading => { setBusy(uploading); onBusy?.(uploading); }} />
        : <label>{tool === 'Video' ? 'YouTube or Vimeo link' : 'Web address'}<input inputMode="url" value={address} onChange={event => setAddress(event.target.value)} /></label>}
      <label>{tool === 'Image' ? 'Image description for screen readers' : tool === 'Video' ? 'Video title' : 'Link text'}
        <input value={caption} onChange={event => setCaption(event.target.value)} /></label>
      {error && <p role="alert">{error}</p>}
      <button type="button" disabled={busy || !address.trim()} onClick={insertMedia}>Insert {tool.toLowerCase()}</button>
    </div>}
    {preview ? <div className="w2m-rich-preview">{value.trim() ? <RichText text={value} /> : <p>Write something to preview it.</p>}</div>
      : <textarea id={id} ref={textarea} rows={rows} placeholder={placeholder} value={value} onChange={event => onChange(event.target.value)} />}
  </div>;
}
