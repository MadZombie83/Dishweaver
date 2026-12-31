"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { BookOpen, Camera, ChefHat, Check, ChevronDown, ChevronLeft, ChevronRight, Circle, CircleHelp, Clock3, Cpu, Download, ExternalLink, FileText, Heart, ImagePlus, Link2, LoaderCircle, Music2, Play, Plus, Search, Send, Share2, ShoppingBasket, SquareCheck, Star, Trash2, Upload, Users, Video, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Toaster, toast } from "sonner";
import { App } from "@capacitor/app";
import { sampleCaption, type Recipe, type Draft } from "@/lib/recipe";
import { createDraft, draftFromVideoText, draftsFromPublicPostResult, draftsFromPhotoResult, canReadPublicPost, readPublicPost, scanVideo, scanImages, captureImage, sharedInput } from "@/lib/import-recipe";
import { listLibrary, removeUnreadable, saveRecipe as saveLocalRecipe, removeRecipe, exportRecipes, restoreBackup, LocalCookbook, native, type StoredRecipe } from "@/lib/local-store";
import type { UnreadableRecipe } from "@/lib/library";
import { DictationButton, VoiceSettingsButton } from "@/components/voice-speech";
import { OnDeviceAiSettings } from "@/components/on-device-ai-settings";
import { FccDialog } from "@/components/fcc-dialog";
import { HelpDialog } from "@/components/help-dialog";
import { autoSync, currentSyncState, queueDeletedRecipe, queueSavedRecipe } from "@/lib/fcc-auto";
import { backupReminderDue, loadBackupInfo, loadBackupReminderSnooze, recordBackup, snoozeBackupReminder, type BackupInfo } from "@/lib/backup-status";
import { analyzeOnDevice, phoneAiEnabled } from "@/lib/on-device-ai";
import { needsAutomaticAnalysis } from "@/lib/ingredient-separation";
import { recipeWarnings } from "@/lib/recipe-warnings";
import { importStageLabels, readSourceAudio, refreshSourceAudio, requestAudioAccess, type AudioRange, type ImportStage } from "@/lib/source-media";
import { mediaRefusedWarning } from "@/lib/recipe-warnings";
import { loadDraftRecovery, saveDraftRecovery, type DraftRecovery } from "@/lib/draft-recovery";
import { formatClock, parseClock } from "@/lib/recipe-sections";
import { paginate } from "@/lib/paginate";
import { chooseCover, coverFromPost } from "@/lib/cover-photo";
import { isSitePlatform } from "@/lib/platforms";
import { findDuplicate } from "@/lib/duplicate";
import { mergeReimport } from "@/lib/reimport";
import { scaleIngredients, scaleLabel } from "@/lib/scale";
import { addToShopping, loadShopping, saveShopping, shoppingText, type ShoppingItem } from "@/lib/shopping-list";
import { recipeShareText } from "@/lib/share";
import { CookMode } from "@/components/cook-mode";
import { sortOptions, sortRecipes, type RecipeSort } from "@/lib/sort-recipes";
import { ALL_CATEGORIES, MISCELLANEOUS, canonicalCategory, categoryOf, cleanCategory, loadCategories, mergeCategories, saveCategories } from "@/lib/categories";

const sampleImage = "/sample-pasta.jpg";
const PAGE_SIZE = 6;
const blankDraft: Draft = { title: "", ingredients: [], steps: [], servings: "", time: "", sourceUrl: "", platform: "Text", creator: "", image: "", sourceText: "" };

