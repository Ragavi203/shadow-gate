"use client";

import { useEffect, useMemo, useState } from "react";
import type {
  ActionScorecard,
  ActionType,
  DashboardReport,
  DashboardTicket,
  DiffClassification,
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
  const [report, setReport] = useState<DashboardReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [actionFilter, setActionFilter] = useState<ActionType | "all">("all");
  const [classFilter, setClassFilter] = useState<DiffClassification | "all">(
    "all",
  );
  const [apiToken, setApiToken] = useState("");
  const [needsToken, setNeedsToken] = useState(false);
  const [tokenDraft, setTokenDraft] = useState("");

  function authHeaders(token = apiToken): HeadersInit {
    return token ? { "x-shadowgate-token": token } : {};
  }

  async function load(token = apiToken): Promise<void> {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/evaluation", {
        cache: "no-store",
        headers: authHeaders(token),
      });
      const payload = (await response.json()) as DashboardReport & {
        error?: string;
      };
      if (response.status === 401) {
        setNeedsToken(true);
        setReport(null);
        throw new Error(payload.error ?? "API token required");
      }
      if (!response.ok) {
        throw new Error(payload.error ?? "Failed to load evaluation");
      }
      setNeedsToken(false);
      setReport(payload);
      setSelectedId((current) => current ?? payload.diffs[0]?.ticketId ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load evaluation");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const stored = sessionStorage.getItem("shadowgate-api-token") ?? "";
    if (stored) {
      setApiToken(stored);
    }
    void load(stored);
    // Initial load uses any token already stored for this browser session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ticketsById = useMemo(() => {
    const map = new Map<string, DashboardTicket>();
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
  const selectedRun = report?.ticketRuns.find(
    (run) => run.ticketId === selectedId,
  );

  async function exportOverrides(): Promise<void> {
    if (!report) {
      return;
    }
    setExporting(true);
    try {
      const response = await fetch("/api/export", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders(),
        },
        body: JSON.stringify({ runId: report.runId }),
      });
      if (response.status === 401) {
        setNeedsToken(true);
        throw new Error("API token required");
      }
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

  if (needsToken) {
    return (
      <form
        className="token-form"
        onSubmit={(event) => {
          event.preventDefault();
          const next = tokenDraft.trim();
          sessionStorage.setItem("shadowgate-api-token", next);
          setApiToken(next);
          void load(next);
        }}
      >
        <h1>SHADOWGATE</h1>
        <p>This deployment requires SHADOWGATE_API_TOKEN for the current session.</p>
        <input
          type="password"
          value={tokenDraft}
          onChange={(event) => setTokenDraft(event.target.value)}
          placeholder="API token"
          autoComplete="off"
        />
        <button className="btn btn-primary" type="submit">
          Continue
        </button>
        {error ? <p className="error">{error}</p> : null}
      </form>
    );
  }

  if (error || !report) {
    return <div className="error">{error ?? "No evaluation report"}</div>;
  }

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <h1>SHADOWGATE</h1>
          <p>Shadow-mode evaluation harness · human vs agent diffs · autonomy graduation</p>
        </div>
        <div className="top-actions">
          <span className="pill">{report.modeSummary.label}</span>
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
                  <option value="agent_error">agent error</option>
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
                      {diff.classification === "agent_error"
                        ? "error"
                        : labelAction(diff.agent.actionType)}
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
                {selectedRun?.status === "agent_error" ? (
                  <div className="flag block">
                    agent_error: {selectedRun.error}
                  </div>
                ) : null}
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
                      <dd>
                        {selectedDiff.classification === "agent_error"
                          ? "none"
                          : labelAction(selectedDiff.agent.actionType)}
                      </dd>
                      <dt>mode</dt>
                      <dd>{selectedRun?.agentMode ?? selectedProposal?.agentMode ?? "error"}</dd>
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
                      {call.kind === "write" ? "INTERCEPT" : "PREFILL"} {call.tool}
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
