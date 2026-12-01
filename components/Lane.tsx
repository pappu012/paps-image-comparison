"use client";

import { useRef, useState, useEffect, DragEvent, MouseEvent } from "react";
import { LaneData, CursorPos, StickyGuide } from "./ComparisonTool";
import { HtmlFolderEntry, readDirectoryEntry } from "@/lib/htmlFolder";
import FilePreview from "./FilePreview";
import { PRESET_SIZE_GROUPS } from "@/lib/presetSizes";
import { loadPdfDocument, renderPdfPageToDataUrl } from "@/lib/pdfRender";
import type { PDFDocumentProxy } from "pdfjs-dist";

const ACCEPTED = [
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "image/svg+xml",
  "video/mp4",
  "video/webm",
  "application/pdf",
  "text/html",
];

const VIEWPORT_PRESETS: { label: string; w: number | null; h: number | null }[] = [
  { label: "Auto", w: null, h: null },
];

const MM_TO_PX = 96 / 25.4;

function convertSize(value: number, from: "px" | "mm", to: "px" | "mm"): number {
  if (from === to) return value;
  const px = from === "mm" ? value * MM_TO_PX : value;
  return to === "mm" ? px / MM_TO_PX : px;
}

const TYPE_COLORS: Record<string, string> = {
  JPG: "#e8965a",
  JPEG: "#e8965a",
  PNG: "#5ab0e8",
  GIF: "#9c5ae8",
  WEBP: "#5ae896",
  SVG: "#e8d65a",
  MP4: "#e85a5a",
  WEBM: "#e85a9c",
  PDF: "#e85a5a",
  HTML: "#e8a05a",
  URL: "#4a9eff",
};

interface OverlayItem {
  id: string;
  name: string;
  url: string;
  isPdf: boolean;
  pdfPageNum: number;
  pdfPageCount: number;
  offsetX: number;
  offsetY: number;
  scale: number;
}

const OVERLAY_MIN_SCALE = 0.1;
const OVERLAY_MAX_SCALE = 4;

interface Props {
  lane: LaneData;
  zoom: number;
  viewMode: "side-by-side" | "stacked" | "grid" | "slider" | "check";
  canRemove: boolean;
  canMoveLeft?: boolean;
  canMoveRight?: boolean;
  showGuides?: boolean;
  guideOpacity?: number;
  cursorPos?: CursorPos;
  stickyGuides?: StickyGuide[];
  onCursorMove?: (pos: CursorPos) => void;
  showMagnifier?: boolean;
  magnifierZoom?: number;
  onMagnifierZoomChange?: (delta: number) => void;
  onAddStickyGuide?: (x: number, y: number) => void;
  onRemoveStickyGuide?: (id: string) => void;
  onUpdateStickyGuide?: (id: string, color: string) => void;
  onSetAsset: (file: File) => void;
  onSetHtmlFolder: (entries: HtmlFolderEntry[]) => void;
  onSetUrl: (url: string) => void;
  onApplyUrlToAll?: (url: string) => void;
  onClear: () => void;
  onRemove: () => void;
  onLabelChange: (label: string) => void;
  onMoveLeft?: () => void;
  onMoveRight?: () => void;
  onReorder?: (fromId: string) => void;
  refreshSignal?: number;
  viewportSync?: { w: number | null; h: number | null; nonce: number } | null;
  onApplyViewportToAll?: (w: number | null, h: number | null) => void;
  sizePanelSync?: { open: boolean; nonce: number; pulse?: boolean } | null;
  onSetSizePanelAll?: (open: boolean, pulse?: boolean) => void;
  onViewportChange?: (w: number | null, h: number | null) => void;
}

