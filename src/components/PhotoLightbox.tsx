import { X } from 'lucide-react';

interface PhotoLightboxProps {
  src: string;
  title: string;
  onClose: () => void;
}

export function PhotoLightbox({ src, title, onClose }: PhotoLightboxProps) {
  return (
    <div
      className="lightbox-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <img
        src={src}
        alt={title}
        className="lightbox-img"
        onClick={(e) => e.stopPropagation()}
      />
      <div className="lightbox-caption" onClick={(e) => e.stopPropagation()}>
        <span>{title}</span>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
          <X size={15} />
        </button>
      </div>
    </div>
  );
}
