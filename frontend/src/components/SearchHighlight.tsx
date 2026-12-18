interface SearchHighlightProps {
  text: string;
  query: string;
  className?: string;
}

export function SearchHighlight({
  text,
  query,
  className,
}: SearchHighlightProps) {
  const normalizedQuery = query.trim();

  if (!normalizedQuery) {
    return <span className={className}>{text}</span>;
  }

  const escapedQuery = normalizedQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = text.split(new RegExp(`(${escapedQuery})`, 'ig'));

  return (
    <span className={className}>
      {parts.map((part, index) =>
        part.toLocaleLowerCase() === normalizedQuery.toLocaleLowerCase() ? (
          <mark
            key={`${part}-${index}`}
            className="search-highlight rounded-sm bg-yellow-200 px-0.5 text-inherit"
          >
            {part}
          </mark>
        ) : (
          part
        ),
      )}
    </span>
  );
}