export default function Lane({
  lane,
  zoom,
  viewMode,
  canRemove,
  canMoveLeft,
  canMoveRight,
  showGuides,
  guideOpacity = 1,
  cursorPos,
  stickyGuides = [],
  onCursorMove,
  showMagnifier,
  magnifierZoom = 3,
  onMagnifierZoomChange,
  onAddStickyGuide,
  onRemoveStickyGuide,
  onUpdateStickyGuide,
  onSetAsset,
  onSetHtmlFolder,
  onSetUrl,
  onApplyUrlToAll,
  onClear,
  onRemove,
  onLabelChange,
  onMoveLeft,
  onMoveRight,
  onReorder,
  refreshSignal,
  viewportSync,
  onApplyViewportToAll,
  sizePanelSync,
  onSetSizePanelAll,
  onViewportChange,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const overlayInputRef = useRef<HTMLInputElement>(null);
  const contentAreaRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const isMountRef = useRef(true);

  const [dragging, setDragging] = useState(false);
  const [hoveredGuideId, setHoveredGuideId] = useState<string | null>(null);
  const [colorPickingId, setColorPickingId] = useState<string | null>(null);
  const [laneDropOver, setLaneDropOver] = useState(false);
  const [editingLabel, setEditingLabel] = useState(false);
  const [labelDraft, setLabelDraft] = useState(lane.label);
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [urlDraft, setUrlDraft] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [htmlDimensions, setHtmlDimensions] = useState<{ w: number; h: number } | null>(null);
  const [viewportW, setViewportW] = useState<number | null>(lane.initialViewport?.w ?? null);
  const [viewportH, setViewportH] = useState<number | null>(lane.initialViewport?.h ?? null);
  const [customW, setCustomW] = useState(lane.initialViewport ? String(lane.initialViewport.w) : "1280");
  const [customH, setCustomH] = useState(lane.initialViewport ? String(lane.initialViewport.h) : "800");
  const [customUnit, setCustomUnit] = useState<"px" | "mm">("px");
  const [customActive, setCustomActive] = useState(!!lane.initialViewport);
  const [showViewportPanel, setShowViewportPanel] = useState(false);
  const [sizeButtonPulseKey, setSizeButtonPulseKey] = useState(0);
  const [overlayItems, setOverlayItems] = useState<OverlayItem[]>([]);
  const [activeOverlayId, setActiveOverlayId] = useState<string | null>(null);
  const [overlayOpacity, setOverlayOpacity] = useState(50);
  const [opacityDraft, setOpacityDraft] = useState<string | null>(null);
  const [sizeDraft, setSizeDraft] = useState<string | null>(null);
  const [overlayInvert, setOverlayInvert] = useState(false);
  const [overlayDifference, setOverlayDifference] = useState(false);
  const [overlayStretch, setOverlayStretch] = useState(false);
  const [showOverlayPanel, setShowOverlayPanel] = useState(false);
  const [showToolMenu, setShowToolMenu] = useState(false);
  const [overlayLoading, setOverlayLoading] = useState(false);
  const [overlayDragging, setOverlayDragging] = useState(false);
  const [overlayResizing, setOverlayResizing] = useState(false);
  const overlayImgWrapperRef = useRef<HTMLDivElement>(null);
  const overlayPdfDocsRef = useRef<Map<string, PDFDocumentProxy>>(new Map());
  const overlayItemsRef = useRef<OverlayItem[]>([]);
  overlayItemsRef.current = overlayItems;
  const activeOverlay = overlayItems.find((o) => o.id === activeOverlayId) ?? null;

  useEffect(() => {
    setSizeDraft(null);
  }, [activeOverlayId]);
  const [mainPdfPageNum, setMainPdfPageNum] = useState(1);
  const [mainPdfPageCount, setMainPdfPageCount] = useState(0);
  const [mainPdfRendering, setMainPdfRendering] = useState(false);
  const [mainPdfImageUrl, setMainPdfImageUrl] = useState<string | null>(null);
  const mainPdfDocRef = useRef<PDFDocumentProxy | null>(null);

  // Render the main asset's PDF pages as plain images (no embedded PDF
  // viewer/toolbar), same treatment as the overlay.
  useEffect(() => {
    if (lane.asset?.type !== "pdf" || !lane.asset.file) {
      mainPdfDocRef.current = null;
      setMainPdfImageUrl(null);
      setMainPdfPageCount(0);
      setMainPdfPageNum(1);
      return;
    }
    const file = lane.asset.file;
    let cancelled = false;
    setMainPdfRendering(true);
    setMainPdfImageUrl(null);
    (async () => {
      try {
        const pdf = await loadPdfDocument(file);
        if (cancelled) return;
        mainPdfDocRef.current = pdf;
        const dataUrl = await renderPdfPageToDataUrl(pdf, 1);
        if (cancelled) return;
        setMainPdfImageUrl(dataUrl);
        setMainPdfPageCount(pdf.numPages);
        setMainPdfPageNum(1);
      } catch (err) {
        if (!cancelled) console.error(err);
      } finally {
        if (!cancelled) setMainPdfRendering(false);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lane.asset?.id, lane.asset?.type]);

  const goToMainPdfPage = async (page: number) => {
    const pdf = mainPdfDocRef.current;
    if (!pdf || page < 1 || page > pdf.numPages || mainPdfRendering) return;
    setMainPdfRendering(true);
    try {
      const dataUrl = await renderPdfPageToDataUrl(pdf, page);
      setMainPdfImageUrl(dataUrl);
      setMainPdfPageNum(page);
    } catch (err) {
      console.error(err);
    } finally {
      setMainPdfRendering(false);
    }
  };

  // Report this lane's custom viewport size upward so other views (e.g. the
  // slider) can reuse it instead of ignoring it.
  useEffect(() => {
    onViewportChange?.(viewportW, viewportH);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewportW, viewportH]);

  // Track rendered pixel size for HTML assets
  useEffect(() => {
    if (lane.asset?.type !== "html" || !contentAreaRef.current) {
      setHtmlDimensions(null);
      return;
    }
    const el = contentAreaRef.current;
    const update = () => setHtmlDimensions({ w: el.clientWidth, h: el.clientHeight });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [lane.asset?.type]);

  useEffect(() => {
    if (isMountRef.current) {
      isMountRef.current = false;
      return;
    }
    setRefreshKey((k) => k + 1);
  }, [refreshSignal]);

  // Adopt a screen size broadcast from another panel's "Apply to all"
  useEffect(() => {
    if (!viewportSync) return;
    const { w, h } = viewportSync;
    setViewportW(w);
    setViewportH(h);
    const matchesPreset = VIEWPORT_PRESETS.some((p) => p.w === w && p.h === h);
    setCustomActive(!matchesPreset);
    if (!matchesPreset) {
      setCustomUnit("px");
      if (w != null) setCustomW(String(w));
      if (h != null) setCustomH(String(h));
    }
  }, [viewportSync]);

  // Adopt an open/close broadcast for the size panel from another panel
  useEffect(() => {
    if (!sizePanelSync) return;
    setShowViewportPanel(sizePanelSync.open);
    // Keep only one floating tool panel open per lane.
    if (sizePanelSync.open) { setShowOverlayPanel(false); setShowUrlInput(false); }
    if (!sizePanelSync.open && sizePanelSync.pulse) {
      setSizeButtonPulseKey((k) => k + 1);
    }
  }, [sizePanelSync]);

  // Set webkitdirectory on folder input (not in React's type defs)
  useEffect(() => {
    if (folderInputRef.current) {
      folderInputRef.current.setAttribute("webkitdirectory", "");
    }
  }, []);

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    if (!ACCEPTED.includes(file.type)) {
      alert(`Unsupported file type: ${file.type || file.name}`);
      return;
    }
    onSetAsset(file);
  };

  const handleFolderInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const entries: HtmlFolderEntry[] = Array.from(files).map((f) => ({
      file: f,
      relativePath: (f as unknown as { webkitRelativePath: string }).webkitRelativePath || f.name,
    }));
    onSetHtmlFolder(entries);
    // reset so the same folder can be re-selected
    e.target.value = "";
  };

  const handleDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);

    // Check if a directory was dropped
    const items = Array.from(e.dataTransfer.items);
    for (const item of items) {
      const entry = item.webkitGetAsEntry?.();
      if (entry?.isDirectory) {
        try {
          const folderEntries = await readDirectoryEntry(
            entry as FileSystemDirectoryEntry,
            entry.name
          );
          onSetHtmlFolder(folderEntries);
        } catch {
          alert("Could not read folder contents.");
        }
        return;
      }
    }

    // Regular file drop
    if (e.dataTransfer.files.length > 0) {
      handleFiles(e.dataTransfer.files);
      return;
    }

    // Dragging an <img> from a webpage carries a URL, not a File — fall
    // back to the same "paste URL" path used by the URL input.
    const uriList = e.dataTransfer.getData("text/uri-list");
    const html = e.dataTransfer.getData("text/html");
    const plain = e.dataTransfer.getData("text/plain");
    let url = uriList
      .split("\n")
      .map((line) => line.trim())
      .find((line) => line && !line.startsWith("#"));
    if (!url && html) {
      url = html.match(/<img[^>]+src=["']([^"']+)["']/i)?.[1];
    }
    if (!url && (plain.startsWith("http://") || plain.startsWith("https://"))) {
      url = plain.trim();
    }
    if (url && (url.startsWith("http://") || url.startsWith("https://"))) {
      onSetUrl(url);
    }
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(true);
  };

  const handleDragLeave = () => setDragging(false);

  const handleContentMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    if (!showGuides && !showMagnifier) return;
    const rect = e.currentTarget.getBoundingClientRect();
    onCursorMove?.({
      x: (e.clientX - rect.left) / rect.width,
      y: (e.clientY - rect.top) / rect.height,
    });
  };

  const handleContentMouseLeave = () => {
    if (showGuides || showMagnifier) onCursorMove?.(null);
  };

  // Native (non-passive) listener so preventDefault actually stops the panel from scrolling while adjusting loupe zoom
  useEffect(() => {
    const el = contentAreaRef.current;
    if (!el) return;
    const handler = (e: globalThis.WheelEvent) => {
      if (!showMagnifier || !onMagnifierZoomChange || lane.asset?.type !== "image") return;
      e.preventDefault();
      onMagnifierZoomChange(e.deltaY > 0 ? -0.25 : 0.25);
    };
    el.addEventListener("wheel", handler, { passive: false });
    return () => el.removeEventListener("wheel", handler);
  }, [showMagnifier, onMagnifierZoomChange, lane.asset?.type]);

  const MAGNIFIER_SIZE = 180;

  const getMagnifierLens = () => {
    if (!showMagnifier || !cursorPos || lane.asset?.type !== "image") return null;
    const contRect = contentAreaRef.current?.getBoundingClientRect();
    const imgRect = imgRef.current?.getBoundingClientRect();
    if (!contRect || !imgRect || imgRect.width === 0 || imgRect.height === 0) return null;

    const cursorPxX = cursorPos.x * contRect.width;
    const cursorPxY = cursorPos.y * contRect.height;
    const imgLeft = imgRect.left - contRect.left;
    const imgTop = imgRect.top - contRect.top;

    const ix = (cursorPxX - imgLeft) / imgRect.width;
    const iy = (cursorPxY - imgTop) / imgRect.height;
    if (ix < 0 || ix > 1 || iy < 0 || iy > 1) return null;

    const bgWidth = imgRect.width * magnifierZoom;
    const bgHeight = imgRect.height * magnifierZoom;

    return {
      left: cursorPxX - MAGNIFIER_SIZE / 2,
      top: cursorPxY - MAGNIFIER_SIZE / 2,
      bgWidth,
      bgHeight,
      bgPosX: -(ix * bgWidth) + MAGNIFIER_SIZE / 2,
      bgPosY: -(iy * bgHeight) + MAGNIFIER_SIZE / 2,
    };
  };

  const submitUrl = () => {
    const trimmed = urlDraft.trim();
    if (!trimmed) return;
    if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://")) {
      alert("Please enter a valid URL starting with http:// or https://");
      return;
    }
    onSetUrl(trimmed);
    setShowUrlInput(false);
    setUrlDraft("");
  };

  const submitUrlToAll = () => {
    const trimmed = urlDraft.trim();
    if (!trimmed) return;
    if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://")) {
      alert("Please enter a valid URL starting with http:// or https://");
      return;
    }
    onApplyUrlToAll?.(trimmed);
    setShowUrlInput(false);
    setUrlDraft("");
  };

  const commitLabel = () => {
    setEditingLabel(false);
    if (labelDraft.trim()) onLabelChange(labelDraft.trim());
    else setLabelDraft(lane.label);
  };

  const updateOverlayItem = (id: string, patch: Partial<OverlayItem>) => {
    setOverlayItems((prev) => prev.map((o) => (o.id === id ? { ...o, ...patch } : o)));
  };

  // Adds one or more images/PDFs to the overlay library — each becomes its
  // own thumbnail the user can switch between, like a reference image set.
  const addOverlayFiles = async (files: FileList | null) => {
    const list = files ? Array.from(files) : [];
    if (list.length === 0) return;
    setOverlayLoading(true);
    let lastId: string | null = null;
    try {
      for (const file of list) {
        const id = crypto.randomUUID();
        if (file.type === "application/pdf") {
          try {
            const pdf = await loadPdfDocument(file);
            overlayPdfDocsRef.current.set(id, pdf);
            const dataUrl = await renderPdfPageToDataUrl(pdf, 1);
            setOverlayItems((prev) => [...prev, {
              id, name: file.name, url: dataUrl, isPdf: true,
              pdfPageNum: 1, pdfPageCount: pdf.numPages, offsetX: 0, offsetY: 0, scale: 1,
            }]);
          } catch (err) {
            console.error(err);
            alert(`Could not read "${file.name}" as a PDF.`);
            continue;
          }
        } else {
          setOverlayItems((prev) => [...prev, {
            id, name: file.name, url: URL.createObjectURL(file), isPdf: false,
            pdfPageNum: 1, pdfPageCount: 0, offsetX: 0, offsetY: 0, scale: 1,
          }]);
        }
        lastId = id;
      }
    } finally {
      setOverlayLoading(false);
      if (lastId) setActiveOverlayId(lastId);
    }
  };

  const goToOverlayPdfPage = async (page: number) => {
    const item = activeOverlay;
    const pdf = item && overlayPdfDocsRef.current.get(item.id);
    if (!item || !pdf || page < 1 || page > pdf.numPages || overlayLoading) return;
    setOverlayLoading(true);
    try {
      const dataUrl = await renderPdfPageToDataUrl(pdf, page);
      updateOverlayItem(item.id, { url: dataUrl, pdfPageNum: page });
    } catch (err) {
      console.error(err);
    } finally {
      setOverlayLoading(false);
    }
  };

  const removeOverlayItem = (id: string) => {
    const item = overlayItemsRef.current.find((o) => o.id === id);
    if (item?.url.startsWith("blob:")) URL.revokeObjectURL(item.url);
    overlayPdfDocsRef.current.delete(id);
    setOverlayItems((prev) => {
      const next = prev.filter((o) => o.id !== id);
      setActiveOverlayId((current) => {
        if (current !== id) return current;
        return next[next.length - 1]?.id ?? null;
      });
      return next;
    });
  };

  const resetActiveOverlayPosition = () => {
    if (activeOverlayId) updateOverlayItem(activeOverlayId, { offsetX: 0, offsetY: 0 });
  };

  const resetActiveOverlayScale = () => {
    if (activeOverlayId) updateOverlayItem(activeOverlayId, { scale: 1 });
  };

  const handleOverlayDragStart = (e: MouseEvent<HTMLDivElement>) => {
    if (!activeOverlay) return;
    e.preventDefault();
    setOverlayDragging(true);
    const id = activeOverlay.id;
    const startX = e.clientX;
    const startY = e.clientY;
    const baseX = activeOverlay.offsetX;
    const baseY = activeOverlay.offsetY;
    const move = (ev: globalThis.MouseEvent) => {
      updateOverlayItem(id, { offsetX: baseX + (ev.clientX - startX), offsetY: baseY + (ev.clientY - startY) });
    };
    const up = () => {
      setOverlayDragging(false);
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  };

  // Corner-handle drag resize — scales the overlay from its center, measured
  // by how far the cursor moves relative to the image's own rendered size
  // (so it feels proportional whether the image is tiny or huge on screen).
  const handleOverlayResizeStart = (e: MouseEvent<HTMLDivElement>) => {
    if (!activeOverlay) return;
    e.preventDefault();
    e.stopPropagation();
    const wrapper = overlayImgWrapperRef.current;
    if (!wrapper) return;
    const rect = wrapper.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const startDist = Math.hypot(e.clientX - centerX, e.clientY - centerY) || 1;
    const baseScale = activeOverlay.scale;
    const id = activeOverlay.id;
    setOverlayResizing(true);
    const move = (ev: globalThis.MouseEvent) => {
      const dist = Math.hypot(ev.clientX - centerX, ev.clientY - centerY);
      const next = Math.min(OVERLAY_MAX_SCALE, Math.max(OVERLAY_MIN_SCALE, baseScale * (dist / startDist)));
      updateOverlayItem(id, { scale: next });
    };
    const up = () => {
      setOverlayResizing(false);
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  };

  // Ctrl/Cmd + scroll-wheel over the overlay also resizes it, for quick
  // fine-tuning without reaching for the slider or the corner handle.
  const handleOverlayWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!activeOverlay || !(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    e.stopPropagation();
    const factor = e.deltaY > 0 ? 0.95 : 1.05;
    const next = Math.min(OVERLAY_MAX_SCALE, Math.max(OVERLAY_MIN_SCALE, activeOverlay.scale * factor));
    updateOverlayItem(activeOverlay.id, { scale: next });
  };

  useEffect(() => {
    return () => {
      for (const item of overlayItemsRef.current) {
        if (item.url.startsWith("blob:")) URL.revokeObjectURL(item.url);
      }
    };
  }, []);

  const ext = lane.asset?.ext ?? "";
  const extColor = TYPE_COLORS[ext] ?? "#888";
  const isStacked = viewMode === "stacked";
  const isGrid = viewMode === "grid";
  const isFolder = !!lane.asset?.folderName;

  return (
    <div
      className={`relative flex flex-col rounded-2xl overflow-hidden shrink-0 glass-card ${isStacked ? "w-full" : "flex-1 min-w-0"}`}
      style={{
        borderColor: laneDropOver ? "rgb(255, 220, 30)" : dragging ? "var(--accent)" : "var(--border)",
        minHeight: isStacked ? "320px" : undefined,
        height: isStacked ? "320px" : isGrid ? undefined : "100%",
        transition: "border-color 0.15s ease",
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("lane-reorder")) {
          e.preventDefault();
          setLaneDropOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setLaneDropOver(false);
        }
      }}
      onDrop={(e) => {
        const fromId = e.dataTransfer.getData("lane-reorder");
        if (fromId) {
          e.preventDefault();
          setLaneDropOver(false);
          onReorder?.(fromId);
        }
      }}
    >
      {/* Viewport toolbar — HTML and URL (floating popover) */}
      {(lane.asset?.type === "html" || lane.asset?.type === "url") && showViewportPanel && !showToolMenu && (
        <div
          className="lane-popover absolute left-2 right-2 z-40 flex flex-col gap-2.5 p-3 rounded-xl glass-panel"
          style={{ top: 52, border: "1px solid var(--border)" }}
        >
          {/* Header */}
          <div className="flex items-center justify-between">
            <span style={{ fontSize: 12, fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase", color: "var(--text-muted)" }}>
              Screen size
            </span>
            <button
              onClick={() => {
                if (onSetSizePanelAll) onSetSizePanelAll(false, true);
                else setShowViewportPanel(false);
              }}
              className="lane-tool-btn"
              style={{ width: 22, height: 22, color: "var(--text-muted)" }}
              title="Close the size panel on every panel"
              aria-label="Close size panel"
            >
              <svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 5l10 10M15 5 5 15" />
              </svg>
            </button>
          </div>

          {/* Preset chips */}
          <div className="flex flex-wrap items-center gap-1">
            {VIEWPORT_PRESETS.map((preset) => {
              const isActive = !customActive && viewportW === preset.w && viewportH === preset.h;
              return (
                <button
                  key={preset.label}
                  onClick={() => { setViewportW(preset.w); setViewportH(preset.h); setCustomActive(false); }}
                  className="shrink-0 rounded-full transition-colors"
                  style={{
                    fontSize: 13, fontWeight: 500, padding: "2px 10px",
                    background: isActive ? "var(--accent)" : "var(--surface)",
                    color: isActive ? "var(--accent-text)" : "var(--text-muted)",
                    border: `1px solid ${isActive ? "var(--accent)" : "var(--border)"}`,
                  }}
                >
                  {preset.label}
                </button>
              );
            })}

            <select
              value=""
              onChange={(e) => {
                const key = e.target.value;
                e.target.value = "";
                if (!key) return;
                for (const group of PRESET_SIZE_GROUPS) {
                  const size = group.sizes.find((s) => s.key === key);
                  if (size) {
                    const unit: "px" | "mm" = group.category.includes("(mm)") ? "mm" : "px";
                    setCustomUnit(unit);
                    setCustomW(String(size.w));
                    setCustomH(String(size.h));
                    setViewportW(Math.round(convertSize(size.w, unit, "px")));
                    setViewportH(Math.round(convertSize(size.h, unit, "px")));
                    setCustomActive(true);
                    break;
                  }
                }
              }}
              className="shrink-0 rounded-full transition-colors"
              title="Pick an ad / social / print preset size"
              style={{
                fontSize: 13,
                padding: "2px 8px",
                background: "var(--surface)",
                color: "var(--text-muted)",
                border: `1px solid var(--border)`,
                outline: "none",
                maxWidth: 130,
              }}
            >
              <option value="">Preset sizes…</option>
              {PRESET_SIZE_GROUPS.map((group) => (
                <optgroup key={group.category} label={group.category}>
                  {group.sizes.map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.label} ({s.w}×{s.h})
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>

          {/* Custom size row */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span style={{ fontSize: 13, color: "var(--text-muted)", flexShrink: 0 }}>Custom</span>
            <input
              type="number"
              value={customW}
              min={customUnit === "mm" ? 10 : 100}
              max={customUnit === "mm" ? 3000 : 3840}
              title={`Custom width (${customUnit})`}
              onChange={(e) => {
                setCustomW(e.target.value);
                const w = parseFloat(e.target.value);
                const h = parseFloat(customH);
                if (w > 0 && h > 0) {
                  setViewportW(Math.round(convertSize(w, customUnit, "px")));
                  setViewportH(Math.round(convertSize(h, customUnit, "px")));
                  setCustomActive(true);
                }
              }}
              style={{
                width: 60, fontSize: 13, textAlign: "center",
                padding: "3px 4px", borderRadius: 6, outline: "none",
                background: customActive ? "color-mix(in srgb, var(--accent) 15%, transparent)" : "var(--surface)",
                border: `1px solid ${customActive ? "var(--accent)" : "var(--border)"}`,
                color: "var(--text)",
              }}
            />
            <span style={{ fontSize: 13, color: "var(--text-muted)", flexShrink: 0 }}>×</span>
            <input
              type="number"
              value={customH}
              min={customUnit === "mm" ? 10 : 100}
              max={customUnit === "mm" ? 3000 : 2160}
              title={`Custom height (${customUnit})`}
              onChange={(e) => {
                setCustomH(e.target.value);
                const w = parseFloat(customW);
                const h = parseFloat(e.target.value);
                if (w > 0 && h > 0) {
                  setViewportW(Math.round(convertSize(w, customUnit, "px")));
                  setViewportH(Math.round(convertSize(h, customUnit, "px")));
                  setCustomActive(true);
                }
              }}
              style={{
                width: 60, fontSize: 13, textAlign: "center",
                padding: "3px 4px", borderRadius: 6, outline: "none",
                background: customActive ? "color-mix(in srgb, var(--accent) 15%, transparent)" : "var(--surface)",
                border: `1px solid ${customActive ? "var(--accent)" : "var(--border)"}`,
                color: "var(--text)",
              }}
            />

            <div
              className="flex items-center shrink-0 rounded-full overflow-hidden"
              style={{ border: "1px solid var(--border)" }}
              title="Switch the unit for the custom width/height fields"
            >
              {(["px", "mm"] as const).map((unit) => (
                <button
                  key={unit}
                  onClick={() => {
                    if (unit === customUnit) return;
                    const w = parseFloat(customW);
                    const h = parseFloat(customH);
                    if (w > 0) setCustomW(String(Math.round(convertSize(w, customUnit, unit) * 100) / 100));
                    if (h > 0) setCustomH(String(Math.round(convertSize(h, customUnit, unit) * 100) / 100));
                    setCustomUnit(unit);
                  }}
                  className="shrink-0 transition-colors"
                  style={{
                    fontSize: 11, fontWeight: 600,
                    padding: "3px 8px",
                    background: customUnit === unit ? "var(--accent)" : "transparent",
                    color: customUnit === unit ? "var(--accent-text)" : "var(--text-muted)",
                  }}
                >
                  {unit}
                </button>
              ))}
            </div>

            <div style={{ flex: 1, minWidth: 8 }} />

            <button
              onClick={() => onApplyViewportToAll?.(viewportW, viewportH)}
              className="shrink-0 rounded-full transition-transform hover:scale-[1.03]"
              style={{
                fontSize: 13, fontWeight: 600,
                padding: "3px 12px",
                background: "var(--accent)",
                color: "var(--accent-text)",
                whiteSpace: "nowrap",
              }}
              title="Apply this screen size to every panel"
            >
              Apply to all
            </button>
          </div>
        </div>
      )}

      {/* Lane header */}
      <div
        className="relative z-20 flex items-center justify-between px-3.5 shrink-0"
        style={{ borderBottom: "1px solid var(--border)", background: "var(--surface-2)", height: 48, minHeight: 48 }}
      >
        <div className="flex items-center gap-2 min-w-0">
          {lane.asset && (
            <span
              className="w-1.5 h-1.5 rounded-full shrink-0"
              style={{ background: "var(--accent)", boxShadow: "0 0 0 3px color-mix(in srgb, var(--accent) 20%, transparent)" }}
            />
          )}
          <div
            draggable
            onDragStart={(e: DragEvent<HTMLDivElement>) => {
              e.dataTransfer.setData("lane-reorder", lane.id);
              e.dataTransfer.effectAllowed = "move";
            }}
            className="cursor-grab active:cursor-grabbing flex items-center justify-center shrink-0 select-none rounded transition-colors text-(--text-muted) hover:text-(--accent) hover:bg-(--surface-2)"
            style={{ width: 16, height: 22, marginRight: -2 }}
            title="Drag to reorder lane"
          >
            <svg viewBox="0 0 8 16" width="9" height="16" fill="currentColor">
              <circle cx="2" cy="2.5" r="1.4" />
              <circle cx="6" cy="2.5" r="1.4" />
              <circle cx="2" cy="8" r="1.4" />
              <circle cx="6" cy="8" r="1.4" />
              <circle cx="2" cy="13.5" r="1.4" />
              <circle cx="6" cy="13.5" r="1.4" />
            </svg>
          </div>
          {editingLabel ? (
            <input
              autoFocus
              value={labelDraft}
              onChange={(e) => setLabelDraft(e.target.value)}
              onBlur={commitLabel}
              onKeyDown={(e) => {
                if (e.key === "Enter") commitLabel();
                if (e.key === "Escape") {
                  setLabelDraft(lane.label);
                  setEditingLabel(false);
                }
              }}
              className="text-sm font-medium bg-transparent outline-none border-b w-28"
              style={{ borderColor: "var(--accent)", color: "var(--text)" }}
            />
          ) : (
            <button
              onClick={() => {
                setLabelDraft(lane.label);
                setEditingLabel(true);
              }}
              className="flex items-center gap-1 text-sm font-semibold hover:underline truncate group"
              style={{ color: "var(--text)" }}
              title="Click to rename"
            >
              {lane.label}
              <svg
                viewBox="0 0 12 12"
                width="13"
                height="13"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="shrink-0 transition-opacity opacity-70 group-hover:opacity-100"
                style={{ color: "var(--accent)" }}
              >
                <path d="M8.5 1.5 10.5 3.5 4 10H2v-2z" />
              </svg>
            </button>
          )}

          {lane.asset && (
            <span
              className="text-xs px-2 py-0.5 rounded-full font-mono font-bold shrink-0"
              style={{ background: extColor + "22", color: extColor }}
            >
              {isFolder ? "FOLDER" : ext}
            </span>
          )}

          {lane.asset && (isFolder || lane.asset.file) && (
            <span
              className="text-xs truncate min-w-0 flex-1"
              style={{ color: "var(--text-muted)", direction: "rtl", textAlign: "left" }}
              title={lane.asset.folderName ?? lane.asset.displayName ?? lane.asset.file?.name ?? ""}
            >
              {isFolder ? `${lane.asset.folderName}/` : (lane.asset.displayName ?? lane.asset.file?.name ?? "")}
            </span>
          )}
        </div>

        <div className="relative flex items-center shrink-0">
          <button
            key={sizeButtonPulseKey}
            onClick={() => setShowToolMenu((v) => !v)}
            className="flex items-center gap-1.5 shrink-0 rounded-full px-3 h-8 transition-colors hover:bg-white/5"
            style={{
              color: showToolMenu ? "var(--text)" : "var(--text)",
              border: `1px solid ${showToolMenu ? "var(--accent)" : "var(--border)"}`,
              animation: sizeButtonPulseKey > 0 ? "vc-size-pulse 0.5s ease-in-out 5" : undefined,
            }}
            title="Lane tools"
            aria-label="Lane tools"
            aria-haspopup="menu"
            aria-expanded={showToolMenu}
          >
            <svg viewBox="0 0 20 20" width="18" height="18" fill="currentColor">
              <circle cx="10" cy="4" r="1.7" />
              <circle cx="10" cy="10" r="1.7" />
              <circle cx="10" cy="16" r="1.7" />
            </svg>
            <span style={{ fontSize: 14, fontWeight: 600 }}>Tools</span>
          </button>

          {showToolMenu && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setShowToolMenu(false)} />
              <div
                role="menu"
                className="absolute right-0 top-full mt-1 z-50 w-56 rounded-2xl p-1.5 flex flex-col glass-panel"
                style={{ border: "1px solid var(--border)" }}
              >
                {lane.asset && (
                  <>
                    {lane.asset.type === "url" ? (
                      <button
                        role="menuitem"
                        onClick={() => { setShowToolMenu(false); setShowOverlayPanel(false); setShowViewportPanel(false); setUrlDraft(lane.asset!.url); setShowUrlInput(true); }}
                        className="lane-menu-item"
                      >
                        <svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M12.5 3.5 16.5 7.5 7 17H3v-4z" />
                          <path d="M11 5l4 4" />
                        </svg>
                        Edit URL
                      </button>
                    ) : (
                      <button
                        role="menuitem"
                        onClick={() => { setShowToolMenu(false); inputRef.current?.click(); }}
                        className="lane-menu-item"
                      >
                        <svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M10 14V4" />
                          <path d="M6 8l4-4 4 4" />
                          <path d="M4 16h12" />
                        </svg>
                        Replace file
                      </button>
                    )}
                    <button
                      role="menuitem"
                      onClick={() => { setShowToolMenu(false); setRefreshKey((k) => k + 1); }}
                      className="lane-menu-item"
                    >
                      <svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M4 10a6 6 0 0 1 10.2-4.2M16 10a6 6 0 0 1-10.2 4.2" />
                        <path d="M14 2.5V6h-3.5M6 17.5V14h3.5" />
                      </svg>
                      Reload
                    </button>
                    <button
                      role="menuitem"
                      onClick={() => {
                        setShowToolMenu(false);
                        setShowOverlayPanel((v) => {
                          if (!v) { setShowUrlInput(false); setShowViewportPanel(false); }
                          return !v;
                        });
                      }}
                      className="lane-menu-item"
                      style={{ color: showOverlayPanel || overlayItems.length > 0 ? "var(--accent)" : undefined }}
                      title="Overlay a reference image or PDF on top of this lane to check pixel alignment"
                    >
                      <svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="3" y="3" width="11" height="11" rx="1.5" />
                        <rect x="6.5" y="6.5" width="11" height="11" rx="1.5" />
                      </svg>
                      Overlay{overlayItems.length > 0 ? ` (${overlayItems.length})` : ""}
                    </button>
                    {(lane.asset.type === "html" || lane.asset.type === "url") && (
                      <button
                        role="menuitem"
                        onClick={() => {
                          setShowToolMenu(false);
                          const next = !showViewportPanel;
                          if (next) { setShowOverlayPanel(false); setShowUrlInput(false); }
                          if (onSetSizePanelAll) onSetSizePanelAll(next);
                          else setShowViewportPanel(next);
                        }}
                        className="lane-menu-item"
                        style={{ color: showViewportPanel ? "var(--accent)" : undefined }}
                      >
                        <svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M7.5 4H4v3.5" />
                          <path d="M16 7.5V4h-3.5" />
                          <path d="M12.5 16H16v-3.5" />
                          <path d="M4 12.5V16h3.5" />
                        </svg>
                        Custom size
                      </button>
                    )}
                    <button
                      role="menuitem"
                      onClick={() => { setShowToolMenu(false); onClear(); }}
                      className="lane-menu-item"
                    >
                      <svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M5 5l10 10M15 5 5 15" />
                      </svg>
                      Clear
                    </button>
                  </>
                )}
                {(canMoveLeft || canMoveRight) && (
                  <>
                    {(lane.asset || canMoveLeft || canMoveRight) && <div className="lane-menu-sep" />}
                    <button
                      role="menuitem"
                      onClick={() => { setShowToolMenu(false); onMoveLeft?.(); }}
                      disabled={!canMoveLeft}
                      className="lane-menu-item disabled:opacity-30"
                    >
                      <svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M12 5l-5 5 5 5" />
                      </svg>
                      Move left
                    </button>
                    <button
                      role="menuitem"
                      onClick={() => { setShowToolMenu(false); onMoveRight?.(); }}
                      disabled={!canMoveRight}
                      className="lane-menu-item disabled:opacity-30"
                    >
                      <svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M8 5l5 5-5 5" />
                      </svg>
                      Move right
                    </button>
                  </>
                )}
                {canRemove && (
                  <>
                    <div className="lane-menu-sep" />
                    <button
                      role="menuitem"
                      onClick={() => { setShowToolMenu(false); onRemove(); }}
                      className="lane-menu-item"
                      style={{ color: "#e5877a" }}
                    >
                      <svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M4 6h12" />
                        <path d="M8 6V4h4v2" />
                        <path d="M6.5 6l.7 10h5.6l.7-10" />
                      </svg>
                      Remove lane
                    </button>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* PDF page picker for the main asset */}
      {lane.asset?.type === "pdf" && (
        <div
          className="flex items-center gap-2 px-2 shrink-0"
          style={{
            borderBottom: "1px solid var(--border)",
            background: "var(--surface-2)",
            height: 30,
            minHeight: 30,
          }}
        >
          <button
            onClick={() => goToMainPdfPage(mainPdfPageNum - 1)}
            disabled={mainPdfPageNum <= 1 || mainPdfRendering}
            className="shrink-0 rounded transition-colors hover:bg-white/5 disabled:opacity-30"
            style={{ fontSize: 13, padding: "1px 6px", color: "var(--text-muted)" }}
            title="Previous page"
          >
            ‹
          </button>
          <span style={{ fontSize: 13, color: "var(--text-muted)", flexShrink: 0, whiteSpace: "nowrap" }}>
            {mainPdfRendering ? "…" : `Page ${mainPdfPageNum} / ${mainPdfPageCount}`}
          </span>
          <button
            onClick={() => goToMainPdfPage(mainPdfPageNum + 1)}
            disabled={mainPdfPageNum >= mainPdfPageCount || mainPdfRendering}
            className="shrink-0 rounded transition-colors hover:bg-white/5 disabled:opacity-30"
            style={{ fontSize: 13, padding: "1px 6px", color: "var(--text-muted)" }}
            title="Next page"
          >
            ›
          </button>
        </div>
      )}

      {/* Overlay toolbar (floating popover) */}
      {showOverlayPanel && !showToolMenu && (
        <div
          className="lane-popover absolute left-2 right-2 z-40 flex flex-col gap-2.5 p-3 rounded-xl glass-panel overflow-y-auto scrollbar-thin"
          style={{ top: 52, maxHeight: "calc(100% - 64px)", border: "1px solid var(--border)" }}
        >
          {/* Header */}
          <div className="flex items-center justify-between">
            <span style={{ fontSize: 12, fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase", color: "var(--text-muted)" }}>
              Overlay reference
            </span>
            <button
              onClick={() => setShowOverlayPanel(false)}
              className="lane-tool-btn"
              style={{ width: 22, height: 22, color: "var(--text-muted)" }}
              title="Close overlay panel"
              aria-label="Close overlay panel"
            >
              <svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 5l10 10M15 5 5 15" />
              </svg>
            </button>
          </div>

          {/* Thumbnail tiles — the overlay image library */}
          <div className="flex flex-wrap items-center gap-1.5">
            {overlayItems.map((item) => (
              <button
                key={item.id}
                onClick={() => setActiveOverlayId(item.id)}
                className="relative shrink-0 rounded-lg overflow-hidden group"
                title={item.name}
                style={{
                  width: 36,
                  height: 36,
                  border: `2px solid ${activeOverlayId === item.id ? "var(--accent)" : "var(--border)"}`,
                  background: "var(--surface)",
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={item.url}
                  alt={item.name}
                  style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                />
                <span
                  role="button"
                  tabIndex={-1}
                  onClick={(e) => { e.stopPropagation(); removeOverlayItem(item.id); }}
                  className="absolute top-0 right-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                  style={{ width: 15, height: 15, fontSize: 9, lineHeight: 1, background: "rgba(0,0,0,0.65)", color: "#fff" }}
                  title="Remove this image"
                >
                  ✕
                </span>
              </button>
            ))}
            <button
              onClick={() => overlayInputRef.current?.click()}
              className="shrink-0 rounded-lg flex items-center justify-center transition-colors hover:bg-white/5"
              style={{ width: 36, height: 36, border: "1px dashed var(--border-strong, var(--border))", color: "var(--text-muted)", fontSize: 18 }}
              title="Add overlay image(s) or PDF"
            >
              {overlayLoading ? "…" : "+"}
            </button>
            {overlayItems.length === 0 && (
              <span className="flex-1" style={{ fontSize: 13, lineHeight: 1.35, color: "var(--text-muted)", minWidth: 120 }}>
                Add a reference image or PDF to check pixel alignment against this lane.
              </span>
            )}
          </div>

          {/* Controls for the active overlay image */}
          {activeOverlay && (
            <div className="flex flex-col gap-2 pt-2.5" style={{ borderTop: "1px solid var(--border)" }}>
              {/* Name + PDF page nav */}
              <div className="flex items-center gap-2">
                <span className="truncate" style={{ fontSize: 13, fontWeight: 500, color: "var(--text)", maxWidth: 160 }} title={activeOverlay.name}>
                  {activeOverlay.name}
                </span>
                {activeOverlay.isPdf && (
                  <div className="flex items-center gap-1 ml-auto">
                    <button
                      onClick={() => goToOverlayPdfPage(activeOverlay.pdfPageNum - 1)}
                      disabled={activeOverlay.pdfPageNum <= 1 || overlayLoading}
                      className="lane-tool-btn disabled:opacity-30"
                      style={{ width: 22, height: 22, color: "var(--text-muted)", fontSize: 13 }}
                      title="Previous page"
                    >
                      ‹
                    </button>
                    <span style={{ fontSize: 13, color: "var(--text-muted)", whiteSpace: "nowrap" }}>
                      {overlayLoading ? "…" : `${activeOverlay.pdfPageNum} / ${activeOverlay.pdfPageCount}`}
                    </span>
                    <button
                      onClick={() => goToOverlayPdfPage(activeOverlay.pdfPageNum + 1)}
                      disabled={activeOverlay.pdfPageNum >= activeOverlay.pdfPageCount || overlayLoading}
                      className="lane-tool-btn disabled:opacity-30"
                      style={{ width: 22, height: 22, color: "var(--text-muted)", fontSize: 13 }}
                      title="Next page"
                    >
                      ›
                    </button>
                  </div>
                )}
              </div>

              {/* Opacity + Size */}
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                <span style={{ fontSize: 13, color: "var(--text-muted)", flexShrink: 0 }}>Opacity</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={overlayOpacity}
                  onChange={(e) => setOverlayOpacity(Number(e.target.value))}
                  className="overlay-slider"
                  style={{ accentColor: "var(--accent)", flex: "1 1 90px", minWidth: 80 }}
                  title="Overlay opacity"
                />
                <div className="flex items-center" style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 6 }}>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={opacityDraft ?? String(overlayOpacity)}
                    onFocus={(e) => { setOpacityDraft(String(overlayOpacity)); e.target.select(); }}
                    onChange={(e) => { const v = e.target.value; if (/^\d*\.?\d*$/.test(v)) setOpacityDraft(v); }}
                    onBlur={() => {
                      const n = Number(opacityDraft);
                      if (opacityDraft !== null && opacityDraft !== "" && !Number.isNaN(n)) {
                        setOverlayOpacity(Math.min(100, Math.max(0, n)));
                      }
                      setOpacityDraft(null);
                    }}
                    onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
                    className="text-right outline-none bg-transparent"
                    style={{ width: 40, fontSize: 13, padding: "3px 2px 3px 6px", color: "var(--text)" }}
                  />
                  <span style={{ fontSize: 13, color: "var(--text-muted)", padding: "0 6px 0 1px" }}>%</span>
                </div>

                <span style={{ fontSize: 13, color: "var(--text-muted)", flexShrink: 0, marginLeft: 4 }}>Size</span>
                <div className="flex items-center" style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 6 }}>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={sizeDraft ?? String(Math.round(activeOverlay.scale * 1000) / 10)}
                    onFocus={(e) => { setSizeDraft(String(Math.round(activeOverlay.scale * 1000) / 10)); e.target.select(); }}
                    onChange={(e) => { const v = e.target.value; if (/^\d*\.?\d*$/.test(v)) setSizeDraft(v); }}
                    onBlur={() => {
                      const n = Number(sizeDraft);
                      if (sizeDraft !== null && sizeDraft !== "" && !Number.isNaN(n)) {
                        const clamped = Math.min(OVERLAY_MAX_SCALE * 100, Math.max(OVERLAY_MIN_SCALE * 100, n));
                        updateOverlayItem(activeOverlay.id, { scale: clamped / 100 });
                      }
                      setSizeDraft(null);
                    }}
                    onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
                    className="text-right outline-none bg-transparent"
                    style={{ width: 48, fontSize: 13, padding: "3px 2px 3px 6px", color: "var(--text)" }}
                    title="Resize the overlay image — supports decimals, e.g. 10.5"
                  />
                  <span style={{ fontSize: 13, color: "var(--text-muted)", padding: "0 6px 0 1px" }}>%</span>
                </div>
                <button
                  onClick={resetActiveOverlayScale}
                  disabled={activeOverlay.scale === 1}
                  className="lane-tool-btn disabled:opacity-30"
                  style={{ width: 22, height: 22, color: "var(--text-muted)", fontSize: 13 }}
                  title="Reset size to 100%"
                >
                  ↺
                </button>
              </div>

              {/* Blend toggles */}
              <div className="flex flex-wrap items-center gap-1">
                {([
                  { label: "Invert", on: overlayInvert, toggle: () => setOverlayInvert((v) => !v), tip: "Invert the overlay's colours — useful when comparing a light design against a dark render, or vice versa" },
                  { label: "Difference", on: overlayDifference, toggle: () => setOverlayDifference((v) => !v), tip: "Difference blend — mismatched pixels light up, perfectly aligned areas turn black" },
                  { label: "Stretch", on: overlayStretch, toggle: () => setOverlayStretch((v) => !v), tip: "Stretch the overlay to fill the frame, ignoring its native aspect ratio" },
                ] as const).map((t) => (
                  <button
                    key={t.label}
                    onClick={t.toggle}
                    className="shrink-0 rounded-full transition-colors"
                    style={{
                      fontSize: 13, fontWeight: 500, padding: "2px 10px", whiteSpace: "nowrap",
                      background: t.on ? "var(--accent)" : "var(--surface)",
                      color: t.on ? "var(--accent-text)" : "var(--text-muted)",
                      border: `1px solid ${t.on ? "var(--accent)" : "var(--border)"}`,
                    }}
                    title={t.tip}
                  >
                    {t.label}
                  </button>
                ))}

                <div style={{ flex: 1, minWidth: 8 }} />

                <button
                  onClick={resetActiveOverlayPosition}
                  disabled={activeOverlay.offsetX === 0 && activeOverlay.offsetY === 0}
                  className="shrink-0 rounded-full transition-colors hover:bg-white/5 disabled:opacity-30"
                  style={{ fontSize: 13, fontWeight: 500, padding: "2px 10px", color: "var(--text-muted)", whiteSpace: "nowrap" }}
                  title="Centre the overlay inside the container — drag it on the canvas to move it again"
                >
                  ⊙ Center
                </button>
                <button
                  onClick={() => removeOverlayItem(activeOverlay.id)}
                  className="shrink-0 rounded-full transition-colors hover:bg-white/5"
                  style={{ fontSize: 13, fontWeight: 500, padding: "2px 10px", color: "#e5877a", whiteSpace: "nowrap" }}
                  title="Remove this overlay image"
                >
                  Remove
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* URL input bar (floating popover) */}
      {showUrlInput && !showToolMenu && (
        <div
          className="lane-popover absolute left-2 right-2 z-40 flex items-center gap-2 p-2.5 rounded-xl glass-panel"
          style={{ top: 52, border: "1px solid var(--border)" }}
        >
          <input
            autoFocus
            type="url"
            value={urlDraft}
            onChange={(e) => setUrlDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") submitUrl();
              if (e.key === "Escape") { setShowUrlInput(false); setUrlDraft(""); }
            }}
            placeholder="https://..."
            className="flex-1 text-sm px-3 py-1.5 rounded-lg outline-none"
            style={{
              background: "var(--surface)",
              border: "1px solid var(--accent)",
              color: "var(--text)",
              minWidth: 0,
            }}
          />
          <button
            onClick={submitUrl}
            className="text-sm font-medium px-3.5 py-1.5 rounded-lg shrink-0"
            style={{ background: "var(--accent)", color: "var(--accent-text)" }}
          >
            Load
          </button>
          {onApplyUrlToAll && (
            <button
              onClick={submitUrlToAll}
              className="text-sm font-medium px-3.5 py-1.5 rounded-lg shrink-0 whitespace-nowrap"
              style={{ background: "transparent", border: "1px solid var(--accent)", color: "var(--accent)" }}
              title="Load this URL into every lane"
            >
              ⇒ Load to all
            </button>
          )}
          <button
            onClick={() => { setShowUrlInput(false); setUrlDraft(""); }}
            className="lane-tool-btn shrink-0"
            style={{ width: 28, height: 28, color: "var(--text-muted)" }}
            title="Close"
            aria-label="Close URL input"
          >
            <svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 5l10 10M15 5 5 15" />
            </svg>
          </button>
        </div>
      )}

      {/* Drop zone / preview */}
      <div
        ref={contentAreaRef}
        className="flex-1 relative"
        onMouseMove={handleContentMouseMove}
        onMouseLeave={handleContentMouseLeave}
      >
        {/* Scrollable content area */}
        <div className="absolute inset-0 overflow-auto scrollbar-thin">
          {lane.asset ? (
            <div className="relative w-full h-full">
              <FilePreview
                key={refreshKey}
                asset={lane.asset}
                zoom={zoom}
                viewportW={viewportW}
                viewportH={viewportH}
                imgRef={imgRef}
                iframeRef={iframeRef}
                pdfPageUrl={mainPdfImageUrl}
                pdfRendering={mainPdfRendering}
              />
              {activeOverlay && (
                <div
                  className="absolute inset-0 flex items-center justify-center pointer-events-none"
                  style={{
                    opacity: overlayOpacity / 100,
                    mixBlendMode: overlayDifference ? "difference" : "normal",
                  }}
                >
                  <div
                    ref={overlayImgWrapperRef}
                    onMouseDown={handleOverlayDragStart}
                    onWheel={handleOverlayWheel}
                    title="Drag to reposition · Ctrl/Cmd+scroll to resize"
                    className="relative"
                    style={{
                      transform: `translate(${activeOverlay.offsetX}px, ${activeOverlay.offsetY}px) scale(${activeOverlay.scale})`,
                      cursor: overlayDragging ? "grabbing" : "grab",
                      pointerEvents: "auto",
                      lineHeight: 0,
                    }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={activeOverlay.url}
                      alt="Overlay reference"
                      draggable={false}
                      style={overlayStretch ? {
                        width: `${zoom * 100}%`,
                        height: `${zoom * 100}%`,
                        objectFit: "fill",
                        display: "block",
                        filter: overlayInvert ? "invert(1)" : undefined,
                      } : {
                        maxWidth: `${zoom * 100}%`,
                        maxHeight: `${zoom * 100}%`,
                        width: "auto",
                        height: "auto",
                        objectFit: "contain",
                        display: "block",
                        filter: overlayInvert ? "invert(1)" : undefined,
                      }}
                    />
                    {/* Corner resize handle */}
                    <div
                      onMouseDown={handleOverlayResizeStart}
                      title="Drag to resize"
                      className="absolute"
                      style={{
                        right: -6,
                        bottom: -6,
                        width: 13,
                        height: 13,
                        borderRadius: "50%",
                        background: "var(--accent)",
                        border: "2px solid #fff",
                        boxShadow: "0 1px 4px rgba(0,0,0,0.5)",
                        cursor: "nwse-resize",
                        opacity: overlayResizing ? 1 : 0.85,
                        transform: `scale(${1 / activeOverlay.scale})`,
                      }}
                    />
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div
              className="absolute inset-0 flex flex-col items-center justify-center gap-4 cursor-pointer select-none px-4"
              style={{ color: dragging ? "var(--accent)" : "var(--text)" }}
              onClick={() => inputRef.current?.click()}
              onDrop={handleDrop}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
            >
              <div
                className="w-16 h-16 rounded-full flex items-center justify-center text-3xl transition-colors"
                style={{
                  border: `2px dashed ${dragging ? "var(--accent)" : "var(--text-muted)"}`,
                  background: dragging ? "var(--accent)11" : "var(--surface-2)",
                  color: dragging ? "var(--accent)" : "var(--text)",
                }}
              >
                {dragging ? "↓" : "+"}
              </div>
              <div className="text-center flex flex-col items-center gap-3">
                <p className="text-lg font-semibold" style={{ color: "var(--text)" }}>Drop file or folder here</p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    onClick={(e) => { e.stopPropagation(); inputRef.current?.click(); }}
                    className="drop-action-btn"
                    title="Browse for a file"
                  >
                    <svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M10 13V4" /><path d="M6 8l4-4 4 4" /><path d="M4 16h12" />
                    </svg>
                    Browse file
                  </button>
                  <button
                    onClick={(e) => { e.stopPropagation(); folderInputRef.current?.click(); }}
                    className="drop-action-btn"
                    title="Open a folder"
                  >
                    <svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h3l1.5 2h6A1.5 1.5 0 0 1 16.5 8.5V14A1.5 1.5 0 0 1 15 15.5H4.5A1.5 1.5 0 0 1 3 14z" />
                    </svg>
                    Open folder
                  </button>
                  <button
                    onClick={(e) => { e.stopPropagation(); setShowUrlInput(true); }}
                    className="drop-action-btn"
                    title="Paste a URL"
                  >
                    <svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M8 12a3 3 0 0 0 4.2 0l2.3-2.3a3 3 0 0 0-4.2-4.2L9 6.8" />
                      <path d="M12 8a3 3 0 0 0-4.2 0L5.5 10.3a3 3 0 0 0 4.2 4.2L11 13.2" />
                    </svg>
                    Paste URL
                  </button>
                </div>
              </div>
              <div className="text-xs text-center leading-relaxed" style={{ color: "var(--text-muted)" }}>
                JPG · PNG · GIF · WEBP · SVG<br />MP4 · WEBM · PDF · HTML · Folder
              </div>
            </div>
          )}

          {/* Drag overlay when asset loaded */}
          {lane.asset && (
            <div
              className="absolute inset-0"
              onDrop={handleDrop}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              style={{
                background: dragging ? "var(--accent)22" : "transparent",
                border: dragging ? "2px dashed var(--accent)" : "none",
                pointerEvents: dragging ? "auto" : "none",
                transition: "all 0.15s ease",
              }}
            />
          )}
        </div>

        {/* Transparent overlay to capture mouse events over iframes when guides are active */}
        {showGuides && (
          <div
            className="absolute inset-0"
            style={{
              zIndex: 10,
              cursor: dragging ? undefined : "crosshair",
              background: dragging ? "var(--accent)22" : undefined,
              border: dragging ? "2px dashed var(--accent)" : undefined,
            }}
            onMouseMove={handleContentMouseMove}
            onMouseLeave={handleContentMouseLeave}
            onDrop={handleDrop}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              onAddStickyGuide?.(
                (e.clientX - rect.left) / rect.width,
                (e.clientY - rect.top) / rect.height,
              );
            }}
          />
        )}

        {/* Cursor crosshair (ephemeral) */}
        {showGuides && cursorPos && (
          <div className="absolute inset-0 pointer-events-none" style={{ zIndex: 15, opacity: guideOpacity }}>
            <div
              style={{
                position: "absolute", left: 0, right: 0,
                top: `${cursorPos.y * 100}%`, height: 1,
                background: "rgba(255, 220, 30, 0.5)",
                transform: "translateY(-0.5px)",
              }}
            />
            <div
              style={{
                position: "absolute", top: 0, bottom: 0,
                left: `${cursorPos.x * 100}%`, width: 1,
                background: "rgba(255, 220, 30, 0.5)",
                transform: "translateX(-0.5px)",
              }}
            />
            <div
              style={{
                position: "absolute", top: 4, right: 4,
                background: "rgba(0,0,0,0.7)",
                color: "rgba(255, 220, 30, 1)",
                fontSize: 11, padding: "2px 5px", borderRadius: 3,
                fontFamily: "monospace", lineHeight: 1.5, whiteSpace: "nowrap",
              }}
            >
              {Math.round(cursorPos.x * 100)}% · {Math.round(cursorPos.y * 100)}%
            </div>
          </div>
        )}

        {/* Sticky guides */}
        {showGuides && stickyGuides.length > 0 && (
          <div className="absolute inset-0 pointer-events-none" style={{ zIndex: 20 }}>
            {stickyGuides.map((g) => (
              <div key={g.id}>
                <div
                  style={{
                    position: "absolute", left: 0, right: 0,
                    top: `${g.y * 100}%`, height: 1,
                    background: g.color,
                    boxShadow: "0 0 0 0.5px rgba(0,0,0,0.6)",
                    transform: "translateY(-0.5px)",
                    opacity: guideOpacity,
                  }}
                />
                <div
                  style={{
                    position: "absolute", top: 0, bottom: 0,
                    left: `${g.x * 100}%`, width: 1,
                    background: g.color,
                    boxShadow: "0 0 0 0.5px rgba(0,0,0,0.6)",
                    transform: "translateX(-0.5px)",
                    opacity: guideOpacity,
                  }}
                />
                {/* Intersection handle — needs pointer events */}
                <div
                  style={{
                    position: "absolute",
                    left: `${g.x * 100}%`,
                    top: `${g.y * 100}%`,
                    transform: "translate(-50%, -50%)",
                    pointerEvents: "auto",
                    zIndex: 25,
                  }}
                  onMouseEnter={() => setHoveredGuideId(g.id)}
                  onMouseLeave={() => { if (colorPickingId !== g.id) setHoveredGuideId(null); }}
                >
                  {(hoveredGuideId === g.id || colorPickingId === g.id) ? (
                    <div style={{ display: "flex", alignItems: "center", gap: 3 }}>
                      {/* Color picker */}
                      <div style={{ position: "relative", width: 16, height: 16 }}>
                        <input
                          type="color"
                          value={g.color}
                          onChange={(e) => onUpdateStickyGuide?.(g.id, e.target.value)}
                          onFocus={() => setColorPickingId(g.id)}
                          onBlur={() => { setColorPickingId(null); setHoveredGuideId(null); }}
                          style={{
                            position: "absolute", inset: 0,
                            opacity: 0, width: "100%", height: "100%",
                            cursor: "pointer", border: "none", padding: 0,
                          }}
                          title="Change guide color"
                        />
                        <div
                          style={{
                            width: 16, height: 16, borderRadius: "50%",
                            background: g.color,
                            boxShadow: "0 0 0 1.5px rgba(0,0,0,0.5)",
                            pointerEvents: "none",
                          }}
                        />
                      </div>
                      {/* Delete */}
                      <button
                        onClick={() => onRemoveStickyGuide?.(g.id)}
                        style={{
                          width: 16, height: 16, borderRadius: "50%",
                          background: "rgba(30,30,30,0.85)",
                          border: "1.5px solid rgba(255,255,255,0.3)",
                          cursor: "pointer",
                          display: "flex", alignItems: "center", justifyContent: "center",
                          fontSize: 11, color: "#fff", fontWeight: "bold", lineHeight: 1,
                        }}
                      >
                        ×
                      </button>
                    </div>
                  ) : (
                    <div
                      style={{
                        width: 7, height: 7, borderRadius: "50%",
                        background: g.color,
                        boxShadow: "0 0 0 1px rgba(0,0,0,0.5)",
                      }}
                    />
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Magnifier loupe */}
        {(() => {
          const lens = getMagnifierLens();
          if (!lens) return null;
          return (
            <div
              className="absolute pointer-events-none rounded-full overflow-hidden"
              style={{
                zIndex: 30,
                left: lens.left,
                top: lens.top,
                width: MAGNIFIER_SIZE,
                height: MAGNIFIER_SIZE,
                border: "2px solid rgba(255,255,255,0.85)",
                boxShadow: "0 4px 16px rgba(0,0,0,0.5)",
                backgroundImage: `url(${lane.asset!.url})`,
                backgroundRepeat: "no-repeat",
                backgroundSize: `${lens.bgWidth}px ${lens.bgHeight}px`,
                backgroundPosition: `${lens.bgPosX}px ${lens.bgPosY}px`,
              }}
            >
              <div
                className="absolute"
                style={{
                  left: "50%", top: "50%", width: 1, height: 10,
                  background: "rgba(255,220,30,0.9)", transform: "translate(-50%, -50%)",
                }}
              />
              <div
                className="absolute"
                style={{
                  left: "50%", top: "50%", width: 10, height: 1,
                  background: "rgba(255,220,30,0.9)", transform: "translate(-50%, -50%)",
                }}
              />
              <div
                className="absolute"
                style={{
                  left: 4, bottom: 4,
                  background: "rgba(0,0,0,0.7)", color: "#fff",
                  fontSize: 9, padding: "1px 4px", borderRadius: 3,
                  fontFamily: "monospace",
                }}
              >
                {magnifierZoom.toFixed(1)}x
              </div>
            </div>
          );
        })()}
      </div>

      {/* File info bar */}
      {lane.asset && (
        <div
          className="px-3 py-1.5 text-xs shrink-0 flex items-center justify-between gap-2"
          style={{
            borderTop: "1px solid var(--border)",
            color: "var(--text-muted)",
            background: "var(--surface-2)",
          }}
        >
          <span
            className="truncate min-w-0"
            title={lane.asset.folderName ?? lane.asset.displayName ?? lane.asset.file?.name}
          >
            {lane.asset.folderName
              ? `${lane.asset.folderName}/ (${lane.asset.fileCount} files)`
              : (lane.asset.displayName ?? lane.asset.file?.name ?? "")}
          </span>
          {lane.asset.type === "html" && htmlDimensions ? (
            <span
              className="shrink-0 font-mono tabular-nums"
              style={{ fontSize: 11, color: "var(--text-muted)", opacity: 0.7 }}
            >
              {htmlDimensions.w} × {htmlDimensions.h} px
            </span>
          ) : lane.asset.file ? (
            <span className="shrink-0">
              ({(lane.asset.file.size / 1024).toFixed(0)} KB)
            </span>
          ) : null}
        </div>
      )}

      {/* Hidden file inputs */}
      <input
        ref={inputRef}
        type="file"
        accept={[...ACCEPTED, ".html"].join(",")}
        className="hidden"
        onChange={(e) => handleFiles(e.target.files)}
        onClick={(e) => { (e.target as HTMLInputElement).value = ""; }}
      />
      <input
        ref={folderInputRef}
        type="file"
        className="hidden"
        onChange={handleFolderInput}
      />
      <input
        ref={overlayInputRef}
        type="file"
        accept="image/*,application/pdf"
        multiple
        className="hidden"
        onChange={(e) => addOverlayFiles(e.target.files)}
        onClick={(e) => { (e.target as HTMLInputElement).value = ""; }}
      />
    </div>
  );
}
