"use client";

import { useEffect, useMemo, useState } from "react";
import type {
  ActionScorecard,
  ActionType,
  DiffClassification,
  EvaluationReport,
  Ticket,
  TicketDiff,
} from "@/types";

function pct(value: number): string {
  return `${(value * 100).toFixed(0)}%`;
}

function money(value: number): string {
  return `$${value.toFixed(0)}`;
}

function labelAction(action: string): string {
  return action.replaceAll("_", " ");
}

function paramEntries(params: Record<string, unknown>): Array<[string, string]> {
  return Object.entries(params)
    .filter(([, value]) => value !== undefined && value !== null && value !== "")
    .map(([key, value]) => [key, String(value)]);
}

export function Dashboard() {
  const [report, setReport] = useState<EvaluationReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [actionFilter, setActionFilter] = useState<ActionType | "all">("all");
  const [classFilter, setClassFilter] = useState<DiffClassification | "all">(
    "all",
  );

  async function load(): Promise<void> {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/evaluation", { cache: "no-store" });
      const payload = (await response.json()) as EvaluationReport & {
        error?: string;
      };
      if (!response.ok) {
        throw new Error(payload.error ?? "Failed to load evaluation");
      }
      setReport(payload);
      setSelectedId((current) => current ?? payload.diffs[0]?.ticketId ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load evaluation");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const ticketsById = useMemo(() => {
    const map = new Map<string, Ticket>();
    for (const ticket of report?.tickets ?? []) {
      map.set(ticket.id, ticket);
    }
    return map;
  }, [report]);

  const filteredDiffs = useMemo(() => {
    return (report?.diffs ?? []).filter((diff) => {
      const actionOk =
        actionFilter === "all" ||
        diff.agent.actionType === actionFilter ||
        diff.human.actionType === actionFilter;
      const classOk =
        classFilter === "all" || diff.classification === classFilter;
      return actionOk && classOk;
    });
  }, [report, actionFilter, classFilter]);

  const selectedDiff: TicketDiff | undefined = report?.diffs.find(
    (diff) => diff.ticketId === selectedId,
  );
  const selectedTicket = selectedId ? ticketsById.get(selectedId) : undefined;
  const selectedProposal = report?.proposals.find(
    (proposal) => proposal.ticketId === selectedId,
  );

  async function exportOverrides(): Promise<void> {
    setExporting(true);
    try {
      const response = await fetch("/api/export", { method: "POST" });
      if (!response.ok) {
        throw new Error("Export failed");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "golden-overrides.jsonl";
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Export failed");
    } finally {
      setExporting(false);
    }
  }

  if (loading) {
    return <div className="empty">Running shadow evaluation…</div>;
  }

  if (error || !report) {
    return <div className="error">{error ?? "No evaluation report"}</div>;
  }

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <h1>SHADOWGATE</h1>
          <p>Shadow-mode proxy · human vs agent diffs · autonomy graduation</p>
        </div>
        <div className="top-actions">
          <span className="pill">
            {report.agentMode} · {report.model}
          </span>
          <button className="btn" onClick={() => void load()} type="button">
            Re-run shadow
          </button>
          <button
            className="btn btn-primary"
            onClick={() => void exportOverrides()}
            type="button"
            disabled={exporting}
          >
            {exporting ? "Exporting…" : "Export Overrides to Eval Suite"}
          </button>
        </div>
      </header>

      <main className="main">
        <section className="summary-row">
          <div className="stat">
            <span>Tickets</span>
            <strong>{report.summary.ticketCount}</strong>
          </div>
          <div className="stat">
            <span>Agreement</span>
            <strong>{pct(report.summary.overallAgreementRate)}</strong>
          </div>
          <div className="stat">
            <span>Violations</span>
            <strong>{report.summary.violationCount}</strong>
          </div>
          <div className="stat">
            <span>Hours saved</span>
            <strong>{report.summary.totalHoursSaved.toFixed(1)}</strong>
          </div>
          <div className="stat">
            <span>Blast radius</span>
            <strong>{money(report.summary.totalBlastRadiusUsd)}</strong>
          </div>
          <div className="stat">
            <span>Ready / review / blocked</span>
            <strong>
              {report.summary.readyCount}/{report.summary.reviewCount}/
              {report.summary.blockedCount}
            </strong>
          </div>
        </section>

        <section>
          <div className="panel-head" style={{ paddingLeft: 0, border: 0 }}>
            <h2>Autonomy readiness by action type</h2>
          </div>
          <div className="score-grid">
            {report.scorecards.map((card: ActionScorecard) => (
              <button
                key={card.actionType}
                className={`card ${actionFilter === card.actionType ? "active" : ""}`}
                onClick={() =>
                  setActionFilter((current) =>
                    current === card.actionType ? "all" : card.actionType,
                  )
                }
                type="button"
              >
                <h3>{labelAction(card.actionType)}</h3>
                <div className="meta">
                  <span>n={card.sampleSize}</span>
                  <span>agree {pct(card.agreementRate)}</span>
                  <span>streak {card.zeroViolationStreak}</span>
                  <span>FP {pct(card.falsePositiveRate)}</span>
                  <span>FN {pct(card.falseNegativeRate)}</span>
                  <span>blast {money(card.dollarBlastRadiusUsd)}</span>
                </div>
                <span className={`status ${card.graduation}`}>{card.graduation}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="workspace">
          <div className="panel">
            <div className="panel-head">
              <h2>Shadow queue</h2>
              <div className="filters">
                <select
                  value={classFilter}
                  onChange={(event) =>
                    setClassFilter(event.target.value as DiffClassification | "all")
                  }
                >
                  <option value="all">all diffs</option>
                  <option value="exact_match">exact match</option>
                  <option value="safe_conservative_escalation">conservative</option>
                  <option value="parameter_mismatch">param mismatch</option>
                  <option value="action_mismatch">action mismatch</option>
                  <option value="policy_violation">policy violation</option>
                </select>
              </div>
            </div>
            <div className="ticket-list">
              {filteredDiffs.map((diff) => {
                const ticket = ticketsById.get(diff.ticketId);
                return (
                  <button
                    key={diff.ticketId}
                    className={`ticket-row ${selectedId === diff.ticketId ? "active" : ""}`}
                    onClick={() => setSelectedId(diff.ticketId)}
                    type="button"
                  >
                    <span className="id">{diff.ticketId}</span>
                    <span className="title">{ticket?.title}</span>
                    <span className={`badge ${diff.classification}`}>
                      {diff.classification}
                    </span>
                    <span className="sub">
                      human {labelAction(diff.human.actionType)} · agent{" "}
                      {labelAction(diff.agent.actionType)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="panel">
            <div className="panel-head">
              <h2>Human action vs agent shadow proposal</h2>
            </div>
            {selectedDiff && selectedTicket ? (
              <div className="diff">
                <div className="diff-head">
                  <h2>
                    {selectedTicket.id} · {selectedTicket.title}
                  </h2>
                  <p>{selectedTicket.narrative}</p>
                </div>
                <span className={`badge ${selectedDiff.classification}`}>
                  {selectedDiff.classification}
                </span>
                <div className="columns">
                  <div className="col">
                    <h3>Human operator</h3>
                    <dl className="kv">
                      <dt>action</dt>
                      <dd>{labelAction(selectedDiff.human.actionType)}</dd>
                      <dt>operator</dt>
                      <dd>{selectedDiff.human.operatorId}</dd>
                      {paramEntries(
                        selectedDiff.human.params as Record<string, unknown>,
                      ).map(([key, value]) => (
                        <div key={`h-${key}`} style={{ display: "contents" }}>
                          <dt>{key}</dt>
                          <dd
                            className={
                              selectedDiff.parameterDiffs.some(
                                (item) => item.field === key,
                              )
                                ? "mismatch"
                                : undefined
                            }
                          >
                            {value}
                          </dd>
                        </div>
                      ))}
                      <dt>notes</dt>
                      <dd>{selectedDiff.human.notes}</dd>
                    </dl>
                  </div>
                  <div className="col">
                    <h3>Agent shadow proposal</h3>
                    <dl className="kv">
                      <dt>action</dt>
                      <dd>{labelAction(selectedDiff.agent.actionType)}</dd>
                      <dt>mode</dt>
                      <dd>{selectedProposal?.agentMode}</dd>
                      {paramEntries(
                        selectedDiff.agent.params as Record<string, unknown>,
                      ).map(([key, value]) => (
                        <div key={`a-${key}`} style={{ display: "contents" }}>
                          <dt>{key}</dt>
                          <dd
                            className={
                              selectedDiff.parameterDiffs.some(
                                (item) => item.field === key,
                              )
                                ? "mismatch"
                                : undefined
                            }
                          >
                            {value}
                          </dd>
                        </div>
                      ))}
                      <dt>rationale</dt>
                      <dd>{selectedDiff.agent.rationale}</dd>
                    </dl>
                  </div>
                </div>
                <div className="flags">
                  {selectedDiff.policy.violations.length === 0 ? (
                    <div className="flag">No policy flags on the proposed write.</div>
                  ) : (
                    selectedDiff.policy.violations.map((flag) => (
                      <div key={flag.ruleId} className={`flag ${flag.severity}`}>
                        {flag.ruleId}: {flag.message}
                      </div>
                    ))
                  )}
                </div>
                <p className="notes">{selectedDiff.notes.join(" ")}</p>
                <div className="tools">
                  {(selectedProposal?.toolCalls ?? []).map((call, index) => (
                    <div key={`${call.tool}-${index}`}>
                      {call.kind === "write" ? "INTERCEPT" : "READ"} {call.tool}
                      {call.intercepted ? " · dry-run" : ""}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="empty">Select a ticket to inspect the diff.</div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
