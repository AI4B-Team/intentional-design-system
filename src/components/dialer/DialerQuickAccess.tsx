import * as React from "react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Phone,
  PhoneCall,
  Clock,
  Users,
  Search,
  Hash,
  Delete,
  ExternalLink,
  User,
  Building,
  PhoneForwarded,
  PhoneMissed,
  PhoneIncoming,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useRecentCalls } from "@/hooks/useCommsData";
import { useDealSources } from "@/hooks/useDealSources";
import { useOrganization } from "@/contexts/OrganizationContext";
import { formatDistanceToNow } from "date-fns";
import { useCallState } from "@/contexts/CallContext";
import { LiveCallMiniCard } from "@/components/calling/LiveCallMiniCard";

interface CallerID {
  id: string;
  number: string;
  label: string;
  type: "local" | "tollfree" | "mobile";
}

interface RecentCall {
  id: string;
  name: string;
  phone: string;
  time: string;
  duration: string;
  type: "outgoing" | "incoming" | "missed";
  property?: string;
}

interface Contact {
  id: string;
  name: string;
  phone: string;
  type: "seller" | "buyer" | "agent" | "other";
  property?: string;
}

const keypadButtons = [
  { digit: "1", letters: "" },
  { digit: "2", letters: "ABC" },
  { digit: "3", letters: "DEF" },
  { digit: "4", letters: "GHI" },
  { digit: "5", letters: "JKL" },
  { digit: "6", letters: "MNO" },
  { digit: "7", letters: "PQRS" },
  { digit: "8", letters: "TUV" },
  { digit: "9", letters: "WXYZ" },
  { digit: "*", letters: "" },
  { digit: "0", letters: "+" },
  { digit: "#", letters: "" },
];

