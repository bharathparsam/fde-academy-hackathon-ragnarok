import type { ExportedMessageRepositoryItem, ThreadHistoryAdapter } from "@assistant-ui/react";

const storageKey = "lanesure.chat-history.v1";

export type SavedConversation = {
  id: string;
  identityId: string;
  title: string;
  messages: ExportedMessageRepositoryItem[];
};

export function readConversations(): SavedConversation[] {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
    return Array.isArray(saved) ? saved.filter((chat) =>
      typeof chat?.id === "string" && typeof chat.identityId === "string"
      && typeof chat.title === "string" && Array.isArray(chat.messages)
    ) : [];
  } catch {
    return [];
  }
}

export function conversationHistory(
  id: string,
  identityId: string,
  onSaved: (conversations: SavedConversation[]) => void,
  onStorageError: () => void,
): ThreadHistoryAdapter {
  return {
    scopeId: id,
    async load() {
      const chat = readConversations().find((entry) => entry.id === id && entry.identityId === identityId);
      return {
        messages: (chat?.messages ?? []).map((item) => ({
          ...item,
          message: { ...item.message, createdAt: new Date(item.message.createdAt) },
        })),
      };
    },
    async append(item) {
      const saved = readConversations();
      const previous = saved.find((entry) => entry.id === id && entry.identityId === identityId);
      const title = previous?.title ?? item.message.content
        .flatMap((part) => part.type === "text" ? [part.text] : [])
        .join(" ").trim().replace(/\s+/g, " ").slice(0, 90);
      const messages = previous?.messages.slice() ?? [];
      const index = messages.findIndex(({ message }) => message.id === item.message.id);
      if (index < 0) messages.push(item);
      else messages[index] = item;

      const conversations = [
        { id, identityId, title: title || "Chat", messages },
        ...saved.filter((entry) => entry.id !== id),
      ];
      try {
        localStorage.setItem(storageKey, JSON.stringify(conversations));
        onSaved(conversations);
      } catch {
        onStorageError();
      }
    },
  };
}
