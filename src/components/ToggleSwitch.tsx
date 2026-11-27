import React from 'react';

interface ToggleSwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}

export const ToggleSwitch: React.FC<ToggleSwitchProps> = ({
  checked,
  onChange,
  label,
  description,
  disabled = false,
}) => {
  return (
    <div
      onClick={() => {
        if (!disabled) onChange(!checked);
      }}
      className={`flex items-start justify-between gap-4 py-3 px-3.5 rounded-md transition-colors ${
        disabled ? 'opacity-60 cursor-not-allowed bg-[#F6F5F0]' : 'cursor-pointer hover:bg-[#F6F5F0]'
      }`}
    >
      <div className="min-w-0">
        <div className="text-sm font-medium text-[#181A1F] leading-snug">{label}</div>
        {description && (
          <div className="text-xs text-[#4E5563] leading-relaxed mt-0.5">{description}</div>
        )}
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={(e) => {
          e.stopPropagation();
          if (!disabled) onChange(!checked);
        }}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
          checked ? 'bg-[#1D3557]' : 'bg-[#CFCBC0]'
        } ${disabled ? 'cursor-not-allowed' : ''}`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-[#FFFFFF] transition-transform ${
            checked ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </button>
    </div>
  );
};
