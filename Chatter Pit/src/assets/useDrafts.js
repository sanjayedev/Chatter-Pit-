import { useCallback, useLayoutEffect, useState } from "react";
import { validId } from "../../shared/protocol.js";

function restore(slot) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(slot) || "[]");
    return new Map(
      saved.filter(([id, text]) => validId(id) && typeof text === "string")
    );
  } catch {
    return new Map();
  }
}

// Keep unsent text inside this tab and isolate it by account and server.
export function useDrafts({ server, userId }) {
  const slot = JSON.stringify(["chatterpit_drafts", server, userId]);
  const [drafts, setDrafts] = useState(() => restore(slot));
  const updateDraft = useCallback(
    (id, text, expected) => {
      if (!validId(id) || id === userId) return;
      setDrafts((current) => {
        if (expected !== undefined && current.get(id) !== expected)
          return current;
        const next = new Map(current);
        if (text) next.set(id, text);
        else next.delete(id);
        return next;
      });
    },
    [userId]
  );
  useLayoutEffect(() => {
    try {
      if (drafts.size)
        sessionStorage.setItem(slot, JSON.stringify([...drafts]));
      else sessionStorage.removeItem(slot);
    } catch {
      // Private browsing and storage limits can prevent session persistence.
    }
  }, [drafts, slot]);
  return { drafts, updateDraft };
}
