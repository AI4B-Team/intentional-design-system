import React, { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Calendar,
  Bed,
  Bath,
  Ruler,
  DollarSign,
  TrendingUp,
  Mail,
  MessageSquare,
  FileText,
  Send,
  Clock,
  Check,
  Eye,
  Plus,
  Home,
  Package,
  AlertTriangle,
  Phone,
  Sparkles,
  Target,
  CheckCircle2,
  Settings2,
  Inbox,
  ArrowRight,
} from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";
import { cn } from "@/lib/utils";
import { useMarketplaceDeal, type MarketplaceDeal } from "@/hooks/useMarketplaceDeals";
import { usePOFDocuments } from "@/hooks/usePOFDocuments";
import { useOrganization } from "@/contexts/OrganizationContext";
import { useAuth } from "@/contexts/AuthContext";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { sendComms } from "@/lib/comms-send";
import { ContactPanel } from "@/components/marketplace-deals/ContactPanel";
import { BuyersPanel } from "@/components/marketplace-deals/BuyersPanel";
import { OfferInsightCard } from "@/components/ai/OfferInsightCard";
import { BuyerIntelligenceCard } from "@/components/ai/BuyerIntelligenceCard";
import { AIFollowUpRecommendation } from "@/components/ai/AIFollowUpRecommendation";
import { useOfferInsight } from "@/hooks/useOfferInsight";
import {
  DealSetupStep,
  OfferTemplateManager,
  useOfferTemplates,
} from "@/components/offer-wizard";
import { SubjectPropertySummaryCard } from "@/components/offer-wizard/SubjectPropertySummaryCard";

import { OfferPackageStep } from "@/components/offer-wizard/OfferPackageStep";
import { PricingStep } from "@/components/offer-wizard/PricingStep";
import { DeliveryStep } from "@/components/offer-wizard/DeliveryStep";
import { PreviewStep } from "@/components/offer-wizard/PreviewStep";
import { ReviewSendStep } from "@/components/offer-wizard/ReviewSendStep";
import {
  OFFER_TEMPLATES,
  WIZARD_STEPS,
  formatCurrency,
  type ScheduleType,
  type OfferWizardStepProps,
} from "@/components/offer-wizard/offer-campaign-constants";


export default function OfferCampaignWizard() {
  const { id } = useParams<{ id: string }>();
  const { data: deal, isLoading: dealLoading } = useMarketplaceDeal(id);
  if (!deal) {
    return (
      <AppLayout>
        <div className="flex items-center justify-center min-h-[50vh]">
          <p className="text-muted-foreground">{dealLoading ? "Loading…" : "Property not found"}</p>
        </div>
      </AppLayout>
    );
  }
  return <OfferCampaignWizardInner deal={deal} />;
}

