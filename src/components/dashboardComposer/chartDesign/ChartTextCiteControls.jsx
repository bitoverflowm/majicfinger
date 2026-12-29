"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cleanHref } from "./chartCitations";

export default function ChartTextCiteControls({ menu, citations, onAdd, onCloseMenu, onHoverCitation }) {
  const [draft, setDraft] = useState(null);
  const [name, setName] = useState("");
  const [href, setHref] = useState("");
  const triggerRef = useRef(null);

  useEffect(() => {
    if (!menu || !triggerRef.current) return;
    triggerRef.current.dispatchEvent(new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      clientX: menu.x,
      clientY: menu.y,
      button: 2,
    }));
  }, [menu]);

  const openDialog = () => {
    if (!menu) return;
    setDraft(menu);
    setName("");
    setHref("");
    onCloseMenu?.();
  };

  const submit = (event) => {
    event.preventDefault();
    const source = name.trim();
    if (!draft || !source) return;
    onAdd?.({
      role: draft.role,
      quote: draft.quote,
      occurrence: draft.occurrence,
      name: source.slice(0, 80),
      href: cleanHref(href),
    });
    setDraft(null);
  };

  return (
    <>
      {menu ? (
        <ContextMenu onOpenChange={(open) => { if (!open) onCloseMenu?.(); }}>
          <ContextMenuTrigger asChild>
            <span
              ref={triggerRef}
              data-chart-cite-trigger=""
              aria-hidden="true"
              className="fixed h-px w-px"
              style={{ left: menu.x, top: menu.y }}
            />
          </ContextMenuTrigger>
          <ContextMenuContent
            data-chart-cite-menu=""
            className="z-[820] min-w-[9rem] border-[#ddd4c8] bg-[#f7f4ef] text-[#1c1916] dark:border-[#2c2824] dark:bg-[#161310] dark:text-[#f4efe8]"
            onCloseAutoFocus={(event) => event.preventDefault()}
          >
            <ContextMenuItem data-chart-cite-add="" onSelect={openDialog}>
              Add source
            </ContextMenuItem>
          </ContextMenuContent>
        </ContextMenu>
      ) : null}
      <Dialog open={!!draft} onOpenChange={(open) => { if (!open) setDraft(null); }}>
        <DialogContent
          data-chart-cite-dialog=""
          overlayClassName="z-[820]"
          className="z-[820] max-w-md border-[#ddd4c8] bg-[#f7f4ef] text-[#1c1916] dark:border-[#2c2824] dark:bg-[#161310] dark:text-[#f4efe8]"
        >
          <form onSubmit={submit} className="grid gap-4">
            <DialogHeader>
              <DialogTitle className="text-[16px] font-medium leading-6">Add source</DialogTitle>
              <DialogDescription className="text-[13px] text-[#526174] dark:text-[#A7B4C4]">
                Name the source for the highlighted chart text. A link is optional.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-1.5">
              <Label htmlFor="chart-cite-name">Source name</Label>
              <Input
                id="chart-cite-name"
                data-chart-cite-name=""
                value={name}
                maxLength={80}
                autoFocus
                onChange={(event) => setName(event.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="chart-cite-link">Link</Label>
              <Input
                id="chart-cite-link"
                data-chart-cite-link=""
                value={href}
                maxLength={300}
                placeholder="Optional"
                onChange={(event) => setHref(event.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="submit" data-chart-cite-save="" disabled={!name.trim()} className="bg-[#0d99ff] text-white hover:bg-[#0b87e0]">
                Add source
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {citations.length ? (
        <ol data-chart-citations="" className="grid min-w-0 gap-1 text-[11px] text-[#526174] dark:text-[#A7B4C4]">
          {citations.map((citation) => (
            <li
              key={citation.n}
              data-chart-cite-source={citation.n}
              className="min-w-0 break-words"
            >
              <span
                data-chart-cite-source-text=""
                className="inline"
                onMouseEnter={() => onHoverCitation?.(citation.n)}
                onMouseLeave={() => onHoverCitation?.(null)}
              >
                <span className="mr-1 align-super text-[9px]">{citation.n}</span>
                {citation.href ? (
                  <a href={citation.href} target="_blank" rel="noreferrer" className="underline-offset-2 hover:underline">
                    {citation.name}
                  </a>
                ) : citation.name}
              </span>
            </li>
          ))}
        </ol>
      ) : null}
    </>
  );
}
