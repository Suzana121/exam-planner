import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type RefObject,
} from 'react';
import type { DocumentBlock } from '../api/documents';
import { newId } from '../lib/id';
import { sideOf, type DraftAction, type Pick, type Role } from './draftState';

interface DocumentTextProps {
  blocks: DocumentBlock[];
  /** Blocks that gave a suggestion, marked in the margin. */
  usedBlocks: ReadonlySet<string>;
  pick: Pick | null;
  dispatch: Dispatch<DraftAction>;
}

/**
 * The document as text, to read and mark cards in. Select words and choose "זה המושג" or
 * "זו ההגדרה"; or, where selecting is fiddly (phones) or by keyboard, use a paragraph's
 * "סימון" button to take the whole paragraph as one side.
 */
export const DocumentText = memo(function DocumentText({
  blocks,
  usedBlocks,
  pick,
  dispatch,
}: DocumentTextProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const selection = useSelectionIn(containerRef);

  // Stable, so the memoized blocks do not re-render while the selection changes.
  const mark = useCallback(
    (role: Role, text: string) => {
      dispatch({ type: 'pick', role, text, key: newId() });
      window.getSelection()?.removeAllRanges();
    },
    [dispatch],
  );

  useEffect(() => {
    const cancel = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      window.getSelection()?.removeAllRanges();
      dispatch({ type: 'cancelPick' });
    };
    document.addEventListener('keydown', cancel);
    return () => document.removeEventListener('keydown', cancel);
  }, [dispatch]);

  return (
    <div className="doc-text" ref={containerRef}>
      {blocks.map((block, index) => {
        const pageBreak = block.page !== undefined && block.page !== blocks[index - 1]?.page;
        return (
          <Block
            key={block.id}
            block={block}
            pageLabel={pageBreak ? `עמוד ${block.page}` : null}
            used={usedBlocks.has(block.id)}
            waitingFor={pick ? other(pick.role) : null}
            onMark={mark}
          />
        );
      })}
      {selection ? (
        <div
          className="selection-actions"
          style={{ insetBlockStart: selection.top, insetInlineStart: selection.start }}
          // Keeps the selection while the button is pressed.
          onPointerDown={(event) => event.preventDefault()}
          onMouseDown={(event) => event.preventDefault()}
        >
          <button
            type="button"
            className="button button-quiet"
            onClick={() => mark('term', selection.text)}
          >
            זה המושג
          </button>
          <button
            type="button"
            className="button button-quiet"
            onClick={() => mark('definition', selection.text)}
          >
            זו ההגדרה
          </button>
        </div>
      ) : null}
    </div>
  );
});

const other = (role: Role): Role => (role === 'term' ? 'definition' : 'term');

interface BlockProps {
  block: DocumentBlock;
  pageLabel: string | null;
  used: boolean;
  /** When half a card is picked, a paragraph offers to be its other side. */
  waitingFor: Role | null;
  onMark: (role: Role, text: string) => void;
}

