"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import Lane from "./Lane";
import SliderComparison from "./SliderComparison";
import DiffView from "./DiffView";
import VisualCheck from "./VisualCheck";
import { buildHtmlFolder, type HtmlFolderEntry } from "@/lib/htmlFolder";
import { parseLanePresetConfig } from "@/lib/parseLanePresets";
import { parseLaneZip, type ZipLaneCandidate } from "@/lib/parseLaneZip";
import { saveLanes, loadLanes, clearPersistedLanes } from "@/lib/lanePersistence";
import HowToUse from "./HowToUse";

export type FileAsset = {
  id: string;
  file: File | null;
  url: string;
  type: "image" | "video" | "pdf" | "html" | "url" | "unknown";
  ext: string;
  displayName?: string;
  folderName?: string; // set when loaded from a folder
  fileCount?: number;
};

export type LaneData = {
  id: string;
  label: string;
  asset: FileAsset | null;
  initialViewport?: { w: number; h: number } | null;
};

export type CursorPos = { x: number; y: number } | null;

export type StickyGuide = { id: string; x: number; y: number; color: string };

const DEFAULT_LABELS = ["Main"];
const DEFAULT_GUIDE_COLOR = "#ffdc1e";

function RailIcon({
  active,
  title,
  label,
  onClick,
  children,
  dataTour,
  pulse,
}: {
  active?: boolean;
  title: string;
  label: string;
  onClick: () => void;
  children: React.ReactNode;
  dataTour?: string;
  pulse?: boolean;
}) {
  const highlight = pulse && !active;
  return (
    <button
      onClick={onClick}
      title={title}
      data-tour={dataTour}
      className="flex flex-col items-center gap-1 shrink-0 w-full"
    >
      <span
        className="icon-pill w-14 h-14"
        style={
          active
            ? { background: "var(--accent)", borderColor: "var(--accent)", color: "var(--accent-text)" }
            : highlight
            ? { borderColor: "var(--accent)", color: "var(--accent)", animation: "rail-attention 1.8s ease-out infinite" }
            : undefined
        }
      >
        {children}
      </span>
      <span
        className="text-[12px] font-medium leading-none"
        style={{ color: active || highlight ? "var(--accent)" : "var(--text)" }}
      >
        {label}
      </span>
    </button>
  );
}

function IconHouse() {
  return (
    <svg viewBox="0 0 20 20" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 9.5 10 3l7 6.5" />
      <path d="M5 8.5V17h10V8.5" />
    </svg>
  );
}

function IconLayers() {
  return (
    <svg viewBox="0 0 20 20" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10 3 3 7l7 4 7-4-7-4Z" />
      <path d="M3 10.5 10 14.5 17 10.5" />
      <path d="M3 13.5 10 17.5 17 13.5" />
    </svg>
  );
}

function IconList() {
  return (
    <svg viewBox="0 0 20 20" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M8 5h9M8 10h9M8 15h9" />
      <path d="M3.5 5h.01M3.5 10h.01M3.5 15h.01" />
    </svg>
  );
}

function IconGrid() {
  return (
    <svg viewBox="0 0 20 20" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="6" height="6" rx="1.2" />
      <rect x="11" y="3" width="6" height="6" rx="1.2" />
      <rect x="3" y="11" width="6" height="6" rx="1.2" />
      <rect x="11" y="11" width="6" height="6" rx="1.2" />
    </svg>
  );
}

function IconSun() {
  return (
    <svg viewBox="0 0 20 20" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="10" cy="10" r="3.4" />
      <path d="M10 2.8v2M10 15.2v2M17.2 10h-2M4.8 10h-2M15.1 4.9l-1.4 1.4M6.3 13.7l-1.4 1.4M15.1 15.1l-1.4-1.4M6.3 6.3 4.9 4.9" />
    </svg>
  );
}

function IconMoon() {
  return (
    <svg viewBox="0 0 20 20" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M16 12.3A6.8 6.8 0 0 1 7.7 4a6.8 6.8 0 1 0 8.3 8.3Z" />
    </svg>
  );
}

function IconLanesDefault() {
  return (
    <svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="4" width="6" height="12" rx="1.3" />
      <rect x="11" y="4" width="6" height="12" rx="1.3" />
    </svg>
  );
}

function IconPlus() {
  return (
    <svg viewBox="0 0 20 20" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      <path d="M10 4v12M4 10h12" />
    </svg>
  );
}

function IconTrash() {
  return (
    <svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 6h12M8 6V4.5A1.5 1.5 0 0 1 9.5 3h1A1.5 1.5 0 0 1 12 4.5V6M6 6l.6 9.4A1.5 1.5 0 0 0 8.1 17h3.8a1.5 1.5 0 0 0 1.5-1.6L14 6" />
    </svg>
  );
}

function IconCrosshairOff() {
  return (
    <svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="10" cy="10" r="2" />
      <path d="M10 2v3M10 15v3M2 10h3M15 10h3" />
      <path d="M4 4l12 12" />
    </svg>
  );
}

function IconRefresh() {
  return (
    <svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 10a6 6 0 0 1 10.2-4.2M16 10a6 6 0 0 1-10.2 4.2" />
      <path d="M14 2.5V6h-3.5M6 17.5V14h3.5" />
    </svg>
  );
}

