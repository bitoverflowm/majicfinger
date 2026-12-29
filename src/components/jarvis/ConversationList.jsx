"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export function ConversationList({
  conversations,
  selectedId,
  onSelect,
  onCreate,
  onRename,
  onDelete,
}) {
  const [pendingDelete, setPendingDelete] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [draft, setDraft] = useState("");

  return (
    <div className="flex h-full min-h-0 flex-col" data-jarvis-conversations="true">
      <div className="flex items-center justify-between px-3 py-2">
        <h2 className="text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">
          Conversations
        </h2>
        <button
          type="button"
          onClick={onCreate}
          aria-label="New conversation"
          className="grid size-7 place-items-center rounded-md hover:bg-muted"
        >
          <Plus className="size-3.5" />
        </button>
      </div>
      <ul className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 pb-2">
        {conversations.map((item) => {
          const selected = item.id === selectedId;
          return (
            <li key={item.id}>
              <div
                className={`flex items-center gap-1 rounded-md px-2 py-1.5 ${
                  selected ? "bg-muted" : "hover:bg-muted/60"
                }`}
              >
                {editingId === item.id ? (
                  <input
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    onBlur={() => {
                      onRename?.(item.id, draft);
                      setEditingId(null);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        onRename?.(item.id, draft);
                        setEditingId(null);
                      }
                    }}
                    className="min-w-0 flex-1 bg-transparent text-[13px] outline-none"
                    aria-label="Conversation title"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => onSelect?.(item.id)}
                    onDoubleClick={() => {
                      setEditingId(item.id);
                      setDraft(item.title);
                    }}
                    className="min-w-0 flex-1 truncate text-left text-[13px]"
                  >
                    {item.title}
                  </button>
                )}
                <button
                  type="button"
                  aria-label={`Delete ${item.title}`}
                  onClick={() => setPendingDelete(item)}
                  className="grid size-6 place-items-center rounded text-muted-foreground hover:text-foreground"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      <AlertDialog open={Boolean(pendingDelete)} onOpenChange={() => setPendingDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete conversation?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes “{pendingDelete?.title}” from this browser. Durable history
              stays with the backend once conversations are persisted server-side.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                onDelete?.(pendingDelete.id);
                setPendingDelete(null);
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
