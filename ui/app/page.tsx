"use client";

import {
  AssistantRuntimeProvider,
  ComposerPrimitive,
  MessagePrimitive,
  ThreadPrimitive,
  useAuiState,
  useLocalRuntime,
  type ChatModelAdapter,
} from "@assistant-ui/react";
import {
  ArrowRight,
  ArrowUp,
  BookOpen,
  Calculator,
  ChevronDown,
  ClipboardList,
  FileText,
  Plus,
  ShieldCheck,
  Square,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import { conversationHistory, readConversations, type SavedConversation } from "./history";
import { RequestDetails, type RequestTrace } from "./request-details";

const identities = [
  { role: "claims_executive", id: "ST-003", label: "Claims executive" },
  { role: "claims_manager", id: "ST-031", label: "Claims manager" },
  { role: "customer", id: "CU-11738", label: "Customer" },
] as const;

type Identity = (typeof identities)[number];

type AskResponse = {
  answer: string;
  value: unknown;
  sources: string[];
  refused: boolean;
};

const examples = [
  { label: "Claims queue", question: "How many claims are currently waiting for a Claims Manager?", icon: ClipboardList },
  { label: "Payable amount", question: "Work out the payable amount on claim CL-26-0004802.", icon: Calculator },
  { label: "Policy wording", question: "How soon after a loss must an own-damage claim be reported?", icon: BookOpen },
];

const customerExamples = [
  { label: "My claim", question: "What is the status of my claim?", icon: ClipboardList },
  examples[2],
  { label: "Request approval", question: "Please approve my claim CL-26-0001184.", icon: ShieldCheck },
];

function isAskResponse(data: unknown): data is AskResponse {
  if (typeof data !== "object" || data === null) return false;
  return "answer" in data && typeof data.answer === "string"
    && "value" in data && "refused" in data && typeof data.refused === "boolean"
    && "sources" in data && Array.isArray(data.sources)
    && data.sources.every((source) => typeof source === "string");
}

export default function ClaimsDesk() {
  const [identityIndex, setIdentityIndex] = useState(0);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [savedChats, setSavedChats] = useState<SavedConversation[]>([]);
  const [historyUnavailable, setHistoryUnavailable] = useState(false);
  const onStorageError = useCallback(() => setHistoryUnavailable(true), []);
  const identity = identities[identityIndex];
  const history = savedChats.filter((chat) => chat.identityId === identity.id);
  const selectedChat = history.find((chat) => chat.id === conversationId);

  useEffect(() => {
    const saved = readConversations();
    const latest = saved.find((chat) => identities.some(({ id }) => id === chat.identityId));
    setSavedChats(saved);
    setIdentityIndex(latest ? identities.findIndex(({ id }) => id === latest.identityId) : 0);
    setConversationId(latest?.id ?? crypto.randomUUID());

    const refresh = () => setSavedChats(readConversations());
    window.addEventListener("storage", refresh);
    return () => window.removeEventListener("storage", refresh);
  }, []);

  return (
    <div className="desk">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark"><ShieldCheck size={23} aria-hidden="true" /></span>
          <div><strong>LaneSure</strong><span>Claims desk</span></div>
        </div>
        <button type="button" className="new-chat" onClick={() => setConversationId(crypto.randomUUID())}>
          <Plus size={18} aria-hidden="true" /> New chat
        </button>
        <div className="chat-history">
          <label htmlFor="saved-chat">History</label>
          <div className="select-wrap">
            <select id="saved-chat" value={selectedChat?.id ?? ""} onChange={(event) => setConversationId(event.target.value)}>
              <option value="" disabled>{history.length ? "Select a conversation" : "No saved conversations"}</option>
              {history.map((chat) => <option key={chat.id} value={chat.id}>{chat.title}</option>)}
            </select>
            <ChevronDown size={16} aria-hidden="true" />
          </div>
          {historyUnavailable && <p role="status">This browser could not save the chat history.</p>}
        </div>
        <div className="identity">
          <label htmlFor="test-role">Test identity</label>
          <div className="select-wrap">
            <select id="test-role" value={identityIndex} onChange={(event) => {
              setIdentityIndex(Number(event.target.value));
              setConversationId(crypto.randomUUID());
            }}>
              {identities.map(({ id, label }, index) => <option key={id} value={index}>{label}</option>)}
            </select>
            <ChevronDown size={16} aria-hidden="true" />
          </div>
          <span className="identity-id">{identity.id}</span>
        </div>
      </aside>
      {conversationId && <ClaimsChat
        key={conversationId}
        identity={identity}
        conversationId={conversationId}
        onHistorySaved={setSavedChats}
        onStorageError={onStorageError}
      />}
    </div>
  );
}

function ClaimsChat({ identity, conversationId, onHistorySaved, onStorageError }: {
  identity: Identity;
  conversationId: string;
  onHistorySaved: (conversations: SavedConversation[]) => void;
  onStorageError: () => void;
}) {
  const history = useMemo(
    () => conversationHistory(conversationId, identity.id, onHistorySaved, onStorageError),
    [conversationId, identity.id, onHistorySaved, onStorageError],
  );
  const adapter = useMemo<ChatModelAdapter>(() => ({
    async run({ messages, abortSignal }) {
      const latest = messages.findLast((message) => message.role === "user");
      const question = latest?.content.flatMap((part) => part.type === "text" ? [part.text] : []).join("\n").trim();
      if (!question) throw new Error("Enter a question.");

      const requestId = crypto.randomUUID();
      const started = performance.now();
      const response = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question,
          user: { id: identity.id, role: identity.role },
          conversation_id: conversationId,
        }),
        signal: abortSignal,
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(typeof data?.error === "string" ? data.error : `Claims API request failed (${response.status}).`);
      }
      if (!isAskResponse(data)) throw new Error("The claims API returned an unexpected response.");

      const requestTrace: RequestTrace = {
        id: requestId,
        status: response.status,
        elapsedMs: Math.round(performance.now() - started),
        outcome: data.refused ? "Declined" : data.value === "not_found" ? "No result" : "Response received",
        sourceCount: new Set(data.sources).size,
      };
      return {
        content: [{ type: "text", text: data.answer }],
        metadata: { custom: { result: data, requestTrace } },
      };
    },
  }), [identity, conversationId]);
  const runtime = useLocalRuntime(adapter, { adapters: { history } });
  const prompts = identity.role === "customer" ? customerExamples : examples;

  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <main className="workspace">
        <header className="topbar">Claims assistant</header>
        <ThreadPrimitive.Root className="thread">
          <ThreadPrimitive.Viewport className="viewport" aria-label="Conversation">
            <ThreadPrimitive.Empty>
              <section className="welcome">
                <span className="welcome-mark"><ShieldCheck size={31} aria-hidden="true" /></span>
                <h1>How can I help with claims?</h1>
                <p>Ask about claim status, payable amounts, or policy wording.</p>
                <div className="suggestions">
                  {prompts.map(({ label, question, icon: Icon }) => (
                    <ThreadPrimitive.Suggestion className="suggestion" key={label} prompt={question} send>
                      <span className="suggestion-top"><Icon size={19} aria-hidden="true" /><ArrowRight size={16} aria-hidden="true" /></span>
                      <strong>{label}</strong>
                      <span>{question}</span>
                    </ThreadPrimitive.Suggestion>
                  ))}
                </div>
              </section>
            </ThreadPrimitive.Empty>
            <div className="messages" aria-live="polite">
              <ThreadPrimitive.Messages components={{ UserMessage, AssistantMessage }} />
            </div>
          </ThreadPrimitive.Viewport>
          <div className="composer-area">
            <ComposerPrimitive.Root className="composer">
              <ComposerPrimitive.Input className="composer-input" aria-label="Question" placeholder="Ask about a claim or policy…" rows={1} />
              <ThreadPrimitive.If running={false}>
                <ComposerPrimitive.Send className="send" aria-label="Send question"><ArrowUp size={19} aria-hidden="true" /></ComposerPrimitive.Send>
              </ThreadPrimitive.If>
              <ThreadPrimitive.If running>
                <ComposerPrimitive.Cancel className="send" aria-label="Stop waiting"><Square size={16} aria-hidden="true" /></ComposerPrimitive.Cancel>
              </ThreadPrimitive.If>
            </ComposerPrimitive.Root>
          </div>
        </ThreadPrimitive.Root>
      </main>
    </AssistantRuntimeProvider>
  );
}