function IconInfo() {
  return (
    <svg viewBox="0 0 20 20" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="10" cy="10" r="7.2" />
      <path d="M10 9v5" />
      <circle cx="10" cy="6.5" r="0.15" fill="currentColor" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

function IconHelp() {
  return (
    <svg viewBox="0 0 20 20" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="10" cy="10" r="7.2" />
      <path d="M8 7.8a2 2 0 1 1 2.8 1.9c-.6.3-.9.7-.9 1.4v.4" />
      <circle cx="10" cy="14" r="0.15" fill="currentColor" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

function IconMagnifier() {
  return (
    <svg viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="8.5" cy="8.5" r="5.5" />
      <path d="M16.5 16.5 13 13" />
      <path d="M8.5 6v5M6 8.5h5" />
    </svg>
  );
}

function getAssetType(file: File): FileAsset["type"] {
  const mime = file.type;
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  if (mime === "application/pdf") return "pdf";
  if (mime === "text/html") return "html";
  return "unknown";
}

function getExt(file: File): string {
  return file.name.split(".").pop()?.toUpperCase() ?? "FILE";
}

type ViewMode = "side-by-side" | "slider" | "stacked" | "grid" | "diff" | "check";

export default function ComparisonTool() {
  const [lanes, setLanes] = useState<LaneData[]>(
    DEFAULT_LABELS.map((label, i) => ({
      id: String(i),
      label,
      asset: null,
    }))
  );
  const [viewMode, setViewMode] = useState<ViewMode>("side-by-side");
  const [zoom, setZoom] = useState(1);
  const [showGuides, setShowGuides] = useState(false);
  const [guideOpacity, setGuideOpacity] = useState(1);
  const [cursorPos, setCursorPos] = useState<CursorPos>(null);
  const [stickyGuides, setStickyGuides] = useState<StickyGuide[]>([]);
  const [showMagnifier, setShowMagnifier] = useState(false);
  const [magnifierZoom, setMagnifierZoom] = useState(3);

  const lastMainModeRef = useRef<ViewMode>("side-by-side");
  useEffect(() => {
    if (viewMode === "side-by-side" || viewMode === "stacked" || viewMode === "grid") {
      lastMainModeRef.current = viewMode;
    }
  }, [viewMode]);
  const goBack = useCallback(() => setViewMode(lastMainModeRef.current), []);

  const adjustMagnifierZoom = useCallback((delta: number) => {
    setMagnifierZoom((z) => Math.min(8, Math.max(1.5, z + delta)));
  }, []);

  const addStickyGuide = useCallback((x: number, y: number) => {
    setStickyGuides((prev) => [...prev, { id: Date.now().toString(), x, y, color: DEFAULT_GUIDE_COLOR }]);
  }, []);

  const removeStickyGuide = useCallback((id: string) => {
    setStickyGuides((prev) => prev.filter((g) => g.id !== id));
  }, []);

  const updateStickyGuideColor = useCallback((id: string, color: string) => {
    setStickyGuides((prev) => prev.map((g) => g.id === id ? { ...g, color } : g));
  }, []);
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [dateStr, setDateStr] = useState("");
  const [showInfoPopup, setShowInfoPopup] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  // Pulse the Help button until it's been opened once (persisted per browser).
  const [helpSeen, setHelpSeen] = useState(true);

  useEffect(() => {
    try {
      setHelpSeen(localStorage.getItem("paps-help-seen") === "1");
    } catch {
      /* ignore */
    }
  }, []);

  const openHelp = useCallback(() => {
    setShowHelp(true);
    setHelpSeen(true);
    try {
      localStorage.setItem("paps-help-seen", "1");
    } catch {
      /* ignore */
    }
  }, []);
  const [editingZoom, setEditingZoom] = useState(false);
  const [zoomDraft, setZoomDraft] = useState("");
  const [refreshSignal, setRefreshSignal] = useState(0);
  const [viewportSync, setViewportSync] = useState<{ w: number | null; h: number | null; nonce: number } | null>(null);
  const [sizePanelSync, setSizePanelSync] = useState<{ open: boolean; nonce: number; pulse?: boolean } | null>(null);
  const [laneViewports, setLaneViewports] = useState<Record<string, { w: number | null; h: number | null }>>({});

  const reportLaneViewport = useCallback((laneId: string, w: number | null, h: number | null) => {
    setLaneViewports((prev) => {
      const existing = prev[laneId];
      if (existing && existing.w === w && existing.h === h) return prev;
      return { ...prev, [laneId]: { w, h } };
    });
  }, []);

  const refreshAllPanels = () => setRefreshSignal((s) => s + 1);

  const applyViewportToAll = useCallback((w: number | null, h: number | null) => {
    setViewportSync((prev) => ({ w, h, nonce: (prev?.nonce ?? 0) + 1 }));
  }, []);

  const setSizePanelForAll = useCallback((open: boolean, pulse?: boolean) => {
    setSizePanelSync((prev) => ({ open, nonce: (prev?.nonce ?? 0) + 1, pulse }));
  }, []);

  const commitZoomDraft = () => {
    const n = parseInt(zoomDraft, 10);
    if (Number.isFinite(n)) {
      setZoom(Math.min(100, Math.max(1, n)) / 100);
    }
    setEditingZoom(false);
  };

  useEffect(() => {
    const t = document.documentElement.getAttribute("data-theme") as "dark" | "light" | null;
    if (t) setTheme(t);
    setDateStr(new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }));
  }, []);

  // Restore lanes saved by a previous session (survives a page refresh /
  // Cmd-R / Ctrl-R). Until this finishes, we must not persist the default
  // state over what was saved.
  const restoredRef = useRef(false);
  useEffect(() => {
    let cancelled = false;
    loadLanes().then((res) => {
      if (!cancelled && res && res.lanes.length > 0) {
        setLanes(res.lanes);
        if (res.viewMode) setViewMode(res.viewMode as ViewMode);
      }
      restoredRef.current = true;
    });
    return () => { cancelled = true; };
  }, []);

  // Persist lanes whenever they change (debounced), once restore has run.
  useEffect(() => {
    if (!restoredRef.current) return;
    const t = setTimeout(() => { void saveLanes(lanes, viewMode); }, 400);
    return () => clearTimeout(t);
  }, [lanes, viewMode]);

  // Safety net: without this, a drag that misses every lane's dropzone
  // (header, gaps, background) falls through to the browser's default
  // behavior of navigating to the dropped file/image link.
  useEffect(() => {
    const preventDefaultDrag = (e: DragEvent) => e.preventDefault();
    window.addEventListener("dragover", preventDefaultDrag);
    window.addEventListener("drop", preventDefaultDrag);
    return () => {
      window.removeEventListener("dragover", preventDefaultDrag);
      window.removeEventListener("drop", preventDefaultDrag);
    };
  }, []);

  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.setAttribute("data-theme", next);
    try { localStorage.setItem("theme", next); } catch { /* ignore */ }
  };

  const addLane = () => {
    setLanes((prev) => [
      ...prev,
      { id: Date.now().toString(), label: `Lane ${prev.length + 1}`, asset: null },
    ]);
  };

  const [showImportPanel, setShowImportPanel] = useState(false);
  const [importMode, setImportMode] = useState<"paste" | "zip">("paste");
  const [importText, setImportText] = useState("");
  const [importError, setImportError] = useState<string | null>(null);
  const [zipCandidates, setZipCandidates] = useState<ZipLaneCandidate[] | null>(null);
  const [zipLoading, setZipLoading] = useState(false);
  const [zipError, setZipError] = useState<string | null>(null);
  const zipInputRef = useRef<HTMLInputElement>(null);

  const addLanesFromPresetText = () => {
    try {
      const presets = parseLanePresetConfig(importText);
      if (presets.length === 0) {
        setImportError("That list is empty.");
        return;
      }
      setLanes((prev) => [
        ...prev,
        ...presets.map((p, i) => ({
          id: `${Date.now()}-${i}`,
          label: p.label,
          asset: null,
          initialViewport: { w: p.width, h: p.height },
        })),
      ]);
      setImportText("");
      setImportError(null);
      setShowImportPanel(false);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleZipFile = async (file: File) => {
    setZipLoading(true);
    setZipError(null);
    setZipCandidates(null);
    try {
      const candidates = await parseLaneZip(file);
      setZipCandidates(candidates);
    } catch (err) {
      setZipError(err instanceof Error ? err.message : String(err));
    } finally {
      setZipLoading(false);
    }
  };

  const updateZipCandidate = (idx: number, patch: Partial<ZipLaneCandidate>) => {
    setZipCandidates((prev) => prev && prev.map((c, i) => (i === idx ? { ...c, ...patch } : c)));
  };

  const removeZipCandidate = (idx: number) => {
    setZipCandidates((prev) => prev && prev.filter((_, i) => i !== idx));
  };

  const resetZipImport = () => {
    setZipCandidates(null);
    setZipError(null);
    if (zipInputRef.current) zipInputRef.current.value = "";
  };

  const addLanesFromZipCandidates = () => {
    if (!zipCandidates || zipCandidates.length === 0) return;
    const newLanes: LaneData[] = zipCandidates.map((c, i) => {
      const fileName = c.path.split("/").pop() || `${c.label}.${c.ext.toLowerCase()}`;
      const file = new File([c.blob], fileName, { type: c.mime });
      const asset: FileAsset = {
        id: `${Date.now()}-${i}`,
        file,
        url: URL.createObjectURL(file),
        type: getAssetType(file),
        ext: c.ext,
      };
      return {
        id: `${Date.now()}-${i}-lane`,
        label: c.label,
        asset,
        initialViewport: c.width && c.height ? { w: c.width, h: c.height } : null,
      };
    });
    setLanes((prev) => [...prev, ...newLanes]);
    resetZipImport();
    setShowImportPanel(false);
  };

  const removeLane = (id: string) => {
    setLanes((prev) => prev.filter((l) => l.id !== id));
  };

  const updateLabel = (id: string, label: string) => {
    setLanes((prev) => prev.map((l) => (l.id === id ? { ...l, label } : l)));
  };

  const setHtmlFolder = useCallback(async (laneId: string, entries: HtmlFolderEntry[]) => {
    const result = await buildHtmlFolder(entries);
    if (!result) return;
    const asset: FileAsset = {
      id: Date.now().toString(),
      file: entries.find(e => e.relativePath.endsWith(".html"))!.file,
      url: result.url,
      type: "html",
      ext: "HTML",
      folderName: result.folderName,
      fileCount: result.fileCount,
    };
    setLanes((prev) =>
      prev.map((l) => {
        if (l.id !== laneId) return l;
        if (l.asset && l.asset.type !== "url") URL.revokeObjectURL(l.asset.url);
        return { ...l, asset };
      })
    );
    setZoom(1);
  }, []);

  const setAsset = useCallback((laneId: string, file: File) => {
    const url = URL.createObjectURL(file);
    const asset: FileAsset = {
      id: Date.now().toString(),
      file,
      url,
      type: getAssetType(file),
      ext: getExt(file),
    };
    setLanes((prev) =>
      prev.map((l) => {
        if (l.id !== laneId) return l;
        if (l.asset && l.asset.type !== "url") URL.revokeObjectURL(l.asset.url);
        return { ...l, asset };
      })
    );
    setZoom(1);
  }, []);

  const setUrl = useCallback((laneId: string, url: string) => {
    const asset: FileAsset = {
      id: Date.now().toString(),
      file: null,
      url,
      type: "url",
      ext: "URL",
      displayName: url,
    };
    setLanes((prev) =>
      prev.map((l) => {
        if (l.id !== laneId) return l;
        if (l.asset && l.asset.type !== "url") URL.revokeObjectURL(l.asset.url);
        return { ...l, asset };
      })
    );
    setZoom(1);
  }, []);

  const setUrlForAllLanes = useCallback((url: string) => {
    setLanes((prev) =>
      prev.map((l, i) => {
        if (l.asset && l.asset.type !== "url") URL.revokeObjectURL(l.asset.url);
        const asset: FileAsset = {
          id: `${Date.now()}-${i}`,
          file: null,
          url,
          type: "url",
          ext: "URL",
          displayName: url,
        };
        return { ...l, asset };
      })
    );
    setZoom(1);
  }, []);

  const clearAsset = (laneId: string) => {
    setLanes((prev) =>
      prev.map((l) => {
        if (l.id !== laneId) return l;
        if (l.asset && l.asset.type !== "url") URL.revokeObjectURL(l.asset.url);
        return { ...l, asset: null };
      })
    );
  };

  const reorderLanes = (fromId: string, toId: string) => {
    if (fromId === toId) return;
    setLanes((prev) => {
      const fromIdx = prev.findIndex((l) => l.id === fromId);
      const toIdx = prev.findIndex((l) => l.id === toId);
      if (fromIdx === -1 || toIdx === -1) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  };

  const moveLane = (id: string, direction: "left" | "right") => {
    setLanes((prev) => {
      const idx = prev.findIndex((l) => l.id === id);
      if (idx === -1) return prev;
      const swapIdx = direction === "left" ? idx - 1 : idx + 1;
      if (swapIdx < 0 || swapIdx >= prev.length) return prev;
      const next = [...prev];
      [next[idx], next[swapIdx]] = [next[swapIdx], next[idx]];
      return next;
    });
  };

  // Loads a ready-made comparison so new users have something live to explore —
  // the Sesimi site added as several pre-sized lanes (device + ad sizes), shown
  // in a grid, zoomed out with guides on so zoom and alignment are demoed too.
  const loadDemo = useCallback(() => {
    const url = "https://sesimi.com";
    const now = Date.now();
    const DEMO_LANES: { label: string; w: number; h: number }[] = [
      { label: "Sesimi — Desktop", w: 1440, h: 900 },
      { label: "Sesimi — Mobile", w: 390, h: 844 },
      { label: "MREC 300×250", w: 300, h: 250 },
      { label: "Leaderboard 728×90", w: 728, h: 90 },
    ];
    const demo: LaneData[] = DEMO_LANES.map((d, i) => ({
      id: `demo-${now}-${i}`,
      label: d.label,
      initialViewport: { w: d.w, h: d.h },
      asset: { id: `demo-a-${now}-${i}`, file: null, url, type: "url", ext: "URL", displayName: url },
    }));
    setLanes((prev) => {
      prev.forEach((l) => {
        if (l.asset && l.asset.type !== "url") URL.revokeObjectURL(l.asset.url);
      });
      return demo;
    });
    setViewMode("grid");
    setZoom(0.5);
    setShowGuides(true);
    setStickyGuides([]);
  }, []);

  const clearAll = () => {
    if (!window.confirm("Clear all loaded assets from every lane? This can't be undone.")) return;
    lanes.forEach((l) => {
      if (l.asset && l.asset.type !== "url") URL.revokeObjectURL(l.asset.url);
    });
    void clearPersistedLanes();
    setLanes((prev) => prev.map((l) => ({ ...l, asset: null })));
  };

  const clearGrid = () => {
    if (!window.confirm(`Reset to the default ${DEFAULT_LABELS.length} lanes and clear all loaded assets? This can't be undone.`)) return;
    lanes.forEach((l) => {
      if (l.asset && l.asset.type !== "url") URL.revokeObjectURL(l.asset.url);
    });
    void clearPersistedLanes();
    setLanes(
      DEFAULT_LABELS.map((label, i) => ({ id: String(i), label, asset: null }))
    );
    setZoom(1);
    setStickyGuides([]);
  };

  const clearGuides = () => {
    if (stickyGuides.length === 0) return;
    if (!window.confirm("Remove all sticky guides?")) return;
    setStickyGuides([]);
  };

  const filledLanes = lanes.filter((l) => l.asset !== null);
  const imageLanes = lanes.filter((l) => l.asset?.type === "image");
  const sliderableLanes = lanes.filter((l) => l.asset && l.asset.type !== "unknown");
  const canSlider = sliderableLanes.length >= 2;
  const canDiff = imageLanes.length >= 2;

  return (
    <div className="h-screen w-full flex items-stretch justify-center p-[0.05rem] sm:p-[0.3em] gap-[0.2em] ">
      {/* Icon rail */}
      <aside className="flex flex-col items-center justify-between py-4 rounded-[5px] glass-panel w-20 shrink-0">
        <div className="flex flex-col items-center gap-2.5 w-full px-1">
          <RailIcon dataTour="mode-split" active={viewMode === "side-by-side"} title="Side by side" label="Split" onClick={() => setViewMode("side-by-side")}>
            <IconHouse />
          </RailIcon>
          <RailIcon dataTour="mode-stack" active={viewMode === "stacked"} title="Stacked" label="Stack" onClick={() => setViewMode("stacked")}>
            <IconLayers />
          </RailIcon>
          <RailIcon dataTour="mode-grid" active={viewMode === "grid"} title="Grid" label="Grid" onClick={() => setViewMode("grid")}>
            <IconGrid />
          </RailIcon>
          <button
            onClick={addLane}
            title="Add lane"
            data-tour="add-lane"
            className="flex flex-col items-center gap-1 shrink-0 w-full"
          >
            <span
              className="w-14 h-14 rounded-full flex items-center justify-center shrink-0 transition-transform hover:scale-105"
              style={{ background: "var(--accent)", color: "var(--accent-text)" }}
            >
              <IconPlus />
            </span>
            <span className="text-[12px] font-medium leading-none" style={{ color: "var(--accent)" }}>
              Add
            </span>
          </button>

          <div className="relative w-full flex flex-col items-center">
            <RailIcon
              dataTour="import"
              active={showImportPanel}
              title="Add lanes from a pasted list of { label, width, height }"
              label="Import"
              onClick={() => setShowImportPanel((v) => !v)}
            >
              <IconList />
            </RailIcon>

            {showImportPanel && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => { setShowImportPanel(false); resetZipImport(); }}
                />
                <div
                  className="absolute left-full top-0 ml-2 z-50 w-80 rounded-3xl p-3 flex flex-col gap-2 glass-panel"
                  style={{ border: "1px solid var(--border)" }}
                >
                  <div
                    className="flex items-center rounded-full p-0.5 text-xs self-start"
                    style={{ background: "var(--surface)", border: "1px solid var(--border-strong)" }}
                  >
                    <button
                      onClick={() => setImportMode("paste")}
                      className="px-3 py-1 rounded-full font-medium transition-colors"
                      style={{
                        background: importMode === "paste" ? "var(--accent)" : "transparent",
                        color: importMode === "paste" ? "var(--accent-text)" : "var(--text-muted)",
                      }}
                    >
                      Paste list
                    </button>
                    <button
                      onClick={() => setImportMode("zip")}
                      className="px-3 py-1 rounded-full font-medium transition-colors"
                      style={{
                        background: importMode === "zip" ? "var(--accent)" : "transparent",
                        color: importMode === "zip" ? "var(--accent-text)" : "var(--text-muted)",
                      }}
                    >
                      Upload zip
                    </button>
                  </div>

                  {importMode === "paste" ? (
                    <>
                      <p className="text-xs leading-relaxed" style={{ color: "var(--text-muted)" }}>
                        Paste an array of {"{ label, width, height }"} — one lane per entry, pre-sized for HTML/URL assets.
                      </p>
                      <textarea
                        autoFocus
                        value={importText}
                        onChange={(e) => { setImportText(e.target.value); setImportError(null); }}
                        placeholder={'{ label: `MREC`, width: 300, height: 250 },\n{ label: `Leaderboard`, width: 728, height: 90 },'}
                        rows={8}
                        className="text-xs rounded-lg p-2 outline-none font-mono"
                        style={{
                          background: "var(--surface)",
                          border: "1px solid var(--border)",
                          color: "var(--text)",
                          resize: "vertical",
                        }}
                      />
                      {importError && (
                        <p className="text-xs" style={{ color: "#e5877a" }}>{importError}</p>
                      )}
                      <div className="flex items-center gap-2 justify-end">
                        <button
                          onClick={() => { setShowImportPanel(false); setImportError(null); }}
                          className="text-xs px-3 py-1.5 rounded-full"
                          style={{ color: "var(--text-muted)" }}
                        >
                          Cancel
                        </button>
                        <button
                          onClick={addLanesFromPresetText}
                          className="text-xs px-3 py-1.5 rounded-full font-medium"
                          style={{ background: "var(--accent)", color: "var(--accent-text)" }}
                        >
                          Add Lanes
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <p className="text-xs leading-relaxed" style={{ color: "var(--text-muted)" }}>
                        Upload a .zip of creatives (images, video, PDF) — one lane per file, loaded with its asset. Sizes like{" "}
                        <code>300x250</code> in a filename are picked up automatically; check each detected lane below before adding.
                      </p>

                      {!zipCandidates && (
                        <button
                          onClick={() => zipInputRef.current?.click()}
                          disabled={zipLoading}
                          className="text-xs rounded-lg p-3 border border-dashed text-center transition-colors disabled:opacity-50"
                          style={{ borderColor: "var(--border-strong)", color: "var(--text-muted)" }}
                        >
                          {zipLoading ? "Reading zip…" : "Choose a .zip file"}
                        </button>
                      )}
                      <input
                        ref={zipInputRef}
                        type="file"
                        accept=".zip,application/zip"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleZipFile(file);
                        }}
                      />

                      {zipError && (
                        <p className="text-xs" style={{ color: "#e5877a" }}>{zipError}</p>
                      )}

                      {zipCandidates && (
                        <>
                          <p className="text-[10px] uppercase tracking-wide font-medium" style={{ color: "var(--text-muted)" }}>
                            {zipCandidates.length} lane{zipCandidates.length === 1 ? "" : "s"} detected — check the template
                          </p>
                          <div className="flex flex-col gap-1.5 max-h-64 overflow-auto scrollbar-thin pr-0.5">
                            {zipCandidates.map((c, i) => (
                              <div
                                key={c.path}
                                className="flex items-center gap-1.5 rounded-lg p-1.5"
                                style={{ background: "var(--surface)", border: "1px solid var(--border)" }}
                              >
                                <span
                                  className="text-[9px] font-medium px-1.5 py-0.5 rounded shrink-0"
                                  style={{ background: "var(--border)", color: "var(--text-muted)" }}
                                >
                                  {c.ext}
                                </span>
                                <input
                                  value={c.label}
                                  onChange={(e) => updateZipCandidate(i, { label: e.target.value })}
                                  className="text-xs bg-transparent outline-none flex-1 min-w-0"
                                  style={{ color: "var(--text)" }}
                                  title={c.path}
                                />
                                <input
                                  type="number"
                                  value={c.width ?? ""}
                                  onChange={(e) => updateZipCandidate(i, { width: e.target.value ? Number(e.target.value) : null })}
                                  placeholder="w"
                                  className="text-xs bg-transparent outline-none w-10 text-center"
                                  style={{ color: c.width ? "var(--text)" : "#e5877a" }}
                                />
                                <span className="text-xs" style={{ color: "var(--text-muted)" }}>×</span>
                                <input
                                  type="number"
                                  value={c.height ?? ""}
                                  onChange={(e) => updateZipCandidate(i, { height: e.target.value ? Number(e.target.value) : null })}
                                  placeholder="h"
                                  className="text-xs bg-transparent outline-none w-10 text-center"
                                  style={{ color: c.height ? "var(--text)" : "#e5877a" }}
                                />
                                <button
                                  onClick={() => removeZipCandidate(i)}
                                  title="Skip this file"
                                  className="hover-text shrink-0"
                                  style={{ color: "var(--text-muted)" }}
                                >
                                  ✕
                                </button>
                              </div>
                            ))}
                          </div>
                        </>
                      )}

                      <div className="flex items-center gap-2 justify-end">
                        <button
                          onClick={() => { setShowImportPanel(false); resetZipImport(); }}
                          className="text-xs px-3 py-1.5 rounded-full"
                          style={{ color: "var(--text-muted)" }}
                        >
                          Cancel
                        </button>
                        {zipCandidates && (
                          <button
                            onClick={addLanesFromZipCandidates}
                            disabled={zipCandidates.length === 0}
                            className="text-xs px-3 py-1.5 rounded-full font-medium disabled:opacity-40"
                            style={{ background: "var(--accent)", color: "var(--accent-text)" }}
                          >
                            Add {zipCandidates.length} Lane{zipCandidates.length === 1 ? "" : "s"}
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
        <div data-tour="utilities" className="flex flex-col items-center gap-2.5 w-full px-1 relative">
          <RailIcon title="How to use — tour & reference" label="Help" pulse={!helpSeen} onClick={openHelp}>
            <IconHelp />
          </RailIcon>
          <RailIcon active={showInfoPopup} title="Lanes & supported formats" label="Info" onClick={() => setShowInfoPopup((v) => !v)}>
            <IconInfo />
          </RailIcon>
          <RailIcon title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"} label="Theme" onClick={toggleTheme}>
            {theme === "dark" ? <IconSun /> : <IconMoon />}
          </RailIcon>

          {showInfoPopup && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setShowInfoPopup(false)} />
              <div
                className="absolute left-full bottom-0 ml-2 z-50 w-64 rounded-3xl p-2 flex flex-col gap-3 glass-panel"
                style={{ border: "1px solid var(--border)" }}
              >
                <div>
                  <p className="text-[10px] uppercase tracking-wide font-medium mb-1" style={{ color: "var(--text-muted)" }}>
                    Lanes
                  </p>
                  <p className="text-sm font-medium" style={{ color: "var(--text)" }}>
                    {filledLanes.length}/{lanes.length} lanes loaded
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wide font-medium mb-1" style={{ color: "var(--text-muted)" }}>
                    Supported formats
                  </p>
                  <p className="text-xs leading-relaxed" style={{ color: "var(--text-muted)" }}>
                    JPG · PNG · GIF · WEBP · SVG · MP4 · WEBM · PDF · HTML / EDM / ANIMATED HTML
                  </p>
                </div>
              </div>
            </>
          )}
        </div>
      </aside>

      {/* Main glass panel */}
      <div className="flex flex-col flex-1 min-w-0 rounded-[5px] glass-panel overflow-hidden">
        {/* Header */}
        <header
          className="flex items-center justify-between gap-2 px-1 sm:px-5 py-1 shrink-0 flex-wrap"
          style={{ borderBottom: "1px solid var(--border)" }}
        >
          <div className="flex items-center gap-2 min-w-0 pl-3 sm:pl-0">
            <span className="text-[19px] font-bold tracking-tight shrink-0" style={{ color: "var(--text)" }}>
              sesimi
            </span>
            <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: "var(--accent)" }} aria-hidden />
            <h1 className="text-[15px] font-semibold tracking-tight truncate shrink-0" style={{ color: "var(--text)" }}>
              Asset Comparison
            </h1>
            <span aria-hidden className="w-px h-4 shrink-0 hidden md:block" style={{ background: "var(--border-strong)" }} />
            <p className="text-xs truncate hidden md:block" style={{ color: "var(--text-muted)" }}>
              {dateStr ? `${dateStr} · ` : ""}{filledLanes.length}/{lanes.length} lanes loaded
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Advanced view modes */}
            <div
              className="flex items-center rounded-full p-1 text-xs"
              style={{ background: "var(--surface)", border: "1px solid var(--border-strong)" }}
            >
              {(
                [
                  { mode: "slider", label: "Slider", disabled: !canSlider, hint: "Requires 2+ assets", desc: "Drag a divider to compare any two loaded assets — images, video, PDF, HTML, or web pages" },
                  { mode: "diff", label: "Diff", disabled: !canDiff, hint: "Requires 2+ images", desc: "Highlight the pixel differences between two images" },
                  { mode: "check", label: "Render Check", disabled: false, hint: undefined, desc: "Preview how the asset renders in different contexts" },
                ] as { mode: ViewMode; label: string; disabled: boolean; hint?: string; desc: string }[]
              ).map(({ mode, label, disabled, hint, desc }) => (
                <button
                  key={mode}
                  data-tour={`view-${mode}`}
                  onClick={() => setViewMode(mode)}
                  disabled={disabled}
                  className="px-3 py-1.5 rounded-full font-medium transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                  style={{
                    background: viewMode === mode ? (mode === "diff" ? "#7c3aed" : "var(--accent)") : "transparent",
                    color: viewMode === mode ? (mode === "diff" ? "#fff" : "var(--accent-text)") : "var(--text-muted)",
                  }}
                  title={disabled ? hint : desc}
                >
                  {label}
                </button>
              ))}
              <button
                data-tour="guides"
                onClick={() => setShowGuides((g) => !g)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full font-medium transition-colors"
                style={{
                  background: showGuides ? "var(--accent)" : "transparent",
                  color: showGuides ? "var(--accent-text)" : "var(--text-muted)",
                }}
                title={showGuides ? "Hide guides" : "Show guides — hover any panel to align"}
              >
                <svg viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M10 2.5 16 5v5c0 4-2.7 6.3-6 7.5-3.3-1.2-6-3.5-6-7.5V5l6-2.5Z" />
                </svg>
                Guides
              </button>
              {showGuides && (
                <div
                  className="flex items-center gap-1.5 pl-1 pr-2.5"
                  title={`Guide line opacity: ${Math.round(guideOpacity * 100)}%`}
                >
                  <input
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.05}
                    value={guideOpacity}
                    onChange={(e) => setGuideOpacity(parseFloat(e.target.value))}
                    className="w-14 accent-current"
                    style={{ color: "var(--accent)" }}
                  />
                  <span className="w-7 text-[10px]" style={{ color: "var(--text-muted)" }}>
                    {Math.round(guideOpacity * 100)}%
                  </span>
                </div>
              )}
              <button
                data-tour="magnify"
                onClick={() => setShowMagnifier((m) => !m)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full font-medium transition-colors"
                style={{
                  background: showMagnifier ? "var(--accent)" : "transparent",
                  color: showMagnifier ? "var(--accent-text)" : "var(--text-muted)",
                }}
                title={showMagnifier ? `Hide magnify (scroll to adjust ${magnifierZoom.toFixed(1)}x)` : "Show magnify — hover an image to zoom into that spot"}
              >
                <IconMagnifier />
                Magnify
              </button>
            </div>

            <div aria-hidden className="w-px h-6 shrink-0" style={{ background: "var(--border-strong)" }} />

            {/* Zoom */}
            <div
              data-tour="zoom"
              className="flex items-center gap-1 rounded-full px-3 py-1.5 text-xs"
              style={{ background: "var(--surface)", border: "1px solid var(--border-strong)", color: "var(--text-muted)" }}
            >
              <button
                onClick={() => setZoom((z) => Math.max(0.25, z - 0.25))}
                title="Zoom out"
                className="hover-text w-5 text-center"
              >
                −
              </button>
              {editingZoom ? (
                <input
                  autoFocus
                  type="number"
                  min={1}
                  max={100}
                  value={zoomDraft}
                  onChange={(e) => {
                    const val = e.target.value;
                    setZoomDraft(val);
                    const n = parseInt(val, 10);
                    if (Number.isFinite(n)) {
                      setZoom(Math.min(100, Math.max(1, n)) / 100);
                    }
                  }}
                  onBlur={commitZoomDraft}
                  onFocus={(e) => e.currentTarget.select()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") commitZoomDraft();
                    if (e.key === "Escape") setEditingZoom(false);
                  }}
                  className="w-10 text-center bg-transparent outline-none"
                  style={{ color: "var(--text)", MozAppearance: "textfield" }}
                />
              ) : (
                <span
                  className="w-10 text-center cursor-text hover-text"
                  onClick={() => {
                    setZoomDraft(String(Math.round(zoom * 100)));
                    setEditingZoom(true);
                  }}
                  title="Click to type a custom zoom (1-100%)"
                >
                  {Math.round(zoom * 100)}%
                </span>
              )}
              <button
                onClick={() => setZoom((z) => Math.min(4, z + 0.25))}
                title="Zoom in"
                className="hover-text w-5 text-center"
              >
                +
              </button>
              <button
                onClick={() => setZoom(1)}
                title="Reset zoom to 100%"
                className="hover-text ml-1 pl-1"
                style={{ borderLeft: "1px solid var(--border)" }}
              >
                ↺
              </button>
            </div>

            <div aria-hidden className="w-px h-6 shrink-0" style={{ background: "var(--border-strong)" }} />

            <button
              onClick={refreshAllPanels}
              title="Refresh all panels"
              className="header-action-btn"
              style={{ color: "var(--text-muted)", border: "1px solid var(--border-strong)" }}
            >
              <IconRefresh />
              Refresh
            </button>

            {stickyGuides.length > 0 && (
              <button
                onClick={clearGuides}
                title="Clear all sticky guides"
                className="header-action-btn"
                style={{ color: "#e5877a", border: "1px solid color-mix(in srgb, #e5877a 45%, transparent)" }}
              >
                <IconCrosshairOff />
                Clear guides
              </button>
            )}

            {filledLanes.length > 0 && (
              <button
                onClick={clearAll}
                title="Clear all assets"
                className="header-action-btn"
                style={{ color: "#e5877a", border: "1px solid color-mix(in srgb, #e5877a 45%, transparent)" }}
              >
                <IconTrash />
                Clear all
              </button>
            )}

            <button
              onClick={clearGrid}
              title={`Reset to default ${DEFAULT_LABELS.length} lanes and clear all assets`}
              className="header-action-btn"
              style={{ color: "#e5877a", border: "1px solid color-mix(in srgb, #e5877a 45%, transparent)" }}
            >
              <IconLanesDefault />
              Reset
            </button>
          </div>
        </header>

        {/* Main content */}
        <main data-tour="workspace" className="flex-1 overflow-hidden">
          {viewMode === "check" ? (
          <VisualCheck lanes={lanes} onBack={goBack} />
        ) : viewMode === "diff" ? (
          <DiffView lanes={lanes} zoom={zoom} onBack={goBack} />
        ) : viewMode === "slider" && canSlider ? (
          <SliderComparison
            laneA={sliderableLanes[0]}
            laneB={sliderableLanes[1]}
            viewportA={laneViewports[sliderableLanes[0].id]}
            viewportB={laneViewports[sliderableLanes[1].id]}
            zoom={zoom}
            showGuides={showGuides}
            guideOpacity={guideOpacity}
            cursorPos={cursorPos}
            onCursorMove={setCursorPos}
            showMagnifier={showMagnifier}
            magnifierZoom={magnifierZoom}
            onMagnifierZoomChange={adjustMagnifierZoom}
            onBack={goBack}
          />
        ) : (
          <div
            className={viewMode === "grid" ? "p-2 h-full overflow-auto scrollbar-thin" : `flex gap-4 p-2 h-full overflow-auto scrollbar-thin ${viewMode === "stacked" ? "flex-col" : "flex-row"}`}
            style={viewMode === "grid" ? { display: "grid", gridTemplateColumns: `repeat(${Math.min(lanes.length, 2)}, 1fr)`, gap: 16, minHeight: "100%" } : { minHeight: "100%" }}
          >
            {lanes.map((lane, idx) => (
              <Lane
                key={lane.id}
                lane={lane}
                zoom={zoom}
                viewMode={viewMode}
                canRemove={lanes.length > 1}
                canMoveLeft={idx > 0}
                canMoveRight={idx < lanes.length - 1}
                showGuides={showGuides}
                guideOpacity={guideOpacity}
                cursorPos={cursorPos}
                stickyGuides={stickyGuides}
                onCursorMove={setCursorPos}
                showMagnifier={showMagnifier}
                magnifierZoom={magnifierZoom}
                onMagnifierZoomChange={adjustMagnifierZoom}
                onAddStickyGuide={addStickyGuide}
                onRemoveStickyGuide={removeStickyGuide}
                onUpdateStickyGuide={updateStickyGuideColor}
                onSetAsset={(file) => setAsset(lane.id, file)}
                onSetHtmlFolder={(entries) => setHtmlFolder(lane.id, entries)}
                onSetUrl={(url) => setUrl(lane.id, url)}
                onApplyUrlToAll={setUrlForAllLanes}
                onClear={() => clearAsset(lane.id)}
                onRemove={() => removeLane(lane.id)}
                onLabelChange={(label) => updateLabel(lane.id, label)}
                onMoveLeft={() => moveLane(lane.id, "left")}
                onMoveRight={() => moveLane(lane.id, "right")}
                onReorder={(fromId) => reorderLanes(fromId, lane.id)}
                refreshSignal={refreshSignal}
                viewportSync={viewportSync}
                onApplyViewportToAll={applyViewportToAll}
                sizePanelSync={sizePanelSync}
                onSetSizePanelAll={setSizePanelForAll}
                onViewportChange={(w, h) => reportLaneViewport(lane.id, w, h)}
              />
            ))}
          </div>
        )}
        </main>
      </div>

      <HowToUse helpOpen={showHelp} onCloseHelp={() => setShowHelp(false)} onLoadDemo={loadDemo} />
    </div>
  );
}
