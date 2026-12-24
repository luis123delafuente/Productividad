import type { ReactNode } from "react";

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 18 18"
      width="17"
      height="17"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export const SunIcon = () => (
  <Icon>
    <circle cx="9" cy="9" r="3.2" fill="currentColor" />
    <path d="M9 1.8v1.6M9 14.6v1.6M1.8 9h1.6M14.6 9h1.6M3.9 3.9l1.1 1.1M13 13l1.1 1.1M3.9 14.1 5 13M13 5l1.1-1.1" />
  </Icon>
);

export const CalendarIcon = () => (
  <Icon>
    <rect x="2.5" y="3.5" width="13" height="12" rx="2" />
    <path d="M2.5 7.5h13M6 2v3M12 2v3" />
  </Icon>
);

export const ArchiveIcon = () => (
  <Icon>
    <rect x="2" y="3" width="14" height="4" rx="1" />
    <path d="M3.2 7v7a1 1 0 0 0 1 1h9.6a1 1 0 0 0 1-1V7M7.2 10.2h3.6" />
  </Icon>
);

export const SettingsIcon = () => (
  <Icon>
    <path d="M2.5 5.5h6M13 5.5h2.5M2.5 12.5H5M9.5 12.5h6" />
    <circle cx="10.8" cy="5.5" r="2" />
    <circle cx="7.2" cy="12.5" r="2" />
  </Icon>
);

export const PlusIcon = () => (
  <Icon>
    <path d="M9 4v10M4 9h10" />
  </Icon>
);