function OfferCampaignWizardInner({ deal }: { deal: MarketplaceDeal }) {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { organization } = useOrganization();
  const { user } = useAuth();
  const { data: pofRows = [] } = usePOFDocuments();
  const pofDocuments = pofRows.map((p) => ({
    id: p.id, fileName: p.file_name, amount: Number(p.amount), lenderName: p.lender_name || "", expirationDate: p.expiration_date, isActive: p.is_active,
  }));
  // Real seller contact from the linked property record
  const { data: owner } = useQuery({
    queryKey: ["offer-wizard-owner", deal.propertyId],
    enabled: !!deal.propertyId,
    queryFn: async () => {
      const { data, error } = await supabase.from("properties").select("owner_name, owner_email, owner_phone").eq("id", deal!.propertyId!).maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const [currentStep, setCurrentStep] = useState(1);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [currentImageIndex, setCurrentImageIndex] = useState(0);

  // Template management
  const { templates, saveTemplate, deleteTemplate, setDefault, getDefaultTemplate } = useOfferTemplates();

  // Step 1: Deal Setup (POF + Agent + Property)
  const [dealSetupData, setDealSetupData] = useState({
    selectedPofId: null as string | null,
    includePof: true,
    listingAgent: null as { name: string; email: string; phone: string; brokerage?: string; type: "listing" | "buyer" } | null,
    buyerAgent: null as { name: string; email: string; phone: string; brokerage?: string; type: "listing" | "buyer" } | null,
    useDualAgency: true,
    propertyConfirmed: true,
  });

  // Step 2: Template Selection
  const [templateTab, setTemplateTab] = useState<"templates" | "custom">("templates");
  const [selectedTemplate, setSelectedTemplate] = useState<string>("cash");

  // Step 3: Offer Settings (Pricing)
  const [offerPercentage, setOfferPercentage] = useState(65);
  const [customOfferAmount, setCustomOfferAmount] = useState<number | null>(null);
  const [estRepairsInput, setEstRepairsInput] = useState(0);
  const [holdingCostsInput, setHoldingCostsInput] = useState(0);
  useEffect(() => {
    if (deal.repairEstimate != null) setEstRepairsInput(deal.repairEstimate);
  }, [deal.repairEstimate]);
  
  // Step 4: Delivery Configuration
  const [emailEnabled, setEmailEnabled] = useState(true);
  const [smsEnabled, setSmsEnabled] = useState(false);
  const [twilioNumber, setTwilioNumber] = useState("");
  const [scheduleType, setScheduleType] = useState<ScheduleType>("immediate");
  const [dripBatchSize, setDripBatchSize] = useState(5);
  const [dripInterval, setDripInterval] = useState(30);
  const [scheduledDate, setScheduledDate] = useState(format(new Date(), "yyyy-MM-dd"));
  const [scheduledTime, setScheduledTime] = useState("09:00");

  // Step 5: Preview
  const [previewTab, setPreviewTab] = useState<"email" | "sms">("email");

  // Auto follow-up settings
  const [autoFollowUp, setAutoFollowUp] = useState(true);
  const [followUpDays, setFollowUpDays] = useState(3);

  // Load default template on mount
  useEffect(() => {
    const defaultTpl = getDefaultTemplate();
    if (defaultTpl) {
      setOfferPercentage(defaultTpl.config.offerPercentage);
      setSelectedTemplate(defaultTpl.config.selectedTemplate);
      setEmailEnabled(defaultTpl.config.emailEnabled);
      setSmsEnabled(defaultTpl.config.smsEnabled);
      setEstRepairsInput(defaultTpl.config.estRepairs);
      setHoldingCostsInput(defaultTpl.config.holdingCosts);
    }
  }, []);

  const ownerContact = owner && (owner.owner_email || owner.owner_phone)
    ? { name: owner.owner_name || "Property Owner", type: "seller" as const, phone: owner.owner_phone || "", email: owner.owner_email || "" }
    : null;

  useEffect(() => {
    if (ownerContact && !dealSetupData.listingAgent) {
      setDealSetupData((prev) => ({ ...prev, listingAgent: { name: ownerContact.name, email: ownerContact.email, phone: ownerContact.phone, type: "listing" } }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owner]);

  const propertyImages = (deal.images?.length ? deal.images : [deal.imageUrl]).filter(Boolean);


  // Determine if on-market (MLS) - for demo, check property type or default
  const isOnMarket = (deal as any).leadType === "on_market" || (deal as any).leadType === "mls" || false;

  // Calculations
  const arvKnown = deal.arv != null && deal.arv > 0;
  const arv = deal.arv ?? 0;
  const offerAmount = customOfferAmount !== null ? customOfferAmount : arvKnown ? Math.round(arv * (offerPercentage / 100)) : 0;
  const effectivePercentage = customOfferAmount !== null && arvKnown ? Math.round((customOfferAmount / arv) * 100) : offerPercentage;
  const daysListed = Math.max(0, Math.floor((Date.now() - new Date(deal.createdAt).getTime()) / 86400000));
  
  // Flipper profit calculation
  const closingCosts = Math.round(arv * 0.06);
  const agentCommission = Math.round(arv * 0.05);
  const flipperProfit = arv - offerAmount - estRepairsInput - holdingCostsInput - closingCosts - agentCommission;
  
  // Wholesaler calculation
  const buyerMaxOffer = Math.round(arv * 0.70);
  const wholesalerProfit = buyerMaxOffer - offerAmount;

  // AI Insight context
  const insightContext = {
    propertyAddress: deal.address,
    propertyCity: deal.city,
    propertyState: deal.state,
    propertyZip: deal.zip,
    propertyType: deal.propertyType,
    arv,
    askingPrice: deal.price,
    offerAmount,
    offerPercentage,
    flipperProfit,
    wholesalerProfit,
    selectedTemplate,
    emailEnabled,
    smsEnabled,
    twilioConfigured: !!twilioNumber,
    scheduleType,
    autoFollowUp,
    followUpDays,
  };

  // AI Insights for each step
  const packageInsight = useOfferInsight("package", insightContext, currentStep === 2);
  const pricingInsight = useOfferInsight("pricing", insightContext, currentStep === 3);
  const deliveryInsight = useOfferInsight("delivery", insightContext, currentStep === 4);
  const previewInsight = useOfferInsight("preview", insightContext, currentStep === 5);
  const reviewInsight = useOfferInsight("review", insightContext, currentStep === 6);

  const steps = WIZARD_STEPS;

  const canProceed = () => {
    switch (currentStep) {
      case 1:
        if (!dealSetupData.propertyConfirmed) return false;
        if (isOnMarket && !dealSetupData.selectedPofId) return false;
        return true;
      case 2:
        return !!selectedTemplate;
      case 3:
        return offerAmount > 0 && (!arvKnown || customOfferAmount !== null || (offerPercentage >= 50 && offerPercentage <= 100));
      case 4:
        if (smsEnabled && !twilioNumber) return false;
        return emailEnabled || smsEnabled || scheduleType === "draft";
      case 5:
        return true;
      case 6:
        return true;
      default:
        return false;
    }
  };

  const handleNext = () => {
    if (currentStep < 6 && canProceed()) {
      setCurrentStep(currentStep + 1);
    }
  };

  const handleBack = () => {
    if (currentStep > 1) {
      setCurrentStep(currentStep - 1);
    }
  };

  const handleSendOffer = async () => {
    if (smsEnabled && !twilioNumber) {
      toast.error("Error Sending Offers: Twilio configuration not found", {
        description: "Please configure Twilio or remove text delivery",
      });
      return;
    }

    if (!deal.propertyId || !organization || !user) {
      toast.error("This listing isn't linked to a property record, so the offer can't be saved.");
      return;
    }
    const recipientEmail = dealSetupData.listingAgent?.email?.trim() || "";
    const recipientPhone = dealSetupData.listingAgent?.phone?.trim() || "";
    const isDraft = scheduleType === "draft";
    const sendNow = scheduleType === "immediate";
    if (sendNow && ((emailEnabled && !recipientEmail) || (smsEnabled && !recipientPhone))) {
      toast.error("Add the recipient's email or phone in Step 1 before sending.");
      return;
    }

    setIsSubmitting(true);
    try {
      const { data: offer, error } = await supabase
        .from("offers")
        .insert({
          property_id: deal.propertyId,
          organization_id: organization.id,
          created_by: user.id,
          offer_amount: offerAmount,
          offer_type: selectedTemplate,
          sent_via: [emailEnabled && "email", smsEnabled && "sms"].filter(Boolean).join(",") || null,
          notes: [
            isDraft ? "Draft" : sendNow ? null : "Scheduled sending is not available yet",
            dealSetupData.buyerAgent
              ? `Buyer's agent: ${[dealSetupData.buyerAgent.name, dealSetupData.buyerAgent.brokerage, dealSetupData.buyerAgent.email, dealSetupData.buyerAgent.phone].filter(Boolean).join(" · ")}`
              : null,
          ].filter(Boolean).join("\n") || null,
        })
        .select("id")
        .single();
      if (error) throw error;

      if (!sendNow) {
        toast.success(isDraft ? "Offer saved as draft" : "Offer saved", {
          description: isDraft ? undefined : "Scheduled and drip sending aren't available yet — send it immediately when ready.",
        });
        navigate(`/marketplace/deal/${deal.id}`);
        return;
      }

      const channels: { channel: "email" | "sms"; to: string; subject?: string; body: string }[] = [];
      if (emailEnabled) channels.push({ channel: "email", to: recipientEmail, subject: emailSubject, body: emailBody });
      if (smsEnabled) channels.push({ channel: "sms", to: recipientPhone, body: smsBody });

      let sentCount = 0;
      const failures: string[] = [];
      for (const c of channels) {
        const { data: delivery } = await supabase
          .from("offer_deliveries")
          .insert({
            offer_id: offer.id, property_id: deal.propertyId, user_id: user.id, channel: c.channel, status: "queued",
            recipient_email: c.channel === "email" ? c.to : null, recipient_phone: c.channel === "sms" ? c.to : null,
            content: { subject: c.subject ?? null, body: c.body },
          })
          .select("id")
          .single();
        const res = await sendComms({
          organizationId: organization.id, channel: c.channel, to: c.to, subject: c.subject, body: c.body,
          contactName: dealSetupData.listingAgent?.name, entityType: "offer", entityId: offer.id, propertyId: deal.propertyId,
        });
        if (delivery) {
          await supabase
            .from("offer_deliveries")
            .update(res.ok ? { status: "sent", sent_at: new Date().toISOString() } : { status: "failed", error_message: res.message })
            .eq("id", delivery.id);
        }
        if (res.ok) sentCount++;
        else failures.push(res.message);
      }
      if (sentCount > 0) {
        await supabase.from("offers").update({ sent_date: new Date().toISOString() }).eq("id", offer.id);
      }

      if (failures.length === 0) {
        toast.success("Offer sent", { description: `Your offer for ${deal.address} was delivered to the provider.` });
        navigate(`/marketplace/deal/${deal.id}`);
      } else {
        toast.error(sentCount > 0 ? "Offer partly sent" : "Offer saved but not sent", { description: failures.join(" · ") });
      }
    } catch (error) {
      toast.error("Failed to save offer", { description: error instanceof Error ? error.message : undefined });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Template management
  const currentTemplateConfig = {
    offerPercentage,
    selectedTemplate,
    emailEnabled,
    smsEnabled,
    scheduleType,
    estRepairs: estRepairsInput,
    holdingCosts: holdingCostsInput,
  };

  const selectedTemplateData = OFFER_TEMPLATES.find((t) => t.id === selectedTemplate);

  // Email preview content
  const emailSubject = `Cash Offer for ${deal.address}`;
  const emailBody = `Dear Property Owner,

I am writing to express my interest in purchasing your property located at:

${deal.address}
${deal.city}, ${deal.state} ${deal.zip}

After careful analysis, I would like to make the following cash offer:

PURCHASE PRICE: ${formatCurrency(offerAmount)}

TERMS:
• All Cash – No financing contingencies
• Close in as little as 14-21 days
• Property purchased AS-IS
• Earnest Money Deposit: $5,000
• Inspection Period: 10 days
• Closing Timeline: Flexible to your needs

I have proof of funds readily available and can close on your timeline. This is a firm offer and I am prepared to move quickly.

Please feel free to contact me at your earliest convenience to discuss this offer.

Best regards,
[Your Name]
[Your Company]
[Your Phone]`;

  const smsBody = `Hi, I just sent over an LOI for ${deal.address}. I'm offering ${formatCurrency(offerAmount)} cash with a 14-21 day close. No fees, no repairs needed. Let me know if you have any questions - Reply YES or call me.`;

  const stepProps: OfferWizardStepProps = {
    deal,
    arv,
    offerAmount,
    effectivePercentage,
    offerPercentage,
    setOfferPercentage,
    customOfferAmount,
    setCustomOfferAmount,
    estRepairsInput,
    setEstRepairsInput,
    holdingCostsInput,
    setHoldingCostsInput,
    closingCosts,
    agentCommission,
    flipperProfit,
    wholesalerProfit,
    buyerMaxOffer,
    selectedTemplate,
    setSelectedTemplate,
    templateTab,
    setTemplateTab,
    templates,
    saveTemplate,
    deleteTemplate,
    setDefault,
    currentTemplateConfig,
    selectedTemplateData,
    emailEnabled,
    setEmailEnabled,
    smsEnabled,
    setSmsEnabled,
    twilioNumber,
    setTwilioNumber,
    scheduleType,
    setScheduleType,
    dripBatchSize,
    setDripBatchSize,
    dripInterval,
    setDripInterval,
    scheduledDate,
    setScheduledDate,
    scheduledTime,
    setScheduledTime,
    previewTab,
    setPreviewTab,
    autoFollowUp,
    setAutoFollowUp,
    followUpDays,
    setFollowUpDays,
    emailSubject,
    emailBody,
    smsBody,
    propertyImages,
    packageInsight,
    pricingInsight,
    deliveryInsight,
    previewInsight,
    reviewInsight,
    isOnMarket,
    navigate,
    ownerContact,
    setCurrentStep,
    isSubmitting,
    dealSetupData,
    setDealSetupData,
  };

  const nextImage = () => {
    setCurrentImageIndex((prev) => (prev + 1) % propertyImages.length);
  };

  const prevImage = () => {
    setCurrentImageIndex((prev) => (prev - 1 + propertyImages.length) % propertyImages.length);
  };

  return (
    <AppLayout fullWidth>
      <div className="h-full flex flex-col bg-card">
        {/* Header */}
        <div className="flex-shrink-0 border-b border-border bg-card px-6 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => navigate(`/marketplace/deal/${id}`)}
                className="gap-2"
              >
                <ArrowLeft className="h-4 w-4" />
                Back To Property
              </Button>
              <div className="h-6 w-px bg-border" />
              <h1 className="text-lg font-semibold flex items-center gap-2">
                <Send className="h-5 w-5 text-primary" />
                Offer Campaign: {deal.address}
              </h1>
            </div>
            <div className="flex items-center gap-3">
              <Badge variant="secondary" className="bg-primary/10 text-primary">
                Step {currentStep} of 6
              </Badge>
              {isOnMarket && (
                <Badge variant="secondary" className="bg-info/10 text-info">
                  MLS - POF Required
                </Badge>
              )}
            </div>
          </div>
        </div>

        {/* Split Content */}
        <div className="flex-1 flex overflow-hidden">
          {/* Left Side - Property Details */}
          <div className="w-[420px] flex-shrink-0 border-r border-border bg-card flex flex-col">
            <ScrollArea className="flex-1">
              <div className="p-4 space-y-4">
                {/* Image Gallery */}
                <Card className="overflow-hidden">
                  <div className="relative aspect-[4/3]">
                    {propertyImages.length ? (
                      <img
                        src={propertyImages[currentImageIndex]}
                        alt={`Property ${currentImageIndex + 1}`}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full bg-muted flex items-center justify-center text-sm text-muted-foreground">No photos added</div>
                    )}
                    <div className="absolute inset-0 flex items-center justify-between p-2">
                      <Button
                        variant="secondary"
                        size="icon"
                        className="h-8 w-8 rounded-full bg-white/90 hover:bg-card"
                        onClick={prevImage}
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="secondary"
                        size="icon"
                        className="h-8 w-8 rounded-full bg-white/90 hover:bg-card"
                        onClick={nextImage}
                      >
                        <ChevronRight className="h-4 w-4" />
                      </Button>
                    </div>
                    <Badge variant="secondary" className="absolute bottom-2 left-2 bg-white/90 backdrop-blur-sm">
                      {deal.propertyType}
                    </Badge>
                    <div className="absolute bottom-2 right-2 flex gap-1.5">
                      {propertyImages.map((_, idx) => (
                        <button
                          key={idx}
                          onClick={() => setCurrentImageIndex(idx)}
                          className={cn(
                            "h-1.5 rounded-full transition-all",
                            idx === currentImageIndex
                              ? "w-4 bg-card"
                              : "w-1.5 bg-white/60"
                          )}
                        />
                      ))}
                    </div>
                  </div>
                  <div className="p-2 flex gap-2">
                    {propertyImages.map((img, idx) => (
                      <button
                        key={idx}
                        onClick={() => setCurrentImageIndex(idx)}
                        className={cn(
                          "w-16 h-12 rounded-md overflow-hidden border-2 transition-all",
                          idx === currentImageIndex
                            ? "border-primary"
                            : "border-transparent opacity-60 hover:opacity-100"
                        )}
                      >
                        <img src={img} alt={`Thumbnail ${idx + 1}`} className="w-full h-full object-cover" />
                      </button>
                    ))}
                  </div>
                </Card>

                {/* Property Info */}
                <Card className="p-4">
                  <div className="space-y-4">
                    <div>
                      <h2 className="text-xl font-semibold">{deal.address}</h2>
                      <div className="flex items-center gap-2 text-muted-foreground text-sm mt-1">
                        <MapPin className="h-4 w-4" />
                        <span>{deal.city}, {deal.state} {deal.zip}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-4 flex-wrap">
                      <div className="text-2xl font-bold text-foreground">
                        {formatCurrency(deal.price)}
                      </div>
                      <div className="text-lg font-semibold text-success">
                        ARV: {formatCurrency(deal.arv)}
                      </div>
                    </div>

                    <div className="grid grid-cols-4 gap-3 pt-2 border-t">
                      <div className="text-center">
                        <div className="flex items-center justify-center gap-1 text-muted-foreground">
                          <Bed className="h-4 w-4" />
                        </div>
                        <p className="font-semibold">{deal.beds ?? "—"}</p>
                        <p className="text-xs text-muted-foreground">Beds</p>
                      </div>
                      <div className="text-center">
                        <div className="flex items-center justify-center gap-1 text-muted-foreground">
                          <Bath className="h-4 w-4" />
                        </div>
                        <p className="font-semibold">{deal.baths ?? "—"}</p>
                        <p className="text-xs text-muted-foreground">Baths</p>
                      </div>
                      <div className="text-center">
                        <div className="flex items-center justify-center gap-1 text-muted-foreground">
                          <Ruler className="h-4 w-4" />
                        </div>
                        <p className="font-semibold">{deal.sqft != null ? deal.sqft.toLocaleString() : "—"}</p>
                        <p className="text-xs text-muted-foreground">Sq Ft</p>
                      </div>
                      <div className="text-center">
                        <div className="flex items-center justify-center gap-1 text-muted-foreground">
                          <Calendar className="h-4 w-4" />
                        </div>
                        <p className="font-semibold">{deal.yearBuilt ?? "—"}</p>
                        <p className="text-xs text-muted-foreground">Built</p>
                      </div>
                    </div>
                  </div>
                </Card>

                {/* Offer Summary */}
                <Card className="p-4 bg-primary/5 border-primary/20">
                  <h3 className="font-semibold mb-3 flex items-center gap-2">
                    <Target className="h-4 w-4 text-primary" />
                    Your Offer
                  </h3>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-muted-foreground">ARV</span>
                      <span className="font-semibold text-success">{formatCurrency(deal.arv)}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-muted-foreground">Your Offer ({effectivePercentage}%)</span>
                      <span className="font-bold text-lg">{formatCurrency(offerAmount)}</span>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t">
                      <span className="text-sm text-muted-foreground">Flipper Profit</span>
                      <span className={cn("font-semibold", flipperProfit > 0 ? "text-success" : "text-destructive")}>
                        {arvKnown ? formatCurrency(flipperProfit) : "—"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-muted-foreground">Wholesaler Fee</span>
                      <span className={cn("font-semibold", wholesalerProfit > 0 ? "text-success" : "text-destructive")}>
                        {arvKnown ? formatCurrency(wholesalerProfit) : "—"}
                      </span>
                    </div>
                  </div>
                </Card>

                {/* Investment Metrics */}
                <Card className="p-4">
                  <h3 className="font-semibold mb-3">Investment Metrics</h3>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between py-2 border-b">
                      <span className="text-sm text-muted-foreground">Est. Repairs</span>
                      <div className="flex items-center gap-1">
                        <span className="text-muted-foreground text-sm">$</span>
                        <Input
                          type="number"
                          value={estRepairsInput}
                          onChange={(e) => setEstRepairsInput(Number(e.target.value))}
                          className="w-24 h-7 text-sm text-right font-semibold"
                        />
                      </div>
                    </div>
                    <div className="flex items-center justify-between py-2 border-b">
                      <span className="text-sm text-muted-foreground">Holding Costs</span>
                      <div className="flex items-center gap-1">
                        <span className="text-muted-foreground text-sm">$</span>
                        <Input
                          type="number"
                          value={holdingCostsInput}
                          onChange={(e) => setHoldingCostsInput(Number(e.target.value))}
                          className="w-24 h-7 text-sm text-right font-semibold"
                        />
                      </div>
                    </div>
                    <div className="flex items-center justify-between py-2 border-b">
                      <span className="text-sm text-muted-foreground">Closing Costs</span>
                      <span className="font-semibold">{arvKnown ? formatCurrency(closingCosts) : "—"}</span>
                    </div>
                    <div className="flex items-center justify-between py-2">
                      <span className="text-sm text-muted-foreground">Days Listed</span>
                      <span className="font-semibold tabular-nums">{daysListed}</span>
                    </div>
                  </div>
                </Card>

                {/* Contact Panel */}
                {ownerContact && <ContactPanel
                  contact={ownerContact}
                  propertyAddress={deal.address}
                  propertyPrice={deal.price ?? 0}
                />}

                {/* Buyers Panel */}
                <BuyersPanel
                  viewMode="flip"
                  propertyAddress={deal.address}
                />
              </div>
            </ScrollArea>
          </div>

          {/* Right Side - Offer Wizard */}
          <div className="flex-1 min-h-0 bg-card overflow-hidden flex flex-col">
            {/* Step Indicator */}
            <div className="px-6 py-3 border-b bg-muted/30">
              <div className="flex items-center w-full">
                {steps.map((step, index) => (
                  <React.Fragment key={step.number}>
                    <button
                      onClick={() => step.number <= currentStep && setCurrentStep(step.number)}
                      className={cn(
                        "flex flex-col items-center gap-1 py-1 transition-colors flex-1",
                        currentStep === step.number
                          ? "text-primary"
                          : currentStep > step.number
                          ? "text-success cursor-pointer hover:text-success/80"
                          : "text-muted-foreground"
                      )}
                    >
                      <div
                        className={cn(
                          "h-7 w-7 rounded-full flex items-center justify-center",
                          currentStep === step.number
                            ? "bg-primary text-primary-foreground"
                            : currentStep > step.number
                            ? "bg-success text-white"
                            : "bg-muted text-muted-foreground"
                        )}
                      >
                        {currentStep > step.number ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : (
                          <step.icon className="h-3.5 w-3.5" />
                        )}
                      </div>
                      <span className={cn(
                        "text-xs leading-tight text-center whitespace-nowrap",
                        currentStep === step.number && "font-semibold"
                      )}>
                        {step.title}
                      </span>
                    </button>
                    {index < steps.length - 1 && (
                      <div
                        className={cn(
                          "flex-shrink-0 w-8 h-0.5",
                          currentStep > step.number ? "bg-success" : "bg-muted"
                        )}
                      />
                    )}
                  </React.Fragment>
                ))}
              </div>
            </div>

            {/* Step Content */}
            <ScrollArea className="flex-1 h-full min-h-0">
              <div className="p-6 max-w-3xl mx-auto">
                {/* Step 1: Deal Setup */}
                {currentStep === 1 && (
                  <DealSetupStep
                    isOnMarket={isOnMarket}
                    propertyAddress={`${deal.address}, ${deal.city}, ${deal.state} ${deal.zip}`}
                    propertyState={deal.state}
                    arv={arv}
                    offerAmount={offerAmount}
                    pofDocuments={pofDocuments}
                    listingAgent={dealSetupData.listingAgent || undefined}
                    data={dealSetupData}
                    onUpdate={(updates) => setDealSetupData((prev) => ({ ...prev, ...updates }))}
                    onUploadPof={() => navigate("/documents?folder=proof-of-funds")}
                  />
                )}

                {currentStep === 2 && <OfferPackageStep {...stepProps} />}
                {currentStep === 3 && <PricingStep {...stepProps} />}
                {currentStep === 4 && <DeliveryStep {...stepProps} />}
                {currentStep === 5 && <PreviewStep {...stepProps} />}
                {currentStep === 6 && <ReviewSendStep {...stepProps} />}
              </div>
            </ScrollArea>

            {/* Footer */}
            <div className="flex-shrink-0 px-6 py-4 border-t flex items-center justify-between bg-card shadow-[0_-4px_12px_-4px_rgba(0,0,0,0.08)]">
              <Button
                variant="outline"
                onClick={handleBack}
                disabled={currentStep === 1}
                className="gap-2"
              >
                <ChevronLeft className="h-4 w-4" />
                Back
              </Button>

              {currentStep < 6 ? (
                <Button onClick={handleNext} disabled={!canProceed()} className="gap-2">
                  Next
                  <ChevronRight className="h-4 w-4" />
                </Button>
              ) : (
                <Button
                  onClick={handleSendOffer}
                  disabled={isSubmitting || !canProceed()}
                  className="gap-2 min-w-[140px]"
                >
                  {isSubmitting ? (
                    <>
                      <Clock className="h-4 w-4 animate-spin" />
                      {scheduleType === "draft" ? "Saving..." : "Sending..."}
                    </>
                  ) : (
                    <>
                      <Send className="h-4 w-4" />
                      {scheduleType === "draft" ? "Save Draft" : "Send Offer"}
                    </>
                  )}
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>

    </AppLayout>
  );
}
