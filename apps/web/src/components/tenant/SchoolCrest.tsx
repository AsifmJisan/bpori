import React from 'react';

export function SchoolCrest({
  className = 'h-10 w-10',
  shortCode = 'BP',
  year = '2026',
}: {
  className?: string;
  shortCode?: string;
  year?: string;
}) {
  const badgeText = (shortCode || 'BP').slice(0, 4).toUpperCase();
  return (
    <svg
      viewBox="0 0 100 100"
      className={className}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="Institution Crest"
    >
      <circle cx="50" cy="50" r="46" fill="#FFFFFF" stroke="#0F172A" strokeWidth="3.5" />
      <circle cx="50" cy="50" r="40" stroke="#CBD5E1" strokeWidth="1.5" />
      <path
        d="M28 27H72V52C72 67 50 78 50 78C50 78 28 67 28 52V27Z"
        fill="#0F172A"
        stroke="#B45309"
        strokeWidth="2.5"
      />
      <path d="M50 27V78C50 78 72 67 72 52V27H50Z" fill="#1E3A8A" />
      <path d="M28 49H72" stroke="#D97706" strokeWidth="1.75" />
      <text
        x="50"
        y="44"
        textAnchor="middle"
        fill="#FFFFFF"
        fontSize={badgeText.length > 2 ? '11.5' : '15'}
        fontWeight="800"
        fontFamily="system-ui, sans-serif"
      >
        {badgeText}
      </text>
      <text
        x="50"
        y="63"
        textAnchor="middle"
        fill="#FDE68A"
        fontSize="9.5"
        fontWeight="700"
        fontFamily="system-ui, sans-serif"
      >
        {year || '2026'}
      </text>
    </svg>
  );
}
