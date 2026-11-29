import { useState, type DragEvent } from "react";
import { move } from "./model";

export function useDragSort<T>(items: T[], onChange: (items: T[]) => void) {
  const [drag, setDrag] = useState<{
    items: T[];
    source: number;
    target: number | null;
  } | null>(null);
  // 列表在拖拽期间被修改时，作废原来的位置。
  const active = drag?.items === items ? drag : null;

  function itemProps(index: number) {
    const canDrop = active !== null && active.source !== index;
    return {
      "data-dragging": active?.source === index || undefined,
      "data-drop-position":
        active?.target === index
          ? index < active.source
            ? "before"
            : "after"
          : undefined,
      onDragOver(event: DragEvent<HTMLElement>) {
        if (!canDrop) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        if (active.target !== index) setDrag({ ...active, target: index });
      },
      onDragLeave(event: DragEvent<HTMLElement>) {
        if (active?.target !== index) return;
        const next = event.relatedTarget;
        if (next instanceof Node && event.currentTarget.contains(next)) return;
        setDrag((current) =>
          current?.target === index ? { ...current, target: null } : current,
        );
      },
      onDrop(event: DragEvent<HTMLElement>) {
        if (!canDrop) return;
        event.preventDefault();
        setDrag(null);
        onChange(move(items, active.source, index - active.source));
      },
    };
  }

  function handleProps(source: number) {
    return {
      onStart: () => setDrag({ items, source, target: null }),
      onEnd: () => setDrag(null),
    };
  }

  return { itemProps, handleProps };
}

export function DragHandle({
  onStart,
  onEnd,
}: {
  onStart: () => void;
  onEnd: () => void;
}) {
  return (
    <span
      className="drag-handle"
      title="拖拽调整顺序"
      aria-hidden="true"
      draggable
      onClick={(event) => event.preventDefault()}
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("application/x-resume-order", "move");
        const preview = event.currentTarget.closest("[data-drag-preview]");
        if (preview) {
          const { left, top } = preview.getBoundingClientRect();
          event.dataTransfer.setDragImage(
            preview,
            event.clientX - left,
            event.clientY - top,
          );
        }
        onStart();
      }}
      onDragEnd={onEnd}
    />
  );
}
