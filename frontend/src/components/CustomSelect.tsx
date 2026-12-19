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
  disabled?: boolean;
}

type CustomSelectVariant = 'admin' | 'storefront';

interface CustomSelectProps {
  id?: string;
  value: string;
  options: CustomSelectOption[];
  onChange: (value: string) => void;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  placeholder?: string;
  triggerPrefix?: string;
  disabled?: boolean;
  required?: boolean;
  variant?: CustomSelectVariant;
  className?: string;
  buttonClassName?: string;
  menuClassName?: string;
  menuMinWidth?: number;
}

export function CustomSelect({
  id,
  value,
  options,
  onChange,
  ariaLabel,
  ariaLabelledBy,
  placeholder,
  triggerPrefix,
  disabled = false,
  required = false,
  variant = 'admin',
  className = '',
  buttonClassName = '',
  menuClassName,
  menuMinWidth = 0,
}: CustomSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState(() =>
    Math.max(
      0,
      options.findIndex((option) => option.value === value),
    ),
  );
  const rootRef = useRef<HTMLDivElement>(null);
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<Array<HTMLDivElement | null>>([]);
  const listboxId = useId();
  const [menuStyle, setMenuStyle] = useState<CSSProperties | null>(null);
  const selectedOption = options.find((option) => option.value === value);

  const isStorefront = variant === 'storefront';

  const resolvedMenuClassName = isStorefront
    ? `storefront-select-menu ${menuClassName ?? ''}`
    : (menuClassName ?? 'admin-dark-select-menu');

  const getFirstEnabledIndex = () =>
    options.findIndex((option) => !option.disabled);

  const getLastEnabledIndex = () => {
    for (let index = options.length - 1; index >= 0; index -= 1) {
      if (!options[index].disabled) return index;
    }

    return -1;
  };

  const getNextEnabledIndex = (currentIndex: number, direction: 1 | -1) => {
    if (options.length === 0) return -1;

    const startIndex =
      currentIndex < 0 ? (direction === 1 ? -1 : 0) : currentIndex;

    for (let step = 1; step <= options.length; step += 1) {
      const index =
        (((startIndex + direction * step) % options.length) + options.length) %
        options.length;

      if (!options[index].disabled) return index;
    }

    return -1;
  };

  useEffect(() => {
    if (!isOpen) return;

    const closeOnOutsideFocusOrPointer = (event: PointerEvent | FocusEvent) => {
      const target = event.target as Node;

      if (
        !rootRef.current?.contains(target) &&
        !menuRef.current?.contains(target)
      ) {
        setIsOpen(false);
      }
    };

    const closeOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;

      event.preventDefault();
      setIsOpen(false);
      triggerRef.current?.focus();
    };

    const updateMenuPosition = () => {
      const trigger = triggerRef.current;

      if (!trigger || !trigger.isConnected) {
        setIsOpen(false);
        setMenuStyle(null);
        return;
      }

      let ancestor: HTMLElement | null = trigger;

      while (ancestor && window.getComputedStyle(ancestor).display !== 'none') {
        ancestor = ancestor.parentElement;
      }

      if (ancestor) {
        setIsOpen(false);
        setMenuStyle(null);
        return;
      }

      const bounds = trigger.getBoundingClientRect();
      const viewportPadding = 8;
      const maxWidth = window.innerWidth - 2 * viewportPadding;
      const width = Math.min(Math.max(bounds.width, menuMinWidth), maxWidth);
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

    document.addEventListener('pointerdown', closeOnOutsideFocusOrPointer);
    document.addEventListener('focusin', closeOnOutsideFocusOrPointer);
    document.addEventListener('keydown', closeOnEscape);
    window.addEventListener('resize', updateMenuPosition);
    window.addEventListener('scroll', updateMenuPosition, true);
    updateMenuPosition();

    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideFocusOrPointer);
      document.removeEventListener('focusin', closeOnOutsideFocusOrPointer);
      document.removeEventListener('keydown', closeOnEscape);
      window.removeEventListener('resize', updateMenuPosition);
      window.removeEventListener('scroll', updateMenuPosition, true);
    };
  }, [isOpen, menuMinWidth]);

  useEffect(() => {
    if (!isOpen || options.length === 0) return;
    optionRefs.current[focusedIndex]?.scrollIntoView({ block: 'nearest' });
  }, [focusedIndex, isOpen, options.length]);

  const openAtSelectedOption = () => {
    const selectedIndex = options.findIndex(
      (option) => option.value === value && !option.disabled,
    );

    setFocusedIndex(
      selectedIndex >= 0 ? selectedIndex : getFirstEnabledIndex(),
    );

    const storefront = isStorefront
      ? rootRef.current?.closest('.storefront')
      : null;

    setPortalTarget(
      storefront instanceof HTMLElement ? storefront : document.body,
    );
    setIsOpen(true);
  };

  const selectOption = (option: CustomSelectOption) => {
    if (option.disabled) return;

    if (option.value !== value) {
      onChange(option.value);
    }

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
        getNextEnabledIndex(current, event.key === 'ArrowDown' ? 1 : -1),
      );
    } else if (event.key === 'Home') {
      event.preventDefault();
      setFocusedIndex(getFirstEnabledIndex());
    } else if (event.key === 'End') {
      event.preventDefault();
      setFocusedIndex(getLastEnabledIndex());
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      const option = options[focusedIndex];
      if (option) selectOption(option);
    } else if (event.key === 'Tab') {
      setIsOpen(false);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setIsOpen(false);
    }
  };

  return (
    <div ref={rootRef} className={`relative w-full ${className}`}>
      <button
        id={id}
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-required={required || undefined}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={listboxId}
        aria-activedescendant={
          isOpen && focusedIndex >= 0
            ? `${listboxId}-option-${focusedIndex}`
            : undefined
        }
        disabled={disabled || options.length === 0}
        onClick={() => (isOpen ? setIsOpen(false) : openAtSelectedOption())}
        onKeyDown={handleTriggerKeyDown}
        className={`group flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border border-gray-300 bg-white px-3.5 py-2.5 text-left text-sm font-medium text-gray-800 shadow-sm outline-none transition hover:border-gray-400 hover:bg-gray-50 focus-visible:border-amber-500 focus-visible:ring-4 focus-visible:ring-amber-100 disabled:cursor-not-allowed disabled:bg-gray-50 disabled:text-gray-400 ${
          isStorefront ? 'storefront-select-trigger' : ''
        } ${buttonClassName}`}
      >
        <span className="truncate">
          {triggerPrefix ? `${triggerPrefix} ` : ''}
          {selectedOption?.label ?? placeholder ?? ''}
        </span>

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
        portalTarget &&
        options.length > 0 &&
        createPortal(
          <div
            ref={menuRef}
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel}
            aria-labelledby={ariaLabelledBy}
            style={menuStyle}
            className={`z-[100] overflow-y-auto rounded-xl border border-gray-200 bg-white p-1.5 shadow-xl shadow-gray-900/10 ring-1 ring-black/5 ${resolvedMenuClassName}`}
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
                  aria-disabled={option.disabled || undefined}
                  data-focused={isFocused ? 'true' : undefined}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    if (!option.disabled) {
                      selectOption(option);
                    }
                  }}
                  className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition ${
                    option.disabled
                      ? 'cursor-not-allowed opacity-50'
                      : 'cursor-pointer hover:bg-amber-50 hover:text-amber-900'
                  } ${
                    isSelected
                      ? 'bg-amber-50 font-semibold text-amber-900'
                      : 'text-gray-700'
                  } ${
                    isFocused && !isSelected && !option.disabled
                      ? 'bg-gray-100 text-gray-950'
                      : ''
                  } ${isStorefront ? 'storefront-select-option' : ''}`}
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
          portalTarget,
        )}
    </div>
  );
}
