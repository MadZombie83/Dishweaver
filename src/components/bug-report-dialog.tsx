"use client";

import { useEffect, useState } from "react";
import { Copy, Download, ExternalLink } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  appErrorLog,
  buildIssueUrl,
  collectEnvironment,
  formatBugReport,
  reportFileName,
  type BugReportEnvironment,
  type CapturedError,
} from "@/lib/bug-report";

interface ReportSnapshot {
  environment: BugReportEnvironment;
  errors: CapturedError[];
  now: Date;
}

function takeSnapshot(nativeApp: boolean): ReportSnapshot {
  return {
    environment: collectEnvironment(window, { nativeApp }),
    errors: appErrorLog.list(),
    now: new Date(),
  };
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Clipboard permission can be denied in a WebView; fall through to the old path.
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "0";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

function downloadText(text: string, filename: string): void {
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * "Report a bug" dialog. Collects allowlisted diagnostics on this device and
 * lets the user add details, copy, download or open a prefilled GitHub issue.
 * Nothing is sent until the user chooses an action.
 */
export function BugReportDialog({ open, onOpenChange, nativeApp }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  nativeApp: boolean;
}) {
  const [notes, setNotes] = useState("");
  const [status, setStatus] = useState("");
  const [snapshot, setSnapshot] = useState<ReportSnapshot | null>(null);

  useEffect(() => {
    if (!open) return;
    setStatus("");
    setSnapshot(takeSnapshot(nativeApp));
  }, [open, nativeApp]);

  const data = snapshot ?? (open ? takeSnapshot(nativeApp) : null);
  const autoReport = data
    ? formatBugReport({ version: __APP_VERSION__, environment: data.environment, errors: data.errors, now: data.now })
    : "";
  const fullReport = data
    ? formatBugReport({ version: __APP_VERSION__, environment: data.environment, errors: data.errors, notes, now: data.now })
    : "";

  async function handleCopy() {
    if (!fullReport) return;
    setStatus((await copyText(fullReport)) ? "Report copied to the clipboard." : "Copy failed. Select the report text and copy it by hand.");
  }

  function handleDownload() {
    if (!data || !fullReport) return;
    downloadText(fullReport, reportFileName(__APP_VERSION__, data.now));
    setStatus("Report downloaded.");
  }

  function handleIssue() {
    if (!data) return;
    const url = buildIssueUrl({ version: __APP_VERSION__, environment: data.environment, errors: data.errors, notes, now: data.now });
    window.open(url, "_blank", "noopener,noreferrer");
    setStatus("Opened a new GitHub issue in a new tab. Check the text before you submit it.");
  }

  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="modal bug-report-dialog">
      <DialogHeader>
        <DialogTitle>Report a bug</DialogTitle>
        <DialogDescription>Dishweaver collected the details below on this device. Nothing is sent until you choose Copy, Download or Open GitHub issue.</DialogDescription>
      </DialogHeader>

      <section className="bug-report-section">
        <label className="form-label" htmlFor="bug-report-preview">Collected details (read only)</label>
        <textarea id="bug-report-preview" className="text-input bug-report-preview" readOnly value={autoReport} rows={10} />
      </section>

      <section className="bug-report-section">
        <label className="form-label" htmlFor="bug-report-notes">What happened? (optional)</label>
        <textarea
          id="bug-report-notes"
          className="text-input bug-report-notes"
          value={notes}
          onChange={event => setNotes(event.target.value)}
          maxLength={2000}
          placeholder="Steps to reproduce, what you expected, what happened instead..."
        />
      </section>

      <p className="bug-report-privacy">Do not include passwords, tokens, pairing codes, personal data, recipes or private links. For security problems, read SECURITY.md or email chezburbermerch@gmail.com.</p>
      {status && <p className="bug-report-status" role="status">{status}</p>}

      <div className="modal-actions bug-report-actions">
        <button type="button" className="secondary-button" onClick={() => void handleCopy()}><Copy size={16} />Copy report</button>
        <button type="button" className="secondary-button" onClick={handleDownload}><Download size={16} />Download report</button>
        <button type="button" className="primary-button" onClick={handleIssue}><ExternalLink size={16} />Open GitHub issue</button>
        <button type="button" className="secondary-button" onClick={() => onOpenChange(false)}>Close</button>
      </div>
    </DialogContent>
  </Dialog>;
}
