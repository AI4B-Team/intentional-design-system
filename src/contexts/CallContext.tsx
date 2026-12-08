import * as React from "react";
import { createContext, useContext, useState, useCallback, useRef, useEffect } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useOrganizationContext } from "@/hooks/useOrganizationId";

// ============================================================================
// TYPES
// ============================================================================
export interface CallContact {
  id: string;
  name: string;
  phone: string;
  address?: string;
  tag?: string;
  avatar?: string;
  // Campaign & Pipeline integration
  campaignId?: string;
  campaignName?: string;
  propertyId?: string;
  listPrice?: number;
  arv?: number;
  repairEstimate?: number;
  pipelineStage?: string;
  leadScore?: number;
}

export type CallMode = "quick" | "dialer" | "inline";
export type DisplayMode = "mini" | "inline" | "fullscreen";
export type CallStatus = "idle" | "ringing" | "connected" | "on-hold" | "ended";
export type ExecutionMode = "manual" | "power-hour" | "campaign" | "team";

export interface TranscriptEntry {
  id: string;
  speaker: "user" | "contact" | "ai";
  text: string;
  timestamp: number;
}

export interface AISuggestion {
  id: string;
  type: "question" | "response" | "coach";
  text: string;
  confidence: number;
}

export interface CallScript {
  id: string;
  name: string;
  type: string;
  phases: string[];
}

export interface PostCallAction {
  id: string;
  type: "follow_up_task" | "sms_draft" | "email_summary" | "reminder" | "pipeline_update" | "offer_logged";
  label: string;
  detail: string;
  completed: boolean;
}

export interface DailyGoals {
  callsTarget: number;
  callsMade: number;
  connectionsTarget: number;
  connectionsMade: number;
  appointmentsTarget: number;
  appointmentsSet: number;
  offersTarget: number;
  offersSent: number;
}

export interface CallState {
  // Current call
  isCallActive: boolean;
  callMode: CallMode | null;
  currentContact: CallContact | null;
  callDuration: number;
  callStatus: CallStatus;
  /** Database id of the real call record (calls table), when a call was placed */
  currentCallId: string | null;
  isMuted: boolean;
  isOnHold: boolean;
  isRecording: boolean;

  // Display mode
  displayMode: DisplayMode;

  // Execution mode (manual, power-hour, campaign, team)
  executionMode: ExecutionMode;

  // Power dialer session
  isDialerSessionActive: boolean;
  dialerQueue: CallContact[];
  dialerQueueIndex: number;
  autoAdvanceCountdown: number | null;
  selectedScript: CallScript | null;

  // AI Co-Pilot
  transcript: TranscriptEntry[];
  sentiment: "positive" | "neutral" | "negative";
  sentimentScore: number;
  currentCallPhase: string;
  aiSuggestions: AISuggestion[];

  // Post-call automation
  postCallActions: PostCallAction[];
  dailyGoals: DailyGoals;

  // Actions
  startCall: (contact: CallContact, mode: CallMode) => void;
  endCall: () => void;
  toggleMute: () => void;
  toggleHold: () => void;
  toggleRecording: () => void;
  setDisplayMode: (mode: DisplayMode) => void;
  setDialerQueue: (queue: CallContact[]) => void;
  startDialerSession: () => void;
  advanceDialerQueue: () => void;
  pauseDialerSession: () => void;
  cancelAutoAdvance: () => void;
  setSelectedScript: (script: CallScript | null) => void;
  addTranscriptEntry: (entry: Omit<TranscriptEntry, "id" | "timestamp">) => void;
  dismissCall: () => void;
  incrementGoal: (key: "callsMade" | "connectionsMade" | "appointmentsSet" | "offersSent") => void;
  setExecutionMode: (mode: ExecutionMode) => void;
}

// ============================================================================
// CONTEXT
// ============================================================================
const CallContext = createContext<CallState | null>(null);

export function useCallState(): CallState {
  const ctx = useContext(CallContext);
  if (!ctx) throw new Error("useCallState must be used inside CallProvider");
  return ctx;
}

const CALL_PHASES = ["Pattern Interrupt", "Permission", "Value Prop", "Qualification", "Close"];

