import type { FC } from 'react';

interface BrandLogoProps {
  compact?: boolean;
}

export const BrandLogo: FC<BrandLogoProps> = ({ compact = false }) => {
  return (
    <div className="flex items-center gap-3 select-none">
      <div
        className="flex h-10 w-10 items-center justify-center rounded-2xl border border-brand-lavender/30 shadow-lg shadow-brand-violet/25"
        style={{
          background: 'linear-gradient(135deg, #6D28D9 0%, #4F46E5 100%)'
        }}
        aria-hidden="true"
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M7 5.5C7 4.67157 7.89543 4.15229 8.61401 4.56372L18.414 10.1737C19.1369 10.5876 19.1369 11.6324 18.414 12.0463L8.61401 17.6563C7.89543 18.0677 7 17.5484 7 16.72V5.5Z"
            fill="#F5F3FF"
          />
          <circle cx="17.5" cy="6.5" r="2.2" fill="#FACC15" />
        </svg>
      </div>
      {!compact && (
        <div className="flex flex-col">
          <span className="text-base font-bold tracking-tight text-text-primary">
            FWS <span className="font-medium text-brand-lavender">Editor</span>
          </span>
          <span className="text-xs text-text-secondary">
            Edición viral sin línea de tiempo
          </span>
        </div>
      )}
    </div>
  );
};