const Block = memo(function Block({ block, pageLabel, used, waitingFor, onMark }: BlockProps) {
  const [choosing, setChoosing] = useState(false);
  const text = block.cells ? block.cells.join(' – ') : block.text;
  const content =
    block.kind === 'tableRow' && block.cells ? (
      <span className="doc-cells">
        {block.cells.map((cell, i) => (
          <span key={i} dir="auto">
            {cell}
          </span>
        ))}
      </span>
    ) : (
      withBold(block.text, block.boldRanges)
    );

  const choose = (role: Role) => {
    setChoosing(false);
    // In a two-column row, the first cell is the term and the second its definition.
    const cell = block.cells?.length === 2 ? block.cells[role === 'term' ? 0 : 1] : undefined;
    onMark(role, cell || sideOf(text, role));
  };

  return (
    <>
      {pageLabel ? <p className="doc-page">{pageLabel}</p> : null}
      <div className="doc-block" data-kind={block.kind} data-used={used || undefined}>
        {block.kind === 'heading' ? (
          <h3 className="doc-content" dir="auto" data-block={block.id}>
            {content}
          </h3>
        ) : (
          <p className="doc-content" dir="auto" data-block={block.id}>
            {content}
          </p>
        )}
        <div className="doc-mark">
          {choosing ? (
            <span className="doc-mark-choices" role="group" aria-label="לסמן את הקטע בתור">
              <button type="button" className="link" onClick={() => choose('term')} autoFocus>
                מושג
              </button>
              <button type="button" className="link" onClick={() => choose('definition')}>
                הגדרה
              </button>
              <button type="button" className="link link-quiet" onClick={() => setChoosing(false)}>
                ביטול
              </button>
            </span>
          ) : waitingFor ? (
            <button type="button" className="link" onClick={() => choose(waitingFor)}>
              {waitingFor === 'definition' ? 'זו ההגדרה' : 'זה המושג'}
            </button>
          ) : (
            <button
              type="button"
              className="link link-quiet"
              aria-label={`סימון הקטע: ${text.slice(0, 40)}`}
              onClick={() => setChoosing(true)}
            >
              סימון
            </button>
          )}
        </div>
      </div>
    </>
  );
});

function withBold(text: string, ranges: [number, number][] | undefined): ReactNode {
  if (!ranges?.length) return text;
  const parts: ReactNode[] = [];
  let at = 0;
  for (const [start, end] of ranges) {
    if (start > at) parts.push(text.slice(at, start));
    parts.push(<strong key={start}>{text.slice(start, end)}</strong>);
    at = end;
  }
  if (at < text.length) parts.push(text.slice(at));
  return parts;
}

/** Height of the floating actions, and room taken by the fixed add bar. */
const ACTIONS_HEIGHT = 60;
const BOTTOM_BAR = 100;

interface SelectionSpot {
  text: string;
  /** Position inside the container, for the floating actions. */
  top: number;
  start: number;
}

/** The text selected inside the container, and where to show actions for it. */
function useSelectionIn(containerRef: RefObject<HTMLElement | null>): SelectionSpot | null {
  const [spot, setSpot] = useState<SelectionSpot | null>(null);

  useEffect(() => {
    const update = () => {
      const container = containerRef.current;
      const selection = window.getSelection();
      if (!container || !selection || selection.isCollapsed || selection.rangeCount === 0) {
        setSpot(null);
        return;
      }
      const range = selection.getRangeAt(0);
      const text = selection.toString().trim();
      const inside =
        container.contains(range.commonAncestorContainer) &&
        // Not text selected in the floating actions or a block's buttons.
        !(
          range.commonAncestorContainer.parentElement?.closest('button, .selection-actions') ?? null
        );
      if (!inside || !text) {
        setSpot(null);
        return;
      }
      const box = range.getBoundingClientRect();
      const frame = container.getBoundingClientRect();
      // Below the selection (the phone's own menu sits above it), at its start edge (right in
      // RTL); above it when the add bar at the bottom of the screen would cover it.
      const below = box.bottom + ACTIONS_HEIGHT + 8 < window.innerHeight - BOTTOM_BAR;
      const next = {
        text,
        top: Math.round(
          below ? box.bottom - frame.top + 8 : box.top - frame.top - ACTIONS_HEIGHT - 8,
        ),
        start: Math.round(Math.max(0, Math.min(frame.right - box.right, frame.width - 260))),
      };
      // Dragging a selection fires this many times a second; re-render only when it moved.
      setSpot((last) =>
        last && last.text === next.text && last.top === next.top && last.start === next.start
          ? last
          : next,
      );
    };
    // At most once a frame.
    let queued = 0;
    const schedule = () => {
      cancelAnimationFrame(queued);
      queued = requestAnimationFrame(update);
    };
    document.addEventListener('selectionchange', schedule);
    return () => {
      cancelAnimationFrame(queued);
      document.removeEventListener('selectionchange', schedule);
    };
  }, [containerRef]);

  return spot;
}