// ============================================================================
// PROVIDER
// ============================================================================
export function CallProvider({ children }: { children: React.ReactNode }) {
  const { organizationId } = useOrganizationContext();
  const [currentCallId, setCurrentCallId] = useState<string | null>(null);
  const twilioSidRef = useRef<string | null>(null);
  const pollRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isCallActive, setIsCallActive] = useState(false);
  const [callMode, setCallMode] = useState<CallMode | null>(null);
  const [currentContact, setCurrentContact] = useState<CallContact | null>(null);
  const [callDuration, setCallDuration] = useState(0);
  const [callStatus, setCallStatus] = useState<CallStatus>("idle");
  const [isMuted, setIsMuted] = useState(false);
  const [isOnHold, setIsOnHold] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [displayMode, setDisplayMode] = useState<DisplayMode>("mini");
  const [executionMode, setExecutionMode] = useState<ExecutionMode>("manual");

  const [isDialerSessionActive, setIsDialerSessionActive] = useState(false);
  const [dialerQueue, setDialerQueue] = useState<CallContact[]>([]);
  const [dialerQueueIndex, setDialerQueueIndex] = useState(0);
  const [autoAdvanceCountdown, setAutoAdvanceCountdown] = useState<number | null>(null);
  const [selectedScript, setSelectedScript] = useState<CallScript | null>(null);

  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const [sentiment, setSentiment] = useState<"positive" | "neutral" | "negative">("neutral");
  const [sentimentScore, setSentimentScore] = useState(50);
  const [currentCallPhase, setCurrentCallPhase] = useState(CALL_PHASES[0]);
  const [aiSuggestions, setAiSuggestions] = useState<AISuggestion[]>([]);
  const [postCallActions, setPostCallActions] = useState<PostCallAction[]>([]);
  const [dailyGoals, setDailyGoals] = useState<DailyGoals>({
    callsTarget: 50, callsMade: 0,
    connectionsTarget: 15, connectionsMade: 0,
    appointmentsTarget: 5, appointmentsSet: 0,
    offersTarget: 3, offersSent: 0,
  });

  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const autoAdvanceRef = useRef<NodeJS.Timeout | null>(null);
  const phaseTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Call duration timer
  useEffect(() => {
    if (isCallActive && callStatus === "connected") {
      timerRef.current = setInterval(() => setCallDuration(d => d + 1), 1000);
    } else if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isCallActive, callStatus]);

  // Auto-advance countdown
  useEffect(() => {
    if (autoAdvanceCountdown !== null && autoAdvanceCountdown > 0) {
      autoAdvanceRef.current = setTimeout(() => {
        setAutoAdvanceCountdown(c => (c !== null ? c - 1 : null));
      }, 1000);
    } else if (autoAdvanceCountdown === 0) {
      // Auto-advance to next call
      advanceDialerQueue();
    }
    return () => {
      if (autoAdvanceRef.current) clearTimeout(autoAdvanceRef.current);
    };
  }, [autoAdvanceCountdown]);

  const stopPolling = () => {
    if (pollRef.current) clearTimeout(pollRef.current);
    pollRef.current = null;
  };

  const resetAfterFailure = useCallback(() => {
    stopPolling();
    setCallStatus("idle");
    setIsCallActive(false);
    setCurrentContact(null);
    setCallMode(null);
    setCurrentCallId(null);
    twilioSidRef.current = null;
  }, []);

  /** Polls the real call record (updated by the Twilio status webhook). */
  const pollCall = useCallback((callId: string) => {
    const tick = async () => {
      const { data } = await supabase.from("calls").select("status").eq("id", callId).maybeSingle();
      const st = data?.status;
      if (st === "in-progress" || st === "answered") setCallStatus("connected");
      else if (st === "ringing" || st === "queued" || st === "initiated") setCallStatus("ringing");
      if (st && ["completed", "busy", "no-answer", "failed", "canceled"].includes(st)) {
        stopPolling();
        setCallStatus("ended");
        setIsCallActive(false);
        if (st !== "completed") toast.info(`Call ended: ${st.replace("-", " ")}`);
        return;
      }
      pollRef.current = setTimeout(tick, 1500);
    };
    tick();
  }, []);

  useEffect(() => () => stopPolling(), []);

  const startCall = useCallback((contact: CallContact, mode: CallMode) => {
    setCurrentContact(contact);
    setCallMode(mode);
    setCallStatus("ringing");
    setIsCallActive(true);
    setCallDuration(0);
    setIsMuted(false);
    setIsOnHold(false);
    setIsRecording(false);
    setTranscript([]);
    setCurrentCallPhase(CALL_PHASES[0]);
    setAiSuggestions([]);
    setPostCallActions([]);
    setSentiment("neutral");
    setSentimentScore(50);
    setAutoAdvanceCountdown(null);
    setCurrentCallId(null);
    twilioSidRef.current = null;

    if (mode === "quick") setDisplayMode("mini");
    else if (mode === "inline") setDisplayMode("inline");
    else setDisplayMode("fullscreen");

    if (!organizationId) {
      toast.error("No workspace selected");
      resetAfterFailure();
      return;
    }

    (async () => {
      try {
        const { data, error } = await supabase.functions.invoke("make-call", {
          body: {
            toNumber: contact.phone,
            contactName: contact.name,
            propertyId: contact.propertyId,
            organizationId,
          },
        });
        if (data?.code === "TWILIO_NOT_CONFIGURED") {
          toast.error("Calling isn't set up yet: add your Twilio account details in project secrets");
          resetAfterFailure();
          return;
        }
        if (data?.code === "DNC_BLOCKED") {
          toast.error("Cannot call — this number is on the Do Not Call list");
          resetAfterFailure();
          return;
        }
        if (error || !data?.callId) {
          let msg = error?.message || "Failed to place the call";
          try { const ctx = await (error as any)?.context?.json?.(); if (ctx?.error) msg = ctx.error; if (ctx?.code === "TWILIO_NOT_CONFIGURED") msg = "Calling isn't set up yet: add your Twilio account details in project secrets"; } catch { /* ignore */ }
          toast.error(msg);
          resetAfterFailure();
          return;
        }
        setCurrentCallId(data.callId);
        twilioSidRef.current = data.twilioSid ?? null;
        toast.info(`Calling ${contact.name}...`);
        pollCall(data.callId);
      } catch (e: any) {
        toast.error(e?.message || "Failed to place the call");
        resetAfterFailure();
      }
    })();
  }, [organizationId, pollCall, resetAfterFailure]);

  const endCall = useCallback(() => {
    const contactName = currentContact?.name || "Unknown";
    stopPolling();
    const sid = twilioSidRef.current;
    if (sid) {
      supabase.functions.invoke("end-call", { body: { callSid: sid } }).then(({ error }) => {
        if (error) toast.error("Couldn't hang up through the phone system — the call may still be active");
      });
    }
    setCallStatus("ended");
    setIsCallActive(false);
    setDailyGoals(prev => ({ ...prev, callsMade: prev.callsMade + 1 }));
    setPostCallActions([]);

    toast.info(`Call with ${contactName} ended — ${formatDuration(callDuration)}`);

    if (isDialerSessionActive && dialerQueueIndex < dialerQueue.length - 1) {
      setAutoAdvanceCountdown(5);
    }
  }, [currentContact, callDuration, isDialerSessionActive, dialerQueueIndex, dialerQueue.length]);

  const dismissCall = useCallback(() => {
    setCallStatus("idle");
    setCurrentContact(null);
    setCallMode(null);
    setCallDuration(0);
    setTranscript([]);
    setAiSuggestions([]);
    setCurrentCallId(null);
  }, []);

  // In-app mute/hold/record controls are not connected to the phone system yet.
  const notAvailable = (what: string) => toast.info(`${what} from the app is coming soon — use your phone's controls for now`);
  const toggleMute = useCallback(() => notAvailable("Mute"), []);
  const toggleHold = useCallback(() => notAvailable("Hold"), []);
  const toggleRecording = useCallback(() => notAvailable("Recording control"), []);

  const startDialerSession = useCallback(() => {
    if (dialerQueue.length === 0) {
      toast.error("No contacts in the queue");
      return;
    }
    setIsDialerSessionActive(true);
    setDialerQueueIndex(0);
    const first = dialerQueue[0];
    startCall(first, "dialer");
  }, [dialerQueue, startCall]);

  const advanceDialerQueue = useCallback(() => {
    setAutoAdvanceCountdown(null);
    const nextIdx = dialerQueueIndex + 1;
    if (nextIdx >= dialerQueue.length) {
      setIsDialerSessionActive(false);
      toast.success("Dialer session complete — all contacts called");
      dismissCall();
      return;
    }
    setDialerQueueIndex(nextIdx);
    startCall(dialerQueue[nextIdx], "dialer");
  }, [dialerQueueIndex, dialerQueue, startCall, dismissCall]);

  const pauseDialerSession = useCallback(() => {
    setAutoAdvanceCountdown(null);
    setIsDialerSessionActive(false);
    toast.info("Dialer session paused");
  }, []);

  const cancelAutoAdvance = useCallback(() => {
    setAutoAdvanceCountdown(null);
  }, []);

  const incrementGoal = useCallback((key: "callsMade" | "connectionsMade" | "appointmentsSet" | "offersSent") => {
    setDailyGoals(prev => ({ ...prev, [key]: prev[key] + 1 }));
  }, []);

  const addTranscriptEntry = useCallback((entry: Omit<TranscriptEntry, "id" | "timestamp">) => {
    setTranscript(prev => [...prev, { ...entry, id: `t_${Date.now()}`, timestamp: Date.now() }]);
  }, []);

  const value: CallState = {
    isCallActive,
    callMode,
    currentContact,
    callDuration,
    callStatus,
    currentCallId,
    isMuted,
    isOnHold,
    isRecording,
    displayMode,
    executionMode,
    isDialerSessionActive,
    dialerQueue,
    dialerQueueIndex,
    autoAdvanceCountdown,
    selectedScript,
    transcript,
    sentiment,
    sentimentScore,
    currentCallPhase,
    aiSuggestions,
    postCallActions,
    dailyGoals,
    startCall,
    endCall,
    toggleMute,
    toggleHold,
    toggleRecording,
    setDisplayMode,
    setDialerQueue,
    startDialerSession,
    advanceDialerQueue,
    pauseDialerSession,
    cancelAutoAdvance,
    setSelectedScript,
    addTranscriptEntry,
    dismissCall,
    incrementGoal,
    setExecutionMode,
  };

  return <CallContext.Provider value={value}>{children}</CallContext.Provider>;
}

function formatDuration(seconds: number) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}
