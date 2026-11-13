'use client';

import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';

export interface CustomSelectOption {
  value: string;
  label: string;
}

interface CustomSelectProps {
  value: string;
  options: CustomSelectOption[];
  onChange: (value: string) => void;
  ariaLabel: string;
  disabled?: boolean;
  className?: string;
  buttonClassName?: string;
  menuClassName?: string;
}

export function CustomSelect({
                               value,
                               options,
                               onChange,
                               ariaLabel,
                               disabled = false,
                               className = '',
                               buttonClassName = '',
                               menuClassName = 'admin-dark-select-menu',
                             }: CustomSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState(() =>
    Math.max(
      0,
      options.findIndex((option) => option.value === value),
    ),
  );
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<Array<HTMLDivElement | null>>([]);
  const listboxId = useId();
  const [menuStyle, setMenuStyle] = useState<CSSProperties | null>(null);
  const selectedOption = options.find((option) => option.value === value);

  useEffect(() => {
    if (!isOpen) return;

    const closeOnOutsidePointer = (event: PointerEvent) => {
      const target = event.target as Node;

      if (
        !rootRef.current?.contains(target) &&
        !menuRef.current?.contains(target)
      ) {
        setIsOpen(false);
      }
    };

    const updateMenuPosition = () => {
      const bounds = triggerRef.current?.getBoundingClientRect();
      if (!bounds) return;

      const viewportPadding = 8;
      const width = Math.min(
        bounds.width,
        window.innerWidth - 2 * viewportPadding,
      );
      const availableBelow = window.innerHeight - bounds.bottom - 16;
      const availableAbove = bounds.top - 16;
      const openAbove = availableBelow < 180 && availableAbove > availableBelow;
      const maxHeight = Math.max(
        96,
        Math.min(256, openAbove ? availableAbove : availableBelow),
      );

      setMenuStyle({
        position: 'fixed',
        top: openAbove ? bounds.top - maxHeight - 8 : bounds.bottom + 8,
        left: Math.min(
          Math.max(viewportPadding, bounds.left),
          window.innerWidth - width - viewportPadding,
        ),
        width,
        maxHeight,
      });
    };

    document.addEventListener('pointerdown', closeOnOutsidePointer);
    window.addEventListener('resize', updateMenuPosition);
    window.addEventListener('scroll', updateMenuPosition, true);
    updateMenuPosition();

    return () => {
      document.removeEventListener('pointerdown', closeOnOutsidePointer);
      window.removeEventListener('resize', updateMenuPosition);
      window.removeEventListener('scroll', updateMenuPosition, true);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || options.length === 0) return;
    optionRefs.current[focusedIndex]?.scrollIntoView({ block: 'nearest' });
  }, [focusedIndex, isOpen, options.length]);

  const openAtSelectedOption = () => {
    const selectedIndex = options.findIndex((option) => option.value === value);
    setFocusedIndex(Math.max(0, selectedIndex));
    setIsOpen(true);
  };

  const selectOption = (option: CustomSelectOption) => {
    onChange(option.value);
    setFocusedIndex(options.findIndex((item) => item.value === option.value));
    setIsOpen(false);
    triggerRef.current?.focus();
  };

  const handleTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (!isOpen && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault();
      openAtSelectedOption();
      return;
    }

    if (!isOpen) return;

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setFocusedIndex((current) =>
        event.key === 'ArrowDown'
          ? (current + 1) % options.length
          : (current - 1 + options.length) % options.length,
      );
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      setFocusedIndex(event.key === 'Home' ? 0 : options.length - 1);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      const option = options[focusedIndex];
      if (option) selectOption(option);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setIsOpen(false);
    }
  };

  return (
    <div ref={rootRef} className={`relative w-full ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={listboxId}
        aria-activedescendant={
          isOpen ? `${listboxId}-option-${focusedIndex}` : undefined
        }
        disabled={disabled || options.length === 0}
        onClick={() => (isOpen ? setIsOpen(false) : openAtSelectedOption())}
        onKeyDown={handleTriggerKeyDown}
        className={`group flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border border-gray-300 bg-white px-3.5 py-2.5 text-left text-sm font-medium text-gray-800 shadow-sm outline-none transition hover:border-gray-400 hover:bg-gray-50 focus-visible:border-amber-500 focus-visible:ring-4 focus-visible:ring-amber-100 disabled:cursor-not-allowed disabled:bg-gray-50 disabled:text-gray-400 ${buttonClassName}`}
      >
        <span className="truncate">{selectedOption?.label ?? ''}</span>

        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          fill="none"
          className="size-4 shrink-0 text-gray-500 transition-transform group-aria-expanded:rotate-180"
        >
          <path
            d="m5 7.5 5 5 5-5"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {isOpen &&
        menuStyle &&
        options.length > 0 &&
        createPortal(
          <div
            ref={menuRef}
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel}
            style={menuStyle}
            className={`z-[100] overflow-y-auto rounded-xl border border-gray-200 bg-white p-1.5 shadow-xl shadow-gray-900/10 ring-1 ring-black/5 ${menuClassName}`}
          >
            {options.map((option, index) => {
              const isSelected = option.value === value;
              const isFocused = index === focusedIndex;

              return (
                <div
                  key={option.value}
                  ref={(element) => {
                    optionRefs.current[index] = element;
                  }}
                  id={`${listboxId}-option-${index}`}
                  role="option"
                  aria-selected={isSelected}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => selectOption(option)}
                  className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition ${isSelected ? 'bg-amber-50 font-semibold text-amber-900' : 'text-gray-700'} ${isFocused && !isSelected ? 'bg-gray-100 text-gray-950' : ''} hover:bg-amber-50 hover:text-amber-900`}
                >
                  <span className="truncate">{option.label}</span>

                  {isSelected && (
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 20 20"
                      fill="none"
                      className="size-4 shrink-0 text-amber-700"
                    >
                      <path
                        d="m4.5 10 3.5 3.5 7.5-7.5"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  )}
                </div>
              );
            })}
          </div>,
          document.body,
        )}
    </div>
  );
}