import { useRef } from 'react';
import { Camera, ScanText, Trash2, ZoomIn } from 'lucide-react';
import { compressImageFile } from '../utils/imageCompress';

interface PhotoCaptureCardProps {
  id: string;
  label: string;
  hint?: string;
  photoDataUrl?: string;
  onChange: (dataUrl: string | undefined) => void;
  onPreview?: (dataUrl: string, title: string) => void;
  captureLabel: string;
  replaceLabel: string;
  ocrButtonLabel?: string;
  onRunOcr?: () => void;
  ocrBusy?: boolean;
}

export function PhotoCaptureCard({
  id,
  label,
  hint,
  photoDataUrl,
  onChange,
  onPreview,
  captureLabel,
  replaceLabel,
  ocrButtonLabel,
  onRunOcr,
  ocrBusy,
}: PhotoCaptureCardProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file);
      onChange(compressed);
    } finally {
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div className={`photo-capture-box ${photoDataUrl ? 'has-photo' : ''}`}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
        <div>
          <div style={{ fontSize: '0.86rem', fontWeight: 700, color: 'var(--ink-primary)' }}>{label}</div>
          {hint && <div className="field-hint">{hint}</div>}
        </div>
        {photoDataUrl && (
          <button
            type="button"
            className="icon-btn danger"
            onClick={() => onChange(undefined)}
            title="Remove photo"
            aria-label="Remove photo"
          >
            <Trash2 size={15} />
          </button>
        )}
      </div>

      <input
        ref={inputRef}
        id={id}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFile}
        style={{ display: 'none' }}
      />

      {photoDataUrl && (
        <div
          className="photo-preview-frame"
          onClick={() => onPreview?.(photoDataUrl, label)}
          style={{ cursor: onPreview ? 'zoom-in' : 'default' }}
        >
          <img src={photoDataUrl} alt={label} />
          {onPreview && (
            <span
              style={{
                position: 'absolute',
                right: 8,
                bottom: 8,
                background: 'rgba(20,25,24,0.72)',
                color: '#fff',
                borderRadius: 8,
                padding: '4px 7px',
                fontSize: '0.72rem',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
              }}
            >
              <ZoomIn size={13} />
            </span>
          )}
        </div>
      )}

      <div className="photo-actions-row">
        <button
          type="button"
          className={photoDataUrl ? 'btn btn-secondary btn-sm' : 'btn btn-primary btn-sm'}
          onClick={() => inputRef.current?.click()}
        >
          <Camera size={15} />
          {photoDataUrl ? replaceLabel : captureLabel}
        </button>

        {photoDataUrl && ocrButtonLabel && onRunOcr && (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={onRunOcr}
            disabled={ocrBusy}
          >
            <ScanText size={15} />
            {ocrButtonLabel}
          </button>
        )}
      </div>
    </div>
  );
}
