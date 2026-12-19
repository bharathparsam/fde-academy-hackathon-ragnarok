export type RequestTrace = {
  id: string;
  status: number;
  elapsedMs: number;
  outcome: "Declined" | "No result" | "Response received";
  sourceCount: number;
};

export function RequestDetails({ trace }: { trace: RequestTrace }) {
  return (
    <details className="request-details">
      <summary>View request trace</summary>
      <dl>
        <dt>UI request ID</dt><dd><code>{trace.id}</code></dd>
        <dt>Request</dt><dd><code>POST /api/ask</code></dd>
        <dt>HTTP status</dt><dd>{trace.status}</dd>
        <dt>Round-trip time</dt><dd>{trace.elapsedMs.toLocaleString("en-IN")} ms</dd>
        <dt>Outcome</dt><dd>{trace.outcome}</dd>
        <dt>Sources returned</dt><dd>{trace.sourceCount}</dd>
      </dl>
    </details>
  );
}
