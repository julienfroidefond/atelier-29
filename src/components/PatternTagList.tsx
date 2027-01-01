"use client";

import { useState } from "react";

interface PatternTagListProps {
  tags: string[];
  limit?: number;
  className?: string;
}

export function PatternTagList({ tags, limit = 4, className }: PatternTagListProps) {
  const [expanded, setExpanded] = useState(false);

  if (tags.length === 0) return null;

  const visibleTags = expanded ? tags : tags.slice(0, limit);
  const hiddenCount = Math.max(0, tags.length - limit);

  return (
    <ul className={className ?? "flex flex-wrap gap-1.5"} aria-label="Tags">
      {visibleTags.map((tag) => (
        <li key={tag} className="tag">
          #{tag}
        </li>
      ))}
      {hiddenCount > 0 ? (
        <li>
          <button
            type="button"
            onClick={() => setExpanded((current) => !current)}
            aria-expanded={expanded}
            className="tag cursor-pointer border-dashed border-line-strong bg-transparent transition-colors hover:border-accent hover:text-accent-deep"
          >
            {expanded ? "Voir moins" : `Voir plus (+${hiddenCount})`}
          </button>
        </li>
      ) : null}
    </ul>
  );
}
