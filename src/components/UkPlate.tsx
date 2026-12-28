import { formatUkPlate } from '../utils/i18n';

interface UkPlateProps {
  plate: string;
  size?: 'sm' | 'md' | 'lg';
}

export function UkPlate({ plate, size = 'md' }: UkPlateProps) {
  const formatted = formatUkPlate(plate || 'UK24 LOG');
  return (
    <span className={`uk-plate ${size}`} aria-label={`UK registration plate ${formatted}`}>
      <span className="uk-plate-band" aria-hidden="true">
        UK
      </span>
      <span className="uk-plate-text">{formatted}</span>
    </span>
  );
}