export function DialerQuickAccess() {
  const navigate = useNavigate();
  const callState = useCallState();
  const [open, setOpen] = useState(false);
  const [phoneNumber, setPhoneNumber] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [activeTab, setActiveTab] = useState("keypad");
  const { data: recentRows = [], isLoading: recentLoading } = useRecentCalls(20);
  const { data: dealSources = [] } = useDealSources();
  const { organization } = useOrganization();
  const callerNumber = (organization as any)?.twilio_phone_number as string | undefined;
  const contactsList: Contact[] = React.useMemo(() => dealSources.filter((d) => d.phone).map((d) => ({
    id: d.id, name: d.name, phone: d.phone!, type: (["seller", "buyer", "agent"].includes(d.type) ? d.type : "other") as Contact["type"], property: d.address || undefined,
  })), [dealSources]);
  const recentCalls: RecentCall[] = React.useMemo(() => recentRows.map((c) => {
    const secs = c.talk_time_seconds ?? c.duration_seconds ?? 0;
    const missed = c.direction === "inbound" && !secs;
    return {
      id: c.id, name: c.contact_name || "Unknown", phone: c.phone_number,
      time: c.created_at ? formatDistanceToNow(new Date(c.created_at), { addSuffix: true }) : "",
      duration: `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`,
      type: missed ? "missed" : c.direction === "inbound" ? "incoming" : "outgoing",
    } as RecentCall;
  }), [recentRows]);

  const handleDigitPress = (digit: string) => {
    setPhoneNumber((prev) => prev + digit);
  };

  const handleBackspace = () => {
    setPhoneNumber((prev) => prev.slice(0, -1));
  };

  const handleCall = () => {
    if (phoneNumber.length > 0) {
      // Find matching contact
      const match = contactsList.find(c => c.phone.replace(/\D/g, "").includes(phoneNumber));
      callState.startCall({
        id: match?.id || `quick_${Date.now()}`,
        name: match?.name || phoneNumber,
        phone: phoneNumber,
        address: match?.property,
      }, "quick");
    }
  };

  const handleQuickDial = (phone: string, name?: string, property?: string) => {
    callState.startCall({
      id: `quick_${Date.now()}`,
      name: name || phone,
      phone: phone.replace(/\D/g, ""),
      address: property,
    }, "quick");
  };

  const handleContactSelect = (contact: Contact) => {
    setPhoneNumber(contact.phone.replace(/\D/g, ""));
    setActiveTab("keypad");
  };

  const filteredContacts = contactsList.filter(
    (contact) =>
      contact.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      contact.phone.includes(searchQuery)
  );


  const getCallerIdTypeLabel = (type: CallerID["type"]) => {
    switch (type) {
      case "local": return "Local";
      case "tollfree": return "Toll-Free";
      case "mobile": return "Mobile";
    }
  };

  const getCallTypeIcon = (type: RecentCall["type"]) => {
    switch (type) {
      case "outgoing": return <PhoneForwarded className="h-3.5 w-3.5 text-primary" />;
      case "incoming": return <PhoneIncoming className="h-3.5 w-3.5 text-success" />;
      case "missed": return <PhoneMissed className="h-3.5 w-3.5 text-destructive" />;
    }
  };

  const getContactTypeIcon = (type: Contact["type"]) => {
    switch (type) {
      case "seller": return <Building className="h-3.5 w-3.5 text-primary" />;
      case "buyer": return <User className="h-3.5 w-3.5 text-success" />;
      case "agent": return <Users className="h-3.5 w-3.5 text-warning" />;
      default: return <User className="h-3.5 w-3.5 text-muted-foreground" />;
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          className={cn(
            "relative p-2 rounded-md transition-colors",
            callState.isCallActive
              ? "text-success bg-success/10"
              : "text-content-secondary hover:text-content hover:bg-surface-secondary"
          )}
          title={callState.isCallActive ? "Call in Progress — Click to Open" : "Quick Call"}
        >
          {callState.isCallActive ? (
            <PhoneCall className="h-5 w-5" />
          ) : (
            <Phone className="h-5 w-5" />
          )}
          {callState.isCallActive && (
            <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 bg-success rounded-full border-2 border-white animate-pulse" />
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent side="bottom" align="end" sideOffset={8} className="w-96 p-0 bg-background z-[100]">
        {/* Active Call Mini Card */}
        {(callState.isCallActive || callState.callStatus === "ended") && (
          <div className="p-3 border-b border-border">
            <LiveCallMiniCard />
          </div>
        )}

        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="w-full grid grid-cols-3 rounded-none border-b bg-transparent h-10">
            <TabsTrigger value="keypad" className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent">
              <Hash className="h-4 w-4 mr-1.5" /> Keypad
            </TabsTrigger>
            <TabsTrigger value="recents" className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent">
              <Clock className="h-4 w-4 mr-1.5" /> Recents
            </TabsTrigger>
            <TabsTrigger value="contacts" className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent">
              <Users className="h-4 w-4 mr-1.5" /> Contacts
            </TabsTrigger>
          </TabsList>

          {/* Keypad Tab */}
          <TabsContent value="keypad" className="m-0 p-4">
            <div className="mb-3">
              <label className="text-xs text-muted-foreground mb-1.5 block">Call From</label>
              <div className="h-9 px-3 rounded-md border border-border flex items-center gap-2 text-sm">
                <Phone className="h-3.5 w-3.5 text-muted-foreground" />
                {callerNumber ? <span className="tabular-nums">{callerNumber}</span> : <span className="text-muted-foreground text-xs">No workspace phone number set up yet</span>}
              </div>
            </div>

            <div className="relative mb-4">
              <Input
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value.replace(/[^\d+*#]/g, ""))}
                placeholder="Enter Phone Number"
                className="h-12 text-center text-xl font-mono tracking-wider pr-10"
              />
              {phoneNumber && (
                <button onClick={handleBackspace} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                  <Delete className="h-5 w-5" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2 mb-4">
              {keypadButtons.map((btn) => (
                <button
                  key={btn.digit}
                  onClick={() => handleDigitPress(btn.digit)}
                  className="h-12 rounded-lg bg-surface-secondary hover:bg-muted transition-colors flex flex-col items-center justify-center"
                >
                  <span className="text-lg font-semibold">{btn.digit}</span>
                  {btn.letters && <span className="text-[9px] text-muted-foreground tracking-widest">{btn.letters}</span>}
                </button>
              ))}
            </div>

            <Button
              onClick={callState.isCallActive ? callState.endCall : handleCall}
              disabled={!phoneNumber && !callState.isCallActive}
              className={cn(
                "w-full h-12 text-base font-semibold",
                callState.isCallActive ? "bg-destructive hover:bg-destructive/90" : "bg-success hover:bg-success/90"
              )}
            >
              {callState.isCallActive ? (
                <><Phone className="h-5 w-5 mr-2" /> End Call</>
              ) : (
                <><Phone className="h-5 w-5 mr-2" /> Call</>
              )}
            </Button>

            <div className="flex items-center justify-center gap-4 mt-4 pt-4 border-t">
              <Button variant="ghost" size="sm" className="text-xs" onClick={() => { navigate("/communications?view=dialer"); setOpen(false); }}>
                <ExternalLink className="h-3.5 w-3.5 mr-1.5" /> Open Dialer
              </Button>
              <Button variant="ghost" size="sm" className="text-xs" onClick={() => { navigate("/communications?view=dialer"); setOpen(false); }}>
                <Users className="h-3.5 w-3.5 mr-1.5" /> Call Queues
              </Button>
            </div>
          </TabsContent>

          {/* Recents Tab */}
          <TabsContent value="recents" className="m-0">
            <ScrollArea className="h-[340px]">
              <div className="p-2">
                {recentLoading && <p className="text-xs text-muted-foreground text-center py-6">Loading calls…</p>}
                {!recentLoading && recentCalls.length === 0 && <p className="text-xs text-muted-foreground text-center py-6">No calls yet</p>}
                {recentCalls.map((call) => (
                  <button
                    key={call.id}
                    onClick={() => handleQuickDial(call.phone, call.name, call.property)}
                    className="w-full flex items-center gap-3 p-3 rounded-lg hover:bg-surface-secondary transition-colors text-left"
                  >
                    <div className="h-10 w-10 rounded-full bg-muted flex items-center justify-center flex-shrink-0">
                      {getCallTypeIcon(call.type)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <p className="text-sm font-medium truncate">{call.name}</p>
                        <span className="text-xs text-muted-foreground">{call.time}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <p className="text-xs text-muted-foreground">{call.phone}</p>
                        <span className="text-xs text-muted-foreground font-mono">{call.duration}</span>
                      </div>
                      {call.property && <p className="text-xs text-primary truncate mt-0.5">{call.property}</p>}
                    </div>
                  </button>
                ))}
              </div>
            </ScrollArea>
            <div className="p-3 border-t">
              <Button variant="outline" size="sm" className="w-full" onClick={() => { navigate("/dialer/history"); setOpen(false); }}>
                <Clock className="h-4 w-4 mr-2" /> View All History
              </Button>
            </div>
          </TabsContent>

          {/* Contacts Tab */}
          <TabsContent value="contacts" className="m-0">
            <div className="p-3 border-b">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input placeholder="Search Contacts" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="pl-9 h-9" />
              </div>
            </div>
            <ScrollArea className="h-[280px]">
              <div className="p-2">
                {filteredContacts.length === 0 && <p className="text-xs text-muted-foreground text-center py-6">{contactsList.length ? "No contacts match your search" : "No contacts with phone numbers yet"}</p>}
                {filteredContacts.map((contact) => (
                  <button
                    key={contact.id}
                    onClick={() => handleContactSelect(contact)}
                    className="w-full flex items-center gap-3 p-3 rounded-lg hover:bg-surface-secondary transition-colors text-left"
                  >
                    <div className="h-10 w-10 rounded-full bg-muted flex items-center justify-center flex-shrink-0">
                      {getContactTypeIcon(contact.type)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{contact.name}</p>
                      <p className="text-xs text-muted-foreground">{contact.phone}</p>
                      {contact.property && <p className="text-xs text-primary truncate mt-0.5">{contact.property}</p>}
                    </div>
                    <span className="text-[10px] uppercase font-medium text-muted-foreground bg-muted px-2 py-0.5 rounded">{contact.type}</span>
                  </button>
                ))}
              </div>
            </ScrollArea>
            <div className="p-3 border-t">
              <Button variant="outline" size="sm" className="w-full" onClick={() => { navigate("/contacts"); setOpen(false); }}>
                <Users className="h-4 w-4 mr-2" /> View All Contacts
              </Button>
            </div>
          </TabsContent>
        </Tabs>
      </PopoverContent>
    </Popover>
  );
}