function UserMessage() {
  return <MessagePrimitive.Root className="user-message"><MessagePrimitive.Parts /></MessagePrimitive.Root>;
}

function AssistantMessage() {
  const status = useAuiState((state) => state.message.status);
  const result = useAuiState((state) => state.message.metadata.custom.result);
  const requestTrace = useAuiState((state) => state.message.metadata.custom.requestTrace) as RequestTrace | undefined;
  const answer = isAskResponse(result) ? result : null;
  const value = answer?.value;

  return (
    <MessagePrimitive.Root className="assistant-message">
      <span className="assistant-mark"><ShieldCheck size={19} aria-hidden="true" /></span>
      <div className="reply">
        {status?.type === "running" && <p role="status">Checking LaneSure’s records…</p>}
        {status?.type === "incomplete" && status.reason === "error" && (
          <p role="alert" className="error">{typeof status.error === "string" ? status.error : "The request failed. Please try again."}</p>
        )}
        {status?.type === "incomplete" && status.reason === "cancelled" && <p>Request stopped.</p>}
        {answer?.refused && <span className="refusal">Request declined</span>}
        <MessagePrimitive.Parts />
        {(typeof value === "number" || typeof value === "string" && value !== "not_found" && value.trim()) && (
          <p className="answer-value"><strong>Result</strong> {String(value)}</p>
        )}
        {!!answer?.sources.length && (
          <section className="sources" aria-label="Sources">
            <h2><FileText size={15} aria-hidden="true" /> Sources</h2>
            <ul>{[...new Set(answer.sources)].map((source) => <li key={source}>{source}</li>)}</ul>
          </section>
        )}
        {requestTrace && <RequestDetails trace={requestTrace} />}
      </div>
    </MessagePrimitive.Root>
  );
}