export default function RecipeApp() {
  const [recovered] = useState(loadDraftRecovery);
  const recoveryPending = useRef(!!recovered);
  const recoveryValue = useRef<DraftRecovery | null>(null);
  const activeImport = useRef<{ url: string; text: string } | null>(null);
  const [draftStorageFailed, setDraftStorageFailed] = useState(false);
  const [needsAudioRefresh, setNeedsAudioRefresh] = useState(recovered?.resumeAudio || false);
  const [recipes, setRecipes] = useState<StoredRecipe[]>([]);
  const [sync, setSync] = useState(currentSyncState);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [skipped, setSkipped] = useState(0);
  const [unreadable, setUnreadable] = useState<UnreadableRecipe[]>([]);
  const [unreadableOpen, setUnreadableOpen] = useState(false);
  const [link, setLink] = useState(recovered?.link || "");
  const [caption, setCaption] = useState(recovered?.caption || "");
  const [importing, setImporting] = useState(recovered?.mode === "import");
  const [photoBusy, setPhotoBusy] = useState(false);
  const [stage, setStage] = useState<ImportStage | null>(null);
  const [saveCopy, setSaveCopy] = useState(recovered?.saveCopy || false);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<"text" | "review" | "video" | "image" | "pick" | null>(recovered?.mode === "import" || recovered?.mode === "input" ? null : recovered?.mode || null);
  const [pickDrafts, setPickDrafts] = useState<Draft[]>(recovered?.pickDrafts || []);
  const restoreInput = useRef<HTMLInputElement>(null);
  const [incoming, setIncoming] = useState(recovered?.incoming || "");
  const [backingUp, setBackingUp] = useState(false);
  const [backupInfo, setBackupInfo] = useState<BackupInfo | null>(loadBackupInfo);
  const [backupSnooze, setBackupSnooze] = useState(loadBackupReminderSnooze);
  const [draft, setDraft] = useState<Draft>(recovered?.draft || blankDraft);
  const [pendingDrafts, setPendingDrafts] = useState<Draft[]>(recovered?.pendingDrafts || []);
  const [batchCount, setBatchCount] = useState(recovered?.batchCount || 0);
  const [batchIndex, setBatchIndex] = useState(recovered?.batchIndex || 0);
  const [ingredients, setIngredients] = useState(recovered?.ingredients || "");
  const [steps, setSteps] = useState(recovered?.steps || "");
  const [audioStart, setAudioStart] = useState(recovered?.audioStart || "");
  const [audioEnd, setAudioEnd] = useState(recovered?.audioEnd || "");
  const [selected, setSelected] = useState<Recipe | null>(null);
  const [checked, setChecked] = useState<number[]>([]);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [filter, setFilter] = useState("All recipes");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [cooking, setCooking] = useState(false);
  const [scale, setScale] = useState(1);
  const [shopping, setShopping] = useState<ShoppingItem[]>(loadShopping);
  const [shoppingOpen, setShoppingOpen] = useState(false);
  const [sort, setSort] = useState<RecipeSort>("recent");
  // Categories are a cookbook feature: the saved list, the filter, and the new-category dialog.
  const [categoryNames, setCategoryNames] = useState(loadCategories);
  const [categoryFilter, setCategoryFilter] = useState(ALL_CATEGORIES);
  const [newCategoryOpen, setNewCategoryOpen] = useState(false);
  const [newCategory, setNewCategory] = useState("");
  const [noteDraft, setNoteDraft] = useState("");
  const [aiOpen, setAiOpen] = useState(false);
  const [fccOpen, setFccOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const libraryRef = useRef<HTMLDivElement>(null);
  // The card that opened a recipe, so Edit recipe can hand focus back to it after Cancel.
  const cardOpener = useRef<HTMLElement | null>(null);
  const [aiEnabled, setAiEnabled] = useState(phoneAiEnabled);
  const backAction = useRef(() => {});

  const recoveryMode = activeImport.current && importing ? "import" : mode || (recoveryPending.current && recovered?.mode === "import" ? "import" : link.trim() || caption.trim() ? "input" : null);
  recoveryValue.current = recoveryMode ? {
    version: 1, savedAt: Date.now(), mode: recoveryMode,
    link: activeImport.current?.url ?? link, caption: activeImport.current?.text ?? caption, incoming,
    draft: recoveryMode === "input" ? blankDraft : draft,
    ingredients: recoveryMode === "input" ? "" : ingredients, steps: recoveryMode === "input" ? "" : steps,
    audioStart, audioEnd,
    resumeAudio: !!draft.audioUrl || !!draft.audioPermission || needsAudioRefresh,
    pendingDrafts: recoveryMode === "input" ? [] : pendingDrafts, pickDrafts: recoveryMode === "input" ? [] : pickDrafts, batchCount, batchIndex, saveCopy,
  } : null;
  const flushDraft = () => setDraftStorageFailed(!saveDraftRecovery(recoveryValue.current));
  useEffect(() => {
    const timer = window.setTimeout(flushDraft, 250);
    return () => window.clearTimeout(timer);
  }, [mode, importing, link, caption, incoming, draft, ingredients, steps, audioStart, audioEnd, pendingDrafts, pickDrafts, batchCount, batchIndex, saveCopy, needsAudioRefresh]);
  useEffect(() => {
    const flush = () => setDraftStorageFailed(!saveDraftRecovery(recoveryValue.current));
    const hidden = () => { if (document.visibilityState === "hidden") flush(); };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      saveDraftRecovery(recoveryValue.current);
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, []);
  useEffect(() => {
    if (loading || !recovered || !recoveryPending.current) return;
    recoveryPending.current = false;
    if (recovered.mode === "import") {
      toast.info("Resuming your unfinished import.");
      void requestDraft(recovered.link, recovered.caption).catch(error => setError((error as Error).message));
    } else {
      toast.info(recovered.mode === "input" ? "Restored your recipe link." : "Restored your unfinished recipe.");
      if (native && recovered.resumeAudio && recovered.draft.sourceUrl) {
        void refreshSourceAudio(recovered.draft.sourceUrl).then(media => {
          if (recoveryValue.current?.mode !== "review" || recoveryValue.current.draft.sourceUrl !== recovered.draft.sourceUrl) return;
          if (media) {
            setDraft(current => ({ ...current, audioUrl: media.url, audioDurationMs: media.durationMs ?? current.audioDurationMs }));
            setNeedsAudioRefresh(false);
          }
          else setError("Your recipe text was restored, but the source audio is unavailable.");
        }).catch(() => { if (recoveryValue.current?.mode === "review") setError("Your recipe text was restored, but the source audio couldn't be reopened."); });
      }
    }
  }, [loading]);

  function applyLibrary(library: { recipes: StoredRecipe[]; skipped: number; unreadable: UnreadableRecipe[] }) {
    setRecipes(library.recipes); setSkipped(library.skipped); setUnreadable(library.unreadable);
  }
  async function loadRecipes() {
    setLoading(true); setLoadError("");
    try { applyLibrary(await listLibrary()); }
    catch (e) { setLoadError((e as Error).message); }
    finally { setLoading(false); }
  }
  async function clearUnreadable() {
    try {
      const removed = await removeUnreadable();
      applyLibrary(await listLibrary());
      setUnreadableOpen(false);
      toast.success(removed === 1 ? "Cleared 1 damaged saved entry." : `Cleared ${removed} damaged saved entries.`);
    } catch (e) { toast.error((e as Error).message); }
  }
  useEffect(() => { void loadRecipes(); }, []);
  // Recipes sync on their own while the app is open: on launch, when the phone
  // reconnects, and whenever the cook comes back to the app. A failure leaves
  // the change queued on the device and shows in the Family Command Center dialog.
  useEffect(() => {
    if (!native) return;
    let active = true;
    const run = async () => {
      const result = await autoSync().catch(() => null);
      if (active) setSync(currentSyncState());
      if (!active || !result) return;
      try { applyLibrary(await listLibrary()); } catch { /* the next sync tries again */ }
    };
    void run();
    const online = () => void run();
    const visible = () => { if (document.visibilityState === "visible") void run(); };
    const synced=()=>{if(active)setSync(currentSyncState());void listLibrary().then(library=>{if(active)applyLibrary(library);}).catch(()=>{});};
    window.addEventListener("online", online);
    window.addEventListener('reelcipe:fcc-sync-complete',synced);
    document.addEventListener("visibilitychange", visible);
    return () => {
      active = false;
      window.removeEventListener("online", online);
      window.removeEventListener('reelcipe:fcc-sync-complete',synced);
      document.removeEventListener("visibilitychange", visible);
    };
  }, []);
  useEffect(() => {
    if (!native) return;
    let active = true;
    let remove: (() => Promise<void>) | undefined;
    const read = async () => { try { const data = await LocalCookbook.readSharedText(); if (active && data.text) setIncoming(data.text); } catch { if (active) toast.error("Shared content couldn't be opened. Paste the link instead."); } };
    void LocalCookbook.addListener("sharedRecipe", () => void read()).then(handle => { if (active) remove = () => handle.remove(); else void handle.remove(); }).catch(() => { if (active) toast.error("Sharing isn't available. Paste the link instead."); });
    void read();
    return () => { active = false; void remove?.(); };
  }, []);
  useEffect(() => {
    if (!incoming || mode || importing || selected || confirmDelete || aiOpen) return;
    try {
      const value = sharedInput(incoming); setLink(value.link); setCaption(value.caption);
      void requestDraft(value.link, value.caption).catch(e => toast.error((e as Error).message));
    } catch (e) { toast.error((e as Error).message); }
    setIncoming("");
  }, [incoming, mode, importing, selected, confirmDelete, aiOpen]);

  useEffect(() => {
    backAction.current = () => {
      if (importing || deleting || backingUp) return;
      if (newCategoryOpen) { setNewCategoryOpen(false); return; }
      if (unreadableOpen) { setUnreadableOpen(false); return; }
      if (helpOpen) setHelpOpen(false);
      else if (aiOpen) setAiOpen(false);
      else if (shoppingOpen) setShoppingOpen(false);
      else if (confirmDelete) setConfirmDelete(false);
      else if (cooking) setCooking(false);
      else if (mode) closeReview();
      else if (selected) setSelected(null);
      else void App.minimizeApp();
    };
  }, [mode, selected, confirmDelete, importing, deleting, backingUp, aiOpen, helpOpen, cooking, shoppingOpen, unreadableOpen, newCategoryOpen]);
  useEffect(() => { setNoteDraft(selected?.notes || ""); }, [selected?.id]);
  useEffect(() => {
    if (!native) return;
    let active = true;
    const handles: Array<{ remove(): Promise<void> }> = [];
    const keep = (handle: { remove(): Promise<void> }) => { if (active) handles.push(handle); else void handle.remove(); };
    void App.addListener("backButton", () => backAction.current()).then(keep).catch(() => {});
    void App.addListener("appRestoredResult", event => {
      if (!active || event.pluginId !== "LocalCookbook" || !["scanVideo", "scanImages", "captureImage", "readPublicPost"].includes(event.methodName)) return;
      if (event.success && !event.data?.cancelled && (typeof event.data?.text === "string" || Array.isArray(event.data?.texts))) {
        // A recovered link restarts the whole pipeline; an old activity result must not
        // replace its finished recipe with an earlier caption-only intermediate result.
        if (recovered?.mode === "import") return;
        recoveryPending.current = false;
        const restore = async (): Promise<Draft[]> => {
          if (event.methodName === "readPublicPost") {
            if (typeof event.data.sourceUrl !== "string" || !["caption", "image"].includes(event.data.method)) throw new Error("Invalid restored post");
            return draftsFromPublicPostResult(event.data);
          }
          if (event.methodName === "scanImages" || event.methodName === "captureImage") {
            return draftsFromPhotoResult(
              Array.isArray(event.data.texts) ? event.data.texts : [],
              Array.isArray(event.data.covers) ? event.data.covers : [],
              "",
              event.methodName === "captureImage",
            );
          }
          return [draftFromVideoText(event.data.text, "", Array.isArray(event.data.covers) ? event.data.covers : [], {
            videoFrames: Array.isArray(event.data.videoFrames) ? event.data.videoFrames : undefined,
            videoTextIncomplete: event.data.videoTextIncomplete === true,
            videoTextMessage: typeof event.data.videoTextMessage === "string" ? event.data.videoTextMessage : undefined,
          })];
        };
        void restore().then(values => { if (active) reviewBatch(values); })
          .catch(error => { if (active) toast.error((error as Error)?.message || "The source link couldn't be restored. Choose the image or video again."); });
      } else if (!event.success) toast.error("The scan was interrupted. Please choose the image or video again.");
    }).then(keep).catch(() => {});
    return () => { active = false; for (const handle of handles) void handle.remove(); };
  }, []);

  function review(value: Draft) {
    setNeedsAudioRefresh(false);
    setDraft(value); setIngredients(value.ingredients.join("\n")); setSteps(value.steps.join("\n"));
    setAudioStart(""); setAudioEnd(""); setSaveCopy(false);
    setError(""); setMode("review");
  }
  function reviewBatch(values: Draft[]) {
    if (!values.length) return;
    setPendingDrafts(values.slice(1)); setBatchCount(values.length); setBatchIndex(1); review(values[0]);
  }
  async function updateSelected(patch: Partial<Recipe>, touch = false) {
    if (!selected?.id) return undefined;
    try {
      const saved = await saveLocalRecipe({ ...selected, ...patch }, { touch });
      queueSavedRecipe(saved);
      setRecipes(current => current.map(recipe => recipe.id === saved.id ? saved : recipe)); setSelected(saved);
      return saved;
    } catch (e) { toast.error((e as Error).message); return undefined; }
  }
  async function markCooked() {
    if (!selected) return;
    const saved = await updateSelected({ cookCount: (selected.cookCount || 0) + 1, lastCooked: Date.now() });
    if (!saved) return;
    setCooking(false);
    toast.success(saved.cookCount && saved.cookCount > 1 ? `Marked as cooked. That's ${saved.cookCount} times.` : "Marked as cooked.");
  }
  async function undoCooked() {
    if (!selected?.cookCount) return;
    const remaining = selected.cookCount - 1;
    const saved = await updateSelected({ cookCount: remaining, lastCooked: remaining > 0 ? selected.lastCooked : undefined });
    if (saved) toast.success(remaining ? "Cook history updated." : "Cook history cleared.");
  }
  async function saveNote() {
    if (await updateSelected({ notes: noteDraft.trim() })) toast.success("Note saved.");
  }
  function updateShopping(next: ShoppingItem[]) { setShopping(next); saveShopping(next); }
  function addRecipeToList(recipe: Recipe, portions = 1) {
    const next = addToShopping(shopping, recipe.title, scaleIngredients(recipe.ingredients, portions).map(item => item.text));
    const added = next.length - shopping.length;
    if (added) updateShopping(next);
    toast.success(added ? `${added} ingredient${added === 1 ? "" : "s"} added to your shopping list.` : "Those ingredients are already on your shopping list.");
  }
  async function shareMessage(text: string, title: string, copied: string) {
    try {
      if (native) await LocalCookbook.shareText({ text, title });
      else { await navigator.clipboard.writeText(text); toast.success(copied); }
    } catch { toast.error("That couldn't be shared. Try again."); }
  }
  function createCategory(e: FormEvent) {
    e.preventDefault();
    const typed = cleanCategory(newCategory);
    if (!typed) return;
    // A name the household Cookbook already uses under another spelling ("Desserts"
    // for "Dessert") joins that shelf instead of starting a second one.
    const value = canonicalCategory(typed, categoryNames);
    const next = mergeCategories([...categoryNames, value]);
    setCategoryNames(next); saveCategories(next);
    setCategoryFilter(next.find(name => name.toLowerCase() === value.toLowerCase()) || value); setPage(1);
    setNewCategory(""); setNewCategoryOpen(false);
    toast.success(`Category added. You can move recipes into ${value}.`);
  }
  function goToPage(next: number) {
    setPage(next);
    // Only bring the new page into view when the library has scrolled past its heading.
    const heading = libraryRef.current;
    if (heading && heading.getBoundingClientRect().top < 0) heading.scrollIntoView({ block: "start" });
  }
  function closeReview() {
    setNeedsAudioRefresh(false);
    recoveryPending.current = false; recoveryValue.current = null;
    setDraftStorageFailed(!saveDraftRecovery(null));
    setMode(null); setError(""); setPhotoBusy(false); setPendingDrafts([]); setBatchCount(0); setBatchIndex(0); setPickDrafts([]);
  }
  function nextDraft() {
    if (!pendingDrafts.length) { closeReview(); return; }
    setPendingDrafts(pendingDrafts.slice(1)); setBatchIndex(index => index + 1); review(pendingDrafts[0]);
  }
  function startText(sample = false) {
    cardOpener.current = null;
    setCaption(sample ? sampleCaption : ""); setError(""); setMode("text");
  }
  async function requestDraft(url: string, text: string) {
    cardOpener.current = null;
    activeImport.current = { url, text };
    setImporting(true);
    try {
      const drafts = await createDraft(url, text, setStage);
      // A roundup lists several recipes: choose one instead of walking a batch of drafts.
      if (drafts.length > 1 && drafts.every(value => isSitePlatform(value.platform))) { setPickDrafts(drafts); setMode("pick"); }
      else reviewBatch(drafts);
      return drafts;
    } finally { activeImport.current = null; setImporting(false); setStage(null); }
  }
  async function pickDraft(value: Draft) {
    setImporting(true); setError("");
    try {
      // The picker holds page images as addresses; the chosen one becomes a phone-made cover.
      const cover = value.image.startsWith("https://") ? await coverFromPost(value.image) : value.image;
      review({ ...value, image: cover });
    } catch (e) { setError((e as Error).message); }
    finally { setImporting(false); }
  }
  async function allowAudio(range?: AudioRange) {
    const mediaUrl = draft.audioUrl;
    if (!mediaUrl) { setError("The audio link expired. Import the post again."); return; }
    setImporting(true); setError("");
    try {
      if (!(await requestAudioAccess())) { setError("Android audio access wasn't granted, so the audio wasn't transcribed. The caption is unchanged."); return; }
      const working = { ...draft, ingredients: ingredients.split("\n").map(value => value.trim()).filter(Boolean), steps: steps.split("\n").map(value => value.trim()).filter(Boolean), audioPermission: false };
      const audio = await readSourceAudio(working, { url: mediaUrl, durationMs: draft.audioDurationMs }, undefined, range);
      if (audio.status === "transcribed" || audio.status === "partial" || audio.status === "extracted") reviewBatch(audio.drafts);
      else {
        if (audio.draft) { setDraft(audio.draft); setIngredients(audio.draft.ingredients.join("\n")); setSteps(audio.draft.steps.join("\n")); }
        setError(audio.status === "setup" ? audio.message : audio.status === "unavailable" ? mediaRefusedWarning(audio.message, working) : "The audio couldn't be transcribed.");
      }
    } catch (e) { setError((e as Error).message); }
    finally { setImporting(false); }
  }
  function transcribeRange() {
    const startText = audioStart.trim(), endText = audioEnd.trim();
    if (!startText && !endText) { void allowAudio(); return; }
    const start = startText ? parseClock(startText) : 0;
    const end = endText ? parseClock(endText) : draft.audioDurationMs || 0;
    if (start === null || !end || end <= start) { setError("Enter times like 0:45 and 2:30, with the start before the end."); return; }
    void allowAudio({ startMs: start, endMs: end });
  }
  async function importRecipe(e?: FormEvent, fromText = false) {
    e?.preventDefault(); setError("");
    if (fromText ? !caption.trim() : !link.trim()) { setError(fromText ? "Add a caption or transcript first." : "Paste a video link first."); return; }
    try {
      await requestDraft(link.trim(), fromText ? caption : "");
    } catch (e) { setError((e as Error).message); }
    finally { setImporting(false); }
  }
  async function saveRecipe(e: FormEvent) {
    e.preventDefault(); setError(""); setImporting(true);
    const typed = { ...draft, ingredients: ingredients.split("\n").map(s => s.trim()).filter(Boolean), steps: steps.split("\n").map(s => s.trim()).filter(Boolean) };
    // Re-importing the same page updates that recipe, keeping what the cook already added to it.
    const recipe = duplicate && !saveCopy ? mergeReimport(typed, duplicate.recipe) : typed;
    try {
      const saved = await saveLocalRecipe(recipe);
      queueSavedRecipe(saved);
      setRecipes(current => [saved, ...current.filter(r => r.id !== saved.id)]); if (!recipe.id) setPage(1);
      if (pendingDrafts.length) nextDraft();
      else { closeReview(); setSelected(saved); setChecked([]); setScale(1); setCooking(false); setLink(""); setCaption(""); }
      toast.success(duplicate && !saveCopy ? "Saved recipe updated from the page." : "Recipe saved to your cookbook.");
    } catch (e) { setError((e as Error).message); }
    finally { setImporting(false); }
  }
  async function uploadMedia(e:FormEvent) {
    e.preventDefault();setError("");
    setImporting(true);
    try {
      if (mode === "image") { const drafts = await scanImages(link); if (drafts.length) reviewBatch(drafts); }
      else { const draft = await scanVideo(link); if (draft) reviewBatch([draft]); }
    }catch(e){setError((e as Error).message);}finally{setImporting(false);}
  }
  async function takeRecipePhoto() {
    setError(""); setPhotoBusy(true); setImporting(true);
    try {
      const drafts = await captureImage(link);
      if (drafts.length) reviewBatch(drafts);
    } catch (e) { setError((e as Error).message); }
    finally { setPhotoBusy(false); setImporting(false); }
  }
  async function openPost() {
    setImporting(true); setError("");
    try { const value = await readPublicPost(draft.sourceUrl); if (value) reviewBatch(value.map(next => ({ ...next, image: next.image || draft.image }))); }
    catch (e) { setError((e as Error).message); }
    finally { setImporting(false); }
  }
  async function analyzeRecipe() {
    setImporting(true); setError("");
    try { review(await analyzeOnDevice({ ...draft, ingredients: ingredients.split("\n").map(value => value.trim()).filter(Boolean), steps: steps.split("\n").map(value => value.trim()).filter(Boolean) })); }
    catch (error) { setError((error as Error).message); }
    finally { setImporting(false); }
  }
  async function setCoverPhoto() {
    if (!selected?.id) return;
    setImporting(true);
    try {
      const cover = await chooseCover();
      if (cover === null) return;
      if (!cover) { toast.error("That photo couldn't be kept. Try a smaller JPEG or PNG."); return; }
      const saved = await saveLocalRecipe({ ...selected, image: cover }, { touch: false });
      queueSavedRecipe(saved);
      setRecipes(current => current.map(r => r.id === saved.id ? saved : r)); setSelected(saved);
      toast.success("Cover photo saved.");
    } catch (e) { toast.error((e as Error).message); }
    finally { setImporting(false); }
  }
  async function deleteRecipe() {
    if (!selected?.id) return;
    setDeleting(true);
    try {
      await removeRecipe(selected.id);
      queueDeletedRecipe(selected.id);
      setRecipes(current => current.filter(r => r.id !== selected.id)); setConfirmDelete(false);
      // Close the confirmation first so focus goes back to the recipe dialog.
      // Closing both dialogs in one update would drop focus to the page body.
      setTimeout(() => setSelected(null), 0);
      toast.success("Recipe deleted.");
    } catch (e) { toast.error((e as Error).message); }
    finally { setDeleting(false); setConfirmDelete(false); }
  }
  async function backup(values?: Recipe[]) {
    const fullCookbook = values === undefined;
    const list = values ?? recipes;
    setBackingUp(true);
    try {
      const result = await exportRecipes(list);
      if (result?.cancelled) return;
      if (fullCookbook) {
        setBackupInfo(recordBackup(recipes.length));
        setBackupSnooze(0);
        toast.success("Cookbook backup saved.");
      }
    }
    catch { toast.error("The backup couldn't be saved. Your cookbook has not changed."); }
    finally { setBackingUp(false); }
  }
  async function restore(file?: File) {
    if (!file) return;
    setBackingUp(true);
    try {
      if (file.size > 20000000) throw new Error("Choose a Dishweaver backup under 20 MB.");
      const count = await restoreBackup(await file.text()); await loadRecipes(); queueSavedRecipe();
      toast.success(`${count} recipe${count === 1 ? "" : "s"} restored. Existing recipes were kept.`);
    } catch (e) { toast.error((e as Error).message); }
    finally { setBackingUp(false); if (restoreInput.current) restoreInput.current.value = ""; }
  }
  // One post can hold several recipes (a slideshow), so only a single-recipe import is matched:
  // by its own page, or by the dish when the page is where a saved post's recipe lives. This is
  // worked out once per import: typing in the review form changes its own fields, not the draft.
  const duplicate = useMemo(() => findDuplicate(recipes, draft, batchCount), [recipes, draft, batchCount]);
  // Categories come from the saved list plus any category a recipe already has.
  const categoryOptions = useMemo(() => mergeCategories([...categoryNames, ...recipes.map(categoryOf)]), [categoryNames, recipes]);
  const visible = recipes.filter(r => (categoryFilter === ALL_CATEGORIES || categoryOf(r) === categoryFilter) && (filter === "All recipes" || (filter === "Websites" ? isSitePlatform(r.platform) : r.platform === filter)) && `${r.title} ${r.ingredients.join(" ")} ${r.creator}`.toLowerCase().includes(search.toLowerCase()));
  const pageInfo = paginate(sortRecipes(visible, sort), page, PAGE_SIZE);
  const scaledIngredients = selected ? scaleIngredients(selected.ingredients, scale) : [];
  const openShopping = shopping.filter(item => !item.done).length;
  const reviewWarnings = recipeWarnings([...(draft.warnings || []), ...(draft.extractionWarnings || [])], ingredients.split("\n"), steps.split("\n"));
  const selectedCoverIndex = draft.coverChoices?.length ? Math.min(Math.max(draft.coverIndex ?? 0, 0), draft.coverChoices.length - 1) : 0;
  const paired = sync.pairing !== null;
  const backupDue = !loading && backupReminderDue(backupInfo, recipes.length, Date.now(), backupSnooze);
  const newSinceBackup = backupInfo && recipes.length > backupInfo.recipeCount ? recipes.length - backupInfo.recipeCount : 0;
  const dialogTitle = mode === "pick" ? "Several recipes on this page" : mode === "image" ? "Read recipe image" : mode === "video" ? "Read on-screen recipe text" : mode === "text" ? "Add caption or transcript" : draft.id ? "Edit recipe" : "Review your recipe";
  const dialogDescription = mode === "pick" ? `This page lists ${pickDrafts.length} recipes. Choose the one to import.` : mode === "image" ? "Take a photo of a recipe page, or choose saved photos or screenshots, up to six, under 10 MB each." : mode === "video" ? "Saved video, up to 5 minutes. On-screen text only; audio is not transcribed. After the scan, choose a recipe photo from three frames." : mode === "text" ? "Recipe text from the creator's caption or a video transcript." : "Check ingredients, quantities, and instructions before saving.";

  return <TooltipProvider><Toaster position="bottom-right" richColors />
    <header className="topbar"><a className="brand" href="/" aria-label="Dishweaver home"><img src="/brand/dishweaver-logo.png" alt="Dishweaver — Find it anywhere. Cook it at home." width="1271" height="410" /></a>
      <div className="account"><VoiceSettingsButton disabled={importing || !!mode || !!selected || backingUp} /><IconButton label={openShopping ? `Shopping list, ${openShopping} to buy` : "Shopping list"} onClick={() => setShoppingOpen(true)}><span className="shopping-badge-wrap"><ShoppingBasket size={18} />{openShopping > 0 && <span className="shopping-badge" aria-hidden="true">{openShopping}</span>}</span></IconButton>{native && <IconButton label="Family Command Center" disabled={importing || !!mode || !!selected || backingUp} onClick={() => setFccOpen(true)}><Send size={18} /></IconButton>}{native && <IconButton label="Phone AI settings" disabled={importing || !!mode || !!selected || backingUp} onClick={() => setAiOpen(true)}><Cpu size={18} /></IconButton>}<IconButton label="Back up cookbook" disabled={backingUp || loading} onClick={() => void backup()}><Download size={18} /></IconButton><IconButton label="Restore cookbook" disabled={backingUp || loading} onClick={() => restoreInput.current?.click()}><Upload size={18} /></IconButton><input ref={restoreInput} type="file" accept="application/json,.json" aria-label="Restore backup file" className="sr-only" onChange={e => void restore(e.target.files?.[0])} /><IconButton label="Help and about" onClick={() => setHelpOpen(true)}><CircleHelp size={18} /></IconButton></div>
    </header>
    <main className="page" id="main" tabIndex={-1}>
      {draftStorageFailed && <p className="error-message" role="alert">Your unfinished recipe couldn't be kept on this device. Keep the app open until you save it.</p>}
      <div className="workspace-heading"><div><p className="eyebrow">Your cookbook</p><h1>Your recipe collection</h1>
        {native && <p className={sync.lastError ? "sync-status failed" : "sync-status"} role={sync.lastError ? "alert" : "status"}>{sync.lastError
          ? `Sync problem: ${sync.lastError}`
          : sync.pairing
            ? sync.lastSyncAt
              ? `Last synced with Family Command Center ${new Date(sync.lastSyncAt).toLocaleString()}.`
              : "Family Command Center is paired; no sync has completed yet."
            : "Family Command Center is not paired."}</p>}
        {(recipes.length > 0 || backupInfo) && <p className="backup-status" role="status">{backupInfo
          ? `Last backup: ${new Date(backupInfo.lastBackupAt).toLocaleString()} (${backupInfo.recipeCount} recipe${backupInfo.recipeCount === 1 ? "" : "s"}).${newSinceBackup ? ` ${newSinceBackup} saved since.` : ""}`
          : "No cookbook backup yet."}{paired ? " Family Command Center is your second copy." : !backupInfo ? " Uninstalling Dishweaver erases this cookbook." : ""}</p>}
      </div><button className="secondary-button" onClick={() => startText()} aria-label="Add recipe text"><Plus size={18} /><span>Add recipe</span></button></div>
      {backupDue && <div className="backup-reminder" role="region" aria-label="Cookbook backup reminder">
        <p>{paired
          ? "Family Command Center keeps a second copy of synced recipes. Export a backup file too, so your own copy also survives an uninstall or a server problem."
          : "Your cookbook is only on this phone. Uninstalling Dishweaver or clearing its data erases it. Export a backup file you can keep."}</p>
        <div className="modal-actions">
          <button className="secondary-button" type="button" disabled={backingUp || loading} onClick={() => void backup()}><Download size={16} />Export backup</button>
          <button className="text-button" type="button" onClick={() => setBackupSnooze(snoozeBackupReminder())}>Not now</button>
        </div>
      </div>}
      <section className="import-band" aria-labelledby="import-title"><div><h2 id="import-title">What are we cooking?</h2>
        <form className="link-form" onSubmit={e => importRecipe(e)}><div className="link-field"><Link2 size={18} /><input aria-label="Recipe link" value={link} onChange={e => setLink(e.target.value)} type="url" maxLength={2000} placeholder="Paste a recipe link or social post" /></div><button className="primary-button" disabled={importing} type="submit">{importing ? <LoaderCircle size={17} className="loading-icon" /> : <Plus size={17} />}Import recipe</button></form>
        <div className="platforms"><span><Camera size={15} />Instagram</span><span><Music2 size={15} />TikTok</span><span><Video size={15} />Facebook</span></div>
        {error && !mode && <p className="error-message" role="alert">{error}</p>}
        {importing && stage && <p className="ai-note" role="status">{importStageLabels[stage]}</p>}
      </div><div className="import-side"><button className="text-button" onClick={() => startText()}><FileText size={16} />Add caption or transcript</button><div style={{marginTop:12}}><button className="text-button" onClick={()=>{setMode("image");setError("");}}><ImagePlus size={16} />Read recipe image</button></div><div style={{marginTop:12}}><button className="text-button" onClick={()=>{setMode("video");setError("");}}><Video size={16} />Read video text</button></div></div></section>
      <div className="library-heading" ref={libraryRef}><h2>Saved recipes<span className="count">{recipes.length}</span></h2><div className="library-tools"><label className="sort"><span className="sr-only">Filter recipes by category</span><select aria-label="Filter recipes by category" value={categoryFilter} onChange={e => { setCategoryFilter(e.target.value); setPage(1); }}>{[ALL_CATEGORIES, ...categoryOptions].map(name => <option key={name} value={name}>{name}</option>)}</select><ChevronDown size={14} aria-hidden="true" /></label><button className="text-button" type="button" onClick={() => { setNewCategory(""); setNewCategoryOpen(true); }}><Plus size={16} />New category</button><label className="sort"><span className="sr-only">Sort recipes</span><select value={sort} onChange={e => { setSort(e.target.value as RecipeSort); setPage(1); }}>{sortOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select><ChevronDown size={14} aria-hidden="true" /></label><label className="search"><Search size={18} /><input id="cookbook-search" aria-label="Search recipes" value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} placeholder="Find a recipe or ingredient" />{search && <button type="button" className="search-clear" aria-label="Clear search" onClick={() => { setSearch(""); setPage(1); }}><X size={15} /></button>}</label><DictationButton disabled={importing || backingUp} fieldId="cookbook-search" label="Search" value={search} maxLength={2000} onChange={text => { setSearch(text); setPage(1); }} /></div></div>
      <Tabs value={filter} onValueChange={value => { setFilter(value); setPage(1); }} className="filter-tabs"><TabsList aria-label="Filter recipes by source">{["All recipes", "Websites", "Instagram", "TikTok", "Facebook"].map(p => <TabsTrigger value={p} key={p}>{p}</TabsTrigger>)}</TabsList></Tabs>
      {!loading && !loadError && skipped > 0 && <div className="review-notice library-notice" role="status">{skipped === 1 ? "One saved recipe couldn't be read, so it's hidden." : `${skipped} saved recipes couldn't be read, so they're hidden.`} Your other recipes are untouched.{" "}<button className="text-button library-notice-action" onClick={() => setUnreadableOpen(true)}>Review and delete</button></div>}
      <Dialog open={unreadableOpen} onOpenChange={setUnreadableOpen}><DialogContent className="modal"><DialogHeader><DialogTitle>Recipes that couldn&apos;t be read</DialogTitle><DialogDescription>Dishweaver can&apos;t open these saved entries, so they stay hidden. Clearing deletes only the damaged entries, including any too damaged to list; your readable recipes stay.</DialogDescription></DialogHeader>
        <ul className="unreadable-list">{unreadable.map(entry => <li key={entry.key}>{entry.title}</li>)}</ul>
        <div className="modal-actions"><button className="primary-button" onClick={() => void clearUnreadable()}>Clear damaged entries</button></div></DialogContent></Dialog>
      {loading ? <div className="empty-copy" role="status"><LoaderCircle size={24} className="loading-icon" /><p>Opening your cookbook...</p></div> : loadError ? <div role="alert"><p className="error-message">{loadError}</p><button className="secondary-button" onClick={loadRecipes}>Try again</button></div> : visible.length ? <div className="recipe-grid">      {pageInfo.items.map(r => <article className="recipe-card" key={r.id}><button className="recipe-card-open" type="button" aria-label={`Open ${r.title}`} onClick={event => { cardOpener.current = event.currentTarget; setSelected(r); setChecked([]); setScale(1); setCooking(false); }} />{r.favourite && <span className="favourite-mark" aria-hidden="true"><Heart size={14} fill="currentColor" /></span>}
        {r.image ? <img className="recipe-photo" src={r.image} alt="" loading="lazy" decoding="async" onError={e => { e.currentTarget.style.display = "none"; }} /> : <div className="recipe-placeholder" aria-hidden="true"><ChefHat size={38} /></div>}
        <div className="recipe-card-body">{categoryOf(r) !== MISCELLANEOUS && <span className="category-tag">{categoryOf(r)}</span>}<span className="source-tag">{r.platform === "Text" ? "From recipe text" : r.platform}{r.creator ? ` / ${r.creator}` : ""}</span><h3>{r.title}</h3>{r.extractionStatus === "partial" && <span className="partial-audio-label">Partial extraction · needs review</span>}<RecipeMeta recipe={r} /></div></article>)}</div> : recipes.length || search || filter !== "All recipes" || categoryFilter !== ALL_CATEGORIES ? <div className="empty-copy"><h3>No recipes found</h3><p>Try another ingredient or category.</p><button className="text-button" onClick={() => { setFilter("All recipes"); setCategoryFilter(ALL_CATEGORIES); setSearch(""); setPage(1); }}>Clear filters</button></div> : <div className="empty-library"><div className="empty-copy"><div className="empty-icon"><BookOpen size={24} /></div><h3>Your next favorite starts here.</h3><p>No recipes saved yet. Got a video you want to cook?</p><button className="text-button" onClick={() => document.querySelector<HTMLInputElement>('[aria-label="Recipe link"]')?.focus()}><Link2 size={16} />Add your first link</button></div>
        <article className="sample-recipe"><img className="sample-photo" src={sampleImage} alt="Illustrative photo of garlic pasta with fresh herbs" /><div><span className="sample-label">SAMPLE RECIPE</span><h3>Lemon &amp; garlic pasta</h3><RecipeMeta recipe={{time:"15 minutes",servings:"2"}} /><button className="text-button" onClick={() => startText(true)}>Try this recipe</button></div></article></div>}
      {pageInfo.pageCount > 1 && <nav className="pager" aria-label="Recipe pages">
        <div className="pager-controls">
          <button className="icon-button" type="button" aria-label="Previous page" disabled={pageInfo.page === 1} onClick={() => goToPage(pageInfo.page - 1)}><ChevronLeft size={20} /></button>
          <span className="pager-status" aria-live="polite">Page {pageInfo.page} of {pageInfo.pageCount}</span>
          <button className="icon-button" type="button" aria-label="Next page" disabled={pageInfo.page === pageInfo.pageCount} onClick={() => goToPage(pageInfo.page + 1)}><ChevronRight size={20} /></button>
        </div>
      </nav>}
      <footer className="footnote"><span>Original creators keep the credit.</span><div className="footnote-links"><button className="text-button" type="button" onClick={() => setHelpOpen(true)}>Help &amp; about</button><a href="https://commons.wikimedia.org/wiki/File:Spaghetti_aglio_e_olio_(La_Mirada_Restaurant_Richardstra%C3%9Fe_Berlin).jpg" target="_blank" rel="noopener noreferrer">Sample photo: IgorCalzone1 / CC BY-SA 4.0<span className="sr-only"> (opens in a new tab)</span></a></div></footer>
    </main>
    <Dialog open={mode !== null} onOpenChange={open => { if (!open && !importing) closeReview(); }}><DialogContent className="modal" returnFocusTo={cardOpener.current}><DialogHeader><DialogTitle>{dialogTitle}</DialogTitle><DialogDescription>{dialogDescription}</DialogDescription></DialogHeader>
      {mode === "pick" ? <><div className="pick-list">{pickDrafts.map(value => <button key={`${value.title}-${value.ingredients.length}`} className="secondary-button" type="button" disabled={importing} onClick={() => void pickDraft(value)}><span>{value.title}</span><small>{value.ingredients.length} ingredient{value.ingredients.length === 1 ? "" : "s"} · {value.steps.length} step{value.steps.length === 1 ? "" : "s"}</small></button>)}</div>{error && <p className="error-message" role="alert">{error}</p>}<div className="modal-actions" style={{marginTop:20}}><button className="secondary-button" type="button" disabled={importing} onClick={closeReview}>Cancel</button></div></> : mode === "video" || mode === "image" ? <form key="media" onSubmit={uploadMedia}>{!native ? <div className="review-notice">On-device text recognition is available in the Android app.</div> : <><label className="form-label" htmlFor="media-link">Original post link (optional)</label><input id="media-link" className="text-input" type="url" maxLength={2000} value={link} onChange={e=>setLink(e.target.value)} /></>}{error&&<p className="error-message" role="alert">{error}</p>}<div className="modal-actions" style={{marginTop:20}}><button className="secondary-button" type="button" disabled={importing} onClick={()=>startText()}>Add recipe text</button>{native&&mode === "image"&&<button className="secondary-button" type="submit" disabled={importing}>{importing && !photoBusy ? <LoaderCircle size={17} className="loading-icon"/> : <ImagePlus size={17}/>}Choose images</button>}{native&&mode === "image"&&<button className="primary-button" type="button" disabled={importing} onClick={() => void takeRecipePhoto()}>{photoBusy ? <LoaderCircle size={17} className="loading-icon"/> : <Camera size={17}/>}Take photo</button>}{native&&mode === "video"&&<button className="primary-button" type="submit" disabled={importing}>{importing?<LoaderCircle size={17} className="loading-icon"/>:<Video size={17}/>}Choose video</button>}</div></form> : mode === "text" ? <form key="text" onSubmit={e => importRecipe(e, true)}><label className="form-label" htmlFor="caption">Recipe text</label><textarea id="caption" className="text-input transcript-input" maxLength={24000} value={caption} onChange={e => setCaption(e.target.value)} placeholder="Ingredients, amounts, cooking steps..." required /><DictationButton disabled={importing || backingUp} fieldId="caption" label="Recipe text" value={caption} onChange={text => setCaption(text)} multiline={true} maxLength={24000} />
        <label className="form-label" htmlFor="caption-link" style={{marginTop:16}}>Original recipe link (optional)</label><input id="caption-link" className="text-input" type="url" value={link} onChange={e => setLink(e.target.value)} maxLength={2000} placeholder="https://..." />
        {error && <p className="error-message" role="alert">{error}</p>}
        <div className="modal-actions" style={{marginTop:20}}><button className="primary-button" disabled={importing} type="submit">{importing && <LoaderCircle size={17} className="loading-icon" />}Create recipe draft</button></div></form> : <form key="review" onSubmit={saveRecipe}>
        {batchCount > 1 && <div className="batch-progress" role="status"><span>Recipe {batchIndex} of {batchCount}</span><button className="text-button" type="button" disabled={importing} onClick={nextDraft}>Skip recipe</button></div>}
        {draft.coverChoices && draft.coverChoices.length > 0 && <div className="cover-picker" role="group" aria-labelledby="cover-picker-label">
          <span className="form-label" id="cover-picker-label">Recipe photo</span>
          <p className="cover-picker-help">Frames with less text come first. Pick a food shot without a text card or title screen.</p>
          <div className="cover-choice-grid">{draft.coverChoices.map((cover, index) => <button key={index} className={selectedCoverIndex === index ? "cover-choice active" : "cover-choice"} type="button" aria-pressed={selectedCoverIndex === index} aria-label={`Use video frame ${index + 1}`} disabled={importing} onClick={() => setDraft({ ...draft, image: cover, coverIndex: index })}><img src={cover} alt="" /><span>Frame {index + 1}</span>{selectedCoverIndex === index && <span className="cover-choice-check" aria-hidden="true"><Check size={14} /></span>}</button>)}</div>
        </div>}
        {reviewWarnings.length ? <div className="review-notice" role="status">{reviewWarnings.join(" ")}</div> : <div className="review-notice success-notice">Extracted from recipe text. Please check the creator&apos;s original before cooking.</div>}
        {duplicate && <div className="review-notice" role="status">{duplicate.reason === "content" ? <>Looks like the same dish as &ldquo;{duplicate.recipe.title}&rdquo;, saved from {duplicate.recipe.platform === "Text" ? "typed recipe text" : duplicate.recipe.platform}. </> : <>Already saved as &ldquo;{duplicate.recipe.title}&rdquo;. </>}{saveCopy ? "Saving adds a second copy." : "Saving updates that recipe and keeps your favourite, rating, notes and cook history."}<div className="modal-actions" style={{marginTop:10}}><button className="text-button" type="button" onClick={() => setSaveCopy(!saveCopy)}>{saveCopy ? "Update the saved recipe" : "Save as a copy"}</button></div></div>}
        {draft.audioPermission && <div className="review-notice" role="status">Android audio access is needed by Google&apos;s speech engine to transcribe this post&apos;s audio on this phone. This import path does not record from the microphone, and the audio and transcript stay on the device. Optional Voice &amp; speech dictation is separate: it records only after you choose Start recording, and inserts text only after review.<div className="modal-actions" style={{marginTop:12}}><button className="secondary-button" type="button" disabled={importing} onClick={() => void allowAudio()}>{importing && <LoaderCircle size={16} className="loading-icon" />}Allow audio access</button></div></div>}
        {native && draft.audioUrl && <div className="review-notice" role="group" aria-label="Audio time range"><span>This post can hold several recipes.{draft.audioDurationMs ? ` It is ${formatClock(draft.audioDurationMs)} long.` : ""} Enter where the recipe you want starts and ends; only that part of the audio is transcribed, up to ten minutes, so other recipes aren&apos;t mixed in. Leave both blank to read the whole post.</span><div className="field-row" style={{marginTop:10}}><div><label className="form-label" htmlFor="audio-start">Recipe start</label><input id="audio-start" className="text-input" inputMode="numeric" maxLength={9} placeholder="0:00" value={audioStart} onChange={e => setAudioStart(e.target.value)} /></div><div><label className="form-label" htmlFor="audio-end">Recipe end</label><input id="audio-end" className="text-input" inputMode="numeric" maxLength={9} placeholder={draft.audioDurationMs ? formatClock(draft.audioDurationMs) : "2:30"} value={audioEnd} onChange={e => setAudioEnd(e.target.value)} /></div></div><div className="modal-actions" style={{marginTop:12}}><button className="secondary-button" type="button" disabled={importing} onClick={transcribeRange}>{importing && <LoaderCircle size={16} className="loading-icon" />}Transcribe this range</button></div></div>}
        {native && (!draft.ingredients.length || !draft.steps.length) && <div className="modal-actions" style={{marginTop:12}}>{canReadPublicPost(draft.sourceUrl) && <button className="secondary-button" type="button" disabled={importing} onClick={()=>void openPost()}><ExternalLink size={16}/>Open TikTok post</button>}<button className="secondary-button" type="button" disabled={importing} onClick={()=>{setLink(draft.sourceUrl);setMode("image");setError("");}}><ImagePlus size={16}/>Choose recipe image</button><button className="secondary-button" type="button" disabled={importing} onClick={()=>{setLink(draft.sourceUrl);setMode("video");setError("");}}><Video size={16}/>Choose saved video</button></div>}
        {native && aiEnabled && draft.sourceText && needsAutomaticAnalysis(draft) && <div className="modal-actions" style={{marginTop:12}}><button className="secondary-button" type="button" disabled={importing} onClick={() => void analyzeRecipe()}><Cpu size={16} />Analyze recipe on phone</button></div>}
        <div style={{marginTop:18}}><label className="form-label" htmlFor="recipe-title">Recipe name</label><input id="recipe-title" className="text-input" value={draft.title} onChange={e => setDraft({...draft,title:e.target.value})} maxLength={180} required /><DictationButton disabled={importing || backingUp} fieldId="recipe-title" label="Recipe name" value={draft.title} onChange={text => setDraft(current => ({ ...current, title: text }))} multiline={false} maxLength={180} /></div>
        <div className="field-row" style={{marginTop:16}}><div><label className="form-label" htmlFor="recipe-servings">Servings</label><input id="recipe-servings" className="text-input" value={draft.servings} onChange={e => setDraft({...draft,servings:e.target.value})} placeholder="Not specified" maxLength={60} /></div><div><label className="form-label" htmlFor="recipe-time">Time</label><textarea id="recipe-time" className="text-input time-input" rows={2} value={draft.time} onChange={e => setDraft({...draft,time:e.target.value})} placeholder="Not specified" maxLength={80} /></div></div>
        <div style={{marginTop:18}}><label className="form-label" htmlFor="recipe-ingredients">Ingredients (one per line)</label><textarea id="recipe-ingredients" className="text-input" value={ingredients} onChange={e => setIngredients(e.target.value)} required /><DictationButton disabled={importing || backingUp} fieldId="recipe-ingredients" label="Ingredients" value={ingredients} onChange={text => setIngredients(text)} multiline={true} maxLength={24000} /></div>
        <div style={{marginTop:18}}><label className="form-label" htmlFor="recipe-steps">Instructions (one step per line)</label><textarea id="recipe-steps" className="text-input" value={steps} onChange={e => setSteps(e.target.value)} required /><DictationButton disabled={importing || backingUp} fieldId="recipe-steps" label="Instructions" value={steps} onChange={text => setSteps(text)} multiline={true} maxLength={24000} /></div>
        <div style={{marginTop:16}}><label className="form-label" htmlFor="recipe-creator">Creator</label><input id="recipe-creator" className="text-input" value={draft.creator} onChange={e => setDraft({...draft,creator:e.target.value})} placeholder="Creator name (optional)" maxLength={180} /></div>
        <div style={{marginTop:16}}><label className="form-label" htmlFor="recipe-category">Category</label><select id="recipe-category" className="text-input" value={draft.category ? cleanCategory(draft.category) : MISCELLANEOUS} onChange={e => setDraft({ ...draft, category: e.target.value === MISCELLANEOUS ? "" : e.target.value })}>{categoryOptions.map(name => <option key={name} value={name}>{name}</option>)}</select></div>
        {draft.sourceText && <details style={{marginTop:20}}><summary>Original recipe text</summary><div className="source-text">{draft.sourceText}</div></details>}
        {error && <p className="error-message" role="alert">{error}</p>}<div className="modal-actions" style={{marginTop:24}}><button className="secondary-button" type="button" onClick={closeReview} disabled={importing}>Cancel</button><button className="primary-button" type="submit" disabled={importing}>{importing ? <LoaderCircle size={17} className="loading-icon" /> : <Check size={17} />}Save recipe</button></div>
      </form>}
    </DialogContent></Dialog>
    <Dialog open={!!selected} onOpenChange={open => { if (!open) { setSelected(null); setCooking(false); } }}><DialogContent className="modal" returnFocusTo={cardOpener.current}><DialogHeader><DialogTitle>{selected?.title}</DialogTitle><DialogDescription>{selected?.platform === "Text" ? "From recipe text" : selected?.platform}{selected?.creator ? ` / ${selected.creator}` : ""}</DialogDescription></DialogHeader>{selected && (cooking ? <CookMode steps={selected.steps} ingredients={scaledIngredients.map(item => item.text)} sourceUrl={selected.sourceUrl} onExit={() => setCooking(false)} onFinish={() => void markCooked()} /> : <>
      {selected.image && <img className="detail-photo" src={selected.image} alt="" />}<RecipeMeta recipe={selected} />
      <label className="category-pick"><span>Category</span><select aria-label="Recipe category" value={categoryOf(selected)} onChange={e => void updateSelected({ category: e.target.value }, false)}>{categoryOptions.map(name => <option key={name} value={name}>{name}</option>)}</select><ChevronDown size={14} aria-hidden="true" /></label>
      {selected.extractionStatus === "partial" && <div className="review-notice" role="status"><strong>Partial extraction · needs review.</strong> {(selected.extractionWarnings || ["Some source details weren't read. Ingredients or steps may be missing."]).join(" ")}</div>}
      <div className="detail-marks"><button type="button" className={selected.favourite ? "mark-button active" : "mark-button"} aria-pressed={selected.favourite === true} onClick={() => void updateSelected({ favourite: !selected.favourite })}><Heart size={16} fill={selected.favourite ? "currentColor" : "none"} />{selected.favourite ? "Favourite" : "Add to favourites"}</button><div className="rating" role="group" aria-label="Rate this recipe">{[1,2,3,4,5].map(value => <button key={value} type="button" className={(selected.rating || 0) >= value ? "star active" : "star"} aria-label={`Rate ${value} of 5`} aria-pressed={(selected.rating || 0) === value} onClick={() => void updateSelected({ rating: (selected.rating || 0) === value ? 0 : value })}><Star size={17} fill={(selected.rating || 0) >= value ? "currentColor" : "none"} /></button>)}</div></div>
      <CookedLine recipe={selected} onUndo={() => void undoCooked()} />
      <div className="detail-actions"><button className="primary-button" type="button" disabled={!selected.steps.length} onClick={() => setCooking(true)}><Play size={16} />Start cooking</button><button className="secondary-button" type="button" onClick={() => void markCooked()}><Check size={16} />Mark as cooked</button></div>
      <section className="detail-section"><div className="section-head"><h3>Ingredients</h3><div className="scale-chips" role="group" aria-label="Scale ingredients">{[0.5,1,2,3].map(value => <button key={value} type="button" className={scale === value ? "scale-chip active" : "scale-chip"} aria-pressed={scale === value} onClick={() => setScale(value)}>{scaleLabel(value)}</button>)}</div></div>{checked.length > 0 && <p className="prep-count" role="status">{checked.length} of {scaledIngredients.length} prepped</p>}<ul className="ingredient-list">{scaledIngredients.map((item,i) => <li key={i}><button aria-label={`${checked.includes(i) ? "Uncheck" : "Check"} ${item.text}`} onClick={() => setChecked(current => current.includes(i) ? current.filter(n => n !== i) : [...current,i])}>{checked.includes(i) ? <SquareCheck size={19} /> : <Circle size={19} />}</button><span className={checked.includes(i) ? "checked" : ""}>{item.text}</span></li>)}</ul></section>
      <section className="detail-section"><h3>Instructions</h3><ol className="steps-list">{selected.steps.map((step,i) => <li key={i}>{step}</li>)}</ol></section>
      <section className="detail-section"><h3>Notes</h3><textarea id="recipe-notes" className="text-input notes-input" aria-label="Your notes" maxLength={4000} placeholder="What you changed, who liked it, what to do differently..." value={noteDraft} onChange={e => setNoteDraft(e.target.value)} /><DictationButton disabled={importing || backingUp} fieldId="recipe-notes" label="Notes" value={noteDraft} onChange={setNoteDraft} multiline maxLength={4000} /><div className="modal-actions" style={{ marginTop: 10 }}><button className="secondary-button" type="button" disabled={noteDraft === (selected.notes || "")} onClick={() => void saveNote()}>Save note</button></div></section>
      {selected.sourceText && <details><summary>Original recipe text</summary><div className="source-text">{selected.sourceText}</div></details>}
      <div className="detail-tools"><div>{selected.sourceUrl && <a className="secondary-button" href={selected.sourceUrl} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} aria-hidden="true" />Original post<span className="sr-only"> (opens in a new tab)</span></a>}</div><div className="icon-tools"><button className="secondary-button" onClick={() => addRecipeToList(selected, scale)}><ShoppingBasket size={16} />Shopping list</button><button className="secondary-button" onClick={() => void shareMessage(recipeShareText(selected), selected.title, "Recipe copied to the clipboard.")}><Share2 size={16} />Share</button>{native && <button className="secondary-button" disabled={importing || backingUp} onClick={() => void setCoverPhoto()}><Camera size={16} />{selected.image ? "Replace photo" : "Add photo"}</button>}<button className="secondary-button" onClick={() => { reviewBatch([selected]); setSelected(null); }}>Edit recipe</button><IconButton label="Download recipe" disabled={backingUp} onClick={() => void backup([selected])}><Download size={18} /></IconButton><IconButton label="Delete recipe" disabled={deleting || backingUp} onClick={() => setConfirmDelete(true)}><Trash2 size={18} /></IconButton></div></div>
    </>)}</DialogContent></Dialog>
    <Dialog open={shoppingOpen} onOpenChange={setShoppingOpen}><DialogContent className="modal"><DialogHeader><DialogTitle>Shopping list</DialogTitle><DialogDescription>{shopping.length ? `${openShopping} of ${shopping.length} still to buy.` : "Ingredients you add from a recipe show up here."}</DialogDescription></DialogHeader>
      {shopping.length ? <><ul className="ingredient-list">{shopping.map(item => <li key={item.id}><button aria-label={`${item.done ? "Uncheck" : "Check"} ${item.text}`} onClick={() => updateShopping(shopping.map(value => value.id === item.id ? { ...value, done: !value.done } : value))}>{item.done ? <SquareCheck size={19} /> : <Circle size={19} />}</button><span className={item.done ? "checked" : ""}>{item.text}</span>{item.recipe && <span className="shopping-source">{item.recipe}</span>}</li>)}</ul>
        <div className="modal-actions" style={{ justifyContent: "space-between", marginTop: 20 }}><button className="text-button" type="button" onClick={() => updateShopping(shopping.filter(item => !item.done))}>Clear ticked</button><div className="icon-tools"><button className="secondary-button" type="button" disabled={!openShopping} onClick={() => void shareMessage(shoppingText(shopping), "Shopping list", "Shopping list copied to the clipboard.")}><Share2 size={16} />Share list</button><button className="secondary-button" type="button" onClick={() => updateShopping([])}>Clear all</button></div></div></>
      : <div className="empty-copy"><p>Open a recipe and choose &quot;Shopping list&quot; to add its ingredients.</p></div>}
    </DialogContent></Dialog>
    <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}><AlertDialogContent returnFocusTo={cardOpener.current}><AlertDialogHeader><AlertDialogTitle>Delete this recipe?</AlertDialogTitle><AlertDialogDescription>This removes {selected?.title} from your cookbook.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel disabled={deleting}>Keep recipe</AlertDialogCancel><AlertDialogAction disabled={deleting} onClick={e => { e.preventDefault(); void deleteRecipe(); }}>{deleting ? "Deleting..." : "Delete recipe"}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
    <Dialog open={newCategoryOpen} onOpenChange={setNewCategoryOpen}><DialogContent className="modal"><DialogHeader><DialogTitle>New category</DialogTitle><DialogDescription>Name the category. To move a recipe into it, open the recipe and choose the category there.</DialogDescription></DialogHeader><form onSubmit={createCategory}><label className="form-label" htmlFor="new-category">Category name</label><input id="new-category" className="text-input" value={newCategory} onChange={e => setNewCategory(e.target.value)} maxLength={60} placeholder="Desserts" required /><div className="modal-actions" style={{marginTop:20}}><button className="secondary-button" type="button" onClick={() => setNewCategoryOpen(false)}>Cancel</button><button className="primary-button" type="submit"><Plus size={16} />Add category</button></div></form></DialogContent></Dialog>
    <HelpDialog open={helpOpen} onOpenChange={setHelpOpen} nativeApp={native} />
    {native && <OnDeviceAiSettings open={aiOpen} onOpenChange={setAiOpen} onEnabledChange={setAiEnabled} />}
    {native && <FccDialog open={fccOpen} onOpenChange={setFccOpen} onSynced={() => { setCategoryNames(loadCategories()); void loadRecipes(); }} />}
  </TooltipProvider>;
}

function CookedLine({ recipe, onUndo }: { recipe: Recipe; onUndo: () => void }) {
  if (!recipe.cookCount) return null;
  const last = recipe.lastCooked ? new Date(recipe.lastCooked).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : "";
  return <p className="cook-history">Cooked {recipe.cookCount} time{recipe.cookCount === 1 ? "" : "s"}{last ? ` · last ${last}` : ""}<button className="text-button cook-undo" type="button" onClick={onUndo}>Undo</button></p>;
}
function RecipeMeta({ recipe }: { recipe: Pick<Recipe, "time" | "servings"> }) { return <div className="recipe-meta">{recipe.time && <span><Clock3 size={14} />{recipe.time}</span>}{recipe.servings && <span><Users size={14} />{recipe.servings} servings</span>}</div>; }
function IconButton({label,children,onClick,disabled}: {label:string;children:React.ReactNode;onClick?:()=>void;disabled?:boolean}) { return <Tooltip><TooltipTrigger asChild><button className="icon-button" onClick={onClick} disabled={disabled} aria-label={label}>{children}</button></TooltipTrigger><TooltipContent>{label}</TooltipContent></Tooltip>; }
