export async function POST(request: Request) {
  const body = await request.json().catch(() => undefined);
  if (body === undefined) {
    return Response.json({ error: "The request must contain JSON." }, { status: 400 });
  }

  const base = process.env.LANESURE_API_BASE_URL || "http://127.0.0.1:8000";
  const timeout = AbortSignal.timeout(65_000);

  try {
    const upstream = await fetch(new URL("/ask", base), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.any([request.signal, timeout]),
    });

    return new Response(upstream.body, {
      status: upstream.status,
      headers: { "Content-Type": upstream.headers.get("Content-Type") ?? "application/json" },
    });
  } catch {
    return Response.json(
      { error: timeout.aborted ? "The claims API timed out." : "Could not reach the claims API. Check that FastAPI is running." },
      { status: timeout.aborted ? 504 : 502 },
    );
  }
}
